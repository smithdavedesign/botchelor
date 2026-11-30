import { z } from "zod";
import { isAdmin } from "@/lib/admins";
import { track } from "@/lib/analytics";
import { getThread, COMPANION_LIMITS, companionFollowUp, liveReply, liveTurnIn } from "@/lib/companion";
import { extrasState } from "@/lib/companion-extras";
import {
  auraVoiceFor,
  chargeLiveCall,
  countLiveTurn,
  endLiveCall,
  LIVE_PERSON_TOKEN_LIMITS,
  LIVE_START_LIMITS,
  LIVE_TOKEN_LIMITS,
  liveCall,
  liveCallsOn,
  liveMaxMinutes,
  mintSttToken,
  speakAura,
  startLiveCall,
  sttUrl,
} from "@/lib/companion-live";
import { LIVE_AUDIO_RATE, type LiveEvent } from "@/lib/companion-live-shared";
import { companionAllowance, giveBackReply, takeReply } from "@/lib/companion-plan";
import { getDb } from "@/lib/db";
import { ensureFaceKit } from "@/lib/face-kit";
import { liveFaceClips, liveFaceSession, liveFaceWho, warmLiveFace } from "@/lib/live-face";
import { DittoChain } from "@/lib/live-face/ditto";
import { speakClip } from "@/lib/live-face/musetalk";
import { clausesOf, emoFor, framesOfPcm, SHORT_FIRST_PIECE, SHORT_FIRST_WAIT_MS } from "@/lib/live-face-shared";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { overLimit } from "@/lib/limits";
import { inBackground } from "@/lib/sets";
import { requestBase } from "@/lib/site";
import { companionRefusal } from "../../access";

// Streams (a turn's reply), so never cached and always on Node.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

const CallId = z.string().min(1).max(64);
const Action = z.discriminatedUnion("action", [
  // The call sheet opened: their live face's worker starts booting, so a call's first clause finds it hot.
  z.object({ action: z.literal("warm") }),
  // Starts a call: its first minute is taken. `buy`: the price was on the button. `lang`: the browser's language.
  z.object({ action: z.literal("start"), buy: z.boolean().optional(), lang: z.string().max(35).optional() }),
  // A fresh token to open the socket again (after a pause or a dropped connection).
  z.object({ action: z.literal("token"), call_id: CallId, lang: z.string().max(35).optional() }),
  // The minutes that have started are taken (every half minute, and to buy more once the price was shown).
  z.object({ action: z.literal("tick"), call_id: CallId, buy: z.boolean().optional() }),
  // What they said: the reply comes back as a stream (text/event-stream of LiveEvent). `frags`: the browser can play
  // streamed clauses (MediaSource), so Ditto's clips may come as fragments while they render.
  z.object({ action: z.literal("turn"), call_id: CallId, text: z.string().max(2000), frags: z.boolean().optional() }),
  // The call ended: counted (never the words).
  z.object({
    action: z.literal("end"),
    call_id: CallId,
    seconds: z.number().int().min(0).max(24 * 3600).optional(),
    first_audio_ms: z.number().int().min(0).max(120_000).optional(),
    barge_ins: z.number().int().min(0).max(10_000).optional(),
    voice_off: z.boolean().optional(),
    // The live face (lib/live-face): which renderer showed it and for how many seconds, for the spend view.
    face: z.enum(["simli", "musetalk", "ditto"]).optional(),
    face_seconds: z.number().int().min(0).max(24 * 3600).optional(),
  }),
]);

const LIVE_OFF = { error: "live_off", message: "Live calls aren't on right now." };

/**
 * A live call (docs/companions.md, P6; lib/companion-live.ts): warm its face (the call sheet opened), start one (the
 * first minute, a token for the browser's socket to Deepgram), a fresh token, a tick (the minutes that have started), a turn (what they said in; the reply
 * streamed out, each checked piece with its voice), and the end. Accounts only, and only while live calls are on.
 */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const sess = session(req);
  const db = await getDb();
  const refused = await companionRefusal(db, req, sess);
  if (refused) return refused;
  if (!sess.authenticated) return json({ error: "sign_in", message: "Live calls come with a free account. Sign in to call." }, 401, sess);
  const admin = await isAdmin(db, sess.userId);
  if (!liveCallsOn(process.env, { admin, guest: false })) return json(LIVE_OFF, 404, sess);
  const input = parseBody(Action, await readJson(req), "invalid_request");
  const extras = () => extrasState(db, sess.userId);

  if (input.action === "warm") {
    // Sent when the call sheet opens (CompanionCall), never for looking at the thread: that booted a GPU on every view
    // (2026-11-21). Only for those who get the face (warmLiveFace asks), and no more often than calls can start.
    if (!(await overLimit(db, "companion_live_warm", sess.userId, LIVE_START_LIMITS))) {
      warmLiveFace(process.env, await liveFaceWho(db, process.env, { admin, userId: sess.userId }));
    }
    return json({ ok: true }, 200, sess);
  }

  if (input.action === "start") {
    const view = await getThread(db, sess.userId, id);
    if (!view.ok) {
      const { ok: _ok, status, ...body } = view;
      return json(body, status, sess);
    }
    if (view.view.paused || view.view.scene) return json({ error: "not_now", message: "A call can't start here right now." }, 409, sess);
    if (await overLimit(db, "companion_live", sess.userId, LIVE_START_LIMITS)) {
      return json({ error: "rate_limited", message: "That's a lot of calls for now. Take a breather and come back in a bit." }, 429, sess);
    }
    const started = await startLiveCall(db, sess.userId, view.view.id, { buy: input.buy === true });
    if (!started.ok) {
      const { ok: _ok, status, ...body } = started;
      return json({ ...body, extras: await extras() }, status, sess);
    }
    const token = await mintSttToken();
    if (!token) {
      // Deepgram's down or refused the key: nothing's charged, and the call goes the free way (taking turns).
      await endLiveCall(db, { ...started.call, started_at: new Date().toISOString() });
      return json({ error: "live_down", message: "Live calls aren't working right now." }, 503, sess);
    }
    track("companion_call", { stage: "start", live: true });
    const base = requestBase(req);
    // Their face for the call (lib/face-kit.ts), drawn once if they have none, and only for a caller who sees faces (the
    // plan, or an admin), as a call taking turns does: the call doesn't wait for it.
    if ((await companionAllowance(db, sess.userId, new Date(), process.env)).unlimited) inBackground(() => ensureFaceKit(db, view.view.character.id, base, process.env, { follow: true }));
    // A live face (lib/live-face), when it's on for this person and the character has one: a token to open the stream.
    const face = await liveFaceSession(db, view.view.character.id, base, { admin, userId: sess.userId }, { maxSeconds: liveMaxMinutes(process.env) * 60 });
    return json({ call: { id: started.call.id, minutes: started.call.minutes }, stt: { url: sttUrl(process.env, input.lang), ...token }, face, extras: await extras() }, 200, sess);
  }

  const call = await liveCall(db, sess.userId, input.call_id, id);
  if (!call) return json({ error: "not_found", message: "Not found." }, 404, sess);

  if (input.action === "end") {
    const done = await endLiveCall(db, call);
    if (input.face && input.face_seconds) {
      await db.query(`update companion_live_calls set face_provider = $2, face_seconds = greatest(face_seconds, $3) where id = $1`, [call.id, input.face, input.face_seconds]).catch(() => {});
    }
    track("companion_call", {
      stage: "end",
      live: true,
      seconds: input.seconds,
      turns: call.turns,
      minutes: done.minutes,
      first_audio_ms: input.first_audio_ms,
      barge_ins: input.barge_ins,
      voice_off: input.voice_off || undefined,
      refunded: done.refunded || undefined,
      face: input.face,
      face_seconds: input.face && input.face_seconds ? input.face_seconds : undefined,
    });
    return json({ minutes: done.minutes, refunded: done.refunded, extras: await extras() }, 200, sess);
  }

  const charged = await chargeLiveCall(db, call, { buy: input.action === "tick" && input.buy === true });
  if (!charged.ok) {
    const { ok: _ok, status, ...body } = charged;
    return json({ ...body, extras: await extras() }, status, sess);
  }

  if (input.action === "tick") {
    // Every half minute of a call: the renderer's worker stays hot through the call's pauses (for those who get the face).
    warmLiveFace(process.env, await liveFaceWho(db, process.env, { admin, userId: sess.userId }));
    return json({ minutes: charged.minutes, extras: await extras() }, 200, sess);
  }

  if (input.action === "token") {
    // A fresh token is for a dropped line coming back, a few times a call; each one opens speech-to-text that nothing
    // here meters, so a call gets only so many (LIVE_TOKEN_LIMITS), not one per ask, and so does a person across all
    // their calls (LIVE_PERSON_TOKEN_LIMITS).
    if (await overLimit(db, "companion_live_token", call.id, LIVE_TOKEN_LIMITS)) {
      return json({ error: "rate_limited", message: "The line dropped too many times. End the call and start again." }, 429, sess);
    }
    if (await overLimit(db, "companion_live_token_person", sess.userId, LIVE_PERSON_TOKEN_LIMITS)) {
      return json({ error: "rate_limited", message: "The line has dropped a lot today. Take a break from calls and come back later." }, 429, sess);
    }
    const token = await mintSttToken();
    if (!token) return json({ error: "live_down", message: "Live calls aren't working right now." }, 503, sess);
    const view = await getThread(db, sess.userId, id);
    const face = view.ok ? await liveFaceSession(db, view.view.character.id, requestBase(req), { admin, userId: sess.userId }, { maxSeconds: liveMaxMinutes(process.env) * 60 }) : null;
    return json({ stt: { url: sttUrl(process.env, input.lang), ...token }, face, minutes: charged.minutes }, 200, sess);
  }

  // A turn: the same limits, count and checks as a message said on a call (send with `call`), then the reply streamed.
  if (await overLimit(db, "companion", sess.userId, COMPANION_LIMITS)) {
    return json({ error: "rate_limited", message: "That's a lot of talking for now. Take a breather and come back in a bit." }, 429, sess);
  }
  const ticket = await takeReply(db, sess.userId, new Date(), process.env);
  if (!ticket.ok) return json({ error: ticket.error, message: ticket.message, allowance: ticket.allowance }, ticket.status, sess);
  const took = await liveTurnIn(db, sess.userId, id, input.text);
  if (!took.ok) {
    await giveBackReply(db, sess.userId, ticket);
    const { ok: _ok, status, ...body } = took;
    return json(body, status, sess);
  }
  const voice = auraVoiceFor(took.turn.character);
  // A live face that comes as clips (lib/live-face: MuseTalk from the bundle, Ditto from the portrait), when it's on
  // for this person and the character's is ready.
  const clips = await liveFaceClips(db, took.turn.character.id, requestBase(req), { admin, userId: sess.userId });
  const stop = new AbortController();
  req.signal?.addEventListener("abort", () => stop.abort());
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: LiveEvent) => {
        if (stop.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
        } catch {
          stop.abort(); // the browser has gone
        }
      };
      // Their voice: one piece at a time, in order, while the model writes the next ones.
      const queue: { i: number; text: string }[] = [];
      const waiting: { wake: (() => void) | null } = { wake: null };
      let written = false;
      let voiceOn = true;
      let chars = 0;
      // Each voiced piece as a clip of the face saying it. MuseTalk: all rendering at once from the moment each piece's
      // voice is in (a clip takes about half its length to render; one after another fell behind the voice), the idle
      // motion carrying on from piece to piece: each starts where the one before ends, known ahead from the voice's
      // length (framesOfPcm counts as the worker does). Ditto: one chain, each clause continuing the motion of the one
      // before (lib/live-face/ditto.ts DittoChain), the last easing back to the portrait (`end_frame` 0: the loop's
      // first frame). The browser holds each piece's voice for its clip and settles on clips or the plain voice for the
      // whole reply by the first piece's; `video_fail` lets it play that piece plain.
      let cursor = 0;
      const clipJobs: Promise<void>[] = [];
      // Streamed when the browser can play fragments (and LIVE_FACE_FRAGS isn't 0): a clause's first frames reach the
      // browser while the rest render, and the next clause's job is queued the moment this one's motion is done.
      const streamed = input.action === "turn" && input.frags === true && process.env.LIVE_FACE_FRAGS !== "0";
      const chainFail = (i: number, err: unknown) => {
        if (!stop.signal.aborted) console.error(`[companion-live] ditto clip ${i}: ${err instanceof Error ? err.message.slice(0, 160) : "unknown"}`);
        send({ type: "video_fail", i });
      };
      const chain =
        clips?.provider === "ditto"
          ? new DittoChain(
              clips.runpod,
              clips.source_url,
              LIVE_AUDIO_RATE,
              streamed
                ? {
                    start: (i, info) => send({ type: "video_start", i, frames: info.frames, width: info.width, height: info.height }),
                    frag: (i, seq, bytes) => send({ type: "video_frag", i, seq, b64: bytes.toString("base64") }),
                    end: (i, info) => send({ type: "video_end", i, frames: info.frames }),
                    fail: chainFail,
                  }
                : {
                    clip: (c) => send({ type: "video", i: c.i, mp4: c.mp4, frames: c.frames, end_frame: 0 }),
                    fail: chainFail,
                  },
              { signal: stop.signal },
            )
          : null;
      const clipFor = (i: number, pcm: Buffer, text: string) => {
        if (!clips || !pcm.length || stop.signal.aborted) return;
        if (chain) {
          // The clause's words pick the expression it's spoken in (a laugh, a gasp, sorrow; else neutral).
          chain.add(i, pcm, { emo: emoFor(text) });
          return;
        }
        if (clips.provider !== "musetalk") return;
        const start = cursor;
        cursor += framesOfPcm(pcm.length, LIVE_AUDIO_RATE);
        clipJobs.push(
          (async () => {
            try {
              const out = await speakClip(clips.runpod, { bundle_key: clips.bundle_key, pcm, rate: LIVE_AUDIO_RATE, start_frame: start }, { signal: stop.signal });
              send({ type: "video", i, mp4: out.video_b64, frames: out.frames, end_frame: out.next_frame, cycle: out.cycle });
            } catch (err) {
              if (!stop.signal.aborted) console.error(`[companion-live] clip ${i}: ${err instanceof Error ? err.message.slice(0, 160) : "unknown"}`);
              send({ type: "video_fail", i });
            }
          })(),
        );
      };
      const voicing = (async () => {
        for (;;) {
          while (!queue.length) {
            if (written || stop.signal.aborted) return;
            await new Promise<void>((ok) => (waiting.wake = ok));
            waiting.wake = null;
          }
          const piece = queue.shift()!;
          if (!voiceOn || stop.signal.aborted) continue;
          try {
            const body = await speakAura(piece.text, voice, { signal: stop.signal });
            chars += piece.text.length;
            const heard: Buffer[] = [];
            await pump(body, (pcm) => {
              if (clips) heard.push(Buffer.from(pcm, "base64"));
              send({ type: "audio", i: piece.i, pcm, rate: LIVE_AUDIO_RATE });
            });
            send({ type: "audio_end", i: piece.i });
            clipFor(piece.i, Buffer.concat(heard), piece.text);
          } catch (err) {
            if (stop.signal.aborted) return;
            voiceOn = false;
            console.error(`[companion-live] voice failed: ${err instanceof Error ? err.message.slice(0, 120) : "unknown"}`);
            send({ type: "voice_off", message: "their voice dropped out" });
          }
        }
      })();
      let n = 0;
      // With clips the pieces are shaped for the clips: a long piece goes as its clauses (a clip can't render until its
      // whole voice is in and takes about half its length, so a long sentence after a short one left the face waiting
      // for it), and a very short first piece ("Hey.") waits a moment for the next and goes with it (its clip would be
      // over before the next was ready: a pause right after the first word): lib/live-face-shared clausesOf.
      let shortFirst: { text: string; timer: ReturnType<typeof setTimeout> } | null = null;
      const sayPiece = (text: string) => {
        const parts = clips ? clausesOf(text) : [text];
        for (const part of parts) {
          const i = n++;
          send({ type: "say", i, text: part });
          chain?.expect(i);
          queue.push({ i, text: part });
        }
        waiting.wake?.();
      };
      const flushShortFirst = () => {
        if (!shortFirst) return;
        clearTimeout(shortFirst.timer);
        const t = shortFirst.text;
        shortFirst = null;
        sayPiece(t);
      };
      const r = await liveReply(db, took.turn, {
        say: (text) => {
          if (clips && n === 0 && !shortFirst && text.trim().length < SHORT_FIRST_PIECE) {
            shortFirst = { text, timer: setTimeout(flushShortFirst, SHORT_FIRST_WAIT_MS) };
            return;
          }
          if (shortFirst) {
            clearTimeout(shortFirst.timer);
            const head = shortFirst.text;
            shortFirst = null;
            sayPiece(`${head} ${text}`);
            return;
          }
          sayPiece(text);
        },
        signal: stop.signal,
      }).catch((err: unknown): Awaited<ReturnType<typeof liveReply>> => {
        console.error(`[companion-live] reply failed: ${err instanceof Error ? err.message.slice(0, 160) : "unknown"}`);
        return { ok: false, status: 500, error: "internal_error", message: "That didn't work. Try again in a moment." };
      });
      flushShortFirst();
      written = true;
      waiting.wake?.();
      await voicing;
      chain?.finish();
      await Promise.allSettled(clipJobs);
      await chain?.done();
      if (!r.ok || !r.id) await giveBackReply(db, sess.userId, ticket);
      if (r.ok) {
        await countLiveTurn(db, call.id, chars);
        const allowance = await companionAllowance(db, sess.userId);
        send({ type: "done", id: r.id, text: r.text, left: allowance.unlimited ? null : allowance.left });
        inBackground(() => companionFollowUp(db, id));
      } else {
        send({ type: "fail", status: r.status, error: r.error, message: r.message });
      }
      try {
        controller.close();
      } catch {
        // Already closed (the browser went).
      }
    },
    cancel() {
      stop.abort();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store, no-transform",
      "x-accel-buffering": "no",
    },
  });
});

/** Aura's audio as it comes, in base64 pieces of whole samples (an odd byte waits for the next chunk), at least 0.1 s each after the first. */
async function pump(body: ReadableStream<Uint8Array>, out: (pcm: string) => void): Promise<void> {
  const reader = body.getReader();
  let held = Buffer.alloc(0);
  let first = true;
  const MIN = LIVE_AUDIO_RATE / 5; // bytes: 0.1 s of 16-bit samples
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (value?.length) held = Buffer.concat([held, Buffer.from(value)]);
      const ready = held.length - (held.length % 2);
      if (ready > 0 && (first || ready >= MIN || done)) {
        out(held.subarray(0, ready).toString("base64"));
        held = held.subarray(ready);
        first = false;
      }
      if (done) break;
    }
  } finally {
    reader.releaseLock();
  }
}

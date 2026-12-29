/**
 * Audition tapes (David, 2026-11-29: "build the clip and open casting"): a short clip of one of a person's own
 * characters talking to the camera, like a dating show's casting tape, in their own voice. It is the thing a creator
 * gets within minutes of making a character, can post anywhere, and (lib/auditions.ts) enters next month's casting with.
 * This is the filming half; lib/audition-tape-read.ts reads what's been filmed.
 *
 * **How one is made.** One call to a video model that draws the whole scene from references: the character's approved
 * PG portrait and a few seconds of their Aura voice (the voice their calls use), with a prompt that sets the casting
 * studio, the shots and the line. The 2026-11-29 test (docs/audition-tapes.md) found the model keeps the face and
 * outfit across cuts, says the scripted line word for word, and holds a voice it was given a sample of. The job is
 * queued at the model and its links kept in the row, so any later request can collect it (`collectTape`): a deploy
 * mid-render doesn't lose a clip that was paid for.
 *
 * **What it's held to.** Only the owner (or an admin) films one, of a character whose public sheet is PG and whose
 * portrait is approved. The words are the sheet's own (name, three traits, what they want; never the dealbreaker, which
 * is the quiz's answer) or the owner's, held to the PG Studio's word check. The model's own safety checker stays on,
 * and because the scene is drawn fresh (unlike a cast intro, which animates a checked portrait) three frames of every
 * clip go through the show's PG picture check before it is kept; a check that can't run keeps nothing. Every kept clip
 * carries the machine-readable AI mark (lib/object-store.ts keepBytes) and a banner that says where to vote and that
 * it's AI-made (lib/audition-tape-banner.ts).
 *
 * **What it costs.** About 5¢ a second at the model (480p). Each person's first tape (10 s) is free; after that a take
 * is bought tokens (lib/audition-tape-shared.ts), given back when nothing comes through. Two ceilings in dollars, a UTC
 * day's and a month's, for each pool (`free`: what the show gives away; `paid`: what tokens bought), held atomically
 * before a take is queued and settled to what it really cost, as lib/date-film.ts does.
 *
 * AUDITION_TAPES=0 turns it off; AUDITION_TAPES=admins keeps it to admins.
 */
import { randomUUID } from "node:crypto";
import { isAdmin } from "./admins";
import { checkRating } from "./adult/moderation";
import { adultKeys } from "./adult/settings";
import { refundBoughtTokens, spendBoughtTokens } from "./allowance";
import { track } from "./analytics";
import { tapeBannerPng } from "./audition-tape-banner";
import {
  freeTapeUsed,
  oneLine,
  TAPE_COLS,
  TAPE_USD_PER_SECOND,
  tapeBudgets,
  tapeCost,
  tapeLineFor,
  tapeNeedsFace,
  tapeSheetBlock,
  TAPES_OFF,
  tapeSpent,
  tapesOpenTo,
  tapeView,
  tapeWords,
  type TapePool,
  type TapeRow,
} from "./audition-tape-read";
import { TAPE_TOKENS, tapeUrl, type TapeSeconds, type TapeStatus, type TapeView } from "./audition-tape-shared";
import { type Character, loadCharacter } from "./character";
import { auraVoiceFor, speakAura } from "./companion-live";
import { wavOf, wavPcm } from "./date-film-wav";
import type { Db } from "./db";
import { falCancel, falCheck, falSubmit, falVideo } from "./live-face/renderers";
import { frameAt, overlayVideo, videoDuration } from "./media-tools/ffmpeg";
import { notify } from "./notifications";
import { keepBytes } from "./object-store";
import { checkPgPictureText } from "./safety";
import { msg, told, type Told, type Vars } from "./i18n/translate";
import { soft } from "./soft";
import { faceReference, pgSubject } from "./studio/pg";

type Env = Record<string, string | undefined>;

/** The model (fal.ai's id): Wan 3.0 drawing a scene from reference pictures and sound. */
export const TAPE_MODEL = "alibaba/wan-3.0/reference-to-video";

/* ------------------------------------------------- the ceilings ------------------------------------------------- */

const dayOf = (now: Date) => now.toISOString().slice(0, 10);
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

export type TapeHold = { day: string; pool: TapePool; held: number };

/**
 * Holds `usd` of a pool's day and month, atomically: null when either ceiling would be passed (nothing is held). One
 * statement, so two requests can't both take the last of a day (lib/date-film.ts holdFilmBudget).
 */
export async function holdTapeBudget(db: Db, pool: TapePool, usd: number, now: Date = new Date(), env: Env = process.env): Promise<TapeHold | null> {
  const { day: dayCap, month: monthCap } = tapeBudgets(pool, env);
  const held = round6(usd);
  if (!(held > 0) || held > dayCap || held > monthCap) return null;
  const day = dayOf(now);
  await db.query(`insert into audition_tape_spend (day, pool) values ($1, $2) on conflict (day, pool) do nothing`, [day, pool]);
  const { rows } = await db.query(
    `update audition_tape_spend set usd = round((usd + $3::float8)::numeric, 6)::float8, items = items + 1
      where day = $1 and pool = $2 and usd + $3::float8 <= $4::float8
        and (select coalesce(sum(usd), 0) from audition_tape_spend where pool = $2 and day like $5) + $3::float8 <= $6::float8
      returning usd`,
    [day, pool, held, dayCap + 1e-9, `${day.slice(0, 7)}-%`, monthCap + 1e-9],
  );
  return rows.length ? { day, pool, held } : null;
}

/** Books what a held tape really cost in place of what it held (0: it was never made). */
export async function settleTapeBudget(db: Db, hold: TapeHold, spent: number): Promise<void> {
  await db.query(
    `update audition_tape_spend set usd = greatest(0, round((usd - $3::float8 + $4::float8)::numeric, 6))::float8,
            items = greatest(0, items - (case when $4::float8 > 0 then 0 else 1 end))
      where day = $1 and pool = $2`,
    [hold.day, hold.pool, hold.held, round6(Math.max(0, spent))],
  );
}

/* ------------------------------------------------- the prompt ------------------------------------------------- */

/** The line cut into as many parts as the take has shots, at sentence ends where it can, each part about as long. */
export function tapeParts(line: string, shots: number): string[] {
  const pieces = (line.match(/[^.!?…]+[.!?…]+["')\]]?\s*|[^.!?…]+$/g) ?? [line]).map((p) => p.trim()).filter(Boolean);
  if (shots <= 1 || pieces.length <= 1) return [line, ...Array<string>(Math.max(0, shots - 1)).fill("")];
  const out = Array<string>(shots).fill("");
  const share = line.length / shots;
  let at = 0;
  for (const piece of pieces) {
    // The next shot once this one has its share, as long as a shot is left for what remains.
    if (out[at] && out[at].length + piece.length / 2 > share && at < shots - 1) at += 1;
    out[at] = out[at] ? `${out[at]} ${piece}` : piece;
  }
  return out;
}

/** A sentence of nothing in particular, for the model to hear their voice in (the line itself is the model's to say). */
export const TAPE_VOICE_SAMPLE = "Hi there. It's really good to be here tonight. I've been looking forward to this all week, honestly.";
/** The most of a voice sample the model is sent (it takes 15 seconds of reference sound in all). */
const VOICE_SAMPLE_MAX_S = 9;

const SHOT_SECONDS = 5;
const SHOTS: readonly string[] = [
  "Medium close-up, the camera slowly pushing in. They look straight into the lens.",
  "Hard cut. A closer shot from slightly to one side. They glance away, then back to the lens.",
  "Hard cut. Medium shot from the front. They lean in a little, hands moving as they talk.",
  "Hard cut. Close-up. They hold the lens, then smile.",
];

/**
 * What the model is told: the casting studio, the person from the portrait kept exactly, the shots (five seconds each,
 * the form Wan's own prompt guide gives) and the line cut across them, in quotes after "They say:".
 */
export function tapePrompt(c: Character, line: string, seconds: TapeSeconds, voiced: boolean): string {
  const s = pgSubject(c);
  const who = `a ${s.age}-year-old ${s.noun}${s.look ? `, ${s.look}` : ""}`;
  const manner = c.persona.traits.map(oneLine).filter(Boolean).slice(0, 3).join(", ");
  const inCharacter = manner && checkPgPictureText({ manner }).ok ? ` They come across as ${manner}.` : "";
  const shots = Math.max(1, Math.round(seconds / SHOT_SECONDS));
  const parts = tapeParts(line, shots);
  const voice = voiced ? " Voice timbre reference Audio 1." : "";
  const body = parts.map((part, k) => {
    const said = part ? ` They say: "${part}"${voice}` : " They say nothing in this shot: a small smile at the camera.";
    return `Shot ${k + 1} [${k * SHOT_SECONDS}-${(k + 1) * SHOT_SECONDS}s] ${SHOTS[k % SHOTS.length]}${said}`;
  });
  return [
    `A casting tape for a dating show, in the same visual style as the portrait in Image 1. The person in Image 1 (${who}) sits on a stool in a small casting studio: a plain warm backdrop, soft key light, one red rose in a slim vase on a table beside them.${inCharacter}`,
    `Keep their face, hair and outfit exactly as in Image 1 in every shot. One adult, fully clothed, alone in the frame.${voiced ? " They always speak with the voice timbre of Audio 1." : ""} Lip sync.`,
    ...body,
    "Sound: a quiet room and their voice, no music. No subtitles, no captions, no on-screen text, no logo, no other people.",
  ].join("\n");
}

/** What goes to the model. */
export function tapeInput(o: { prompt: string; face: string; voice: string | null; seconds: TapeSeconds }): Record<string, unknown> {
  return {
    prompt: o.prompt,
    reference_image_urls: [o.face],
    ...(o.voice ? { reference_audio_urls: [o.voice] } : {}),
    resolution: "480p",
    aspect_ratio: "9:16",
    duration: o.seconds,
    audio: true,
    // The prompt is already in the model's own form, and a rewrite could change the words they say.
    enable_prompt_expansion: false,
  };
}

/* ------------------------------------------------- filming ------------------------------------------------- */

/**
 * A refusal's status: a 4xx, always. A 502, 503 or 504 from the app doesn't reach the person as written on this hosting
 * (docs/hosting.md "Answers that don't arrive"): DigitalOcean's proxy answers 504 for an app's 503 and Cloudflare swaps
 * an origin's 502 or 504 for its own page, so the words are lost and the panel can only say "Something went wrong".
 * Found on production on 2026-11-30: `check_down` left the app as a 503 and arrived as a 504. "Not right now" is a 409,
 * "used up for now" a 429.
 */
type RefusalStatus = 402 | 404 | 409 | 422 | 429;
export type TapeFail = { ok: false; status: RefusalStatus; error: string } & Told;
export type TapeStart = { ok: true; tape: TapeView } | TapeFail;
const fail = (status: RefusalStatus, error: string, of: string, slots?: Vars): TapeFail => ({ ok: false, status, error, ...told({ of, with: slots }) });
const stillFilming = (name: string): TapeFail => fail(409, "tape_in_progress", msg("{name}'s tape is still being filmed. It takes a few minutes."), { name });

const holdOf = (r: Pick<TapeRow, "hold_day" | "pool" | "held_usd">): TapeHold | null => (r.hold_day && r.held_usd > 0 ? { day: r.hold_day, pool: r.pool, held: Number(r.held_usd) } : null);

/** A take that isn't going to be a clip: its status, its tokens back, and what it held settled to what was spent. */
async function endTape(db: Db, r: TapeRow, status: "failed" | "refused", why: string, spent = 0): Promise<void> {
  const { rows } = await db.query(
    `update audition_tapes set status = $2, error = $3, cost_usd = $4, collecting_at = null, updated_at = now() where id = $1 and status = 'making' returning id`,
    [r.id, status, why.slice(0, 300), round6(spent)],
  );
  if (!rows.length) return;
  if (r.tokens > 0) await refundBoughtTokens(db, r.owner_id, r.tokens).catch(soft("audition tape: refund"));
  const hold = holdOf(r);
  if (hold) await settleTapeBudget(db, hold, spent).catch(soft("audition tape: settle"));
  track("tape_failed", { why: status });
}

async function collect(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  const reader = stream.getReader();
  const parts: Buffer[] = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (value?.length) parts.push(Buffer.from(value));
    if (done) break;
  }
  return Buffer.concat(parts);
}

/**
 * A few seconds of the character's voice as a file the model can read, or null when Aura can't be reached (the tape is
 * then filmed in a voice the model picks). Aura streams its WAV with no length in the header, so it is written again.
 */
export async function voiceSample(c: Pick<Character, "id" | "pronouns">, env: Env = process.env): Promise<{ voice: string; uri: string } | null> {
  const voice = auraVoiceFor(c);
  try {
    const wav = wavPcm(await collect(await speakAura(TAPE_VOICE_SAMPLE, voice, { container: "wav", env })));
    if (!wav?.pcm.length) return null;
    const most = VOICE_SAMPLE_MAX_S * wav.rate * wav.channels * 2;
    const pcm = wav.pcm.subarray(0, Math.min(wav.pcm.length, most - (most % (wav.channels * 2))));
    return { voice, uri: `data:audio/wav;base64,${wavOf(pcm, wav.rate, wav.channels).toString("base64")}` };
  } catch {
    return null;
  }
}

/**
 * Starts a tape: who may, what it costs them, the day's ceiling held, the row made, the job queued at the model. It
 * returns as soon as the job is queued (a few seconds); the clip lands minutes later through `collectTape`.
 * `overFreeLimit` is the route's own limit on free tapes from one connection, asked only when this one would be free.
 */
export async function startTape(
  db: Db,
  who: { userId: string; overFreeLimit?: () => Promise<boolean> },
  characterId: string,
  input: { seconds: TapeSeconds; words?: string | null },
  baseUrl: string,
  env: Env = process.env,
  now: Date = new Date(),
): Promise<TapeStart> {
  const open = tapesOpenTo(env);
  const [admin, c] = await Promise.all([isAdmin(db, who.userId), loadCharacter(db, characterId, who.userId)]);
  if (!c || (c.ownerId !== who.userId && !admin)) return fail(404, "character_not_found", msg("No character of yours with that id."));
  if (open === "nobody" || (open === "admins" && !admin)) return fail(409, "tapes_off", TAPES_OFF.of);
  const blocked = tapeSheetBlock(c);
  if (blocked) return fail(409, "sheet_not_pg", blocked.of, blocked.with);
  const seconds = input.seconds;
  let line: string;
  const own = Boolean(input.words?.trim());
  if (own) {
    const w = tapeWords(input.words!, seconds);
    if (!w.ok) return { ...w, status: 422, error: "words_refused" };
    line = w.line;
  } else {
    line = tapeLineFor(c, seconds);
  }
  const face = await faceReference(db, c, baseUrl);
  if (!face) {
    const why = tapeNeedsFace(c.name);

    return fail(409, "no_portrait", why.of, why.with);
  }
  const apiKey = (await adultKeys(db, env).catch(soft("audition tape: keys", { fal: null as string | null }))).fal;
  if (!apiKey) return fail(409, "not_set_up", msg("Audition tapes aren't set up on this server yet."));
  // One at a time a character. A take that has landed since is collected by the panel's own asking (collectTape) before
  // its owner can press the button again.
  const going = (await db.query<{ id: string }>(`select id from audition_tapes where character_id = $1 and status = 'making'`, [characterId])).rows[0];
  if (going) return stillFilming(c.name);
  // Every take ends at the picture check (collectTape), and the model is paid before it. So the checker is asked first,
  // about the portrait the take is filmed from, before anything is held, charged or queued:
  // - it can't answer (its key out of credit or over its limit, the service down): a take would cost its price and keep
  //   nothing, so none starts until it's back;
  // - it doesn't read the portrait as PG (or as an adult): a clip of that same picture wouldn't pass either, and nothing
  //   is filmed from a picture the show's own check turns down.
  const portrait = await checkRating(db, face);
  if (!portrait.ok && !portrait.checked) {
    console.error(`[audition-tape] not filming ${characterId}: ${portrait.reason}`);
    track("tape_failed", { why: "check_down" });
    return fail(409, "check_down", msg("Audition tapes are paused for the moment: the picture check every tape goes through isn't answering. Nothing was charged. Try again later."));
  }
  if (!portrait.ok || portrait.rating !== "pg") {
    console.error(`[audition-tape] not filming ${characterId}: its portrait, ${portrait.ok ? `rated ${portrait.rating}` : portrait.reason}`);
    return fail(409, "portrait_not_pg", msg("{name}'s portrait didn't pass the picture check every tape goes through, and a tape is filmed from that portrait. Give them a new portrait, then film it. Nothing was charged."), { name: c.name });
  }

  const free = !admin && seconds === 10 && !(await freeTapeUsed(db, who.userId));
  const tokens = admin || free ? 0 : TAPE_TOKENS[seconds];
  const pool: TapePool = tokens > 0 ? "paid" : "free";
  if (free && who.overFreeLimit && (await who.overFreeLimit())) {
    return fail(429, "free_limit", msg("That's the free tapes for this connection today. Film one now for {n} tokens, or come back tomorrow."), { n: TAPE_TOKENS[seconds] });
  }
  const hold = await holdTapeBudget(db, pool, tapeCost(seconds), now, env);
  if (!hold) {
    return pool === "free" && !admin
      ? fail(429, "free_gone", msg("Today's free tapes are all filmed. Come back tomorrow, or film one now for {n} tokens."), { n: TAPE_TOKENS[seconds] })
      : fail(429, "busy", msg("The studio is booked out for today. Try again tomorrow."));
  }
  if (tokens > 0 && !(await spendBoughtTokens(db, who.userId, tokens))) {
    await settleTapeBudget(db, hold, 0);
    return fail(402, "needs_tokens", msg("A {seconds}-second tape is {n} tokens. Get more on the shop page."), { seconds, n: tokens });
  }
  const undo = async () => {
    if (tokens > 0) await refundBoughtTokens(db, who.userId, tokens).catch(soft("audition tape: refund"));
    await settleTapeBudget(db, hold, 0).catch(soft("audition tape: settle"));
  };

  const id = randomUUID();
  const sample = await voiceSample(c, env);
  const prompt = tapePrompt(c, line, seconds, Boolean(sample));
  try {
    await db.query(
      `insert into audition_tapes (id, character_id, owner_id, status, seconds, line, own_words, voice, model, prompt, tokens, free, pool, hold_day, held_usd)
       values ($1, $2, $3, 'making', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [id, characterId, who.userId, seconds, line, own, sample?.voice ?? null, TAPE_MODEL, prompt, tokens, free, pool, hold.day, hold.held],
    );
  } catch {
    // Two requests at once: the other one's row holds the place (audition_tapes_one_making).
    await undo();
    return stillFilming(c.name);
  }
  try {
    const job = await falSubmit(apiKey, TAPE_MODEL, tapeInput({ prompt, face, voice: sample?.uri ?? null, seconds }));
    await db.query(`update audition_tapes set request_id = $2, status_url = $3, response_url = $4, updated_at = now() where id = $1`, [id, job.request_id, job.status_url, job.response_url]);
  } catch (err) {
    const why = err instanceof Error ? err.message : "error";
    console.error(`[audition-tape] ${id} not queued: ${why.slice(0, 200)}`);
    await db.query(`update audition_tapes set status = 'failed', error = $2, updated_at = now() where id = $1`, [id, why.slice(0, 300)]);
    await undo();
    track("tape_failed", { why: "failed" });
    return fail(409, "not_queued", msg("The studio couldn't take that just now. Nothing was charged; try again in a minute."));
  }
  track("tape_started", { seconds, free, own_words: own });
  const row = (await db.query<TapeRow>(`select ${TAPE_COLS} from audition_tapes where id = $1`, [id])).rows[0];
  return { ok: true, tape: tapeView(row) };
}

/* ------------------------------------------------- collecting ------------------------------------------------- */

/** A take queued this long ago with no clip is given up on: the slowest of the tests took four minutes. */
export const TAPE_TIMEOUT_MS = 15 * 60_000;
/** A row with no job this long after it was made lost its request before the model heard of it. */
const UNQUEUED_LOST_MS = 3 * 60_000;
/** Another request's collecting is left alone for this long. */
const COLLECTING_S = 4 * 60;
/** Where the banner sits: under the top strip a video app covers with its own tabs, clear of the face. */
const BANNER = { width: 0.9, top: 0.075 };

/** What collecting does with the clip's bytes, so tests can stand in for ffmpeg. */
export type TapeTools = {
  /** Three frames of the clip (start, middle, end) as PNGs, for the picture check. */
  frames: (mp4: Buffer) => Promise<Buffer[]>;
  /** The clip with the banner laid over it. */
  brand: (mp4: Buffer) => Promise<Buffer>;
};

const FFMPEG_TOOLS: TapeTools = {
  frames: async (mp4) => {
    const d = await videoDuration(mp4);
    return Promise.all([0.12, 0.5, 0.88].map(async (f) => (await frameAt(mp4, d * f)).png));
  },
  brand: (mp4) => overlayVideo(mp4, tapeBannerPng(), BANNER),
};

/**
 * Asks after a tape that's being filmed and, when the model is done, checks it, brands it and keeps it. Safe to call
 * from any number of requests at once: one of them takes the row (`collecting_at`) and the rest see it as still going.
 * A take the model failed, one the picture check turns down, or one that never arrives ends here too, with its tokens
 * back. Runs ffmpeg, so only from a route that ships it (next.config.ts outputFileTracingIncludes).
 */
export async function collectTape(db: Db, id: string, env: Env = process.env, now: Date = new Date(), tools: TapeTools = FFMPEG_TOOLS): Promise<TapeView | null> {
  const read = async () => (await db.query<TapeRow>(`select ${TAPE_COLS} from audition_tapes where id = $1`, [id])).rows[0] ?? null;
  const claimed = (
    await db.query<TapeRow>(
      `update audition_tapes set collecting_at = $2 where id = $1 and status = 'making' and (collecting_at is null or collecting_at < $2::timestamptz - interval '${COLLECTING_S} seconds')
       returning ${TAPE_COLS}`,
      [id, now.toISOString()],
    )
  ).rows[0];
  if (!claimed) {
    const r = await read();
    return r ? tapeView(r) : null;
  }
  const r = claimed;
  const asItIs = async () => tapeView((await read()) ?? r);
  const release = () => db.query(`update audition_tapes set collecting_at = null where id = $1 and status = 'making'`, [id]).catch(soft("audition tape: release"));
  const age = now.getTime() - new Date(r.created_at).getTime();
  const late = age > TAPE_TIMEOUT_MS;
  try {
    if (!r.status_url || !r.response_url) {
      if (age > UNQUEUED_LOST_MS) await endTape(db, r, "failed", "lost before the studio heard of it");
      else await release();
      return asItIs();
    }
    const apiKey = (await adultKeys(db, env).catch(soft("audition tape: keys", { fal: null as string | null }))).fal;
    if (!apiKey) {
      if (late) await endTape(db, r, "failed", "no key to collect it with");
      else await release();
      return asItIs();
    }
    const job = { status_url: r.status_url, response_url: r.response_url };
    let answer: Awaited<ReturnType<typeof falCheck>>;
    try {
      answer = await falCheck(apiKey, job);
    } catch (err) {
      const why = err instanceof Error ? err.message : "error";
      // The job's own failure is final (its result is an error); anything else is the network, tried again next time.
      if (why.startsWith("fal.ai result") || late) await endTape(db, r, "failed", why);
      else await release();
      return asItIs();
    }
    if (!answer.done) {
      if (late) {
        await falCancel(apiKey, job);
        await endTape(db, r, "failed", "the studio took too long");
      } else await release();
      return asItIs();
    }
    // From here the model has been paid: whatever happens, the take cost its price.
    const spent = round6(r.seconds * TAPE_USD_PER_SECOND);
    const mp4 = await falVideo(answer.output);
    const frames = await tools.frames(mp4);
    for (const png of frames) {
      const v = await checkRating(db, { base64: png.toString("base64"), mime: "image/png" });
      if (v.ok && v.rating === "pg") continue;
      // No verdict (the checker is down) keeps nothing and is asked again; a verdict that isn't PG ends the take.
      if (!v.ok && !v.checked && !late) {
        console.error(`[audition-tape] ${id} waits: ${v.reason}`);
        await release();
        return asItIs();
      }
      await endTape(db, r, v.ok || v.checked ? "refused" : "failed", v.ok ? `the check rated it ${v.rating}` : v.reason, spent);
      return asItIs();
    }
    const branded = await tools.brand(mp4).catch((err: unknown) => {
      console.error(`[audition-tape] kept ${id} without its banner: ${err instanceof Error ? err.message.slice(0, 200) : "error"}`);
      return mp4;
    });
    const stored = await keepBytes("intros", `tape-${id}`, branded, "video/mp4");
    const kept = await db.query(
      `update audition_tapes set status = 'ready', mime = 'video/mp4', object_key = $2, data = $3, cost_usd = $4, error = null, collecting_at = null, ready_at = now(), updated_at = now()
        where id = $1 and status = 'making' returning id`,
      [id, stored.object_key, stored.data, spent],
    );
    if (kept.rows.length) {
      const hold = holdOf(r);
      if (hold) await settleTapeBudget(db, hold, spent).catch(soft("audition tape: settle"));
      track("tape_ready", { seconds: r.seconds, free: r.free });
      const name = (await db.query<{ name: string }>(`select name from characters where id = $1`, [r.character_id])).rows[0]?.name ?? "Your character";
      await notify(db, r.owner_id, { kind: "audition", title: `🎬 ${name}'s audition tape is ready`, body: "Watch it, download it and post it to get votes.", link: `/characters/${r.character_id}#tape` });
    }
    return asItIs();
  } catch (err) {
    // The download, a frame or the store: tried again next time, until the take is too old to wait for.
    const why = err instanceof Error ? err.message : "error";
    console.error(`[audition-tape] ${id} not collected${late ? "" : " yet"}: ${why.slice(0, 200)}`);
    if (late) await endTape(db, r, "failed", why);
    else await release();
    return asItIs();
  }
}

/** Follows a queued tape to its end (the route's background work): asks every few seconds for as long as a take can take. */
export async function followTape(db: Db, id: string, env: Env = process.env, opts: { everyMs?: number; tools?: TapeTools } = {}): Promise<void> {
  const until = Date.now() + TAPE_TIMEOUT_MS + 60_000;
  for (;;) {
    await new Promise((ok) => setTimeout(ok, opts.everyMs ?? 6000));
    const t = await collectTape(db, id, env, new Date(), opts.tools).catch(soft("audition tape: follow", null));
    if (!t || t.status !== "making" || Date.now() > until) return;
  }
}

/* ------------------------------------------------- the admin's eye ------------------------------------------------- */

/** What tapes have cost and made: the pools against their ceilings, and the latest takes with why any failed. */
export async function tapeStatus(db: Db, now: Date = new Date(), env: Env = process.env) {
  const [spent, { rows }] = await Promise.all([
    tapeSpent(db, now),
    db.query<{ id: string; character_id: string; name: string; status: TapeStatus; seconds: number; free: boolean; tokens: number; cost_usd: number | null; error: string | null; created_at: Date }>(
      `select t.id, t.character_id, c.name, t.status, t.seconds, t.free, t.tokens, t.cost_usd, t.error, t.created_at
         from audition_tapes t join characters c on c.id = t.character_id order by t.created_at desc limit 40`,
    ),
  ]);
  return {
    open_to: tapesOpenTo(env),
    model: TAPE_MODEL,
    usd_per_second: TAPE_USD_PER_SECOND,
    free: { ...spent.free, ceilings: tapeBudgets("free", env) },
    paid: { ...spent.paid, ceilings: tapeBudgets("paid", env) },
    latest: rows.map((r) => ({ ...r, url: r.status === "ready" ? tapeUrl(r.id) : null, created_at: new Date(r.created_at).toISOString() })),
  };
}

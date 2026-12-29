import { z } from "zod";
import { turnAway } from "@/app/api/refusal";
import { TAPE_LENGTHS } from "@/lib/audition-tape-shared";
import { collectTape, followTape, startTape } from "@/lib/audition-tape";
import { tapeState } from "@/lib/audition-tape-read";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { askedT } from "@/lib/i18n/server";
import { overLimit, visitorKey } from "@/lib/limits";
import { inBackground } from "@/lib/sets";
import { soft } from "@/lib/soft";
import { requestBase } from "@/lib/site";

type Ctx = { params: Promise<{ id: string }> };

export const dynamic = "force-dynamic";

/** Free tapes from one connection: enough for a household, too few to drain the day's free ones from fresh cookies. */
const FREE_LIMITS = { perHour: 2, perDay: 3 };

/**
 * The owner's audition tapes of this character (lib/audition-tape.ts): what's been filmed, what's being filmed and what
 * the next take costs. While one is in the making this is also what lands it: each ask checks on the job at the model
 * and, once it's done, checks, brands and keeps the clip (this route ships ffmpeg for that, next.config.ts).
 */
export const GET = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const sess = session(req);
  if (sess.isNew) return json({ error: "character_not_found" }, 404);
  const db = await getDb();
  const t = askedT(req);
  let state = await tapeState(db, sess.userId, id, t);
  if (!state) return json({ error: "character_not_found" }, 404, sess);
  if (state.making) {
    await collectTape(db, state.making.id).catch(soft("audition tape: collect", null));
    state = (await tapeState(db, sess.userId, id, t)) ?? state;
  }
  return json(state, 200, sess);
});

const Input = z
  .object({
    seconds: z.union([z.literal(TAPE_LENGTHS[0]), z.literal(TAPE_LENGTHS[1])]),
    // Their own words for the take; left out, the line comes from the character's sheet.
    words: z.string().max(400).optional(),
  })
  .strict();

/**
 * Films a tape: queued at the model in a few seconds (the reply says it's in the making), landed a few minutes later by
 * the follower started here or by the panel asking again. A person's first short tape is free; the rest are tokens.
 */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const sess = session(req);
  if (sess.isNew) return json({ error: "character_not_found" }, 404);
  const input = parseBody(Input, await readJson(req), "invalid_tape");
  const db = await getDb();
  const base = requestBase(req);
  const visitor = visitorKey(req.headers);
  const r = await startTape(db, { userId: sess.userId, overFreeLimit: visitor ? () => overLimit(db, "tape_free", visitor, FREE_LIMITS) : undefined }, id, input, base);
  if (!r.ok) return turnAway(sess, r);
  const tapeId = r.tape.id;
  inBackground(() => followTape(db, tapeId));
  return json(await tapeState(db, sess.userId, id, askedT(req)), 202, sess);
});

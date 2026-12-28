import { z } from "zod";
import { track } from "@/lib/analytics";
import { audition, myAudition, setAuditionPost, withdrawAudition } from "@/lib/auditions";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { ownsCharacter } from "@/lib/souls";

type Ctx = { params: Promise<{ id: string }> };

// The button says what being cast means (lib/auditions.ts); the request carries that the owner agreed to it.
const Input = z.object({ consent: z.literal(true) });

/** The owner's audition panel for this character: its audition next month, or what stands in the way. */
export const GET = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const sess = session(req);
  const db = await getDb();
  if (!(await ownsCharacter(db, id, sess.userId))) return json({ error: "character_not_found" }, 404, sess);
  return json(await myAudition(db, sess, id), 200, sess);
});

/** Put this character up for next month's cast. */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const sess = session(req);
  parseBody(Input, await readJson(req), "consent_required");
  const db = await getDb();
  if (!(await ownsCharacter(db, id, sess.userId))) return json({ error: "character_not_found" }, 404, sess);
  const r = await audition(db, sess, id);
  if (!r.ok) return json({ error: r.error, message: r.message, blocks: r.blocks }, r.status, sess);
  track("audition", {});
  return json(await myAudition(db, sess, id), 201, sess);
});

/** Withdraw it: out of the auditions, its votes gone. */
export const DELETE = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const sess = session(req);
  const db = await getDb();
  if (!(await ownsCharacter(db, id, sess.userId))) return json({ error: "character_not_found" }, 404, sess);
  await withdrawAudition(db, sess.userId, id);
  return json(await myAudition(db, sess, id), 200, sess);
});

const PostInput = z.object({ post_url: z.string().max(600).nullable() }).strict();

/**
 * Says where the owner posted this audition's tape (null takes it back): the link that puts the audition in the running
 * for the season's casting prize (lib/casting-prize.ts).
 */
export const PATCH = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const sess = session(req);
  const input = parseBody(PostInput, await readJson(req), "invalid_post");
  const db = await getDb();
  if (!(await ownsCharacter(db, id, sess.userId))) return json({ error: "character_not_found" }, 404, sess);
  const r = await setAuditionPost(db, sess.userId, id, input.post_url);
  if (!r.ok) return json({ error: r.error, message: r.message }, r.status, sess);
  if (input.post_url) track("audition_posted", {});
  return json(await myAudition(db, sess, id), 200, sess);
});

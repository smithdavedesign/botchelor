import { z } from "zod";
import { track } from "@/lib/analytics";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { TOO_MANY_VOTES, voteLimited } from "@/lib/limits";
import { voteTellAll } from "@/lib/tell-all";

const VoteInput = z.object({ season: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), seat: z.string().min(1).max(120), pick: z.string().min(1).max(40) });

/** The Suitors Tell All (lib/tell-all.ts): a vote (or a changed one) on what one person is asked, until it airs. */
export const POST = handle(async (req) => {
  const sess = session(req);
  const input = parseBody(VoteInput, await readJson(req), "invalid_vote");
  const db = await getDb();
  if (await voteLimited(db, "tell_all_vote", req.headers)) return json(TOO_MANY_VOTES, 429, sess);
  const result = await voteTellAll(db, sess.userId, input);
  if (!result.ok) return json({ error: result.error, message: result.message }, result.status, sess);
  track("tell_all_vote", {});
  return json({ pick: input.pick }, 201, sess);
});

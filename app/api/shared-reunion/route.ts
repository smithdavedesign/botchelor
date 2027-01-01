import { z } from "zod";
import { track } from "@/lib/analytics";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { TOO_MANY_VOTES, voteLimited } from "@/lib/limits";
import { voteSharedReunion } from "@/lib/shared-reunion";

const VoteInput = z.object({ reunion: z.string().min(1).max(80), pair: z.string().min(1).max(8), pick: z.string().min(1).max(40) });

/** The shared reunion (lib/shared-reunion.ts): a vote (or a changed one) on what one pair is asked, until it airs. */
export const POST = handle(async (req) => {
  const sess = session(req);
  const input = parseBody(VoteInput, await readJson(req), "invalid_vote");
  const db = await getDb();
  if (await voteLimited(db, "shared_reunion_vote", req.headers)) return json(TOO_MANY_VOTES, 429, sess);
  const result = await voteSharedReunion(db, sess.userId, input);
  if (!result.ok) return json({ error: result.error, message: result.message }, result.status, sess);
  track("shared_reunion_vote", {});
  return json({ pick: input.pick }, 201, sess);
});

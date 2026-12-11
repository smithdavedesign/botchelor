import { z } from "zod";
import { voteAdvice } from "@/lib/advice";
import { track } from "@/lib/analytics";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { TOO_MANY_VOTES, voteLimited } from "@/lib/limits";

const VoteInput = z.object({ slug: z.string().min(1).max(120).regex(/^[a-z0-9-]+$/), pick: z.string().min(1).max(80) });

/** Dear Botchelor (lib/advice.ts): a vote (or a changed one) for the best take on a published question. */
export const POST = handle(async (req) => {
  const sess = session(req);
  const input = parseBody(VoteInput, await readJson(req), "invalid_vote");
  const db = await getDb();
  if (await voteLimited(db, "advice_vote", req.headers)) return json(TOO_MANY_VOTES, 429, sess);
  const result = await voteAdvice(db, sess.userId, input);
  if (!result.ok) return json({ error: result.error, message: result.message }, result.status, sess);
  track("advice_vote", {});
  return json({ pick: input.pick, counts: result.counts }, 201, sess);
});

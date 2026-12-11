import { z } from "zod";
import { isSignedInAdmin } from "@/lib/admins";
import { ADVICE_QUESTION_MAX, adviceQueue, answerAdvice, decideAdvice } from "@/lib/advice";
import { track } from "@/lib/analytics";
import { getDb } from "@/lib/db";
import { authFromRequest, handle, json, parseBody, readJson } from "@/lib/http";
import { frontierAuthorized } from "@/lib/model";

export const dynamic = "force-dynamic";

/** The admin password (x-frontier-key) or an admin account, as /api/admin/guest-requests. */
async function authorized(req: Request): Promise<boolean> {
  if (frontierAuthorized(req)) return true;
  return isSignedInAdmin(await getDb(), authFromRequest(req));
}
const NOT_AUTHORIZED = { error: "not_authorized", message: "Needs the admin password or an admin account." };

/** Dear Botchelor's mailbag (lib/advice.ts): what's waiting first. */
export const GET = handle(async (req: Request) => {
  if (!(await authorized(req))) return json(NOT_AUTHORIZED, 403);
  return json({ questions: await adviceQueue(await getDb()) });
});

const DecideInput = z.object({
  id: z.string().min(1).max(64),
  action: z.enum(["answer", "publish", "unpublish", "decline", "edit"]),
  question: z.string().trim().max(ADVICE_QUESTION_MAX + 200).optional(),
});

/**
 * One press on one question. "answer" has three of the cast write their takes (one call on the show's free model);
 * "publish" puts an answered one up, "unpublish" takes it down, "decline" drops it, "edit" changes its words (and
 * clears any answers written for the old ones). Answers the whole list again, so the page shows what changed.
 */
export const POST = handle(async (req: Request) => {
  if (!(await authorized(req))) return json(NOT_AUTHORIZED, 403);
  const input = parseBody(DecideInput, await readJson(req), "invalid_request");
  const db = await getDb();
  const result = input.action === "answer" ? await answerAdvice(db, input.id) : await decideAdvice(db, input.id, input.action, { question: input.question });
  if (!result.ok) {
    // A model that didn't answer is a 409 with words to show, never a 5xx (the edge would swap its body, lib/http.ts).
    const status = result.error === "not_found" ? 404 : result.error === "invalid_question" ? 422 : 409;
    return json({ error: result.error, message: result.message }, status);
  }
  track("advice_decided", { action: input.action });
  return json({ questions: await adviceQueue(db) });
});

import { z } from "zod";
import { ADVICE_LIMITS, ADVICE_QUESTION_MAX, askAdvice, checkAdviceQuestion } from "@/lib/advice";
import { track } from "@/lib/analytics";
import { detectBot } from "@/lib/bots";
import { crisisCheck, crisisField } from "@/lib/crisis";
import { getDb } from "@/lib/db";
import { handle, isMcpCall, json, parseBody, readJson } from "@/lib/http";
import { overLimit, visitorKey } from "@/lib/limits";

export const dynamic = "force-dynamic";

const AskInput = z.object({
  question: z.string("Write your question.").trim().min(1, "Write your question.").max(ADVICE_QUESTION_MAX + 200, `Keep it to ${ADVICE_QUESTION_MAX} characters.`),
  // The house character the asker would like a take from (app/dear-botchelor?by=…); anyone else is ignored.
  for: z.string().max(80).optional(),
  // A field people never see (app/dear-botchelor/AdviceForm.tsx): anything in it is a script filling every box.
  website: z.string().max(200).optional(),
});

/**
 * A question for Dear Botchelor (lib/advice.ts). People only, a few from one connection, a cap on a day's questions
 * across everyone, and no session cookie: asking needs no account and keeps nothing about who asked.
 *
 * Words that read as someone wanting to hurt themselves are never queued for the cast: the answer carries the crisis
 * resources (lib/crisis.ts) and the form shows them instead of "sent".
 */
export const POST = handle(async (req: Request) => {
  if (isMcpCall(req) || detectBot(req.headers.get("user-agent"), req.headers.get("signature-agent"))) {
    return json({ error: "people_only", message: "A question for the cast is sent by a person, in a browser." }, 403);
  }
  const input = parseBody(AskInput, await readJson(req), "invalid_request");
  if (input.website) return json({ ok: true }, 201);
  const crisis = crisisCheck("advice_question", input.question);
  if (crisis) return json({ ok: false, queued: false, ...crisisField(crisis) }, 200);
  const checked = checkAdviceQuestion(input.question);
  if (!checked.ok) return json({ error: "invalid_request", message: checked.message }, 422);
  const db = await getDb();
  const visitor = visitorKey(req.headers);
  if (visitor !== null && (await overLimit(db, "advice_question", visitor, ADVICE_LIMITS))) {
    return json({ error: "rate_limited", message: "Too many questions from here. Try again in an hour." }, 429);
  }
  const result = await askAdvice(db, { question: checked.question, askedFor: input.for ?? null });
  if (!result.ok) return json({ error: "full_today", message: "The cast has a full mailbag today. Try again tomorrow." }, 429);
  track("advice_asked", { named: Boolean(input.for) });
  return json({ ok: true }, 201);
});

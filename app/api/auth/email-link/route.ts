import { z } from "zod";
import { afterAnswer } from "@/lib/after-answer";
import { sessionsSignable } from "@/lib/auth";
import { detectBot } from "@/lib/bots";
import { companionThreadIn } from "@/lib/companion-shared";
import { getDb } from "@/lib/db";
import { emailConfig, looksLikeEmail } from "@/lib/email";
import { LINK_BUCKET, LINK_CONNECTION_LIMITS } from "@/lib/email-links";
import { handle, isMcpCall, json, parseBody, readJson } from "@/lib/http";
import { getMetaLocale, getMetaT } from "@/lib/i18n/server";
import { overLimit, visitorKey } from "@/lib/limits";
import { sendSignInLink } from "@/lib/link-sign-in";

const EmailLinkInput = z.object({
  email: z.string().trim().max(254),
  /** Where the sign-in card was to go afterwards (its ?next=): a chat of the account's own is opened by the link too. */
  next: z.string().max(500).optional(),
});

/**
 * "Email me a link" on the sign-in card (lib/link-sign-in.ts): a link that signs in, to the address of the account that
 * has it. Always the same answer, and the email goes after it, so neither the answer nor how long it takes says whether
 * there's an account. People only, a few an hour from one connection.
 */
export const POST = handle(async (req: Request) => {
  if (!sessionsSignable()) return json({ error: "accounts_unavailable", message: "Accounts are not enabled on this deployment yet." }, 503);

  if (isMcpCall(req) || detectBot(req.headers.get("user-agent"), req.headers.get("signature-agent"))) {
    return json({ error: "people_only", message: "A link by email is for people, in a browser." }, 403);
  }

  const input = parseBody(EmailLinkInput, await readJson(req), "invalid_request");
  const t = await getMetaT();
  const locale = await getMetaLocale();

  if (!emailConfig()) return json({ error: "email_unavailable", message: t("Email isn't set up here yet.") }, 503);

  if (!looksLikeEmail(input.email)) return json({ error: "invalid_email", message: t("That doesn't look like an email address.") }, 422);
  const db = await getDb();
  const visitor = visitorKey(req.headers);

  if (visitor !== null && (await overLimit(db, LINK_BUCKET, visitor, LINK_CONNECTION_LIMITS))) {
    return json({ error: "too_many_emails", message: t("That's enough emails for now. Try again later.") }, 429);
  }

  await afterAnswer("sign-in link: the email", async () => {
    await sendSignInLink(db, { email: input.email, thread: companionThreadIn(input.next), locale });
  });

  return json({ ok: true, message: t("If an account has that address, a link to sign in is on its way. It works once, for an hour.") });
});

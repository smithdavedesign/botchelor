import { z } from "zod";
import { offerAtSignIn } from "@/lib/account-claim";
import { adultCookie } from "@/lib/age";
import { linkProofCookie, sessionsSignable, signLinkProof } from "@/lib/auth";
import { detectBot } from "@/lib/bots";
import { companionThreadHref } from "@/lib/companion-shared";
import { getDb, type Db } from "@/lib/db";
import { afterAnswer } from "@/lib/after-answer";
import { LINK_BUCKET, LINK_CONNECTION_LIMITS, LINK_PEOPLE_ONLY } from "@/lib/email-links";
import { authFromRequest, handle, json, jsonWithSession, parseBody, readJson, type Auth } from "@/lib/http";
import { getMetaLocale, getMetaT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n/translate";
import { describeLink, pressLink } from "@/lib/link-sign-in";
import { UNDER_18_MESSAGE } from "@/lib/minor-flags";
import { signInHref } from "@/lib/sign-in-href";
import { overLimit, visitorKey } from "@/lib/limits";
import { lastAsked, linkAgainFrom } from "@/lib/way-back";

const LinkInput = z.object({
  /** What came after the # of the link's address. Anything that isn't a link of ours gets the answer a used one does. */
  t: z.string().max(2000),
  /** The button was pressed. */
  go: z.literal(true).optional(),
  /** "Send a new link", on the page of one that no longer works (lib/way-back.ts linkAgainFrom). */
  again: z.literal(true).optional(),
});

/** A one-shot, readable cookie, so the next page loaded sends GA4's sign_up event (app/FunnelBeacon.tsx). */
const SIGNED_UP_BY_EMAIL = "bz_signup=email; Path=/; SameSite=Lax; Max-Age=600";

/** Signing in to the account a chat is in, then the chat. */
const signInToChat = (thread: string | null) => signInHref(thread ? companionThreadHref(thread) : "/companion");

/**
 * The same words for a link that was used, ran out, was replaced or never was. What can be done about it goes by this
 * browser's own session alone, never by the link: a visitor who asked for one here can send another (`again`).
 */
async function deadLink(db: Db, auth: Auth | null, t: T): Promise<Response> {
  const again = auth && !auth.authenticated ? await lastAsked(db, auth.userId) : null;

  return json({ error: "invalid_link", message: t("This link doesn't work any more: each one works once."), signed_in: auth?.authenticated ?? false, again }, 400);
}

const closed = (t: T) => json({ error: "adults_only", message: t(UNDER_18_MESSAGE) }, 403);

/**
 * The page an email's link opens (/email/open; lib/link-sign-in.ts). With only `t`: what the link is and what its button
 * would do, so the page can say so before anybody presses. It changes nothing. With `go`: the button, which uses the
 * link up and signs this browser in (or takes the chat into the account it's signed in to), and says where to go next.
 */
export const POST = handle(async (req: Request) => {
  if (!sessionsSignable()) return json({ error: "accounts_unavailable", message: "Accounts are not enabled on this deployment yet." }, 503);
  const input = parseBody(LinkInput, await readJson(req), "invalid_request");

  // A mail scanner that says what it is may open the page, but it never uses up somebody's link, nor has one sent.
  if ((input.go || input.again) && detectBot(req.headers.get("user-agent"), req.headers.get("signature-agent"))) {
    return json(LINK_PEOPLE_ONLY, 403);
  }

  const auth = authFromRequest(req);
  const db = await getDb();
  const t = await getMetaT();

  // A new link for an old one. One answer whatever the old one was, and before anything is sent: whoever holds a link
  // learns nothing from asking, of that link or of the address.
  if (input.again) {
    const visitor = visitorKey(req.headers);

    if (visitor !== null && (await overLimit(db, LINK_BUCKET, visitor, LINK_CONNECTION_LIMITS))) {
      return json({ error: "too_many_emails", message: t("That's enough emails for now. Try again later.") }, 429);
    }

    const locale = await getMetaLocale();

    await afterAnswer("way back: a new link for an old one", async () => {
      await linkAgainFrom(db, input.t, locale);
    });

    return json({ ok: true, message: t("If that link was to a chat of yours, a new one is on its way to the address it came to.") });
  }

  if (!input.go) {
    const link = await describeLink(db, input.t, auth);

    if (link === "dead") return deadLink(db, auth, t);

    if (link === "closed") return closed(t);

    if (link.kind === "sign_in") return json(link);
    const { thread, ...chat } = link;

    return json({ ...chat, href: link.will === "in_account" ? signInToChat(thread) : link.will === "sign_in_first" ? signInHref("/companion") : null });
  }

  const done = await pressLink(db, input.t, auth);

  switch (done.does) {
    case "dead":
      return deadLink(db, auth, t);
    case "closed":
      return closed(t);
    case "in_account":
      return json({ error: "in_account", message: t("This chat is in an account now. Sign in to open it."), href: signInToChat(done.thread) }, 409);
    case "cannot_join":
      return json({ error: "cannot_join", message: t("This chat can't join the account you're signed in to here. Sign out, then open the link again.") }, 409);
    case "sign_in_first":
      // An account no link signs in to (lib/link-sign-in.ts planFor): how to bring the chat in all the same.
      return json(
        { error: "sign_in_first", message: t("This address is on an account that signs in with its password or with Google. Sign in here, then open the link again and your chat comes with you."), href: signInHref("/companion") },
        409,
      );
    case "not_now":
      return json({ error: "not_now", message: t("That didn't go through, and nothing changed. Press the button again in a moment.") }, 409);
  }

  const chat = done.kind === "way_back";
  const href = done.thread ? companionThreadHref(done.thread) : chat ? "/companion" : "/account?signed_in=1";
  const body = { outcome: done.does, href };
  // The chat's button says "you're 18 or older" (its page's words), so it's the age gate's answer too (app/api/age).
  const cookies = chat ? [adultCookie(new URL(req.url).protocol === "https:")] : [];
  // This browser read that mailbox a moment ago: what an account with no password may choose its first one on
  // (lib/account-recovery.ts chooseFirstPassword). Kept by this browser alone, for half an hour.
  const proof = signLinkProof({ account: done.account, email: done.email });

  if (proof) cookies.push(linkProofCookie(proof));

  if (done.does === "joined") {
    const res = json(body);

    for (const c of cookies) res.headers.append("set-cookie", c);

    return res;
  }

  if (done.does === "account_made") cookies.push(SIGNED_UP_BY_EMAIL);

  // What this browser made as somebody else before is offered, as at any sign-in (lib/account-claim.ts).
  return jsonWithSession(body, { userId: done.account, authenticated: true }, 200, [...cookies, await offerAtSignIn(db, req, done.account)]);
});

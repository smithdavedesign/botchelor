import { needsSignIn, sessionsSignable } from "@/lib/auth";
import type { Db } from "@/lib/db";
import { endedVisitorFromRequest, json, signedIdentity, type Session } from "@/lib/http";
import { COMPANION_GUEST_IP_LIMITS, COMPANION_LIMITS, companionAllowed, type CompanionFail } from "@/lib/companion";
import { companionGuestsOpen, companionThreadHref, OPENED_ELSEWHERE_MESSAGE } from "@/lib/companion-shared";
import { getMetaT } from "@/lib/i18n/server";
import { msg } from "@/lib/i18n/translate";
import { overLimit, visitorKey } from "@/lib/limits";
import { planState } from "@/lib/paid-plans";
import { signInHref } from "@/lib/sign-in-href";
import { openedElsewhere } from "@/lib/way-back";
import { passedAgeGate } from "../step-in/access";
import { refuse } from "../refusal";

/**
 * A guest (no account) may try companions once they're open to everyone (lib/companion-shared.ts companionGuestsOpen),
 * on a signed identity only: their own signed session, or a new one this response signs. Never on a bare `bz_uid`,
 * which anyone could type in to read someone else's conversation.
 */
export function companionGuest(req: Request, sess: Session): boolean {
  if (sess.authenticated || !companionGuestsOpen()) return false;
  return sess.isNew ? sessionsSignable() : signedIdentity(req);
}

const SIGN_IN = msg("Sign in to talk with a companion.");

/**
 * Who may talk with a companion (docs/companions.md): signed in (an admin until COMPANION_OPEN=1), or a guest trying it
 * (companionGuest); past the 18+ gate either way. A refusal reads as "not found" to anyone it isn't open to, so it
 * doesn't announce itself.
 *
 * `threadId`: the conversation the request is about. The browser it began in, once its email's button was pressed in
 * another, is told where it went instead of "not found" (lib/way-back.ts). No new identity goes with that answer: the
 * ended one is what says which chat was theirs, and the next request needs it too.
 */
export async function companionRefusal(db: Db, req: Request, sess: Session, threadId?: string): Promise<Response | null> {
  // A visitor's session of an id that has an account by now: the account was made of it where a link was pressed, and
  // this process (or After Dark's) hasn't heard that the session ended. It is nobody's way in any more.
  const stale = !sess.authenticated && !sess.isNew && (await needsSignIn(db, sess));

  if (threadId && (sess.isNew || stale) && (await openedElsewhere(db, stale ? sess.userId : endedVisitorFromRequest(req), threadId))) {
    const t = await getMetaT();

    return json({ error: "opened_elsewhere", message: t(OPENED_ELSEWHERE_MESSAGE), href: signInHref(companionThreadHref(threadId)) }, 409);
  }

  if (stale) return refuse(undefined, 401, "sign_in", SIGN_IN);

  if (!sess.authenticated && !companionGuest(req, sess)) return refuse(sess, 401, "sign_in", SIGN_IN);
  if (!passedAgeGate(req)) return refuse(sess, 403, "age_gate", msg("Botchelor is 18+. Confirm your age first."));
  if (sess.authenticated && !(await companionAllowed(db, sess))) return refuse(sess, 404, "not_found", msg("Not found."));
  return null;
}

/**
 * One line of theirs, counted before a model reads it: by the person, and for a guest by the address too (a cookie is
 * free). Past the limit, the refusal to answer with.
 */
export async function typedTooMuch(db: Db, req: Request, sess: Session): Promise<CompanionFail | null> {
  const no = (message: string): CompanionFail => ({ ok: false, status: 429, error: "rate_limited", message });
  const t = await getMetaT();

  if (await overLimit(db, "companion", sess.userId, COMPANION_LIMITS)) return no(t("That's a lot of talking for now. Take a breather and come back in a bit."));
  const visitor = sess.authenticated ? null : visitorKey(req.headers);

  // The address's bucket is for visitors (a cookie is free): one who pays for the plan is past it, and is only asked
  // about once the bucket is full.
  if (visitor && (await overLimit(db, "companion_guest", visitor, COMPANION_GUEST_IP_LIMITS)) && !(await planState(db, sess.userId, "companion")).active) {
    return no(t("That's a lot of talking from here for now. A free account lifts the limit."));
  }

  return null;
}

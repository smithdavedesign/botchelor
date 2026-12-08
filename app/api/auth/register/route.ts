import { z } from "zod";
import { claimCookie } from "@/lib/account-claim";
import { AuthError, PASSWORD_MAX, PASSWORD_MIN, registerAccount, sessionsSignable } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { handle, json, jsonWithSession, parseBody, readJson, session } from "@/lib/http";
import { overPersonLimit, REGISTER_LIMITS, visitorKey } from "@/lib/limits";
import { welcome } from "@/lib/notifications";
import { looksLikeEmail, startEmailOptIn } from "@/lib/email";
import { assertSafeName } from "@/lib/people";
import { bumpSessionVersion } from "@/lib/session-versions";
import { soft } from "@/lib/soft";

const RegisterInput = z.object({
  handle: z.string().trim().min(3).max(20),
  password: z.string().min(PASSWORD_MIN).max(PASSWORD_MAX),
  attest: z.literal(true, "Confirm you are 18 or older."),
  /**
   * The sign-up form asks for it (David, 2026-12-08: "force a email signup"): it gets the confirmation link and, once
   * confirmed, the account's emails (lib/email.ts startEmailOptIn). Optional here so agents and the test scripts that
   * register over the API keep working; the page's form won't send without it.
   */
  email: z.string().trim().max(254).optional(),
});

/**
 * Create a handle+password account. It adopts the current anonymous session id, so any characters and dates
 * already made in this browser stay the user's. The account's handle also seeds a display name if none is set.
 * Needs SESSION_SECRET (so the session can be signed); without it, accounts are unavailable.
 */
export const POST = handle(async (req) => {
  if (!sessionsSignable()) return json({ error: "accounts_unavailable", message: "Accounts are not enabled on this deployment yet." }, 503);
  const sess = session(req);
  const input = parseBody(RegisterInput, await readJson(req), "invalid_registration");
  assertSafeName(input.handle, "handle");
  if (input.email && !looksLikeEmail(input.email)) return json({ error: "invalid_email", message: "That doesn't look like an email address." }, 422);

  const db = await getDb();
  // Sign-ups from one address (lib/limits.ts REGISTER_LIMITS), before the password is hashed.
  // Per browser, with the address as a looser ceiling for shared networks (lib/limits.ts overPersonLimit, 2026-11-28).
  const over = visitorKey(req.headers) ? await overPersonLimit(db, "register", sess.userId, req.headers, REGISTER_LIMITS) : null;
  if (over) {
    return json(
      {
        error: "too_many_signups",
        message:
          over === "self"
            ? "That's a lot of sign-ups from this browser. Try again in an hour; anything you made is still here."
            : "Lots of people on your network are signing up right now. Try again in a few minutes; anything you made is still here.",
      },
      429,
    );
  }
  try {
    const account = await registerAccount(db, sess.userId, input.handle, input.password);
    // The account's first notice (lib/notifications.ts welcome): never in the way of the sign-up itself.
    await welcome(db, account.user_id).catch(soft("auth: welcome after a sign-up"));
    // The address from the form: a confirmation link now, the account's emails once it's clicked. Never in the way of
    // the sign-up: no email set up here, a cap or a send that fails leaves the address to add from the account page.
    const emailed = input.email ? await startEmailOptIn(db, account.user_id, input.email).catch(soft("auth: email after a sign-up", null)) : null;
    // Seed a display name from the handle if the user hasn't picked one (leagues/reveals need one).
    await db.query(
      `insert into profiles (user_id, name) values ($1, $2) on conflict (user_id) do nothing`,
      [account.user_id, account.handle_display ?? input.handle],
    );
    // The account takes over this browser's anonymous id, so any other session signed for that id (a copied cookie,
    // another device) ends here; this reply signs the new version (lib/session-versions.ts).
    await bumpSessionVersion(db, account.user_id);
    // Signing up adopts this browser's id, so nothing is left behind: an older offer (lib/account-claim.ts) is dropped.
    return jsonWithSession(
      { authenticated: true, handle: account.handle_display, email: emailed?.ok ? emailed.status : null },
      { userId: account.user_id, authenticated: true },
      201,
      [claimCookie(null)],
    );
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.code, message: err.message }, err.status);
    throw err;
  }
});

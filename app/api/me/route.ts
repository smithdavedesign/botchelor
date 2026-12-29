import { deleteAccount } from "@/lib/account";
import { deleteLinkedAgents } from "@/lib/agent-links";
import { accountForUser, accountName, googleConfigured, needsSignIn, sessionsSignable } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { emailConfig } from "@/lib/email";
import { PLANS, planPrice, portalLink, renewingPlans } from "@/lib/paid-plans";
import { invalidateGraph } from "@/lib/graph-cache";
import { getPoints } from "@/lib/game";
import { gpcOn } from "@/lib/gpc";
import { episodeAllowance } from "@/lib/allowance";
import { authFromRequest, clearSessionCookies, handle, json, readJson } from "@/lib/http";
import { honourGpc } from "@/lib/ml-consent";
import { bumpSessionVersion } from "@/lib/session-versions";

/**
 * Who the current session is and its points. Points are read-only (derived from revealed predictions). The
 * account fields drive the /account page: whether sign-in is available, and this session's login if any.
 */
export const GET = handle(async (req) => {
  const auth = authFromRequest(req);
  const accountsAvailable = sessionsSignable();
  // "Email me a link" on the sign-in card (app/api/auth/email-link): this server signs people in and sends email.
  const emailLinks = accountsAvailable && emailConfig() !== null;

  if (!auth) return json({ points: 0, authenticated: false, account: null, accounts_available: accountsAvailable, google_available: googleConfigured(), email_link_available: emailLinks });
  const db = await getDb();
  const account = auth.authenticated ? await accountForUser(db, auth.userId) : null;
  // A signed-in browser sending Global Privacy Control turns the research-partner licence off (lib/gpc.ts): checked
  // here too, which most signed-in pages call, so it doesn't wait for a visit to the account page.
  if (account && gpcOn(req.headers)) await honourGpc(db, auth.userId).catch(() => false);
  // The nav meter's numbers (#1005: it refreshes after a spend instead of waiting for the next page load).
  const allowance = await episodeAllowance(db, auth.userId);
  return json({
    points: await getPoints(db, auth.userId),
    dates_left: allowance.left,
    tokens_left: allowance.pack_left,
    // Signed in means a session signed in to an account that still exists, not just what the cookie says.
    authenticated: account !== null,
    account: account
      ? { handle: account.handle_display, name: accountName(account), has_password: Boolean(account.password_hash), has_google: Boolean(account.google_sub) }
      : null,
    accounts_available: accountsAvailable,
    google_available: googleConfigured(),
    email_link_available: emailLinks,
  });
});

/**
 * Delete this account and all its data (PRD §6.1). Requires { "confirm": true } so it can't be triggered
 * by accident. Removes the profile, characters, private souls, predictions, orders and side-game data;
 * characters already in shared episodes keep their fictional sheet but lose the soul and the owner link. An
 * account needs its sign-in (lib/auth needsSignIn); a session with no account deletes what's under its anonymous id the
 * same way. { "include_agents": true } deletes the agents linked to the account as well. Every session it handed out ends with it (lib/session-versions.ts),
 * and this browser drops back to anonymous play.
 */
export const DELETE = handle(async (req) => {
  const auth = authFromRequest(req);
  if (!auth) return json({ error: "no_account", message: "No account to delete." }, 404);
  const body = await readJson(req);
  if (!body || typeof body !== "object" || (body as Record<string, unknown>).confirm !== true) {
    return json(
      { error: "confirm_required", message: 'Send {"confirm": true} to permanently delete your account and all its data.' },
      422,
    );
  }
  const db = await getDb();
  if (await needsSignIn(db, auth)) return json({ error: "sign_in_required", message: "This is an account: sign in to do that." }, 401);
  // A plan Stripe still renews (lib/paid-plans.ts): deleting the account doesn't stop its charges and the app can't cancel
  // it (it holds no Stripe key), so they're told first, and delete anyway only on purpose.
  const renewing = await renewingPlans(db, auth.userId);
  if (renewing.length && (body as Record<string, unknown>).plan_renews !== true) {
    const portal = portalLink();
    const plans = renewing.map((p) => `${PLANS[p].name} (${planPrice(p)})`).join(" and ");
    return json(
      {
        error: "plan_renews",
        message: `Your ${plans} still renews, and deleting your account doesn't stop Stripe's charges. Cancel it first${portal ? ` in Stripe's billing portal: ${portal}` : ", with the link in Stripe's receipt email"}. To delete anyway, send {"confirm": true, "plan_renews": true}.`,
        manage: portal,
      },
      409,
    );
  }
  // Opt-in: the agents linked to this account go too, each the way an account does (lib/agent-links.ts). First, while
  // the links that name them still exist.
  const agents = (body as Record<string, unknown>).include_agents === true ? await deleteLinkedAgents(db, auth.userId) : 0;
  const result = await deleteAccount(db, auth.userId);
  invalidateGraph(); // their characters leave the Constellation now
  await bumpSessionVersion(db, auth.userId);
  const res = json({ deleted: true, ...result, ...(agents ? { agents_deleted: agents } : {}) });
  for (const c of clearSessionCookies()) res.headers.append("set-cookie", c);
  return res;
});

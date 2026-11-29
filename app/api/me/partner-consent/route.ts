import { needsSignIn } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { gpcOn } from "@/lib/gpc";
import { handle, json, session } from "@/lib/http";
import { getMlConsent, honourGpc, setPartnerConsent } from "@/lib/ml-consent";

/** What a browser sending Global Privacy Control is told when it tries to opt in (lib/gpc.ts). */
const GPC_REFUSAL = {
  error: "gpc_on",
  message: "Your browser sends Global Privacy Control, which we take as a no to research partners. Turn it off in your browser to opt in.",
};

/**
 * Your choice on licensing your public dates to research partners (lib/ml-consent.ts). Opt-in; no choice means no.
 * From a browser sending Global Privacy Control it's off, and says so (`gpc: true`).
 */
export const GET = handle(async (req: Request) => {
  const sess = session(req);
  const db = await getDb();
  if (await needsSignIn(db, sess)) return json({ error: "sign_in_required", message: "This is an account: sign in to do that." }, 401);
  const gpc = gpcOn(req.headers);
  if (gpc && sess.authenticated) await honourGpc(db, sess.userId);
  return json({ ...(await getMlConsent(db, sess.userId)), ...(gpc ? { gpc: true } : {}) }, 200, sess);
});

/** Opts in. Signed-in accounts only: an anonymous session can't consent for anyone, and Global Privacy Control is a no. */
export const POST = handle(async (req: Request) => {
  const sess = session(req);
  if (!sess.authenticated) return json({ error: "account_required", message: "Sign in to choose how your data is used." }, 401, sess);
  if (gpcOn(req.headers)) return json(GPC_REFUSAL, 409, sess);
  return json(await setPartnerConsent(await getDb(), sess.userId, true), 200, sess);
});

/** Opts out: you're left out of every partner dataset built from now on. */
export const DELETE = handle(async (req: Request) => {
  const sess = session(req);
  if (!sess.authenticated) return json({ error: "account_required", message: "Sign in to choose how your data is used." }, 401, sess);
  return json(await setPartnerConsent(await getDb(), sess.userId, false), 200, sess);
});

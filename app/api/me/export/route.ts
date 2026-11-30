import { exportWithinLimits } from "@/lib/account";
import { needsSignIn } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { authFromRequest, handle, json } from "@/lib/http";
import { visitorKey } from "@/lib/limits";

export const dynamic = "force-dynamic";

/**
 * Export everything stored under this account as JSON (PRD §6.1 data export). Owner-only (the cookie; an account needs its
 * sign-in). A few an hour per account and per address, one at a time (lib/account.ts exportWithinLimits): a 429 says when.
 */
export const GET = handle(async (req) => {
  const auth = authFromRequest(req);
  if (!auth) return json({ error: "no_account", message: "No account to export." }, 404);
  const db = await getDb();
  if (await needsSignIn(db, auth)) return json({ error: "sign_in_required", message: "This is an account: sign in to do that." }, 401);
  const r = await exportWithinLimits(db, auth.userId, visitorKey(req.headers));
  if (!r.ok) {
    const res = json({ error: r.error, message: r.message, retry_after_seconds: r.retry_after_seconds }, 429);
    res.headers.set("retry-after", String(r.retry_after_seconds));
    return res;
  }
  return json(r.export);
});

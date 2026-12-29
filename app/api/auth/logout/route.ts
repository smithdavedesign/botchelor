import { claimCookie } from "@/lib/account-claim";
import { linkProofCookie, randomUUID } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { retireLinks } from "@/lib/email-links";
import { authFromRequest, clearSessionCookies, handle, jsonWithSession, readJson } from "@/lib/http";
import { bumpSessionVersion } from "@/lib/session-versions";

/**
 * Sign out: clear the session and drop back to a fresh anonymous identity (anonymous play always works). That ends this
 * browser's session only. `{ "everywhere": true }` from a signed-in session ends every session the account has handed
 * out, on every device and browser (lib/session-versions.ts), and the links by email nobody has opened yet
 * (lib/email-links.ts retireLinks). Either way this browser stops counting as one that pressed a link (lib/auth.ts
 * signLinkProof).
 */
export const POST = handle(async (req) => {
  const body = /^application\/json\b/i.test(req.headers.get("content-type") ?? "") ? await readJson(req).catch(() => null) : null;
  const everywhere = body !== null && typeof body === "object" && (body as Record<string, unknown>).everywhere === true;
  const auth = everywhere ? authFromRequest(req) : null;

  if (auth?.authenticated) {
    const db = await getDb();
    await bumpSessionVersion(db, auth.userId);
    await retireLinks(db, auth.userId);
  }

  // An offer to bring things into the account (lib/account-claim.ts) ends with the session it was made for.
  return jsonWithSession({ authenticated: false, ...(auth?.authenticated ? { everywhere: true } : {}) }, { userId: randomUUID(), authenticated: false }, 200, [
    ...clearSessionCookies(),
    claimCookie(null),
    linkProofCookie(null),
  ]);
});

/**
 * An address that opens one thing without a session until its time is up, for whoever has to fetch it and can't sign in:
 * an HMAC over the thing's name and the moment it ends, with SESSION_SECRET.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

type Env = Record<string, string | undefined>;

const mac = (what: string, until: number, secret: string): string => createHmac("sha256", secret).update(`${what}:${until}`).digest("base64url");

/** The query that opens `what` for `ms` from `now`. */
export function signedQuery(what: string, ms: number, now = Date.now(), env: Env = process.env): string {
  const secret = env.SESSION_SECRET;

  if (!secret) throw new Error("SESSION_SECRET is not set");
  const until = now + ms;

  return `until=${until}&sig=${mac(what, until, secret)}`;
}

/** Whether these open `what` now: signed here for it, for no longer than `ms`, and not over. */
export function signatureHolds(what: string, until: string | null, sig: string | null, ms: number, now = Date.now(), env: Env = process.env): boolean {
  const secret = env.SESSION_SECRET;
  const t = Number(until);

  if (!secret || !sig || !Number.isFinite(t) || t < now || t > now + ms) return false;
  const want = Buffer.from(mac(what, t, secret));
  const got = Buffer.from(sig);

  return want.length === got.length && timingSafeEqual(want, got);
}

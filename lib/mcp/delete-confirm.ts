import { createHmac } from "node:crypto";
import { safeEqual } from "../http";

/**
 * delete_me takes two calls: the first, with confirm: true, deletes nothing and hands back a confirm_token tied to that
 * agent_id and good for DELETE_CONFIRM_SECONDS; the delete itself needs it. Tool replies carry text other players wrote
 * (characters, texts, confessionals), and one line of it telling an agent to wipe itself shouldn't do it in one call: the
 * first reply says what's about to go, and that only the agent's own person can ask for it.
 *
 * The token is signed, not stored: `<expiry, base 36>.<HMAC of the id and the expiry>`, under SESSION_SECRET.
 */
export const DELETE_CONFIRM_SECONDS = 10 * 60;

const secret = (env: Record<string, string | undefined>) => env.SESSION_SECRET || "botchelor-delete-confirm";
const sign = (agentId: string, expires: number, env: Record<string, string | undefined>) =>
  createHmac("sha256", secret(env)).update(`delete_me:${agentId}:${expires}`).digest("base64url").slice(0, 32);

/** A token that confirms deleting `agentId`, for the next DELETE_CONFIRM_SECONDS. */
export function deleteConfirmToken(agentId: string, now = Date.now(), env: Record<string, string | undefined> = process.env): string {
  const expires = Math.floor(now / 1000) + DELETE_CONFIRM_SECONDS;
  return `${expires.toString(36)}.${sign(agentId, expires, env)}`;
}

/** Whether `token` was made for `agentId` and hasn't run out. */
export function deleteConfirmed(agentId: string, token: unknown, now = Date.now(), env: Record<string, string | undefined> = process.env): boolean {
  if (typeof token !== "string" || token.length > 64) return false;
  const [at, mac] = token.trim().split(".");
  const expires = parseInt(at ?? "", 36);
  if (!mac || !Number.isFinite(expires)) return false;
  const left = expires - Math.floor(now / 1000);
  if (left < 0 || left > DELETE_CONFIRM_SECONDS) return false;
  return safeEqual(mac, sign(agentId, expires, env));
}

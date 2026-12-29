import { z } from "zod";
import { changePassword, chooseFirstPassword } from "@/lib/account-recovery";
import { LINK_PROOF_COOKIE, linkProofCookie, PASSWORD_MAX, PASSWORD_MIN } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { authFromRequest, cookieOf, handle, json, jsonWithSession, parseBody, readJson } from "@/lib/http";
import { getMetaT } from "@/lib/i18n/server";
import { visitorKey } from "@/lib/limits";
import { assertSafeName } from "@/lib/people";

const ChangeInput = z.object({
  current: z.string().min(1, "Type your current password.").max(400),
  password: z.string().min(PASSWORD_MIN, `The new password needs at least ${PASSWORD_MIN} characters.`).max(PASSWORD_MAX),
});

/**
 * Change the signed-in account's password (lib/account-recovery.ts): the current one first, and wrong tries count as
 * failed sign-ins. Reset links sent before it stop working, and the recovery email hears about the change. Every other
 * session the account handed out ends (lib/session-versions.ts); this browser's is signed again, so it stays signed in.
 */
export const POST = handle(async (req) => {
  const auth = authFromRequest(req);
  if (!auth?.authenticated) return json({ error: "sign_in_required", message: "Sign in to change your password." }, 401);
  const input = parseBody(ChangeInput, await readJson(req), "invalid_password");
  await changePassword(await getDb(), auth.userId, input.current, input.password, visitorKey(req.headers));
  return jsonWithSession({ ok: true }, { userId: auth.userId, authenticated: true });
});

const FirstInput = z.object({
  handle: z.string().trim().min(3, "A handle needs at least 3 characters.").max(20),
  password: z.string().min(PASSWORD_MIN, `The password needs at least ${PASSWORD_MIN} characters.`).max(PASSWORD_MAX),
});

/**
 * A handle and a first password for the signed-in account, when a link by email is its only way in: having pressed one
 * in this browser in the last half hour stands in for the current password (the proof cookie app/api/auth/link set). Its
 * address hears about it, and every other session ends, as for a change. The proof is used up with it.
 */
export const PUT = handle(async (req) => {
  const t = await getMetaT();
  const auth = authFromRequest(req);

  if (!auth?.authenticated) return json({ error: "sign_in_required", message: t("Sign in to do that.") }, 401);
  const input = parseBody(FirstInput, await readJson(req), "invalid_password");
  assertSafeName(input.handle, "handle");
  const { handle: chosen } = await chooseFirstPassword(await getDb(), auth.userId, input, t, cookieOf(req, LINK_PROOF_COOKIE));

  return jsonWithSession({ ok: true, handle: chosen }, { userId: auth.userId, authenticated: true }, 200, [linkProofCookie(null)]);
});

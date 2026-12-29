import { z } from "zod";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { getMetaLocale } from "@/lib/i18n/server";
import { msg } from "@/lib/i18n/translate";
import { endTelegramLink, startTelegramLink, telegramLinkState, telegramOn } from "@/lib/telegram";
import { refuse } from "../../refusal";
import { companionRefusal } from "../access";

export const dynamic = "force-dynamic";

const Input = z.discriminatedUnion("action", [z.object({ action: z.literal("link"), thread_id: z.string().min(1).max(80) }), z.object({ action: z.literal("unlink") })]);

const NEEDS_ACCOUNT = msg("Texts on Telegram come with a free account. Sign in first.");

/**
 * GET /api/companion/telegram?thread=<id>: whether the person has linked Telegram and whether it talks to this thread
 * (lib/telegram.ts). Accounts only, past the same door as the companion itself. 404 while Telegram is off.
 */
export const GET = handle(async (req: Request) => {
  if (!telegramOn()) return json({ error: "not_found" }, 404);
  const sess = session(req);
  const db = await getDb();
  const refused = await companionRefusal(db, req, sess);
  if (refused) return refused;
  if (!sess.authenticated) return refuse(sess, 401, "sign_in", NEEDS_ACCOUNT);
  const thread = new URL(req.url).searchParams.get("thread") ?? "";
  return json(await telegramLinkState(db, sess.userId, thread), 200, sess);
});

/**
 * POST /api/companion/telegram: `link` from a thread of theirs (a one-time link to the bot, or, once linked, Telegram
 * talks to this thread from now on), or `unlink`.
 */
export const POST = handle(async (req: Request) => {
  if (!telegramOn()) return json({ error: "not_found" }, 404);
  const sess = session(req);
  const db = await getDb();
  const refused = await companionRefusal(db, req, sess);
  if (refused) return refused;
  if (!sess.authenticated) return refuse(sess, 401, "sign_in", NEEDS_ACCOUNT);
  const input = parseBody(Input, await readJson(req), "invalid_request");
  if (input.action === "unlink") {
    await endTelegramLink(db, sess.userId, "site");
    return json({ ok: true, state: { on: true, linked: false, here: false } }, 200, sess);
  }
  const r = await startTelegramLink(db, sess.userId, input.thread_id, { locale: await getMetaLocale() });
  if (!r.ok) return refuse(sess, r.status, r.error, r.message);
  return json(r.linked ? { ok: true, state: { on: true, linked: true, here: true } } : { ok: true, url: r.url, minutes: r.minutes, state: { on: true, linked: false, here: false } }, 200, sess);
});

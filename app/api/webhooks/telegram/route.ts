import { requestAddress } from "@/lib/call-address";
import { getDb } from "@/lib/db";
import { handle, json, readJsonOr } from "@/lib/http";
import { inBackground } from "@/lib/sets";
import { handleTelegramUpdate, telegramOn, telegramSecretOk, type TelegramUpdate } from "@/lib/telegram";

export const dynamic = "force-dynamic";

/** An update is a few KB (a message is 4,096 characters at most); anything this big isn't one. */
const MAX_UPDATE_BYTES = 64 * 1024;

/**
 * POST /api/webhooks/telegram: what the show's Telegram bot hears (lib/telegram.ts, docs/telegram.md). 404 until the
 * bot has a token; 403 unless the request carries the secret given to Telegram's setWebhook. Answered 200 at once and
 * worked on after the response: a reply takes a model's few seconds, and Telegram sends an update again when the
 * answer is slow (an update that does come twice is answered once).
 */
export const POST = handle(async (req: Request) => {
  if (!telegramOn()) return json({ error: "not_found" }, 404);
  if (!telegramSecretOk(req.headers.get("x-telegram-bot-api-secret-token"))) return json({ error: "forbidden" }, 403);
  const update = (await readJsonOr(req, MAX_UPDATE_BYTES, null)) as TelegramUpdate | null;
  if (update && typeof update === "object") {
    const db = await getDb();
    // The request comes from Telegram's own address whoever is talking, so what's counted by address leaves it out.
    inBackground(() => requestAddress.run(null, () => handleTelegramUpdate(db, update)));
  }
  return json({ ok: true });
});

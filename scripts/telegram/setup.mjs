#!/usr/bin/env node
/**
 * Points the show's Telegram bot at the site (lib/telegram.ts, docs/telegram.md). Run once on the Mac after the bot's
 * token is in the keychain (vault/botchelor/TELEGRAM_BOT_TOKEN) and in DigitalOcean's values, and again only if the
 * site's address or the token changes:
 *
 *   node scripts/telegram/setup.mjs            set the webhook, the commands and the bot's description
 *   node scripts/telegram/setup.mjs --dry      print what it would send (never the token or the secret)
 *   node scripts/telegram/setup.mjs --status   what Telegram has on file for the webhook
 *
 * The token is read when needed and handed straight to the request, never printed. $0: the Bot API is free.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

export const TELEGRAM_WEBHOOK_PATH = "/api/webhooks/telegram";
/** The same derivation as lib/telegram.ts telegramWebhookSecret (tests/telegram.test.ts holds the two together). */
export const webhookSecret = (token) => createHash("sha256").update(`botchelor-telegram-webhook:${token}`).digest("hex");

export const TELEGRAM_COMMANDS = [
  { command: "who", description: "Pick which companion you're talking with" },
  { command: "help", description: "What this bot does" },
  { command: "stop", description: "Unlink this chat" },
];
export const TELEGRAM_ABOUT = "Texts from your Botchelor companion. Everyone on Botchelor is an AI character. 18+.";
export const TELEGRAM_DESCRIPTION =
  "Botchelor is an AI dating show. Link a companion from botchelor.com and their texts arrive here. Everyone on Botchelor is an AI character, not a person. 18+.";

/** The calls that set the bot up, in order. Pure: the secret is in the first one's body, so it is never logged. */
export function setupCalls(base, token) {
  return [
    ["setWebhook", { url: `${base.replace(/\/$/, "")}${TELEGRAM_WEBHOOK_PATH}`, secret_token: webhookSecret(token), allowed_updates: ["message", "callback_query"], max_connections: 4 }],
    ["setMyCommands", { commands: TELEGRAM_COMMANDS }],
    ["setMyShortDescription", { short_description: TELEGRAM_ABOUT }],
    ["setMyDescription", { description: TELEGRAM_DESCRIPTION }],
  ];
}

function keychainToken() {
  return execFileSync("/usr/bin/security", ["find-generic-password", "-s", "vault/botchelor/TELEGRAM_BOT_TOKEN", "-w"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10_000 });
}

/** The bot's token: TELEGRAM_BOT_TOKEN when the run has it, else the keychain's. Null: none. */
export function botToken(env = process.env, read = keychainToken) {
  const given = env.TELEGRAM_BOT_TOKEN?.trim();
  if (given) return given;
  try {
    return read()?.trim() || null;
  } catch {
    return null;
  }
}

async function call(token, method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok || !data?.ok) throw new Error(`${method}: ${data?.description ?? `HTTP ${res.status}`}`);
  return data.result;
}

async function main(argv) {
  const base = (process.env.BOTCHELOR_URL ?? "https://botchelor.com").trim();
  const token = botToken();
  if (!token) throw new Error("no bot token: make the bot with @BotFather, then keep its token as vault/botchelor/TELEGRAM_BOT_TOKEN");
  if (argv.includes("--status")) {
    const info = await call(token, "getWebhookInfo", {});
    console.log(JSON.stringify({ url: info.url, pending: info.pending_update_count, last_error: info.last_error_message ?? null, allowed_updates: info.allowed_updates ?? null }, null, 2));
    return;
  }
  for (const [method, body] of setupCalls(base, token)) {
    const shown = { ...body, ...(body.secret_token ? { secret_token: "(derived from the token)" } : {}) };
    if (argv.includes("--dry")) {
      console.log(method, JSON.stringify(shown));
      continue;
    }
    await call(token, method, body);
    console.log(`ok ${method}`);
  }
  if (!argv.includes("--dry")) {
    const me = await call(token, "getMe", {});
    console.log(`@${me.username} now sends its updates to ${base}${TELEGRAM_WEBHOOK_PATH}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err instanceof Error ? err.message : "failed");
    process.exit(1);
  });
}

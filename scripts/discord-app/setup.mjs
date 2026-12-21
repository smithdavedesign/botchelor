#!/usr/bin/env node
/**
 * Sets up the companions' Discord app (lib/discord-app.ts, docs/discord-app.md). Run once on the Mac after the app's bot
 * token is in the keychain (vault/botchelor/DISCORD_APP_TOKEN), and again only when the commands or the words here change:
 *
 *   node scripts/discord-app/setup.mjs            the three commands, the description, and "adds to a person, not a server"
 *   node scripts/discord-app/setup.mjs --dry      print what it would send (never the token)
 *   node scripts/discord-app/setup.mjs --status   what's still missing in Discord's Developer Portal
 *
 * The token is read when needed and handed straight to the request, never printed. $0: Discord's API is free.
 */
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const API = "https://discord.com/api/v10";
export const DISCORD_REDIRECT_PATH = "/api/companion/discord/callback";

/** Slash commands, in the private messages with the app only (context 1) and for people who added it (integration 1). */
export const DISCORD_COMMANDS = [
  { name: "who", description: "Pick which companion you're talking with" },
  { name: "help", description: "What this app does" },
  { name: "stop", description: "Unlink, and nothing more arrives here" },
].map((c) => ({ ...c, type: 1, contexts: [1], integration_types: [1] }));

export const DISCORD_ABOUT =
  "Botchelor is an AI dating show. Link a companion from botchelor.com and their texts arrive in your messages. Everyone on Botchelor is an AI character, not a person. 18+.";

/** The calls that set the app up, in order. Pure. */
export const setupCalls = (appId) => [
  ["PUT", `/applications/${appId}/commands`, DISCORD_COMMANDS],
  ["PATCH", "/applications/@me", { description: DISCORD_ABOUT, integration_types_config: { 1: { oauth2_install_params: { scopes: ["applications.commands"], permissions: "0" } } } }],
];

/** What the Developer Portal still needs, from the app as Discord has it: these are set there by hand. Empty: nothing. */
export function missing(app, base) {
  const redirect = `${base.replace(/\/$/, "")}${DISCORD_REDIRECT_PATH}`;

  return [
    app.redirect_uris?.includes(redirect) ? null : `OAuth2 → Redirects: add ${redirect}`,
    app.interactions_endpoint_url ? "General Information → Interactions Endpoint URL: empty it (commands arrive over the connection)" : null,
    app.terms_of_service_url ? null : `General Information → Terms of Service URL: ${base}/terms`,
    app.privacy_policy_url ? null : `General Information → Privacy Policy URL: ${base}/privacy`,
    app.integration_types_config?.["0"] ? "Installation → Installation Contexts: untick Guild Install, leave User Install" : null,
  ].filter(Boolean);
}

function keychainToken() {
  return execFileSync("/usr/bin/security", ["find-generic-password", "-s", "vault/botchelor/DISCORD_APP_TOKEN", "-w"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10_000 });
}

/** The bot's token: DISCORD_APP_TOKEN when the run has it, else the keychain's. Null: none. */
export function botToken(env = process.env, read = keychainToken) {
  const given = env.DISCORD_APP_TOKEN?.trim();

  if (given) return given;

  try {
    return read()?.trim() || null;
  } catch {
    return null;
  }
}

async function call(token, method, path, body) {
  const headers = { authorization: `Bot ${token}`, "user-agent": "DiscordBot (https://botchelor.com, 1)", "content-type": "application/json" };
  const res = await fetch(`${API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15_000) });
  let data = null;

  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status} ${data?.message ?? ""}`.trim());

  return data;
}

async function main(argv) {
  const base = (process.env.BOTCHELOR_URL ?? "https://botchelor.com").trim().replace(/\/$/, "");

  if (argv.includes("--dry")) {
    for (const [method, path, body] of setupCalls("<app id>")) console.log(method, path, JSON.stringify(body));

    return;
  }

  const token = botToken();

  if (!token) throw new Error("no bot token: make the app at discord.com/developers, then keep its bot's token as vault/botchelor/DISCORD_APP_TOKEN");
  const app = await call(token, "GET", "/applications/@me");

  if (!argv.includes("--status")) {
    for (const [method, path, body] of setupCalls(app.id)) {
      await call(token, method, path, body);
      console.log(`ok ${method} ${path}`);
    }
  }

  const left = missing(await call(token, "GET", "/applications/@me"), base);
  console.log(left.length ? `${app.name}: still to do in the Developer Portal\n${left.map((l) => `  ${l}`).join("\n")}` : `${app.name}: nothing left to do in the Developer Portal`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err instanceof Error ? err.message : "failed");
    process.exit(1);
  });
}

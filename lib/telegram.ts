/**
 * Companions on Telegram (docs/telegram.md, 2026-12-11): a person links their account to the show's Telegram bot from a
 * companion's settings, and from then on that conversation is also in Telegram. What they type there is a message in
 * the same thread, under the same rules as on the site (the free replies and the plan, the PG line, the self-harm
 * protocol, the AI notice), and a text the character starts (lib/companion.ts postFromCharacter) reaches them there too.
 *
 * Off until `TELEGRAM_BOT_TOKEN` is set (the bot's token from BotFather, in DigitalOcean's encrypted values): no link
 * button, and the webhook answers 404. $0: Telegram's Bot API is free, and nothing here calls a model the site's own
 * reply wouldn't. Words only: no pictures or voice either way, and After Dark never leaves the site.
 *
 * Nothing is sold here, and nothing here says what the plan costs or links to it: Telegram allows digital goods to be
 * sold in a bot only for its own Stars (docs/telegram.md, "Telegram's payment rule"). A plan bought on the site counts.
 *
 * The link is one row a person (telegram_links): a one-time code that the bot's `/start <code>` trades for the chat's
 * id, and the thread Telegram talks to. A chat belongs to one account at a time.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { track } from "./analytics";
import { knownToSql } from "./brought";
import { COMPANION_LIMITS, companionAllowed, sendMessage, urgentIn, type CompanionFail } from "./companion";
import { giveBackReply, takeReply } from "./companion-plan";
import { newestThreads } from "./companion-relay";
import { companionAfterReply } from "./companion-scene-reads";
import { companionNotice, type CompanionThreadView } from "./companion-shared";
import type { Db } from "./db";
import { contactEmail } from "./legal-entity";
import { overLimit } from "./limits";
import { LOCKED_PICTURE_KIND } from "./locked-picture";
import { inBackground } from "./sets";
import { siteUrl } from "./site";
import { shortName } from "./names";
import { logSoft, soft } from "./soft";
import { didAndSaid } from "./text";

type Env = Record<string, string | undefined>;

/** The bot's token, or null: the feature is off without it. */
export const telegramToken = (env: Env = process.env): string | null => env.TELEGRAM_BOT_TOKEN?.trim() || null;
export const telegramOn = (env: Env = process.env): boolean => telegramToken(env) !== null;

/**
 * What Telegram sends back with every update (the `secret_token` given to setWebhook, in the
 * `X-Telegram-Bot-Api-Secret-Token` header): derived from the token, so there is one secret to keep, and
 * scripts/telegram/setup.mjs derives the same.
 */
export const telegramWebhookSecret = (token: string): string => createHash("sha256").update(`botchelor-telegram-webhook:${token}`).digest("hex");

/** Whether a webhook request carries the bot's secret. */
export function telegramSecretOk(given: string | null, env: Env = process.env): boolean {
  const token = telegramToken(env);
  if (!token || !given) return false;
  const [a, b] = [Buffer.from(given), Buffer.from(telegramWebhookSecret(token))];
  return a.length === b.length && timingSafeEqual(a, b);
}

/** A link code lasts this long: long enough to open the app, short enough that a stale link does nothing. */
export const TELEGRAM_CODE_MINUTES = 15;
/** One Telegram message holds 4,096 characters; a reply is cut well before that. */
export const TELEGRAM_TEXT_MAX = 3500;
/** How many conversations `/who` offers. */
export const TELEGRAM_WHO_MAX = 8;

/* --------------------------------------------------- the Bot API --------------------------------------------------- */

type TelegramFetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;
let fetchForTests: TelegramFetch | null = null;
/** Tests stand in for Telegram: every call goes to this in place of the network (null: the real one again). */
export function setTelegramFetchForTests(f: TelegramFetch | null): void {
  fetchForTests = f;
  username = null;
}

/** One Bot API call. Never throws: null when Telegram is off, unreachable or says no (the reason is logged, never the token). */
export async function telegramCall(method: string, body: Record<string, unknown>, env: Env = process.env): Promise<unknown | null> {
  const token = telegramToken(env);
  if (!token) return null;
  try {
    const send = fetchForTests ?? (fetch as unknown as TelegramFetch);
    const res = await send(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json()) as { ok?: boolean; result?: unknown; description?: string } | null;
    if (!res.ok || !data?.ok) {
      logSoft(`telegram: ${method}`, new Error(data?.description ?? "refused"));
      return null;
    }
    return data.result ?? true;
  } catch (err) {
    logSoft(`telegram: ${method}`, new Error(err instanceof Error ? err.name : "failed"));
    return null;
  }
}

let username: { token: string; name: string } | null = null;
/** The bot's @name (getMe, asked once a process): what a link to it is built from. */
export async function telegramBotName(env: Env = process.env): Promise<string | null> {
  const token = telegramToken(env);
  if (!token) return null;
  if (username?.token === token) return username.name;
  const me = (await telegramCall("getMe", {}, env)) as { username?: string } | null;
  if (!me?.username) return null;
  username = { token, name: me.username };
  return me.username;
}

type Button = { text: string; url: string } | { text: string; callback_data: string };
/** Plain words to a chat (never Markdown: a character's asterisks stay asterisks), with buttons under them if any. */
async function say(chatId: number, text: string, buttons: Button[][] = [], env: Env = process.env): Promise<boolean> {
  const cut = text.length > TELEGRAM_TEXT_MAX ? `${text.slice(0, TELEGRAM_TEXT_MAX - 1)}…` : text;
  const sent = await telegramCall(
    "sendMessage",
    { chat_id: chatId, text: cut, link_preview_options: { is_disabled: true }, ...(buttons.length ? { reply_markup: { inline_keyboard: buttons } } : {}) },
    env,
  );
  return sent !== null;
}

/* ----------------------------------------------------- the link ----------------------------------------------------- */

type LinkRow = { user_id: string; chat_id: string | null; thread_id: string | null; last_update_id: string | null };
const hashOf = (code: string) => createHash("sha256").update(code).digest("hex");

export type TelegramLinkState = { on: boolean; linked: boolean; here: boolean };

/** Where a person stands: whether Telegram is set up, whether they're linked, and whether this thread is the one it talks to. */
export async function telegramLinkState(db: Db, userId: string, threadId: string, env: Env = process.env): Promise<TelegramLinkState> {
  if (!telegramOn(env)) return { on: false, linked: false, here: false };
  const row = (await db.query<LinkRow>(`select user_id, chat_id, thread_id, last_update_id from telegram_links where user_id = $1`, [userId])).rows[0];
  const linked = Boolean(row?.chat_id);
  return { on: true, linked, here: linked && row?.thread_id === threadId };
}

export type TelegramLinkStart = { ok: true; linked: true } | { ok: true; linked: false; url: string; minutes: number } | { ok: false; status: number; error: string; message: string };

/**
 * Starts (or moves) a person's link from one of their own threads. Already linked: Telegram talks to this thread from
 * now on, and the bot says so. Not yet: a one-time link to the bot that carries a code (kept hashed, 15 minutes).
 */
export async function startTelegramLink(db: Db, userId: string, threadId: string, env: Env = process.env, now: Date = new Date()): Promise<TelegramLinkStart> {
  if (!telegramOn(env)) return { ok: false, status: 404, error: "not_found", message: "Not found." };
  const thread = (
    await db.query<{ name: string }>(`select c.name from companion_threads t join characters c on c.id = t.character_id where t.id = $1 and t.user_id = $2 and ${knownToSql("c", "$2")}`, [threadId, userId])
  ).rows[0];
  if (!thread) return { ok: false, status: 404, error: "not_found", message: "That conversation isn't yours." };
  const row = (await db.query<LinkRow>(`select user_id, chat_id, thread_id, last_update_id from telegram_links where user_id = $1`, [userId])).rows[0];
  if (row?.chat_id) {
    if (row.thread_id !== threadId) {
      await db.query(`update telegram_links set thread_id = $2 where user_id = $1`, [userId, threadId]);
      await say(Number(row.chat_id), `You're talking with ${thread.name} here now.`, [], env);
    }
    return { ok: true, linked: true };
  }
  const bot = await telegramBotName(env);
  if (!bot) return { ok: false, status: 409, error: "telegram_down", message: "Telegram isn't answering right now. Try again in a minute." };
  const code = randomBytes(18).toString("base64url");
  await db.query(
    `insert into telegram_links (user_id, thread_id, code_hash, code_expires_at) values ($1, $2, $3, $4)
     on conflict (user_id) do update set thread_id = excluded.thread_id, code_hash = excluded.code_hash, code_expires_at = excluded.code_expires_at`,
    [userId, threadId, hashOf(code), new Date(now.getTime() + TELEGRAM_CODE_MINUTES * 60_000).toISOString()],
  );
  return { ok: true, linked: false, url: `https://t.me/${bot}?start=${code}`, minutes: TELEGRAM_CODE_MINUTES };
}

/** Ends a person's link, from the site or the bot's /stop. True when there was one. */
export async function endTelegramLink(db: Db, userId: string, from: "site" | "telegram" = "site"): Promise<boolean> {
  const gone = (await db.query(`delete from telegram_links where user_id = $1 returning chat_id`, [userId])).rows.length > 0;
  if (gone) track("telegram_unlinked", { from });
  return gone;
}

/* ------------------------------------------------ what the bot hears ------------------------------------------------ */

/** The part of a Telegram update the bot reads: a private chat's text, or a press on one of its own buttons. */
export type TelegramUpdate = {
  update_id?: number;
  message?: { chat?: { id?: number; type?: string }; text?: string };
  callback_query?: { id?: string; data?: string; message?: { chat?: { id?: number; type?: string } } };
};

const HELP =
  "I carry texts between you and your Botchelor companion. Everyone on Botchelor is an AI character.\n\n/who: pick which companion you're talking with\n/stop: unlink this chat\n/privacy: what's kept, and how to delete it\n\nPictures, voice notes and settings are on the site.";
const howToLink = () => `To link this chat, open a companion on ${siteUrl()}/companion, then its settings, and press "Get their texts on Telegram".`;
const siteButton = (text: string, path: string): Button[][] => [[{ text, url: `${siteUrl()}${path}` }]];

/** `/paysupport`, which Telegram's bot terms (6.2.1) have every bot answer: this one takes no payments, so it says who helps. */
function paySupport(env: Env): string {
  const email = contactEmail(env);

  return `This bot takes no payments. For help with your Botchelor account, ${email ? `write to ${email}` : "use the contact page"}.`;
}

/** A refusal's words for Telegram: the site's own message, the helplines spelled out when it's the crisis one. */
function refusalText(r: CompanionFail): string {
  if (!r.crisis_resources) return r.message;
  return [r.crisis_resources.message, ...r.crisis_resources.lines.map((l) => `${l.region}: ${l.how} (${l.href})`)].join("\n");
}

/** What a reply added to the thread, as Telegram messages: the AI notice when it was due, then the character's words. */
export function telegramLines(view: CompanionThreadView, since: Date): string[] {
  return view.messages
    .filter((m) => m.role !== "user" && new Date(m.at).getTime() >= since.getTime())
    .map((m) => (m.role === "system" ? `ℹ️ ${m.text}` : didAndSaid(m.action, m.text)))
    .filter((s) => s.trim().length > 0);
}

/**
 * One update from Telegram, start to finish. Never throws (the webhook has already said 200). Only a private chat is
 * answered: the bot says nothing in a group. An update Telegram sends twice is answered once.
 */
export async function handleTelegramUpdate(db: Db, update: TelegramUpdate, env: Env = process.env, now: Date = new Date()): Promise<void> {
  try {
    if (!telegramOn(env)) return;
    const press = update.callback_query;
    const chat = update.message?.chat ?? press?.message?.chat;
    const chatId = typeof chat?.id === "number" ? chat.id : null;
    if (chatId === null || chat?.type !== "private") return;
    const row = (await db.query<LinkRow>(`select user_id, chat_id, thread_id, last_update_id from telegram_links where chat_id = $1`, [chatId])).rows[0] ?? null;
    if (row && typeof update.update_id === "number") {
      const fresh = await db.query(`update telegram_links set last_update_id = $2 where user_id = $1 and (last_update_id is null or last_update_id < $2) returning user_id`, [row.user_id, update.update_id]);
      if (!fresh.rows.length) return;
    }
    if (press) return await pickThread(db, row, chatId, press, env);
    const text = update.message?.text?.trim() ?? "";
    if (!text) {
      await say(chatId, "Words only here for now. Pictures and voice notes are on the site.", [], env);
      return;
    }
    const [head = "", second = ""] = text.split(/\s+/);
    const [command, arg] = text.startsWith("/") ? [head.split("@")[0].toLowerCase(), second] : [null, ""];
    if (command === "/start") return await startChat(db, chatId, arg, env, now);
    if (command === "/help") return void (await say(chatId, HELP, [], env));

    if (command === "/privacy") {
      return void (await say(chatId, "What Botchelor keeps when you talk here, and how to delete it, is in the privacy notice.", siteButton("Read the privacy notice", "/privacy"), env));
    }

    if (command === "/paysupport") return void (await say(chatId, paySupport(env), siteButton("Contact Botchelor", "/contact"), env));
    if (!row) return void (await say(chatId, howToLink(), siteButton("Open Botchelor", "/companion"), env));
    if (command === "/stop") {
      await endTelegramLink(db, row.user_id, "telegram");
      return void (await say(chatId, "Unlinked. Your conversations are still on the site, and nothing more will arrive here.", [], env));
    }
    if (command === "/who") return await offerThreads(db, row, chatId, env);
    if (command) return void (await say(chatId, HELP, [], env));
    await relay(db, row, chatId, text, env, now);
  } catch (err) {
    logSoft("telegram: update", err);
  }
}

/** `/start <code>`: the code from the site's link becomes this chat's link. */
async function startChat(db: Db, chatId: number, code: string, env: Env, now: Date): Promise<void> {
  const mine = code
    ? (
        await db.query<{ user_id: string; thread_id: string | null }>(`select user_id, thread_id from telegram_links where code_hash = $1 and code_expires_at > $2`, [
          hashOf(code),
          now.toISOString(),
        ])
      ).rows[0]
    : null;
  if (!mine) {
    const linked = (await db.query(`select 1 from telegram_links where chat_id = $1`, [chatId])).rows.length > 0;
    await say(chatId, linked ? HELP : code ? `That link has run out. ${howToLink()}` : howToLink(), linked ? [] : siteButton("Open Botchelor", "/companion"), env);
    return;
  }
  // A chat belongs to one account: linking it to this one takes it from any other.
  await db.query(`delete from telegram_links where chat_id = $1 and user_id <> $2`, [chatId, mine.user_id]);
  await db.query(`update telegram_links set chat_id = $2, linked_at = $3, code_hash = null, code_expires_at = null, last_update_id = null where user_id = $1`, [
    mine.user_id,
    chatId,
    now.toISOString(),
  ]);
  const name = mine.thread_id ? ((await db.query<{ name: string }>(`select c.name from companion_threads t join characters c on c.id = t.character_id where t.id = $1 and ${knownToSql("c", "t.user_id")}`, [mine.thread_id])).rows[0]?.name ?? null) : null;
  track("telegram_linked");
  await say(
    chatId,
    `Linked. ${name ? `You're talking with ${name} here: say something, and ${shortName(name)} answers.` : "Pick who to talk with: /who"}\n\nEveryone on Botchelor is an AI character, not a person. /who switches companion, /stop unlinks.`,
    [],
    env,
  );
}

/** `/who`: the person's newest conversations, one button each. */
async function offerThreads(db: Db, row: LinkRow, chatId: number, env: Env): Promise<void> {
  const threads = await newestThreads(db, row.user_id, TELEGRAM_WHO_MAX);
  if (!threads.length) return void (await say(chatId, "You haven't started a conversation yet. Pick a companion on the site first.", siteButton("Meet the companions", "/companion"), env));
  await say(
    chatId,
    "Who do you want to talk with here?",
    threads.map((t) => [{ text: `${t.id === row.thread_id ? "✓ " : ""}${t.name}`, callback_data: `t:${t.id}` }]),
    env,
  );
}

/** A press on one of `/who`'s buttons: that thread, if it's theirs, is the one Telegram talks to. */
async function pickThread(db: Db, row: LinkRow | null, chatId: number, press: NonNullable<TelegramUpdate["callback_query"]>, env: Env): Promise<void> {
  if (press.id) await telegramCall("answerCallbackQuery", { callback_query_id: press.id }, env);
  const id = press.data?.startsWith("t:") ? press.data.slice(2) : null;
  if (!row || !id) return;
  const picked = (await newestThreads(db, row.user_id, TELEGRAM_WHO_MAX)).find((t) => t.id === id);
  if (!picked) return void (await say(chatId, "That conversation is gone. Try /who again.", [], env));
  await db.query(`update telegram_links set thread_id = $2 where user_id = $1`, [row.user_id, picked.id]);
  await say(chatId, `You're talking with ${picked.name} now.`, [], env);
}

/**
 * A line the person typed, into their thread, and the reply back: the site's own order of checks (who may talk, the
 * abuse limit, a reply taken from the free ones or the plan and given back when none came), then lib/companion.ts
 * sendMessage, which keeps the PG line, the self-harm protocol and the AI notice.
 */
async function relay(db: Db, row: LinkRow, chatId: number, text: string, env: Env, now: Date): Promise<void> {
  const userId = row.user_id;
  if (!(await companionAllowed(db, { userId, authenticated: true }, env))) return void (await say(chatId, "Companions aren't open on your account right now.", [], env));
  const threadId = row.thread_id;
  if (!threadId) return await offerThreads(db, row, chatId, env);
  const refuse = (r: CompanionFail) => say(chatId, refusalText(r), r.error === "paused" ? siteButton("Carry on, on the site", `/companion/${threadId}`) : [], env);
  /** No reply for them, whatever they wrote: what can't wait in it is still heard. */
  const turnedAway = async (message: string) => {
    const urgent = await urgentIn(db, userId, threadId, text);
    await (urgent ? refuse(urgent) : say(chatId, message, [], env));
  };
  if (await overLimit(db, "companion", userId, COMPANION_LIMITS, now)) return turnedAway("That's a lot of talking for now. Take a breather and come back in a bit.");
  const ticket = await takeReply(db, userId, now, env, { offer: false });
  if (!ticket.ok) {
    track("telegram_wall", { error: ticket.error });
    return turnedAway(ticket.message);
  }
  await telegramCall("sendChatAction", { chat_id: chatId, action: "typing" }, env);
  const r = await sendMessage(db, userId, threadId, text, now, "companion");
  if (!r.ok || r.replied === false) await giveBackReply(db, userId, ticket).catch(soft("telegram: give back a reply"));
  if (!r.ok) {
    if (r.status === 404) return await offerThreads(db, row, chatId, env);
    await refuse(r);
    return;
  }
  for (const line of telegramLines(r.view, now)) await say(chatId, line, [], env);
  track("telegram_message");
  inBackground(() => companionAfterReply(db, threadId, { guest: false }));
}

/* ------------------------------------------- texts the character starts ------------------------------------------- */

/**
 * A text a character started (lib/companion.ts postFromCharacter), on Telegram too when its person is linked: their
 * name first (it may not be who Telegram is talking with), the AI notice when the thread just got one, the lines, and
 * the way to the thread. A text about a picture in After Dark stays on the site, where its lock and its 18+ line are.
 * `cover`: what the site's own notification says when the words are private (a plan about their health, say). Telegram
 * gets that in place of the words, since a silent message still shows its text on a locked phone.
 * Best effort: the text is on the site either way.
 */
export async function telegramTextFromCharacter(
  db: Db,
  args: { userId: string; threadId: string; name: string; kind: string; lines: readonly string[]; notice: boolean; photo: boolean; cover?: string },
  env: Env = process.env,
): Promise<boolean> {
  if (!telegramOn(env) || args.kind === LOCKED_PICTURE_KIND) return false;
  const row = (await db.query<LinkRow>(`select user_id, chat_id, thread_id, last_update_id from telegram_links where user_id = $1 and chat_id is not null`, [args.userId])).rows[0];
  if (!row?.chat_id) return false;
  const chatId = Number(row.chat_id);
  const first = shortName(args.name);
  const here = row.thread_id === args.threadId;
  if (args.notice) await say(chatId, `ℹ️ ${companionNotice(args.name)}`, [], env);
  const words = args.cover ? [`💬 ${first} texted you.`, args.cover] : [`💬 ${first}:`, ...args.lines];
  const body = [...words, ...(args.photo ? ["📷 There's a photo with this one, on the site."] : [])].join("\n");
  const button = args.cover ? "Read it on the site" : here ? "Open the conversation" : `Answer ${first} on the site`;
  const sent = await say(chatId, body, siteButton(button, `/companion/${args.threadId}?utm_source=telegram`), env);
  if (sent) track("telegram_text_out", { here });
  return sent;
}

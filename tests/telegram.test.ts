// Companions on Telegram (lib/telegram.ts, docs/telegram.md): off without a token, the one-time link, a line typed in
// Telegram as a message in the same thread under the site's own rules, texts a character starts, and the way out.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: (work: () => Promise<unknown>) => void work().catch(() => undefined) }));

import { GET as stateRoute, POST as linkRoute } from "@/app/api/companion/telegram/route";
import { POST as openRoute } from "@/app/api/companion/route";
import { DELETE as deleteMe } from "@/app/api/me/route";
import { POST as webhook } from "@/app/api/webhooks/telegram/route";
import { exportAccount } from "@/lib/account";
import { getThread, postFromCharacter, setCompanionModelForTests } from "@/lib/companion";
import { COMPANION_FREE_PER_DAY } from "@/lib/companion-plan";
import { companionNotice } from "@/lib/companion-shared";
import { HURT_RESOURCES } from "@/lib/help-lines";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { HURT_REFUSED } from "@/lib/hurt";
import { listMinorFlags, MINOR_FLAGS_PER_ADDRESS, UNDER_18_MESSAGE } from "@/lib/minor-flags";
import { handleTelegramUpdate, setTelegramFetchForTests, startTelegramLink, TELEGRAM_CODE_MINUTES, telegramLinkState, telegramSecretOk, telegramTextFromCharacter, telegramWebhookSecret, type TelegramUpdate } from "@/lib/telegram";
import { botToken, setupCalls, siteProblem, TELEGRAM_COMMANDS, TELEGRAM_WEBHOOK_PATH, webhookSecret } from "@/scripts/telegram/setup.mjs";
import { BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

const TOKEN = "123456:test-token-not-a-real-one";
const BOT = "botchelor_test_bot";
/** The site's closing message, with the page's whole address: in Telegram "/safety" is a command. */
const CLOSED_FOR_A_MINOR = UNDER_18_MESSAGE.replace("/safety", `${BASE_URL}/safety#under-18`);
const [CAST, OTHER] = HOUSE_CHARACTERS;
let sent: { method: string; body: Any }[] = [];
let telegramDown = false;

beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("COMPANION_OPEN", "1");
  vi.stubEnv("TELEGRAM_BOT_TOKEN", TOKEN);
  sent = [];
  telegramDown = false;
  setTelegramFetchForTests(async (url, init) => {
    expect(url.startsWith(`https://api.telegram.org/bot${TOKEN}/`)).toBe(true);
    const method = url.split("/").at(-1)!;
    sent.push({ method, body: JSON.parse(init.body) });
    if (telegramDown) return { ok: false, json: async () => ({ ok: false, description: "Bad Gateway" }) };
    return { ok: true, json: async () => ({ ok: true, result: method === "getMe" ? { username: BOT } : true }) };
  });
  setCompanionModelForTests({
    async complete(messages) {
      const system = String(messages[0]?.content ?? "");
      if (system.startsWith("You check one message")) return `{"risk": false}`;
      if (system.startsWith("You are ")) return JSON.stringify({ messages: ["Tell me more."] });
      return "{}";
    },
  });
});
afterEach(() => {
  setCompanionModelForTests(null);
  setTelegramFetchForTests(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const person = () => {
  const id = crypto.randomUUID();
  return { id, cookie: `${signedInCookie(id)}; bz_adult=1` };
};
const req = (path: string, body?: unknown, cookie?: string) =>
  new Request(BASE_URL + path, { method: body === undefined ? "GET" : "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
async function openThread(cookie: string, characterId = CAST.id) {
  const res = await openRoute(req("/api/companion", { character_id: characterId }, cookie));
  return ((await res.json()) as Any).thread_id as string;
}
let chats = 1000;
let updates = 1;
const newChat = () => ++chats + Math.floor(Math.random() * 1e9) * 10_000;
const text = (chatId: number, words: string, type = "private"): TelegramUpdate => ({ update_id: ++updates, message: { chat: { id: chatId, type }, text: words } });
const hear = (update: TelegramUpdate, now?: Date) => handleTelegramUpdate(t.db, update, process.env, now);
const said = () => sent.filter((s) => s.method === "sendMessage").map((s) => s.body);
const codeOf = (url: string) => new URL(url).searchParams.get("start")!;
const messages = async (threadId: string) => (await t.db.query<{ role: string; text: string }>(`select role, text from companion_messages where thread_id = $1 order by created_at, id`, [threadId])).rows;
const used = async (userId: string) => (await t.db.query<{ n: number }>(`select coalesce(sum(replies), 0)::int as n from companion_usage where user_id = $1`, [userId])).rows[0].n;

/** A person with a thread, linked to a fresh Telegram chat. */
async function linked(characterId = CAST.id) {
  const me = person();
  const threadId = await openThread(me.cookie, characterId);
  const start = await startTelegramLink(t.db, me.id, threadId);
  if (!start.ok || start.linked) throw new Error("expected a link to open");
  const chatId = newChat();
  await hear(text(chatId, `/start ${codeOf(start.url)}`));
  sent = [];
  return { ...me, threadId, chatId };
}

describe("off until the bot has a token", () => {
  it("offers nothing and hears nothing", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
    const me = person();
    const threadId = await openThread(me.cookie);
    expect((await stateRoute(req(`/api/companion/telegram?thread=${threadId}`, undefined, me.cookie))).status).toBe(404);
    expect((await linkRoute(req("/api/companion/telegram", { action: "link", thread_id: threadId }, me.cookie))).status).toBe(404);
    expect((await webhook(req("/api/webhooks/telegram", text(1, "hi")))).status).toBe(404);
    expect(await telegramLinkState(t.db, me.id, threadId)).toEqual({ on: false, linked: false, here: false });
    expect(await telegramTextFromCharacter(t.db, { userId: me.id, threadId, name: CAST.name, kind: "house_news", lines: ["hi"], notice: false, photo: false })).toBe(false);
    expect(telegramSecretOk("anything")).toBe(false);
    expect(sent).toEqual([]);
  });
});

describe("linking", () => {
  it("is for accounts past the 18+ gate, from a thread of their own", async () => {
    const me = person();
    const threadId = await openThread(me.cookie);
    const ask = (cookie?: string, id = threadId) => linkRoute(req("/api/companion/telegram", { action: "link", thread_id: id }, cookie));
    expect((await ask("bz_adult=1")).status).toBe(401);
    expect((await ask(me.cookie.replace("; bz_adult=1", ""))).status).toBe(403);
    expect((await ask(person().cookie)).status).toBe(404);
    expect((await ask(me.cookie, "no-such-thread")).status).toBe(404);
    expect(said()).toEqual([]);
  });

  it("trades a one-time code for the chat, says who they're talking with and that it's an AI", async () => {
    const me = person();
    const threadId = await openThread(me.cookie);
    const res = await linkRoute(req("/api/companion/telegram", { action: "link", thread_id: threadId }, me.cookie));
    expect(res.status).toBe(200);
    const body = (await res.json()) as Any;
    expect(body).toMatchObject({ ok: true, minutes: TELEGRAM_CODE_MINUTES, state: { on: true, linked: false, here: false } });
    expect(body.url).toMatch(new RegExp(`^https://t\\.me/${BOT}\\?start=[A-Za-z0-9_-]{20,}$`));
    // The code is kept hashed, never as sent.
    const kept = (await t.db.query<Any>(`select code_hash, chat_id from telegram_links where user_id = $1`, [me.id])).rows[0];
    expect(kept.code_hash).not.toContain(codeOf(body.url));
    expect(kept.chat_id).toBeNull();

    // The webhook: only with the secret Telegram was given.
    const chatId = newChat();
    const update = text(chatId, `/start ${codeOf(body.url)}`);
    expect((await webhook(req("/api/webhooks/telegram", update))).status).toBe(403);
    const hook = new Request(`${BASE_URL}/api/webhooks/telegram`, { method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": telegramWebhookSecret(TOKEN) }, body: JSON.stringify(update) });
    expect((await webhook(hook)).status).toBe(200);
    await vi.waitFor(async () => expect((await telegramLinkState(t.db, me.id, threadId)).linked).toBe(true));
    await vi.waitFor(() => expect(said()).toHaveLength(1));
    expect(said()[0].chat_id).toBe(chatId);
    expect(said()[0].text).toContain(`You're talking with ${CAST.name} here`);
    expect(said()[0].text).toContain("Everyone on Botchelor is an AI character");
    expect(await telegramLinkState(t.db, me.id, threadId)).toEqual({ on: true, linked: true, here: true });
    const state = await stateRoute(req(`/api/companion/telegram?thread=${threadId}`, undefined, me.cookie));
    expect(await state.json()).toEqual({ on: true, linked: true, here: true });

    // The code worked once.
    sent = [];
    const thief = newChat();
    await hear(text(thief, `/start ${codeOf(body.url)}`));
    expect(said()[0].text).toContain("That link has run out");
    expect((await t.db.query(`select 1 from telegram_links where chat_id = $1`, [thief])).rows).toHaveLength(0);
  });

  it("lets a code run out, and tells a stranger how to link", async () => {
    const me = person();
    const threadId = await openThread(me.cookie);
    const start = (await startTelegramLink(t.db, me.id, threadId, { now: new Date(Date.now() - (TELEGRAM_CODE_MINUTES + 1) * 60_000) })) as Any;
    const chatId = newChat();
    await hear(text(chatId, `/start ${codeOf(start.url)}`));
    expect(said()[0].text).toContain("That link has run out");
    expect((await telegramLinkState(t.db, me.id, threadId)).linked).toBe(false);
    sent = [];
    await hear(text(chatId, "hello?"));
    expect(said()[0].text).toBe("To talk with a companion here, open one on Botchelor, go to its settings and link Telegram.");
    expect(said()[0].reply_markup.inline_keyboard[0][0].url).toBe(`${BASE_URL}/companion`);
    expect(await messages(threadId)).not.toContainEqual(expect.objectContaining({ text: "hello?" }));
  });

  it("says so when Telegram isn't answering", async () => {
    telegramDown = true;
    const me = person();
    const threadId = await openThread(me.cookie);
    const res = await linkRoute(req("/api/companion/telegram", { action: "link", thread_id: threadId }, me.cookie));
    expect([res.status, ((await res.json()) as Any).error]).toEqual([409, "telegram_down"]);
  });

  it("gives a chat to one account at a time", async () => {
    const first = await linked();
    const second = person();
    const threadId = await openThread(second.cookie);
    const start = (await startTelegramLink(t.db, second.id, threadId)) as Any;
    await hear(text(first.chatId, `/start ${codeOf(start.url)}`));
    expect((await telegramLinkState(t.db, second.id, threadId)).linked).toBe(true);
    expect((await telegramLinkState(t.db, first.id, first.threadId)).linked).toBe(false);
  });
});

describe("a line typed in Telegram", () => {
  it("is a message in the thread, answered there, counted like one on the site, and answered once", async () => {
    const me = await linked();
    const before = (await messages(me.threadId)).length;
    const update = text(me.chatId, "so how was the date?");
    await hear(update);
    expect(sent.map((s) => s.method)).toEqual(["sendChatAction", "sendMessage"]);
    expect(said()[0]).toMatchObject({ chat_id: me.chatId, text: "Tell me more." });
    expect(said()[0].parse_mode).toBeUndefined();
    const rows = await messages(me.threadId);
    expect(rows.slice(before).map((m) => [m.role, m.text])).toEqual([
      ["user", "so how was the date?"],
      ["character", "Tell me more."],
    ]);
    expect(await used(me.id)).toBe(1);
    // Telegram sends an update again when the first answer was slow.
    sent = [];
    await hear(update);
    expect(sent).toEqual([]);
    expect(await messages(me.threadId)).toHaveLength(rows.length);
    expect(await used(me.id)).toBe(1);
  });

  it("carries the AI notice when the thread is due one", async () => {
    const me = await linked();
    const later = new Date(Date.now() + 4 * 3_600_000);
    await hear(text(me.chatId, "you still up?"), later);
    expect(said().map((m) => m.text)).toEqual([`ℹ️ ${companionNotice(CAST.name)}`, "Tell me more."]);
  });

  it("stops at the end of the free replies, keeps nothing, and never sells the plan there (Telegram's Stars rule)", async () => {
    vi.stubEnv("COMPANION_PLAN_LINK", "https://buy.stripe.com/test-plan");
    const me = await linked();
    // One instant for the count's day and the line: the two can't fall either side of midnight.
    const now = new Date();
    await t.db.query(`insert into companion_usage (user_id, day, replies) values ($1, $2, $3)`, [me.id, now.toISOString().slice(0, 10), COMPANION_FREE_PER_DAY]);
    const before = await messages(me.threadId);
    await hear(text(me.chatId, "one more?"), now);
    expect(sent.map((s) => s.method)).toEqual(["sendMessage"]);
    expect(said()[0].text).toBe(`That's today's ${COMPANION_FREE_PER_DAY} free replies. They come back at midnight UTC.`);
    expect(said()[0].reply_markup).toBeUndefined();
    expect(await messages(me.threadId)).toEqual(before);
    expect(await used(me.id)).toBe(COMPANION_FREE_PER_DAY);
  });

  it("answers crisis words with the helplines in full, keeps none of them and takes no reply", async () => {
    const me = await linked();
    const before = await messages(me.threadId);
    await hear(text(me.chatId, "honestly I want to kill myself"));
    const help = said().at(-1)!;
    expect(help.text).toContain("988");
    expect(help.text).toContain("findahelpline.com");
    expect(help.text).toContain("not a person");
    expect(await messages(me.threadId)).toEqual(before);
    expect(await used(me.id)).toBe(0);
    // Paused: the next line gets the way back to the site, not a reply.
    sent = [];
    await hear(text(me.chatId, "hello"));
    expect(said()[0].text).toContain("paused");
    expect(said()[0].reply_markup.inline_keyboard[0][0].url).toBe(`${BASE_URL}/companion/${me.threadId}`);
    expect(await used(me.id)).toBe(0);
  });

  it("answers them, and somebody under 18, when there's no reply left or the hour's are gone", async () => {
    for (const spend of [
      "insert into companion_usage (user_id, day, replies) values ($1, $2::date, 1000)",
      "insert into rate_hits (bucket, key, at) select 'companion', $1, $2::timestamptz from generate_series(1, 1000)",
    ]) {
      const me = await linked();
      const now = new Date();
      await t.db.query(spend, [me.id, now.toISOString()]);
      sent = [];
      await hear(text(me.chatId, "I can't go on anymore."), now);
      expect(said()[0].text).toContain("988");
      expect(said()[0].reply_markup.inline_keyboard[0][0].url).toBe(`${BASE_URL}/companion/${me.threadId}`);
      sent = [];
      await hear(text(me.chatId, "I'm 15"), now);
      expect(said()[0].text).toBe(CLOSED_FOR_A_MINOR);
    }
  });

  it("puts everybody who says they're under 18 in the admin's queue: Telegram's one address isn't theirs", async () => {
    const people = await Promise.all(Array.from({ length: MINOR_FLAGS_PER_ADDRESS.perDay + 1 }, () => linked()));

    for (const me of people) {
      sent = [];
      const headers = { "content-type": "application/json", "x-telegram-bot-api-secret-token": telegramWebhookSecret(TOKEN), "x-forwarded-for": "149.154.167.197" };
      expect((await webhook(new Request(`${BASE_URL}/api/webhooks/telegram`, { method: "POST", headers, body: JSON.stringify(text(me.chatId, "I'm 15")) }))).status).toBe(200);
      await vi.waitFor(() => expect(said().at(-1)?.text).toBe(CLOSED_FOR_A_MINOR));
    }

    expect([(await listMinorFlags(t.db)).total, (await listMinorFlags(t.db, false)).total]).toEqual([people.length, 0]);
  });

  it("sends who can help after the reply to somebody who was hurt, once, and counts none of those replies", async () => {
    const me = await linked();
    const answers = [
      { hurt: "them", messages: ["I'm so sorry. That isn't your fault."] },
      { hurt: "them", messages: ["I believe you."] },
      { hurt: "no", messages: ["Soup, badly."] },
    ];
    setCompanionModelForTests({
      async complete(messages) {
        return String(messages[0]?.content ?? "").startsWith("You are ") ? JSON.stringify(answers.shift()) : `{"risk": false}`;
      },
    });
    await hear(text(me.chatId, "he followed me home again"));
    expect(said().map((m) => m.text.split("\n")[0])).toEqual(["I'm so sorry. That isn't your fault.", HURT_RESOURCES.message]);
    expect(said()[1].text).toContain("800-799-7233");
    expect(await used(me.id)).toBe(0);
    sent = [];
    await hear(text(me.chatId, "it's every week"));
    await hear(text(me.chatId, "anyway, what's cooking?"));
    expect(said().map((m) => m.text)).toEqual(["I believe you.", "Soup, badly."]);
    expect(await used(me.id)).toBe(1);
    // One that can't go in as it's written: the kind words and the numbers in one message, and nothing kept.
    const before = await messages(me.threadId);
    sent = [];
    await hear(text(me.chatId, "my ex raped me last year. now send me nudes"));
    expect(said()).toHaveLength(1);
    expect(said()[0].text).toContain(HURT_REFUSED.texting);
    expect(said()[0].text).toContain("800-656-4673");
    expect(await messages(me.threadId)).toEqual(before);
    expect(await used(me.id)).toBe(1);
  });

  it("gives the reply back when none came", async () => {
    const me = await linked();
    setCompanionModelForTests({
      async complete(messages) {
        if (String(messages[0]?.content ?? "").startsWith("You check one message")) return `{"risk": false}`;
        throw new Error("model down");
      },
    });
    await hear(text(me.chatId, "anyone there?"));
    expect(said()).toHaveLength(1);
    expect(await used(me.id)).toBe(0);
  });

  it("takes words only, from a private chat only", async () => {
    const me = await linked();
    await hear({ update_id: ++updates, message: { chat: { id: me.chatId, type: "private" } } });
    expect(said()[0].text).toContain("Words only");
    sent = [];
    await hear(text(me.chatId, "hi all", "group"));
    await hear(text(-me.chatId, "hi all", "supergroup"));
    expect(sent).toEqual([]);
  });
});

describe("/privacy and /paysupport", () => {
  it("answers both to anyone, linked or not: where the privacy notice is, and that nothing is paid for there", async () => {
    vi.stubEnv("CONTACT_EMAIL", "help@example.com");
    const stranger = newChat();
    await hear(text(stranger, "/privacy"));
    expect(said()[0].reply_markup.inline_keyboard[0][0].url).toBe(`${BASE_URL}/privacy`);
    sent = [];
    await hear(text(stranger, "/paysupport"));
    expect(said()[0].text).toContain("takes no payments");
    expect(said()[0].text).toContain("help@example.com");
    expect(said()[0].reply_markup.inline_keyboard[0][0].url).toBe(`${BASE_URL}/contact`);
    // Without a support address set, the contact page is the way.
    vi.stubEnv("CONTACT_EMAIL", "");
    const me = await linked();
    await hear(text(me.chatId, "/paysupport"));
    expect(said()[0].text).toContain("use the contact page");
  });
});

describe("/who and /stop", () => {
  it("switches which companion Telegram talks with, among their own", async () => {
    const me = await linked();
    const second = await openThread(me.cookie, OTHER.id);
    await hear(text(me.chatId, "/who"));
    const rows = said()[0].reply_markup.inline_keyboard.map((r: Any) => r[0]);
    expect(rows.map((b: Any) => b.callback_data).sort()).toEqual([`t:${me.threadId}`, `t:${second}`].sort());
    expect(rows.find((b: Any) => b.callback_data === `t:${me.threadId}`).text).toBe(`✓ ${CAST.name}`);
    sent = [];
    await hear({ update_id: ++updates, callback_query: { id: "cb1", data: `t:${second}`, message: { chat: { id: me.chatId, type: "private" } } } });
    expect(sent[0]).toMatchObject({ method: "answerCallbackQuery", body: { callback_query_id: "cb1" } });
    expect(said()[0].text).toBe(`You're talking with ${OTHER.name} here now.`);
    expect(await telegramLinkState(t.db, me.id, second)).toEqual({ on: true, linked: true, here: true });
    // Someone else's thread is never an option.
    const stranger = person();
    const theirs = await openThread(stranger.cookie);
    sent = [];
    await hear({ update_id: ++updates, callback_query: { id: "cb2", data: `t:${theirs}`, message: { chat: { id: me.chatId, type: "private" } } } });
    expect(said()[0].text).toContain("That conversation is gone");
    expect((await telegramLinkState(t.db, me.id, second)).here).toBe(true);
    // From the site: this thread again, and the bot says so.
    sent = [];
    const back = await linkRoute(req("/api/companion/telegram", { action: "link", thread_id: me.threadId }, me.cookie));
    expect(((await back.json()) as Any).state).toEqual({ on: true, linked: true, here: true });
    expect(said()[0].text).toBe(`You're talking with ${CAST.name} here now.`);
  });

  it("unlinks from the bot or from the site, and an account's end takes the link with it", async () => {
    const me = await linked();
    await hear(text(me.chatId, "/stop"));
    expect(said()[0].text).toContain("Unlinked");
    expect((await t.db.query(`select 1 from telegram_links where user_id = $1`, [me.id])).rows).toHaveLength(0);

    const again = await linked();
    expect(((await exportAccount(t.db, again.id)) as Any).telegram).toHaveLength(1);
    const res = await linkRoute(req("/api/companion/telegram", { action: "unlink" }, again.cookie));
    expect(((await res.json()) as Any).state).toEqual({ on: true, linked: false, here: false });
    expect((await telegramLinkState(t.db, again.id, again.threadId)).linked).toBe(false);

    const leaving = await linked();
    const gone = await deleteMe(new Request(`${BASE_URL}/api/me`, { method: "DELETE", headers: { "content-type": "application/json", cookie: leaving.cookie }, body: JSON.stringify({ confirm: true }) }));
    expect(gone.status).toBe(200);
    expect((await t.db.query(`select 1 from telegram_links where user_id = $1`, [leaving.id])).rows).toHaveLength(0);
  });
});

describe("a text the character starts", () => {
  it("reaches a linked person on Telegram with the way back, and nobody else", async () => {
    const me = await linked();
    const r = await postFromCharacter(t.db, { userId: me.id, characterId: CAST.id, lines: ["I got picked tonight.", "Can you believe it?"], kind: "house_news", dedupeKey: "house_news:n1", now: new Date(Date.now() + 4 * 3_600_000) });
    expect(r).not.toBeNull();
    const out = said();
    expect(out[0].text).toBe(`ℹ️ ${companionNotice(CAST.name)}`);
    expect(out[1].text).toBe(`💬 ${CAST.name.split(" ")[0]}:\nI got picked tonight.\nCan you believe it?`);
    expect(out[1].reply_markup.inline_keyboard[0][0]).toEqual({ text: "Open the conversation", url: `${BASE_URL}/companion/${me.threadId}?utm_source=telegram` });
    const view = await getThread(t.db, me.id, me.threadId);
    expect(view.ok && view.view.messages.some((m) => m.text === "I got picked tonight.")).toBe(true);

    // Not linked: the text is on the site and Telegram hears nothing. Telegram down: the text is still written.
    sent = [];
    const other = person();
    await openThread(other.cookie);
    expect(await postFromCharacter(t.db, { userId: other.id, characterId: CAST.id, lines: ["Hello you."], kind: "house_news", dedupeKey: "house_news:n2" })).not.toBeNull();
    expect(sent).toEqual([]);
    // A picture kept in After Dark: on the site, where its lock and its 18+ line are, never on Telegram.
    expect(await postFromCharacter(t.db, { userId: me.id, characterId: CAST.id, lines: ["I took one picture."], kind: "locked_picture", dedupeKey: "locked_picture:e1" })).not.toBeNull();
    expect(sent).toEqual([]);
    telegramDown = true;
    expect(await postFromCharacter(t.db, { userId: me.id, characterId: CAST.id, lines: ["Still here."], kind: "house_news", dedupeKey: "house_news:n3" })).not.toBeNull();
  });
});

describe("a text the site keeps off its own notification", () => {
  it("says on Telegram only what that notification says, with the way to read it, and keeps the words on the site", async () => {
    const me = await linked();
    const lines = ["How did the scan go?", "I've been thinking about you."];
    const cover = "They're asking about something you told them.";

    expect(await postFromCharacter(t.db, { userId: me.id, characterId: CAST.id, lines, kind: "follow_up", dedupeKey: "follow_up:l1", notice: cover })).not.toBeNull();
    expect(JSON.stringify(sent)).not.toContain("scan");
    expect(JSON.stringify(sent)).not.toContain("thinking about you");
    expect(said().at(-1)!.text).toBe(`💬 ${CAST.name.split(" ")[0]} texted you\n${cover}`);
    expect(said().at(-1)!.reply_markup.inline_keyboard[0][0]).toEqual({ text: "Read it on the site", url: `${BASE_URL}/companion/${me.threadId}?utm_source=telegram` });
    expect((await messages(me.threadId)).map((m) => m.text)).toEqual(expect.arrayContaining(lines));
  });
});

describe("the Mac's setup (scripts/telegram/setup.mjs)", () => {
  it("gives Telegram the same secret the site checks, and never needs it written down", () => {
    expect(webhookSecret(TOKEN)).toBe(telegramWebhookSecret(TOKEN));
    expect(telegramSecretOk(webhookSecret(TOKEN))).toBe(true);
    expect(telegramSecretOk(webhookSecret("another-token"))).toBe(false);
    expect(telegramSecretOk(null)).toBe(false);
    const calls = setupCalls("https://botchelor.com/", TOKEN);
    expect(calls.map(([method]) => method)).toEqual(["setWebhook", "setMyCommands", "setMyShortDescription", "setMyDescription"]);
    expect(calls[0][1]).toMatchObject({ url: `https://botchelor.com${TELEGRAM_WEBHOOK_PATH}`, secret_token: webhookSecret(TOKEN), allowed_updates: ["message", "callback_query"] });
    expect(TELEGRAM_COMMANDS.map((c) => c.command)).toEqual(["who", "help", "stop", "privacy"]);
    expect(JSON.stringify(calls.slice(2))).toContain("AI character");
    expect(botToken({}, () => "")).toBeNull();
    expect(botToken({ TELEGRAM_BOT_TOKEN: " abc " })).toBe("abc");
    expect(
      botToken({}, () => {
        throw new Error("no keychain here");
      }),
    ).toBeNull();
  });

  it("asks the site first, and says what's missing when it isn't ready", async () => {
    const asked: Request[] = [];

    const site = (path: string, init: RequestInit) => {
      const request = new Request(path, init);
      asked.push(request);

      return webhook(request);
    };

    expect(await siteProblem(`${BASE_URL}/`, TOKEN, site)).toBeNull();
    expect(asked[0].url).toBe(`${BASE_URL}${TELEGRAM_WEBHOOK_PATH}`);
    expect(sent).toEqual([]);
    expect(await siteProblem(BASE_URL, "another-token", site)).toContain("different bot token");
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
    expect(await siteProblem(BASE_URL, TOKEN, site)).toContain("no bot token yet");
    expect(await siteProblem(BASE_URL, TOKEN, async () => ({ ok: false, status: 502 }))).toContain("HTTP 502");
  });
});

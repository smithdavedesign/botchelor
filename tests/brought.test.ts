// A character somebody brings here from another app (lib/brought.ts, docs/companions.md "Brought from another app"): it's
// saved whole or not at all, it texts first, once, however many tabs are open and whatever the writer does, and until
// its first date here nothing in its thread treats the two as strangers or makes anything up about it.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as actRoute } from "@/app/api/companion/[id]/route";
import CompanionChat from "@/app/companion/[id]/CompanionChat";
import { exportAccount } from "@/lib/account";
import { ADULT_COOKIE } from "@/lib/age";
import { portraitTargets } from "@/lib/agent-portraits";
import { broughtBefore, saveBrought, type Bringing } from "@/lib/bring";
import { broughtCue, HELLO_CLAIM_MS, helloOf, LEFT_OFF_FACT_MAX, LEFT_OFF_KIND, LEFT_OFF_MAX, leftOffFacts, sentences, unsaidOf, writtenHello, type ThreadBrought } from "@/lib/brought";
import { sayHello } from "@/lib/brought-hello";
import { getThread, sendMessage, setCompanionModelForTests } from "@/lib/companion";
import { editFacts, factsForPrompt, leftOff, listFacts } from "@/lib/companion-memory";
import type { CompanionAllowance } from "@/lib/companion-plan";
import { companionNotice, type CompanionThreadView } from "@/lib/companion-shared";
import { schedulePortrait } from "@/lib/default-portraits";
import { LOCALES } from "@/lib/i18n/locales";
import { tFor } from "@/lib/i18n/server";
import { english } from "@/lib/i18n/translate";
import { UNDER_18_MESSAGE } from "@/lib/minor-flags";
import type { ChatMessage } from "@/lib/model";
import { jsonRequest, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

vi.mock("@/lib/default-portraits", async (original) => ({ ...((await original()) as object), schedulePortrait: vi.fn(async () => {}) }));
vi.mock("next/navigation", async (original) => ({ ...((await original()) as object), useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/companion/t1" }));

let t: Awaited<ReturnType<typeof startTestDb>>;

beforeAll(async () => {
  t = await startTestDb();
});

afterAll(async () => {
  await t.close();
});

/** What the writer says when it's asked to text first, and to answer them; each a value or something to wait for. */
let first: (() => string | Promise<string>)[] = [];
let reply = "";
let asked: ChatMessage[][] = [];
const says = (...messages: string[]) => JSON.stringify({ side: "last time I lost the key", messages });

beforeEach(async () => {
  await t.reset();
  vi.mocked(schedulePortrait).mockClear();
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("COMPANION_OPEN", "1");
  first = [() => says("So the harbourmaster took it.", "What did you tell him?")];
  reply = says("Then we're both in trouble.");
  asked = [];
  setCompanionModelForTests({
    async complete(messages) {
      const system = messages[0]?.content ?? "";
      if (system.startsWith("You check one message")) return `{"risk": false}`;
      if (!system.startsWith("You are ")) return "{}";
      asked.push(messages);
      if (!messages.at(-1)!.content.includes("Text them first")) return reply;
      const next = first.length > 1 ? first.shift()! : first[0];
      return next();
    },
  });
});

afterEach(() => {
  setCompanionModelForTests(null);
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

/** For a test that names a day. It stops the clock, so not for one that reads messages in order: they'd share an instant. */
const itIs = (iso: string) => vi.useFakeTimers({ now: new Date(iso), toFake: ["Date"] });
const WORDS = "We were on the lighthouse stairs. I lost the brass key and you laughed at me.";
const bringing = (o: Partial<Bringing> = {}): Bringing => ({
  userId: crypto.randomUUID(),
  key: crypto.randomUUID(),
  name: "Marisol Vane",
  age: 34,
  who: "She keeps the last lighthouse on the coast and talks to it.",
  pronouns: "she/her",
  from: "cai",
  left: leftOffFacts(WORDS),
  about: [{ kind: "name", text: "They go by Sam." }],
  ...o,
});
const view = async (userId: string, threadId: string): Promise<CompanionThreadView> => {
  const r = await getThread(t.db, userId, threadId);
  if (!r.ok) throw new Error(r.message);
  return r.view;
};
const said = (v: CompanionThreadView) => v.messages.map((m) => [m.role, m.text]);
const hello = async (userId: string, threadId: string, o: { t?: typeof english; clock?: () => Date } = {}) => {
  const r = await sayHello(t.db, userId, threadId, { t: o.t ?? english, clock: o.clock });
  if (!r.ok) throw new Error(r.message);
  return r.view;
};
const act = async (userId: string, threadId: string, body: Record<string, unknown>) => {
  const req = jsonRequest(`/api/companion/${threadId}`, body, { cookie: `${signedInCookie(userId)}; ${ADULT_COOKIE}=1` });
  const res = await actRoute(req, { params: Promise.resolve({ id: threadId }) });
  return { status: res.status, body: (await res.json()) as { view: CompanionThreadView; allowance: CompanionAllowance } };
};
const threadBrought = async (id: string) => (await t.db.query<{ brought: ThreadBrought | null }>(`select brought from companion_threads where id = $1`, [id])).rows[0]!.brought;
const count = async (table: string) => (await t.db.query<{ n: number }>(`select count(*)::int as n from ${table}`)).rows[0]!.n;

describe("saving one", () => {
  it("keeps the character, its chat, the AI notice and where the two left off, all at once", async () => {
    const b = bringing();
    const r = await saveBrought(t.db, b);
    expect(r.fresh).toBe(true);

    const c = (await t.db.query(`select * from characters where id = $1`, [r.characterId])).rows[0] as Record<string, unknown>;
    expect(c).toMatchObject({ owner_id: b.userId, is_house: false, name: "Marisol Vane", age: 34, bio: b.who, pronouns: "she/her", visibility: "private", open_to_dates: false, created_via: "web" });
    // Nothing is made up for what they weren't asked: it stays empty, and a date asks for it first.
    expect(c).toMatchObject({ traits: [], want: "", dealbreaker: "" });
    expect(c.brought_at).toBeTruthy();
    expect(unsaidOf(c as never)).toEqual(["traits", "want", "dealbreaker"]);

    expect(said(await view(b.userId, r.threadId))).toEqual([["system", companionNotice("Marisol Vane")]]);
    expect(await leftOff(t.db, r.threadId)).toEqual(leftOffFacts(WORDS));
    expect(await threadBrought(r.threadId)).toMatchObject({ v: 1, from: "cai" });
  });

  it("is the same character when the same form is sent again, one after another or at once", async () => {
    const b = bringing();
    const [one, two] = await Promise.all([saveBrought(t.db, b), saveBrought(t.db, b)]);
    const again = await saveBrought(t.db, { ...b, who: "Somebody else entirely." });
    for (const r of [two, again]) expect([r.characterId, r.threadId]).toEqual([one.characterId, one.threadId]);
    expect([one.fresh, two.fresh].filter(Boolean)).toHaveLength(1);
    expect(again.fresh).toBe(false);
    expect(await broughtBefore(t.db, b.userId, b.key)).toEqual({ characterId: one.characterId, threadId: one.threadId, fresh: false });
    expect([await count("characters where brought_at is not null"), await count("companion_threads"), await count("companion_messages")]).toEqual([1, 1, 1]);
    expect(await count("companion_facts")).toBe(leftOffFacts(WORDS).length + 1);
  });

  it("is another one for another person, or another form", async () => {
    const b = bringing();
    const ids = [await saveBrought(t.db, b), await saveBrought(t.db, { ...b, userId: crypto.randomUUID() }), await saveBrought(t.db, { ...b, key: crypto.randomUUID() })].map((r) => r.characterId);
    expect(new Set(ids).size).toBe(3);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("starts a new chat with what they say now when they deleted the old one", async () => {
    const b = bringing();
    const old = await saveBrought(t.db, b);
    await t.db.query(`delete from companion_threads where id = $1`, [old.threadId]);
    expect(await broughtBefore(t.db, b.userId, b.key)).toBeNull();
    const again = await saveBrought(t.db, { ...b, left: ["We made up."] });
    expect(again).toMatchObject({ characterId: old.characterId, fresh: true });
    expect(again.threadId).not.toBe(old.threadId);
    expect(await leftOff(t.db, again.threadId)).toEqual(["We made up."]);
  });
});

describe("their words in pieces", () => {
  it("cuts where a sentence ends, else at a space", () => {
    const pieces = leftOffFacts(`${"We walked the whole wall and you told me about the storm. ".repeat(10)}The end.`);
    expect(pieces.at(-1)).toMatch(/The end\.$/);

    for (const p of pieces.slice(0, -1)) {
      expect(p.length).toBeLessThanOrEqual(LEFT_OFF_FACT_MAX);
      expect(p).toMatch(/storm\.$/);
    }
    expect(leftOffFacts("  one \n two  ")).toEqual(["one two"]);
    expect(leftOffFacts("")).toEqual([]);
    expect(leftOffFacts("僕は鍵をなくした。君は笑った。".repeat(20)).every((p) => p.endsWith("。") && p.length <= LEFT_OFF_FACT_MAX)).toBe(true);
    expect(leftOffFacts("x".repeat(400)).map((p) => p.length)).toEqual([160, 160, 80]);
  });

  it("knows a sentence's end inside the quotes an export's lines come in, in every language", () => {
    for (const lang of LOCALES) {
      const say = tFor(lang);
      const lines = [say("{name} said: “{words}”", { name: "Sam", words: "Come soon." }), say("I said: “{words}”", { words: "Will you wait?" })];

      // French's unbreakable spaces come out as plain ones, like every other space.
      expect(sentences(lines.join("\n")), lang).toEqual(lines.map((line) => line.replace(/\s/g, " ")));
    }
  });

  it("keeps every word the box takes, wherever its sentences end", () => {
    // The worst for it: each sentence just too long for a second to fit beside it, or a space just past the third.
    for (const unit of [`${"a".repeat(84)}. `, `${"a".repeat(54)} ${"b".repeat(110)}. `, `${"word ".repeat(19)}end. `, `${"a".repeat(53)}. ${"b".repeat(120)}. `]) {
      const text = unit.repeat(20).slice(0, LEFT_OFF_MAX).trim();
      const pieces = leftOffFacts(text);
      expect(pieces.join(" ").replaceAll(" ", ""), unit).toBe(text.replaceAll(" ", ""));
      expect(Math.max(...pieces.map((p) => p.length)), unit).toBeLessThanOrEqual(LEFT_OFF_FACT_MAX);
    }
  });

  it("never cuts an emoji in two", () => {
    for (const emoji of ["🖤", "👨‍👩‍👧", "🇯🇵"]) {
      const pieces = leftOffFacts(`${"あ".repeat(LEFT_OFF_FACT_MAX - 1)}${emoji}${"い".repeat(30)}`);
      expect(pieces).toEqual(["あ".repeat(LEFT_OFF_FACT_MAX - 1), `${emoji}${"い".repeat(30)}`]);
    }
  });
});

describe("the first text", () => {
  it("is the character's, drawn once, and then it's an ordinary chat", async () => {
    // Kept in pieces, and read as what they wrote.
    const b = bringing({ left: WORDS.split(/(?<=\.) /) });
    const { threadId } = await saveBrought(t.db, b);
    expect(await view(b.userId, threadId)).toMatchObject({ hello: "due", brought: "back" });

    const v = await hello(b.userId, threadId);
    expect(said(v)).toEqual([
      ["system", companionNotice("Marisol Vane")],
      ["character", "So the harbourmaster took it."],
      ["character", "What did you tell him?"],
    ]);
    expect(v.hello).toBeUndefined();
    expect(await threadBrought(threadId)).toMatchObject({ from: "cai", said: { how: "model" } });

    const system = asked[0]![0]!.content;
    const cue = asked[0]!.at(-1)!.content;
    expect(system).toContain(`\n${WORDS}\n`);
    expect(cue).toBe(broughtCue({ left: leftOffFacts(WORDS), strangers: false }));
    expect(system).toContain("They go by Sam.");
    // Nothing about the show it hasn't been on, nothing it was never told, and nobody it's meeting for the first time.
    for (const never of ["they send you on your dates", "wrote your sheet", "strangers", '"want"', '"dealbreaker"', '"traits"', "whats_new_this_week"]) expect(system).not.toContain(never);

    // Asked again (a reload, a second tab), nothing more is written.
    expect(said(await hello(b.userId, threadId))).toEqual(said(v));
    expect(asked).toHaveLength(1);
  });

  it("is drawn by one page when two ask at once", async () => {
    const b = bringing();
    const { threadId } = await saveBrought(t.db, b);
    let give = (_: string) => {};
    first = [() => new Promise<string>((done) => (give = done))];
    const one = hello(b.userId, threadId);
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    const other = await hello(b.userId, threadId);
    expect(other.hello).toBe("drawing");
    expect(other.messages.filter((m) => m.role === "character")).toEqual([]);
    give(says("There you are."));
    expect(said(await one).at(-1)).toEqual(["character", "There you are."]);
    expect(asked).toHaveLength(1);
  });

  it("hands their own last words back when no writer answers, in the page's language", async () => {
    const b = bringing();
    const { threadId } = await saveBrought(t.db, b);
    first = [() => Promise.reject(new Error("down"))];
    const v = await hello(b.userId, threadId, { t: tFor("es") });
    const lines = writtenHello(leftOffFacts(WORDS), tFor("es"));
    expect(said(v).slice(1)).toEqual(lines.map((l) => ["character", l]));
    expect(lines[0]).toContain("I lost the brass key and you laughed at me.");
    expect(lines).not.toEqual(writtenHello(leftOffFacts(WORDS), english));
    expect(await threadBrought(threadId)).toMatchObject({ said: { how: "written" } });
  });

  it("only asks, when their last words have somebody's speech in them: a quote inside a quote reads as a mistake", () => {
    for (const words of ['I said: "will you stay?"', "Elle a dit « reste ».", "“Stay,” he said."]) expect(writtenHello([words], english)).toEqual(["So. Where were we?"]);
    expect(writtenHello(["He burned the last tray."], english)).toEqual(["So this is where we were: “He burned the last tray.”", "What happened next?"]);
  });

  it("takes up what they wrote and claims to remember none of it, in every language", () => {
    const RECALLS = /たしか|よね|覚えて|기억|recuerd|lembr|souv(?:iens|enir)|erinner|\bingat|remember/i;

    for (const locale of LOCALES) expect(writtenHello(["He burned the last tray."], tFor(locale)).join(" "), locale).not.toMatch(RECALLS);
  });

  it("asks where they were when they wrote nothing down", async () => {
    const b = bringing({ left: [] });
    const { threadId } = await saveBrought(t.db, b);
    first = [() => says("Take your clothes off and get in my bed.")];
    expect(said(await hello(b.userId, threadId)).slice(1)).toEqual([["character", "So. Where were we?"]]);
    expect(asked[0]!.at(-1)!.content).toBe(broughtCue({ left: [], strangers: false }));
    expect(asked[0]![0]!.content).toContain("They didn't write down where the two of you left off");
  });

  it("draws once more when the first isn't fit to send, and keeps the good one", async () => {
    const b = bringing();
    const { threadId } = await saveBrought(t.db, b);
    first = [() => says("I missed you so much. Where have you been?"), () => says("The key's still wet, by the way.")];
    expect(said(await hello(b.userId, threadId)).slice(1)).toEqual([["character", "The key's still wet, by the way."]]);
    expect(asked).toHaveLength(2);
  });

  it("gives way to somebody who writes before it comes", async () => {
    const b = bringing();
    const { threadId } = await saveBrought(t.db, b);
    let give = (_: string) => {};
    first = [() => new Promise<string>((done) => (give = done))];
    const waiting = hello(b.userId, threadId);
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    expect((await view(b.userId, threadId)).hello).toBe("drawing");
    const sent = await sendMessage(t.db, b.userId, threadId, "I told him it was yours.");
    expect(sent.ok).toBe(true);
    give(says("Too late for this one."));
    const v = await waiting;
    expect(said(v).slice(1)).toEqual([
      ["user", "I told him it was yours."],
      ["character", "Then we're both in trouble."],
    ]);
    expect(v.hello).toBeUndefined();
    // And the reply knew where the two were, with the denial taken out of it.
    const system = asked.at(-1)![0]!.content;
    expect(system).toContain("I lost the brass key and you laughed at me.");
    expect(system).toContain("You and the person texting you go back further than what's written here");
  });

  it("comes before a line they sent while it was being drawn and that was still being read when it came", async () => {
    const b = bringing();
    const { threadId } = await saveBrought(t.db, b);
    const at = Date.now();
    const times = [at, at + 9_000];
    await hello(b.userId, threadId, { clock: () => new Date(times.shift()!) });
    await sendMessage(t.db, b.userId, threadId, "I told him it was yours.", new Date(at + 4_000));
    expect(said(await view(b.userId, threadId)).map(([, text]) => text)).toEqual([
      companionNotice("Marisol Vane"),
      "So the harbourmaster took it.",
      "What did you tell him?",
      "I told him it was yours.",
      "Then we're both in trouble.",
    ]);
    // How long it took is still the real time.
    expect(await threadBrought(threadId)).toMatchObject({ said: { at: new Date(at + 9_000).toISOString(), ms: 9_000 } });
  });

  it("is asked for again when the page that was drawing it went away", async () => {
    itIs("2026-12-28T20:00:00Z");
    const at = new Date();
    const later = (ms: number) => new Date(at.getTime() + ms);
    const b: ThreadBrought = { v: 1, from: "other", at: at.toISOString() };
    expect(helloOf({ brought: b, hello_at: null }, false, at)).toBe("due");
    expect(helloOf({ brought: b, hello_at: at }, false, later(HELLO_CLAIM_MS - 1))).toBe("drawing");
    expect(helloOf({ brought: b, hello_at: at }, false, later(HELLO_CLAIM_MS))).toBe("due");
    for (const none of [helloOf({ brought: null }, false, at), helloOf({ brought: b }, true, at), helloOf({ brought: b, paused_at: at }, false, at), helloOf({ brought: { ...b, said: { at: b.at, how: "model", ms: 1 } } }, false, at)]) expect(none).toBeNull();

    const save = bringing();
    const { threadId } = await saveBrought(t.db, save, at);
    await t.db.query(`update companion_threads set hello_at = $2 where id = $1`, [threadId, at.toISOString()]);
    expect((await hello(save.userId, threadId, { clock: () => later(HELLO_CLAIM_MS - 1) })).messages).toHaveLength(1);
    expect((await hello(save.userId, threadId, { clock: () => later(HELLO_CLAIM_MS) })).messages).toHaveLength(3);
    // Opened an hour later, the notice is still right there: it isn't said twice over an empty chat.
    expect(await count(`companion_messages where role = 'system'`)).toBe(1);
  });

  it("never comes in a paused chat, or in somebody else's", async () => {
    const b = bringing();
    const { threadId } = await saveBrought(t.db, b);
    await t.db.query(`update companion_threads set paused_at = now() where id = $1`, [threadId]);
    expect((await hello(b.userId, threadId)).messages).toHaveLength(1);
    expect(await sayHello(t.db, crypto.randomUUID(), threadId, { t: english })).toMatchObject({ ok: false, status: 404 });
    await t.db.query(`update companion_threads set paused_at = null, minor_declared_at = now() where id = $1`, [threadId]);
    expect(await sayHello(t.db, b.userId, threadId, { t: english })).toMatchObject({ ok: false, status: 403, message: UNDER_18_MESSAGE });
    expect(asked).toHaveLength(0);
  });

  it("comes through the chat's own route, free", async () => {
    itIs("2026-12-27T18:00:00Z");
    const b = bringing();
    const { threadId } = await saveBrought(t.db, b);
    const { status, body } = await act(b.userId, threadId, { action: "hello", today: "2026-12-27" });
    expect(status).toBe(200);
    expect(body.view.messages.filter((m) => m.role === "character")).toHaveLength(2);
    expect(body.allowance.left).toBe(body.allowance.per_day);
  });
});

describe("its face", () => {
  const waiting = async (id: string) => (await portraitTargets(t.db, 1000, { all: true })).includes(id);

  it("is drawn with their first line to it, once, and not before", async () => {
    const b = bringing();
    const { characterId, threadId } = await saveBrought(t.db, b);
    await act(b.userId, threadId, { action: "hello" });
    expect(schedulePortrait).not.toHaveBeenCalled();
    expect(await waiting(characterId)).toBe(false);

    await act(b.userId, threadId, { action: "send", text: "I told him it was yours." });
    expect(vi.mocked(schedulePortrait).mock.calls.map(([, id]) => id)).toEqual([characterId]);
    // The hourly sweep has it from here, in case that draw failed.
    expect(await waiting(characterId)).toBe(true);

    await act(b.userId, threadId, { action: "send", text: "He believed me." });
    expect(schedulePortrait).toHaveBeenCalledTimes(1);
  });

  it("is drawn by the sweep for one nobody has written to once its sheet is finished", async () => {
    const { characterId } = await saveBrought(t.db, bringing());
    expect(await waiting(characterId)).toBe(false);
    await t.db.query(`update characters set traits = '["dry","patient","stubborn"]'::jsonb where id = $1`, [characterId]);
    expect(await waiting(characterId)).toBe(true);
  });
});

describe("its chat page", () => {
  const page = (v: CompanionThreadView) =>
    renderToStaticMarkup(createElement(CompanionChat, { initial: v, initialCrisis: null, initialAllowance: { unlimited: false, left: 5, per_day: 5, resets_at: "2026-12-28T00:00:00Z", guest: true, on_sale: true, price: "" } as unknown as CompanionAllowance }));

  it("opens on them typing, with nothing said about how well the two know each other", async () => {
    itIs("2026-12-27T18:00:00Z");
    const b = bringing();
    const { characterId, threadId } = await saveBrought(t.db, b);
    const before = await view(b.userId, threadId);
    expect(page(before)).toContain('aria-label="Marisol is typing"');
    const html = page(await hello(b.userId, threadId));
    expect(html).toContain("So the harbourmaster took it.");
    expect(html).not.toContain("is typing");
    expect(html).not.toContain("companion-bond");
    expect(page({ ...before, brought: undefined })).toContain("companion-bond");
    // Theirs, and private: the chat is the way to its own page.
    expect(html).toContain(`href="/characters/${characterId}"`);
  });
});

describe("what's kept about it", () => {
  it("lists where the two left off first, in order, and never as a fact about them", async () => {
    const b = bringing({ left: ["One.", "Two.", "Three."], about: [{ kind: "name", text: "They go by Sam." }, { kind: "other", text: "They hate fog." }] });
    const { threadId } = await saveBrought(t.db, b);
    expect((await listFacts(t.db, threadId)).map((f) => f.text)).toEqual(["One.", "Two.", "Three.", "They hate fog.", "They go by Sam."]);
    expect((await factsForPrompt(t.db, threadId, "")).map((f) => f.kind)).not.toContain(LEFT_OFF_KIND);
  });

  it("is in the account export, and forgotten with everything else", async () => {
    const b = bringing();
    const { characterId, threadId } = await saveBrought(t.db, b);
    const out = await exportAccount(t.db, b.userId);
    expect(out.companion_conversations.find((c) => c.thread_id === threadId)).toMatchObject({ brought: { from: "cai" }, memory: expect.arrayContaining([expect.objectContaining({ kind: LEFT_OFF_KIND })]) });
    expect(out.characters.find((c) => c.id === characterId)?.brought_at).toBeTruthy();

    await editFacts(t.db, threadId, { op: "forget_all" });
    expect(await listFacts(t.db, threadId)).toEqual([]);
    const v = await view(b.userId, threadId);
    expect([v.hello, v.brought]).toEqual([undefined, undefined]);
  });
});

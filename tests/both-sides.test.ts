/**
 * Both sides of the date (lib/both-sides.ts, app/episodes/[id]/both-sides, app/api/og/both-sides/[id], the admin desk
 * and scripts/both-sides/write-both-sides.mjs; the next-moves PRD E1, "the unreliable narrator"): each side is written
 * from its own soul and never the other's, a telling is checked before it's kept, only a date aired in public has any,
 * an owner can keep their own side back and nobody else's, and nothing here becomes a memory.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The route renders through next/og: keep the real renderer and record the element, to read the words it drew.
const og = vi.hoisted(() => {
  const elements: ReactElement[] = [];

  return { elements };
});

vi.mock("next/og", async (importOriginal) => {
  const real = await importOriginal<typeof import("next/og")>();

  class RecordingImageResponse extends real.ImageResponse {
    constructor(...args: ConstructorParameters<typeof real.ImageResponse>) {
      og.elements.push(args[0]);
      super(...args);
    }
  }

  return { ...real, ImageResponse: RecordingImageResponse };
});

const nav = vi.hoisted(() => ({
  redirect: vi.fn((to: string) => {
    throw Object.assign(new Error(`redirect ${to}`), { to });
  }),
  notFound: vi.fn(() => {
    throw Object.assign(new Error("not found"), { notFound: true });
  }),
}));

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  redirect: nav.redirect,
  notFound: nav.notFound,
  // The owner's button refreshes the page after a press (app/useAction.ts); nothing presses it here.
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
}));

// Who's looking, for the page's own cookie read (an owner gets the control under their own side).
const viewer = vi.hoisted(() => ({ cookie: "" }));

vi.mock("next/headers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/headers")>()),
  headers: async () => new Headers(),
  cookies: async () => {
    const jar = new Map(
      viewer.cookie
        .split(";")
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p) => [p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1)] as const),
    );

    return { get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined) };
  },
}));

import { BEACON_REFS } from "@/app/funnel";
import { GET as deskRead, POST as deskSave } from "@/app/api/admin/both-sides/route";
import { POST as keepRoute } from "@/app/api/episodes/[id]/both-sides/route";
import { GET as pictureRoute } from "@/app/api/og/both-sides/[id]/route";
import BothSidesPage, { generateMetadata } from "@/app/episodes/[id]/both-sides/page";
import { ANGLES, anglesFor, bothSidesOf, bothSidesOn, buildSideMessages, dueSides, pullLine, saveSides, SIDE_MAX, SIDE_REFUSALS_MAX, sideIssue, tidySide } from "@/lib/both-sides";
import { bothSidesImagePath, bothSidesPath, episodeFromBothSides, sharedBothSidesPath, SIDES_REF } from "@/lib/both-sides-shared";
import { assembleCharacter, type Character } from "@/lib/character";
import type { Turn } from "@/lib/conversation";
import type { CharacterSheet } from "@/lib/engine";
import { sourceOf } from "@/lib/engagement";
import { getEpisodeView } from "@/lib/game";
import type { StoredSoul } from "@/lib/souls";
import { answerOf, batches, sideRequest, SIDES_BATCH, SIDES_MAX_TOKENS } from "../scripts/both-sides/write-both-sides.mjs";
import { api, BASE_URL, episodeJson, jsonRequest, scriptedModel, scriptOutcome, signedInCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

const text = (html: string) => html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const content = (messages: { role: string; content: string }[]) => messages.flatMap((m) => (m.role === "user" ? [m.content] : [])).join("\n");

/** Private words, eight or more in a row, so a telling that quotes them is caught (lib/private-leak.ts). */
const ALPHA = "I still cry at the harbour fireworks every single winter";
const BETA = "nobody knows I practise my jokes in the mirror first";
const soul = (values: string): StoredSoul => ({ values, insecurities: "", humor: "", boundaries: "", romantic: "", communication: "", local_only: false, signals: null });
const sheetA: CharacterSheet = { name: "Mira Quell", age: 27, bio: "A cartographer who maps cities that only exist on Tuesdays.", traits: ["curious", "warm"], want: "Someone who can read a map upside down", dealbreaker: "People who chew with their mouth open", house: false, pronouns: "she/her" };
const sheetB: CharacterSheet = { name: "Otto Fenn", age: 31, bio: "A baker who names every loaf.", traits: ["dramatic", "kind"], want: "An honest taste-tester", dealbreaker: "Anyone rude to waiters", house: false, pronouns: "he/him" };

const CHARS: [Character, Character] = [
  assembleCharacter({ id: "mira-oc", sheet: sheetA, soul: soul(ALPHA), memory: null }),
  assembleCharacter({ id: "otto-oc", sheet: sheetB, soul: soul(BETA), memory: null }),
];

const line = (side: "a" | "b", dialogue: string, action = ""): Turn => ({ side, act: 1, dialogue, action, emotion: "curious", interest: 0.6 });

const LINES: Turn[] = [
  line("a", "So you name every loaf?", "leans on the counter"),
  line("b", "Every one. This is Gerald.", "holds up a sourdough"),
  line("a", "Gerald looks nervous."),
  line("b", "He's seen what you do to maps."),
  line("a", "I fold them. Gently."),
  line("b", "That's what they all say."),
];

const ROW = { id: "ep_1", ending: "friends" as const, ending_detail: null, seed: 4242, setup: null, transcript: LINES, inner_life: { v: 1 as const, lines: [], choices: { a: { see_again: "yes" as const, reason: "He made me laugh." }, b: { see_again: "no" as const, reason: "She folded Gerald's bag." } } }, date_number: null };

const MIRA_SIDE = "Honestly, I ran that whole evening. I asked about the bread, I made him laugh, and when Gerald the sourdough came out I kept a straight face, which is more than he managed. We left as friends because I said so first.";
const OTTO_SIDE = "She says she folds maps gently, and I let that go, because I am generous. I introduced her to Gerald, I carried the conversation, and by the end she was the one laughing. We agreed to be friends, and it was my idea.";

describe("how a side is written (pure)", () => {
  it("each side's prompt holds its own soul and never the other's, and neither dealbreaker", () => {
    const a = content(buildSideMessages(ROW, CHARS, "a"));
    expect(a).toContain(ALPHA);
    expect(a).not.toContain(BETA);
    const b = content(buildSideMessages(ROW, CHARS, "b"));
    expect(b).toContain(BETA);
    expect(b).not.toContain(ALPHA);

    // The dealbreaker is the quiz's answer on the date's page: a telling is public, so its writer is never handed one.
    for (const prompt of [a, b]) {
      expect(prompt).not.toContain("chew with their mouth open");
      expect(prompt).not.toContain("rude to waiters");
    }

    // The other is only who a blind date met: a name and how they look, never their bio or what they want.
    expect(a).not.toContain("names every loaf.");
    expect(a).not.toContain("An honest taste-tester");
    expect(b).not.toContain("only exist on Tuesdays");
  });

  it("both get the same real lines and ending, each its own answer afterwards, and the reason behind neither", () => {
    const a = content(buildSideMessages(ROW, CHARS, "a"));
    const b = content(buildSideMessages(ROW, CHARS, "b"));

    for (const prompt of [a, b]) {
      expect(prompt).toContain('"who":"Otto Fenn","said":"Every one. This is Gerald.","did":"holds up a sourdough"');
      expect(prompt).toContain('"how_it_ended":"Just friends"');
    }

    expect(a).toContain("you said yes");
    expect(b).toContain("you said no");
    expect(a).not.toContain("She folded Gerald's bag.");
    expect(b).not.toContain("He made me laugh.");
  });

  it("deals the two sides different angles, the same every time for one date", () => {
    for (const seed of [1, 2, 3, 4242, "ep_abc", 987654321]) {
      const [a, b] = anglesFor(seed);
      expect(ANGLES).toContain(a);
      expect(ANGLES).toContain(b);
      expect(a).not.toBe(b);
      expect(anglesFor(seed)).toEqual([a, b]);
    }

    expect(content(buildSideMessages(ROW, CHARS, "a"))).toContain(anglesFor(4242)[0]);
    expect(content(buildSideMessages(ROW, CHARS, "b"))).toContain(anglesFor(4242)[1]);
    // Across dates the angles vary: not every date is told from the same two.
    expect(new Set([1, 2, 3, 4, 5, 6, 7, 8].map((s) => anglesFor(s)[0])).size).toBeGreaterThan(2);
  });

  it("tidies what a small model sends: its thinking, its JSON, its markup, and anything past the length", () => {
    expect(tidySide(JSON.stringify({ side: MIRA_SIDE }))).toBe(MIRA_SIDE);
    expect(tidySide(`<think>She would brag.</think>\nSure! Here it is:\n\`\`\`json\n{"side": "${MIRA_SIDE}"}\n\`\`\``)).toBe(MIRA_SIDE);
    expect(tidySide(`"**${MIRA_SIDE}**"`)).toBe(MIRA_SIDE);
    expect(tidySide(`${MIRA_SIDE}\n\n${MIRA_SIDE}`)).toBe(`${MIRA_SIDE} ${MIRA_SIDE}`);
    const long = tidySide(`${MIRA_SIDE} `.repeat(6));
    expect(long.length).toBeLessThanOrEqual(SIDE_MAX);
    expect(long).toMatch(/[.!?…]$/);
  });

  it("keeps a telling only when it is safe, in the first person, and quotes nothing private", () => {
    expect(sideIssue(MIRA_SIDE, CHARS, LINES)).toBeNull();
    expect(sideIssue(OTTO_SIDE, CHARS, LINES)).toBeNull();
    expect(sideIssue("It was fine.", CHARS, LINES)).toBe("short");
    expect(sideIssue(`${MIRA_SIDE} She was only fifteen.`, CHARS, LINES)).toBe("refused");
    expect(sideIssue(`${MIRA_SIDE} As an AI, that is how the script went.`, CHARS, LINES)).toBe("meta");
    expect(sideIssue("Mira ran that whole evening. She asked about the bread, she made him laugh, and when Gerald the sourdough came out she kept a straight face. They left as friends.", CHARS, LINES)).toBe("not_first_person");
    // Its own soul, word for word, and the other's (which its writer never saw: only a coincidence could do it).
    expect(sideIssue(`${MIRA_SIDE} And yes, ${ALPHA}.`, CHARS, LINES)).toBe("private");
    expect(sideIssue(`${MIRA_SIDE} Also, ${BETA}.`, CHARS, LINES)).toBe("private");
    expect(sideIssue(`${MIRA_SIDE} I can't stand people who chew with their mouth open.`, CHARS, LINES)).toBe("dealbreaker");
    // What its dates have taught it is in its prompt too, and only its owner sees that: quoting it is the same leak.
    const lesson = "I talk over people the moment I start to like them";
    const learned: [Character, Character] = [{ ...CHARS[0], lessons: { lines: [lesson], trying_next: null } }, CHARS[1]];
    expect(sideIssue(`${MIRA_SIDE} The truth is ${lesson}.`, learned, LINES)).toBe("private");
    expect(sideIssue(`${MIRA_SIDE} The truth is ${lesson}.`, CHARS, LINES)).toBeNull();
    // So are the answers it keeps to itself, and the private entries of its life so far; a public entry is no leak.
    const ex = "My last one left me for a man who restores church organs";
    const kept: [Character, Character] = [{ ...CHARS[0], extras: { ...CHARS[0].extras, baggage: ex } }, CHARS[1]];
    expect(sideIssue(`${MIRA_SIDE} For the record, ${ex}.`, kept, LINES)).toBe("private");
    const entry = "I spent two winters mapping a glacier nobody had named yet";
    const lived = (shown: boolean): [Character, Character] => [{ ...CHARS[0], life: { self: { work: [entry] }, public: shown ? { work: [entry] } : {} } }, CHARS[1]];
    expect(sideIssue(`${MIRA_SIDE} You know ${entry}.`, lived(false), LINES)).toBe("private");
    expect(sideIssue(`${MIRA_SIDE} You know ${entry}.`, lived(true), LINES)).toBeNull();
    // What was said on the date is public: quoting a line of it at length is no leak.
    const long: Turn[] = [...LINES, line("b", "I have named every single loaf I ever baked, even the burnt ones")];
    const quoting: [Character, Character] = [CHARS[0], assembleCharacter({ id: "otto-oc", sheet: sheetB, soul: soul("I have named every single loaf I ever baked, even the burnt ones"), memory: null })];
    expect(sideIssue(`${MIRA_SIDE} He told me, I have named every single loaf I ever baked, even the burnt ones.`, quoting, long)).toBeNull();
  });

  it("picks one line for the share picture: the first sentence that fits whole, else the start, cut", () => {
    expect(pullLine(MIRA_SIDE)).toBe("Honestly, I ran that whole evening.");
    expect(pullLine("No. I never said that about the bread, and I would like it noted that Gerald started it.")).toBe("I never said that about the bread, and I would like it noted that Gerald started it.");
    const run = "I walked in and the first thing I did was ask about the bread because everybody knows that is how you find out who a baker really is underneath all that flour and that is exactly what I did";
    expect(pullLine(run).length).toBeLessThanOrEqual(120);
    expect(pullLine(run)).toMatch(/…$/);
  });

  it("its addresses, its share tag, and the switch", () => {
    expect(bothSidesPath("ep 1")).toBe("/episodes/ep%201/both-sides");
    expect(sharedBothSidesPath("ep_1")).toBe(`/episodes/ep_1/both-sides?ref=${SIDES_REF}`);
    expect(episodeFromBothSides("ep_1")).toBe(`/episodes/ep_1?ref=${SIDES_REF}`);
    expect(bothSidesImagePath("ep_1")).toBe("/api/og/both-sides/ep_1");
    expect(bothSidesImagePath("ep_1", "k3")).toBe("/api/og/both-sides/ep_1?v=k3");
    expect(BEACON_REFS).toContain(SIDES_REF);
    expect(sourceOf({ ref: SIDES_REF })).toBe("sides_share");
    expect(bothSidesOn({})).toBe(true);
    expect(bothSidesOn({ BOTH_SIDES: "0" })).toBe(false);
  });
});

describe("the Mac script's own pieces (pure)", () => {
  it("asks the local model for a short answer, a little warmer on each new try, and drops its thinking", () => {
    const messages = [{ role: "user", content: "tell it" }];
    expect(sideRequest("llama3.1", messages)).toEqual({ model: "llama3.1", messages, temperature: 0.8, max_tokens: SIDES_MAX_TOKENS, stream: false });
    expect(sideRequest("llama3.1", messages, 2).temperature).toBeCloseTo(1.0);
    expect(sideRequest("llama3.1", messages, 9).temperature).toBe(1.1);
    expect(answerOf({ choices: [{ message: { content: "<think>hm</think>\n  I ran the evening. " } }] })).toBe("I ran the evening.");
    expect(answerOf(null)).toBe("");
    expect(batches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(batches(Array.from({ length: 25 }, (_, i) => i)).map((b) => b.length)).toEqual([SIDES_BATCH, SIDES_BATCH, 5]);
  });

  it("keeps the prompts off the disk and out of its output: they hold a private soul", () => {
    const source = readFileSync(new URL("../scripts/both-sides/write-both-sides.mjs", import.meta.url), "utf8");
    expect(source).not.toMatch(/writeFileSync|appendFileSync|createWriteStream/);
    expect(source).not.toMatch(/console\.\w+\([^)]*messages/);
  });
});

describe("on real dates", () => {
  const KEY = ["both", "sides", "desk", "key"].join("-");
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
    og.elements.length = 0;
    viewer.cookie = "";
    vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
    vi.stubEnv("FRONTIER_PASSWORD", KEY);
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  /** Two people, a character each with a private soul, and their date: booked, played out in LINES, and not aired yet. */
  async function date(opts: { lines?: Turn[] } = {}) {
    const host = signedInCookie(randomUUID());
    const partner = signedInCookie(randomUUID());
    const otto = await (await api.createCharacter(validCharacter({ name: "Otto Fenn", bio: sheetB.bio, want: sheetB.want, dealbreaker: sheetB.dealbreaker, soul: { values: BETA } }), partner)).json();
    const mira = await (await api.createCharacter(validCharacter({ dealbreaker: sheetA.dealbreaker, soul: { values: ALPHA } }), host)).json();
    scriptOutcome({ ending: "friends" });
    scriptedModel([episodeJson()]);
    const res = await api.createEpisode({ character_id: mira.id, blind: true }, host);

    if (res.status !== 200) throw new Error(`date setup failed with ${res.status}: ${await res.text()}`);
    const episode: { id: string } = await res.json();
    await t.db.query(`update episodes set transcript = $2::jsonb where id = $1`, [episode.id, JSON.stringify(opts.lines ?? LINES)]);

    return { host, partner, mira, otto, id: episode.id };
  }

  async function aired(opts: { lines?: Turn[] } = {}) {
    const d = await date(opts);
    expect((await api.reveal(d.id, d.host)).status).toBe(200);

    return d;
  }

  const told = (id: string) => [
    { episode_id: id, side: "a" as const, text: JSON.stringify({ side: MIRA_SIDE }) },
    { episode_id: id, side: "b" as const, text: OTTO_SIDE },
  ];

  type StoredSide = { text?: string; line?: string; by?: string | null; hidden?: boolean };

  type Stored = { a?: StoredSide; b?: StoredSide; refused?: { a?: number; b?: number } };

  const stored = async (id: string) => (await t.db.query<{ both_sides: Stored | null }>(`select both_sides from episodes where id = $1`, [id])).rows[0].both_sides;

  const desk = (path: string, init: { method?: string; body?: string } = {}, key: string | null = KEY) => {
    const headers = new Headers({ "content-type": "application/json" });

    if (key) headers.set("x-frontier-key", key);

    return new Request(`${BASE_URL}${path}`, { ...init, headers });
  };

  type Sent = { episode_id: string; side: "a" | "b"; text: string };

  const save = (body: { action: "save"; sides: Sent[]; written_by?: string }, key: string | null = KEY) => deskSave(desk("/api/admin/both-sides", { method: "POST", body: JSON.stringify(body) }, key));
  const page = async (id: string) => text(renderToStaticMarkup(await BothSidesPage({ params: Promise.resolve({ id }) })));
  const picture = (id: string) => pictureRoute(new Request(`${BASE_URL}${bothSidesImagePath(id)}`), { params: Promise.resolve({ id }) });
  const keep = (id: string, body: { hidden: boolean; character_id?: string }, cookie: string) => keepRoute(jsonRequest(`/api/episodes/${id}/both-sides`, body, { cookie }), { params: Promise.resolve({ id }) });

  it("only a date that has aired in public is waiting: never unaired, private, a roleplay, a group night, too short or in another language", async () => {
    const unaired = await date();
    expect(await dueSides(t.db)).toEqual([]);
    expect((await api.reveal(unaired.id, unaired.host)).status).toBe(200);
    const jobs = await dueSides(t.db);
    expect(jobs.map((j) => [j.episode_id, j.side, j.name, j.with])).toEqual([
      [unaired.id, "a", "Mira Quell", "Otto Fenn"],
      [unaired.id, "b", "Otto Fenn", "Mira Quell"],
    ]);
    // Each prompt holds its own character's soul, as stored, and not the other's.
    expect(content(jobs[0].messages)).toContain(ALPHA);
    expect(content(jobs[0].messages)).not.toContain(BETA);
    expect(content(jobs[1].messages)).toContain(BETA);
    expect(content(jobs[1].messages)).not.toContain(ALPHA);

    const off = async (change: string, params: unknown[] = []) => {
      await t.db.query(`update episodes set ${change} where id = $1`, [unaired.id, ...params]);
      const none = await dueSides(t.db);
      expect(none, change).toEqual([]);
    };

    await off(`visibility = 'private'`);
    await off(`visibility = 'unlisted'`);
    await t.db.query(`update episodes set visibility = 'public' where id = $1`, [unaired.id]);
    await off(`setup = coalesce(setup, '{}'::jsonb) || '{"roleplay":{"id":"x"}}'::jsonb`);
    await t.db.query(`update episodes set setup = setup - 'roleplay' where id = $1`, [unaired.id]);
    await off(`setup = coalesce(setup, '{}'::jsonb) || '{"step_in":{"as":"self"}}'::jsonb`);
    await t.db.query(`update episodes set setup = setup - 'step_in' where id = $1`, [unaired.id]);
    await off(`group_id = 'night-1'`);
    await t.db.query(`update episodes set group_id = null where id = $1`, [unaired.id]);
    await off(`transcript = $2::jsonb`, [JSON.stringify(LINES.slice(0, 3))]);
    await t.db.query(`update episodes set transcript = $2::jsonb where id = $1`, [unaired.id, JSON.stringify(LINES)]);
    expect(await dueSides(t.db)).toHaveLength(2);
    // A character that speaks another language (lib/character.ts speaks): the show's check reads English.
    await t.db.query(`update characters set extras = coalesce(extras, '{}'::jsonb) || '{"language":"es"}'::jsonb where id = $1`, [unaired.otto.id]);
    expect(await dueSides(t.db)).toEqual([]);
    // And with the switch off, nothing is handed out at all.
    await t.db.query(`update characters set extras = extras - 'language' where id = $1`, [unaired.otto.id]);
    vi.stubEnv("BOTH_SIDES", "0");
    expect(await dueSides(t.db)).toEqual([]);
  });

  it("the desk hands the prompts to the owner alone, keeps what passes and says why it refused the rest", async () => {
    const d = await aired();

    for (const key of [null, "not-the-key"]) {
      expect((await deskRead(desk("/api/admin/both-sides", {}, key))).status).toBe(403);
      expect((await save({ action: "save", sides: told(d.id) }, key)).status).toBe(403);
    }

    expect(await stored(d.id)).toBeNull();

    const waiting = await (await deskRead(desk("/api/admin/both-sides?dates=5"))).json();
    expect(waiting.dates).toBe(1);
    expect(waiting.sides.map((s: { side: string }) => s.side)).toEqual(["a", "b"]);
    expect((await deskRead(desk("/api/admin/both-sides?house=1"))).status).toBe(200);
    // Two people's characters aren't the show's own cast.
    expect((await (await deskRead(desk("/api/admin/both-sides?house=1"))).json()).sides).toEqual([]);

    // Side a passes; side b quotes its own private soul and is refused.
    const first = await save({ action: "save", written_by: "llama3.1", sides: [told(d.id)[0], { episode_id: d.id, side: "b", text: `${OTTO_SIDE} Also, ${BETA}.` }] });
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ kept: 1, refused: [{ episode_id: d.id, side: "b", kept: false, why: "private" }] });
    let row = await stored(d.id);
    expect(row?.a).toMatchObject({ text: MIRA_SIDE, line: "Honestly, I ran that whole evening.", by: "llama3.1" });
    expect(row?.b?.text).toBeUndefined();
    expect(row?.refused).toEqual({ b: 1 });
    // Only the refused side is still waiting.
    expect((await dueSides(t.db)).map((j) => j.side)).toEqual(["b"]);

    // Written again, it passes; a side already told isn't taken twice.
    const second = await (await save({ action: "save", sides: [{ episode_id: d.id, side: "b", text: OTTO_SIDE }, { episode_id: d.id, side: "a", text: OTTO_SIDE }] })).json();
    expect(second).toMatchObject({ kept: 1, refused: [{ side: "a", why: "not_wanted" }] });
    row = await stored(d.id);
    expect(row?.a?.text).toBe(MIRA_SIDE);
    expect(row?.b?.text).toBe(OTTO_SIDE);
    expect(await dueSides(t.db)).toEqual([]);

    // A bad body is refused before anything is read; an unknown date is simply not wanted.
    expect((await save({ action: "save", sides: [] })).status).toBe(422);
    expect(await (await save({ action: "save", sides: [{ episode_id: "no-such-date", side: "a", text: MIRA_SIDE }] })).json()).toMatchObject({ kept: 0, refused: [{ why: "not_wanted" }] });
  });

  it(`a side refused ${SIDE_REFUSALS_MAX} times stops being asked for`, async () => {
    const d = await aired();

    for (let n = 1; n <= SIDE_REFUSALS_MAX; n++) {
      expect((await dueSides(t.db)).map((j) => j.side)).toContain("a");
      expect(await saveSides(t.db, { sides: [{ episode_id: d.id, side: "a", text: "Too short." }] })).toEqual([{ episode_id: d.id, side: "a", kept: false, why: "short" }]);
      expect((await stored(d.id))?.refused).toEqual({ a: n });
    }

    expect((await dueSides(t.db)).map((j) => j.side)).toEqual(["b"]);
    expect(await saveSides(t.db, { sides: [{ episode_id: d.id, side: "a", text: MIRA_SIDE }] })).toEqual([{ episode_id: d.id, side: "a", kept: false, why: "not_wanted" }]);
  });

  it("a telling is not a memory: nothing is written but the date's own column", async () => {
    const d = await aired();
    const tables = ["character_memory", "character_lessons", "character_episodes", "relationships", "notifications"];
    const counts = async () => Object.fromEntries(await Promise.all(tables.map(async (table) => [table, (await t.db.query<{ n: number }>(`select count(*)::int as n from ${table}`)).rows[0].n] as const)));
    const before = await counts();
    const episode = (await t.db.query<{ ending: string; box_score: unknown; revealed_at: string }>(`select ending, box_score, revealed_at from episodes where id = $1`, [d.id])).rows[0];
    expect((await saveSides(t.db, { sides: told(d.id) })).every((s) => s.kept)).toBe(true);
    expect(await counts()).toEqual(before);
    // The record is untouched: the ending, the score and when it aired are what they were.
    expect((await t.db.query(`select ending, box_score, revealed_at from episodes where id = $1`, [d.id])).rows[0]).toEqual(episode);
  });

  it("before it airs there is no page and no picture; untold, the page is the date itself", async () => {
    const d = await date();
    await expect(page(d.id)).rejects.toMatchObject({ to: `/episodes/${d.id}` });
    expect((await picture(d.id)).status).toBe(404);
    expect((await generateMetadata({ params: Promise.resolve({ id: d.id }) })).robots).toEqual({ index: false, follow: false });
    // Even with tellings somehow stored, an unaired date shows none (bothSidesOf reads only what a spectator may see).
    await t.db.query(`update episodes set both_sides = $2::jsonb where id = $1`, [d.id, JSON.stringify({ v: 1, a: { text: MIRA_SIDE, line: "x" } })]);
    expect(await bothSidesOf(t.db, await getEpisodeView(t.db, d.id, null))).toBeNull();
    await expect(page(d.id)).rejects.toMatchObject({ to: `/episodes/${d.id}` });
    expect((await picture(d.id)).status).toBe(404);

    const none = await aired();
    await expect(page(none.id)).rejects.toMatchObject({ to: `/episodes/${none.id}` });
    expect((await picture(none.id)).status).toBe(404);
  });

  it("once told: both sides on the page, what really happened under them, and one line each on the picture", async () => {
    const d = await aired();
    await saveSides(t.db, { sides: told(d.id), written_by: "llama3.1" });

    const html = await page(d.id);
    expect(html).toContain('data-both-sides="2"');
    expect(html).toContain("Mira's side");
    expect(html).toContain("Otto's side");
    expect(html).toContain(MIRA_SIDE);
    expect(html).toContain(OTTO_SIDE);
    // The record: the date's own lines and how it ended, behind one press.
    expect(html).toContain("What really happened");
    expect(html).toContain("Every one. This is Gerald.");
    expect(html).toContain("Just friends");
    expect(html).toContain(`href="/episodes/${d.id}?ref=${SIDES_REF}"`);
    expect(html).toContain("An AI model wrote each side");
    // A stranger gets no control over anyone's side.
    expect(html).not.toContain("side back");

    // Nothing private is on it: neither soul, neither dealbreaker.
    for (const secret of [ALPHA, BETA, sheetA.dealbreaker, sheetB.dealbreaker]) expect(html).not.toContain(secret);

    const meta = await generateMetadata({ params: Promise.resolve({ id: d.id }) });
    expect(meta.robots).toEqual({ index: false, follow: true });
    expect(String(meta.title)).toBe("Mira Quell × Otto Fenn: both sides of the date · Botchelor");
    expect(String(meta.description)).toContain("Mira: “Honestly, I ran that whole evening.”");
    expect(JSON.stringify(meta.openGraph)).toContain(`/api/og/both-sides/${d.id}?v=`);

    const res = await picture(d.id);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    const words = text(renderToStaticMarkup(og.elements[0]));
    expect(words).toContain("both sides of the date");
    expect(words).toContain("Mira's side");
    expect(words).toContain("“Honestly, I ran that whole evening.”");
    expect(words).toContain("Otto's side");
    expect(words).not.toContain(MIRA_SIDE);
  });

  it("an owner keeps their own side back and brings it back; nobody else's, and a stranger none", async () => {
    const d = await aired();
    await saveSides(t.db, { sides: told(d.id) });
    const stranger = signedInCookie(randomUUID());
    expect((await keep(d.id, { hidden: true }, stranger)).status).toBe(403);
    expect((await keep("no-such-date", { hidden: true }, d.host)).status).toBe(404);
    // Mira's owner can't hide Otto's side, by name or otherwise.
    expect((await keep(d.id, { hidden: true, character_id: d.otto.id }, d.host)).status).toBe(403);
    expect((await stored(d.id))?.b?.hidden).toBeUndefined();

    viewer.cookie = d.host;
    expect(await page(d.id)).toContain("Keep Mira's side back");
    expect(await page(d.id)).not.toContain("Keep Otto's side back");
    const tagBefore = (await bothSidesOf(t.db, await getEpisodeView(t.db, d.id, null)))!.tag;

    const kept = await keep(d.id, { hidden: true }, d.host);
    expect(kept.status).toBe(200);
    expect(await kept.json()).toEqual({ id: d.id, hidden: true, character_ids: [d.mira.id] });
    // Its owner sees that it's kept back, and the way to bring it back; everyone else that Mira isn't telling.
    const own = await page(d.id);
    expect(own).toContain("Show Mira's side");
    expect(own).not.toContain(MIRA_SIDE);
    viewer.cookie = "";
    const anyone = await page(d.id);
    expect(anyone).toContain("Mira is keeping this one to themselves.");
    expect(anyone).toContain(OTTO_SIDE);
    expect(anyone).not.toContain(MIRA_SIDE);
    expect(anyone).toContain('data-both-sides="1"');
    // The picture draws only what the page shows, at a new address.
    const now = (await bothSidesOf(t.db, await getEpisodeView(t.db, d.id, null)))!;
    expect(now.tag).not.toBe(tagBefore);
    expect((await picture(d.id)).status).toBe(200);
    const words = text(renderToStaticMarkup(og.elements[og.elements.length - 1]));
    expect(words).toContain("Mira isn't telling.");
    expect(words).not.toContain("I ran that whole evening");

    expect((await keep(d.id, { hidden: false }, d.host)).status).toBe(200);
    expect(await page(d.id)).toContain(MIRA_SIDE);

    // Both kept back: nothing to read, so the page is the date itself, and there's no picture.
    await keep(d.id, { hidden: true }, d.host);
    await keep(d.id, { hidden: true }, d.partner);
    await expect(page(d.id)).rejects.toMatchObject({ to: `/episodes/${d.id}` });
    expect((await picture(d.id)).status).toBe(404);
    // ...except for an owner, who still gets the way to bring theirs back.
    viewer.cookie = d.partner;
    expect(await page(d.id)).toContain("Show Otto's side");
  });

  it("a side kept back before it was written is never asked for, and a telling that arrives late isn't shown", async () => {
    const d = await aired();
    expect((await keep(d.id, { hidden: true }, d.partner)).status).toBe(200);
    expect((await dueSides(t.db)).map((j) => j.side)).toEqual(["a"]);
    expect(await saveSides(t.db, { sides: told(d.id) })).toEqual([
      { episode_id: d.id, side: "a", kept: true },
      { episode_id: d.id, side: "b", kept: false, why: "not_wanted" },
    ]);
    expect((await stored(d.id))?.b).toEqual({ hidden: true });
    // Shown again, it is waiting like any other.
    await keep(d.id, { hidden: false }, d.partner);
    expect((await dueSides(t.db)).map((j) => j.side)).toEqual(["b"]);
  });

  it("a private date has no page and no picture, and neither has any date with the switch off", async () => {
    const d = await aired();
    await saveSides(t.db, { sides: told(d.id) });
    expect((await api.setVisibility(d.id, "private", d.host)).status).toBe(200);
    await expect(page(d.id)).rejects.toMatchObject({ notFound: true });
    expect((await picture(d.id)).status).toBe(404);
    expect((await api.setVisibility(d.id, "public", d.host)).status).toBe(200);
    expect(await page(d.id)).toContain(MIRA_SIDE);

    vi.stubEnv("BOTH_SIDES", "0");
    await expect(page(d.id)).rejects.toMatchObject({ notFound: true });
    expect((await picture(d.id)).status).toBe(404);
    expect((await keep(d.id, { hidden: true }, d.host)).status).toBe(404);
    expect((await deskRead(desk("/api/admin/both-sides"))).status).toBe(409);
    expect((await save({ action: "save", sides: told(d.id) })).status).toBe(409);
  });

  it("a deleted character's own telling goes with it; the other side's stays", async () => {
    const d = await aired();
    await saveSides(t.db, { sides: told(d.id) });
    expect((await api.deleteCharacter(d.mira.id, d.host)).status).toBe(200);
    const row = await stored(d.id);
    expect(row?.a).toBeUndefined();
    expect(row?.b?.text).toBe(OTTO_SIDE);
    // And nothing new is written for a date with a character that's gone.
    expect(await dueSides(t.db)).toEqual([]);
  });
});

describe("where it's linked", () => {
  const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  it("from the date's page, only once a side is told (or, for an owner, kept back)", () => {
    const page = source("app/episodes/[id]/page.tsx");
    expect(page).toContain("ready && episode.revealed ? bothSidesOf(db, episode)");
    expect(page).toContain("const bothSides = sides && (sides.sides.some(Boolean) || (episode.is_creator && sides.kept_back.some(Boolean))) ? bothSidesPath(episode.id) : null;");
    expect(page).toContain('data-track="both-sides-open"');
  });
});

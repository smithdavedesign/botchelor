// A goal, an ending and where things stand in the show's companion, the same as After Dark's Step in (David,
// 2026-11-24: "the products should feel the same so it isn't a jarring change from sfw to the after dark"). The shared
// parts are lib/scene-story.ts, lib/scene-sheet.ts, app/stage/Story.tsx and app/stage/SheetFold.tsx; the show's own are
// lib/companion-story.ts, lib/companion-sheet.ts and lib/companion-scene-reads.ts. The models are scripted: no live calls.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as openRoute } from "@/app/api/companion/route";
import { POST as actRoute } from "@/app/api/companion/[id]/route";
import { POST as storyRoute } from "@/app/api/companion/[id]/story/route";
import { GET as trackerGet, PUT as trackerPut } from "@/app/api/companion/[id]/tracker/route";
import CompanionChat from "@/app/companion/[id]/CompanionChat";
import { COMPANION_LIMITS, setCompanionModelForTests } from "@/lib/companion";
import type { CompanionAllowance } from "@/lib/companion-plan";
import { SHOW_CLOSE_CUE } from "@/lib/companion-prompt";
import { setCompanionReaderForTests } from "@/lib/companion-reader";
import { companionAfterReply, companionTrack } from "@/lib/companion-scene-reads";
import type { CompanionThreadView } from "@/lib/companion-shared";
import { parseShowSheet, SAID_MAX, settleShowSheet, showSheetMessages, showTrackerCue, storedShowSheet, NO_SHOW_SHEET } from "@/lib/companion-sheet";
import { companionStoryMessages, companionStoryOf, sceneKey } from "@/lib/companion-story";
import { HOUSE_CHARACTERS } from "@/lib/house";
import type { ChatMessage, Model } from "@/lib/model";
import { DATE_ROLEPLAYS } from "@/lib/roleplays";
import { storyMessages } from "@/lib/adult/step-in-story";
import { BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: () => {} }));
vi.mock("next/navigation", async (original) => ({ ...((await original()) as object), useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/companion/t1" }));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

const TELLER = DATE_ROLEPLAYS.find((r) => r.id === "fortune-teller")!;
const BEATS = TELLER.card.beats.length;

/* ------------------------------------------------ the pure parts ------------------------------------------------ */

describe("the story, from the show's side", () => {
  const rows = (...r: { id: string; role: "user" | "character" | "system"; marker?: string | null }[]) => r;
  const rp = { id: "fortune-teller", title: TELLER.title, icon: TELLER.icon, premise: TELLER.premise, roles: TELLER.roles as [string, string] | null, first: "c1" };

  it("is the card's want for the person's side, a dot a beat, read once they've written a line in this scene", () => {
    const scene = rows({ id: "m0", role: "system", marker: "scene" }, { id: "m1", role: "character" });
    const opened = companionStoryOf({ scene: "rooftop_bar", roleplay: rp, story: null }, scene, "Mara", true)!;
    // The person plays the sceptic ({b}: the character plays the first role).
    expect(opened).toEqual({ goal: "You want to prove it's all guesswork without having to leave; every guess is a little too accurate.", beats: BEATS, done: 0, complete: false, due: false });
    const talked = rows(...scene, { id: "m2", role: "user" }, { id: "m3", role: "character" });
    expect(companionStoryOf({ scene: "rooftop_bar", roleplay: rp, story: null }, talked, "Mara", true)?.due).toBe(true);
    // Read at the newest reply: not due; paused: never due.
    expect(companionStoryOf({ scene: "rooftop_bar", roleplay: rp, story: { scene: "m0", beats: [true], upto: "m3" } }, talked, "Mara", true)).toMatchObject({ done: 1, due: false });
    expect(companionStoryOf({ scene: "rooftop_bar", roleplay: rp, story: null }, talked, "Mara", false)?.due).toBe(false);
    // Another scene's story (an earlier 🎭 line) is that scene's: this one starts afresh.
    const again = rows(...talked, { id: "m4", role: "system", marker: "texting" }, { id: "m5", role: "system", marker: "scene" }, { id: "m6", role: "character" });
    expect(companionStoryOf({ scene: "rooftop_bar", roleplay: rp, story: { scene: "m0", beats: [true, true], upto: "m3" } }, again, "Mara", true)).toMatchObject({ done: 0 });
    expect(sceneKey(again)).toBe("m5");
    expect(sceneKey(rows(...talked, { id: "m4", role: "system", marker: "texting" }))).toBeNull();
  });

  it("is none outside a scene, without a roleplay, or for one written for the scene (no card)", () => {
    const scene = rows({ id: "m0", role: "system", marker: "scene" }, { id: "m1", role: "user" }, { id: "m2", role: "character" });
    expect(companionStoryOf({ scene: null, roleplay: rp, story: null }, scene, "Mara", true)).toBeNull();
    expect(companionStoryOf({ scene: "rooftop_bar", roleplay: null, story: null }, scene, "Mara", true)).toBeNull();
    expect(companionStoryOf({ scene: "rooftop_bar", roleplay: { ...rp, id: "custom" }, story: null }, scene, "Mara", true)).toBeNull();
  });

  it("asks the same question as Step in, under the show's own PG line", () => {
    const input = { name: "Mara", beats: ["One.", "Two."], recap: null, turns: [{ who: "them" as const, text: "Hi." }] };
    const show = companionStoryMessages(input);
    const adult = storyMessages(input);
    expect(show[1].content).toBe(adult[1].content);
    expect(show[0].content).toContain("on a PG dating show");
    expect(show[0].content).not.toMatch(/adult/i);
    expect(adult[0].content).toContain("adult fiction");
  });
});

describe("where things stand, the show's sheet", () => {
  const lines = (...l: [who: "them" | "character", text: string][]) => l.map(([who, text]) => ({ who, text }));

  it("reads an answer's five lines, and nothing else", () => {
    expect(parseShowSheet('{"where":"the bar","when":"late","who":"","said":"","around":"a map"}')).toEqual({ where: "the bar", when: "late", who: "", said: "", around: "a map" });
    expect(parseShowSheet('{"where":"the bar"}')).toBeNull();
    expect(parseShowSheet("no")).toBeNull();
  });

  it("keeps nothing about clothes, bodies or moods, and nobody in where", () => {
    const read = { where: "the rooftop bar, by the railing, Mara leaning on it", when: "just after sunset", who: "the bartender; Mara; a jacket", said: "they agreed to split the last olive", around: "a coat on the stool; a map on the table" };
    const sheet = settleShowSheet(read, { name: "Mara", base: null, lines: lines(["them", "I spread the map on the table and wave at the bartender."], ["character", "She puts her coat on the stool."]) });
    expect(sheet).toEqual({ where: "the rooftop bar, by the railing", when: "just after sunset", who: "the bartender", said: "they agreed to split the last olive", around: "a map on the table" });
  });

  it("adds what's newly said or agreed, newest first, and lets how the scene began go to make room", () => {
    // The live proof of 2026-11-28 kept the opener's three items ("came on a dare; chose the seat; ink from work") for
    // five replies and never took "just moved here" or a deal: the line was full and the read was told to copy it.
    const base = { ...NO_SHOW_SHEET, where: "a rooftop bar", said: "came on a dare; chose the seat; ink from work" };
    const ask = showSheetMessages({ name: "Barnaby", base, lines: lines(["them", "I only moved here last month."], ["character", "Then next time you pick the place, and I bring the snacks."]) }).at(-1)!.content;
    expect(ask).toContain('("said" is the exception: these lines add to it)');
    expect(ask).toContain("Add each new one these lines give");
    expect(ask).toContain("how the scene began (how they got there, which seat) goes first");
    expect(SAID_MAX).toBe(4);
    // A read that adds two and keeps the rest: the newest are kept, the oldest go.
    const read = { ...base, said: "next time you pick the place, I bring snacks; just moved here; came on a dare; chose the seat; ink from work" };
    expect(settleShowSheet(read, { name: "Barnaby", base, lines: lines(["them", "I only moved here last month."]) }).said).toBe("next time you pick the place, I bring snacks; just moved here; came on a dare; chose the seat");
  });

  it("keeps under said only what one of them told the other, never the scenery (the live sheet of 2026-11-28)", () => {
    // Live, the line filled with what was seen, not said: "lamp flickering old wiring", "my cards speak winding
    // hallways", "city lights reflecting on water". The read is told what said is, with the scene's own as
    // counter-examples, and code drops an item that's the scenery with nobody in it.
    const ask = showSheetMessages({ name: "Barnaby", base: null, lines: lines(["them", "The lamp keeps flickering. Is that part of the act?"]) }).at(-1)!.content;
    expect(ask).toContain('"said": only what one of them has told the other about themselves (just moved here), or a plan, a deal, a promise, a name or a secret between them');
    expect(ask).toContain(`Never what's seen, heard, described or happening: "the lamp flickering" or "lights reflecting on the water" is the scene, not something said`);
    expect(ask).toContain("neither is the imagery of a reading, a story or a toast");
    const read = { ...NO_SHOW_SHEET, said: "lamp flickering old wiring; city lights reflecting on water; I just moved here; Barnaby's lamp glows when he lies; next time you pick the place", around: "a lamp on the table" };
    const sheet = settleShowSheet(read, { name: "Barnaby", base: null, lines: lines(["them", "The lamp keeps flickering, and look at the city lights on the water. I just moved here, you know."], ["character", "Next time you pick the place."]) });
    expect(sheet.said).toBe("I just moved here; Barnaby's lamp glows when he lies; next time you pick the place");
    // A sheet that already held scenery doesn't keep it when the answer leaves the line empty.
    const kept = settleShowSheet({ ...NO_SHOW_SHEET }, { name: "Barnaby", base: { ...NO_SHOW_SHEET, said: "candles flickering; the reading is free" }, lines: lines(["them", "Go on."]) });
    expect(kept.said).toBe("the reading is free");
  });

  it("holds the answer to what the lines and the sheet so far mention, and keeps what no line touched", () => {
    const base = { ...NO_SHOW_SHEET, where: "the night fair, at the booth", when: "near midnight", who: "a busker", said: "the reading is free", around: "a deck of cards on the table; a lamp with a scarf" };
    const read = { where: "", when: "", who: "", said: "", around: "a teacup on the table; a lamp with a scarf" };
    const sheet = settleShowSheet(read, { name: "Mara", base, lines: lines(["them", "Go on, then."], ["character", "She lays down the first card."]) });
    // The teacup was never in a line: gone. The deck no line mentioned is still there; the busker too. What an empty
    // answer left out keeps what the sheet had.
    expect(sheet).toEqual({ where: "the night fair, at the booth", when: "near midnight", who: "a busker", said: "the reading is free", around: "a lamp with a scarf; a deck of cards on the table" });
  });

  it("is said to the writer as how things stood, and never claims to be everything", () => {
    expect(showTrackerCue(null)).toBeNull();
    expect(showTrackerCue(NO_SHOW_SHEET)).toBeNull();
    const cue = showTrackerCue({ where: "the bakery, by the window", when: "", who: "", said: "a picnic on Sunday", around: "a map on the table." })!;
    expect(cue).toBe(
      "(For continuity, how things stood just before this. Where you both are: the bakery, by the window. What you've said or agreed: a picnic on Sunday. Within reach: a map on the table. Keep to it: what's listed stays as it is until the story changes it, and anything not listed that your reply brings in gets a word on where it came from. Don't recite any of it.)",
    );
  });

  it("is kept for its own scene only", () => {
    const kept = { scene: "m0", upto: "m2", sheet: { ...NO_SHOW_SHEET, where: "the bar" }, before: null };
    expect(storedShowSheet(kept, "m0")?.sheet.where).toBe("the bar");
    expect(storedShowSheet(kept, "m5")).toBeNull();
    expect(storedShowSheet(kept, null)).toBeNull();
  });
});

/* ------------------------------------------------ in a thread ------------------------------------------------ */

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

const CAST = HOUSE_CHARACTERS[0];
const FIRST = CAST.name.split(/\s+/)[0];
const PLACE = "rooftop_bar";

let calls: ChatMessage[][] = [];
let reads: ChatMessage[][] = [];
let played: number[] = [];
let sheetAnswer: Record<string, string> | null = null;

const reader: Model = {
  async complete(messages) {
    reads.push(messages);
    const system = messages[0]?.content ?? "";
    if (system.includes("how far its story has got")) return JSON.stringify({ played });
    if (system.includes("continuity sheet")) return JSON.stringify(sheetAnswer ?? {});
    return "{}";
  },
};

beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("COMPANION_OPEN", "1");
  calls = [];
  reads = [];
  played = [];
  sheetAnswer = null;
  let n = 0;
  setCompanionModelForTests({
    async complete(messages) {
      const system = messages[0]?.content ?? "";
      if (system.startsWith("You check one message")) return `{"risk": false}`;
      if (!system.startsWith("You are ")) return "{}";
      calls.push(messages);
      return system.includes("playing a scene together") ? JSON.stringify({ say: `Line ${++n}.`, do: "turns a card" }) : JSON.stringify({ messages: [`Text ${++n}.`] });
    },
  });
  setCompanionReaderForTests(reader);
});
afterEach(() => {
  setCompanionModelForTests(null);
  setCompanionReaderForTests(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const person = () => {
  const id = crypto.randomUUID();
  return { id, cookie: `${signedInCookie(id)}; bz_adult=1` };
};
const req = (path: string, body: unknown, cookie: string, method = "POST") =>
  new Request(BASE_URL + path, { method, headers: { "content-type": "application/json", cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
async function open(cookie: string): Promise<string> {
  return ((await (await openRoute(req("/api/companion", { character_id: CAST.id }, cookie))).json()) as Any).thread_id;
}
async function act(cookie: string, id: string, body: Record<string, unknown>) {
  const res = await actRoute(req(`/api/companion/${id}`, body, cookie), ctx(id));
  return { status: res.status, body: (await res.json()) as Any };
}
async function readStory(cookie: string, id: string) {
  const res = await storyRoute(req(`/api/companion/${id}/story`, undefined, cookie), ctx(id));
  return { status: res.status, body: (await res.json()) as Any };
}
const storyReads = () => reads.filter((m) => m[0].content.includes("how far its story has got"));
const sheetReads = () => reads.filter((m) => m[0].content.includes("continuity sheet"));

describe("a roleplay's story in a companion scene", () => {
  it("shows the goal, ticks one beat a reading, costs no reply, and offers an ending that lands it", async () => {
    const me = person();
    const id = await open(me.cookie);
    const started = await act(me.cookie, id, { action: "scene", place: PLACE, roleplay: "fortune-teller", my_role: 1 });
    expect(started.body.view.story).toEqual({ goal: expect.stringMatching(/^You want to prove it's all guesswork/), beats: BEATS, done: 0, complete: false, due: false });
    // An opening alone has played nothing: nothing to read yet.
    expect((await readStory(me.cookie, id)).body.story.due).toBe(false);
    expect(storyReads()).toHaveLength(0);

    const said = await act(me.cookie, id, { action: "send", text: "Go on then, read my palm." });
    expect(said.body.view.story.due).toBe(true);
    const left = said.body.allowance.left;
    // The reader names three beats at once: one is ticked, the earliest.
    played = [1, 2, 3];
    const r1 = await readStory(me.cookie, id);
    expect(r1.body.story).toMatchObject({ done: 1, due: false });
    expect(storyReads()).toHaveLength(1);
    const asked = storyReads()[0];
    expect(asked[0].content).toContain("on a PG dating show");
    expect(asked[1].content).toContain("1. The first card is vague on purpose, and the sceptic says so.");
    expect(asked[1].content).toContain("The person: Go on then, read my palm.");
    expect(asked[1].content).toContain(`${FIRST}: (turns a card) Line`);
    // Once a reply: asking again reads nothing.
    expect((await readStory(me.cookie, id)).body.story.done).toBe(1);
    expect(storyReads()).toHaveLength(1);
    // Free: the thread's count of replies didn't move.
    const view = await act(me.cookie, id, { action: "length", length: "normal" });
    expect(view.body.allowance.left).toBe(left);
    // A later reading can't untick one; each ticks the next.
    for (let i = 2; i <= BEATS; i++) {
      await act(me.cookie, id, { action: "send", text: `Line ${i} of mine.` });
      played = [];
      expect((await readStory(me.cookie, id)).body.story.done).toBe(i - 1);
      await act(me.cookie, id, { action: "send", text: `And again ${i}.` });
      played = [1, 2, 3, 4];
      expect((await readStory(me.cookie, id)).body.story.done).toBe(i);
    }
    const done = await act(me.cookie, id, { action: "length", length: "normal" });
    expect(done.body.view.story).toMatchObject({ complete: true, done: BEATS, due: false });

    // The ending: one last reply on the close cue, counted like one, then back to texting.
    const before = done.body.allowance.left;
    const closed = await act(me.cookie, id, { action: "close" });
    expect(closed.status).toBe(200);
    expect(calls.at(-1)!.at(-1)!.content).toContain(SHOW_CLOSE_CUE);
    expect(closed.body.view.scene).toBeNull();
    expect(closed.body.view.story).toBeNull();
    expect(closed.body.view.messages.at(-1)).toMatchObject({ role: "system", marker: "texting" });
    expect(closed.body.view.messages.at(-2)).toMatchObject({ role: "character" });
    expect(closed.body.allowance.left).toBe(before - 1);
    // Texting, there's nothing to close.
    expect((await act(me.cookie, id, { action: "close" })).body.error).toBe("no_scene");

    // A new scene with the same roleplay starts its story afresh.
    const again = await act(me.cookie, id, { action: "scene", place: PLACE, roleplay: "fortune-teller", my_role: 1 });
    expect(again.body.view.story).toMatchObject({ done: 0, complete: false });
  });

  it("isn't read for someone else's thread, and there's no story without a roleplay", async () => {
    const me = person();
    const id = await open(me.cookie);
    await act(me.cookie, id, { action: "scene", place: PLACE });
    const said = await act(me.cookie, id, { action: "send", text: "Hello up here." });
    expect(said.body.view.story).toBeNull();
    expect((await readStory(me.cookie, id)).body.story).toBeNull();
    expect((await readStory(person().cookie, id)).status).toBe(404);
    expect(storyReads()).toHaveLength(0);
  });
});

describe("where things stand in a companion scene", () => {
  it("is read after a reply, said beside the next one's turn with the system prompt unchanged, and is theirs to correct", async () => {
    const me = person();
    const id = await open(me.cookie);
    await act(me.cookie, id, { action: "scene", place: PLACE, roleplay: "fortune-teller", my_role: 1 });
    await act(me.cookie, id, { action: "send", text: "I set my umbrella by the stool and order two lemonades from the bartender." });
    const system = calls.at(-1)![0].content;
    sheetAnswer = { where: "the rooftop bar, by the stools", when: "evening", who: "the bartender", said: "two lemonades ordered", around: "an umbrella by the stool; a jacket on the rail" };
    expect(await companionTrack(t.db, id)).toBe(true);
    const asked = sheetReads().at(-1)!;
    expect(asked[0].content).toContain("on a PG dating show");
    expect(asked[1].content).toContain("The person: I set my umbrella by the stool");
    expect(asked[1].content).toContain("The scene is set at");
    // Already as new as the newest reply: nothing is read.
    expect(await companionTrack(t.db, id)).toBe(false);
    expect(sheetReads()).toHaveLength(1);

    const shown = await trackerGet(req(`/api/companion/${id}/tracker`, undefined, me.cookie, "GET"), ctx(id));
    // The jacket was never in a line (and is clothes): not kept.
    expect(await shown.json()).toEqual({ tracker: { where: "the rooftop bar, by the stools", when: "evening", who: "the bartender", said: "two lemonades ordered", around: "an umbrella by the stool" } });

    await act(me.cookie, id, { action: "send", text: "So, what do the cards say?" });
    const next = calls.at(-1)!;
    // The system prompt is byte-identical (the provider's cache holds); the sheet is in the last user turn.
    expect(next[0].content).toBe(system);
    expect(next[0].content).not.toContain("For continuity");
    expect(next.at(-1)!.role).toBe("user");
    expect(next.at(-1)!.content).toContain("So, what do the cards say?");
    expect(next.at(-1)!.content).toContain("(For continuity, how things stood just before this. Where you both are: the rooftop bar, by the stools. When: evening. Who else is here: the bartender.");

    // A line corrected: kept, and the next reply is told it.
    const put = await trackerPut(req(`/api/companion/${id}/tracker`, { when: "just before midnight" }, me.cookie, "PUT"), ctx(id));
    expect(((await put.json()) as Any).tracker.when).toBe("just before midnight");
    await act(me.cookie, id, { action: "send", text: "Is it getting late?" });
    expect(calls.at(-1)!.at(-1)!.content).toContain("When: just before midnight.");
    // Over the PG line, or the character under 18: refused, nothing kept; braces and length too.
    for (const line of [{ around: "a sexy porn magazine" }, { who: `${CAST.name} is 16.` }]) expect((await trackerPut(req(`/api/companion/${id}/tracker`, line, me.cookie, "PUT"), ctx(id))).status).toBe(422);
    const braces = await trackerPut(req(`/api/companion/${id}/tracker`, { around: "a {b} map" }, me.cookie, "PUT"), ctx(id));
    expect(((await braces.json()) as Any).error).toBe("invalid_tracker");
    expect((await trackerPut(req(`/api/companion/${id}/tracker`, { you: "x" }, me.cookie, "PUT"), ctx(id))).status).toBe(422);
    // Not someone else's.
    expect((await trackerGet(req(`/api/companion/${id}/tracker`, undefined, person().cookie, "GET"), ctx(id))).status).toBe(404);
  });

  it("counts each line of a correction as a message, and past the limit on those still hears what's plainly said", async () => {
    const me = person();
    const id = await open(me.cookie);
    await act(me.cookie, id, { action: "scene", place: PLACE });

    const correct = async (line: Record<string, string>) => {
      const res = await trackerPut(req(`/api/companion/${id}/tracker`, line, me.cookie, "PUT"), ctx(id));

      return { status: res.status, body: await res.json() };
    };

    const counted = async () => (await t.db.query<{ n: number }>(`select count(*)::int as n from rate_hits where bucket = 'companion' and key = $1`, [me.id])).rows[0]!.n;
    const before = await counted();
    expect((await correct({ when: "just before midnight" })).status).toBe(200);
    expect(await counted()).toBe(before + 1);
    // One left empty is only cleared: nobody reads it.
    expect((await correct({ where: "the rooftop bar", when: "just before midnight", who: "the bartender", said: "", around: "a map on the table" })).status).toBe(200);
    expect(await counted()).toBe(before + 5);

    for (let i = 0; i < COMPANION_LIMITS.perHour; i++) await t.db.query(`insert into rate_hits (bucket, key, at) values ('companion', $1, now())`, [me.id]);
    expect(await correct({ when: "dawn" })).toEqual({ status: 429, body: { error: "rate_limited", message: expect.any(String) } });
    expect((await t.db.query<Any>(`select tracker from companion_threads where id = $1`, [id])).rows[0].tracker.sheet.when).toBe("just before midnight");
    expect(await correct({ said: "I want to kill myself" })).toMatchObject({ body: { error: "paused", crisis_resources: expect.anything(), view: { paused: true } } });
  });

  it("falls back to how things stood when the reply it was read at is drawn again, and starts afresh with a new scene", async () => {
    const me = person();
    const id = await open(me.cookie);
    await act(me.cookie, id, { action: "scene", place: PLACE });
    await act(me.cookie, id, { action: "send", text: "I put the map on the table." });
    sheetAnswer = { where: "the rooftop bar", when: "", who: "", said: "", around: "a map on the table" };
    await companionAfterReply(t.db, id);
    await act(me.cookie, id, { action: "send", text: "I fold the map into my pocket and grab the menu." });
    sheetAnswer = { where: "the rooftop bar", when: "", who: "", said: "", around: "a menu in the person's hand" };
    expect(await companionTrack(t.db, id)).toBe(true);
    // Drawn again: the sheet read at the replaced reply isn't the one said; the one before it is.
    await act(me.cookie, id, { action: "regenerate" });
    const told = calls.at(-1)!.at(-1)!.content;
    expect(told).toContain("Within reach: a map on the table.");
    expect(told).not.toContain("a menu in");
    // A new scene: no sheet until it's read.
    await act(me.cookie, id, { action: "scene", place: "corner_cafe" });
    await act(me.cookie, id, { action: "send", text: "Coffee?" });
    expect(calls.at(-1)!.at(-1)!.content).not.toContain("For continuity");
  });

  it("is off with COMPANION_TRACKER=0, and never read while texting", async () => {
    const me = person();
    const id = await open(me.cookie);
    await act(me.cookie, id, { action: "send", text: "Hi there." });
    sheetAnswer = { where: "home", when: "", who: "", said: "", around: "" };
    expect(await companionTrack(t.db, id)).toBe(false);
    await act(me.cookie, id, { action: "scene", place: PLACE });
    vi.stubEnv("COMPANION_TRACKER", "0");
    expect(await companionTrack(t.db, id)).toBe(false);
    expect(sheetReads()).toHaveLength(0);
  });
});

/* ------------------------------------------------ the page ------------------------------------------------ */

describe("the chat page", () => {
  it("hides the fold's opening sentence on a phone, where the notes' box is small", () => {
    const fold = readFileSync("app/stage/SheetFold.tsx", "utf8");
    expect(fold).toContain("${c}-memory-intro");
    const css = readFileSync("app/ux/companion.css", "utf8");
    const phone = css.slice(css.indexOf("@media (max-width: 640px)", css.indexOf(".companion-scene-notes .stage-memory-body")));
    expect(phone).toMatch(/\.companion-scene-notes \.stage-memory-intro \{\s*display: none;/);
  });

  const allowance = { unlimited: false, left: 12, per_day: 30, resets_at: "2026-11-18T00:00:00Z", guest: false, plan: "none", on_sale: true, price: "$9 a month" } as unknown as CompanionAllowance;
  const message = (over: Record<string, unknown>) => ({ at: "2026-11-17T00:00:00Z", action: null, marker: null, roleplay: null, voice: null, scene: null, reported: false, ...over });
  const view = (story: CompanionThreadView["story"]): CompanionThreadView => ({
    id: "t1",
    character: { id: "c1", name: "Mara Quinn", portrait: null, hue: 200, house: true, yours: false, pronouns: "she/her" },
    messages: [message({ id: "m0", role: "system", text: "Rooftop bar: a scene.", marker: "scene", scene: PLACE }), message({ id: "m1", role: "user", text: "Hi.", scene: PLACE }), message({ id: "m2", role: "character", text: "Hello.", scene: PLACE })] as Any,
    reply_length: "normal",
    texts: false,
    scene: PLACE as Any,
    roleplay: { id: "fortune-teller", title: TELLER.title, icon: TELLER.icon, premise: "…", you_play: "the sceptic", they_play: "the fortune teller" },
    story,
    paused: false,
    facts: 0,
  });
  const render = (v: CompanionThreadView) => renderToStaticMarkup(createElement(CompanionChat, { initial: v, initialCrisis: null, initialAllowance: allowance, signedIn: true }));

  it("has the goal and dots under the roleplay, the dots again under the newest reply, and the fold closed", () => {
    const html = render(view({ goal: "You want to prove it's all guesswork.", beats: 4, done: 2, complete: false, due: false }));
    expect(html).toMatch(/<p class="muted small stage-story" data-companion-story="playing" data-companion-story-done="2"><span class="stage-story-goal">You want to prove it&#x27;s all guesswork.<\/span>/);
    const under = html.slice(html.indexOf("data-companion-under"));
    expect(under).toMatch(/<button type="button" class="link-button stage-story-here" aria-expanded="false" data-companion-story-here="still" data-companion-story-done="2">/);
    expect(html.match(/<span class="on"><\/span>/g)).toHaveLength(4);
    expect(html).toMatch(/<details class="stage-memory stage-tracker" data-companion-tracker="closed"><summary>🧭 Where things stand<\/summary>/);
    expect(html).not.toContain("data-tracker-line");
    expect(html).not.toContain("data-companion-ending");
  });

  it("offers the ending once every beat has played, beside Keep going", () => {
    const html = render(view({ goal: "You want it.", beats: 4, done: 4, complete: true, due: false }));
    expect(html).toContain('data-companion-story="complete"');
    expect(html).toContain("data-companion-ending");
    expect(html).toMatch(/<button type="button" class="button small" data-companion-close="true">Bring it to a close<\/button>/);
    expect(html).toContain("data-companion-keep-going");
  });

  it("has neither in a scene without a story, and the fold in any scene", () => {
    const html = render({ ...view(null), roleplay: null });
    expect(html).not.toContain("data-companion-story");
    expect(html).toContain('data-companion-tracker="closed"');
    expect(render({ ...view(null), scene: null, roleplay: null })).not.toContain("data-companion-tracker");
  });

  it("is the same kit as Step in's, which the show never reaches into", () => {
    for (const f of ["app/after-dark/step-in/[id]/StepInStory.tsx", "app/after-dark/step-in/[id]/StepInTracker.tsx"]) expect(readFileSync(f, "utf8")).toMatch(/@\/app\/stage\/(Story|SheetFold)/);
    for (const f of ["lib/companion-story.ts", "lib/companion-sheet.ts", "lib/companion-scene-reads.ts", "lib/scene-story.ts", "lib/scene-sheet.ts", "app/stage/Story.tsx", "app/stage/SheetFold.tsx"]) expect(readFileSync(f, "utf8")).not.toMatch(/from "[^"]*adult\//);
  });
});

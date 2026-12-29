// The level between a person and a companion on the show (lib/companion-bond.ts; docs/companions.md "The level between
// you, the same as Step in"): show time only, worked out from the thread's own rows, never dropping, said once under
// the reply that reached it, and felt in the companion's prompt. After Dark's Step in adds it to its own (one way).
// Mild lines; no live calls.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { prerender } from "react-dom/static";
import { createElement } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BondChip, BondMarkTag, BondReached } from "@/app/stage/Bond";
import { CompanionThreads } from "@/app/companion/CompanionBrowser";
import { BondMarkTag as StepInBondMarkTag } from "@/app/after-dark/step-in/[id]/StepInBond";
import { deleteAccount, exportAccount } from "@/lib/account";
import { bondMarks, bondOf } from "@/lib/adult/step-in-bond-data";
import { BOND_LEVELS, BOND_WORTH, NO_BOND_SINCE } from "@/lib/bond";
import { deleteThread, getThread, listCompanions, openThread, sendMessage, setCompanionModelForTests } from "@/lib/companion";
import { COMPANION_BONDS_SQL, companionBondOf } from "@/lib/companion-bond";
import type { Db } from "@/lib/db";
import { SHOW_BOND_NEVER_FASTER } from "@/lib/companion-prompt";
import { HOUSE_CHARACTERS } from "@/lib/house";
import type { ChatMessage } from "@/lib/model";
import { startTestDb } from "./helpers";

vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: () => {} }));

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

const CAST = HOUSE_CHARACTERS[0];
const OTHER = HOUSE_CHARACTERS[1];
const first = CAST.name.split(" ")[0];

let prompts: ChatMessage[][] = [];
beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  prompts = [];
  let n = 0;
  setCompanionModelForTests({
    async complete(messages) {
      const system = messages[0]?.content ?? "";
      if (system.startsWith("You check one message")) return '{"risk": false}';
      if (system.startsWith("You are ")) {
        prompts.push(messages);
        return JSON.stringify({ messages: [`Reply number ${++n}, in my own voice.`] });
      }
      return "{}";
    },
  });
});
afterEach(() => {
  setCompanionModelForTests(null);
  vi.restoreAllMocks();
});

const day = (d: number, hour = 20) => new Date(Date.UTC(2026, 10, d, hour, 0, 0));
async function admin() {
  const id = randomUUID();
  await t.db.query("insert into admins (user_id) values ($1)", [id]);
  return id;
}
async function thread(me: string, who = CAST.id, at = day(2)) {
  const o = await openThread(t.db, me, who, at);
  if (!o.ok) throw new Error("no thread");
  return o.thread_id;
}
/** Rows put straight into a thread (many lines without many replies). */
async function put(threadId: string, rows: { role: "user" | "character" | "system"; at: Date; marker?: string; on_call?: boolean; voice_key?: string }[]) {
  for (const [i, r] of rows.entries()) {
    await t.db.query(`insert into companion_messages (id, thread_id, role, text, created_at, marker, on_call, voice_key) values ($1, $2, $3, $4, $5, $6, $7, $8)`, [
      randomUUID(),
      threadId,
      r.role,
      `line ${i}`,
      new Date(r.at.getTime() + i * 1000).toISOString(),
      r.marker ?? null,
      r.on_call === true,
      r.voice_key ?? null,
    ]);
  }
}
const lines = (n: number, at: Date) => Array.from({ length: n }, () => ({ role: "user" as const, at }));
const rows = async (sql: string, params: unknown[] = []) => (await t.db.query<Record<string, unknown>>(sql, params)).rows;
const html = async (el: ReturnType<typeof createElement>) => (await new Response((await prerender(el)).prelude).text()).replace(/<!-- -->/g, "");

describe("what counts on the show", () => {
  it("days with a line of theirs, their lines, the conversation and scenes started, calls, voice notes and what's remembered", async () => {
    const me = await admin();
    const th = await thread(me);
    expect((await companionBondOf(t.db, me, CAST.id)).bond).toMatchObject({ level: 1, points: 0 });
    // A first line: a day (10) and the conversation itself (2): acquainted, as a first line in Step in is.
    await put(th, lines(1, day(2)));
    expect((await companionBondOf(t.db, me, CAST.id)).bond).toMatchObject({ level: 2, name: "Acquainted", points: 12, since: { ...NO_BOND_SINCE, days: 1, lines: 1, scenes: 0, voices: 0 } });
    // A long day: only the first 24 lines count, a quarter point each; three scenes, two count; the day's calls once; a
    // voice note day once; the remembered things one each.
    await put(th, [
      ...lines(99, day(3)),
      { role: "system", at: day(3), marker: "scene" },
      { role: "system", at: day(3), marker: "scene" },
      { role: "system", at: day(3), marker: "scene" },
      { role: "character", at: day(3), on_call: true },
      { role: "character", at: day(3), on_call: true },
      { role: "character", at: day(3), voice_key: "k1" },
      { role: "character", at: day(3), voice_key: "k2" },
    ]);
    for (let i = 0; i < 3; i++) await t.db.query(`insert into companion_facts (id, thread_id, text) values ($1, $2, $3)`, [randomUUID(), th, `fact ${i}`]);
    const b = (await companionBondOf(t.db, me, CAST.id)).bond;
    const w = BOND_WORTH;
    expect(b.points).toBe(12 + w.day + w.linesADay / w.linesToAPoint + w.scene * w.scenesADay + w.callDay + w.pictureDay + 3 * w.fact);
    expect(b.since).toEqual({ days: 2, lines: 100, scenes: 3, stories: 0, calls: 2, pictures: 0, voices: 2, facts: 3 });
    // Another person, another companion: nothing.
    expect((await companionBondOf(t.db, await admin(), CAST.id)).bond.points).toBe(0);
    expect((await companionBondOf(t.db, me, OTHER.id)).bond.points).toBe(0);
  });

  it("never drops when a message is deleted; deleting the conversation or the account takes it away", async () => {
    const me = await admin();
    const th = await thread(me);
    for (let d = 2; d <= 7; d++) await put(th, lines(2, day(d)));
    const before = (await companionBondOf(t.db, me, CAST.id)).bond;
    expect(before).toMatchObject({ level: 3, name: "Familiar", points: 6 * 10 + 2 + 3, kept: false });
    // Their lines deleted one by one become tombstones (lib/companion-message-delete.ts): what's derived falls, the
    // level doesn't.
    await t.db.query(`update companion_messages set replaced_by = id, text = '' where thread_id = $1 and role = 'user'`, [th]);
    expect((await companionBondOf(t.db, me, CAST.id)).bond).toMatchObject({ level: 3, points: before.points, kept: true, since: { days: 0, lines: 0 } });
    // The export has it; the conversation's delete takes it away.
    expect((await exportAccount(t.db, me)).companion_levels).toEqual([{ character_id: CAST.id, level: 3, name: "Familiar", points: before.points, since: expect.objectContaining({ days: 0 }) }]);
    await deleteThread(t.db, me, th);
    expect(await rows(`select 1 from companion_bonds where user_id = $1`, [me])).toHaveLength(0);
    // And the account's.
    const th2 = await thread(me);
    await put(th2, lines(1, day(9)));
    await companionBondOf(t.db, me, CAST.id);
    expect(await rows(`select 1 from companion_bonds where user_id = $1`, [me])).toHaveLength(1);
    await deleteAccount(t.db, me);
    expect(await rows(`select 1 from companion_bonds where user_id = $1`, [me])).toHaveLength(0);
  });
});

describe("in the conversation", () => {
  it("is in the view, and a level is said once, under the reply that crossed into it", async () => {
    const me = await admin();
    const th = await thread(me);
    const read = await getThread(t.db, me, th);
    expect(read.ok && read.view.bond).toMatchObject({ level: 1, reached: false });
    const sent = await sendMessage(t.db, me, th, "Hi! How was the radio shop today?", day(2, 21));
    expect(sent.ok && sent.view.bond).toMatchObject({ level: 2, name: "Acquainted", reached: true });
    // A reload, and the next reply: not said twice.
    const again = await getThread(t.db, me, th);
    expect(again.ok && again.view.bond).toMatchObject({ level: 2, reached: false });
    const next = await sendMessage(t.db, me, th, "Tell me more.", day(2, 22));
    expect(next.ok && next.view.bond).toMatchObject({ level: 2, reached: false });
    // Reached while nobody was told (lines on later days, read by a reload): the reload says nothing; the next reply does.
    for (let d = 3; d <= 7; d++) await put(th, lines(2, day(d)));
    const reload = await getThread(t.db, me, th);
    expect(reload.ok && reload.view.bond).toMatchObject({ level: 3, reached: false });
    const back = await sendMessage(t.db, me, th, "I'm back.", day(7, 22));
    expect(back.ok && back.view.bond).toMatchObject({ level: 3, name: "Familiar", reached: true });
    expect(await rows(`select level, shown_level from companion_bonds where user_id = $1`, [me])).toEqual([{ level: 3, shown_level: 3 }]);
  });

  it("the companion is told nothing on a first day, and how long they've talked from the second on, PG", async () => {
    const me = await admin();
    const th = await thread(me);
    await sendMessage(t.db, me, th, "Hi there.", day(2, 21));
    await sendMessage(t.db, me, th, "What are you up to?", day(2, 22));
    for (const m of prompts) expect(m[0].content).not.toContain("You two have");
    await sendMessage(t.db, me, th, "Morning!", day(3, 20));
    const told = prompts.at(-1)![0].content;
    expect(told).toContain("You two have talked on two different days: you remember them, and you don't start from nothing");
    expect(told).toContain(SHOW_BOND_NEVER_FASTER);
    expect(told).toContain("Keep it PG");
  });

  it("the chip and the line read the same as Step in's, with the show's own words", async () => {
    const me = await admin();
    const th = await thread(me);
    for (let d = 2; d <= 5; d++) await put(th, lines(2, day(d)));
    const { bond } = await companionBondOf(t.db, me, CAST.id);
    const chip = await html(createElement(BondChip, { bond, name: first, attr: "companion-bond", days: "days", keptNote: "Messages you've since deleted still count." }));
    expect(chip).toMatch(/<details class="stage-bond" data-companion-bond="2">/);
    expect(chip).toContain('<span class="stage-bond-name">Acquainted</span>');
    expect(chip).toContain("4 days · 8 lines.");
    expect(chip).toContain("Next: Familiar.");
    expect(chip).toContain("it only ever goes up");
    expect(chip).not.toMatch(/streak|unlock|tokens|buy|daily|evening/i);
    expect(await html(createElement(BondReached, { bond, name: first, attr: "companion-bond" }))).toBe("");
    expect(await html(createElement(BondReached, { bond: { ...bond, reached: true }, name: first, attr: "companion-bond" }))).toContain(`You and ${first} are now acquainted.`);
  });
});

describe("on the companions list, as Step in's lists have it", () => {
  it("marks each one they know with one statement for the whole list, nothing below acquainted, and reads like Step in's", async () => {
    const me = await admin();
    // Acquainted with one (a first line), familiar with another (six days), and a third opened but never written to.
    await put(await thread(me, CAST.id), lines(1, day(2)));
    const th2 = await thread(me, OTHER.id);
    for (let d = 2; d <= 7; d++) await put(th2, lines(2, day(d)));
    await thread(me, HOUSE_CHARACTERS[2].id);
    // Every statement the list sends, counted, never one a row: the threads, whom anybody may text (kept for everyone on
    // the live site), their own, whom they've talked with, and the marks.
    const sent: string[] = [];
    const counting = { ...t.db, query: (sql: string, params?: unknown[]) => (sent.push(sql), t.db.query(sql, params as never)) } as unknown as Db;
    const { threads, cast } = await listCompanions(counting, me, new Date(), { bonds: true });
    expect(sent.filter((q) => q === COMPANION_BONDS_SQL)).toHaveLength(1);
    expect(sent).toHaveLength(5);
    const markOf = (id: string) => threads.find((c) => c.id === id)?.bond;
    expect(markOf(CAST.id)).toEqual({ level: 2, name: "Acquainted" });
    expect(markOf(OTHER.id)).toEqual({ level: 3, name: "Familiar" });
    expect(markOf(HOUSE_CHARACTERS[2].id)).toBeUndefined();
    expect(cast.every((c) => !c.bond)).toBe(true);
    // Without asking (the Chat inbox, the API, MCP), no marks and no extra statement; a guest with no identity, none.
    sent.length = 0;
    expect((await listCompanions(counting, me)).threads.every((c) => !c.bond)).toBe(true);
    expect(sent.includes(COMPANION_BONDS_SQL)).toBe(false);
    expect((await listCompanions(counting, "", new Date(), { bonds: true })).threads).toEqual([]);
    expect(sent.includes(COMPANION_BONDS_SQL)).toBe(false);
    // On the page: the level's name beside theirs in the thread's row, the show's class; Step in's mark is the same one.
    const page = await html(createElement(CompanionThreads, { threads }));
    expect(page).toContain('<span class="stage-bond-mark" data-bond-level="2" title="How well you two know each other, from the time you&#x27;ve spent together">Acquainted</span>');
    expect(page).toContain('data-bond-level="3"');
    expect((page.match(/stage-bond-mark/g) ?? []).length).toBe(2);
    expect(await html(createElement(BondMarkTag, { mark: null, className: "stage-bond-mark" }))).toBe("");
    expect(await html(createElement(StepInBondMarkTag, { mark: { level: 2, name: "Acquainted" }, className: "ad-si-face-bond" }))).toBe(
      '<span class="ad-bond-mark ad-si-face-bond" data-bond-level="2" title="How well you two know each other, from the time you&#x27;ve spent together">Acquainted</span>',
    );
  });
});

describe("Step in adds the show's time with the same character, one way", () => {
  it("counts the companion's points in Step in's level and names the days on the show; the show never counts After Dark", async () => {
    const me = await admin();
    const th = await thread(me);
    for (let d = 2; d <= 7; d++) await put(th, lines(2, day(d)));
    expect((await companionBondOf(t.db, me, CAST.id, { lift: false })).bond).toMatchObject({ points: 65, since: { days: 6 } });
    // No scene in Step in yet: the level there is the show's.
    const there = (await bondOf(t.db, me, CAST.id, { lift: false })).bond;
    expect(there).toMatchObject({ level: 3, points: 65, since: { ...NO_BOND_SINCE, showDays: 6 } });
    expect(there.level).toBeGreaterThanOrEqual(BOND_LEVELS.findIndex((l) => l.name === "Familiar") + 1);
    // A Step in scene with them adds to it there, and nothing to the show's.
    const scene = randomUUID();
    await t.db.query(`insert into adult_step_in_scenes (id, owner_id, character_id, place) values ($1, $2, $3, 'venue:home')`, [scene, me, CAST.id]);
    await t.db.query(`insert into adult_step_in_messages (id, scene_id, owner_id, role, text, created_at) values ($1, $2, $3, 'viewer', 'hello', $4)`, [randomUUID(), scene, me, day(8).toISOString()]);
    expect((await bondOf(t.db, me, CAST.id, { lift: false })).bond).toMatchObject({ points: 65 + 12, since: { days: 1, lines: 1, scenes: 1, showDays: 6 } });
    // After Dark's lists (one statement for every card) know someone they've only talked with on the show.
    const marks = await bondMarks(t.db, me);
    expect(marks.get(CAST.id)).toEqual({ level: 3, name: "Familiar" });
    const other = await thread(me, OTHER.id);
    await put(other, lines(1, day(9)));
    expect((await bondMarks(t.db, me)).get(OTHER.id)).toEqual({ level: 2, name: "Acquainted" });
    expect((await companionBondOf(t.db, me, CAST.id)).bond.points).toBe(65);
    // The show's code never reads After Dark's tables nor imports its code (its comments may name them).
    const code = (f: string) => readFileSync(`${__dirname}/../${f}`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    for (const f of ["lib/companion-bond.ts", "lib/bond.ts", "app/stage/Bond.tsx"]) expect(code(f), f).not.toMatch(/adult_|lib\/adult|\.\/adult/);
  });

  it("a day spent in both is one day in Step in, held to one day's worth: one evening never adds two levels there (David, 2026-11-28: \"cap it\")", async () => {
    const me = await admin();
    const th = await thread(me);
    // A full evening on the show: a day (10), its 24 lines (6), the conversation and a scene started (2 + 2).
    await put(th, [...lines(30, day(2)), { role: "system", at: day(2), marker: "scene" }]);
    expect((await companionBondOf(t.db, me, CAST.id, { lift: false })).bond.points).toBe(20);
    // The same evening in Step in too: another 30 lines in two scenes.
    for (const n of [15, 15]) {
      const scene = randomUUID();
      await t.db.query(`insert into adult_step_in_scenes (id, owner_id, character_id, place) values ($1, $2, $3, 'venue:home')`, [scene, me, CAST.id]);
      for (let i = 0; i < n; i++) {
        await t.db.query(`insert into adult_step_in_messages (id, scene_id, owner_id, role, text, created_at) values ($1, $2, $3, 'viewer', 'hello', $4)`, [randomUUID(), scene, me, new Date(day(2, 21).getTime() + i * 1000).toISOString()]);
      }
    }
    // Added whole that was 40, two days' worth; merged it's one day, the 24 lines and two scenes shared: still 20.
    const one = (await bondOf(t.db, me, CAST.id, { lift: false })).bond;
    expect(one.points).toBe(BOND_WORTH.day + BOND_WORTH.linesADay / BOND_WORTH.linesToAPoint + BOND_WORTH.scene * BOND_WORTH.scenesADay);
    expect(one.since).toMatchObject({ days: 1, lines: 30, scenes: 2, showDays: 1 });
    // The next evening in Step in alone adds a day of its own.
    const scene = randomUUID();
    await t.db.query(`insert into adult_step_in_scenes (id, owner_id, character_id, place) values ($1, $2, $3, 'venue:home')`, [scene, me, CAST.id]);
    await t.db.query(`insert into adult_step_in_messages (id, scene_id, owner_id, role, text, created_at) values ($1, $2, $3, 'viewer', 'hello', $4)`, [randomUUID(), scene, me, day(3).toISOString()]);
    expect((await bondOf(t.db, me, CAST.id, { lift: false })).bond.points).toBe(20 + BOND_WORTH.day + BOND_WORTH.scene);
    // And the show's own level is never more than Step in's.
    expect((await companionBondOf(t.db, me, CAST.id, { lift: false })).bond.points).toBe(20);
  });
});

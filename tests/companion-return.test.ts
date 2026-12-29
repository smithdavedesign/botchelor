// "Wrote again 12 hours on" (lib/companion-return.ts): the number the way back is judged by, what feeds it from the
// database, and its place on the admin's Real use page.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { BACK_AFTER_HOURS, companionReturn, loadCompanionWriters, type CompanionWriter } from "@/lib/companion-return";
import { makeLink, useUpSql } from "@/lib/email-links";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { METRIC_DEFS, realUse } from "@/lib/real-metrics";
import { startTestDb } from "./helpers";

// Every time here is counted back from one moment, and that moment is handed to what's under test: no real clock is read.
const NOW = new Date();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ago = (hours: number) => new Date(NOW.getTime() - hours * HOUR);

const writer = (id: string, firstHoursAgo: number, lastHoursAgo: number, steps: Partial<Pick<CompanionWriter, "asked" | "address" | "opened">> = {}): CompanionWriter => ({
  id,
  first: ago(firstHoursAgo),
  last: ago(lastHoursAgo),
  asked: false,
  address: false,
  opened: false,
  ...steps,
});

const everyone = () => true;

describe("the count", () => {
  it("counts somebody who wrote again 12 hours or more after their first message, and not the same sitting", () => {
    const r = companionReturn(
      [writer("next-evening", 40, 14), writer("same-sitting", 40, 39), writer("just-short", 40, 40 - BACK_AFTER_HOURS + 0.1), writer("on-the-hour", 40, 40 - BACK_AFTER_HOURS)],
      { now: NOW, days: 30, real: everyone },
    );

    expect(r).toMatchObject({ wrote: 4, ripe: 4, back: 2 });
  });

  it("leaves out of the rate whoever hasn't had their 12 hours yet, and still counts them as having written", () => {
    const r = companionReturn([writer("an-hour-ago", 1, 0.5), writer("yesterday", 30, 30)], { now: NOW, days: 7, real: everyone });
    expect(r).toMatchObject({ wrote: 2, ripe: 1, back: 0 });
  });

  it("counts only first messages inside the window, by people the caller calls real", () => {
    const writers = [writer("in", 3 * 24, 24), writer("before", 9 * 24, 24), writer("ours", 3 * 24, 24), writer("ahead", -1, -1)];
    const r = companionReturn(writers, { now: NOW, days: 7, real: (id) => id !== "ours" });
    expect(r).toMatchObject({ wrote: 1, ripe: 1, back: 1 });
    expect(companionReturn(writers, { now: NOW, days: 30, real: (id) => id !== "ours" })).toMatchObject({ wrote: 2, back: 2 });
  });

  it("reads the same looking back: a message after the moment asked about isn't known yet", () => {
    const then = ago(30);
    const w = { ...writer("came-back-later", 50, 0) };
    expect(companionReturn([w], { now: then, days: 7, real: everyone })).toMatchObject({ wrote: 1, ripe: 1, back: 1 });
    expect(companionReturn([{ ...w, first: ago(41) }], { now: then, days: 7, real: everyone })).toMatchObject({ wrote: 1, ripe: 0, back: 0 });
    expect(companionReturn([{ ...w, first: ago(43), last: ago(32) }], { now: then, days: 7, real: everyone })).toMatchObject({ wrote: 1, ripe: 1, back: 0 });
  });

  it("counts the way back's steps among those who wrote", () => {
    const r = companionReturn(
      [writer("said-yes", 30, 30, { asked: true }), writer("gave-it", 30, 30, { asked: true, address: true }), writer("pressed", 30, 2, { asked: true, address: true, opened: true }), writer("no", 30, 30)],
      { now: NOW, days: 7, real: everyone },
    );

    expect(r).toEqual({ wrote: 4, ripe: 4, back: 1, asked: 3, address: 2, opened: 1 });
  });
});

describe("what feeds it", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  const CAST = HOUSE_CHARACTERS[0].id;
  const OTHER = HOUSE_CHARACTERS[1].id;

  beforeAll(async () => {
    t = await startTestDb();
  });

  afterAll(async () => {
    await t.close();
  });

  beforeEach(async () => {
    await t.reset();
  });

  /** A chat of `user`'s, with a message of theirs at each of these hours ago and an answer a minute after each. */
  async function chat(user: string, hoursAgo: number[], character = CAST): Promise<string> {
    const thread = randomUUID();
    await t.db.query(`insert into companion_threads (id, user_id, character_id) values ($1, $2, $3)`, [thread, user, character]);

    for (const h of hoursAgo) {
      await t.db.query(
        `insert into companion_messages (id, thread_id, role, text, created_at) values ($1, $3, 'user', 'hello', $4), ($2, $3, 'character', 'hello back', $5)`,
        [randomUUID(), randomUUID(), thread, ago(h).toISOString(), new Date(ago(h).getTime() + 60_000).toISOString()],
      );
    }

    return thread;
  }

  const since = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();
  const byId = async (days = 30) => new Map((await loadCompanionWriters(t.db, since(days))).map((w) => [w.id, w]));

  it("reads each person's first and last message of their own, across their chats, and never the character's", async () => {
    const one = randomUUID();
    await chat(one, [40, 39]);
    await chat(one, [20], OTHER);
    const got = (await byId()).get(one)!;
    expect(got.first.toISOString()).toBe(ago(40).toISOString());
    // The character answered a minute after their last message: that isn't theirs.
    expect(got.last.toISOString()).toBe(ago(20).toISOString());
    expect(got).toMatchObject({ asked: false, address: false, opened: false });
  });

  it("leaves out somebody whose first message is older than the window, however lately they wrote", async () => {
    const old = randomUUID();
    await chat(old, [45 * 24, 2]);
    expect((await byId(30)).has(old)).toBe(false);
  });

  it("knows the steps from their own tables: a text asked for, a link made, a link pressed", async () => {
    const asked = randomUUID();
    const gave = randomUUID();
    const pressed = randomUUID();
    const askedIn = await chat(asked, [30]);
    const gaveIn = await chat(gave, [30]);
    const pressedIn = await chat(pressed, [30, 3]);
    await t.db.query(`insert into companion_loops (id, thread_id, text, due_on, asked_for) values ($1, $2, '', current_date, true)`, [`${askedIn}:x`, askedIn]);
    // A plan they mentioned, which the character means to ask about, is no text they asked for.
    await t.db.query(`insert into companion_loops (id, thread_id, text, due_on) values ($1, $2, 'the dentist', current_date)`, [`${gaveIn}:plan`, gaveIn]);
    await makeLink(t.db, { kind: "way_back", userId: gave, email: "gave@example.com", threadId: gaveIn }, NOW);
    const link = await makeLink(t.db, { kind: "way_back", userId: pressed, email: "pressed@example.com", threadId: pressedIn }, NOW);
    await t.db.exec(useUpSql({ id: link!.id }, NOW));
    // A sign-in link is no step of the way back.
    await makeLink(t.db, { kind: "sign_in", userId: asked, email: "asked@example.com", threadId: askedIn }, NOW);

    const got = await byId();
    expect(got.get(asked)).toMatchObject({ asked: true, address: false, opened: false });
    expect(got.get(gave)).toMatchObject({ asked: false, address: true, opened: false });
    expect(got.get(pressed)).toMatchObject({ asked: false, address: true, opened: true });
  });

  it("counts a guest whose chat went into an account as that account, first message and all", async () => {
    const visitor = randomUUID();
    const account = randomUUID();
    const thread = await chat(visitor, [30]);
    const link = await makeLink(t.db, { kind: "way_back", userId: visitor, email: "dana@example.com", threadId: thread }, NOW);
    await t.db.exec(useUpSql({ id: link!.id }, NOW));
    // The press moved the chat (lib/account-claim.ts), and they wrote again from the account.
    await t.db.query(`update companion_threads set user_id = $2 where id = $1`, [thread, account]);
    await t.db.query(`insert into companion_messages (id, thread_id, role, text, created_at) values ($1, $2, 'user', 'back again', $3)`, [randomUUID(), thread, ago(2).toISOString()]);

    const got = await byId();
    expect(got.has(visitor)).toBe(false);
    expect(got.get(account)).toMatchObject({ address: true, opened: true });
    expect(companionReturn([...got.values()], { now: NOW, days: 7, real: everyone })).toMatchObject({ wrote: 1, ripe: 1, back: 1, opened: 1 });
  });

  it("stands on the admin's Real use page with its definitions, our own accounts and agents left out", async () => {
    const person = randomUUID();
    const admin = randomUUID();
    const agent = randomUUID();
    await chat(person, [40, 20]);
    await chat(randomUUID(), [40]);
    await chat(admin, [40, 20]);
    await chat(agent, [40, 20]);
    await t.db.query(`insert into admins (user_id) values ($1)`, [admin]);
    await t.db.query(`insert into mcp_sessions (id, agent_id) values ($1, $2)`, [`s-${agent}`, agent]);

    const use = await realUse(t.db, NOW);
    const week = use.windows.find((w) => w.days === 7)!;
    expect(week.companions).toEqual({
      wrote: { kind: "count", value: 2 },
      back: { kind: "share", num: 1, den: 2 },
      asked: { kind: "share", num: 0, den: 2 },
      address: { kind: "share", num: 0, den: 2 },
      opened: { kind: "share", num: 0, den: 2 },
    });
    const defs = METRIC_DEFS.filter((d) => d.section === "companions");
    expect(defs.map((d) => d.key)).toEqual(Object.keys(week.companions));
    expect(use.defs.filter((d) => d.section === "companions")).toHaveLength(defs.length);
  });
});

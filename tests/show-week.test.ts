import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { clipShow } from "@/lib/clip-text";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { SEASON_FORMATS, seasonFormat } from "@/lib/season-format";
import { setSeasonFormatForTests } from "@/lib/season-format-store";
import { airBeforeShowNight, showNight, weekOwed } from "@/lib/show-week";
import { lobbyDeal, refreshLobby } from "@/lib/watch";
import { startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.useFakeTimers({ now: DEC(8), toFake: ["Date"] });
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  setSeasonCastForTests(null);
  setSeasonFormatForTests(null);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const DEC = (day: number, hour = 12, min = 0) => new Date(Date.UTC(2026, 11, day, hour, min));
const SEASON = "2026-12-01";
const [LEAD, ...REST] = HOUSE_CHARACTERS.map((c) => c.id);
const SUITORS = REST.slice(0, 5);
const BOTCHELOR = seasonFormat("botchelor");
const ISLAND = seasonFormat("island");

async function house() {
  setSeasonFormatForTests("botchelor");
  setSeasonCastForTests([LEAD], SUITORS, LEAD);
  await t.db.query(`insert into season_casts (season_id, character_id, slot, source) values ($1, $2, 0, 'lead')`, [SEASON, LEAD]);
  for (const [i, s] of SUITORS.entries()) await t.db.query(`insert into season_casts (season_id, character_id, slot, source) values ($1, $2, $3, 'suitor')`, [SEASON, s, i + 1]);
}
/** A public date, aired at `aired` (null: made, waiting), in an open house room nobody started when `room`. */
async function date(id: string, a: string, b: string, made: Date, aired: Date | null, room = false) {
  await t.db.query(
    `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, seed, status, visibility, created_at, revealed_at, transcript, sides, setup)
     values ($1, 'show', $2, $3, 'a table', '[]', '[]', 'x', 'y', 'friends', 1, 'ready', 'public', $4, $5, '[{"side":"a","dialogue":"Hi."}]', '[]', '{"venue":"jazz_bar"}')`,
    [id, a, b, made.toISOString(), aired?.toISOString() ?? null],
  );
  if (room) await t.db.query(`insert into watch_parties (id, episode_id, kind, host_id, starts_at, created_at) values ($1, $2, 'template', null, null, $3)`, [`room-${id}`, id, made.toISOString()]);
}

describe("every format says what it owes its people", () => {
  it("a lead format owes a date with the lead, a weekly-recoupling one a date with anyone, the rest nothing", () => {
    for (const f of SEASON_FORMATS) expect(f.mustDate, f.slug).toBe(f.lead ? "the_lead" : f.recoupling.nights === "weekly" ? "anyone" : undefined);
  });
  it("names the next night: the ceremony, then the next once it's held; the island's recoupling", async () => {
    await house();
    expect(await showNight(t.db, BOTCHELOR, DEC(8))).toMatchObject({ kind: "ceremony", day: "2026-12-13", at: DEC(13, 23, 20) });
    await t.db.query(`insert into ceremonies (season_id, held_on, week, lead_id, choices, finale, held_at) values ($1, '2026-12-13', 2, $2, '[]', false, $3)`, [SEASON, LEAD, DEC(13, 23, 20).toISOString()]);
    expect(await showNight(t.db, BOTCHELOR, DEC(13, 23, 40))).toMatchObject({ day: "2026-12-20", since: DEC(13, 23, 20) });
    expect(await showNight(t.db, ISLAND, DEC(8))).toMatchObject({ kind: "recoupling", day: "2026-12-14" });
  });
});

describe("who is owed a date (lib/watch.ts lobbyDeal)", () => {
  it("presses once there are as many owed as days left, on any show that promises a date", async () => {
    await house();
    expect((await weekOwed(t.db, BOTCHELOR, DEC(1, 1)))!.pressing).toBe(true); // five owed, five whole days
    for (const s of SUITORS.slice(0, 4)) await date(`p-${s}`, LEAD, s, DEC(2), DEC(2));
    expect((await weekOwed(t.db, BOTCHELOR, DEC(3)))!.pressing).toBe(false);
    expect((await weekOwed(t.db, BOTCHELOR, DEC(6, 10)))!.pressing).toBe(true);
    // An open room nobody started holds the next one back on a quiet day, not now.
    await date("open", LEAD, SUITORS[0], DEC(6, 9), null, true);
    expect((await refreshLobby(t.db, DEC(6, 10), { ensureFresh: true, maxPerDay: 0 })).reason).toBe("daily_limit");
    expect((await refreshLobby(t.db, DEC(3, 10), { ensureFresh: true, maxPerDay: 0 })).reason).toBe("fresh_room_ready");
    await date("last", LEAD, SUITORS[4], DEC(6, 10), null);
    expect((await weekOwed(t.db, BOTCHELOR, DEC(6, 11)))!.pressing).toBe(false);

    // The island: nobody leads, and the one nobody has dated gets the next date as the recoupling nears.
    setSeasonFormatForTests("island");
    const cast = [LEAD, ...SUITORS.slice(0, 3)];
    setSeasonCastForTests(cast);
    await t.db.query(`delete from episodes`);
    await date("i1", cast[0], cast[1], DEC(2), DEC(2));
    await date("i2", cast[0], cast[2], DEC(2), DEC(2));
    expect(await weekOwed(t.db, ISLAND, DEC(6, 22))).toMatchObject({ lead: null, owed: [cast[3]], pressing: true });
    expect(await lobbyDeal(t.db, DEC(6, 22), 0)).toMatchObject({ a: cast[3] });
    expect(await weekOwed(t.db, seasonFormat("classic"), DEC(6))).toBeNull();
  });
});

describe("the week's dates count", () => {
  it("rooms nobody opened air in the last hours before the night, and not sooner", async () => {
    await house();
    await date("late", LEAD, SUITORS[0], DEC(6, 10), null, true);
    expect(await airBeforeShowNight(t.db, DEC(6, 19))).toBe(0);
    expect(await airBeforeShowNight(t.db, DEC(6, 21, 20))).toBe(1);
    expect((await t.db.query(`select 1 from episodes where id = 'late' and revealed_at is not null`)).rows).toHaveLength(1);
  });
});

describe("the vote the clips push (lib/clip-text.ts clipShow)", () => {
  it("is the recoupling's on a show without a lead", async () => {
    setSeasonFormatForTests("island");
    setSeasonCastForTests([LEAD, ...SUITORS]);
    expect((await clipShow(t.db, DEC(8))).vote).toBeNull();
    await t.db.query(`insert into recoupling_nights (season_id, night_at, question, choices) values ($1, '2026-12-14', 'couple_in_trouble', '[{"id":"x","label":"A × B"},{"id":"y","label":"C × D"}]')`, [SEASON]);
    expect((await clipShow(t.db, DEC(12))).vote).toMatchObject({ kind: "recoupling", question: "Which couple is in trouble?", path: "/watch#recoupling" });
  });
});

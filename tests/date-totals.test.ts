// Date totals for research partners (scripts/data/export-totals.mjs; docs/data-plan.md "Date totals for partners"):
// counts only, from public dates whose characters' owners opted in to research partners, and never a number that adds
// up fewer than 20 dates or the characters of fewer than 5 different people (the privacy notice's promise).
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { HOUSE_CHARACTERS } from "@/lib/house";
import * as consent from "@/lib/ml-consent";
import * as origin from "@/lib/origin";
import { DELETED_OWNER, ENDINGS as RULE_ENDINGS } from "@/lib/rules";
import { buildTotals, CUTS, datasheet, ENDINGS, MIN_DATES, MIN_PEOPLE, normalTrait, OTHER, parseArgs, partitionCut, writeTotals } from "../scripts/data/export-totals.mjs";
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
  await t.db.query("delete from ml_consents");
  await t.db.query("delete from agent_links");
});
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "date-totals-"));
  dirs.push(d);

  return d;
};

type Row = Record<string, unknown>;
type Cell = { label?: string; dates: number; endings: Record<string, number> };
const query = async (sql: string, params: unknown[] = []) => (await t.db.query(sql, params)).rows as Row[];
const build = (o: { minDates?: number; minPeople?: number } = {}) => buildTotals(query, { consent, origin, version: "test", now: new Date("2026-12-31T00:00:00Z"), ...o });
const [H1] = HOUSE_CHARACTERS.map((c) => c.id);

async function character(id: string, owner: string, traits: string[], visibility = "public") {
  await t.db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility)
     values ($1, $2, false, $3, 30, 'x', $4::jsonb, 'x', 'x', $5)`,
    [id, owner, `Name ${id}`, JSON.stringify(traits), visibility],
  );
}

/** A person who said yes to research partners (and nothing about training), before any date here. */
async function partnerYes(user: string) {
  await t.db.query(
    `insert into ml_consents (user_id, granted, version, decided_at, partners, partners_version, partners_decided_at)
     values ($1, false, 'none', '2026-11-01', true, $2, '2026-11-01')`,
    [user, consent.PARTNER_CONSENT_VERSION],
  );
}

let n = 0;
type DateOpts = { ending?: string; at?: string; venue?: string; visibility?: string; revealed?: boolean; afterDark?: boolean; followup?: string | null; performedBy?: string };
async function date(a: string, b: string, o: DateOpts = {}): Promise<string> {
  const id = `dt-ep-${++n}`;
  await t.db.query(
    `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, visibility, status, revealed_at, setup, created_at, followup_of, performed_by)
     values ($1, 'creator', $2, $3, 'A bar.', '[]'::jsonb, '[]'::jsonb, '', '', $4, $5, 'ready', $6, $7::jsonb, $8::timestamptz, $9, $10)`,
    [
      id,
      a,
      b,
      o.ending ?? "friends",
      o.visibility ?? "public",
      o.revealed === false ? null : "2026-12-02T00:00:00Z",
      JSON.stringify({ ...(o.venue ? { venue: o.venue } : {}), ...(o.afterDark ? { after_dark: true } : {}) }),
      o.at ?? "2026-12-01T12:00:00Z",
      o.followup ?? null,
      o.performedBy ?? "platform",
    ],
  );

  return id;
}

const PEOPLE = ["u-1", "u-2", "u-3", "u-4", "u-5", "u-6"];
const sum = (c: Cell) => Object.values(c.endings).reduce((x, y) => x + y, 0);

/**
 * Six people who opted in, each with one "dry" character; 24 December dates between them at the pier (4 each, their
 * partner's trait "warm" for three people's dates), ending in turn second_date, friends, disaster.
 */
async function world(): Promise<string[]> {
  for (const [i, u] of PEOPLE.entries()) {
    await partnerYes(u);
    await character(`dt-${u}`, u, ["Dry ", i < 3 ? "warm" : "bookish"]);
  }
  const ids: string[] = [];
  for (let i = 0; i < 24; i++) {
    const a = PEOPLE[i % 6];
    const b = PEOPLE[(i + 1) % 6];
    ids.push(await date(`dt-${a}`, `dt-${b}`, { ending: ENDINGS[i % 3], venue: "pier" }));
  }

  return ids;
}

describe("the thresholds are the privacy notice's promise", () => {
  it("are 20 dates and 5 people, and the three endings are the show's own", () => {
    expect(MIN_DATES).toBe(20);
    expect(MIN_PEOPLE).toBe(5);
    expect([...ENDINGS].sort()).toEqual([...RULE_ENDINGS].sort());
  });

  it("can be raised by a flag, never lowered", () => {
    expect(parseArgs(["--min-dates", "50", "--min-people", "9"])).toMatchObject({ minDates: 50, minPeople: 9 });
    expect(() => parseArgs(["--min-dates", "19"])).toThrow(/20 or more/);
    expect(() => parseArgs(["--min-people", "4"])).toThrow(/5 or more/);
    expect(() => parseArgs(["--min-people", "x"])).toThrow(/5 or more/);
    expect(() => parseArgs(["--include-after-dark"])).toThrow(/never exported/);
    expect(() => parseArgs(["--publish"])).toThrow(/unknown option/);
    expect(() => parseArgs(["--version", "../x"])).toThrow(/letters, digits/);
  });

  it("holds inside the builder too, whatever calls it", async () => {
    await expect(build({ minDates: 5 })).rejects.toThrow(/20 or more/);
    await expect(build({ minPeople: 1 })).rejects.toThrow(/5 or more/);
  });
});

describe("normalTrait", () => {
  it("lower-cases, trims and drops the punctuation around a trait; a sentence or a blank is no trait", () => {
    expect(normalTrait("  Dry. ")).toBe("dry");
    expect(normalTrait("Hopeless   Romantic!")).toBe("hopeless romantic");
    expect(normalTrait("")).toBeNull();
    expect(normalTrait(" . ")).toBeNull();
    expect(normalTrait(42)).toBeNull();
    expect(normalTrait("someone who once met a celebrity at an airport and tells everyone")).toBeNull();
  });
});

describe("partitionCut", () => {
  const cell = (dates: number, people: string[]) => ({ dates, endings: { second_date: dates, friends: 0, disaster: 0 }, people: new Set(people) });
  const ok = (c: { dates: number; people: Set<string> }) => c.dates >= 20 && c.people.size >= 5;
  const five = ["a", "b", "c", "d", "e"];

  it("folds the small groups into other, and writes other only when it passes", () => {
    const cut = partitionCut(new Map([["big", cell(40, five)], ["mid", cell(25, five)], ["s1", cell(12, five)], ["s2", cell(9, five)]]), ok) as Cell[];
    expect(cut.map((c) => [c.label, c.dates])).toEqual([["big", 40], ["mid", 25], [OTHER, 21]]);
  });

  it("takes the smallest written group along when what's left over is too small, so it can't be had by subtraction", () => {
    const cut = partitionCut(new Map([["big", cell(40, five)], ["mid", cell(25, five)], ["tiny", cell(3, ["a"])]]), ok) as Cell[];
    expect(cut.map((c) => [c.label, c.dates])).toEqual([["big", 40], [OTHER, 28]]);
  });

  it("writes nothing when dropping the small groups would leave one group standing for all of them", () => {
    expect(partitionCut(new Map([["only", cell(40, five)], ["tiny", cell(3, ["a"])]]), ok)).toEqual([]);
    expect(partitionCut(new Map([["s1", cell(3, ["a"])], ["s2", cell(4, ["b"])]]), ok)).toEqual([]);
  });

  it("leaves a cut alone when every group passes", () => {
    const cut = partitionCut(new Map([["x", cell(20, five)], ["y", cell(30, five)]]), ok) as Cell[];
    expect(cut.map((c) => c.label)).toEqual(["y", "x"]);
  });
});

describe("buildTotals", () => {
  it("counts how opted-in people's public dates ended, overall and by trait, with no id or name anywhere", async () => {
    await world();
    const set = await build();

    expect(set.totals.overall).toEqual({ dates: 24, endings: { second_date: 8, friends: 8, disaster: 8 } });
    expect(set.counts).toMatchObject({ dates_aired_publicly: 24, dates_in_totals: 24, people: 6 });
    expect(set.thresholds).toEqual({ min_dates: 20, min_people: 5 });
    // "Dry " on six people's sheets is one trait, on every date; "warm" and "bookish" are three people each: too few.
    expect(set.totals.by_trait).toEqual([{ trait: "dry", dates: 24, endings: { second_date: 8, friends: 8, disaster: 8 } }]);
    expect(set.totals.by_trait_pair).toEqual([{ traits: ["dry", "dry"], dates: 24, endings: { second_date: 8, friends: 8, disaster: 8 } }]);
    // One month, one place, all first dates, all the show's lines, all people's characters: each cut is one group, the overall number under its label.
    const one = (label: string) => [{ label, dates: 24, endings: { second_date: 8, friends: 8, disaster: 8 } }];
    expect(set.totals.by_month).toEqual(one("2026-12"));
    expect(set.totals.by_place).toEqual(one("pier"));
    expect(set.totals.by_date_number).toEqual(one("first"));
    expect(set.totals.by_performer).toEqual(one("show"));
    expect(set.totals.by_makers).toEqual(one("person + person"));

    const text = JSON.stringify(set.totals);
    for (const u of PEOPLE) {
      expect(text).not.toContain(u);
      expect(text).not.toContain(`Name dt-${u}`);
    }
    expect(text).not.toContain("dt-ep-");
    expect(text).not.toContain("A bar.");
    expect(set.filters.consent).toContain(consent.PARTNER_CONSENT_VERSION);
  });

  it("refuses to write anything while too few dates or too few people pass", async () => {
    for (const u of PEOPLE.slice(0, 4)) {
      await partnerYes(u);
      await character(`dt-${u}`, u, ["dry"]);
    }
    for (let i = 0; i < 30; i++) await date(`dt-${PEOPLE[i % 4]}`, `dt-${PEOPLE[(i + 1) % 4]}`);
    await expect(build()).rejects.toThrow(/not enough to share yet: 30 dates with the characters of 4 different people/);

    await t.db.query("delete from episodes");
    for (const u of PEOPLE.slice(4)) {
      await partnerYes(u);
      await character(`dt-${u}`, u, ["dry"]);
    }
    for (let i = 0; i < 12; i++) await date(`dt-${PEOPLE[i % 6]}`, `dt-${PEOPLE[(i + 1) % 6]}`);
    await expect(build()).rejects.toThrow(/not enough to share yet: 12 dates with the characters of 6 different people/);
  });

  it("leaves out every date the gates leave out", async () => {
    await world();
    // The training opt-in alone is no yes to partners.
    await t.db.query(`insert into ml_consents (user_id, granted, version, decided_at) values ('u-train', true, $1, '2026-11-01')`, [consent.ML_CONSENT_VERSION]);
    await character("dt-train", "u-train", ["dry"]);
    // A yes to an older partner wording stopped counting.
    await t.db.query(
      `insert into ml_consents (user_id, granted, version, decided_at, partners, partners_version, partners_decided_at) values ('u-old', false, 'none', '2026-11-01', true, '2026-01-01', '2026-11-01')`,
    );
    await character("dt-old", "u-old", ["dry"]);
    // No choice at all, a private character, and a deleted account's character.
    await character("dt-quiet", "u-quiet", ["dry"]);
    await character("dt-hidden", "u-1", ["dry"], "private");
    await character("dt-gone", DELETED_OWNER, ["dry"]);
    // A yes given after the date covers nothing earlier (an agent linked later, too).
    await character("dt-agent", "agent-late", ["dry"]);
    await t.db.query(`insert into agent_links (agent_id, user_id, linked_at) values ('agent-late', 'u-1', '2026-12-20T00:00:00Z')`);

    const mine = "dt-u-1";
    for (const other of ["dt-train", "dt-old", "dt-quiet", "dt-hidden", "dt-gone", "dt-agent"]) await date(mine, other, { ending: "disaster" });
    // Dates that never aired publicly, between two people who did opt in.
    await date(mine, "dt-u-2", { ending: "disaster", visibility: "private" });
    await date(mine, "dt-u-2", { ending: "disaster", visibility: "unlisted" });
    await date(mine, "dt-u-2", { ending: "disaster", revealed: false });
    await date(mine, "dt-u-2", { ending: "disaster", afterDark: true });
    const reported = await date(mine, "dt-u-2", { ending: "disaster" });
    for (const r of ["r1", "r2", "r3"]) await t.db.query(`insert into reports (episode_id, reporter_id) values ($1, $2)`, [reported, r]);

    const set = await build();
    expect(set.totals.overall).toEqual({ dates: 24, endings: { second_date: 8, friends: 8, disaster: 8 } });
    // Aired publicly, with public characters still someone's: the world's 24 and the four with someone who didn't opt in (and the late agent's).
    expect(set.counts.dates_aired_publicly).toBe(28);
  });

  it("counts an agent as the account it was linked to, so five agents of one person are one person", async () => {
    await partnerYes("u-solo");
    for (let i = 0; i < 6; i++) {
      await t.db.query(`insert into agent_links (agent_id, user_id, linked_at) values ($1, 'u-solo', '2026-11-02T00:00:00Z')`, [`agent-${i}`]);
      await character(`dt-agent-${i}`, `agent-${i}`, ["dry"]);
    }
    for (let i = 0; i < 30; i++) await date(`dt-agent-${i % 6}`, `dt-agent-${(i + 1) % 6}`);

    await expect(build()).rejects.toThrow(/30 dates with the characters of 1 different people/);
  });

  it("counts the show's own cast as nobody: its dates are in the totals, never in the number of people", async () => {
    await world();
    for (let i = 0; i < 6; i++) await date(`dt-${PEOPLE[i]}`, H1, { ending: "second_date", venue: "pier" });

    const set = await build();
    expect(set.totals.overall.dates).toBe(30);
    expect(set.counts.people).toBe(6);
    // People's characters with each other (24 dates, 6 people) and with the cast (6 dates): the smaller group is too small, and takes the cut with it.
    expect(set.totals.by_makers).toEqual([]);
  });

  it("splits a cut only into groups that pass, with the rest as other", async () => {
    const firsts = await world();
    // 24 more in November at the rooftop, later dates an agent performed; 2 at a place nobody else went.
    for (let i = 0; i < 24; i++) {
      const a = PEOPLE[i % 6];
      const b = PEOPLE[(i + 2) % 6];
      await date(`dt-${a}`, `dt-${b}`, { ending: "second_date", venue: "rooftop", at: "2026-11-10T12:00:00Z", followup: firsts[i], performedBy: "agent" });
    }
    for (let i = 0; i < 2; i++) await date("dt-u-1", "dt-u-2", { ending: "disaster", venue: "lighthouse", at: "2026-10-05T12:00:00Z" });

    const set = await build();
    const cut = (name: (typeof CUTS)[number]) => (set.totals[name] as Cell[]).map((c) => [c.label, c.dates]);
    expect(set.totals.overall.dates).toBe(50);
    // October's two dates (and the lighthouse's) can't be written, and can't be left to subtraction: a written group joins them as "other".
    expect(cut("by_month")).toEqual([["2026-11", 24], [OTHER, 26]]);
    expect(cut("by_place")).toEqual([["pier", 24], [OTHER, 26]]);
    expect(cut("by_date_number")).toEqual([["first", 26], ["later", 24]]);
    expect(cut("by_performer")).toEqual([["show", 26], ["agent", 24]]);
    for (const name of CUTS) for (const c of set.totals[name] as Cell[]) expect(sum(c), name).toBe(c.dates);
  });

  it("writes a pair of traits only when each trait has enough people carrying it", async () => {
    for (const [i, u] of PEOPLE.entries()) {
      await partnerYes(u);
      // Everyone is "dry"; only two people are "loud".
      await character(`dt-${u}`, u, i < 2 ? ["dry", "loud"] : ["dry"]);
    }
    for (let i = 0; i < 60; i++) await date(`dt-${PEOPLE[i % 2]}`, `dt-${PEOPLE[2 + (i % 4)]}`);

    const set = await build();
    expect(set.totals.by_trait.map((c) => c.trait)).toEqual(["dry"]);
    // "loud" met "dry" on all 60 dates, with six people in them, but only two people are loud.
    expect(set.totals.by_trait_pair.map((c) => c.traits)).toEqual([["dry", "dry"]]);
  });
});

describe("writeTotals", () => {
  it("writes the three files once, with a manifest whose hashes match and a datasheet that says what's in it", async () => {
    await world();
    const set = await build();
    const dir = join(tmp(), "v1");
    const { manifest } = writeTotals(dir, set);

    expect(readdirSync(dir).sort()).toEqual(["datasheet.md", "manifest.json", "totals.json"]);
    for (const [name, f] of Object.entries(manifest.files as Record<string, { bytes: number; sha256: string }>)) {
      const body = readFileSync(join(dir, name));
      expect(body.length, name).toBe(f.bytes);
      expect(createHash("sha256").update(body).digest("hex"), name).toBe(f.sha256);
    }
    const totals = JSON.parse(readFileSync(join(dir, "totals.json"), "utf8")) as Row;
    expect(totals).toMatchObject({ name: "botchelor-date-totals", version: "test", thresholds: { min_dates: 20, min_people: 5 }, overall: { dates: 24 } });
    expect(Object.keys(totals)).toEqual(["name", "version", "created_at", "thresholds", "overall", ...CUTS]);

    const sheet = datasheet(set);
    expect(sheet).toContain("at least 20 dates and the characters of at least 5");
    expect(sheet).toContain("research partners");
    expect(sheet).toContain("24 dates aired publicly; 24 pass.");
    expect(readFileSync(join(dir, "datasheet.md"), "utf8")).toBe(sheet);

    expect(() => writeTotals(dir, set)).toThrow(/written once/);
    expect(existsSync(join(dir, "totals.json"))).toBe(true);
  });
});

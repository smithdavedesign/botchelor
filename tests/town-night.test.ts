import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ceremonyRunsAt } from "@/lib/ceremony";
import { setSeasonFormatForTests } from "@/lib/season-format-store";
import { ENDING_WORDS } from "@/lib/tabloid";
import { TOWN_SPOTS } from "@/lib/town";
import { HOUSE_SPOT, TOWN_LOCALS, TOWN_PHASES, TOWN_SLUGS, VILLA_SPOT, type TownPhase } from "@/lib/town-map";
import { nearerNight, nightState, resultLine, townNight, type TownNight } from "@/lib/town-night";
import { townNow, townWorld, type TownFacts } from "@/lib/town-now";
import { startTestDb } from "./helpers";

// Every clock in this file is pinned: the night is an hour after NOW, a Tuesday.
const NOW = new Date("2026-11-10T19:30:00Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const at = (ms: number) => new Date(NOW.getTime() + ms);

const face = (id: string, name: string) => ({ id, name, portrait: `/cast/${id}-v5.webp`, hue: 200 });
const CAST = Object.keys(TOWN_SPOTS).map((id) => face(id, `${id.replace("house-", "").replace(/^./, (c) => c.toUpperCase())} Test`));

const facts = (over: Partial<TownFacts> = {}): TownFacts => ({
  now: NOW.toISOString(),
  cast: CAST,
  onSeason: ["house-teo"],
  lead: "house-teo",
  villa: null,
  dates: [],
  history: {},
  stories: [],
  paper_day: null,
  apart: [],
  race: [],
  night: null,
  residents: [],
  overheard: null,
  weather: "clear",
  event: null,
  ...over,
});

const ceremony = (when: Date, over: Partial<TownNight> = {}): TownNight => ({ kind: "ceremony", show: "botchelor", at: when.toISOString(), slug: "the-heights", place: HOUSE_SPOT, vote_href: "/watch#vote-now", result: null, ...over });
const villaNight = (when: Date, over: Partial<TownNight> = {}): TownNight => ({ kind: "recoupling", show: "bot-island", at: when.toISOString(), slug: "the-front", place: VILLA_SPOT, vote_href: null, result: null, ...over });
const outAt = (phase: TownPhase) => TOWN_LOCALS.filter((l) => l.where[phase]).map((l) => l.id);

describe("a show night's state runs on the server's clock", () => {
  const night = ceremony(at(HOUR));

  it("is soon from midnight three days before its day until three hours before, then gathering until an hour after, then the morning after for 18 hours", () => {
    const day = Date.parse(`${night.at.slice(0, 10)}T00:00:00Z`);
    const runs = Date.parse(night.at);

    const cases: [number, ReturnType<typeof nightState>][] = [
      [day - 3 * DAY - 60_000, null],
      [day - 3 * DAY, "soon"],
      [runs - 3 * HOUR - 60_000, "soon"],
      [runs - 3 * HOUR, "gathering"],
      [runs + HOUR - 60_000, "gathering"],
      [runs + HOUR, "after"],
      [runs + 18 * HOUR - 60_000, "after"],
      [runs + 18 * HOUR, null],
    ];

    expect(cases.map(([t]) => nightState(night, new Date(t)))).toEqual(cases.map(([, s]) => s));
    expect(nightState(null, NOW)).toBeNull();
  });

  it("thinks about one night at a time: one it's gathering for, else the nearest", () => {
    const last = villaNight(at(-5 * HOUR));
    const next = ceremony(at(2 * DAY));
    const far = ceremony(at(9 * DAY));
    expect(nearerNight([next, last, far], NOW)).toBe(last);
    expect(nearerNight([next, ceremony(at(HOUR))], NOW)!.at).toBe(at(HOUR).toISOString());
    expect(nearerNight([far, null], NOW)).toBeNull();
  });

  it("says how a night went in a line", () => {
    expect(resultLine({ went_home: ["Ann", "Bo"] })).toBe("Ann and Bo went home.");
    expect(resultLine({ final_rose: "Mara" })).toBe("Mara won the whole thing.");
    expect(resultLine({ voted: "Greta & Callan" })).toBe("The vote picked Greta & Callan.");
  });
});

describe("the town on a show night", () => {
  it("turns out at the house while it gathers: every local who is out, from every street, and nobody else moves", () => {
    for (const phase of TOWN_PHASES) {
      const f = facts({ night: ceremony(at(HOUR)) });
      const quiet = facts();
      const heights = townNow(f, "the-heights", phase)!;
      const locals = heights.figures.filter((g) => g.kind === "local");
      expect(locals.map((g) => g.id).sort(), phase).toEqual(outAt(phase).sort());
      expect(locals.every((g) => g.place === HOUSE_SPOT && g.bubble), phase).toBe(true);

      for (const slug of TOWN_SLUGS) {
        const v = townNow(f, slug, phase)!;

        if (slug !== "the-heights") expect(v.figures.some((g) => g.kind === "local"), `${slug} ${phase}`).toBe(false);
        // The cast and everyone else stand where they would on any other night.
        const others = (x: typeof v) => x.figures.filter((g) => g.kind !== "local").map((g) => `${g.id}@${g.place}`);
        expect(others(v), `${slug} ${phase}`).toEqual(others(townNow(quiet, slug, phase)!));
      }
    }
  });

  it("stands the crowd round the gate on the map, nobody on another's tile and nobody strolling", () => {
    const w = townWorld(facts({ night: ceremony(at(HOUR)) }), "neon-mile", "evening")!;
    const gate = w.places.find((p) => p.id === HOUSE_SPOT)!.door;
    const crowd = w.figures.filter((g) => g.kind === "local");
    expect(crowd).toHaveLength(outAt("evening").length);
    const far = crowd.filter((g) => Math.hypot(g.tx - gate.tx, g.ty - gate.ty) > 8).map((g) => g.id);
    expect(far).toEqual([]);
    expect(new Set(w.figures.map((g) => `${g.tx},${g.ty}`)).size).toBe(w.figures.length);
    expect(crowd.filter((g) => g.stroll).map((g) => g.id)).toEqual([]);
    // On a quiet night the same locals do stroll (the check above is not true of nobody).
    expect(townWorld(facts(), "neon-mile", "evening")!.figures.some((g) => g.kind === "local" && g.stroll)).toBe(true);
  });

  it("gathers at the villa for Bot Island's recoupling, and moves nobody for a night with nowhere known to stand", () => {
    const villa = [face("isl-1", "Greta Harlow")];
    const front = townNow(facts({ villa, night: villaNight(at(HOUR)) }), "the-front", "evening")!;
    expect(front.figures.filter((g) => g.kind === "local").every((g) => g.place === VILLA_SPOT)).toBe(true);
    expect(front.figures.filter((g) => g.kind === "local").length).toBe(outAt("evening").length);

    const nowhere = villaNight(at(HOUR), { show: "botchelor", slug: null, place: null });

    for (const slug of TOWN_SLUGS) {
      const ids = (f: TownFacts) => townNow(f, slug, "evening")!.figures.map((g) => `${g.id}@${g.place}`);
      expect(ids(facts({ night: nowhere })), slug).toEqual(ids(facts()));
    }

    expect(townNow(facts({ night: nowhere }), "neon-mile", "evening")!.figures.find((g) => g.kind === "local")!.bubble).toMatch(/Recoupling night/);
  });

  it("talks about it while the vote is open and the morning after, every other local, each back in their own place", () => {
    const soon = townNow(facts({ night: ceremony(at(2 * DAY)) }), "neon-mile", "evening")!;
    const quiet = townNow(facts(), "neon-mile", "evening")!;
    expect(soon.night?.state).toBe("soon");
    expect(soon.figures.map((g) => `${g.id}@${g.place}`)).toEqual(quiet.figures.map((g) => `${g.id}@${g.place}`));
    const day = new Date(at(2 * DAY)).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
    const said = (v: typeof soon) => v.figures.filter((g) => g.kind === "local").map((g) => g.bubble ?? "");
    expect(said(soon).some((b) => b.includes(`Ceremony's on ${day}`))).toBe(true);
    expect(said(soon).some((b) => !b.includes("Ceremony"))).toBe(true);

    const after = townNow(facts({ night: ceremony(at(-5 * HOUR), { result: { went_home: ["Nell", "Sable"] } }) }), "neon-mile", "evening")!;
    expect(after.night).toMatchObject({ state: "after", result: { went_home: ["Nell", "Sable"] } });
    expect(said(after).some((b) => b === "Did you see? Nell and Sable went home.")).toBe(true);
  });

  it("never says an ending, in any state, on any street, at any time of day", () => {
    const nights = [ceremony(at(2 * DAY)), ceremony(at(HOUR)), ceremony(at(-5 * HOUR), { result: { final_rose: "Mara" } }), villaNight(at(HOUR)), villaNight(at(-5 * HOUR), { result: { voted: "Greta & Callan" } })];

    for (const night of nights)
      for (const slug of TOWN_SLUGS)
        for (const phase of TOWN_PHASES)
          for (const g of townNow(facts({ night, villa: [face("isl-1", "Greta Harlow")] }), slug, phase)!.figures) expect(g.bubble ?? "", `${night.at} ${slug} ${phase} ${g.id}`).not.toMatch(ENDING_WORDS);
  });
});

describe("the night is read from the rows the show already writes", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;

  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    setSeasonFormatForTests(null);
  });

  const ceremonyRow = (heldOn: string, held: { held_at: string; vote: string; lead: string } | null) =>
    t.db.query(
      `insert into ceremonies (season_id, held_on, week, lead_id, choices, held_at, eliminated_by_vote, eliminated_by_lead, remaining)
       values ('2026-11', $1, 2, 'house-teo', '[{"id":"house-nell","label":"Nell"},{"id":"house-sable","label":"Sable"},{"id":"house-dex","label":"Dex"}]'::jsonb, $2, $3, $4, $5::jsonb)`,
      [heldOn, held?.held_at ?? null, held?.vote ?? null, held?.lead ?? null, JSON.stringify(held ? ["house-dex"] : [])],
    );

  it("finds a ceremony whose vote is open, with its ballot, at the hour it is held", async () => {
    await ceremonyRow("2026-11-15", null);
    const night = await townNight(t.db, new Date("2026-11-13T12:00:00Z"), {});
    expect(night).toEqual({ kind: "ceremony", show: "botchelor", at: ceremonyRunsAt("2026-11-15", {}).toISOString(), slug: "the-heights", place: HOUSE_SPOT, vote_href: "/watch#vote-now", result: null });
  });

  it("knows a ceremony with no row yet from the calendar (the finale has no vote), with no ballot", async () => {
    setSeasonFormatForTests("botchelor");
    const finale = await townNight(t.db, new Date("2026-12-27T21:00:00Z"), {});
    expect(finale).toEqual({ kind: "ceremony", show: "botchelor", at: ceremonyRunsAt("2026-12-27", {}).toISOString(), slug: "the-heights", place: HOUSE_SPOT, vote_href: null, result: null });
    expect(nightState(finale, new Date("2026-12-27T21:00:00Z"))).toBe("gathering");
    // Further off than the vote's three days, or a month without a lead: nothing.
    expect(await townNight(t.db, new Date("2026-12-22T12:00:00Z"), {})).toBeNull();
    setSeasonFormatForTests(null);
    expect(await townNight(t.db, new Date("2026-12-27T21:00:00Z"), {})).toBeNull();
  });

  it("knows the morning after who went home, and no ballot", async () => {
    await ceremonyRow("2026-11-15", { held_at: "2026-11-15T23:21:00Z", vote: "house-nell", lead: "house-sable" });
    const night = await townNight(t.db, new Date(ceremonyRunsAt("2026-11-15", {}).getTime() + 2 * HOUR), {});
    expect(night).toMatchObject({ kind: "ceremony", vote_href: null });
    expect(night!.result && "went_home" in night!.result ? [...night!.result.went_home].sort() : null).toEqual(["Nell", "Sable"]);
  });

  it("is no night at all with nothing near, or when a read fails", async () => {
    expect(await townNight(t.db, NOW, {})).toBeNull();
    vi.spyOn(t.db, "query").mockRejectedValue(new Error("down"));
    expect(await townNight(t.db, NOW, {})).toBeNull();
  });
});

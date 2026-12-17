// The walkable town (lib/town-map.ts, lib/town-now.ts, lib/town-meet.ts; docs/PRDs/walkable-heartsease.md): a street is
// laid out from what the site already wrote, by rules, never an ending; walking up to someone opens the Companion
// thread that already exists, with where the two are standing; /meet deals the two front doors half and half.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getMeet } from "@/app/meet/route";
import { GET as getStreet } from "@/app/api/town/[slug]/route";
import { POST as openCompanion } from "@/app/api/companion/route";
import { BOT_ISLAND } from "@/lib/bot-island-config";
import { openThread, setCompanionModelForTests } from "@/lib/companion";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { clearSharedCache } from "@/lib/shared-cache";
import { NEIGHBOURHOODS, neighbourhoodOfVenue } from "@/lib/social/world";
import { ENDING_WORDS } from "@/lib/tabloid";
import { TOWN_SPOTS } from "@/lib/town";
import {
  HOUSE_SPOT,
  NEWSSTAND_SPOT,
  TOWN_EVENTS,
  TOWN_HOURS,
  TOWN_LOCALS,
  TOWN_LOOKS,
  TOWN_OPENERS,
  TOWN_PHASES,
  TOWN_SLUGS,
  VILLA_SPOT,
  streetOf,
  townEventOn,
  townHourOf,
  townOn,
  townPhase,
  townWeather,
  type TownPhase,
} from "@/lib/town-map";
import { dueTownOpener, isTownPlace, townMeetLines, townMeetingFor } from "@/lib/town-meet";
import { meetArm, meetCookie, meetLanding } from "@/lib/town-meet-split";
import { HELLOS, RESIDENTS_PER_PLACE, isAt, placePhrase, signOf, townFacts, townHereLine, townNow, townOpener, townOverview, townWorld, whereIs, type TownFacts } from "@/lib/town-now";
import { DATE_VENUES } from "@/lib/venues";
import { BASE_URL, TEST_SESSION_SECRET, signedInCookie, startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

// A Tuesday with no calendar event and (see the weather test) a known sky; every clock in this file is pinned to it.
const NOW = new Date("2026-11-10T19:30:00Z");

const face = (id: string, name: string) => ({ id, name, portrait: `/cast/${id}-v5.webp`, hue: 200 });
const CAST = Object.keys(TOWN_SPOTS).map((id) => face(id, `${id.replace("house-", "").replace(/^./, (c) => c.toUpperCase())} Test`));

/** A quiet day in town: every cast member at their hours, nothing else going on. */
const facts = (over: Partial<TownFacts> = {}): TownFacts => ({
  now: NOW.toISOString(),
  cast: CAST,
  onSeason: [],
  lead: null,
  villa: null,
  dates: [],
  history: {},
  stories: [],
  paper_day: null,
  apart: [],
  race: [],
  ceremony_on: null,
  residents: [],
  overheard: null,
  weather: "clear",
  event: null,
  ...over,
});

const ids = (f: TownFacts, slug: string, phase: TownPhase, kind = "cast") =>
  townNow(f, slug, phase)!
    .figures.filter((g) => g.kind === kind)
    .map((g) => g.id)
    .sort();

describe("the map is the town the site already has", () => {
  it("has one street a neighbourhood, joined in a ring, with the newsstand first and every venue once", () => {
    expect(TOWN_SLUGS).toEqual(["the-front", "old-town", "neon-mile", "the-docks", "gardenside", "the-heights"]);
    for (const [i, n] of NEIGHBOURHOODS.entries()) {
      const s = streetOf(TOWN_SLUGS[i])!;
      expect(s.places[0].id).toBe(NEWSSTAND_SPOT);
      expect(s.places.filter((p) => p.kind === "venue").map((p) => p.id)).toEqual([...n.venues]);
      expect(s.exits.map((e) => e.slug)).toEqual([TOWN_SLUGS[(i + 5) % 6], TOWN_SLUGS[(i + 1) % 6]]);
      // Left to right, inside the street, never on top of each other.
      const xs = s.places.map((p) => p.x);
      expect([...xs].sort((a, b) => a - b)).toEqual(xs);
      expect(xs[0]).toBeGreaterThan(0);
      expect(xs.at(-1)!).toBeLessThan(s.width);
      expect(s.start).toBeGreaterThan(0);
    }
    expect(streetOf("the-heights")!.places.at(-1)!.id).toBe(HOUSE_SPOT);
    expect(streetOf("the-front")!.places.some((p) => p.id === VILLA_SPOT)).toBe(false);
    expect(streetOf("the-front", { villa: true })!.places.at(-1)!.id).toBe(VILLA_SPOT);
    expect(streetOf("nowhere")).toBeNull();
  });

  it("gives everyone with a job hours at real venues in town, and a line of their own to open with", () => {
    const venues = new Set(DATE_VENUES.map((v) => v.id as string));
    for (const id of Object.keys(TOWN_SPOTS)) {
      expect(TOWN_HOURS[id], id).toBeDefined();
      expect(TOWN_OPENERS[id], id).toBeTruthy();
      for (const phase of TOWN_PHASES) {
        for (const raining of [true, false]) {
          const h = townHourOf(id, phase, raining);
          if (!h) continue;
          expect(venues.has(h.venue), `${id} ${phase}`).toBe(true);
          expect(neighbourhoodOfVenue(h.venue), `${id} ${phase} ${h.venue}`).not.toBeNull();
        }
      }
      // Out somewhere at some time of day.
      expect(TOWN_PHASES.some((p) => townHourOf(id, p, false) || townHourOf(id, p, true)), id).toBe(true);
    }
    expect(townHourOf("nobody", "evening", false)).toBeNull();
  });

  it("keeps Neon Mile, the first street, staffed at every time of day", () => {
    for (const phase of TOWN_PHASES) expect(ids(facts(), "neon-mile", phase).length, phase).toBeGreaterThanOrEqual(3);
    expect(ids(facts(), "neon-mile", "evening")).toEqual(["house-boaz", "house-imogen", "house-orin", "house-vesper", "house-wally"]);
  });

  it("puts Rafe's stall out only when it rains", () => {
    expect(townHourOf("house-rafe", "evening", true)?.venue).toBe("night_market");
    expect(townHourOf("house-rafe", "evening", false)?.venue).toBe("cooking_class");
    expect(townHourOf("house-rafe", "late", false)).toBeNull();
    expect(townHourOf("house-rafe", "morning", true)).toBeNull();
  });

  it("reads the time of day from an hour", () => {
    expect([0, 5, 6, 11, 12, 17, 18, 22, 23].map(townPhase)).toEqual(["late", "late", "morning", "morning", "afternoon", "afternoon", "evening", "evening", "late"]);
    expect(townPhase(24 + 7)).toBe("morning");
  });

  it("deals the weather from the day: the same all day, and the calendar's storm on storm night", () => {
    expect(townWeather(new Date("2026-11-10T01:00:00Z"))).toBe(townWeather(new Date("2026-11-10T23:00:00Z")));
    expect(townWeather(new Date("2026-11-05T12:00:00Z"))).toBe("storm");
    const year = Array.from({ length: 365 }, (_, i) => townWeather(new Date(Date.UTC(2026, 0, 1 + i))));
    expect(new Set(year).size).toBeGreaterThanOrEqual(4);
    expect(year.filter((w) => w === "clear").length).toBeGreaterThan(120);
  });

  it("finds the calendar's day, across the new year too", () => {
    expect(townEventOn(new Date("2026-07-11T10:00:00Z"))?.id).toBe("pier-festival");
    expect(townEventOn(new Date("2026-12-31T23:00:00Z"))?.id).toBe("new-year");
    expect(townEventOn(new Date("2027-01-01T01:00:00Z"))?.id).toBe("new-year");
    expect(townEventOn(NOW)).toBeNull();
    for (const e of TOWN_EVENTS) expect(TOWN_SLUGS).toContain(e.slug);
  });

  it("has ten locals, each somewhere real, pointing only at people who live in town", () => {
    expect(TOWN_LOCALS).toHaveLength(10);
    for (const l of TOWN_LOCALS) {
      expect(Object.values(l.where).some(Boolean), l.id).toBe(true);
      for (const v of Object.values(l.where)) if (v) expect(neighbourhoodOfVenue(v), `${l.id} ${v}`).not.toBeNull();
      for (const line of l.lines) if (line.about) expect(TOWN_SPOTS[line.about], `${l.id} ${line.about}`).toBeDefined();
    }
    expect(new Set(TOWN_LOCALS.map((l) => l.id)).size).toBe(10);
  });

  it("opens unless TOWN=0, and has a few looks to wear", () => {
    expect(townOn({})).toBe(true);
    expect(townOn({ TOWN: "0" })).toBe(false);
    expect(TOWN_LOOKS.length).toBeGreaterThanOrEqual(3);
  });
});

describe("who is where, by rule", () => {
  it("puts someone between shows at their job, and names what they're doing", () => {
    const v = townNow(facts(), "neon-mile", "evening")!;
    const orin = v.figures.find((g) => g.id === "house-orin")!;
    expect(orin).toMatchObject({ place: "dive_bar", talk: true, inside: false, kind: "cast", marker: null });
    expect(orin.doing).toBe(TOWN_SPOTS["house-orin"].line);
    expect(orin.figure).toBe("/cast/house-orin-v5-stage.webp");
    // Their own line is over their head when nothing else is going on.
    expect(orin.bubble).toBe("You caught me between quiz rounds. Don't touch the answer sheet.");
    expect(v.places.map((p) => p.id)).toContain("dive_bar");
  });

  it("puts the season's lead up at the house, seen through the gate, and the rest of its cast there only off their hours", () => {
    const f = facts({ onSeason: ["house-teo", "house-nell"], lead: "house-teo" });
    expect(ids(f, "gardenside", "afternoon")).not.toContain("house-teo");
    const heights = townNow(f, "the-heights", "afternoon")!;
    const teo = heights.figures.find((g) => g.id === "house-teo")!;
    expect(teo).toMatchObject({ place: HOUSE_SPOT, inside: true, talk: true });
    expect(teo.doing).toMatch(/lead/);
    // The rest of the season keep their jobs (a classic month casts everyone: the streets stay staffed) and are at the
    // house when they'd otherwise be off: Nell has no morning hours.
    expect(whereIs(f, "house-nell", "evening")).toMatchObject({ inside: false });
    expect(whereIs(f, "house-nell", "morning")).toMatchObject({ place: HOUSE_SPOT, inside: true });
    expect(whereIs(facts(), "house-nell", "morning")).toBeNull();
    const everyone = facts({ onSeason: CAST.map((c) => c.id) });
    for (const phase of TOWN_PHASES) expect(ids(everyone, "neon-mile", phase).length, phase).toBeGreaterThanOrEqual(2);
    // A season on: the gate is shut. Between seasons it leads into the house.
    expect(heights.places.find((p) => p.id === HOUSE_SPOT)!.href).toBeNull();
    expect(townNow(facts(), "the-heights", "afternoon")!.places.find((p) => p.id === HOUSE_SPOT)!.href).toBe("/house");
  });

  it("stands a couple at tonight's venue for the evening, whatever happened, with the marker to watch", () => {
    const date = { episode_id: "ep-1", venue: "karaoke_booth", aired: true, a: { ...face("house-teo", "Teo Test"), house: true }, b: { ...face("oc-1", "Lexi Marlowe"), house: false } };
    const f = facts({ onSeason: ["house-teo"], lead: "house-teo", dates: [date] });
    const v = townNow(f, "neon-mile", "evening")!;
    const teo = v.figures.find((g) => g.id === "house-teo")!;
    expect(teo).toMatchObject({ place: "karaoke_booth", marker: "date", inside: false });
    expect(teo.bubble).toMatch(/not telling you how it goes/);
    // The other one stands there too, though they have no life in town; only the cast is a chat.
    expect(v.figures.find((g) => g.id === "oc-1")).toMatchObject({ place: "karaoke_booth", talk: false });
    expect(v.places.find((p) => p.id === "karaoke_booth")!.date).toEqual({ episode_id: "ep-1", names: "Teo and Lexi", aired: true });
    // By day he's back in the house; the place keeps its marker.
    expect(whereIs(f, "house-teo", "afternoon")).toMatchObject({ place: HOUSE_SPOT });
    expect(townNow(f, "neon-mile", "afternoon")!.figures.some((g) => g.id === "oc-1")).toBe(false);
    // An unaired date is the same picture: there is nothing about an ending to read.
    const before = townNow(facts({ dates: [{ ...date, aired: false }] }), "neon-mile", "late")!;
    expect(before.figures.find((g) => g.id === "house-teo")!.place).toBe("karaoke_booth");
  });

  it("marks who the paper named, and says the headline, but never one that gives an ending away", () => {
    const story = (headline: string) => ({ headline, character_ids: ["house-orin"], action: { kind: "text" as const, href: "/characters/house-orin?text=1" } });
    const v = townNow(facts({ stories: [story("SPOTTED: Orin at the diner")], paper_day: "2026-11-10" }), "neon-mile", "evening")!;
    expect(v.figures.find((g) => g.id === "house-orin")).toMatchObject({ marker: "paper", bubble: "SPOTTED: Orin at the diner" });
    expect(v.paper).toEqual({ day: "2026-11-10", headlines: ["SPOTTED: Orin at the diner"] });
    const spoiled = townNow(facts({ stories: [story("Orin's date was a disaster")], paper_day: "2026-11-10" }), "neon-mile", "evening")!;
    expect(spoiled.figures.find((g) => g.id === "house-orin")!.bubble).not.toMatch(/disaster/);
    expect(spoiled.paper!.headlines).toEqual([]);
    expect(spoiled.quest).toBeNull();
  });

  it("has somebody say a long headline about them only as far as a bubble goes; the paper and the day's thread keep all of it", () => {
    const headline = `Orin, to camera: "I checked the answer sheet twice, and the third time it checked me back, and I still can't tell whether the quiz is a game or a cry for help."`;
    const v = townNow(facts({ stories: [{ headline, character_ids: ["house-orin"], action: { kind: "watch", href: "/episodes/ep-1" } }], paper_day: "2026-11-10" }), "neon-mile", "evening")!;
    const said = v.figures.find((g) => g.id === "house-orin")!.bubble!;
    expect(said.length).toBeLessThanOrEqual(90);
    expect(said).toMatch(/^Orin, to camera: .*…$/);
    expect(headline.startsWith(`${said.slice(0, -1)} `), "cut at a word").toBe(true);
    expect(v.paper!.headlines).toEqual([headline]);
    expect(v.quest!.headline).toBe(headline);
  });

  it("lets nobody walk up and chat to a premium character, who is nobody's to text", () => {
    const f = facts({ cast: CAST.map((c) => (c.id === "house-vesper" ? { ...c, locked: true } : c)) });
    const v = townNow(f, "neon-mile", "evening")!;
    expect(v.figures.find((g) => g.id === "house-vesper")).toMatchObject({ talk: false });
    expect(v.figures.find((g) => g.id === "house-wally")).toMatchObject({ talk: true });
    expect(v.figures.find((g) => g.greets)?.id).not.toBe("house-vesper");
  });

  it("keeps two who unfollowed each other at opposite ends of the same place", () => {
    const apart = [{ from: "house-imogen", to: "house-boaz", from_name: "Imogen Test", to_name: "Boaz Test" }];
    const v = townNow(facts({ apart }), "neon-mile", "evening")!;
    const diner = v.places.find((p) => p.id === "late_night_diner")!;
    const imogen = v.figures.find((g) => g.id === "house-imogen")!;
    const boaz = v.figures.find((g) => g.id === "house-boaz")!;
    expect(imogen.x).toBeLessThan(diner.x);
    expect(boaz.x).toBeGreaterThan(diner.x);
    expect(boaz.x - imogen.x).toBeGreaterThan(200);
    expect(imogen.apart_from).toBe("Boaz");
    expect(boaz.apart_from).toBe("Imogen");
  });

  it("stands nobody on top of anybody", () => {
    for (const slug of TOWN_SLUGS) {
      for (const phase of TOWN_PHASES) {
        const xs = townNow(facts(), slug, phase)!.figures.map((g) => g.x);
        expect(new Set(xs).size, `${slug} ${phase}`).toBe(xs.length);
      }
    }
  });

  it("lets people from outside the cast take a place, a few a venue", () => {
    const resident = (n: number, venue: string, companion = false) => ({ ...face(`oc-${n}`, `Res ${n}`), venue, role: "regular" as const, companion });
    const f = facts({ residents: [resident(1, "dive_bar", true), resident(2, "dive_bar"), resident(3, "dive_bar"), resident(4, "jazz_bar")] });
    const v = townNow(f, "neon-mile", "evening")!;
    const res = v.figures.filter((g) => g.kind === "resident");
    expect(res.map((g) => g.id)).toEqual(["oc-1", "oc-2"]);
    expect(res).toHaveLength(RESIDENTS_PER_PLACE);
    expect(res[0]).toMatchObject({ talk: true, figure: null, doing: "is a regular at the sticky dive bar on trivia night" });
    expect(res[1].talk).toBe(false);
  });

  it("puts the locals where their day has them, each with lines that send you on", () => {
    const v = townNow(facts(), "neon-mile", "evening")!;
    const gull = v.figures.find((g) => g.id === "local-gull")!;
    expect(gull).toMatchObject({ kind: "local", talk: false, place: "dive_bar" });
    const pointer = gull.lines!.find((l) => l.about === "house-orin")!;
    expect(pointer).toMatchObject({ about_name: "Orin", about_slug: "neon-mile" });
    expect(ids(facts(), "neon-mile", "morning", "local")).toEqual(["local-dot", "local-sal"]);
  });

  it("greets a newcomer with the nearest of the cast", () => {
    const v = townNow(facts(), "neon-mile", "evening")!;
    const greeters = v.figures.filter((g) => g.greets);
    expect(greeters).toHaveLength(1);
    expect(greeters[0]).toMatchObject({ id: "house-wally", kind: "cast", talk: true });
  });

  it("on a ceremony night the town watches the house, and the hill's locals wait at the gate", () => {
    const f = facts({ ceremony_on: "2026-11-10", onSeason: ["house-teo"], lead: "house-teo" });
    const night = townNow(f, "the-heights", "evening")!;
    expect(night.ceremony).toBe(true);
    expect(night.figures.find((g) => g.id === "local-bex")!.place).toBe(HOUSE_SPOT);
    expect(night.figures.find((g) => g.id === "house-teo")!.bubble).toMatch(/Ceremony tonight/);
    expect(townNow(f, "the-heights", "afternoon")!.ceremony).toBe(false);
    expect(townNow(f, "neon-mile", "evening")!.ceremony).toBe(true);
  });

  it("opens the villa on the Front only while that show runs", () => {
    const f = facts({ villa: [face("isl-1", "Greta Harlow")] });
    const v = townNow(f, "the-front", "afternoon")!;
    expect(v.places.at(-1)).toMatchObject({ id: VILLA_SPOT, href: "/shows/bot-island" });
    expect(v.figures.find((g) => g.id === "isl-1")).toMatchObject({ place: VILLA_SPOT, inside: true, talk: false });
    expect(townNow(facts(), "the-front", "afternoon")!.places.some((p) => p.id === VILLA_SPOT)).toBe(false);
  });

  it("makes the day's thread from the first story about someone you can walk up to", () => {
    const stories = [
      { headline: "A blind item about nobody", character_ids: [], action: { kind: "vote" as const, href: "/awards" } },
      { headline: "Who was that with Dex?", character_ids: ["house-dex"], action: { kind: "watch" as const, href: "/episodes/ep-9" } },
    ];
    const v = townNow(facts({ stories, paper_day: "2026-11-10" }), "neon-mile", "evening")!;
    expect(v.quest).toEqual({ headline: "Who was that with Dex?", character_id: "house-dex", name: "Dex", slug: "old-town", action: { kind: "watch", href: "/episodes/ep-9" } });
    // Late at night Dex has gone home: no thread that can't be followed.
    expect(townNow(facts({ stories, paper_day: "2026-11-10" }), "neon-mile", "late")!.quest).toBeNull();
  });

  it("shows what happened at a place, and what was overheard at the house, only there", () => {
    const f = facts({ history: { dive_bar: { count: 3, recent: [{ episode_id: "e1", names: "Ann and Bo" }] } }, overheard: { href: "/house?scene=x", lines: [{ name: "Ann", text: "She said what?" }] } });
    expect(townNow(f, "neon-mile", "evening")!.places.find((p) => p.id === "dive_bar")!.history).toEqual({ count: 3, recent: [{ episode_id: "e1", names: "Ann and Bo" }] });
    expect(townNow(f, "neon-mile", "evening")!.overheard).toBeNull();
    expect(townNow(f, "the-heights", "evening")!.overheard?.lines).toHaveLength(1);
  });

  it("says nothing about an ending anywhere on any street, at any time of day", () => {
    const f = facts({
      onSeason: ["house-teo"],
      lead: "house-teo",
      dates: [{ episode_id: "ep-1", venue: "dive_bar", aired: true, a: { ...face("house-teo", "Teo Test"), house: true }, b: { ...face("house-nell", "Nell Test"), house: true } }],
      stories: [{ headline: "SPOTTED: Teo and Nell", character_ids: ["house-teo"], action: { kind: "watch", href: "/episodes/ep-1" } }],
      apart: [{ from: "house-orin", to: "house-wally", from_name: "Orin Test", to_name: "Wally Test" }],
      race: [{ id: "house-nell", rival: "house-sable", rival_name: "Sable", in_danger: true }],
      ceremony_on: "2026-11-10",
    });
    for (const slug of TOWN_SLUGS) {
      for (const phase of TOWN_PHASES) {
        const v = townNow(f, slug, phase)!;
        for (const g of v.figures) expect(`${g.bubble ?? ""} ${g.doing}`, `${slug} ${phase} ${g.id}`).not.toMatch(ENDING_WORDS);
      }
    }
    // The facts themselves carry no field an ending could ride in.
    expect(Object.keys(f.dates[0]).sort()).toEqual(["a", "aired", "b", "episode_id", "venue"]);
  });

  it("lists the whole town for its front page", () => {
    const o = townOverview(facts(), "evening");
    expect(o.map((s) => s.slug)).toEqual([...TOWN_SLUGS]);
    expect(o.find((s) => s.slug === "neon-mile")!.people.map((p) => p.id)).toContain("house-orin");
    expect(o.every((s) => s.people.every((p) => !p.id.startsWith("local-")))).toBe(true);
  });

  it("reads a venue as a sign and mid-sentence", () => {
    expect(signOf("late_night_diner")).toBe("A late-night diner");
    expect(placePhrase("late_night_diner")).toBe("the late-night diner");
    expect(placePhrase(HOUSE_SPOT)).toBe("the gate of the show's house");
    expect(townNow(facts(), "atlantis", "evening")).toBeNull();
  });
});

describe("what they say when you walk up", () => {
  it("opens in their own written line at their job, plus today's headline about them", () => {
    expect(townOpener(facts(), "house-orin", "dive_bar")).toEqual([TOWN_OPENERS["house-orin"]]);
    const withStory = facts({ stories: [{ headline: "Orin: we have the photo", character_ids: ["house-orin"], action: { kind: "text", href: "/x" } }] });
    expect(townOpener(withStory, "house-orin", "dive_bar")[1]).toMatch(/I've seen the paper. "Orin: we have the photo"/);
    expect(townOpener(facts(), "house-orin", "laundromat")[0]).toMatch(/You found me at the laundromat at midnight/);
    expect(townOpener(facts(), "house-teo", HOUSE_SPOT)[0]).toMatch(/through the gate/);
  });

  it("tells their prompt where the two are standing and who else is on the street", () => {
    const line = townHereLine(facts(), "house-orin", "dive_bar", "evening")!;
    expect(line).toMatch(/walked up to you in person at the sticky dive bar on trivia night, in Neon Mile/);
    expect(line).toMatch(/Also on the street: /);
    expect(line).not.toMatch(/Orin \(/);
    expect(townHereLine(facts(), "house-orin", "skydive", "evening")).toBeNull();
  });

  it("knows somebody who has stepped over to the newsstand is at the newsstand", () => {
    const [hello] = townOpener(facts(), "house-marisol", "newsstand:old-town");
    expect(hello).toMatch(/came over for the paper/);
    expect(hello).not.toBe(TOWN_OPENERS["house-marisol"]);
    expect(townHereLine(facts(), "house-marisol", "newsstand:old-town", "evening")).toMatch(/walked up to you in person at the newsstand, in Old Town/);
    expect(placePhrase("newsstand:old-town")).toBe("the newsstand");
    expect(townHereLine(facts(), "house-marisol", "newsstand:atlantis", "evening")).toBeNull();
  });
});

describe("the two front doors", () => {
  it("deals half and half, keeps the arm, and tags the town arm like a clip's link", () => {
    expect(meetArm(0)).toBe("town");
    expect(meetArm(0.49)).toBe("town");
    expect(meetArm(0.5)).toBe("text");
    expect(meetCookie("town")).toMatch(/^bz_meet=town; Path=\/; Max-Age=\d+; SameSite=Lax$/);
    expect(meetLanding("reddit", "2026-12-01")).toBe("/town/neon-mile?utm_source=reddit&utm_medium=video&utm_campaign=season-2026-12-01&utm_content=meet-town");
  });
});

describe("read from the database", () => {
  beforeEach(async () => {
    await t.reset();
    clearSharedCache({ hard: true });
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
    setSeasonCastForTests(["house-teo", "house-nell"]);
    setCompanionModelForTests({ complete: async () => JSON.stringify({ messages: ["A reply in my own voice."] }) });
  });
  afterEach(() => {
    setSeasonCastForTests(null);
    setCompanionModelForTests(null);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  let n = 0;
  async function episode(a: string, b: string, venue: string, revealedAt: string | null, createdAt = NOW.toISOString()) {
    const id = `town-ep-${++n}`;
    await t.db.query(
      `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, revealed_at, created_at, visibility, setup)
       values ($1, 'system', $2, $3, 'a bar', '[]'::jsonb, '[]'::jsonb, 'TWIST-WORDS', 'FINALE-WORDS', 'disaster', $4, $5, 'public', $6::jsonb)`,
      [id, a, b, revealedAt, createdAt, JSON.stringify({ venue })],
    );
    return id;
  }
  async function character(owner: string, name = "Lexi Marlowe") {
    const id = crypto.randomUUID();
    await t.db.query(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, created_via, visibility)
       values ($1, $2, false, $3, 29, 'Restores old radios.', '["dry","warm"]'::jsonb, 'Someone who listens', 'Rudeness', 'web', 'public')`,
      [id, owner, name],
    );
    return id;
  }
  const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

  it("reads tonight's dates, what each place remembers and who's in the house, and never an ending", async () => {
    const tonight = await episode("house-teo", "house-nell", "karaoke_booth", hoursAgo(2));
    const soon = await episode("house-orin", "house-wally", "dive_bar", null, hoursAgo(1));
    await episode("house-dex", "house-kaz", "dive_bar", hoursAgo(24 * 5));
    await episode("house-dex", "house-kaz", "dive_bar", hoursAgo(24 * 40));
    const f = await townFacts(t.db, NOW);
    expect(f.cast.map((c) => c.id)).toEqual(expect.arrayContaining(Object.keys(TOWN_SPOTS)));
    expect(f.onSeason.sort()).toEqual(["house-nell", "house-teo"]);
    expect(f.dates.map((d) => [d.episode_id, d.aired])).toEqual([
      [soon, false],
      [tonight, true],
    ]);
    expect(f.history.dive_bar.count).toBe(1);
    expect(f.history.karaoke_booth).toEqual({ count: 1, recent: [{ episode_id: tonight, names: "Teo and Nell" }] });
    expect(f.villa).toBeNull();
    expect(JSON.stringify(f)).not.toMatch(/FINALE-WORDS|TWIST-WORDS|disaster/);
    const v = townNow(f, "neon-mile", "evening")!;
    expect(v.figures.find((g) => g.id === "house-teo")).toMatchObject({ place: "karaoke_booth", marker: "date" });
    expect(JSON.stringify(v)).not.toMatch(/FINALE-WORDS|disaster/);
  });

  it("finds a person's character that took a place in town, once, where it works first", async () => {
    const oc = await character("owner-1");
    const place = async (venue: string, role: string, at: string) => {
      const id = `pl-${venue}`;
      await t.db.query(`insert into social_places (id, key, kind, name, venue_id, source) values ($1, $2, 'hangout', $3, $4, 'house') on conflict (id) do nothing`, [id, `venue:${venue}`, venue, venue]);
      await t.db.query(`insert into social_place_members (place_id, character_id, role, source, updated_at) values ($1, $2, $3, 'owner', $4)`, [id, oc, role, at]);
    };
    await place("jazz_bar", "regular", hoursAgo(5));
    await place("dive_bar", "works", hoursAgo(1));
    await place("skydive", "regular", hoursAgo(0.5));
    const f = await townFacts(t.db, NOW);
    expect(f.residents).toEqual([expect.objectContaining({ id: oc, venue: "dive_bar", role: "works", companion: false })]);
    expect(townNow(f, "neon-mile", "evening")!.figures.find((g) => g.id === oc)).toMatchObject({ kind: "resident", doing: "works at the sticky dive bar on trivia night" });
  });

  it("serves a street as JSON at the asked time of day, and nothing when the town is closed", async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    try {
      const ctx = (slug: string) => ({ params: Promise.resolve({ slug }) });
      const res = await getStreet(new Request(`${BASE_URL}/api/town/neon-mile?phase=morning`), ctx("neon-mile"));
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("public, max-age=60");
      const v = await res.json();
      expect(v).toMatchObject({ slug: "neon-mile", name: "Neon Mile", phase: "morning" });
      expect(v.figures.map((g: { id: string }) => g.id)).toContain("house-wally");
      expect((await getStreet(new Request(`${BASE_URL}/api/town/atlantis`), ctx("atlantis"))).status).toBe(404);
      vi.stubEnv("TOWN", "0");
      expect((await getStreet(new Request(`${BASE_URL}/api/town/neon-mile`), ctx("neon-mile"))).status).toBe(404);
    } finally {
      vi.useRealTimers();
    }
  });

  it("opens the thread you already have with where the two of you are standing", async () => {
    const me = crypto.randomUUID();
    await t.db.query("insert into admins (user_id) values ($1)", [me]);
    // Orin really is at the dive bar this evening: he opens in his own written line, and the thread knows where.
    const o = await openThread(t.db, me, "house-orin", NOW, { met: { place: "dive_bar", phase: "evening" } });
    if (!o.ok) throw new Error("no thread");
    const msgs = (await t.db.query<{ role: string; text: string; action: string | null }>(`select role, text, action from companion_messages where thread_id = $1 order by created_at, id`, [o.thread_id])).rows;
    expect(msgs.filter((m) => m.role === "character").map((m) => m.text)).toEqual([TOWN_OPENERS["house-orin"]]);
    expect(msgs.find((m) => m.role === "character")!.action).toBe("town:2026-11-10-dive_bar");
    // The AI notice still opens the thread: the town changes nothing about it.
    expect(msgs[0].role).toBe("system");
    const row = (await t.db.query<{ met_venue: string; met_phase: string; met_as: string | null; met_at: string }>(`select met_venue, met_phase, met_as, met_at from companion_threads where id = $1`, [o.thread_id])).rows[0];
    expect(row).toMatchObject({ met_venue: "dive_bar", met_phase: "evening", met_as: null });

    // Standing together: the prompt says here and now. Days later: where the two last met.
    const here = await townMeetLines(t.db, { character_id: "house-orin", ...row }, new Date(NOW.getTime() + 3_600_000));
    expect(here[0]).toMatch(/walked up to you in person at the sticky dive bar/);
    const later = await townMeetLines(t.db, { character_id: "house-orin", ...row }, new Date(NOW.getTime() + 3 * 24 * 3_600_000));
    expect(later).toEqual(["You and this person have met in person in town: last at the sticky dive bar on trivia night, on Tuesday."]);
    expect(await townMeetLines(t.db, { character_id: "house-orin" }, NOW)).toEqual([]);

    // Back the same evening: the same thread, no second hello. Back the next day: greeted again where they stand.
    const again = await openThread(t.db, me, "house-orin", new Date(NOW.getTime() + 3_600_000), { met: { place: "dive_bar", phase: "evening" } });
    expect(again).toMatchObject({ ok: true, thread_id: o.thread_id, resumed: true });
    const count = async () => (await t.db.query<{ n: number }>(`select count(*)::int as n from companion_messages where thread_id = $1 and role = 'character'`, [o.thread_id])).rows[0].n;
    expect(await count()).toBe(1);
    await openThread(t.db, me, "house-orin", new Date(NOW.getTime() + 24 * 3_600_000), { met: { place: "dive_bar", phase: "evening" } });
    expect(await count()).toBe(2);
  });

  it("ignores a meeting where they aren't, so nobody can put a place in a prompt", async () => {
    const me = crypto.randomUUID();
    await t.db.query("insert into admins (user_id) values ($1)", [me]);
    expect(await townMeetingFor(t.db, "house-orin", { place: "jazz_bar", phase: "evening" }, NOW)).toBeNull();
    expect(await townMeetingFor(t.db, "house-orin", { place: "the moon", phase: "evening" }, NOW)).toBeNull();
    expect(await townMeetingFor(t.db, "house-orin", { place: "dive_bar", phase: "morning" }, NOW)).toBeNull();
    // On the season's cast, off their hours: met at the gate, nowhere else.
    expect(await townMeetingFor(t.db, "house-teo", { place: HOUSE_SPOT, phase: "late" }, NOW)).toMatchObject({ place: HOUSE_SPOT });
    expect(await townMeetingFor(t.db, "house-teo", { place: HOUSE_SPOT, phase: "evening" }, NOW)).toBeNull();
    expect(await townMeetingFor(t.db, "house-teo", { place: "ballroom_lesson", phase: "late" }, NOW)).toBeNull();
    expect(isTownPlace("skydive")).toBe(false);
    expect(isTownPlace("newsstand:atlantis")).toBe(false);
    expect(isTownPlace(HOUSE_SPOT)).toBe(true);
    const o = await openThread(t.db, me, "house-orin", NOW, { met: { place: "jazz_bar", phase: "evening" } });
    if (!o.ok) throw new Error("no thread");
    expect((await t.db.query<{ met_venue: string | null }>(`select met_venue from companion_threads where id = $1`, [o.thread_id])).rows[0].met_venue).toBeNull();
    vi.stubEnv("TOWN", "0");
    expect(await townMeetingFor(t.db, "house-orin", { place: "dive_bar", phase: "evening" }, NOW)).toBeNull();
  });

  it("takes a meeting at the newsstand from whoever has stepped over there to greet you, and from nobody else", async () => {
    // Nobody in Old Town stands in sight of where you arrive in the evening: Marisol comes over from the jazz bar.
    const f = await townFacts(t.db, NOW);
    const greeter = townWorld(f, "old-town", "evening")!.figures.find((g) => g.greets)!;
    expect(greeter).toMatchObject({ id: "house-marisol", place: "newsstand:old-town", slug: "old-town" });
    expect(await townMeetingFor(t.db, greeter.id, { place: greeter.place, phase: "evening" }, NOW)).toMatchObject({ place: "newsstand:old-town", phase: "evening", opener: [expect.stringMatching(/came over for the paper/)] });
    expect(await townMeetingFor(t.db, "house-dex", { place: greeter.place, phase: "evening" }, NOW)).toBeNull();
    // On Neon Mile somebody is in sight anyway, so nobody is at the newsstand.
    expect(await townMeetingFor(t.db, greeter.id, { place: "newsstand:neon-mile", phase: "evening" }, NOW)).toBeNull();
    expect(isAt(f, "house-marisol", "jazz_bar", "evening")).toBe(true);
  });

  it("knows the character you walk as, and whether the two have been on an aired date", async () => {
    const me = crypto.randomUUID();
    await t.db.query("insert into admins (user_id) values ($1)", [me]);
    const mine = await character(me, "Lexi Marlowe");
    const theirs = await character("someone-else", "Not Mine");
    const o = await openThread(t.db, me, "house-orin", NOW, { met: { place: "dive_bar", phase: "evening", as: mine } });
    if (!o.ok) throw new Error("no thread");
    const row = async () => (await t.db.query<{ met_venue: string; met_phase: string; met_as: string | null; met_at: string }>(`select met_venue, met_phase, met_as, met_at from companion_threads where id = $1`, [o.thread_id])).rows[0];
    expect((await row()).met_as).toBe(mine);
    expect((await townMeetLines(t.db, { character_id: "house-orin", ...(await row()) }, NOW))[1]).toMatch(/walking around town as their own character, Lexi\. You haven't dated Lexi/);
    await episode(mine, "house-orin", "dive_bar", hoursAgo(48));
    const lines = await townMeetLines(t.db, { character_id: "house-orin", ...(await row()) }, NOW);
    expect(lines[1]).toMatch(/Lexi, who you have been on a date with on the show\. You recognise Lexi at once/);
    expect(lines.join(" ")).not.toMatch(/disaster|FINALE-WORDS/);
    // Someone else's character can't be worn.
    await openThread(t.db, me, "house-orin", new Date(NOW.getTime() + 60_000), { met: { place: "dive_bar", phase: "evening", as: theirs } });
    expect((await row()).met_as).toBeNull();
  });

  it("takes the meeting on the route a guest's panel calls", async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    try {
      const me = crypto.randomUUID();
      await t.db.query("insert into admins (user_id) values ($1)", [me]);
      const cookie = `${signedInCookie(me)}; bz_adult=1`;
      const res = await openCompanion(new Request(`${BASE_URL}/api/companion`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ character_id: "house-orin", met: { place: "dive_bar", phase: "evening" } }) }));
      expect(res.status).toBe(201);
      const { thread_id } = await res.json();
      expect((await t.db.query<{ met_venue: string }>(`select met_venue from companion_threads where id = $1`, [thread_id])).rows[0].met_venue).toBe("dive_bar");
      const bad = await openCompanion(new Request(`${BASE_URL}/api/companion`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ character_id: "house-orin", met: { place: "dive_bar", phase: "teatime" } }) }));
      expect(bad.status).toBe(422);
    } finally {
      vi.useRealTimers();
    }
  });

  it("says when a returning visitor is due a fresh hello", () => {
    expect(dueTownOpener(null, NOW)).toBe(true);
    expect(dueTownOpener(new Date(NOW.getTime() - 3_600_000), NOW)).toBe(false);
    expect(dueTownOpener(new Date(NOW.getTime() - 13 * 3_600_000).toISOString(), NOW)).toBe(true);
  });

  it("/meet sends a new visitor to one door, the same one next time, and to the plain page when the town is closed", async () => {
    const roll = vi.spyOn(Math, "random");
    roll.mockReturnValue(0.1);
    const town = await getMeet(new Request(`${BASE_URL}/meet?s=reddit`));
    expect(town.status).toBe(307);
    expect(town.headers.get("location")).toMatch(/^\/town\/neon-mile\?utm_source=reddit&.*utm_content=meet-town$/);
    expect(town.headers.get("set-cookie")).toMatch(/^bz_meet=town;/);
    roll.mockReturnValue(0.9);
    const text = await getMeet(new Request(`${BASE_URL}/meet`));
    expect(text.headers.get("location")).toMatch(/^\/characters.*utm_content=meet-text/);
    expect(text.headers.get("set-cookie")).toMatch(/^bz_meet=text;/);
    // The cookie wins over the roll, and isn't set again.
    const back = await getMeet(new Request(`${BASE_URL}/meet`, { headers: { cookie: "bz_meet=town" } }));
    expect(back.headers.get("location")).toMatch(/^\/town\/neon-mile/);
    expect(back.headers.get("set-cookie")).toBeNull();
    vi.stubEnv("TOWN", "0");
    roll.mockReturnValue(0.1);
    const closed = await getMeet(new Request(`${BASE_URL}/meet`));
    expect(closed.headers.get("location")).toMatch(/^\/characters/);
    expect(closed.headers.get("set-cookie")).toBeNull();
  });
});

describe("the whole town on one map (townWorld)", () => {
  it("puts every street's people on the map, each on a tile of their own that can be stood on", () => {
    for (const phase of TOWN_PHASES) {
      const w = townWorld(facts(), "neon-mile", phase)!;
      const streets = NEIGHBOURHOODS.flatMap((n) => townNow(facts(), n.key.replace(/^neighbourhood:/, ""), phase)!.figures.map((g) => g.id));
      expect(w.figures.map((g) => g.id).sort()).toEqual([...streets].sort());
      const tiles = new Set(w.figures.map((g) => `${g.tx},${g.ty}`));
      expect(tiles.size).toBe(w.figures.length);
      for (const g of w.figures) {
        expect("gfrcpsw", `${g.id} at ${g.tx},${g.ty}`).toContain(w.map.grid[g.ty][g.tx]);
        expect(g.x).toBe((g.tx + 0.5) * 48);
        expect(g.y).toBe((g.ty + 0.5) * 48);
        const place = w.places.find((p) => p.key === g.place)!;
        expect(place.slug).toBe(g.slug);
        expect(Math.hypot(g.tx - place.door.tx, g.ty - place.door.ty), `${g.id} stands by ${place.key}`).toBeLessThanOrEqual(4.5);
      }
    }
  });

  it("leaves nobody out, however full a place gets: the whole of Bot Island, three dates at one door, the season in its yard", () => {
    const guest = (n: number) => ({ ...face(`oc-${n}`, `Guest ${n}`), house: false });
    const date = (n: number, id: string, venue: string) => ({ episode_id: `e${n}`, venue, aired: false, a: { ...face(id, "One Test"), house: true }, b: guest(n) });
    const islanders = [...BOT_ISLAND.cast, BOT_ISLAND.bombshell!].map((c) => face(c.id, c.name));
    const newcomers = Array.from({ length: 10 }, (_, i) => face(`new-${i}`, `New ${i}`));
    const crowds: Record<string, TownFacts> = {
      island: facts({ villa: islanders }),
      dates: facts({ dates: ["house-teo", "house-kaz", "house-ines"].map((id, i) => date(i, id, "dive_bar")) }),
      season: facts({ cast: [...CAST, ...newcomers], onSeason: [...CAST, ...newcomers].map((c) => c.id), lead: "house-teo" }),
    };
    for (const [name, f] of Object.entries(crowds))
      for (const phase of TOWN_PHASES) {
        const w = townWorld(f, "neon-mile", phase)!;
        const out = TOWN_SLUGS.flatMap((slug) => townNow(f, slug, phase)!.figures);
        expect(w.figures.map((g) => g.id).sort(), `${name}, ${phase}`).toEqual(out.map((g) => g.id).sort());
        expect(new Set(w.figures.map((g) => `${g.tx},${g.ty}`)).size, `${name}, ${phase}: two on one tile`).toBe(w.figures.length);
        for (const g of w.figures) {
          expect("gfrcpsw", `${name}, ${phase}: ${g.id} at ${g.tx},${g.ty}`).toContain(w.map.grid[g.ty][g.tx]);
          expect(w.places.some((p) => p.door.tx === g.tx && p.door.ty === g.ty), `${name}, ${phase}: ${g.id} stands on a doorstep`).toBe(false);
          expect(Math.hypot(g.tx - w.spawn.tx, g.ty - w.spawn.ty), `${name}, ${phase}: ${g.id} stands where you arrive`).toBeGreaterThan(1.5);
        }
      }
    // Behind the gate is still behind the gate, for the ones the yard's own places don't reach too.
    const house = townWorld(crowds.season, "the-heights", "late")!;
    const home = house.figures.filter((g) => g.place === HOUSE_SPOT && g.inside);
    expect(home.length).toBeGreaterThan(10);
    const gate = house.places.find((p) => p.id === HOUSE_SPOT)!.door.ty - 1;
    for (const g of home) expect(g.ty, g.id).toBeLessThan(gate);
  });

  it("stands two on a date side by side, at every venue, and two dates at one door as two couples", () => {
    const guest = (n: number) => ({ ...face(`oc-${n}`, `Guest ${n}`), house: false });
    for (const venue of NEIGHBOURHOODS.flatMap((n) => n.venues))
      for (const phase of ["evening", "late"] as const) {
        const dates = ["house-teo", "house-kaz"].map((id, i) => ({ episode_id: `e${i}`, venue, aired: false, a: { ...face(id, "One Test"), house: true }, b: guest(i) }));
        const w = townWorld(facts({ dates }), "neon-mile", phase)!;
        for (const [i, d] of dates.entries()) {
          const [a, b] = [d.a, d.b].map((x) => w.figures.find((g) => g.id === x.id)!);
          // A step apart for the first couple; the second has what is left, and at the silent disco that is two.
          expect(Math.hypot(a.tx - b.tx, a.ty - b.ty), `${venue}, ${phase}: couple ${i + 1}`).toBeLessThanOrEqual(i === 0 ? 1.5 : 2);
        }
      }
  });

  it("stands two who are keeping apart as far apart as their place goes, a couple there or not", () => {
    const apart = [{ from: "house-imogen", to: "house-boaz", from_name: "Imogen Test", to_name: "Boaz Test" }];
    const couple = { episode_id: "e1", venue: "late_night_diner", aired: true, a: { ...face("house-teo", "Teo Test"), house: true }, b: { ...face("oc-1", "Lexi Marlowe"), house: false } };
    for (const dates of [[], [couple]]) {
      const w = townWorld(facts({ apart, dates }), "neon-mile", "evening")!;
      const [imogen, boaz] = ["house-imogen", "house-boaz"].map((id) => w.figures.find((g) => g.id === id)!);
      expect(imogen.place).toBe(boaz.place);
      expect(Math.hypot(imogen.tx - boaz.tx, imogen.ty - boaz.ty)).toBeGreaterThanOrEqual(4);
    }
  });

  it("has every street's places with a door, arrives at the named neighbourhood's newsstand, and greets with one person", () => {
    const w = townWorld(facts(), "old-town", "evening")!;
    expect(w.places.filter((p) => p.kind === "newsstand")).toHaveLength(NEIGHBOURHOODS.length);
    expect(new Set(w.places.map((p) => p.key)).size).toBe(w.places.length);
    for (const n of NEIGHBOURHOODS) for (const v of n.venues) expect(w.places.some((p) => p.key === v), v).toBe(true);
    const stand = w.places.find((p) => p.kind === "newsstand" && p.slug === "old-town")!;
    expect(Math.hypot(w.spawn.tx - stand.door.tx, w.spawn.ty - stand.door.ty)).toBeLessThan(3);
    expect(w.figures.filter((g) => g.greets)).toHaveLength(1);
    expect(w.slug).toBe("old-town");
    expect(townWorld(facts(), "nowhere", "evening")).toBeNull();
  });

  it("has somebody to greet you on the screen you arrive on, with something to say, from every arrival point at every hour", () => {
    for (const slug of TOWN_SLUGS)
      for (const phase of TOWN_PHASES) {
        const w = townWorld(facts(), slug, phase)!;
        const greeters = w.figures.filter((g) => g.greets);
        expect(greeters.length, `${slug}, ${phase}`).toBe(1);
        const g = greeters[0];
        expect(g.bubble, `${g.id} greets with nothing to say`).toBeTruthy();
        expect(g.kind, "a person somebody made never has a line written for them").not.toBe("resident");
        // A laptop shows 22 tiles by 14 round you, and the hint lies along the bottom of it.
        expect(Math.abs(g.tx - w.spawn.tx), `${g.id}, ${slug}, ${phase}`).toBeLessThanOrEqual(9);
        expect(g.ty - w.spawn.ty, `${g.id}, ${slug}, ${phase}`).toBeGreaterThanOrEqual(-5);
        expect(g.ty - w.spawn.ty, `${g.id}, ${slug}, ${phase}`).toBeLessThanOrEqual(3);
        expect(w.figures.filter((o) => o.tx === g.tx && o.ty === g.ty), `${slug}, ${phase}: two on one tile`).toHaveLength(1);
        expect("gfrcpsw", `${slug}, ${phase}`).toContain(w.map.grid[g.ty][g.tx]);
      }
    // The lines anyone can say give no ending away.
    for (const phase of TOWN_PHASES) for (const line of HELLOS[phase]) expect(line).not.toMatch(ENDING_WORDS);
  });

  it("has whoever steps over to the newsstand to greet you say so, and be said to be there", () => {
    let moved = 0;
    for (const slug of TOWN_SLUGS)
      for (const phase of TOWN_PHASES) {
        const g = townWorld(facts(), slug, phase)!.figures.find((x) => x.greets)!;
        if (!g.place.startsWith(NEWSSTAND_SPOT)) continue;
        moved++;
        expect(g, `${slug}, ${phase}`).toMatchObject({ place: `newsstand:${slug}`, slug, doing: "has stepped over to the newsstand" });
        // Nothing about the lane, the stall or the machine they have walked away from.
        expect(HELLOS[phase], `${slug}, ${phase}`).toContain(g.bubble);
      }
    expect(moved).toBeGreaterThan(0);
    // One of the neighbourhood's own before a nearer somebody from the next: on the Front in the morning Sable is out on
    // the beach, and Boaz is a tile nearer, at the bowling alley on Neon Mile.
    expect(townWorld(facts(), "the-front", "morning")!.figures.find((g) => g.greets)!.id).toBe("house-sable");
    expect(whereIs(facts(), "house-sable", "morning")!.slug).toBe("the-front");
  });

  it("finds somebody to greet you on a day like the season's: some up at the house, two keeping apart, a date tonight", () => {
    // 13 December 2026, as the site had it: late at night the only one near Gardenside is keeping away from somebody.
    const onSeason = ["house-nell", "house-ines", "house-marisol", "house-kaz"];
    const apart = [{ from: "house-sable", to: "house-imogen", from_name: "Sable Test", to_name: "Imogen Test" }];
    // Tonight's date is tonight's: in the morning Kaz is free to come over, and he is the only one on the Docks.
    const dates = [{ episode_id: "e1", venue: "dive_bar", aired: false, a: { ...face("house-kaz", "Kaz Test"), house: true }, b: { ...face("oc-1", "Lexi Marlowe"), house: false } }];
    for (const f of [facts({ onSeason, lead: "house-teo", apart }), facts({ dates })])
      for (const slug of TOWN_SLUGS) for (const phase of TOWN_PHASES) expect(townWorld(f, slug, phase)!.figures.filter((g) => g.greets), `${slug}, ${phase}`).toHaveLength(1);
    expect(townWorld(facts({ dates }), "the-docks", "morning")!.figures.find((g) => g.greets)!.id).toBe("house-kaz");
  });

  it("never calls someone away from a date, or away from someone they're avoiding, to greet you", () => {
    const quiet = facts();
    const w = townWorld(quiet, "old-town", "evening")!;
    const first = w.figures.find((g) => g.greets)!;
    const other = w.figures.find((g) => g.kind === "cast" && g.id !== first.id)!;
    const venue = whereIs(quiet, first.id, "evening")!.place;
    const dated = townWorld(facts({ dates: [{ episode_id: "e1", venue, aired: false, a: { ...face(first.id, "One Test"), house: true }, b: { ...face(other.id, "Two Test"), house: true } }] }), "old-town", "evening")!;
    expect(dated.figures.find((g) => g.greets)?.id).not.toBe(first.id);
    const apart = townWorld(facts({ apart: [{ from: first.id, to: other.id, from_name: "One Test", to_name: "Two Test" }] }), "old-town", "evening")!;
    expect(apart.figures.find((g) => g.greets)?.id).not.toBe(first.id);
  });

  it("stands the season's lead behind the house's gate, where they can be talked to and not walked up to", () => {
    const f = facts({ onSeason: ["house-teo", "house-nell"], lead: "house-teo" });
    const w = townWorld(f, "the-heights", "evening")!;
    const teo = w.figures.find((g) => g.id === "house-teo")!;
    const house = w.places.find((p) => p.id === HOUSE_SPOT)!;
    expect(teo.inside).toBe(true);
    expect(teo.ty).toBeLessThan(house.door.ty - 1);
  });
});

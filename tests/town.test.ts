// The walkable town (lib/town-map.ts, lib/town-now.ts, lib/town-meet.ts; docs/PRDs/walkable-heartsease.md): a street is
// laid out from what the site already wrote, by rules, never an ending; walking up to someone opens the Companion
// thread that already exists, with where the two are standing; /meet deals the two front doors half and half.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getMeet } from "@/app/meet/route";
import { GET as getStreet } from "@/app/api/town/[slug]/route";
import { POST as openCompanion } from "@/app/api/companion/route";
import { withoutYou } from "@/app/town/TownStreet";
import { BOT_ISLAND } from "@/lib/bot-island-config";
import { ALL_HOUSE_CHARACTERS } from "@/lib/house";
import { openThread, setCompanionModelForTests } from "@/lib/companion";
import { CATALOGS } from "@/lib/i18n/catalogs";
import type { Db } from "@/lib/db";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { clearSharedCache } from "@/lib/shared-cache";
import { NEIGHBOURHOODS, neighbourhoodOfVenue } from "@/lib/social/world";
import { ENDING_WORDS } from "@/lib/tabloid";
import { TOWN_SPOTS } from "@/lib/town";
import { CAST_LOOKS } from "@/lib/town-cast-looks";
import { lookFor, type LookSource } from "@/lib/town-looks";
import {
  HOUSE_SPOT,
  NEWSSTAND_SPOT,
  TOWN_EVENTS,
  TOWN_HOURS,
  TOWN_LOCALS,
  TOWN_LOOKS,
  TOWN_OPENERS,
  TOWN_PHASES,
  TOWN_STEPOVERS,
  TOWN_SLUGS,
  TOWN_WEATHERS,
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
import { meetArm, meetArmOf, meetCookie, meetLanding } from "@/lib/town-meet-split";
import { VISITOR_LOOKS } from "@/lib/town-sprite";
import art from "@/lib/town-art.json";
import { TILE, WALKABLE, firstCamera, tileAt, tileKey, viewScale, type Tile, type WorldMap } from "@/lib/town-walk";
import { buildWorld, inSight, keptClear, tooClose } from "@/lib/town-world";
import { HELLOS, RESIDENTS_PER_PLACE, isAt, lookSql, placePhrase, signOf, townFacts, townHereLine, townNow, townOpener, townOverview, townWorld, whereIs, type TownFacts, type TownWorldView, type WorldPlaceView } from "@/lib/town-now";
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
  night: null,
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

  it("has thirteen locals, each somewhere real, pointing only at people who live in town", () => {
    expect(TOWN_LOCALS).toHaveLength(13);
    // The Heartsease world plan's three (phase 2): the landlady, the surf instructor and the agony aunt.
    expect(TOWN_LOCALS.map((l) => l.id)).toEqual(expect.arrayContaining(["local-pell", "local-kit", "local-coral"]));

    for (const l of TOWN_LOCALS) {
      expect(Object.values(l.where).some(Boolean), l.id).toBe(true);

      for (const v of Object.values(l.where)) if (v) expect(neighbourhoodOfVenue(v), `${l.id} ${v}`).not.toBeNull();

      for (const line of l.lines) if (line.about) expect(TOWN_SPOTS[line.about], `${l.id} ${line.about}`).toBeDefined();
    }

    expect(new Set(TOWN_LOCALS.map((l) => l.id)).size).toBe(13);
  });

  it("speaks of each of the cast as the show does: a local's line about somebody uses their pronouns", () => {
    // Tuck once said of Vesper, who is he/him, "She says it's behind my ear". A line names who it is about, so the words
    // that give somebody a gender can be held to theirs: the pronouns, and what a local might call a woman or a man. Not
    // "miss" or "boy", which are plain words too ("I miss the ferry", "oh boy").
    const pronouns = new Map(ALL_HOUSE_CHARACTERS.map((c) => [c.id, c.pronouns]));

    const SAYS = {
      "she/her": /\b(she|her|hers|herself|girl|lady|woman|lass|gal|madam|mrs|ms)\b/i,
      "he/him": /\b(he|him|his|himself|lad|fella|man|guy|bloke|chap|sir|mr)\b/i,
    } as const;

    const misspoken = (about: string, text: string) => Object.entries(SAYS).some(([p, words]) => p !== pronouns.get(about) && words.test(text));
    // That line is caught, however a local puts it.
    expect(misspoken("house-vesper", "The lass says it's behind my ear.")).toBe(true);
    const wrong: string[] = [];
    let checked = 0;

    for (const l of TOWN_LOCALS)
      for (const line of l.lines) {
        if (!line.about) continue;
        const theirs = pronouns.get(line.about);
        expect(theirs, line.about).toBeDefined();
        checked++;

        if (misspoken(line.about, line.text)) wrong.push(`${l.id} about ${line.about} (${theirs}): ${line.text}`);
      }

    expect(checked).toBeGreaterThan(10);
    expect(wrong).toEqual([]);
  });

  it("opens unless TOWN=0, and has a few looks to wear", () => {
    expect(townOn({})).toBe(true);
    expect(townOn({ TOWN: "0" })).toBe(false);
    expect(TOWN_LOOKS.length).toBeGreaterThanOrEqual(3);
    // A look kept on somebody's device from before the figures (bz_town_look) is still one of them, and the same one.
    expect(VISITOR_LOOKS.slice(0, 4).map((v) => v.id)).toEqual(["coral", "teal", "violet", "amber"]);

    for (const l of TOWN_LOOKS) expect(VISITOR_LOOKS.map((v) => v.id), l.id).toContain(l.id);

    // And every figure has a colour of its own on the plain map: one that had none was drawn as the first, in coral.
    for (const v of VISITOR_LOOKS) expect(TOWN_LOOKS.map((l) => l.id), v.id).toContain(v.id);
    expect(new Set(TOWN_LOOKS.map((l) => l.hue)).size).toBe(TOWN_LOOKS.length);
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

  // Walking as one of your own who works at the dive bar put a second of her at the bar, in her own look, to be walked up
  // to: the page shows the town without her (app/town/TownStreet.tsx withoutYou), and as it was walking as nobody.
  it("leaves out of the town the one of your own you walk as, and nobody else", () => {
    const w = townWorld(facts({ residents: [{ ...face("oc-1", "Res 1"), venue: "dive_bar", role: "works" as const, companion: true }] }), "neon-mile", "evening")!;
    expect(w.figures.filter((g) => g.id === "oc-1")).toHaveLength(1);
    const seen = withoutYou(w, "oc-1");
    expect(seen.figures.map((g) => g.id)).toEqual(w.figures.map((g) => g.id).filter((id) => id !== "oc-1"));
    expect(seen.figures.find((g) => g.greets)).toEqual(w.figures.find((g) => g.greets));
    expect({ ...seen, figures: [] }).toEqual({ ...w, figures: [] });
    expect(withoutYou(w, null)).toBe(w);
    expect(withoutYou(w, "oc-2")).toBe(w);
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

  it("while the town gathers for a ceremony, by the server's clock, the house's cast say so and every street knows", () => {
    const night = { kind: "ceremony" as const, show: "botchelor" as const, at: new Date(NOW.getTime() + 3_600_000).toISOString(), slug: "the-heights", place: HOUSE_SPOT, vote_href: null, result: null };
    const f = facts({ night, onSeason: ["house-teo"], lead: "house-teo" });
    // The visitor's own clock says afternoon: the night is at one instant for everybody.
    const heights = townNow(f, "the-heights", "afternoon")!;
    expect(heights.night).toMatchObject({ state: "gathering", kind: "ceremony", slug: "the-heights" });
    expect(heights.figures.find((g) => g.id === "house-teo")!.bubble).toMatch(/Ceremony tonight/);
    expect(townNow(f, "neon-mile", "evening")!.night?.state).toBe("gathering");
    expect(townNow(facts({ onSeason: ["house-teo"], lead: "house-teo" }), "the-heights", "evening")!.night).toBeNull();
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
      night: { kind: "ceremony", show: "botchelor", at: new Date(NOW.getTime() + 3_600_000).toISOString(), slug: "the-heights", place: HOUSE_SPOT, vote_href: null, result: null },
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
    // In their own voice, and nothing about the jazz bar they have walked away from; somebody with no line of their own
    // for it (one of the season's newcomers) says why they are there.
    const [hello] = townOpener(facts(), "house-marisol", "newsstand:old-town");
    expect(hello).toBe(TOWN_STEPOVERS["house-marisol"]);
    expect(hello).not.toBe(TOWN_OPENERS["house-marisol"]);
    expect(townOpener(facts(), "oc-newcomer", "newsstand:old-town")[0]).toMatch(/came over for the paper/);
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
    // Only /meet's own addresses get it back (so it never keeps a page off the edge copy), no script reads it, Secure in production.
    expect(meetCookie("town", false)).toBe("bz_meet=town; Path=/meet; Max-Age=5184000; HttpOnly; SameSite=Lax");
    expect(meetCookie("text", true)).toMatch(/; Secure$/);
    expect(meetArmOf("a=1; bz_meet=text; b=2")).toBe("text");
    expect(meetArmOf("bz_meet=texts")).toBeNull();
    expect(meetArmOf(null)).toBeNull();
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

  /** Somebody with a sheet of their own, under an id that is given: one of the villa, a newcomer to the cast. */
  type Sheet = Omit<LookSource, "id" | "hue"> & { house?: boolean; hidden?: boolean };

  async function sheet(id: string, name: string, s: Sheet) {
    await t.db.query(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, created_via, visibility, pronouns, appearance, look, extras)
       values ($1, $2, $3, $4, $5, $6, '["dry","warm"]'::jsonb, 'Someone who listens', 'Rudeness', 'web', $7, $8, $9, $10, $11::jsonb)`,
      [id, s.house ? null : "crowd-owner", Boolean(s.house), name, s.age ?? 29, s.bio ?? "Restores old radios.", s.hidden ? "private" : "public", s.pronouns ?? null, s.appearance ?? null, s.physical ?? null, JSON.stringify({ ...(s.looks ? { looks: s.looks } : {}), ...(s.kind ? { kind: s.kind } : {}) })],
    );

    // What the town should draw them from: the same sheet, as anyone may read it.
    return { id, hue: null, pronouns: s.pronouns, appearance: s.appearance, physical: s.physical, bio: s.bio ?? "Restores old radios.", age: s.age ?? 29, kind: s.kind, looks: s.looks };
  }

  it("draws Bot Island's people from their own sheets, like anybody else in town", async () => {
    // The review, 2026-12-13: all eight were drawn from their ids alone, strangers to their own portraits, and Felix, on
    // the men's side, got a bun, lashes and earrings.
    const DURING = new Date("2027-01-05T19:30:00Z");

    const SHEETS: Sheet[] = [
      { pronouns: "she/her", appearance: "Curvy, long black braids, deep brown skin, a white sundress" },
      { pronouns: "she/her", physical: "a woman in her fifties with pale skin, a silver bob and round glasses, in a red coat", age: 54 },
      { pronouns: "she/her", appearance: "Broad shoulders, an auburn undercut, a denim jacket" },
      { pronouns: "she/her", looks: { gender: "woman", ethnicity: "latina", hair_style: "ponytail", hair_color: "black", outfit: "sporty" } },
      { pronouns: "he/him", appearance: "tall, a blond quiff, a linen shirt", age: 31 },
      { pronouns: "he/him", appearance: "Short brown hair, clean-shaven, a navy suit" },
      { pronouns: "he/him", bio: "A Black firefighter from Atlanta who bakes wedding cakes.", age: 36 },
      { pronouns: "he/him", appearance: "Side-parted blue hair, never seen", hidden: true },
    ];

    const drawnFrom = new Map<string, LookSource>();

    for (const [i, c] of BOT_ISLAND.cast.entries()) drawnFrom.set(c.id, await sheet(c.id, c.name, SHEETS[i]));
    // Switched on but not cast yet (the pass refused, say): no villa.
    expect((await townFacts(t.db, DURING, { BOT_ISLAND: "1" })).villa).toBeNull();
    // The season as the hourly job casts it (lib/bot-island.ts): the villa is its cast rows, in billing order.
    await t.db.query(`insert into shows (id, title) values ('bot-island', 'Bot Island') on conflict (id) do nothing`);
    await t.db.query(`insert into show_seasons (id, show_id, number, starts_at, ends_at, format, format_source) values ('bot-island-s1', 'bot-island', 1, $1, $2, 'island', 'admin')`, [BOT_ISLAND.starts.toISOString(), BOT_ISLAND.ends.toISOString()]);

    for (const [slot, c] of BOT_ISLAND.cast.entries()) await t.db.query(`insert into season_casts (season_id, character_id, slot, source) values ('bot-island-s1', $1, $2, 'dealt')`, [c.id, slot]);
    const f = await townFacts(t.db, DURING, { BOT_ISLAND: "1" });
    expect(f.villa!.map((v) => v.name)).toEqual(BOT_ISLAND.cast.map((c) => c.name));
    const hidden = BOT_ISLAND.cast[7].id;

    for (const v of f.villa!.filter((x) => x.id !== hidden)) expect(v.look, v.name).toEqual(lookFor(drawnFrom.get(v.id)!));
    const look = (i: number) => f.villa![i].look!;
    expect(look(0)).toMatchObject({ build: "curvy", skin: "deep", hair: { style: "braids", colour: "black" }, top: { style: "sundress", colour: "white" } });
    expect(look(1)).toMatchObject({ skin: "pale", hair: { style: "bob", colour: "silver" }, top: { style: "coat", colour: "red" } });
    expect(look(4)).toMatchObject({ height: 1, hair: { style: "quiff", colour: "blonde" }, top: { style: "shirt" } });
    // Felix: no bun, no lashes, no earrings, and no beard he doesn't have.
    expect(look(5)).toMatchObject({ hair: { style: "crop", colour: "brown" }, top: { style: "blazer", colour: "navy" }, bottom: { style: "trousers", colour: "navy" } });
    expect([look(5).face, (look(5).extras ?? []).map((e) => e.kind).filter((k) => ["lashes", "earrings", "lipstick"].includes(k))]).toEqual([undefined, []]);
    expect(look(6).skin).toBe("deep");
    // One whose sheet has gone private keeps a name and a place, and nothing of the sheet: not a word of it is read.
    expect(f.villa![7]).toEqual({ id: hidden, name: BOT_ISLAND.cast[7].name, portrait: null, hue: null });
    // It is those looks that stand at the villa.
    const front = townWorld(f, "the-front", "evening")!;

    for (const v of f.villa!.filter((x) => x.look)) expect(front.figures.find((g) => g.id === v.id)!.look, v.name).toEqual(v.look);
    expect(front.figures.find((g) => g.id === hidden)!.look).toEqual(lookFor({ id: hidden }));
    // Who walks in halfway through is in the villa only once she has (lib/bot-island.ts bombshellWalksIn writes her row),
    // in the look drawn for her by hand; while she can't, she isn't.
    const LATER = new Date("2027-01-20T19:30:00Z");
    expect((await townFacts(t.db, LATER, { BOT_ISLAND: "1" })).villa!.map((v) => v.id)).not.toContain("house-marisol");
    await t.db.query(`insert into season_casts (season_id, character_id, slot, source) values ('bot-island-s1', 'house-marisol', 8, 'new')`);
    const later = await townFacts(t.db, LATER, { BOT_ISLAND: "1" });
    expect(later.villa!.at(-1)).toMatchObject({ id: "house-marisol", look: CAST_LOOKS["house-marisol"] });
    // A reserve who stood in is there, and whoever they replaced is not.
    const stand = BOT_ISLAND.reserves[0];
    await sheet(stand.id, stand.name, { pronouns: "she/her" });
    await t.db.query(`update season_casts set character_id = $1 where season_id = 'bot-island-s1' and character_id = $2`, [stand.id, BOT_ISLAND.cast[1].id]);
    const swapped = (await townFacts(t.db, DURING, { BOT_ISLAND: "1" })).villa!.map((v) => v.name);
    expect(swapped).toContain(stand.name);
    expect(swapped).not.toContain(BOT_ISLAND.cast[1].name);
    // With the show switched off, or over, there is no villa and nobody's sheet is read for one.
    expect((await townFacts(t.db, DURING, {})).villa).toBeNull();
    expect((await townFacts(t.db, new Date("2027-02-02T19:30:00Z"), { BOT_ISLAND: "1" })).villa).toBeNull();
  });

  it("never reads an After Dark pick, for anybody the town draws: not for the cast, a date, a resident or the villa", async () => {
    // What anyone may see is all that is ever read. A sheet's After Dark picks are its owner's alone (lib/looks.ts
    // publicLooks), so they never leave the table for a figure: the same people, drawn the same, with them and without.
    const DURING = new Date("2027-01-05T19:30:00Z");
    const open = { gender: "woman", hair_style: "bun", hair_color: "pink", outfit: "cozy" } as const;
    const marked = { ...open, after_dark: { outfit: "PRIVATE-OUTFIT", butt: "PRIVATE-BUTT", grooming: "PRIVATE-GROOMING" } } as unknown as LookSource["looks"];
    const islander = BOT_ISLAND.cast[0];

    const who = {
      newcomer: await sheet("house-newcomer", "Nova Quill", { house: true, pronouns: "she/her", looks: marked }),
      guest: await sheet("oc-guest", "Guest Vane", { pronouns: "she/her", looks: marked }),
      resident: await sheet("oc-resident", "Res Vane", { pronouns: "she/her", looks: marked }),
      islander: await sheet(islander.id, islander.name, { pronouns: "she/her", looks: marked }),
    };

    setSeasonCastForTests(["house-teo", "house-newcomer"]);
    await t.db.query(`insert into shows (id, title) values ('bot-island', 'Bot Island') on conflict (id) do nothing`);
    await t.db.query(`insert into show_seasons (id, show_id, number, starts_at, ends_at, format, format_source) values ('bot-island-s1', 'bot-island', 1, $1, $2, 'island', 'admin')`, [BOT_ISLAND.starts.toISOString(), BOT_ISLAND.ends.toISOString()]);
    await t.db.query(`insert into season_casts (season_id, character_id, slot, source) values ('bot-island-s1', $1, 0, 'dealt')`, [islander.id]);
    await episode("house-orin", "oc-guest", "dive_bar", null, new Date(DURING.getTime() - 3_600_000).toISOString());
    await t.db.query(`insert into social_places (id, key, kind, name, venue_id, source) values ('pl-jazz_bar', 'venue:jazz_bar', 'hangout', 'jazz_bar', 'jazz_bar', 'house') on conflict (id) do nothing`);
    await t.db.query(`insert into social_place_members (place_id, character_id, role, source, updated_at) values ('pl-jazz_bar', 'oc-resident', 'regular', 'owner', $1)`, [DURING.toISOString()]);

    // Every row the town's read gets back from the database, whatever asked for it.
    const rows: unknown[] = [];

    const watched = new Proxy(t.db, {
      get: (db, key) =>
        key === "query"
          ? async (...args: Parameters<Db["query"]>) => {
              const result = await db.query(...args);
              rows.push(result.rows);

              return result;
            }
          : Reflect.get(db, key),
    }) as Db;

    const f = await townFacts(watched, DURING, { BOT_ISLAND: "1" });
    expect(rows.length).toBeGreaterThan(5);
    expect(JSON.stringify(rows)).toContain('"hair_color":"pink"');
    expect(JSON.stringify(rows)).not.toMatch(/PRIVATE-|after_dark/);
    expect(JSON.stringify(f)).not.toMatch(/PRIVATE-|after_dark/);

    // All four are there, each drawn as the picks anyone may see draw them.
    const guest = f.dates.flatMap((d) => [d.a, d.b]).find((x) => x.id === "oc-guest")!;
    const drawn = { newcomer: f.cast.find((c) => c.id === "house-newcomer")!, guest, resident: f.residents.find((r) => r.id === "oc-resident")!, islander: f.villa!.find((v) => v.id === islander.id)! };

    for (const [which, face] of Object.entries(drawn)) {
      expect(face.look, which).toEqual(lookFor({ ...who[which as keyof typeof who], looks: open }));
      expect(face.look, which).toMatchObject({ hair: { style: "bun", colour: "pink" }, top: { style: "jumper", colour: "cream" } });
    }

    // The one piece of SQL every one of those reads goes through, and the page's own (app/town/[slug]/page.tsx).
    const row = (await t.db.query<{ looks: unknown }>(`select ${lookSql("c")} from characters c where c.id = 'oc-resident'`)).rows[0];
    expect(row.looks).toEqual(open);
    expect(lookSql("x", "a_")).toContain("- 'after_dark'");
    // Somebody whose only picks are private ones is drawn as somebody with none: not even that they have any shows.
    const secret = await sheet("oc-secret", "Sec Vane", { pronouns: "he/him", looks: { after_dark: { outfit: "PRIVATE-OUTFIT" } } as unknown as LookSource["looks"] });
    const plain = await sheet("oc-plain", "Pla Vane", { pronouns: "he/him" });
    const both = (await t.db.query<LookSource>(`select c.id, ${lookSql("c")} from characters c where c.id in ('oc-secret', 'oc-plain') order by c.id`)).rows;
    expect(both.map((r) => r.looks)).toEqual([null, {}]);
    expect(both.map((r) => lookFor(r))).toEqual([lookFor({ ...plain, looks: undefined }), lookFor({ ...secret, looks: undefined })]);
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
      // ?room=: one of the street's rooms (lib/town-room.ts); a room that isn't that street's is the street.
      const room = await (await getStreet(new Request(`${BASE_URL}/api/town/neon-mile?phase=evening&room=diner`), ctx("neon-mile"))).json();
      expect(room).toMatchObject({ slug: "neon-mile", phase: "evening", room: { id: "diner", venue: "late_night_diner" }, places: [] });
      expect((await (await getStreet(new Request(`${BASE_URL}/api/town/old-town?room=diner`), ctx("old-town"))).json()).room).toBeUndefined();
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
    expect(await townMeetingFor(t.db, greeter.id, { place: greeter.place, phase: "evening" }, NOW)).toMatchObject({ place: "newsstand:old-town", phase: "evening", opener: [TOWN_STEPOVERS["house-marisol"]] });
    expect(await townMeetingFor(t.db, "house-dex", { place: greeter.place, phase: "evening" }, NOW)).toBeNull();
    // Nor at another street's newsstand: on Neon Mile it is one of the Mile's own who has stepped over.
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

  it("leaves nobody out, however full a place gets: the whole of Bot Island, two to four dates at one door, the season in its yard", () => {
    const guest = (n: number) => ({ ...face(`oc-${n}`, `Guest ${n}`), house: false });
    const date = (n: number, id: string, venue: string) => ({ episode_id: `e${n}`, venue, aired: false, a: { ...face(id, "One Test"), house: true }, b: guest(n) });
    const residents = (venue: string) => [0, 1].map((n) => ({ ...face(`res-${venue}-${n}`, `Res ${n}`), venue, role: "regular" as const, companion: true }));
    const crowd = (venue: string, daters: string[]) => facts({ dates: daters.map((id, i) => date(i, id, venue)), residents: residents(venue) });
    const four = (venue: string) => crowd(venue, ["house-rafe", "house-juniper", "house-dex", "house-marisol"]);
    const islanders = [...BOT_ISLAND.cast, BOT_ISLAND.bombshell!].map((c) => face(c.id, c.name));
    const newcomers = Array.from({ length: 10 }, (_, i) => face(`new-${i}`, `New ${i}`));

    const crowds: Record<string, TownFacts> = {
      island: facts({ villa: islanders }),
      dates: facts({ dates: ["house-teo", "house-kaz", "house-ines"].map((id, i) => date(i, id, "dive_bar")) }),
      season: facts({ cast: [...CAST, ...newcomers], onSeason: [...CAST, ...newcomers].map((c) => c.id), lead: "house-teo" }),
      // Four couples and two residents at one door, with the street's own people at the places next to it.
      market: four("night_market"),
      diner: four("late_night_diner"),
      // And at doors a few tiles from the next neighbourhood, where the nearest open ground in sight is across the road.
      jazz: four("jazz_bar"),
      bowling: four("bowling_alley"),
      // Two couples and two residents a few doors along from where you arrive. Whoever steps over to the newsstand to greet
      // you does so once everybody else is stood: a resident who found the café's or the pedalos' places taken stood right
      // beside the stand's place before them.
      cafe: crowd("corner_cafe", ["house-teo", "house-kaz"]),
      pedalos: crowd("swan_pedalo", ["house-teo", "house-kaz"]),
    };

    // Where you arrive: on the Mile, or in the neighbourhood of the crowded door.
    const arriving: Record<string, string> = { cafe: "old-town", pedalos: "gardenside" };

    for (const [name, f] of Object.entries(crowds))
      for (const phase of TOWN_PHASES) {
        const w = townWorld(f, arriving[name] ?? "neon-mile", phase)!;
        const out = TOWN_SLUGS.flatMap((slug) => townNow(f, slug, phase)!.figures);
        expect(w.figures.map((g) => g.id).sort(), `${name}, ${phase}`).toEqual(out.map((g) => g.id).sort());
        expect(new Set(w.figures.map((g) => `${g.tx},${g.ty}`)).size, `${name}, ${phase}: two on one tile`).toBe(w.figures.length);

        for (const g of w.figures) {
          expect("gfrcpsw", `${name}, ${phase}: ${g.id} at ${g.tx},${g.ty}`).toContain(w.map.grid[g.ty][g.tx]);
          expect(w.places.some((p) => p.door.tx === g.tx && p.door.ty === g.ty), `${name}, ${phase}: ${g.id} stands on a doorstep`).toBe(false);
          expect(Math.hypot(g.tx - w.spawn.tx, g.ty - w.spawn.ty), `${name}, ${phase}: ${g.id} stands where you arrive`).toBeGreaterThan(1.5);
          // On their own street, or on the ground between the streets: never in the next neighbourhood's block.
          const block = w.map.districts.find((d) => g.tx >= d.x0 && g.tx <= d.x1 && g.ty >= d.y0 && g.ty <= d.y1);
          expect(block?.slug ?? g.slug, `${name}, ${phase}: ${g.id} at ${g.tx},${g.ty}, for ${g.place}`).toBe(g.slug);
        }

        // Nor does anybody out in the street stand in anybody else (lib/town-world.ts tooClose), whoever greets you
        // included, as the places themselves don't, whichever door they came to and however late: a figure is wider than
        // its tile. Behind the House's gate the yard packs them in.
        const street = w.figures.filter((g) => !(g.inside && g.place === HOUSE_SPOT));
        const close = street.flatMap((g, i) => street.slice(i + 1).flatMap((o) => (tooClose(g, o) ? [`${g.id} at ${g.tx},${g.ty} and ${o.id} at ${o.tx},${o.ty}`] : [])));
        expect(close, `${name}, ${phase}`).toEqual([]);
      }

    // Out on the pier and by the beach huts one tile is kept clear (the hatch, the fire): the ones who find every place
    // taken are not stood on it either. Three dates at one door is one couple more than either place has room for.
    for (const venue of ["pier_at_night", "night_beach"]) {
      const full = townWorld(facts({ dates: ["house-teo", "house-kaz", "house-ines"].map((id, i) => date(i, id, venue)) }), "the-front", "evening")!;
      const there = full.places.find((p) => p.key === venue)!;
      expect(full.figures.filter((g) => g.place === venue).length, venue).toBeGreaterThan(5);
      expect(full.figures.filter((g) => g.tx === there.door.tx + 2 && g.ty === there.door.ty).map((g) => g.id), `${venue}: on the tile kept clear`).toEqual([]);
    }

    // Behind the gate is still behind the gate, for the ones the yard's own places don't reach too.
    const house = townWorld(crowds.season, "the-heights", "late")!;
    const home = house.figures.filter((g) => g.place === HOUSE_SPOT && g.inside);
    expect(home.length).toBeGreaterThan(10);
    const gate = house.places.find((p) => p.id === HOUSE_SPOT)!.door.ty - 1;

    for (const g of home) expect(g.ty, g.id).toBeLessThan(gate);
  });

  it("stands two on a date side by side, nothing between them, at every venue, and two, three or six dates at one door as so many couples", () => {
    const guest = (n: number) => ({ ...face(`oc-${n}`, `Guest ${n}`), house: false });

    /** Whether a walk straight from one tile to the other, a step at a time toward it, finds open ground all the way. */
    const nothingBetween = (m: WorldMap, from: Tile, to: Tile) => {
      let at = [from];

      for (let steps = Math.abs(to.tx - from.tx) + Math.abs(to.ty - from.ty); steps > 0; steps--)
        at = at.flatMap((t) =>
          [
            { tx: t.tx + Math.sign(to.tx - t.tx), ty: t.ty },
            { tx: t.tx, ty: t.ty + Math.sign(to.ty - t.ty) },
          ].filter((s) => (s.tx !== t.tx || s.ty !== t.ty) && WALKABLE.includes(tileAt(m, s.tx, s.ty))),
        );

      return at.some((t) => t.tx === to.tx && t.ty === to.ty);
    };

    // Six: the most of tonight's dates the town reads at once (lib/town-now.ts townFacts).
    const daters = ["house-teo", "house-kaz", "house-ines", "house-rafe", "house-dex", "house-nell"];

    for (const venue of NEIGHBOURHOODS.flatMap((n) => n.venues))
      for (const phase of ["evening", "late"] as const)
        for (const couples of [daters.slice(0, 2), daters.slice(0, 3), daters]) {
          const dates = couples.map((id, i) => ({ episode_id: `e${i}`, venue, aired: false, a: { ...face(id, "One Test"), house: true }, b: guest(i) }));
          const w = townWorld(facts({ dates }), "neon-mile", phase)!;

          for (const [i, d] of dates.entries()) {
            const [a, b] = [d.a, d.b].map((x) => w.figures.find((g) => g.id === x.id)!);
            // No two places that can be taken at once lie within a tile of each other (lib/town-world.ts tooClose), so the
            // nearest two are two across, with a clear tile between them: the first couple has those. Every couple after
            // stands no further apart than one across and two down, or two across and one down: on two of the door's places
            // as near as that while it has them, else together on the open ground beyond (lib/town-now.ts), never split
            // up wherever there is room.
            expect(Math.hypot(a.tx - b.tx, a.ty - b.ty), `${venue}, ${phase}, ${dates.length} dates: couple ${i + 1}`).toBeLessThanOrEqual(i === 0 ? 2 : Math.hypot(1, 2));
            // And with nothing standing between the two (lib/town-now.ts joined): without that, the fifth or sixth couple at
            // the night beach, the corner café, the bookshop, the escape room or the surf school stood either side of the
            // lifeguard's chair, a café table, the barrels or a flowerbed.
            expect(nothingBetween(w.map, a, b), `${venue}, ${phase}, ${dates.length} dates: couple ${i + 1} at ${a.tx},${a.ty} and ${b.tx},${b.ty}`).toBe(true);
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
    // On any kind of day: in every weather (the rain moves Rafe's stall), with the villa open, with people from outside
    // the cast at the places, and on a day like the season's, some up at the house and two keeping apart.
    const venues = [...new Set(Object.values(TOWN_SPOTS).map((s) => s.venue))];
    const residents = venues.flatMap((venue) => [1, 2].map((n) => ({ ...face(`oc-${venue}-${n}`, `Res ${n}`), venue, role: "regular" as const, companion: true })));

    const days: Record<string, TownFacts> = {
      ...Object.fromEntries(TOWN_WEATHERS.map((weather) => [weather, facts({ weather })])),
      island: facts({ villa: [...BOT_ISLAND.cast, BOT_ISLAND.bombshell!].map((c) => face(c.id, c.name)) }),
      residents: facts({ residents }),
      season: facts({ onSeason: ["house-nell", "house-ines", "house-marisol", "house-kaz"], lead: "house-teo", apart: [{ from: "house-sable", to: "house-imogen", from_name: "Sable Test", to_name: "Imogen Test" }] }),
    };

    // The page's first frame on a phone, as app/town/TownGame.ts asks lib/town-walk.ts firstCamera for it: you in the middle
    // of what the pad leaves, leant toward whoever greets you, then looking up at the street's best building. Upright, a
    // touch screen keeps its pad, button and card across the foot (168px, app/ux/town.css) under a bar whose foot is at
    // 56px; on its side, the whole height under a thin bar. Upright from the narrowest to the widest, and one on its side.
    const PHONES = [[320, 640, 2], [360, 780, 3], [375, 667, 2], [390, 844, 3], [393, 852, 3], [430, 932, 3], [844, 390, 3]] as const;
    const FRAMES = art.frames as Record<string, number[]>;

    // What the camera looks up at (app/town/TownStreet.tsx sightOf): of the street's places, the one nearest the way in
    // that isn't the newsstand, as the scene draws its picture (app/town/TownWorldScene.ts frontsOf).
    const sightOf = (w: TownWorldView) => {
      const off = (p: WorldPlaceView) => Math.hypot(p.door.tx - w.spawn.tx, p.door.ty - w.spawn.ty);
      const best = w.places.filter((p) => p.slug === w.slug && p.kind !== "newsstand").sort((a, b) => off(a) - off(b))[0];
      const f = best && FRAMES[`b.${best.key}`];

      return f ? { left: best.tx * TILE - f[4] * 3, right: best.tx * TILE + (f[2] - f[4]) * 3, top: best.ty * TILE - f[5] * 3 } : null;
    };

    const off: string[] = [];

    for (const [day, f] of Object.entries(days))
      for (const slug of TOWN_SLUGS)
        for (const phase of TOWN_PHASES) {
          const w = townWorld(f, slug, phase)!;
          const at = `${day}, ${slug}, ${phase}`;
          const greeters = w.figures.filter((g) => g.greets);
          expect(greeters.length, at).toBe(1);
          const g = greeters[0];
          expect(g.bubble, `${g.id} greets with nothing to say`).toBeTruthy();
          // Something of their own, in their own voice (lib/town-map.ts TOWN_STEPOVERS when they have walked over to meet
          // you): never one of the hellos anyone could say.
          expect(Object.values(HELLOS).flat(), `${g.id}, ${at}: a hello anyone could say`).not.toContain(g.bubble);
          expect(g.kind, "a person somebody made never has a line written for them").not.toBe("resident");
          // A laptop shows 22 tiles by 14 round you, and the hint lies along the bottom of it.
          expect(Math.abs(g.tx - w.spawn.tx), `${g.id}, ${at}`).toBeLessThanOrEqual(9);
          expect(g.ty - w.spawn.ty, `${g.id}, ${at}`).toBeGreaterThanOrEqual(-5);
          expect(g.ty - w.spawn.ty, `${g.id}, ${at}`).toBeLessThanOrEqual(3);
          expect(w.figures.filter((o) => o.tx === g.tx && o.ty === g.ty), `${at}: two on one tile`).toHaveLength(1);
          expect("gfrcpsw", at).toContain(w.map.grid[g.ty][g.tx]);
          // Their middle a tile clear of the frame's sides, and their tile all inside it, under the bar.
          const you = { x: (w.spawn.tx + 0.5) * TILE, y: (w.spawn.ty + 0.5) * TILE };

          for (const [width, height, dpr] of PHONES) {
            const k = viewScale(width, height, dpr);
            const upright = height >= 500;
            const [vw, vh, ceiling] = [width / k, (height - (upright ? 168 : 0)) / k, (upright ? 56 : 8) / k];
            const cam = firstCamera(you, vw, vh, w.map, { greeter: g, sight: sightOf(w), ceiling });
            const seen = cam.x + TILE <= g.x && g.x <= cam.x + vw - TILE && cam.y + ceiling <= g.ty * TILE && (g.ty + 1) * TILE <= cam.y + vh;

            if (!seen) off.push(`${g.id} at ${g.tx - w.spawn.tx},${g.ty - w.spawn.ty} from you, on ${width}x${height}: ${at}`);
          }
        }

    expect(off).toEqual([]);

    // The lines anyone can say, and those whoever walks over to meet you says, give no ending away.
    for (const phase of TOWN_PHASES) for (const line of HELLOS[phase]) expect(line).not.toMatch(ENDING_WORDS);

    for (const line of Object.values(TOWN_STEPOVERS)) expect(line).not.toMatch(ENDING_WORDS);
  });

  // In every other language whoever greeted you said this in English, the first words on the screen. The view names the
  // time of day's line, the catalogs' key, for the page to say in the visitor's language (app/town/TownStreet.tsx
  // bubbleOf).
  it("names the time of day's line for the page to say in the visitor's language, and every catalog has it", () => {
    for (const slug of TOWN_SLUGS)
      for (const phase of TOWN_PHASES) {
        const w = townWorld(facts(), slug, phase)!;
        expect(HELLOS[phase], `${slug}, ${phase}`).toContain(w.hello);
      }

    for (const [lang, catalog] of Object.entries(CATALOGS))
      for (const phase of TOWN_PHASES) for (const line of HELLOS[phase]) expect((catalog.client as Record<string, string>)[line], `${lang}: ${line}`).toBeTruthy();
  });

  it("has whoever steps over to the newsstand to greet you say so, and be said to be there", () => {
    let moved = 0;

    for (const slug of TOWN_SLUGS)
      for (const phase of TOWN_PHASES) {
        const g = townWorld(facts(), slug, phase)!.figures.find((x) => x.greets)!;

        if (!g.place.startsWith(NEWSSTAND_SPOT)) continue;
        moved++;
        // A local's line is who they are ("who delivers to the show's house"), never where they stand, so they keep it.
        const own = g.kind === "local" ? TOWN_LOCALS.find((l) => l.id === g.id)!.role : "has stepped over to the newsstand";
        expect(g, `${slug}, ${phase}`).toMatchObject({ place: `newsstand:${slug}`, slug, doing: own });
        // A line of their own for the newsstand, nothing about the lane, the stall or the machine they have walked away
        // from: a local's lines start with it, and talking to one of the cast there opens with it.
        expect(g.bubble, `${slug}, ${phase}`).toBe(TOWN_STEPOVERS[g.id]);

        if (g.kind === "local") expect(g.lines![0], `${slug}, ${phase}`).toMatchObject({ text: TOWN_STEPOVERS[g.id], about: null });
        else expect(townOpener(facts(), g.id, g.place), `${slug}, ${phase}`).toEqual([TOWN_STEPOVERS[g.id]]);
        // At the stand's far place, past the lamp at its corner and two tiles or more along from where you arrive, either
        // side (in the Heights you arrive further along the lane, east of the stand, in sight of the House's gate):
        // nearer, their name lay across your face and they stood in front of the lamp (in Old Town, of the postbox).
        const w = townWorld(facts(), slug, phase)!;
        expect(g.tx - w.places.find((p) => p.key === g.place)!.door.tx, `${slug}, ${phase}: in front of the lamp`).toBe(3);
        expect(Math.abs(g.tx - w.spawn.tx), `${slug}, ${phase}: beside whoever has just arrived`).toBeGreaterThanOrEqual(2);
      }

    expect(moved).toBeGreaterThan(0);
    // One of the neighbourhood's own before a nearer somebody from the next: on the Front in the morning Kit is at the
    // surf school (before the school had a teacher it was Sable, out on the beach), never Boaz from the bowling alley on
    // Neon Mile, however near he stands.
    const front = townWorld(facts(), "the-front", "morning")!.figures.find((g) => g.greets)!;
    expect(front.id).toBe("local-kit");
    expect(front.slug).toBe("the-front");
    expect(whereIs(facts(), "house-sable", "morning")!.slug).toBe("the-front");
  });

  it("gives each of the cast with a job and each local a line for walking over to meet you, short enough to read whole", () => {
    const who = [...Object.keys(TOWN_SPOTS), ...TOWN_LOCALS.map((l) => l.id)];

    for (const id of who) expect(TOWN_STEPOVERS[id]?.length, id).toBeLessThanOrEqual(72);
    expect(Object.keys(TOWN_STEPOVERS).sort()).toEqual(who.sort());
  });

  it("finds somebody to greet you on a day like the season's: some up at the house, two keeping apart, a date tonight", () => {
    // 13 December 2026, as the site had it: late at night the only one near Gardenside is keeping away from somebody.
    const onSeason = ["house-nell", "house-ines", "house-marisol", "house-kaz"];
    const apart = [{ from: "house-sable", to: "house-imogen", from_name: "Sable Test", to_name: "Imogen Test" }];
    // Tonight's date is tonight's: in the morning Kaz is free to come over, and she is the only one on the Docks.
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

// People stroll (lib/town-now.ts giveWays; lib/town-stroll.ts walks them): the tiles beside their own each person may step
// to and back, and what they look at there. Quiet, full, and full with a date tonight, on every street at every hour.
describe("the ways people may stroll (giveWays)", () => {
  const STEP = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as const;
  const TONIGHT = { episode_id: "ep-1", venue: "dive_bar", aired: false, a: { ...face("house-teo", "Teo Test"), house: true }, b: { ...face("house-nell", "Nell Test"), house: true } };

  const crowd = (over: Partial<TownFacts> = {}) =>
    facts({
      residents: NEIGHBOURHOODS.flatMap((n) => n.venues.flatMap((venue) => [1, 2].map((i) => ({ ...face(`oc-${venue}-${i}`, `Res ${venue} ${i}`), venue, role: "regular" as const, companion: false })))),
      villa: BOT_ISLAND.cast.map((c) => face(c.id, c.name)),
      ...over,
    });

  const towns: [string, TownFacts][] = [
    ["quiet", facts()],
    ["full", crowd()],
    ["full, with a date tonight", crowd({ dates: [TONIGHT] })],
  ];

  const views = () => towns.flatMap(([name, f]) => TOWN_SLUGS.flatMap((slug) => TOWN_PHASES.map((phase) => ({ name: `${name}, ${slug}, ${phase}`, f, phase, w: townWorld(f, slug, phase)! }))));
  const tilesOf = (g: TownWorldView["figures"][number]) => (g.stroll ?? []).map((s) => ({ tx: g.tx + STEP[s.way][0], ty: g.ty + STEP[s.way][1], ...s }));

  it("gives most people outside a tile or more beside their own to stroll to and back, on ground the town could stand somebody on", () => {
    for (const { name, f, w } of views()) {
      const world = buildWorld({ villa: !!f.villa });
      const needed = new Set<number>();

      for (const b of world.buildings) {
        for (const o of [...b.spots, ...b.inside, ...keptClear(b)]) needed.add(tileKey(o.tx, o.ty));

        for (let dx = -1; dx <= 1; dx++) for (let dy = 0; dy <= 2; dy++) needed.add(tileKey(b.door.tx + dx, b.door.ty + dy));
      }

      for (const { spawn: s } of world.districts) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) needed.add(tileKey(s.tx + dx, s.ty + dy));

      for (const g of w.figures)
        for (const s of tilesOf(g)) {
          expect(WALKABLE.includes(tileAt(world, s.tx, s.ty)), `${name}: ${g.id} ${s.way}`).toBe(true);
          expect(inSight(world, s), `${name}: ${g.id} ${s.way} in sight`).toBe(true);
          expect(needed.has(tileKey(s.tx, s.ty)), `${name}: ${g.id} ${s.way} is ground a place needs`).toBe(false);
        }

      if (name.startsWith("quiet")) {
        const outside = w.figures.filter((g) => !g.inside && !g.greets);

        expect(outside.filter((g) => g.stroll?.length).length * 2, name).toBeGreaterThanOrEqual(outside.length);
      }
    }
  });

  it("never gives two people tiles that touch", () => {
    const touching: string[] = [];

    for (const { name, w } of views()) {
      const where = w.figures.map((g) => ({ id: g.id, at: [{ tx: g.tx, ty: g.ty }, ...tilesOf(g)] }));

      for (const a of where)
        for (const b of where) {
          if (a !== b && a.at.some((p) => b.at.some((q) => tooClose(p, q)))) touching.push(`${name}: ${a.id} and ${b.id}`);
        }
    }

    expect(touching.slice(0, 5)).toEqual([]);
  });

  it("gives no ways to anyone inside, whoever greets you, tonight's two on a date, or anyone listed twice", () => {
    for (const { name, w } of views()) {
      const twice = new Set(w.figures.filter((g, i) => w.figures.findIndex((o) => o.id === g.id) !== i).map((g) => g.id));

      for (const g of w.figures) {
        const none = g.inside || g.greets || twice.has(g.id) || ((name.includes("date") && (w.phase === "evening" || w.phase === "late")) && (g.id === "house-teo" || g.id === "house-nell"));

        if (none) expect(g.stroll, `${name}: ${g.id}`).toBeUndefined();
      }
    }
  });

  it("has somebody standing out look up at a place's front or a thing right above them, and after dark at a lamp beside or above them", () => {
    let windows = 0;
    let lamps = 0;

    for (const { name, f, w } of views()) {
      const world = buildWorld({ villa: !!f.villa });
      const night = w.phase === "evening" || w.phase === "late";

      for (const g of w.figures)
        for (const s of tilesOf(g)) {
          if (!s.gaze) continue;
          expect(s.gaze, name).not.toBe("down");
          const under = [...world.buildings, ...world.decor].some((r) => r.ty + r.h === s.ty && s.tx >= r.tx && s.tx < r.tx + r.w);

          if (under) {
            expect(s.gaze, `${name}: ${g.id} under a front`).toBe("up");
            windows++;
          } else {
            expect(night, `${name}: ${g.id} looks at a lamp by day`).toBe(true);
            expect(tileAt(world, s.tx + STEP[s.gaze][0], s.ty + STEP[s.gaze][1]), `${name}: ${g.id} looks ${s.gaze} at a lamp`).toBe("L");
            lamps++;
          }
        }
    }

    expect(windows).toBeGreaterThan(20);
    expect(lamps).toBeGreaterThan(0);
  });

  it("says nothing about how a date ended", () => {
    const told = (date: typeof TONIGHT) => TOWN_SLUGS.flatMap((slug) => TOWN_PHASES.map((phase) => JSON.stringify(townWorld(crowd({ dates: [date] }), slug, phase)!.figures.map((g) => [g.id, g.stroll ?? null])))).join("\n");
    const before = told(TONIGHT);

    expect(told({ ...TONIGHT, aired: true })).toBe(before);
    expect(told({ ...TONIGHT, episode_id: "ep-2" })).toBe(before);
  });

  it("stands somebody on a date tonight at the date and nowhere else, a resident too", () => {
    const jazz = { ...face("oc-jazz", "Jazz Test"), venue: "jazz_bar", role: "regular" as const, companion: false };
    const date = { ...TONIGHT, a: { ...face("oc-jazz", "Jazz Test"), house: false } };
    const f = facts({ residents: [jazz], dates: [date] });

    for (const phase of TOWN_PHASES)
      // Each street's view is the whole town (one walk): in any of them, once.
      for (const slug of TOWN_SLUGS) {
        const seen = townWorld(f, slug, phase)!.figures.filter((g) => g.id === "oc-jazz").map((g) => g.place);

        expect(seen, `${slug}, ${phase}`).toEqual([phase === "evening" || phase === "late" ? "dive_bar" : "jazz_bar"]);
      }

    for (const [name, g] of towns)
      for (const slug of TOWN_SLUGS)
        for (const phase of TOWN_PHASES) {
          const all = townWorld(g, slug, phase)!.figures.map((x) => x.id);

          expect(new Set(all).size, `${name}, ${slug}, ${phase}: each person once`).toBe(all.length);
        }
  });
});

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TOWN_SPOTS } from "@/lib/town";
import { LAST_TOKEN, TELESCOPE, TELESCOPE_IDLE, TOKEN_ROOM, TOKEN_STORY, readToken, tokenDone, tokenHint, tokenLook, tokenMeet, tokenNext, tokenSpeaker } from "@/lib/town-last-token";
import { TOWN_HOURS, TOWN_LOCALS } from "@/lib/town-map";
import { placePhrase, townWorld, type TownFacts } from "@/lib/town-now";
import { townRoom } from "@/lib/town-room";
import { TOWN_PHASES } from "@/lib/town-shared";
import { ENDING_WORDS } from "@/lib/tabloid";
import { WALKABLE, districtAt, tileAt } from "@/lib/town-walk";
import { buildWorld } from "@/lib/town-world";

const facts = (): TownFacts => ({
  now: "2026-11-10T19:30:00.000Z",
  cast: Object.keys(TOWN_SPOTS).map((id) => ({ id, name: `${id.replace("house-", "")} Test`, portrait: null, hue: 200 })),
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
});

describe("The Last Token (lib/town-last-token.ts)", () => {
  it.each(TOWN_PHASES)("can be finished in the %s, with stand-ins where they're needed", (phase) => {
    const inArcade = townRoom(facts(), TOKEN_ROOM, phase)!.figures.map((f) => f.id);
    const town = townWorld(facts(), "the-front", phase)!.figures.map((f) => f.id);
    let s = readToken(null);

    for (const step of LAST_TOKEN) {
      expect(tokenNext(s)?.n).toBe(step.n);
      const hint = tokenHint(step, phase);
      expect(hint, `step ${step.n} has somebody out`).not.toBeNull();

      if (step.who === TELESCOPE) {
        expect(hint).toBe(TELESCOPE);
        expect(town.length).toBeGreaterThan(0);
        s = tokenLook(s).state;
        continue;
      }

      const here = step.inRoom ? inArcade : town;
      const who = tokenSpeaker(s, here, step.inRoom ? TOKEN_ROOM : null);
      expect(who, `step ${step.n} has its person in sight`).toBe(hint !== TELESCOPE && hint ? hint.id : "");
      const met = tokenMeet(s, who!, step.inRoom ? TOKEN_ROOM : null, phase)!;
      expect(met.n).toBe(step.n);
      expect(met.line).not.toContain("{next}");
      s = met.state;
    }

    expect(tokenDone(s)).toBe(true);
    expect(tokenNext(s)).toBeNull();
  });

  it("carries the hours, names and places the town's own timetables give its people", () => {
    for (const step of LAST_TOKEN) {
      if (step.who === TELESCOPE) continue;

      for (const w of step.who) {
        const local = TOWN_LOCALS.find((l) => l.id === w.id);
        const out = TOWN_PHASES.filter((p) => (local ? local.where[p] === w.venue : TOWN_HOURS[w.id]?.[p] != null));
        expect([w.id, w.out]).toEqual([w.id, out]);
        // Short for a hint ("the laundromat", not "the laundromat at midnight" in the morning), but the same place.
        expect(placePhrase(w.venue)).toContain(w.at.replace(/^the /, ""));
        if (local) expect(w.name).toBe(local.name);
      }
    }
  });

  it("names the second step's person, as they are out at that hour, in the first step's line", () => {
    expect(tokenMeet(readToken(null), "local-tuck", TOKEN_ROOM, "afternoon")!.line).toContain("Old Sal saw it last");
    expect(tokenMeet(readToken(null), "local-tuck", TOKEN_ROOM, "late")!.line).toContain("Dot saw it last");
  });

  it("starts only inside the arcade, and only with the step's own people", () => {
    expect(tokenMeet(readToken(null), "local-tuck", null, "evening")).toBeNull();
    expect(tokenMeet(readToken(null), "local-gull", TOKEN_ROOM, "evening")).toBeNull();
    expect(tokenSpeaker(readToken(null), ["local-tuck"], null)).toBeNull();
    expect(tokenMeet({ done: 1 }, "local-tuck", TOKEN_ROOM, "evening")).toBeNull();
  });

  it("has one telescope in town, on the Heights, with clear floor in front of it to stand on", () => {
    const world = buildWorld();
    const scopes = world.decor.filter((d) => d.kind === TELESCOPE);
    expect(scopes).toHaveLength(1);
    const [d] = scopes;
    const front = { tx: d.tx, ty: d.ty + d.h };
    expect(WALKABLE).toContain(tileAt(world, front.tx, front.ty));
    expect(districtAt(world.districts, front).slug).toBe("the-heights");
    expect(world.buildings.some((b) => b.door.tx === front.tx && b.door.ty === front.ty)).toBe(false);
  });

  it("the telescope gives the token only on its step", () => {
    expect(tokenLook({ done: 0 })).toEqual({ state: { done: 0 }, line: TELESCOPE_IDLE, n: null });
    expect(tokenLook({ done: 2 }).state).toEqual({ done: 3 });
    expect(tokenLook({ done: 4 }).state).toEqual({ done: 4 });
  });

  it("resumes from storage, and starts afresh from anything it can't read", () => {
    expect(readToken(JSON.stringify({ done: 2 }))).toEqual({ done: 2 });
    expect(readToken(JSON.stringify({ done: 9 }))).toEqual({ done: 4 });
    expect(readToken(JSON.stringify({ done: -1 }))).toEqual({ done: 0 });
    expect(readToken(JSON.stringify({ done: 1.5 }))).toEqual({ done: 0 });
    expect(readToken("{nope")).toEqual({ done: 0 });
  });

  it("holds no ending word in any line or story screen", () => {
    for (const words of [...LAST_TOKEN.map((s) => s.line), TELESCOPE_IDLE, ...TOKEN_STORY]) expect(words).not.toMatch(ENDING_WORDS);
    expect(TOKEN_STORY).toHaveLength(3);
  });

  it("fetches and posts nothing", () => {
    const code = readFileSync("lib/town-last-token.ts", "utf8") + readFileSync("lib/town-journal.ts", "utf8");
    expect(code).not.toMatch(/\bfetch\(|sendBeacon|queueEvent|XMLHttpRequest/);
  });
});

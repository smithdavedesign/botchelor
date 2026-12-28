/**
 * Engine v8 (2026-12-28): the thing they can't stand can happen. What people write as a dealbreaker is something someone
 * does ("Calling pigeons rats, even as a joke"), so by the sheets alone one tripped on 9 of 2,234 sides of real dates. On
 * a date the show's model plays whole, one of the two now does the other's on about a date in five. Here: how often, by
 * whom, what it costs and what it leaves alone. How it is played: tests/date-turn.test.ts. Whose can be: tests/crossings.test.ts.
 */
import { describe, expect, it } from "vitest";
import { crossingsFor } from "@/lib/crossings";
import { walkOutSide } from "@/lib/ending-detail";
import {
  crossingChance,
  CROSSED_COST,
  CROSSING_CHANCE,
  CURRENT_ENGINE_VERSION,
  dealbreakerTrip,
  deterministicEngine,
  deterministicTraced,
  endingScore,
  tripped,
  type CharacterSheet,
  type DateInput,
  type EngineVersion,
  type SideSetup,
  type SoulSignals,
  V4_TYPICAL_SIGNALS,
} from "@/lib/engine";
import { AGENDA_IDS } from "@/lib/rules";
import { mixOf, sampleDates } from "./engine-sample";

const plain = sampleDates(3000);

/** The same dates as they are booked for the show's own model: whose dealbreaker the other could do is worked out first, every line read and found fine. */
const fine = ({ sheet }: SideSetup) => ({ text: sheet.dealbreaker, ok: true, at: "2026-12-28T00:00:00Z" });
const booked = plain.map(({ input, seed }) => ({ input: { ...input, crossings: crossingsFor(input.a.sheet, input.b.sheet, { a: fine(input.a), b: fine(input.b) }) }, seed }));
const decide = (version: EngineVersion) => (input: DateInput, seed: number) => deterministicTraced(input, seed, version);
const v8 = booked.map(({ input, seed }) => ({ input, seed, ...decide(8)(input, seed) }));
const crossedDates = v8.filter((d) => d.outcome.sides.some((s) => s.crossed));

describe("engine v8: how often it happens, and to whom", () => {
  it("is what new dates are decided with", () => {
    expect(CURRENT_ENGINE_VERSION).toBe(8);
  });

  it("on about a date in five, one side only, and the same way every time", () => {
    const share = crossedDates.length / v8.length;
    expect(share).toBeGreaterThan(0.15);
    expect(share).toBeLessThan(0.28);

    for (const d of crossedDates) expect(d.outcome.sides.filter((s) => s.crossed)).toHaveLength(1);

    for (const d of crossedDates.slice(0, 40)) expect(decide(8)(d.input, d.seed).outcome).toEqual(d.outcome);
  });

  it("only a dealbreaker the date was booked with: none without crossings, and never the side left out", () => {
    for (const { input, seed } of plain) expect(decide(8)(input, seed).outcome.sides.some((s) => s.crossed)).toBe(false);

    for (const { input, seed } of booked) {
      const [a, b] = decide(8)({ ...input, crossings: { b: true } }, seed).outcome.sides;
      expect(a.crossed).toBeUndefined();
      // B can be the side it happens to, and on some of these it is.
      expect([true, undefined]).toContain(b.crossed);
    }

    expect(booked.some(({ input, seed }) => decide(8)({ ...input, crossings: { b: true } }, seed).outcome.sides[1].crossed)).toBe(true);
  });

  it("is likelier from the cheeky and the bold than from the warm, half as likely from one held close, and rarer once they've met", () => {
    const on = (over: Partial<SoulSignals>, autonomy: SideSetup["autonomy"] = "balanced", met = false) => crossingChance({ autonomy }, { ...V4_TYPICAL_SIGNALS, ...over }, met);
    expect(on({})).toBeCloseTo(CROSSING_CHANCE);
    expect(on({ humor: 1 })).toBeGreaterThan(on({}));
    expect(on({ openness: 1 })).toBeGreaterThan(on({}));
    expect(on({ warmth: 1 })).toBeLessThan(on({}));
    expect(on({}, "guided")).toBeCloseTo(on({}) * 0.5);
    expect(on({}, "unpredictable")).toBeCloseTo(on({}) * 1.5);
    expect(on({}, "balanced", true)).toBeCloseTo(on({}) * 0.6);
    // Nobody is certain to, and nobody is safe: from the warmest, shyest one held close to the boldest one let loose.
    expect(on({ warmth: 1, humor: 0, openness: 0 }, "guided", true)).toBeGreaterThan(0);
    expect(on({ warmth: 0, humor: 1, openness: 1 }, "unpredictable")).toBeLessThan(0.5);
  });
});

describe("engine v8: what it costs", () => {
  it("a date where nobody does it is v7's to the last number, unless v7 tripped on a word it says \"not\" about", () => {
    let same = 0;

    for (const d of v8) {
      if (d.outcome.sides.some((s) => s.crossed)) continue;
      const seven = decide(7)(d.input, d.seed);
      const dealbreakers = (x: typeof seven) => x.outcome.sides.map((s) => s.dealbreaker_hit);

      if (JSON.stringify(dealbreakers(seven)) !== JSON.stringify(dealbreakers(d))) continue;
      expect(d.outcome).toEqual(seven.outcome);
      expect(d.trace).toEqual({ ...seven.trace, engine_version: 8 });
      same++;
    }

    expect(same).toBeGreaterThan(v8.length * 0.7);
  });

  it("where someone does, only the dealbreaker's own terms move, by CROSSED_COST of a sheet's", () => {
    for (const d of crossedDates) {
      const without = decide(8)({ ...d.input, crossings: undefined }, d.seed);
      const sheets = without.outcome.sides.filter((s) => s.dealbreaker_hit).length;
      const [mine, theirs] = d.outcome.sides;
      const onSheet = (mine.crossed ? mine : theirs).dealbreaker_hit !== null;

      for (const key of ["chemistry", "attraction", "trust", "awkwardness"] as const) {
        const { dealbreakers: cost, ...rest } = d.trace!.terms[key];
        const { dealbreakers: before, ...others } = without.trace!.terms[key];
        expect(rest).toEqual(others);

        // Someone whose sheet already trips it does it too, and it costs what it did.
        if (onSheet) expect(cost).toBe(before);
        else if (sheets === 0) expect(before).toBeCloseTo(0);
      }
    }

    // Done without being on the sheet: the same four costs, scaled.
    const one = crossedDates.find((d) => d.outcome.sides.every((s) => !s.dealbreaker_hit))!.trace!.terms;
    const full = onTheSheet();

    for (const key of ["chemistry", "attraction", "trust", "awkwardness"] as const) expect(one[key].dealbreakers / full[key].dealbreakers).toBeCloseTo(CROSSED_COST, 1);
  });

  it("the score is still the one its own numbers give", () => {
    for (const d of crossedDates.slice(0, 200)) {
      const { variables: v, sides } = d.outcome;
      const finals = { chemistry: v.chemistry.final, attraction: v.attraction.final, trust: v.trust.final, awkwardness: v.awkwardness.final };
      const again = endingScore(d.input.a.strategy, finals, sides.filter(tripped).length, 8);
      // (The trace keeps one decimal.)
      expect(Math.abs(again.rel - d.trace!.margin)).toBeLessThan(0.051);
    }
  });

  it("says so in the trace, without a word of the dealbreaker", () => {
    for (const d of crossedDates.slice(0, 200)) {
      const side = d.outcome.sides[0].crossed ? "a" : "b";
      expect(d.trace!.reasons).toContain(`crossed:${side}`);
      expect(d.trace!.reasons).toContain(`dealbreaker:${side}`);
      expect(JSON.stringify(d.trace)).not.toContain((side === "a" ? d.input.a : d.input.b).sheet.dealbreaker);
    }

    expect(v8.filter((d) => !d.outcome.sides.some((s) => s.crossed)).every((d) => !d.trace!.reasons.some((r) => r.startsWith("crossed:")))).toBe(true);
  });

  it("and leaves the bonus question alone, which everybody reads before the date airs", () => {
    // "Who gets rejected?" is never asked of a second date, so asked of every crossing it would say which ending is out.
    const done = crossedDates.filter((d) => d.outcome.sides.every((s) => !s.dealbreaker_hit));
    expect(done.length).toBeGreaterThan(200);
    expect(new Set(done.map((d) => d.outcome.drama_question))).toEqual(new Set(["leaves_first"]));
    const rejections = (dates: typeof v8) => dates.filter((d) => d.outcome.drama_question === "rejected").length / dates.length;
    expect(rejections(v8)).toBeLessThan(0.02);
    // On a date that goes wrong over it, the one it was done to leaves first: the one who may walk out (lib/ending-detail.ts).
    const badly = done.filter((d) => d.outcome.ending === "disaster");
    expect(badly.length).toBeGreaterThan(60);

    for (const { input, outcome } of badly) {
      const wronged = outcome.sides[0].crossed ? "a" : "b";
      expect(outcome.drama_answer).toBe(wronged);
      expect([wronged, null]).toContain(walkOutSide({ ending: outcome.ending, seed: outcome.seed, sides: outcome.sides }));
      expect(input.crossings![wronged]).toBe(true);
    }

    // On the others it stays the numbers' to say.
    expect(new Set(done.filter((d) => d.outcome.ending !== "disaster").map((d) => d.outcome.drama_answer)).size).toBe(3);
  });
});

describe("engine v8: the season's endings", () => {
  it("a date where it happens still goes any of three ways", () => {
    const mix = mixOf(crossedDates, (input, seed) => decide(8)(input, seed).outcome.ending);
    expect(mix.second_date).toBeGreaterThan(0.12);
    expect(mix.friends).toBeGreaterThan(0.25);
    expect(mix.disaster).toBeGreaterThan(0.3);
    expect(mix.disaster).toBeLessThan(0.55);
  });

  it("and all of them together stay in the show's bands: 40-50% second dates, 25-35% friends, 20-30% disasters", () => {
    const mix = mixOf(booked, (input, seed) => deterministicEngine.decide(input, seed, 8).ending);
    expect(mix.second_date).toBeGreaterThanOrEqual(0.4);
    expect(mix.second_date).toBeLessThanOrEqual(0.5);
    expect(mix.friends).toBeGreaterThanOrEqual(0.25);
    expect(mix.friends).toBeLessThanOrEqual(0.35);
    expect(mix.disaster).toBeGreaterThanOrEqual(0.2);
    expect(mix.disaster).toBeLessThanOrEqual(0.3);
  });
});

describe("engine v8: a dealbreaker about what someone doesn't do", () => {
  const presence = (sheet: Pick<CharacterSheet, "traits" | "bio">) => `${sheet.traits.join(" ")} ${sheet.bio}`;

  it("isn't tripped by someone who does it", () => {
    const asks = presence({ traits: ["asks questions", "warm", "tall"], bio: "Interviews people for a living and asks questions all day." });
    expect(dealbreakerTrip("People who never ask questions", asks, 7)).not.toBeNull();
    expect(dealbreakerTrip("People who never ask questions", asks, 8)).toBeNull();
    const cooks = presence({ traits: ["cooks dinner", "calm", "neat"], bio: "Cooks dinner for the whole street on Fridays." });
    expect(dealbreakerTrip("Someone who refuses to cook dinner", cooks, 8)).toBeNull();
    // (A curly apostrophe is still a "doesn't".)
    expect(dealbreakerTrip("Anyone who doesn’t cook dinner", cooks, 8)).toBeNull();
  });

  it("is still tripped by what it does say, before the \"not\" or in the next clause", () => {
    const hums = presence({ traits: ["whistles", "bold", "restless"], bio: "Hums on the stairs and whistles in the lift." });
    expect(dealbreakerTrip("Anyone who whistles and hums", hums, 8)).not.toBeNull();
    expect(dealbreakerTrip("People who never tip, or anyone who whistles and hums", hums, 8)).not.toBeNull();
    expect(dealbreakerTrip("Anyone who whistles and hums and never stops", hums, 8)).not.toBeNull();
  });

  it("needs no less of the other than it did before the \"not\" was read: one shared word isn't the thing itself", () => {
    const walks = presence({ traits: ["talks to strangers", "calm", "tall"], bio: "Walks to the harbour every morning." });

    for (const line of ["Someone who walks past a busker and never tips", "A person who walks ahead and doesn't wait"]) {
      expect(dealbreakerTrip(line, walks, 7), line).toBeNull();
      expect(dealbreakerTrip(line, walks, 8), line).toBeNull();
    }

    // "Never calls or writes" says no to both.
    const writes = presence({ traits: ["writes postcards", "warm", "neat"], bio: "Writes postcards to everyone she meets." });
    expect(dealbreakerTrip("People who never call or write postcards", writes, 8)).toBeNull();
  });
});

/** The four numbers' terms on a date where one dealbreaker is tripped by the other's sheet, and nobody was booked to do one. */
function onTheSheet() {
  const side = (over: Partial<CharacterSheet>): SideSetup => ({
    sheet: { name: "One", age: 30, bio: "Mends clocks.", traits: ["patient", "tall", "neat"], want: "A long walk", dealbreaker: "Karaoke microphones", house: false, ...over },
    signals: V4_TYPICAL_SIGNALS,
    autonomy: "balanced",
    strategy: "genuine_chemistry",
    agendaId: AGENDA_IDS[0],
    note: null,
    gameBudget: 25,
  });

  const { outcome, trace } = decide(8)({ a: side({}), b: side({ name: "Two", bio: "Carries karaoke microphones in the car.", dealbreaker: "Cold soup" }) }, 7);
  expect(outcome.sides.map((s) => s.dealbreaker_hit !== null)).toEqual([true, false]);

  return trace!.terms;
}

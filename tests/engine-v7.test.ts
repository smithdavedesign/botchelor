/**
 * Engine v7 (#2906): a want met on what it means. Under v6 the house cast's wants (little scenes, not keywords) were met
 * on a few percent of their dates; v7 also meets one on a shared theme with what the other is, counting half.
 */
import { describe, expect, it } from "vitest";
import { deterministicTraced, seedFrom, wantMet, CURRENT_ENGINE_VERSION, type CharacterSheet, type DateInput, type DateSignals, type EngineVersion, type SideSetup } from "@/lib/engine";
import { baseSignals, sheetSignals } from "@/lib/temperament";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { randomOcs, roleLine, RANDOM_OC_GENRES } from "@/lib/random-oc";
import { AGENDA_IDS } from "@/lib/rules";
import { mixOf, sampleDates } from "./engine-sample";

type C = { sheet: CharacterSheet; signals: DateSignals };
const house: C[] = HOUSE_CHARACTERS.map((c) => ({
  sheet: { name: c.name, age: c.age, bio: c.bio, traits: c.traits, want: c.want, dealbreaker: c.dealbreaker, house: true, appearance: c.appearance },
  signals: c.signals,
}));
// Agent-style sheets from the random character generator, soul-less (the usual agent-made sheet).
const agents: C[] = RANDOM_OC_GENRES.flatMap((genre) =>
  [1, 3].flatMap((k) =>
    randomOcs({ genre, batch: k * 7 }).map((oc) => ({
      sheet: { name: oc.name, age: oc.age ?? 30, bio: roleLine(oc), traits: [...oc.traits], want: oc.want, dealbreaker: oc.dealbreaker, house: false },
      signals: baseSignals(null, null, sheetSignals({ traits: [...oc.traits] })),
    })),
  ),
);
const side = (c: C, s: number): SideSetup => ({ sheet: c.sheet, signals: c.signals, autonomy: "balanced", strategy: "genuine_chemistry", agendaId: AGENDA_IDS[s % AGENDA_IDS.length], note: null, gameBudget: 25 });

function firstDates(as: C[], bs: C[], version: EngineVersion) {
  const tally = { second_date: 0, friends: 0, disaster: 0 };
  let wants = 0;
  let n = 0;
  for (const a of as)
    for (const b of bs)
      for (let s = 0; s < 4; s++) {
        const input: DateInput = { a: side(a, s), b: side(b, s + 3) };
        const { outcome, trace } = deterministicTraced(input, seedFrom("v7", a.sheet.name, b.sheet.name, s), version);
        tally[outcome.ending]++;
        wants += trace?.counts.wants_met ?? 0;
        n++;
      }
  return { second_date: tally.second_date / n, friends: tally.friends / n, disaster: tally.disaster / n, wants: wants / n };
}

describe("engine v7: wants met on meaning", () => {
  it("is what new dates are decided with", () => {
    expect(CURRENT_ENGINE_VERSION).toBe(7);
  });

  it("meets a want on a shared theme, with the other side's word, and only from v7", () => {
    const witty = { traits: ["witty", "warm", "loyal"], bio: "Runs a ferry.", want: "A long walk" };
    expect(wantMet("Someone who laughs at the wrong moment too", witty, 7)).toEqual({ cue: "witty", how: "theme" });
    expect(wantMet("Someone who laughs at the wrong moment too", witty, 6)).toBeNull();
    // A shared word is still a whole meet.
    expect(wantMet("Someone loyal", witty, 7)).toEqual({ cue: "loyal", how: "word" });
    // What the other *wants* doesn't meet a want on a theme: what they are does.
    expect(wantMet("Someone who cooks", { traits: ["shy", "tall", "calm"], bio: "Accountant.", want: "Someone who bakes" }, 7)).toBeNull();
  });

  it("reads a negation as no theme (\"doesn't ask where next\" isn't a want for curiosity)", () => {
    const curious = { traits: ["curious", "bold", "neat"], bio: "Interviews people for a living.", want: "x" };
    expect(wantMet("Someone who asks a follow-up question", curious, 7)?.how).toBe("theme");
    expect(wantMet("Someone who doesn't ask where next", curious, 7)).toBeNull();
  });

  it("meets the house cast's wants far more often on agents' first dates, with more second dates and no more disasters", () => {
    const v6 = firstDates(agents, house, 6);
    const v7 = firstDates(agents, house, 7);
    expect(v6.wants).toBeLessThan(0.12);
    expect(v7.wants).toBeGreaterThan(0.25);
    expect(v7.second_date).toBeGreaterThan(v6.second_date);
    expect(v7.disaster).toBeLessThanOrEqual(v6.disaster);
  });

  it("keeps the production-shaped spread clear of v3's rosy 60% second dates", () => {
    const sample = sampleDates(3000);
    const v7 = mixOf(sample, (input, seed) => deterministicTraced(input, seed, 7).outcome.ending);
    const v6 = mixOf(sample, (input, seed) => deterministicTraced(input, seed, 6).outcome.ending);
    expect(v7.second_date).toBeGreaterThanOrEqual(v6.second_date);
    expect(v7.second_date).toBeLessThanOrEqual(0.56);
    expect(v7.disaster).toBeGreaterThanOrEqual(0.12);
  });

  it("decides exactly as v6 when no want is met on a theme", () => {
    let checked = 0;
    for (const a of house)
      for (const b of house) {
        if (a === b) continue;
        if ([wantMet(a.sheet.want, b.sheet, 7), wantMet(b.sheet.want, a.sheet, 7)].some((m) => m?.how === "theme")) continue;
        const input: DateInput = { a: side(a, 0), b: side(b, 1) };
        for (const seed of [1, 2, 3]) expect(deterministicTraced(input, seed, 7).outcome).toEqual(deterministicTraced(input, seed, 6).outcome);
        checked++;
      }
    expect(checked).toBeGreaterThan(20);
  });
});

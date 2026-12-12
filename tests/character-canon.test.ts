import { describe, expect, it } from "vitest";
import { CANON_SIGNAL_CAP, canonDelta, ceremonyCanon, characterCanonOn, type CeremonyFacts } from "@/lib/character-canon";
import { effectiveSignals } from "@/lib/character";
import { MEMORY_SIGNAL_CAP, type CharacterMemory } from "@/lib/memory";

const facts = (over: Partial<CeremonyFacts> = {}): CeremonyFacts => ({
  season_id: "2026-12-01",
  season_word: "Season 3",
  held_on: "2026-12-06",
  held_at: "2026-12-06T23:00:00.000Z",
  week: 1,
  finale: false,
  lead_name: "Teo Marchetti",
  remaining: ["a", "b", "c"],
  eliminated: ["d", "e"],
  saved: "b",
  date_rose: "a",
  final_rose: null,
  ...over,
});

describe("a character's canon (lib/character-canon.ts)", () => {
  it("writes one row for what happened to each suitor at a ceremony", () => {
    const rows = ceremonyCanon(facts());
    expect(rows.map((r) => [r.character_id, r.kind])).toEqual([["a", "date_rose"], ["b", "saved"], ["c", "rose"], ["d", "sent_home"], ["e", "sent_home"]]);
    expect(rows.find((r) => r.character_id === "d")!.line).toBe("Season 3, week 1: sent home by Teo at the rose ceremony.");
    expect(rows.every((r) => r.source === "ceremony:2026-12-06" && r.at === "2026-12-06T23:00:00.000Z")).toBe(true);
  });

  it("writes the final rose and the runner-up at a finale", () => {
    const rows = ceremonyCanon(facts({ finale: true, week: 4, remaining: ["a"], eliminated: ["b"], final_rose: "a", saved: null, date_rose: null }));
    expect(rows.map((r) => [r.character_id, r.kind])).toEqual([["a", "final_rose"], ["b", "runner_up"]]);
    expect(rows[0].line).toBe("Season 3: got Teo's final rose.");
  });

  it("keeps the canon's move small however much history there is", () => {
    const many = Array.from({ length: 30 }, () => ({ effect: { guardedness: 0.05, openness: -0.02 } }));
    expect(canonDelta(many)).toEqual({ guardedness: CANON_SIGNAL_CAP, openness: -CANON_SIGNAL_CAP });
    expect(canonDelta([])).toEqual({});
    expect(canonDelta([{ effect: { warmth: 0.01 } }, { effect: { warmth: 0.02 } }])).toEqual({ warmth: 0.03 });
  });

  it("shares the one cap with what a character's dates taught it", () => {
    const base = { warmth: 0.5, openness: 0.5, guardedness: 0.5, humor: 0.5 };
    const learned = { signal_delta: { guardedness: 0.12 } } as unknown as CharacterMemory;
    expect(effectiveSignals(base, null, { guardedness: 0.05 }).guardedness).toBeCloseTo(0.55);
    expect(effectiveSignals(base, learned, { guardedness: 0.08 }).guardedness).toBeCloseTo(0.5 + MEMORY_SIGNAL_CAP);
    expect(effectiveSignals(base, learned).guardedness).toBeCloseTo(0.62);
  });

  it("is on unless CHARACTER_CANON=0", () => {
    expect(characterCanonOn({})).toBe(true);
    expect(characterCanonOn({ CHARACTER_CANON: "0" })).toBe(false);
  });
});

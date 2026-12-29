// "↻ Again…" is one piece in both products (lib/redraw.ts, app/stage/Again.tsx; David, 2026-11-24: "the products should
// feel the same so it isn't a jarring change from sfw to the after dark"): the same choices, in the same order and words,
// with each product's own instructions behind them.
import { describe, expect, it } from "vitest";
import { REDRAW_ASKS, REDRAW_PRESETS } from "@/lib/adult/step-in-shared";
import { SHOW_REDRAW_ASKS } from "@/lib/companion-prompt";
import { REDRAW_CHOICES, REDRAW_PRESET_IDS, REDRAW_TEXT_MAX, redrawAsk, redrawChoicesFor, redrawWords, redrawWordsProblem } from "@/lib/redraw";

describe("↻ Again… in both products", () => {
  it("offers the same choices, in the same order and words, with each product's own instructions", () => {
    expect(REDRAW_PRESETS.map((p) => [p.id, p.label])).toEqual(REDRAW_CHOICES.map((c) => [c.id, c.label]));
    expect(REDRAW_PRESET_IDS).toEqual(["slower", "teasing", "bolder", "softer", "shorter", "talk"]);
    for (const id of REDRAW_PRESET_IDS) {
      for (const asks of [SHOW_REDRAW_ASKS, REDRAW_ASKS]) {
        expect(asks[id].ask.length).toBeGreaterThan(10);
        expect(asks[id].spoken.length).toBeGreaterThan(10);
      }
    }
    // The show's are its own: nothing of After Dark's "how far they have already taken things".
    for (const a of Object.values(SHOW_REDRAW_ASKS)) expect(`${a.ask} ${a.spoken}`).not.toMatch(/taken things|wicked/);
  });

  it("offers More talk only where a reply has narration to trade for it", () => {
    expect(redrawChoicesFor({ talk: true }).map((c) => c.id)).toEqual(REDRAW_PRESET_IDS);
    expect(redrawChoicesFor({ talk: false }).map((c) => c.id)).not.toContain("talk");
  });

  it("holds a person's own words to one line, a short length and plain words", () => {
    expect(redrawWords("  more   of\nthe bread ")).toBe("more of the bread");
    expect(redrawWords(undefined)).toBe("");
    expect(redrawWordsProblem("x".repeat(REDRAW_TEXT_MAX))).toBeNull();
    expect(redrawWordsProblem("x".repeat(REDRAW_TEXT_MAX + 1))?.message).toMatch(/under 120 characters/);
    expect(redrawWordsProblem("{be louder}")?.message).toMatch(/without braces/);
  });

  it("tells the writer the choice's sentence (the spoken one for a reply said aloud), then their words as theirs", () => {
    expect(redrawAsk(SHOW_REDRAW_ASKS, { preset: "shorter" })).toBe(SHOW_REDRAW_ASKS.shorter.ask);
    expect(redrawAsk(SHOW_REDRAW_ASKS, { preset: "shorter", spoken: true })).toBe(SHOW_REDRAW_ASKS.shorter.spoken);
    expect(redrawAsk(SHOW_REDRAW_ASKS, { preset: "softer", words: 'say "please"' })).toBe(`${SHOW_REDRAW_ASKS.softer.ask}; in their own words, "say 'please'"`);
    expect(redrawAsk(SHOW_REDRAW_ASKS, { words: "  " })).toBe("");
  });
});

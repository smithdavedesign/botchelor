// The level between you is one piece in both products (lib/bond.ts, app/stage/Bond.tsx; David, 2026-11-28: the show's
// companion should feel the same as After Dark's Step in, "so it isn't a jarring change from sfw to the after dark"):
// the same levels, worth, chip and once-only line, with each product's own words for its character.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as stepIn from "@/lib/adult/step-in-bond";
import {
  BOND_DAY_MAX,
  BOND_LEVELS,
  BOND_WORTH,
  bondLevel,
  bondLevelName,
  bondNameInSentence,
  bondPromptLineFor,
  bondReachedLine,
  bondSinceWords,
  bondView,
  NO_BOND_SINCE,
} from "@/lib/bond";
import { companionBondLine, SHOW_BOND_NEVER_FASTER, SHOW_BOND_VOICE } from "@/lib/companion-prompt";
import { CATALOGS } from "@/lib/i18n/catalogs";
import { translator } from "@/lib/i18n/translate";

const ROOT = join(__dirname, "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const known = (level: number, since: Partial<typeof NO_BOND_SINCE>, kept = false) => ({ level, since: { ...NO_BOND_SINCE, ...since }, kept });

describe("one level in both products", () => {
  it("is the same levels, worth and view in Step in as on the show", () => {
    expect(stepIn.BOND_LEVELS).toBe(BOND_LEVELS);
    expect(stepIn.BOND_WORTH).toBe(BOND_WORTH);
    expect(stepIn.bondView).toBe(bondView);
    expect(BOND_LEVELS.map((l) => l.name)).toEqual(["Strangers", "Acquainted", "Familiar", "At ease", "Close", "Confidants"]);
    // No single day adds two levels, in either product.
    expect(BOND_DAY_MAX).toBeLessThan(BOND_LEVELS[2].at);
    expect(bondLevel(BOND_DAY_MAX)).toBe(2);
  });

  it("says its words in the page's language, and in English by default", () => {
    const es = translator(CATALOGS.es.client);
    expect(bondSinceWords({ ...NO_BOND_SINCE, days: 3, lines: 1, voices: 2 }, undefined, { days: "days" })).toEqual(["3 days", "1 line", "2 voice notes"]);
    expect(bondSinceWords({ ...NO_BOND_SINCE, days: 1, showDays: 4 })).toEqual(["1 evening", "4 days on the show"]);
    const said = bondSinceWords({ ...NO_BOND_SINCE, days: 3, lines: 1 }, es, { days: "days" });
    expect(said).toHaveLength(2);
    expect(said[0]).toContain("3");
    expect(said[0]).not.toBe("3 days");
    expect(bondReachedLine("Juniper", 4)).toBe("You and Juniper are now at ease.");
    expect(bondReachedLine("Juniper", 4, es)).toContain("Juniper");
    expect(bondReachedLine("Juniper", 4, es)).not.toBe("You and Juniper are now at ease.");
    for (const level of [1, 2, 3, 4, 5, 6]) {
      for (const [lang, c] of Object.entries(CATALOGS)) {
        expect(bondLevelName(level), String(level)).toBe(BOND_LEVELS[level - 1].name);
        expect(bondNameInSentence(level, translator(c.client)), `${lang} ${level}`).not.toBe(bondNameInSentence(level));
      }
    }
  });
});

describe("what the character is told", () => {
  it("on the show: nothing on a first day, then how long they've talked, ending on the show's PG sentence", () => {
    expect(companionBondLine(known(1, {}))).toBeNull();
    expect(companionBondLine(known(2, { days: 1, lines: 20 }))).toBeNull();
    expect(companionBondLine(known(3, { days: 4, lines: 40 }))).toBe(
      `You two have talked on four different days: you're familiar with each other: you know how they talk, and there's a joke or two between you. ${SHOW_BOND_NEVER_FASTER}`,
    );
    expect(companionBondLine(known(2, {}, true))).toContain("You two have talked before: you remember them, and you don't start from nothing");
    expect(companionBondLine(known(4, { days: 9 }), { roleplay: true })).toMatch(/In a roleplay the role comes first/);
    expect(SHOW_BOND_NEVER_FASTER).toContain("never a reason to be more forward");
    expect(SHOW_BOND_NEVER_FASTER).toContain("keep it PG and kind");
    for (let level = 2; level <= BOND_LEVELS.length; level++) {
      const line = companionBondLine(known(level, { days: 5 }))!;
      expect(line, String(level)).toContain(SHOW_BOND_NEVER_FASTER);
      // Nothing of After Dark's: no limits, no will, no "further".
      expect(line, String(level)).not.toMatch(/their limits|your own will|further/);
      expect(line.replace(SHOW_BOND_NEVER_FASTER, ""), String(level)).not.toMatch(/\b(faster|further|more|allowed|ready for)\b/i);
    }
  });

  it("in Step in: unchanged, and time on the show counts as time before a first scene", () => {
    expect(stepIn.bondPromptLine(known(2, { days: 1, scenes: 1 }))).toBeNull();
    expect(stepIn.bondPromptLine(known(3, { days: 1, scenes: 1, showDays: 6 }))).toBe(
      `You two have spent time together before: you're familiar with each other: you know how they talk, and there's a joke or two between you. ${stepIn.BOND_NEVER_FASTER}`,
    );
    // Each product's own sentence, through the same machinery.
    expect(bondPromptLineFor(SHOW_BOND_VOICE, known(4, { days: 9 }))).not.toContain(stepIn.BOND_NEVER_FASTER);
    expect(bondPromptLineFor(stepIn.STEP_IN_BOND_VOICE, known(4, { days: 9 }))).toContain("nine evenings");
  });
});

describe("in both pages", () => {
  it("is the shared chip and line, in the header and under the newest reply", () => {
    const chat = read("app/companion/[id]/CompanionChat.tsx");
    const scene = read("app/after-dark/step-in/[id]/StepInBond.tsx");
    for (const src of [chat, scene]) expect(src).toContain('from "@/app/stage/Bond"');
    expect(chat).toMatch(/<BondChip bond=\{view\.bond\}[^>]*attr="companion-bond"/);
    expect(chat).toMatch(/<BondReached bond=\{view\.bond\}[^>]*attr="companion-bond"/);
    // The chip under the header, the line after the thread and before the newest reply's row (as Step in has them).
    expect(chat.indexOf("<BondChip")).toBeGreaterThan(chat.indexOf("</header>"));
    expect(chat.indexOf("<BondReached")).toBeGreaterThan(chat.indexOf('<ol className="chat-thread'));
    expect(chat.indexOf("<BondReached")).toBeLessThan(chat.indexOf("data-companion-under"));
    // Styled once, in the stage kit, with the site's own tokens (After Dark maps them to its night palette).
    const css = read("app/ux/stage.css");
    expect(css).toContain(".stage-bond {");
    expect(css).toContain(".stage-bond-up {");
    expect(read("app/ux/after-dark.css")).not.toMatch(/\.ad-si-bond(?!-up)/);
  });
});

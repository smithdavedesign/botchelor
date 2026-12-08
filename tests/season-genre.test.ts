/**
 * The week as the dating-show genre runs it (2026-12-08, Dave "do all 6"): the date rose, the audience's save, the
 * two-on-one and the date cards, the cocktail party's pair, the "next week on" preview and the final rose. Pure.
 */
import { describe, expect, it } from "vitest";
import { ceremonyPlan, finalRoseOf, nextWeekLine, type Verdict } from "@/lib/ceremony";
import { revealSteps } from "@/lib/ceremony-night";
import { inDanger } from "@/lib/cocktail-party";
import { dateCards, twoOnOneDayFor, twoOnOneOutcome } from "@/lib/date-cards";
import { seasonFormat } from "@/lib/season-format";

const v = (suitor: string, score: number, best: Verdict["best"] = null, dates = score < 0 ? 0 : 1): Verdict => ({ suitor, score, see_again: 0, dates, worst: null, best });
const second = { ending: "second_date" as const, venue: null };
// Worst first, as leadVerdicts orders them.
const verdicts = [v("d", -1), v("c", 0), v("b", 1), v("a", 3, second)];
const base = { suitors: ["a", "b", "c", "d"], verdicts, tally: new Map<string, number>(), ballot: ["a", "b", "c", "d"], bombshell: new Set<string>(), goCount: 2 };
const BOTCHELOR = seasonFormat("botchelor");
const DEC = new Date("2026-12-08T12:00:00Z");

describe("the ceremony's plan (lib/ceremony.ts ceremonyPlan)", () => {
  it("the date rose is safe and the lead's worst go home; with no votes nobody is saved", () => {
    expect(ceremonyPlan(base)).toEqual({ date_rose: "a", saved: null, bombshell: [], gone: ["d", "c"] });
  });
  it("the audience's save keeps its pick, among those not already safe", () => {
    const tally = new Map([["a", 9], ["c", 2]]);
    expect(ceremonyPlan({ ...base, tally })).toEqual({ date_rose: "a", saved: "c", bombshell: [], gone: ["d", "b"] });
  });
  it("safety gives way when too few would be left to send home", () => {
    const tally = new Map([["c", 1]]);
    expect(ceremonyPlan({ ...base, suitors: ["a", "c", "d"], verdicts: [v("d", -1), v("c", 0), v("a", 3, second)], tally, goCount: 2 }).gone).toHaveLength(2);
  });
  it("the two-on-one's winner holds the rose; its loser goes first and the audience can't save them", () => {
    const tally = new Map([["b", 5]]);
    const plan = ceremonyPlan({ ...base, tally, twoOnOne: { kept: "c", sent: "b" } });
    expect(plan).toEqual({ date_rose: "c", saved: null, bombshell: [], gone: ["b", "d"] });
  });
});

describe("the two-on-one and the date cards (lib/date-cards.ts)", () => {
  it("falls on the Wednesday before a ceremony, never in week one or on the finale", () => {
    expect(twoOnOneDayFor(BOTCHELOR, "2026-12-06", DEC)).toBeNull();
    expect(twoOnOneDayFor(BOTCHELOR, "2026-12-13", DEC)).toBe("2026-12-09");
    expect(twoOnOneDayFor(BOTCHELOR, "2026-12-27", DEC)).toBeNull();
  });
  it("is decided once both dated: the worse date goes home", () => {
    expect(twoOnOneOutcome([v("x", 0), v("y", 3)])).toEqual({ sent: "x", kept: "y" });
    expect(twoOnOneOutcome([v("x", -1), v("y", 3)])).toBeNull();
  });
  it("lists who has had their one-on-one this week", () => {
    expect(dateCards(["a", "b"], new Set(["b"]))).toEqual([{ id: "a", dated: false }, { id: "b", dated: true }]);
  });
});

describe("the rest of the week", () => {
  it("the cocktail party seats the two in the most danger", () => {
    expect(inDanger(verdicts)).toEqual(["d", "c"]);
    expect(inDanger([v("a", 1)])).toBeNull();
  });
  it("the final rose goes to the better last week, the season breaking a tie", () => {
    expect(finalRoseOf([v("x", 3), v("y", 1)], [v("x", 2), v("y", 5)])).toBe("x");
    expect(finalRoseOf([v("x", 1), v("y", 1)], [v("x", 2), v("y", 5)])).toBe("y");
  });
  it("the preview names the next week's twist and who faces it, never an ending", () => {
    const week = BOTCHELOR.twists.find((t) => t.week > 1);
    if (week) expect(nextWeekLine(BOTCHELOR, week.week, ["Ana", "Bo", "Cy"])).toBe(`Next week on ${BOTCHELOR.title}: ${week.tease} Ana, Bo and Cy all want the last rose.`);
    expect(nextWeekLine(BOTCHELOR, 2, ["Ana"])).toBeNull();
  });
  it("the reveal shows who is safe before the roses, and gives them none", () => {
    const face = (id: string) => ({ id, name: id, hue: null, portrait: null, house: false });
    const steps = revealSteps({ held_on: "2026-12-13", week: 2, finale: false, lines: ["Sunday night.", "a already holds a rose"], kept: [face("a"), face("b"), face("c")], voted_out: null, no_vote: true, lead_out: face("d"), final_rose: null, runners_up: [], exits: [], date_rose: face("a"), saved: face("b") });
    expect(steps.filter((s) => s.kind === "safe").map((s) => (s as { face: { id: string } }).face.id)).toEqual(["a", "b"]);
    expect(steps.some((s) => s.kind === "rose" && (s.face.id === "a" || s.face.id === "b"))).toBe(false);
  });
});

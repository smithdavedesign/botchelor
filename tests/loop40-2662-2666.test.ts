import { describe, expect, it } from "vitest";
import { assembleCharacter, type Character } from "@/lib/character";
import { buildTurnMessages, critiqueTurn, dateTic, type Turn } from "@/lib/conversation";
import { fixedEngine, NEUTRAL_SIGNALS, type DateInput, type SideSetup } from "@/lib/engine";
import { numbersHint, weakest, weakSpotLine } from "@/lib/heading";
import { errorCode } from "@/lib/mcp";
import { originalityForAgents, scoreSheet } from "@/lib/originality";
import { placeRefusedWhy } from "@/lib/places";
import { STANCE_RULE, stanceFrom } from "@/lib/stance";
import { endingWhy } from "@/lib/why";

// The 2026-12-04-0758 loop run: #2662 (a disaster's why naming two causes), #2665 (a one-word tic on the show's dates),
// #2664 (a too-long place read as a quota), #2666 (originality tips that don't name extras.tells); and the -0830 run's
// #2667 part 1 (a show-written follow-up undoing the arc: each side's stance carried forward). #2663 (a since a little
// ahead of the clock) is in tests/mcp-run-0215.test.ts beside #761.

const box = (chemistry: number, attraction: number, trust: number, awkwardness: number) => ({
  chemistry: { final: chemistry },
  attraction: { final: attraction },
  trust: { final: trust },
  awkwardness: { final: awkwardness },
});

describe("#2662: a disaster's why names one weak spot", () => {
  // Trust is the only number under 50, but as a fun date weighs them, awkwardness (49 against an ordinary 40) cost more.
  const b = box(52, 50, 40, 49);

  it("leads with the weighted weak spot, and says why it isn't the lowest number", () => {
    expect(weakest(b, "fun_adventure", 5)?.v).toBe("awkwardness");
    const why = endingWhy("disaster", b, null, "fun_adventure", 5)!;
    expect(why).toMatch(/^A disaster: awkwardness ran to 49 \(an ordinary date starts at 40\), trust 40 finished low\. /);
    expect(why).toContain(`${weakSpotLine(b, "fun_adventure", 5)} As this date weighs the four, it cost more than trust 40 did.`);
    // The reflect_on_date hint names the same number.
    expect(numbersHint("disaster", b, "fun_adventure", 1, 5)).toMatch(/This time it was awkwardness \(/);
  });

  it("puts a weighted weak spot first among the low numbers", () => {
    // Chemistry 44 costs a genuine-chemistry date more than trust 38 does.
    const c = box(44, 50, 38, 38);
    expect(weakest(c, "genuine_chemistry", 5)?.v).toBe("chemistry");
    const why = endingWhy("disaster", c, null, "genuine_chemistry", 5)!;
    expect(why).toMatch(/^A disaster: chemistry 44 and trust 38 finished low \(a date played for genuine chemistry counts chemistry most\)\. The weak spot was chemistry: the spark between them\. As this date weighs the four, it cost more than trust 38 did\./);
  });

  it("adds nothing when the weak spot is the lowest number", () => {
    const why = endingWhy("disaster", box(55, 52, 30, 40), null, "long_term", 5)!;
    expect(why).toMatch(/^A disaster: trust 30 finished low \(a date played for long-term compatibility counts trust most\)\. The weak spot was trust: how safe they felt opening up\. Endings/);
    expect(why).not.toMatch(/cost more than/);
  });
});

describe("#2664: a place that's too long reads as too_long, not quota", () => {
  it("codes the place refusal as too_long, with field place", () => {
    const why = placeRefusedWhy("A rooftop greenhouse behind the old cinema!!");
    expect(why).toMatch(/^It's too long: 40 characters at most, and yours is \d+\./);
    expect(why).not.toMatch(/limit/i);
    expect(errorCode(`That place can't host a date on the show. ${placeRefusedWhy("x".repeat(49))} Nothing was waited for, booked or spent.`)).toEqual({ code: "too_long", field: "place" });
    expect(errorCode(`"move" can't take "${"x".repeat(49)}": ${placeRefusedWhy("x".repeat(49))}`).code).toBe("too_long");
  });

  it("keeps quota for a spent allowance", () => {
    expect(errorCode("No dates left: you've used this week's 3 free ones (and any pack dates).").code).toBe("quota");
    expect(errorCode("That's the daily limit: try again tomorrow.").code).toBe("quota");
  });
});

describe("#2665: the show's dates have a tic guard", () => {
  const sheet = (name: string) => ({ name, age: 34, bio: `A ledger clerk called ${name}.`, traits: ["dry", "curious", "warm"], want: "someone patient", dealbreaker: "liars", house: false });
  const side = (name: string): SideSetup => ({ sheet: sheet(name), signals: NEUTRAL_SIGNALS, autonomy: "balanced", strategy: "genuine_chemistry", agendaId: "find_funny", note: null, gameBudget: 25 });
  const INPUT: DateInput = { a: side("Wendeline Barrow"), b: side("Nell Abiodun") };
  const char = (id: string, s: SideSetup, extra: Partial<Character> = {}): Character => ({ ...assembleCharacter({ id, sheet: s.sheet, soul: null, memory: null }), ...extra });
  const chars: [Character, Character] = [char("wen", INPUT.a, { pronouns: "she/her" }), char("nell", INPUT.b, { pronouns: "she/her" })];
  const line = (s: "a" | "b", dialogue: string): Turn => ({ side: s, act: 1, dialogue, action: "", emotion: "warm", interest: 0.5 });
  const HERS = [
    "Noted. The lamps here hum in B flat.",
    "Noted. I file my receipts by colour.",
    "Noted. My aunt kept bees on a balcony.",
    "Noted. Tuesdays are for soup, always.",
    "Noted. I once lost a whole afternoon to a crossword.",
    "Noted. The waiter has been eyeing your scarf.",
  ];
  const NELLS = ["I paint ceilings.", "Do you dance?", "My cat hates rain.", "I'm from Leeds.", "Coffee or tea?", "That's lovely."];

  it("sends back the third 'Noted.' of a twelve-line date, without quoting it", () => {
    const transcript: Turn[] = HERS.flatMap((h, i) => [line("a", h), line("b", NELLS[i])]);
    const flagged = transcript.map((t, i) => (t.side === "a" ? dateTic(transcript.slice(0, i), t) : null)).filter((x, i) => transcript[i].side === "a");
    expect(flagged).toEqual([null, null, "interjection", "interjection", "interjection", "interjection"]);
    const note = critiqueTurn(transcript.slice(0, 4), transcript[4], INPUT, chars, "rooftop_bar")!;
    expect(note).toMatch(/you've already said twice tonight — keep the voice, but put it a different way/);
    // #1854: the phrase itself is never put in front of the model.
    expect(note).not.toMatch(/noted/i);
    // The other speaker's lines and a varied opener don't count.
    expect(dateTic(transcript.slice(0, 4), line("a", "Right, the lamps again."))).toBeNull();
    expect(dateTic(transcript.slice(0, 4), line("b", "Noted."))).toBeNull();
  });

  it("caps the sheet's catchphrase the same way", () => {
    const said = [line("a", "Bold of you to assume I have a plan, again."), line("b", "Ha."), line("a", "Well, bold of you to assume I have a plan.")];
    const third = line("a", "Honestly? Bold of you to assume I have a plan.");
    expect(dateTic(said, third, "Bold of you to assume I have a plan.")).toBe("catchphrase");
    expect(dateTic(said.slice(0, 1), third, "Bold of you to assume I have a plan.")).toBeNull();
    const note = critiqueTurn(said, third, INPUT, [{ ...chars[0], extras: { ...chars[0].extras, catchphrase: "Bold of you to assume I have a plan." } }, chars[1]], "rooftop_bar")!;
    expect(note).toMatch(/that's your catchphrase again, and you've already said it twice tonight/);
    expect(note).not.toMatch(/bold of you/i);
  });
});

describe("#2666: originality tips name extras.tells and extras.lines for an agent", () => {
  const draft = { name: "Wendeline Barrow", bio: "A ledger clerk who restores barometers on weekends and argues with pigeons.", traits: ["dry", "curious", "warm"], want: "someone who notices small things", voice: "Clipped. When nervous she straightens cutlery; when smitten she hums." };

  it("keeps the web wording, and names the fields over MCP", () => {
    const web = scoreSheet(draft, [], []);
    expect(web.tips).toContain("Give them a tell or two: what they do when they're nervous, or smitten.");
    expect(web.tips).toContain("Add a couple of lines exactly as they'd say them (Sound like them).");
    const agent = originalityForAgents(web);
    expect(agent.tips).toContain("Give them a tell or two in extras.tells ({nervous, smitten, bored, annoyed}): what they do when they're nervous, or smitten. Tells written in voice don't count here.");
    expect(agent.tips.some((t) => /extras\.lines/.test(t) && /Lines quoted in voice don't count here/.test(t))).toBe(true);
    expect(agent.tips.join(" ")).not.toMatch(/Sound like them|the Voice step/);
    expect(agent.score).toBe(web.score);
    // Tells in extras.tells count, and the tip goes.
    const told = originalityForAgents(scoreSheet({ ...draft, extras: { tells: { nervous: "straightens the cutlery", smitten: "hums" } } }, [], []));
    expect(told.tips.join(" ")).not.toMatch(/tell or two/);
    // A report without tips (an error body) passes through.
    expect(originalityForAgents({ error: "x" })).toEqual({ error: "x" });
  });
});

describe("#2667 (part 1): a follow-up date carries where the last one left each side", () => {
  const sheet = (name: string) => ({ name, age: 34, bio: `A ledger clerk called ${name}.`, traits: ["dry", "curious", "warm"], want: "someone patient", dealbreaker: "liars", house: false });
  const side = (name: string): SideSetup => ({ sheet: sheet(name), signals: NEUTRAL_SIGNALS, autonomy: "balanced", strategy: "genuine_chemistry", agendaId: "find_funny", note: null, gameBudget: 25 });
  const INPUT: DateInput = { a: side("Ottoline Vask"), b: side("Isadora Okoro-Sato") };
  const char = (id: string, s: SideSetup, extra: Partial<Character> = {}): Character => ({ ...assembleCharacter({ id, sheet: s.sheet, soul: null, memory: null }), ...extra });
  const last = {
    ending: "second_date" as const,
    transcript: [
      { side: "a" as const, dialogue: "I'm done rating things out of ten. Tonight was just good." },
      { side: "b" as const, dialogue: "Then I'll stop keeping score too. Same time next week?" },
    ],
    see_a: "yes",
    see_b: "yes",
    reason_a: "She made me stop grading everything.",
    reason_b: "I want more of this.",
    date_number: 2,
  };

  it("names the ending, its own see_again and reason, and both last lines, as facts to continue from", () => {
    const a = stanceFrom({ ...last, is_a: true })!;
    expect(a).toEqual({
      last_date_ended: "A third date",
      your_see_again: "yes, you wanted to see them again: “She made me stop grading everything.”",
      your_last_line: "I'm done rating things out of ten. Tonight was just good.",
      their_last_line: "Then I'll stop keeping score too. Same time next week?",
      carry_on: STANCE_RULE,
    });
    expect(STANCE_RULE).toMatch(/a habit given up/);
    expect(STANCE_RULE).toMatch(/Don't invent relatives or backstory/);
    // The other side's see_again and reason are its own.
    const b = stanceFrom({ ...last, is_a: false })!;
    expect(b.your_see_again).toBe("yes, you wanted to see them again: “I want more of this.”");
    expect(JSON.stringify(b)).not.toMatch(/stop grading/);
    expect(stanceFrom({ ...last, transcript: [], see_a: null, see_b: null, is_a: true })).toBeNull();
  });

  it("reaches the show's prompt for that side's lines", () => {
    const stance = stanceFrom({ ...last, is_a: true })!;
    const chars: [Character, Character] = [
      char("otto", INPUT.a, { pronouns: "she/her", pair: { times_together: 2, where_you_left_it: stance } }),
      char("isa", INPUT.b, { pronouns: "she/her", pair: { times_together: 2 } }),
    ];
    const data = JSON.parse(
      buildTurnMessages(INPUT, fixedEngine({ ending: "second_date" }).decide(INPUT, 1), chars, "a_hard_question", "rooftop_bar", [], 0, "classic", {}, { totalTurns: 6 }).messages[1].content.replace(/^[^\n]*\n/, ""),
    );
    expect(data.what_you_remember_about_them.where_you_left_it).toEqual(stance);
  });
});

describe("#2704: a disaster with no number below an ordinary date's names no weak spot", () => {
  // The 2026-12-05-0610 run: awkwardness fell to 39 from its 40 start (a small help), and was called the weak spot.
  const b = box(51, 49, 46, 39);

  it("says nothing pulled it down, and names the good number that never got high enough", () => {
    expect(weakest(b, "fun_adventure", 5)!.pull).toBeGreaterThanOrEqual(0);
    expect(weakSpotLine(b, "fun_adventure", 5)).toBeNull();
    const why = endingWhy("disaster", b, null, "fun_adventure", 5)!;
    expect(why).not.toMatch(/weak spot/);
    expect(why).toContain("No number finished worse than an ordinary date starts; trust 46 just never got high enough.");
  });

  it("a number exactly at its start isn't a weak spot either", () => {
    expect(weakSpotLine(box(52, 50, 45, 39), "long_term", 5)).toBeNull();
  });

  it("still names a real weak spot", () => {
    expect(weakSpotLine(box(52, 50, 40, 49), "fun_adventure", 5)).toBe("The weak spot was awkwardness: how stiff it got.");
  });
});

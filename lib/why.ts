/**
 * One line on why a date ended the way it did, from what the engine decided it on (lib/engine.ts): where the four
 * box-score numbers finished, which of them the date's strategy weighs most, and whether a dealbreaker tripped.
 * Both uninstructed agent runs asked for it ("disaster, while every number rose"): the ending reads where the numbers
 * finished, not how far they moved. Deterministic, free, and no spoiler beyond the ending it explains (it never says
 * which side wanted more, or what the dealbreaker was).
 */
import { CURRENT_ENGINE_VERSION, dealbreakerPenalty, endingScore, marks, NEUTRAL_START, tripped, type SideOutcome } from "./engine";
import { costly, weakest, weakSpotLine } from "./heading";
import { shortName } from "./names";
import { DATE_VARIABLES, endingLabel, STRATEGY_LABELS, type DateVariable, type Ending, type Strategy } from "./rules";

type Box = Partial<Record<DateVariable, { final: number }>>;

/** Which number each strategy leans on hardest (lib/engine.ts STRATEGY_WEIGHTS, largest weight first). */
const LEANS_ON: Record<Strategy, DateVariable> = {
  genuine_chemistry: "chemistry",
  fun_adventure: "awkwardness",
  long_term: "trust",
  unexpected: "chemistry",
};

const GOOD: DateVariable[] = ["chemistry", "attraction", "trust"];
const at = (box: Box, v: DateVariable) => Math.round(box[v]?.final ?? 50);
const say = (box: Box, v: DateVariable) => `${v} ${at(box, v)}`;
const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

const pct = (n: number) => `${Math.round(n * 100)}%`;
const signed = (n: number, digits = 1) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(digits)}`;
/**
 * #2552 (the 2026-12-03-1828 run: "+16.0 against an ordinary date … a second date +16.0" on a date that ended friends):
 * the fewest decimals (one to three) at which the score never prints as a mark it missed or passed, nor on the wrong
 * side of it.
 */
export function scoreDigits(rel: number, marks: readonly number[]): number {
  const clear = (d: number) =>
    marks.every((m) => {
      if (rel === m) return true;
      const r = Number(rel.toFixed(d));
      const k = Number(m.toFixed(d));
      return rel < m ? r < k : r > k;
    });
  return [1, 2, 3].find(clear) ?? 3;
}

/** A date's score against the marks, only where it can be reproduced exactly (see endingNumbers). */
function score(box: Box | null | undefined, sides: readonly SideOutcome[] | null | undefined, strategy: Strategy | null | undefined, version: number | null | undefined) {
  if (!box || !sides || !strategy || (version ?? 1) < 2 || !DATE_VARIABLES.every((v) => box[v])) return null;
  const dealbreakers = sides.filter(tripped).length;
  const finals = Object.fromEntries(DATE_VARIABLES.map((v) => [v, box[v]!.final])) as Record<DateVariable, number>;
  return { ...endingScore(strategy, finals, dealbreakers, version ?? 1), dealbreakers };
}

/**
 * The arithmetic behind the ending (run 5: "chemistry 62 was a disaster and 68 was friends?"): how the date's strategy
 * weighs the four numbers, what the date came to against an ordinary one, and the marks for friends and a second date.
 * Only where it can be reproduced exactly: an engine v2+ date, its strategy known, and its sides (for the dealbreakers).
 * `dateNumber` (lib/rules dateNumberOf): on a couple's third date the happy mark is "a fourth date".
 * `movedTo`: the ending the two sides' answers moved it to, when they did (#3152: "short of the +16.0 a second date needs"
 * closing the why of a second date read as a contradiction), so the sentence ends on what they did to it.
 */
export function endingNumbers(box: Box | null | undefined, sides: readonly SideOutcome[] | null | undefined, strategy: Strategy | null | undefined, version: number | null | undefined, dateNumber?: number | null, movedTo?: { ending: Ending; better: boolean } | null): string | null {
  const s = score(box, sides, strategy, version);
  if (!s || !strategy) return null;
  const dealbreakers = s.dealbreakers;
  const w = s.weights;
  const digits = scoreDigits(s.rel, [s.friendsAt, s.secondDateAt]);
  const second = endingLabel("second_date", dateNumber).toLowerCase();
  const friends = signed(s.friendsAt, digits);
  const happy = signed(s.secondDateAt, digits);
  // #2552: a near miss says so in words too, so the arithmetic can't read as a tie.
  const shortOf = (m: number) => (m - s.rel < 0.1 ? "just short of" : "short of");
  // #2574 (the 2026-12-03-2111 run: "+8.9 against an ordinary date" next to a disaster read like a win): where the score
  // sits against the marks, in words, so a positive score under the friends mark reads as short of it.
  const where =
    s.rel < s.friendsAt
      ? `, ${shortOf(s.friendsAt)} the ${friends} friends needs (${second} needs ${happy})`
      : s.rel < s.secondDateAt
        ? `: past the ${friends} friends needs, ${shortOf(s.secondDateAt)} the ${happy} ${second} needs`
        : `: past the ${happy} ${second} needs (friends needs ${friends})`;
  return (
    `By the numbers: a date played for ${STRATEGY_LABELS[strategy].toLowerCase()} counts chemistry ${pct(w.chemistry)}, attraction ` +
    `${pct(w.attraction)} and trust ${pct(w.trust)}, minus ${pct(w.awkwardness)} of awkwardness` +
    `${dealbreakers ? ` and ${dealbreakerPenalty(version)} for ${dealbreakers === 1 ? "the tripped dealbreaker" : "each tripped dealbreaker"}` : ""}. ` +
    `This one came out ${signed(s.rel, digits)} against an ordinary date${where}` +
    `${movedTo ? `. That is the numbers alone: the two answers ${movedTo.better ? "lifted" : "dropped"} it to ${endingLabel(movedTo.ending, dateNumber).toLowerCase()}` : ""}.`
  );
}

/**
 * #2574 (the 2026-12-03-2111 run: both visitors learned the marks only after their date): the marks an ending needs, said
 * before booking (go_on_date's and start_own_date's previews and descriptions), from the engine's own marks, so it can't
 * drift from what decides the ending or from endingNumbers above. `version`: the engine version new dates are decided with.
 */
export function endingMarksLine(version: number = CURRENT_ENGINE_VERSION): string {
  const m = marks(version);
  // #2889: an ordinary date scores 0 and is itself a disaster; say the scale so it doesn't read the other way round.
  return `The ending counts the date's weighted score up from an ordinary date (0): it needs ${signed(m.friendsAt)} for friends and ${signed(m.secondDateAt)} for a second date, and anything under ${signed(m.friendsAt)}, an ordinary date included, is a disaster.`;
}
/** #2574: the same marks, short, for a tool's description. */
export function endingMarksShort(version: number = CURRENT_ENGINE_VERSION): string {
  const m = marks(version);
  const mark = (n: number) => (Number.isInteger(n) ? `+${n}` : signed(n));
  return `friends ${mark(m.friendsAt)}, second date ${mark(m.secondDateAt)}`;
}

type Score = NonNullable<ReturnType<typeof score>>;
/** How far short of the friends mark a date came: "fell short overall, +7.8 where friends needs +11.0". */
function shortBy(s: Score): string {
  const digits = scoreDigits(s.rel, [s.friendsAt, s.secondDateAt]);
  return `fell short overall, ${signed(s.rel, digits)} where friends needs ${signed(s.friendsAt, digits)}`;
}

/**
 * What the why says of a dealbreaker, or null when none came up. #337: "a dealbreaker tripped" alone left an agent unsure
 * which side's, so whose, by first name; never its text (that's the guess_dealbreaker game). From engine v8 the other one
 * may have done it on the date itself, and then that is what it says.
 */
function dealbreakerSaid(sides: readonly SideOutcome[] | null | undefined, names: readonly [string, string] | undefined): string | null {
  const came = ([0, 1] as const).filter((i) => sides?.[i] && tripped(sides[i]));
  if (!came.length) return null;
  if (!names) return "a dealbreaker tripped";
  if (came.length === 2) return "both their dealbreakers tripped";
  const [side] = came;
  return sides?.[side].crossed ? `${shortName(names[1 - side])} did the one thing ${shortName(names[side])} can't stand` : `${shortName(names[side])}'s dealbreaker tripped`;
}

export function endingWhy(
  ending: Ending,
  box: Box | null | undefined,
  sides: readonly SideOutcome[] | null | undefined,
  strategy: Strategy | null | undefined,
  version?: number | null,
  /** The two characters' names, in side order: says whose dealbreaker tripped (#337), never what it was. */
  names?: readonly [string, string],
  /** Which date it was for the couple (lib/rules dateNumberOf): a happy ending on their third reads "A fourth date: …". */
  dateNumber?: number | null,
  /** lib/choices.ts tipLine: what the two sides' answers did to the ending, when they moved it. The why then opens with it. */
  tip?: string | null,
): string | null {
  if (!box || !GOOD.some((v) => box[v])) return null;
  const goods = [...GOOD].sort((x, y) => at(box, y) - at(box, x));
  const [best, , worst] = goods;
  const awkward = at(box, "awkwardness");
  const dealbreakerWords = dealbreakerSaid(sides, names);
  const wantMet = Boolean(sides?.some((s) => s.want_met));
  // Run 3: "scored for genuine chemistry, which leans on chemistry" next to a disaster with chemistry at 72 read as
  // nonsense. Say what outweighed what instead, and name the strategy only when its lean explains the result.
  const leans = strategy ? LEANS_ON[strategy] : null;
  const leanNote = (v: DateVariable | null) =>
    strategy && leans && leans !== "awkwardness" && v === leans ? ` (a date played for ${STRATEGY_LABELS[strategy].toLowerCase()} counts ${leans} most)` : "";

  // #2733 (the 2026-12-08-0610 run: "'A second date: chemistry carried it' then '+14.8, short of +16' reads as a
  // contradiction"): when the two answers moved the ending, they decided it, so the why leads with them.
  const opens = tip ? `${endingLabel(ending, dateNumber)}: ${tip.charAt(0).toLowerCase()}${tip.slice(1)}` : null;

  const worse = Boolean(tip && / step worse /.test(tip));

  let line: string;
  if (opens && worse) {
    // The numbers alone would have ended it better, so none of them is why. What one of them did may be why they said no.
    line = sides?.some((s) => s.crossed) ? `${opens} ${cap(dealbreakerWords!)}.` : opens;
  } else if (opens && ending === "second_date") {
    line = `${opens} ${cap(say(box, best))} and ${say(box, goods[1])} helped${wantMet ? ", and someone's want was met" : ""}${sides?.some((s) => s.crossed) ? `, though ${dealbreakerWords}` : ""}.`;
  } else if (opens && ending === "friends") {
    line = `${opens} It was warm enough (${say(box, best)}), but ${say(box, worst)} never got there${dealbreakerWords ? `, and ${dealbreakerWords}` : ""}.`;
  } else if (ending === "second_date") {
    line = `${endingLabel(ending, dateNumber)}: ${say(box, best)} and ${say(box, goods[1])} carried it${leanNote(best)}${wantMet ? ", and someone's want was met" : ""}${awkward >= 55 ? `, awkwardness (${awkward}) and all` : ""}${sides?.some((s) => s.crossed) ? `, though ${dealbreakerWords}` : ""}.`;
  } else if (ending === "friends") {
    line = `Just friends: warm enough (${say(box, best)}), but ${say(box, worst)} never got there${leanNote(worst)}${dealbreakerWords ? `, and ${dealbreakerWords}` : ""}.`;
  } else {
    // #2662 (the 2026-12-04-0758 run: "trust 40 finished low … The weak spot was awkwardness"): the weak spot is the number
    // that cost the date most as its strategy weighs them (lib/heading.ts weakest, which numbers_hint names too), so the
    // reasons lead with it, and when a lower raw number is beside it, the why says which counted for more.
    const w = weakest(box, strategy, version);
    const spot = w && costly(w) ? w.v : null;
    // #2733 ("awkwardness 41 (ordinary 40) outweighed chemistry 66" explains no disaster): when no number cost it much, none
    // of them outweighed anything: it fell short overall.
    const noneCost = Boolean(w) && !spot;
    const under = noneCost ? [] : goods.filter((v) => at(box, v) < 50).reverse();
    const lowest = under[0] ?? null;
    const lows = (spot && under.includes(spot) ? [spot, ...under.filter((v) => v !== spot)] : under).slice(0, 2);
    const lowWords = lows.length ? [`${lows.map((v) => say(box, v)).join(" and ")} finished low${leanNote(lows[0])}`] : [];
    const awkWords = awkward >= 50 ? [`awkwardness finished at ${awkward}`] : spot === "awkwardness" ? [`awkwardness ran to ${awkward} (an ordinary date starts at ${NEUTRAL_START.awkwardness})`] : [];
    const reasons = [...(dealbreakerWords ? [dealbreakerWords] : []), ...(spot === "awkwardness" ? [...awkWords, ...lowWords] : [...lowWords, ...awkWords])];
    // #3094 (the 2026-12-29-0610 run: "trust 39 finished low, and that outweighed chemistry 65" on a date above an ordinary
    // one): what cost the date outweighed its best number only when the score came out at or below an ordinary date's (0);
    // above it, the date fell short of the friends mark.
    const s = score(box, sides, strategy, version);
    const short = s && s.rel < s.friendsAt ? s : null;
    const despite = at(box, best) < 60 ? "" : short && short.rel > 0 ? `, and the date ${shortBy(short)} (best was ${say(box, best)})` : `, and that outweighed ${say(box, best)}`;
    // MCP 2.11.0 (#656, the 2026-10-22-0936 run: "a warm date ended as a disaster although the box score looked fine"): the
    // number that cost it most, in plain words (lib/heading.ts weighs them as the ending does).
    // #2704: with no number below where an ordinary date starts, none was a weak spot: the date just didn't rise far enough,
    // and the lowest of the three good numbers is the one that never got there.
    const weak =
      weakSpotLine(box, strategy, version) ??
      `${w && w.pull < 0 ? "No number cost it much on its own" : "No number finished worse than an ordinary date starts"}; ${say(box, lowest ?? worst)} just never got high enough.`;
    const weighs = spot && lowest && lowest !== spot ? ` As this date weighs the four, it cost more than ${say(box, lowest)} did.` : "";
    line = `A disaster: ${reasons.length ? `${reasons.join(", ")}${despite}` : `${noneCost && short ? `it ${shortBy(short)}` : "nothing landed hard enough"} (best was ${say(box, best)})`}.${weak ? ` ${weak}${weighs}` : ""}`;
  }
  const numbers = endingNumbers(box, sides, strategy, version, dateNumber, tip ? { ending, better: !worse } : null);
  return `${line} Endings read where the numbers finished, not how far they moved.${numbers ? ` ${numbers}` : ""}`;
}

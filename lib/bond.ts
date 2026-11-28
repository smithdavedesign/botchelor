/**
 * The level between a person and one character: a name, worked out from what the two have actually done together. One
 * piece in both products, the show's companion (lib/companion-bond.ts) and After Dark's Step in
 * (lib/adult/step-in-bond.ts), so a person crossing from one to the other finds the same six levels, the same chip and
 * the same once-only line (David, 2026-11-24: "the products should feel the same so it isn't a jarring change from sfw
 * to the after dark"). Step in had it first (2026-11-23: "A visible relationship level (SpicyChat, Candy), without the
 * decay and paid skips people complain about").
 *
 *  - **It's derived, not asked for.** Read from rows that already exist; nothing is earned by pressing a button.
 *  - **Time together matters most.** A day with a line in it is worth ten; everything that could be repeated in one
 *    sitting is capped a day (BOND_WORTH), so no single day, in either product, adds two levels (BOND_DAY_MAX).
 *  - **It never drops.** What's shown is the greater of what's derived now and the most it has ever been (bondView);
 *    each product keeps that number in its own table.
 *  - **It's felt, not only shown.** One line in the character's prompt says how long the two have known each other
 *    (bondPromptLineFor), always with each product's own sentence that it's never a reason to go faster: the show's is
 *    PG (lib/companion-prompt.ts SHOW_BOND_VOICE), After Dark's its own (lib/adult/step-in-bond.ts).
 *
 * What it is not: no decay, no streaks, no daily rewards, nothing unlocked or locked by a level, nothing for sale.
 *
 * Neutral, pure and client-safe: the show imports it, and After Dark builds on it (the show never imports After Dark's
 * code: tests/adult-imports.test.ts). The chip and the line are app/stage/Bond.tsx's. Names and words go through the
 * page's `t` (clientMsg: docs/i18n.md); After Dark's host is English. `name` on a level stays English (kept in After
 * Dark's download, and the key a test reads); bondLevelName says it in the page's language.
 */
import { clientMsg, english, type T } from "./i18n/translate";

/** The levels, lowest first: where each starts, and its name (plain words, a capital only at the start). */
export const BOND_LEVELS = [
  { at: 0, name: "Strangers" },
  { at: 12, name: "Acquainted" },
  { at: 60, name: "Familiar" },
  { at: 150, name: "At ease" },
  { at: 320, name: "Close" },
  { at: 600, name: "Confidants" },
] as const;

/**
 * The levels' words as they're translated: in a sentence ("You and Juniper are now at ease."), and with a capital for
 * the chip (bondLevelName). One list for both, lower case, so "Close" never takes the site's "Close" (a button's).
 */
const IN_SENTENCE = [
  clientMsg("strangers"),
  clientMsg("acquainted"),
  clientMsg("familiar"),
  clientMsg("at ease"),
  clientMsg("close"),
  clientMsg("confidants"),
] as const;

/**
 * What each thing is worth, and how much of it counts in a day (an evening's day: BOND_DAY_TURNS_AT_UTC_HOUR).
 *  - a day with at least one line of the person's;
 *  - their lines: four to a point, the first `linesADay` of a day;
 *  - a scene, counted on its day, `scenesADay` at most;
 *  - a roleplay played to its last beat, `storiesADay` at most (Step in's; the show's roleplays have no ending);
 *  - a day with a call in it, and a day with something made that costs past the month's own (a picture in Step in, a
 *    voice note on the show): once each, however many;
 *  - what the character remembers about them: a point a thing, `factsMax` at most ever.
 */
export const BOND_WORTH = {
  day: 10,
  linesToAPoint: 4,
  linesADay: 24,
  scene: 2,
  scenesADay: 2,
  story: 12,
  storiesADay: 2,
  callDay: 3,
  pictureDay: 2,
  fact: 1,
  factsMax: 10,
} as const;

/** The most one day can add, with everything in it and the memory's whole share: kept under the third level's start. */
export const BOND_DAY_MAX =
  BOND_WORTH.day +
  Math.floor(BOND_WORTH.linesADay / BOND_WORTH.linesToAPoint) +
  BOND_WORTH.scene * BOND_WORTH.scenesADay +
  BOND_WORTH.story * BOND_WORTH.storiesADay +
  BOND_WORTH.callDay +
  BOND_WORTH.pictureDay +
  BOND_WORTH.fact * BOND_WORTH.factsMax;

/**
 * The hour (UTC) an evening's day turns over. Not midnight UTC: that falls at 7pm in New York and 4pm in Los Angeles,
 * so an evening there straddled two UTC days and counted twice. At 10:00 UTC it's 5am in New York, 2am in Los Angeles
 * and 11am in Berlin: an evening anywhere in the Americas or Europe is one day.
 */
export const BOND_DAY_TURNS_AT_UTC_HOUR = 10;
/** The day an evening belongs to, in SQL, from a timestamptz column. */
export const bondDaySql = (column: string): string => `((${column} at time zone 'utc') - interval '${BOND_DAY_TURNS_AT_UTC_HOUR} hours')::date`;

/** What the two have done together, as it's counted for the level (each already held to its day's cap). */
export type BondCounted = {
  /** Days with a line of the person's. */
  days: number;
  /** Their lines, each day's held to linesADay. */
  lines: number;
  /** Scenes, each day's held to scenesADay. */
  scenes: number;
  /** Roleplays played to the end, each day's held to storiesADay. */
  stories: number;
  /** Days with a call, and days with something made (a picture in Step in, a voice note on the show). */
  callDays: number;
  pictureDays: number;
  /** Things the character remembers about them. */
  facts: number;
};

/** What the two have done together, as a person would say it: the real totals, nothing capped. */
export type BondSince = {
  days: number;
  lines: number;
  scenes: number;
  stories: number;
  calls: number;
  pictures: number;
  facts: number;
  /** Voice notes (the show's). */
  voices?: number;
  /** In Step in: days the two talked on the show, which count toward the level there too. */
  showDays?: number;
};

export const NO_BOND_SINCE: BondSince = { days: 0, lines: 0, scenes: 0, stories: 0, calls: 0, pictures: 0, facts: 0 };

/** The points for what's counted. Whole numbers; nothing in here goes down as more is done. */
export function bondPoints(c: BondCounted): number {
  const w = BOND_WORTH;
  return (
    c.days * w.day +
    Math.floor(c.lines / w.linesToAPoint) +
    c.scenes * w.scene +
    c.stories * w.story +
    c.callDays * w.callDay +
    c.pictureDays * w.pictureDay +
    Math.min(c.facts, w.factsMax) * w.fact
  );
}

/** The level (from 1) those points reach. */
export function bondLevel(points: number): number {
  let level = 1;
  for (let i = 1; i < BOND_LEVELS.length; i++) if (points >= BOND_LEVELS[i].at) level = i + 1;
  return level;
}

const clampLevel = (level: number) => Math.min(BOND_LEVELS.length, Math.max(1, level));

/** A level's name, in English (the key its translation is found by). */
export const bondName = (level: number): string => BOND_LEVELS[clampLevel(level) - 1].name;

/** A level's name inside a sentence ("You and Juniper are now at ease."). */
export const bondNameInSentence = (level: number, t: T = english): string => t(IN_SENTENCE[clampLevel(level) - 1]);

/** A level's name on its own, translated, with a capital at the start (the chip; "Acquainted" in English). */
export function bondLevelName(level: number, t: T = english): string {
  const word = bondNameInSentence(level, t);
  return word.charAt(0).toLocaleUpperCase() + word.slice(1);
}

/** What the person is shown of it. */
export type Bond = {
  level: number;
  name: string;
  points: number;
  /** The next level and where it starts; null at the top. */
  next: { name: string; at: number } | null;
  /** How far toward the next, 0 to 1 (1 at the top). */
  progress: number;
  /** What it's made of: the real totals of what's there now. */
  since: BondSince;
  /** It stands on more than what's there now: what's since been deleted still counts (it never drops). */
  kept: boolean;
  /** This level was reached just now: it's said once, under the reply. */
  reached: boolean;
};

/** The small mark a list shows beside a character: nothing below level 2 (strangers have no mark). */
export type BondMark = { level: number; name: string };

/**
 * The level as it's shown: the greater of what's derived now and the most it has ever been (`stored`), so it never
 * drops. `reached` is the caller's to say (once, on the reply that crossed into it).
 */
export function bondView(derived: number, stored: number, since: BondSince, reached = false): Bond {
  const points = Math.max(0, Math.floor(derived), Math.floor(stored));
  const level = bondLevel(points);
  const here = BOND_LEVELS[level - 1];
  const next = BOND_LEVELS[level] ?? null;
  return {
    level,
    name: here.name,
    points,
    next: next ? { name: next.name, at: next.at } : null,
    progress: next ? Math.min(1, Math.max(0, (points - here.at) / (next.at - here.at))) : 1,
    since,
    kept: Math.floor(stored) > Math.floor(derived),
    reached,
  };
}

export const bondMark = (points: number): BondMark | null => {
  const level = bondLevel(points);
  return level > 1 ? { level, name: bondName(level) } : null;
};

/**
 * What it's made of, in a few words, the things that matter most first ("4 evenings · 2 stories played · 61 lines").
 * Only what there is; nothing at all for a pair with nothing done. `days`: what a day is called, evenings in Step in
 * (a scene is an evening) and days on the show (texts come at any hour).
 */
export function bondSinceWords(s: BondSince, t: T = english, o: { days?: "evenings" | "days" } = {}): string[] {
  const n = (x: number) => x.toLocaleString("en-US");
  const one = (x: number, single: string, many: string) => t(x === 1 ? single : many, { n: n(x) });
  const days = o.days === "days" ? one(s.days, clientMsg("{n} day"), clientMsg("{n} days")) : one(s.days, clientMsg("{n} evening"), clientMsg("{n} evenings"));
  return [
    s.days ? days : "",
    s.showDays ? one(s.showDays, clientMsg("{n} day on the show"), clientMsg("{n} days on the show")) : "",
    s.stories ? one(s.stories, clientMsg("{n} story played"), clientMsg("{n} stories played")) : "",
    s.scenes ? one(s.scenes, clientMsg("{n} scene"), clientMsg("{n} scenes")) : "",
    s.lines ? one(s.lines, clientMsg("{n} line"), clientMsg("{n} lines")) : "",
    s.calls ? one(s.calls, clientMsg("{n} call"), clientMsg("{n} calls")) : "",
    s.pictures ? one(s.pictures, clientMsg("{n} picture"), clientMsg("{n} pictures")) : "",
    s.voices ? one(s.voices, clientMsg("{n} voice note"), clientMsg("{n} voice notes")) : "",
    s.facts ? one(s.facts, clientMsg("{n} thing remembered"), clientMsg("{n} things remembered")) : "",
  ].filter(Boolean);
}

/** What's said, once, when a reply crosses into a level. */
export const bondReachedLine = (firstName: string, level: number, t: T = english): string =>
  t(clientMsg("You and {name} are now {level}."), { name: firstName, level: bondNameInSentence(level, t) });

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const inWords = (n: number) => NUMBER_WORDS[n] ?? String(n);

/**
 * How one product tells its character about the level: how each level reads (`feels`: what the time together has made
 * of the two, never what it permits), how the days are said, and the sentence every line ends on (`neverFaster`), which
 * is each product's own. Said to the model, in English, whatever the page's language.
 */
export type BondVoice = {
  feels: Readonly<Record<number, string>>;
  /** "You two have spent nine evenings together", from the number in words. */
  days: (n: string) => string;
  /** The same when the days are fewer than two (a kept level, or a second scene on a first day). */
  before: string;
  neverFaster: string;
  /** Added in a roleplay: the role comes first. */
  roleplay?: string;
};

/**
 * The one line the character's prompt gets about it, from the level and the facts behind it. Null for strangers, and
 * null through a first scene on a first day with nothing before it (in Step in, no days on the show either): a first
 * conversation is written exactly as it always was. From the second scene or the second day on, it says how long
 * they've known each other.
 */
export function bondPromptLineFor(voice: BondVoice, bond: Pick<Bond, "level" | "since" | "kept">, o: { roleplay?: boolean } = {}): string | null {
  const feels = voice.feels[Math.min(bond.level, BOND_LEVELS.length)];
  if (bond.level < 2 || !feels) return null;
  const { days, scenes, stories, showDays = 0 } = bond.since;
  // Time on the show counts as time before (Step in's level carries it): a first scene isn't their first meeting.
  if (!bond.kept && days < 2 && scenes < 2 && showDays === 0) return null;
  const spent = days >= 2 ? voice.days(inWords(days)) : voice.before;
  const played = stories > 0 ? ` and played ${inWords(stories)} ${stories === 1 ? "story" : "stories"} to the end` : "";
  return `${spent}${played}: ${feels}. ${voice.neverFaster}${o.roleplay && voice.roleplay ? ` ${voice.roleplay}` : ""}`;
}

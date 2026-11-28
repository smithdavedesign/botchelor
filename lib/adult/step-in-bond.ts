/**
 * How well the viewer and one character know each other in Step in: a level with a name, worked out from what they've
 * actually done together. David, 2026-11-23: "A visible relationship level (SpicyChat, Candy), without the decay and
 * paid skips people complain about."
 *
 * What the field does (docs/audits/2026-11-23-scenes-and-side-pictures.md, row 10): SpicyChat shows meters at the top of
 * the chat; Candy has levels and XP. What people complain about there: levels that decay when you're away (a Linky
 * user's intimacy fell from 6 to near zero after a week), and paying to skip one. So this one is built the other way:
 *
 *  - **It's derived, not asked for.** Nothing is entered and nothing is earned by pressing a button: it's read from
 *    rows that already exist (the lines the viewer wrote, the days they wrote them on, the scenes, the roleplays played
 *    to the end, calls, pictures, what the character remembers).
 *  - **Time together matters most.** A day with a line in it is worth ten; a story played to the end twelve; a line a
 *    quarter of a point, and only the first 24 of a day count. Everything that could be repeated in one sitting is
 *    capped a day (BOND_WORTH), so the most a single day can add (BOND_DAY_MAX) is under the second threshold: a first
 *    evening reaches level 2 and no evening, however long, jumps two levels.
 *  - **It never drops.** A person who deletes a scene takes its lines with it, so the derived number can fall. The
 *    most it has ever been is kept per viewer and character (adult_step_in_bonds, lib/adult/step-in-bond-data.ts) and
 *    the greater of the two is what's shown. Only deleting their After Dark data takes it away.
 *  - **It's felt, not only shown.** One line in the character's own prompt says how long the two have known each other
 *    (bondPromptLine), so the tenth evening isn't greeted like the first. It is never leave to go faster or further:
 *    the line says so itself, and the pace, the limits and the will rules stand as written.
 *
 * What it is not, since the next person will be tempted: no decay, no streaks, no daily rewards, nothing unlocked or
 * locked by a level, nothing about it for sale (a picture costs tokens past the month's own, so pictures count for a
 * day at most once, two points: nobody buys a level), no notification.
 *
 * The levels, their worth and the view are the shared ones (lib/bond.ts: the show's companion has the same level,
 * David 2026-11-28); what's After Dark's own is here: how its character is told (BOND_FEELS, BOND_NEVER_FASTER) and
 * the Characters page's order. Step in's level also counts the time the two spent on the show
 * (lib/adult/step-in-bond-data.ts): After Dark may read the show, never the other way.
 *
 * Pure and client-safe: the rows are lib/adult/step-in-bond-data.ts's.
 */
import { bondPromptLineFor, type Bond, type BondVoice } from "../bond";

export {
  BOND_DAY_MAX,
  BOND_LEVELS,
  BOND_WORTH,
  bondLevel,
  bondMark,
  bondName,
  bondNameInSentence,
  bondPoints,
  bondReachedLine,
  bondSinceWords,
  bondView,
  NO_BOND_SINCE,
  type BondCounted,
  type BondMark,
  type BondSince,
} from "../bond";

/** What the viewer is shown of it: the shared level (lib/bond.ts). */
export type StepInBond = Bond;

/** How each level reads to the character: what the time together has made of the two, never what it permits. */
const BOND_FEELS: Record<number, string> = {
  2: "you've met before and you remember them; you don't start from nothing",
  3: "you're familiar with each other: you know how they talk, and there's a joke or two between you",
  4: "you're at ease with them: you have history, and you don't act as if you've just met",
  5: "you're close: you know their habits and they know yours, and the ease between you shows",
  6: "you know each other very well by now: you trust them, and they have trusted you",
};

/** Said in every bond line: time together is never leave. Tests hold the pace rules to this wording. */
export const BOND_NEVER_FASTER =
  "This is how well you know each other, and never a reason to go faster or further than they take things: the pace, their limits and your own will stand exactly as written.";

/** How Step in tells its character about the level (lib/bond.ts BondVoice): evenings, and its own never-faster. */
export const STEP_IN_BOND_VOICE: BondVoice = {
  feels: BOND_FEELS,
  days: (n) => `You two have spent ${n} evenings together`,
  before: "You two have spent time together before",
  neverFaster: BOND_NEVER_FASTER,
  roleplay: "In a roleplay the role comes first; this is who the two of you are underneath it.",
};

/**
 * The one line the character's prompt gets about it (lib/adult/step-in-prompt.ts), from the level and the facts behind
 * it. Null for strangers, and null through a first scene on a first evening (the first line of all already makes the
 * two acquainted on the page, but nothing came before it, so the character is told nothing): a first scene is written
 * exactly as it always was. From the second scene or the second evening on, it says how long they've known each other.
 */
export const bondPromptLine = (bond: Pick<StepInBond, "level" | "since" | "kept">, o: { roleplay?: boolean } = {}): string | null => bondPromptLineFor(STEP_IN_BOND_VOICE, bond, o);

/**
 * A list of characters with the viewer's own people first (After Dark's Characters page): whoever has written to them
 * and is waiting for an answer, then whoever they have a scene running with, then by how well they know each other,
 * the highest level first. Everyone else, and everyone within a group who is level with another, keeps the order the
 * list came in. Someone who has never stepped in gets the list back as it was.
 */
export function yourPeopleFirst<C extends { id: string }>(list: readonly C[], yours: { wrote: ReadonlySet<string>; running: ReadonlySet<string>; level: (id: string) => number }): C[] {
  // Three groups (a note waiting, a scene running, neither), and inside each the higher level first; level 1 is nobody yet.
  const rank = (c: C) => (yours.wrote.has(c.id) ? 0 : yours.running.has(c.id) ? 10 : 20) - Math.min(9, Math.max(0, yours.level(c.id) - 1));
  return list.map((c, i) => ({ c, i, r: rank(c) })).sort((x, y) => x.r - y.r || x.i - y.i).map((x) => x.c);
}

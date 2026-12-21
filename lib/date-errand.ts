/**
 * The errand: one small thing each side is privately out to get from the other tonight (2026-12-21; "hidden agendas",
 * from the ideas review: "characters reacting instead of wanting something").
 *
 * A date already deals each side a secret agenda (lib/rules.ts AGENDAS), but that one belongs to the engine: it is
 * matched against the other's sheet to help decide the ending, and it reads as a taste ("find someone funny"), not as
 * something to go and get. So two characters can spend twelve lines answering each other, with neither of them after
 * anything. The errand is the opposite kind of secret: concrete, playable on the page, and read by nothing. Get a
 * nickname out of them. Make them admit what they're bad at. Win one argument.
 *
 *  - It belongs to the date, never the sheet: dealt from the date's own seed, a different one for each side, and gone
 *    when the date is. Nothing is added to anyone's character, a visitor's included.
 *  - It is lines only. The engine never sees it, the plan's beats don't mention it, and its prompt says getting it or
 *    not changes nothing about the night's ending. No call is added.
 *  - Only on the classic format, and not for a side playing a roleplay (that side already has "what_you_want").
 *
 * DATE_ERRANDS=1 turns it on. Off by default: it changes what every classic date is asked to write, so it goes on only
 * after the blind eval (docs/date-quality.md, "Round: the errand") says dates read better with it.
 */
import type { DatePlan } from "./beats";
import { seedFrom } from "./engine";
import { DEFAULT_FORMAT, format, type FormatId } from "./formats";

type Env = Record<string, string | undefined>;

/** DATE_ERRANDS: "1" on; anything else (unset included) off. */
export const dateErrandsOn = (env: Env = process.env): boolean => env.DATE_ERRANDS?.trim() === "1";

export type Errand = {
  id: string;
  /** What they were after, as the show would say it of them once the date has aired: "wanted to …". */
  label: string;
  /** The same, to the one who has it, in the second person. */
  goal: string;
};

/**
 * The library. Each is something to get FROM the other person, small enough to happen in a line or two, and safe on any
 * date: none asks for a secret, a promise about seeing each other again, or anything that would say how the night ends.
 */
export const ERRANDS = [
  { id: "nickname", label: "get a nickname out of them", goal: "Get them to give you a nickname before the night is over. You can't ask for one." },
  { id: "bad_at", label: "get them to admit something they're bad at", goal: "Get them to admit something they're honestly bad at. Not a humble brag: a real one." },
  { id: "untold_story", label: "hear a story they don't usually tell", goal: "Get them to tell you a story they don't usually tell on a first meeting. Make it easy for them to." },
  { id: "snob", label: "find out what they're a snob about", goal: "Find out the one thing they're a snob about. Everybody has one." },
  { id: "win_argument", label: "win one argument, fair and square", goal: "Win one argument tonight, any argument, fair and square, and have them say so." },
  { id: "teach_me", label: "get them to teach them something", goal: "Get them to teach you something they know how to do, in under a minute, here." },
  { id: "compliment", label: "get a compliment without fishing for it", goal: "Get one real compliment out of them without fishing for it. If you have to ask, it doesn't count." },
  { id: "choose_for_me", label: "get them to choose for them", goal: "Get them to choose something for you tonight: what you have, what you do next, which way you go." },
  { id: "composure", label: "make them lose their composure once", goal: "Make them lose their composure once: a real laugh, a blush, a word they didn't mean to say." },
  { id: "first_dream_job", label: "find out the first job they ever wanted", goal: "Find out the first job they ever dreamed of having, and whether any of it is still in there." },
  { id: "who_they_call", label: "find out who they call when it goes wrong", goal: "Find out who they call when something goes wrong. It tells you who they are." },
  { id: "sing", label: "get them to sing, hum or quote something", goal: "Get them to sing, hum or quote something out loud. One line is enough." },
  { id: "real_question", label: "get asked one real question", goal: "Get them to ask you one real question about yourself, without prompting them to." },
  { id: "dare_accepted", label: "get them to do one small thing they said they wouldn't", goal: "Get them to do one small thing tonight that they said, or plainly thought, they wouldn't." },
  { id: "free_tuesday", label: "find out what they'd do with a free day", goal: "Find out what they'd do with a whole free day and nobody watching." },
  { id: "changed_mind", label: "change their mind about one small thing", goal: "Change their mind about one small thing they were sure of when they sat down." },
] as const satisfies readonly Errand[];

export type ErrandId = (typeof ERRANDS)[number]["id"];
export type DateErrands = { a: Errand | null; b: Errand | null };

/** An errand by its id, for a stored date (generated_with.errands); null for an id the library no longer has. */
export const errandOf = (id: string | null | undefined): Errand | null => ERRANDS.find((e) => e.id === id) ?? null;

export type ErrandSides = {
  /** A side playing a roleplay has that game's own want (lib/roleplays.ts): it gets no errand. */
  roleplay: [boolean, boolean];
};

/**
 * The two errands a date deals (pure), or null when it deals none: the classic format only. From the date's seed, so a
 * replay deals the same two; the two sides never draw the same one.
 */
export function errandsFor(seed: number, formatId: FormatId = DEFAULT_FORMAT, sides: ErrandSides = { roleplay: [false, false] }): DateErrands | null {
  if (format(formatId).id !== DEFAULT_FORMAT) return null;

  const at = seedFrom("errand", seed, "a") % ERRANDS.length;
  const drawn = seedFrom("errand", seed, "b") % ERRANDS.length;
  const other = drawn === at ? (drawn + 1) % ERRANDS.length : drawn;
  const errands: DateErrands = { a: sides.roleplay[0] ? null : ERRANDS[at], b: sides.roleplay[1] ? null : ERRANDS[other] };

  return errands.a || errands.b ? errands : null;
}

/** The plan with this date's errands on it, or the plan as it is when the date deals none. */
export function withErrands(plan: DatePlan, seed: number, formatId: FormatId = DEFAULT_FORMAT, sides?: ErrandSides): DatePlan {
  const errands = errandsFor(seed, formatId, sides);

  return errands ? { ...plan, errands } : plan;
}

/** The block one side's prompt gains: its own errand, never the other's. */
export type ErrandNote = { tonight_youre_after?: string };

/** What a side's errand adds to its prompt, on every line of the date: its own goal, in the second person. */
export function errandNote(plan: Pick<DatePlan, "errands">, side: "a" | "b"): ErrandNote {
  const mine = plan.errands?.[side];

  return mine ? { tonight_youre_after: mine.goal } : {};
}

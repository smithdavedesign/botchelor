/**
 * "What's your type?" (2026-12-11, the expansion ideas doc, idea 25): eight questions about what you like in a date,
 * and the answer is one of the show's house cast, with their page, their dates and a text to them one tap away. A way
 * into the characters for someone who has watched nothing yet, and a result made to be sent to a friend.
 *
 * Pure, no model and no database: an answer nudges what the taker is looking for along a few lines (how warm, how
 * open, how funny, how loud, how settled, how much of a match in an argument), and the cast member nearest to that is
 * the answer. A character's place on the first four comes from the temperament the house cast already has
 * (lib/house.ts `signals`); the last three are written here. Nothing private is read or shown: never a dealbreaker
 * (their public page doesn't show it either), never the bible's dials (lib/character-bible.ts, hidden by design).
 * The same answers always give the same character, so a result's link is the result.
 */
import { HOUSE_CHARACTERS, type HouseCharacter } from "./house";
import { msg } from "./i18n/translate";

export const TYPE_QUIZ_PATH = "/quiz";
export const TYPE_QUIZ_RESULT_PATH = `${TYPE_QUIZ_PATH}/result`;

const AXES = ["warmth", "openness", "guardedness", "humor", "energy", "steady", "edge", "earnest"] as const;
type Axis = (typeof AXES)[number];
type Lean = Partial<Record<Axis, number>>;

/**
 * Where each cast member sits on the four lines the engine has no number for (0..1): how loud they are in a room,
 * how settled a life they want, how much they push back, and how sincere they are (against how ironic). Authoring
 * decisions about fictional people.
 */
const EXTRA: Record<string, { energy: number; steady: number; edge: number; earnest: number }> = {
  "house-rafe": { energy: 0.9, steady: 0.5, edge: 0.6, earnest: 0.5 },
  "house-juniper": { energy: 0.2, steady: 0.7, edge: 0.3, earnest: 0.4 },
  "house-dex": { energy: 0.2, steady: 0.9, edge: 0, earnest: 0.9 },
  "house-marisol": { energy: 0.5, steady: 0.5, edge: 0.7, earnest: 0.1 },
  "house-teo": { energy: 0.8, steady: 0.3, edge: 0.6, earnest: 0.3 },
  "house-nell": { energy: 0.15, steady: 0.7, edge: 0.2, earnest: 0.8 },
  "house-sable": { energy: 1, steady: 0.1, edge: 0.5, earnest: 0.5 },
  "house-orin": { energy: 0.3, steady: 0.7, edge: 0.9, earnest: 0.3 },
  "house-imogen": { energy: 0.6, steady: 0.95, edge: 0.4, earnest: 0.8 },
  "house-kaz": { energy: 0.8, steady: 0, edge: 0.6, earnest: 0.7 },
  "house-wally": { energy: 0.1, steady: 1, edge: 0.1, earnest: 0.85 },
  "house-perpetua": { energy: 0.85, steady: 0.5, edge: 0.8, earnest: 0.2 },
  "house-ines": { energy: 0.6, steady: 0.6, edge: 0.05, earnest: 1 },
  "house-boaz": { energy: 0.6, steady: 0.6, edge: 1, earnest: 0.7 },
  "house-lior": { energy: 0.35, steady: 0.1, edge: 0.3, earnest: 0.3 },
};

export type TypeQuizOption = { label: string; lean: Lean };
export type TypeQuizQuestion = { id: string; ask: string; options: readonly [TypeQuizOption, TypeQuizOption, TypeQuizOption, TypeQuizOption] };

export const TYPE_QUIZ: readonly TypeQuizQuestion[] = [
  {
    id: "arrive",
    ask: msg("It's the first date. They show up and…"),
    options: [
      { label: msg("make an entrance the whole room notices"), lean: { energy: 1, openness: 0.9 } },
      { label: msg("are already there, reading"), lean: { energy: 0.1, guardedness: 0.65 } },
      { label: msg("hand you something they made"), lean: { warmth: 0.9, steady: 0.85, earnest: 0.9 } },
      { label: msg("dare you to something before you sit down"), lean: { edge: 0.9, energy: 0.8, steady: 0.1 } },
    ],
  },
  {
    id: "laugh",
    ask: msg("What makes you laugh?"),
    options: [
      { label: msg("A deadpan line you nearly miss"), lean: { humor: 0.55, energy: 0.2, earnest: 0.3 } },
      { label: msg("Someone who commits to the bit, loudly"), lean: { humor: 0.9, energy: 0.95 } },
      { label: msg("Teasing that's a little too accurate"), lean: { humor: 0.8, edge: 0.8, earnest: 0.1 } },
      { label: msg("I'd rather be charmed than joked at"), lean: { humor: 0.5, warmth: 0.8, openness: 0.85, earnest: 0.6 } },
    ],
  },
  {
    id: "open",
    ask: msg("How fast should they let you in?"),
    options: [
      { label: msg("All of it, by dessert"), lean: { openness: 0.9, guardedness: 0 } },
      { label: msg("Slowly. I like a mystery"), lean: { openness: 0.25, guardedness: 0.7 } },
      { label: msg("They show it in what they do, not what they say"), lean: { openness: 0.2, guardedness: 0.6, warmth: 0.7, energy: 0.1 } },
      { label: msg("Somewhere in the middle"), lean: { openness: 0.5, guardedness: 0.45 } },
    ],
  },
  {
    id: "saturday",
    ask: msg("Your perfect Saturday with them"),
    options: [
      { label: msg("Something that needs a waiver"), lean: { steady: 0, energy: 0.8 } },
      { label: msg("Home, quiet, a project on the table"), lean: { steady: 1, energy: 0.1 } },
      { label: msg("A long dinner with people who talk too much"), lean: { energy: 0.85, steady: 0.5, humor: 0.75 } },
      { label: msg("No plan. See where the day goes"), lean: { steady: 0.1, energy: 0.35 } },
    ],
  },
  {
    id: "bad-day",
    ask: msg("You've had a bad day. They…"),
    options: [
      { label: msg("feed you and take over"), lean: { warmth: 0.9, steady: 0.95, earnest: 0.8 } },
      { label: msg("make you laugh until you forget it"), lean: { humor: 0.9 } },
      { label: msg("tell you the truth about it, kindly or not"), lean: { edge: 0.85, warmth: 0.35, earnest: 0.6 } },
      { label: msg("sit with you and say nothing"), lean: { energy: 0.1, warmth: 0.75 } },
    ],
  },
  {
    id: "argue",
    ask: msg("In an argument, you want someone who…"),
    options: [
      { label: msg("argues back. I like a match"), lean: { edge: 1 } },
      { label: msg("lets it go and takes your hand"), lean: { edge: 0, warmth: 0.9, earnest: 0.95 } },
      { label: msg("turns it into a joke"), lean: { humor: 0.9, edge: 0.45, earnest: 0.15 } },
      { label: msg("goes quiet and comes back with a point"), lean: { edge: 0.6, energy: 0.2, guardedness: 0.6 } },
    ],
  },
  {
    id: "flaw",
    ask: msg("Pick a flaw you can live with"),
    options: [
      { label: msg("A bit vain"), lean: { openness: 0.85, energy: 0.85, edge: 0.65 } },
      { label: msg("A bit bossy"), lean: { warmth: 0.9, steady: 0.95, edge: 0.4 } },
      { label: msg("A bit hard to read"), lean: { guardedness: 0.7, openness: 0.25 } },
      { label: msg("A bit reckless"), lean: { steady: 0, energy: 1 } },
    ],
  },
  {
    id: "texts",
    ask: msg("Their texts are…"),
    options: [
      { label: msg("Long, sincere, and there's a photo of a plant"), lean: { earnest: 1, warmth: 0.85, openness: 0.8 } },
      { label: msg("One dry line, hours later"), lean: { earnest: 0.3, energy: 0.2, guardedness: 0.65, humor: 0.55 } },
      { label: msg("A fact they thought you'd like, with a source"), lean: { earnest: 0.8, energy: 0.15, guardedness: 0.6, openness: 0.3 } },
      { label: msg("A voice note from somewhere loud"), lean: { energy: 1, openness: 0.9, earnest: 0.4 } },
    ],
  },
];

/** Who the taker wants to see: men, women, or the whole cast. */
export const INTO = ["anyone", "men", "women"] as const;
export type Into = (typeof INTO)[number];
export const INTO_LABELS: Record<Into, string> = { anyone: msg("Anyone"), men: msg("Men"), women: msg("Women") };

export type TypeAnswers = { into: Into; picks: number[] };

/** Answers as a link carries them: `?into=men&a=13241231` (one digit, 1 to 4, per question). */
export function typeQuizQuery(a: TypeAnswers): string {
  const q = new URLSearchParams();
  if (a.into !== "anyone") q.set("into", a.into);
  q.set("a", a.picks.map((p) => p + 1).join(""));
  return q.toString();
}
export const typeQuizResultHref = (a: TypeAnswers) => `${TYPE_QUIZ_RESULT_PATH}?${typeQuizQuery(a)}`;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/**
 * The answers in a result's address, or null when they aren't a whole set. Takes the form's own fields too (`q1`…`q8`,
 * a radio each), so the quiz works as a plain form without JavaScript.
 */
export function readTypeAnswers(params: Record<string, string | string[] | undefined>): TypeAnswers | null {
  const intoRaw = one(params.into);
  const into: Into = (INTO as readonly string[]).includes(intoRaw) ? (intoRaw as Into) : "anyone";
  const packed = one(params.a);
  const digits = packed ? packed.split("") : TYPE_QUIZ.map((_, i) => one(params[`q${i + 1}`]));
  if (digits.length !== TYPE_QUIZ.length || !digits.every((d) => /^[1-4]$/.test(d))) return null;
  return { into, picks: digits.map((d) => Number(d) - 1) };
}

const placeOf = (c: HouseCharacter): Record<Axis, number> => ({ ...c.signals, ...EXTRA[c.id] });

/** The cast a taker chooses among. Everyone has a place on every line (tests/type-quiz.test.ts holds it). */
export function typeQuizCast(into: Into = "anyone"): HouseCharacter[] {
  return HOUSE_CHARACTERS.filter((c) => EXTRA[c.id] && (into === "anyone" || (into === "men" ? c.pronouns === "he/him" : c.pronouns === "she/her")));
}

export type TypeResult = {
  match: HouseCharacter;
  /** How near, 0 to 100, for the page's meter. */
  score: number;
  runnerUp: HouseCharacter | null;
  /** The taker's answers that fit the match best, as [question, answer], best first. */
  because: { ask: string; label: string }[];
};

/** How far an answer's lean sits from a character, 0 (the same) to 1. */
function distance(lean: Lean, place: Record<Axis, number>): number {
  const keys = AXES.filter((k) => lean[k] !== undefined);
  return keys.reduce((sum, k) => sum + Math.abs(lean[k]! - place[k]), 0) / Math.max(keys.length, 1);
}

/** Whose type the answers describe. Ties go to the cast's own order, so the same answers always name the same one. */
export function typeResult(answers: TypeAnswers): TypeResult {
  const cast = typeQuizCast(answers.into);
  const leans = answers.picks.map((p, i) => TYPE_QUIZ[i].options[p]);
  const ranked = cast
    .map((c, order) => {
      const place = placeOf(c);
      const each = leans.map((o) => distance(o.lean, place));
      return { c, order, each, far: each.reduce((s, d) => s + d, 0) / each.length };
    })
    .sort((x, y) => x.far - y.far || x.order - y.order);
  const top = ranked[0];
  const because = top.each
    .map((d, i) => ({ d, i }))
    .sort((x, y) => x.d - y.d || x.i - y.i)
    .slice(0, 3)
    .map(({ i }) => ({ ask: TYPE_QUIZ[i].ask, label: leans[i].label }));
  // The nearest of fifteen is never far: 0.1 apart reads 94, 0.4 apart 76, and nobody is shown below 60.
  const score = Math.max(60, Math.min(99, Math.round(100 - top.far * 60)));
  return { match: top.c, score, runnerUp: ranked[1]?.c ?? null, because };
}

/** Their page with the visit tagged, opening on the text they've already sent (?text=1, lib/companion-preview.ts). */
export const typeQuizTextHref = (id: string) => `/characters/${encodeURIComponent(id)}?${new URLSearchParams({ utm_source: "quiz", utm_medium: "tool", text: "1" })}`;
export const typeQuizCardPath = (id: string) => `/api/og/quiz/${encodeURIComponent(id)}`;

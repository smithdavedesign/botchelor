import type { TownPhase } from "./town-shared";

/**
 * The Last Token (~/.botchelor-wave/town-art-lab/SPEC-F-play.md, P2): the arcade's lit cabinet has always had its coin
 * slot taped over, "for the last token". A short errand across town finds out why: Tuck at the arcade, Old Sal at the
 * laundromat, the coin telescope up the Heights, and back to Wally. Every step names one person and the stand-ins who
 * do it when they are not out this hour, so it can be finished at any hour.
 *
 * Pure: no clock, no storage, nothing fetched or posted, and light enough for the page (it carries the few hours it
 * needs, which tests/town-last-token.test.ts holds to lib/town-map.ts's timetables). The page keeps progress in localStorage (TOKEN_KEY) and in no
 * other place. What people say here is the show's English, like every other line in town; it never holds an ending word,
 * and nothing in it changes the show.
 */

export const TOKEN_KEY = "bz_town_quest";
/** The room the first and last steps happen in (lib/town-rooms.ts). */
export const TOKEN_ROOM = "arcade";
/** The thing on the map the third step is (lib/town-world.ts decor). */
export const TELESCOPE = "telescope";

/** Someone who can say a step: the venue they say it at, read mid-sentence (`at`), and the hours they are out there. */
export type Who = { id: string; name: string; venue: string; at: string; out: readonly TownPhase[] };
const ALL: readonly TownPhase[] = ["morning", "afternoon", "evening", "late"];
const TUCK: Who = { id: "local-tuck", name: "Tuck", venue: "retro_arcade", at: "the arcade", out: ["afternoon", "evening", "late"] };
const WALLY: Who = { id: "house-wally", name: "Wally", venue: "retro_arcade", at: "the arcade", out: ALL };
export type TokenStep = { n: 1 | 2 | 3 | 4; who: readonly Who[] | typeof TELESCOPE; inRoom: boolean; line: string };

/** How far along you are: the number of steps done, 0 to 4. */
export type TokenState = { done: number };

export const LAST_TOKEN: readonly TokenStep[] = [
  {
    n: 1,
    who: [TUCK, WALLY],
    inRoom: true,
    line: "That slot only takes the last token the town ever made. {next} saw it last.",
  },
  {
    n: 2,
    who: [
      { id: "local-sal", name: "Old Sal", venue: "laundromat", at: "the laundromat", out: ["morning", "afternoon", "evening"] },
      { id: "local-marge", name: "Captain Marge", venue: "pier_at_night", at: "the pier", out: ["morning", "afternoon", "evening"] },
      { id: "local-dot", name: "Dot", venue: "late_night_diner", at: "the late-night diner", out: ["morning", "evening", "late"] },
    ],
    inRoom: false,
    line: "Somebody fed it to the coin telescope up the Heights. Wanted one more look at the view.",
  },
  {
    n: 3,
    who: TELESCOPE,
    inRoom: false,
    line: "It's jammed. You give it a thump, and a token drops into your hand: the last one the town ever made.",
  },
  {
    n: 4,
    who: [WALLY, TUCK],
    inRoom: true,
    line: "...Huh. Fine. You can have the slot. (He peels the tape off.)",
  },
];

/** What the telescope shows when it isn't your step. */
export const TELESCOPE_IDLE = "It only ever finds the same star. Somebody keeps it pointed there on purpose.";

/** The cabinet's attract mode, once the token is in: the night the arcade opened, and why Wally keeps the place. */
export const TOKEN_STORY: readonly string[] = [
  "The arcade opened on a night of sea fog so thick nobody on the pier could read the sign. Wally lit every cabinet anyway, and waited.",
  "One person came in. They played Keep the Light with every token in their pocket, lost boat after boat, and laughed the whole time.",
  "When the last token was spent they waved and walked out into the fog. Wally taped the slot that night, and kept the lights on. He still does.",
];

/** The progress kept in storage, or a fresh start for anything else. */
export function readToken(raw: string | null): TokenState {
  try {
    const n = raw ? (JSON.parse(raw) as { done?: unknown }).done : 0;

    return { done: typeof n === "number" && Number.isInteger(n) ? Math.min(Math.max(n, 0), LAST_TOKEN.length) : 0 };
  } catch {
    return { done: 0 };
  }
}

export const tokenNext = (s: TokenState): TokenStep | null => LAST_TOKEN[s.done] ?? null;
export const tokenDone = (s: TokenState): boolean => s.done >= LAST_TOKEN.length;

/**
 * Who to go and see for a step at this hour, and where: the first of its people out then. The telescope step is the
 * telescope's. Null only when nobody is out, which a test keeps from happening.
 */
export function tokenHint(step: TokenStep, phase: TownPhase): Who | typeof TELESCOPE | null {
  if (step.who === TELESCOPE) return TELESCOPE;

  return step.who.find((x) => x.out.includes(phase)) ?? null;
}

/** Who says the next step among the people in sight: the first of its people there. */
export function tokenSpeaker(s: TokenState, here: readonly string[], room: string | null): string | null {
  const step = tokenNext(s);

  if (!step || step.who === TELESCOPE || (step.inRoom && room !== TOKEN_ROOM)) return null;

  return step.who.find((w) => here.includes(w.id))?.id ?? null;
}

/** A step's words as said at this hour: the first names who to see next. */
function lineOf(step: TokenStep, phase: TownPhase): string {
  const after = LAST_TOKEN[step.n];
  const next = after ? tokenHint(after, phase) : null;

  return step.line.replace("{next}", next && next !== TELESCOPE ? next.name : "Somebody");
}

/** Walking up to someone: when they are the next step's, what they say and the step done. */
export function tokenMeet(s: TokenState, id: string, room: string | null, phase: TownPhase): { state: TokenState; line: string; n: number } | null {
  const step = tokenNext(s);

  if (!step || step.who === TELESCOPE || (step.inRoom && room !== TOKEN_ROOM) || !step.who.some((w) => w.id === id)) return null;

  return { state: { done: s.done + 1 }, line: lineOf(step, phase), n: step.n };
}

/** Looking through the telescope: the token when it's your step, the same star otherwise. */
export function tokenLook(s: TokenState): { state: TokenState; line: string; n: number | null } {
  const step = tokenNext(s);

  return step?.who === TELESCOPE ? { state: { done: s.done + 1 }, line: step.line, n: step.n } : { state: s, line: TELESCOPE_IDLE, n: null };
}

/**
 * What this browser has done with a closed season (lib/season-guide.ts): which episodes it played to the end, and how it
 * called each date's ending before the episode showed it. The list ticks the first, the season's Play button goes to the
 * first episode not ticked, and the calls add up to a score. Kept on the device and never sent: there is nothing to sign
 * in for, and a call here is a game of its own, apart from the show's predictions and their points (lib/rules.ts).
 */
import { ENDINGS, type Ending } from "@/lib/rules";

const watchedKey = (season: string): string => `bz_watched_${season}`;
const callsKey = (season: string): string => `bz_calls_${season}`;

export function watchedEpisodes(season: string): number[] {
  try {
    const kept: unknown = JSON.parse(window.localStorage.getItem(watchedKey(season)) ?? "[]");
    return Array.isArray(kept) ? kept.filter((n): n is number => Number.isInteger(n)) : [];
  } catch {
    // A private window, or storage turned off: nothing is ticked.
    return [];
  }
}

export function markWatched(season: string, n: number): void {
  const seen = watchedEpisodes(season);
  if (seen.includes(n)) return;
  try {
    window.localStorage.setItem(watchedKey(season), JSON.stringify([...seen, n]));
  } catch {
    // A private window: it isn't ticked next time.
  }
}

/**
 * One date's call: what they said, and, once its episode has shown the ending, whether they were right. A null pick is a
 * date that told with no call made: its question stays shut, since a call after the ending is no call.
 */
export type Call = { pick: Ending | null; right?: boolean };
/** A season's calls, by date. */
export type Calls = Record<string, Call>;

const isEnding = (x: unknown): x is Ending => ENDINGS.some((ending) => ending === x);

/** One kept call as it was written, or null for anything else in its place: the device is the user's to edit. */
function readCall(kept: unknown): Call | null {
  if (!kept || typeof kept !== "object") return null;
  const { pick, right } = { pick: undefined, right: undefined, ...kept };
  if (pick === null) return { pick: null };
  if (!isEnding(pick)) return null;
  return right === true || right === false ? { pick, right } : { pick };
}

export function seasonCalls(season: string) {
  const calls: Calls = {};
  try {
    const kept: unknown = JSON.parse(window.localStorage.getItem(callsKey(season)) ?? "{}");
    if (!kept || typeof kept !== "object" || Array.isArray(kept)) return calls;
    for (const [id, value] of Object.entries(kept)) {
      const call = readCall(value);
      if (call) calls[id] = call;
    }
  } catch {
    // A private window, or storage turned off: no calls kept.
  }
  return calls;
}

/** Keeps one date's call and gives the season's calls with it, kept or not: the episode on screen still plays by it. */
export function saveCall(season: string, id: string, call: Call) {
  const calls: Calls = { ...seasonCalls(season), [id]: call };
  try {
    window.localStorage.setItem(callsKey(season), JSON.stringify(calls));
  } catch {
    // A private window: the call lasts as long as the page.
  }
  return calls;
}

/**
 * What a date's ending makes of the call on it (pure): right or wrong for one made, shut for one never made, and null
 * when there is nothing new to keep.
 */
export function settleCall(mine: Call | undefined, ending: Ending): Call | null {
  if (!mine) return { pick: null };
  return mine.pick && mine.right === undefined ? { pick: mine.pick, right: mine.pick === ending } : null;
}

/** How the calls on these endings went (pure), one answer per date that was called: an episode's own score. */
export function callsOn(endings: { id: string; ending: Ending }[], calls: Calls): boolean[] {
  return endings.flatMap((told) => {
    const pick = calls[told.id]?.pick;
    return pick ? [pick === told.ending] : [];
  });
}

/** The season's score so far (pure): the calls an episode has settled, and how many of those were right. */
export function scoreOf(calls: Calls) {
  const settled = Object.values(calls).filter((call) => call.right !== undefined);
  return { called: settled.length, right: settled.filter((call) => call.right).length };
}

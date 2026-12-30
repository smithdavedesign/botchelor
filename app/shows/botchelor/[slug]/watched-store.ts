/**
 * Which of a season's episodes this browser has played to the end (lib/season-guide.ts): the list ticks them and the
 * season's Play button goes to the first one it hasn't. Kept on the device and never sent: there is nothing to sign in for.
 */
const keyOf = (season: string): string => `bz_watched_${season}`;

export function watchedEpisodes(season: string): number[] {
  try {
    const kept: unknown = JSON.parse(window.localStorage.getItem(keyOf(season)) ?? "[]");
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
    window.localStorage.setItem(keyOf(season), JSON.stringify([...seen, n]));
  } catch {
    // A private window: it isn't ticked next time.
  }
}

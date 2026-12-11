/**
 * Your Season's switch (lib/your-season.ts, docs/your-season.md), in a module small enough for any page to read.
 * On unless YOUR_SEASON=0 (no deploy of code): then the page is a 404, nothing starts, and the doors to it are gone.
 * Seasons under way stay stored.
 */
export const yourSeasonOpen = (env: Record<string, string | undefined> = process.env): boolean => env.YOUR_SEASON?.trim() !== "0";

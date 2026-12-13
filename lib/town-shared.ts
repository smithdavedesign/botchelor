/**
 * The walkable town's few values the browser needs too (app/town): the times of day and the looks a visitor's figure can
 * wear. A leaf: no imports, so the street's script loads none of the server's code. The rest is lib/town-map.ts.
 */

/** The four looks of a day, by the visitor's own clock. */
export const TOWN_PHASES = ["morning", "afternoon", "evening", "late"] as const;
export type TownPhase = (typeof TOWN_PHASES)[number];
export const isTownPhase = (s: unknown): s is TownPhase => typeof s === "string" && (TOWN_PHASES as readonly string[]).includes(s);

/** The phase at an hour of the day (0 to 23): morning from 6, afternoon from 12, evening from 18, late from 23 to 6. */
export function townPhase(hour: number): TownPhase {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h >= 6 && h < 12) return "morning";
  if (h >= 12 && h < 18) return "afternoon";
  if (h >= 18 && h < 23) return "evening";
  return "late";
}

/** The looks a visitor's own figure can wear: a colour each, nothing to buy. */
export const TOWN_LOOKS = [
  { id: "coral", hue: 12 },
  { id: "teal", hue: 178 },
  { id: "violet", hue: 268 },
  { id: "amber", hue: 42 },
] as const;
export type TownLookId = (typeof TOWN_LOOKS)[number]["id"];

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

/**
 * The looks a visitor's own figure can wear, nothing to buy: every figure of lib/town-sprite.ts VISITOR_LOOKS by its id,
 * with the one colour the plain map draws it in (no picture yet, or none at all), so a chosen figure is never the first one's
 * coral there. tests/town.test.ts keeps the two lists in step.
 */
export const TOWN_LOOKS = [
  { id: "coral", hue: 12 },
  { id: "teal", hue: 178 },
  { id: "violet", hue: 268 },
  { id: "amber", hue: 42 },
  { id: "sky", hue: 200 },
  { id: "cobalt", hue: 222 },
  { id: "denim", hue: 212 },
  { id: "clay", hue: 24 },
  { id: "jade", hue: 162 },
  { id: "fern", hue: 132 },
  { id: "cherry", hue: 352 },
  { id: "moss", hue: 88 },
  { id: "pearl", hue: 322 },
  { id: "navy", hue: 232 },
  { id: "mint", hue: 150 },
  { id: "wheat", hue: 54 },
  { id: "lilac", hue: 284 },
  { id: "ink", hue: 302 },
] as const;
export type TownLookId = (typeof TOWN_LOOKS)[number]["id"];

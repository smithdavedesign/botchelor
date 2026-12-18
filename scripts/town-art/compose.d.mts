/** Types for scripts/town-art/compose.mjs, which stays plain JS (docs/town-art.md): the hours tests/town-art.test.ts holds to the game's own light. */
import type { TownPhase } from "../../lib/town-map";

/** The light of each hour on a clear day: what every colour is multiplied by, and how strongly the lamps shine. */
export const HOURS: Record<TownPhase, { tint: [red: number, green: number, blue: number]; glow: number }>;

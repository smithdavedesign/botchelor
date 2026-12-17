/** Types for scripts/town-art/closeup.mjs, which stays plain JS (docs/town-art.md): the check tests/town-art.test.ts runs too. */
import type { Thing } from "../../lib/town-things";
import type { TownSprite } from "./art.mjs";

/** What is wrong with a picture that stands on that much ground, in words; nothing when it keeps to the contract. */
export function faults(sprite: TownSprite, thing: Pick<Thing, "w" | "h">): string[];

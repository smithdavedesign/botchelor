/** Types for what tests/town-art.test.ts reads of scripts/town-art/ground/plan.mjs, which stays plain JS (docs/town-art.md). */

/** A street lamp of any kind (lib/town-light.ts). */
export function isLamp(name: string): boolean;
/** Whatever has a crown over a trunk, by the name of its picture. */
export function isTree(name: string): boolean;
/** How far the shade of something that grows reaches on a lawn, to each side and up and down; null for anything that does not grow. */
export function shadeOf(name: string): [side: number, down: number] | null;

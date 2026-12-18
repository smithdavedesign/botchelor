/** Types for scripts/town-art/atlas.mjs, which stays plain JS like the rest of the town's art pipeline. */

/**
 * Where each picture sits on the atlas: the sheet's size and every picture's top-left corner by name. Tallest first,
 * then by name, one clear pixel round each; the same pictures give the same layout in any order. Throws when a name is
 * used twice or the pictures do not fit in 2048 by 2048.
 */
export function packAtlas(items: ReadonlyArray<{ name: string; w: number; h: number }>): { w: number; h: number; at: Record<string, [x: number, y: number]> };

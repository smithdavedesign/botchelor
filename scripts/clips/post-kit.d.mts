/** Types for scripts/clips/post-kit.mjs, plain JS so it runs with no build step. */

/** One line per character credited to its creator (the episode JSON's opt-in `credit`), deduplicated by id. */
export function creditLines(characters?: { id?: string; name: string; credit?: { handle: string; name: string } }[]): string[];

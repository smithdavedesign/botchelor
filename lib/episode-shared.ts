import type { EpisodeView } from "./game";

/**
 * The episode page's shared copy for people signed out (app/episodes/[id]/page.tsx, lib/shared-cache.ts sharedWhen):
 * the date and its page's reads, kept SHARED_TTL_MS under this key.
 */
export const episodeSharedKey = (id: string): string => `episode:${id}`;

/**
 * Whether a date, as someone signed out sees it, may be shared between them: only an aired, finished, public date
 * that isn't hidden. A private, unlisted or unaired one (being filmed, waiting on its prediction window, held for a
 * watch party's room) and a hidden one are read afresh for each view and never kept, so nothing about them outlives a
 * change of visibility or a report. A view for a creator or host isn't someone signed out's, and never kept either.
 */
export function episodeShareable(view: EpisodeView | null | undefined): boolean {
  return Boolean(view && view.status === "ready" && view.revealed && view.visibility === "public" && !view.hidden && !view.is_creator && !view.is_host);
}

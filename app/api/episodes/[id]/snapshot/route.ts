import { snapshotResponse } from "@/app/date-snapshot";
import { datePhotoFacts } from "@/lib/date-photo";
import { getDb } from "@/lib/db";
import { authFromRequest, handle, json } from "@/lib/http";

/**
 * GET /api/episodes/<id>/snapshot: a date's snapshot as this visitor may see it, where /api/og/date-photo/<id> sends
 * everyone whose picture isn't the one everybody gets. Never put this address under a cache rule.
 *
 * Who may ask is the episode page's rule (datePhotoFacts): a private date's two owners and its host only, nobody else
 * for one hidden by reports, never an After Dark date; a 404 otherwise. A private character's face is drawn only for its
 * owner. It has no ending and no line of the date, whoever asks. It stays in their browser.
 */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const db = await getDb();
  const facts = await datePhotoFacts(db, id, authFromRequest(req)?.userId ?? null);
  if (!facts) return json({ error: "episode_not_found" }, 404);
  return snapshotResponse(db, facts, "private, max-age=86400");
});

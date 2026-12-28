import { snapshotResponse } from "@/app/date-snapshot";
import { datePhotoFacts } from "@/lib/date-photo";
import { getDb } from "@/lib/db";
import { handle } from "@/lib/http";

/** A date's snapshot changes only when a portrait does, and a thread asks for it on every visit: a day in the browser, a week at the CDN. */
const FOR_EVERYONE = "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800";

/**
 * GET /api/og/date-photo/<episode id>: a date's snapshot for the character's texts (app/date-snapshot.tsx), when it is
 * the same picture for everyone (DatePhotoFacts.shared: a public or unlisted date of two public characters).
 *
 * Cloudflare keeps every 2xx answer under /api/og/ for an hour and hands it to whoever asks next, whatever the headers
 * here say (docs/hosting.md, "Rules at Cloudflare"). Until 2026-12-28 this route drew a private character's face for its
 * owner, so the owner's visit could leave that face here for anyone. So it never looks at who is asking: a date whose
 * picture depends on that, one a stranger may not see and one that isn't there all get the same redirect, which
 * Cloudflare doesn't keep, to the address that does look (app/api/episodes/[id]/snapshot).
 */
export const GET = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const db = await getDb();
  const facts = await datePhotoFacts(db, id, null);
  if (facts?.shared) return snapshotResponse(db, facts, FOR_EVERYONE);
  // Relative: req.url is the container's own address behind the proxy.
  return new Response(null, { status: 307, headers: { location: `/api/episodes/${encodeURIComponent(id)}/snapshot`, "cache-control": "private, no-store" } });
});

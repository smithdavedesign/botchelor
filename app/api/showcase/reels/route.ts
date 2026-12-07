import { getDb } from "@/lib/db";
import { handle, json } from "@/lib/http";
import { afterDarkCounts, listShowcase, parseFilters, seenFilters, showcaseViewer } from "@/lib/showcase";
import { asOfFrom, REEL_PAGE } from "@/app/showcase/reels/reel-shared";

export const dynamic = "force-dynamic";

/** The next page of the reels (app/showcase/reels): the showcase's posts, most liked this week first (what this browser has seen last), and the After Dark counts. */
export const GET = handle(async (req: Request) => {
  const db = await getDb();
  const v = await showcaseViewer(db, req);
  const q = new URL(req.url).searchParams;
  const f = seenFilters(v, parseFilters(q));
  // Most liked this week first unless asked otherwise (parseFilters leaves `sort` undefined, so it can't be spread over).
  const r = await listShowcase(db, v, { ...f, sort: f.sort ?? "trending" }, { pageSize: REEL_PAGE, mix: true, seenBefore: asOfFrom(q.get("as_of")) });
  const locked = await afterDarkCounts(db, v, r.posts.flatMap((p) => [p.character, p.partner].flatMap((c) => (c ? [c.id] : []))));
  return json({ ...r, locked });
});

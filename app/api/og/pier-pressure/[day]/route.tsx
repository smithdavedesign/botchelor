import { ImageResponse } from "next/og";
import { getDb } from "@/lib/db";
import { handle, json } from "@/lib/http";
import { OG_BODY, OG_DISPLAY, OG_NIGHT, OgKicker, OgLetterbox, ogFontOptions } from "@/lib/og-type";
import { siteUrl } from "@/lib/site";
import { frontPage, latestTabloidIssue, tabloidIssue, type TabloidIssue } from "@/lib/tabloid";

const SIZE = { width: 1200, height: 630 };
/** A day's issue is written once and never changes: an hour in a browser, a day at the edge. */
const CACHE = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * GET /api/og/pier-pressure/<day>: the front page of that day's Pier Pressure as a share card (lib/tabloid.ts), the
 * og:image of /pier-pressure: the masthead, the day and its first three headlines. A day with no issue of its own
 * shows the newest one from the days just before it, as the page does. Words only, so nothing here is a generated
 * picture. English, and the same for everyone (tests/share-pictures.test.ts). $0: no model call. Never how a date
 * ended: a headline is a stored story's, and no story carries one.
 */
export const GET = handle(async (_req: Request, ctx: { params: Promise<{ day: string }> }) => {
  const { day } = await ctx.params;
  if (!DAY.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) return json({ error: "issue_not_found" }, 404);
  const db = await getDb();
  const issue = (await tabloidIssue(db, day)) ?? (await latestTabloidIssue(db, new Date(`${day}T23:59:59Z`)));
  if (!issue) return json({ error: "issue_not_found" }, 404);
  return new ImageResponse(<FrontPage issue={issue} />, { ...SIZE, headers: { "cache-control": CACHE }, ...(await ogFontOptions()) });
});

function FrontPage({ issue }: { issue: TabloidIssue }) {
  const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${issue.day}T00:00:00Z`));
  const [lead, ...rest] = frontPage(issue);
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", position: "relative", background: OG_NIGHT.bg, color: OG_NIGHT.ink, fontFamily: OG_BODY, padding: "60px 72px" }}>
      <OgLetterbox />
      <OgKicker>{`Heartsease-on-Sea · ${date}`}</OgKicker>
      <div style={{ display: "flex", fontFamily: OG_DISPLAY, fontSize: 84, fontWeight: 800, lineHeight: 1, letterSpacing: -1, marginTop: 10 }}>Pier Pressure</div>
      <div style={{ display: "flex", width: "100%", height: 4, background: OG_NIGHT.gold, marginTop: 20 }} />
      <div style={{ display: "flex", fontFamily: OG_DISPLAY, fontSize: 50, fontWeight: 700, lineHeight: 1.12, marginTop: 26 }}>{lead}</div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 22 }}>
        {rest.map((headline) => (
          <div key={headline} style={{ display: "flex", fontSize: 30, lineHeight: 1.25, color: OG_NIGHT.soft, marginTop: 8 }}>
            {`· ${headline}`}
          </div>
        ))}
      </div>
      <div style={{ display: "flex", fontSize: 26, color: OG_NIGHT.gold, marginTop: "auto" }}>{`${new URL(siteUrl()).host}/pier-pressure`}</div>
    </div>
  );
}

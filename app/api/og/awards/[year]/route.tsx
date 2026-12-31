import { ImageResponse } from "next/og";
import { markedImageResponse } from "@/lib/ai-mark";
import { avatarGradientCss, avatarPalette, initials } from "@/lib/avatar";
import { awardsNight, type AwardsNightTitle } from "@/lib/awards-night";
import { portraitJpeg } from "@/lib/date-photo";
import { getDb } from "@/lib/db";
import { handle, json } from "@/lib/http";
import { shortName } from "@/lib/names";
import { OG_BODY, OG_DISPLAY, OG_NIGHT, OgKicker, OgLetterbox, ogFontOptions } from "@/lib/og-type";
import { RATING_CATEGORIES } from "@/lib/rules";
import { siteUrl } from "@/lib/site";
import { soft } from "@/lib/soft";

const SIZE = { width: 1200, height: 630 };
/** A held night's winners don't change, so a day at the edge. */
const CACHE = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";
const FACE = { width: 150, height: 150 };
/** How many winners fit across the card. */
const SHOWN = 5;

/**
 * GET /api/og/awards/<year>: a held Heartsease Awards night's share card (lib/awards-night.ts), the og:image of
 * /awards/<year>: the first few winners' faces, each under its title. Only a night that's been held, so it can't name a
 * winner early. English, and the same for everyone (tests/share-pictures.test.ts). $0: no model call.
 */
export const GET = handle(async (_req: Request, ctx: { params: Promise<{ year: string }> }) => {
  const { year } = await ctx.params;
  const db = await getDb();
  const night = /^\d{4}$/.test(year) ? await awardsNight(db, Number(year)) : null;
  if (!night) return json({ error: "awards_night_not_found" }, 404);
  const shown = night.titles.slice(0, SHOWN);
  const faces = await Promise.all(shown.map((w) => portraitJpeg(db, w.winner.id, FACE).catch(soft("awards card: portrait", null))));
  const card = new ImageResponse(<NightCard year={night.year} shown={shown} faces={faces} more={night.titles.length - shown.length} />, { ...SIZE, headers: { "cache-control": CACHE }, ...(await ogFontOptions()) });
  return faces.some(Boolean) ? markedImageResponse(card) : card;
});

function NightCard({ year, shown, faces, more }: { year: number; shown: AwardsNightTitle[]; faces: (string | null)[]; more: number }) {
  const titleOf = new Map<string, string>(RATING_CATEGORIES.map((c) => [c.id, c.board]));
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", position: "relative", background: OG_NIGHT.bg, color: OG_NIGHT.ink, fontFamily: OG_BODY, padding: "64px 72px" }}>
      <OgLetterbox />
      <OgKicker>{`Heartsease-on-Sea · New Year's Eve ${year}`}</OgKicker>
      <div style={{ display: "flex", fontFamily: OG_DISPLAY, fontSize: 76, fontWeight: 800, lineHeight: 1.05, letterSpacing: -1, marginTop: 14 }}>The Heartsease Awards</div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 44 }}>
        {shown.map((w, i) => (
          <div key={w.category} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 200 }}>
            {faces[i] ? (
              // eslint-disable-next-line @next/next/no-img-element -- Satori renders a plain <img>, not next/image
              <img src={faces[i]!} alt="" width={FACE.width} height={FACE.height} style={{ borderRadius: FACE.width / 2, objectFit: "cover", border: `5px solid ${OG_NIGHT.gold}` }} />
            ) : (
              <div style={{ display: "flex", width: FACE.width, height: FACE.height, borderRadius: FACE.width / 2, alignItems: "center", justifyContent: "center", background: avatarGradientCss(avatarPalette(w.winner.id, w.winner.hue)), color: OG_NIGHT.ink, fontSize: 58, fontWeight: 800 }}>
                {initials(w.winner.name)}
              </div>
            )}
            <div style={{ display: "flex", fontSize: 30, fontWeight: 700, marginTop: 16 }}>{shortName(w.winner.name)}</div>
            <div style={{ display: "flex", fontSize: 22, color: OG_NIGHT.gold, marginTop: 4, textAlign: "center" }}>{titleOf.get(w.category)}</div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", fontSize: 26, color: OG_NIGHT.soft, marginTop: "auto" }}>{`${more > 0 ? `and ${more} more · ` : ""}${new URL(siteUrl()).host}/awards/${year}`}</div>
    </div>
  );
}

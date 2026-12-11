import { ImageResponse } from "next/og";
import { markedImageResponse } from "@/lib/ai-mark";
import { avatarGradientCss, avatarPalette, initials } from "@/lib/avatar";
import { portraitJpeg } from "@/lib/date-photo";
import { getDb } from "@/lib/db";
import { handle } from "@/lib/http";
import { OG_BODY, OG_DISPLAY, OG_NIGHT, OgKicker, ogFontOptions } from "@/lib/og-type";
import { POD_TITLE, podHosts } from "@/lib/pod";
import { siteUrl } from "@/lib/site";
import { soft } from "@/lib/soft";

/** Square, at the size the podcast directories ask for at least (1400 to 3000 pixels a side). */
const SIZE = { width: 1400, height: 1400 };
/** The hosts change at most once a month: a day in a browser and at the edge. */
const CACHE = "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800";
const FACE = { width: 420, height: 420 };

/**
 * GET /api/og/pod/cover: the Botchelor Pod's cover art (lib/pod.ts), the picture the feed names for the podcast apps:
 * the show's name and this month's two hosts. $0: no model call.
 */
export const GET = handle(async () => {
  const db = await getDb();
  const hosts = await podHosts(db, new Date());
  const pair = [hosts.gossip, hosts.sceptic];
  const faces = await Promise.all(pair.map((h) => portraitJpeg(db, h.id, FACE).catch(soft("pod cover: portrait", null))));
  const card = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between", padding: "110px 90px 100px", background: OG_NIGHT.bg, color: OG_NIGHT.ink, fontFamily: OG_BODY }}>
        <OgKicker>The AI dating show, weekly</OgKicker>
        <div style={{ display: "flex", gap: 70 }}>
          {pair.map((h, i) => (
            <div key={h.id} style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
              {faces[i] ? (
                // eslint-disable-next-line @next/next/no-img-element -- Satori renders a plain <img>
                <img src={faces[i]!} alt="" width={FACE.width} height={FACE.height} style={{ borderRadius: 210, objectFit: "cover", border: `8px solid ${i === 0 ? OG_NIGHT.accent : OG_NIGHT.gold}` }} />
              ) : (
                <div style={{ display: "flex", width: FACE.width, height: FACE.height, borderRadius: 210, alignItems: "center", justifyContent: "center", background: avatarGradientCss(avatarPalette(h.id, null)), color: "#fff", fontSize: 160, fontWeight: 800 }}>
                  {initials(h.name)}
                </div>
              )}
              <div style={{ display: "flex", fontSize: 54, fontWeight: 700, marginTop: 26 }}>{h.first}</div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <div style={{ display: "flex", fontFamily: OG_DISPLAY, fontSize: 150, fontWeight: 800, lineHeight: 1.05, textAlign: "center" }}>{POD_TITLE}</div>
          <div style={{ display: "flex", fontSize: 46, fontWeight: 500, color: OG_NIGHT.soft, marginTop: 24 }}>{new URL(siteUrl()).host}</div>
        </div>
      </div>
    ),
    { ...SIZE, headers: { "cache-control": CACHE }, ...(await ogFontOptions()) },
  );
  return faces.some(Boolean) ? markedImageResponse(card) : card;
});

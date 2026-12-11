import { ImageResponse } from "next/og";
import { markedImageResponse } from "@/lib/ai-mark";
import { avatarGradientCss, avatarPalette, initials } from "@/lib/avatar";
import { portraitJpeg } from "@/lib/date-photo";
import { getDb } from "@/lib/db";
import { handle, json } from "@/lib/http";
import { english } from "@/lib/i18n/translate";
import { OG_BODY, OG_DISPLAY, OG_NIGHT, OgKicker, ogFontOptions } from "@/lib/og-type";
import { siteUrl } from "@/lib/site";
import { soft } from "@/lib/soft";
import { characterWrapped, defaultWrappedYear, WRAPPED_WORDS } from "@/lib/wrapped";

/** 4:5: the tallest picture X, Instagram and TikTok's photo posts all show whole. */
const SIZE = { width: 1080, height: 1350 };
/** The year's count moves as dates air: ten minutes in a browser, an hour at the edge. */
const CACHE = "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400";
const FACE = { width: 300, height: 300 };

/**
 * GET /api/og/wrapped/<character>[?year=2026]: a character's Wrapped as one picture to post (lib/wrapped.ts): the face,
 * the year's title, the tallies and the guess at next year. Only a public character with an aired date that year;
 * anything else is a 404. $0: no model call.
 */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const raw = new URL(req.url).searchParams.get("year");
  const db = await getDb();
  const w = await characterWrapped(db, id, raw && /^\d{4}$/.test(raw) ? Number(raw) : defaultWrappedYear());
  if (!w) return json({ error: "wrapped_not_found" }, 404);
  const face = await portraitJpeg(db, w.id, FACE).catch(soft("wrapped card: portrait", null));
  const words = WRAPPED_WORDS[w.kind];
  const stats: [number, string][] = [
    [w.dates, w.dates === 1 ? "aired date" : "aired dates"],
    [w.second_dates, w.second_dates === 1 ? "second date" : "second dates"],
    [w.disasters, w.disasters === 1 ? "disaster" : "disasters"],
  ];
  const card = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", padding: "70px 70px 56px", background: OG_NIGHT.bg, color: OG_NIGHT.ink, fontFamily: OG_BODY }}>
        <OgKicker>{`Botchelor Wrapped ${w.year}`}</OgKicker>
        <div style={{ display: "flex", marginTop: 40 }}>
          {face ? (
            // eslint-disable-next-line @next/next/no-img-element -- Satori renders a plain <img>
            <img src={face} alt="" width={FACE.width} height={FACE.height} style={{ borderRadius: 150, objectFit: "cover", border: `6px solid ${OG_NIGHT.accent}` }} />
          ) : (
            <div style={{ display: "flex", width: FACE.width, height: FACE.height, borderRadius: 150, alignItems: "center", justifyContent: "center", background: avatarGradientCss(avatarPalette(w.id, w.hue)), color: "#fff", fontSize: 120, fontWeight: 800 }}>
              {initials(w.name)}
            </div>
          )}
        </div>
        <div style={{ display: "flex", fontFamily: OG_DISPLAY, fontSize: w.name.length > 16 ? 72 : 88, fontWeight: 800, marginTop: 30, textAlign: "center" }}>{w.name}</div>
        <div style={{ display: "flex", fontSize: 42, fontWeight: 700, color: OG_NIGHT.gold, marginTop: 6, textAlign: "center" }}>{words.title}</div>
        <div style={{ display: "flex", width: "100%", justifyContent: "space-between", marginTop: 56 }}>
          {stats.map(([n, label]) => (
            <div key={label} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 300 }}>
              <div style={{ display: "flex", fontFamily: OG_DISPLAY, fontSize: 110, fontWeight: 800, lineHeight: 1 }}>{n}</div>
              <div style={{ display: "flex", fontSize: 30, fontWeight: 500, color: OG_NIGHT.soft, marginTop: 8 }}>{label}</div>
            </div>
          ))}
        </div>
        {w.top && w.top.dates >= 2 && <div style={{ display: "flex", fontSize: 34, fontWeight: 500, color: OG_NIGHT.soft, marginTop: 48, textAlign: "center" }}>{`Saw the most of ${w.top.name}`}</div>}
        <div style={{ display: "flex", fontSize: 36, fontWeight: 600, lineHeight: 1.3, marginTop: "auto", textAlign: "center" }}>{english(words.prediction, { first: w.first, top: w.top?.name ?? "", next: w.year + 1 })}</div>
        <div style={{ display: "flex", fontSize: 28, fontWeight: 500, color: OG_NIGHT.soft, marginTop: 30 }}>{new URL(siteUrl()).host}</div>
      </div>
    ),
    { ...SIZE, headers: { "cache-control": CACHE }, ...(await ogFontOptions()) },
  );
  return face ? markedImageResponse(card) : card;
});

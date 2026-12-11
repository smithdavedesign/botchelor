import { ImageResponse } from "next/og";
import { adviceBySlug, leadingTake } from "@/lib/advice";
import { markedImageResponse } from "@/lib/ai-mark";
import { avatarGradientCss, avatarPalette, initials } from "@/lib/avatar";
import { portraitJpeg } from "@/lib/date-photo";
import { getDb } from "@/lib/db";
import { handle, json } from "@/lib/http";
import { OG_BODY, OG_DISPLAY, OG_NIGHT, OgKicker, OgLetterbox, ogFontOptions } from "@/lib/og-type";
import { soft } from "@/lib/soft";

const SIZE = { width: 1200, height: 630 };
/** A published question's words don't change; its leading take can (votes), so an hour at the edge. */
const CACHE = "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400";
const FACE = { width: 220, height: 220 };
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/**
 * GET /api/og/advice/<slug>[?who=<character>]: the share card of a Dear Botchelor question (lib/advice.ts): the
 * dilemma, and one take on it with its face (the one named, else the one with the most votes). Only a published
 * question; anything else is a 404. $0: no model call.
 */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  const db = await getDb();
  const q = await adviceBySlug(db, slug);
  if (!q) return json({ error: "advice_not_found" }, 404);
  const take = leadingTake(q, new URL(req.url).searchParams.get("who"));
  const face = await portraitJpeg(db, take.who, FACE).catch(soft("advice card: portrait", null));
  const card = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", position: "relative", padding: "64px 80px", background: OG_NIGHT.bg, color: OG_NIGHT.ink, fontFamily: OG_BODY }}>
        <OgLetterbox />
        <OgKicker>{"Botchelor · Dear Botchelor"}</OgKicker>
        <div style={{ display: "flex", fontFamily: OG_DISPLAY, fontSize: q.question.length > 90 ? 40 : 48, fontWeight: 800, lineHeight: 1.14, marginTop: 22 }}>{`“${cut(q.question, 150)}”`}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 36, marginTop: "auto" }}>
          {face ? (
            // eslint-disable-next-line @next/next/no-img-element -- Satori renders a plain <img>
            <img src={face} alt="" width={FACE.width} height={FACE.height} style={{ borderRadius: 28, objectFit: "cover" }} />
          ) : (
            <div style={{ display: "flex", width: FACE.width, height: FACE.height, borderRadius: 28, alignItems: "center", justifyContent: "center", background: avatarGradientCss(avatarPalette(take.who, take.hue)), color: "#fff", fontSize: 96, fontWeight: 800 }}>
              {initials(take.name)}
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: OG_NIGHT.gold }}>{`${take.name} says`}</div>
            <div style={{ display: "flex", fontSize: 30, fontWeight: 500, lineHeight: 1.3, color: OG_NIGHT.soft, marginTop: 10 }}>{cut(take.text, 170)}</div>
          </div>
        </div>
      </div>
    ),
    { ...SIZE, headers: { "cache-control": CACHE }, ...(await ogFontOptions()) },
  );
  return face ? markedImageResponse(card) : card;
});

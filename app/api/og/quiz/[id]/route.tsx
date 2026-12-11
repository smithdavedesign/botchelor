import { ImageResponse } from "next/og";
import { OG_BODY, OG_DISPLAY, OG_NIGHT, OgKicker, OgLetterbox, ogFontOptions } from "@/lib/og-type";
import { markedImageResponse } from "@/lib/ai-mark";
import { avatarGradientCss, avatarPalette, initials } from "@/lib/avatar";
import { portraitJpeg } from "@/lib/date-photo";
import { getDb } from "@/lib/db";
import { handle, json } from "@/lib/http";
import { soft } from "@/lib/soft";
import { typeQuizCast } from "@/lib/type-quiz";

const SIZE = { width: 1200, height: 630 };
/** The cast's faces change with a season at most: a day at the edge. */
const CACHE = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";
const FACE = { width: 360, height: 480 };

/**
 * GET /api/og/quiz/<character>: the share card of a "What's your type?" result (lib/type-quiz.ts): the character's
 * face, "My type is <name>" and the question back at whoever sees it. Only the quiz's own cast (the house characters);
 * anyone else is a 404. $0: no model call.
 */
export const GET = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const c = typeQuizCast().find((x) => x.id === id);
  if (!c) return json({ error: "not_in_quiz" }, 404);
  const face = await getDb()
    .then((db) => portraitJpeg(db, c.id, FACE))
    .catch(soft("quiz card: portrait", null));
  const card = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", alignItems: "center", padding: "70px 80px", gap: 56, background: OG_NIGHT.bg, color: OG_NIGHT.ink, fontFamily: OG_BODY }}>
        <OgLetterbox />
        {face ? (
          // eslint-disable-next-line @next/next/no-img-element -- Satori renders a plain <img>
          <img src={face} alt="" width={FACE.width} height={FACE.height} style={{ borderRadius: 28, objectFit: "cover" }} />
        ) : (
          <div style={{ display: "flex", width: FACE.width, height: FACE.height, borderRadius: 28, alignItems: "center", justifyContent: "center", background: avatarGradientCss(avatarPalette(c.id, c.hue)), color: "#fff", fontSize: 150, fontWeight: 800 }}>
            {initials(c.name)}
          </div>
        )}
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <OgKicker>{"Botchelor · What's your type?"}</OgKicker>
          <div style={{ display: "flex", fontSize: 40, fontWeight: 500, color: OG_NIGHT.soft, marginTop: 26 }}>My type is</div>
          <div style={{ display: "flex", fontFamily: OG_DISPLAY, fontSize: c.name.length > 16 ? 76 : 92, fontWeight: 800, lineHeight: 1.04, letterSpacing: -1 }}>{c.name}</div>
          <div style={{ display: "flex", fontSize: 38, fontWeight: 600, color: OG_NIGHT.gold, marginTop: 14 }}>{c.archetype}</div>
          <div style={{ display: "flex", fontSize: 34, fontWeight: 500, color: OG_NIGHT.soft, marginTop: 34 }}>Eight questions. Who do you get?</div>
        </div>
      </div>
    ),
    { ...SIZE, headers: { "cache-control": CACHE }, ...(await ogFontOptions()) },
  );
  return face ? markedImageResponse(card) : card;
});

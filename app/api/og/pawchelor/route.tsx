import { ImageResponse } from "next/og";
import { handle, json } from "@/lib/http";
import { OG_BODY, OG_DISPLAY, OG_NIGHT, OgKicker, OgLetterbox, ogFontOptions } from "@/lib/og-type";
import { PAW_EGO_LABELS, PAW_OUTCOME_LABELS, playdate, readPaw } from "@/lib/pawchelor";

const SIZE = { width: 1200, height: 630 };
/** The same answers always draw the same card: a day at the edge. */
const CACHE = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";

/**
 * GET /api/og/pawchelor?name=…&species=…&ego=…&t=…&with=…: the share card of a Pawchelor result (lib/pawchelor.ts):
 * the two pets' names, how it ended and the owner's line from the sofa. The name passes the same checks as the page
 * (readPaw), so a refused name draws nothing. $0: no model call, no picture.
 */
export const GET = handle(async (req: Request) => {
  const params: Record<string, string[]> = {};
  for (const [k, v] of new URL(req.url).searchParams) (params[k] ??= []).push(v);
  const read = readPaw(params);
  if (!read.ok) return json({ error: read.reason === "name" ? "name_refused" : "answers_missing" }, 404);
  const d = playdate(read.paw);
  const pair = `${read.paw.name} × ${d.pet.name}`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", flexDirection: "column", justifyContent: "center", padding: "70px 90px", background: OG_NIGHT.bg, color: OG_NIGHT.ink, fontFamily: OG_BODY }}>
        <OgLetterbox />
        <OgKicker>{"Botchelor · Pawchelor"}</OgKicker>
        <div style={{ display: "flex", fontFamily: OG_DISPLAY, fontSize: pair.length > 26 ? 64 : 84, fontWeight: 800, lineHeight: 1.04, marginTop: 24, letterSpacing: -1 }}>{pair}</div>
        <div style={{ display: "flex", fontSize: 40, fontWeight: 600, color: OG_NIGHT.gold, marginTop: 18 }}>{`${PAW_OUTCOME_LABELS[d.outcome]} · ${d.score}/100`}</div>
        <div style={{ display: "flex", fontSize: 32, fontWeight: 500, color: OG_NIGHT.soft, marginTop: 26, lineHeight: 1.3 }}>{`“${d.says}”`}</div>
        <div style={{ display: "flex", fontSize: 28, fontWeight: 500, color: OG_NIGHT.soft, marginTop: 14 }}>{`${d.owner.name}, from the sofa · ${read.paw.name}'s alter ego: ${PAW_EGO_LABELS[read.paw.ego]}`}</div>
      </div>
    ),
    { ...SIZE, headers: { "cache-control": CACHE }, ...(await ogFontOptions()) },
  );
});

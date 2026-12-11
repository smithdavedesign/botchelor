import { ImageResponse } from "next/og";
import { OG_BODY, OG_DISPLAY, OG_NIGHT, ogFontOptions } from "@/lib/og-type";
import { markedImageResponse } from "@/lib/ai-mark";
import { avatarGradientCss, avatarPalette, initials } from "@/lib/avatar";
import { portraitJpeg } from "@/lib/date-photo";
import { getDb } from "@/lib/db";
import { getEpisodeView, type CharacterRef } from "@/lib/game";
import { handle, json } from "@/lib/http";
import { shortName } from "@/lib/names";
import { receiptOf, type Receipt } from "@/lib/receipt";
import { siteUrl } from "@/lib/site";
import { soft } from "@/lib/soft";

/** 4:5: the tallest picture X, Instagram and TikTok's photo posts all show whole. */
const SIZE = { width: 1080, height: 1350 };
/** An aired date's lines never change: an hour at the edge, a day stale. */
const CACHE = "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400";
const FACE = { width: 120, height: 120 };

/**
 * GET /api/og/receipt/<episode>[?from=<line>]: a few lines of an aired date as a phone's text thread (lib/receipt.ts),
 * a picture to post where a link card doesn't travel. Side b is the contact at the top and writes on the left; side a
 * answers on the right. Only a public date that has aired (what a logged-out viewer may read): anything else, or a
 * date too short for one, is a 404. It never shows the ending. $0: no model call.
 */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const fromRaw = new URL(req.url).searchParams.get("from");
  const from = fromRaw && /^\d{1,4}$/.test(fromRaw) ? Number(fromRaw) : null;
  const db = await getDb();
  const episode = await getEpisodeView(db, id, null);
  const open = episode && !episode.hidden && episode.revealed && episode.visibility === "public";
  const receipt = open && episode.transcript ? receiptOf(episode.transcript, { bestLine: episode.best_line ?? null, from }) : null;
  if (!episode || !receipt) return json({ error: "receipt_not_found" }, 404);
  const faces = await Promise.all(episode.characters.map((c) => portraitJpeg(db, c.id, FACE).catch(soft("receipt: portrait", null))));
  const card = new ImageResponse(<ReceiptCard characters={episode.characters} faces={faces} receipt={receipt} />, { ...SIZE, headers: { "cache-control": CACHE }, ...(await ogFontOptions()) });
  return faces.some(Boolean) ? markedImageResponse(card) : card;
});

function Face({ c, src, size }: { c: CharacterRef; src: string | null; size: number }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- Satori renders a plain <img>
    <img src={src} alt="" width={size} height={size} style={{ borderRadius: size / 2, objectFit: "cover" }} />
  ) : (
    <div style={{ display: "flex", width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", background: avatarGradientCss(avatarPalette(c.id, c.hue)), color: "#fff", fontSize: size * 0.42, fontWeight: 800 }}>
      {initials(c.name)}
    </div>
  );
}

function ReceiptCard({ characters, faces, receipt }: { characters: [CharacterRef, CharacterRef]; faces: (string | null)[]; receipt: Receipt }) {
  const [a, b] = characters;
  const longest = Math.max(...receipt.lines.map((l) => l.text.length));
  const size = longest > 120 ? 38 : longest > 70 ? 44 : 50;
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: OG_NIGHT.bar, color: OG_NIGHT.ink, fontFamily: OG_BODY }}>
      {/* The thread's header: who side a is texting. */}
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "54px 0 28px", borderBottom: "2px solid rgba(255,247,242,0.14)" }}>
        <Face c={b} src={faces[1] ?? null} size={FACE.width} />
        <div style={{ display: "flex", marginTop: 14, fontSize: 36, fontWeight: 700 }}>{shortName(b.name) || b.name}</div>
        <div style={{ display: "flex", marginTop: 4, fontSize: 24, color: OG_NIGHT.soft }}>{`on a date with ${shortName(a.name) || a.name}`}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, justifyContent: "center", padding: "0 56px", gap: 26 }}>
        {receipt.lines.map((l, i) => (
          <div key={i} style={{ display: "flex", justifyContent: l.side === "a" ? "flex-end" : "flex-start" }}>
            <div
              style={{
                display: "flex",
                maxWidth: 800,
                padding: "22px 30px",
                borderRadius: 38,
                fontSize: size,
                lineHeight: 1.22,
                background: l.side === "a" ? OG_NIGHT.accent : "rgba(255,247,242,0.14)",
                color: l.side === "a" ? "#fff" : OG_NIGHT.ink,
              }}
            >
              {l.text}
            </div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "0 0 50px" }}>
        <div style={{ display: "flex", fontFamily: OG_DISPLAY, fontStyle: "italic", fontWeight: 600, fontSize: 40, color: OG_NIGHT.gold }}>How does it end?</div>
        <div style={{ display: "flex", marginTop: 8, fontSize: 28, color: OG_NIGHT.soft }}>{`${new URL(siteUrl()).host} · an AI dating show`}</div>
      </div>
    </div>
  );
}

import { ImageResponse } from "next/og";
import { OG_BODY, OG_DISPLAY, OG_NIGHT, OG_PAIR_FACE, OgLetterbox, OgPair, ogFontOptions } from "@/lib/og-type";
import { markedImageResponse, SHARE_CARD_CACHE } from "@/lib/ai-mark";
import { portraitJpeg } from "@/lib/date-photo";
import { getDb } from "@/lib/db";
import { getEpisodeView } from "@/lib/game";
import { DATE_VARIABLES, dateNumberOf, endingWithDetail, VARIABLE_LABELS } from "@/lib/rules";
import { venueName } from "@/lib/venues";

export const alt = "A Botchelor episode box score";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = OG_NIGHT.ink;
const MUTED = OG_NIGHT.soft;
const PAPER = OG_NIGHT.bg;
const ACCENT = OG_NIGHT.accent;

/** The box score share card (PRD "Further ideas"). Numbers only after the finale airs, so it can't leak the outcome. */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let episode = null;
  let portraits: (string | null)[] = [null, null];
  try {
    const db = await getDb();
    episode = await getEpisodeView(db, id, null);
    // A date hidden after reports shows on no page but its creators' (app/episodes/[id]/page.tsx), so it has no card either.
    if (episode?.hidden) episode = null;
    if (episode) portraits = await Promise.all(episode.characters.map((c) => portraitJpeg(db, c.id, OG_PAIR_FACE)));
  } catch {
    episode = null;
  }
  const box = episode?.box_score; // present only once the finale has aired for a spectator

  // Satori (next/og) requires an explicit `display` on every <div> with more than one child; it is safe on
  // single-child ones too, so every div here sets it, and every text node is a single child of its div.
  const card = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: "48px 72px 52px", background: PAPER, color: INK, position: "relative", fontFamily: OG_BODY }}>
        <OgLetterbox />
        <div style={{ display: "flex", fontSize: 30, color: ACCENT, fontWeight: 700 }}>Botchelor · box score</div>
        {episode ? (
          <OgPair pair={episode.characters} portraits={portraits} place={episode.venue ? venueName(episode.venue) : undefined} />
        ) : (
          <div style={{ display: "flex", fontFamily: OG_DISPLAY, fontSize: 56, fontWeight: 800, marginTop: 30 }}>Botchelor</div>
        )}
        {box ? (
          <div style={{ display: "flex", flexDirection: "column", marginTop: 38, gap: 18 }}>
            {DATE_VARIABLES.map((v) => (
              <div key={v} style={{ display: "flex", alignItems: "center", gap: 20 }}>
                <div style={{ display: "flex", width: 300, fontSize: 30, color: MUTED }}>{VARIABLE_LABELS[v]}</div>
                <div style={{ display: "flex", width: 560, height: 30, background: "rgba(255,247,242,0.14)", borderRadius: 15 }}>
                  <div style={{ display: "flex", width: `${box[v].final * 5.6}px`, height: 30, background: ACCENT, borderRadius: 15 }} />
                </div>
                <div style={{ display: "flex", fontSize: 30, fontWeight: 700, width: 90 }}>{box[v].delta > 0 ? `+${box[v].delta}` : String(box[v].delta)}</div>
              </div>
            ))}
            {episode?.ending && (
              <div style={{ display: "flex", fontSize: 36, marginTop: 20, fontWeight: 700 }}>{`Ending: ${endingWithDetail(episode.ending, dateNumberOf(episode), episode.ending_detail)}`}</div>
            )}
          </div>
        ) : (
          <div style={{ display: "flex", fontSize: 40, marginTop: 40, color: MUTED }}>
            Predict how this blind date ends, for free points. The box score reveals once the finale airs.
          </div>
        )}
      </div>
    ),
    { ...size, headers: SHARE_CARD_CACHE, ...(await ogFontOptions()) },
  );
  // A card with a generated portrait in it is marked AI-generated, in its PNG's XMP and its headers (lib/ai-mark.ts).
  return portraits.some(Boolean) ? markedImageResponse(card) : card;
}

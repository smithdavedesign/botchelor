import { ImageResponse } from "next/og";
import { markedImageResponse } from "@/lib/ai-mark";
import { bothSidesOf, type BothSides } from "@/lib/both-sides";
import { portraitJpeg } from "@/lib/date-photo";
import { getDb } from "@/lib/db";
import { getEpisodeView, type EpisodeView } from "@/lib/game";
import { handle, json } from "@/lib/http";
import { shortName } from "@/lib/names";
import { OG_BODY, OG_NIGHT, OG_PAIR_FACE, OgLetterbox, OgPair, ogFontOptions } from "@/lib/og-type";
import { venueName } from "@/lib/venues";

const SIZE = { width: 1200, height: 630 };

/** A side can be kept back by its owner at any time: ten minutes here, and Cloudflare's own hour on top (docs/hosting.md). */
const CACHE = "public, max-age=600, s-maxage=3600";

/**
 * GET /api/og/both-sides/<id>: a date's two sides as a 1200×630 PNG (lib/both-sides.ts), one line from each telling:
 * the both-sides page's og:image and its "Save the picture". Drawn from what a logged-out spectator may read, so only
 * once the date has aired; an unknown, private, hidden or unaired date, or one nobody has told, is a 404, so a typed
 * address can't spoil an ending. `?v=` only names which tellings the page showed (a new address when one is kept back).
 */
export const GET = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const db = await getDb();
  const episode = await getEpisodeView(db, id, null);
  const told = await bothSidesOf(db, episode);

  if (!episode || !told || !told.sides.some(Boolean)) return json({ error: "both_sides_not_found" }, 404);
  const portraits = await Promise.all(episode.characters.map((c) => portraitJpeg(db, c.id, OG_PAIR_FACE).catch(() => null)));
  const image = new ImageResponse(<Card episode={episode} told={told} portraits={portraits} />, { ...SIZE, headers: { "cache-control": CACHE }, ...(await ogFontOptions()) });

  // A card with a generated portrait in it is marked AI-generated, in its PNG's XMP and its headers (lib/ai-mark.ts).
  return portraits.some(Boolean) ? markedImageResponse(image) : image;
});

// Satori (next/og) needs an explicit `display` on every <div> with more than one child, so every div sets one, and
// every text node is the only child of its div.
function Told({ name, line }: { name: string; line: string | null }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", width: 500 }}>
      <div style={{ display: "flex", fontSize: 26, fontWeight: 700, color: OG_NIGHT.gold }}>{`${name}'s side`}</div>
      {line ? (
        <div style={{ display: "flex", fontSize: line.length > 90 ? 28 : 32, lineHeight: 1.3, marginTop: 10, fontStyle: "italic" }}>{`“${line}”`}</div>
      ) : (
        <div style={{ display: "flex", fontSize: 28, lineHeight: 1.3, marginTop: 10, color: OG_NIGHT.soft }}>{`${name} isn't telling.`}</div>
      )}
    </div>
  );
}

function Card({ episode, told, portraits }: { episode: EpisodeView; told: BothSides; portraits: (string | null)[] }) {
  const [a, b] = episode.characters;

  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: "48px 72px 52px", background: OG_NIGHT.bg, color: OG_NIGHT.ink, position: "relative", fontFamily: OG_BODY }}>
      <OgLetterbox />
      <div style={{ display: "flex", fontSize: 30, color: OG_NIGHT.accent, fontWeight: 700 }}>Botchelor · both sides of the date</div>
      <OgPair pair={episode.characters} portraits={portraits} place={episode.venue ? venueName(episode.venue) : undefined} />
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 40 }}>
        <Told name={shortName(a.name)} line={told.sides[0]?.line ?? null} />
        <Told name={shortName(b.name)} line={told.sides[1]?.line ?? null} />
      </div>
      <div style={{ display: "flex", marginTop: "auto", fontSize: 26, color: OG_NIGHT.soft }}>Same date. Two very different stories. See what really happened.</div>
    </div>
  );
}

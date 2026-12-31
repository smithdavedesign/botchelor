/**
 * A second show's poster (the weekly producer, 2026-12-31: Bot Island premieres Sunday 3 January and its page had no
 * link preview of its own, so a shared link showed the site's card). The villa's night beach behind, the cast in rows,
 * one side of the villa a row when the show knows its sides (lib/bot-island-config.ts), and the clock: "Premieres
 * Sunday, January 3", then "Day 9 of 28 · Recoupling Saturday". Same three sizes and the same pieces as a Botchelor
 * season's poster (app/seasons/season-poster.tsx); never names who is coupled with whom, so it can't spoil a night.
 * Words stay English: a share card is read by whoever the link reaches, and a crawler sends no language.
 */
import { ImageResponse } from "next/og";
import { markedImageResponse, SHARE_CARD_CACHE } from "@/lib/ai-mark";
import { BOT_ISLAND, type IslandSide } from "@/lib/bot-island-config";
import { castJpeg, portraitJpeg } from "@/lib/date-photo";
import type { Db } from "@/lib/db";
import { shortName } from "@/lib/names";
import { OG_DISPLAY, OgSeal, ogFontOptions } from "@/lib/og-type";
import { venueBackdrop } from "@/lib/portraits";
import { recouplingNightDays, seasonFormat } from "@/lib/season-format";
import { showRows, type ShowFace, type ShowRow } from "@/lib/show-rows";
import { getShow } from "@/lib/show-seasons";
import { asJpeg, Frame, PINK, POSTER_FORMATS, SOFT, Tile, WHITE, type PosterFormat } from "@/app/seasons/season-poster";

/** What a show page's link preview says it shows (app/shows/[id]/opengraph-image.tsx). */
export const SHOW_POSTER_ALT = "The show's poster: its cast and when its next night is";

/** The show page's link preview, at an address naming the phase, so a site that keeps previews asks again at the premiere. */
export function showPosterCard(showId: string, phase: "next" | "now" | "past") {
  return { url: `/shows/${showId}/opengraph-image?phase=${phase}`, ...POSTER_FORMATS.og, alt: SHOW_POSTER_ALT, type: "image/jpeg" };
}

const DAY_MS = 86_400_000;
const COUNT_WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
const weekday = (iso: string): string => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
const dayId = (d: Date): string => d.toISOString().slice(0, 10);

/** The cast's sides, for a show whose config names them (Bot Island's cast and reserves), else none. */
const SIDES: ReadonlyMap<string, IslandSide> = new Map([...BOT_ISLAND.cast, ...BOT_ISLAND.reserves].map((p) => [p.id, p.side]));

/**
 * The cast's rows: one a side when every face has one and both sides are there, else rows of `perRow` in billing order.
 * Exported for the test.
 */
export function castRows<T extends { id: string }>(faces: readonly T[], perRow: number, sides: ReadonlyMap<string, IslandSide> = SIDES): T[][] {
  const women = faces.filter((f) => sides.get(f.id) === "women");
  const men = faces.filter((f) => sides.get(f.id) === "men");

  if (women.length && men.length && women.length + men.length === faces.length && Math.max(women.length, men.length) <= perRow) return [women, men];
  const out: T[][] = [];

  for (let i = 0; i < faces.length; i += perRow) out.push(faces.slice(i, i + perRow));

  return out;
}

/**
 * The clock: before the premiere its day; on air the day of the season and the next recoupling night (weekly formats);
 * null once it has ended. Exported for the test.
 */
export function showClock(row: Pick<ShowRow, "state" | "format" | "season">, now: Date): string | null {
  const start = new Date(row.season.starts_at);
  const end = new Date(row.season.ends_at);

  if (row.state === "next") {
    return `Premieres ${start.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}`;
  }

  if (now >= end) return null;
  const days = Math.round((end.getTime() - start.getTime()) / DAY_MS);
  const day = Math.min(days, Math.floor((now.getTime() - start.getTime()) / DAY_MS) + 1);
  const nights = recouplingNightDays(seasonFormat(row.format), now, { start, end });
  const today = dayId(now);
  const next = nights.find((d) => d >= today);

  if (!next) return `Day ${day} of ${days}`;
  const final = next === nights.at(-1);
  const when = next === today ? "tonight" : weekday(next);

  return `Day ${day} of ${days} · ${final ? "Final recoupling" : "Recoupling"} ${when}`;
}

/** The promise under the title: how many, where, and when the nights fall, from the format; else its pitch. */
function subLine(row: ShowRow): string {
  const def = seasonFormat(row.format);
  const n = row.cast.length;
  const many = n > 1 ? `${COUNT_WORDS[n] ?? n} singles. ` : "";

  if (def.recoupling.nights !== "weekly") return row.pitch;
  const nights = recouplingNightDays(def, new Date(row.season.starts_at), { start: new Date(row.season.starts_at), end: new Date(row.season.ends_at) });

  return nights[0] ? `${many}One villa. A recoupling every ${weekday(nights[0])}.` : `${many}${row.pitch}`;
}

type Pictured = { face: ShowFace; src: string | null };

/** The row's label. English on purpose, like every word on the card (the header above, and the season's poster). */
const VILLA_LABEL = "IN THE VILLA";

function Rows({ rows, size, gap }: { rows: Pictured[][]; size: number; gap: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: Math.round(gap * 1.4), marginTop: Math.round(gap * 1.2) }}>
      <div style={{ display: "flex", fontSize: Math.max(18, Math.round(size * 0.22)), color: PINK, letterSpacing: 3, fontWeight: 700 }}>{VILLA_LABEL}</div>
      {rows.map((row, i) => (
        <div key={i} style={{ display: "flex", gap }}>
          {row.map((p) => (
            <div key={p.face.id} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: size + 24 }}>
              <Tile face={p.face} src={p.src} size={size} radius={size / 2} ring={PINK} />
              <div style={{ display: "flex", marginTop: 8, fontSize: Math.max(16, Math.round(size * 0.2)), color: WHITE, fontWeight: 600 }}>{shortName(p.face.name) || p.face.name}</div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * The poster for a second show (its id), in one of the three formats. Never throws: a show it can't read, or one with
 * no season on or to come, gets its title and its address.
 */
export async function showPoster(db: Db, showId: string, format: PosterFormat, now: Date = new Date(), opts: { jpeg?: boolean } = {}): Promise<Response> {
  const size = POSTER_FORMATS[format];
  const tall = format === "story";
  const [show, rows] = await Promise.all([getShow(db, showId).catch(() => null), showRows(db, now).catch((): ShowRow[] => [])]);
  const row = rows.find((r) => r.id === showId) ?? null;
  const perRow = 4;
  const faceSize = tall ? 180 : Math.round(size.height * 0.14);
  const faces = (row?.cast ?? []).slice(0, perRow * 2);
  const backdrop = venueBackdrop("night_beach");

  const [bg, srcs] = await Promise.all([
    backdrop ? castJpeg(backdrop, size).catch(() => null) : Promise.resolve(null),
    Promise.all(faces.map((f) => portraitJpeg(db, f.id, { width: faceSize * 2, height: faceSize * 2 }).catch(() => null))),
  ]);

  const pictured: Pictured[] = faces.map((face, i) => ({ face, src: srcs[i] ?? null }));
  const grid = castRows(pictured.map((p) => ({ ...p, id: p.face.id })), perRow);

  const title = row?.title ?? show?.title ?? "Botchelor";
  const kicker = row ? `SEASON ${row.season.number ?? 1}` : "A BOTCHELOR SHOW";
  const sub = row ? subLine(row) : "Blind dates for original characters, nobody steering.";
  const clock = row ? showClock(row, now) : null;
  const site = `botchelor.com/shows/${showId}`;
  const scale = tall ? 1.35 : size.height / 700;

  const words = (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
      <div style={{ display: "flex", fontSize: Math.round(26 * scale), color: PINK, letterSpacing: 5, fontWeight: 700 }}>{kicker}</div>
      <div style={{ display: "flex", alignItems: "center", gap: Math.round(16 * scale), marginTop: 6 }}>
        <div style={{ display: "flex", fontFamily: OG_DISPLAY, fontSize: Math.round(92 * scale), color: WHITE, fontWeight: 800, lineHeight: 1.02, letterSpacing: -1 }}>{title}</div>
        <OgSeal size={Math.round(64 * scale)} rotate={-10} />
      </div>
      <div style={{ display: "flex", fontFamily: OG_DISPLAY, fontStyle: "italic", fontWeight: 600, fontSize: Math.round(30 * scale), color: SOFT, marginTop: Math.round(10 * scale), lineHeight: 1.3 }}>{sub}</div>
      {clock && (
        <div style={{ display: "flex", marginTop: Math.round(18 * scale) }}>
          <div style={{ display: "flex", padding: `${Math.round(10 * scale)}px ${Math.round(22 * scale)}px`, borderRadius: 999, background: PINK, color: WHITE, fontSize: Math.round(26 * scale), fontWeight: 700 }}>{clock}</div>
        </div>
      )}
    </div>
  );

  const body = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "space-between",
        width: size.width,
        height: size.height,
        padding: tall ? "140px 60px 110px" : `${Math.round(size.height * 0.06)}px ${Math.round(size.height * 0.08)}px`,
        position: "relative",
      }}
    >
      {words}
      {grid.length > 0 && <Rows rows={grid} size={faceSize} gap={tall ? 22 : 14} />}
      <div style={{ display: "flex", fontSize: tall ? 34 : Math.round(size.height * 0.034), color: SOFT }}>{site}</div>
    </div>
  );

  const card = new ImageResponse(
    (
      <Frame bg={bg} width={size.width} height={size.height}>
        {body}
      </Frame>
    ),
    { ...size, headers: SHARE_CARD_CACHE, ...(await ogFontOptions()) },
  );

  const out = opts.jpeg ? await asJpeg(card) : card;

  return bg || srcs.some(Boolean) ? markedImageResponse(out) : out;
}

/**
 * The house cam (2026-12-11, the expansion ideas doc, idea 24): an always-on stream of the house on YouTube or Twitch,
 * a still scene with the latest aired lines typed out and read aloud, and the open vote on screen.
 *
 * Streamed locally, for $0: the show only hands out what is already public (houseCamFeed, GET /api/house-cam), and a
 * script on the owner's Mac (scripts/house-cam/stream.mjs) draws the picture in a headless browser, voices the lines
 * with the Mac's own voices and sends it out through ffmpeg. The site renders nothing and calls no model for it.
 *
 * What keeps it safe:
 *  - Only public dates that have aired, between two house characters: nobody's own character is put on a stream.
 *  - Lines only, never how a date ended: the stream sends people to the episode to find out (the show's endings are
 *    not spoiled off the site).
 *  - Every line is one the show's checks already passed when the date was written.
 *  - The picture says the cast are fictional adults and that an AI model writes them.
 */
import { clipShow } from "./clip-text";
import type { Turn } from "./conversation";
import type { Db } from "./db";
import { HOUSE_CHARACTERS } from "./house";
import { shortName } from "./names";
import { characterPortrait, venueBackdrop } from "./portraits";
import { inSpanSql } from "./reunion";
import { seasonIdAt } from "./season-cast";
import { seasonRef } from "./season-ref";
import { seasonWindow } from "./season-window";
import { siteUrl } from "./site";
import { venueShown } from "./venues";

/** How many of the latest dates one loop of the stream plays. */
export const HOUSE_CAM_DATES = 8;
/** A date with fewer spoken lines than this isn't worth a turn on the stream. */
const MIN_LINES = 4;

const HOUSE = new Map(HOUSE_CHARACTERS.map((c) => [c.id, c]));

export type CamCharacter = { id: string; name: string; pronouns: string; picture: string | null };
export type CamLine = { side: "a" | "b"; text: string; action: string };
export type CamDate = { id: string; url: string; place: string | null; backdrop: string | null; a: CamCharacter; b: CamCharacter; lines: CamLine[] };
export type CamVote = { question: string; url: string; closes_at: string };
export type HouseCamFeed = {
  at: string;
  site: string;
  season: string;
  dates: CamDate[];
  vote: CamVote | null;
  /** The small print the picture always carries. */
  notice: string;
};

const abs = (path: string | null): string | null => (path ? new URL(path, siteUrl()).toString() : null);

function camCharacter(id: string): CamCharacter {
  const c = HOUSE.get(id);
  return { id, name: shortName(c?.name) || c?.name || id, pronouns: c?.pronouns ?? "they/them", picture: abs(characterPortrait(id)) };
}

type DateRow = { id: string; character_a: string; character_b: string; venue: string | null; transcript: Turn[] | null };

/** The season's latest aired house-cast dates with their lines, newest first. Never an ending. */
export async function houseCamDates(db: Db, now: Date = new Date(), max = HOUSE_CAM_DATES): Promise<CamDate[]> {
  const { start } = seasonWindow(now);
  const { rows } = await db.query<DateRow>(
    `select e.id, e.character_a, e.character_b, e.setup ->> 'venue' as venue, e.transcript
       from episodes e
      where ${inSpanSql("e")} and e.character_a = any($3::text[]) and e.character_b = any($3::text[])
      order by e.revealed_at desc, e.id
      limit $4`,
    [start.toISOString(), now.toISOString(), [...HOUSE.keys()], max * 2],
  );
  return rows
    .map((r) => ({
      id: r.id,
      url: abs(`/episodes/${r.id}`)!,
      place: venueShown(r.venue?.trim()),
      backdrop: abs(venueBackdrop(r.venue)),
      a: camCharacter(r.character_a),
      b: camCharacter(r.character_b),
      lines: (Array.isArray(r.transcript) ? r.transcript : [])
        .filter((t) => t.dialogue?.trim())
        .map((t): CamLine => ({ side: t.side === "a" ? "a" : "b", text: t.dialogue.trim(), action: (t.action ?? "").trim() })),
    }))
    .filter((d) => d.lines.length >= MIN_LINES)
    .slice(0, max);
}

/** Everything the stream shows, all of it already public on the site. */
export async function houseCamFeed(db: Db, now: Date = new Date(), env: Record<string, string | undefined> = process.env): Promise<HouseCamFeed> {
  const [dates, show] = await Promise.all([houseCamDates(db, now), clipShow(db, now, env)]);
  const season = seasonRef(seasonIdAt(now));
  return {
    at: now.toISOString(),
    site: new URL(siteUrl()).host,
    season: `Season ${season.number}`,
    dates,
    vote: show.vote ? { question: show.vote.question, url: abs(show.vote.path)!, closes_at: show.vote.closes_at } : null,
    notice: "Every character is a fictional adult (18+). Every line is written by an AI model.",
  };
}

/** Where the stream can be watched, when the owner has set one (HOUSE_CAM_URL, an https address): the house page links it. */
export function houseCamUrl(env: Record<string, string | undefined> = process.env): string | null {
  const raw = (env.HOUSE_CAM_URL ?? "").trim();
  return raw && URL.canParse(raw) && new URL(raw).protocol === "https:" ? raw : null;
}

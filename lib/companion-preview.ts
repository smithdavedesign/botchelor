/**
 * The phone on /companion (the visual pop audit's leftovers): one of the house cast typing the first message a new
 * conversation really opens with. It's the cast's opener (lib/cast-opener.ts), built from that character's last aired
 * date, so what a visitor watches being typed is word for word what they'd get on pressing Talk, not a made-up sample.
 * Among the four with a face loop (lib/face-loops.ts), whoever was on the show last; the lines pass the same PG and
 * crisis check a thread's written text does (lib/companion.ts writtenLines). The face is the committed house portrait,
 * never a raw /api/assets read. Server only; the phone gets this as props.
 */
import type { Db } from "./db";
import { castOpenerLines } from "./cast-opener";
import { writtenLines } from "./companion";
import { FACE_LOOP_IDS } from "./face-loops";
import { english, type T } from "./i18n/translate";
import { lastAiredDateOf, type LastDate } from "./last-date";
import { characterPortrait } from "./portraits";
import { sharedStale } from "./shared-cache";

export type CompanionPreview = {
  id: string;
  name: string;
  hue: number | null;
  portrait: string | null;
  /** The opener's bubbles, in order. */
  lines: string[];
  /** The date it tells about. */
  watch: string;
};

export type PreviewCandidate = { id: string; name: string; hue: number | null; portrait: string | null; last: LastDate | null };

/** Whoever was on the show last and has an opener that passes the checks, or null (pure), in the page's language. */
export function previewFrom(candidates: readonly PreviewCandidate[], t: T = english): CompanionPreview | null {
  const dated = candidates.filter((c): c is PreviewCandidate & { last: LastDate } => c.last !== null).sort((a, b) => b.last.at.localeCompare(a.last.at));
  for (const c of dated) {
    const lines = writtenLines(castOpenerLines(c.name, c.last, t));
    if (lines) return { id: c.id, name: c.name, hue: c.hue, portrait: c.portrait, lines, watch: `/watch/${c.last.episodeId}` };
  }
  return null;
}

/** Who the phone could show, read live and kept for minutes: the same copy for every language, so it holds no words. */
const candidates = (db: Db): Promise<PreviewCandidate[]> => sharedStale("companion:phone", () => readCandidates(db), 10 * 60_000);

/** The phone's character and lines, in the page's language. */
export const companionPreview = async (db: Db, t: T): Promise<CompanionPreview | null> => previewFrom(await candidates(db), t);

async function readCandidates(db: Db): Promise<PreviewCandidate[]> {
  const ids = [...FACE_LOOP_IDS];
  const [{ rows }, lasts] = await Promise.all([
    db.query<{ id: string; name: string; avatar_hue: number | null }>(`select id, name, avatar_hue from characters where id = any($1::text[])`, [ids]),
    Promise.all(ids.map((id) => lastAiredDateOf(db, id))),
  ]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id, n) => {
    const r = byId.get(id);
    return r ? [{ id, name: r.name, hue: r.avatar_hue, portrait: characterPortrait(id), last: lasts[n] }] : [];
  });
}

/**
 * The text waiting for someone who came from a clip (teardown 2026-12-09, Dave "tackle some of it": the character texts
 * first). botchelor.com/text/<name> lands on their page with ?text=1 (lib/clip-text.ts textLanding), and the page opens
 * on this: the cast's opener about their last aired date, word for word what the thread starts with on Reply
 * (lib/companion.ts castOpener), so the first screen is a conversation already under way. Null when there's nothing
 * aired to tell, the opener is switched off, or a line fails the checks: the page then shows nothing extra.
 */
export function firstTextLines(name: string, last: LastDate | null, dateOpener: boolean, t: T = english): string[] | null {
  return dateOpener && last ? writtenLines(castOpenerLines(name, last, t)) : null;
}

/** firstTextLines read live for one character. */
export async function firstTextFor(db: Db, c: { id: string; name: string }, dateOpener: boolean, t: T): Promise<string[] | null> {
  if (!dateOpener) return null;
  return firstTextLines(c.name, await lastAiredDateOf(db, c.id), dateOpener, t);
}

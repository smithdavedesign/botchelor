import type { Db } from "../db";
import { listReels, type Reel } from "./reels";
import { eligiblePair } from "./scenes";
import type { Trim } from "./trim";

/**
 * The pictures and videos a night made, for the chapter reader (app/after-dark/[a]/[b]/Reader.tsx; David, 2026-12-01:
 * "make sure if any assets were captured in the night they are in the read it too"). Each sits under the line it
 * belongs to:
 * - the theater's pictures (lib/adult/beats.ts: a moment pictured, the chapter's own picture at each place) at their
 *   beat's line, a fixed one as the version kept;
 * - a video of the night's shots (lib/adult/reels.ts) at the line each shot films, the newest video's where two filmed it;
 * - any other picture drawn in the chapter (📸 Picture this, a menu picture) has no line of its own: it's the chapter's,
 *   told by its chapter number and when it was made (after the chapter before was filed, by the time this one was),
 *   and the reader shows it after the chapter's last line (`line: null`).
 */
export type ReaderAsset = { kind: "picture" | "video"; id: string; line: number | null; poster?: string | null; trim?: Trim | null };
/** Each chapter's assets by the reader's key for it: a saved chapter's id, or "now" for the chapter still being written. */
export type ReaderMedia = Record<string, ReaderAsset[]>;

/** A saved chapter as placing needs it. */
type Filed = { id: string; chapter: number | null; created_at: string };

/**
 * The reader's key for a chapter a video filmed while it was being written (its `night_id` null): the first chapter of
 * that number filed at or after the video was made, or tonight's while it's still that chapter; null when neither.
 */
export function runningChapterKey(chapter: number | null, madeAt: string, saved: readonly Filed[], running: { chapter: number } | null): string | null {
  if (chapter === null) return null;
  const filed = [...saved].sort((x, y) => x.created_at.localeCompare(y.created_at)).find((s) => s.chapter === chapter && s.created_at >= madeAt);
  if (filed) return filed.id;
  return running && running.chapter === chapter ? "now" : null;
}

/** The ready shots of the pair's night videos, each at its chapter and line; a line two videos filmed shows the newest's. */
export function placeReelShots(reels: readonly Reel[], saved: readonly Filed[], running: { chapter: number } | null): ReaderMedia {
  const out: ReaderMedia = {};
  const seen = new Set<string>();
  for (const reel of [...reels].sort((x, y) => y.created_at.localeCompare(x.created_at))) {
    if (reel.kind === "clip" || !reel.chapters?.length) continue;
    let from = 0;
    const spans = reel.chapters.map((c) => {
      const span = { c, from };
      from += c.lines;
      return span;
    });
    for (const shot of reel.shots) {
      if (shot.status !== "ready" || !shot.media_id) continue;
      const span = spans.find((s) => shot.line >= s.from && shot.line < s.from + s.c.lines);
      if (!span) continue;
      const key = span.c.night_id ?? runningChapterKey(span.c.chapter, reel.created_at, saved, running);
      if (!key) continue;
      const line = shot.line - span.from;
      if (seen.has(`${key}#${line}`)) continue;
      seen.add(`${key}#${line}`);
      (out[key] ??= []).push({ kind: "video", id: shot.media_id, line, poster: shot.frame_id ?? null });
    }
  }
  return out;
}

/**
 * A picture with no line, by its chapter number and when it was made: the saved chapter of that number filed next
 * after it (and after the chapter filed before), or "now" when it's newer than every saved chapter and tonight's is that
 * chapter.
 */
export function looseChapterKey(chapter: number, madeAt: string, saved: readonly Filed[], running: { chapter: number } | null): string | null {
  const byTime = [...saved].sort((x, y) => x.created_at.localeCompare(y.created_at));
  const next = byTime.findIndex((s) => s.created_at >= madeAt);
  if (next === -1) return running && running.chapter === chapter ? "now" : null;
  return byTime[next].chapter === chapter ? byTime[next].id : null;
}

/** Every chapter's pictures and video shots, for this viewer's own nights of the pair. Empty when the pair isn't theirs. */
export async function readerMedia(db: Db, ownerId: string, x: string, y: string, saved: readonly Filed[], running: { chapter: number } | null): Promise<ReaderMedia> {
  const pair = await eligiblePair(db, ownerId, x, y);
  if (!pair) return {};
  const [a, b] = pair;
  const out: ReaderMedia = {};
  const add = (key: string, asset: ReaderAsset) => (out[key] ??= []).push(asset);
  const nightIds = saved.map((s) => s.id);
  // The theater's pictures at their lines: filed with a saved chapter, or tonight's (the scene's chapter, not filed yet).
  const beats = (
    await db.query<{ night_id: string | null; line: number; id: string; source: string }>(
      `select b.night_id, b.line, coalesce(k.id, i.id) as id, i.id as source
         from adult_beats b
         join adult_images i on i.id = b.picture_id and i.owner_id = b.owner_id and i.status = 'ready'
         left join adult_images k on k.id = i.superseded_by and k.owner_id = b.owner_id and k.status = 'ready'
        where b.owner_id = $1 and b.character_a = $2 and b.character_b = $3 and b.status = 'drawn'
          and (b.night_id = any($4)
               or ($5::int is not null and b.night_id is null and b.chapter = $5
                   and b.scene_id = (select s.id from adult_scenes s where s.owner_id = $1 and s.character_a = $2 and s.character_b = $3)))
        order by b.line, b.created_at`,
      [ownerId, a, b, nightIds, running?.chapter ?? null],
    )
  ).rows;
  const placed = new Set<string>();
  for (const r of beats) {
    const key = r.night_id ?? "now";
    if (placed.has(`${key}|${r.id}`)) continue;
    placed.add(`${key}|${r.id}`);
    placed.add(r.id);
    placed.add(r.source);
    add(key, { kind: "picture", id: r.id, line: r.line });
  }
  // The other pictures drawn in a chapter (no beat, so no line): the chapter's, after its last line.
  const loose = (
    await db.query<{ id: string; chapter: number; created_at: Date | string }>(
      `select i.id, i.scene_chapter as chapter, i.created_at from adult_images i
        where i.owner_id = $1 and i.character_id = any($2) and i.character_b = any($2) and i.character_id <> i.character_b
          and i.kind = 'scene' and i.status = 'ready' and i.mime like 'image/%' and i.scene_chapter is not null
          and i.shoot_id is null and i.superseded_by is null
        order by i.created_at limit 400`,
      [ownerId, [a, b]],
    )
  ).rows;
  for (const r of loose) {
    if (placed.has(r.id)) continue;
    const key = looseChapterKey(r.chapter, new Date(r.created_at).toISOString(), saved, running);
    if (key) add(key, { kind: "picture", id: r.id, line: null });
  }
  // The night's videos, shot by shot, with each shot's trim (honoured wherever it plays, lib/adult/trim.ts).
  const shots = placeReelShots(await listReels(db, ownerId, a, b), saved, running);
  const ids = Object.values(shots).flatMap((list) => list.map((s) => s.id));
  const trims = new Map(
    ids.length
      ? (await db.query<{ id: string; trim: Trim | null }>(`select id, trim from adult_images where id = any($1) and owner_id = $2 and status = 'ready'`, [ids, ownerId])).rows.map((r) => [r.id, r.trim])
      : [],
  );
  for (const [key, list] of Object.entries(shots)) for (const s of list) if (trims.has(s.id)) add(key, { ...s, trim: trims.get(s.id) ?? null });
  // In reading order: by line, a picture before the video of the same line, the line-less ones last.
  for (const list of Object.values(out)) list.sort((p, q) => (p.line ?? Infinity) - (q.line ?? Infinity) || (p.kind === q.kind ? 0 : p.kind === "picture" ? -1 : 1));
  return out;
}

/**
 * Theater matching pictures (David, 2026-10-24: "show images in the theater if we have one that matches the scene";
 * 2026-10-25: "tag the individual assets, together assets, scenes … and show them in theater mode"). As a scene runs,
 * the pair's own media that fits what's happening is offered — no drawing, no spend: the 📷 chip (a picture of the
 * current act), and the backdrop (the best fit for where they are or what's happening, a clip looped). What fits is read
 * from each item's tags (lib/adult/media-tags.ts): the current act (the latest position the recent lines name, or
 * undressing/sex by the stage; lib/adult/beats.ts positionIn, lib/adult/acts.ts ids), the place's keys, how far the night
 * has gone. A miss just shows nothing.
 */
import type { Db } from "../db";
import { isAdmin } from "../admins";
import { positionIn } from "./beats";
import { candidates, ensureTagged, modelTagLater, placeKeys, rank, type Candidate, type MatchWant } from "./media-tags";
import { eligiblePair } from "./scenes";

const UNDRESSING = 3;
const SEX = 4;
/** How many of the most recent lines to read for the act happening now. */
const RECENT = 8;

/** The act happening now: the latest position the recent lines name, else undressing or sex by the stage, else none. */
export function currentAct(lines: readonly { text: string }[], stage: number): string | null {
  // Nothing's happening in a chapter that hasn't begun (its stage is the last chapter's).
  if (!lines.length) return null;
  for (let i = lines.length - 1; i >= Math.max(0, lines.length - RECENT); i--) {
    const p = positionIn(lines[i]?.text ?? "");
    if (p) return p;
  }
  if (stage >= SEX) return "face_to_face";
  if (stage >= UNDRESSING) return "undress";
  return null;
}

export type SceneMatch = { image_id: string; act: string } | null;

/** The pair's scene and where it is now: the act (null when nothing explicit is happening yet), the place, the stage. */
async function sceneWhere(db: Db, ownerId: string, x: string, y: string): Promise<{ a: string; b: string; act: string | null; place: string | null; stage: number } | null> {
  const pair = await eligiblePair(db, ownerId, x, y);
  if (!pair) return null;
  const [a, b] = pair;
  const scene = (await db.query<{ lines: { text: string }[]; stage: number; place: string | null; set_place: string | null }>(`select lines, stage, place, set_place from adult_scenes where owner_id = $1 and character_a = $2 and character_b = $3`, [ownerId, a, b])).rows[0];
  if (!scene) return null;
  return { a, b, act: currentAct(scene.lines ?? [], scene.stage ?? 0), place: scene.place ?? scene.set_place, stage: scene.stage ?? 0 };
}

/**
 * The pair's tagged media and what's happening now (lib/adult/media-tags.ts): the pair's untagged media is tagged first
 * (the back-fill), and the model's read of the owner's own words runs after the response.
 */
async function wantAndCandidates(db: Db, ownerId: string, x: string, y: string): Promise<{ want: MatchWant; list: Candidate[] } | null> {
  const where = await sceneWhere(db, ownerId, x, y);
  if (!where) return null;
  const admin = await isAdmin(db, ownerId);
  await ensureTagged(db, ownerId, [where.a, where.b], 200, { anyOwner: admin });
  await modelTagLater(db, ownerId, [where.a, where.b]);
  const list = await candidates(db, ownerId, where.a, where.b, { admin });
  return { want: { act: where.act, places: placeKeys(where.place), stage: where.stage, placed: Boolean(where.place?.trim()) }, list };
}
const hasTag = (c: Candidate, kind: string) => c.tags.some((t) => t.kind === kind);

export type SceneBackdrop = { kind: "clip" | "image"; id: string } | null;

/**
 * The best media the pair already has to stand behind the live scene as an immersive backdrop (David, 2026-10-25: "if we
 * have a fuzzy match for the scene put it as the background … if a sexual action matches a reel use it full immersive";
 * "Star has a blowjob video in the movie theater … especially since it's a POV"): any of their tagged pictures and clips
 * that fits where they are OR what's happening, ranked by lib/adult/media-tags.ts scoreMedia — the act, then the place,
 * the pair (or a first-person one of them, the viewer standing in for the partner; one alone never fills the screen),
 * pinned for dates, a clip over a still — never past how far the night has gone. The owner's own, or any to an admin.
 */
export async function sceneBackdrop(db: Db, ownerId: string, x: string, y: string): Promise<SceneBackdrop> {
  const got = await wantAndCandidates(db, ownerId, x, y);
  if (!got || (!got.want.act && !got.want.places.length)) return null;
  const best = rank(got.list, got.want, (c) => Boolean(c.character_b) || hasTag(c, "pov"))[0];
  return best ? { kind: best.mime.startsWith("video/") ? "clip" : "image", id: best.id } : null;
}

/**
 * A picture the pair already has of what's happening now, for the theater's 📷 chip: one of their tagged pictures of the
 * current act (the pair's, or one of them alone — pinned, first-person or not), the same place and the pair first. Null
 * when nothing's happening yet, there's no scene, or no such picture.
 */
export async function sceneMatch(db: Db, ownerId: string, x: string, y: string): Promise<SceneMatch> {
  const got = await wantAndCandidates(db, ownerId, x, y);
  const act = got?.want.act;
  if (!got || !act) return null;
  const best = rank(got.list, got.want, (c) => c.mime.startsWith("image/") && c.tags.some((t) => t.kind === "act" && t.value === act))[0];
  return best ? { image_id: best.id, act } : null;
}

export type SceneClip = { media_id: string; act: string } | null;

/**
 * A short clip the pair already has of the current act, to loop muted behind the scene (David, 2026-10-24: "if they have a
 * short reel like blowjob it can repeat in the background"): a tagged clip of the act — the pair's, or a first-person
 * one of them — the same place first, then newest. Null when nothing's happening or there's no such clip.
 */
export async function sceneClip(db: Db, ownerId: string, x: string, y: string): Promise<SceneClip> {
  const got = await wantAndCandidates(db, ownerId, x, y);
  const act = got?.want.act;
  if (!got || !act) return null;
  const best = rank(
    got.list,
    got.want,
    (c) => c.mime.startsWith("video/") && c.tags.some((t) => t.kind === "act" && t.value === act) && (Boolean(c.character_b) || hasTag(c, "pov")),
  )[0];
  return best ? { media_id: best.id, act } : null;
}

/**
 * A moment of the running chapter being pictured (lib/adult/beats.ts), for the stage and the thread: its picture, or a
 * stand-in until it lands. A saved chapter's are only those drawn.
 */
export type MomentPicture = { id: string; line: number; status: "drawing" | "drawn" | "failed"; picture_id: string | null; stand_in: string | null };

/**
 * Pictures that feel instant (docs/PRDs/theater-immersion.md #5): the running chapter's moments being drawn or drawn, so
 * the theater shows each on the stage when its line comes, and, while one is still being drawn, the closest picture of
 * the two of them the pair already has for that moment (its act, place and stage, scored as the backdrop is), swapped
 * for the new one when it lands.
 */
export async function momentPictures(db: Db, ownerId: string, x: string, y: string, opts: { night?: string | null } = {}): Promise<MomentPicture[]> {
  const pair = await eligiblePair(db, ownerId, x, y);
  if (!pair) return [];
  const [a, b] = pair;
  // A saved chapter played again (David, 2026-12-01: "if an asset is made from draw ahead it should appear in the date
  // and in the date text thread and/or the playback"): its drawn moments, filed with it (fileBeats), at their lines.
  if (opts.night) {
    const { rows } = await db.query<{ id: string; line: number; picture_id: string }>(
      `select b.id, b.line, b.picture_id from adult_beats b
        where b.night_id = $1 and b.owner_id = $2 and b.character_a = $3 and b.character_b = $4 and b.status = 'drawn' and b.picture_id is not null
        order by b.line, b.created_at`,
      [opts.night, ownerId, a, b],
    );
    return rows.map((r) => ({ id: r.id, line: r.line, status: "drawn", picture_id: r.picture_id, stand_in: null }));
  }
  const scene = (await db.query<{ id: string; chapter: number }>(`select id, chapter from adult_scenes where owner_id = $1 and character_a = $2 and character_b = $3`, [ownerId, a, b])).rows[0];
  if (!scene) return [];
  const { rows } = await db.query<{ id: string; line: number; status: MomentPicture["status"]; picture_id: string | null; act: string; place: string | null; stage: number }>(
    `select id, line, status, picture_id, act, place, stage from adult_beats
      where scene_id = $1 and chapter = $2 and night_id is null and status in ('drawing', 'drawn', 'failed') order by line`,
    [scene.id, scene.chapter],
  );
  if (!rows.length) return [];
  const drawing = rows.filter((r) => r.status === "drawing");
  let list: Candidate[] = [];
  if (drawing.length) {
    const admin = await isAdmin(db, ownerId);
    await ensureTagged(db, ownerId, [a, b], 200, { anyOwner: admin });
    list = await candidates(db, ownerId, a, b, { admin });
  }
  return rows.map((r) => ({
    id: r.id,
    line: r.line,
    status: r.status,
    picture_id: r.status === "drawn" ? r.picture_id : null,
    stand_in:
      r.status === "drawing"
        ? (rank(list, { act: r.act, places: placeKeys(r.place), stage: r.stage, placed: Boolean(r.place?.trim()) }, (c) => c.mime.startsWith("image/") && Boolean(c.character_b))[0]?.id ?? null)
        : null,
  }));
}

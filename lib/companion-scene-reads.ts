/**
 * The two small reads a companion scene has after a reply, the same as After Dark's Step in (docs/companions.md "A
 * goal, an ending and where things stand, the same as Step in"):
 *
 *  - **The story** (readCompanionStory): in a roleplay with a card, which of its beats have played by now. Asked for by
 *    the page once a reply has landed, at most once a reply; ticks one beat at most (lib/scene-story.ts mergeBeats).
 *  - **Where things stand** (companionTrack): in any scene, the continuity sheet read again for the newest reply. Run
 *    past the response after every reply (companionAfterReply, first thing), so the next reply is told how things
 *    stand; the page's fold asks for it (getCompanionTracker) and the person can correct a line (saveCompanionTracker).
 *
 * Both run on the show's cheap path: the companions' writer on a short leash (20 s, no retry), else the show's free
 * model, never After Dark's (lib/companion-reader.ts). Free, and never counted against the person's replies. A read
 * that fails changes nothing; the next reply's read covers the same lines.
 */
import { knownThreadSql } from "./brought";
import { companionFollowUp, companionWriter, getThread, screenLine, type CompanionFail, type CompanionThreadView } from "./companion";
import { companionReaderForTests, companionTrackerOn, READ_TIMEOUT_MS } from "./companion-reader";
import {
  holdShowSheet,
  NO_SHOW_SHEET,
  parseShowSheet,
  settleShowSheet,
  showSheetFor,
  showSheetIsEmpty,
  showSheetMessages,
  SHOW_SHEET_COLD_LINES,
  SHOW_SHEET_FIELDS,
  SHOW_SHEET_NEW_LINES,
  SHOW_SHEET_REPLY_TOKENS,
  storedShowSheet,
  type ShowSheet,
  type ShowSheetLine,
  type StoredShowSheet,
} from "./companion-sheet";
import { companionStoryMessages, companionStoryOf, sceneKey, storedStory, storyRoleplay } from "./companion-story";
import { crisisIntent } from "./crisis";
import type { Db } from "./db";
import { msg, told } from "./i18n/translate";
import { getModel, type Model } from "./model";
import { shortName } from "./names";
import type { RoleplayTerms } from "./roleplays";
import { checkFamilyTalk } from "./safety";
import { beatForReader, mergeBeats, parsePlayed, storedBeats, STORY_REPLY_TOKENS, type SceneStory } from "./scene-story";
import { SHEET_FIELD_MAX } from "./scene-sheet";
import { didAndSaid } from "./text";
import { venue, venueName } from "./venues";

/** The model a read runs on; null when reads are off (a test's, or none). */
async function reader(db: Db): Promise<Model | null> {
  const scripted = companionReaderForTests();
  if (scripted !== undefined) return scripted;
  const writer = await companionWriter(db, process.env, { timeoutMs: READ_TIMEOUT_MS, retryDelaysMs: [] }).catch(() => null);
  return writer ?? getModel(undefined, false, READ_TIMEOUT_MS);
}

type Thread = { id: string; user_id: string; character_id: string; scene: string | null; roleplay: RoleplayTerms | null; paused_at: string | null; summary: string | null; story: unknown; tracker: unknown };
type Row = { id: string; role: "user" | "character" | "system"; text: string; action: string | null; marker: string | null };

const thread = async (db: Db, threadId: string, userId?: string): Promise<Thread | null> =>
  (
    await db.query<Thread>(
      `select id, user_id, character_id, scene, roleplay, paused_at, summary, story, tracker from companion_threads t where id = $1 and ($2::text is null or user_id = $2) and ${knownThreadSql("t")}`,
      [threadId, userId ?? null],
    )
  ).rows[0] ?? null;

/** The thread's standing messages, oldest first (nothing drawn again and set aside). */
const standing = async (db: Db, threadId: string): Promise<Row[]> =>
  (await db.query<Row>(`select id, role, text, action, marker from companion_messages where thread_id = $1 and replaced_by is null order by created_at asc, id asc`, [threadId])).rows;

const firstName = async (db: Db, characterId: string): Promise<string> => {
  const name = (await db.query<{ name: string }>(`select name from characters where id = $1`, [characterId])).rows[0]?.name ?? "the character";

  return shortName(name);
};

/** A line of the scene as a read is told it: what they did, then what they said. */
const said = (m: Row) => didAndSaid(m.action, m.text);

/** A line of the sheet the show may keep: under its PG line and clear of the crisis list. */
const sheetOk = (text: string) => checkFamilyTalk(text).ok && !crisisIntent(text);

/* ------------------------------------------------ the story ------------------------------------------------ */

/**
 * Reads how far the scene's roleplay story has got, for the newest reply: one small call, asked for by the page once a
 * reply has landed. Nothing is read outside a roleplay with a card, once every beat has played, before the person has
 * written a line in this scene, or while the thread is paused. A reader that doesn't answer leaves the story where it
 * was. The story as it now stands, or null when the scene has none.
 */
export async function readCompanionStory(db: Db, userId: string, threadId: string): Promise<{ ok: true; story: SceneStory | null } | CompanionFail> {
  const t = await thread(db, threadId, userId);
  if (!t) return { ok: false, status: 404, error: "not_found", message: msg("Not found.") };
  const [rows, name] = await Promise.all([standing(db, t.id), firstName(db, t.character_id)]);
  const before = companionStoryOf(t, rows, name, !t.paused_at);
  const rp = storyRoleplay(t.roleplay);
  const key = sceneKey(rows);
  if (!before?.due || !rp || !key) return { ok: true, story: before };
  const scene = rows.slice(rows.findIndex((r) => r.id === key) + 1).filter((r) => r.role !== "system");
  const newest = scene.filter((r) => r.role === "character").at(-1)!;
  const model = await reader(db);
  if (!model) return { ok: true, story: { ...before, due: false } };
  let played: number[];
  try {
    const raw = await model.complete(
      companionStoryMessages({
        name,
        beats: rp.card.beats.map((b) => beatForReader(b, rp.you, name)),
        recap: null,
        turns: scene.map((m) => ({ who: m.role === "user" ? ("them" as const) : ("character" as const), text: said(m) })),
      }),
      { temperature: 0, maxTokens: STORY_REPLY_TOKENS },
    );
    played = parsePlayed(raw, rp.card.beats.length);
  } catch {
    // The reader didn't answer: the story stays where it was, and the next reply asks again.
    return { ok: true, story: { ...before, due: false } };
  }
  const kept = storedStory(t.story, key);
  const beats = mergeBeats(storedBeats(kept?.beats ?? [], rp.card.beats.length), played);
  // Kept only while it's still this scene (a new one, or back to texting, meanwhile: nothing is kept).
  await db.query(`update companion_threads set story = $2::jsonb where id = $1 and scene is not distinct from $3`, [t.id, JSON.stringify({ scene: key, beats, upto: newest.id }), t.scene]);
  return { ok: true, story: companionStoryOf({ ...t, story: { scene: key, beats, upto: newest.id } }, rows, name, !t.paused_at) };
}

/* ------------------------------------------------ where things stand ------------------------------------------------ */

/** The dollars a sheet's reads have come to, kept to a millionth. */
const dollars = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * Reads the scene's continuity sheet again for its newest reply: one small call, shown the sheet so far and only the
 * lines since it was read (with none, the scene's last turns), which says how things stand now. Run past the response
 * after every reply, so nothing waits on it. Nothing is read outside a scene, before the character has said anything in
 * it, or when the sheet is already as new as the newest reply. The answer is settled by code (settleShowSheet) and
 * each line held to the show's PG line; the sheet is kept only if that reply is still the newest when the answer
 * comes back, and only over the sheet this read started from (a line the person corrected meanwhile is theirs).
 * Whether a sheet was kept. Never throws.
 */
export async function companionTrack(db: Db, threadId: string): Promise<boolean> {
  try {
    if (!companionTrackerOn()) return false;
    const model = await reader(db);
    if (!model) return false;
    const t = await thread(db, threadId);
    if (!t?.scene || t.paused_at) return false;
    const rows = await standing(db, t.id);
    const key = sceneKey(rows);
    if (!key) return false;
    const turns = rows.slice(rows.findIndex((r) => r.id === key) + 1).filter((r) => r.role !== "system");
    const newest = turns.filter((r) => r.role === "character").at(-1) ?? null;
    if (!newest) return false;
    const at = turns.indexOf(newest);
    const base = showSheetFor(t.tracker, key, new Set(rows.map((r) => r.id)));
    const baseAt = base?.upto ? turns.findIndex((m) => m.id === base.upto) : -1;
    if (base && baseAt >= at) return false;
    const lines: ShowSheetLine[] = turns
      .slice(baseAt + 1, at + 1)
      .slice(base ? -SHOW_SHEET_NEW_LINES : -SHOW_SHEET_COLD_LINES)
      .map((m) => ({ who: m.role === "user" ? "them" : "character", text: said(m) }));
    const name = await firstName(db, t.character_id);
    const seed = { place: `${venueName(t.scene)} (${venue(t.scene).prompt})`, roleplay: t.roleplay ? `${t.roleplay.title}` : null };
    let cost = 0;
    const raw = await model.complete(showSheetMessages({ name, base: base?.sheet ?? null, seed, lines }), {
      temperature: 0,
      maxTokens: SHOW_SHEET_REPLY_TOKENS,
      onUsage: (u) => void (cost += typeof u.cost === "number" ? u.cost : 0),
    });
    const read = parseShowSheet(raw);
    if (!read) return false;
    const sheet = holdShowSheet(settleShowSheet(read, { name, base: base?.sheet ?? null, lines }), base?.sheet ?? null, sheetOk);
    if (showSheetIsEmpty(sheet)) return false;
    const before = storedShowSheet(t.tracker, key);
    const next: StoredShowSheet = { scene: key, upto: newest.id, sheet, before: base ? { upto: base.upto, sheet: base.sheet } : null, reads: (before?.reads ?? 0) + 1, cost: dollars((before?.cost ?? 0) + cost) };
    // Still the newest reply standing? Drawn again or taken back while this was read, it isn't, and nothing is kept.
    const now = await standing(db, t.id);
    if (now.filter((r) => r.role === "character").at(-1)?.id !== newest.id || sceneKey(now) !== key) return false;
    const kept = await db.query(`update companion_threads set tracker = $2::jsonb where id = $1 and tracker is not distinct from $3::jsonb returning id`, [
      t.id,
      JSON.stringify(next),
      t.tracker == null ? null : JSON.stringify(t.tracker),
    ]);
    return kept.rows.length > 0;
  } catch (err) {
    console.warn(`[companion] a scene's continuity sheet couldn't be read: ${err instanceof Error ? err.message.slice(0, 160) : "error"}`);
    return false;
  }
}

/**
 * After a reply (the route runs it past the response): first the scene's sheet is read for it (the person's next line
 * may be seconds away, and its reply is told how things stand), then the thread's memory (companionFollowUp).
 */
export async function companionAfterReply(db: Db, threadId: string, opts: { guest?: boolean } = {}): Promise<void> {
  await companionTrack(db, threadId);
  await companionFollowUp(db, threadId, opts);
}

/** What the page is told of the sheet: the sheet that holds now, or null with nothing noted yet (or outside a scene). */
export type CompanionTracked = { ok: true; tracker: ShowSheet | null } | CompanionFail;

const NOT_FOUND: CompanionFail = { ok: false, status: 404, error: "not_found", message: msg("Not found.") };

/** The sheet that holds for the thread's scene as it stands. */
const sheetNow = (t: Thread, rows: readonly Row[]): ShowSheet | null => {
  const now = showSheetFor(t.tracker, t.scene ? sceneKey(rows) : null, new Set(rows.map((r) => r.id)));
  return now && !showSheetIsEmpty(now.sheet) ? now.sheet : null;
};

/**
 * The scene's sheet as the fold shows it. A scene whose newest reply hasn't been read yet (a read that failed, or one
 * still running) is read first, so the fold never shows less than the scene has said.
 */
export async function getCompanionTracker(db: Db, userId: string, threadId: string): Promise<CompanionTracked> {
  const t = await thread(db, threadId, userId);
  if (!t) return NOT_FOUND;
  if (t.scene) await companionTrack(db, t.id);
  const now = (await thread(db, threadId, userId)) ?? t;
  return { ok: true, tracker: sheetNow(now, await standing(db, t.id)) };
}

/**
 * One or more lines corrected by the person (an empty one clears it). Their words are read as a line of theirs is
 * first: the self-harm protocol (a crisis pauses the thread with the resources, and nothing is kept), then the show's
 * PG line. Kept as good as of the scene's newest turn, so the next read starts from it. Only in a scene that's on.
 * `tooMuch`: counts one line of theirs, and says which limit it's past (lib/companion.ts screenPerson).
 */
export async function saveCompanionTracker(
  db: Db,
  userId: string,
  threadId: string,
  input: Partial<Record<string, unknown>>,
  tooMuch: () => Promise<CompanionFail | null>,
): Promise<CompanionTracked | (CompanionFail & { view?: CompanionThreadView })> {
  const t = await thread(db, threadId, userId);
  if (!t) return NOT_FOUND;
  if (t.paused_at) return { ok: false, status: 409, error: "paused", message: msg("This conversation is paused. Carry on when you're ready.") };
  if (!t.scene) return { ok: false, status: 409, error: "no_scene", message: msg("Where things stand is kept in a scene.") };
  const asked = SHOW_SHEET_FIELDS.filter((f) => typeof input[f] === "string");
  if (!asked.length) return { ok: false, status: 400, error: "empty", message: msg("Say which line to change.") };
  const lines: Partial<ShowSheet> = {};
  for (const f of asked) {
    const text = String(input[f]).replace(/\s+/g, " ").trim();
    if (text.length > SHEET_FIELD_MAX) return { ok: false, status: 422, error: "invalid_tracker", ...told({ of: msg("Keep each line under {n} characters."), with: { n: SHEET_FIELD_MAX } }) };
    if (/[{}]/.test(text)) return { ok: false, status: 422, error: "invalid_tracker", message: msg("Write it in plain words, without braces.") };
    if (text) {
      const over = await tooMuch();
      const refused = await screenLine(db, userId, t.id, text, over);
      if (refused) {
        // A crisis or someone under 18 changed the thread (paused, or closed): the page takes it as it now stands.
        const view = refused === over || refused.error === "refused" ? null : await getThread(db, userId, t.id);
        return { ...refused, ...(view?.ok ? { view: view.view } : {}) };
      }
    }
    lines[f] = text;
  }
  const rows = await standing(db, t.id);
  const key = sceneKey(rows);
  if (!key) return { ok: false, status: 409, error: "no_scene", message: msg("Where things stand is kept in a scene.") };
  const held = showSheetFor(t.tracker, key, new Set(rows.map((r) => r.id)));
  const kept = storedShowSheet(t.tracker, key);
  const sheet: ShowSheet = { ...(held?.sheet ?? NO_SHOW_SHEET), ...lines };
  const next: StoredShowSheet = {
    scene: key,
    // Good as of the scene's newest turn: the next read starts after it.
    upto: rows.filter((r) => r.role !== "system").at(-1)?.id ?? null,
    sheet,
    before: held ? { upto: held.upto, sheet: held.sheet } : null,
    reads: kept?.reads ?? 0,
    cost: kept?.cost ?? 0,
  };
  await db.query(`update companion_threads set tracker = $2::jsonb where id = $1 and user_id = $3`, [t.id, JSON.stringify(next), userId]);
  return { ok: true, tracker: showSheetIsEmpty(sheet) ? null : sheet };
}

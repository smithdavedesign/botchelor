/**
 * Everything a companion's reply is written from: what was said, what the character remembers of them, and its own life
 * on the show (docs/companions.md, "How long a reply takes").
 *
 * About thirty small reads, side by side. One after another, as they were until 2026-12-29, they held every reply back
 * for most of a second before the writer was asked. So a new one goes into the Promise.all of replyContext: one that
 * needs another's answer waits for that one alone. A typed reply (lib/companion.ts speak) and one on a live call
 * (liveReply) read the same things here.
 */
import { ownNightNotes } from "./adult/memory";
import { activeNudges } from "./between-dates";
import { strangersIn } from "./brought";
import type { Character } from "./character";
import { bibleFor, offCameraLines } from "./character-bible";
import { lessonsForPrompt } from "./character-lessons";
import { recallSfw } from "./character-memories";
import type { ThreadRow } from "./companion";
import { companionBondOf } from "./companion-bond";
import { ledgerForPrompt } from "./companion-ledger";
import { factsForPrompt, leftOff } from "./companion-memory";
import { practiceOf } from "./companion-practice";
import { AVOID_LINES, companionBondLine, DEEP_TURNS, RECENT_TURNS, type PromptBrought, type PromptFollowUp, type PromptRecap, type PromptTurn } from "./companion-prompt";
import { companionTrackerOn } from "./companion-reader";
import { recapsForPrompt } from "./companion-recaps";
import { companionDateOpener, companionStoryMode, isTextTag } from "./companion-shared";
import { showSheetFor } from "./companion-sheet";
import { sceneKey } from "./companion-story";
import type { Db } from "./db";
import { temperamentOf, type Feelings } from "./feelings";
import { houseForPrompt } from "./house-texts";
import { CHILD_TOLD } from "./hurt";
import { hurtAsChild } from "./hurt-words";
import { DEFAULT_LOCALE, isLocale, type Locale } from "./i18n/locales";
import { airedDatesOf, hasWatched, lastAiredDateOf, lastDateOf, privateTakeOf, type LastDate, type PrivateTake } from "./last-date";
import { lockedPictureForPrompt } from "./locked-picture-texts";
import { sceneTold } from "./narrated-taste";
import { storySpeech } from "./narration";
import { showPersona } from "./persona";
import { reboundOf, reboundPromptLines } from "./rebound";
import { soft } from "./soft";
import { companionStory } from "./story-state";
import { townMeetLines } from "./town-meet";
import { townTalkLines } from "./town-talk";
import { islanderLines } from "./villa-talk";
import { storedWorldWords } from "./world-words";
import { hasDepth } from "./writing-style";

/** The language they read the site in, for the writer: null for English, or when no page has said. */
export const readsIn = (t: Pick<ThreadRow, "lang">): Locale | null => (isLocale(t.lang) && t.lang !== DEFAULT_LOCALE ? t.lang : null);

/** Whether the thread is the character's own maker's, who may hear how its last date really went. */
export const isYours = (character: Pick<Character, "ownerId">, userId: string): boolean => character.ownerId !== null && character.ownerId === userId;

/* ------------------------------------------------ what was said ------------------------------------------------ */

type TurnRow = { role: "user" | "character"; text: string; action: string | null; roleplay: string | null; via: string; form: string | null; created_at: string | Date; painful: boolean; told: boolean };

/** What they've told the character about somebody being hurt (lib/hurt.ts): since it last spoke, in the turns it's shown, and before those. */
type ToldOfHurt = { now: boolean; lately: boolean; before: boolean };

/** The turns a prompt shows, oldest first; the character's lines before them; the photos it sent lately. */
type SaidHere = { turns: PromptTurn[]; avoid: string[]; photos: string[]; hurt: ToldOfHurt };

/** A turn as the writer gets it. About a child who was abused it gets a line in place of their words. */
function promptTurn(r: TurnRow): PromptTurn {
  const child = r.painful && r.role === "user" ? hurtAsChild(r.text) : null;

  return {
    role: r.role,
    text: child ? CHILD_TOLD[child] : r.text,
    was: child ? r.text : undefined,
    action: isTextTag(r.action) ? null : r.action,
    roleplay: r.roleplay,
    at: new Date(r.created_at).toISOString(),
  };
}

/**
 * The recent turns (a redrawn reply's earlier draw left out, and `exclude`: the reply being drawn again). `deep`: the
 * plan's longer memory, twice as many. Whether they have it is read beside them, so the most is asked for and cut here.
 */
export async function recentTurns(db: Db, threadId: string, exclude: readonly string[] = [], deep: Promise<boolean> | false = false): Promise<SaidHere> {
  const [{ rows: read }, longer] = await Promise.all([
    db.query<TurnRow>(
      `select role, text, action, roleplay, via, form, created_at, painful,
              exists (select 1 from companion_messages p where p.thread_id = $1 and p.painful and p.replaced_by is null) as told
         from companion_messages
        where thread_id = $1 and role <> 'system' and replaced_by is null and not (id = any($3::text[]))
        order by created_at desc, id desc limit $2`,
      [threadId, (deep === false ? RECENT_TURNS : DEEP_TURNS) + AVOID_LINES, exclude],
    ),
    deep,
  ]);
  const keep = longer ? DEEP_TURNS : RECENT_TURNS;
  const all = read.slice(0, keep + AVOID_LINES);
  // A photo is not something the character said: it stays out of the turns (so a reply never imitates its alt text),
  // and the prompt is told a photo was sent, so "nice picture" doesn't come as a surprise.
  const rows = all.filter((r) => r.via !== "photo");
  const photos = all.flatMap((r) => (r.via === "photo" ? [r.text] : [])).slice(0, 2);
  const recent = rows.slice(0, keep);
  const answered = recent.findIndex((r) => r.role === "character");
  const lately = recent.some((r) => r.painful);
  // A story reply (lib/narration.ts) is paragraphs long: what it mustn't reuse is what was said out loud in it.
  const avoid = rows
    .slice(keep)
    .flatMap((r) => (r.role === "character" ? [r.form === "story" ? storySpeech(r.text).join(" ") : r.text] : []))
    .filter(Boolean);
  const hurt = { now: recent.slice(0, answered < 0 ? recent.length : answered).some((r) => r.painful), lately, before: !lately && all[0]?.told === true };

  return { turns: recent.toReversed().map(promptTurn), avoid, photos, hurt };
}

/** The last thing they said, as the character may read it: what its memories are picked by. */
export const lastSaidIn = (turns: readonly PromptTurn[]): string => turns.findLast((x) => x.role === "user")?.text ?? "";

/**
 * The character's own lines in this thread, newest first: what a new reply mustn't say again (repeatsEarlier). `except`:
 * the reply being told again with a direction ("↻ Again…"), whose words may stay where they weren't asked to change.
 */
async function earlierLines(db: Db, threadId: string, except: readonly string[]): Promise<string[]> {
  const { rows } = await db.query<{ text: string }>(
    `select text from companion_messages where thread_id = $1 and role = 'character' and via <> 'photo' and not (id = any($2::text[]))
      order by created_at desc, id desc limit 150`,
    [threadId, except],
  );
  return rows.map((r) => r.text);
}

/** How the character felt with its latest reply in a thread (companion_messages.feelings), leaving out `skip` (a redraw's own). */
async function lastFeelings(db: Db, threadId: string, skip: readonly string[]): Promise<Feelings | null> {
  const { rows } = await db
    .query<{ feelings: Feelings | null }>(
      `select feelings from companion_messages where thread_id = $1 and role = 'character' and replaced_by is null and feelings is not null and not (id = any($2::text[])) order by created_at desc, id desc limit 1`,
      [threadId, skip],
    )
    .catch(soft<{ rows: { feelings: Feelings | null }[] }>("companion: feelings", { rows: [] }));
  return rows[0]?.feelings ?? null;
}

/**
 * The scene's continuity sheet as it stands before a reply (lib/companion-sheet.ts showSheetFor): the one kept for this
 * scene (its 🎭 line), good as of a turn that still stands, with `replacing` (the reply being drawn again) set aside.
 */
async function sceneSheetBefore(db: Db, t: Pick<ThreadRow, "id" | "tracker">, replacing: readonly string[]) {
  if (t.tracker == null) return null;
  const { rows } = await db.query<{ id: string; role: "user" | "character" | "system"; marker: string | null }>(
    `select id, role, marker from companion_messages where thread_id = $1 and replaced_by is null order by created_at asc, id asc`,
    [t.id],
  );
  const set = new Set(replacing);
  const standing = rows.filter((r) => !set.has(r.id));
  return showSheetFor(t.tracker, sceneKey(standing), new Set(standing.map((r) => r.id)))?.sheet ?? null;
}

/* ------------------------------------------------ its dates, and what it remembers ------------------------------------------------ */

/**
 * The last date the character's prompt knows about (lib/companion-prompt.ts): for its owner, its last finished date,
 * private or not yet aired included (it's theirs); for anyone else, its last aired public date, the one its opener told
 * them about (lib/cast-opener.ts), and none with COMPANION_DATE_OPENER=0.
 */
export const lastDateFor = (db: Db, characterId: string, yours: boolean) =>
  (yours ? lastDateOf(db, characterId) : companionDateOpener() ? lastAiredDateOf(db, characterId) : Promise.resolve(null)).catch(() => null);

/**
 * The last date with what only the character knows of it (docs/PRDs/lifelike-characters.md, "A private side"): its
 * private take, for its maker, and for anyone else once they've watched a show date to the end (David, 2026-12-09:
 * "Yes, after they've watched"). Someone who hasn't watched a show date gets it as before: no ending, no take.
 */
async function withTake(db: Db, d: LastDate | null, yours: boolean, userId: string): Promise<(LastDate & { watched?: boolean; take?: PrivateTake | null }) | null> {
  if (!d) return null;
  const watched = !yours && d.show ? await hasWatched(db, userId, d.episodeId) : false;
  if (!yours && d.show && !watched) return d;
  const take = d.side ? await privateTakeOf(db, d.episodeId, d.side) : null;
  return { ...d, watched, take };
}

/**
 * What a prompt is told of a character its person brought here to text with (lib/brought.ts), null in every other
 * thread: where the two left off, and whether it has been on a date here since (`lastDate`).
 */
export async function broughtFor(db: Db, t: Pick<ThreadRow, "id" | "brought">, lastDate: Promise<LastDate | null>): Promise<PromptBrought | null> {
  if (!t.brought) return null;
  const [left, dated] = await Promise.all([leftOff(db, t.id), lastDate]);

  return { left, strangers: strangersIn(t.brought), settled: dated !== null };
}

/** Its earlier sittings with them, the ones the turns don't already hold (lib/companion-recaps.ts). */
export const recapsFor = (db: Db, threadId: string, turns: readonly PromptTurn[], about: string): Promise<PromptRecap[]> =>
  recapsForPrompt(db, threadId, turns[0]?.at ?? null, about).catch(soft<PromptRecap[]>("companion: recaps", []));

/** What it has told them about itself, and what it's following up on (lib/companion-ledger.ts). */
export const ledgerFor = (db: Db, threadId: string, about: string, now: Date) =>
  ledgerForPrompt(db, threadId, about, now).catch(soft<{ self: string[]; loops: PromptFollowUp[] }>("companion: ledger", { self: [], loops: [] }));

/** A suitor's lines about the person's private season (lib/your-season.ts), read late: that module texts through lib/companion.ts. */
const seasonLinesFor = (db: Db, userId: string, characterId: string, now: Date): Promise<string[]> =>
  import("./your-season").then((m) => m.seasonPromptLines(db, userId, characterId, now)).catch(soft<string[]>("companion: your season", []));

/* ------------------------------------------------ all of it ------------------------------------------------ */

/** For what this kind of reply has no use for. */
const NONE: Promise<string[]> = Promise.resolve([]);

/**
 * All of it for one reply. `after`: their line, on its way into the thread, which whatever reads their lines waits for.
 * `replacing`: the reply being drawn again, which nothing here may know. `retold`: it's told again with a direction, so
 * its own words aren't held against it. `live`: a live call's reply, which has no feelings, no town and no longer memory.
 */
export async function replyContext(db: Db, t: ThreadRow, character: Character, now: Date, o: { after?: Promise<unknown>; replacing?: readonly string[]; retold?: boolean; live?: boolean } = {}) {
  const yours = isYours(character, t.user_id);
  const replacing = o.replacing ?? [];
  const typed = !o.live;
  const saved = Promise.resolve(o.after);
  // The Companion Plan's longer memory (lib/writing-style.ts hasDepth): twice the turns in the prompt.
  const depth = typed ? hasDepth(db, t.user_id, now) : Promise.resolve(false);
  const dated = lastDateFor(db, character.id, yours);
  const said = saved.then(() => recentTurns(db, t.id, replacing, typed && depth));
  const lastSaid = said.then((s) => lastSaidIn(s.turns));

  const [
    { turns, avoid, photos, hurt }, lastUser, deep, lastDate, nudge, brought, facts, recaps, ledger, lines, feltBefore, tracker, worldWords, lessons, remembered,
    nights, aired, story, house, sentHome, yourSeason, lockedPicture, persona, known, met, talk, prose,
  ] = await Promise.all([
    said,
    lastSaid,
    depth,
    dated.then((d) => withTake(db, d, yours, t.user_id)),
    // The owner's standing note for the next date with that partner (a nudge): the character may acknowledge it here.
    yours ? Promise.all([dated, activeNudges(db, character.id)]).then(([d, notes]) => (d && notes.get(d.partnerId)) ?? null).catch(() => null) : null,
    broughtFor(db, t, dated),
    lastSaid.then((about) => factsForPrompt(db, t.id, about, now)),
    said.then((s) => recapsFor(db, t.id, s.turns, lastSaidIn(s.turns))),
    lastSaid.then((about) => ledgerFor(db, t.id, about, now)),
    earlierLines(db, t.id, o.retold ? replacing : []),
    // How it felt after its last reply here (lib/feelings.ts).
    typed ? lastFeelings(db, t.id, replacing) : null,
    // In a scene, how things stood before this reply: a redrawn reply's events go with it. Off with COMPANION_TRACKER=0.
    typed && t.scene && companionTrackerOn() ? sceneSheetBefore(db, t, replacing).catch(() => null) : null,
    // The words of its own world a model listed for it once (lib/world-words.ts). None is fine: nothing is redrawn for it.
    typed ? storedWorldWords(db, character.id) : NONE,
    // What it has learned about itself lately (lib/character-lessons.ts): its maker's thread only.
    yours ? lessonsForPrompt(db, character.id) : null,
    // What it remembers from its life across the show (lib/character-memories.ts, the SFW room only): its reflections.
    // Its maker's thread only; this thread's own notes and its lessons come their own way. Never an After Dark note from
    // there: a night someone else ran writes one too. The nights this person ran come next.
    yours ? lastSaid.then((about) => recallSfw(db, character.id, { may: "maker", about, skip: ["companion_talk", "lesson", "after_dark_note"] })).catch(() => []) : NONE,
    // The nights this person ran with it in After Dark (lib/adult/memory.ts ownNightNotes): only the PG note each left,
    // in any thread of theirs, since they were there. Nobody else's night, and never a line of one.
    ownNightNotes(db, character.id, t.user_id),
    // Its recent aired dates, public, in every thread (lib/last-date.ts): who, where and when, never how they ended.
    airedDatesOf(db, character.id),
    // What it thinks of people, has heard and wants this week (lib/story-state.ts): its own, so a text can mention it.
    companionStory(db, character, yours, now).catch(() => []),
    // What the house said about it lately (lib/house-texts.ts): public, so it can talk about it when they ask.
    houseForPrompt(db, character, yours, now),
    // The week after it was sent home (lib/rebound.ts): what aired and where it is in the seven days. Public, any thread.
    reboundOf(db, character.id, now).catch(soft("companion: rebound", null)),
    // Their own private season, when this character is one of its suitors (lib/your-season.ts): this person's thread only.
    character.house ? seasonLinesFor(db, t.user_id, character.id, now) : NONE,
    // A locked-picture text it sent lately (lib/locked-picture-texts.ts): one line, so "what picture?" has a PG answer.
    lockedPictureForPrompt(db, t.id, character.id, now),
    // Who they are in scenes (lib/persona.ts), under the show's check as it's read: the whole of it in a scene, only the
    // name while texting. Make-believe, never a memory.
    showPersona(db, t.user_id).catch(() => null),
    // How well the two know each other (lib/companion-bond.ts): one line, the show's own, from the second day or the
    // second scene on. Read only (the view lifts what's kept); a failure tells the character nothing, as for strangers.
    saved.then(() => companionBondOf(db, t.user_id, character.id, { lift: false })).catch(() => null),
    // Standing with them in the walkable town, or where the two last met (lib/town-meet.ts); then the town today
    // (lib/town-talk.ts): where it lives between shows, what the tabloid printed, its Swoon unfollows. Public.
    typed ? townMeetLines(db, t, now).catch(soft<string[]>("companion: town meeting", [])) : NONE,
    // A house character's town (lib/town-talk.ts); an islander's villa, while Bot Island is on air (lib/villa-talk.ts).
    typed ? (character.house ? townTalkLines(db, character.id, now, { insider: depth }) : islanderLines(db, character.id, now)).catch(soft<string[]>("companion: town", [])) : NONE,
    // In a scene, whether it's told as prose: their own pick of the narrated style, or today's taste of it.
    typed && t.scene && companionStoryMode() ? sceneTold(db, t.user_id, now).catch(soft("companion: told or script", false)) : false,
  ]);
  // Its bible's people off the show (lib/character-bible.ts; its dials ride in the sheet, characterSelfView). The house cast's, written by us; none yet for others.
  const bible = bibleFor(character.id);
  const temperament = temperamentOf(character);

  return {
    /** What the prompt says of the two of them (lib/companion-prompt.ts). What's asked of this reply is the caller's to add. */
    prompt: {
      character, turns, avoid, photos, now, yours, deep, facts, recaps, brought, lastDate, lessons, remembered, nights, aired, story, house, yourSeason, lockedPicture, persona, worldWords, tracker,
      summary: t.summary,
      length: t.reply_length,
      activeNudge: nudge,
      selfSaid: ledger.self,
      followUps: ledger.loops,
      rebound: sentHome ? reboundPromptLines(sentHome) : [],
      bond: known && companionBondLine(known.bond, { roleplay: Boolean(t.scene && t.roleplay) }),
      offCamera: bible ? offCameraLines(bible) : [],
      town: [...met, ...talk],
      practice: typed ? practiceOf(t.practice) : null,
      reads: typed ? readsIn(t) : null,
      feelings: typed ? { temperament, prev: feltBefore } : null,
      toldBefore: hurt.before,
    },
    lastUser,
    /** Its own lines here, newest first: none may come again. */
    lines,
    /** Whose rose it didn't get, in the week after it was sent home. */
    lead: sentHome?.lead ?? null,
    /** The line it answers tells of somebody being hurt (lib/hurt.ts). */
    hurtNow: hurt.now,
    /** A scene of theirs told as prose (story mode, lib/narration.ts). */
    prose,
    temperament,
    feltBefore,
  };
}

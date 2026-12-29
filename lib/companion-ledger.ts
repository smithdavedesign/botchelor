import { randomUUID } from "node:crypto";
import type { Db } from "./db";
import type { LanguageCode } from "./language";
import { noteNearCrisis } from "./crisis-words";
import { msg, told, type Told } from "./i18n/translate";
import { checkFamilyTalk } from "./safety";
import { SIGN, wordsIn } from "./text";

/**
 * Two things a companion keeps from each sitting besides its recap (docs/companions.md, "Memory across nights";
 * David, 2026-12-05: "yes to all"): what it told this person about itself, so its story stays straight after the recap
 * ages out, and what it's following up on (their interview on Friday, the story it promised to finish), so it asks at
 * the right time and lets it go once it's answered. Both are drawn in the recap's own call (lib/companion-recaps.ts),
 * belong to this thread only, and are shown on the memory page, where the person can forget either.
 *
 * A text the person asked for (lib/text-me.ts) is a row of the same table and no memory: nothing here reads, counts or
 * forgets it.
 */

/** What a thread keeps of what the character said about itself; the oldest go. */
const SELF_PER_THREAD = 60;
/** What a prompt carries of it: the ones the message is about, then the newest. */
const SELF_IN_PROMPT = 12;
/** Open follow-ups a thread keeps; past it, the oldest is dropped. */
const OPEN_LOOPS = 12;
/** Follow-ups a prompt carries. */
const LOOPS_IN_PROMPT = 4;
/** A follow-up with no date is let go this long after it was made, one with a date this long after it. */
const LOOP_STALE_DAYS = 30;
const LOOP_PAST_DUE_DAYS = 10;
/** A date further out than this is taken as a misread one. */
const LOOP_MAX_AHEAD_DAYS = 180;
export const LEDGER_TEXT_MAX = 200;
const DAY = 86_400_000;

/** A note's words that say something: four letters or more, or two signs. */
export const words = (s: string): Set<string> => new Set(wordsIn(s.replace(/['’]/g, " ")).filter((w) => w.length > (SIGN.test(w) ? 1 : 3)));
export function overlap(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n / Math.min(a.size, b.size);
}

/**
 * Whether a note says nothing that one already kept doesn't: nearly all its words are in that one. The short ones count
 * here, as they're often what it's about: "They have a son" isn't said by "They have a dog", nor "Se llama Ana" by
 * "Su gata se llama Luna".
 */
export function saysAgain(note: string, kept: string): boolean {
  const had = new Set(wordsIn(kept));
  const said = [...new Set(wordsIn(note))];

  return said.length > 0 && said.filter((w) => had.has(w)).length / said.length >= 0.8;
}

/** The same of a follow-up, more easily: nobody wants to be asked about one interview twice. */
function asksAgain(note: string, open: string): boolean {
  const [a, b] = [words(note), words(open)];

  return saysAgain(note, open) || (Math.min(a.size, b.size) >= 3 && overlap(a, b) >= 0.7);
}

/** Whether a note may be kept: PG, and never the words of a crisis. */
const passes = (text: string): boolean => !noteNearCrisis(text) && checkFamilyTalk(text).ok;

/**
 * Whether a note drawn from a chat may be kept. Those checks read English, so one written in another language comes with
 * the same thing in English (`english`) and isn't kept without it.
 */
export const mayKeep = (text: string, lang: LanguageCode, english: unknown): boolean =>
  passes(text) && (lang === "en" || (typeof english === "string" && english.trim().length > 0 && passes(english)));

/** A line fit to keep: trimmed, not too short, and one that may be kept. Else null. */
export function keepable(raw: unknown, lang: LanguageCode = "en", english: unknown = null): string | null {
  const text = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, LEDGER_TEXT_MAX) : "";
  return text.length >= (SIGN.test(text) ? 3 : 6) && mayKeep(text, lang, english) ? text : null;
}

/** A follow-up's date: a YYYY-MM-DD from the day before the sitting to LOOP_MAX_AHEAD_DAYS after it, else null. Pure. */
export function dueOf(raw: unknown, sittingAt: string): string | null {
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return null;
  const at = Date.parse(`${raw.trim()}T12:00:00Z`);
  const from = Date.parse(sittingAt);
  if (!Number.isFinite(at) || !Number.isFinite(from)) return null;
  return at >= from - 2 * DAY && at <= from + LOOP_MAX_AHEAD_DAYS * DAY ? raw.trim() : null;
}

export type OpenLoop = { id: string; text: string; due_on: string | null };

/** The thread's open follow-ups (for the recap draw to close and not repeat), oldest first. */
export async function openLoops(db: Db, threadId: string): Promise<OpenLoop[]> {
  const { rows } = await db.query<{ id: string; text: string; due_on: string | Date | null }>(
    `select id, text, due_on from companion_loops where thread_id = $1 and status = 'open' and not asked_for order by created_at asc, id asc`,
    [threadId],
  );
  return rows.map((r) => ({ id: r.id, text: r.text, due_on: dayOf(r.due_on) }));
}

/** What it's said about itself lately (for the recap draw not to repeat), newest first. */
export async function knownSelf(db: Db, threadId: string, limit = 25): Promise<string[]> {
  const { rows } = await db.query<{ text: string }>(`select text from companion_self_facts where thread_id = $1 order by created_at desc limit $2`, [threadId, limit]);
  return rows.map((r) => r.text);
}

const dayOf = (v: string | Date | null): string | null => (v === null ? null : typeof v === "string" ? v.slice(0, 10) : v.toISOString().slice(0, 10));

/** What a sitting's draw gave; for a chat in another language, `english` has the lines and the follow-ups again, in order. */
export type SittingDrawn = { self?: unknown; loops?: unknown; done?: unknown; lang?: LanguageCode; english?: { self?: unknown; loops?: unknown } };

const nth = (list: unknown, i: number): unknown => (Array.isArray(list) ? list[i] : null);

/** What one sitting's draw adds (lib/companion-recaps.ts): new lines about itself, new follow-ups, and ones it closes. */
export async function keepFromSitting(
  db: Db,
  threadId: string,
  sitting: { from: string; to: string },
  drawn: SittingDrawn,
  open: readonly OpenLoop[],
  now: Date = new Date(),
): Promise<{ self: number; loops: number; closed: number }> {
  const out = { self: 0, loops: 0, closed: 0 };
  // Closed by number (1-based, as the draw was shown them).
  const done = Array.isArray(drawn.done) ? drawn.done.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= open.length) : [];
  const closing = [...new Set(done.map((n) => open[n - 1].id))];
  if (closing.length) {
    const r = await db.query(`update companion_loops set status = 'done', closed_at = $3 where thread_id = $1 and id = any($2::text[]) and status = 'open' returning id`, [
      threadId,
      closing,
      now.toISOString(),
    ]);
    out.closed = r.rows.length;
  }
  const known = await knownSelf(db, threadId, SELF_PER_THREAD);
  for (const [i, raw] of (Array.isArray(drawn.self) ? drawn.self : []).slice(0, 5).entries()) {
    const text = keepable(raw, drawn.lang, nth(drawn.english?.self, i));
    if (!text) continue;
    if (known.some((k) => saysAgain(text, k))) continue;
    await db.query(`insert into companion_self_facts (id, thread_id, text, from_at, to_at, created_at) values ($1, $2, $3, $4, $5, $6)`, [
      randomUUID(),
      threadId,
      text,
      sitting.from,
      sitting.to,
      now.toISOString(),
    ]);
    known.push(text);
    out.self++;
  }
  const still = open.flatMap((l) => (closing.includes(l.id) ? [] : [l.text]));
  for (const [i, raw] of (Array.isArray(drawn.loops) ? drawn.loops : []).slice(0, 3).entries()) {
    const item = raw as { text?: unknown; due?: unknown } | null;
    const text = keepable(item?.text, drawn.lang, nth(drawn.english?.loops, i));
    if (!text) continue;
    if (still.some((k) => asksAgain(text, k))) continue;
    await db.query(`insert into companion_loops (id, thread_id, text, due_on, from_at, to_at, created_at) values ($1, $2, $3, $4, $5, $6, $7)`, [
      randomUUID(),
      threadId,
      text,
      dueOf(item?.due, sitting.to),
      sitting.from,
      sitting.to,
      now.toISOString(),
    ]);
    still.push(text);
    out.loops++;
  }
  if (out.self) {
    await db.query(
      `delete from companion_self_facts where thread_id = $1 and id not in (select id from companion_self_facts where thread_id = $1 order by created_at desc limit $2)`,
      [threadId, SELF_PER_THREAD],
    );
  }
  if (out.loops) {
    await db.query(
      `update companion_loops set status = 'dropped', closed_at = $3 where thread_id = $1 and status = 'open' and not asked_for and id not in (
         select id from companion_loops where thread_id = $1 and status = 'open' and not asked_for order by created_at desc limit $2)`,
      [threadId, OPEN_LOOPS, now.toISOString()],
    );
  }
  return out;
}

export type PromptLoop = { text: string; due: string | null; upcoming: boolean };

/**
 * The follow-ups a reply's prompt carries (pure): open, not stale, the ones due now or past first, then undated, then
 * coming up; at most LOOPS_IN_PROMPT.
 */
export function pickLoops(loops: readonly (OpenLoop & { created_at: string })[], now: Date): PromptLoop[] {
  const today = now.toISOString().slice(0, 10);
  const t = now.getTime();
  const live = loops.filter((l) =>
    l.due_on ? Date.parse(`${l.due_on}T12:00:00Z`) + LOOP_PAST_DUE_DAYS * DAY >= t : Date.parse(l.created_at) + LOOP_STALE_DAYS * DAY >= t,
  );
  const rank = (l: OpenLoop) => (l.due_on === null ? 1 : l.due_on <= today ? 0 : 2);
  return [...live]
    .sort((a, b) => rank(a) - rank(b) || (a.due_on ?? "").localeCompare(b.due_on ?? "") || Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, LOOPS_IN_PROMPT)
    .map((l) => ({ text: l.text, due: l.due_on, upcoming: l.due_on !== null && l.due_on > today }));
}

/** What a reply's prompt carries of the ledger: what it's said about itself and what it's following up on. */
export async function ledgerForPrompt(db: Db, threadId: string, about: string, now: Date = new Date()): Promise<{ self: string[]; loops: PromptLoop[] }> {
  const [self, loops] = await Promise.all([
    db.query<{ text: string; created_at: string }>(`select text, created_at from companion_self_facts where thread_id = $1 order by created_at desc limit $2`, [
      threadId,
      SELF_PER_THREAD,
    ]),
    db.query<{ id: string; text: string; due_on: string | Date | null; created_at: string | Date }>(
      // One it has already texted about (lib/follow-up-texts.ts) is in the thread itself: asking again would nag.
      `select id, text, due_on, created_at from companion_loops where thread_id = $1 and status = 'open' and asked_at is null and not asked_for`,
      [threadId],
    ),
  ]);
  return {
    self: pickSelf(
      self.rows.map((r) => r.text),
      about,
    ),
    loops: pickLoops(
      loops.rows.map((r) => ({ id: r.id, text: r.text, due_on: dayOf(r.due_on), created_at: new Date(r.created_at).toISOString() })),
      now,
    ),
  };
}

/** Of its lines about itself (newest first), the ones the message is about, then the newest, SELF_IN_PROMPT in all. Pure. */
export function pickSelf(newestFirst: readonly string[], about: string): string[] {
  const topic = words(about);
  const hits = newestFirst.filter((s) => overlap(words(s), topic) >= 0.5).slice(0, 4);
  const rest = newestFirst.filter((s) => !hits.includes(s));
  return [...hits, ...rest].slice(0, SELF_IN_PROMPT);
}

/* ------------------------------------------------- the memory page ------------------------------------------------- */

export type LedgerView = {
  sittings: { id: string; from: string; to: string; text: string }[];
  self: { id: string; text: string; at: string }[];
  loops: { id: string; text: string; due: string | null; at: string }[];
};

/** The memory page's other half: its notes on each night, what it's told them about itself, what it's following up on. */
export async function listLedger(db: Db, threadId: string): Promise<LedgerView> {
  const iso = (v: string | Date) => new Date(v).toISOString();
  const [sittings, self, loops] = await Promise.all([
    db.query<{ id: string; started_at: string | Date; ended_at: string | Date; text: string }>(
      `select id, started_at, ended_at, text from companion_recaps where thread_id = $1 order by ended_at desc limit 40`,
      [threadId],
    ),
    db.query<{ id: string; text: string; created_at: string | Date }>(`select id, text, created_at from companion_self_facts where thread_id = $1 order by created_at desc`, [threadId]),
    db.query<{ id: string; text: string; due_on: string | Date | null; created_at: string | Date }>(
      `select id, text, due_on, created_at from companion_loops where thread_id = $1 and status = 'open' and not asked_for order by coalesce(due_on, created_at::date), created_at`,
      [threadId],
    ),
  ]);
  return {
    sittings: sittings.rows.map((r) => ({ id: r.id, from: iso(r.started_at), to: iso(r.ended_at), text: r.text })),
    self: self.rows.map((r) => ({ id: r.id, text: r.text, at: iso(r.created_at) })),
    loops: loops.rows.map((r) => ({ id: r.id, text: r.text, due: dayOf(r.due_on), at: iso(r.created_at) })),
  };
}

export type LedgerEdit = { op: "forget_sitting" | "forget_self" | "close_loop"; id: string };

/** One edit from the memory page's other half. Null when it went in; else what was wrong with it. */
export async function editLedger(db: Db, threadId: string, e: LedgerEdit, now: Date = new Date()): Promise<Told | null> {
  const r =
    e.op === "forget_sitting"
      ? await db.query(`delete from companion_recaps where id = $2 and thread_id = $1 returning id`, [threadId, e.id])
      : e.op === "forget_self"
        ? await db.query(`delete from companion_self_facts where id = $2 and thread_id = $1 returning id`, [threadId, e.id])
        : await db.query(`update companion_loops set status = 'done', closed_at = $3 where id = $2 and thread_id = $1 and status = 'open' returning id`, [
            threadId,
            e.id,
            now.toISOString(),
          ]);
  return r.rows.length ? null : told({ of: msg("That's not one of theirs.") });
}

/** Forget everything: the ledger goes with the facts and the recaps. */
export async function forgetLedger(db: Db, threadId: string): Promise<void> {
  await db.query(`delete from companion_self_facts where thread_id = $1`, [threadId]);
  await db.query(`delete from companion_loops where thread_id = $1 and not asked_for`, [threadId]);
}

/** Deleted messages, by when each was said: what was drawn from their sittings goes with them (their recaps go the same way). */
export async function forgetLedgerAt(db: Db, threadId: string, times: readonly string[]): Promise<void> {
  for (const table of ["companion_self_facts", "companion_loops"]) {
    await db.query(`delete from ${table} where thread_id = $1 and exists (select 1 from unnest($2::timestamptz[]) said where said between from_at and to_at)`, [threadId, [...times]]);
  }
}

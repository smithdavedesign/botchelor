import { randomUUID } from "node:crypto";
import type { Db } from "./db";
import type { Model } from "./model";
import { crisisIntent } from "./crisis";
import { jsonOf, SESSION_GAP_HOURS, type PromptRecap } from "./companion-prompt";

/**
 * What a companion remembers of each sitting with the person (docs/companions.md, "Memory across nights"). 2026-12-03
 * (David, Dorian's thread: "memory seems shallow across sessions, nights"): between nights a companion kept the last 20
 * turns, with no times on them, facts about the person only, and one rolling note that wasn't written until a thread
 * passed ~60 messages. So it couldn't tell last night from a minute ago, forgot what it had told them about itself, and
 * lost what was left open. Now each sitting (messages with no gap of SESSION_GAP_HOURS or more) gets a short recap
 * once it's over, and the prompt carries the last few with their dates.
 */

const GAP_MS = SESSION_GAP_HOURS * 3_600_000;
/** A sitting shorter than this (a hello and a reply) gets no recap of its own. */
const RECAP_MIN_MESSAGES = 4;
/** Recaps drawn per follow-up: an older thread catches up a couple at a time. */
const RECAPS_PER_DRAW = 2;
/** On a thread's first draw, only its latest sittings: anything older is the rolling summary's. */
const RECAP_BACKFILL = 3;
/** The recaps a prompt carries, newest last. */
const RECAPS_IN_PROMPT = 4;
/** The most a thread keeps; the oldest go (the rolling summary has them by then). */
const RECAPS_PER_THREAD = 40;
const RECAP_MAX = 700;
/** Messages read per draw at most (a very long sitting is recapped from its last part). */
const READ_LIMIT = 400;
const SITTING_LINES = 80;

export type RecapMessage = { role: string; text: string; created_at: string; roleplay: string | null };

/** Splits messages (oldest first) into sittings at every gap of SESSION_GAP_HOURS or more. Pure. */
export function sittingsOf<T extends { created_at: string }>(msgs: readonly T[], gapMs: number = GAP_MS): T[][] {
  const out: T[][] = [];
  for (const m of msgs) {
    const last = out[out.length - 1];
    const prev = last?.[last.length - 1];
    if (prev && +new Date(m.created_at) - +new Date(prev.created_at) < gapMs) last.push(m);
    else out.push([m]);
  }
  return out;
}

const RECAP_PROMPT = (name: string) =>
  `You keep ${name}'s memory of one conversation with a person they talk with in an app (${name} is an AI character). Write a short note of this one sitting, in the third person, under 90 words, plain prose: what they talked about, what the person told ${name}, what ${name} told them about ${name}'s own life (stories, opinions, plans, anything ${name} claimed, so it stays consistent next time), anything promised or left open, and how it ended. Specific beats vague: names, places, what was decided. Lines marked [roleplay: …] are a game they played: note it as a game ("They played rival spies"), never as anyone's real life. Answer only JSON: {"recap":"..."}.`;

/**
 * Recaps the sittings that are over since the thread's last recap: ones followed by a gap, and the latest once it's been
 * quiet for SESSION_GAP_HOURS. At most RECAPS_PER_DRAW model calls, oldest first; a failed call leaves that sitting for
 * the next follow-up. Returns how many recaps were kept.
 */
export async function updateRecaps(db: Db, threadId: string, name: string, model: Model, now: Date = new Date()): Promise<number> {
  const t = (await db.query<{ recaps_upto: string | null }>(`select recaps_upto from companion_threads where id = $1`, [threadId])).rows[0];
  if (!t) return 0;
  const { rows } = await db.query<RecapMessage>(
    `select role, text, created_at, roleplay from (
       select role, text, created_at, roleplay, id from companion_messages
        where thread_id = $1 and role <> 'system' and replaced_by is null and via <> 'photo' and ($2::timestamptz is null or created_at > $2)
        order by created_at desc, id desc limit $3
     ) x order by created_at asc, id asc`,
    [threadId, t.recaps_upto, READ_LIMIT],
  );
  if (!rows.length) return 0;
  const all = sittingsOf(rows);
  const latest = all[all.length - 1];
  const latestOver = now.getTime() - +new Date(latest[latest.length - 1].created_at) >= GAP_MS;
  let over = latestOver ? all : all.slice(0, -1);
  // A thread's first draw: its older sittings are the rolling summary's, so only the latest few are recapped.
  if (t.recaps_upto === null && over.length > RECAP_BACKFILL) {
    const skipped = over[over.length - RECAP_BACKFILL - 1];
    await setUpto(db, threadId, skipped[skipped.length - 1].created_at);
    over = over.slice(-RECAP_BACKFILL);
  }
  let kept = 0;
  let drawn = 0;
  for (const sitting of over) {
    const end = sitting[sitting.length - 1].created_at;
    if (sitting.filter((m) => m.role === "user").length && sitting.length >= RECAP_MIN_MESSAGES) {
      if (drawn >= RECAPS_PER_DRAW) break;
      drawn++;
      const text = await drawRecap(sitting, name, model);
      if (text === undefined) break; // the call failed: try this sitting again next time
      if (text) {
        await db.query(`insert into companion_recaps (id, thread_id, started_at, ended_at, text, created_at) values ($1, $2, $3, $4, $5, $6)`, [
          randomUUID(),
          threadId,
          sitting[0].created_at,
          end,
          text,
          now.toISOString(),
        ]);
        kept++;
      }
    }
    await setUpto(db, threadId, end);
  }
  if (kept) {
    await db.query(
      `delete from companion_recaps where thread_id = $1 and id not in (select id from companion_recaps where thread_id = $1 order by ended_at desc limit $2)`,
      [threadId, RECAPS_PER_THREAD],
    );
  }
  return kept;
}

const setUpto = (db: Db, threadId: string, at: string) => db.query(`update companion_threads set recaps_upto = $2 where id = $1`, [threadId, at]);

/** One sitting's recap: the text, "" when there's nothing usable to keep, undefined when the call failed. */
async function drawRecap(sitting: readonly RecapMessage[], name: string, model: Model): Promise<string | undefined> {
  const lines = sitting
    .slice(-SITTING_LINES)
    .map((m) => `${m.roleplay ? `[roleplay: ${m.roleplay}] ` : ""}${m.role === "user" ? "Them" : name}: ${m.text.replace(/\s+/g, " ").slice(0, 600)}`);
  let raw: string;
  try {
    raw = await model.complete(
      [
        { role: "system", content: RECAP_PROMPT(name) },
        { role: "user", content: `The sitting (${new Date(sitting[0].created_at).toUTCString()}):\n${lines.join("\n")}` },
      ],
      { temperature: 0.2, maxTokens: 300 },
    );
  } catch {
    return undefined;
  }
  const recap = (jsonOf(raw) as { recap?: unknown } | null)?.recap;
  const text = (typeof recap === "string" ? recap : "").replace(/\s+/g, " ").trim().slice(0, RECAP_MAX);
  // Like the rolling summary, never a note on someone's mental health.
  if (text.length < 10 || crisisIntent(text)) return "";
  return text;
}

/**
 * The recaps a reply's prompt carries: the latest RECAPS_IN_PROMPT, oldest first, leaving out any sitting the prompt's
 * recent turns hold word for word (`since`: the oldest of those turns; a sitting that began before it stays).
 */
export async function recapsForPrompt(db: Db, threadId: string, since: string | null = null): Promise<PromptRecap[]> {
  const { rows } = await db.query<{ ended_at: string; text: string }>(
    `select ended_at, text from companion_recaps where thread_id = $1 and ($2::timestamptz is null or started_at < $2) order by ended_at desc limit $3`,
    [threadId, since, RECAPS_IN_PROMPT],
  );
  return rows.reverse().map((r) => ({ at: new Date(r.ended_at).toISOString(), text: r.text }));
}

/** Forgets a thread's recaps (forget everything on the memory page). */
export async function forgetRecaps(db: Db, threadId: string): Promise<void> {
  await db.query(`delete from companion_recaps where thread_id = $1`, [threadId]);
  await db.query(`update companion_threads set recaps_upto = (select max(created_at) from companion_messages where thread_id = $1) where id = $1`, [threadId]);
}

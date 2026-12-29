import { randomUUID } from "node:crypto";
import type { Db } from "./db";
import type { Model } from "./model";
import { noteSaysCrisis } from "./crisis-words";
import { notesLanguage } from "./chat-language";
import { jsonOf, SESSION_GAP_HOURS, type PromptRecap } from "./companion-prompt";
import { keepFromSitting, knownSelf, openLoops, overlap, words, type OpenLoop, type SittingDrawn } from "./companion-ledger";
import { LANGUAGE_NAMES, type LanguageCode } from "./language";
import { cosine, embed, embedModel } from "./originality-concept";
import { meaningBonus, memoryEmbedOn, RECALL_TIMEOUT_MS } from "./recall";

type Env = Record<string, string | undefined>;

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
  `You keep ${name}'s memory of one conversation with a person they talk with in an app (${name} is an AI character). Answer only JSON with four parts.
"recap": a short note of this one sitting, in the third person, under 90 words, plain prose: what they talked about, what the person told ${name}, what ${name} told them about ${name}'s own life, anything promised or left open, and how it ended. Specific beats vague: names, places, what was decided.
"about_self": what ${name} said about ${name}'s own life that isn't already known (listed below): people, places, past, plans, opinions it stated as its own. Short third-person lines ("${name} said his brother Teo is a pilot."), at most 5, or [].
"follow_ups": what ${name} should ask after or come back to on a later night: something coming up in the person's life (an interview, a trip, a hard conversation), or something ${name} promised to tell or do. Each {"text": "Ask how their interview at the bank went", "due": "YYYY-MM-DD" when it has a day (work it out from the sitting's date), else null}. At most 3, only ones not already open below, or [].
"done": the numbers of the open follow-ups below that this sitting answered or made moot, or [].
Lines marked [roleplay: …] are a game they played: the recap notes it as a game ("They played rival spies"), and nothing in a roleplay goes in about_self or follow_ups.
{"recap":"...","about_self":["..."],"follow_ups":[{"text":"...","due":null}],"done":[1]}`;

/**
 * Recaps the sittings that are over since the thread's last recap: ones followed by a gap, and the latest once it's been
 * quiet for SESSION_GAP_HOURS. At most RECAPS_PER_DRAW model calls, oldest first; a failed call leaves that sitting for
 * the next follow-up. Returns how many recaps were kept. `min`: a sitting shorter than this is passed over (the
 * follow-up pass reads shorter ones, lib/follow-up-texts-pass.ts: "my interview is Friday, wish me luck" is two).
 */
export async function updateRecaps(db: Db, threadId: string, name: string, model: Model, now: Date = new Date(), min: number = RECAP_MIN_MESSAGES): Promise<number> {
  const t = (await db.query<{ recaps_upto: string | null; lang: string | null; practice: unknown }>(`select recaps_upto, lang, practice from companion_threads where id = $1`, [threadId])).rows[0];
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
    if (sitting.filter((m) => m.role === "user").length && sitting.length >= min) {
      if (drawn >= RECAPS_PER_DRAW) break;
      drawn++;
      const open = await openLoops(db, threadId);
      const lang = notesLanguage(sitting.flatMap((m) => (m.role === "user" ? [m.text] : [])), t);
      const drew = await drawRecap(sitting, name, model, open, await knownSelf(db, threadId), lang);
      if (drew === undefined) break; // the call failed: try this sitting again next time
      const text = drew.text;
      await keepFromSitting(db, threadId, { from: sitting[0].created_at, to: end }, drew, open, now);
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

type Drawn = { text: string } & SittingDrawn;

/** For a chat in another language: its notes in it, and once more in English for the checks (lib/companion-ledger.ts mayKeep). */
const notesTwice = (lang: LanguageCode) =>
  `\nThey talk in ${LANGUAGE_NAMES[lang]}: write "recap", "about_self" and the follow-ups' "text" in it, the way a native speaker would note them down. Then add a fifth part, "english": {"recap":"...","about_self":["..."],"follow_ups":["..."]}, all of it once more in English, in the same order, with nothing softened or left out.`;

/** One sitting's draw: the recap ("" when nothing usable) and the rest, or undefined when the call failed. */
async function drawRecap(sitting: readonly RecapMessage[], name: string, model: Model, open: readonly OpenLoop[], self: readonly string[], lang: LanguageCode): Promise<Drawn | undefined> {
  const lines = sitting
    .slice(-SITTING_LINES)
    .map((m) => `${m.roleplay ? `[roleplay: ${m.roleplay}] ` : ""}${m.role === "user" ? "Them" : name}: ${m.text.replace(/\s+/g, " ").slice(0, 600)}`);
  const day = new Date(sitting[0].created_at).toISOString().slice(0, 10);
  const context = [
    `Already known about ${name}:\n${self.map((x) => `- ${x}`).join("\n") || "(nothing yet)"}`,
    `Open follow-ups:\n${open.map((l, i) => `[${i + 1}] ${l.text}${l.due_on ? ` (due ${l.due_on})` : ""}`).join("\n") || "(none)"}`,
    `The sitting (${new Date(sitting[0].created_at).toUTCString()}, so its date is ${day}):\n${lines.join("\n")}`,
  ].join("\n\n");
  let raw: string;
  try {
    raw = await model.complete(
      [
        { role: "system", content: `${RECAP_PROMPT(name)}${lang === "en" ? "" : notesTwice(lang)}` },
        { role: "user", content: context },
      ],
      { temperature: 0.2, maxTokens: lang === "en" ? 600 : 1200 },
    );
  } catch {
    return undefined;
  }
  type Parts = { recap?: unknown; about_self?: unknown; follow_ups?: unknown };
  const got = (jsonOf(raw) ?? {}) as Parts & { done?: unknown; english?: Parts };
  const text = (typeof got.recap === "string" ? got.recap : "").replace(/\s+/g, " ").trim().slice(0, RECAP_MAX);
  const english = typeof got.english?.recap === "string" ? got.english.recap : "";
  // Like the rolling summary, never a note on someone's mental health.
  const kept = text.length >= 10 && !noteSaysCrisis(text) && (lang === "en" || (english.length > 0 && !noteSaysCrisis(english)));

  return { text: kept ? text : "", self: got.about_self, loops: got.follow_ups, done: got.done, lang, english: { self: got.english?.about_self, loops: got.english?.follow_ups } };
}

/** Older recaps a message can bring back, and how well it has to match one (a full word overlap scores 6). */
const RECALLED_MAX = 2;
const RECALL_MIN_SCORE = 3;
/** Older recaps considered for recall at most (the newest of them). */
const RECALL_POOL = 36;

type RecapRow = { id: string; started_at: string; ended_at: string; text: string; embedding?: number[] | null; embed_model?: string | null };

/**
 * The older recaps a message is about (pure): by its words and, with `query`, its meaning, at most RECALLED_MAX that
 * score at least RECALL_MIN_SCORE, best first.
 */
export function recallOlder(rows: readonly RecapRow[], about: string, query: number[] | null = null, model: string | null = null): RecapRow[] {
  const topic = words(about);
  if (!topic.size && !query) return [];
  const sims = rows.map((r) => (query && r.embedding?.length && r.embed_model === model ? cosine(query, r.embedding) : null));
  const bonus = meaningBonus(sims);
  return rows
    .map((r, i) => ({ r, score: overlap(words(r.text), topic) * 6 + bonus[i] }))
    .filter((x) => x.score >= RECALL_MIN_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, RECALLED_MAX)
    .map((x) => x.r);
}

/**
 * The recaps a reply's prompt carries: the latest RECAPS_IN_PROMPT, oldest first, leaving out any sitting the prompt's
 * recent turns hold word for word (`since`: the oldest of those turns; a sitting that began before it stays). With
 * `about` (the person's message), up to RECALLED_MAX older ones it brings up ("remember when we talked about…"), by
 * words and meaning, marked `recalled`.
 */
export async function recapsForPrompt(
  db: Db,
  threadId: string,
  since: string | null = null,
  about = "",
  deps: { env?: Env; queryVector?: (about: string) => Promise<number[] | null> } = {},
): Promise<PromptRecap[]> {
  const { rows } = await db.query<RecapRow>(
    `select id, started_at, ended_at, text, embedding, embed_model from companion_recaps
      where thread_id = $1 and ($2::timestamptz is null or started_at < $2) order by ended_at desc limit $3`,
    [threadId, since, RECAPS_IN_PROMPT + RECALL_POOL],
  );
  const latest = rows.slice(0, RECAPS_IN_PROMPT).reverse();
  const older = rows.slice(RECAPS_IN_PROMPT);
  let recalled: RecapRow[] = [];
  if (older.length && about.trim()) {
    const env = deps.env ?? process.env;
    const model = embedModel(env);
    const worth = older.some((r) => r.embedding?.length && r.embed_model === model);
    const query = worth ? await (deps.queryVector ?? ((a: string) => recapQuery(db, a, env)))(about).catch(() => null) : null;
    recalled = recallOlder(older, about, query, model);
  }
  const view = (r: RecapRow, mark?: boolean): PromptRecap => ({ at: new Date(r.ended_at).toISOString(), text: r.text, ...(mark ? { recalled: true } : {}) });
  return [...recalled.map((r) => view(r, true)), ...latest.map((r) => view(r))];
}

async function recapQuery(db: Db, about: string, env: Env): Promise<number[] | null> {
  if (!memoryEmbedOn(env) || about.trim().length < 3) return null;
  const r = await embed(db, about.slice(0, 600), { env, timeoutMs: RECALL_TIMEOUT_MS, pool: "memory", task: "RETRIEVAL_QUERY" }).catch(() => null);
  return r?.ok ? r.vec : null;
}

/** Embeds a few of a thread's recaps that have none from the current model, newest first (after the reply). */
export async function embedRecaps(db: Db, threadId: string, deps: { env?: Env; vector?: (text: string) => Promise<number[] | null> } = {}): Promise<number> {
  const env = deps.env ?? process.env;
  if (!deps.vector && !memoryEmbedOn(env)) return 0;
  const model = embedModel(env);
  const vector =
    deps.vector ??
    (async (text: string) => {
      const r = await embed(db, text, { env, pool: "memory", task: "RETRIEVAL_DOCUMENT" });
      return r.ok ? r.vec : null;
    });
  const { rows } = await db.query<{ id: string; text: string }>(
    `select id, text from companion_recaps where thread_id = $1 and (embedding is null or embed_model is distinct from $2) order by ended_at desc limit 4`,
    [threadId, model],
  );
  let n = 0;
  for (const r of rows) {
    const vec = await vector(r.text).catch(() => null);
    if (!vec) break;
    await db.query(`update companion_recaps set embedding = $2::jsonb, embed_model = $3 where id = $1`, [r.id, JSON.stringify(vec), model]);
    n++;
  }
  return n;
}

/** Forgets a thread's recaps (forget everything on the memory page). */
export async function forgetRecaps(db: Db, threadId: string): Promise<void> {
  await db.query(`delete from companion_recaps where thread_id = $1`, [threadId]);
  await db.query(`update companion_threads set recaps_upto = (select max(created_at) from companion_messages where thread_id = $1) where id = $1`, [threadId]);
}

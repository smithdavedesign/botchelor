import { randomUUID } from "node:crypto";
import { LEFT_OFF_FACTS, LEFT_OFF_KIND } from "./brought";
import { notesIn, notesLanguage } from "./chat-language";
import { mayKeep, overlap, saysAgain, words } from "./companion-ledger";
import type { Db } from "./db";
import type { Model } from "./model";
import { COMPANION_GUEST_REPLIES, type CompanionFactView } from "./companion-shared";
import { checkFamilyTalk, factSaysUnder18 } from "./safety";
import { noteNearCrisis, noteSaysCrisis } from "./crisis-words";
import { jsonOf, RECENT_TURNS, type PromptFact } from "./companion-prompt";
import { msg, told, type Told } from "./i18n/translate";
import { getPersona, type ScenePersona } from "./persona";
import { escapeRegExp } from "./text";
import { cosine, embed, embedModel } from "./originality-concept";
import { meaningBonus, memoryEmbedOn, RECALL_TIMEOUT_MS } from "./recall";
import { inBackground } from "./sets";

export { meaningBonus, memoryEmbedOn, RECALL_TIMEOUT_MS };

/**
 * What a companion remembers about the person (docs/companions.md): short facts drawn from their own words every few
 * messages, and a rolling summary of everything older than the prompt's recent turns. The person sees every fact on the
 * memory page and can edit, pin or delete it; one they edited is never written over or dropped to make room.
 */

/** Facts are drawn after this many new messages from the person. */
export const FACTS_EVERY = 6;
/**
 * A guest's (no account yet) are drawn sooner, inside their few replies (companion-shared.ts COMPANION_GUEST_REPLIES):
 * their memory panel always read "(0)" while the sign-up line said the character remembers all of it (2026-11-21).
 */
export const GUEST_FACTS_EVERY = Math.max(2, Math.min(FACTS_EVERY, COMPANION_GUEST_REPLIES - 1));
/** The most facts a thread keeps (unpinned, unedited, least-used ones make room). */
export const FACTS_PER_THREAD = 60;
/**
 * The most facts in a prompt: pinned first, then the ones the conversation is about, then the lasting kinds, then the
 * newest. 2026-11-08 (companion quality sim): 8 left out stored facts asked about by meaning, not by word ("what don't I
 * eat?" never matched "They are vegetarian"); a fact is ~15 tokens, so 20 costs little.
 */
export const FACTS_IN_PROMPT = 20;
/** How much each kind of fact counts toward a place in the prompt: who they are and their life before passing jokes. */
const KIND_WEIGHT: Record<string, number> = { name: 2, people: 1, work: 1, plans: 1, events: 1, boundaries: 1.5, likes: 0.5, dislikes: 0.5 };
/**
 * The summary is redrawn once this many messages have fallen out of the recent turns since it last was. 40 until
 * 2026-12-03: nothing older than the recent turns reached a prompt until a thread passed ~60 messages, so messages
 * 21 to 60 back were simply gone (David: "memory seems shallow across sessions, nights").
 */
export const SUMMARY_EVERY = 12;
export const FACT_MAX = 160;
export const FACT_KINDS = ["name", "likes", "dislikes", "people", "events", "plans", "work", "boundaries", "jokes", "other"] as const;

type FactRow = {
  id: string;
  kind: string;
  text: string;
  pinned: boolean;
  edited_by_user: boolean;
  uses: number;
  created_at: string;
  /** Its embedding and the model that made it (null before it's embedded): recall by meaning. */
  embedding?: number[] | null;
  embed_model?: string | null;
  /** How much it matters to who they are, 1 to 5, from the draw (null for older facts and ones the person wrote). */
  importance?: number | null;
};

type Env = Record<string, string | undefined>;

/*
 * Recall by meaning (docs/PRDs/cross-mode-memory.md, phase 0). Ranking by shared words missed facts asked about in other
 * words ("what don't I eat?" never found "They are vegetarian", the 2026-11-08 sim), so each fact is embedded once
 * (gemini-embedding-001, the originality check's model, on its own daily budget) and the person's message is embedded
 * when there are more facts than fit in the prompt. Similarity is one more term of the same score, next to the words,
 * never in place of them: no key, the switch off, the budget spent, a slow call or an unembedded fact all leave the
 * ranking exactly as it was by words. Only SFW companion facts: Step in's (After Dark) are not sent to an embedding
 * provider until that has its own privacy review.
 */

/** Facts embedded per draw, the new ones first: older facts of an active thread catch up a few at a time. */
export const EMBED_PER_DRAW = 12;

/**
 * The facts in the order a prompt takes them (pure, so the rule is tested without a database): pinned first, then by
 * what the message is about (its words and, with `query`, its meaning), then the lasting kinds and what matters most,
 * then the newest. `query` is the message's embedding from `model`; facts embedded by another model don't compare.
 */
export function rankFacts(rows: readonly FactRow[], about: string, query: number[] | null = null, model: string | null = null): FactRow[] {
  const topic = words(about);
  const sims = rows.map((r) => (query && r.embedding?.length && r.embed_model === model ? cosine(query, r.embedding) : null));
  const bonus = meaningBonus(sims);
  return rows
    .map((r, i) => ({
      r,
      score:
        (r.pinned ? 10 : 0) +
        (r.edited_by_user ? 1 : 0) +
        overlap(words(r.text), topic) * 6 +
        bonus[i] +
        (KIND_WEIGHT[r.kind] ?? 0) +
        (r.importance ? (r.importance - 3) * 0.3 : 0),
    }))
    .sort((a, b) => b.score - a.score || +new Date(b.r.created_at) - +new Date(a.r.created_at))
    .map((x) => x.r);
}

/** The message's embedding for recall, or null (off, no key, the budget spent, too slow): never throws. */
async function queryVector(db: Db, about: string, env: Env): Promise<number[] | null> {
  if (!memoryEmbedOn(env) || about.trim().length < 3) return null;
  const r = await embed(db, about.slice(0, 600), { env, timeoutMs: RECALL_TIMEOUT_MS, pool: "memory", task: "RETRIEVAL_QUERY" }).catch(() => null);
  return r?.ok ? r.vec : null;
}

/**
 * Where the two left off in the app the person brought this character from (lib/brought.ts), in their words and their
 * order. Not about them, so it's none of the facts below: the prompt says it in a block of its own (PromptBrought).
 */
export async function leftOff(db: Db, threadId: string): Promise<string[]> {
  const { rows } = await db.query<{ text: string }>(`select text from companion_facts where thread_id = $1 and kind = $2 order by created_at, id limit $3`, [threadId, LEFT_OFF_KIND, LEFT_OFF_FACTS]);

  return rows.map((r) => r.text);
}

/** The facts for this turn's prompt (and each one's use counted). */
export async function factsForPrompt(
  db: Db,
  threadId: string,
  about: string,
  now: Date = new Date(),
  deps: { env?: Env; queryVector?: (about: string) => Promise<number[] | null> } = {},
): Promise<PromptFact[]> {
  const { rows } = await db.query<FactRow>(
    `select id, kind, text, pinned, edited_by_user, uses, created_at, embedding, embed_model, importance from companion_facts where thread_id = $1 and kind <> $2`,
    [threadId, LEFT_OFF_KIND],
  );
  if (!rows.length) return [];
  const env = deps.env ?? process.env;
  // When every fact fits, the order is all that ranking changes, so nothing is embedded.
  const model = embedModel(env);
  const worth = rows.length > FACTS_IN_PROMPT && rows.some((r) => r.embedding?.length && r.embed_model === model);
  const query = worth ? await (deps.queryVector ?? ((a: string) => queryVector(db, a, env)))(about).catch(() => null) : null;
  const ranked = rankFacts(rows, about, query, model).slice(0, FACTS_IN_PROMPT);
  // Which ones were used decides what's let go of first (capFacts); no reply waits for that to be written down.
  inBackground(() => db.query(`update companion_facts set uses = uses + 1, last_used_at = $2 where id = any($1::text[])`, [ranked.map((r) => r.id), now.toISOString()]));

  return ranked.map((r) => ({ kind: r.kind, text: r.text }));
}

/**
 * Embeds up to EMBED_PER_DRAW of a thread's facts that have no embedding from the current model, newest first, on the
 * memory budget. Best-effort, after the reply: a failure leaves them for the next draw. Returns how many it embedded.
 */
export async function embedFacts(
  db: Db,
  threadId: string,
  deps: { env?: Env; vector?: (text: string) => Promise<number[] | null> } = {},
): Promise<number> {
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
    `select id, text from companion_facts where thread_id = $1 and kind <> $4 and (embedding is null or embed_model is distinct from $2) order by created_at desc limit $3`,
    [threadId, model, EMBED_PER_DRAW, LEFT_OFF_KIND],
  );
  let n = 0;
  for (const r of rows) {
    const vec = await vector(r.text).catch(() => null);
    // A spent budget or a slow provider ends the batch: pushing on won't help.
    if (!vec) break;
    await db.query(`update companion_facts set embedding = $2::jsonb, embed_model = $3 where id = $1`, [r.id, JSON.stringify(vec), model]);
    n++;
  }
  return n;
}

const FACTS_PROMPT = (name: string) =>
  `You read part of a conversation between a person and ${name}, an AI character they talk with. List what ${name} should remember about THE PERSON (never about ${name}): their name, what they like and dislike, the people in their life, what happened to them, plans coming up, their work, topics they don't want to talk about (boundaries), and a running joke between them only when they keep coming back to it. Facts that will still be true next week: never a quip, a tease or a bit of banter from this conversation ("They joke that their dog is a pasta bandit" is not a fact). Only what they actually said or clearly meant; skip small talk and anything already known. Lines marked [roleplay: …] are make-believe from a roleplay the two played: never take a fact from them. And never one about violence or abuse, whoever it happened to: that isn't kept. The same goes for who they are in scenes (a name, a look and a line about themselves they wrote for scenes, which ${name} may use in one): make-believe too, never a fact unless they say it about their real life in their own ordinary messages. Each fact is short, in the third person ("Their sister is called Maya."), under 140 characters. When someone in their life has died or left, the fact says so ("Their wife June died; they were married forty years."). Give each fact an importance from 1 to 5: how much it matters to who they are and their life (5: their name, a death, a boundary, someone they love; 3: their work, a plan; 1: a small like). When something they said changes a fact already known (they moved, changed jobs, broke up, a plan was cancelled or happened), write the fact as it stands now and put the old one's number in "replaces". Answer only JSON: {"facts":[{"kind":"name|likes|dislikes|people|events|plans|work|boundaries|jokes|other","text":"...","importance":3,"replaces":null}]}, at most 8, or {"facts":[]}.`;

/**
 * Draws new facts from the person's recent messages when FACTS_EVERY have come in since the last draw. One model call;
 * a failed or unreadable one changes nothing. Returns how many facts were added.
 */
export async function updateFacts(db: Db, threadId: string, name: string, model: Model, now: Date = new Date(), every: number = FACTS_EVERY): Promise<number> {
  const t = (await db.query<{ facts_upto: string | null; user_id: string; lang: string | null; practice: unknown }>(`select facts_upto, user_id, lang, practice from companion_threads where id = $1`, [threadId])).rows[0];
  if (!t) return 0;
  const { rows: msgs } = await db.query<{ role: string; text: string; created_at: string; roleplay: string | null }>(
    `select role, text, created_at, roleplay from companion_messages
      where thread_id = $1 and role <> 'system' and replaced_by is null and not painful and ($2::timestamptz is null or created_at > $2)
      order by created_at desc limit 24`,
    [threadId, t.facts_upto],
  );
  // A roleplay's lines are make-believe (their character's, not their life): they count toward the draw and show as such,
  // and the prompt says never to take a fact from them.
  const fromThem = msgs.filter((m) => m.role === "user");
  if (fromThem.length < every) return 0;
  const knownRows = (
    await db.query<{ id: string; text: string; pinned: boolean; edited_by_user: boolean }>(
      `select id, text, pinned, edited_by_user from companion_facts where thread_id = $1 order by created_at desc limit $2`,
      [threadId, FACTS_PER_THREAD],
    )
  ).rows;
  const known = knownRows.map((r) => r.text);
  const convo = msgs
    .reverse()
    .map((m) => `${m.roleplay ? `[roleplay: ${m.roleplay}] ` : ""}${m.role === "user" ? "Them" : name}: ${m.text}`)
    .join("\n");
  // Everything they've said since the last draw was in a roleplay: nothing in it is about them, so it's read (covered)
  // without asking the model.
  if (fromThem.every((m) => m.roleplay)) {
    await db.query(`update companion_threads set facts_upto = $2 where id = $1`, [threadId, msgs[msgs.length - 1].created_at]);
    return 0;
  }
  const lang = notesLanguage(fromThem.map((m) => m.text).toReversed(), t);
  const translated =
    lang === "en"
      ? ""
      : ` ${notesIn(lang, `every "text"`)} Give each fact an "english" too, the same thing in English with nothing softened or left out.`;
  let raw: string;
  try {
    raw = await model.complete(
      [
        { role: "system", content: `${FACTS_PROMPT(name)}${translated}` },
        { role: "user", content: `Already known:\n${known.map((k, i) => `[${i + 1}] ${k}`).join("\n") || "(nothing yet)"}\n\nThe conversation:\n${convo}` },
      ],
      { temperature: 0.2, maxTokens: lang === "en" ? 600 : 1200 },
    );
  } catch {
    return 0;
  }
  // Covered either way: a reply with nothing new still means these messages were read.
  await db.query(`update companion_threads set facts_upto = $2 where id = $1`, [threadId, msgs[msgs.length - 1].created_at]);
  const parsed = (jsonOf(raw) as { facts?: unknown } | null)?.facts;
  if (!Array.isArray(parsed)) return 0;
  // A fact that changes one already known ("They moved to Denver" over "They live in Austin") replaces it, unless the
  // person pinned or edited that one: theirs is never written over (both stay, and they can forget one).
  const replaced = new Set<number>();
  // Who they are in scenes (lib/persona.ts) is make-believe, like a roleplay: a fact that only says it again is dropped,
  // unless their own ordinary messages here said it too.
  const persona = await getPersona(db, t.user_id).catch(() => null);
  const ownWords = fromThem.filter((m) => !m.roleplay).map((m) => m.text).join(" ");
  let added = 0;
  for (const f of parsed.slice(0, 8)) {
    const text = typeof f?.text === "string" ? f.text.replace(/\s+/g, " ").trim().slice(0, FACT_MAX) : "";
    if (text.length < 4) continue;
    if (persona && fromPersona(text, persona, ownWords)) continue;
    // Never the words of a crisis (not even a maybe: a companion keeps no notes on someone's mental health), never
    // anything the show wouldn't say.
    if (!mayKeep(text, lang, f?.english)) continue;
    const old = replacesOf(f?.replaces, knownRows.length);
    if (known.some((k, i) => i !== old && saysAgain(text, k))) continue;
    if (old !== null && !replaced.has(old)) {
      const prior = knownRows[old];
      if (!prior.pinned && !prior.edited_by_user) {
        await db.query(`delete from companion_facts where id = $1 and thread_id = $2`, [prior.id, threadId]);
        replaced.add(old);
      }
    }
    const kind = (FACT_KINDS as readonly string[]).includes(f?.kind) ? (f.kind as string) : "other";
    await db.query(`insert into companion_facts (id, thread_id, kind, text, importance, created_at) values ($1, $2, $3, $4, $5, $6)`, [
      randomUUID(),
      threadId,
      kind,
      text,
      importanceOf(f?.importance),
      now.toISOString(),
    ]);
    known.push(text);
    added++;
  }
  await capFacts(db, threadId);
  return added;
}

/** Which known fact (0-based) a drawn one replaces, from the draw's 1-based number; else null. Pure. */
export function replacesOf(raw: unknown, known: number): number | null {
  const n = typeof raw === "string" ? Number(raw) : raw;
  return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= known ? n - 1 : null;
}

/** A drawn fact's importance: a whole number 1 to 5, else null (the ranking then leaves it out). */
export function importanceOf(raw: unknown): number | null {
  const n = typeof raw === "string" ? Number(raw) : raw;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(5, Math.max(1, Math.round(n))) : null;
}

/**
 * Whether a drawn fact comes from the person's scene persona rather than from what they said: it gives the persona's
 * name, or mostly repeats its look or its line about them, and nothing they wrote in their own ordinary messages
 * (`ownWords`: this draw's, a roleplay's left out) says the same.
 */
export function fromPersona(fact: string, persona: ScenePersona, ownWords: string): boolean {
  const said = ownWords.toLowerCase();
  const name = persona.name.trim().toLowerCase();
  if (name && new RegExp(`(^|[^\\p{L}])${escapeRegExp(name)}([^\\p{L}]|$)`, "u").test(fact.toLowerCase()) && !said.includes(name)) return true;
  const f = words(fact);
  const theirs = words(ownWords);
  return [persona.look, persona.about].some((part) => part && overlap(words(part), f) >= 0.6 && overlap(words(part), theirs) < 0.6);
}

/** Keeps a thread to FACTS_PER_THREAD: the least-used, oldest facts the person never pinned or edited go first. */
async function capFacts(db: Db, threadId: string): Promise<void> {
  await db.query(
    `delete from companion_facts where thread_id = $1 and not pinned and not edited_by_user and id not in (
       select id from companion_facts where thread_id = $1 order by pinned desc, edited_by_user desc, uses desc, created_at desc limit $2
     )`,
    [threadId, FACTS_PER_THREAD],
  );
}

const SUMMARY_PROMPT = (name: string) =>
  `You keep the running notes of a long conversation between a person and ${name}, an AI character they talk with. Given the notes so far and the next stretch of the conversation, write the new notes: what they talked about, what happened, what ${name} told them about ${name}'s own life (stories, opinions, plans, so it stays consistent), how things stand between them, anything promised or left open. Keep what still matters from the notes so far: fold older things in shorter, don't drop names, people or promises. Under 220 words, plain prose, in the third person ("They told ${name} about…"). Lines marked [roleplay: …] are a roleplay they played together: note it as a game they played ("They played rival spies at the café"), never as their real life. Answer only JSON: {"notes":"..."}.`;

/**
 * Redraws the rolling summary when SUMMARY_EVERY messages have fallen out of the prompt's recent turns since the last
 * one. One model call; a failure keeps the old summary.
 */
export async function updateSummary(db: Db, threadId: string, name: string, model: Model): Promise<boolean> {
  const t = (await db.query<{ summary: string | null; summary_upto: string | null; lang: string | null }>(`select summary, summary_upto, lang from companion_threads where id = $1`, [threadId])).rows[0];
  if (!t) return false;
  const { rows } = await db.query<{ role: string; text: string; created_at: string; roleplay: string | null; painful: boolean }>(
    `select role, text, created_at, roleplay, painful from companion_messages
      where thread_id = $1 and role <> 'system' and replaced_by is null and ($2::timestamptz is null or created_at > $2)
      order by created_at asc`,
    [threadId, t.summary_upto],
  );
  const past = rows.slice(0, Math.max(0, rows.length - RECENT_TURNS));
  // What they told it about somebody being hurt goes in no notes (lib/hurt.ts).
  const older = past.filter((m) => !m.painful);
  if (older.length < SUMMARY_EVERY) return false;
  // Only ever read by the character (and, for its maker's own chat, by the show, which is in English).
  const inEnglish = notesLanguage(older.flatMap((m) => (m.role === "user" ? [m.text] : [])), t) === "en" ? "" : " Write the notes in English, whatever language they talk in.";
  let next: string;
  try {
    next = await model.complete(
      [
        { role: "system", content: `${SUMMARY_PROMPT(name)}${inEnglish}` },
        { role: "user", content: `Notes so far: ${t.summary ?? "(none yet)"}\n\nThe next stretch:\n${older.map((m) => `${m.roleplay ? `[roleplay: ${m.roleplay}] ` : ""}${m.role === "user" ? "Them" : name}: ${m.text}`).join("\n")}` },
      ],
      { temperature: 0.2, maxTokens: 400 },
    );
  } catch {
    return false;
  }
  const notes = (jsonOf(next) as { notes?: unknown } | null)?.notes;
  next = (typeof notes === "string" ? notes : next.trim().startsWith("{") ? "" : next).replace(/\s+/g, " ").trim().slice(0, 1800);
  if (!next || noteSaysCrisis(next)) return false;
  await db.query(`update companion_threads set summary = $2, summary_upto = $3 where id = $1`, [threadId, next, older[older.length - 1].created_at]);
  return true;
}

/* ------------------------------------------- the memory page's edits ------------------------------------------- */

/** The facts as the memory page lists them: where the two left off first, in the order it was written, then the newest of each. */
export async function listFacts(db: Db, threadId: string): Promise<CompanionFactView[]> {
  const { rows } = await db.query<FactRow>(
    `select id, kind, text, pinned, edited_by_user, uses, created_at from companion_facts where thread_id = $1
      order by kind = $2 desc, case when kind = $2 then created_at end, pinned desc, created_at desc`,
    [threadId, LEFT_OFF_KIND],
  );
  return rows.map((r) => ({ id: r.id, kind: r.kind, text: r.text, pinned: r.pinned, edited: r.edited_by_user, at: new Date(r.created_at).toISOString() }));
}

export type FactEdit = { op: "edit"; id: string; text: string } | { op: "pin"; id: string; pinned: boolean } | { op: "delete"; id: string } | { op: "add"; text: string } | { op: "forget_all" };

/** One edit from the memory page. Null when it went in; else what was wrong with it. */
export async function editFacts(db: Db, threadId: string, e: FactEdit, now: Date = new Date()): Promise<Told | null> {
  if (e.op === "forget_all") {
    await db.query(`delete from companion_facts where thread_id = $1`, [threadId]);
    // A character they brought from another app (lib/brought.ts) forgets that too: from here on it's one they made.
    await db.query(`update companion_threads set summary = null, summary_upto = null, brought = null, facts_upto = (select max(created_at) from companion_messages where thread_id = $1) where id = $1`, [threadId]);
    // What the thread taught its character goes too (lib/character-memories.ts companion_talk).
    await (await import("./character-memories")).forgetThreadTalk(db, threadId);
    // And what it kept of each sitting (lib/companion-recaps.ts).
    await (await import("./companion-recaps")).forgetRecaps(db, threadId);
    await (await import("./companion-ledger")).forgetLedger(db, threadId);
    return null;
  }
  if (e.op === "edit" || e.op === "add") {
    const text = e.text.replace(/\s+/g, " ").trim();
    if (text.length < 2) return told({ of: msg("Say what they should remember.") });
    if (text.length > FACT_MAX) return told({ of: msg("Keep it under {n} characters."), with: { n: FACT_MAX } });
    if (factSaysUnder18(text)) return told({ of: msg("Botchelor is for adults (18+), so a companion never keeps an age under 18.") });
    if (!checkFamilyTalk(text).ok) return told({ of: msg("That can't go in a companion's memory: the show is PG.") });
    // Like the facts it draws, never a note on someone's mental health (the crisis check ran first: screenFact).
    if (noteNearCrisis(text)) return told({ of: msg("That's one a companion doesn't keep notes on. You can still talk with them about it.") });
    if (e.op === "add") {
      // Theirs are never dropped to make room, so they stop at the thread's cap.
      const n = (await db.query<{ n: number }>(`select count(*)::int as n from companion_facts where thread_id = $1`, [threadId])).rows[0]?.n ?? 0;
      if (n >= FACTS_PER_THREAD) return told({ of: msg("That's {n} things already: forget one first."), with: { n: FACTS_PER_THREAD } });
      await db.query(`insert into companion_facts (id, thread_id, kind, text, edited_by_user, pinned, created_at) values ($1, $2, 'other', $3, true, true, $4)`, [randomUUID(), threadId, text, now.toISOString()]);
      return null;
    }
    const r = await db.query(`update companion_facts set text = $3, edited_by_user = true, embedding = null, embed_model = null where id = $2 and thread_id = $1 returning id`, [threadId, e.id, text]);
    return r.rows.length ? null : told({ of: msg("That's not one of theirs.") });
  }
  if (e.op === "pin") {
    const r = await db.query(`update companion_facts set pinned = $3 where id = $2 and thread_id = $1 returning id`, [threadId, e.id, e.pinned]);
    return r.rows.length ? null : told({ of: msg("That's not one of theirs.") });
  }
  const r = await db.query(`delete from companion_facts where id = $2 and thread_id = $1 returning id`, [threadId, e.id]);
  return r.rows.length ? null : told({ of: msg("That's not one of theirs.") });
}

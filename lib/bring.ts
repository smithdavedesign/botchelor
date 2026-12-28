/**
 * Saves a character its person brings here from another app (/import, "Pick up where you two left off"), with the thread
 * it will text them in and where the two left off: one statement, so it's all there or none of it is. The first text
 * comes after, when the chat page asks (lib/brought-hello.ts), so nobody waits on a model to have their words kept.
 *
 * Private from the first moment, and nothing about it is made up: what they weren't asked for stays empty (unsaidOf).
 * The jobs a character made in the builder starts (tags, a portrait, its hometown, the welcome) wait until it's one for
 * other people to see. The words were checked before they got here (app/api/characters/bring/route.ts).
 */
import { createHash, randomUUID } from "node:crypto";
import { LEFT_OFF_KIND, type ThreadBrought } from "./brought";
import { companionGuestsOpen, companionNotice } from "./companion-shared";
import type { Db } from "./db";

/**
 * The short form on /import. IMPORT_DOOR=0 takes it away and /import is the paste box it was. It ends in a chat, so it's
 * off wherever somebody without an account can't have one.
 */
export const bringOn = (env: Record<string, string | undefined> = process.env): boolean => env.IMPORT_DOOR?.trim() !== "0" && companionGuestsOpen(env);

/** Characters brought by one person, and through one address up to SHARED_NETWORK_FACTOR times that (lib/limits.ts). */
export const BRING_LIMITS = { perHour: 6, perDay: 15 };
/** And by everybody. Each costs one short text on the companions' writer, well under a cent. */
export const BRING_ALL_LIMITS = { perHour: 120, perDay: 600 };

/** Presses of the form's button, by person and address as BRING_LIMITS is, counted before a model reads a word of it. Mending a refused form takes a few. */
export const BRING_TRY_LIMITS = { perHour: 30, perDay: 100 };

export type Bringing = {
  userId: string;
  /** The form's own id: sent again (a second press, an answer that never arrived), it's the same character. */
  key: string;
  name: string;
  age: number;
  /** Who they are, as typed: the bio. */
  who: string;
  pronouns: string | null;
  from: ThreadBrought["from"];
  /** Where the two left off, in pieces a fact can hold (lib/brought.ts leftOffFacts). Only this thread ever reads them. */
  left: readonly string[];
  /** What the character should know about them, already screened: what it calls them, the lines they kept from a chat. */
  about: readonly { kind: "name" | "other"; text: string }[];
  /** The chat opens paused, on the help for somebody in a crisis: it goes on when they say so. */
  paused?: boolean;
};

/** `fresh` is false when it had been saved already. */
export type Brought = { characterId: string; threadId: string; fresh: boolean };

/** How many characters one form can save: another only once the last isn't theirs any more (deleted after a date, its page stays). */
const SAVES = 4;

/**
 * The same form always gives the same ids, in the same order, so it's found again by whoever has it now: a guest signs in,
 * and what they brought moves to the account. UUIDs of version 8, which RFC 9562 keeps for ids made one's own way.
 */
const idsFor = (key: string): string[] =>
  Array.from({ length: SAVES }, (_, nth) => {
    const h = createHash("sha256").update(`bring:${key}:${nth}`).digest().subarray(0, 16);
    h[6] = (h[6] & 0x0f) | 0x80;
    h[8] = (h[8] & 0x3f) | 0x80;
    const hex = h.toString("hex");

    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
  });

/** What this form saved before, or null. */
export async function broughtBefore(db: Db, userId: string, key: string): Promise<Brought | null> {
  const { rows } = await db.query<{ character_id: string; thread_id: string }>(
    `select t.character_id, t.id as thread_id from companion_threads t join characters c on c.id = t.character_id
      where t.character_id = any($1::text[]) and t.user_id = $2 and c.owner_id = $2`,
    [idsFor(key), userId],
  );
  const r = rows[0];

  return r ? { characterId: r.character_id, threadId: r.thread_id, fresh: false } : null;
}

/** Saves it, or finds what the same form saved. A character whose chat they deleted gets a new one, with what they say now. */
export async function saveBrought(db: Db, b: Bringing, now: Date = new Date()): Promise<Brought> {
  const threadId = randomUUID();
  // A millisecond apart, so they're read back in the order written.
  const facts = [...b.left.map((text) => ({ kind: LEFT_OFF_KIND, text })), ...b.about].map((f, i) => ({ id: randomUUID(), ...f, at: new Date(now.getTime() + i).toISOString() }));
  const brought: ThreadBrought = { v: 1, from: b.from, at: now.toISOString() };

  for (const characterId of idsFor(b.key)) {
    const { rows } = await db.query<{ id: string }>(
      `with them as (
         insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, pronouns, visibility, partner_style, created_at, brought_at)
         values ($1, $2, false, $3, $4, $5, '[]'::jsonb, '', '', $6, 'private', 'open', $7, $7)
         on conflict (id) do update set id = excluded.id where characters.owner_id = excluded.owner_id
         returning id
       ), chat as (
         insert into companion_threads (id, user_id, character_id, created_at, last_at, notice_at, brought, paused_at)
         select $8, $2, them.id, $7, $7, $7, $9::jsonb, $13 from them
         on conflict (user_id, character_id) do nothing
         returning id
       ), notice as (
         insert into companion_messages (id, thread_id, role, text, created_at)
         select $10, chat.id, 'system', $11, $7 from chat
       ), known as (
         insert into companion_facts (id, thread_id, kind, text, pinned, edited_by_user, created_at)
         select x.id, chat.id, x.kind, x.text, true, true, x.at
           from chat, jsonb_to_recordset($12::jsonb) as x (id text, kind text, text text, at timestamptz)
       )
       select id from chat`,
      [
        characterId, b.userId, b.name, b.age, b.who, b.pronouns, now.toISOString(),
        threadId, JSON.stringify(brought), randomUUID(), companionNotice(b.name), JSON.stringify(facts), b.paused ? now.toISOString() : null,
      ],
    );

    if (rows.length) return { characterId, threadId, fresh: true };

    const before = await broughtBefore(db, b.userId, b.key);

    if (before) return before;
  }

  throw new Error("bring: none of this form's characters is theirs any more");
}

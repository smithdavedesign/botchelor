import { z } from "zod";
import { knownToSql } from "./brought";
import { mayOpenDateSql } from "./date-access";
import type { Db } from "./db";
import { ApiError } from "./http";
import { msg } from "./i18n/translate";
import { HARM_MESSAGES, checkFields, type RejectReason } from "./safety";

export const PROFILE_NAME_MAX = 30;

/** Display names (profiles) and league names go through the same content filter as character sheets. */
export const REJECTION_MESSAGES: Record<RejectReason, string> = {
  minor: msg("Nothing suggesting anyone is under 18, please."),
  sexual: msg("Keep it free of sexual content."),
  real_person: msg("No real people's names."),
  innuendo: msg("Keep it free of innuendo."),
  unread: msg("We couldn't check that language just now. Try again in a minute."),
  language: "That has to be in English for now.",
  ...HARM_MESSAGES,
};

export const nameText = (max: number) =>
  z.string("Required.").trim().min(1, "Required.").max(max, `At most ${max} characters.`);

/** Throws a 422 naming the field if `value` fails the content filter. */
export function assertSafeName(value: string, field = "name"): void {
  const verdict = checkFields({ [field]: value });
  if (!verdict.ok) {
    throw new ApiError(422, {
      error: "content_rejected",
      reason: verdict.reason,
      field: verdict.field,
      message: REJECTION_MESSAGES[verdict.reason],
    });
  }
}

/** Whether another person already goes by this display name (trimmed, case-blind). */
export async function profileNameTaken(db: Db, name: string, userId: string): Promise<boolean> {
  const { rows } = await db.query(`select 1 from profiles where lower(trim(name)) = lower(trim($1)) and user_id <> $2 limit 1`, [name, userId]);
  return rows.length > 0;
}

export async function getProfileName(db: Db, userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const { rows } = await db.query<{ name: string }>("select name from profiles where user_id = $1", [userId]);
  return rows[0]?.name ?? null;
}

/** Leagues and identity reveals show a display name, so they need one first. */
export async function requireProfileName(db: Db, userId: string): Promise<string> {
  const name = await getProfileName(db, userId);
  if (!name) {
    throw new ApiError(422, {
      error: "name_required",
      message: "Pick a display name first (POST /api/profile).",
    });
  }
  return name;
}

/**
 * The user ids that own the episode's characters (one for a house date, two for a blind date), or null when there's no
 * such date. With `asking`, a private date that isn't that person's is no such date (lib/date-access.ts). Blocks leave it
 * out: somebody may block from a date they saw before it went private.
 */
export async function episodeCreatorIds(db: Db, episodeId: string, asking?: string): Promise<string[] | null> {
  const { rows } = await db.query<{ a_owner: string | null; b_owner: string | null }>(
    `select a.owner_id as a_owner, b.owner_id as b_owner
       from episodes e
       join characters a on a.id = e.character_a
       join characters b on b.id = e.character_b
      where e.id = $1 and ($2::text is null or ${mayOpenDateSql("e", "$2::text")})`,
    [episodeId, asking ?? null],
  );
  const row = rows[0];
  if (!row) return null;
  return [row.a_owner, row.b_owner].filter((id): id is string => id !== null);
}

export type BlockEntry = { episode_id: string | null; character_id: string | null; share_path: string; title: string; blocked_at: string };

/**
 * The user's block list. Blocked creators stay anonymous, so each entry is the episode (or, #2935, the character) the
 * block was made from, never who it blocks. Blocking both creators of one blind date is one entry.
 */
export async function listBlocks(db: Db, userId: string): Promise<BlockEntry[]> {
  const { rows } = await db.query<{ episode_id: string | null; character_id: string | null; title: string; created_at: Date }>(
    `select e.id as episode_id, null::text as character_id, a.name || ' × ' || b.name as title, max(bl.created_at) as created_at
       from blocks bl
       join episodes e on e.id = bl.via_episode_id
       join characters a on a.id = e.character_a
       join characters b on b.id = e.character_b
      where bl.blocker_id = $1 and ${knownToSql("a", "$1::text")} and ${knownToSql("b", "$1::text")}
      group by e.id, a.name, b.name
     union all
     select null, c.id, c.name, max(bl.created_at)
       from blocks bl
       join characters c on c.id = bl.via_character_id
      where bl.blocker_id = $1 and ${knownToSql("c", "$1::text")}
      group by c.id, c.name
      order by 4 desc`,
    [userId],
  );
  return rows.map((r) => ({
    episode_id: r.episode_id,
    character_id: r.character_id,
    share_path: r.episode_id ? `/episodes/${r.episode_id}` : `/characters/${r.character_id}`,
    title: r.title,
    blocked_at: new Date(r.created_at).toISOString(),
  }));
}

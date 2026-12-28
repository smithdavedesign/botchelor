import { z } from "zod";
import { knownToSql } from "@/lib/brought";
import { getDb, type Db } from "@/lib/db";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { episodeCreatorIds } from "@/lib/people";

const BlockInput = z
  .object({ episode_id: z.string().min(1).max(64).optional(), character_id: z.string().min(1).max(64).optional() })
  .refine((x) => Boolean(x.episode_id) !== Boolean(x.character_id), { message: "episode_id or character_id, one of them" });

/** The creator behind a character, for a block made before any date exists (#2935); null when there's none to block. */
async function characterCreator(db: Db, characterId: string, viewer: string): Promise<{ owner: string | null; house: boolean } | null> {
  const { rows } = await db.query<{ owner_id: string | null; is_house: boolean }>(`select owner_id, is_house from characters c where id = $1 and ${knownToSql("c", "$2::text")}`, [characterId, viewer]);
  return rows[0] ? { owner: rows[0].owner_id, house: rows[0].is_house } : null;
}

/** POST and DELETE for a character (#2935): blocks whoever made it, with only this character's own row to tell. */
async function byCharacter(req: Request, characterId: string, undo: boolean) {
  const sess = session(req);
  const db = await getDb();
  const who = await characterCreator(db, characterId, sess.userId);
  if (!who) return json({ error: "character_not_found" }, 404, sess);
  if (undo) {
    await db.query(`delete from blocks where blocker_id = $1 and via_character_id = $2`, [sess.userId, characterId]);
    return json({ character_id: characterId, blocked: false }, 200, sess);
  }
  if (who.house || !who.owner) {
    return json({ error: "nothing_to_block", message: "That's one of the show's house cast: there's no creator to block." }, 422, sess);
  }
  if (who.owner === sess.userId) {
    return json({ error: "nothing_to_block", message: "That's your own character." }, 422, sess);
  }
  const inserted = await db.query(
    `insert into blocks (blocker_id, via_character_id, blocked_id) values ($1, $2, $3)
     on conflict (blocker_id, via_episode_id, via_character_id, blocked_id) do nothing
     returning blocked_id`,
    [sess.userId, characterId, who.owner],
  );
  return json({ character_id: characterId, blocked: true }, inserted.rows.length ? 201 : 200, sess);
}

/**
 * Blocks are made from an episode, because creators are anonymous: you block "whoever made this",
 * never a name. Your feed then skips their characters from that episode, and blind dates never pair
 * you again (a server-side check nobody can observe). Every response depends only on your own
 * blocks of *this* episode, so blocking can't be used to tell which episodes share a creator. A block can also be
 * made from a character (character_id), before any date exists: the same, from that one character.
 */
export const POST = handle(async (req) => {
  const input = parseBody(BlockInput, await readJson(req), "invalid_request");
  if (input.character_id) return byCharacter(req, input.character_id, false);
  const sess = session(req);
  const db = await getDb();

  const episodeId = input.episode_id as string;
  const creators = await episodeCreatorIds(db, episodeId);
  if (!creators) return json({ error: "episode_not_found" }, 404, sess);
  const others = creators.filter((id) => id !== sess.userId);
  if (!others.length) {
    return json(
      { error: "nothing_to_block", message: "This is your own date with a house character: there's nobody to block." },
      422,
      sess,
    );
  }

  const inserted = await db.query(
    `insert into blocks (blocker_id, via_episode_id, blocked_id)
     select $1, $2, blocked from unnest($3::text[]) as blocked
     on conflict (blocker_id, via_episode_id, via_character_id, blocked_id) do nothing
     returning blocked_id`,
    [sess.userId, episodeId, others],
  );
  return json({ episode_id: episodeId, blocked: true }, inserted.rows.length ? 201 : 200, sess);
});

/** Removes the blocks made from this episode (or this character). */
export const DELETE = handle(async (req) => {
  const input = parseBody(BlockInput, await readJson(req), "invalid_request");
  if (input.character_id) return byCharacter(req, input.character_id, true);
  const sess = session(req);
  const db = await getDb();
  const episodeId = input.episode_id as string;

  if (!(await episodeCreatorIds(db, episodeId))) return json({ error: "episode_not_found" }, 404, sess);
  await db.query(`delete from blocks where blocker_id = $1 and via_episode_id = $2`, [sess.userId, episodeId]);
  return json({ episode_id: episodeId, blocked: false }, 200, sess);
});

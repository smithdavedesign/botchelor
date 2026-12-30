import { z } from "zod";
import { bothSidesOn, setSideHidden } from "@/lib/both-sides";
import { mayOpenDateSql } from "@/lib/date-access";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson, session } from "@/lib/http";

const Input = z.object({ hidden: z.boolean(), character_id: z.string().trim().min(1).max(80).optional() });

/**
 * Both sides of the date (lib/both-sides.ts): an owner keeps their own character's side back, or lets it show again.
 * Only the owner of one of the date's two characters, and only for their own side: the other side isn't theirs to hide.
 * `character_id` names one of theirs when both are; without it, every side of the date that is theirs.
 */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const sess = session(req);
  const input = parseBody(Input, await readJson(req), "invalid_request");

  if (!bothSidesOn()) return json({ error: "both_sides_off", message: "Both sides is switched off." }, 404, sess);
  const db = await getDb();
  const changed = await setSideHidden(db, id, sess.userId, input.hidden, input.character_id);

  if (!changed.length) {
    const exists = (await db.query(`select 1 from episodes e where e.id = $1 and ${mayOpenDateSql("e", "$2::text")}`, [id, sess.userId])).rows.length > 0;

    if (!exists) return json({ error: "episode_not_found" }, 404, sess);

    return json({ error: "not_owner", message: "Only the owner of one of this date's characters can keep that character's side back." }, 403, sess);
  }

  return json({ id, hidden: input.hidden, character_ids: changed }, 200, sess);
});

import { benchOn, scorecardFor } from "@/lib/bench";
import { getDb } from "@/lib/db";
import { handle, json } from "@/lib/http";
import { listedCharacterSql } from "@/lib/public-cast";

/**
 * A public character's Bench scorecard (lib/bench.ts): the latest day's row and its weekly headline. Only for a
 * character that's public and listed now: one made private since keeps its rows, but nobody else reads them.
 */
export const GET = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  if (!benchOn()) return json({ error: "not_found" }, 404);
  const { id } = await ctx.params;
  const db = await getDb();
  const ok = (await db.query(`select 1 from characters c where c.id = $1 and coalesce(c.visibility, 'public') = 'public' and ${listedCharacterSql("c")}`, [id])).rows.length > 0;
  if (!ok) return json({ error: "character_not_found" }, 404);
  const { card, trend } = await scorecardFor(db, id);
  return json({ character_id: id, scorecard: card, trend });
});

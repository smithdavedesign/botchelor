import { z } from "zod";
import { getDb } from "@/lib/db";
import { invalidateGraph } from "@/lib/graph-cache";
import { forgetEndingsLately } from "@/lib/endings-lately";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { TAKEN_DOWN, takenDownSql } from "@/lib/moderation";
import { DATE_VISIBILITIES } from "@/lib/rules";
import { updateCharacterMemory } from "@/lib/memory";
import { afterAired } from "@/lib/story-state";
import { refreshEpisodePair } from "@/lib/relationships";
import { warnWhenSparksOut } from "@/lib/partners";
import { notifyRescored } from "@/lib/air";
import { soft } from "@/lib/soft";

type Ctx = { params: Promise<{ id: string }> };

const VisibilityInput = z.object({ visibility: z.enum(DATE_VISIBILITIES) });

/**
 * The host changes who can see their date (M16). Host-only (the user who asked for the date). A private
 * date drops out of the feed and every public total at once; making it public again puts it back. A date
 * with a live watch party can't be made private (the room is a public viewing); close it first. A date an admin took
 * down after a report stays private (lib/moderation.ts takenDownSql).
 */
export const PATCH = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const sess = session(req);
  const { visibility } = parseBody(VisibilityInput, await readJson(req), "invalid_visibility");
  const db = await getDb();

  if (visibility === "private") {
    const room = await db.query<{ id: string }>(
      `select id from watch_parties where episode_id = $1 and kind <> 'template' limit 1`,
      [id],
    );
    if (room.rows.length) {
      return json({ error: "has_watch_party", message: "This date has a watch party, which anyone can watch. Close it before making the date private." }, 409, sess);
    }
  }

  // #2786: whether it was public and aired before, so a change that scores its picks again tells the predictors.
  const was = (await db.query<{ pub: boolean; aired: boolean }>(`select visibility = 'public' as pub, revealed_at is not null as aired from episodes where id = $1`, [id])).rows[0];
  // A private date whose characters were told about its host's "only you" people or ties (lib/social/people-lines.ts:
  // the worker sets setup.people_only_you, only while the date is private) may have said them: it stays private, so what
  // its owner kept off the page never airs. In the update itself, so a mark saved a moment ago still counts.
  const { rows } = await db.query<{ id: string }>(
    `update episodes set visibility = $3
      where id = $1 and creator_id = $2
        and ($3 = 'private' or ((setup->>'people_only_you') is distinct from 'true' and not ${takenDownSql("$1")}))
     returning id`,
    [id, sess.userId, visibility],
  );
  if (!rows.length) {
    const kept = await db.query<{ down: boolean }>(`select ${takenDownSql("$1")} as down from episodes where id = $1 and creator_id = $2`, [id, sess.userId]);
    if (kept.rows[0]?.down) return json(TAKEN_DOWN, 409, sess);
    if (kept.rows.length) {
      return json(
        { error: "only_you", message: "This date may mention people or ties you keep to yourself (\"only you\" on their People tab), so it stays private." },
        409,
        sess,
      );
    }
    return json({ error: "not_host", message: "Only the person who set up this date can change who sees it." }, 404, sess);
  }
  // The relationship graph's public layer counts only public dates.
  await refreshEpisodePair(db, id).catch(() => {});
  // And so does the Constellation (lib/graph-cache.ts): off it at once; a date made public shows on the next refresh.
  invalidateGraph({ soft: visibility === "public" });
  // #2600: the endings mix (lib/endings-lately.ts) counts aired public dates only, so it's read afresh.
  forgetEndingsLately();
  // The stored memory (and the public arc it shows) counts aired public dates: taking one offline takes it out.
  const pair = (await db.query<{ a: string; b: string }>(`select character_a as a, character_b as b from episodes where id = $1`, [id])).rows[0];
  if (pair) await Promise.all([updateCharacterMemory(db, pair.a), updateCharacterMemory(db, pair.b)]).catch(() => {});
  // So does the story state (lib/story-state.ts): an opinion or a thing heard that came from a date now off the air goes with it.
  await afterAired(db, id).catch(() => null);
  // 2.9.0: a date that made its couple Sparks and went private never airs, so its exclusive_soon goes out now (once).
  if (pair && visibility === "private") await warnWhenSparksOut(db, pair.a, pair.b).catch(() => 0);
  if (was?.aired && was.pub !== (visibility === "public")) await notifyRescored(db, id).catch(soft("visibility: rescored picks", 0));
  return json({ id, visibility }, 200, sess);
});

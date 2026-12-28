import { z } from "zod";
import { offShowDateSql } from "@/lib/brought";
import { dateKeptToOwner, refuseIf } from "@/lib/brought-gate";
import { visibilityChanged } from "@/lib/date-visibility";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { TAKEN_DOWN, takenDownSql } from "@/lib/moderation";
import { DATE_VISIBILITIES } from "@/lib/rules";

type Ctx = { params: Promise<{ id: string }> };

const VisibilityInput = z.object({ visibility: z.enum(DATE_VISIBILITIES) });

/**
 * The host changes who can see their date (M16). Host-only (the user who asked for the date). A private
 * date drops out of the feed and every public total at once; making it public again puts it back. A date
 * with a live watch party can't be made private (the room is a public viewing); close it first. A date an admin took
 * down after a report stays private (lib/moderation.ts takenDownSql). One with a character that's off the show
 * (lib/brought.ts) can't be made public until that character is put on it.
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

  const was = (await db.query<{ public: boolean; aired: boolean }>(`select visibility = 'public' as "public", revealed_at is not null as aired from episodes where id = $1`, [id])).rows[0];
  // A private date whose characters were told about its host's "only you" people or ties (lib/social/people-lines.ts:
  // the worker sets setup.people_only_you, only while the date is private) may have said them: it stays private, so what
  // its owner kept off the page never airs. In the update itself, so a mark saved a moment ago still counts.
  const { rows } = await db.query<{ id: string }>(
    `update episodes set visibility = $3
      where id = $1 and creator_id = $2
        and ($3 = 'private' or ((setup->>'people_only_you') is distinct from 'true' and not ${takenDownSql("$1")}))
        and ($3 <> 'public' or not ${offShowDateSql("episodes")})
     returning id`,
    [id, sess.userId, visibility],
  );
  if (!rows.length) {
    const kept = await db.query<{ down: boolean }>(`select ${takenDownSql("$1")} as down from episodes where id = $1 and creator_id = $2`, [id, sess.userId]);
    if (kept.rows[0]?.down) return json(TAKEN_DOWN, 409, sess);
    if (kept.rows.length) {
      if (visibility === "public") refuseIf(await dateKeptToOwner(db, id, sess.userId));
      return json(
        { error: "only_you", message: "This date may mention people or ties you keep to yourself (\"only you\" on their People tab), so it stays private." },
        409,
        sess,
      );
    }
    return json({ error: "not_host", message: "Only the person who set up this date can change who sees it." }, 404, sess);
  }
  await visibilityChanged(db, id, was);
  return json({ id, visibility }, 200, sess);
});

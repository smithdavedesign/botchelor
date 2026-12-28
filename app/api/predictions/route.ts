import { z } from "zod";
import { track } from "@/lib/analytics";
import { recordChoice } from "@/lib/choice-history";
import { mayOpenDateSql } from "@/lib/date-access";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import {
  DRAMA_ANSWERS,
  ENDINGS,
  HIDDEN_EPISODE_MESSAGE,
  REPORT_HIDE_THRESHOLD,
  type DramaAnswer,
  type Ending,
} from "@/lib/rules";

const PredictionInput = z.object({
  episode_id: z.string().min(1).max(64),
  pick: z.enum(ENDINGS),
  drama_pick: z.enum(DRAMA_ANSWERS).optional(),
  /** #2825 (MCP predict's preview): every check, and the pick as it would be saved; nothing is saved. */
  preview: z.boolean().optional(),
});

export const POST = handle(async (req) => {
  const sess = session(req);
  const input = parseBody(PredictionInput, await readJson(req), "invalid_prediction");
  const db = await getDb();

  if (input.preview) {
    // The same checks as the insert below, the pick read as it would be saved (an omitted drama_pick keeps the earlier one).
    const would = (
      await db.query<{ pick: Ending; drama_pick: DramaAnswer | null }>(
        `select $3::text as pick, case when e.drama_question is null then null
                else coalesce($4::text, (select p.drama_pick from predictions p where p.episode_id = e.id and p.user_id = $2)) end as drama_pick
           from episodes e
           join characters a on a.id = e.character_a
           join characters b on b.id = e.character_b
          where e.id = $1 and e.revealed_at is null and ${mayOpenDateSql("e", "$2")}
            and not coalesce($2 in (a.owner_id, b.owner_id), false)
            and $2 is distinct from e.creator_id and $2 is distinct from e.partner_performer
            and (select count(*) from reports r where r.episode_id = e.id) < $5`,
        [input.episode_id, sess.userId, input.pick, input.drama_pick ?? null, REPORT_HIDE_THRESHOLD],
      )
    ).rows[0];
    if (would) {
      const body = would.drama_pick ? { episode_id: input.episode_id, pick: would.pick, drama_pick: would.drama_pick } : { episode_id: input.episode_id, pick: would.pick };
      return json(body, 200, sess);
    }
  }

  // One statement: insert (or change) the pick only while the episode is unaired, not hidden, and the
  // predictor owns neither character. FOR SHARE makes a concurrent air wait for, or exclude, this pick.
  // A pick without drama_pick keeps the earlier drama pick; an episode without a drama question stores none.
  // A preview that failed a check comes on to say which, below.
  const rows = input.preview ? [] : (await db.query<{ pick: Ending; drama_pick: DramaAnswer | null }>(
    `insert into predictions (episode_id, user_id, pick, drama_pick)
     select e.id, $2, $3, case when e.drama_question is null then null else $4::text end
       from episodes e
       join characters a on a.id = e.character_a
       join characters b on b.id = e.character_b
      where e.id = $1 and e.revealed_at is null and ${mayOpenDateSql("e", "$2")}
        and not coalesce($2 in (a.owner_id, b.owner_id), false)
        -- MCP 2.11.0 (#656): the agents performing a date see where it's heading from its first step, so they never predict
        -- it, whoever owns the characters now (the booker and the invited performer, as browse_episodes counts them).
        and $2 is distinct from e.creator_id and $2 is distinct from e.partner_performer
        and (select count(*) from reports r where r.episode_id = e.id) < $5
        for share of e
     on conflict (episode_id, user_id) do update
        set pick = excluded.pick,
            drama_pick = coalesce(excluded.drama_pick, predictions.drama_pick),
            updated_at = now()
     returning pick, drama_pick`,
    [input.episode_id, sess.userId, input.pick, input.drama_pick ?? null, REPORT_HIDE_THRESHOLD],
  )).rows;
  const saved = rows[0];
  if (saved) {
    track("prediction_submitted", { episode_id: input.episode_id, pick: saved.pick });
    // Every change of pick, not just the last: a changed mind is a signal too (lib/choice-history.ts). The same pick sent
    // again isn't one, so it adds nothing.
    await recordChoice(
      db,
      { kind: "prediction", userId: sess.userId, episodeId: input.episode_id, value: { pick: saved.pick, drama_pick: saved.drama_pick } },
      { onlyIfChanged: true },
    );
    const body = saved.drama_pick
      ? { episode_id: input.episode_id, pick: saved.pick, drama_pick: saved.drama_pick }
      : { episode_id: input.episode_id, pick: saved.pick };
    return json(body, 201, sess);
  }

  const episode = (
    await db.query<{ revealed: boolean; is_creator: boolean; hidden: boolean }>(
      `select e.revealed_at is not null as revealed,
              coalesce($2 in (a.owner_id, b.owner_id, e.creator_id, e.partner_performer), false) as is_creator,
              (select count(*) from reports r where r.episode_id = e.id) >= $3 as hidden
         from episodes e
         join characters a on a.id = e.character_a
         join characters b on b.id = e.character_b
        where e.id = $1 and ${mayOpenDateSql("e", "$2")}`,
      [input.episode_id, sess.userId, REPORT_HIDE_THRESHOLD],
    )
  ).rows[0];
  if (!episode) return json({ error: "episode_not_found" }, 404, sess);
  if (episode.hidden && !episode.is_creator) {
    return json({ error: "episode_hidden", message: HIDDEN_EPISODE_MESSAGE }, 404, sess);
  }
  if (episode.revealed) {
    return json({ error: "episode_revealed", message: "The finale has aired; predictions are closed." }, 409, sess);
  }
  return json(
    { error: "creator_cannot_predict", message: "You already know how your own date ends." },
    403,
    sess,
  );
});

/**
 * A character somebody brought here goes back off the show (lib/brought.ts): its owner made it private again, or deleted
 * it. Its public dates come off the air, what others hold about it goes, and what the show printed about it comes down.
 * What it won and where it was cast stay in their rows and are hidden where they're read, so they're back if it is.
 */
import { offShowSql } from "./brought";
import { forgetDates, forgetEpisodes } from "./character-memories";
import { visibilityChanged } from "./date-visibility";
import type { Db } from "./db";
import { forgetLatestHouseScene } from "./house-scenes";
import { shortName } from "./names";
import { SEND_DAYS } from "./newsletter-issue";
import { recapWithout, templateNarrative, type SeasonRecapData } from "./season-recap";
import { inBackground } from "./sets";
import { soft } from "./soft";
import { dropFromStories } from "./story-state";
import { escapeRegExp, mentions } from "./text";

type Gone = { id: string; name: string };
type TheirDate = { id: string; day: string | null; was_public: boolean };

/** A pattern, as Postgres reads one, that finds any of these whole. */
const found = (words: readonly string[]): string => `(?<!\\w)(${words.map(escapeRegExp).join("|")})(?!\\w)`;
/** SQL: a printed list without the entries that match $1. */
const cut = (list: string): string =>
  `${list} = (select coalesce(jsonb_agg(x order by n), '[]'::jsonb) from jsonb_array_elements(${list}) with ordinality as entries (x, n) where x::text !~ $1)`;

/**
 * Of these characters, those that went off the show take what they left on it with them. Their dates can still be opened
 * by whoever has the link; a date's predictors aren't told, since the notice would name a character that isn't there any
 * more. A step that fails costs only its own part.
 */
export async function takeOffShow(db: Db, characterIds: readonly string[]): Promise<void> {
  const gone = (await db.query<Gone>(`select c.id, c.name from characters c where c.id = any($1) and ${offShowSql("c")}`, [characterIds])).rows;

  if (!gone.length) return;
  const ids = gone.map((c) => c.id);
  const { rows: dates } = await db.query<TheirDate>(
    `with theirs as (
       select id, visibility = 'public' as was_public, to_char(revealed_at at time zone 'UTC', 'YYYY-MM-DD') as day
         from episodes where character_a = any($1) or character_b = any($1)
     ), down as (update episodes set visibility = 'unlisted' where id in (select id from theirs where was_public))
     select * from theirs`,
    [ids],
  );

  await dropFromStories(db, ids).catch(soft("off the show: story state"));
  await forgetDates(db, ids, dates.map((d) => d.id)).catch(soft("off the show: memories"));
  await takeDown(db, gone, dates).catch(soft("off the show: what was printed"));
  await shortenRecaps(db, gone, dates.map((d) => d.id)).catch(soft("off the show: season recaps"));

  const aired = dates.filter((d) => d.was_public);

  if (!aired.length) return;
  inBackground(async () => {
    for (const { id } of aired) await visibilityChanged(db, id);
  });
}

/**
 * What the show wrote about them. By id wherever it was kept with one; by name only where they can be who's meant (the
 * days something of theirs aired, the seasons they were cast in), so nobody takes a namesake's story down by bringing one.
 */
async function takeDown(db: Db, gone: readonly Gone[], dates: readonly TheirDate[]): Promise<void> {
  const ids = gone.map((c) => c.id);
  const dateIds = dates.map((d) => d.id);
  const byId = found([...ids, ...dateIds]);
  const byName = found([...ids, ...gone.map((c) => shortName(c.name))]);
  const seasons = (await db.query<{ id: string }>(`select season_id as id from season_casts where character_id = any($1)`, [ids])).rows.map((s) => s.id);
  const months = seasons.map((s) => s.slice(0, 7));
  const nights = (await db.query<{ day: string }>(`select night_at as day from recoupling_nights where choices::text ~ $1`, [byId])).rows;
  const days = [...dates, ...nights].flatMap((x) => x.day ?? []);

  const printed: [what: string, sql: string, values: unknown[]][] = [
    ["the tabloid", `update tabloid_issues set ${cut("stories")} where stories::text ~ $1`, [byId]],
    ["the tabloid that season", `update tabloid_issues set ${cut("stories")} where stories::text ~ $1 and left(day, 7) = any($2)`, [byName, months]],
    ["the cast's chat", `update cast_chats set ${cut("lines")} where lines::text ~ $1 and day = any($2)`, [byName, days]],
    ["another show's chat", `update show_chats set ${cut("lines")} where lines::text ~ $1 and day = any($2)`, [byName, days]],
    // A line keeps its number, which reports and what was heard in it go by: it's marked, as one a moderator takes down.
    [
      "the house's scenes",
      `update house_scenes set lines = (
         select jsonb_agg(case when said ->> 'text' ~ $1 then said || '{"removed": true}' else said end order by n)
           from jsonb_array_elements(lines) with ordinality as spoken (said, n))
        where lines::text ~ $1 and (season_id = any($2) or day = any($3) or concat(cast_ids, told, tension, result) ~ $4)`,
      [byName, seasons, days, byId],
    ],
    ["the bombshell's ballot", `update bombshells set ${cut("choices")} where choices::text ~ $1`, [byId]],
    ["the recoupling's ballot", `update recoupling_nights set ${cut("choices")} where choices::text ~ $1`, [byId]],
    ["the ceremonies", `update ceremonies set ${cut("lines")} where lines::text ~ $1 and season_id = any($2)`, [byName, seasons]],
    ["the ceremonies' film", `update ceremony_film set status = 'refused' where line ~ $1 and season_id = any($2)`, [byName, seasons]],
    ["the Tell All", `update tell_alls set ${cut("answers")} where answers::text ~ $1 and season_id = any($2)`, [byName, seasons]],
    // Before it airs: their seat, and what the others' answers would be written from.
    [
      "the Tell All's seats",
      `update tell_alls set seats = (
         select coalesce(jsonb_agg(seat || jsonb_build_object('facts',
                  (select coalesce(jsonb_agg(f), '[]'::jsonb) from jsonb_array_elements(seat -> 'facts') as facts (f) where f::text !~ $1)) order by n), '[]'::jsonb)
           from jsonb_array_elements(seats) with ordinality as couch (seat, n) where seat ->> 'id' <> all($2))
        where seats::text ~ $1 and season_id = any($3)`,
      [byName, ids, seasons],
    ],
    // A storyline's `who` holds everybody its words name. The night the audience made of it is named after them.
    [
      "the storylines",
      `with beats as (delete from story_beats where who ?| $1 returning day)
       update situation_nights set party_id = null
        where a_id = any($1) or b_id = any($1) or (title ~ $2 and day in (select day from beats))`,
      [ids, byName],
    ],
    ["the night's dare", `update dare_nights set party_id = null where episode_id = any($1)`, [dateIds]],
    // Nothing can be cut from its audio, so the week is a draft again.
    [
      "the podcast",
      `update pod_episodes set published_at = null
        where (title || summary || script::text) ~ $1
          and (episodes ?| $2 or to_char((week_to - interval '1 second') at time zone 'UTC', 'YYYY-MM') = any($3))`,
      [byName, dateIds, months],
    ],
    // Nor from a letter already written. The hourly job writes it again without them while its week is new, and nobody who
    // has had it gets a second one (newsletter_sends).
    [
      "the Sunday letter",
      `delete from newsletter_issues where text ~ $1 and built_at > now() - interval '${SEND_DAYS} days'
          and exists (select 1 from episodes e where e.id = any($2) and e.revealed_at between week_id::date - 7 and built_at)`,
      [byName, dateIds],
    ],
    [
      "what others learned",
      `update character_lessons set ${cut("lines")}, trying_next = case when trying_next ~ $1 then null else trying_next end
        where (lines::text || coalesce(trying_next, '')) ~ $1 and character_id <> all($2) and episodes ?| $3`,
      [byName, ids, dateIds],
    ],
  ];

  for (const [what, sql, values] of printed) await db.query(sql, values).catch(soft(`off the show: ${what}`));
  forgetLatestHouseScene();

  // A day in the life of somebody who dated it, and the memory kept of that day. The row stays: it says the day was had.
  const told = await db
    .query<{ character_id: string; ref: string }>(
      `update character_days d set text = '' from episodes e
        where e.id = any($1) and d.character_id in (e.character_a, e.character_b) and d.character_id <> all($2)
          and d.created_at > e.revealed_at and d.text ~ $3
        returning d.character_id, 'day:' || d.day as ref`,
      [dateIds, ids, byName],
    )
    .catch(soft("off the show: the others' days", { rows: [] }));

  for (const d of told.rows) await forgetEpisodes(db, d.character_id, "life_event", null, [d.ref]);
}

/** The finished seasons' recaps, frozen while they were on the show. */
async function shortenRecaps(db: Db, gone: readonly Gone[], dateIds: readonly string[]): Promise<void> {
  const { rows } = await db.query<{ season_id: string; data: SeasonRecapData; narrative: string; narrative_by: string }>(
    `select season_id, data, narrative, narrative_by from season_recaps where data::text ~ $1 and narrative is not null`,
    [found(gone.map((c) => c.id))],
  );

  for (const r of rows) {
    const data = recapWithout(r.data, gone, dateIds);
    const told = gone.some((c) => mentions(r.narrative, shortName(c.name), "u"));

    await db.query(`update season_recaps set data = $2::jsonb, narrative = $3, narrative_by = $4 where season_id = $1`, [
      r.season_id,
      JSON.stringify(data),
      told ? templateNarrative(data) : r.narrative,
      told ? "template" : r.narrative_by,
    ]);
  }
}

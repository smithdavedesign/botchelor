/**
 * A character somebody brought here goes back off the show (lib/brought.ts): its owner made it private again, or deleted
 * it. Its public dates come off the air, its audition is withdrawn, what others hold about it goes, and what the show
 * printed or told anybody about it comes down. What it won and where it was cast stay in their rows and are hidden where
 * they're read, so they're back if it is.
 */
import { withdrawFromAuditions } from "./auditions";
import { offShowSql } from "./brought";
import { dropChapters } from "./character-memories";
import { theirDateSql } from "./date-access";
import { leftTheAir } from "./date-visibility";
import type { Db } from "./db";
import { forgetLatestHouseScene } from "./house-scenes";
import { shortName } from "./names";
import { SEND_DAYS } from "./newsletter-issue";
import { poolShare, withinShare } from "./pool-share";
import { forgetPromptExamples } from "./prompt-examples";
import { recapWithout, templateNarrative, type SeasonRecapData } from "./season-recap";
import { forgetContentSitemap } from "./seo";
import { inBackground } from "./sets";
import { soft } from "./soft";
import { dropFromStories } from "./story-state";
import { escapeRegExp, mentions } from "./text";

type Gone = { id: string; name: string };

type TheirDate = { id: string; a: string; b: string; a_name: string | null; b_name: string | null; day: string | null; was_public: boolean };

/** Their statements go out together, this many at a time: pages keep the rest of the pool. */
const AT_ONCE = poolShare(4);

/** What a whole audience was told, with nothing but a name to say who it's about. */
const NAMED_NOTICES = ["ceremony_held", "recoupling", "backing_settled", "situation_on", "dare_on", "house_talk", "double_date"];

/** A pattern, as Postgres reads one, that finds any of these whole. */
const found = (words: readonly string[]): string => `(?<!\\w)(${words.map(escapeRegExp).join("|")})(?!\\w)`;

/** Each as it's called now and, renamed since, as its dates called it: the show printed the name of the day. */
function asCalled(gone: readonly Gone[], dates: readonly TheirDate[]): Gone[] {
  const filmed = dates.flatMap((d) => [{ id: d.a, name: d.a_name }, { id: d.b, name: d.b_name }]);

  return gone.flatMap(({ id, name }) => {
    const then = filmed.flatMap((c) => (c.id === id && c.name ? [c.name] : []));

    return [...new Set([name, ...then])].map((called) => ({ id, name: called }));
  });
}

/** A pattern that finds them by id or by first name. */
const byNameOf = (gone: readonly Gone[]): string => found(gone.flatMap((c) => [c.id, shortName(c.name)]));

/** SQL: a printed list without the entries that tell of them: by default, those that match $1. */
const cut = (list: string, tells = (text: string) => `${text} ~ $1`): string =>
  `(select coalesce(jsonb_agg(x order by n), '[]'::jsonb) from jsonb_array_elements(${list}) with ordinality as entries (x, n) where not ${tells("x::text")})`;

/**
 * Of these characters, those that went off the show take what they left on it with them. Their dates can still be opened
 * by whoever has the link; a date's predictors aren't told, since the notice would name a character that isn't there any
 * more. A step that fails costs only its own part.
 */
export async function takeOffShow(pool: Db, characterIds: readonly string[]): Promise<void> {
  const db = withinShare(pool, AT_ONCE);
  const gone = (await db.query<Gone>(`select c.id, c.name from characters c where c.id = any($1) and ${offShowSql("c")}`, [characterIds])).rows;

  if (!gone.length) return;
  const ids = gone.map((c) => c.id);

  const { rows: dates } = await db.query<TheirDate>(
    `with theirs as (
       select id, character_a as a, character_b as b, setup #>> '{sheet_a,name}' as a_name, setup #>> '{sheet_b,name}' as b_name,
              visibility = 'public' as was_public, to_char(revealed_at at time zone 'UTC', 'YYYY-MM-DD') as day
         from episodes where character_a = any($1) or character_b = any($1)
     ), down as (update episodes set visibility = 'unlisted' where id in (select id from theirs where was_public))
     select * from theirs`,
    [ids],
  );

  const dateIds = dates.map((d) => d.id);
  const called = asCalled(gone, dates);

  await Promise.all([
    withdrawFromAuditions(db, ids).catch(soft("off the show: the audition")),
    dropFromStories(db, called).catch(soft("off the show: story state")),
    forgetWithDates(db, called, dateIds).catch(soft("off the show: memories")),
    takeDown(db, called, dates).catch(soft("off the show: what was printed")),
    shortenRecaps(db, called, dateIds).catch(soft("off the show: season recaps")),
  ]);
  forgetContentSitemap();
  forgetPromptExamples();
  inBackground(() => leftTheAir(db, ids, dates.filter((d) => d.was_public)));
}

/**
 * What whoever dated them kept of it: their own thoughts on the date, the memory of a day in their life that names them,
 * and any chapter either went into. That day's words go and its row stays: it says the day was had.
 */
async function forgetWithDates(db: Db, gone: readonly Gone[], dateIds: readonly string[]): Promise<void> {
  const { rows } = await db.query<{ id: string; character_id: string }>(
    `with days as (
       update character_days d set text = '' from episodes e
        where e.id = any($1) and d.character_id in (e.character_a, e.character_b) and d.character_id <> all($2)
          and d.created_at > e.revealed_at and d.text ~ $3
       returning d.character_id, 'day:' || d.day as ref
     )
     delete from character_episodes m
      where m.character_id <> all($2)
        and ((m.source = 'reflection' and m.source_ref = any($1))
          or (m.source = 'life_event' and (m.character_id, m.source_ref) in (select character_id, ref from days)))
     returning m.id, m.character_id`,
    [dateIds, gone.map((c) => c.id), byNameOf(gone)],
  );

  await dropChapters(db, rows.map((r) => r.character_id), rows.map((r) => r.id));
}

/**
 * What the show wrote about them, and told people. By id wherever it was kept with one; by name only where they can be
 * who's meant (the days something of theirs aired, the seasons they were cast in), so nobody takes a namesake's story
 * down by bringing one.
 */
async function takeDown(db: Db, gone: readonly Gone[], dates: readonly TheirDate[]): Promise<void> {
  const ids = gone.map((c) => c.id);
  const dateIds = dates.map((d) => d.id);
  const byId = found([...ids, ...dateIds]);
  const byName = byNameOf(gone);

  const [cast, nights, places] = await Promise.all([
    db.query<{ id: string }>(`select season_id as id from season_casts where character_id = any($1)`, [ids]),
    db.query<{ day: string }>(`select night_at as day from recoupling_nights where choices::text ~ $1`, [byId]),
    db.query<{ id: string }>(
      `select id from companion_threads where character_id = any($1)
       union all select id from watch_parties where episode_id = any($2)
       union all select id from group_nights where kind = 'double'
         and array[couple_a ->> 'character_id', couple_a ->> 'partner_id', couple_b ->> 'character_id', couple_b ->> 'partner_id'] && $1::text[]`,
      [ids, dateIds],
    ),
  ]);

  const seasons = cast.rows.map((s) => s.id);
  const months = seasons.map((s) => s.slice(0, 7));
  const days = [...dates, ...nights.rows].flatMap((x) => x.day ?? []);
  const inTabloid = (text: string) => `(${text} ~ $1 or (left(day, 7) = any($3) and ${text} ~ $2))`;

  const printed: [what: string, sql: string, values: unknown[]][] = [
    ["the tabloid", `update tabloid_issues set stories = ${cut("stories", inTabloid)} where ${inTabloid("stories::text")}`, [byId, byName, months]],
    ["the cast's chat", `update cast_chats set lines = ${cut("lines")} where lines::text ~ $1 and day = any($2)`, [byName, days]],
    ["another show's chat", `update show_chats set lines = ${cut("lines")} where lines::text ~ $1 and day = any($2)`, [byName, days]],
    // A line keeps its number, which reports and what was heard in it go by: it's marked, as one a moderator takes down.
    [
      "the house's scenes",
      `update house_scenes set lines = (
         select jsonb_agg(case when said ->> 'text' ~ $1 then said || '{"removed": true}' else said end order by n)
           from jsonb_array_elements(lines) with ordinality as spoken (said, n))
        where lines::text ~ $1 and (season_id = any($2) or day = any($3) or concat(cast_ids, told, tension, result) ~ $4)`,
      [byName, seasons, days, byId],
    ],
    ["the bombshell's ballot", `update bombshells set choices = ${cut("choices")} where choices::text ~ $1`, [byId]],
    ["the recoupling's ballot", `update recoupling_nights set choices = ${cut("choices")} where choices::text ~ $1`, [byId]],
    ["the ceremonies", `update ceremonies set lines = ${cut("lines")} where lines::text ~ $1 and season_id = any($2)`, [byName, seasons]],
    ["the ceremonies' film", `update ceremony_film set status = 'refused' where line ~ $1 and season_id = any($2)`, [byName, seasons]],
    // Its answers, none before it airs; their seat, and what the others' answers would be written from.
    [
      "the Tell All",
      `update tell_alls set answers = case when answers is not null then ${cut("answers")} end, seats = (
         select coalesce(jsonb_agg(seat || jsonb_build_object('facts',
                  (select coalesce(jsonb_agg(f), '[]'::jsonb) from jsonb_array_elements(seat -> 'facts') as facts (f) where f::text !~ $1)) order by n), '[]'::jsonb)
           from jsonb_array_elements(seats) with ordinality as couch (seat, n) where seat ->> 'id' <> all($2))
        where concat(answers, seats) ~ $1 and season_id = any($3)`,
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
      `update character_lessons set lines = ${cut("lines")}, trying_next = case when trying_next ~ $1 then null else trying_next end
        where (lines::text || coalesce(trying_next, '')) ~ $1 and character_id <> all($2) and episodes ?| $3`,
      [byName, ids, dateIds],
    ],
    // What others were told: by its id, a date's, or that of a room, a chat or a double date with it. Its owner keeps
    // theirs, and so do the two on a match or a date.
    [
      "the notices",
      `delete from notifications n
        where n.created_at >= (select min(created_at) from characters where id = any($1))
          and (exists (select 1 from regexp_split_to_table(concat_ws(' ', n.link, n.body), '[^\\w-]+') as word where word = any($7))
            or (n.kind = any($3) and concat_ws(' ', n.title, n.body) ~ $4
              and (to_char(n.created_at at time zone 'UTC', 'YYYY-MM-DD') = any($5)
                or array[to_char(n.created_at at time zone 'UTC', 'YYYY-MM'), to_char((n.created_at - interval '3 days') at time zone 'UTC', 'YYYY-MM')] && $6::text[])))
          and not exists (select 1 from characters own where own.owner_id = n.user_id and (own.id = any($1) or strpos(n.link, own.id) > 0))
          and not exists (
            select 1 from episodes e left join watch_parties w on w.episode_id = e.id
             where e.id = any($2) and ${theirDateSql("e", "n.user_id")} and (strpos(concat_ws(' ', n.link, n.body), e.id) > 0 or strpos(n.link, w.id) > 0))`,
      [ids, dateIds, NAMED_NOTICES, byName, days, months, [...ids, ...dateIds, ...places.rows.map((r) => r.id)]],
    ],
  ];

  await Promise.all(printed.map(([what, sql, values]) => db.query(sql, values).catch(soft(`off the show: ${what}`))));
  forgetLatestHouseScene();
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

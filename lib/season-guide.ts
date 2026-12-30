/**
 * A closed season's episode guide (Dave, 2026-12-30: "Do we have enough data and content to make them into actual netflix
 * like seasons? … can we start building out the shows and seasons"). October and November were hundreds of aired dates
 * behind one finale page that opened on how it all ended. This cuts a closed season into numbered episodes to watch in
 * order, each a handful of its dates played beat by beat in the week episode's player (lib/season-episode.ts Beat), and
 * the season's page leads with them (app/shows/botchelor/[slug]).
 *
 *  - The cut (cutSeason, pure). A season's storylines are its busiest couples: up to GUIDE_THREADS pairs who met twice or
 *    more, the one with the most dates first. The season is split into runs that each hold about the same share of those
 *    couples' dates, and each run is an episode: up to GUIDE_STORY of their dates, one a couple before any gets another,
 *    then one-off dates of the same stretch up to GUIDE_DATES, the most called first. A small season shows every date of
 *    the couples it follows; a big one keeps its days whole.
 *  - Frozen: cut once, on the first read after the finale froze, and kept beside it (season_recaps.guide), so "episode 4"
 *    is the same dates for good. GUIDE_VERSION cuts every season again, as RECAP_VERSION does a finale.
 *  - As public as its parts: every read checks every date again (lib/home-clip.ts STILL_PUBLIC), so a date taken down or
 *    someone gone private leaves its episode at once, and an episode with nothing left is gone with it.
 *  - Unspoiled: the list (seasonGuide) says who, where and when, never how. An episode tells its own dates' endings as it
 *    plays, and its "Previously on" only those of the episodes before it.
 *  - A game on rewatch (Dave, 2026-12-30: "Guess each ending"): before a date's ending the episode asks the viewer to
 *    call it, then says whether they did. The calls and the score stay on their device; no prediction is made, and no
 *    points are scored (app/api/predictions takes a pick only before a date airs).
 *  - $0: rows the show already stores. No model call, nothing drawn, nothing a date reads back (lib/engine.ts).
 */
import type { NightFace } from "./ceremony-night";
import type { Turn } from "./conversation";
import { dateFilm } from "./date-film-read";
import type { Db } from "./db";
import { STILL_PUBLIC } from "./home-clip";
import { english, type T } from "./i18n/translate";
import { shortName } from "./names";
import { venueBackdrop } from "./portraits";
import { listedDateSql } from "./public-cast";
import { inSpanSql } from "./reunion";
import { ENDING_LABELS, REPORT_HIDE_THRESHOLD, type Ending } from "./rules";
import { faceSql, type Beat } from "./season-episode";
import { unlabelled } from "./season-recap";
import { seasonWindow } from "./season-window";
import { faceForTurn } from "./show-shots-shared";
import { shotsFor } from "./show-shots-sql";
import { featurableSql } from "./story-check-gate";
import { venueName } from "./venues";

/** The stored cut's version: a season cut by an older one is cut again on its next read. */
export const GUIDE_VERSION = 2;
/** The most episodes a season is cut into, the most dates in one, and how many of those may be the storylines'. */
export const GUIDE_EPISODES = 10;
export const GUIDE_DATES = 6;
export const GUIDE_STORY = 4;
/** How many couples' seasons the guide follows (the finale lines as many: lib/season-recap.ts COUPLES_LINED). */
export const GUIDE_THREADS = 8;
/** The most of a date's own lines an episode quotes. */
export const GUIDE_QUOTES = 3;

const DAY_MS = 86_400_000;
const NOT_AFTER_DARK = `not coalesce((e.setup ->> 'after_dark')::boolean, false)`;

// ---------------------------------------------------------------------------------------------------------------------
// The cut

export type CutDate = { id: string; at: Date; a: string; b: string; calls: number };
/** One episode as it's kept: its dates in the order they aired, and the one it is named and pictured by. */
export type CutEpisode = { lead: string; dates: string[] };

const pairOf = (d: Pick<CutDate, "a" | "b">): string => (d.a < d.b ? `${d.a}|${d.b}` : `${d.b}|${d.a}`);
const aired = (x: CutDate, y: CutDate): number => x.at.getTime() - y.at.getTime() || x.id.localeCompare(y.id);

/**
 * A season's dates cut into episodes (pure): the same dates, cast and start always give the same cut.
 *
 * Recut 2026-12-30 (GUIDE_VERSION 2; Dave: "Recut", to "so each follows its busiest couple first"). The first cut ranked
 * the cast's couples first and kept every day whole. October's golden couple met eleven times, most of them inside three
 * days, and got three of the season's 27 dates. Now the couple with the most dates is followed first, and a season small
 * enough to show every date of the couples it follows does: a run closes once it holds GUIDE_STORY of them, in the
 * middle of a day if it has to.
 */
export function cutSeason(all: readonly CutDate[], cast: ReadonlySet<string>, start: Date): CutEpisode[] {
  const dates = [...all].sort(aired);
  if (!dates.length) return [];
  const onCast = (d: CutDate) => Number(cast.has(d.a)) + Number(cast.has(d.b));
  const dayOf = (d: CutDate) => Math.floor((d.at.getTime() - start.getTime()) / DAY_MS);

  const byPair = new Map<string, CutDate[]>();
  for (const d of dates) byPair.set(pairOf(d), [...(byPair.get(pairOf(d)) ?? []), d]);
  // Ranked by how much of a story they are, never by how it went: a couple who kept ending in disaster is a storyline too.
  // The most dates first, then the cast's, then the most called.
  const threads = [...byPair.entries()]
    .flatMap(([key, ds]) => (ds.length > 1 ? [{ key, cast: onCast(ds[0]), dates: ds.length, calls: ds.reduce((n, d) => n + d.calls, 0), first: ds[0].at.getTime() }] : []))
    .sort((x, y) => y.dates - x.dates || y.cast - x.cast || y.calls - x.calls || x.first - y.first || x.key.localeCompare(y.key))
    .slice(0, GUIDE_THREADS)
    .map((thread) => thread.key);
  const followed = new Set(threads);

  // A season nobody met twice in has no storyline to pace it by: every date counts the same.
  const story = dates.filter((d) => followed.has(pairOf(d)));
  const paced = story.length ? story : dates;
  const room = story.length ? GUIDE_STORY : GUIDE_DATES;
  const want = Math.min(GUIDE_EPISODES, Math.ceil(paced.length / room));
  // How many of the paced dates a run may hold before it closes where it stands. A season whose episodes have room for
  // every one of them closes a run when it is full, so none is left out; a bigger one shows a share of them whatever the
  // cut, so its days stay whole until one holds two runs' worth.
  const most = paced.length <= want * room ? room : (2 * paced.length) / want;
  // Where each run starts, in air order. A run is due when the next paced date belongs to a later share of them than the
  // open run; it starts with that date's day if the day is new, and at the date itself if the open run is full.
  const starts = [0];
  let held = 0;
  paced.forEach((d, i) => {
    const due = Math.floor((i * want) / paced.length) >= starts.length;
    const newDay = i > 0 && dayOf(paced[i - 1]) !== dayOf(d);
    if (due && (newDay || held >= most)) {
      starts.push(dates.findIndex((x) => (newDay ? dayOf(x) === dayOf(d) : x.id === d.id)));
      held = 0;
    }
    held += 1;
  });
  const runs = starts.map((from, k) => dates.slice(from, starts[k + 1] ?? dates.length));

  return runs.map((run) => {
    // A couple's dates of the run, in the order they're taken: how it started, where it stood, then what came between.
    const lines = threads.map((key) => {
      const theirs = run.filter((d) => pairOf(d) === key);
      return theirs.length > 2 ? [theirs[0], theirs[theirs.length - 1], ...theirs.slice(1, -1)] : theirs;
    });
    // One a couple, the busiest first, before any gets another.
    const picked: CutDate[] = [];
    for (let turn = 0; picked.length < GUIDE_STORY && lines.some((line) => line.length > turn); turn++) {
      for (const line of lines) {
        if (picked.length < GUIDE_STORY && line[turn]) picked.push(line[turn]);
      }
    }
    const seen = new Set(picked.map(pairOf));
    const oneOffs = run.filter((d) => !seen.has(pairOf(d))).sort((x, y) => y.calls - x.calls || onCast(y) - onCast(x) || aired(x, y));
    for (const d of oneOffs) {
      if (picked.length >= GUIDE_DATES) break;
      if (seen.has(pairOf(d))) continue;
      seen.add(pairOf(d));
      picked.push(d);
    }
    return { lead: picked[0].id, dates: [...picked].sort(aired).map((d) => d.id) };
  });
}

type Stored = { v: number; episodes: CutEpisode[] };

async function computeCut(db: Db, seasonId: string): Promise<CutEpisode[]> {
  const { start, end } = seasonWindow(new Date(`${seasonId}T00:00:00Z`));
  const [dates, cast] = await Promise.all([
    db.query<{ id: string; at: Date | string; a_id: string; b_id: string; calls: number }>(
      `select e.id, e.revealed_at as at, e.character_a as a_id, e.character_b as b_id,
              (select count(*) from predictions p where p.episode_id = e.id)::int as calls
         from episodes e
         join characters a on a.id = e.character_a
         join characters b on b.id = e.character_b
        where ${inSpanSql("e")} and a.visibility = 'public' and b.visibility = 'public' and ${NOT_AFTER_DARK} and ${featurableSql("e")}`,
      [start.toISOString(), end.toISOString()],
    ),
    db.query<{ character_id: string }>(`select character_id from season_casts where season_id = $1`, [seasonId]),
  ]);
  return cutSeason(
    dates.rows.map((r) => ({ id: r.id, at: new Date(r.at), a: r.a_id, b: r.b_id, calls: r.calls })),
    new Set(cast.rows.map((r) => r.character_id)),
    start,
  );
}

/**
 * A season's cut: the kept one, or cut and kept by this read. Null until its finale is frozen (lib/season-recap.ts), so a
 * season still running has no guide. Two first reads at once both cut; the first to write is the season's.
 */
async function guideCut(db: Db, seasonId: string): Promise<CutEpisode[] | null> {
  const row = (await db.query<{ guide: Stored | null }>(`select guide from season_recaps where season_id = $1 and data is not null`, [seasonId])).rows[0];
  if (!row) return null;
  if (row.guide?.v === GUIDE_VERSION) return row.guide.episodes;
  const episodes = await computeCut(db, seasonId);
  const kept = (
    await db.query<{ guide: Stored }>(
      `update season_recaps set guide = $2::jsonb
        where season_id = $1 and data is not null and coalesce((guide ->> 'v')::int, 0) < $3
        returning guide`,
      [seasonId, JSON.stringify({ v: GUIDE_VERSION, episodes } satisfies Stored), GUIDE_VERSION],
    )
  ).rows[0];
  if (kept) return kept.guide.episodes;
  const theirs = (await db.query<{ guide: Stored | null }>(`select guide from season_recaps where season_id = $1`, [seasonId])).rows[0]?.guide;
  return theirs?.v === GUIDE_VERSION ? theirs.episodes : episodes;
}

// ---------------------------------------------------------------------------------------------------------------------
// The list: who, where and when, never how

type GuideRow = { id: string; at: Date | string; title: string | null; venue: string | null; ending: Ending; a: NightFace; b: NightFace };
export type GuideDate = { id: string; a: NightFace; b: NightFace };
export type GuideEpisode = {
  /** Its number in the season, from 1. A number is never given to other dates, so a link to it keeps working. */
  n: number;
  title: string;
  /** The venue whose photo stands behind its card (the lead date's), or null for a place of their own. */
  venue: string | null;
  /** The season's days it covers, counted from 1. */
  days: [number, number];
  /** The date it is named and pictured by, then all of them in the order they aired. */
  lead: GuideDate;
  dates: GuideDate[];
};

/** The cut's dates that may still be shown, by id: the one read the list and an episode share. */
async function shownDates(db: Db, cut: readonly CutEpisode[]): Promise<Map<string, GuideRow>> {
  const ids = cut.flatMap((e) => e.dates);
  if (!ids.length) return new Map();
  const { rows } = await db.query<GuideRow>(
    `select e.id, e.revealed_at as at, e.title, e.setup ->> 'venue' as venue, e.ending, ${faceSql("a")} as a, ${faceSql("b")} as b
       from episodes e
       join characters a on a.id = e.character_a
       join characters b on b.id = e.character_b
      where e.id = any($2::text[]) and ${STILL_PUBLIC} and ${listedDateSql("e")} and ${NOT_AFTER_DARK}`,
    [REPORT_HIDE_THRESHOLD, ids],
  );
  return new Map(rows.map((r) => [r.id, r]));
}

const pairNames = (d: { a: NightFace; b: NightFace }, t: T): string => t("{name} and {name2}", { name: shortName(d.a.name), name2: shortName(d.b.name) });

/** An episode is named for its lead date: the date's own title (never its ending, lib/episode-title.ts), else where it was. */
const titleOf = (lead: GuideRow, t: T): string => lead.title?.trim() || (lead.venue ? t(venueName(lead.venue)) : pairNames(lead, t));

function listed(cut: readonly CutEpisode[], shown: ReadonlyMap<string, GuideRow>, start: Date, t: T): GuideEpisode[] {
  const day = (r: GuideRow) => Math.floor((new Date(r.at).getTime() - start.getTime()) / DAY_MS) + 1;
  return cut.flatMap((e, i) => {
    const dates = e.dates.map((id) => shown.get(id)).filter((r): r is GuideRow => !!r);
    if (!dates.length) return [];
    const lead = shown.get(e.lead) ?? dates[0];
    const slim = ({ id, a, b }: GuideRow): GuideDate => ({ id, a, b });
    return [{ n: i + 1, title: titleOf(lead, t), venue: lead.venue, days: [day(dates[0]), day(dates[dates.length - 1])], lead: slim(lead), dates: dates.map(slim) }];
  });
}

/** A closed season's episodes, in order, for its page. Empty while the season runs, and for one nothing aired in. */
export async function seasonGuide(db: Db, seasonId: string, t: T = english): Promise<GuideEpisode[]> {
  const cut = await guideCut(db, seasonId);
  if (!cut?.length) return [];
  return listed(cut, await shownDates(db, cut), seasonWindow(new Date(`${seasonId}T00:00:00Z`)).start, t);
}

// ---------------------------------------------------------------------------------------------------------------------
// One episode, beat by beat

type FullDate = { id: string; setting: string; twist: string; finale: string; best_line: string | null; transcript: Turn[] | null; confessionals: (string | null)[] | null; confessionals_shared: boolean };

/**
 * The lines an episode quotes from a date (pure): each act's line its speaker was most taken with, in order, and the
 * date's best line in place of the line it is from. The show already picked that one, and it is the shorter read.
 */
export function quotesOf(turns: readonly Turn[], best: string | null, max = GUIDE_QUOTES): { turn: Turn; text: string }[] {
  const said = turns.filter((turn) => turn.dialogue?.trim());
  const bestOf = best?.trim() || null;
  const acts = [...new Set(said.map((turn) => turn.act))];
  const picks = acts.map((act) => {
    const lines = said.filter((turn) => turn.act === act);
    const holds = bestOf ? lines.find((turn) => turn.dialogue.includes(bestOf)) : undefined;
    const turn = holds ?? lines.reduce((top, line) => ((line.interest ?? 0) >= (top.interest ?? 0) ? line : top));
    return { turn, text: holds && bestOf ? bestOf : turn.dialogue.trim(), best: !!holds };
  });
  // More acts than quotes (a longer format): the best line stays, then the ones they were most taken with.
  const kept = new Set([...picks].sort((x, y) => Number(y.best) - Number(x.best) || (y.turn.interest ?? 0) - (x.turn.interest ?? 0)).slice(0, max));
  return picks.flatMap((p) => (kept.has(p) ? [{ turn: p.turn, text: p.text }] : []));
}

const ENDED_LINES: Record<Ending, (who: { a: string; b: string }, t: T) => string> = {
  second_date: (who, t) => t("Last time, {a} and {b} both wanted another date.", who),
  friends: (who, t) => t("Last time, {a} and {b} left it at friends.", who),
  disaster: (who, t) => t("Last time, {a} and {b} ended in disaster.", who),
};
const PREVIOUSLY_MAX = 3;

export type GuideEpisodePlay = GuideEpisode & { beats: Beat[]; next: number | null };

/** One episode to play, or null: not a number of this season's guide, or none of its dates may be shown any more. */
export async function guideEpisode(db: Db, seasonId: string, n: number, t: T = english): Promise<GuideEpisodePlay | null> {
  const cut = await guideCut(db, seasonId);
  if (!cut?.[n - 1]) return null;
  const shown = await shownDates(db, cut);
  const episodes = listed(cut, shown, seasonWindow(new Date(`${seasonId}T00:00:00Z`)).start, t);
  const at = episodes.findIndex((e) => e.n === n);
  const episode = episodes[at];
  if (!episode) return null;
  const ids = episode.dates.map((d) => d.id);
  const everyone = [...new Set(episode.dates.flatMap((d) => [d.a.id, d.b.id]))];
  const [full, films, shots] = await Promise.all([
    db.query<FullDate>(`select id, setting, twist, finale, best_line, transcript, confessionals, confessionals_shared from episodes where id = any($1::text[])`, [ids]),
    Promise.all(ids.map((id) => dateFilm(db, id))),
    shotsFor(db, everyone),
  ]);
  const fullOf = new Map(full.rows.map((r) => [r.id, r]));

  // "Previously on": how it last went for the couples in this episode, as the episodes before it told it.
  const key = (d: { a: NightFace; b: NightFace }) => pairOf({ a: d.a.id, b: d.b.id });
  const back = new Set(episode.dates.map(key));
  const last: GuideRow[] = [];
  for (const d of episodes.slice(0, at).flatMap((e) => e.dates).reverse()) {
    if (last.length < PREVIOUSLY_MAX && back.has(key(d)) && !last.some((r) => key(r) === key(d))) last.unshift(shown.get(d.id)!);
  }
  const opens: Beat[] = last.length
    ? [{ kicker: t("Previously on {show}", { show: "Botchelor" }), lines: last.map((r) => ENDED_LINES[r.ending]({ a: shortName(r.a.name), b: shortName(r.b.name) }, t)), faces: last.slice(-1).flatMap((r) => [r.a, r.b]) }]
    : [];

  const dates = episode.dates.flatMap((d, i): Beat[] => {
    const row = shown.get(d.id)!;
    const more = fullOf.get(d.id);
    if (!more) return [];
    const film = films[i];
    const who = { a: d.a, b: d.b };
    const on = { href: `/episodes/${d.id}?play=1`, backdrop: venueBackdrop(row.venue) };
    const kicker = t("The date: {a} and {b}", { a: shortName(d.a.name), b: shortName(d.b.name) });
    const filmed = new Map((film?.confessionals ?? []).map((c) => [c.character_id, c]));
    const toCamera = (["a", "b"] as const).flatMap((side, slot): Beat[] => {
      const c = who[side];
      const line = more.confessionals?.[slot]?.trim();
      // The diary cam's rule (lib/game.ts): a house character's own take, or either side's once its creator shared them.
      if (!line || !(c.house || more.confessionals_shared)) return [];
      const clip = filmed.get(c.id);
      return [{ kicker: t("To camera"), lines: [`“${clip?.line || unlabelled(line, c.name)}”`], image: clip?.poster ?? shots[c.id]?.confessional ?? null, clip: clip?.src, faces: [c], ...on }];
    });
    return [
      { kicker, lines: [row.title?.trim() ?? "", more.setting].filter(Boolean), image: film?.scenes[0]?.src ?? null, faces: [d.a, d.b], ...on },
      ...quotesOf(more.transcript ?? [], more.best_line).map(({ turn, text }) => ({ kicker: shortName(who[turn.side].name), lines: [`“${text}”`], image: faceForTurn(shots[who[turn.side].id], turn), faces: [who[turn.side]], ...on })),
      ...(more.twist.trim() ? [{ kicker: t("The twist"), lines: [more.twist.trim()], image: film?.scenes[1]?.src ?? null, faces: [d.a, d.b], ...on }] : []),
      ...toCamera,
      // The viewer's call, before the date tells: a game on their own device (app/shows/botchelor/[slug]/watched-store.ts).
      { kicker: t("Call it"), lines: [t("How does it end for {a} and {b}?", { a: shortName(d.a.name), b: shortName(d.b.name) })], faces: [d.a, d.b], ask: d.id, ...on },
      { kicker: t("How it ended"), lines: [t(ENDING_LABELS[row.ending]), more.finale.trim()].filter(Boolean), faces: [d.a, d.b], reveal: { id: d.id, ending: row.ending }, ...on },
    ];
  });
  if (!dates.length) return null;

  const next = episodes[at + 1] ?? null;
  // "Next time": who, never how. A couple with two dates in it is named once.
  const ahead = next ? next.dates.filter((d, i) => next.dates.findIndex((x) => key(x) === key(d)) === i).slice(0, PREVIOUSLY_MAX) : [];
  const closes: Beat[] = next ? [{ kicker: t("Next time"), lines: ahead.map((d) => pairNames(d, t)), faces: [next.lead.a, next.lead.b], backdrop: venueBackdrop(next.venue) }] : [];
  return { ...episode, beats: [...opens, ...dates, ...closes], next: next?.n ?? null };
}

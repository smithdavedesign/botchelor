/**
 * The season's storylines: one per cast member of a lead season, for this week (2026-12-12, the Watch audit's follow-up;
 * Dave: "I want things to all tie together in the world, character growth, show").
 *
 * Every show surface used to work out "how is she doing" on its own (the Season tab, the house, the tea, the cast strip),
 * and they drifted apart. This is the one read they share: who is still in, how many roses she holds, how many dates she
 * has had with the lead this week, who her rival is, whether she is the one in danger on Sunday, the role she plays the
 * race with, and her messiest line to camera. Watch's lineup reads it (app/watch/CastLineup.tsx), the Heartsease tabloid
 * and the texts' town layer read it (lib/tabloid.ts, lib/town-talk.ts), and the season's canon is written from it at
 * each ceremony (lib/character-canon.ts).
 *
 *  - $0 and read-only: a handful of queries over what the show already stores (season_casts, ceremonies, episodes,
 *    the story state's tensions). No model call, nothing written.
 *  - The public record only: aired, public dates between the lead and a suitor, not hidden by reports, never After Dark;
 *    a confessional only where the episode page shows it (the house's own, or one its creator shared).
 *  - Never an ending. Nothing here says how a date ended: `in_danger` is the week's standing as the Sunday premiere
 *    already announces it ("the suitor in most danger", lib/sunday-premiere.ts), and a line to camera is checked for the
 *    words that would give one away. Whoever prints a storyline can't spoil a date with it.
 *  - Null on a classic month, or before the cast is picked.
 */
import { offShowSql } from "./brought";
import { faceIn, facesOf, houseOf, leadVerdicts, verdictsSince, type CeremonyFace, type Verdict } from "./ceremony";
import type { Db } from "./db";
import { shortName } from "./names";
import { REPORT_HIDE_THRESHOLD } from "./rules";
import { nextCeremonySunday } from "./season-format";
import { seasonFormatNow } from "./season-format-store";
import { SEASON_ROLES, type SeasonRole } from "./season-rivalry";
import { seasonIdOf } from "./season-window";
import { soft } from "./soft";
import { tensions, type Tension } from "./story-state";
import { mentions } from "./text";

export type Storyline = CeremonyFace & {
  character_id: string;
  /** Still in the race, or gone home (and in which week's ceremony). */
  state: "in" | "out";
  out_week: number | null;
  /** Roses held: the ceremonies she came through. */
  roses: number;
  /** Aired public dates with the lead since the last ceremony, and this season. */
  dates_this_week: number;
  dates_total: number;
  /** The suitor she is up against, by the story state's hottest rivalry over the lead; null without one. */
  rival_id: string | null;
  /** The week's weakest standing so far: the one going home on Sunday if nothing changes. One suitor at most. */
  in_danger: boolean;
  /** The role she plays the race with (lib/season-rivalry.ts SEASON_ROLES), when the season gives her one. */
  role: SeasonRole | null;
  /** Her messiest line to camera from a date with the lead this season, and the date it is from. */
  messiest_line: string | null;
  episode_id: string | null;
};

export type SeasonStorylines = {
  season_id: string;
  lead: CeremonyFace & { rose: string | null };
  /** The next ceremony's Sunday (YYYY-MM-DD), or null once the season has none left. */
  held_on: string | null;
  /**
   * Who got the final rose, once the finale has been held; null until then. The race is over from there: nobody is
   * "still in", and there is nothing left to vote on (the season's own page says how it ended, lib/ceremony.ts).
   */
  final_rose: string | null;
  /** Billing order (the season cast's slots). */
  cast: Storyline[];
};

/** Words that make a line to camera read as drama: what the "messiest" one is picked by. */
const MESSY = /\b(?:jealous|rival|liar|lied|lying|hate|furious|kiss(?:ed)?|mine|win|lose|losing|cry|cried|never|nobody|trust|afraid|frightened|scared|regret|wrong|mistake|pushed|pulled away|walked out|stormed|other (?:women|girls|suitors)|rose|home)\b/gi;

/** Words that would give a date's ending away: a line with one is never the messiest line. */
const GIVES_AWAY = /\b(?:second date|see (?:him|her|them) again|won'?t be seeing|not seeing (?:him|her|them)|disaster|just friends|as friends|friend[- ]?zone)\b/i;

/** How messy a line is (pure): its drama words, a little for a question or an exclamation. Zero for one that gives an ending away. */
export function messiness(line: string): number {
  if (GIVES_AWAY.test(line)) return 0;

  return 1 + (line.match(MESSY)?.length ?? 0) * 2 + (/[?!]/.test(line) ? 1 : 0);
}

export type StorylineInput = {
  suitors: readonly string[];
  /** Still in, as the stored cast has it. */
  inPlay: ReadonlySet<string>;
  /** The ceremonies held, oldest first: who stayed, who went. */
  ceremonies: readonly { week: number; remaining: readonly string[]; out: readonly string[] }[];
  /** The week's verdicts, worst first (lib/ceremony.ts leadVerdicts), over the suitors still in. */
  week: readonly Pick<Verdict, "suitor" | "dates" | "best">[];
  /** Dates with the lead this season, by suitor. */
  totals: ReadonlyMap<string, number>;
  /** The season's tensions (lib/story-state.ts), hottest first. */
  rivalries: readonly Pick<Tension, "kind" | "a" | "b" | "about" | "weight">[];
  lead: string;
  roles: Readonly<Record<string, SeasonRole>>;
  /** Lines to camera from dates with the lead, newest first. */
  lines: readonly { suitor: string; line: string; episode_id: string }[];
};

type StorylineCore = Omit<Storyline, keyof CeremonyFace>;

/** The storylines from what was read (pure): the same input always gives the same cast. */
export function buildStorylines(o: StorylineInput): StorylineCore[] {
  const dated = new Map(o.week.map((v) => [v.suitor, v.dates]));
  // In danger: the week's worst standing, once anyone has dated this week, unless a second date already earned her rose.
  const worst = o.week.find((v) => o.inPlay.has(v.suitor));
  const danger = worst && o.week.some((v) => v.dates > 0) && worst.best?.ending !== "second_date" && o.inPlay.size > 2 ? worst.suitor : null;

  return o.suitors.map((id) => {
    const isIn = o.inPlay.has(id);
    const left = o.ceremonies.find((c) => c.out.includes(id));
    // Her rival: the hottest rivalry over the lead she is in, with someone still in.
    const rivalry = isIn ? o.rivalries.find((t) => t.kind === "rivals" && t.about === o.lead && (t.a === id || t.b === id) && o.inPlay.has(t.a === id ? t.b : t.a)) : undefined;

    const best = o.lines
      .filter((l) => l.suitor === id)
      .map((l, i) => ({ ...l, score: messiness(l.line), i }))
      .filter((l) => l.score > 0)
      .sort((x, y) => y.score - x.score || x.i - y.i)[0];

    return {
      character_id: id,
      state: isIn ? ("in" as const) : ("out" as const),
      out_week: isIn ? null : (left?.week ?? null),
      roses: o.ceremonies.filter((c) => c.remaining.includes(id)).length,
      dates_this_week: isIn ? (dated.get(id) ?? 0) : 0,
      dates_total: o.totals.get(id) ?? 0,
      rival_id: rivalry ? (rivalry.a === id ? rivalry.b : rivalry.a) : null,
      in_danger: danger === id,
      role: o.roles[id] ?? null,
      messiest_line: best?.line ?? null,
      episode_id: best?.episode_id ?? null,
    };
  });
}

/** This season's storylines at `now`, or null when the season has no lead. */
export async function seasonStorylines(db: Db, now: Date = new Date()): Promise<SeasonStorylines | null> {
  const seasonId = seasonIdOf(now);
  const def = await seasonFormatNow(db, now);

  if (!def.lead) return null;
  const { lead, suitors: inPlay } = await houseOf(db, seasonId);

  if (!lead) return null;
  const heldOn = nextCeremonySunday(def, now);

  const [all, held, eps, rivalries, since] = await Promise.all([
    db.query<{ character_id: string; gone: string | null }>(
      `select s.character_id, case when ${offShowSql("c")} then c.name end as gone
         from season_casts s join characters c on c.id = s.character_id where s.season_id = $1 and s.source = 'suitor' order by s.slot`,
      [seasonId],
    ),
    db.query<{ week: number; remaining: string[] | null; eliminated_by_vote: string | null; eliminated_by_lead: string | null; finale: boolean; final_rose: string | null }>(
      `select week, remaining, eliminated_by_vote, eliminated_by_lead, finale, final_rose from ceremonies where season_id = $1 and held_at is not null order by held_on`,
      [seasonId],
    ),
    // The lead's aired public dates this season with anyone, newest first: the totals, and the lines to camera where the
    // episode page shows them (the house's own side, or a date whose creator shared them).
    db.query<{ id: string; suitor: string; line: string | null }>(
      `select e.id, case when e.character_a = $1 then e.character_b else e.character_a end as suitor,
              case when (case when e.character_a = $1 then cb.is_house else ca.is_house end) or e.confessionals_shared
                   then e.confessionals ->> (case when e.character_a = $1 then 1 else 0 end) end as line
         from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
        where $1 in (e.character_a, e.character_b) and e.status = 'ready' and e.visibility = 'public'
          and e.revealed_at >= $2::timestamptz and e.revealed_at <= $3::timestamptz
          and coalesce((e.setup ->> 'after_dark')::boolean, false) = false
          and (select count(*) from reports r where r.episode_id = e.id) < $4
        order by e.revealed_at desc, e.id`,
      [lead, `${seasonId}T00:00:00Z`, now.toISOString(), REPORT_HIDE_THRESHOLD],
    ),
    // SAFETY: an empty list is a list of tensions; the assertion only names the element type soft() can't infer.
    tensions(db, seasonId, { now }).catch(soft("storylines: the tensions", [] as Tension[])),
    heldOn ? verdictsSince(db, seasonId, heldOn, false, now) : Promise.resolve(null),
  ]);

  const suitors = all.rows.flatMap((r) => (r.gone ? [] : [r.character_id]));
  // Off the show since (lib/brought.ts): nobody else's line to camera is picked for naming them either.
  const gone = all.rows.flatMap((r) => (r.gone ? [shortName(r.gone)] : []));
  const week = since ? await leadVerdicts(db, lead, inPlay, since, now) : [];
  const totals = new Map<string, number>();

  for (const e of eps.rows) totals.set(e.suitor, (totals.get(e.suitor) ?? 0) + 1);

  const core = buildStorylines({
    suitors,
    inPlay: new Set(inPlay),
    ceremonies: held.rows.map((c) => ({ week: c.week, remaining: c.remaining ?? [], out: [c.eliminated_by_vote, c.eliminated_by_lead].filter((s): s is string => Boolean(s)) })),
    week,
    totals,
    rivalries,
    lead,
    roles: SEASON_ROLES[seasonId] ?? {},
    lines: eps.rows.flatMap((e) => {
      const line = e.line?.trim();

      return line && !gone.some((name) => mentions(line, name, "u")) ? [{ suitor: e.suitor, line, episode_id: e.id }] : [];
    }),
  });

  const { faces, roses } = await facesOf(db, [lead, ...suitors]);
  const face = faceIn(faces);

  return {
    season_id: seasonId,
    lead: { ...face(lead), rose: roses.get(lead) ?? null },
    held_on: heldOn,
    // Only a suitor who is still on the cast: one taken off the show since isn't named anywhere (lib/brought.ts).
    final_rose: held.rows.find((c) => c.finale && c.final_rose !== null && suitors.includes(c.final_rose))?.final_rose ?? null,
    cast: core.map((c) => ({ ...face(c.character_id), ...c })),
  };
}

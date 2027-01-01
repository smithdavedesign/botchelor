/**
 * A character's timeline (the Heartsease world PRD, phase 4, "Eras: each season named and filed, with a timeline page per
 * character that reads like a fandom wiki"; David, 2026-12-31, asked which piece to build next: "Both").
 *
 * The show already keeps two records of a character that no page put side by side: its credits (lib/profile/credits.ts:
 * every season it was in, and as what) and its canon (lib/character-canon.ts: what the rose ceremonies and the town did
 * to it, kept for good). This reads both into one list of eras, oldest first, for /characters/<id>/timeline.
 *
 *  - An era is a season the character was part of. A season with a lead takes the lead's name ("the Teo era").
 *  - `town` is what Heartsease has on record in that season: a title won at the Awards night, a secret that came out.
 *    Both are already public (the Awards night's own page, the character's Secrets tab), so the page prints them plainly.
 *  - `show` is what the rose ceremonies decided, and `honours` the season's roses and awards. The season's own page
 *    keeps those folded once it has ended ("Spoilers inside"), and David's rule is that "the show should remain
 *    unspoiled" (lib/show-spoilers.ts), so the page folds them for every era and never opens the fold by itself.
 *  - Never a date's ending: an era counts the dates that aired and says no more about them.
 *  - $0: rules over rows the show already wrote. No model call, nothing written.
 *
 * CHARACTER_TIMELINE=0 turns the page and its link off without a deploy of code.
 */
import { secretWords } from "./canon-ledger";
import { CANON_KINDS, characterCanonOn, type CanonKind } from "./character-canon";
import { publicDateSql } from "./date-number";
import type { Db } from "./db";
import { shortName } from "./names";
import { characterCredits, type CharacterCredit, type CreditRole } from "./profile/credits";
import { isMonthlySeason, seasonNumber, seasonRef } from "./season-ref";
import { seasonIdOf } from "./season-window";

type Env = Record<string, string | undefined>;

export const characterTimelineOn = (env: Env = process.env): boolean => env.CHARACTER_TIMELINE?.trim() !== "0";

export const timelinePath = (characterId: string): string => `/characters/${characterId}/timeline`;

/** The most canon rows one timeline reads: a suitor has a row a week, so years of seasons fit. */
export const TIMELINE_ROWS = 300;

/** What the rose ceremonies decide: the page keeps these folded. */
export const SHOW_KINDS: readonly CanonKind[] = ["rose", "date_rose", "saved", "sent_home", "final_rose", "runner_up"];

export type TimelineMoment = {
  at: string;
  kind: CanonKind;
  /** The record's own sentence, as the ledger keeps it (English): what the page prints when it has no words of its own. */
  line: string;
  /** A ceremony's week and its lead's first name, when the ceremony's row is still there. */
  week: number | null;
  lead: string | null;
  /** An Awards night's year and the title's id (lib/rules.ts RATING_CATEGORIES). */
  year: number | null;
  category: string | null;
  /** A secret that came out, in its own words. */
  secret: string | null;
};

export type TimelineEra = {
  season_id: string;
  number: number | null;
  label: string;
  path: string;
  format_title: string | null;
  /** Null when the record names a season the character has no part in (a title won in a month it didn't date). */
  role: CreditRole | null;
  /** Left the cast by their creator's choice. Never a suitor a ceremony sent home: that is in `show`, folded. */
  withdrawn: boolean;
  /** Dates that aired in the season. Never how they ended. */
  dates: number;
  when: "now" | "next" | "past";
  /** The season's lead, by first name, once the season has started: the era's name. */
  lead: string | null;
  town: TimelineMoment[];
  show: TimelineMoment[];
  /** The season's roses and awards that `show` doesn't already tell. Folded with it. */
  honours: { key: string; label: string }[];
};

export type CharacterTimeline = {
  /** When the character's first public date aired, or null before one has. */
  first_aired: string | null;
  /** Oldest first. */
  eras: TimelineEra[];
};

export type CanonIn = { season_id: string; at: string; kind: string; line: string; source: string; week: number | null; lead_name: string | null };
export type SeasonIn = { id: string; starts: number; lead_name: string | null };

const isKind = (k: string): k is CanonKind => (CANON_KINDS as readonly string[]).includes(k);

/** One ledger row as a moment (pure): the facts its source and its ceremony carry, beside the sentence itself. */
export function momentOf(r: CanonIn): TimelineMoment | null {
  if (!isKind(r.kind)) return null;
  const award = r.kind === "award" ? /^awards:(\d{4}):(.+)$/.exec(r.source) : null;
  return {
    at: r.at,
    kind: r.kind,
    line: r.line,
    week: SHOW_KINDS.includes(r.kind) && Number.isInteger(r.week) ? r.week : null,
    lead: SHOW_KINDS.includes(r.kind) && r.lead_name ? shortName(r.lead_name) : null,
    year: award ? Number(award[1]) : null,
    category: award ? award[2] : null,
    secret: r.kind === "secret_out" ? secretWords(r.line) : null,
  };
}

/**
 * The timeline from its parts (pure). `credits` come newest first, as lib/profile/credits.ts gives them; a credit that is
 * only an audition isn't a part in a season, so it starts no era.
 */
export function buildTimeline(credits: readonly CharacterCredit[], canon: readonly CanonIn[], seasons: readonly SeasonIn[], firstAired: string | null, now: Date = new Date()): CharacterTimeline {
  const season = new Map(seasons.map((s) => [s.id, s]));
  const eras = new Map<string, TimelineEra>();
  for (const c of credits) {
    if (c.role === "guest" && c.dates === 0) continue;
    eras.set(c.season_id, {
      season_id: c.season_id,
      number: c.number,
      label: c.label,
      path: c.path,
      format_title: c.format_title,
      role: c.role,
      // A suitor sent home at a rose ceremony is marked as off the cast too (lib/ceremony.ts), and saying so outside the
      // fold would give the ceremony away. Only someone whose part wasn't a ceremony's to end "left the cast" here.
      withdrawn: c.withdrawn && c.role !== "suitor",
      dates: c.dates,
      when: c.when,
      lead: null,
      town: [],
      show: [],
      honours: c.honours,
    });
  }
  const current = seasonIdOf(now);
  for (const r of [...canon].sort((a, b) => a.at.localeCompare(b.at) || a.kind.localeCompare(b.kind))) {
    const m = momentOf(r);
    if (!m) continue;
    let era = eras.get(r.season_id);
    if (!era) {
      // The record names a month the character has no credit in: one of the show's own months still gets its era.
      if (!isMonthlySeason(r.season_id) || !seasonNumber(r.season_id)) continue;
      const ref = seasonRef(r.season_id);
      era = { season_id: ref.id, number: ref.number, label: ref.label, path: ref.path, format_title: null, role: null, withdrawn: false, dates: 0, when: ref.id === current ? "now" : ref.id > current ? "next" : "past", lead: null, town: [], show: [], honours: [] };
      eras.set(ref.id, era);
    }
    (SHOW_KINDS.includes(m.kind) ? era.show : era.town).push(m);
  }
  const startOf = (e: TimelineEra): number => season.get(e.season_id)?.starts ?? (Date.parse(`${e.season_id}T00:00:00.000Z`) || 0);
  const out = [...eras.values()].sort((a, b) => startOf(a) - startOf(b) || a.season_id.localeCompare(b.season_id));
  for (const e of out) {
    // A coming season's lead may not be announced yet: its era is named once it is on.
    const lead = season.get(e.season_id)?.lead_name;
    e.lead = lead && e.when !== "next" ? shortName(lead) : null;
    // The final rose and the runner-up are badges too: said once, by the ceremony that gave them.
    const told = new Set(e.show.map((m) => m.kind as string));
    e.honours = e.honours.filter((h) => !told.has(h.key));
  }
  return { first_aired: firstAired, eras: out };
}

/**
 * A character's timeline for `viewerId`, or null with the switch off. A private character's comes back only to its
 * owner, as its credits do; the page decides who sees the character at all (lib/game.ts getPublicCharacter).
 */
export async function characterTimeline(db: Db, characterId: string, o: { viewerId?: string | null; now?: Date; env?: Env } = {}): Promise<CharacterTimeline | null> {
  const env = o.env ?? process.env;
  if (!characterTimelineOn(env)) return null;
  const now = o.now ?? new Date();
  const [credits, canon, first] = await Promise.all([
    characterCredits(db, [characterId], { viewerId: o.viewerId ?? null, now }).then((m) => m.get(characterId) ?? []),
    characterCanonOn(env)
      ? db
          .query<Omit<CanonIn, "at"> & { at: string | Date }>(
            `select k.season_id, k.at, k.kind, k.line, k.source, ce.week, l.name as lead_name
               from character_canon k
               join characters c on c.id = k.character_id and (c.visibility <> 'private' or c.owner_id = $2)
               left join ceremonies ce on ce.season_id = k.season_id and k.source = 'ceremony:' || ce.held_on
               left join characters l on l.id = ce.lead_id
              where k.character_id = $1 order by k.at desc limit $3`,
            [characterId, o.viewerId ?? "", TIMELINE_ROWS],
          )
          .then((r) => r.rows.map((x) => ({ ...x, at: new Date(x.at).toISOString() })))
      : Promise.resolve([] as CanonIn[]),
    db
      .query<{ at: string | Date | null }>(
        `select min(e.revealed_at) as at from episodes e
          where (e.character_a = $1 or e.character_b = $1) and ${publicDateSql("e")}
            and exists (select 1 from characters c where c.id = $1 and (c.visibility <> 'private' or c.owner_id = $2))`,
        [characterId, o.viewerId ?? ""],
      )
      .then((r) => (r.rows[0]?.at ? new Date(r.rows[0].at).toISOString() : null)),
  ]);
  const ids = [...new Set([...credits.map((c) => c.season_id), ...canon.map((c) => c.season_id)])];
  const seasons = ids.length
    ? (
        await db.query<{ id: string; starts_at: string | Date; lead_name: string | null }>(
          `select s.id, s.starts_at, c.name as lead_name
             from show_seasons s
             left join season_leads sl on sl.season_id = s.id
             left join characters c on c.id = sl.character_id
            where s.id = any($1::text[])`,
          [ids],
        )
      ).rows.map((s) => ({ id: s.id, starts: new Date(s.starts_at).getTime(), lead_name: s.lead_name }))
    : [];
  return buildTimeline(credits, canon, seasons, first, now);
}

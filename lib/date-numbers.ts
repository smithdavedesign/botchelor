/**
 * The public numbers behind /ai-dating-show and /ai-dating-show/numbers (2026-12-09, visibility in AI answers): how every
 * public, aired date ended, and what went with each ending. Sums only (lib/date-number.ts publicDateSql: aired, public,
 * not hidden, not a replay), so no date's ending is told and nothing unaired counts. One query, kept an hour.
 */
import { publicDateSql } from "./date-number";
import type { Db } from "./db";
import { sharedStale } from "./shared-cache";

export const DATING_SHOW_PATH = "/ai-dating-show";
export const DATE_NUMBERS_PATH = "/ai-dating-show/numbers";
/** Fewer aired dates than this and the pages show no shares: a share of a few dates tells how they ended. */
export const DATE_NUMBERS_FROM = 20;

export type EndingCounts = { n: number; second_date: number; friends: number; disaster: number };
export const COHORTS = ["all", "wants_both", "wants_neither", "dealbreaker", "no_dealbreaker", "again"] as const;
export type Cohort = (typeof COHORTS)[number];
export type DateNumbers = Record<Cohort, EndingCounts> & {
  /** Different characters in those dates. */
  characters: number;
  /** Disasters after which at least one of the two still wanted another date. */
  disasters_wanted: number;
};

/** A whole-number percent; 0 of 0 is 0. */
export const pct = (part: number, whole: number): number => (whole > 0 ? Math.round((part / whole) * 100) : 0);

/** The cohorts as SQL conditions over `d` below. */
const WHERE: Record<Cohort, string> = {
  all: "true",
  wants_both: "wants = 2",
  wants_neither: "wants = 0",
  dealbreaker: "deal > 0",
  no_dealbreaker: "deal = 0",
  again: "again",
};

export async function readDateNumbers(db: Db): Promise<DateNumbers> {
  const counts = COHORTS.map(
    (c) => `json_build_object('n', count(*) filter (where ${WHERE[c]}),
      ${(["second_date", "friends", "disaster"] as const).map((e) => `'${e}', count(*) filter (where (${WHERE[c]}) and ending = '${e}')`).join(", ")}) as ${c}`,
  ).join(",\n");
  const { rows } = await db.query<Record<Cohort, EndingCounts> & { characters: number; disasters_wanted: number }>(
    `with d as materialized (
       select e.ending, e.character_a, e.character_b, e.followup_of is not null as again,
              (select count(*) from jsonb_array_elements(s.sides) x where x->>'want_met' is not null) as wants,
              (select count(*) from jsonb_array_elements(s.sides) x where x->>'dealbreaker_hit' is not null or x->>'crossed' = 'true') as deal,
              (select count(*) from jsonb_array_elements(s.sides) x where x->>'wants_another' = 'true') as another
         from episodes e
         cross join lateral (select case when jsonb_typeof(e.sides) = 'array' then e.sides else '[]'::jsonb end as sides) s
        where ${publicDateSql("e")})
     select ${counts},
            (count(*) filter (where ending = 'disaster' and another > 0))::int as disasters_wanted,
            (select count(*)::int from (select character_a from d union select character_b from d) c) as characters
       from d`,
  );
  return rows[0];
}

/** The numbers, at most an hour old; null while too few dates have aired to say anything. */
export async function dateNumbers(db: Db): Promise<DateNumbers | null> {
  const numbers = await sharedStale("date-numbers", () => readDateNumbers(db), 3_600_000);
  return numbers.all.n >= DATE_NUMBERS_FROM ? numbers : null;
}

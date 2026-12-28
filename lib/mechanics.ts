/**
 * The $0 spectator mechanics built on the engine (PRD "Further ideas"): guess the dealbreaker, the
 * matchmakers, and the surprise score (know your own AI). They use data the app already collects and
 * need no model call. Their points are free and, like all points here, cannot be bought or transferred.
 */
import { sheetPgIssue } from "./safety";

/** A dealbreaker the quiz may show: it fits the PG show, and isn't hate or a bare group of people (lib/safety.ts). */
const quizzable = (d: string): boolean => sheetPgIssue(d, "dealbreaker") === null;
import { notPersonaSql } from "./step-in-shared";
import { portraitPathSql } from "./assets";
import { filmedSql, knownToSql, offShowSql } from "./brought";
import { mayOpenDateSql } from "./date-access";
import type { Db } from "./db";
import { seedFrom } from "./engine";
import { listedCharacterSql } from "./public-cast";
import { DELETED_OWNER, POINTS_PER_DEALBREAKER_PICK, POINTS_PER_MATCHMAKER, type Ending } from "./rules";
import { seasonCastIds } from "./season-cast";
import { shownStage } from "./relationship-stages";
import { healRelationships, STAGE_LABELS, type Stage } from "./relationships";

/**
 * SQL (boolean): a matchmaker proposal `mp` has paid off if a date between its pair ended in a revealed
 * second date after the proposal was made. The proposer is filtered by the caller's own WHERE clause.
 * Used both for scoring (lib/game.ts getPoints) and for listing a proposer's results.
 */
export function matchmakerHitSql(): string {
  return `exists (
    select 1 from episodes e2
     where e2.ending = 'second_date' and e2.revealed_at is not null and e2.created_at > mp.created_at
       and ((e2.character_a = mp.character_a and e2.character_b = mp.character_b)
         or (e2.character_a = mp.character_b and e2.character_b = mp.character_a)))`;
}

export type DealbreakerQuiz = {
  /** The four options (character_a's real dealbreaker plus three decoys), in a seeded, stable order. */
  options: string[];
  my_pick: string | null;
  revealed: boolean;
  /** The real dealbreaker, only once the finale has aired (or to a creator). */
  answer?: string;
  correct?: boolean;
  /** With the answer: it's the one the date was played with, not one its owner has written since. */
  as_played?: boolean;
};

/**
 * #2780 (the 2026-12-08-1923 run: "the real one named the character's trade, the others were short generic ones"): the
 * decoys are the ones closest to the real dealbreaker in length, from a wider seeded pool, so the real one doesn't stand
 * out by its size. Word count first, then characters; the pool's seeded order breaks ties, so it stays deterministic.
 * Dates booked before DECOYS_LOOK_ALIKE_FROM keep their old options, so a guess already made never loses its option.
 */
const DECOYS_LOOK_ALIKE_FROM = new Date("2026-12-09T00:00:00Z");
const DECOY_POOL = 40;
export function closestInLength(real: string, pool: readonly string[]): string[] {
  const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;
  const [w, n] = [words(real), real.trim().length];
  return pool
    .map((d, i) => ({ d, i, dw: Math.abs(words(d) - w), dn: Math.abs(d.trim().length - n) }))
    .sort((x, y) => x.dw - y.dw || x.dn - y.dn || x.i - y.i)
    .map((x) => x.d);
}

/**
 * The four dealbreaker options for an episode: character_a's real one plus three distinct decoys drawn
 * from the rest of the cast, ordered by a per-episode seed so the real one isn't always in one place.
 * Fully deterministic, so the options never shuffle between page loads. Null for a private date that isn't the viewer's,
 * as for one that never was.
 */
export async function getDealbreakerQuiz(
  db: Db,
  episodeId: string,
  viewerId: string | null,
): Promise<DealbreakerQuiz | null> {
  const { rows } = await db.query<{ seed: string | null; real: string | null; played: string | null; revealed: boolean; is_creator: boolean; created_at: Date | string }>(
    `select e.seed::text as seed, ${filmedSql("a", "dealbreaker", "$2::text")} as real, coalesce(e.setup #>> '{sheet_a,dealbreaker}', a.dealbreaker) as played,
            e.revealed_at is not null as revealed, e.created_at,
            coalesce($2::text in (a.owner_id, b.owner_id), false) as is_creator
       from episodes e
       join characters a on a.id = e.character_a
       join characters b on b.id = e.character_b
      where e.id = $1 and ${mayOpenDateSql("e", "$2::text")}`,
    [episodeId, viewerId],
  );
  if (!rows[0]) return null;
  const { real } = rows[0];

  // One that doesn't fit the PG show (saved before the sheet check, lib/pg-public.ts) isn't quizzed on, nor one left blank.
  if (!real || !quizzable(real)) return null;

  const seed = Number(rows[0].seed ?? seedFrom(episodeId));
  const lookAlike = new Date(rows[0].created_at).getTime() >= DECOYS_LOOK_ALIKE_FROM.getTime();
  const pool = (
    await db.query<{ d: string }>(
      // #258: never one of the guesser's own characters' dealbreakers: they'd know it's a decoy.
      // 2026-11-28: and only from the house cast or a public character, never a private sheet's words on someone else's date.
      `select d from (select distinct dealbreaker as d from characters
                       where dealbreaker <> $1 and ($3::text is null or owner_id is distinct from $3) and (is_house or visibility = 'public')) s
        order by md5(d || $2) limit $4`,
      [real, String(seed), viewerId ?? null, lookAlike ? DECOY_POOL : 12],
    )
  ).rows
    .map((r) => r.d)
    // Nor is one offered as a decoy: any character's dealbreaker can be one, on anyone's date.
    .filter((d) => quizzable(d));
  const decoys = (lookAlike ? closestInLength(real, pool) : pool).slice(0, 3);
  // Stable, seed-dependent order independent of how the rows arrived.
  const options = [real, ...decoys].sort((x, y) => seedFrom(x, seed) - seedFrom(y, seed));
  const mine = viewerId
    ? (await db.query<{ pick: string }>("select pick from dealbreaker_guesses where episode_id = $1 and user_id = $2", [episodeId, viewerId])).rows[0]
    : undefined;
  const open = rows[0].revealed || rows[0].is_creator;
  const quiz: DealbreakerQuiz = { options, my_pick: mine?.pick ?? null, revealed: rows[0].revealed };
  if (open) {
    quiz.answer = real;
    quiz.as_played = rows[0].played === real;
    if (mine) quiz.correct = mine.pick === real;
  }
  return quiz;
}

/** The surprise reveal (PRD "know your own AI"): the owner's guess at their own AI's ending vs. what it did. */
export type Surprise = { self_pick: Ending; actual: Ending; surprised: boolean };

export async function getSurprise(db: Db, episodeId: string, viewerId: string | null): Promise<Surprise | null> {
  if (!viewerId) return null;
  const { rows } = await db.query<{ self_pick: Ending | null; actual: Ending }>(
    `select e.self_pick, e.ending as actual
       from episodes e
      where e.id = $1 and e.creator_id = $2`,
    [episodeId, viewerId],
  );
  const row = rows[0];
  if (!row || !row.self_pick) return null;
  return { self_pick: row.self_pick, actual: row.actual, surprised: row.self_pick !== row.actual };
}

/** How often this owner's AI surprised them: the share of their self-predictions that were wrong. */
export async function getSurpriseScore(db: Db, userId: string): Promise<{ dates: number; surprises: number }> {
  const { rows } = await db.query<{ dates: number; surprises: number }>(
    `select count(*)::int as dates,
            (count(*) filter (where self_pick <> ending))::int as surprises
       from episodes where creator_id = $1 and self_pick is not null`,
    [userId],
  );
  return rows[0] ?? { dates: 0, surprises: 0 };
}

export type MatchmakerProposal = {
  id: string;
  character_a: { id: string; name: string };
  character_b: { id: string; name: string };
  paid_off: boolean;
  created_at: string;
};

export async function listMyProposals(db: Db, userId: string): Promise<MatchmakerProposal[]> {
  const { rows } = await db.query<{
    id: string;
    a_id: string;
    a_name: string;
    b_id: string;
    b_name: string;
    paid_off: boolean;
    created_at: Date;
  }>(
    `select mp.id, a.id as a_id, a.name as a_name, b.id as b_id, b.name as b_name, mp.created_at,
            ${matchmakerHitSql()} as paid_off
       from matchmaker_proposals mp
       join characters a on a.id = mp.character_a
       join characters b on b.id = mp.character_b
      where mp.proposer_id = $1 and ${knownToSql("a", "$1::text")} and ${knownToSql("b", "$1::text")}
      order by mp.created_at desc`,
    [userId],
  );
  return rows.map((r) => ({
    id: r.id,
    character_a: { id: r.a_id, name: r.a_name },
    character_b: { id: r.b_id, name: r.b_name },
    paid_off: r.paid_off,
    created_at: new Date(r.created_at).toISOString(),
  }));
}

export type CastMember = {
  id: string;
  name: string;
  traits: string[];
  house: boolean;
  hue: number | null;
  /** Their approved generated (BYOK) portrait's path, or null. */
  portrait: string | null;
  /** Made by an AI agent over MCP (badged as such). */
  agent: boolean;
  /** What they are (lib/kinds.ts extras.kind) and an "other"'s own label; null when unsaid. */
  kind?: string | null;
  kind_label?: string | null;
};

/**
 * The cast a spectator can matchmake from: the characters people and agents made, newest first, then this
 * season's handful of house characters (lib/season-cast.ts). Off-season and premium house characters sit out.
 */
/**
 * The cast: original characters, newest first, then this season's house characters (the /cast page leads with the
 * living cast). `houseFirst` flips that for agents (#189: sorted last, the house cast fell off the end of list_cast
 * once 40 original characters existed, and they're the partners anyone can always book). `kind` narrows it to the
 * house cast, agents' characters or people's.
 */
export async function listCast(
  db: Db,
  limit = 40,
  kind: "all" | "house" | "agent" | "human" = "all",
  houseFirst = false,
): Promise<CastMember[]> {
  const { rows } = await db.query<CastMember>(
    `select c.id, c.name, c.traits, c.is_house as house, c.avatar_hue as hue, ${portraitPathSql("c")} as portrait,
            c.created_via = 'mcp' as agent, c.extras->>'kind' as kind, c.extras->>'kind_label' as kind_label
       from characters c
      where ((not c.is_house and c.owner_id <> $3 and ${notPersonaSql("c")} and not ${offShowSql("c")}) or (c.premium_sku is null and c.id = any($2)))
        and ($4 = 'all' or ($4 = 'house' and c.is_house) or ($4 = 'agent' and not c.is_house and c.created_via = 'mcp')
             or ($4 = 'human' and not c.is_house and c.created_via <> 'mcp'))
      order by case when $5 then not c.is_house else c.is_house end, c.created_at desc, c.id
      limit $1`,
    [limit, seasonCastIds(), DELETED_OWNER, kind, houseFirst],
  );
  return rows;
}

export type RelationshipEdge = {
  a_id: string;
  b_id: string;
  a: string;
  b: string;
  dates: number;
  second_dates: number;
  last_ending: Ending | null;
  /** A progression label, the companion apps' "stage" done our way (strangers → sparks → an item). */
  stage: string;
};

/** A relationship's progression stage from its history. Pure, so it is unit-tested. */
export function relationshipStage(dates: number, secondDates: number, lastEnding: Ending | null): string {
  if (dates === 0) return "strangers";
  if (secondDates >= 2) return "an item";
  if (secondDates === 1 || lastEnding === "second_date") return "sparks";
  if (lastEnding === "friends") return "just friends";
  if (lastEnding === "disaster") return "it's complicated";
  return "acquaintances";
}

/**
 * The relationship graph (PRD "the relationship graph"): one edge per pair whose dates have aired publicly, by name,
 * from the graph's public layer (lib/relationships.ts) — never a private date, never an ending before it airs, never a
 * deleted account's character or one that's off the show (any other private one is named, by name only, as everywhere else).
 */
export async function listRelationshipEdges(db: Db, limit = 40): Promise<RelationshipEdge[]> {
  await healRelationships(db);
  const { rows } = await db.query<Omit<RelationshipEdge, "stage"> & { public_stage: Stage | null; public_shown_stage: Stage | null }>(
    `select r.character_a as a_id, r.character_b as b_id, ca.name as a, cb.name as b, r.public_dates as dates,
            r.public_second_dates as second_dates, r.public_last_ending as last_ending, r.public_stage, r.public_shown_stage
       from relationships r
       join characters ca on ca.id = r.character_a
       join characters cb on cb.id = r.character_b
      where r.public_dates > 0 and ${listedCharacterSql("ca")} and ${listedCharacterSql("cb")}
      order by r.public_last_at desc nulls last limit $1`,
    [limit],
  );
  // The stage as it is shown (lib/relationship-stages.ts): the fuller reading, or the base one with the switch off.
  return rows.map(({ public_stage, public_shown_stage, ...r }) => {
    const stage = shownStage(public_stage, public_shown_stage, process.env, r.dates);
    return { ...r, stage: stage ? STAGE_LABELS[stage] : relationshipStage(r.dates, r.second_dates, r.last_ending) };
  });
}

export { POINTS_PER_DEALBREAKER_PICK, POINTS_PER_MATCHMAKER };

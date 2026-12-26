/**
 * The /meet front-door test's readout (docs/PRDs/walkable-heartsease.md, "How we'll know"), for the Engagement tab on
 * /admin/analytics (app/admin/analytics/FrontDoorTest.tsx, through app/api/admin/front-door/route.ts). Per door, for a
 * range of UTC days:
 *
 * - Arrivals, before any consent (landing_counts, written by lib/meet-door.ts): visits dealt the door just now and
 *   visits back with it, by channel and person, and those kept out of the test or sent past a closed town. The dealt
 *   split is held to half and half (an exact binomial test): a lopsided one means something deals or counts unevenly.
 * - What the browsers that allowed analytics did (web_events), as the counting run of 2026-12-19 read them: each
 *   browser's first visit tagged meet-town or meet-text in the range, new to the site or not, our own left out unless
 *   asked for and glances (link-preview fetchers) left out as everywhere on the tab. Of the new ones: a first message,
 *   five or more (companion_messages, by the ids the browser was seen with), an email given (an account made since),
 *   back on a later day within 7 days (only once those 7 days are over), and the plan offer seen (town_plan_offer and
 *   companion_plan_offer, which both doors log when the plan is first offered in a conversation).
 */
import { addDays } from "./chart";
import type { Db } from "./db";
import { OURS_FILTER, SEEN_FILTER } from "./engagement";
import { MEET_ARRIVAL_PATTERN } from "./landing-counts";
import { loadOurIds } from "./our-traffic";

export type FrontDoorQuery = { from: string; to: string; includeOurs: boolean };

export type Door = "town" | "text";

/** One door's numbers for the range. */
export type DoorNumbers = {
  door: Door;
  /** Visits dealt this door just now, and visits back with it (before consent, numbers only). */
  dealt: number;
  again: number;
  /** Browsers that allowed analytics whose first visit through this door was in the range; of those, new to the site. */
  visitors: number;
  new_visitors: number;
  /** Of the new visitors: */
  first_message: number;
  five_messages: number;
  email: number;
  /** Those whose first 7 days are over, and of those, back on a later UTC day within them. */
  back_window: number;
  back_7d: number;
  plan_offer: number;
};

/** One kind of arrival on one channel (landing_counts): the door or why there was none, dealt or back, and whose. */
export type FrontDoorArrival = { source: string; door: Door | "out" | "off"; state: "new" | "again" | null; who: string | null; n: number };

export type FrontDoor = {
  from: string;
  to: string;
  /** The town door, then the plain one. */
  doors: [DoorNumbers, DoorNumbers];
  /** Visits kept out of the test (nobody to find or text, or a failed read), and visits while the town was closed. */
  out: number;
  off: number;
  /** The exact two-sided binomial test of the dealt split against half and half; null with nobody dealt. */
  split_p: number | null;
  arrivals: FrontDoorArrival[];
};

/**
 * The exact two-sided binomial test of a split of a + b against half and half (pure): the chance of a split at least as
 * lopsided if each visit were a coin toss. Summed in log space, so a big count doesn't overflow. Null for 0 + 0.
 */
export function evenSplitP(a: number, b: number): number | null {
  const n = a + b;

  if (!Number.isFinite(n) || n <= 0) return null;
  const k = Math.min(a, b);
  let logP = -n * Math.LN2; // P(X = 0)
  let tail = 0;

  for (let i = 0; i <= k; i++) {
    tail += Math.exp(logP);
    logP += Math.log(n - i) - Math.log(i + 1); // P(X = i + 1) from P(X = i)
  }

  return Math.min(1, 2 * tail);
}

/** An arrival row's page, read back (pure): "/meet/town/new/teo" → town, new, teo. Null for anything else. */
export function arrivalOf(source: string, path: string, n: number): FrontDoorArrival | null {
  const m = /^\/meet\/(?:(town|text)\/(new|again)|(out|off))(?:\/([a-z0-9-]{1,40}))?$/.exec(path);

  if (!m) return null;

  return { source, door: (m[1] ?? m[3]) as FrontDoorArrival["door"], state: (m[2] as FrontDoorArrival["state"]) ?? null, who: m[4] ?? null, n };
}

type CohortRow = Omit<DoorNumbers, "dealt" | "again">;

/** The browsers that allowed analytics, per door: $1 the range's start, $2 its end, $3 our own ids, $4 now. */
const COHORT_SQL = `with meet as (
    select visitor, min(at) as first_at, (array_agg(utm_content order by at, id))[1] as tag
      from web_events
     where utm_content in ('meet-town', 'meet-text') and at < $2 and ${OURS_FILTER} and ${SEEN_FILTER}
     group by visitor
  ), cohort as (
    select m.visitor, m.first_at, case m.tag when 'meet-town' then 'town' else 'text' end as door,
           not exists (select 1 from web_events w where w.visitor = m.visitor and w.at < m.first_at) as is_new
      from meet m
     where m.first_at >= $1
  ), ids as (
    select distinct w.visitor, w.user_id from web_events w join cohort c on c.visitor = w.visitor where w.user_id is not null
  ), sent as (
    select c.visitor, count(distinct m.id)::int as n
      from cohort c
      join ids i on i.visitor = c.visitor
      join companion_threads t on t.user_id = i.user_id
      join companion_messages m on m.thread_id = t.id and m.role = 'user' and m.created_at >= c.first_at - interval '1 minute'
     group by c.visitor
  )
  select c.door,
         count(*)::int as visitors,
         count(*) filter (where c.is_new)::int as new_visitors,
         count(*) filter (where c.is_new and coalesce(s.n, 0) >= 1)::int as first_message,
         count(*) filter (where c.is_new and coalesce(s.n, 0) >= 5)::int as five_messages,
         count(*) filter (where c.is_new and exists (
           select 1 from ids i join accounts a on a.user_id = i.user_id
            where i.visitor = c.visitor and a.email is not null and a.created_at >= c.first_at - interval '1 minute'))::int as email,
         count(*) filter (where c.is_new and c.first_at <= $4::timestamptz - interval '7 days')::int as back_window,
         count(*) filter (where c.is_new and c.first_at <= $4::timestamptz - interval '7 days' and exists (
           select 1 from web_events w where w.visitor = c.visitor and w.at < c.first_at + interval '7 days'
              and (w.at at time zone 'UTC')::date > (c.first_at at time zone 'UTC')::date))::int as back_7d,
         count(*) filter (where c.is_new and exists (
           select 1 from web_events w where w.visitor = c.visitor and w.at >= c.first_at
              and w.event in ('town_plan_offer', 'companion_plan_offer')))::int as plan_offer
    from cohort c left join sent s on s.visitor = c.visitor
   group by c.door`;

const NONE: CohortRow = { door: "town", visitors: 0, new_visitors: 0, first_message: 0, five_messages: 0, email: 0, back_window: 0, back_7d: 0, plan_offer: 0 };

export async function loadFrontDoor(db: Db, q: FrontDoorQuery, now = new Date()): Promise<FrontDoor> {
  const ours = q.includeOurs ? [] : await loadOurIds(db);
  const start = `${q.from}T00:00:00.000Z`;
  const end = `${addDays(q.to, 1)}T00:00:00.000Z`;
  const cohort = (await db.query<CohortRow>(COHORT_SQL, [start, end, ours, now.toISOString()])).rows;

  const counted = (
    await db.query<{ source: string; path: string; n: number }>(
      `select source, path, sum(n)::int as n from landing_counts where day >= $1 and day <= $2 and path ~ $3 group by source, path`,
      [q.from, q.to, MEET_ARRIVAL_PATTERN],
    )
  ).rows;

  const arrivals = counted
    .flatMap((r) => arrivalOf(r.source, r.path, Number(r.n)) ?? [])
    .sort((a, b) => b.n - a.n || a.source.localeCompare(b.source) || a.door.localeCompare(b.door) || (a.who ?? "").localeCompare(b.who ?? ""));

  const sum = (keep: (a: FrontDoorArrival) => boolean) => arrivals.filter(keep).reduce((s, a) => s + a.n, 0);

  const doorOf = (door: Door): DoorNumbers => {
    const r = cohort.find((c) => c.door === door) ?? NONE;

    return {
      door,
      dealt: sum((a) => a.door === door && a.state === "new"),
      again: sum((a) => a.door === door && a.state === "again"),
      visitors: Number(r.visitors),
      new_visitors: Number(r.new_visitors),
      first_message: Number(r.first_message),
      five_messages: Number(r.five_messages),
      email: Number(r.email),
      back_window: Number(r.back_window),
      back_7d: Number(r.back_7d),
      plan_offer: Number(r.plan_offer),
    };
  };

  const doors: [DoorNumbers, DoorNumbers] = [doorOf("town"), doorOf("text")];

  return {
    from: q.from,
    to: q.to,
    doors,
    out: sum((a) => a.door === "out"),
    off: sum((a) => a.door === "off"),
    split_p: evenSplitP(doors[0].dealt, doors[1].dealt),
    arrivals,
  };
}

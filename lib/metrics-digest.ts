import type { Db } from "./db";
import { escapeDiscord, type DiscordMessage } from "./discord";
import { loadEngagement, OURS_FILTER, SEEN_FILTER, type Engagement } from "./engagement";
import { MEET_ARRIVAL_PATTERN } from "./landing-counts";
import { loadOurIds } from "./our-traffic";
import { companionFreePerDay } from "./companion-plan";
import { planPriceCents } from "./paid-plans";
import { companionGuestReplies } from "./companion-shared";
import { soft } from "./soft";

/**
 * The morning numbers (2026-11-27 product audit, David: "do 3"). Once a day the daily job's upkeep part sends the last UTC
 * day's numbers to where the owner reads them, so nobody needs the Mac or /admin/analytics to know whether the show is
 * moving: visitors, new visitors and how many came back, the funnel's steps that matter (made a character, started a
 * date, watched one end, clicked Buy), real money in (paid orders and new plans, our own accounts left out), and the top
 * sources.
 *
 * Where it goes: the house's private Discord channel when REPORT_ALERT_WEBHOOK is set (the one webhook every house alert
 * uses, lib/content-reports.ts), and always an email to the people the content reports go to (reportRecipients).
 * METRICS_DIGEST=0 turns it off. One a UTC day: the day is claimed in metrics_digests before anything is sent, and the
 * claim is let go when neither went out, so the next pass tries again.
 *
 * Hardened 2026-12-08: as everyday mail the show's daily email cap (lib/email.ts EMAIL_DAILY_CAP) could take its
 * room, so it has the alerts' reserve (ALERT_EMAIL_KINDS); a send that doesn't go out marks the step failed (so
 * /api/health?jobs=1 names it); the hourly job tries again from 17:00 UTC (digestPending); and a claim left by a run that
 * died mid-send is taken back after 15 minutes. The subject never changes, so `subject:"Botchelor numbers"` in Gmail
 * is the series, for the owner and for Claude reading his mail from the cloud, as long as the emails are kept.
 *
 * Counts only: no visitor id, path with a name in it, or email ever goes into the message.
 */

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

export const METRICS_DIGEST_EMAIL = "metrics_digest";

export type MoneyDay = { orders: number; order_cents: number; by_kind: Record<string, number>; new_plans: number; checkouts: number };

export type Digest = {
  day: string;
  visitors: number;
  previous_visitors: number;
  new_visitors: number;
  returned: number;
  /**
   * What `visitors` leaves out (lib/engagement.ts SEEN_FILTER): browsers that loaded a page and never said it was shown
   * or left, and glances. In the message, so a quiet day reads beside how many loads were not counted as people.
   */
  left_out: { unseen: number; glances: number };
  /** Landings from another site or a tagged link, counted before any consent choice (landing_counts: bots out, our own in). */
  landings: number;
  created: number;
  /** Characters brought here to text with (from another app, or off the free tools' page): never in `created`. */
  brought: number;
  started: number;
  watched: number;
  signups: number;
  buy_clicks: number;
  money: MoneyDay;
  sources: { source: string; visitors: number; created: number }[];
  top_pages: { path: string; visitors: number }[];
  health: Health;
  business: Business;
};

/**
 * Where the money is made or lost (2026-12-09, Dave: "Do all four and the mcp work"), beside Health:
 * - paywall: people who used up their free Companion replies that day (accounts at the daily cap, guests at their last
 *   reply), visitors who had a plan offer on screen (section_seen on the plan bands and the pricing card), checkouts
 *   opened, and plans started (trials and paid);
 * - cancels: plans cancelled that day, split into trials cancelled before their first charge and paid plans, and plans
 *   that ended;
 * - cost: the fixed bills (money_entries, monthly ones over the month's days, yearly over 365) and the metered API spend
 *   the daily balance readings saw (spend_snapshots: used_total's rise, else a prepaid balance's drop; Gemini has no
 *   reading), against money in: paid orders plus the plan charges that day (first payments and renewals, at the price);
 * - sources: the last 7 days' sign-ups and plan starts (trial or paid) by the source of each one's first visit;
 * - agents: outside agents' MCP calls that day: agents, new agents (first call ever), calls and the share that failed.
 */
export type Business = {
  paywall: { limit_hit: number; guests: number; offer_seen: number; checkouts: number; started: number };
  cancels: { trial: number; paid: number; ended: number };
  cost: { fixed_usd: number; metered_usd: number; providers: string[]; plan_charges: number; plan_usd: number };
  sources: { signups: { source: string; n: number }[]; plans: { source: string; n: number }[] };
  agents: { agents: number; new_agents: number; calls: number; failed: number };
};

/** A share: how many of how many. The rate is left to the message, which says "too few" under MIN_COHORT. */
export type Share = { of: number; n: number };

/**
 * The product-health numbers (2026-12-09, Dave: "Yeah do it", after an outside review asked for activation, engagement,
 * retention, conversion): what the day's counts can't say on their own.
 * - activation: of the last 7 days' new visitors, how many have made a character so far;
 * - engaged: the day's visitors who did anything beyond loading a page, and people's Companion messages that day;
 * - d7 / d30: of the visitors first seen in the 7 (30) days whose window has fully passed, how many came back on a later
 *   UTC day within 7 (30) days of their first;
 * - trials: Companion Plan free trials started that day, trials that turned into a first paid month that day, and plans
 *   paid straight away (plan_events outcomes 'trial', a first 'rebill' after a trial, 'initial'), plus the last 30
 *   days' trial conversion: of trials started 30 to 2 days ago (old enough to have been charged), how many paid.
 * Our own browsers and accounts are left out, as everywhere else here. Visitors are the show's host only.
 */
export type Health = {
  activation_7d: Share;
  engaged_visitors: number;
  companion: { messages: number; people: number };
  d7: Share;
  d30: Share;
  trials: { started: number; converted: number; paid_direct: number; conversion_30d: Share };
};

/** Below this, a rate says nothing worth reading at Botchelor's traffic: the message gives the counts only. */
export const MIN_COHORT = 10;

/** The UTC day before `now`, YYYY-MM-DD: the last whole day there is. */
export function digestDay(now: Date): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1)).toISOString().slice(0, 10);
}

export function metricsDigestOn(env: Env = process.env): boolean {
  return env.METRICS_DIGEST?.trim() !== "0";
}

/** The day's paid orders and new plans, our own accounts left out (a test purchase isn't revenue). */
export async function moneyOn(db: Db, day: string, ours: string[]): Promise<MoneyDay> {
  const start = `${day}T00:00:00.000Z`;
  const end = new Date(Date.parse(start) + 86_400_000).toISOString();
  const orders = (
    await db.query<{ kind: string; n: number; cents: number }>(
      `select kind, count(*)::int as n, coalesce(sum(amount_cents), 0)::int as cents from orders
        where status = 'paid' and paid_at >= $1 and paid_at < $2 and not (user_id = any($3::text[])) group by kind`,
      [start, end, ours],
    )
  ).rows;
  const [plans] = (
    await db.query<{ n: number }>(
      `select count(*)::int as n from plan_entitlements
        where subscribed_at >= $1 and subscribed_at < $2 and not (user_id = any($3::text[]))`,
      [start, end, ours],
    )
  ).rows;
  // Checkouts opened: a signed-in person pressed Subscribe and we made them a Stripe checkout (lib/paid-plans.ts).
  const [checkouts] = (
    await db.query<{ n: number }>(
      `select count(*)::int as n from plan_checkouts where created_at >= $1 and created_at < $2 and not (user_id = any($3::text[]))`,
      [start, end, ours],
    )
  ).rows;
  const by_kind: Record<string, number> = {};
  for (const o of orders) by_kind[o.kind] = Number(o.n);
  return {
    orders: orders.reduce((s, o) => s + Number(o.n), 0),
    order_cents: orders.reduce((s, o) => s + Number(o.cents), 0),
    by_kind,
    new_plans: Number(plans?.n ?? 0),
    checkouts: Number(checkouts?.n ?? 0),
  };
}

const dayStart = (day: string, plus = 0) => new Date(Date.parse(`${day}T00:00:00.000Z`) + plus * 86_400_000).toISOString();

/** The product-health numbers for `day` (see Health). A handful of reads over web_events and the plan tables. */
export async function loadHealth(db: Db, day: string, ours: string[], engagedVisitors: number): Promise<Health> {
  const scope = `${OURS_FILTER} and ${SEEN_FILTER} and host = 'show'`;
  const q = async <T,>(sql: string, args: unknown[]) => (await db.query<T & Record<string, unknown>>(sql, args)).rows[0] as T | undefined;
  const n = (v: unknown) => Number(v ?? 0);
  // New visitors in [$1, $2), and how many have a row on a later UTC day within $4 days of their first.
  const cohort = async (from: string, to: string, days: number): Promise<Share> => {
    const r = await q<{ of: number; n: number }>(
      `select count(*)::int as of,
              count(*) filter (where exists (
                select 1 from web_events w where w.visitor = f.visitor
                  and w.at >= date_trunc('day', f.first) + interval '1 day'
                  and w.at < date_trunc('day', f.first) + make_interval(days => $4::int + 1)
              ))::int as n
       from (select visitor, min(at) as first from web_events where ${scope} group by visitor) f
       where f.first >= $1 and f.first < $2`,
      [from, to, ours, days],
    );
    return { of: n(r?.of), n: n(r?.n) };
  };
  const end = dayStart(day, 1);
  const [activation, d7, d30, companion, trials, conversion] = await Promise.all([
    q<{ of: number; n: number }>(
      `select count(*)::int as of,
              count(*) filter (where exists (select 1 from web_events w where w.visitor = f.visitor and w.event = 'character_created'))::int as n
       from (select visitor, min(at) as first from web_events where ${scope} group by visitor) f
       where f.first >= $1 and f.first < $2`,
      [dayStart(day, -6), end, ours],
    ),
    // Day D's 7-day number: first seen D-13 .. D-7, so every one has had its full 7 days by the end of D.
    cohort(dayStart(day, -13), dayStart(day, -6), 7),
    cohort(dayStart(day, -59), dayStart(day, -29), 30),
    q<{ messages: number; people: number }>(
      `select count(*)::int as messages, count(distinct t.user_id)::int as people
         from companion_messages m join companion_threads t on t.id = m.thread_id
        where m.role = 'user' and m.created_at >= $1 and m.created_at < $2 and not (t.user_id = any($3::text[]))`,
      [dayStart(day), end, ours],
    ),
    q<{ started: number; converted: number; paid_direct: number }>(
      `select count(*) filter (where e.outcome = 'trial')::int as started,
              count(*) filter (where e.outcome = 'rebill'
                and exists (select 1 from plan_events t where t.stripe_subscription_id = e.stripe_subscription_id and t.outcome = 'trial')
                and not exists (select 1 from plan_events r where r.stripe_subscription_id = e.stripe_subscription_id
                                  and r.outcome = 'rebill' and r.received_at < e.received_at))::int as converted,
              count(*) filter (where e.outcome = 'initial')::int as paid_direct
         from plan_events e
        where e.received_at >= $1 and e.received_at < $2 and not (coalesce(e.user_id, '') = any($3::text[]))`,
      [dayStart(day), end, ours],
    ),
    q<{ of: number; n: number }>(
      `select count(*)::int as of,
              count(*) filter (where exists (select 1 from plan_events r where r.stripe_subscription_id = t.stripe_subscription_id and r.outcome = 'rebill'))::int as n
         from plan_events t
        where t.outcome = 'trial' and t.received_at >= $1 and t.received_at < $2 and not (coalesce(t.user_id, '') = any($3::text[]))`,
      [dayStart(day, -29), dayStart(day, -1), ours],
    ),
  ]);
  return {
    activation_7d: { of: n(activation?.of), n: n(activation?.n) },
    engaged_visitors: engagedVisitors,
    companion: { messages: n(companion?.messages), people: n(companion?.people) },
    d7,
    d30,
    trials: { started: n(trials?.started), converted: n(trials?.converted), paid_direct: n(trials?.paid_direct), conversion_30d: { of: n(conversion?.of), n: n(conversion?.n) } },
  };
}

/** The plan offers: the bands under a companion and on /companion, and the plan's card on /pricing. */
const OFFER_AREAS = ["companion-plan-band", "plan-companion", "companion-plan-offer"];

export async function loadBusiness(db: Db, day: string, ours: string[], env: Env = process.env): Promise<Business> {
  const start = dayStart(day);
  const end = dayStart(day, 1);
  const q = async <T,>(sql: string, args: unknown[]) => (await db.query<T & Record<string, unknown>>(sql, args)).rows as T[];
  const n = (v: unknown) => Number(v ?? 0);
  const firstSource = `(select coalesce(nullif(w.source, ''), 'direct') from web_events w where w.visitor = v.visitor order by w.at limit 1)`;
  const month = day.slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const [limits, guests, offers, checkouts, started, cancels, bills, meters, signups, plans, agents] = await Promise.all([
    // Accounts at the free daily cap that day, no plan running. What they drew that day before they had an account
    // isn't in the cap (companion_usage.as_guest).
    q<{ n: number }>(
      `select count(*)::int as n from companion_usage u join accounts a on a.user_id = u.user_id
        where u.day = $1::date and u.replies - u.as_guest >= $2 and not (u.user_id = any($3::text[]))
          and not exists (select 1 from plan_entitlements p where p.user_id = u.user_id and p.status in ('active', 'cancelled') and (p.period_end is null or p.period_end > $4))`,
      [day, companionFreePerDay(env), ours, start],
    ),
    // Guests whose replies in all reached their allowance on that day: what each drew with no account. For somebody
    // who has none, that is every reply; for somebody who made one since, the replies marked as a guest's (as_guest,
    // since 2027-01-02), so a guest who met the wall and made the account the same day is still counted here. Their
    // account's own day starts at nothing, so the query above doesn't count them.
    q<{ n: number }>(
      `select count(*)::int as n from (
         select u.user_id,
                sum(case when a.user_id is null then u.replies else u.as_guest end) filter (where u.day <= $1::date) as upto,
                sum(case when a.user_id is null then u.replies else u.as_guest end) filter (where u.day < $1::date) as before
           from companion_usage u left join accounts a on a.user_id = u.user_id
          where not (u.user_id = any($3::text[]))
          group by u.user_id
       ) g where g.upto >= $2 and coalesce(g.before, 0) < $2`,
      [day, companionGuestReplies(env), ours],
    ),
    q<{ n: number }>(
      `select count(distinct visitor)::int as n from web_events
        where event = 'section_seen' and props->>'area' = any($4::text[]) and at >= $1 and at < $2 and ${OURS_FILTER}`,
      [start, end, ours, OFFER_AREAS],
    ),
    q<{ n: number }>(`select count(*)::int as n from plan_checkouts where created_at >= $1 and created_at < $2 and not (user_id = any($3::text[]))`, [start, end, ours]),
    q<{ n: number }>(
      `select count(*)::int as n from plan_events where outcome in ('trial', 'initial') and received_at >= $1 and received_at < $2 and not (coalesce(user_id, '') = any($3::text[]))`,
      [start, end, ours],
    ),
    q<{ trial: number; cancels: number; ended: number; charges: number }>(
      `select count(*) filter (where e.outcome in ('initial', 'rebill'))::int as charges,
              count(*) filter (where e.outcome = 'cancel' and exists (select 1 from plan_events t where t.stripe_subscription_id = e.stripe_subscription_id and t.outcome = 'trial')
                                 and not exists (select 1 from plan_events r where r.stripe_subscription_id = e.stripe_subscription_id and r.outcome = 'rebill'))::int as trial,
              count(*) filter (where e.outcome = 'cancel')::int as cancels,
              count(*) filter (where e.outcome = 'expiry')::int as ended
         from plan_events e where e.received_at >= $1 and e.received_at < $2 and not (coalesce(e.user_id, '') = any($3::text[]))`,
      [start, end, ours],
    ),
    q<{ usd: number | null }>(
      `select sum(case when every = 'month' then usd / $2 else usd / 365 end)::float as usd from money_entries
        where kind = 'cost' and every in ('month', 'year') and starts_on <= $1::date and (ends_on is null or ends_on >= $1::date)`,
      [day, daysInMonth],
    ),
    // The readings on the day and the one before it: what each provider's usage rose by, or its prepaid balance fell by.
    q<{ provider: string; usd: number | null }>(
      `select c.provider,
              (case when c.used_total_usd is not null and p.used_total_usd is not null then greatest(c.used_total_usd - p.used_total_usd, 0)
                    when c.balance_usd is not null and p.balance_usd is not null then greatest(p.balance_usd - c.balance_usd, 0) end)::float as usd
         from spend_snapshots c join spend_snapshots p on p.provider = c.provider and p.day = c.day - 1
        where c.day = $1::date`,
      [day],
    ),
    q<{ source: string; n: number }>(
      `select ${firstSource} as source, count(*)::int as n
         from (select distinct visitor from web_events where event = 'sign_up' and at >= $1 and at < $2 and ${OURS_FILTER}) v
        group by 1 order by 2 desc limit 3`,
      [dayStart(day, -6), end, ours],
    ),
    q<{ source: string; n: number }>(
      `select coalesce(${firstSource}, 'unknown') as source, count(*)::int as n
         from (select e.user_id, (select w.visitor from web_events w where w.user_id = e.user_id order by w.at limit 1) as visitor
                 from plan_events e
                where e.outcome in ('trial', 'initial') and e.received_at >= $1 and e.received_at < $2 and not (coalesce(e.user_id, '') = any($3::text[]))) v
        group by 1 order by 2 desc limit 3`,
      [dayStart(day, -6), end, ours],
    ),
    q<{ agents: number; new_agents: number; calls: number; failed: number }>(
      `select count(distinct agent_id)::int as agents,
              count(distinct agent_id) filter (where not exists (select 1 from mcp_calls o where o.agent_id = c.agent_id and o.created_at < $1))::int as new_agents,
              count(*)::int as calls, count(*) filter (where not ok)::int as failed
         from mcp_calls c
        where c.created_at >= $1 and c.created_at < $2 and c.agent_id is not null and not (c.agent_id = any($3::text[]))`,
      [start, end, ours],
    ),
  ]);
  const c = cancels[0];
  const metered = meters.filter((r) => r.usd !== null);
  const round = (v: number) => Math.round(v * 100) / 100;
  return {
    paywall: { limit_hit: n(limits[0]?.n) + n(guests[0]?.n), guests: n(guests[0]?.n), offer_seen: n(offers[0]?.n), checkouts: n(checkouts[0]?.n), started: n(started[0]?.n) },
    cancels: { trial: n(c?.trial), paid: n(c?.cancels) - n(c?.trial), ended: n(c?.ended) },
    cost: {
      fixed_usd: round(n(bills[0]?.usd)),
      metered_usd: round(metered.reduce((sum, r) => sum + n(r.usd), 0)),
      providers: metered.map((r) => r.provider).sort(),
      plan_charges: n(c?.charges),
      plan_usd: round((n(c?.charges) * planPriceCents("companion", env)) / 100),
    },
    sources: { signups: signups.map((r) => ({ source: r.source, n: n(r.n) })), plans: plans.map((r) => ({ source: r.source, n: n(r.n) })) },
    agents: { agents: n(agents[0]?.agents), new_agents: n(agents[0]?.new_agents), calls: n(agents[0]?.calls), failed: n(agents[0]?.failed) },
  };
}

/** The digest's numbers from the engagement report the admin page reads (lib/engagement.ts), so the two always agree. */
export function digestFrom(e: Engagement, money: MoneyDay, health: Health, business: Business, brought: number, landings: number): Digest {
  const step = (key: string) => e.funnel.find((f) => f.key === key)?.visitors ?? 0;
  return {
    day: e.query.from,
    visitors: e.totals.visitors,
    previous_visitors: e.previous.visitors,
    new_visitors: e.returning.new_visitors,
    returned: e.returning.returned,
    left_out: { unseen: e.totals.unseen_visitors, glances: e.totals.glance_visitors },
    landings,
    created: step("character_created"),
    brought,
    started: step("date_started"),
    watched: step("date_watched"),
    signups: step("sign_up"),
    buy_clicks: step("begin_checkout"),
    money,
    sources: e.sources
      .filter((s) => s.visitors > 0)
      .sort((a, b) => b.visitors - a.visitors)
      .slice(0, 3)
      .map((s) => ({ source: s.source, visitors: s.visitors, created: s.created })),
    top_pages: e.pages.slice(0, 3).map((p) => ({ path: p.path, visitors: p.visitors })),
    health,
    business,
  };
}

export async function loadDigest(db: Db, day: string, now = new Date()): Promise<Digest> {
  const [engagement, ours] = await Promise.all([
    loadEngagement(db, { from: day, to: day, includeOurs: false, host: "show" }, now),
    loadOurIds(db),
  ]);
  const [money, health, business, brought, landed] = await Promise.all([
    moneyOn(db, day, ours),
    loadHealth(db, day, ours, engagement.totals.engaged_visitors),
    loadBusiness(db, day, ours),
    db.query<{ n: number }>(`select count(*)::int as n from characters where brought_at >= $1 and brought_at < $2 and not (owner_id = any($3::text[]))`, [dayStart(day), dayStart(day, 1), ours]),
    // The whole day's landings, not the report's top 50 rows; the /meet door's arrival rows are each counted by their page.
    db.query<{ n: number }>(`select coalesce(sum(n), 0)::int as n from landing_counts where day = $1 and path !~ $2`, [day, MEET_ARRIVAL_PATTERN]),
  ]);
  return digestFrom(engagement, money, health, business, Number(brought.rows[0]?.n ?? 0), Number(landed.rows[0]?.n ?? 0));
}

const dollars = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;

function change(now: number, before: number): string {
  if (!before) return now ? "new" : "same as the day before";
  const pct = Math.round(((now - before) / before) * 100);
  return pct === 0 ? "same as the day before" : `${pct > 0 ? "+" : ""}${pct}% on the day before`;
}

/** "3 of 12 (25%)", the rate only from MIN_COHORT up: below it a percentage reads as a trend it isn't. */
export function shareText(s: Share): string {
  if (!s.of) return "none yet";
  return s.of >= MIN_COHORT ? `${s.n} of ${s.of} (${Math.round((s.n / s.of) * 100)}%)` : `${s.n} of ${s.of} (too few for a rate)`;
}

const usd = (v: number) => `$${v.toFixed(2)}`;
const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
const bySource = (rows: { source: string; n: number }[]) => (rows.length ? rows.map((r) => `${r.source} ${r.n}`).join(", ") : "none");

/** The money lines: the paywall, cancels, cost against money in, who buys by source, and the agents. */
export function businessLines(d: Digest): string[] {
  const b = d.business;
  const metered = b.cost.providers.length ? `${usd(b.cost.metered_usd)} metered (${b.cost.providers.join(", ")})` : "metered not read";
  return [
    `*Paywall:* ${b.paywall.limit_hit} used up their free replies${b.paywall.guests ? ` (${b.paywall.guests} without an account)` : ""} · ${b.paywall.offer_seen} saw a plan offer · ${b.paywall.checkouts} opened checkout · ${b.paywall.started} started a plan`,
    `*Cancels:* ${b.cancels.trial} trial${b.cancels.trial === 1 ? "" : "s"} cancelled before paying · ${b.cancels.paid} paid plan${b.cancels.paid === 1 ? "" : "s"} cancelled · ${b.cancels.ended} ended`,
    `*Cost vs money in:* ${usd(b.cost.fixed_usd)} fixed + ${metered} against ${usd(d.money.order_cents / 100 + b.cost.plan_usd)} in (${d.money.orders} order${d.money.orders === 1 ? "" : "s"}, ${b.cost.plan_charges} plan charge${b.cost.plan_charges === 1 ? "" : "s"})`,
    `*Who buys (7 days), by first source:* sign-ups ${bySource(b.sources.signups)} · plans ${bySource(b.sources.plans)}`,
    `*Agents (MCP):* ${b.agents.agents} outside agent${b.agents.agents === 1 ? "" : "s"} (${b.agents.new_agents} new) · ${b.agents.calls} tool call${b.agents.calls === 1 ? "" : "s"}${b.agents.calls ? `, ${Math.round((b.agents.failed / b.agents.calls) * 100)}% failed` : ""}`,
  ];
}

/** The message, as plain lines with *bold* labels: digestForDiscord and the email's HTML each turn those into their own. */
export function formatDigest(d: Digest, site: string): string {
  const money =
    d.money.orders || d.money.new_plans
      ? [
          d.money.orders ? `${d.money.orders} paid order${d.money.orders === 1 ? "" : "s"} (${dollars(d.money.order_cents)}: ${Object.entries(d.money.by_kind).map(([k, n]) => `${n} ${k.replace(/_/g, " ")}`).join(", ")})` : "",
          d.money.new_plans ? `${d.money.new_plans} new plan${d.money.new_plans === 1 ? "" : "s"}` : "",
        ]
          .filter(Boolean)
          .join(", ")
      : "nothing";
  const sources = d.sources.length ? d.sources.map((s) => `${s.source} ${s.visitors}${s.created ? ` (${s.created} made a character)` : ""}`).join(" · ") : "none";
  const pages = d.top_pages.length ? d.top_pages.map((p) => `${p.path} ${p.visitors}`).join(" · ") : "none";
  return [
    `*Botchelor, ${d.day} (UTC day)*`,
    `*Visitors:* ${d.visitors} (${change(d.visitors, d.previous_visitors)}). ${d.new_visitors} new, ${d.returned} of them came back on a later day so far.`,
    `*Not counted as visitors:* ${count(d.left_out.unseen, "page load")} that never said the page was shown or left · ${count(d.left_out.glances, "glance")} (under 2 seconds, no scroll, no click)`,
    `*Landings before any cookie choice:* ${d.landings} from other sites and tagged links (bots left out, our own visits in)`,
    `*Funnel:* ${d.created} made a character · ${d.started} started a date · ${d.watched} watched one end · ${d.signups} made an account · ${d.buy_clicks} clicked Buy · ${d.money.checkouts} opened a checkout · ${d.brought} character${d.brought === 1 ? "" : "s"} brought here to text with`,
    `*Money in:* ${money}`,
    `*Activation:* ${shareText(d.health.activation_7d)} of the last 7 days' new visitors made a character`,
    `*Engagement:* ${d.health.engaged_visitors} of ${d.visitors} visitors did something beyond reading · ${d.health.companion.messages} Companion message${d.health.companion.messages === 1 ? "" : "s"} from ${d.health.companion.people} ${d.health.companion.people === 1 ? "person" : "people"}`,
    `*Came back:* within 7 days ${shareText(d.health.d7)} · within 30 days ${shareText(d.health.d30)}`,
    ...businessLines(d),
    `*Trials:* ${d.health.trials.started} started · ${d.health.trials.converted} became paid · ${d.health.trials.paid_direct} paid without a trial · last 30 days ${shareText(d.health.trials.conversion_30d)} trials paid`,
    `*Top sources:* ${sources}`,
    `*Top pages:* ${pages}`,
    `Our own browsers and accounts are left out. More: ${site}/admin/analytics`,
  ].join("\n");
}

/**
 * The message as Discord reads it: **bold** labels, and everything between them escaped, since a source or a page's path
 * is whatever a visitor's link said. In an embed, whose 4,096 characters hold it (a plain message's 2,000 may not).
 */
export function digestForDiscord(text: string): DiscordMessage {
  const description = text
    .split(/(\*[^*\n]+\*|https?:\/\/\S+)/)
    .map((part, i) => (i % 2 === 0 ? escapeDiscord(part) : part.startsWith("*") ? `*${part}*` : part))
    .join("");

  return { embeds: [{ description }] };
}

/** A claim this old that never became a send is a run that died mid-send (a deploy): it can be taken again. */
const STALE_CLAIM_MINUTES = 15;

/**
 * Claims the day; true when this call got it (no digest went out for it yet). The claim says `pending` until the send
 * worked; a pending claim older than STALE_CLAIM_MINUTES is taken over.
 */
async function claimDay(db: Db, day: string): Promise<boolean> {
  const { rows } = await db.query(
    `insert into metrics_digests (day, via) values ($1, 'pending')
       on conflict (day) do update set via = 'pending', sent_at = now()
       where metrics_digests.via = 'pending' and metrics_digests.sent_at < now() - make_interval(mins => $2)
     returning day`,
    [day, STALE_CLAIM_MINUTES],
  );
  return rows.length > 0;
}

async function markSent(db: Db, day: string, via: DigestVia): Promise<void> {
  await db.query(`update metrics_digests set via = $2, sent_at = now() where day = $1`, [day, via]);
}

/** Whether yesterday's digest still has to go out: the hourly job's cheap check before it calls sendMetricsDigest. */
export async function digestPending(db: Db, now = new Date(), env: Env = process.env): Promise<boolean> {
  if (!metricsDigestOn(env)) return false;
  const { rows } = await db.query(`select 1 from metrics_digests where day = $1 and via <> 'pending'`, [digestDay(now)]);
  return rows.length === 0;
}

/**
 * A result that means a send was tried and didn't reach anyone, so someone should look: a step that failed, not a quiet
 * one. A server with no email set up or no one to send to (a preview, a test) isn't one.
 */
export const digestFailed = (r: DigestResult): boolean => r.sent === null && (r.reason === "failed" || r.reason === "capped");

async function releaseDay(db: Db, day: string): Promise<void> {
  await db.query(`delete from metrics_digests where day = $1`, [day]);
}

type DigestVia = "discord" | "email" | "both";
export type DigestResult = { sent: DigestVia | null; day: string; reason?: "off" | "already_sent" | "no_recipients" | "no_email" | "failed" | "capped" };

/** Sends yesterday's numbers once. Never throws. */
export async function sendMetricsDigest(db: Db, env: Env = process.env, doFetch: Fetch = fetch, now = new Date()): Promise<DigestResult> {
  const day = digestDay(now);
  if (!metricsDigestOn(env)) return { sent: null, day, reason: "off" };
  try {
    if (!(await claimDay(db, day))) return { sent: null, day, reason: "already_sent" };
  } catch {
    return { sent: null, day, reason: "failed" };
  }
  try {
    const { siteUrl } = await import("./site");
    const text = formatDigest(await loadDigest(db, day, now), siteUrl());
    const [{ postHouseAlert, reportRecipients }, { sendAccountEmail }] = await Promise.all([import("./content-reports"), import("./email")]);
    const posted = await postHouseAlert(digestForDiscord(text), env, doFetch);
    // Marked as soon as one is out, so a run that dies in the emails never posts the day twice.
    if (posted) await markSent(db, day, "discord").catch(soft("metrics_digest_mark"));
    const to = await reportRecipients(db, env).catch(soft("metrics_digest_recipients", []));
    if (!to.length && posted) return { sent: "discord", day };
    if (!to.length) {
      await releaseDay(db, day);
      return { sent: null, day, reason: env.REPORT_ALERT_WEBHOOK?.trim() ? "failed" : "no_recipients" };
    }
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const html = `<div style="font-family:system-ui,sans-serif;max-width:600px">${text
      .split("\n")
      .map((l) => `<p style="margin:0 0 10px">${esc(l).replace(/\*([^*]+)\*/g, "<strong>$1</strong>")}</p>`)
      .join("")}</div>`;
    let any = false;
    let capped = false;
    let unavailable = false;
    for (const r of to) {
      const mail = { subject: `Botchelor numbers for ${day}`, text: text.replace(/\*/g, ""), html };
      const sent = await sendAccountEmail(db, r.userId, METRICS_DIGEST_EMAIL, r.email, mail, env).catch(soft("metrics_digest_email", null));
      if (sent === "sent") any = true;
      if (sent === "capped") capped = true;
      if (sent === "unavailable") unavailable = true;
    }
    if (!any && posted) return { sent: "discord", day };
    if (!any) {
      await releaseDay(db, day);
      return { sent: null, day, reason: capped ? "capped" : unavailable ? "no_email" : "failed" };
    }
    const via = posted ? "both" : "email";
    await markSent(db, day, via).catch(soft("metrics_digest_mark"));
    return { sent: via, day };
  } catch {
    await releaseDay(db, day).catch(() => {});
    return { sent: null, day, reason: "failed" };
  }
}

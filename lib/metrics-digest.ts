import type { Db } from "./db";
import { loadEngagement, OURS_FILTER, SEEN_FILTER, type Engagement } from "./engagement";
import { loadOurIds } from "./our-traffic";

/**
 * The morning numbers (2026-11-27 product audit, David: "do 3"). Once a day the daily job's upkeep part sends the last UTC
 * day's numbers to where the owner reads them, so nobody needs the Mac or /admin/analytics to know whether the show is
 * moving: visitors, new visitors and how many came back, the funnel's steps that matter (made a character, started a
 * date, watched one end, clicked Buy), real money in (paid orders and new plans, our own accounts left out), and the top
 * sources.
 *
 * Where it goes: a Slack incoming webhook when METRICS_DIGEST_SLACK_WEBHOOK is set, else an email to the people the
 * content reports go to (lib/content-reports.ts reportRecipients). METRICS_DIGEST=0 turns it off. One a UTC day: the
 * day is claimed in metrics_digests before anything is sent, and the claim is let go when nothing went out, so the
 * next pass tries again.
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
  created: number;
  started: number;
  watched: number;
  signups: number;
  buy_clicks: number;
  money: MoneyDay;
  sources: { source: string; visitors: number; created: number }[];
  top_pages: { path: string; visitors: number }[];
  health: Health;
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

/** The digest's numbers from the engagement report the admin page reads (lib/engagement.ts), so the two always agree. */
export function digestFrom(e: Engagement, money: MoneyDay, health: Health): Digest {
  const step = (key: string) => e.funnel.find((f) => f.key === key)?.visitors ?? 0;
  return {
    day: e.query.from,
    visitors: e.totals.visitors,
    previous_visitors: e.previous.visitors,
    new_visitors: e.returning.new_visitors,
    returned: e.returning.returned,
    created: step("character_created"),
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
  };
}

export async function loadDigest(db: Db, day: string, now = new Date()): Promise<Digest> {
  const [engagement, ours] = await Promise.all([
    loadEngagement(db, { from: day, to: day, includeOurs: false, host: "show" }, now),
    loadOurIds(db),
  ]);
  const [money, health] = await Promise.all([moneyOn(db, day, ours), loadHealth(db, day, ours, engagement.totals.engaged_visitors)]);
  return digestFrom(engagement, money, health);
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

/** The message, as plain lines: Slack shows *bold*, and an email reads fine with the stars. */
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
    `*Funnel:* ${d.created} made a character · ${d.started} started a date · ${d.watched} watched one end · ${d.signups} made an account · ${d.buy_clicks} clicked Buy · ${d.money.checkouts} opened a checkout`,
    `*Money in:* ${money}`,
    `*Activation:* ${shareText(d.health.activation_7d)} of the last 7 days' new visitors made a character`,
    `*Engagement:* ${d.health.engaged_visitors} of ${d.visitors} visitors did something beyond reading · ${d.health.companion.messages} Companion message${d.health.companion.messages === 1 ? "" : "s"} from ${d.health.companion.people} ${d.health.companion.people === 1 ? "person" : "people"}`,
    `*Came back:* within 7 days ${shareText(d.health.d7)} · within 30 days ${shareText(d.health.d30)}`,
    `*Trials:* ${d.health.trials.started} started · ${d.health.trials.converted} became paid · ${d.health.trials.paid_direct} paid without a trial · last 30 days ${shareText(d.health.trials.conversion_30d)} trials paid`,
    `*Top sources:* ${sources}`,
    `*Top pages:* ${pages}`,
    `Our own browsers and accounts are left out. More: ${site}/admin/analytics`,
  ].join("\n");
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

async function markSent(db: Db, day: string, via: "slack" | "email"): Promise<void> {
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

export type DigestResult = { sent: "slack" | "email" | null; day: string; reason?: "off" | "already_sent" | "no_recipients" | "no_email" | "failed" | "capped" };

/** Sends yesterday's numbers once. Never throws. */
export async function sendMetricsDigest(db: Db, env: Env = process.env, doFetch: Fetch = fetch, now = new Date()): Promise<DigestResult> {
  const day = digestDay(now);
  if (!metricsDigestOn(env)) return { sent: null, day, reason: "off" };
  const webhook = env.METRICS_DIGEST_SLACK_WEBHOOK?.trim();
  try {
    if (!(await claimDay(db, day))) return { sent: null, day, reason: "already_sent" };
  } catch {
    return { sent: null, day, reason: "failed" };
  }
  try {
    const { siteUrl } = await import("./site");
    const text = formatDigest(await loadDigest(db, day, now), siteUrl());
    if (webhook) {
      const res = await doFetch(webhook, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, unfurl_links: false }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`slack ${res.status}`);
      await markSent(db, day, "slack").catch(() => {});
      return { sent: "slack", day };
    }
    const [{ reportRecipients }, { sendAccountEmail }] = await Promise.all([import("./content-reports"), import("./email")]);
    const to = await reportRecipients(db, env);
    if (!to.length) {
      await releaseDay(db, day);
      return { sent: null, day, reason: "no_recipients" };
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
      const sent = await sendAccountEmail(db, r.userId, METRICS_DIGEST_EMAIL, r.email, { subject: `Botchelor numbers for ${day}`, text: text.replace(/\*/g, ""), html }, env);
      if (sent === "sent") any = true;
      if (sent === "capped") capped = true;
      if (sent === "unavailable") unavailable = true;
    }
    if (!any) {
      await releaseDay(db, day);
      return { sent: null, day, reason: capped ? "capped" : unavailable ? "no_email" : "failed" };
    }
    await markSent(db, day, "email").catch(() => {});
    return { sent: "email", day };
  } catch {
    await releaseDay(db, day).catch(() => {});
    return { sent: null, day, reason: "failed" };
  }
}

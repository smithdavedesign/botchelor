/**
 * Subscription plans sold on a Stripe Payment Link (docs/companions.md, P2): the Companion Plan first, and where any
 * later plan goes (one table, one webhook). Like the token packs (lib/stripe.ts) and the operator pass
 * (lib/operator-pass.ts), nothing here calls Stripe's API: a Subscribe click makes a random checkout id that rides the
 * owner's Payment Link as client_reference_id, and the signed webhook (app/api/webhooks/stripe-plans) grants, renews,
 * cancels and ends the plan. A plan is on sale only while its link is set; a subscriber keeps what they paid for either way.
 */
import { randomUUID } from "node:crypto";
import type { Db } from "./db";
import { isProductionDeploy } from "./deploy";
import { sendAccountEmail } from "./email";
import { contactEmail } from "./legal-entity";
import { siteUrl } from "./site";
import { centsIn, isTestModeLink, paymentLinkUrl, RENEWAL_GRACE_MS } from "./stripe";
import { plusMonth, plusYear } from "./billing-dates";
import { soft } from "./soft";
import { claimStripeEvent } from "./stripe-events";
import { COMPANION_TRIAL_DAYS } from "./companion-shared";

type Env = Record<string, string | undefined>;

export const PLAN_IDS = ["companion"] as const;

export type PlanId = (typeof PLAN_IDS)[number];

/** How often a plan bills: monthly, or once a year where the plan has a yearly link (PlanSpec.year). */
export const PLAN_TERMS = ["month", "year"] as const;

export type PlanTerm = (typeof PLAN_TERMS)[number];

export type PlanSpec = {
  id: PlanId;
  name: string;
  /** The price as the page says it; the Payment Link holds the real one, so the two are set together. */
  price: string;
  /** Where its Payment Link is set. */
  linkEnv: string;
  priceEnv: string;
  /** Free days before the first charge: the Payment Link's trial_period_days, set together with it (0: none). */
  trialDays: number;
  /**
   * The same plan billed once a year (Dave, 2026-12-09, from the competitor teardown: every rival sells a year at about
   * half the monthly rate): its price label, the env that overrides each, and the live link made for it, which is used
   * when the env is unset (a Payment Link's URL is public, like lib/money/links.ts).
   */
  year?: { price: string; linkEnv: string; priceEnv: string; link: string };
};

export const PLANS: Record<PlanId, PlanSpec> = {
  companion: {
    id: "companion",
    name: "Companion Plan",
    price: "$9.99 a month",
    linkEnv: "COMPANION_PLAN_LINK",
    priceEnv: "COMPANION_PLAN_PRICE",
    trialDays: COMPANION_TRIAL_DAYS,
    // plink_1UkbPgAFlr4wKG3USNGyoLyz, price_1UkbPdAFlr4wKG3Un1w8hJBZ ($59.99/year, the same product, a 1-day trial like the monthly link).
    year: { price: "$59.99 a year", linkEnv: "COMPANION_PLAN_YEAR_LINK", priceEnv: "COMPANION_PLAN_YEAR_PRICE", link: "https://buy.stripe.com/3cIcN42HxetN9y08sGfAc09" },
  },
};

const isPlan = (v: unknown): v is PlanId => (PLAN_IDS as readonly unknown[]).includes(v);

/**
 * The plan's Payment Link for a term, or null unless it's a valid https link (a test-mode link counts as none on
 * production). The yearly link is on sale only while the monthly one is: one switch takes the plan off sale.
 */
export function planLink(plan: PlanId, env: Env = process.env, term: PlanTerm = "month"): URL | null {
  const spec = PLANS[plan];

  if (term === "year") {
    if (!spec.year || !planLink(plan, env)) return null;

    return linkIn((env[spec.year.linkEnv] ?? "").trim() || spec.year.link, env);
  }

  return linkIn((env[spec.linkEnv] ?? "").trim(), env);
}

function linkIn(raw: string, env: Env): URL | null {
  if (!raw) return null;

  try {
    const url = new URL(raw);

    if (url.protocol !== "https:") return null;

    if (isProductionDeploy(env) && isTestModeLink(url) && env.STRIPE_ALLOW_TEST_LINK !== "1") return null;

    return url;
  } catch {
    return null;
  }
}

/** Whether any plan is on sale: the webhook exists only then. */
export function plansOn(env: Env = process.env): boolean {
  return PLAN_IDS.some((p) => planLink(p, env) !== null);
}

/** The plan's price for a term as shown (its env label, set with the link; else the default). */
export function planPrice(plan: PlanId, env: Env = process.env, term: PlanTerm = "month"): string {
  const spec = term === "year" ? PLANS[plan].year : PLANS[plan];

  if (!spec) return PLANS[plan].price;

  return (env[spec.priceEnv] ?? "").trim().slice(0, 40) || spec.price;
}

/**
 * The least a plan's first checkout must pay, in cents: its price as the page shows it (the label is set together with
 * the link, so a price changed in Stripe is changed here too), else the plan's own default.
 */
export function planPriceCents(plan: PlanId, env: Env = process.env, term: PlanTerm = "month"): number {
  return centsIn(planPrice(plan, env, term)) ?? centsIn((term === "year" ? PLANS[plan].year?.price : undefined) ?? PLANS[plan].price) ?? 0;
}

/** What a year saves on twelve months, in whole percent (pure): $59.99 against $9.99 a month is 50. */
export function yearSaving(monthCents: number, yearCents: number): number {
  return monthCents > 0 && yearCents > 0 ? Math.max(0, Math.round((1 - yearCents / (monthCents * 12)) * 100)) : 0;
}

/** Stripe's billing portal login link (STRIPE_PORTAL_LINK), where a subscriber cancels or changes their card. */
export function portalLink(env: Env = process.env): string | null {
  const raw = (env.STRIPE_PORTAL_LINK ?? "").trim();

  if (!raw) return null;

  try {
    const url = new URL(raw);

    return url.protocol === "https:" && url.hostname === "billing.stripe.com" ? url.href : null;
  } catch {
    return null;
  }
}

export type PlanStatus = "none" | "active" | "cancelled" | "lapsed";

export type PlanState = { plan: PlanId; status: PlanStatus; active: boolean; period_end: string | null };

type Row = { status: string; period_end: Date | string | null; stripe_subscription_id: string | null };

async function row(db: Db, userId: string, plan: PlanId): Promise<Row | null> {
  return (await db.query<Row>(`select status, period_end, stripe_subscription_id from plan_entitlements where user_id = $1 and plan = $2`, [userId, plan])).rows[0] ?? null;
}

/** Where a person's plan stands: active (renewing), cancelled (runs to its date), lapsed or none. */
export async function planState(db: Db, userId: string, plan: PlanId, now: Date = new Date()): Promise<PlanState> {
  const r = await row(db, userId, plan);

  if (!r) return { plan, status: "none", active: false, period_end: null };
  const end = r.period_end ? new Date(r.period_end) : null;
  const t = now.getTime();

  const active =
    r.status === "active" ? end === null || end.getTime() + RENEWAL_GRACE_MS > t : r.status === "cancelled" ? end !== null && end.getTime() > t : false;

  const status: PlanStatus = !active ? "lapsed" : r.status === "cancelled" ? "cancelled" : "active";

  return { plan, status, active, period_end: end?.toISOString() ?? null };
}

/** The plans Stripe will still charge a person for (on, not cancelled): deleting the account doesn't stop them. */
export async function renewingPlans(db: Db, userId: string, now: Date = new Date()): Promise<PlanId[]> {
  const out: PlanId[] = [];

  for (const plan of PLAN_IDS) if ((await planState(db, userId, plan, now)).status === "active") out.push(plan);

  return out;
}

/**
 * A Subscribe click: a random checkout id (never the person's id, which the link shows to Stripe and anyone in its
 * dashboard) and the Payment Link carrying it. Null when the plan isn't on sale.
 */
export async function startPlanCheckout(db: Db, userId: string, plan: PlanId, env: Env = process.env, term: PlanTerm = "month"): Promise<string | null> {
  const link = planLink(plan, env, term);

  if (!link) return null;
  const id = randomUUID();
  await db.query(`insert into plan_checkouts (id, user_id, plan, term) values ($1, $2, $3, $4)`, [id, userId, plan, term]);

  return paymentLinkUrl(link, id);
}

/** A Subscribe click is needed only until its checkout completes (Stripe's sessions expire in a day): a week, then it goes. */
export async function prunePlanCheckouts(db: Db, now: Date = new Date()): Promise<void> {
  await db.query(`delete from plan_checkouts where created_at < $1`, [new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)]);
}

/** `term`: what the Subscribe click bought (a checkout knows it; a subscription's later events carry their own period). */
export type PlanOwner = { userId: string; plan: PlanId; term?: PlanTerm };

/** Whose Subscribe click a checkout id was. */
export async function checkoutOwner(db: Db, checkoutId: string): Promise<PlanOwner | null> {
  const r = (await db.query<{ user_id: string; plan: string; term: string | null }>(`select user_id, plan, term from plan_checkouts where id = $1`, [checkoutId])).rows[0];

  return r && isPlan(r.plan) ? { userId: r.user_id, plan: r.plan, term: r.term === "year" ? "year" : "month" } : null;
}

/** Whose plan a Stripe subscription is (renewals and cancels carry only the subscription). */
export async function subscriptionOwner(db: Db, subscriptionId: string): Promise<PlanOwner | null> {
  const r = (await db.query<{ user_id: string; plan: string }>(`select user_id, plan from plan_entitlements where stripe_subscription_id = $1 limit 1`, [subscriptionId])).rows[0];

  return r && isPlan(r.plan) ? { userId: r.user_id, plan: r.plan } : null;
}

export type PlanEventKind = "initial" | "rebill" | "cancel" | "resume" | "expiry";

/** How long a plan event's claim holds before a retry may take it over (the attempt that claimed it died, or threw). */
const PLAN_CLAIM_MINUTES = 10;

/**
 * Claims one Stripe subscription event for this attempt (the plans webhook): "fresh" to apply it, "in_progress" while
 * another attempt holds a fresh claim (answer 409 so Stripe retries later), "done" once it was applied (answer 200). One
 * statement, so the same event delivered several times at once is applied once. A claim older than ten minutes is taken
 * over, so an attempt that threw is retried.
 */
export async function claimPlanEvent(db: Db, eventId: string, type: string): Promise<"fresh" | "in_progress" | "done"> {
  return claimStripeEvent(db, "plan_events", eventId, type, PLAN_CLAIM_MINUTES);
}

/**
 * Applies one subscription event: initial and rebill make it active to the period's end (Stripe's when it says, else a
 * month on from the later of now and the paid-up date); cancel keeps it to the end; resume undoes a cancel; expiry
 * ends it now. A resume never starts a plan that isn't running: only a payment does.
 */
export async function grantPlan(
  db: Db,
  userId: string,
  plan: PlanId,
  kind: PlanEventKind,
  opts: { periodEnd?: Date | null; subscriptionId?: string | null; provider?: string; email?: string | null; term?: PlanTerm } = {},
  now: Date = new Date(),
): Promise<void> {
  const cur = await row(db, userId, plan);
  const curEnd = cur?.period_end ? new Date(cur.period_end) : null;
  const running = Boolean(cur && (cur.status === "active" || cur.status === "cancelled") && curEnd && curEnd > now);

  const put = (status: Exclude<PlanStatus, "none">, end: Date | null) =>
    db.query(
      `insert into plan_entitlements (user_id, plan, status, period_end, provider, stripe_subscription_id, email, subscribed_at, updated_at, term)
         values ($1, $2, $3, $4, $5, $6, $7, case when $3 = 'active' then $8::timestamptz end, now(), coalesce($10::text, 'month'))
       on conflict (user_id, plan) do update set status = excluded.status, period_end = excluded.period_end, provider = excluded.provider,
         term = coalesce($10::text, plan_entitlements.term),
         stripe_subscription_id = coalesce(excluded.stripe_subscription_id, plan_entitlements.stripe_subscription_id),
         email = coalesce(excluded.email, plan_entitlements.email),
         subscribed_at = case when $9 then coalesce(excluded.subscribed_at, plan_entitlements.subscribed_at) else coalesce(plan_entitlements.subscribed_at, excluded.subscribed_at) end,
         updated_at = now()`,
      [userId, plan, status, end?.toISOString() ?? null, opts.provider ?? "stripe", opts.subscriptionId ?? null, opts.email ?? null, now.toISOString(), kind === "initial" && !running, kind === "initial" ? (opts.term ?? "month") : null],
    );

  switch (kind) {
    case "initial":
      await put("active", opts.periodEnd ?? (opts.term === "year" ? plusYear(now) : plusMonth(now)));
      break;
    case "rebill":
      // A lapsed plan's subscription is gone (Stripe's subscription.deleted): a renewal that arrives after it is a late
      // or retried delivery, not a payment for a new month, and mustn't switch the plan back on. A new subscription
      // comes in as "initial".
      if (cur?.status === "lapsed") break;
      await put("active", opts.periodEnd ?? plusMonth(running && curEnd ? curEnd : now));
      break;
    case "cancel":
      if (cur && (cur.status === "active" || cur.status === "cancelled")) await put("cancelled", opts.periodEnd ?? curEnd);
      break;
    case "resume":
      if (cur && (cur.status === "active" || cur.status === "cancelled")) await put("active", opts.periodEnd ?? curEnd);
      break;
    case "expiry":
      if (cur) await put("lapsed", now);
      break;
  }
}

/**
 * Whether a new subscription (`subscriptionId`) would land on a plan that already renews under another one. It can: a
 * Subscribe pressed with no account whose checkout moved into an account at a sign-in (lib/purchases.ts), or a stale
 * tab. Writing it over the row would lose the first subscription, which goes on billing with nothing to find it by.
 */
export async function renewsUnderAnother(db: Db, userId: string, plan: PlanId, subscriptionId: string | null): Promise<boolean> {
  const cur = await row(db, userId, plan);

  return Boolean(cur && cur.status === "active" && cur.stripe_subscription_id && subscriptionId && cur.stripe_subscription_id !== subscriptionId);
}

/* ------------------------------------------- the receipt and the reminder ------------------------------------------- */

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const longDay = (d: Date) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/**
 * The words California's automatic renewal law asks for (Bus. & Prof. Code section 17600 ff., as amended by AB 2863: the
 * confirmation after subscribing and a yearly reminder, each saying what it is, how often and how much it charges, and
 * how to cancel online), as lib/adult/billing.ts says them for After Dark.
 */
export function planEmail(
  plan: PlanId,
  kind: "confirmation" | "reminder",
  o: { price: string; renews: Date | null; manage: string | null; base: string; trial?: boolean; term?: PlanTerm; /** Subscribed with no account (lib/guest-checkout.ts). */ visitor?: boolean },
) {
  const spec = PLANS[plan];
  const every = o.term === "year" ? "year" : "month";
  const page = `${o.base}/companion/plan`;
  const cancel = o.manage ?? page;

  const lines = [
    kind === "confirmation" ? `Thanks for subscribing. This confirms your ${spec.name} on Botchelor.` : `A yearly reminder: your ${spec.name} on Botchelor renews automatically.`,
    o.trial && o.renews
      ? `It starts with a free trial. The first charge, ${o.price}, is on ${longDay(o.renews)} unless you cancel before then, and it's charged every ${every} after until you cancel. Stripe handles the billing.`
      : `It costs ${o.price}, charged every ${every} until you cancel${o.renews ? `; the next charge is on ${longDay(o.renews)}` : ""}. Stripe handles the billing.`,
    `It gives you unlimited messages with every companion (fair use: 3,000 a month).`,
    ...(o.visitor
      ? [`You subscribed without an account, so the plan is in the browser you paid in. Make an account there (${o.base}/account) and it follows you to any device you sign in on; until then, clearing that browser's cookies loses it, though the billing goes on until you cancel.`]
      : []),
    `You can cancel any time, online, in Stripe's billing portal (${cancel}). Cancelling stops the next charge; the plan runs to the end of the ${every} you paid for, with no partial refunds. The plan's terms: ${o.base}/terms#companion-plan`,
    "If you didn't expect this email, reply and we'll look into it.",
  ];

  const html =
    `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;color:#241022">` +
    `<p style="font-size:20px;font-weight:700;color:#c82f60;margin:0 0 16px">Botchelor</p>` +
    lines.map((l) => `<p style="margin:0 0 14px">${esc(l)}</p>`).join("") +
    `<p style="margin:0 0 14px"><a href="${esc(page)}" style="color:#b52c59;font-weight:600">Your plan</a> · <a href="${esc(cancel)}" style="color:#b52c59;font-weight:600">Cancel</a></p></div>`;

  return { subject: `Your ${spec.name} on Botchelor`, text: `${lines.join("\n\n")}\n`, html };
}

/** Sends a plan's confirmation or yearly reminder to the address they paid with. */
export async function sendPlanEmail(db: Db, userId: string, plan: PlanId, kind: "confirmation" | "reminder", env: Env = process.env, trial = false): Promise<boolean> {
  const r = (await db.query<{ email: string | null; period_end: Date | string | null; term: string | null }>(`select email, period_end, term from plan_entitlements where user_id = $1 and plan = $2`, [userId, plan])).rows[0];

  if (!r?.email) return false;
  const term: PlanTerm = r.term === "year" ? "year" : "month";
  // A confirmation to somebody who subscribed with no account says how to keep the plan. Never a reminder: a year on, an
  // id with no account may be a deleted account's whose plan still renews.
  const visitor = kind === "confirmation" && (await db.query(`select 1 from accounts where user_id = $1 and coalesce(handle, email, google_sub, password_hash) is not null`, [userId])).rows.length === 0;
  const message = planEmail(plan, kind, { price: planPrice(plan, env, term), renews: r.period_end ? new Date(r.period_end) : null, manage: portalLink(env), base: siteUrl(env), trial, term, visitor });

  // "If you didn't expect this email, reply": a reply goes to the support address, not to the sender's.
  return (await sendAccountEmail(db, userId, `${plan}_plan_${kind}`, r.email, { ...message, replyTo: contactEmail(env) }, env)) === "sent";
}

/** Whole years from `from` to `now`. */
const yearsBetween = (from: Date, now: Date): number => {
  let years = now.getUTCFullYear() - from.getUTCFullYear();
  const anniversary = new Date(from.getTime());
  anniversary.setUTCFullYear(from.getUTCFullYear() + years);

  if (anniversary > now) years -= 1;

  return years;
};

/** The yearly reminder (the daily job): each running plan that has passed another anniversary since the last one. */
export async function sendPlanReminders(db: Db, now: Date = new Date(), env: Env = process.env): Promise<number> {
  const yearAgo = new Date(now.getTime());
  yearAgo.setUTCFullYear(yearAgo.getUTCFullYear() - 1);

  const due = (
    await db.query<{ user_id: string; plan: string; subscribed_at: Date | string; renewal_reminded_at: Date | string | null }>(
      `select user_id, plan, subscribed_at, renewal_reminded_at from plan_entitlements
        where status = 'active' and subscribed_at <= $1 and (period_end is null or period_end > $2) limit 200`,
      [yearAgo.toISOString(), now.toISOString()],
    )
  ).rows;

  let sent = 0;

  for (const r of due) {
    if (!isPlan(r.plan)) continue;
    const start = new Date(r.subscribed_at);
    const years = yearsBetween(start, now);

    if (years < 1) continue;
    const anniversary = new Date(start.getTime());
    anniversary.setUTCFullYear(start.getUTCFullYear() + years);

    if (r.renewal_reminded_at && new Date(r.renewal_reminded_at) >= anniversary) continue;
    // Marked first, so a failed send isn't retried every day into a capped mailbox.
    await db.query(`update plan_entitlements set renewal_reminded_at = $3 where user_id = $1 and plan = $2`, [r.user_id, r.plan, now.toISOString()]);

    if (await sendPlanEmail(db, r.user_id, r.plan, "reminder", env).catch(soft("plans: renewal reminder email", false))) sent++;
  }

  return sent;
}

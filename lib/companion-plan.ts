import { isAdmin } from "./admins";
import type { Db } from "./db";
import { maskEmail } from "./mask-email";
import { guestCheckoutOn } from "./guest-checkout";
import { planLink, planPrice, planState, portalLink, type PlanStatus } from "./paid-plans";
import { wayBackOpen } from "./way-back";

/**
 * What talking with companions costs a person (docs/companions.md, P2): a free tier of replies a day across every
 * companion, and the Companion Plan (lib/paid-plans.ts) for unlimited, under a fair-use ceiling a month. A reply is counted
 * when it's asked for and given back when none came (the model down, a refusal, the crisis pause), so an error never
 * costs one; the opener a new conversation starts with is free. The free tier as a whole has a ceiling a day too, the
 * most it can cost the show. Admins aren't counted. Agents over MCP have their own limits (lib/companion-mcp.ts).
 */

type Env = Record<string, string | undefined>;

import { COMPANION_FAIR_USE_PER_MONTH, COMPANION_FREE_PER_DAY, COMPANION_WAY_BACK_REPLIES, companionGuestReplies } from "./companion-shared";
import { msg, told, type Sentence, type Told } from "./i18n/translate";

export { COMPANION_FAIR_USE_PER_MONTH, COMPANION_FREE_PER_DAY };
/** Every free reply in a UTC day, across everyone: about $3 on DeepSeek at the most. */
export const COMPANION_FREE_ALL_PER_DAY = 3000;
/** The row that counts the whole free tier. */
const EVERYONE = "*free*";

const intEnv = (raw: string | undefined, fallback: number) => {
  const n = Number.parseInt((raw ?? "").trim(), 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};
export const companionFreePerDay = (env: Env = process.env) => intEnv(env.COMPANION_FREE_PER_DAY, COMPANION_FREE_PER_DAY);
export const companionFreeAllPerDay = (env: Env = process.env) => intEnv(env.COMPANION_FREE_ALL_PER_DAY, COMPANION_FREE_ALL_PER_DAY);

const dayOf = (now: Date) => now.toISOString().slice(0, 10);
const nextDay = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();

export type CompanionAllowance = {
  /** No count: the plan, or an admin. */
  unlimited: boolean;
  admin: boolean;
  plan: PlanStatus;
  /** When a cancelled plan ends, or an active one renews. */
  plan_ends: string | null;
  per_day: number;
  /** Free replies left today; null when unlimited. */
  left: number | null;
  /** When the free count starts again (UTC midnight). */
  resets_at: string;
  price: string;
  /** Whether the plan can be bought right now. */
  on_sale: boolean;
  /** Stripe's billing portal, for a subscriber to cancel or change their card. */
  manage: string | null;
  /**
   * No account yet (companion-shared.ts COMPANION_GUEST_REPLIES): `per_day` is then the guest's replies in all and `left`
   * what's left of them, never coming back; a free account keeps the conversation going.
   */
  guest?: boolean;
  /** A guest may take the plan with no account (lib/guest-checkout.ts): it's on sale, and GUEST_CHECKOUT isn't off. */
  plan_open?: boolean;
  /**
   * A guest's way back to the chat (lib/way-back.ts), while it can be asked for or a link is waiting to be opened. `open`:
   * they may give an address here. `more`: the replies that brings at once, 0 once they've had them. `sent_to`: where
   * the link that still works went, masked, or null.
   */
  way_back?: { open: boolean; more: number; sent_to: string | null };
};

/**
 * An account's replies that day: the ones it drew as an account. What the same person drew that day before they had
 * one (companion_usage.as_guest) isn't counted, so an account made where a guest's replies end has its whole day.
 */
async function used(db: Db, userId: string, day: string): Promise<number> {
  return (await db.query<{ replies: number }>(`select greatest(0, replies - as_guest) as replies from companion_usage where user_id = $1 and day = $2`, [userId, day])).rows[0]?.replies ?? 0;
}

/**
 * A guest's replies so far, every day counted (the counts are kept through last month, pruneCompanionUsage), whether
 * they've given an address for their character's texts, and where the link that still works went.
 */
async function guestSoFar(db: Db, userId: string, now: Date): Promise<{ used: number; asked: boolean; sent_to: string | null; has_plan: boolean }> {
  const { rows } = await db.query<{ used: number; asked: boolean; sent_to: string | null; has_plan: boolean }>(
    `select (select coalesce(sum(replies), 0)::int from companion_usage where user_id = $1) as used,
            exists (select 1 from email_links where user_id = $1 and kind = 'way_back') as asked,
            (select email from email_links where user_id = $1 and kind = 'way_back' and used_at is null and replaced_at is null and expires_at > $2) as sent_to,
            exists (select 1 from plan_entitlements where user_id = $1 and plan = 'companion') as has_plan`,
    [userId, now.toISOString()],
  );

  return rows[0] ?? { used: 0, asked: false, sent_to: null, has_plan: false };
}

/**
 * Where a person stands: unlimited, or how many free replies are left today, and the plan on offer. A guest (no account,
 * `opts.guest`) has a handful of replies in all instead, and a few more once they've said where they can be texted;
 * with a plan of their own that is running, they stand as a member does (`guest` is then left off the answer).
 */
export async function companionAllowance(
  db: Db,
  userId: string,
  now: Date = new Date(),
  env: Env = process.env,
  opts: { guest?: boolean } = {},
): Promise<CompanionAllowance> {
  // A visitor who subscribed with no account (lib/guest-checkout.ts) stands where a member does: the plan is theirs in
  // the browser that paid. The row is looked for in the read a visitor's allowance makes anyway.
  const visitor = opts.guest ? await guestSoFar(db, userId, now) : null;

  if (visitor && !(visitor.has_plan && (await planState(db, userId, "companion", now)).active)) {
    const { used, asked, sent_to } = visitor;
    const without = companionGuestReplies(env);
    const cap = without + (asked ? COMPANION_WAY_BACK_REPLIES : 0);
    const left = Math.max(0, cap - used);
    // What an address would bring now. Their link's row goes after a month and the count stays, so it's worked out, never promised twice.
    const more = asked ? 0 : Math.max(0, without + COMPANION_WAY_BACK_REPLIES - used) - left;
    const open = wayBackOpen(env);

    const allowance: CompanionAllowance = {
      unlimited: false,
      admin: false,
      plan: "none",
      plan_ends: null,
      per_day: cap,
      left,
      resets_at: nextDay(now),
      price: planPrice("companion", env),
      on_sale: planLink("companion", env) !== null,
      manage: null,
      guest: true,
      plan_open: planLink("companion", env) !== null && guestCheckoutOn(env),
    };

    if (open || sent_to) allowance.way_back = { open, more, sent_to: sent_to && maskEmail(sent_to) };

    return allowance;
  }
  const [plan, admin, usedToday] = await Promise.all([planState(db, userId, "companion", now), isAdmin(db, userId), used(db, userId, dayOf(now))]);
  const perDay = companionFreePerDay(env);
  const unlimited = plan.active || admin;
  return {
    unlimited,
    admin,
    plan: plan.status,
    plan_ends: plan.active ? plan.period_end : null,
    per_day: perDay,
    left: unlimited ? null : Math.max(0, perDay - usedToday),
    resets_at: nextDay(now),
    price: planPrice("companion", env),
    on_sale: planLink("companion", env) !== null,
    manage: plan.status === "none" ? null : portalLink(env),
  };
}

/**
 * The replies a visitor has left for opening somebody new (lib/companion.ts guestOpening): null when they have no limit,
 * which is a visitor whose plan is running (lib/guest-checkout.ts).
 */
export const guestLeft = (a: CompanionAllowance): number | null => (a.unlimited ? null : (a.left ?? 0));

/**
 * `allowance`: where they stand now that it's counted, or as they stood when it was refused. `guest`: it was counted as
 * a guest's (as_guest too), which is what giving it back undoes.
 */
export type ReplyTicket =
  | { ok: true; free: boolean; day: string; counted: boolean; guest?: boolean; allowance: CompanionAllowance }
  | ({ ok: false; status: number; error: "free_used_up" | "free_busy" | "fair_use" | "guest_used_up"; allowance: CompanionAllowance } & Told);

/**
 * Counts a free reply, theirs under `cap` (null: none) and then everybody's under `all`, in one round, since a reply
 * waits for it. What each stands at now, null for one that was full; everybody's is only counted when theirs was.
 * `guest`: drawn with no account, so it's marked as such (as_guest) and an account's cap never counts it; `theirs` is
 * then what an account has drawn as an account.
 */
async function countFree(db: Db, userId: string, day: string, cap: number | null, all: number, guest: boolean): Promise<{ theirs: number | null; everyones: number | null }> {
  const { rows } = await db.query<{ theirs: number | null; everyones: number | null }>(
    `with theirs as (
       insert into companion_usage as u (user_id, day, replies, as_guest) values ($1, $2, 1, $6::int)
       on conflict (user_id, day) do update set replies = u.replies + 1, as_guest = u.as_guest + $6::int
        where $3::int is null or greatest(0, u.replies - u.as_guest) < $3 returning greatest(0, replies - as_guest) as mine
     ), everyones as (
       insert into companion_usage as u (user_id, day, replies) select $4::text, $2::date, 1 from theirs
       on conflict (user_id, day) do update set replies = u.replies + 1 where u.replies < $5 returning replies
     )
     select (select mine from theirs) as theirs, (select replies from everyones) as everyones`,
    [userId, day, cap, EVERYONE, all, guest ? 1 : 0],
  );

  return rows[0] ?? { theirs: null, everyones: null };
}

/** Counts a plan member's reply, unless this month's have reached the plan's fair use: false when they have. */
async function countOnPlan(db: Db, userId: string, day: string): Promise<boolean> {
  const { rows } = await db.query(
    `insert into companion_usage as u (user_id, day, replies)
     select $1::text, $2::date, 1
      where (select coalesce(sum(replies), 0) from companion_usage where user_id = $1 and day >= date_trunc('month', $2::date)) < $3
     on conflict (user_id, day) do update set replies = u.replies + 1 returning replies`,
    [userId, day, COMPANION_FAIR_USE_PER_MONTH],
  );

  return rows.length > 0;
}

/** Takes one reply back off the count; a guest's comes off what they drew as a guest too. */
const uncount = (db: Db, userId: string, day: string, guest = false) =>
  db.query(`update companion_usage set replies = replies - 1, as_guest = greatest(0, as_guest - $3::int) where user_id = $1 and day = $2 and replies > 0`, [userId, day, guest ? 1 : 0]);

const ALL_USED_UP: Sentence = { of: msg("Free replies are used up across Botchelor for today. They come back at midnight UTC.") };

/**
 * Takes one reply before it's drawn: counted for the plan's fair use, or out of today's free ones (and the free tier's
 * ceiling). `offer: false` leaves the plan and its price out of a refusal, for an app whose rules bar selling it there
 * (lib/telegram.ts). `allowance`: where they stand, when it's been read already. Refused before anything is sent, never
 * in the middle of a reply. Refusals are 4xx (402 used up, 429 busy or fair use): a 503 reached people as Cloudflare's
 * bare 504, offer and all (docs/hosting.md, 2026-12-09 site audit).
 */
export async function takeReply(
  db: Db,
  userId: string,
  now: Date = new Date(),
  env: Env = process.env,
  opts: { guest?: boolean; offer?: boolean; allowance?: CompanionAllowance } = {},
): Promise<ReplyTicket> {
  const day = dayOf(now);
  const allowance = opts.allowance ?? (await companionAllowance(db, userId, now, env, opts));

  if (allowance.admin) return { ok: true, free: false, day, counted: false, allowance };

  if (allowance.unlimited) {
    if (await countOnPlan(db, userId, day)) return { ok: true, free: false, day, counted: true, allowance };

    return { ok: false, status: 429, error: "fair_use", allowance, ...told({ of: msg("That's {n} messages this month, the plan's fair use. It starts again on the 1st."), with: { n: COMPANION_FAIR_USE_PER_MONTH } }) };
  }

  // A guest's are a handful in all, so the allowance is what stops them; an account's day has a cap the count itself holds.
  const perDay = allowance.per_day;
  const offer: Sentence[] = !opts.guest && allowance.on_sale && opts.offer !== false ? [{ of: msg("The Companion Plan ({price}) has no daily limit."), with: { price: allowance.price } }] : [];
  const usedUp = (): ReplyTicket =>
    opts.guest
      ? {
          ok: false,
          status: 402,
          error: "guest_used_up",
          allowance,
          ...told({ of: msg("That's the {n} free replies without an account. A free account keeps the conversation going, and everything you said is kept."), with: { n: perDay } }),
        }
      : { ok: false, status: 402, error: "free_used_up", allowance: { ...allowance, left: 0 }, ...told({ of: msg("That's today's {n} free replies. They come back at midnight UTC."), with: { n: perDay } }, ...offer) };

  if (opts.guest ? !allowance.left : perDay === 0) return usedUp();
  const guest = Boolean(opts.guest);
  const { theirs, everyones } = await countFree(db, userId, day, guest ? null : perDay, companionFreeAllPerDay(env), guest);

  if (theirs === null) return usedUp();

  if (everyones === null) {
    await uncount(db, userId, day, guest);

    return { ok: false, status: 429, error: "free_busy", allowance, ...told(ALL_USED_UP, ...offer) };
  }

  const left = opts.guest ? (allowance.left ?? 0) - 1 : perDay - theirs;

  return { ok: true, free: true, day, counted: true, guest, allowance: { ...allowance, left: Math.max(0, left) } };
}

/** Reply counts matter for today and this month's fair use: kept through last month, then they go (the daily job). */
export async function pruneCompanionUsage(db: Db, now: Date = new Date()): Promise<void> {
  await db.query(`delete from companion_usage where day < (date_trunc('month', $1::date) - interval '1 month')::date`, [now.toISOString().slice(0, 10)]);
}

/** Gives a reply back when none came. */
export async function giveBackReply(db: Db, userId: string, ticket: Extract<ReplyTicket, { ok: true }>): Promise<void> {
  if (!ticket.counted) return;
  await uncount(db, userId, ticket.day, ticket.guest === true);
  if (ticket.free) await uncount(db, EVERYONE, ticket.day);
}

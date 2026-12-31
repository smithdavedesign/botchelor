/**
 * How long the data plan's kept data stays (docs/data-plan.md; the privacy page's "How long we keep it"). The daily job
 * runs pruneKeptData first, before anything slow, so a run that hits its time limit later never skips it.
 *
 * 400 days everywhere: 13 months keeps a year-over-year view, as the deck impressions (lib/swipes.ts) and the MCP call
 * log already did. The house crowd's own impressions and calls are the exception the other way (pruneHouseBotLogs). The one exception is a consent decision in the choice history: it's the record of what someone
 * agreed to and when, so it stays as long as the account does (deleting the account removes it).
 *
 * What isn't here lives as long as the thing it belongs to: an episode's engine_trace and turn_meta go with the episode,
 * line votes with the voter's account, a consent with its account. A delete or forget removes the rest earlier
 * (lib/account.ts).
 */
import { track } from "./analytics";
import { CASTING_PRIZES } from "./casting-prize";
import { CRISIS_AGAIN_HOURS } from "./crisis";
import type { Db } from "./db";
import { HOUSE_BOT_CLIENT_PREFIX, isHouseBotSql } from "./house-bots";
import { DELETED_OWNER } from "./rules";
import { PERSONA_OWNER_PREFIX } from "./step-in-shared";
import { soft } from "./soft";

/** Days each kind of kept data stays. */
export const RETENTION_DAYS = {
  choice_history: 400,
  swipe_impressions: 400,
  turn_drafts: 400,
  relationship_events: 400,
  episode_variations: 400,
  language_seen: 400,
  web_events: 400,
  plus_interest: 400,
  social_suggestion_log: 400,
  social_metrics: 400,
  mcp_sessions: 400,
  email_sends: 400,
  watch_presence: 400,
  audition_votes: 400,
  analytics_events: 400,
} as const;
export type PrunedTable = keyof typeof RETENTION_DAYS;

/**
 * Each table's prune: the rows past their time, as `from <table> [alias] where …` with $1 the cutoff. They go in batches
 * (deleteInBatches), so a backlog never holds a big table's locks for long.
 */
const PRUNE_FROM: Record<PrunedTable, { table: string; rows: string }> = {
  // A consent decision stays while the account does (see above).
  choice_history: { table: "choice_history", rows: `from choice_history where at < $1 and kind <> 'ml_consent'` },
  swipe_impressions: { table: "swipe_impressions", rows: `from swipe_impressions where at < $1` },
  turn_drafts: { table: "turn_drafts", rows: `from turn_drafts where created_at < $1` },
  // A finale's engagement or wedding is where the couple stands, not a log line (lib/relationship-stages.ts reads it):
  // it stays while the two characters do.
  relationship_events: { table: "relationship_events", rows: `from relationship_events where at < $1 and (kind is null or kind not in ('engaged', 'married'))` },
  episode_variations: { table: "episode_variations", rows: `from episode_variations where created_at < $1` },
  language_seen: { table: "language_seen", rows: `from language_seen where day < $1::date` },
  web_events: { table: "web_events", rows: `from web_events where at < $1` },
  // A tap on the Plus tile (lib/plus-interest.ts) is a signal for a decision; a year on, it's noise.
  plus_interest: { table: "plus_interest", rows: `from plus_interest where created_at < $1` },
  // "Might know" suggestions shown, and what came of them (docs/PRDs/social-network.md section 6.3; /admin/social reads them).
  social_suggestion_log: { table: "social_suggestion_log", rows: `from social_suggestion_log where shown_at < $1` },
  // The network's daily numbers per character: past 400 days only one day a week stays (Mondays), so the long view
  // keeps its shape at a seventh of the rows.
  social_metrics: { table: "social_metrics", rows: `from social_metrics where day < $1::timestamptz::date and extract(isodow from day) <> 1` },
  // An MCP session (one per initialize, 2026-11-22: kept forever): one unused for 400 days goes, but each agent's
  // last stays, since it's what says an identity is an agent's and when it was last on (lib/our-traffic.ts and others).
  mcp_sessions: {
    table: "mcp_sessions",
    rows: `from mcp_sessions s where s.last_seen < $1 and exists (select 1 from mcp_sessions n where n.agent_id = s.agent_id and n.last_seen > s.last_seen)`,
  },
  // Which emails went out, and of what kind (lib/email.ts): the caps read the last day of it.
  email_sends: { table: "email_sends", rows: `from email_sends where created_at < $1` },
  // A watch room's heartbeat per person (lib/watch.ts); the activity numbers read the last weeks of it.
  watch_presence: { table: "watch_presence", rows: `from watch_presence where last_seen < $1` },
  // Open casting's votes (lib/auditions.ts): what picked a season's cast, by the last time a vote moved.
  audition_votes: { table: "audition_votes", rows: `from audition_votes where updated_at < $1` },
  // The agent funnel's milestones and the welcome experiment's assignments (lib/agent-funnel.ts, lib/welcome.ts).
  analytics_events: { table: "analytics_events", rows: `from analytics_events where created_at < $1` },
};

/** Rows one delete takes at most: small enough that no statement holds a big table's locks for long. */
const PRUNE_BATCH = 5_000;
/** Batches one table gets in a run (a million rows at PRUNE_BATCH): what's left of a backlog goes the next day. */
const PRUNE_MAX_BATCHES = 200;

/**
 * Deletes the rows `rows` selects ("from <table> [alias] where …", parameters from $1), PRUNE_BATCH at a time by their
 * physical address, until none are left or PRUNE_MAX_BATCHES ran. How many went.
 */
export async function deleteInBatches(db: Db, table: string, rows: string, params: unknown[], batch = PRUNE_BATCH, maxBatches = PRUNE_MAX_BATCHES): Promise<number> {
  let gone = 0;
  for (let i = 0; i < maxBatches; i++) {
    const n = Number(
      (
        await db.query<{ n: number }>(
          `with gone as (delete from ${table} where ctid = any(array(select ctid ${rows} limit ${Math.max(1, Math.floor(batch))})) returning 1) select count(*)::int as n from gone`,
          params,
        )
      ).rows[0]?.n ?? 0,
    );
    gone += n;
    if (n < batch) break;
  }
  return gone;
}

/** Deletes what's past its time, table by table (one failing never stops the rest). Returns how many rows each lost. */
export async function pruneKeptData(db: Db, now: Date = new Date()): Promise<Record<PrunedTable, number>> {
  const pruned = {} as Record<PrunedTable, number>;
  for (const table of Object.keys(RETENTION_DAYS) as PrunedTable[]) {
    const cutoff = new Date(now.getTime() - RETENTION_DAYS[table] * 86_400_000).toISOString();
    pruned[table] = await deleteInBatches(db, PRUNE_FROM[table].table, PRUNE_FROM[table].rows, [cutoff]).catch(() => 0);
  }
  track("data_pruned", pruned);
  return pruned;
}

/**
 * How long the keyed hash of an address (lib/limits.ts visitorKey) stays where it's kept beside the rate-limit rows
 * (which lib/limits.ts pruneRateHits keeps as long): the privacy page's "How long we keep it" says two days.
 *  - An MCP session's `visitor`: it only ever matters within a day (reusing an agent id, AGENT_REUSE_MINUTES; the
 *    same-connection prediction check, a day), so a session unused for two days keeps its row and loses the hash.
 *  - An address ban that ended: two days after its end it goes. A ban still in force stays while it lasts (one with no
 *    end stays until an admin lifts it): it's what keeps that address off the show.
 *  - An audition vote's `visitor_key` (an account's only; lib/casting-prize.ts counts one an address): two days after the
 *    season's voting closed (its start). A season with a prize keeps it until an admin confirmed the result, since
 *    that look reads the votes, but never past AUDITION_HASH_HOLD_DAYS.
 */
export const ADDRESS_HASH_DAYS = 2;
/** The longest a prize season's audition votes keep their address hash while the result waits for an admin. */
export const AUDITION_HASH_HOLD_DAYS = 30;

/** Clears the address hashes past ADDRESS_HASH_DAYS (see above). Returns how many rows each lost it. */
export async function pruneAddressHashes(db: Db, now: Date = new Date()): Promise<{ mcp_sessions: number; bans: number; audition_votes: number }> {
  const cutoff = new Date(now.getTime() - ADDRESS_HASH_DAYS * 86_400_000).toISOString();
  let mcp_sessions = 0;
  for (let i = 0; i < PRUNE_MAX_BATCHES; i++) {
    const n = Number(
      (
        await db.query<{ n: number }>(
          `with cleared as (update mcp_sessions set visitor = null
              where ctid = any(array(select ctid from mcp_sessions where visitor is not null and last_seen < $1 limit ${PRUNE_BATCH}))
              returning 1) select count(*)::int as n from cleared`,
          [cutoff],
        )
      ).rows[0]?.n ?? 0,
    );
    mcp_sessions += n;
    if (n < PRUNE_BATCH) break;
  }
  const bans = await deleteInBatches(db, "bans", `from bans where kind = 'address' and until is not null and until < $1`, [cutoff]);
  // Season ids are the season's first day (YYYY-MM-DD), so they compare with a date as text.
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const audition_votes = Number(
    (
      await db.query<{ n: number }>(
        `with cleared as (update audition_votes set visitor_key = null
            where visitor_key is not null and season_id < $1
              and (not (season_id = any($2::text[])) or season_id < $3
                   or exists (select 1 from casting_prizes p where p.season_id = audition_votes.season_id and p.confirmed_at is not null))
            returning 1) select count(*)::int as n from cleared`,
        [day(new Date(cutoff)), Object.keys(CASTING_PRIZES), day(new Date(now.getTime() - AUDITION_HASH_HOLD_DAYS * 86_400_000))],
      )
    ).rows[0]?.n ?? 0,
  );
  const pruned = { mcp_sessions, bans, audition_votes };
  track("address_hashes_pruned", pruned);
  return pruned;
}

/**
 * When a companion chat was last paused for the self-harm protocol (companion_threads.crisis_at; lib/companion.ts
 * pauseForCrisis) is kept only so that a second pause within CRISIS_AGAIN_HOURS can say more. Past that it tells nobody
 * anything, so the daily job clears it: a chat that isn't paused now keeps the time of its last pause for a day, and for
 * at most a day more until this runs. /safety says "two days". Returns how many chats lost it.
 */
export async function forgetOldPauses(db: Db, now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - CRISIS_AGAIN_HOURS * 3_600_000).toISOString();

  const { rows } = await db.query<{ n: number }>(
    `with cleared as (update companion_threads set crisis_at = null, crisis_again = false where paused_at is null and crisis_at < $1 returning 1)
     select count(*)::int as n from cleared`,
    [cutoff],
  );

  return Number(rows[0]?.n ?? 0);
}

/**
 * The house crowd's own logs (David, 2026-11-19, scaling for the catalog cast): its bots (lib/house-bots.ts) are the
 * show's scripts, not people, and log about 23,000 deck impressions and 29,000 MCP calls a day between them. At 400
 * days that's about 20 million rows of our own scripts' traffic. Theirs stay HOUSE_BOT_LOG_DAYS; everyone else's 400.
 */
export const HOUSE_BOT_LOG_DAYS = 14;

/** Prunes the house crowd's deck impressions and MCP calls past HOUSE_BOT_LOG_DAYS. Returns how many rows each lost. */
export async function pruneHouseBotLogs(db: Db, now: Date = new Date()): Promise<{ swipe_impressions: number; mcp_calls: number }> {
  const cutoff = new Date(now.getTime() - HOUSE_BOT_LOG_DAYS * 86_400_000).toISOString();
  // The bots' characters (a few hundred rows), then their impressions by the (viewer, at) index; in batches, as above.
  const swipe_impressions = await deleteInBatches(
    db,
    "swipe_impressions",
    `from swipe_impressions si where si.at < $1 and si.viewer in (select c.id from characters c where not c.is_house and c.owner_id is not null and ${isHouseBotSql("c.owner_id")})`,
    [cutoff],
  ).catch(() => 0);
  const mcp_calls = await deleteInBatches(db, "mcp_calls", `from mcp_calls where created_at < $1 and client_name like $2`, [cutoff, `${HOUSE_BOT_CLIENT_PREFIX}%`]).catch(() => 0);
  const pruned = { swipe_impressions, mcp_calls };
  track("house_bot_logs_pruned", pruned);
  return pruned;
}

/**
 * An identity with no account (a browser's anonymous id, or an agent's) that nobody has used for this long is deleted,
 * everything under it, the way deleting an account does it (lib/account.ts deleteAccount). The privacy page's "How long
 * we keep it" says 13 months.
 */
export const INACTIVE_IDENTITY_DAYS = 400;
/** Identities one daily run deletes at most: each is a whole account's delete. What's left goes the next day. */
const EXPIRE_PER_RUN = 25;

/**
 * Tables where a row under an id means money passed (or may still): an identity with any is never expired, whatever its
 * age. A visitor may buy a pack with no account (lib/guest-checkout.ts), so this is what keeps a paid id. The third
 * item narrows which rows count (the row is `m`): a Buy that was pressed and never paid is no purchase, and the privacy
 * notice keeps an unused identity only when it has one.
 * tests/retention-money.test.ts reads lib/db.ts: a new money table with a person's column must be here or in MONEY_EXEMPT.
 */
export const MONEY_COLUMNS: readonly (readonly [string, string, string?])[] = [
  ["orders", "user_id", "m.status <> 'pending'"],
  ["plan_entitlements", "user_id"],
  ["plan_checkouts", "user_id"],
  ["operator_entitlements", "user_id"],
  ["companion_credits", "user_id"],
  ["tips", "from_user"],
  ["tips", "to_user"],
  ["market_listings", "seller_user"],
  ["market_purchases", "buyer_user"],
  ["market_purchases", "seller_user"],
  ["creator_payouts", "user_id"],
  ["creator_payout_methods", "user_id"],
  ["adult_entitlements", "user_id"],
  ["adult_billing_orders", "user_id"],
  ["adult_billing_events", "user_id"],
  ["adult_billing_flags", "user_id"],
  ["adult_token_grants", "user_id"],
];

/** Money-like tables whose rows don't mean money passed, and why: they don't keep an identity from expiring. */
export const MONEY_EXEMPT: Readonly<Record<string, string>> = {
  "token_grants.user_id": "free dates an admin gave (POST /api/admin/tokens), never an order",
  "adult_token_usage.user_id": "a count of After Dark tokens spent; the grants they came from are listed",
};

/**
 * The identities due to expire: ones that made a character or started a companion conversation, with
 *  - no account row at all (not even the bare row a key brought by an agent writes), no claim either way
 *    (account_aliases), no agent link either way, not an admin, not one of the house crowd's bots, and not one the
 *    show counts as its own (lib/our-traffic.ts loadOurIds: the daily cast's agent, our checks and scripts);
 *  - nothing in MONEY_COLUMNS;
 *  - and no sign of use since the cutoff anywhere it's recorded: a page view (owner_activity), an MCP call
 *    (mcp_sessions, whose last row per agent is kept), a character made, a companion message, a date booked.
 */
export async function inactiveIdentities(db: Db, now: Date = new Date(), limit = EXPIRE_PER_RUN): Promise<string[]> {
  const cutoff = new Date(now.getTime() - INACTIVE_IDENTITY_DAYS * 86_400_000).toISOString();
  const noMoney = MONEY_COLUMNS.map(([table, column, counts]) => `and not exists (select 1 from ${table} m where m.${column} = o.id${counts ? ` and ${counts}` : ""})`).join("\n        ");
  // Loaded here, not at the top, as the delete below is: the privacy page reads this module for its numbers.
  const ours = await (await import("./our-traffic")).loadOurIds(db);
  const { rows } = await db.query<{ id: string }>(
    `select o.id from (
        select distinct c.owner_id as id from characters c
         where not c.is_house and c.owner_id is not null and c.owner_id <> $2 and c.owner_id not like $3
        union
        select distinct t.user_id from companion_threads t
      ) o
      where not exists (select 1 from accounts a where a.user_id = o.id)
        and not exists (select 1 from account_aliases x where x.alias_id = o.id or x.user_id = o.id)
        and not exists (select 1 from agent_links l where l.agent_id = o.id or l.user_id = o.id)
        and not exists (select 1 from admins ad where ad.user_id = o.id)
        and not ${isHouseBotSql("o.id")}
        and not (o.id = any($4::text[]))
        ${noMoney}
        and not exists (select 1 from owner_activity w where w.user_id = o.id and w.last_seen >= $1)
        and not exists (select 1 from mcp_sessions s where s.agent_id = o.id and s.last_seen >= $1)
        and not exists (select 1 from characters c where c.owner_id = o.id and c.created_at >= $1)
        and not exists (select 1 from companion_threads t where t.user_id = o.id and t.last_at >= $1)
        and not exists (select 1 from episodes e where e.creator_id = o.id and e.created_at >= $1)
      order by o.id
      limit ${Math.max(1, Math.floor(limit))}`,
    [cutoff, DELETED_OWNER, `${PERSONA_OWNER_PREFIX}%`, ours],
  );
  return rows.map((r) => r.id);
}

/** How many a report-only run counts at most. */
const REPORT_DUE_MAX = 1_000;

/**
 * EXPIRE_INACTIVE: "1" deletes; "0" does nothing; anything else (the default) only counts what's due and tells the house
 * (REPORT_ALERT_WEBHOOK), so the first deletions (about November 2027) start when someone has looked at the count.
 */
export function expireMode(env: Record<string, string | undefined> = process.env): "delete" | "report" | "off" {
  const v = env.EXPIRE_INACTIVE?.trim();
  return v === "1" ? "delete" : v === "0" ? "off" : "report";
}

/**
 * Deletes the identities inactiveIdentities finds (one failing never stops the rest), when EXPIRE_INACTIVE is "1". How
 * many went. Report-only (the default), it counts them and posts the count, deleting nothing.
 */
export async function expireInactiveIdentities(
  db: Db,
  now: Date = new Date(),
  limit = EXPIRE_PER_RUN,
  env: Record<string, string | undefined> = process.env,
): Promise<number> {
  const mode = expireMode(env);
  if (mode === "off") return 0;
  if (mode === "report") {
    const due = (await inactiveIdentities(db, now, REPORT_DUE_MAX)).length;
    track("inactive_identities_due", { due });
    if (due) {
      const { postHouseAlert } = await import("./content-reports");
      await postHouseAlert(
        `${due >= REPORT_DUE_MAX ? `At least ${due}` : due} ${due === 1 ? "identity" : "identities"} with no account, unused for 13 months, ${due === 1 ? "is" : "are"} due to be deleted (the privacy page's promise). Nothing was deleted: set EXPIRE_INACTIVE=1 to delete them, ${EXPIRE_PER_RUN} a day.`,
        env,
      ).catch(soft("inactive_identities_report", false));
    }
    return 0;
  }
  // Loaded here, not at the top: the privacy page reads this module for its numbers and needn't load the delete.
  const { deleteAccount } = await import("./account");
  let expired = 0;
  for (const id of await inactiveIdentities(db, now, limit)) {
    if (await deleteAccount(db, id).then(() => true, () => false)) expired++;
  }
  // Their characters leave the Constellation now, as a delete on /account does.
  if (expired) (await import("./graph-cache")).invalidateGraph();
  track("inactive_identities_expired", { expired });
  return expired;
}

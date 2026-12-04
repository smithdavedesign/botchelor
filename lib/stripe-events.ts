/**
 * "Apply each Stripe event once, and never lose one", shared by the three Stripe webhooks: the token packs'
 * (payment_events), the plans' (plan_events) and the operator pass's (operator_pass_events). Each used to carry its own
 * copy of this claim, so the 2026-11-22 fix (an event marked done before its grant, so a grant that failed was answered
 * 200 on every retry and never made) had to be found three times (2026-12-04 tech debt review).
 *
 * The event is claimed here ('received'); the caller marks it with what it did only once that's done. A handler that
 * throws answers 500 and leaves the claim, so Stripe tries again: while the claim is fresh a retry is told to come back
 * later ("in_progress", a 409); after `claimMinutes` a retry takes the claim over and the handler runs again, so every
 * handler must be safe to run twice. Each webhook keeps its own table: their rows carry different columns.
 */
import type { Db } from "./db";

export type StripeEventClaim = "fresh" | "in_progress" | "done";

/** The tables a claim may name. A fixed list: the name goes into the SQL text. */
const TABLES = {
  payment_events: { idColumn: false, maxId: 120 },
  plan_events: { idColumn: false, maxId: 120 },
  // Its rows have their own id ("ope_<event id>") and keep Stripe's event id whole.
  operator_pass_events: { idColumn: true, maxId: Infinity },
} as const;

export type StripeEventTable = keyof typeof TABLES;

/** How long a 'received' claim holds off a retry before the retry may take it over. */
export const STRIPE_EVENT_CLAIM_MINUTES = 10;

/** The event id as the table stores it (payment_events and plan_events cut it to 120 characters). */
export function storedEventId(table: StripeEventTable, eventId: string): string {
  const max = TABLES[table].maxId;
  return Number.isFinite(max) ? eventId.slice(0, max) : eventId;
}

export async function claimStripeEvent(
  db: Db,
  table: StripeEventTable,
  eventId: string,
  type: string,
  claimMinutes: number = STRIPE_EVENT_CLAIM_MINUTES,
): Promise<StripeEventClaim> {
  const spec = TABLES[table];
  if (!spec) throw new Error(`claimStripeEvent: unknown table ${table}`);
  const minutes = Math.max(0, Math.floor(claimMinutes));
  const id = storedEventId(table, eventId);
  const kind = type.slice(0, 80);
  const fresh = spec.idColumn
    ? await db.query(
        `insert into ${table} (id, event_id, type, outcome, received_at) values ($1, $2, $3, 'received', now())
         on conflict (event_id) do update set received_at = now()
           where ${table}.outcome = 'received' and ${table}.received_at < now() - interval '${minutes} minutes'
         returning event_id`,
        [`ope_${id}`.slice(0, 80), id, kind],
      )
    : await db.query(
        `insert into ${table} (event_id, type, outcome) values ($1, $2, 'received')
         on conflict (event_id) do update set received_at = now()
           where ${table}.outcome = 'received' and ${table}.received_at < now() - interval '${minutes} minutes'
         returning event_id`,
        [id, kind],
      );
  if (fresh.rows.length) return "fresh";
  const prior = (await db.query<{ outcome: string }>(`select outcome from ${table} where event_id = $1`, [id])).rows[0];
  return prior?.outcome === "received" ? "in_progress" : "done";
}

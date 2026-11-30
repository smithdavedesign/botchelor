/**
 * The Venice key's spend this month, against its monthly cap, and one heads-up before it runs out.
 *
 * The house Venice key has a monthly USD limit set on Venice's side. Once it's reached, Venice answers every call 402
 * until the 1st of the next UTC month: pictures, videos and voices stop, and the PG picture check falls back to Hive
 * (lib/adult/moderation.ts checkRating). Nothing said it was close before it tripped (2026-11-29).
 *
 * Venice has no per-key usage the house key may read (listing keys needs an admin key), so the spend is counted from
 * the account's USD balance, which the free status call the spend page already uses returns: each hourly lobby pass
 * reads it, and a drop since the last reading is spend, while a rise is a top-up (auto-pay under $10) and adds nothing.
 * It runs a little high when another key on the account spends too, which is the safe side for a warning. A pass that
 * skips the reading loses nothing: the next one counts the drop since the last.
 *
 * At ALERT_SHARE of the cap (set on /admin/spend, DEFAULT_VENICE_CAP_USD without one), or when Venice already refuses
 * the key, one line goes to the house's alert webhook (#team-agents), once a month. The cap itself is set at Venice;
 * the one here is only what the warning measures against, so the two should match.
 */
import { postHouseAlert } from "./content-reports";
import { adultKeys } from "./adult/settings";
import type { Db } from "./db";
import { recordServerError } from "./errors";

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

/** What the key's monthly limit was set to on 2026-11-29; the spend page can change the one the warning uses. */
export const DEFAULT_VENICE_CAP_USD = 50;
/** The share of the cap spent when #team-agents hears about it. */
export const ALERT_SHARE = 0.8;
export const VENICE_STATUS = "https://api.venice.ai/api/v1/api_keys/rate_limits";
const TIMEOUT_MS = 6_000;

const round = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
/** The UTC month a reading counts in ("2026-12"), which is the period Venice's monthly limit resets on. */
export const meterMonth = (now: Date): string => now.toISOString().slice(0, 7);

/** The monthly cap the warning measures against: the one set on /admin/spend, else the default. */
export async function veniceCapUsd(db: Db): Promise<number> {
  const { rows } = await db.query<{ month_usd: number }>(`select month_usd from spend_caps where provider = 'venice'`);
  const v = num(rows[0]?.month_usd);
  return v && v > 0 ? v : DEFAULT_VENICE_CAP_USD;
}

/** Sets the cap (/admin/spend). */
export async function setVeniceCap(db: Db, usd: number): Promise<void> {
  await db.query(
    `insert into spend_caps (provider, month_usd, set_at) values ('venice', $1, now())
     on conflict (provider) do update set month_usd = excluded.month_usd, set_at = excluded.set_at`,
    [round(usd)],
  );
}

export type VeniceMonth = { month: string; spent_usd: number; cap_usd: number; alerted_at: string | null; read_at: string | null };

/** A month's counted spend and the cap, for the spend page. */
export async function veniceMonth(db: Db, month: string): Promise<VeniceMonth> {
  const [{ rows }, cap] = await Promise.all([
    db.query<{ spent_usd: number; alerted_at: Date | string | null; read_at: Date | string | null }>(`select spent_usd, alerted_at, read_at from venice_meter where month = $1`, [month]),
    veniceCapUsd(db),
  ]);
  const r = rows[0];
  const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);
  return { month, spent_usd: round(Number(r?.spent_usd ?? 0)), cap_usd: cap, alerted_at: iso(r?.alerted_at), read_at: iso(r?.read_at) };
}

export type VeniceReading = { month: string; spent_usd: number; cap_usd: number; balance_usd: number | null; refused: boolean; alerted: boolean };

/** The heads-up's words: amounts and a link, nothing about anyone. */
export function veniceAlertLine(r: { month: string; spent_usd: number; cap_usd: number; refused: boolean }): string {
  const what = r.refused
    ? `Venice is refusing the house key (its monthly limit, or the balance), with about $${r.spent_usd.toFixed(2)} counted this month against a $${r.cap_usd.toFixed(2)} cap.`
    : `Venice: about $${r.spent_usd.toFixed(2)} of the house key's $${r.cap_usd.toFixed(2)} monthly limit is spent (${Math.round((r.spent_usd / r.cap_usd) * 100)}%, ${r.month}).`;
  return `${what} At the limit Venice pictures, videos and voices stop until the 1st, and the PG picture check falls back to Hive. Raise the key's limit at https://venice.ai/settings/api, and the cap here on /admin/spend.`;
}

/**
 * One reading (the lobby pass, hourly): the balance's drop since the last reading added to the month's spend, and the
 * heads-up sent once a month when the spend reaches ALERT_SHARE of the cap or Venice refuses the key. Null without a
 * house Venice key. Throws when Venice doesn't answer (the pass carries on past it; the next reading catches up).
 */
export async function meterVenice(db: Db, env: Env = process.env, doFetch: Fetch = fetch, now: Date = new Date()): Promise<VeniceReading | null> {
  const key = (await adultKeys(db, env)).venice;
  if (!key) return null;
  const res = await doFetch(VENICE_STATUS, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  if (!res.ok) throw new Error(`Venice answered ${res.status}`);
  const data = (((await res.json()) as { data?: Record<string, unknown> })?.data ?? {}) as Record<string, unknown>;
  // A refused key reads every balance as 0: that's no reading of the balance, so the last one stands.
  const refused = data.accessPermitted === false;
  const balance = refused ? null : num((data.balances as Record<string, unknown> | undefined)?.USD);
  const month = meterMonth(now);
  const { rows } = await db.query<{ spent_usd: number; alerted_at: Date | string | null }>(
    `insert into venice_meter (month, last_balance, read_at) values ($1, $2, $3)
     on conflict (month) do update set
       spent_usd = venice_meter.spent_usd + case when excluded.last_balance is not null and venice_meter.last_balance is not null
                                                 then greatest(0, venice_meter.last_balance - excluded.last_balance) else 0 end,
       last_balance = coalesce(excluded.last_balance, venice_meter.last_balance),
       read_at = excluded.read_at
     returning spent_usd, alerted_at`,
    [month, balance, now.toISOString()],
  );
  const spent = round(Number(rows[0]?.spent_usd ?? 0));
  const cap = await veniceCapUsd(db);
  const reading: VeniceReading = { month, spent_usd: spent, cap_usd: cap, balance_usd: balance, refused, alerted: false };
  if (rows[0]?.alerted_at || (!refused && spent < cap * ALERT_SHARE)) return reading;
  // Claimed before it's sent, so two passes at once send one.
  const claimed = await db.query(`update venice_meter set alerted_at = $2 where month = $1 and alerted_at is null returning month`, [month, now.toISOString()]);
  if (!claimed.rows.length) return reading;
  const line = veniceAlertLine(reading);
  if (!(await postHouseAlert(line, env, doFetch))) await recordServerError("venice_alert", "/api/jobs/lobby", `${line.slice(0, 120)} reached nobody: no webhook`, db);
  return { ...reading, alerted: true };
}

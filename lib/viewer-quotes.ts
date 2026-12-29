import { languagesIn } from "./chat-language";
import type { Db } from "./db";
import { crisisIntent } from "./crisis";
import { saysMinor } from "./age-said";
import { explicitAbroad } from "./pg-abroad";
import { checkShowText } from "./safety";

/*
 * Subscribers' texts on the show (2026-12-09 competitor teardown, move 2, Dave "tackle some of it"): Fruit Love Island's
 * host read viewers' comments to the cast, and that made commenting feel like taking part. Here a Companion Plan member
 * who texts the season's lead can let the lead quote them on the show (the thread's own switch, off until they turn it
 * on, companion_threads.quote_ok). The Watch page's rose ceremony card then shows one of this week's texts to the lead,
 * unsigned: never a name, a handle or anything that points back at them.
 *
 * What may be quoted: one line, short, no links, handles or long numbers, and it passes the show's own check for what
 * airs (checkShowText: personal info, hate, threats, anything sexual) and the crisis and under-18 checks. Anything else
 * is skipped, never trimmed into shape, and so is whatever tells of somebody being hurt (lib/hurt.ts).
 */

export const VIEWER_QUOTE_MIN = 12;
export const VIEWER_QUOTE_MAX = 160;

/** The text as it may be quoted (pure), or null when it can't be. */
export function quotable(raw: string | null | undefined): string | null {
  const text = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (text.length < VIEWER_QUOTE_MIN || text.length > VIEWER_QUOTE_MAX) return null;
  // Links, handles, emails and anything number-like (a phone, an address) never go on the show.
  if (/https?:|www\.|\.(com|net|org|io|me)\b|@|#|\d{3,}/i.test(text)) return null;
  // The show is in English, and so is the check it goes through.
  if (languagesIn([text], null)[0] !== "en" || explicitAbroad(text)) return null;
  if (crisisIntent(text) || saysMinor(text)) return null;
  return checkShowText({ dialogue: text }).ok ? text : null;
}

export type ViewerQuote = { text: string; at: string };

/**
 * The newest quotable text a plan member (active, or cancelled and still running) sent the lead since `since`, from a
 * thread whose quote switch is on, or null. Reported, replaced and paused threads' messages are never read.
 */
export async function viewerQuote(db: Db, leadId: string, since: Date, now: Date = new Date()): Promise<ViewerQuote | null> {
  const { rows } = await db.query<{ text: string; created_at: string | Date }>(
    `select m.text, m.created_at
       from companion_messages m
       join companion_threads t on t.id = m.thread_id
       join plan_entitlements p on p.user_id = t.user_id and p.plan = 'companion'
      where t.character_id = $1 and t.quote_ok and t.paused_at is null and t.minor_declared_at is null
        and m.role = 'user' and m.replaced_by is null and m.reported is null and not m.painful and m.created_at >= $2
        and p.status in ('active', 'cancelled') and (p.period_end is null or p.period_end > $3)
      order by m.created_at desc
      limit 40`,
    [leadId, since.toISOString(), now.toISOString()],
  );
  for (const r of rows) {
    const text = quotable(r.text);
    if (text) return { text, at: new Date(r.created_at).toISOString() };
  }
  return null;
}

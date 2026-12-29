/**
 * Does anybody come back to a companion? The number "the way back" is judged by (docs/companions.md): of the people who
 * wrote to a companion for the first time, how many wrote again 12 hours or more after that first message. On
 * 2026-12-29 it was 0 of 15 guests in 60 days.
 *
 *  - A person: an identity that isn't ours and isn't an agent; the caller decides (`real`), as for the other return
 *    counts (lib/character-return.ts).
 *  - Counted by the chats as they stand now. A guest whose chat went into an account when they pressed their email's
 *    button (lib/link-sign-in.ts) is that account, first message and all: pressing it never makes two people of one.
 *  - Someone whose first message is less than 12 hours old hasn't had the chance yet. They wait, and aren't in the rate.
 *  - The way back's steps stand beside it, each from the table that is the truth: they said yes to a text tomorrow
 *    evening (`companion_loops.asked_for`), gave an address (a `way_back` row in `email_links`) and pressed the email's
 *    button (its `used_at`). A deleted chat takes its rows with it, so these count what is still there.
 *
 * No address, no name and no word of a chat is read: ids and times.
 */
import type { Db } from "./db";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** How long after their first message a person must write again to have come back: the next morning counts, the same sitting doesn't. */
export const BACK_AFTER_HOURS = 12;

/** Somebody who has written to a companion: their first message and their last, and how far along the way back they are. */
export type CompanionWriter = { id: string; first: Date; last: Date; asked: boolean; address: boolean; opened: boolean };

/** Everybody whose first message to a companion is no older than `since` (an ISO time). One read. */
export async function loadCompanionWriters(db: Db, since: string): Promise<CompanionWriter[]> {
  const { rows } = await db.query<{ id: string; first_at: Date | string; last_at: Date | string; asked: boolean; address: boolean; opened: boolean }>(
    `select t.user_id as id, min(m.created_at) as first_at, max(m.created_at) as last_at,
            exists (select 1 from companion_loops l join companion_threads lt on lt.id = l.thread_id where lt.user_id = t.user_id and l.asked_for) as asked,
            exists (select 1 from email_links k join companion_threads kt on kt.id = k.thread_id where kt.user_id = t.user_id and k.kind = 'way_back') as address,
            exists (select 1 from email_links k join companion_threads kt on kt.id = k.thread_id
                     where kt.user_id = t.user_id and k.kind = 'way_back' and k.used_at is not null) as opened
       from companion_messages m join companion_threads t on t.id = m.thread_id
      where m.role = 'user'
      group by t.user_id
     having min(m.created_at) >= $1`,
    [since],
  );

  return rows.map((r) => ({ id: r.id, first: new Date(r.first_at), last: new Date(r.last_at), asked: r.asked, address: r.address, opened: r.opened }));
}

/**
 * `wrote`: people whose first message fell in the window. `ripe`: those of them who have had their 12 hours. `back`: the
 * ripe ones who wrote again 12 hours or more after their first. The three steps are counted among `wrote`.
 */
export type CompanionReturn = { wrote: number; ripe: number; back: number; asked: number; address: number; opened: number };

/** The count (pure). `days` is how far back a person's first message may be; `real` says who is a person to count. */
export function companionReturn(writers: readonly CompanionWriter[], opts: { now: Date; days: number; real: (id: string) => boolean }): CompanionReturn {
  const now = opts.now.getTime();
  const since = now - opts.days * DAY_MS;
  const wait = BACK_AFTER_HOURS * HOUR_MS;
  const out: CompanionReturn = { wrote: 0, ripe: 0, back: 0, asked: 0, address: 0, opened: 0 };

  for (const w of writers) {
    const first = w.first.getTime();

    if (!opts.real(w.id) || first < since || first > now) continue;
    out.wrote++;

    if (w.asked) out.asked++;

    if (w.address) out.address++;

    if (w.opened) out.opened++;

    if (now - first < wait) continue;
    out.ripe++;

    // A message of theirs after `now` isn't known yet: the count is as of `now`, so a look back in time reads the same.
    if (Math.min(w.last.getTime(), now) - first >= wait) out.back++;
  }

  return out;
}

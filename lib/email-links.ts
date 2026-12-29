/**
 * The links two of our emails carry (2026-12-28; docs/agents/accounts-and-auth.md, "Links by email"): `way_back`, which
 * opens a visitor's own companion chat on any device and makes the address their account (lib/way-back.ts), and
 * `sign_in`, "Email me a link" on the sign-in card (lib/link-sign-in.ts). A link is made, read and used up here and
 * nowhere else; what pressing one does is lib/link-sign-in.ts's.
 *
 *  - **The secret is only in the email.** 32 random bytes, put after the # of the link's address, so it reaches no server
 *    log, Referer header or analytics. The table keeps its SHA-256: a copy of the database opens nothing.
 *  - **Once, for a while, and only the newest.** A press uses it up; its time runs out; a newer one sent to the same person
 *    takes its place. A dead link reads the same whatever ended it, and the same as one that never was.
 *  - **Used up together with what it does.** useUpSql goes first in the batch that does the rest, and a batch is one
 *    transaction (lib/db.ts exec). Of two presses at once, the second waits for the first on the row and then finds it
 *    used. If the rest fails, the link isn't used, so nobody is left with a dead link and no account.
 *  - **Nobody can use us to mail a stranger.** Links are counted here (PER_PERSON, PER_ADDRESS), under a lock on the address
 *    and on who asks, so asks at the same moment are counted one after the other; the routes add the connection's own
 *    limit (LINK_CONNECTION_LIMITS), and lib/email.ts the day's cap.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Db } from "./db";
import { readUserId } from "./http";
import { deleteInBatches } from "./retention";

export type LinkKind = "way_back" | "sign_in";

/**
 * Ends the links nobody has opened yet that would open this account: its own, and any sent to its address. For when its
 * owner shuts the doors, beside ending its sessions (lib/session-versions.ts): "Sign out everywhere" and a new password
 * leave nothing in an inbox that still gets in. Not for a sign-up, which ends the visitor's other sessions too: their
 * chat's link is theirs to open still (it joins the chat to the account, and turns its email on at that address).
 */
export async function retireLinks(db: Db, accountId: string): Promise<void> {
  await db.query(
    `update email_links set replaced_at = now()
      where used_at is null and replaced_at is null and (user_id = $1 or email = (select lower(email) from accounts where user_id = $1))`,
    [accountId],
  );
}

/** `user_id`: the visitor whose chat it opens, or the account it signs in to. `email`: lower case. */
export type EmailLink = { id: string; user_id: string; kind: LinkKind; email: string; thread_id: string | null };

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export const WAY_BACK_LINK_DAYS = 3;
export const SIGN_IN_LINK_MINUTES = 60;
const LIFE: Record<LinkKind, number> = { way_back: WAY_BACK_LINK_DAYS * DAY, sign_in: SIGN_IN_LINK_MINUTES * MINUTE };

/**
 * Links one person can be sent: a visitor, or an account asking for its own way in. A visitor may ask twice in a
 * minute, so an address typed wrong can be put right at once ("Change the address"); each address is still held to
 * PER_ADDRESS.
 */
const PER_PERSON: Record<LinkKind, { minute: number; day: number }> = { way_back: { minute: 2, day: 5 }, sign_in: { minute: 1, day: 5 } };

/**
 * Links visitors can have sent to one address, which may be anybody's: `unopened` in all until one of them is opened. A
 * sign-in link only ever goes to an account's own address and may be that account's one way in, so it's held to
 * PER_PERSON alone: with these too, a stranger typing the address could lock its owner out for good.
 */
const PER_ADDRESS = { hour: 1, day: 3, unopened: 6 };

/** Links asked for from one connection, of both kinds together (lib/limits.ts overLimit, bucket LINK_BUCKET). */
export const LINK_CONNECTION_LIMITS = { perHour: 5, perDay: 20 };
export const LINK_BUCKET = "email_link";

/** What a program is told that asks for one, or presses one. */
export const LINK_PEOPLE_ONLY = { error: "people_only", message: "A link by email is for people, in a browser." };

/** Days a row is kept after its link was used, or made if it never was (the privacy notice says so). */
export const LINK_ROWS_KEPT_DAYS = 30;

const ENOUGH = "email_link: enough";
const GONE = "email_link: gone";

const hashOf = (secret: string): string => createHash("sha256").update(secret).digest("hex");

/* A batch takes no parameters, so what goes into one is written so that it can be nothing but itself: an id checked to be a
   UUID, a text as hex, a time as ISO. */
export const idSql = (id: string): string => {
  if (!readUserId(id)) throw new Error("email link: not an id");

  return `'${id}'`;
};

const textSql = (text: string): string => `convert_from(decode('${Buffer.from(text, "utf8").toString("hex")}', 'hex'), 'UTF8')`;
const timeSql = (at: Date): string => `'${at.toISOString()}'::timestamptz`;

/**
 * Makes a link for `userId` and puts it in place of the one they had. Null when that's enough emails for now, whichever
 * limit it was. The caller sends the email, and says so if it couldn't (linkNotSent).
 */
export async function makeLink(
  db: Db,
  ask: { kind: LinkKind; userId: string; email: string; threadId?: string | null },
  now: Date = new Date(),
): Promise<{ id: string; secret: string } | null> {
  const id = randomUUID();
  const secret = randomBytes(32).toString("base64url");
  const email = textSql(ask.email.trim().toLowerCase());
  const user = idSql(ask.userId);
  const at = timeSql(now);
  const mine = `user_id = ${user} and kind = '${ask.kind}'`;

  const visitors = `
      if (select count(*) filter (where created_at > ${at} - interval '1 hour') >= ${PER_ADDRESS.hour}
              or count(*) filter (where created_at > ${at} - interval '1 day') >= ${PER_ADDRESS.day}
              or count(*) filter (where created_at > coalesce((select max(used_at) from email_links where email = ${email} and kind = 'way_back'), '-infinity')) >= ${PER_ADDRESS.unopened}
            from email_links where email = ${email} and kind = 'way_back' and sent) then
        raise exception '${ENOUGH}';
      end if;`;

  try {
    await db.exec(`
    do $$ begin
      perform pg_advisory_xact_lock(hashtext('email-link-to:' || ${email}));
      perform pg_advisory_xact_lock(hashtext('email-link-for:' || ${user}));
      if (select count(*) filter (where created_at > ${at} - interval '1 minute') >= ${PER_PERSON[ask.kind].minute} or count(*) >= ${PER_PERSON[ask.kind].day}
            from email_links where ${mine} and sent and created_at > ${at} - interval '1 day') then
        raise exception '${ENOUGH}';
      end if;${ask.kind === "way_back" ? visitors : ""}
      update email_links set replaced_at = ${at} where ${mine} and used_at is null and replaced_at is null;
      insert into email_links (id, user_id, kind, email, token_hash, thread_id, created_at, expires_at)
        values (${idSql(id)}, ${user}, '${ask.kind}', ${email}, '${hashOf(secret)}', ${ask.threadId ? textSql(ask.threadId) : "null"}, ${at}, ${timeSql(new Date(now.getTime() + LIFE[ask.kind]))});
    end $$`);
  } catch (err) {
    if (err instanceof Error && err.message.includes(ENOUGH)) return null;
    throw err;
  }

  return { id, secret };
}

/**
 * The email never went: its link counts toward no limit, and the one it replaced (to the same address, so it's still in
 * their inbox) works again.
 */
export async function linkNotSent(db: Db, id: string, now: Date = new Date()): Promise<void> {
  await db.query(`update email_links set sent = false where id = $1`, [id]);
  await db.query(
    `with lost as (update email_links set replaced_at = $2 where id = $1 and used_at is null and replaced_at is null returning user_id, kind, email, created_at)
     update email_links l set replaced_at = null from lost
      where l.user_id = lost.user_id and l.kind = lost.kind and l.email = lost.email and l.replaced_at = lost.created_at and l.used_at is null and l.sent`,
    [id, now.toISOString()],
  );
}

/**
 * The link this secret is for, and whether it still works. A dead one is read only to count it (which kind died): whoever
 * holds it is told the same as for a secret that was never sent, null here.
 */
export async function readLink(db: Db, secret: string, now: Date = new Date()): Promise<(EmailLink & { live: boolean }) | null> {
  const { rows } = await db.query<EmailLink & { live: boolean }>(
    `select id, user_id, kind, email, thread_id, (used_at is null and replaced_at is null and expires_at > $2) as live from email_links where token_hash = $1`,
    [hashOf(secret), now.toISOString()],
  );

  return rows[0] ?? null;
}

/** Uses the link up, or stops the batch (linkIsGone) when it can't be any more. Always the batch's first statement. */
export const useUpSql = (link: Pick<EmailLink, "id">, now: Date = new Date()): string => `do $$ begin
      update email_links set used_at = ${timeSql(now)} where id = ${idSql(link.id)} and used_at is null and replaced_at is null and expires_at > ${timeSql(now)};
      if not found then raise exception '${GONE}'; end if;
    end $$`;

/** Whether a batch stopped because its link had been used or replaced by then. */
export const linkIsGone = (err: Error): boolean => err.message.includes(GONE);

/** Rows past their time go (the daily job): 30 days after the link was used, or made if it never was. */
export async function pruneEmailLinks(db: Db, now: Date = new Date()): Promise<number> {
  return deleteInBatches(db, "email_links", "from email_links where coalesce(used_at, created_at) < $1", [new Date(now.getTime() - LINK_ROWS_KEPT_DAYS * DAY).toISOString()]);
}

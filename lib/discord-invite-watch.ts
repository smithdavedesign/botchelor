/**
 * The invite the site shows (DISCORD_INVITE_URL), asked about at Discord a few times a day.
 *
 * An invite can run out, and nothing said so: the site's first one had stopped working by 2026-12-29 (Discord answers
 * "Invite is expired"), so "Discord" in the footer, on /agents and in /llms.txt led nowhere until somebody happened to
 * check, and the one made to replace it came with 30 days to live. Discord's read of an invite is public and needs no
 * key: 200 with `expires_at` (null when it never ends), 404 once it's gone.
 *
 * The hourly lobby pass asks every CHECK_EVERY_HOURS and tells the house, once a day, while the invite is gone or within
 * WARN_DAYS of its end. It changes nothing on the site: the cure is a new invite that never expires, set by hand
 * (docs/discord.md, "Setting up the server").
 */
import { z } from "zod";
import { postHouseAlert } from "./content-reports";
import type { Db } from "./db";
import { discordInviteUrl } from "./discord";
import { recordServerError } from "./errors";

type Env = Record<string, string | undefined>;

type Fetch = typeof fetch;

export type InviteState = "ok" | "expiring" | "dead";

export type InviteCheck = { code: string; state: InviteState; expires_at: string | null; asked: boolean; alerted: boolean };

export const DISCORD_INVITE_API = "https://discord.com/api/v10/invites/";

/** How often Discord is asked: an invite's end is days away or already here, so a few readings a day are plenty. */
export const CHECK_EVERY_HOURS = 6;

/** The house hears this many days before an invite's end. */
export const WARN_DAYS = 7;

/** While the invite stays gone or about to go, the house hears again this often. */
export const ALERT_EVERY_HOURS = 24;
const TIMEOUT_MS = 6_000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** What Discord says about an invite: only when it ends is read. */
const InviteBody = z.object({ expires_at: z.string().nullish() });

/** The code at the end of an invite's address (discordInviteUrl has already dropped a closing slash). */
export const inviteCode = (url: string): string => url.slice(url.lastIndexOf("/") + 1);

/**
 * What an answer from Discord means: null when it's no reading (Discord busy, or asking us to slow down), so the last
 * one stands and the next pass asks again.
 */
export function inviteStateOf(status: number, expiresAt: Date | null, now: Date): InviteState | null {
  if (status === 404) return "dead";

  if (status !== 200) return null;

  if (!expiresAt) return "ok";

  const left = expiresAt.getTime() - now.getTime();

  if (left <= 0) return "dead";

  return left <= WARN_DAYS * DAY_MS ? "expiring" : "ok";
}

/** The line the house reads: the invite's public code and a date, nothing about anyone. */
export function inviteAlertLine(c: { code: string; state: "expiring" | "dead"; expires_at: string | null }, now: Date): string {
  const cure = "Make a new one in #general (Invite People → Edit invite link → Expire after: Never) and set DISCORD_INVITE_URL on botchelor-show (docs/discord.md).";

  if (c.state === "dead" || !c.expires_at) {
    return `The Discord invite on the site (discord.gg/${c.code}) no longer works: Discord says it has expired or was deleted, so the footer's link leads nowhere. ${cure}`;
  }

  const days = Math.max(1, Math.ceil((new Date(c.expires_at).getTime() - now.getTime()) / DAY_MS));

  return `The Discord invite on the site (discord.gg/${c.code}) expires on ${c.expires_at.slice(0, 10)}, in ${days} day${days === 1 ? "" : "s"}. ${cure}`;
}

type Row = { state: InviteState; expires_at: Date | string | null; checked_at: Date | string };

/** Asks Discord about the invite; throws when the answer is no reading. */
async function readInvite(code: string, doFetch: Fetch, now: Date): Promise<{ state: InviteState; expiresAt: Date | null }> {
  const res = await doFetch(`${DISCORD_INVITE_API}${encodeURIComponent(code)}?with_expiration=true`, {
    headers: { "user-agent": "DiscordBot (https://botchelor.com, 1.0)" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });

  const ends = res.status === 200 ? InviteBody.parse(await res.json()).expires_at : null;
  const expiresAt = ends ? new Date(ends) : null;
  const state = inviteStateOf(res.status, expiresAt, now);

  if (!state) throw new Error(`Discord answered ${res.status}`);

  return { state, expiresAt };
}

/**
 * One look (the lobby pass, hourly): Discord is asked when the last reading is CHECK_EVERY_HOURS old, and the house is
 * told when the invite is gone or about to go, once every ALERT_EVERY_HOURS while that lasts. Null with no invite set.
 * Throws when Discord gives no reading (the pass carries on past it; the next one asks again).
 */
export async function watchDiscordInvite(db: Db, env: Env = process.env, doFetch: Fetch = fetch, now: Date = new Date()): Promise<InviteCheck | null> {
  const url = discordInviteUrl(env);

  if (!url) return null;

  const code = inviteCode(url);
  const last = (await db.query<Row>(`select state, expires_at, checked_at from discord_invite_checks where code = $1`, [code])).rows[0];
  const due = !last || now.getTime() - new Date(last.checked_at).getTime() >= CHECK_EVERY_HOURS * HOUR_MS;
  let state = last?.state ?? "ok";
  let expiresAt = last?.expires_at ? new Date(last.expires_at) : null;

  if (due) {
    ({ state, expiresAt } = await readInvite(code, doFetch, now));
    await db.query(
      `insert into discord_invite_checks (code, state, expires_at, checked_at) values ($1, $2, $3, $4)
       on conflict (code) do update set state = excluded.state, expires_at = excluded.expires_at, checked_at = excluded.checked_at`,
      [code, state, expiresAt ? expiresAt.toISOString() : null, now.toISOString()],
    );
  }

  const check: InviteCheck = { code, state, expires_at: expiresAt ? expiresAt.toISOString() : null, asked: due, alerted: false };

  if (state === "ok") return check;

  // Claimed before it's sent, so two passes at once send one.
  const claimed = await db.query(
    `update discord_invite_checks set alerted_state = $2, alerted_at = $3
     where code = $1 and (alerted_at is null or alerted_state is distinct from $2 or alerted_at <= $4)
     returning code`,
    [code, state, now.toISOString(), new Date(now.getTime() - ALERT_EVERY_HOURS * HOUR_MS).toISOString()],
  );

  if (!claimed.rows.length) return check;

  const line = inviteAlertLine({ code, state, expires_at: check.expires_at }, now);

  if (!(await postHouseAlert(line, env, doFetch))) await recordServerError("discord_invite", "/api/jobs/lobby", `${line.slice(0, 120)} reached nobody: no webhook`, db);

  return { ...check, alerted: true };
}

/**
 * Guest spots (2026-12-11, the expansion ideas doc, idea 26): a creator who already has an audience (an OC artist, a
 * writer, a VTuber) asks to put their character on the show, and their people come to watch it date. The show's side
 * was built on 2026-11-15 as creator invites (lib/casting-invites.ts): a code that skips the three-date wait and books
 * the audition date with the lead. Until now a code went out only when the owner wrote to someone by hand; this is
 * the other direction. /guest says what a guest gets and takes the ask; /admin/season lists the asks, and one press
 * makes the code and emails its link.
 *
 * Nothing here touches casting's rules: an invite is still one character's, still checked like any audition, and the
 * date's ending is still the engine's. No spend: the email is one transactional message through the provider the show
 * already uses, and without one the admin gets the link to send by hand.
 */
import { randomUUID } from "node:crypto";
import { castingInvitesOn, makeInvites } from "./casting-invites";
import type { Db } from "./db";
import { emailConfig, sendEmail } from "./email";
import { siteUrl } from "./site";
import { soft } from "./soft";

type Env = Record<string, string | undefined>;

export const GUEST_PATH = "/guest";
export const GUEST_NAME_MAX = 60;
export const GUEST_LINK_MAX = 200;
export const GUEST_ABOUT_MAX = 400;
/** Asks a day across everyone: past it the form says to come back tomorrow, so a flood can't fill the admin's list. */
export const GUEST_REQUESTS_PER_DAY = 40;
/** Asks from one connection. */
export const GUEST_LIMITS = { perHour: 3, perDay: 6 };

export type GuestAsk = { name: string; email: string; link: string; about: string };
export type GuestStatus = "new" | "invited" | "declined";
export type GuestRequest = GuestAsk & { id: string; status: GuestStatus; invite_url: string | null; emailed: boolean; created_at: string; decided_at: string | null };

/** Where they post, as a link: http(s) only, or a bare @handle / domain made into text the admin can read. Null when it's neither. */
export function cleanGuestLink(raw: string): string | null {
  const v = raw.trim();
  if (!v || v.length > GUEST_LINK_MAX || /\s/.test(v)) return null;
  if (/^https?:\/\//i.test(v)) {
    try {
      const u = new URL(v);
      return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
    } catch {
      return null;
    }
  }
  // "@name" or "tiktok.com/@name": kept as typed, shown as text (never made into a link on the admin's page).
  return /^[@\w][\w@./~-]{1,}$/u.test(v) ? v : null;
}

export type AskResult = { ok: true } | { ok: false; reason: "full" };

/**
 * Takes an ask. A second one from an address that already has one waiting changes nothing and still answers ok, so
 * the form can't be used to find out who has asked. "full" only when the day's asks are used up.
 */
export async function askForGuestSpot(db: Db, ask: GuestAsk, now: Date = new Date()): Promise<AskResult> {
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from guest_requests where created_at > $1`, [since]);
  if ((rows[0]?.n ?? 0) >= GUEST_REQUESTS_PER_DAY) return { ok: false, reason: "full" };
  await db.query(
    `insert into guest_requests (id, name, email, link, about, created_at) values ($1, $2, $3, $4, $5, $6)
     on conflict (email) where status = 'new' do nothing`,
    [randomUUID(), ask.name.trim().slice(0, GUEST_NAME_MAX), ask.email.trim().toLowerCase(), ask.link, ask.about.trim().slice(0, GUEST_ABOUT_MAX), now.toISOString()],
  );
  return { ok: true };
}

type Row = { id: string; name: string; email: string; link: string; about: string; status: GuestStatus; invite_code: string | null; emailed: boolean; created_at: Date | string; decided_at: Date | string | null };
const iso = (d: Date | string | null) => (d === null ? null : new Date(d).toISOString());
const inviteUrlOf = (code: string | null, env: Env) => (code ? `${siteUrl(env)}/casting/invite/${code}` : null);
const view = (r: Row, env: Env): GuestRequest => ({
  id: r.id,
  name: r.name,
  email: r.email,
  link: r.link,
  about: r.about,
  status: r.status,
  invite_url: inviteUrlOf(r.invite_code, env),
  emailed: r.emailed,
  created_at: iso(r.created_at)!,
  decided_at: iso(r.decided_at),
});

/** Every ask for the admin: the waiting ones first, then newest first. */
export async function listGuestRequests(db: Db, env: Env = process.env): Promise<GuestRequest[]> {
  const { rows } = await db.query<Row>(
    `select id, name, email, link, about, status, invite_code, emailed, created_at, decided_at from guest_requests
      order by (status = 'new') desc, created_at desc limit 200`,
  );
  return rows.map((r) => view(r, env));
}

/** The email an invited creator gets: what it is, the link, how long it lasts. Plain words, nothing to unsubscribe from (one message, asked for). */
export function guestInviteEmail(name: string, url: string): { subject: string; text: string; html: string } {
  const first = name.trim().split(/\s+/u)[0] || "there";
  const lines = [
    `Hi ${first},`,
    "You asked for a guest spot on Botchelor, and you're in. This link is your invite. It's for one character and it lasts 30 days:",
    url,
    "It skips the usual three-date wait: your character goes straight to an audition date with this season's lead, and the date airs on the show. If you don't have the character on Botchelor yet, the link walks you through making or importing it first.",
    "Your character stays yours, and we credit you by your creator name wherever it appears. You can withdraw it at any time.",
    "Botchelor",
  ];
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const html = lines.map((l) => (l === url ? `<p><a href="${esc(url)}">${esc(url)}</a></p>` : `<p>${esc(l)}</p>`)).join("\n");
  return { subject: "Your guest spot on Botchelor", text: lines.join("\n\n"), html };
}

export type DecideResult =
  | { ok: true; request: GuestRequest }
  | { ok: false; reason: "not_found" | "already_decided" | "invites_closed" };

/**
 * The admin's answer to an ask. "invite" makes one casting invite (its note names who it's for), marks the ask, and
 * emails the link when email is set up here; a send that fails leaves `emailed` false, and the admin's page shows the
 * link to send by hand. "decline" only marks it: nothing is sent.
 */
export async function decideGuestRequest(db: Db, id: string, action: "invite" | "decline", now: Date = new Date(), env: Env = process.env): Promise<DecideResult> {
  const { rows } = await db.query<Row>(`select id, name, email, link, about, status, invite_code, emailed, created_at, decided_at from guest_requests where id = $1`, [id]);
  const row = rows[0];
  if (!row) return { ok: false, reason: "not_found" };
  if (row.status !== "new") return { ok: false, reason: "already_decided" };
  if (action === "decline") {
    await db.query(`update guest_requests set status = 'declined', decided_at = $2 where id = $1 and status = 'new'`, [id, now.toISOString()]);
    return { ok: true, request: view({ ...row, status: "declined", decided_at: now }, env) };
  }
  if (!castingInvitesOn(env)) return { ok: false, reason: "invites_closed" };
  const [invite] = await makeInvites(db, { count: 1, note: `guest: ${row.name} (${row.link})` }, now, env);
  const claimed = await db.query(`update guest_requests set status = 'invited', invite_code = $2, decided_at = $3 where id = $1 and status = 'new' returning id`, [id, invite.code, now.toISOString()]);
  if (!claimed.rows.length) return { ok: false, reason: "already_decided" };
  const config = emailConfig(env);
  let emailed = false;
  if (config) {
    const msg = guestInviteEmail(row.name, invite.url);
    emailed = await sendEmail({ from: config.from, to: row.email, subject: msg.subject, text: msg.text, html: msg.html, headers: {} }, config)
      .then(() => true)
      .catch(soft("guest invite: email", false));
    if (emailed) await db.query(`update guest_requests set emailed = true where id = $1`, [id]);
  }
  return { ok: true, request: view({ ...row, status: "invited", invite_code: invite.code, emailed, decided_at: now }, env) };
}

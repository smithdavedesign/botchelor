/**
 * Someone who says they're under 18 (the privacy notice's Children section: "If we learn an account or an agent belongs
 * to someone under 18, we delete it and its data"). When they say it in a companion chat, on the site or over MCP
 * (lib/companion.ts screen): their companion conversations go at once (messages, what the characters remembered, the
 * pictures and voice notes in them, the levels), every companion chat of theirs stays closed, and the id waits in
 * minor_flags for an admin on /admin/reports. Confirm deletes the account and all its data (lib/account.ts
 * deleteAccount); Clear lifts the flag (a mistake, a joke about someone else). Nothing deletes a whole account without
 * an admin: a line in a chat is not proof of age.
 */
import type { Db } from "./db";
import { soft } from "./soft";

export type MinorFlagSurface = "companion" | "mcp_companion";

export type MinorFlag = {
  user_id: string;
  surface: MinorFlagSurface;
  declared_at: string;
  /** Whether the id has a sign-in (an account), or is an anonymous identity or an agent. */
  account: boolean;
  /** What the id still holds, so the admin sees what Confirm deletes. */
  characters: number;
};

/** Whether this id has said it's under 18 and an admin hasn't cleared it. */
export async function isFlaggedMinor(db: Db, userId: string): Promise<boolean> {
  return (await db.query(`select 1 from minor_flags where user_id = $1`, [userId])).rows.length > 0;
}

/**
 * The moment someone says they're under 18: the id goes in the queue, its companion conversations are deleted, and the
 * house is told once (a repeat changes nothing). Returns whether this was a new flag.
 */
export async function flagMinor(db: Db, userId: string, surface: MinorFlagSurface, now: Date = new Date()): Promise<boolean> {
  const added = (
    await db.query(`insert into minor_flags (user_id, surface, declared_at) values ($1, $2, $3) on conflict (user_id) do nothing returning user_id`, [
      userId,
      surface,
      now.toISOString(),
    ])
  ).rows.length;
  await forgetCompanions(db, userId);
  if (added) await alertMinorFlag(db, surface).catch(soft("minor_flag_alert"));
  return added > 0;
}

/** Their companion conversations: every thread, with its messages, facts and pictures (on delete cascade), and the levels. */
async function forgetCompanions(db: Db, userId: string): Promise<void> {
  await db.query(`delete from companion_threads where user_id = $1`, [userId]);
  await db.query(`delete from companion_bonds where user_id = $1`, [userId]);
  // Their voice notes went with the replies; the files no reply points at any more go now.
  await (await import("./companion-voice")).forgetUnusedVoices(db).catch(soft("minor_flag_voices", 0));
}

/** The queue, oldest first. */
export async function listMinorFlags(db: Db): Promise<MinorFlag[]> {
  const { rows } = await db.query<{ user_id: string; surface: MinorFlagSurface; declared_at: Date | string; account: boolean; characters: number }>(
    `select f.user_id, f.surface, f.declared_at,
            exists (select 1 from accounts a where a.user_id = f.user_id) as account,
            (select count(*)::int from characters c where c.owner_id = f.user_id) as characters
       from minor_flags f order by f.declared_at asc limit 200`,
  );
  return rows.map((r) => ({ ...r, declared_at: new Date(r.declared_at).toISOString() }));
}

/** Confirm: the account (or identity, or agent) and everything under it is deleted, the flag with it. False when no flag. */
export async function confirmMinorFlag(db: Db, userId: string): Promise<boolean> {
  if (!(await isFlaggedMinor(db, userId))) return false;
  // The flag goes with the rest (lib/person-columns.ts minor_flags).
  await (await import("./account")).deleteAccount(db, userId);
  return true;
}

/** Clear: the flag was wrong. Companion chats open again (the conversations deleted when it was made stay deleted). */
export async function clearMinorFlag(db: Db, userId: string): Promise<boolean> {
  const gone = (await db.query(`delete from minor_flags where user_id = $1 returning user_id`, [userId])).rows.length;
  if (!gone) return false;
  await db.query(`update companion_threads set minor_declared_at = null, paused_at = null where user_id = $1 and minor_declared_at is not null`, [userId]);
  await db.query(`update mcp_sessions set minor_declared_at = null where agent_id = $1`, [userId]);
  return true;
}

/** The report alert path (lib/content-reports.ts): every report recipient by email, and the house webhook. No id, no words. */
async function alertMinorFlag(db: Db, surface: MinorFlagSurface, env: Record<string, string | undefined> = process.env): Promise<void> {
  const { reportRecipients, postHouseAlert } = await import("./content-reports");
  const { sendAccountEmail } = await import("./email");
  const { siteUrl } = await import("./site");
  const where = surface === "mcp_companion" ? "an agent's companion chat" : "a companion chat";
  const subject = "[Under 18] Someone said they're under 18";
  const lines = [
    `Someone said they're under 18 in ${where} on Botchelor. Their conversations are already deleted and their companion chats are closed.`,
    `Confirm (delete the account and all its data) or clear the flag: ${siteUrl()}/admin/reports`,
  ];
  const text = lines.join("\n");
  const html = `<div style="font-family:system-ui,sans-serif;max-width:560px">${lines.map((l) => `<p style="margin:0 0 10px">${l.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`).join("")}</div>`;
  let emailed = 0;
  for (const { userId, email } of await reportRecipients(db, env).catch(soft("minor_flag_recipients", []))) {
    if ((await sendAccountEmail(db, userId, "content_report", email, { subject, text, html }, env).catch(soft("minor_flag_email", null))) === "sent") emailed++;
  }
  const posted = await postHouseAlert(`${subject} (${where}). Review it: ${siteUrl()}/admin/reports`, env);
  if (!emailed && !posted) {
    await (await import("./errors")).recordServerError("report_alert", "/admin/reports", "an under-18 flag reached nobody: no email sent, no webhook", db);
  }
}

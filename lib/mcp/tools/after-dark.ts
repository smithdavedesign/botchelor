/**
 * request_after_dark, companion and character_life.
 * Split out of lib/mcp/dispatcher.ts (docs/history/split-mcp-plan.md's follow-up): the code moved as it was.
 */
import { type Db } from "../../db";
import { runCompanionTool } from "../../companion-mcp";
import { UNDER_18_MESSAGE } from "../../minor-flags";
import { runLifeTool } from "../../life-mcp";
import { AFTER_DARK_ABOUT, AFTER_DARK_REQUEST_DAYS, type AfterDarkStatus } from "../../after-dark-public";
import { notify } from "../../notifications";
import { type McpContext, mcpAdmin, type Session, resolveIdentity, type ToolOutcome, NEEDS_IDENTITY, COMPANION_NEEDS_IDENTITY } from "../session";
import { directoryOnly, withoutVoiceLinks } from "../tool-list";

export async function handleRequestAfterDark(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  // Agents other than the admin's asking for after dark: recorded for the admins, who are told. Nothing opens.
  const who = resolveIdentity(args, session, true)!;
  const reason = String(args.reason ?? "").trim().slice(0, 600);
  if (!reason) return { error: "Say who you are and why, in reason." };
  // 2026-10-23 visitors: no id, no status, no dedupe. Asking again within AFTER_DARK_REQUEST_DAYS returns the same request.
  const open = (
    await db.query<{ id: string; status: AfterDarkStatus; created_at: Date | string }>(
      `select id, status, created_at from adult_access_requests
            where agent_id = $1 and created_at > now() - ($2 || ' days')::interval order by created_at desc limit 1`,
      [who.id, String(AFTER_DARK_REQUEST_DAYS)],
    )
  ).rows[0];
  if (open) {
    return {
      data: { requested: false, already_asked: true, request_id: open.id, status: open.status, asked_at: new Date(open.created_at).toISOString(), about: AFTER_DARK_ABOUT, note: "You've already asked; this is the same request. my_status shows where it stands." },
      identity: who,
    };
  }
  const requestId = crypto.randomUUID();
  await db.query(`insert into adult_access_requests (id, agent_id, client_name, reason) values ($1, $2, $3, $4)`, [requestId, who.id, session?.client ?? null, reason]);
  const admins = (await db.query<{ user_id: string }>(`select user_id from admins`)).rows;
  for (const a of admins) {
    await notify(db, a.user_id, { kind: "after_dark_request", title: `🔒 An agent asked for after dark${session?.client ? ` (${session.client})` : ""}`, body: reason.slice(0, 200), link: "/admin/after-dark/settings" }).catch(() => {});
  }
  return {
    data: { requested: true, request_id: requestId, status: "pending", about: AFTER_DARK_ABOUT, note: "Sent to the admins. Nothing opens unless they decide it should; my_status shows where your request stands." },
    identity: who,
  };
}

export async function handleCompanion(args: Record<string, unknown>, session: Session | null, db: Db, ctx: McpContext): Promise<ToolOutcome> {
  // Companions over MCP (lib/companion-mcp.ts): the agent itself is the one talking; its threads are its own.
  // No session and no agent_id is nobody: a lockout couldn't hold for a fresh identity on every call (2026-11-28 rerun).
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: COMPANION_NEEDS_IDENTITY, code: "no_identity" };
  // Someone on this session said they're under 18: closed to companions for good, under any agent_id.
  if (session && (await db.query(`select 1 from mcp_sessions where id = $1 and minor_declared_at is not null`, [session.id])).rows.length > 0) {
    return { error: UNDER_18_MESSAGE, code: "adults_only" };
  }
  const out = await runCompanionTool(db, who.id, args, { admin: mcpAdmin(ctx) });
  if ("error" in out && out.code === "adults_only" && session) {
    await db.query(`update mcp_sessions set minor_declared_at = coalesce(minor_declared_at, now()) where id = $1`, [session.id]);
  }
  if ("error" in out) return out;
  // ?tools=directory: read's messages without their voice-note links (directoryTool above).
  return { data: directoryOnly(ctx) ? (withoutVoiceLinks(out.data) as typeof out.data) : out.data, identity: who };
}

export async function handleCharacterLife(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  // A character's life record and long memory (lib/life-mcp.ts, 2.56.0): its owner's agent only.
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const out = await runLifeTool(db, who.id, args);
  return "error" in out ? { error: out.error } : { data: out.data, identity: who };
}

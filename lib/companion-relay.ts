/**
 * A companion's conversation somewhere that isn't the site (docs/discord-app.md): a line the person typed there, into
 * their thread, and what to send back. The checks are the site's own, in its order (who may talk, the abuse limit, a
 * reply taken from the free ones or the plan and given back when none came), then lib/companion.ts sendMessage, which
 * keeps the PG line, the self-harm protocol, the 18+ rule and the AI notice. Nothing here knows which app it's for.
 */
import { liveBan } from "./bans";
import { knownToSql } from "./brought";
import { COMPANION_LIMITS, companionAllowed, sendMessage, urgentIn, type CompanionFail } from "./companion";
import { giveBackReply, takeReply, type ReplyTicket } from "./companion-plan";
import { companionAfterReply } from "./companion-scene-reads";
import type { CompanionThreadView } from "./companion-shared";
import type { Db } from "./db";
import { overLimit } from "./limits";
import { inBackground } from "./sets";
import { soft } from "./soft";

type Env = Record<string, string | undefined>;

/** One thing said in the thread: the AI notice (system) or the character's words, with what they do in a scene. */
export type RelayLine = { role: "system" | "character"; text: string; action: string | null };

export type Relayed =
  | { kind: "replied"; lines: RelayLine[] }
  /** Companions aren't open to this account, or it's suspended. */
  | { kind: "closed" }
  /** Past the abuse limit. */
  | { kind: "too_fast" }
  /** No reply left: the site's count (`why` says which), or the app's own (`cap`). */
  | { kind: "wall"; why: Extract<ReplyTicket, { ok: false }>["error"] | "cap"; message: string | null }
  /** The thread isn't there any more. */
  | { kind: "gone" }
  /** The site's refusal, in its words, with the helplines in full when it's the crisis one. `paused`: carrying on is on the site. */
  | { kind: "refused"; text: string; paused: boolean };

export type RelayArgs = {
  userId: string;
  threadId: string;
  text: string;
  now: Date;
  env?: Env;
  /** The app's own ceiling on replies the free count doesn't hold (the plan's, an admin's): false when there are none left. */
  cap?: () => Promise<boolean>;
  /** Told just before the reply is drawn: the app's "typing…". */
  onTyping?: () => Promise<void>;
};

export async function relayLine(db: Db, a: RelayArgs): Promise<Relayed> {
  const { userId, threadId, now, env = process.env } = a;

  if (liveBan("account", userId, now.getTime()) || !(await companionAllowed(db, { userId, authenticated: true }, env))) return { kind: "closed" };

  /** No reply for them, whatever they wrote: what can't wait in it is still heard. */
  const turnedAway = async (why: Relayed): Promise<Relayed> => {
    const urgent = await urgentIn(db, userId, threadId, a.text);

    return urgent ? refused(urgent) : why;
  };

  if (await overLimit(db, "companion", userId, COMPANION_LIMITS, now)) return turnedAway({ kind: "too_fast" });
  const ticket = await takeReply(db, userId, now, env);

  if (!ticket.ok) return turnedAway({ kind: "wall", why: ticket.error, message: ticket.message });
  const giveBack = () => giveBackReply(db, userId, ticket).catch(soft("companion relay: give back a reply"));

  if (!ticket.free && a.cap && !(await a.cap())) {
    await giveBack();

    return turnedAway({ kind: "wall", why: "cap", message: null });
  }

  await a.onTyping?.();
  const r = await sendMessage(db, userId, threadId, a.text, now, "companion");

  if (!r.ok || r.replied === false) await giveBack();

  if (!r.ok) return r.status === 404 ? { kind: "gone" } : refused(r);
  inBackground(() => companionAfterReply(db, threadId, { guest: false }));

  return { kind: "replied", lines: newLines(r.view, now) };
}

const refused = (r: CompanionFail): Relayed => ({ kind: "refused", text: refusalText(r), paused: r.error === "paused" });

/** A refusal's words outside the site: its own message, or the crisis one with every helpline written out. */
function refusalText(r: CompanionFail): string {
  if (!r.crisis_resources) return r.message;

  return [r.crisis_resources.message, ...r.crisis_resources.lines.map((l) => `${l.region}: ${l.how} (${l.href})`)].join("\n");
}

/** What was added to the thread since then, the person's own line aside. */
function newLines(view: CompanionThreadView, since: Date): RelayLine[] {
  return view.messages
    .filter((m) => new Date(m.at).getTime() >= since.getTime() && m.text.trim().length > 0)
    .flatMap((m) => (m.role === "user" ? [] : [{ role: m.role, text: m.text, action: m.action }]));
}

export type ThreadPick = { id: string; name: string };

/** The person's newest conversations, for a "who do you want to talk with" list. */
export const newestThreads = async (db: Db, userId: string, limit: number): Promise<ThreadPick[]> =>
  (
    await db.query<ThreadPick>(
      `select t.id, c.name from companion_threads t join characters c on c.id = t.character_id where t.user_id = $1 and ${knownToSql("c", "$1")} order by t.last_at desc limit $2`,
      [userId, limit],
    )
  ).rows;

/**
 * A companion's conversation somewhere that isn't the site (docs/discord-app.md): a line the person typed there, into
 * their thread, and what to send back. The checks are the site's own, in its order (who may talk, the abuse limit, a
 * reply taken from the free ones or the plan and given back when none came), then lib/companion.ts sendMessage, which
 * keeps the PG line, the self-harm protocol, the 18+ rule and the AI notice. Nothing here knows which app it's for.
 */
import { liveBan } from "./bans";
import { knownToSql } from "./brought";
import { COMPANION_LIMITS, companionAllowed, givenBack, openChat, sendMessage, urgentIn, type CompanionFail } from "./companion";
import { companionAllowance, giveBackReply, takeReply, type ReplyTicket } from "./companion-plan";
import { companionAfterReply } from "./companion-scene-reads";
import { companionNotice, sceneLineIn, type CompanionMessageView, type CompanionThreadView } from "./companion-shared";
import type { Db } from "./db";
import { helpDue, helpInFull, HURT_RESOURCES, UNDER_18_HELP } from "./help-lines";
import { DEFAULT_LOCALE, isLocale, type Locale } from "./i18n/locales";
import { tFor } from "./i18n/t-for";
import { english, inTheirs, type T } from "./i18n/translate";
import { overLimit } from "./limits";
import { inBackground } from "./sets";
import { siteUrl } from "./site";
import { soft } from "./soft";

type Env = Record<string, string | undefined>;

/** One thing said in the thread: the AI notice (system) or the character's words, with what they do in a scene. */
export type RelayLine = { role: "system" | "character"; text: string; action: string | null };

export type Relayed =
  /** `help`: who to reach, written out, to send after a reply to somebody who was hurt (lib/hurt.ts). */
  | { kind: "replied"; lines: RelayLine[]; help: string | null }
  /** Companions aren't open to this account, or it's suspended. */
  | { kind: "closed" }
  /** Past the abuse limit. */
  | { kind: "too_fast" }
  /** No reply left: the site's count (`why` says which), or the app's own (`cap`). */
  | { kind: "wall"; why: Extract<ReplyTicket, { ok: false }>["error"] | "cap"; message: string | null }
  /** The thread isn't there any more. */
  | { kind: "gone" }
  /** The site's refusal, in its words, with the helplines in full when it brings any. `paused`: carrying on is on the site. */
  | { kind: "refused"; text: string; paused: boolean };

export type RelayArgs = {
  userId: string;
  threadId: string;
  text: string;
  now: Date;
  env?: Env;
  /** False leaves the plan and its price out of the wall's words, for an app that mayn't sell it (lib/companion-plan.ts takeReply). */
  offer?: boolean;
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

    return urgent ? refused(db, threadId, urgent) : why;
  };

  // None of these waits for another, and the person is waiting for all of them.
  const [tooFast, allowance, opened] = await Promise.all([overLimit(db, "companion", userId, COMPANION_LIMITS, now), companionAllowance(db, userId, now, env), openChat(db, userId, threadId)]);

  if (tooFast) return turnedAway({ kind: "too_fast" });
  const ticket = await takeReply(db, userId, now, env, { offer: a.offer, allowance });

  if (!ticket.ok) {
    const [t] = await theirWords(db, threadId);

    return turnedAway({ kind: "wall", why: ticket.error, message: inTheirs(ticket, t) });
  }
  const giveBack = () => giveBackReply(db, userId, ticket).catch(soft("companion relay: give back a reply"));

  if (!ticket.free && a.cap && !(await a.cap())) {
    await giveBack();

    return turnedAway({ kind: "wall", why: "cap", message: null });
  }

  await a.onTyping?.();
  const r = await sendMessage(db, userId, threadId, a.text, now, "companion", { opened });

  if (givenBack(r)) await giveBack();

  if (!r.ok) return r.status === 404 ? { kind: "gone" } : refused(db, threadId, r);
  inBackground(() => companionAfterReply(db, threadId, { guest: false }));
  const lines = newLines(r.view, now);
  const due = helpDue(r.view.messages);
  const [t, locale] = due || lines.some((l) => l.role === "system") ? await theirWords(db, threadId) : NOTHING_OF_OURS;

  return { kind: "replied", lines: lines.map((l) => ({ role: l.role, text: said(l, r.view, t), action: l.action })), help: due ? helpInFull(HURT_RESOURCES, t, locale) : null };
}

/** Only the character's own words: no language of theirs to look up. */
const NOTHING_OF_OURS: [T, Locale] = [english, DEFAULT_LOCALE];

/** A line as it's sent: the app's own (what they are, where a scene starts or stops) in the reader's language, as on the site. */
function said(l: CompanionMessageView, view: CompanionThreadView, t: T): string {
  if (l.role !== "system") return l.text;

  return l.marker ? sceneLineIn(l, t) : companionNotice(view.character.name, t);
}

const refused = async (db: Db, threadId: string, r: CompanionFail): Promise<Relayed> => ({ kind: "refused", text: await refusalText(db, threadId, r), paused: r.error === "paused" });

/** A refusal's words outside the site: its own message with the help it brings written out, or the crisis help alone, which says it all. */
async function refusalText(db: Db, threadId: string, r: CompanionFail): Promise<string> {
  const [t, locale] = await theirWords(db, threadId);

  if (r.crisis_resources) return helpInFull(r.crisis_resources, t, locale);
  // To another app the site's own address is nothing without its name; to Telegram it's a command.
  const words = inTheirs(r, t).replace(/\/safety ?/, `${siteUrl()}${UNDER_18_HELP} `);

  return r.hurt_resources ? `${words}\n\n${helpInFull(r.hurt_resources, t, locale)}` : words;
}

/** The language they read this conversation in on the site, for what isn't the character's to say. */
async function theirWords(db: Db, threadId: string): Promise<[T, Locale]> {
  const { rows } = await db.query<{ lang: string | null }>(`select lang from companion_threads where id = $1`, [threadId]).catch(soft("companion relay: their language", { rows: [] }));
  const reads = rows[0]?.lang;
  const locale = isLocale(reads) ? reads : DEFAULT_LOCALE;

  return [tFor(locale), locale];
}

/** What was added to the thread since then, the person's own line aside. */
const newLines = (view: CompanionThreadView, since: Date) =>
  view.messages.flatMap((m) => (m.role === "user" || new Date(m.at).getTime() < since.getTime() || !m.text.trim() ? [] : [{ ...m, role: m.role }]));

export type ThreadPick = { id: string; name: string };

/** The person's newest conversations, for a "who do you want to talk with" list. */
export const newestThreads = async (db: Db, userId: string, limit: number): Promise<ThreadPick[]> =>
  (
    await db.query<ThreadPick>(
      `select t.id, c.name from companion_threads t join characters c on c.id = t.character_id where t.user_id = $1 and ${knownToSql("c", "$1")} order by t.last_at desc limit $2`,
      [userId, limit],
    )
  ).rows;

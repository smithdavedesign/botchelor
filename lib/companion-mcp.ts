import type { Db } from "./db";
import { bookingAsk } from "./date-roleplays";
import {
  carryOn,
  COMPANION_MESSAGE_MAX,
  COMPANION_REPORT_REASONS,
  companionFollowUp,
  companionOpen,
  deleteThread,
  editLast,
  getThread,
  listCompanions,
  openThread,
  regenerate,
  reportMessage,
  REPLY_LENGTHS,
  SCENE_PLACES,
  SCENE_TEXTING,
  screenFact,
  sendMessage,
  setReplyLength,
  setScene,
  isScenePlace,
  COMPANION_ACTIONS,
  COMPANION_AGENT_LIMITS,
  COMPANION_AGENTS_DAILY,
  type CompanionAction,
  type CompanionFail,
  type CompanionReportReason,
  type CompanionThreadView,
  type ReplyLength,
} from "./companion";
import { editFacts, FACT_MAX, listFacts } from "./companion-memory";
import { pausedHelp } from "./crisis";
import { helpDue, HURT_RESOURCES } from "./help-lines";
import { signedVoiceUrl, voiceNote } from "./companion-voice";
import { siteUrl } from "./site";
import { overLimit } from "./limits";
import { inBackground } from "./sets";
import { venueName } from "./venues";
import { neighbourhoodOfSlug, townOn, townPhase, TOWN_SLUGS } from "./town-map";
import { placePhrase, sharedTownFacts, townOverview, whereIs } from "./town-now";
import type { TownMeeting } from "./town-meet";

/**
 * Companions over MCP (docs/companions.md): an agent talks one to one with a character, as itself. Its threads are its
 * own (keyed to its agent id), its own characters are its companions too, and everything a person's thread has holds:
 * the AI notice, PG both ways, the self-harm check on its words (counted as mcp_companion), the memory it can read and
 * change. Open to every agent once COMPANION_OPEN=1; until then only to the admin's own (the admin key, or an agent
 * linked to an admin account).
 */

export { COMPANION_ACTIONS, COMPANION_AGENT_LIMITS, COMPANION_AGENTS_DAILY, COMPANION_TOOL_DESCRIPTION, type CompanionAction } from "./companion-shared";
/** How many of the newest messages a reply carries (read takes up to READ_MAX). */
const RECENT = 8;
const READ_MAX = 50;
/** How many conversations and how many of the cast `list` carries; its note says how many there are. */
const THREADS_LISTED = 50;
const CAST_LISTED = 40;

type ToolError = { error: string; code?: string; details?: Record<string, unknown> };
export type CompanionToolResult = { data: Record<string, unknown> } | ToolError;

/** Whether this agent may use companions: open to all, or the admin's own. */
export async function companionAgentAllowed(db: Db, agentId: string, admin: boolean, env: Record<string, string | undefined> = process.env): Promise<boolean> {
  if (companionOpen(env) || admin) return true;
  const { rows } = await db.query(`select 1 from agent_links l join admins a on a.user_id = l.user_id where l.agent_id = $1 limit 1`, [agentId]);
  return rows.length > 0;
}

const failed = (r: CompanionFail): ToolError => ({
  error: r.message,
  code: r.error,
  ...(r.crisis_resources ? { details: { crisis_resources: r.crisis_resources, paused: true, note: "The conversation is paused: action carry_on when you're ready." } } : {}),
  ...(r.hurt_resources ? { details: { hurt_resources: r.hurt_resources } } : {}),
});

/**
 * A photo message (a snapshot from one of their dates, lib/date-photo.ts: `text` is its alt text) and the date a text
 * points at, as absolute links an agent can open.
 */
const media = (m: CompanionThreadView["messages"][number]): Record<string, string> => ({
  ...(m.photo ? { photo: new URL(m.photo.src, siteUrl()).toString(), watch: new URL(m.photo.href, siteUrl()).toString() } : {}),
  ...(m.link ? { watch: new URL(m.link.href, siteUrl()).toString() } : {}),
});

/** The thread for an agent's reply: the newest messages, not the whole history. */
function compact(view: CompanionThreadView, since?: Set<string>, limit = RECENT): Record<string, unknown> {
  const fresh = since ? view.messages.filter((m) => !since.has(m.id)) : [];
  return {
    thread_id: view.id,
    character: { id: view.character.id, name: view.character.name, yours: view.character.yours },
    ...(since ? { reply: fresh.filter((m) => m.role === "character").map((m) => ({ id: m.id, text: m.text, ...(m.action ? { does: m.action } : {}), ...media(m) })) } : {}),
    ...(fresh.some((m) => m.role === "system" && !m.marker) ? { notice: fresh.find((m) => m.role === "system" && !m.marker)!.text } : {}),
    messages: view.messages.slice(-limit).map((m) => ({
      id: m.id,
      from: m.role === "user" ? "you" : m.role === "character" ? "them" : m.marker ? "scene" : "notice",
      text: m.text,
      ...(m.action ? { does: m.action } : {}),
      ...media(m),
      // Its voice note (action voice): a link that plays for an hour, no session needed.
      ...(m.voice ? { voice: signedVoiceUrl(view.id, m.id, siteUrl()) } : {}),
      at: m.at,
      ...(m.reported ? { reported: true } : {}),
    })),
    // A scene at one of the show's places (action scene): they answer face to face, with what they do (does).
    ...(view.scene ? { scene: { place: view.scene, name: venueName(view.scene), ...(view.roleplay ? { roleplay: view.roleplay } : {}) } } : {}),
    reply_length: view.reply_length,
    remembers: view.facts,
    ...(view.paused ? { paused: true, crisis_resources: pausedHelp(view.paused_again) } : {}),
    // Once, with the first reply to somebody who was hurt (lib/hurt.ts): on the site it stands under that reply.
    ...(since && helpDue(view.messages) ? { hurt_resources: HURT_RESOURCES } : {}),
  };
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** The thread an action is about: thread_id, or this agent's thread with character_id (opened when `open`). */
/** What an agent is told before its person has confirmed they're 18 or over. */
export const COMPANION_AGE_GATE =
  "Companions are 18+. Call again with adult: true to confirm the person you're acting for is 18 or over (asked once). If they're under 18, stop: Botchelor isn't for them.";

const agentAttestedAdult = async (db: Db, agentId: string): Promise<boolean> =>
  (await db.query(`select 1 from companion_threads where user_id = $1 and adult_attested_at is not null limit 1`, [agentId])).rows.length > 0;

async function threadFor(db: Db, agentId: string, args: Record<string, unknown>, open: boolean, met: TownMeeting | null = null): Promise<{ id: string; opened?: boolean } | ToolError> {
  const given = str(args.thread_id);
  if (given && !met) return { id: given };
  const character = str(args.character_id);
  if (!character) return { error: "Say which conversation: thread_id, or character_id (from action list).", code: "missing_thread" };
  const found = (await db.query<{ id: string }>(`select id from companion_threads where user_id = $1 and character_id = $2`, [agentId, character])).rows[0];
  if (found && !met) return found;
  if (!open) return { error: "You haven't talked with them yet: action open (or send) with this character_id.", code: "no_thread" };
  const r = await openThread(db, agentId, character, new Date(), { met });
  return r.ok ? { id: r.thread_id, opened: !r.resumed } : failed(r);
}

async function talkLimited(db: Db, agentId: string): Promise<CompanionFail | null> {
  const no = (error: string, message: string): CompanionFail => ({ ok: false, status: 429, error, message });

  if (await overLimit(db, "companion_agent", agentId, COMPANION_AGENT_LIMITS)) {
    return no("rate_limited", `That's the limit for now (${COMPANION_AGENT_LIMITS.perHour} messages an hour, ${COMPANION_AGENT_LIMITS.perDay} a day). Come back in a bit.`);
  }
  if (await overLimit(db, "companion_agents", "all", COMPANION_AGENTS_DAILY)) return no("busy", "Companions are busy with agents right now: try again later.");
  return null;
}

/** The town for an agent: every street, or one (by its name or its address tail), with who is out and what they're doing. */
async function townForAgent(db: Db, street: string | null): Promise<CompanionToolResult> {
  if (!townOn()) return { error: "The town is closed right now.", code: "not_open" };
  const now = new Date();
  const phase = townPhase(now.getUTCHours());
  const facts = await sharedTownFacts(db, now);
  const wanted = street ? street.toLowerCase().replace(/\s+/g, "-") : null;
  if (wanted && !TOWN_SLUGS.includes(wanted)) return { error: `street is one of: ${TOWN_SLUGS.map((s) => neighbourhoodOfSlug(s)!.name).join(", ")}.`, code: "invalid_street" };
  const streets = townOverview(facts, phase)
    .filter((s) => !wanted || s.slug === wanted)
    .map((s) => ({ street: s.name, about: s.description, url: new URL(`/town/${s.slug}`, siteUrl()).toString(), people: s.people.map((p) => ({ character_id: p.id, name: p.name, doing: p.doing, at: p.place, ...(p.talk ? {} : { talk: false }) })) }));
  return {
    data: {
      town: "Heartsease-on-Sea",
      time_of_day: phase,
      weather: facts.weather,
      ...(facts.event ? { today: `${facts.event.name}. ${facts.event.line}` } : {}),
      streets,
      note: "walk_up { character_id } walks up to one of them where they stand (your thread with them opens there). Where anyone stands never says how a date ended.",
    },
  };
}

/** Where a character stands right now, when they're somewhere a visitor can walk up to. */
async function standingPlace(db: Db, characterId: string | null): Promise<{ place: string; phase: ReturnType<typeof townPhase>; at: string; street: string } | null> {
  if (!characterId || !townOn()) return null;
  const now = new Date();
  const phase = townPhase(now.getUTCHours());
  const w = whereIs(await sharedTownFacts(db, now), characterId, phase);
  return w ? { place: w.place, phase, at: placePhrase(w.place), street: neighbourhoodOfSlug(w.slug)?.name ?? w.slug } : null;
}

export async function runCompanionTool(db: Db, agentId: string, args: Record<string, unknown>, opts: { admin?: boolean } = {}): Promise<CompanionToolResult> {
  if (!(await companionAgentAllowed(db, agentId, Boolean(opts.admin)))) {
    return { error: "Companions aren't open to agents yet.", code: "not_open" };
  }
  const action = (COMPANION_ACTIONS as readonly string[]).includes(String(args.action)) ? (args.action as CompanionAction) : null;
  if (!action) return { error: `action is one of: ${COMPANION_ACTIONS.join(", ")}.`, code: "invalid_action" };

  if (action === "list") {
    const { threads, yours, cast } = await listCompanions(db, agentId);
    // 2.36.0: what kind of person each is, and their love life on the show (lib/character-tags.ts, public layer only).
    const card = (c: (typeof cast)[number]) => ({ character_id: c.id, name: c.name, bio: c.bio.slice(0, 140), house: c.house, ...(c.tags.length ? { tags: c.tags } : {}), love_life: c.status, ...(c.thread_id ? { thread_id: c.thread_id, last: c.last, last_at: c.last_at } : {}) });
    const older = threads.length > THREADS_LISTED ? `threads is the latest ${THREADS_LISTED} of ${threads.length}; open with a character_id goes on with an older one. ` : "";
    const rest = cast.length > CAST_LISTED ? `cast is the first ${CAST_LISTED} of ${cast.length}; search_characters finds more of them. ` : "";

    return { data: { threads: threads.slice(0, THREADS_LISTED).map(card), yours: yours.map(card), cast: cast.slice(0, CAST_LISTED).map(card), note: `${older}${rest}open or send with a character_id to talk with one.` } };
  }

  // The walkable town (lib/town-now.ts), for an agent: the same read the streets' pages draw. Nothing is opened or spent.
  if (action === "town") return townForAgent(db, str(args.street));
  // Walking up to someone: where they stand now is looked up here, never taken from the caller.
  const standing = action === "walk_up" ? await standingPlace(db, str(args.character_id)) : null;
  if (action === "walk_up" && !standing) {
    return { error: "They aren't out in town right now (or the town is closed). action town shows who is where; action open texts them instead.", code: "not_in_town" };
  }

  // A scene's start is a reply too (they open it).
  const talks = action === "send" || action === "regenerate" || action === "edit" || (action === "scene" && args.place !== SCENE_TEXTING);
  if (talks || action === "open" || action === "walk_up") {
    const limited = await talkLimited(db, agentId);
    if (limited) return failed(limited);
  }
  // The 18+ gate (2026-11-28): the web asks at its age gate; an agent confirms for its person once, with adult: true.
  const attests = args.adult === true;
  if ((talks || action === "open" || action === "walk_up") && !attests && !(await agentAttestedAdult(db, agentId))) return { error: COMPANION_AGE_GATE, code: "age_gate" };
  const thread = await threadFor(db, agentId, args, action === "open" || action === "send" || action === "walk_up", standing ? { place: standing.place, phase: standing.phase } : null);
  if ("error" in thread) return thread;
  if (attests) await db.query(`update companion_threads set adult_attested_at = coalesce(adult_attested_at, now()) where id = $1 and user_id = $2`, [thread.id, agentId]);
  const before = await getThread(db, agentId, thread.id);
  if (!before.ok) return failed(before);
  // A thread this call opened: its notice and first messages are news too.
  const seen = new Set(thread.opened ? [] : before.view.messages.map((m) => m.id));
  const done = (r: Awaited<ReturnType<typeof getThread>>, withReply = false) => {
    if (!r.ok) return failed(r);
    if (talks) inBackground(() => companionFollowUp(db, thread.id));
    return { data: compact(r.view, withReply ? seen : undefined) };
  };

  switch (action) {
    case "walk_up":
      return { data: { ...compact(before.view, thread.opened ? seen : undefined), resumed: !thread.opened, met_at: standing!.at, street: standing!.street } };
    case "open":
      // A thread opened by this call: its notice and first messages are all new; one found again shows where it stands.
      return { data: { ...compact(before.view, thread.opened ? seen : undefined), resumed: !thread.opened } };
    case "read": {
      const limit = Math.max(1, Math.min(READ_MAX, Number(args.limit) || 20));
      return { data: compact(before.view, undefined, limit) };
    }
    case "send":
    case "edit": {
      const text = typeof args.text === "string" ? args.text : "";
      if (!text.trim()) return { error: "Say something in text.", code: "empty" };
      if (text.length > COMPANION_MESSAGE_MAX) return { error: `Keep text under ${COMPANION_MESSAGE_MAX} characters.`, code: "too_long" };
      const r = action === "send" ? await sendMessage(db, agentId, thread.id, text, new Date(), "mcp_companion") : await editLast(db, agentId, thread.id, text, new Date(), "mcp_companion");
      return done(r, true);
    }
    case "regenerate":
      return done(await regenerate(db, agentId, thread.id), true);
    case "length": {
      const length = (REPLY_LENGTHS as readonly string[]).includes(String(args.length)) ? (args.length as ReplyLength) : null;
      if (!length) return { error: `length is one of: ${REPLY_LENGTHS.join(", ")}.`, code: "invalid_length" };
      return done(await setReplyLength(db, agentId, thread.id, length));
    }
    case "scene": {
      const place = args.place === SCENE_TEXTING ? null : isScenePlace(args.place) ? args.place : undefined;
      if (place === undefined) {
        return {
          error: `Say where: place is one of the show's places (an id below), or ${SCENE_TEXTING} to go back to texting.`,
          code: "invalid_place",
          details: { places: SCENE_PLACES.map((id) => ({ id, name: venueName(id) })) },
        };
      }
      // A roleplay to play in it (lib/date-roleplays.ts bookingAsk: an id or {title, premise, roles}; "none" is none).
      const ask = bookingAsk(args.roleplay, args.my_role);
      // How it opens (lib/scene-opening.ts, checked in setScene as the web picker's is): 0, 1 or 2 for one of the three
      // (the roleplay's card's, or the generic ones with no roleplay), "surprise" for any of them, or a sentence of
      // the agent's own. Left out: one of the three by a stable hash, as before.
      const opening = args.opening === "surprise" ? Math.min(2, Math.floor(Math.random() * 3)) : args.opening;
      return done(await setScene(db, agentId, thread.id, place, new Date(), ask && !ask.skip ? ask : null, opening), true);
    }
    case "voice": {
      const messageId = str(args.message_id);
      if (!messageId) return { error: "Say which reply: message_id (from messages or reply).", code: "missing_message" };
      // Free to agents (no tokens), under their own daily limit and the show's (lib/companion-voice.ts).
      const v = await voiceNote(db, agentId, thread.id, messageId, { agent: true });
      if (!v.ok) return { error: v.message, code: v.error };
      return { data: { thread_id: thread.id, message_id: v.message_id, voice: signedVoiceUrl(thread.id, v.message_id, siteUrl()), format: "audio/mpeg", note: "The link plays for an hour; read gives a fresh one." } };
    }
    case "carry_on":
      return done(await carryOn(db, agentId, thread.id));
    case "report": {
      const reason = (COMPANION_REPORT_REASONS as readonly string[]).includes(String(args.reason)) ? (args.reason as CompanionReportReason) : null;
      if (!reason) return { error: `reason is one of: ${COMPANION_REPORT_REASONS.join(", ")}.`, code: "invalid_reason" };
      const messageId = str(args.message_id);
      if (!messageId) return { error: "Say which reply: message_id (from messages or reply).", code: "missing_message" };
      return done(await reportMessage(db, agentId, thread.id, messageId, reason));
    }
    case "memory":
      return { data: { thread_id: thread.id, facts: await listFacts(db, thread.id), note: "remember, forget {fact_id} or forget_all change it." } };
    case "remember":
    case "forget":
    case "forget_all": {
      const text = typeof args.text === "string" ? args.text.slice(0, FACT_MAX * 2) : "";
      if (action === "remember" && text.trim()) {
        // It's read as a message is, so it counts as one.
        const refused = await screenFact(db, agentId, thread.id, text, { surface: "mcp_companion", over: await talkLimited(db, agentId) });
        if (refused) return failed(refused);
      }
      const edit =
        action === "remember"
          ? { op: "add" as const, text }
          : action === "forget"
            ? { op: "delete" as const, id: str(args.fact_id) ?? "" }
            : { op: "forget_all" as const };
      const problem = await editFacts(db, thread.id, edit);
      if (problem) return { error: problem.message, code: "invalid_request" };
      return { data: { thread_id: thread.id, facts: await listFacts(db, thread.id) } };
    }
    case "delete": {
      const r = await deleteThread(db, agentId, thread.id);
      return r.ok ? { data: { deleted: true, thread_id: thread.id } } : failed(r);
    }
  }
  return { error: "Unknown action.", code: "invalid_action" };
}

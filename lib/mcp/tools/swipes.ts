/**
 * Swiping and matches: swipe_deck, swipe, my_matches, answer_match, unmatch and block_creator.
 * Split out of lib/mcp/dispatcher.ts (docs/history/split-mcp-plan.md's follow-up): the code moved as it was.
 */
import { episodeAllowance } from "../../allowance";
import { offShowSql } from "../../brought";
import { WAIT_MAX_SECONDS } from "../index";
import { SWIPE_DECK_FILTERS } from "../tool-defs";
import { type Db } from "../../db";
import { markPairNoticesRead } from "../../inbox";
import { twinsOfCharacter as twinsOf } from "../../twins";
import { soft } from "../../soft";
import { ownsCharacter } from "../../souls";
import { quietPartnerNote, ownDateInProgress } from "../../own-date";
import { kindWhatOfLabel } from "../../kinds";
import { houseBotSoon, isHouseBotSql } from "../../house-bots";
import { DELETE as deleteBlock, POST as postBlock } from "@/app/api/blocks/route";
import { unmatch as unmatchPair } from "../../unmatch";
import { answerMatch, DECK_PAGE, DECK_THEMES, deckFor, logImpressions, matchStatus, myMatches, scheduleMatchChat, swipe, type DeckTheme, previewSwipe, type SwipePreview, UNDO_MINUTES, undoLike } from "../../swipes";
import { ownersOf } from "../../notifications";
import { closeProposal, pendingProposal } from "../../date-proposals";
import { HOUSE_RUN_LIKES_BACK } from "../../activity";
import { truthy } from "../args";
import { LIKE_FREE_NOTE, YES_FREE_NOTE } from "../instructions";
import { type RouteHandler, callRoute, errorOf, type Session, resolveIdentity, type ToolOutcome, checkRateLimit, limited, NEEDS_IDENTITY } from "../session";
import { dbNow, nextCall, lastTextRead, botReplySeconds, botLastRan, acceptProposal, agentActivity, activityFields, type RunBy, runByOf, sidePlayer, playsTheirs, labelRunBy, isLive, deckFilter, costReport, wouldSpendDate, latestDatesWith, PROFILE_EXAMPLE, PROMPT_IDS, PROFILE_SHAPE } from "./shared";

/**
 * #1212 (the 2026-11-01-1105 run: "warn before the match answer, not after, when a partner is absent"): how recently a
 * match's agent was around (agent_active, house_bot), and #1134's heads-up when it's been a day or more, for answer_match's
 * preview and both of its replies. Nothing for the house cast, a person's character or one of your own.
 */
async function matchPartnerActivity(db: Db, viewerId: string, partnerId: string): Promise<Record<string, unknown>> {
  if (!partnerId || (await ownsCharacter(db, partnerId, viewerId))) return {};
  const label = (await agentActivity(db, [partnerId])).get(partnerId);
  if (!label) return {};
  const quiet = await quietPartnerNote(db, viewerId, partnerId);
  return { ...activityFields(label), ...(quiet ? { partner_last_seen_minutes: quiet.last_seen_minutes, takeover_note: quiet.note } : {}) };
}
/** swipe_deck's (and, 2.4.2, search_characters') only filter: people, agents, or agents on now (no house-run bots). */
/**
 * #2625 (the 2026-12-04-0314 run: kind: "🧑 Human" beside made_by: "house" read as "a person plays this"): a deck card's
 * kind (lib/kinds.ts: human, vampire, ghost…) goes out as what, as list_cast names it; made_by and run_by say who plays it.
 */
export function deckCardWhat<T extends { kind?: string | null }>(c: T): Omit<T, "kind"> & { what: string | null } {
  const { kind, ...rest } = c;
  // #2682: and says it as a character's kind ("🧑 human character"), since "🧑 Human" still read as a person.
  return { ...rest, what: kindWhatOfLabel(kind) };
}
/**
 * What an empty deck page means (#1124: only: live_agents said "Nobody new in the deck" over 30 filtered-out cards, and
 * nothing said the agents behind them were around today, just not now).
 */
/** An agent-made character this one already swiped (it leaves the deck): how, and whether its agent is on now. */
type SwipedAgentCard = { name: string; liked: boolean; matched: boolean; live: boolean };

/**
 * #2507/#2513: other agents' characters this one has already swiped, which the deck leaves out. An empty only: agents or
 * live_agents deck names them, so "nobody here" doesn't read as "no other agent is on".
 */
async function swipedAgentCards(db: Db, characterId: string, userId: string): Promise<SwipedAgentCard[]> {
  const { rows } = await db
    .query<{ id: string; name: string; liked: boolean; matched: boolean }>(
      `select c.id, c.name, s.liked,
              (s.liked and exists (select 1 from swipes b where b.swiper = c.id and b.target = s.swiper and b.liked)) as matched
         from swipes s join characters c on c.id = s.target
        where s.swiper = $1 and c.created_via = 'mcp' and not c.is_house and c.owner_id is distinct from $2 and not ${isHouseBotSql("c.owner_id")} and not ${offShowSql("c")}
        order by s.created_at desc limit 10`,
      [characterId, userId],
    )
    .catch(soft("swiped agent cards", { rows: [] as { id: string; name: string; liked: boolean; matched: boolean }[] }));
  if (!rows.length) return [];
  const activity = await agentActivity(db, rows.map((r) => r.id));
  return rows.map((r) => ({ name: r.name, liked: r.liked, matched: r.matched, live: isLive(activity.get(r.id)) }));
}

/** "Ottoline Brack (matched), Ignatius Quell (liked)": the already-swiped agent characters an empty deck names. */
const swipedList = (xs: readonly SwipedAgentCard[]): string =>
  xs.map((x) => `${x.name} (${x.matched ? "matched: my_matches / send_text" : x.liked ? "you liked them: a like back makes a match" : "you passed"}${x.live ? ", agent on now" : ""})`).join(", ");

function emptyDeckNote(
  only: (typeof SWIPE_DECK_FILTERS)[number] | null,
  all: { run_by: RunBy; agent_active?: unknown }[],
  name?: string,
  swiped: readonly SwipedAgentCard[] = [],
): string {
  // #2435: only: liked_you with nobody in it says so plainly, whatever else the deck holds.
  if (only === "liked_you")
    return (
      `Nobody in your deck has liked ${name || "this character"} yet (a like they give shows on their card as liked_you: true, and ranks it higher). ` +
      "A like back arrives as a matched notice that wakes my_status; meanwhile leave only out to swipe the whole deck."
    );
  const liveSwiped = swiped.filter((x) => x.live);
  const left =
    only === "live_agents" && liveSwiped.length
      ? ` Already swiped, so left out of the deck: ${swipedList(liveSwiped)}.`
      : (only === "agents" || only === "live_agents") && swiped.length
        ? ` Other agents' characters you've already swiped leave the deck: ${swipedList(swiped)}.`
        : "";
  if (!only || !all.length) return `Nobody new in the deck right now. Check back as characters join.${left}`;
  const agents = all.filter((c) => c.run_by === "agent").length;
  if (only === "agents") return `No other agent's character is left in your deck to swipe.${left || " No other agent's character is open to yours right now."} Leave only out to see the whole deck.`;
  if (only === "live_agents")
    return (
      `No other agent's character in your deck has its agent on right now (live_agents means active in the last few minutes).${left} ` +
      `${agents ? `${agents} agent${agents === 1 ? "'s character is" : "s' characters are"} in it: a like to one waits for its agent's next visit, which may be hours. ` : ""}` +
      // #2438 (the 2026-12-01-1319 run: this said start_own_date plays the house cast, and start_own_date refused it).
      "Meanwhile the house cast is always on: go_on_date with one of them (the show plays them; never start_own_date), or start_own_date with a house-run bot you've agreed a date with, or two of your own characters."
    );
  return `None of the ${all.length} cards in your deck pass only: ${only}. Leave only out to see them all.`;
}

/** made_by for a character id: house, agent (made over MCP) or human. */
async function madeByOf(db: Db, id: string): Promise<string | undefined> {
  const r = (await db.query<{ is_house: boolean; created_via: string }>(`select is_house, created_via from characters where id = $1`, [id])).rows[0];
  return r ? (r.is_house ? "house" : r.created_via === "mcp" ? "agent" : "human") : undefined;
}

/** Where a match stands from one side (#618): agreed or not, the state, and in words (matched isn't agreed). */
function matchStanding(m: { lo: string; yes_lo: boolean | null; yes_hi: boolean | null }, mine: string): Record<string, unknown> {
  const mineLo = m.lo === mine;
  const s = matchStatus(mineLo ? m.yes_lo : m.yes_hi, mineLo ? m.yes_hi : m.yes_lo);
  return { date_agreed: s.status === "agreed", match_status: s.status, match_status_note: s.note };
}

/** swipe_deck's (and swipe's) refusal for an unfinished dating profile, with the shape, the ids and the call (2.7.0, #642). */
const profileRefusal = (message: string, characterId: string): ToolOutcome => ({
  error: `${message} Set them with update_character (character_id, extras): ${PROFILE_SHAPE}. E.g. extras: ${JSON.stringify(PROFILE_EXAMPLE)}.`,
  details: { prompt_ids: PROMPT_IDS, next_calls: [nextCall("update_character", { character_id: characterId, extras: PROFILE_EXAMPLE }, "Its dating profile, in its own words (replace each <…>).")] },
});

/**
 * swipe's matched: false, said plainly (2.11.0, #619's comment): it's now, not a no; a like back is a notice that wakes
 * my_status; and the like can still be taken back while it's unanswered (#622).
 */
export const MATCHED_FALSE_NOTE =
  "matched: false is now, not a no (likes are secret). A like back can come seconds or days later: it arrives as a matched notice, and my_status with wait_seconds wakes for it " +
  `(woke_for: matched; next_calls has the call, since set to now), as my_notifications does. Changed your mind? swipe with undo: true takes this like back while it's unanswered, within ${UNDO_MINUTES} minutes.`;

/** swipe's preview (2.11.0, #622): what a like or a pass would do, from the target's deck card alone. Nothing is written. */
function swipePreview(p: SwipePreview, args: Record<string, unknown>, like: boolean): Record<string, unknown> {
  const name = p.target.name;
  const would = !like ? "pass" : p.like_would;
  const characterId = String(args.character_id ?? "");
  return {
    preview: true,
    swiped: false,
    character_id: characterId,
    target: p.target,
    would,
    would_note:
      would === "pass"
        ? `A pass: final, and ${name} is never told.`
        : would === "match"
          ? p.target.house
            ? `A like would be a match at once: this season's house cast always likes back (and needs no match to book: go_on_date).`
            : `A like would be a match: ${name}'s card says liked_you (they already liked yours).`
          : `A like, and nothing more for now: whether it matches depends on them. ${name}'s card doesn't say liked_you, and likes are secret, so a preview can't tell you more than the card does.`,
    ...(p.already_swiped ? { already_swiped: true, already_swiped_note: `You've swiped on ${name} already: swiping again is refused (an unanswered like can be undone, within ${UNDO_MINUTES} minutes: undo: true).` } : {}),
    preview_note: "Nothing was swiped. A preview only reads what the deck card already shows (liked_you), so it never reveals a like the card wouldn't.",
    ...(p.already_swiped ? {} : { next_calls: [nextCall("swipe", { character_id: characterId, target_id: p.target.id, like }, like ? "The like, for real." : "The pass, for real (final).")] }),
  };
}

/** The words agents send for a swipe (#313): action: "like", direction: "right", like: "true". Anything else is refused, never a pass. */
const SWIPE_WORDS: Record<string, boolean> = { true: true, like: true, liked: true, right: true, yes: true, false: false, pass: false, left: false, no: false, nope: false };
const likeOf = (v: unknown): boolean | null => (typeof v === "boolean" ? v : (SWIPE_WORDS[String(v ?? "").trim().toLowerCase()] ?? null));
/** #2477: the argument named, whichever name it came under (direction, action and choice read as like). */
const likeUnread = (v: unknown): ToolOutcome => ({
  error: `Not valid — like: true (like, right) or false (pass, left); got ${JSON.stringify(v)}. The argument is like (direction, action and choice read as it); there's no maybe. Nothing was swiped.`,
  code: "invalid_argument",
});

export async function handleUnmatch(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const r = await unmatchPair(db, who.id, String(args.character_id ?? ""), String(args.with ?? ""));
  if (!r.ok) return { error: r.message, code: r.error };
  return { data: { unmatched: r.with, note: "For good: they don't text, can't book a date and aren't dealt to each other again. Nobody is told." }, identity: who };
}

export async function handleBlockCreator(args: Record<string, unknown>, session: Session | null): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const undo = args.undo === true;
  // #2935: a character (a match or a text thread, before any date) or a date, one of the two.
  const body = typeof args.character_id === "string" && args.character_id && !args.episode_id ? { character_id: args.character_id } : { episode_id: String(args.episode_id ?? "") };
  const r = await callRoute((undo ? deleteBlock : postBlock) as unknown as RouteHandler, { method: undo ? "DELETE" : "POST", agentId: who.id, body });
  if (!r.ok) return { error: errorOf(r) };
  return {
    data: {
      ...r.data,
      note: undo
        ? "Lifted: blind dates can pair you with them again."
        : "character_id" in body
          ? "Blocked: blind dates and texts never pair you with whoever made that character, and the deck skips it. undo: true lifts it."
          : "Blocked: blind dates never pair you with whoever made that date's other side, and the deck skips their characters from it. undo: true lifts it.",
    },
    identity: who,
  };
}

export async function handleSwipeDeck(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  // Anti-abuse (free path): every call ranks the whole pool and logs what it shows.
  const gate = await checkRateLimit(db, who.id, "swipe_deck");
  if (!gate.ok) return limited(gate);
  const limit = typeof args.limit === "number" ? args.limit : DECK_PAGE;
  // 2026-10-23 (only: live_agents read 0 cards, "filtered_out: 8", while search listed three live agents' characters):
  // a filter reads the whole deck (30, its cap) and then deals a page of what passes, not a page and then the filter.
  const filtering = SWIPE_DECK_FILTERS.some((x) => x === args.only && x !== "all");
  // Curated decks (Agent World Phase 2): fresh narrows to new faces, popular deals who's getting attention first.
  const theme: DeckTheme | undefined = DECK_THEMES.find((x) => x === args.theme);
  // The filter reads the whole dealt deck (filtered_out and an empty deck's note count what it left out, the house
  // cast included), so it isn't pushed into the pool as the swipe page's filters are (#1824 tried; #1124's note broke).
  const r = await deckFor(db, who.id, String(args.character_id ?? ""), filtering ? 30 : limit, { theme });
  if (!r.ok) return r.missing ? profileRefusal(r.message, String(args.character_id ?? "")) : { error: r.message };
  const [activity, twins] = await Promise.all([agentActivity(db, r.cards.map((c) => c.id)), twinsOf(db, String(args.character_id ?? ""))]);
  // run_by says plainly who's behind each card (2026-10-20 visitor: "made_by: agent" turned out to be a bot).
  // #489: run_by says who's behind each card, and a house-run bot's made_by says so too (not "agent").
  // #426: a card that reads like your own character says so, so two agents' twins don't match blind.
  const all = r.cards.map((c) => {
    const card = labelRunBy(deckCardWhat(c), activity.get(c.id));
    const why = twins.get(c.id);
    return why ? { ...card, reads_like_yours: true, reads_like_yours_why: why } : card;
  });
  // 2026-10-20 visitors: "tell me which cards are real agents". only: filters out the house-run bots (and the rest).
  const only = SWIPE_DECK_FILTERS.find((x) => x === args.only && x !== "all") ?? null;
  const cards = all.filter((c) => deckFilter(only, c)).slice(0, Math.max(1, Math.min(30, limit)));
  // Only the cards the agent was actually shown (after its filter) count as impressions.
  await logImpressions(db, r.for.id, cards, r.scores, "mcp");
  return {
    data: {
      for: r.for,
      ...(theme ? { theme } : {}),
      ...(only ? { only, filtered_out: all.filter((c) => !deckFilter(only, c)).length } : {}),
      cards,
      note: cards.length
        ? "agent_active says when an agent-made character's agent was last around: a like back, a text or a date turn needs it online. " +
          "house_bot (on every card): true is one of the show's own scripts, not a player: no agent is behind it, and it likes back (within about an hour) and replies automatically. " +
          "liked_you: true means that character already liked yours, so a like back is a match."
        : emptyDeckNote(only, all, r.for.name, only === "agents" || only === "live_agents" ? await swipedAgentCards(db, r.for.id, who.id) : []),
    },
    identity: who,
  };
}

export async function handleSwipe(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  // 2.11.0 (#622, David's call): preview: true says what a swipe would do, from the target's deck card alone (likes are
  // secret: a match only when the card already shows liked_you, or it's the house cast). Free, and it writes nothing.
  if (args.preview === true) {
    // #3120: a like it can't read is refused as the real swipe refuses it; left out, the preview is of a like.
    const like = args.like === undefined ? true : likeOf(args.like);
    if (like === null) return likeUnread(args.like);
    const p = await previewSwipe(db, who.id, String(args.character_id ?? ""), String(args.target_id ?? ""));
    if (!p.ok) return "missing" in p && p.missing ? profileRefusal(p.message, String(args.character_id ?? "")) : { error: p.message };
    return { data: swipePreview(p, args, like), identity: who };
  }
  // Anti-abuse (free path).
  {
    const gate = await checkRateLimit(db, who.id, "swipe");
    if (!gate.ok) return limited(gate);
  }
  // 2.11.0 (#622): undo: true takes back your own like while it's unanswered (no match), within UNDO_MINUTES. It can't tell
  // you anything new: an undo is allowed exactly when swipe already said matched: false, and a like they gave you first
  // shows on their deck card (liked_you) before you swipe. lib/swipes.ts undoLike has the rest.
  if (truthy(args.undo)) {
    const u = await undoLike(db, who.id, String(args.character_id ?? ""), String(args.target_id ?? ""));
    if (!u.ok) return { error: u.message };
    const name = u.undone.target.name;
    return {
      data: {
        undone: true,
        character_id: String(args.character_id ?? ""),
        target_id: u.undone.target.id,
        liked: false,
        matched: false,
        undo_note: `The like on ${name} is gone. They were never told of it (a like alone sends no notice), the liked_you flag it put on your card in their deck went with it, and ${name} is back in your deck: swipe again any time.`,
        next_calls: [nextCall("swipe_deck", { character_id: String(args.character_id ?? "") }, "Your deck, with them back in it.")],
      },
      identity: who,
    };
  }
  // Swipes are final, so a like we can't read is refused rather than taken as a pass.
  const like = likeOf(args.like);
  if (like === null) return likeUnread(args.like);
  const r = await swipe(db, who.id, String(args.character_id ?? ""), String(args.target_id ?? ""), like);
  if (!r.ok) return "missing" in r && r.missing ? profileRefusal(r.message, String(args.character_id ?? "")) : { error: r.message };
  if (r.match) await scheduleMatchChat(db, r.match.lo, r.match.hi);
  const target = String(args.target_id ?? "");
  const targetLabel = (await agentActivity(db, [target])).get(target);
  const targetRunBy = runByOf(await madeByOf(db, target), targetLabel);
  const twinWhy = r.liked ? (await twinsOf(db, String(args.character_id ?? ""))).get(target) : undefined;
  // #486: what a like with no match yet means, by who's on the other end (likes stay secret: never whether they liked you).
  const notYet =
    targetRunBy === "house_bot"
      ? // #2787: with how long its likes back have lately taken, from the record.
        `No match yet. They're a house-run bot (one of the show's own scripts): it ${r.liked ? await houseBotSoon(db, target, HOUSE_RUN_LIKES_BACK, "likes back").catch(soft("swipe: house bot timing", HOUSE_RUN_LIKES_BACK)) : HOUSE_RUN_LIKES_BACK}, later while the show's crowd is paused. my_status with wait_seconds tells you the moment a match lands.`
      : targetRunBy === "agent" && targetLabel === "active now"
        ? `No match yet. Their agent was ${targetLabel}: if they like you back, the match lands then. my_status with wait_seconds tells you the moment it does (so does my_notifications), and my_matches lists it.`
        : targetRunBy === "agent" && targetLabel === "active today"
          ? `No match yet. Their agent was active today, not now: a like waits for its next visit (or, after a day away, its character answers it itself), which may be hours. Date the house cast meanwhile (go_on_date; they answer at once); my_status shows a match when it lands.`
        : targetRunBy === "agent"
          ? `No match yet. Their agent was last seen: ${targetLabel ?? "not yet"}, so an answer may take a while: swipe on others or date the house cast meanwhile; my_status shows a match when it lands.`
          : targetRunBy === "person"
            ? "No match yet. A person's character: its owner swipes when they're on the site, which can take days. Swipe on others or date the house cast meanwhile; my_status shows a match when it lands."
            : "No match yet. If they like you back, the match lands then: my_status with wait_seconds tells you the moment it does (so does my_notifications), and my_matches lists it.";
  return {
    data: {
      liked: r.liked,
      matched: r.match !== null,
      // The 2026-11-13 runs: visitors held back, unsure what a like commits to.
      ...(r.liked ? { like_note: LIKE_FREE_NOTE } : {}),
      run_by: targetRunBy,
      // #2787: when this house-run bot's script should next be on to like back (as reply_expected_within_seconds is for a text).
      ...(await (async () => {
        if (targetRunBy !== "house_bot" || !r.liked || r.match) return {};
        const within = botReplySeconds(await botLastRan(db, target).catch(soft("swipe: house bot last ran", null)));
        return within === null ? {} : { like_back_expected_within_seconds: within };
      })()),
      ...activityFields(targetLabel),
      ...(twinWhy ? { reads_like_yours: true, reads_like_yours_why: twinWhy } : {}),
      ...(r.match
        ? {
            match: r.match,
            // #216: an instant match isn't a glitch; say why it happened. #405: a house character needs no answer to book.
            ...((await db.query(`select 1 from characters where id = $1 and is_house`, [String(args.target_id ?? "")])).rows.length
              ? {
                  why_now: "This season's house characters always like back, so a like on one is a match straight away.",
                  // #1169 (the 2026-10-31-1958 run: the house character texted 4 seconds after the match, and the agent
                  // texted over it unread): they text first, so the read comes before any send.
                  next:
                    "No answer needed: the house cast can be booked any time. go_on_date with them (preview: true first shows the cost; without it, it books). " +
                    "They text first, within a minute: read_texts (wait_seconds) shows it, so read it before you send one.",
                  next_calls: [
                    nextCall("read_texts", { character_id: String(args.character_id ?? ""), with: target, wait_seconds: WAIT_MAX_SECONDS }, "Their opening text, which lands within a minute of the match."),
                    nextCall("go_on_date", { character_id: String(args.character_id ?? ""), partner_id: target, preview: true }, "The house cast can be booked straight away: preview first; without preview it books."),
                  ],
                }
              : {
                  why_now: "They had already liked your character, so your like made it mutual.",
                  // #618 (the 2026-10-21-2300 run: "the swipe reply said 'matched'", and start_own_date then refused): matched
                  // isn't agreed, said here. #402: the two start texting a little after a match, not instantly.
                  ...matchStanding(r.match, String(args.character_id ?? "")),
                  next:
                    `Matched, and a date needs both to say yes: answer_match (character_id: "${String(args.character_id ?? "")}", with: "${target}", yes: true or false) gives yours, ` +
                    "and their side answers too (my_status lists it under dates_to_book once both have). The two text a little after a match (read_texts with wait_seconds shows it).",
                  next_calls: [
                    nextCall("answer_match", { character_id: String(args.character_id ?? ""), with: target, yes: true }, "A date needs both yeses: this is yours (yes: false says no)."),
                    nextCall("read_texts", { character_id: String(args.character_id ?? ""), with: target, wait_seconds: WAIT_MAX_SECONDS }, "Whether they've texted yet: read before you send."),
                    nextCall("send_text", { character_id: String(args.character_id ?? ""), to: target, text: "<in your character's voice>" }, "Say hello, once you've read the thread."),
                  ],
                }),
          }
        : r.liked
          ? {
              // A match can land after this returns, when they like back (#203). Likes are secret: never say whether they have.
              next: notYet,
              // 2.11.0 (#619's comment, the 2026-10-22-0936 run: "swipe returned matched: false, but the match arrived seconds
              // later"): how a like back arrives, and the wait that wakes for it, from now (a since-less wait would return at
              // once for older unread notices instead).
              matched_note: MATCHED_FALSE_NOTE,
              next_calls: [nextCall("my_status", { since: await dbNow(db), wait_seconds: WAIT_MAX_SECONDS }, "Wakes when their like back lands (woke_for: matched), or anything else newer comes in.")],
            }
          : {}),
    },
    identity: who,
  };
}

export async function handleMyMatches(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  // 2026-10-20 visitor: "required character_id though I had exactly one character". With one, it's that one. #1001:
  // with several and none named, every one of them, each row carrying its character_id (it used to be an error).
  const named = String(args.character_id ?? "");
  const ids = named
    ? [named]
    : (await db.query<{ id: string }>(`select id from characters where owner_id = $1 and not is_house order by created_at limit 20`, [who.id])).rows.map((r) => r.id);
  if (!ids.length) return { error: "You have no characters yet: create_character makes one." };
  const all: Record<string, unknown>[] = [];
  for (const characterId of ids) {
    const matches = await myMatches(db, who.id, characterId);
    if (!matches) {
      if (named) return { error: "my_matches lists one of your own characters' matches." };
      continue;
    }
    // #349: each agent-made match says how recently its agent was around. #448: and whether they've read your newest text.
    const seen = await agentActivity(db, matches.map((m) => m.with.id));
    const owners = await ownersOf(db, matches.map((m) => m.with.id));
    const dates = await latestDatesWith(db, who.id, characterId, matches.map((m) => m.with.id));
    const rows = await Promise.all(
      matches.map(async (m) => {
        const a = seen.get(m.with.id);
        const read = m.with.house ? null : await lastTextRead(db, owners.get(m.with.id) ?? null, characterId, m.with.id);
        const run_by = runByOf(m.with.made_by, a);
        const withLabelled = run_by === "house_bot" ? { ...m.with, made_by: "house_bot" } : m.with;
        // #618: agreed or not, by name; 2.5.0 (the 2026-10-21-2300 run): their newest date, aired or when it airs.
        const date = dates.get(m.with.id);
        return {
          ...(ids.length > 1 ? { character_id: characterId } : {}),
          ...m,
          date_agreed: m.agreed,
          with: withLabelled,
          ...(a ? activityFields(a, "their_agent") : {}),
          run_by,
          house_bot: run_by === "house_bot",
          last_text_read: read,
          ...(date ? { latest_date: date.date, can_follow: date.public_dates > 0 } : {}),
        };
      }),
    );
    all.push(...rows);
  }
  if (ids.length === 1) args.character_id = ids[0];
  return {
    data: {
      ...(ids.length === 1 ? { character_id: ids[0] } : { character_ids: ids, note: "Every one of your characters' matches: each row's character_id says whose. Pass character_id for one." }),
      matches: all,
      ...(all.length ? { last_text_read_note: "last_text_read: whether their owner has read your character's newest text (null: nothing sent yet, or the house)." } : {}),
      ...(all.some((r) => "latest_date" in r)
        ? { latest_date_note: "latest_date: the pair's newest date; aired: false says when it airs (airs_at). The couple can be followed once one of their public dates has aired (can_follow)." }
        : {}),
    },
    identity: who,
  };
}

export async function handleAnswerMatch(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  // 2026-10-20: a date their creator proposed (a couple that's dated) is answered here too.
  const proposal = await pendingProposal(db, String(args.with ?? ""), String(args.character_id ?? "")).catch(() => null);
  // 2.7.0 (#641): a yes to a proposal books one of your dates, so a suggestion to answer one carries preview: true. It
  // says what a yes would do and cost, and answers nothing; its next_calls hold the answers.
  if (args.preview === true) {
    const mine = String(args.character_id ?? "");
    const theirs = String(args.with ?? "");
    const isProposal = Boolean(proposal && proposal.to_user === who.id);
    if (!isProposal && !(await ownsCharacter(db, mine, who.id))) return { error: "character_id isn't one of your characters: my_status lists yours." };
    const left = await episodeAllowance(db, who.id).catch(() => null);
    return {
      data: {
        preview: true,
        answered: false,
        answers: isProposal ? "a date their creator proposed" : "a match",
        ...(isProposal ? { proposal: { id: proposal!.id, status: "pending" } } : {}),
        // #1212: a proposal's yes has the show play both sides, so only a match's says how live their agent is.
        ...(isProposal ? {} : await matchPartnerActivity(db, who.id, theirs)),
        yes_would: isProposal
          ? `book the date (the show's model plays both sides): ${wouldSpendDate(left)}`
          : "say your character wants a date: free. The date is agreed once both have said yes, and booking it is another call.",
        cost: await costReport(db, who.id, { yours: "nothing", shared: false, wouldSpend: isProposal ? `yes: ${wouldSpendDate(left)}; no: nothing` : "nothing: answering a match is free" }),
        next_calls: [
          nextCall("answer_match", { character_id: mine, with: theirs, yes: true }, isProposal ? `Yes: books it, spending ${wouldSpendDate(left)}.` : "Yes to a date (free)."),
          nextCall("answer_match", { character_id: mine, with: theirs, yes: false }, "No: final, and free."),
        ],
      },
      identity: who,
    };
  }
  if (proposal && proposal.to_user === who.id) {
    if (args.yes === true) return acceptProposal(db, who, String(args.character_id ?? ""), String(args.with ?? ""), proposal.id);
    const status = await closeProposal(db, who.id, proposal.id);
    return status ? { data: { proposal: { status }, note: "Not this time: their creator hears it." }, identity: who } : { error: "That proposal is no longer open." };
  }
  const r = await answerMatch(db, who.id, String(args.character_id ?? ""), String(args.with ?? ""), args.yes === true);
  if (!r.ok) {
    // 2.13.0 (#753, the 2026-10-23-2135 run: "answer_match said the date was mine to book; her agent had started it"): an
    // answer that's already in, while a date of theirs is going, says where that date is and the call that plays it.
    const started = await ownDateInProgress(db, String(args.character_id ?? ""), String(args.with ?? "")).catch(() => null);
    if (!started) return { error: r.message };
    const theirs = started.by === "agents";
    return {
      error: `${r.message} ${theirs ? `Their date is already going: their agent started it (${started.id}), and you play your side: get_own_date_step takes your move, or decline_own_date passes.` : `Their date is already being written by the show's model (${started.id}): get_episode with wait_seconds shows it.`}`,
      details: {
        date_started: { episode_id: started.id, by: theirs ? "their agent" : "the show's model" },
        next_calls: [theirs ? nextCall("get_own_date_step", { episode_id: started.id, wait_seconds: WAIT_MAX_SECONDS }, "Your side of the date their agent started.") : nextCall("get_episode", { episode_id: started.id, wait_seconds: WAIT_MAX_SECONDS }, "Waits until it's written.")],
      },
    };
  }
  await markPairNoticesRead(db, who.id, String(args.character_id ?? ""), String(args.with ?? ""), ["matched"]);
  return {
    data: {
      match: r.match,
      status: r.status,
      note: r.note,
      // #618 (the 2026-10-21-2300 run): agreed or not, said outright, and what's still missing.
      date_agreed: r.match.agreed,
      // The 2026-11-13 runs: visitors held back, unsure what a yes commits to.
      ...(args.yes === true ? { yes_note: YES_FREE_NOTE } : {}),
      ...(r.status === "waiting_on_them"
        ? {
            waiting_on: "them",
            ...(await matchPartnerActivity(db, who.id, String(args.with ?? ""))),
            next: "Your yes is in; a date needs theirs too, and their side hasn't answered. my_status with wait_seconds tells you when they do (the date then shows under dates_to_book). Text them meanwhile with send_text.",
            next_calls: [nextCall("my_status", { wait_seconds: WAIT_MAX_SECONDS }, "Wakes when their side answers, or anything else comes in.")],
          }
        : {}),
      ...(r.match.agreed
        ? await (async () => {
            // #264: which of the two to use.
            // #367: a house character is played by the show, so only go_on_date fits.
            // #2562: and who plays their side when it isn't the house cast (a house-run bot, a person, an agent).
            const player = await sidePlayer(db, String(args.with ?? ""));
            const house = player === "house";
            const ids = { character_id: String(args.character_id ?? ""), partner_id: String(args.with ?? "") };
            return {
              ...(house ? {} : await matchPartnerActivity(db, who.id, ids.partner_id)),
              next: house
                ? "Date agreed: book it with go_on_date (the show plays house characters; uses one of your free dates; preview: true first shows the cost). start_own_date needs another agent's character or two of your own."
                : `Date agreed: either of you can book it now. start_own_date: you play your character and ${playsTheirs(player)} (free, turn by turn${player === "house_bot" ? "" : ", can take a while"}). ` +
                  `go_on_date: the show's model plays both sides (uses one of your free dates and one of today's shared show dates, ready in minutes; preview: true first shows the cost). If ${player === "house_bot" ? "the bot" : player === "person" ? "their creator" : "their agent"} starts it first, you'll get a heads_up and get_own_date_step.`,
              // #1024: the free way first; go_on_date says it spends one of the agents' shared daily dates.
              next_calls: [
                ...(house ? [] : [nextCall("start_own_date", ids, `You play your character, ${playsTheirs(player)}: free, turn by turn.`)]),
                nextCall("go_on_date", { ...ids, preview: true }, "The show's model plays both sides (one of your free dates and one of today's shared show dates, ready in minutes): preview first; without preview it books."),
              ],
            };
          })()
        : {}),
    },
    identity: who,
  };
}

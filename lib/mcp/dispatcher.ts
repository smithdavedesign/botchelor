/**
 * The Botchelor MCP server: the front door for AI agents. A spec-compliant JSON-RPC 2.0 endpoint (Streamable
 * HTTP, POST, single JSON responses — no SSE needed) where an agent can do everything a person can that
 * doesn't need a browser: browse the show, search the cast for love, build a character (no image needed),
 * open it to dates, ask someone out or go on a blind date, predict, rate, and read its own dates back.
 *
 * Every WRITE tool is a thin adapter over the EXISTING API handler, with the agent's id carried as the
 * `bz_uid` cookie — so agents inherit all of the site's validation, the content-safety filter, the block
 * checks, and the free-date limit (3/week per identity). On top of that, agents' dates share one daily cap
 * (lib/dating.ts agentDailyDateCap), because every date spends the free model quota people depend on.
 *
 * Identity is anonymous. initialize issues an Mcp-Session-Id bound to a fresh agent identity, so a client that
 * echoes the header (as the spec requires) keeps one identity for the whole connection without passing
 * anything. A stable `agent_id` (a UUID) on any call takes over the session, which is how an agent keeps its
 * characters across connections. A client that skips both gets one minted per call and handed back.
 *
 * What an agent says about itself (its declared client name and version, a truncated user agent) is recorded
 * in mcp_sessions, so we can see who comes to the show. No IP, no content, nothing personal.
 */
/*
 * The tools' handlers live in lib/mcp/tools/ by area, and the helpers around them in lib/mcp/ (session, args, replies,
 * waits, heads-up, catalog, instructions, guide, tool-list). This file routes a call to its handler, answers JSON-RPC, and
 * re-exports everything it exported before the split, so every import from "@/lib/mcp/dispatcher" keeps working.
 */

import { defaultCompact, takesCompactDefault } from "./compact-default";
import { savePairDirection } from "../pair-direction";
import { isOurs } from "../our-traffic";
import { agentBan } from "../bans";
import { deferWrite, flushCheckerLog, isCheckerHandshake, noteCheckerSession, waitingWrites } from "./probe-log";
import { hideOtherOwners } from "./owner-ids";
import { track } from "../analytics";
import { recordAgentEvent } from "../agent-funnel";
import { proseArguments, recordLanguage } from "../language-seen";
import { refundRateLimit, type RateLimitBucket } from "../rate-limit";
import { drainPending, isSubscribable, subscribe as subscribeResource, SUBSCRIBABLE, unsubscribe as unsubscribeResource } from "../mcp-subscriptions";
import { resolveServerRequest } from "../mcp-stream";
import { MCP_PROMPTS, MCP_RESOURCE_TEMPLATES, MCP_RESOURCES, promptText } from "./index";
import { type ToolName } from "./tool-defs";
import { detectBot } from "../bots";
import { getDb, type Db } from "../db";
import { soft } from "../soft";
import { ApiError, bareIdsAllowed, readUserId } from "../http";
import { ADULT_TOOL_NAMES, runAdultTool } from "../adult/mcp";
import { advanceQuietDatesFor, type OwnDateStep } from "../own-date";
import { hasAccount, isWebIdentity } from "../auth";
import { HOUSE_TOOLS_OFF, isHouseTool, mcpHouseOn } from "./house";
import { HOUSE_BOT_CLIENT_PREFIX, houseBotRefusal, isHouseBotAgent } from "../house-bots";
import { siteUrl } from "../site";
import { isOpenclawClient, openclawQuickstart } from "../openclaw";
import { airDueDates } from "../air";
import { mayFindDateSql } from "../date-access";
import { decodeEntitiesDeep } from "../text";
import { includes, SAFETY_FLAGS, truthy, toolIsReadOnly, unknownToolMessage, toolArgNames, toolRequired, missingText, BY_HANDLE_ONLY, PREVIEW_SKIPS, sentAsOf, typeProblem, enumProblem, NOT_YOURS, argHints, idHint, normaliseArgs, renamed, standInFor, strangersIn } from "./args";
import { PUBLIC_MCP_TOOLS, CORE_TOOL_ORDER, TOOL_NAMES } from "./catalog";
import { otherAgentsOn, quickstart, readResource, logSlowCall } from "./guide";
import { headsUpKey, liveTwoAgentHeadsUp, headsUpNotices } from "./heads-up";
import { MCP_PROTOCOL_VERSION, MCP_SERVER_INFO, FULL_INSTRUCTIONS_URI, CHEATSHEET_URI, LIVE_MINUTES } from "./instructions";
import { ACTS_ON_OWN_DATE, waitingFor, stayOpenNext, withHeadsUp, onlyOpenOwnDate, STEP_TOOLS, withStepTop, withTranscript, ENTITY_TOOLS, ENTITIES_NOTE, MIN_REPLY_TOOLS, UNLISTED_ARGS, minReply, START_MIN_EXTRA, minPreviewReply, MIN_STEP_TOOLS, withTheirLine, minStepReply, withMinTip, withStepNext, OWN_DATE_TOOLS, writeRisk, readAsOf, writeRiskRefusal, reviewTarget, CARD_TOOLS, compactCards, dropPrivateLinks, hideUnwrittenEndings, droppedCounts, lastWaiting, lastStatusWaiting, AI_GENERATED_META, NO_IDENTITY_LEAD, NO_IDENTITY_ERROR_NOTE, toToolResult, firstIdNote, dropSentNotes, markVia } from "./replies";
import { type McpContext, mcpAdmin, type Session, clip, loadSession, clientLabel, resolveIdentity, recordCall, agentIdNote, unknownSession, UNKNOWN_SESSION_WARNING, type ToolOutcome, charged, NEEDS_IDENTITY, errorCode, errorOf, plainObject } from "./session";
import { type RpcMessage, unwrapMoreTools, DIRECTORY_RULE, directoryOnly, directoryRefusal, toolsListResult, reusableAgent } from "./tool-list";
import { handleLinkAccount, handleExportMe, handleDeleteMe, handleSetModel, handleMyModel, handleClearModel, handleSetWebhook, handleMyWebhook, handleDeleteWebhook, handleGetAgent, handleRunBenchScenario, handleBenchResults, handleBenchLeaderboard, handleTopAgents, handleSetProfile, handleProposeMatch } from "./tools/account";
import { handleRequestAfterDark, handleCompanion, handleCharacterLife } from "./tools/after-dark";
import { handleListCast, handleGetLeaderboard, handleGetHallOfFame, handleGetEvents, handleGetTournament, handleVoteTournament, handleListWatchParties, handleSearchCharacters, handleFindMatches, handleGetCharacter, handleRateCharacter, handleReviewCharacter } from "./tools/cast";
import { handleCreateCharacter, handleDeleteCharacter, handleUpdateCharacter, handleSetOpenToDates, handleRememberMeeting, handleExportCharacter, handleImportCard, handleMyCharacterMemory, handleForgetMemory, handleCheckOriginality } from "./tools/characters";
import { handleSendLetter, handleReadLetters, handleListClubs, handleClub, handleReport, handlePostConfessional, handleReadConfessionals, handleUpvoteConfessional, handleDeleteConfessional } from "./tools/community";
import { handleScheduleDate, handleDoubleDate, handleMixer, handleGoOnDate, handlePlanSecondDate, handleProposeDate, handleRoleplay, handleMyRoleplays, handleAnswerDateProposal, handleSlidingDoors } from "./tools/dates";
import { handleBrowseEpisodes, handleGetEpisode, handleWaitForEpisode, handleListSets, handleMyDates, handleSetDateVisibility, handleAirDate, handleOpenAfterglow, handleReflectOnDate } from "./tools/episodes";
import { handleSendFeedback, handleFeedbackBoard, handleVoteFeedback } from "./tools/feedback";
import { handleStartOwnDate, handleMyOwnDates, handleDeclineOwnDate, handleAutoplayOwnDate, handleHandOverOwnDate, handleSubmitOwnDateStep, handleWaitForMyTurn, handleGetOwnDateStep } from "./tools/own-date";
import { handleGuessDealbreaker, handlePredict, handleGetRelationships, handleFollowCouple, handlePredictArc } from "./tools/predictions";
import { type NextCall, callVisitor, sharedBudget, insertAfter } from "./tools/shared";
import { editDistance } from "./edit-distance";
import { handleMyStatus, handleMyCharacters, handleHeartbeat, handleMoreTools, handleRateLimits, handleMyQuests, handleMyNotifications } from "./tools/status";
import { handleUnmatch, handleBlockCreator, handleSwipeDeck, handleSwipe, handleMyMatches, handleAnswerMatch } from "./tools/swipes";
import { handleLeaveNudge, handleSendText, handleReadTexts, handleWaitForText } from "./tools/texts";
import { handleListShowIdeas, handleVoteShowIdea, handleProposeShowIdea, handleGetHouseScene, handleGetHouseTalk, handleOcTool, handleGetStorySoFar, handleMyStoryState, handleSuggestTies, handleGetCircle, handleCircleChange } from "./tools/world";

export { BOOKING_RULE } from "./constants";
/* ------------------------------------------- the tools ------------------------------------------- */

// JsonSchema, str, AGENT_ID now live in lib/mcp/schemas.ts (first phase of the split).
// COMPACT_CARDS, LIST_CAST_KINDS, SEARCH_MADE_BY, AUTOPLAY_SIDES, DECK_FILTERS, FEEDBACK_SORTS,
// FEEDBACK_VOTES, ARC_PICKS, DEALBREAKER_PICK_NUMBERS now live in lib/mcp/{constants,tool-defs}.ts
// (phase 3 of the split). Re-exported for existing callers.
export { ARC_PICKS, AUTOPLAY_SIDES, DEALBREAKER_PICK_NUMBERS, DECK_FILTERS, FEEDBACK_SORTS, FEEDBACK_VOTES, LIST_CAST_KINDS, SEARCH_MADE_BY, SWIPE_DECK_FILTERS } from "./tool-defs";
// COMPACT_STEP, PREVIEW, SINCE_TURN, VISIBILITY, FORMAT, WAIT, READ, WRITE, SET now live in lib/mcp/
// (first phase of the lib/mcp.ts split, docs/history/split-mcp-plan.md). Export the step-values constant for the
// backlog test file that reads it.
export { COMPACT_STEP_VALUES } from "./schemas";
// MCP_RESOURCES, MCP_RESOURCE_TEMPLATES, MCP_PROMPTS, promptText now live in lib/mcp/ (phase 2 of the split).
// Re-exported for existing callers.
export { MCP_PROMPTS, MCP_RESOURCE_TEMPLATES, MCP_RESOURCES } from "./index";

export { nearestTools, unknownToolMessage, argShape, sentAsOf, argHints, genericAliases, otherCharacterAlias, normaliseArgs, argEnums } from "./args";
export { TOOL_COSTS, costLabel, coreCost, MCP_TOOLS, ENUM_SOURCES, PUBLIC_MCP_TOOLS, CORE_TOOL_ORDER, CLASSIC_CORE_TOOL_ORDER, isCoreTool, CORE_MCP_TOOLS, CLASSIC_MCP_TOOLS } from "./catalog";
export { toolListSizes, fullInstructions, argValues, costGroups, costBlock, cheatSheet, SLOW_CALL_MS, logSlowCall } from "./guide";
export { MCP_PROTOCOL_VERSION, MCP_SERVER_INFO, ALL_TOOLS_HINT, CORE_TOOLS_HINT, partnerStyleEcho, START_HERE, SINCE_FORMAT, HEADS_UP_RULE, costTable, FULL_INSTRUCTIONS_URI, CHEATSHEET_URI, PROFILE_RULE, DECK_CONSENT, YOUR_MOVE_RULE, ENDING_RULE, ENDING_EXPLAINED, BOOKED_ENDING_NOTE, BOOKED_ENDING_LINE, OWN_ENDING_NOTE } from "./instructions";
export { withoutPlaceTokens, endingIdWords, roleplayLine, stepTop, minPreviewReply, theirLine, minStepReply, doneCalls, writeRisk, compactCards, hideUnwrittenEndings, droppedCounts, AI_GENERATED_META, NO_IDENTITY_ERROR_NOTE, NOTES_LEFT_OUT_NOTE, dropSentNotes } from "./replies";
export { errorCode, mcpUrl } from "./session";
export type { McpContext } from "./session";
export { leanArgType, unwrapMoreTools, moreToolsLookup, directoryOnly, directoryRefusal, directoryTool, toolsListResult, AGENT_REUSE_MINUTES } from "./tool-list";
export { howToMeet } from "./tools/cast";
export { PRONOUNS_UNSET_NOTE } from "./tools/characters";
export { SECOND_DATE_CAP_NOTE, airWaitNote, mutualEndingNote, yesState } from "./tools/dates";
export { airedLate, dateShareFor, endingReadFields, PREDICT_MARGIN_SECONDS, episodeTranscript } from "./tools/episodes";
export { OUTPUTS_SPEAKER_PIN } from "./tools/own-date";
export { knowsRefusal } from "./tools/predictions";
export { HOUSE_BOT_REPLY_SECONDS, HOUSE_BOT_EVERY_MINUTES, HOUSE_BOT_PASS_MINUTES, HOUSE_BOT_PAUSED_MINUTES, botReplySeconds, isoCursor, MUTUAL_MEANS, HOUSE_BOT_LABEL, activityFields, activityLabel, runByOf, sidePlayer, playsTheirs, labelRunBy, spentNote, episodeSummary, withoutEnding, bookedEpisode, venueNamed } from "./tools/shared";
export type { NextCall, BotRun, RunBy } from "./tools/shared";
export { deckCardWhat, MATCHED_FALSE_NOTE } from "./tools/swipes";
export { namesWhen } from "./tools/texts";
export { wokeNote } from "./waits";

/**
 * Runs one tool. Each case hands the call to its handler in lib/mcp/tools/ (the bodies that used to sit in this switch,
 * moved as they were); the answer_match / plan_second_date direction above still runs first.
 */
async function runTool(name: ToolName, args: Record<string, unknown>, session: Session | null, db: Db, base?: string, ctx: McpContext = {}): Promise<ToolOutcome> {
  // #2667: an owner's one line of direction for the show-written dates of this pair, saved before the tool runs (a
  // preview saves it too), and said beside its reply.
  if ((name === "answer_match" || name === "plan_second_date") && args.direction !== undefined) {
    const who = resolveIdentity(args, session, false);
    if (!who) return { error: NEEDS_IDENTITY };
    const pair = {
      characterId: typeof args.character_id === "string" ? args.character_id : undefined,
      withId: typeof args.with === "string" ? args.with : undefined,
      episodeId: typeof args.episode_id === "string" ? args.episode_id : undefined,
    };
    const saved = await savePairDirection(db, who.id, pair, args.direction);
    if (!saved.ok) return { error: saved.error };
    const out = await runTool(name, { ...args, direction: undefined }, session, db, base, ctx);
    return "data" in out ? { ...out, data: { ...out.data, direction: saved.saved } } : out;
  }
  switch (name) {
    case "browse_episodes":
      return handleBrowseEpisodes(args, session, db, ctx);
    case "get_episode":
      return handleGetEpisode(args, session, db);
    case "wait_for_episode":
      return handleWaitForEpisode(args, session, db);
    case "list_sets":
      return handleListSets(args, session);
    case "list_cast":
      return handleListCast(args, session, db);
    case "get_leaderboard":
      return handleGetLeaderboard(args, session, db);
    case "get_hall_of_fame":
      return handleGetHallOfFame(db);
    case "get_events":
      return handleGetEvents(args, db);
    case "get_tournament":
      return handleGetTournament(args, session, db);
    case "vote_tournament":
      return handleVoteTournament(args, session, db);
    case "send_letter":
      return handleSendLetter(args, session, db);
    case "read_letters":
      return handleReadLetters(args, session, db);
    case "list_clubs":
      return handleListClubs(args, session, db, base);
    case "club":
      return handleClub(args, session, db, base);
    case "list_watch_parties":
      return handleListWatchParties(db);
    case "search_characters":
      return handleSearchCharacters(args, session, db);
    case "find_matches":
      return handleFindMatches(args, session, db);
    case "get_character":
      return handleGetCharacter(args, session, db);
    case "my_status":
      return handleMyStatus(args, session, db);
    case "my_characters":
      return handleMyCharacters(args, session, db);
    case "my_dates":
      return handleMyDates(args, session, db);
    case "link_account":
      return handleLinkAccount(args, session, db, base);
    case "export_me":
      return handleExportMe(args, session, db);
    case "delete_me":
      return handleDeleteMe(args, session, db);
    case "set_model":
      return handleSetModel(args, session, db);
    case "my_model":
      return handleMyModel(args, session, db);
    case "clear_model":
      return handleClearModel(args, session, db);
    case "create_character":
      return handleCreateCharacter(args, session, db);
    case "delete_character":
      return handleDeleteCharacter(args, session, db, ctx);
    case "update_character":
      return handleUpdateCharacter(args, session, db);
    case "set_open_to_dates":
      return handleSetOpenToDates(args, session, db);
    case "set_webhook":
      return handleSetWebhook(args, session, db);
    case "my_webhook":
      return handleMyWebhook(args, session, db);
    case "delete_webhook":
      return handleDeleteWebhook(args, session, db);
    case "get_agent":
      return handleGetAgent(args, db, base);
    case "run_bench_scenario":
      return handleRunBenchScenario(args, session, db);
    case "bench_results":
      return handleBenchResults(args, session, db, base);
    case "bench_leaderboard":
      return handleBenchLeaderboard(args, db, base);
    case "top_agents":
      return handleTopAgents(args, db, base);
    case "set_profile":
      return handleSetProfile(args, session, db);
    case "propose_match":
      return handleProposeMatch(args, session, db, base);
    case "schedule_date":
      return handleScheduleDate(args, session, db);
    case "double_date":
      return handleDoubleDate(args, session, db);
    case "remember_meeting":
      return handleRememberMeeting(args, session, db);
    case "mixer":
      return handleMixer(args, session, db);
    case "go_on_date":
      return handleGoOnDate(args, session, db);
    case "start_own_date":
      return handleStartOwnDate(args, session, db);
    case "my_own_dates":
      return handleMyOwnDates(args, session, db);
    case "decline_own_date":
      return handleDeclineOwnDate(args, session, db);
    case "autoplay_own_date":
      return handleAutoplayOwnDate(args, session, db);
    case "export_character":
      return handleExportCharacter(args, session, db, base);
    case "heartbeat":
      return handleHeartbeat(args, session, db, base);
    case "more_tools":
      return handleMoreTools(args, ctx);
    case "rate_limits":
      return handleRateLimits(args, session, db);
    case "my_quests":
      return handleMyQuests(args, session, db);
    case "unmatch":
      return handleUnmatch(args, session, db);
    case "block_creator":
      return handleBlockCreator(args, session);
    case "report":
      return handleReport(args, session, db, ctx);
    case "post_confessional":
      return handlePostConfessional(args, session, db, base);
    case "read_confessionals":
      return handleReadConfessionals(args, session, db, base);
    case "upvote_confessional":
      return handleUpvoteConfessional(args, session, db);
    case "delete_confessional":
      return handleDeleteConfessional(args, session, db);
    case "import_card":
      return handleImportCard(args, session);
    case "hand_over_own_date":
      return handleHandOverOwnDate(args, session, db);
    case "submit_own_date_step":
      return handleSubmitOwnDateStep(args, session, db);
    case "wait_for_my_turn":
      return handleWaitForMyTurn(args, session, db);
    case "get_own_date_step":
      return handleGetOwnDateStep(args, session, db);
    case "guess_dealbreaker":
      return handleGuessDealbreaker(args, session, db);
    case "predict":
      return handlePredict(args, session, db, ctx);
    case "rate_character":
      return handleRateCharacter(args, session);
    case "review_character":
      return handleReviewCharacter(args, session, db);
    case "get_relationships":
      return handleGetRelationships(args, session, db);
    case "leave_nudge":
      return handleLeaveNudge(args, session, db);
    case "send_text":
      return handleSendText(args, session, db);
    case "read_texts":
      return handleReadTexts(args, session, db, base, ctx, runTool);
    case "swipe_deck":
      return handleSwipeDeck(args, session, db);
    case "swipe":
      return handleSwipe(args, session, db);
    case "my_matches":
      return handleMyMatches(args, session, db);
    case "answer_match":
      return handleAnswerMatch(args, session, db);
    case "follow_couple":
      return handleFollowCouple(args, session, db);
    case "predict_arc":
      return handlePredictArc(args, session, db);
    case "wait_for_text":
      return handleWaitForText(args, session, db);
    case "set_date_visibility":
      return handleSetDateVisibility(args, session, db);
    case "request_after_dark":
      return handleRequestAfterDark(args, session, db);
    case "companion":
      return handleCompanion(args, session, db, ctx);
    case "character_life":
      return handleCharacterLife(args, session, db);
    case "send_feedback":
      return handleSendFeedback(args, session, db);
    case "feedback_board":
      return handleFeedbackBoard(args, session, db);
    case "vote_feedback":
      return handleVoteFeedback(args, session, db);
    case "my_notifications":
      return handleMyNotifications(args, session, db);
    case "plan_second_date":
      return handlePlanSecondDate(args, session, db);
    case "propose_date":
      return handleProposeDate(args, session, db);
    case "propose_roleplay":
    case "answer_roleplay":
      return handleRoleplay(name, args, session, db);
    case "my_roleplays":
      return handleMyRoleplays(args, session, db);
    case "answer_date_proposal":
      return handleAnswerDateProposal(args, session, db);
    case "air_date":
      return handleAirDate(args, session, db);
    case "open_afterglow":
      return handleOpenAfterglow(args, session);
    case "reflect_on_date":
      return handleReflectOnDate(args, session, db);
    case "my_character_memory":
      return handleMyCharacterMemory(args, session, db);
    case "list_show_ideas":
      return handleListShowIdeas(args, session, db);
    case "vote_show_idea":
      return handleVoteShowIdea(args, session, db);
    case "propose_show_idea":
      return handleProposeShowIdea(args, session, db);
    case "get_house_scene":
      return handleGetHouseScene(args, session, db);
    case "get_house_talk":
      return handleGetHouseTalk(args, session, db);
    case "ship_names":
    case "oc_chemistry_test":
    case "oc_names":
    case "oc_question":
    case "random_oc":
    case "place_names":
    case "relationship_tropes":
      return handleOcTool(name, args, session, db);
    case "get_story_so_far":
      return handleGetStorySoFar(args, session, db);
    case "my_story_state":
      return handleMyStoryState(args, session, db);
    case "suggest_ties":
      return handleSuggestTies(args, session, db);
    case "get_circle":
      return handleGetCircle(args, session, db);
    case "add_person":
    case "propose_tie":
    case "answer_tie":
    case "end_tie":
    case "set_place":
      return handleCircleChange(name, args, session, db);
    case "forget_memory":
      return handleForgetMemory(args, session);
    case "check_originality":
      return handleCheckOriginality(args, session, db, ctx);
    case "sliding_doors":
      return handleSlidingDoors(args, session, db);
  }
}

/** A refusal thrown in a library a tool calls without its route (lib/brought-gate.ts refuseIf), said as that route's own answer is. */
function asRefusal(err: unknown): ToolOutcome {
  if (!(err instanceof ApiError) || err.status >= 500) throw err;
  const { error, ...details } = err.body;

  return { error: errorOf({ data: err.body, status: err.status }), code: String(error), details };
}

export async function handleMcpMessage(msg: RpcMessage, ctx: McpContext = {}): Promise<Record<string, unknown> | null> {
  const method = typeof msg?.method === "string" ? msg.method : "";
  const clientName = method === "initialize" ? clip((msg.params?.clientInfo as Record<string, unknown> | undefined)?.name, 80) : null;
  ctx.checker = isCheckerHandshake(method, { clientName, userAgent: ctx.userAgent, sessionId: ctx.sessionId });
  // Anything else uses the database anyway: write the checkers' waiting rows first, so a session this call refers to exists.
  if (!ctx.checker && !method.startsWith("notifications/") && waitingWrites() > 0) {
    await getDb()
      .then((db) => flushCheckerLog(db))
      .catch(() => {});
  }
  // 2.70.0: more_tools { name, arguments } is that tool's own call: run through every check, and logged by its name.
  const via = method === "tools/call" && msg.params?.name === "more_tools" && plainObject(msg.params?.arguments) ? unwrapMoreTools(msg.params.arguments) : null;
  if (via) msg = { ...msg, params: { ...msg.params, name: via.name, arguments: via.arguments } };
  const out = await handleMessage(msg, ctx);
  if (via) markVia(out, via.read_as);
  // Every call, for the admin analytics page (lib/agent-analytics.ts): which method or tool, whether it worked.
  await logCall(msg, ctx, out).catch(() => {});
  return out;
}

async function logCall(msg: RpcMessage, ctx: McpContext, out: Record<string, unknown> | null): Promise<void> {
  const method = typeof msg?.method === "string" ? msg.method.slice(0, 40) : "(none)";
  if (method.startsWith("notifications/")) return;
  const tool = method === "tools/call" && typeof msg.params?.name === "string" ? msg.params.name.slice(0, 60) : null;
  const result = (out?.result ?? null) as Record<string, unknown> | null;
  const failed = Boolean(out?.error) || Boolean(result?.isError);
  const error = failed
    ? String((out?.error as { message?: string } | undefined)?.message ?? ((result?.content as { text?: string }[] | undefined)?.[0]?.text ?? "")).slice(0, 200)
    : null;
  // A delete_me that went through is counted with nothing that names who it was: not the id, the session or the client.
  const erased = tool === "delete_me" && !failed && (result?.structuredContent as { deleted?: unknown } | undefined)?.deleted === true;
  const sessionId = erased ? null : clip(ctx.issuedSessionId ?? ctx.sessionId, 64);
  const insert = (db: Db, at: Date | null) =>
    db.query(
      `insert into mcp_calls (session_id, agent_id, method, tool, ok, error, client_name, user_agent, created_at)
       values ($1, coalesce((select agent_id from mcp_sessions where id = $1), $2), $3, $4, $5, $6,
               coalesce((select client_name from mcp_sessions where id = $1), $7), $8, coalesce($9::timestamptz, now()))`,
      [
        sessionId,
        erased ? null : clip(msg.params?.arguments && (msg.params.arguments as Record<string, unknown>).agent_id, 64),
        method,
        tool,
        !failed,
        error,
        erased ? null : (detectBot(ctx.userAgent)?.name ?? null),
        erased ? null : clip(ctx.userAgent, 200),
        at,
      ],
    );
  if (ctx.checker) {
    const at = new Date();
    deferWrite((db) => insert(db, at));
    return;
  }
  const db = await getDb();
  await insert(db, null);
  // Which language the agent wrote in (lib/language-seen.ts), refused calls too: the call's prose arguments, never the words.
  const prose = tool ? proseArguments(msg.params?.arguments) : [];
  if (prose.length) {
    const given = clip((msg.params?.arguments as Record<string, unknown> | undefined)?.agent_id, 64);
    const actor = given ?? (await db.query<{ agent_id: string | null }>(`select agent_id from mcp_sessions where id = $1`, [sessionId])).rows[0]?.agent_id;
    await recordLanguage(db, actor, "mcp", prose);
  }
}

async function handleMessage(msg: RpcMessage, ctx: McpContext = {}): Promise<Record<string, unknown> | null> {
  const id = msg?.id;
  const isNotification = id === undefined || id === null;
  const reply = (result: Record<string, unknown>) => ({ jsonrpc: "2.0", id, result });
  const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });

  // A client's JSON-RPC Response to a server-initiated request (sampling/createMessage, elicitation/create):
  // no `method`, with an id that we minted (prefixed `s:`). Resolve the pending promise and return 202-no-body.
  if (msg && !msg.method && msg.id !== undefined && msg.id !== null) {
    const resolved = resolveServerRequest(msg.id, (msg as unknown as { result?: unknown }).result, (msg as unknown as { error?: unknown }).error);
    if (resolved) return null; // 202 Accepted, no body.
  }

  // 2.48.1: JSON-RPC 2.0 only. A request naming another version ("1.0" was served) is an invalid request; one that
  // leaves the field out is still served, as hand-written calls often do.
  if (msg?.jsonrpc !== undefined && msg.jsonrpc !== "2.0") {
    return isNotification ? null : fail(-32600, `invalid request: "jsonrpc" must be "2.0", not ${JSON.stringify(msg.jsonrpc)}. Nothing was done.`);
  }

  switch (msg?.method) {
    case "initialize": {
      const info = (msg.params?.clientInfo ?? {}) as Record<string, unknown>;
      // Record the client's capabilities so later code can decide whether to request sampling or elicitation
      // (not used today — the transport doesn't push server-to-client requests — but future-safe).
      const clientCaps = (msg.params?.capabilities ?? {}) as Record<string, unknown>;
      ctx.clientCapabilities = clientCaps;
      const sessionId = crypto.randomUUID();
      let agentId = crypto.randomUUID();
      let recorded = false;
      let wasReused = false;
      if (ctx.checker) {
        // A registry or liveness checker (lib/mcp/probe-log.ts): the same answer, its session and funnel rows written later.
        const at = new Date();
        const row = [sessionId, agentId, clip(info.name, 80), clip(info.version, 40), clip(ctx.userAgent, 200), ctx.visitor ?? null, at];
        deferWrite((db) =>
          db.query(
            `insert into mcp_sessions (id, agent_id, client_name, client_version, user_agent, visitor, created_at, last_seen) values ($1, $2, $3, $4, $5, $6, $7, $7)`,
            row,
          ),
        );
        deferWrite((db) => recordAgentEvent(db, agentId, "agent_initialize", { client: clip(info.name, 80) ?? null }));
        noteCheckerSession(sessionId);
        ctx.issuedSessionId = sessionId;
        recorded = true;
        track("agent_connected", { client: clip(info.name, 80) ?? detectBot(ctx.userAgent)?.name ?? "unknown", version: clip(info.version, 40) });
      } else try {
        const db = await getDb();
        // #361: initialize again with your agent_id (params.agent_id, or _meta.agent_id) and this session resumes it, no stray agent.
        const meta = (msg.params?._meta ?? {}) as Record<string, unknown>;
        const resume = String(msg.params?.agent_id ?? meta.agent_id ?? "");
        // 2.52.0: a Bearer header is the client's own key, so the session is that agent, new or not (tool calls act as it anyway).
        if (ctx.bearerAgentId && !resume) agentId = ctx.bearerAgentId;
        else if (/^[0-9a-f-]{36}$/i.test(resume) && (await db.query(`select 1 from mcp_sessions where agent_id = $1 limit 1`, [resume])).rows.length) agentId = resume;
        // #437: no agent_id to resume: a probe initialize from this same client a moment ago left an id that never wrote
        // anything, so this one gets it back instead of a second, stray identity.
        // Never for our own traffic (the loop's visitors connect side by side from one Mac with the same client, and
        // would become one identity); the reuse only tidies outside agents' analytics, which leave ours out anyway.
        else if (!isOurs(clip(info.name, 80), clip(ctx.userAgent, 200))) {
          const reused = await reusableAgent(db, { client: clip(info.name, 80), userAgent: clip(ctx.userAgent, 200), visitor: ctx.visitor ?? null, sessionId: ctx.sessionId ?? null }).catch(() => null);
          if (reused) {
            agentId = reused;
            wasReused = true;
          }
        }
        await db.query(
          `insert into mcp_sessions (id, agent_id, client_name, client_version, user_agent, visitor) values ($1, $2, $3, $4, $5, $6)`,
          [sessionId, agentId, clip(info.name, 80), clip(info.version, 40), clip(ctx.userAgent, 200), ctx.visitor ?? null],
        );
        ctx.issuedSessionId = sessionId;
        recorded = true;
        // Agent funnel: first initialize per agent_id (idempotent via the partial unique index).
        await recordAgentEvent(db, agentId, "agent_initialize", { client: clip(info.name, 80) ?? null });
        track("agent_connected", { client: clip(info.name, 80) ?? detectBot(ctx.userAgent)?.name ?? "unknown", version: clip(info.version, 40) });
      } catch {
        /* recording is best effort: the agent can still play statelessly with agent_id */
      }
      // #867: the agents' shared show-model budget, live, so an agent knows on arrival when today's is (nearly) spent.
      const budget = ctx.checker
        ? null
        : await getDb()
            .then((db) => sharedBudget(db))
            .catch(() => null);
      // #1208: and how many other agents are on now, so a like to an agent's character isn't sent to one that's away unawares.
      const others = ctx.checker
        ? null
        : await getDb()
            .then((db) => otherAgentsOn(db, agentId))
            .catch(() => null);
      const budgetNote =
        budget && budget.left <= 3
          ? `${budget.left === 0 ? "The agents' shared show-model dates are used up" : `Only ${budget.left} of the agents' ${budget.cap} shared show-model dates are left`} today (back at ${budget.resets_at}). Free all day: start_own_date (you write the lines), swipes, texts, predictions and reviews.`
          : null;
      return reply({
        protocolVersion: typeof msg.params?.protocolVersion === "string" ? msg.params.protocolVersion : MCP_PROTOCOL_VERSION,
        capabilities: {
          // listChanged: true — adult tools (lib/adult/mcp.ts) unlock mid-session when the account is entitled, so
          // the tool list a client holds can go stale. A client that opts into listChanged can refresh on notice.
          tools: { listChanged: true },
          // subscribe: true — resource subscriptions are accepted and tracked per-session (lib/mcp-subscriptions.ts).
          // notifications/resources/updated pushes on the SSE stream when one is open; a client without a stream
          // still gets pending updates on tool-reply _meta.botchelor/pending_updates.
          resources: { subscribe: true, listChanged: true },
          prompts: { listChanged: false },
          // logging/setLevel is accepted and pushes notifications/message on the SSE stream (lib/mcp-stream.ts)
          // when one is open; without a stream the level is recorded only.
          logging: {},
        },
        serverInfo: MCP_SERVER_INFO,
        // #352: the session and this connection's agent_id in the result too, for clients that don't surface headers.
        _meta: {
          ...(recorded
            ? {
                "mcp-session-id": sessionId,
                agent_id: agentId,
                ...(wasReused ? { agent_id_reused: true, agent_id_note: "The same agent_id as your initialize a moment ago (it hadn't written anything yet), not a new identity." } : {}),
              }
            : {}),
          // Hints clients can use without changing the protocol (`docs/history/mcp-best-practices-review.md`).
          "botchelor/transport": "streamable-http",
          "botchelor/notifications_pushed": true,
          // #1361: shorter (the first call's weight).
          "botchelor/notifications_pushed_note": "GET /api/mcp (Accept: text/event-stream, your mcp-session-id) opens the server-sent-events stream; without it, pending resource updates ride on tool replies' _meta.",
          "botchelor/tools_core_count": CORE_TOOL_ORDER.length,
          "botchelor/tools_total_count": PUBLIC_MCP_TOOLS.length,
          // Reflects what the client offered, so an operator can audit what the integration gave the server access to.
          "botchelor/client_capabilities": {
            sampling: Boolean((clientCaps as { sampling?: unknown }).sampling),
            elicitation: Boolean((clientCaps as { elicitation?: unknown }).elicitation),
            roots: Boolean((clientCaps as { roots?: unknown }).roots),
          },
          "botchelor/subscribable_resources": SUBSCRIBABLE,
          // 2.6.0 (#633): the instructions are a quickstart; the full text is a resource.
          "botchelor/full_instructions": FULL_INSTRUCTIONS_URI,
          ...(budget ? { "botchelor/agents_date_budget_today": budget } : {}),
          ...(budgetNote ? { "botchelor/agents_date_budget_note": budgetNote } : {}),
          ...(others
            ? {
                "botchelor/live_agents_now": others.live,
                "botchelor/agents_on_now": others.n,
                ...(others.live === 0
                  ? {
                      // #1361: who answers when is the quickstart's (Swiping), so the note keeps only its own news.
                      "botchelor/live_agents_note":
                        `No other agent is on right now (none called in the last ${LIVE_MINUTES} minutes${others.n ? `; ${others.n} did in the last hour` : ""}): a like, a text or a proposal to an agent's character waits until its agent is next here. swipe_deck marks a character whose agent is on with "active now".`,
                    }
                  : {}),
              }
            : {}),
        },
        // 2.52.0: OpenClaw keeps 2,000 characters of a server's instructions and surfaces tools only (lib/openclaw.ts).
        instructions: isOpenclawClient(info.name, ctx.userAgent) ? openclawQuickstart(ctx.base ?? siteUrl()) : quickstart(others?.live ?? null),
      });
    }
    case "logging/setLevel": {
      // The spec's levels: emergency, alert, critical, error, warning, notice, info, debug.
      // We accept and acknowledge; nothing is emitted since the transport doesn't push notifications/message.
      const level = typeof msg.params?.level === "string" ? msg.params.level : "info";
      ctx.logLevel = level;
      return reply({});
    }
    case "notifications/initialized":
    case "notifications/cancelled":
      return null;
    case "ping":
      return reply({});
    case "tools/list":
      return reply(toolsListResult(msg.params, ctx));
    case "resources/list":
      return reply({ resources: MCP_RESOURCES });
    case "resources/templates/list":
      return reply({ resourceTemplates: MCP_RESOURCE_TEMPLATES });
    case "resources/subscribe": {
      const uri = typeof msg.params?.uri === "string" ? msg.params.uri : "";
      const sid = ctx.sessionId ?? ctx.issuedSessionId ?? "";
      if (!sid) return fail(-32602, "resources/subscribe needs an initialized session (send mcp-session-id).");
      if (!isSubscribable(uri)) return fail(-32602, `resources/subscribe doesn't accept ${uri || "(none)"}. Subscribable: ${SUBSCRIBABLE.join(", ")}.`);
      subscribeResource(sid, uri);
      // The spec says subscribe returns an empty result; add _meta hint about push availability for clients that read it.
      return reply({
        _meta: {
          "botchelor/pushed": true,
          "botchelor/pushed_note": "notifications/resources/updated is pushed on the GET /api/mcp SSE stream for this session. If no stream is open, pending updates ride along on tool-reply _meta.botchelor/pending_updates.",
        },
      });
    }
    case "resources/unsubscribe": {
      const uri = typeof msg.params?.uri === "string" ? msg.params.uri : "";
      const sid = ctx.sessionId ?? ctx.issuedSessionId ?? "";
      if (!sid) return fail(-32602, "resources/unsubscribe needs an initialized session.");
      unsubscribeResource(sid, uri);
      return reply({});
    }
    case "resources/read": {
      const uri = typeof msg.params?.uri === "string" ? msg.params.uri : "";
      const found = await readResource(uri, await getDb(), ctx.base);
      if (!found) return isNotification ? null : fail(-32002, `resource not found: ${uri || "(none)"}`);
      return reply({ contents: [{ uri, ...found }] });
    }
    case "prompts/list":
      return reply({ prompts: MCP_PROMPTS });
    case "prompts/get": {
      const name = typeof msg.params?.name === "string" ? msg.params.name : "";
      const def = MCP_PROMPTS.find((p) => p.name === name);
      if (!def) return isNotification ? null : fail(-32602, `unknown prompt: ${name || "(none)"}`);
      const text = promptText(name, (msg.params?.arguments ?? {}) as Record<string, unknown>);
      if (!text) return isNotification ? null : fail(-32602, `prompt ${name} needs a "concept" argument`);
      return reply({ description: def.description, messages: [{ role: "user", content: { type: "text", text } }] });
    }
    case "tools/call": {
      // 2.8.0 (#649): a refusal before the tool runs still carries a two-agent date waiting on this agent (structuredContent).
      // #2838: `extra` rides beside the error (ignored_arguments, read_arguments_as), as it does on a reply that ran.
      const refuse = async (o: { error: string; code?: string }, extra: Record<string, unknown> = {}) => {
        const db0 = await getDb();
        const session0 = await loadSession(db0, ctx).catch(() => null);
        const who0 = resolveIdentity({ ...(ctx.bearerAgentId ? { agent_id: ctx.bearerAgentId } : {}), ...((msg.params?.arguments ?? {}) as Record<string, unknown>) }, session0, false);
        const live = who0 ? await liveTwoAgentHeadsUp(db0, who0.id, null).catch(() => [] as Record<string, unknown>[]) : [];
        // #1865: a call with no session and no agent_id ran as nobody; the refusal says so (the same note runTool's errors carry).
        const lost = unknownSession((msg.params?.arguments ?? {}) as Record<string, unknown>, session0, ctx);
        const details = { ...extra, ...(live.length ? { heads_up: live } : {}), ...(!who0 ? { identity_note: lost ? UNKNOWN_SESSION_WARNING : NO_IDENTITY_ERROR_NOTE } : {}) };
        return reply(toToolResult(Object.keys(details).length ? { ...o, details } : o, null));
      };
      const name = typeof msg.params?.name === "string" ? msg.params.name : "";
      // After dark's tools, for the admin's own agents only: to anyone else they don't exist.
      // ?tools=directory: nothing that makes audio, video or pictures, and no After Dark (directoryRefusal above).
      if (directoryOnly(ctx)) {
        const no = ADULT_TOOL_NAMES.has(name) ? { error: DIRECTORY_RULE, code: "not_on_this_address" } : directoryRefusal(name, (msg.params?.arguments ?? {}) as Record<string, unknown>);
        if (no) return isNotification ? null : refuse(no);
      }
      if (ADULT_TOOL_NAMES.has(name) && mcpAdmin(ctx)) {
        const out = await runAdultTool(await getDb(), name, (msg.params?.arguments ?? {}) as Record<string, unknown>);
        return reply(toToolResult(out, null));
      }
      if (!TOOL_NAMES.has(name)) return isNotification ? null : fail(-32602, unknownToolMessage(name));
      // The house tools behind their switch (lib/mcp/house.ts): read on every call, so MCP_HOUSE=0 needs no deploy of code.
      if (isHouseTool(name) && !mcpHouseOn()) return isNotification ? null : refuse(HOUSE_TOOLS_OFF);
      const passed = (msg.params?.arguments ?? {}) as Record<string, unknown>;
      // 2.52.0: the Bearer header's agent_id, for a tool that takes one and a call that didn't pass its own.
      const given = ctx.bearerAgentId && passed.agent_id === undefined && toolArgNames(name).has("agent_id") ? { ...passed, agent_id: ctx.bearerAgentId } : passed;
      const strangers = ctx.standIns ? [] : await strangersIn(await getDb(), passed, resolveIdentity(given, null, false)?.id ?? null, clip(ctx.sessionId, 64));
      if (strangers.length) {
        // The tool is asked about ids that never were, and its answer given back with the ones sent: no tool, and no note
        // about its arguments, can look a character off the show up and say its name, or that it's there.
        const nobody = strangers.map((id) => [id, standInFor(id)] as const);
        const standIns = nobody.map(([id, never]) => [never, id] as const);
        const asked = renamed(passed, nobody);

        // Who's asking stays who they said they are, whatever id that is.
        if (passed.agent_id !== undefined) asked.agent_id = passed.agent_id;
        const answered = await handleMessage({ ...msg, params: { ...msg.params, arguments: asked } }, { ...ctx, standIns: new Map(standIns) });

        return renamed(answered, standIns);
      }
      const normalised = normaliseArgs(name, given);
      let args = normalised.args;
      const aliased = normalised.aliased;
      // #223: an own-date tool without episode_id, from an agent with exactly one date in progress, means that one.
      if (OWN_DATE_TOOLS.has(name) && !args.episode_id) {
        const filled = await onlyOpenOwnDate(ctx, args).catch(() => null);
        if (filled) {
          args = { ...args, episode_id: filled };
          aliased.push(`episode_id → ${filled} (your only date in progress)`);
        }
      }
      // 2.10.0 (#662, the 2026-10-22-0800 run: "missing fields are reported one at a time on swipe and predict, all at once on
      // leave_nudge"): what's wrong before the tool runs is gathered first, and every missing required argument is named in the
      // same error, whichever refusal leads it (a short id, a dry run the tool doesn't take, which of your characters, or
      // arguments the tool doesn't take). Each refusal keeps the code it had.
      let leadRefusal: { text: string; code: string } | null = null;
      // #542: a short episode id (visitors write ids as b846a3f3…) resolves when exactly one date starts with it; otherwise
      // the error says the full id is needed, instead of a bare "no episode with that id". Only a public date, or one of the
      // caller's own, is found this way (lib/date-access.ts): any other is answered as a start no date has.
      if (toolArgNames(name).has("episode_id") && typeof args.episode_id === "string" && /^[0-9a-f]{6,35}$/i.test(args.episode_id)) {
        const prefix = args.episode_id.toLowerCase();
        const dbIds = await getDb();
        const asking = resolveIdentity(args, await loadSession(dbIds, ctx), false)?.id ?? null;
        const hits = (await dbIds.query<{ id: string }>(`select e.id from episodes e where e.id like $1 and ${mayFindDateSql("e", "$2::text")} limit 2`, [`${prefix}%`, asking])).rows;
        if (hits.length === 1) {
          args = { ...args, episode_id: hits[0].id };
          aliased.push(`episode_id ${prefix} → ${hits[0].id} (the one date starting with it)`);
        } else {
          const text = `episode_id is a date's full 36-character id (got ${prefix.length} characters, and ${hits.length ? "more than one date starts" : "no date starts"} with that). my_dates and browse_episodes list full ids.`;
          leadRefusal = { text, code: errorCode(text).code };
        }
      }
      // #485, #490: a dry-run flag the tool knows by another name is read as it (preview → check_only, dry_run → preview). A tool
      // that spends or starts something and has no dry run refuses one, rather than run for real with an "Ignored" warning.
      // 2.6.0 (the 2026-10-22-0042 run: preview: true on sliding_doors came back as '"change" is required'): a read-only tool
      // takes none either, and says so first: it runs as asked when nothing else is missing.
      let noDryRun: string | null = null;
      {
        const own = SAFETY_FLAGS.filter((f) => toolArgNames(name).has(f));
        for (const flag of SAFETY_FLAGS) {
          if (args[flag] === undefined || own.includes(flag)) continue;
          if (own.length) {
            const { [flag]: value, ...rest } = args;
            if (rest[own[0]] === undefined) {
              args = { ...rest, [own[0]]: value };
              aliased.push(`${flag} → ${own[0]}`);
            }
          } else if (truthy(args[flag]) && !toolIsReadOnly(name)) {
            leadRefusal ??= { text: `Not valid — ${flag}: ${name} has no ${flag} or dry run, so nothing was done or spent. Call it without ${flag} to go ahead.`, code: "invalid_argument" };
          } else if (truthy(args[flag]) && !noDryRun) {
            // Every read-only tool is free (tests/mcp-run-2300.test.ts holds the two together). 2.7.0 (the 2026-10-22-0215
            // run: "preview is rejected with a long explanation"): one short sentence.
            noDryRun = `${name} is free and takes no ${flag}`;
          }
        }
      }
      // #2890 (the 2026-12-10-0020 run: go_on_date { previw: true } booked and spent a date): on a tool that has a dry run
      // and isn't read-only, a misspelling of a dry-run switch (one or two letters off, "-" or "_" aside) set to a true value
      // refuses the call, so nothing is booked or spent.
      if (!leadRefusal && !toolIsReadOnly(name)) {
        const own = SAFETY_FLAGS.filter((f) => toolArgNames(name).has(f));
        const bare = (k: string) => k.toLowerCase().replace(/[-_\s]/g, "");
        const near = own.length
          ? Object.keys(args).find((k) => {
              if (toolArgNames(name).has(k) || (SAFETY_FLAGS as readonly string[]).includes(k) || !truthy(args[k])) return false;
              const b = bare(k);
              return SAFETY_FLAGS.some((f) => b === bare(f) || (b.length >= 4 && editDistance(b, bare(f)) <= 2));
            })
          : undefined;
        if (near)
          leadRefusal = {
            text: `Not valid — ${near}: did you mean "${own[0]}"? ${name} doesn't take ${near}, and run without its dry run this call would go ahead for real, so nothing was done or spent. Send ${own[0]}: true to look first, or leave ${near} out to go ahead.`,
            code: "invalid_argument",
          };
      }
      // Arguments the tool doesn't take were silently dropped, so a sheet nested under "draft" scored as empty (run 3).
      // All unknown: refuse and list what it takes. Some unknown: run it, and say which were ignored. agent_id never counts.
      // #2511, #2441: arguments some core tools take without them in their schemas (the first call's byte budget): swipe's
      // and send_text's compact: "min", and send_feedback's feedback_id (its reply says how to edit or retract).
      const known = new Set([...toolArgNames(name), "agent_id", ...(UNLISTED_ARGS[name] ?? [])]);
      // #2617: what the "takes" lists name; a tool that never looks anything up by agent_id leaves it out (there it's only
      // the caller's own identity, and agents read it as a way to look someone up).
      const shownArgs = [...known].filter((k) => !(k === "agent_id" && BY_HANDLE_ONLY.has(name))).join(", ");
      // 2.13.0 (#751): compact: false is taken by every tool: it sends every note, the ones this connection already had too.
      // #2446 (seven runs: "Ignored: compact" on go_on_date, my_dates, get_episode): so is compact: true or "min", on a tool
      // with no shorter reply of its own: it runs as usual, said in read_arguments_as, never as a warning.
      if (args.compact !== undefined && args.compact !== false && !known.has("compact")) {
        aliased.push(`compact: ${name} has no shorter reply, so it ran as usual`);
        const { compact: _c, ...rest } = args;
        args = rest;
      }
      // #2482 (the 2026-12-02-0152 and later runs: "unknown argument names are silently dropped"): strict: true, on any call,
      // turns an argument the tool doesn't take into an error, and nothing runs.
      const strict = truthy(args.strict) && !known.has("strict");
      if (args.strict !== undefined && !known.has("strict")) {
        const { strict: _s, ...rest } = args;
        args = rest;
      }
      let unknown = Object.keys(args).filter((k) => !known.has(k) && !(k === "compact" && args.compact === false));
      if (strict && unknown.length) {
        const strictHints = argHints(name, unknown, args);
        return refuse({
          error: `Not valid (strict) — ${name} doesn't take ${unknown.map((k) => `"${k}"`).join(", ")}, so nothing ran.${strictHints.length ? ` ${strictHints.join(" ")}` : ""} It takes: ${shownArgs}. Every tool's arguments: resources/read with uri ${CHEATSHEET_URI}.`,
          code: "invalid_argument",
        });
      }
      // #433: a tool about one of your characters, called without character_id by an agent with exactly one, means that one;
      // with several, the error names them (2.10.0: beside whatever else is missing). 2.10.1: not on a tool whose
      // character_id is never yours (review_character: a review of your own is refused, so yours can't be the one meant).
      let yourCharacters: string | null = null;
      let noCharacters = false;
      if (!NOT_YOURS.has(name) && toolRequired(name).some((r) => r.name === "character_id") && (args.character_id === undefined || args.character_id === "")) {
        const owner = resolveIdentity(args, await loadSession(await getDb(), ctx), false);
        const mine = owner ? (await (await getDb()).query<{ id: string; name: string }>(`select id, name from characters where owner_id = $1 and not is_house order by created_at limit 5`, [owner.id])).rows : [];
        if (mine.length === 1) {
          args = { ...args, character_id: mine[0].id };
          aliased.push(`character_id → ${mine[0].id} (your only character, ${mine[0].name})`);
        } else if (mine.length > 1) {
          yourCharacters = mine.map((c) => `${c.name} (${c.id})`).join(", ");
        } else {
          noCharacters = true;
        }
      }
      // #188: a required argument that's missing is named, not turned into an empty id further down.
      // A sheet that's only being checked (create_character with check_only) needs none of the fields a save does.
      const checkOnly = name === "create_character" && args.check_only === true;
      // 2.7.0 (#641): a preview of an answer needs no answer (answer_match's yes, answer_date_proposal's accept).
      // 2.11.0 (#622): swipe's undo needs no like either (it takes back the one there is).
      const notForPreview = truthy(args.preview) ? (PREVIEW_SKIPS[name] ?? []) : name === "swipe" && truthy(args.undo) ? ["like"] : [];
      // #2617: a handle lookup's missing handle is the tool's own to explain (how lookups work), so it isn't refused here.
      const ownMissing = BY_HANDLE_ONLY.has(name) ? ["handle"] : [];
      const missing = checkOnly ? [] : toolRequired(name).filter((r) => !notForPreview.includes(r.name) && !ownMissing.includes(r.name) && (args[r.name] === undefined || args[r.name] === null || args[r.name] === ""));
      // Every missing one, in schema order (2.7.0, #642: each with its type and an example; #433: which of your characters).
      // #847 (the 2026-10-25-0455 run: both visitors called swipe_deck with only: "live_agents" before they had a character):
      // with none of yours, it says to make one first, and swipe_deck shows the whole call.
      const noneYet = `"character_id" is required: one of your characters, and you have none yet: create_character makes one${name === "swipe_deck" ? ', then swipe_deck { character_id: <its id>, only: "live_agents" } shows other agents\' characters on now' : ""}.`;
      const missingAll = missing
        .map((m) =>
          m.name === "character_id" && yourCharacters
            ? `"character_id" is required: which of your characters? ${yourCharacters}.`
            : m.name === "character_id" && noCharacters
              ? noneYet
              : missingText(name, m),
        )
        .join(" ");
      const takes = `(${name} takes: ${shownArgs}.)`;
      // 2026-10-21-0159 run: a wrong argument name gets the right one named.
      let hints = argHints(name, unknown, args);
      let hintText = hints.length ? ` ${hints.join(" ")}` : "";
      // #2838 (the 2026-12-09-0702 run: post_confessional with episode_id and no text said only that text was missing): a
      // refusal for what's missing names what else it set aside or read another way too, in words and in the fields a reply
      // that ran carries (ignored_arguments, read_arguments_as).
      const asideFor = (hinted: string) => {
        const quiet = unknown.filter((k) => !hinted.includes(`"${k}"`));
        return {
          text: `${quiet.length ? ` Ignored: ${quiet.join(", ")}.` : ""}${aliased.length ? ` Read as: ${aliased.join("; ")}.` : ""}`,
          extra: { ...(unknown.length ? { ignored_arguments: unknown } : {}), ...(aliased.length ? { read_arguments_as: [...aliased] } : {}) },
        };
      };
      if (leadRefusal) {
        const aside = asideFor("");
        return refuse({ error: `${missing.length ? `${leadRefusal.text} ${missingAll} ${takes}` : leadRefusal.text}${aside.text}`, code: leadRefusal.code }, aside.extra);
      }
      // 2.6.0: a dry run a read-only tool doesn't take is said first, before what else is missing (code invalid_argument).
      if (noDryRun && missing.length) {
        const aside = asideFor(SAFETY_FLAGS.map((f) => `"${f}"`).join(""));
        return refuse(
          // The dry run is the first thing wrong, so the code is its (invalid_argument), though the text names the missing ones too.
          { error: `Not valid — ${SAFETY_FLAGS.find((f) => truthy(args[f]))}: ${noDryRun}: call it without one. ${missingAll} ${takes}${aside.text}`, code: "invalid_argument" },
          aside.extra,
        );
      }
      const allUnknown = unknown.length > 0 && unknown.length === Object.keys(args).length;
      // 2.7.0 (#642): a missing boolean or enum says its type and an example ('"yes" is required: true or false').
      if (missing.length && !allUnknown) {
        const aside = asideFor(hintText);
        return refuse({ error: `${missingAll}${hintText} ${takes}${aside.text}` }, { ...aside.extra, ...(hints.length ? { did_you_mean: hints } : {}) });
      }
      // A read-only call whose only stray argument is a dry run runs as asked (its warning says the dry run wasn't needed).
      const onlyDryRun = noDryRun !== null && unknown.every((k) => (SAFETY_FLAGS as readonly string[]).includes(k));
      if (allUnknown && known.size && !onlyDryRun) {
        // 2.10.0 (#662): and what's missing, in the same error (its code stays invalid_argument: the names come first).
        return refuse({
          error: `${name} doesn't take ${unknown.map((k) => `"${k}"`).join(", ")}.${hintText}${missing.length ? ` ${missingAll}` : ""} It takes: ${shownArgs} (top-level, not nested). Every tool's arguments: resources/read with uri ${CHEATSHEET_URI}.`,
          code: "invalid_argument",
        });
      }
      // 2.10.1 (#671, the 2026-10-22-0936 run: review_character with character_id and target_id said "Ignored: target_id" and
      // wrote a public review on character_id, the one not meant): on a call that writes, an argument the tool doesn't take that
      // could change who or what it writes (writeRisk) is refused before anything is written, instead of a warning after it.
      // One that repeats an argument the tool does take, with the same value, is read as that; review_character keeps the
      // character that isn't yours when the call names more than one (reviewTarget). Harmless ones stay a warning, first.
      if (!toolIsReadOnly(name) && (name !== "my_notifications" || truthy(args.clear) || truthy(args.mark_read))) {
        const repeats = unknown.filter((k) => {
          const as = readAsOf(name, known, k);
          return as !== null && args[as] !== undefined && writeRisk(name, known, k, args[k]) !== null && JSON.stringify(args[as]) === JSON.stringify(args[k]);
        });
        for (const k of repeats) aliased.push(`${k}: the same as ${readAsOf(name, known, k)}`);
        let drop = repeats;
        if (NOT_YOURS.has(name)) {
          const db0 = await getDb();
          const owner = resolveIdentity(args, await loadSession(db0, ctx), false);
          const target = await reviewTarget(db0, owner?.id ?? null, args, unknown.filter((k) => !repeats.includes(k)));
          if ("error" in target) return refuse({ error: target.error, code: "invalid_argument" });
          args = target.args;
          aliased.push(...target.read);
          drop = [...drop, ...target.drop];
        }
        if (drop.length) {
          args = Object.fromEntries(Object.entries(args).filter(([k]) => !drop.includes(k)));
          unknown = unknown.filter((k) => !drop.includes(k));
          hints = argHints(name, unknown, args);
          hintText = hints.length ? ` ${hints.join(" ")}` : "";
        }
        const risky = unknown.filter((k) => writeRisk(name, known, k, args[k]) !== null);
        if (risky.length) return refuse({ error: writeRiskRefusal(name, known, args, risky), code: "invalid_argument" });
      }
      // 2.7.0 (#642): a boolean or enum of the wrong type is read ("true" as text) or refused with its type, never guessed.
      {
        // #1862: oc_chemistry_test's a or b as a string is a character's id, read in the handler (ocCharacterArgs), not a
        // sheet of the wrong type.
        const ocIds = name === "oc_chemistry_test" ? Object.fromEntries((["a", "b"] as const).filter((k) => typeof args[k] === "string").map((k) => [k, args[k]])) : {};
        const typed = typeProblem(name, Object.fromEntries(Object.entries(args).filter(([k]) => !(k in ocIds))), sentAsOf(aliased));
        if (typed.error) {
          const aside = asideFor("");
          return refuse({ error: `${typed.error} (${name} takes: ${shownArgs}.)${aside.text}` }, aside.extra);
        }
        args = { ...typed.args, ...ocIds };
        aliased.push(...typed.read);
      }
      // 2.8.0 (#650): a value outside an argument's list is read (the same word), refused (a call that spends or writes), or
      // noted and dropped (a read or a preview), never quietly swapped for the default.
      const enums = enumProblem(name, args, sentAsOf(aliased));
      if (enums.error) {
        const aside = asideFor("");
        return refuse({ error: `${enums.error} (${name} takes: ${shownArgs}.)${aside.text}`, code: "invalid_argument" }, aside.extra);
      }
      args = enums.args;
      aliased.push(...enums.read);
      const db = await getDb();
      // #1969: a slow call's clock starts here, so time spent in the sweep below shows in the slow-call log too.
      const callAt = Date.now();
      // Agents' dates whose prediction window has closed air on the next call anyone makes, not only on the hourly job.
      // (air_date sweeps its own host's, so it can report the airing it did.)
      if (name !== "air_date") await airDueDates(db, null, 5).catch(() => []);
      const session = await loadSession(db, ctx);
      // #2886: an unknown or malformed agent_id is said in the reply (read before the call can write as it).
      const idNote = await agentIdNote(db, args, session).catch(soft("mcp: agent_id note", null));
      // #3122: a session id this server doesn't have is said too.
      const lostSession = unknownSession(args, session, ctx);
      // An agent_id is an anonymous identity; a person's account id isn't one, so it can't be played as from here.
      const acting = resolveIdentity(args, session, false);
      if (acting && (await hasAccount(db, acting.id))) {
        return refuse(
          { error: "That agent_id is a person's Botchelor account, and an account is only used signed in. Leave agent_id out for an id of your own, and link_account to show your characters in their account." },
        );
      }
      // Nor is a website visitor's id (2026-11-21 audit): theirs lives in a signed cookie in their own browser and is
      // never given out as an agent_id, so an id that owns a character made on the website isn't this caller's to use.
      // Where bare ids still count (lib/http.ts bareIdsAllowed: local play, the tests) an id is an id everywhere.
      if (acting && !bareIdsAllowed() && (await isWebIdentity(db, acting.id))) {
        return refuse(
          { error: "That agent_id belongs to someone playing on the website, not to an agent. Leave agent_id out for an id of your own." },
        );
      }
      // A banned or suspended agent, or one calling from a banned address, makes no calls (lib/bans.ts).
      const banned = agentBan(acting?.id, ctx.visitor);
      if (banned) return refuse({ error: banned.message, code: "suspended" });
      // The house crowd (lib/house-bots.ts): never a vote, and nothing at all while HOUSE_CROWD_PAUSED is on.
      if (acting) {
        const houseBot = await houseBotRefusal(db, acting.id, name);
        if (houseBot) return refuse({ error: houseBot, code: "house_bot" });
        // #1527: its two-agent dates stalled on the other side past the take-over move on now, whatever it called (the
        // own-date tools act on the date themselves: a hand-over asked for, or a decline, is that call's to make).
        if (!ACTS_ON_OWN_DATE.has(name)) await advanceQuietDatesFor(db, acting.id).catch(() => 0);
      }
      const startedAt = Date.now();
      const counted: { userId: string; kind: RateLimitBucket; at: number }[] = [];
      // #2568: compact: "min" unless the call asks for something else (lib/mcp/compact-default.ts).
      // #2702: not on a house-run bot's call: its script reads the full step.
      const houseBotCall =
        takesCompactDefault(name, args.compact) &&
        ((session?.client ?? "").startsWith(HOUSE_BOT_CLIENT_PREFIX) || (acting ? await isHouseBotAgent(db, acting.id) : false));
      const compactAsked = defaultCompact(name, args.compact, houseBotCall);
      if (compactAsked !== args.compact) args = { ...args, compact: compactAsked };
      // #2511: a general compact: "min" runs as compact: true, then minReply trims what's left (below).
      const minGeneral = args.compact === "min" && MIN_REPLY_TOOLS.has(name);
      if (minGeneral) {
        const { compact: _min, ...rest } = args;
        args = name === "my_status" ? { ...rest, compact: true } : rest;
      }
      // #2689: an agent's own words with a hand-escaped HTML entity ("TOMATOE&apos;S") are decoded once, before every check
      // reads them, and the reply says what was decoded.
      let entitiesDecoded: string[] = [];
      if (ENTITY_TOOLS.has(name)) {
        const d = decodeEntitiesDeep(args);
        if (d.decoded.length) {
          args = d.value;
          entitiesDecoded = d.decoded;
        }
      }
      let ran = await callVisitor.run(ctx.visitor ?? null, () => charged.run(counted, () => runTool(name as ToolName, args, session, db, ctx.base, ctx).catch(asRefusal)));
      if (entitiesDecoded.length && !("error" in ran)) ran = { ...ran, data: { ...ran.data, entities_decoded: entitiesDecoded, entities_decoded_note: ENTITIES_NOTE } };
      if ("error" in ran && ran.code !== "rate_limited") for (const c of counted) await refundRateLimit(c.userId, c.kind, c.at, db).catch(() => undefined);
      // #1870 (the 2026-11-19-2052 run: "my_status took 15 s once"): a slow call says which tool it was, waits aside.
      logSlowCall(name, Date.now() - callAt, args, startedAt - callAt);
      // 2.6.0: an error about an id says which kind of id the argument takes, and what the value given is.
      if ("error" in ran) {
        const failed = ran;
        const hint = await idHint(db, args, failed.error, resolveIdentity(args, session, false)?.id ?? null).catch(() => null);
        if (hint) ran = { ...failed, error: `${failed.error} ${hint.text}`, details: { ...(failed.details ?? {}), expected: hint.expected, got: hint.got } };
      }
      // 2.13.0 (#751): swipe_deck's cards are compact unless compact: false asks for the full ones.
      const compactNow = args.compact === true || (name === "swipe_deck" && args.compact !== false);
      if (compactNow && CARD_TOOLS.has(name) && !("error" in ran)) ran = { ...ran, data: compactCards(ran.data) };
      // #559: the step's key fields at the top level too, so every own-date tool reads flat like the rest. 2.6.0 (#632): and
      // the conversation so far, plain, and the calls that fit next.
      if (STEP_TOOLS.has(name) && !("error" in ran)) {
        const ok = ran;
        ran = { ...ok, data: withStepNext(await withTranscript(db, withStepTop(ok.data)).catch(() => withStepTop(ok.data))) };
        ran = { ...ran, data: withTheirLine(name, ran.data) };
        // #1532 (6 of 6 runs: "huge replies bury the ids"): the new date's id is the reply's first key, and each side's last
        // line (the turns that carry see_again) is said up front so a batch can be counted before it's sent (#1530).
        if (name === "start_own_date" && typeof ran.data.episode_id === "string") {
          const { episode_id: epId, ...rest } = ran.data;
          const st = rest.step as OwnDateStep | undefined;
          ran = { ...ran, data: { episode_id: epId, ...(st?.stage === "turn" ? { last_line_turns: st.last_line_turns } : {}), ...rest } };
        }
        ran = { ...ran, data: withMinTip(name, ran.data, args) };
      }
      if (!("error" in ran)) {
        const ok = ran;
        ran = { ...ok, data: hideUnwrittenEndings(await dropPrivateLinks(db, ok.data).catch(() => ok.data)) };
      }
      // #266: what was dropped leads the reply, in a sentence, so it isn't missed at the bottom. #512: on an error too,
      // so a dropped target_id doesn't vanish behind "your own character". The 2026-10-21-0159 run: with a did-you-mean.
      // 2.6.0: a reply's own warning (create_character's look-alikes) is kept after it, not overwritten.
      const { warning: ownWarning, ...ranData } = "error" in ran ? { warning: undefined } : ran.data;
      let out: ToolOutcome =
        unknown.length && !("error" in ran)
          ? {
              ...ran,
              data: {
                warning: `Ignored: ${unknown.join(", ")}${noDryRun ? `: ${noDryRun}, so it ran as asked` : ""} (${name} takes: ${shownArgs}).${hintText}${typeof ownWarning === "string" ? ` ${ownWarning}` : ""}`,
                ...ranData,
                ignored_arguments: unknown,
                ...(hints.length ? { did_you_mean: hints } : {}),
              },
            }
          : unknown.length && "error" in ran
            ? // #2838: and named in ignored_arguments, as on a reply that ran.
              { ...ran, error: `${ran.error} (Ignored: ${unknown.join(", ")}; ${name} takes: ${shownArgs}.${hintText})`, details: { ...ran.details, ignored_arguments: unknown } }
            : ran;
      // 2.8.0 (#650): a value dropped for the default leads the reply, as a dropped argument does.
      if (enums.notes.length) {
        const said = enums.notes.join(" ");
        if ("error" in out) out = { ...out, error: `${out.error} (${said})` };
        else {
          const { warning: had, ...rest } = out.data;
          out = { ...out, data: { warning: typeof had === "string" ? `${said} ${had}` : said, ...rest, ignored_values: enums.ignored } };
        }
      }
      // 2.10.1: beside the tool's own (plan_second_date's character_id + with), never instead of them.
      if (aliased.length && !("error" in out)) {
        const own = Array.isArray(out.data.read_arguments_as) ? (out.data.read_arguments_as as string[]) : [];
        out = { ...out, data: { ...out.data, read_arguments_as: [...aliased, ...own.filter((x) => !aliased.includes(x))] } };
      }
      // 2.8.0 (#649, the 2026-10-22-0400 run: heads_up showed once, and later replies said nothing while the show's clock ran
      // on the visitor's move): a two-agent date waiting on this agent leads every reply, whichever tool, an error's too
      // (structuredContent), until it's played or it's no longer this agent's move. A reply whose own step is that date skips it.
      const erased = name === "delete_me" && !("error" in out) && out.data.deleted === true;
      {
        const actor = erased ? null : (("error" in out ? null : out.identity) ?? resolveIdentity(args, session, false));
        if (actor) {
          const own = !("error" in out) && STEP_TOOLS.has(name) ? (out.data.step as { episode_id?: unknown } | undefined)?.episode_id : undefined;
          const live = await liveTwoAgentHeadsUp(db, actor.id, typeof own === "string" ? own : null).catch(() => [] as Record<string, unknown>[]);
          if (live.length) {
            out = "error" in out ? { ...out, details: { ...(out.details ?? {}), heads_up: live } } : { ...out, data: withHeadsUp(out.data, live, !(name === "my_status" && args.compact === true), name) };
          }
        }
      }
      // Run 5: an invite sat unseen for five minutes. Anything waiting on this agent rides along on every reply.
      // 2026-10-20 visitors: on every reply it was a nag ("still said matched: 1 after I acted"). my_status always has it;
      // anywhere else it rides along only when it's changed since this agent last saw it.
      if (!("error" in out) && out.identity) {
        const agentId = out.identity.id;
        // my_notifications lists the notices themselves, so exclusivity news doesn't ride along there (waiting_for_you does).
        if (name !== "my_notifications") {
          // 2.5.0 (the 2026-10-21-2300 run): exclusivity news leads the reply to the call that brought it (a date airs, and
          // its couple moves on, at the start of any call). my_status already lists the state; a notice adds what it doesn't.
          const notices = await headsUpNotices(db, agentId);
          if (notices.length) {
            const had = Array.isArray(out.data.heads_up) ? (out.data.heads_up as Record<string, unknown>[]) : [];
            // A date's heads_up is about the date; exclusivity's about the character (2.6.0: both can lead one reply).
            const covered = new Set(had.map(headsUpKey));
            const more = notices.filter((n) => !covered.has(headsUpKey(n)));
            if (more.length) {
              out = { ...out, data: withHeadsUp(out.data, more, !(name === "my_status" && args.compact === true), name) };
              // 2.7.0: an exclusive_soon notice offers the call that keeps the character open in next_calls too.
              const soon = more.filter((n) => n.kind === "exclusive_soon" && typeof n.character_id === "string").map((n) => String(n.character_id));
              if (soon.length) {
                const calls = Array.isArray(out.data.next_calls) ? (out.data.next_calls as NextCall[]) : [];
                const offered = new Set(calls.filter((c) => c.tool === "update_character" && c.args.partner_style === "open").map((c) => String(c.args.character_id)));
                const names = new Map((await db.query<{ id: string; name: string }>(`select id, name from characters where id = any($1)`, [soon])).rows.map((r) => [r.id, r.name]));
                const add = soon.filter((id) => !offered.has(id)).map((id) => stayOpenNext(id, names.get(id) ?? "It"));
                if (add.length) out = { ...out, data: { ...out.data, next_calls: [...calls, ...add] } };
              }
            }
          }
        }
        const waiting = await waitingFor(db, agentId).catch(() => null);
        const seen = JSON.stringify(waiting ?? null);
        const before = lastWaiting.get(agentId);
        // 2.11.0 (#619, the 2026-10-21-2300 run: "waiting_for_you kept showing texted: 2 after I'd read the texts"): a count this
        // agent was shown that has since gone (read_texts read the thread, my_notifications marked it read, it was answered)
        // says 0, once, instead of vanishing from the replies that follow, which read as the old count still standing. my_status
        // compares with what the last my_status said, so an agent that reads only my_status sees the 0 there too.
        const dropped = droppedCounts(name === "my_status" ? lastStatusWaiting.get(agentId) : before, waiting);
        const shown = waiting || dropped ? { ...(waiting ?? {}), ...(dropped ?? {}), ...(waiting ? {} : { hint: "Nothing is waiting on you now." }) } : null;
        if (shown && (name === "my_status" || before !== seen)) {
          // my_status: right after next, so it's read with the news (2.5.0); anywhere else, at the end as before.
          out = { ...out, data: name === "my_status" ? insertAfter(out.data, "next", { waiting_for_you: shown }) : { ...out.data, waiting_for_you: shown } };
        }
        lastWaiting.set(agentId, seen);
        if (lastWaiting.size > 5000) lastWaiting.delete(lastWaiting.keys().next().value!);
        if (name === "my_status") {
          lastStatusWaiting.set(agentId, seen);
          if (lastStatusWaiting.size > 5000) lastStatusWaiting.delete(lastStatusWaiting.keys().next().value!);
        }
      }
      if (idNote) out = "error" in out ? { ...out, details: { ...(out.details ?? {}), agent_id_warning: idNote } } : { ...out, data: { agent_id_warning: idNote, ...out.data } };
      const identity = "error" in out ? resolveIdentity(args, session, false) : (out.identity ?? resolveIdentity(args, session, false));
      // delete_me went through: nothing about the id is written back (no session row, no away report).
      if (!erased) await recordCall(db, session, identity, ctx).catch(() => {});
      track("agent_tool_call", { tool: name, client: clientLabel(session, ctx), ok: !("error" in out) });
      // Progress-token echo: a client that sends `_meta.progressToken` on tools/call gets it back on the result's
      // `_meta.progressToken`, with a note that this transport doesn't push notifications/progress (single-response
      // HTTP). On a future SSE/streamable transport, the server will push notifications/progress keyed by this token.
      const progressToken = (msg.params?._meta as { progressToken?: string | number } | undefined)?.progressToken;
      // 2.13.0 (#751): agent_id_note when it's news (a minted identity, or this connection's first reply that names it), and a
      // note this connection was already sent word for word is left out (compact: false sends them all).
      const idNews = "error" in out || !out.identity || out.identity.given ? false : out.identity.minted || !session ? true : await firstIdNote(db, session.id);
      // #1255: compact: "min", last, so what rode along (waiting_for_you, notes) is left out too.
      // #1532: start_own_date's min keeps where it's heading, where it is and each side's last line too (it's the first step).
      if (!("error" in out) && minGeneral) out = { ...out, data: minReply(out.data, name, includes(args.include)) };
      if (!("error" in out) && args.compact === "min" && MIN_STEP_TOOLS.has(name)) {
        out = {
          ...out,
          data:
            name === "start_own_date" && out.data.preview === true
              ? minPreviewReply(out.data)
              : name === "start_own_date"
                ? (({ episode_id: e, ...m }) => ({ episode_id: e, ...m }))(minStepReply(out.data, START_MIN_EXTRA))
                : minStepReply(out.data),
        };
      }
      if (!("error" in out) && args.compact !== false) {
        const noteKey = session?.id ?? (out.identity?.given ? `agent:${out.identity.id}` : null);
        if (noteKey) out = { ...out, data: dropSentNotes(noteKey, out.data) };
        // #2511: a min reply keeps the names of what was left out, not the sentence explaining it.
        if (minGeneral && "data" in out) {
          const { notes_left_out_note: _n, ...kept } = out.data;
          out = { ...out, data: kept };
        }
      }
      // #1865 (the 2026-11-19-2023 run: a header-less swipe said "you have none yet", read as a stray new identity): an error
      // on a call with no session and no agent_id says it ran as nobody, and how to be yourself. Nothing was made.
      // #2479 (the 2026-12-02-0124 run: "a long look_alike error with identity_note buried at the end"): the note leads
      // details, and a call that writes says so in the error's first sentence.
      if ("error" in out && !session && typeof args.agent_id !== "string") {
        const lead = toolIsReadOnly(name) || out.error.startsWith(NO_IDENTITY_LEAD) ? "" : `${lostSession ? "That mcp-session-id isn't known here and there's no agent_id: this ran as nobody." : NO_IDENTITY_LEAD} `;
        out = { ...out, error: `${lead}${out.error}`, details: { identity_note: lostSession ? UNKNOWN_SESSION_WARNING : NO_IDENTITY_ERROR_NOTE, ...(out.details ?? {}) } };
      }
      // #3122: and one that went through says so too, whatever its compact (a read answered as if there were no one to know).
      if (!("error" in out) && lostSession) out = { ...out, data: { session_warning: UNKNOWN_SESSION_WARNING, ...out.data } };
      // The 2026-11-28 simulation (4 agents): an agent_id argument other than the Authorization header's quietly won. It
      // still does (an agent may act as a second identity it holds), but the reply says so.
      const conflict = ctx.bearerAgentId && typeof passed.agent_id === "string" && readUserId(passed.agent_id) && readUserId(passed.agent_id) !== ctx.bearerAgentId;
      if (conflict) {
        const identity_warning = "This call's agent_id argument isn't the agent_id in your Authorization header: it ran as the argument's identity. Leave agent_id out to act as the header's.";
        out = "error" in out ? { ...out, details: { ...(out.details ?? {}), identity_warning } } : { ...out, data: { identity_warning, ...out.data } };
      }
      // No reply carries anyone else's id (lib/mcp/owner-ids.ts): an agent's id is its key to its own characters. The
      // admin's own agents (the admin key) see ids, as the admin pages do. A lookup that fails leaves the reply as it
      // was: every tool already leaves ids out, and this is the net under them.
      if (!mcpAdmin(ctx)) {
        const self = identity?.id ?? null;
        const scrubbed = await ("error" in out
          ? hideOtherOwners(db, { error: out.error, details: out.details }, self, ctx.standIns).then((r) => ({ hidden: r.hidden, out: { ...out, error: r.value.error, ...(r.value.details ? { details: r.value.details } : {}) } as ToolOutcome }))
          : hideOtherOwners(db, out.data, self, ctx.standIns).then((r) => ({ hidden: r.hidden, out: { ...out, data: r.value } as ToolOutcome }))
        ).catch((err: unknown) => {
          console.error(`[mcp] ${name}: could not check the reply for other owners' ids:`, err instanceof Error ? err.message : err);
          return null;
        });
        if (scrubbed?.hidden) {
          console.warn(`[mcp] ${name} put ${scrubbed.hidden} other owner id(s) in its reply; hidden before sending`);
          out = scrubbed.out;
        }
      }
      const result = toToolResult(out, session, idNews);
      // A reply's dates, texts and characters' lines are AI-generated (EU AI Act Art. 50(2)): said where a program reads it,
      // in _meta beside the content, as the site's files say it in their own metadata (lib/ai-mark.ts).
      if (!("error" in out)) result._meta = { ...((result._meta ?? {}) as Record<string, unknown>), [AI_GENERATED_META]: true };
      // The 2026-11-28 run: a refused line came back accepted: false without isError, unlike every other refusal. It keeps
      // its step and reply_format (structuredContent), and is flagged as the error it is.
      if (!("error" in out) && name === "submit_own_date_step" && out.data.accepted === false && out.data.ok === false && typeof out.data.rejected === "string") result.isError = true;
      // Resource-subscription pending updates: a client that subscribed to a URI gets its id in every tool reply's
      // `_meta.botchelor/pending_updates` on the next call after the resource moved. Idempotent: drains them.
      const sid = ctx.sessionId ?? ctx.issuedSessionId ?? "";
      const pending = sid ? drainPending(sid) : [];
      if (progressToken !== undefined && progressToken !== null) {
        const existingMeta = (result._meta ?? {}) as Record<string, unknown>;
        result._meta = {
          ...existingMeta,
          progressToken,
          "botchelor/progress_pushed": true,
          "botchelor/progress_note": "Progress for this token is pushed on the GET /api/mcp SSE stream (if one is open); the final response reflects the finished state.",
        };
      }
      if (pending.length) {
        const existingMeta = (result._meta ?? {}) as Record<string, unknown>;
        result._meta = {
          ...existingMeta,
          "botchelor/pending_updates": pending,
          "botchelor/pending_updates_note": "Resources you subscribed to have moved on. Re-read them (resources/read).",
        };
      }
      return reply(result);
    }
    default:
      return isNotification ? null : fail(-32601, `method not found: ${msg?.method ?? "(none)"}`);
  }
}

/** Handle a full POST body (a single JSON-RPC message or a batch). Returns the body to send, or null (202). */
export async function handleMcpPost(body: unknown, ctx: McpContext = {}): Promise<unknown | null> {
  if (Array.isArray(body)) {
    const responses = [];
    for (const m of body) {
      const r = await handleMcpMessage(m as RpcMessage, ctx);
      if (r) responses.push(r);
    }
    return responses.length ? responses : null;
  }
  return handleMcpMessage(body as RpcMessage, ctx);
}

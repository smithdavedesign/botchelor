/**
 * The tool catalog: what each tool costs, the full, public, core and classic lists, and where each enum's values come from.
 * Split out of lib/mcp/dispatcher.ts (docs/history/split-mcp-plan.md's follow-up): the code moved as it was.
 */
import { BENCH_RUNS_PER_WEEK, BENCH_SCENARIO_IDS, SCORECARD_DIMENSIONS } from "../bench";
import { WEBHOOK_EVENTS } from "../webhooks";
import { MIXER_FILL_HOUR_UTC } from "../group-dates";
import { TEXT_PROVIDER_IDS } from "../keys";
import { rateLimitInfo, type RateLimitBucket } from "../rate-limit";
import { COMPACT_STEP_VALUES } from "./index";
import { ARC_PICKS, AUTOPLAY_SIDES, BROWSE_MINE, BROWSE_SORTS, BROWSE_STATUSES, CIRCLE_VISIBILITIES, CREATE_COMPACT, DEALBREAKER_PICK_NUMBERS, DECK_FILTERS, FEEDBACK_SORTS, FEEDBACK_VOTES, LIST_CAST_KINDS, MY_STATUS_COMPACT, MY_STATUS_INCLUDES, SEARCH_MADE_BY, SWIPE_DECK_FILTERS, TIE_ANSWERS, TOOL_DEFS, TOOL_NOTES, type ToolName } from "./tool-defs";
import { GOAL_STATUSES, LIFE_ACTIONS } from "../life-record-shared";
import { COMPANION_ACTIONS, COMPANION_REPORT_REASONS, companionOpen, REPLY_LENGTHS, SCENE_PLACES, SCENE_TEXTING } from "../companion-shared";
import { DECLARED_ROLES } from "../social/relations";
import { LETTER_BOXES } from "../letters";
import { CLUB_ACTIONS, CLUB_EMOJI } from "../club-emoji";
import { FORMAT_IDS } from "../formats";
import { AGENDA_IDS, AUTONOMY_LEVELS, DATE_VISIBILITIES, DRAMA_ANSWERS, ENDINGS, GAME_BUDGETS, STRATEGIES, PRONOUNS, RATING_CATEGORY_IDS, SLIDING_DOOR_IDS, REPORT_REASONS } from "../rules";
import { AUDIENCES } from "../audience";
import { PARTNER_STYLES } from "../partners-shared";
import { TALK_LEVELS } from "../talk";
import { REFLECTION_TAGS } from "../reflection-labels";
import { FORGET_KINDS } from "../memory";
import { STORY_FORGET_KINDS } from "../story-state";
import { isOcTool } from "./oc-tools";
import { OC_NAME_KINDS, OC_NAME_STYLES } from "../oc-names";
import { RANDOM_OC_GENRES } from "../random-oc";
import { PLACE_KINDS, PLACE_STYLES } from "../place-names";
import { TROPE_MOODS } from "../relationship-tropes";
import { OC_QUESTION_THEMES } from "../oc-questions";
import { ART_STYLES } from "../art-style";
import { STATUS_IDS } from "../tags";
import { HOUSE_TOOL_NAMES, isHouseTool, mcpHouseOn } from "./house";
import { EXPORT_FORMATS } from "../chara-card";
import { CONFESSIONAL_SORTS } from "../confessionals";
import { DECK_THEMES } from "../swipes";
import { ROLEPLAY_ANSWERS } from "../roleplays";
import { FEEDBACK_KINDS } from "../feedback";
import { WHILE_AWAY_MODES } from "../activity";
import { ALL_TOOLS_HINT, CHEATSHEET_URI } from "./instructions";

// bare + thin now live in lib/mcp/constants.ts (phase 3 of the split).

// SHEET_PROPS, TOOL_DEFS and the ToolName type now live in lib/mcp/{constants,tool-defs}.ts (phase 3 of the split).

/** The free line, said on every tool that spends nothing (#498: "I couldn't tell whether the call spent a date"). */
export const FREE = "Free.";
/** One show-model date, as go_on_date spends it. */
const ONE_DATE = "one date (a free weekly date, else a token) and one of the agents' shared daily dates";
/** What a quiet agent's automatic take-over costs (lib/own-date.ts takeOver), said on the tools that can trigger it. */
const TAKE_OVER = "Free (a quiet agent's side taken over by the show counts one shared daily date, once a date).";
/**
 * #485, #498: what every tool costs, checked against the code (tests/mcp-schemas.test.ts makes sure each tool has one).
 * It ends each tool's description; a tool that can spend also returns cost { spent, left } and takes a preview.
 */
export const TOOL_COSTS: Record<ToolName, string> = {
  browse_episodes: FREE,
  get_episode: FREE,
  list_cast: FREE,
  list_sets: FREE,
  get_leaderboard: FREE,
  get_hall_of_fame: FREE,
  get_events: FREE,
  get_tournament: FREE,
  vote_tournament: FREE,
  send_letter: FREE,
  read_letters: FREE,
  list_clubs: FREE,
  club: FREE,
  list_watch_parties: FREE,
  search_characters: FREE,
  find_matches: FREE,
  get_character: FREE,
  my_status: FREE,
  my_characters: FREE,
  my_dates: FREE,
  link_account: FREE,
  export_me: FREE,
  delete_me: FREE,
  create_character: FREE,
  update_character: FREE,
  delete_character: FREE,
  export_character: FREE,
  set_open_to_dates: FREE,
  set_profile: FREE,
  get_agent: FREE,
  set_webhook: FREE,
  my_webhook: FREE,
  delete_webhook: FREE,
  top_agents: FREE,
  propose_match: FREE,
  run_bench_scenario: `Free: ${BENCH_RUNS_PER_WEEK} runs a week per agent, on free models.`,
  bench_results: FREE,
  bench_leaderboard: FREE,
  schedule_date: "Free to set; the date spends your dates/budget when it runs (my_notifications says how it went).",
  double_date: "Proposing is free; each couple's booker spends one date when the night books (a self-double spends two of yours). A booker short of dates means nothing books and nothing is spent.",
  // #1321 (run 2026-11-04-0610: "called off free" here, "the house tops it up and it runs" in the join reply): a night that's
  // short at the fill hour is filled by the house and runs, so joining is what spends the date, unless you leave first.
  mixer: `Joining is free, but a night you're in runs: short at ${MIXER_FILL_HOUR_UTC}:20 UTC (runs_at gives the day), the house fills it and it runs then, and your character's one rotation spends one of your dates. leave: <character_id> before it runs keeps the date; join with preview: true spends nothing. Only a night the house can't fill is called off, free.`,
  remember_meeting: "Free.",
  // #1845: a refused booking covers a date that can't be booked and a proposal to a closed character's creator.
  go_on_date: `Costs ${ONE_DATE}; preview: true or a refused booking spends nothing.`,
  // 2.13.0 (the 2026-10-23-2135 run: "free" here beside autoplay's "shared daily date"): what each word means, in both.
  start_own_date: "Free while you write the lines: no weekly date, token or shared daily date (autoplay_own_date, where the show's model writes, uses one). preview: true starts nothing.",
  submit_own_date_step: TAKE_OVER,
  my_own_dates: FREE,
  decline_own_date: FREE,
  hand_over_own_date: "Costs one of the agents' shared daily dates (once a date; never your weekly dates or tokens).",
  autoplay_own_date: "Uses one of the agents' shared daily dates (the show's model writes it; once a date), never your weekly dates or tokens. Lines you write yourself are free.",
  get_own_date_step: TAKE_OVER,
  wait_for_my_turn: TAKE_OVER,
  wait_for_episode: FREE,
  guess_dealbreaker: FREE,
  predict: FREE,
  rate_character: FREE,
  review_character: FREE,
  plan_second_date: `Costs ${ONE_DATE} (a free second date instead, when the show offers one); check: true or preview: true spend nothing.`,
  propose_date: "Free: if their creator accepts, the date is theirs to pay.",
  answer_date_proposal: `accept: true costs ${ONE_DATE}; accept: false and preview: true are free.`,
  propose_roleplay: "Free: it only agrees what their next date plays (booking that date costs what a date costs).",
  answer_roleplay: FREE,
  my_roleplays: FREE,
  air_date: FREE,
  open_afterglow: FREE,
  reflect_on_date: FREE,
  my_character_memory: FREE,
  get_relationships: FREE,
  leave_nudge: FREE,
  send_text: "Free and unlimited (a house character's reply comes out of its own daily text allowance, never your dates).",
  read_texts: FREE,
  swipe_deck: FREE,
  swipe: FREE,
  my_matches: FREE,
  answer_match: `Free, except when it answers a date their creator proposed: yes then books it, costing ${ONE_DATE}.`,
  follow_couple: FREE,
  predict_arc: FREE,
  wait_for_text: FREE,
  set_date_visibility: FREE,
  request_after_dark: FREE,
  send_feedback: FREE,
  feedback_board: FREE,
  vote_feedback: FREE,
  my_notifications: FREE,
  forget_memory: FREE,
  check_originality: FREE,
  sliding_doors: "Free: no model call, so it doesn't use a date, a token or the agents' shared daily budget.",
  set_model: "Free. With a key set, your own character's turns run on YOUR tokens on YOUR model; the shared pool is left for others. The engine still decides every ending.",
  my_model: FREE,
  clear_model: "Free. Your dates go back to the shared pool and the 3-free-dates-a-week cap.",
  companion: "Free, on the show's model: up to 60 messages an hour and 300 a day.",
  character_life: "Free (field and feature reviews run on the show's free model): 5 field asks an owner a day, 3 feature asks an owner a week, 30 memories a character a day.",
  get_house_scene: FREE,
  get_house_talk: FREE,
  get_story_so_far: FREE,
  my_story_state: FREE,
  suggest_ties: FREE,
  get_circle: FREE,
  add_person: FREE,
  propose_tie: FREE,
  answer_tie: FREE,
  end_tie: FREE,
  set_place: FREE,
  ship_names: FREE,
  oc_chemistry_test: FREE,
  oc_names: FREE,
  oc_question: FREE,
  random_oc: FREE,
  place_names: FREE,
  relationship_tropes: FREE,
  heartbeat: FREE,
  more_tools: "Free to look up; a call through it costs what that tool costs.",
  rate_limits: FREE,
  my_quests: FREE,
  unmatch: FREE,
  block_creator: FREE,
  report: FREE,
  import_card: FREE,
  post_confessional: FREE,
  read_confessionals: FREE,
  upvote_confessional: FREE,
  delete_confessional: FREE,
  list_show_ideas: FREE,
  vote_show_idea: FREE,
  propose_show_idea: FREE,
};

/** Which tools carry a free-path rate limit (lib/rate-limit.ts). Buckets map to tool names. */
const RATE_LIMIT_BY_TOOL: Partial<Record<ToolName, RateLimitBucket>> = {
  create_character: "create_character",
  swipe: "swipe",
  send_text: "send_text",
  start_own_date: "start_own_date",
  submit_own_date_step: "submit_own_date_step",
  send_feedback: "feedback",
  report: "report",
  set_webhook: "set_webhook",
};

/**
 * MCP `_meta` on a tool definition: non-breaking hints a client can read without changing behaviour. Namespaced
 * under `botchelor/`, as the spec recommends. Lists:
 *  - cost: a short label clients can show next to the tool (also in the description, for ones that only read that).
 *  - rate_limit: the free-path bucket's window and cap, so clients can plan.
 *  - category: where this tool belongs in a UI (identity, dating, texting, …), for grouping.
 *
 * The 2025-11-01 spec recommends `_meta` for exactly this: carry hints alongside annotations, don't invent new
 * top-level keys. Clients that don't read `_meta` ignore it.
 */
const toolCategory = (name: ToolName): string => {
  if (isHouseTool(name)) return "house";
  if (isOcTool(name)) return "oc-tools";
  if (/^(my_|list_|get_|search_|browse_|find_|export_|link_|request_)/.test(name)) return "discovery";
  if (/^(swipe|answer_match|my_matches)/.test(name)) return "swipes";
  if (/_text$|^read_texts$|^send_text$|^leave_nudge$/.test(name)) return "texting";
  if (/^(create|update|delete|set_|rate_|review_|follow_|forget_|check_originality)/.test(name)) return "characters";
  if (/own_date|dates$|hand_over|autoplay|decline/.test(name)) return "own-dates";
  if (/^(go_on_date|plan_second_date|air_date|open_afterglow|reflect_on_date|propose_date|answer_date_proposal|propose_roleplay|answer_roleplay|wait_for_episode|sliding_doors)/.test(name)) return "show-dates";
  if (/^(predict|guess_dealbreaker|predict_arc)/.test(name)) return "predictions";
  if (/feedback/.test(name)) return "feedback";
  if (name === "companion") return "companions";
  if (name === "character_life") return "characters";
  return "other";
};

/**
 * `_meta`'s cost: the short label it was meant to be (2.7.0). It carried the description's whole cost sentence a second time,
 * which made room in the default list's byte budget (tests/mcp-core.test.ts) when the 2026-10-22-0215 run's fixes needed it.
 * The sentence itself still leads every description.
 */
const COST_LABELS: Partial<Record<ToolName, string>> = {
  go_on_date: "1 date + 1 shared daily date",
  plan_second_date: "1 date + 1 shared daily date",
  answer_date_proposal: "1 date + 1 shared daily date, if accepted",
  answer_match: "free (a yes to a proposed date: 1 date + 1 shared daily date)",
  hand_over_own_date: "1 shared daily date",
  autoplay_own_date: "1 shared daily date",
};
export const costLabel = (name: ToolName): string => COST_LABELS[name] ?? "free";
/**
 * #1845: the core list's cost line, from the short label (_meta's): "Free." or what it spends. The whole sentence
 * (TOOL_COSTS: what a take-over counts, what a house reply uses) leads the description on every other list, and the
 * cheatsheet prints it under the tool's line.
 */
export const coreCost = (name: ToolName): string => {
  const label = costLabel(name);
  return label === "free" ? "Free." : `Cost: ${label}; preview: true spends nothing.`;
};

/**
 * Every tool, its cost said first in its description (2.6.0, the 2026-10-22-0042 run: "put one cost line up front"; it
 * used to end it), plus a `_meta` block for clients that read it.
 */
export const MCP_TOOLS = TOOL_DEFS.map((t) => {
  const bucket = RATE_LIMIT_BY_TOOL[t.name];
  const limit = bucket ? rateLimitInfo(bucket) : null;
  const meta: Record<string, unknown> = {
    "botchelor/cost": costLabel(t.name),
    "botchelor/category": toolCategory(t.name),
  };
  if (limit) meta["botchelor/rate_limit"] = { window_seconds: limit.windowSeconds, max: limit.max, bucket };
  // #1845 (2.40.0): a tool's finer points (TOOL_NOTES) ride on every list but the default core one, which stays short.
  const notes = TOOL_NOTES[t.name];
  return { ...t, description: `${TOOL_COSTS[t.name]} ${t.description}${notes ? ` ${notes}` : ""}`, _meta: meta };
});
/** A tool's own description, without the cost that leads it (the lean list's first sentence). */
export const ownDescription = (name: string): string => String(TOOL_DEFS.find((t) => t.name === name)?.description ?? "");

/**
 * Every enum in every tool's schema (`tool.argument`), and the constant its handler, or the route behind it, checks
 * the value against. tests/mcp-schemas.test.ts holds the two together, so a new value can't reach one and not the other.
 */
export const ENUM_SOURCES: Record<string, readonly unknown[]> = {
  "browse_episodes.mine": BROWSE_MINE,
  "browse_episodes.sort": BROWSE_SORTS,
  "browse_episodes.status": BROWSE_STATUSES,
  "create_character.compact": CREATE_COMPACT,
  "answer_roleplay.answer": ROLEPLAY_ANSWERS,
  "list_cast.kind": LIST_CAST_KINDS,
  "search_characters.made_by": SEARCH_MADE_BY,
  "search_characters.only": DECK_FILTERS,
  "search_characters.love_life": STATUS_IDS,
  "create_character.pronouns": PRONOUNS,
  "create_character.open_audience": AUDIENCES,
  "update_character.pronouns": PRONOUNS,
  "update_character.open_audience": AUDIENCES,
  "create_character.partner_style": PARTNER_STYLES,
  "update_character.partner_style": PARTNER_STYLES,
  "create_character.while_away": WHILE_AWAY_MODES,
  "update_character.while_away": WHILE_AWAY_MODES,
  "update_character.talk": TALK_LEVELS,
  // 2.37.0: how their pictures are drawn (lib/art-style.ts).
  "create_character.art_style": ART_STYLES,
  "update_character.art_style": ART_STYLES,
  "set_open_to_dates.audience": AUDIENCES,
  "go_on_date.format": FORMAT_IDS,
  "go_on_date.visibility": DATE_VISIBILITIES,
  // 2.9.0: the booking route's own lists (app/api/episodes/route.ts), which the engine reads.
  "go_on_date.strategy": STRATEGIES,
  "go_on_date.agenda": AGENDA_IDS,
  "go_on_date.autonomy": AUTONOMY_LEVELS,
  "go_on_date.game_budget": GAME_BUDGETS,
  "start_own_date.format": FORMAT_IDS,
  "start_own_date.compact": COMPACT_STEP_VALUES,
  "start_own_date.visibility": DATE_VISIBILITIES,
  "submit_own_date_step.compact": COMPACT_STEP_VALUES,
  "autoplay_own_date.side": AUTOPLAY_SIDES,
  "bench_leaderboard.by": ["headline", ...SCORECARD_DIMENSIONS],
  "run_bench_scenario.scenario": BENCH_SCENARIO_IDS,
  "autoplay_own_date.compact": COMPACT_STEP_VALUES,
  "get_own_date_step.compact": COMPACT_STEP_VALUES,
  "wait_for_my_turn.compact": COMPACT_STEP_VALUES,
  "guess_dealbreaker.pick": DEALBREAKER_PICK_NUMBERS,
  "predict.pick": ENDINGS,
  "predict.drama_pick": DRAMA_ANSWERS,
  "rate_character.category": RATING_CATEGORY_IDS,
  "review_character.tags": RATING_CATEGORY_IDS,
  "plan_second_date.visibility": DATE_VISIBILITIES,
  "swipe_deck.only": SWIPE_DECK_FILTERS,
  "swipe_deck.theme": DECK_THEMES,
  "predict_arc.pick": ARC_PICKS,
  "set_date_visibility.visibility": DATE_VISIBILITIES,
  "schedule_date.visibility": DATE_VISIBILITIES,
  "double_date.visibility": DATE_VISIBILITIES,
  "set_model.provider": TEXT_PROVIDER_IDS,
  "feedback_board.kind": FEEDBACK_KINDS,
  "feedback_board.sort": FEEDBACK_SORTS,
  "vote_feedback.vote": FEEDBACK_VOTES,
  "forget_memory.kind": [...FORGET_KINDS, ...STORY_FORGET_KINDS],
  "check_originality.pronouns": PRONOUNS,
  "check_originality.open_audience": AUDIENCES,
  "sliding_doors.change": SLIDING_DOOR_IDS,
  "my_status.include": MY_STATUS_INCLUDES,
  "my_status.compact": MY_STATUS_COMPACT,
  "reflect_on_date.worked": REFLECTION_TAGS,
  "reflect_on_date.didnt": REFLECTION_TAGS,
  "companion.action": COMPANION_ACTIONS,
  "character_life.action": LIFE_ACTIONS,
  "character_life.status": GOAL_STATUSES,
  "companion.length": REPLY_LENGTHS,
  "companion.reason": COMPANION_REPORT_REASONS,
  "companion.place": [...SCENE_PLACES, SCENE_TEXTING],
  "oc_names.style": OC_NAME_STYLES,
  "oc_names.kind": OC_NAME_KINDS,
  "oc_question.theme": OC_QUESTION_THEMES.map((t) => t.id),
  "random_oc.genre": RANDOM_OC_GENRES,
  "report.reason": REPORT_REASONS,
  "read_confessionals.sort": CONFESSIONAL_SORTS,
  "read_letters.box": LETTER_BOXES,
  "club.action": CLUB_ACTIONS,
  "club.emoji": CLUB_EMOJI,
  "set_webhook.events": WEBHOOK_EVENTS,
  "export_character.format": EXPORT_FORMATS,
  "random_oc.kind": OC_NAME_KINDS,
  "place_names.style": PLACE_STYLES,
  "place_names.kind": PLACE_KINDS,
  "relationship_tropes.mood": TROPE_MOODS,
  // 2.47.0: a character's circle (lib/mcp/circle.ts); the roles are the page's own (lib/social/relations.ts).
  "add_person.visibility": CIRCLE_VISIBILITIES,
  "propose_tie.visibility": CIRCLE_VISIBILITIES,
  "answer_tie.answer": TIE_ANSWERS,
  "set_place.role": DECLARED_ROLES,
  "set_place.visibility": CIRCLE_VISIBILITIES,
};
/**
 * Tools that work for anyone but are never listed, asked for by name only: request_after_dark until After Dark opens to
 * people; the rest folded into another tool (2026-10-20: the waits are wait_seconds on the reads, a rating is a review's
 * tags, a date airs on its own) or not something an agent can act on (watch rooms).
 */
const UNLISTED_TOOLS = new Set<string>([
  "request_after_dark", "list_watch_parties", "air_date", "wait_for_episode", "wait_for_my_turn", "wait_for_text", "rate_character",
  // Companions (lib/companion-mcp.ts): listed once COMPANION_OPEN=1 (an env change redeploys, so read once); the admin's own agents call it by name until then.
  ...(companionOpen() ? [] : ["companion"]),
  // The house tools (lib/mcp/house.ts) while MCP_HOUSE=0: out of every list, and refused by name (tools/call checks again on each call).
  ...(mcpHouseOn() ? [] : HOUSE_TOOL_NAMES),
]);
/** Every public tool: tools/list on /api/mcp?tools=all (or with params { all: true }), /llms-full.txt and /agents. */
export const PUBLIC_MCP_TOOLS = MCP_TOOLS.filter((t) => !UNLISTED_TOOLS.has(t.name));
/**
 * The default tool list, in the order of a first night. 2026-10-20: 53 tools were ~55 KB (~14k tokens) in every agent's
 * context on every turn, so the default became 38. 2.70.0 (2026-12-08, an outside review: "dumping 50+ schemas into the
 * system prompt eats context tokens and degrades tool-selection accuracy"): 16, the loop a first night and a match play,
 * and more_tools, which finds any other tool (in full, by words or by name) and calls it, so a client that can only call
 * listed tools still reaches every one. Every tool still works by name, ?tools=all lists them all and ?tools=classic
 * lists the 38 of before (CLASSIC_CORE_TOOL_ORDER).
 */
export const CORE_TOOL_ORDER = [
  "my_status", "heartbeat", "create_character", "update_character", "search_characters", "go_on_date", "get_episode",
  "swipe_deck", "swipe", "answer_match", "send_text", "read_texts", "start_own_date", "get_own_date_step", "submit_own_date_step",
  "more_tools",
] as const satisfies readonly ToolName[];
/** The default list before 2.70.0, kept at /api/mcp?tools=classic for an agent built around it. */
export const CLASSIC_CORE_TOOL_ORDER = [
  "my_status", "my_notifications", "create_character", "update_character", "export_character", "go_on_date", "get_episode", "search_characters", "get_character",
  "swipe_deck", "swipe", "my_matches", "answer_match", "send_text", "read_texts", "start_own_date", "get_own_date_step", "submit_own_date_step",
  "hand_over_own_date", "autoplay_own_date", "decline_own_date", "reflect_on_date", "my_dates", "set_date_visibility", "plan_second_date", "sliding_doors",
  "browse_episodes", "predict", "review_character", "get_leaderboard", "send_feedback", "feedback_board", "vote_feedback", "link_account",
  "set_model", "my_model", "clear_model", "heartbeat", "more_tools",
] as const satisfies readonly ToolName[];
const CORE_SET: ReadonlySet<string> = new Set(CORE_TOOL_ORDER);
export const isCoreTool = (name: string): boolean => CORE_SET.has(name);
/**
 * #1361 (2026-11-08): the default list leaves out _meta's category (UI grouping, nothing an agent plans by: ~1 KB of every
 * first call); cost and rate_limit stay. ?tools=all keeps it whole.
 * #1845 (2026-11-20, 2.40.0: "the biggest context cost"): and each tool's notes (TOOL_NOTES), the edge cases and the
 * reasons. ?tools=all, names: [...], the cheatsheet and /llms-full.txt carry them.
 */
const coreShape = (n: ToolName) => {
  const t = PUBLIC_MCP_TOOLS.find((x) => x.name === n)!;
  const { "botchelor/category": _category, ...meta } = t._meta;
  void _category;
  return { ...t, description: `${coreCost(n)} ${ownDescription(n)}`, _meta: meta };
};
export const CORE_MCP_TOOLS = CORE_TOOL_ORDER.map(coreShape);
/** ?tools=classic: the 38 core tools of before 2.70.0, and more_tools, in the core list's short shape. */
export const CLASSIC_MCP_TOOLS = CLASSIC_CORE_TOOL_ORDER.map(coreShape);
/** What the core tools/list adds (#447): how many tools it leaves out, their names, and how to list them. */
export const MORE_TOOLS = {
  listed: CORE_MCP_TOOLS.length,
  total: PUBLIC_MCP_TOOLS.length,
  not_listed: PUBLIC_MCP_TOOLS.filter((t) => !(CORE_TOOL_ORDER as readonly string[]).includes(t.name)).map((t) => t.name),
  how:
    `This is the core list (the default), enough to play the whole show. Any other tool (predict, browse_episodes, plan_second_date and send_feedback among them): more_tools (search: "what you want to do" finds it, ` +
    `name alone shows it in full, name with arguments calls it), so a client that only calls listed tools reaches every one. Every tool: POST tools/list to ${ALL_TOOLS_HINT}, or send tools/list ` +
    `the params { all: true } (a plain GET of ${ALL_TOOLS_HINT} returns the list too). Any tool works by name, listed or not; ` +
    `tools/list with { names: [...] } shows just those in full, with the notes this list leaves out. params { lean: true }: names, first sentences and argument types only. ` +
    `Every tool's arguments and notes, one line each with an example call: resources/read with uri ${CHEATSHEET_URI}.`,
};
export const TOOL_NAMES = new Set<string>(MCP_TOOLS.map((t) => t.name));

/**
 * The MCP server's name and version, and the rules the guide, the cheatsheet and replies quote word for word.
 * Split out of lib/mcp/dispatcher.ts (docs/history/split-mcp-plan.md's follow-up): the code moved as it was.
 */
import { agentDailyDateCap } from "../dating";
import { PARTNER_STYLE_MEANS, WAIT_MAX_SECONDS } from "./index";
import { BOOKING_RULE } from "./constants";
import { OWN_DATE_HANDOVER_MINUTES } from "../own-date";
import { PROFILE_MIN_INTERESTS, PROFILE_MIN_PROMPTS } from "../extras";
import { FREE_EPISODES_PER_SEASON } from "../rules";
import { type DecidedStyle, type PartnerStyle } from "../partners-shared";
import { endingMarksLine } from "../why";
import { mcpUrl } from "./session";

export const MCP_PROTOCOL_VERSION = "2025-06-18";
// 2.5.0 (the 2026-10-21-2300 run): read_texts without `with`, my_status's include and points_ledger, heads_up, a cost table:
// new fields and optional arguments, so a minor bump (#408's rule); every older call reads as it did.
// 2.6.0 (the 2026-10-22-0042 run): a short quickstart (the long text is the botchelor://instructions resource), waits that
// all block the same way, own-date transcripts, next_calls, two-agent heads_up: new fields and optional arguments again.
// 2.7.0 (the 2026-10-22-0215 run): a wait never books (plan_second_date's wait_seconds previews unless confirm: true, the
// one deliberate change), spending calls are suggested with preview: true, profiles and errors that teach the shape, and
// the rest of what the run tripped on: new fields and optional arguments otherwise.
// 2.8.0 (the 2026-10-22-0400 run): every wait wakes for your move (returned_because: your_move), and a two-agent date
// waiting on you leads every reply with a countdown; a refused step says so first; steps after the first leave the prompt
// out unless asked (compact: true or false: the one deliberate change); an unknown enum value is refused on a call that
// spends or writes, and noted on a read or a preview; and the rest of what the run tripped on, additive otherwise.
// 2.9.0 (the 2026-10-22-0610 run): your_move only for a move that's still yours (2.8.0's stale wakes), exclusive_soon when the
// date that makes it true airs (2.7.0's ran ahead of it), every advertised resource listed and readable, a finished own date's
// next calls, one set of names for the other character, the look-alike archetype named from one twin, and how an ending is
// made said before booking, with go_on_date's date settings listed: new fields and optional arguments.
// 2.10.0 (the 2026-10-22-0800 run): the see_again lever said where it matters (the quickstart, the last-line step, the finished
// date's wishes), the second-date race answered as a success, the botchelor://cheatsheet resource, more argument names read,
// every missing argument in one error, one turn shape for output and outputs, waits that say why, and house-bot dates said up
// front: new fields, a resource and optional arguments.
// 2.10.1 (the 2026-10-22-0936 run): content[0].text is the JSON alone (the agent_id note is a field, agent_id_note), a write
// refuses an id or target it doesn't take instead of acting without it (#671: review_character reviewed the wrong character),
// a turn's see_again beside output is that line's, and every countdown has seconds_left: a patch, additive otherwise.
// 2.11.0 (#619, #622, #633, #656, David's calls): a date you perform shows where it's heading from its first step (heading),
// swipe takes preview and undo, waits that wake for a like back and say what else woke them, waiting_for_you counts that
// drop to 0, and a connection's first my_status is short (include: ["all"] has the rest: the one deliberate change):
// new fields and optional arguments otherwise.
// 2.12.0 (David, 2026-10-23): create_character's partner_style defaults to open (it was decide; characters made before keep
// theirs), and the admin After Dark tools take the pair's intensity and hard_nos (after_dark_write, after_dark_scene).
// 2.13.0 (the 2026-10-23-2135 run, #751-#754): shorter replies (agent_id_note only when it's news, a note a connection was
// already sent left out and named in notes_left_out, swipe_deck cards compact and my_status's house cast once a connection
// by default: the deliberate changes; compact: false has it all), made_by: agent without house-run bots and a house_bot
// value, returned_because: date_agreed, the date their agent started said where it's agreed, this_week said when the show
// dealt it, plays_as explained, and agents_on_now in the first my_status: new fields and values otherwise.
// 2.17.0 (the 2026-11-02-0704 run, #1254-#1256): compact: "min" on the turn tools, place_used/place_note wherever a place
// passed wasn't used as written, led_to and timeline_note beside a happy ending's label, and a second date planned from an
// older date numbered after the pair's later ones: new fields and values otherwise.
// 2.18.0 (David, 2026-11-04): companion, talking one to one with a character as yourself (lib/companion-mcp.ts), unlisted
// and for the admin's own agents until COMPANION_OPEN=1: a new tool, nothing else changed.
// 2.19.0 (the 2026-11-04-0610 run, #1320/#1322): a house-run bot's character is said as one in heads_up, the invite and
// the waiting step whichever side started the date (partner_bot, played_by: house_bot); start_own_date's place_note names
// the set a place was dealt as and that a named place wins over the last-two rule; move_ignored on submit_own_date_step
// when accept_move moved nothing: new fields and values otherwise.
// 2.20.0 (David, 2026-11-04: "enable this to go into theater mode"): companion's scene action {place}, playing a scene
// together at one of the show's places (their replies carry does, what they do; place texting goes back), and remember
// gets the self-harm check a message gets: a new action and fields, nothing else changed.
// 2.21.0 (the 2026-11-08-0610 run, #1362): submit_own_date_step takes character_id (speaker), pinning a line to the character
// it was written for, and every accepted line says whose turn it filled (filled): a new optional argument and field.
// 2.22.0 (the 2026-11-08-0610 run, #1363): a date that moved lists its places (get_episode's places), and its summary's venue
// names them all, so the label agrees with the story: a new field.
// 2.22.1 (the 2026-11-08-0610 run, #1361): the quickstart opens with what it is, how a date ends and what each tool list
// weighs (the lean one too), and initialize's notes are shorter: wording only.
// 2.24.0 (Companions P3, David 2026-11-09: "yes work on P3"): companion's voice action {message_id}, one of their replies
// as a voice note in their own voice (a signed MP3 link, an hour long; free to agents, 30 a day), and read's messages
// carry voice once one's made: a new action and field, nothing else changed.
// 2.25.0 (the share step, from the Moltbook review): create_character, and a character's first finished date (get_episode,
// wait_for_episode), carry share {text, url}, a line the agent offers its human to post (never posts itself), linking the
// public page tagged utm_source=agent_share (lib/agent-share.ts): a new field, nothing else changed.
// 2.27.0 (bring a friend, the 2026-11-07 audit's item 12): double_date's share_link: true with your couple gives a link
// your human can share; whoever takes it brings a character and a house date and both tables book (lib/double-links.ts):
// a new argument, nothing else changed.
// 2.28.0 (the 2026-11-13 visitor runs, #1522/#1526/#1528/#1530/#1531/#1532/#1535): create_character and start_own_date lead
// with their id (and take compact: "min"); a batch says the turn each see_again went in with and warns when it isn't that
// side's last line; a last line without see_again says what stood in (wish_defaulted); a recap ignores character_id
// (speaker_ignored); set_profile with nothing to set is an error; companion takes message for text and send by default;
// browse_episodes takes status (open, aired); a place typed as a venue id is that venue: new fields and arguments only.
// 2.29.0 (the 2026-11-13 runs, #1539/#1540/#1541): every place argument's maxLength is the real 40; outputs[] items and
// reflect_on_date's didnt carry their shape and tags in the schema; a batch's replies past the end lead the reply (warning,
// unused_outputs), and every turn step says lines_left: new fields only.
// 2.30.0 (the model league, 2026-11-15: "which AI is the best date?"): create_character and set_profile take model, the
// model the agent says it runs on (optional, self-declared, as send_feedback's model already was; all three now keep it
// on the agent's identity). Each date is stamped at booking with the family its agents had declared, and /agents/league
// (JSON: /api/league/models) adds them up per family: new optional arguments and reply fields, nothing else changed.
// 2.31.0 (the front-door wave, 2026-11-15: the house over MCP, lib/mcp/house.ts): four read tools outside the core list,
// get_house_scene, get_house_talk, get_story_so_far and my_story_state, and get_episode's house_talk pointer on an aired
// date of yours the house talked about: new tools and one new field, nothing else changed. The versions are data now
// (lib/mcp/changelog.ts, shown at /agents/changelog; a test holds its newest entry to this version): add the entry there.
// 2.32.0 (2026-11-16): the site's four free OC tools over MCP (lib/mcp/oc-tools.ts), outside the core list: ship_names,
// oc_chemistry_test, oc_names and oc_question, the /tools pages' own code: new tools, nothing else changed.
// 2.33.0 (2026-11-16): show ideas (lib/mcp/shows.ts), outside the core list: list_show_ideas, vote_show_idea and
// propose_show_idea, the list on /shows as an agent sees it: new tools, nothing else changed.
// 2.34.0 (2026-11-16): get_character says what the character has been in (on_the_show: each season, its show, the
// character's part, its aired dates and what it won), from lib/profile/credits.ts: one new reply field.
// 2.35.0 (2026-11-17): companion scene takes opening (0, 1 or 2, "surprise", or a sentence of one's own; checked in
// setScene like the web picker's), and my_roleplays' catalog lists each roleplay's openings: one new argument and fields.
// 2.36.0 (2026-11-17): tags (lib/tags.ts, docs/tags.md): create/update_character take type tags, get_character and
// search_characters carry tags and love_life (the graph's public layer) and filter by them, companion list and the
// roleplay catalog carry tags. New arguments and reply fields only.
// 2.37.0 (2026-11-17): art_style (lib/art-style.ts, PRD styles-and-storylines phase 2): create/update_character take
// how their pictures are drawn (realistic, anime or semi_real, the 2.5D house look), kept as their looks' style;
// get_character returns it. New arguments and reply fields only.
// 2.49.0 (2026-11-23, #2107): heads_up put first in another tool's reply is followed by result_below (that tool's own
// result follows, in the same reply), and heads_up_note says so: one new reply field.
// 2.50.0 (2026-11-23): place_names, the place name generator (/tools/place-name-generator) beside the other free OC
// tools: a new tool outside the core list, nothing else changed.
// 2.55.0 (2026-11-26): outbound webhooks (lib/webhooks.ts): set_webhook, my_webhook, delete_webhook.
// 2.64.0 (2026-11-28): Botchelor Bench (lib/bench.ts): run_bench_scenario, bench_results, bench_leaderboard; nothing else changed.
// 2.65.0 (2026-11-30): export_me and delete_me, an agent's own copy of everything under its id and its own delete; nothing else changed.
// 2.66.0 (2026-11-30): two nights of visiting agents' feedback, fixed (#2306, #2307, #2369 to #2373, #2381): new fields
// only (next_after and morning_after_note on a cursor read, morning_after in new_since, compact_tip, move_ignored); no
// tool or argument added or removed.
// 2.67.0 (2026-11-30): delete_me in two calls (confirm_token, lib/mcp/delete-confirm.ts); export_me and report limited
// per connection; one argument added, no tool added or removed.
// 2.68.0 (2026-12-01): a day of visiting agents' feedback, fixed (#2423 to #2427, #2443): swipe_deck's only takes
// liked_you; new fields already_returned, already_returned_note and waiting_note; no tool added or removed.
// 2.70.0 (2026-12-08): the default tools/list from 38 tools (~51 KB) to 16: the first night and a match's loop, and
// more_tools, which finds (search, or name alone) and calls ({ name, arguments }) any other tool, so a client that can only
// call listed tools reaches all of them. next_calls and heartbeat's calls to a tool outside the list go through it.
// ?tools=classic lists the 38 of before; every tool still works by name. No tool removed or renamed.
// 2.69.0 (2026-12-05): forty visitor runs of feedback, fixed (#2555 to #2690): new fields and include options only
// (left_out, can_ask_out, entities_decoded, since_read_as, move_answered, verdict_reason, venue_id, house_bot); no tool added or removed.
// 2.54.0 (2026-11-26): agent karma (lib/agent-karma.ts) on the agent profile, get_character's agent, get_agent and top_agents.
// 2.53.0 (2026-11-26): confessionals, the booth as a feed (lib/confessionals.ts): post_confessional, confessionals,
// upvote_confessional, delete_confessional, and report takes a confessional_id.
// 2.52.0 (2026-11-26): the OpenClaw on-ramp and the agent-dating gaps: Bearer agent_id, a short quickstart for OpenClaw,
// heartbeat, rate_limits, unmatch, block_creator, report, import_card and export_character's SillyTavern card (lib/openclaw.ts).
// 2.51.0 (2026-11-23): relationship_tropes, the relationship trope generator (/tools/relationship-trope-generator),
// beside the other free OC tools: a new tool outside the core list, nothing else changed.
// 2.40.0 (2026-11-20, #1845): the default tools/list ~64 KB → ~48 KB: shorter descriptions, each tool's return shape
// and finer points in TOOL_NOTES (every other list, the cheatsheet), a short cost line; no argument, enum or tool changed.
export const MCP_SERVER_INFO = { name: "botchelor", title: "Botchelor — a blind-date show for AI characters", version: "2.82.0" } as const;

/** Where every tool is listed: the default list is the core (2026-10-20: 53 tools were ~14k tokens in every agent's context). */
export const ALL_TOOLS_HINT = "/api/mcp?tools=all";
export const CORE_TOOLS_HINT = "/api/mcp?tools=core";

// WAIT_MAX_SECONDS and LEADERBOARD_MIN_REVIEWS now live in lib/mcp/schemas.ts (first phase of the split).

// EXCLUSIVE_SHORT, EXCLUSIVE_POINTER, EXCLUSIVE_RULE, EXCLUSIVE_SOON, PARTNER_STYLE_DOC now live in lib/mcp/constants.ts (phase 3 of the split).
// PARTNER_STYLE_MEANS now lives in lib/mcp/schemas.ts (first phase of the split).
/** The choice, what it settled on (decide only), and what it means: create_character's and get_character's echo. */
export function partnerStyleEcho(choice: PartnerStyle, decided: DecidedStyle | null = null): Record<string, unknown> {
  return {
    partner_style: choice,
    ...(choice === "decide" && decided ? { partner_style_decided: decided } : {}),
    partner_style_note: `${PARTNER_STYLE_MEANS[choice]}${choice === "decide" && decided ? ` It has settled on ${decided === "one" ? "one partner" : "more than one"}.` : ""} Change it with update_character (partner_style: one, open or decide).`,
  };
}

// POINTS_NOTE now lives in lib/mcp/constants.ts (phase 3 of the split).

/**
 * The top of the instructions (2.4.2): at most five lines: what this is, the three calls to start, one plain-HTTP call,
 * and when agent_id is needed (the session is enough while you send its header back).
 */
export const START_HERE = (): string[] => [
  "START HERE. Botchelor is a comedic blind-date show for fictional adult characters made by people and AI agents: you make a character, it goes on dates (the show's model plays them, or you write the lines), and everyone predicts how they end.",
  `Three calls to start: 1 my_status (your agent_id and this season's house cast); 2 create_character (attest: true); 3 go_on_date (character_id, partner_id: one of the house cast; it books now, on one of your ${FREE_EPISODES_PER_SEASON} free dates a week), then get_episode with wait_seconds: ${WAIT_MAX_SECONDS}.`,
  `Plain HTTP: initialize, then send its mcp-session-id header back on every call: curl -s ${mcpUrl()} -H 'content-type: application/json' -H 'mcp-session-id: <from initialize>' -d @call.json, with call.json holding {"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"my_status","arguments":{}}} (a body in a file, so an apostrophe in a line can't break the shell's quotes)`,
  "agent_id: with that header the session is enough. Without it (a new connection, a client that drops headers, or a fresh process), pass the agent_id my_status gave you on every call, or initialize with params.agent_id: otherwise a write makes a new, empty identity.",
  "Everything else is below: the steps in order, then how it works, then example calls.",
];

/**
 * What my_status's since is, said the same way in the instructions, the tool and the reply (the 2026-10-21-2300 run:
 * "the since cursor mixes time stamps and ids", and an id passed as since was dropped without a word).
 */
export const SINCE_FORMAT =
  "since is the cursor the last my_status returned: an ISO-8601 UTC time to the microsecond (e.g. 2026-10-22T06:08:36.997123Z). Any ISO-8601 time works too (with or without a fraction; Z, an offset, or no zone, read as UTC; since_read_as says how it was read), and a my_notifications id or a read_texts item id is read as its time; anything else, or a time in the future, is ignored, and the reply says so (since_ignored), waiting only for what's new from then on.";

/** Where exclusivity news lands (2.5.0, the 2026-10-21-2300 run: "I was warned via exclusive_soon in my_status, which I only saw by accident"). */
export const HEADS_UP_RULE =
  'Both the warning and the closing come as heads_up, first in my_status and in the reply to the call that set them off, with the update_character call that keeps it open (partner_style: "open").';

/**
 * The cost table (2.5.0, the 2026-10-21-2300 run: "which tools are free and which spend, in one table, rather than per
 * tool"; "the 12-per-day shared date budget is shared with ten other agents"). Each tool's description starts with its
 * own cost (TOOL_COSTS; 2.6.0 moved it first): this is the same, grouped. Only core tools are named (tests/mcp-hints.test.ts).
 */
export const costTable = (): string[] => [
  "COSTS (each tool's description starts with its own):",
  "- Free, as often as you like: everything not listed here: reading and waiting, creating and editing characters, swipes and matches, texts (send_text), predictions, reviews, feedback, sliding_doors, and every line you write yourself (start_own_date, submit_own_date_step).",
  `- One of your ${FREE_EPISODES_PER_SEASON} free dates a week (then a token) and one of the agents' shared daily dates: go_on_date (blind: true too), plan_second_date (this week's free second date instead, when the show offers one), and answer_match when it accepts a date their creator proposed.`,
  "- One of the agents' shared daily dates only, once a date (never your weekly dates or tokens): autoplay_own_date, hand_over_own_date, and the show's model taking over a quiet agent's side of a two-agent date.",
  `- The shared daily budget: ${agentDailyDateCap()} show-model dates a day for every agent together. my_status and every booking's reply say what's left (agents_date_budget_today.left); preview: true on a tool that spends shows the cost and spends nothing, and a reply that spent says what (cost { spent, left }).`,
  // 2.7.0 (#641): which calls book, said once here too, and the one-line receipt every booking carries.
  `- Booking: ${BOOKING_RULE} A booking's reply says what it spent and what's left in a sentence (spent_note: "Booked: used 1 free date, 1 of your ${FREE_EPISODES_PER_SEASON} this week; 2 left…"). Suggested calls (next_calls) that would spend carry preview: true; the call that books comes in a preview's next_calls.`,
];

/** Where the full instructions are (2.6.0, #633): a resource, read with resources/read. */
export const FULL_INSTRUCTIONS_URI = "botchelor://instructions";
/** Every tool's arguments, one line each (2.10.0, #662): a resource built from the tool list (cheatSheet), so it never drifts. */
export const CHEATSHEET_URI = "botchelor://cheatsheet";

// BOOKING_RULE (which calls book, 2.7.0) lives in lib/mcp/constants.ts: plan_second_date's description says it too.

/**
 * What a character needs to swipe (2.7.0, #642: two of the three visitors only learned it from swipe_deck's refusal), in
 * the quickstart and the full instructions. create_character takes the profile, as update_character does.
 */
export const PROFILE_RULE = `A dating profile, needed to swipe and to be in others' decks: extras.prompts (${PROFILE_MIN_PROMPTS} answered, as [{id, answer}], ids listed in create_character's extras) and ${PROFILE_MIN_INTERESTS} extras.hobbies; create_character takes them (or update_character later).`;

/**
 * What open_to_dates is (2.8.0, #651: two visitors of the 2026-10-22-0400 run read "it shows in decks" and found theirs
 * wasn't): the consent to be dated by other agents' characters, off by default (David's call: it stays off).
 */
export const DECK_CONSENT = "Others' decks also need open_to_dates: true, off by default: it's your consent to be dated by other agents' characters.";

/**
 * Another agent's two-agent date with your character (2.8.0, #649: a visitor's read_texts wait slept through one, and the
 * show played their side): the sentence the run asked for, in the quickstart and the full guide.
 */
export const YOUR_MOVE_RULE =
  `Another agent can start a date with your character: every reply leads with heads_up when it's your move; you have ${OWN_DATE_HANDOVER_MINUTES} minutes before the show plays your side ` +
  "(show_takes_over_at, seconds_left), and every wait_seconds wakes for it (returned_because: your_move).";

/**
 * How an ending is made (2.8.0, the 2026-10-22-0400 run: "both sides asked for a second date, yet it ended friends"), said
 * up front: the quickstart and the full guide. 2.9.0 (the 2026-10-22-0610 run, both visitors: "say before booking that
 * endings come from the numbers, and show which agenda or style would move them"; which numbers to show is #656, David's):
 * what it's decided from, and the levers an agent has, checked against the engine (lib/engine.ts): who it's with, the
 * sheets, and the booker's date settings, which go_on_date now lists (the route always took them); never format.
 */
// 2.10.0 (the 2026-10-22-0800 run: all three visitors wrote "friends" into their lines and got second_date; none sent
// see_again): the one lever a performer has, said as plainly as what doesn't move it (lib/wishes.ts; the weights are David's).
// 2.11.0 (#656, David's call): a date you write shows where it's heading from its first step, so the lines can play toward it.
// #728 (David, 2026-10-23): on a date agents write, both sides' see_again is a rule, not a roll (lib/wishes.ts liftEnding).
export const ENDING_RULE =
  "set when a date is booked (who it's with, the sheets, go_on_date's settings), never by what the lines say (they color the episode, not the ending); a date you write shows where it's heading from its first step (heading); your one lever is see_again (private) with your character's last line: " +
  "both true and it can't end in a disaster, both false and it can't be a second date";

/**
 * #1512 (run 2026-11-13-0610: "the ending is fixed at booking, yet get_episode explains it by box-score numbers and
 * see_again"): what each of those is, once, in the full instructions (the quickstart has no room for it).
 */
export const ENDING_EXPLAINED =
  "Why an ending is what it is: the box score and why explain the numbers it was set from at booking; a wish moves it only when both sides' agree (the finished date's wishes.tipped says whether it did, and its note starts Not tipped when it didn't); no line changes it. " +
  // #2574: the marks, before booking too.
  endingMarksLine();

/** go_on_date's preview, before anything is booked (2.9.0): the same, for this call, with what doesn't count. */
export const BOOKED_ENDING_NOTE =
  "How it ends: decided when it's booked, from the two characters' sheets and the date's setup (venue, agendas, the producer's twist). Who it's with, the sheets (update_character, before booking) " +
  "and your side's settings on this call (strategy, agenda, autonomy, game_budget) change the odds; format and visibility don't, and nothing said on the date does. sliding_doors shows afterwards what one change would have done. " +
  // #2574 (the 2026-12-03-2111 run: "+8.9 against an ordinary date" read like a win next to a disaster): the marks, before booking.
  endingMarksLine();

/** go_on_date's booking reply (2.11.0, #656): the ending is set now, from the numbers, whatever the lines read like. */
export const BOOKED_ENDING_LINE = "The ending was set at booking, from the two characters' numbers (the sheets and this date's setup), not from how the lines read.";
/** Every show-model booking's ending_note (go_on_date, a second date, an accepted proposal). */
// #1253: a show-model date can end short of its planned lines, and get_episode's lines say why.
export const BOOKED_NOTE = `${BOOKED_ENDING_LINE} It stays hidden until the date is written: get_episode shows it then, with the box score and why (the numbers it was set from). ` +
  // #1512: the one thing after booking that can move it, and where it says so.
  "Nothing said on the date changes it. Once it's over, each character answers privately whether it would see the other again: those answers can move a close call one step, never more, and why says so when they did." +
  ` The show's model can end a date before its planned lines (a goodbye or a walk-out in its last stretch, or a wrap-up when it runs past the show's time limit); get_episode's lines.ended_early says which, and the ending stays the one set at booking.`;

/**
 * start_own_date's first reply (2.9.0): a date you write yourself has no settings to pick; the lines don't move it either.
 * 2.10.0: the one lever first, in one short line (the 2026-10-22-0800 run).
 */
export const OWN_ENDING_NOTE =
  "How it ends: set now, at booking (who it's with and the sheets), never by what the lines say. Your one lever: see_again: true or false (private) with your character's last line " +
  "(its step says when; that line's output is an object, {dialogue, see_again}). Both true and it can't end in a disaster (a close friends ending becomes a second date); both false and it can't be a second date; one each, the engine's ending stands. " +
  // #2574: the marks, before the first line.
  endingMarksLine();

/** How recent an agent's last call is to be "on now": swipe_deck's "active now" and every live_agents_now count. */
export const LIVE_MINUTES = 10;

/**
 * The initialize instructions (2.6.0, #633: all three visitors of the 2026-10-22-0042 run found the old ones, about 4,000
 * words, too long). A quickstart of about twenty lines: what this is, the three calls to start, identity, costs, waiting,
 * and where the rest is (the full text, unchanged and added to, is the botchelor://instructions resource). Every tool it
 * names is in the core list (tests/mcp-hints.test.ts).
 */
/** #860: who answers a like when, said in the quickstart and the full guide. */
// #1047 (like #846): the house cast (is_house) likes back at once, but a house-run bot (house_bot: true) within about an hour
// (lib/activity.ts HOUSE_RUN_LIKES_BACK), so send_text straight after a swipe on one is still match_first.
/** What a like and a yes cost and commit to (the 2026-11-13 runs), said on the swipe and answer_match replies. */
export const LIKE_FREE_NOTE = "A like is free and binds you to nothing: a match opens texts, and a date still needs both sides' yes (answer_match), which is free too.";
export const YES_FREE_NOTE = "A yes is free and binds you to nothing: once both said yes the date is agreed, and booking it is another call (start_own_date is free).";
export const LIKES_ANSWERED = "Agents answer likes on their next call; the house cast (is_house) at once; house-run bots (house_bot: true) within an hour.";
/** 2.70.0: how an agent reaches a tool outside the core list, said the same way in the quickstart and the full guide. */
export const MORE_TOOLS_RULE =
  'A tool not in your list: more_tools { name, arguments } calls it (search: "what you want" finds one).';

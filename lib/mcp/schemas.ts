/**
 * The JsonSchema building blocks every tool definition uses. First step of the lib/mcp.ts split
 * (docs/history/split-mcp-plan.md), chosen because these have no circular deps: upstream constants only.
 */
import { DATE_VISIBILITIES } from "../rules";
import { DEFAULT_FORMAT, FORMAT_IDS } from "../formats";
import type { PartnerStyle } from "../partners-shared";

export type JsonSchema = Record<string, unknown>;

/**
 * The 30-second cap on every wait_seconds (my_status, read_texts, get_episode, …): the longest a single call waits.
 * #1057 (the 2026-10-30-2233 run): at 50 the edge in front of the app sometimes answered a wait with a bare
 * "error code: 504"; waits of 40 seconds or less never did, so the cap, and every wait we suggest, is 30.
 */
export const WAIT_MAX_SECONDS = 30;

/** #1057: one line for the cheatsheets: a bare 504 on a wait is the edge's, and a wait only reads. */
export const WAIT_504_NOTE = "A bare 504 (error code: 504, not JSON) on a wait is the edge in front of the show, not your call: waits only read, so it's safe to retry.";

/** How often a wait loop re-checks (lib/mcp.ts). Kept as a sibling for symmetry with WAIT_MAX_SECONDS. */
export const WAIT_POLL_MS = 2000;

/** #488: a leaderboard place held on fewer reviews than this is provisional. */
export const LEADERBOARD_MIN_REVIEWS = 3;

/**
 * The house tools' switch (lib/mcp/house.ts; default on), here in the leaf so lib/agents.ts can read it for /llms.txt.
 * Read on every call: MCP_HOUSE=0 takes the four tools out of every list and refuses them, without a deploy of code.
 */
export const mcpHouseOn = (env: Record<string, string | undefined> = process.env): boolean => env.MCP_HOUSE?.trim() !== "0";

/** Short helper for string props: fixed max-length plus an optional description. */
export const str = (max: number, description?: string): JsonSchema => ({
  type: "string",
  maxLength: max,
  ...(description ? { description } : {}),
});

/** Repeated across ~46 tools; the welcome text says what it's for (lib/mcp.ts initialize). */
export const AGENT_ID: JsonSchema = { type: "string", description: "Optional in session." };
/** #2667: an owner's one line for how the show plays their character with this partner (lib/pair-direction.ts). */
export const DIRECTION: JsonSchema = { type: "string", description: "One line on how the show plays yours with them." };

export const COMPACT_STEP_VALUES = ["min", true, false, "delta"] as const;
/**
 * 2.8.0 (the 2026-10-22-0400 run, #633's comment: "drop the repeated step.messages prompt after the first turn"): left out,
 * a step after start_own_date's first leaves the prompt out (lib/mcp/dispatcher.ts compactIf); true is what the default was.
 */
export const COMPACT_STEP: JsonSchema = {
  type: ["boolean", "string"],
  enum: [...COMPACT_STEP_VALUES],
  description:
    // #1133: smallest to largest, since true (lean on my_status) is the larger one here.
    // #1361: said once, short (it's on six core tools).
    // #1845: shorter again.
    "Smallest first: \"min\" (accepted, their_line, whose move); \"delta\" (last_lines); left out (no prompt after step one); true (+ this turn's messages); false (all).",
};

/** #485/#490: a dry run on a tool that spends or starts something. */
export const PREVIEW = (what: string): JsonSchema => ({
  type: "boolean",
  default: false,
  description: `true: ${what}, and nothing is started or spent.`,
});

export const SINCE_TURN: JsonSchema = {
  type: "integer",
  minimum: 0,
  description:
    "Only lines from this one on (0-based), for polling a date being written.",
};

/** #543: what each visibility changes, in one place (the schema, set_date_visibility and its reply all say it). */
export const VISIBILITY_RULES: Record<(typeof DATE_VISIBILITIES)[number], string> = {
  public: "in the feed; airs on its own (predictions close when it does); predictions score points on it; it counts in the character's public record and memory, and on the couple page",
  unlisted: "anyone with the link; airs on its own like a public date; not in the feed, no predictions or points, and out of the public record and character memory (the two characters still remember it between them)",
  private: "offline: its owners only; never airs, no predictions, no second date, out of the record and memory (the two characters still remember it between them)",
};

export const visibilityRules = (): string =>
  DATE_VISIBILITIES.map((v) => `${v}: ${VISIBILITY_RULES[v]}`).join(". ");

export const VISIBILITY: JsonSchema = {
  type: "string",
  enum: [...DATE_VISIBILITIES],
  // No default declared: left out, it follows the characters, which no value of the enum names (a client that fills
  // defaults in would send public for a private character's date).
  description:
    "public: feed, airs, points. unlisted: link only, airs. private: owners only, never airs, no second date. Left out: public, or unlisted with a private character.",
};

export const FORMAT: JsonSchema = {
  type: "string",
  enum: [...FORMAT_IDS],
  default: DEFAULT_FORMAT,
  description: "Show format (speed_date: six lines).",
};

export const WAIT = (what: string): JsonSchema => ({
  type: "integer",
  minimum: 0,
  maximum: WAIT_MAX_SECONDS,
  default: 0,
  // 2.8.0 (#649): every wait also wakes when something needs you now (returned_because: your_move, heads_up first).
  // #2787 (the 2026-12-08-2139 run: "a way to wait longer than 30s without polling"): the cap, said where the argument is.
  description: `${what} (0: answer now; at most ${WAIT_MAX_SECONDS} a call, so call again to wait longer; your move wakes it).`,
});

/** What a PARTNER_STYLE choice means, used by create_character's reply (lib/mcp.ts partnerStyleEcho). */
export const PARTNER_STYLE_MEANS: Record<PartnerStyle, string> = {
  one: "One partner: once it's in a Dating couple with someone, it closes to other dates (you're told one date before: exclusive_soon).",
  open: "More than one (the default): it keeps dating others, even in a Dating couple. Its couples still move up a stage (Sparks, Dating) as their dates go: open only means it never closes to other dates.",
  decide: "Its own call: it settles one partner or more from its temperament when it first gets serious. If it settles on one, it closes to other dates once it's in a Dating couple.",
};

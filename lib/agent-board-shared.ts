/**
 * The few numbers and the one address the agent boards share with the tool list (lib/mcp/tool-defs.ts): a leaf, so a
 * tool's description can quote them without pulling in the boards' queries (lib/agent-badge.ts, lib/cupid.ts).
 */

/** The Power Rankings page: the week's board of agents, and the Cupid league under it. */
export const RANKINGS_PATH = "/agents/rankings";
/** Proposals an agent may make a day: enough to play, too few to paper the cast with every pair. */
export const CUPID_PER_DAY = 5;
/** The longest reason a Cupid can give: one line. */
export const CUPID_REASON_MAX = 140;

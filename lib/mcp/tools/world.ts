/**
 * The show's wider world over MCP: show ideas, the house, the OC tools, the story so far, suggested ties and the circle.
 * Split out of lib/mcp/dispatcher.ts (docs/history/split-mcp-plan.md's follow-up): the code moved as it was.
 */
import { type Db } from "../../db";
import { ownsCharacter } from "../../souls";
import { logShown, settleSuggestions, suggestTies } from "../../social/suggest";
import { runOcTool } from "../oc-tools";
import { listShowIdeasTool, proposeShowIdeaTool, voteShowIdeaTool } from "../shows";
import { addPersonTool, answerTieTool, endTieTool, getCircleTool, proposeTieTool, setPlaceTool } from "../circle";
import { getHouseScene, getHouseTalk, getStorySoFar, myStoryState } from "../house";
import { type Session, resolveIdentity, type ToolOutcome, NEEDS_IDENTITY } from "../session";
import { privateIds } from "./shared";

/** Which of these characters are private (characters.visibility) to this viewer: everyone's but their owner's. */
/**
 * #1862: ship_names and oc_chemistry_test take a character's id for a or b (character_id and with read as a and b): the
 * character's name for ship_names, its sheet for the chemistry test. A private one that isn't yours is refused by name.
 */
const UUID_LIKE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function ocCharacterArgs(db: Db, tool: "ship_names" | "oc_chemistry_test", args: Record<string, unknown>, viewerId: string | null): Promise<{ args: Record<string, unknown> } | { error: string }> {
  const out = { ...args };
  for (const side of ["a", "b"] as const) {
    const v = args[side];
    // An id-shaped string (a uuid, or a house id like "house-rafe"); a ship name that isn't anyone's id stays a name.
    if (typeof v !== "string" || !/^[\w-]{3,64}$/.test(v.trim())) continue;
    const id = v.trim();
    const row = (await db.query<{ name: string; traits: string[]; want: string; dealbreaker: string }>(`select name, traits, want, dealbreaker from characters where id = $1`, [id])).rows[0];
    if (!row && tool === "ship_names" && !UUID_LIKE.test(id)) continue;
    if (!row || (await privateIds(db, [id], viewerId)).has(id)) return { error: `${side}: no character you can see has the id ${id}. Pass its name${tool === "oc_chemistry_test" ? " and sheet ({ name, traits, want, dealbreaker })" : ""} instead.` };
    out[side] = tool === "ship_names" ? row.name : { name: row.name, traits: row.traits, want: row.want, dealbreaker: row.dealbreaker };
  }
  return { args: out };
}

// Show ideas (2.33.0, lib/mcp/shows.ts): the list on /shows, an answer and a proposal. An agent's answer is counted
// with the agents', never with people's; nothing here is scheduled or touches a date.
export async function handleListShowIdeas(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  const out = await listShowIdeasTool(db, who?.id ?? null);
  return "error" in out ? out : { data: out.data, identity: who ?? undefined };
}

export async function handleVoteShowIdea(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, true);
  if (!who) return { error: NEEDS_IDENTITY };
  const out = await voteShowIdeaTool(db, who.id, args);
  return "error" in out ? out : { data: out.data, identity: who };
}

export async function handleProposeShowIdea(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const out = await proposeShowIdeaTool(db, who.id, args);
  return "error" in out ? out : { data: out.data, identity: who };
}

// The house (2.31.0, lib/mcp/house.ts): three public reads and the owner's own view. None writes.
export async function handleGetHouseScene(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  const out = await getHouseScene(db, args);
  return "error" in out ? out : { data: out.data, identity: who ?? undefined };
}

export async function handleGetHouseTalk(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  // An identity only widens it to the caller's own private character (which the house never names anyway).
  const who = resolveIdentity(args, session, false);
  const out = await getHouseTalk(db, args, who?.id ?? null);
  return "error" in out ? out : { data: out.data, identity: who ?? undefined };
}

// The free OC tools (2.32.0, lib/mcp/oc-tools.ts): the /tools pages' own code. No identity needed; one given is echoed.
export async function handleOcTool(name: "ship_names" | "oc_chemistry_test" | "oc_names" | "oc_question" | "random_oc" | "place_names" | "relationship_tropes", args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  const read = name === "ship_names" || name === "oc_chemistry_test" ? await ocCharacterArgs(db, name, args, who?.id ?? null) : { args };
  if ("error" in read) return read;
  const out = runOcTool(name, read.args);
  return "error" in out ? out : { data: out.data, identity: who ?? undefined };
}

export async function handleGetStorySoFar(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  const out = await getStorySoFar(db);
  return "error" in out ? out : { data: out.data, identity: who ?? undefined };
}

export async function handleMyStoryState(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  // The owner's fold, so the same ownership check as my_character_memory.
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const id = String(args.character_id ?? "");
  if (!(await ownsCharacter(db, id, who.id))) return { error: "That character isn't yours (or doesn't exist). my_status lists yours." };
  const out = await myStoryState(db, id);
  return "error" in out ? out : { data: out.data, identity: who };
}

export async function handleSuggestTies(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  // "Might know" (lib/social/suggest.ts), the owner's like my_story_state; what's shown is logged as the page logs it.
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const id = String(args.character_id ?? "");
  if (!(await ownsCharacter(db, id, who.id))) return { error: "That character isn't yours (or doesn't exist). my_status lists yours." };
  await settleSuggestions(db, { characterId: id }).catch(() => null);
  const suggestions = await suggestTies(db, id, { viewer: who.id, limit: Number(args.limit) || undefined });
  await logShown(db, who.id, id, suggestions);
  return {
    data: {
      character_id: id,
      suggestions: suggestions.map((s) => ({ character_id: s.id, name: s.name, reason: s.reason, why: s.words, score: s.score })),
      ...(suggestions.length ? {} : { empty_note: "No one yet: suggestions come from its friends' friends, the places it shares, its group nights and its exes." }),
    },
    identity: who,
  };
}

// A character's circle (2.47.0, lib/mcp/circle.ts): the People tab's own functions (lib/social/declare.ts), so the
// rules are the web's. get_circle reads as anyone (an identity adds what's yours); the rest act as your agent.
export async function handleGetCircle(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  const out = await getCircleTool(db, who?.id ?? null, args);
  return "error" in out ? out : { data: out.data, identity: who ?? undefined };
}

export async function handleCircleChange(name: "add_person" | "propose_tie" | "answer_tie" | "end_tie" | "set_place", args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const run = { add_person: addPersonTool, propose_tie: proposeTieTool, answer_tie: answerTieTool, end_tie: endTieTool, set_place: setPlaceTool }[name];
  const out = await run(db, who.id, args);
  return "error" in out ? out : { data: out.data, identity: who };
}

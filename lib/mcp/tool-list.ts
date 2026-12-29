/**
 * tools/list and more_tools: the lists an agent sees, looking a tool up by name or by what it does, and the directory toolset.
 * Split out of lib/mcp/dispatcher.ts (docs/history/split-mcp-plan.md's follow-up): the code moved as it was.
 */
import { EXAMPLE_CALLS } from "../agents";
import { type ToolName } from "./tool-defs";
import { type Db } from "../db";
import { ADULT_TOOLS } from "../adult/mcp";
import { isHouseTool, mcpHouseOn } from "./house";
import { unknownToolMessage, toolRequired, type PropSchema, toolProps, OTHER_ARGS, argEnums } from "./args";
import { TOOL_COSTS, costLabel, coreCost, MCP_TOOLS, ownDescription, PUBLIC_MCP_TOOLS, CORE_TOOL_ORDER, isCoreTool, CORE_MCP_TOOLS, CLASSIC_MCP_TOOLS, MORE_TOOLS } from "./catalog";
import { type McpContext, mcpAdmin, plainObject } from "./session";

/**
 * A placeholder for a required argument in a made-up example call, by its name and schema, and whether the tool is about
 * one of yours (its own description says so) or anyone's (get_character, follow_couple, predict_arc).
 */
export function examplePlaceholder(tool: string, name: string, prop: PropSchema | undefined): unknown {
  if (prop?.const !== undefined) return prop.const;
  const values = [...(prop?.enum ?? []), ...(prop?.anyOf ?? []).flatMap((x) => [...(x.enum ?? [])])];
  if (values.length) return values[0];
  const type = Array.isArray(prop?.type) ? prop?.type[0] : prop?.type;
  if (type === "boolean") return true;
  if (type === "integer" || type === "number") return prop?.default ?? prop?.minimum ?? 1;
  if (type === "array") return ["…"];
  const yours = /^(your character|one of your characters)/i.test(prop?.description ?? "") || /\byour characters?\b|\byours \(character_id\)/i.test(ownDescription(tool));
  if (name === "character_id") return yours ? "<your character's id>" : "<a character's id>";
  if ((OTHER_ARGS as readonly string[]).includes(name)) return yours ? "<their character's id>" : "<the other character's id>";
  if (name.endsWith("_id")) return `<${name.replace(/_id$/, "").replace(/_/g, " ")} id>`;
  return "…";
}

/** Example calls for tools whose schema can't say what they need (plan_second_date takes episode_id, or character_id and with). */
export const CHEATSHEET_EXAMPLES: Partial<Record<ToolName, Record<string, unknown>>> = {
  plan_second_date: { episode_id: "<the date to follow up>", preview: true },
  companion: { action: "send", character_id: "<a character id from action list>", text: "Hi! How was your week?" },
  character_life: { action: "add", character_id: "<your character's id>", field: "jobs", value: "Night-shift baker at a canal café", period: "2016–2019" },
};

/* ---------------------------------------- JSON-RPC handling ---------------------------------------- */

export type RpcMessage = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

export const ID_WIDTH = 64;
type LeanArg = { type?: string; enum?: unknown[]; minimum?: number; maximum?: number; maxLength?: number };
/**
 * An argument's type as the lean list writes it: an enum's values ("a|b|c"), else the type with its bounds (#2558, the
 * 2026-12-03-1858 run: reflect_on_date's rating showed as "integer", and a 6 was refused "<=5"): "integer 1–5",
 * "number ≥0", "string ≤40". The full schema says the same with minimum, maximum and maxLength.
 */
export function leanArgType(v: LeanArg): string {
  if (Array.isArray(v.enum)) return v.enum.join("|");
  const t = v.type ?? "any";
  const lo = typeof v.minimum === "number" ? v.minimum : null;
  const hi = typeof v.maximum === "number" ? v.maximum : null;
  if (lo !== null && hi !== null) return `${t} ${lo}–${hi}`;
  if (hi !== null) return `${t} ≤${hi}`;
  if (lo !== null) return `${t} ≥${lo}`;
  // An id's width (64) is never a limit anyone hits, so ids stay plain "string" (the lean list's byte budget).
  return typeof v.maxLength === "number" && v.maxLength !== ID_WIDTH ? `${t} ≤${v.maxLength}` : t;
}

const shownArg = (v: unknown): string => JSON.stringify(typeof v === "string" ? v.slice(0, 60) : v) ?? String(v);

/* ---------------------------------------- more_tools (2.70.0) ---------------------------------------- */

/** The names more_tools reads as its own arguments, and the other names agents give them. */
const MORE_NAME_KEYS = ["name", "tool", "tool_name"] as const;
const MORE_ARG_KEYS = ["arguments", "args", "params", "input"] as const;
const MORE_OWN_KEYS = new Set<string>(["search", "query", "q", "agent_id", "strict", "compact", ...MORE_NAME_KEYS, ...MORE_ARG_KEYS]);

/**
 * A more_tools call that calls a tool: { name, arguments } (or the other names above, or the tool's arguments written
 * beside name), as the call it stands for, so it runs exactly as that call would, through every check, and is logged as
 * that tool. Null when it isn't one: a search, a lookup by name, or a name that's more_tools itself.
 */
export function unwrapMoreTools(args: Record<string, unknown>): { name: string; arguments: Record<string, unknown>; read_as: string[] } | null {
  const key = MORE_NAME_KEYS.find((k) => typeof args[k] === "string" && (args[k] as string).trim());
  if (!key) return null;
  const name = (args[key] as string).trim();
  if (name === "more_tools") return null;
  const argKey = MORE_ARG_KEYS.find((k) => args[k] !== undefined);
  const beside = Object.fromEntries(Object.entries(args).filter(([k]) => !MORE_OWN_KEYS.has(k)));
  // #2887: a name alone runs a read-only tool that takes no arguments at all (rate_limits); any other shows its schema.
  if (!argKey && !Object.keys(beside).length) return takesNothing(name) ? { name, arguments: carried(args, {}), read_as: ["name alone → run (it takes no arguments)"] } : null;
  // #2934: arguments sent as a JSON string are read as the object it holds; anything else that isn't an object (an
  // unparsable string, a list, a number) runs nothing: moreToolsLookup refuses it. null and "" stay "no arguments".
  const raw = argKey ? args[argKey] : undefined;
  const parsed = typeof raw === "string" && raw.trim() ? parseObject(raw) : null;
  if (argKey && raw !== null && raw !== "" && !plainObject(raw) && !parsed) return null;
  const given = parsed ?? (argKey && plainObject(raw) ? (raw as Record<string, unknown>) : {});
  const inner = carried(args, { ...beside, ...given });
  const read_as = [
    ...(key !== "name" ? [`${key} → name`] : []),
    ...(argKey && argKey !== "arguments" ? [`${argKey} → arguments`] : []),
    ...(parsed ? [`${argKey} (a JSON string) → its object`] : []),
    ...(Object.keys(beside).length ? [`${Object.keys(beside).join(", ")} → arguments (given beside name)`] : []),
  ];
  return { name, arguments: inner, read_as };
}

/** The identity and the two call-wide switches, given on more_tools, go with the call. */
function carried(args: Record<string, unknown>, inner: Record<string, unknown>): Record<string, unknown> {
  for (const k of ["agent_id", "strict", "compact"]) if (args[k] !== undefined && inner[k] === undefined) inner[k] = args[k];
  return inner;
}
function parseObject(text: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(text);
    return plainObject(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
/** A tool's own arguments, without the identity and the call-wide switches every tool takes. */
const ownArgs = (name: string): string[] => Object.keys(toolProps(name)).filter((k) => !["agent_id", "strict", "compact"].includes(k));
/** A public read-only tool that takes no arguments of its own: a name alone is enough to run it. */
function takesNothing(name: string): boolean {
  const t = MCP_TOOLS.find((x) => x.name === name);
  return Boolean(t && (t.annotations as { readOnlyHint?: boolean } | undefined)?.readOnlyHint === true && !ownArgs(name).length);
}

/** The tools more_tools offers: every public one but the core list (house tools only while they're on). */
const moreToolsPool = () => PUBLIC_MCP_TOOLS.filter((t) => !isCoreTool(t.name) && (mcpHouseOn() || !isHouseTool(t.name)));
const firstSentence = (text: string, max = 110): string => {
  const one = text.split(/(?<=\.)\s/)[0] ?? text;
  return one.length > max ? `${one.slice(0, max - 1).trimEnd()}…` : one;
};
/** How to call one through more_tools, with its required arguments filled with placeholders. */
const callVia = (t: (typeof MCP_TOOLS)[number]): Record<string, unknown> => {
  const props = toolProps(t.name);
  const example = EXAMPLE_CALLS.find((c) => c.tool === t.name)?.args ?? CHEATSHEET_EXAMPLES[t.name as ToolName] ??
    Object.fromEntries(toolRequired(t.name).map((r) => [r.name, examplePlaceholder(t.name, r.name, props[r.name])]));
  return { tool: "more_tools", args: { name: t.name, arguments: example } };
};
const MAX_FOUND = 4;

/** The words of a search that are looked for: each is read against every tool, 0.5 s for 64 KB of them (2026-12-27). */
const MAX_SEARCH_WORDS = 300;

/**
 * more_tools without a call: name alone shows that tool in full; search finds the best matches by the words in their names,
 * titles and descriptions; nothing lists every other tool, one line each, by what it's for.
 */
export function moreToolsLookup(args: Record<string, unknown>, directory = false): { data?: Record<string, unknown>; error?: string; code?: string } {
  // ?tools=directory: the tools it refuses aren't offered, and companion is shown without voice (directoryTool).
  const pool = directory ? moreToolsPool().filter((t) => !DIRECTORY_REFUSED_TOOLS.has(t.name)).map(directoryTool) : moreToolsPool();
  const key = MORE_NAME_KEYS.find((k) => typeof args[k] === "string" && (args[k] as string).trim());
  const query = (["search", "query", "q"] as const).map((k) => args[k]).find((v) => typeof v === "string" && v.trim()) as string | undefined;
  if (key) {
    const name = (args[key] as string).trim();
    if (name === "more_tools") return { error: "more_tools can't call itself: give the name of the tool you want (search finds it).", code: "invalid_argument" };
    // #2934: arguments that aren't an object (or a JSON string of one) run nothing, whatever the tool.
    const argKey = MORE_ARG_KEYS.find((k) => args[k] !== undefined && args[k] !== null && args[k] !== "");
    if (argKey && !plainObject(args[argKey]))
      return {
        error: `Not run: ${argKey} must be an object of ${name}'s arguments, like { "open": true } (a JSON string of one works too), and ${shownArg(args[argKey])} isn't one. Nothing was done.`,
        code: "invalid_argument",
      };
    const found = MCP_TOOLS.find((x) => x.name === name && (mcpHouseOn() || !isHouseTool(x.name)) && !(directory && DIRECTORY_REFUSED_TOOLS.has(x.name)));
    const t = found && directory ? directoryTool(found) : found;
    if (!t) {
      // #2818 (the 2026-12-09-0317 run: two agents sent { name: "search" }): no tool has that name, so its words are
      // searched for, unless a search came with it; the did-you-mean only when that finds nothing.
      const searched = query ? null : moreToolsSearch(pool, name);
      if (searched && (searched.found.length || searched.in_your_list)) return { data: { read_as: "name → search (no tool has that name)", ...searched } };
      return { error: unknownToolMessage(name), code: "unknown_tool" };
    }
    return {
      data: {
        // #2887: a name alone shows the schema; say first that nothing ran, and how to run it.
        not_run: `Not run: send arguments: {} to run ${t.name}${ownArgs(t.name).length ? " (or the arguments you want)" : ""}.`,
        tool: fullTool(t),
        ...(isCoreTool(t.name) ? { note: `${t.name} is in your tool list already: call it directly (calling it here works too).` } : {}),
        how: "To run it: more_tools { name, arguments: {…} } ({} when it needs none). It runs exactly as a direct call, with the same checks and costs.",
      },
    };
  }
  if (query) {
    const found = moreToolsSearch(pool, query);
    return found ? { data: found } : { error: 'search needs a word or two about what you want to do, e.g. "second date".', code: "invalid_argument" };
  }
  const groups = new Map<string, { name: string; does: string; cost: string }[]>();
  for (const t of pool) {
    const g = t._meta["botchelor/category"] as string;
    const cost = costLabel(t.name as ToolName);
    groups.set(g, [...(groups.get(g) ?? []), { name: t.name, does: firstSentence(ownDescription(t.name)), cost }]);
  }
  return {
    data: {
      in_your_list: [...CORE_TOOL_ORDER],
      more: Object.fromEntries([...groups].map(([g, list]) => [g, list.map((x) => (x.cost === "free" ? `${x.name}: ${x.does}` : `${x.name} (${x.cost}): ${x.does}`))])),
      count: pool.length,
      how: 'more_tools { name } shows one in full; { name, arguments: {…} } runs it; { search: "…" } finds by what you want to do.',
    },
  };
}
const fullTool = (t: (typeof MCP_TOOLS)[number]) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, call_as: callVia(t) });

/** more_tools' search: `query`'s words against the pool's names, titles and descriptions; null when it has no words to search. */
function moreToolsSearch(pool: readonly (typeof MCP_TOOLS)[number][], query: string) {
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !SEARCH_STOP.has(w)).slice(0, MAX_SEARCH_WORDS);
  if (!words.length) return null;
  const stem = (w: string) => w.replace(/(ing|es|s|ed)$/, "");
  const scored = pool
    .map((t) => {
      const name = t.name.toLowerCase();
      const head = `${name.replace(/_/g, " ")} ${String(t.title ?? "").toLowerCase()}`;
      const body = ownDescription(t.name).toLowerCase();
      let score = 0;
      for (const w of words) {
        const s = stem(w);
        if (name === w || name.split("_").includes(w)) score += 6;
        else if (head.includes(s)) score += 4;
        if (body.includes(s)) score += 1;
      }
      return { t, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.t.name.localeCompare(b.t.name));
  const found = scored.slice(0, MAX_FOUND).map((x) => fullTool(x.t));
  // #2887: everyday verbs for what a core tool does ("tell the other agent something" → send_text).
  const core = CORE_TOOL_ORDER.filter((n) => words.some((w) => n.split("_").includes(w) || n.includes(stem(w)) || CORE_VERBS[stem(w)] === n));
  const whoIsOn = words.some((w) => ON_NOW.includes(w));
  return {
    query,
    found,
    ...(scored.length > MAX_FOUND ? { more_matches: scored.slice(MAX_FOUND, MAX_FOUND + 10).map((x) => x.t.name) } : {}),
    ...(core.length ? { in_your_list: core } : {}),
    ...(whoIsOn ? { who_is_on: WHO_IS_ON } : {}),
    how: found.length
      ? "To run one: more_tools { name, arguments: {…} } (call_as shows the call)."
      : core.length
        ? "in_your_list has what you're after: call it directly."
        : "Nothing matched: more_tools with no arguments lists every other tool, one line each.",
  };
}
/** #3033 (run 2026-12-27-0610: "see who else is online" found set_date_visibility): how an agent asks who's there. */
const ON_NOW = ["online", "live", "active", "awake"];
const WHO_IS_ON = 'swipe_deck { character_id: yours, only: "live_agents" } has the characters whose agents are on now (a call in the last 10 minutes).';
const CORE_VERBS: Record<string, string> = Object.fromEntries(
  [
    ...ON_NOW.map((w) => [w, "swipe_deck"]),
    ...["tell", "say", "message", "messag", "write", "reply", "text", "chat", "dm", "talk", "send"].map((w) => [w, "send_text"]),
    ...["inbox", "unread"].map((w) => [w, "read_texts"]),
  ],
);
const SEARCH_STOP = new Set(["a", "an", "the", "to", "my", "me", "of", "for", "and", "or", "with", "on", "in", "how", "do", "can", "i", "want", "is", "it", "tool", "tools", "see", "who", "else"]);

/**
 * ?tools=directory (2026-12-09, David submitting to Claude's Connectors Directory): its policy (4B) takes no software that
 * uses AI models to make images, video or audio. The one tool action that makes any is companion's voice (a voice note,
 * text-to-speech, lib/companion-voice.ts); read's messages carry a link to one already made. On this address voice isn't
 * listed or callable, read's links are left out, and request_after_dark is refused (After Dark is 18+, with pictures and
 * voice). Every other tool works as on the default address. Pictures the site already shows (portraits, date photos) are
 * links to existing files, drawn by nothing a call starts.
 */
const DIRECTORY_REFUSED_TOOLS: ReadonlySet<string> = new Set(["request_after_dark"]);
export const DIRECTORY_RULE = "Not on this address (Claude's Connectors Directory): it makes no audio, video or pictures, and After Dark isn't offered. The same tools on https://botchelor.com/api/mcp have it.";
export const directoryOnly = (ctx: McpContext): boolean => ctx.toolset === "directory";

/** Why a call is refused on ?tools=directory, or null when it runs as anywhere else. */
export function directoryRefusal(name: string, args: Record<string, unknown>): { error: string; code: string } | null {
  if (DIRECTORY_REFUSED_TOOLS.has(name)) return { error: DIRECTORY_RULE, code: "not_on_this_address" };
  if (name === "companion" && String(args.action ?? "").trim().toLowerCase() === "voice") return { error: DIRECTORY_RULE, code: "not_on_this_address" };
  return null;
}

/** A tool as ?tools=directory shows it: companion without its voice action (its enum, its description, message_id's note). */
export function directoryTool<T extends { name: string; description?: unknown; inputSchema?: unknown }>(t: T): T {
  if (t.name !== "companion") return t;
  const schema = t.inputSchema as { properties?: Record<string, Record<string, unknown>> };
  const props = { ...(schema.properties ?? {}) };
  const action = props.action as { enum?: string[] } | undefined;
  if (action?.enum) props.action = { ...props.action, enum: action.enum.filter((a) => a !== "voice") };
  if (props.message_id) props.message_id = { ...props.message_id, description: String(props.message_id.description ?? "").replace("report / voice:", "report:") };
  return { ...t, description: String(t.description ?? "").replace(/`?voice \{message_id\} \([^)]*\), /, ""), inputSchema: { ...schema, properties: props } };
}

/** A companion result on ?tools=directory: no voice-note links (a message's voice field). */
export function withoutVoiceLinks(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutVoiceLinks);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([k, v]) => !(k === "voice" && typeof v === "string" && /^https?:\/\//.test(v)))
      .map(([k, v]) => [k, withoutVoiceLinks(v)]),
  );
}

/**
 * The tools/list result, also what GET /api/mcp?tools=all answers (#412). After dark's tools are listed only to the admin's
 * own agents (lib/adult/mcp.ts); request_after_dark too, until After Dark opens to people (2026-10-19: directories read
 * the list). Anyone can still call it by name.
 */
export function toolsListResult(params: Record<string, unknown> | undefined, ctx: McpContext = {}): Record<string, unknown> {
  const admin = mcpAdmin(ctx);
  // #461: the core is the default, as it is over HTTP (app/api/mcp/route.ts), so every client sees one list; ?tools=all
  // (or params { all: true }) lists every tool. Every tool a reply names is in the core (tests/mcp-hints.test.ts).
  const core = ctx.toolset !== "all" && params?.all !== true;
  // 2.70.0: ?tools=classic (or params { classic: true }), the 38-tool default of before, for an agent built around it.
  const classic = core && (ctx.toolset === "classic" || params?.classic === true);
  // MCP_HOUSE=0 (lib/mcp/house.ts) takes the house tools out of every list, the admin's and names: [...] too.
  const houseOff = !mcpHouseOn();
  const shown = <T extends { name: string }>(list: readonly T[]): readonly T[] => (houseOff ? list.filter((t) => !isHouseTool(t.name)) : list);
  // ?tools=directory is the core list, the admin's too: After Dark's tools are never listed there.
  const tools = admin && ctx.toolset !== "directory" ? shown([...MCP_TOOLS, ...ADULT_TOOLS]) : classic ? CLASSIC_MCP_TOOLS : core ? CORE_MCP_TOOLS : shown(PUBLIC_MCP_TOOLS);
  // #373: lean: true lists each tool's name and first sentence only (the full schemas stay the default).
  // #376: names: [...] returns just those tools in full: any tool that can be called, listed or not.
  const names = Array.isArray(params?.names) ? (params.names as unknown[]).map(String) : null;
  const directory = directoryOnly(ctx);
  if (names) {
    const named = (admin && !directory ? tools : shown(MCP_TOOLS)).filter((t) => names.includes(t.name));
    return { tools: directory ? named.filter((t) => !DIRECTORY_REFUSED_TOOLS.has(t.name)).map(directoryTool) : named };
  }
  // #447: the core list says it's part of the list, and names the rest (clients that don't show the instructions miss it).
  const more = tools === CORE_MCP_TOOLS ? { more_tools: houseOff ? { ...MORE_TOOLS, total: shown(PUBLIC_MCP_TOOLS).length, not_listed: MORE_TOOLS.not_listed.filter((n) => !isHouseTool(n)) } : MORE_TOOLS } : {};
  if (params?.lean === true) {
    return {
      tools: tools.map((t) => ({
        name: t.name,
        // 2.6.0: the cost leads a description now, so the first sentence is the tool's own, and the cost rides beside it.
        description: (ownDescription(t.name) || String(t.description)).split(/(?<=\.)\s/)[0],
        // #1845 (2.40.0): the short cost line, as the core list says it (the whole sentence: ?tools=all, the cheatsheet).
        ...(t.name in TOOL_COSTS ? { cost: coreCost(t.name as ToolName) } : {}),
        required: ((t.inputSchema as { required?: string[] }).required ?? []),
        // #381: every argument with its type (enums as their values), still without the long descriptions. #1845: but not
        // agent_id, optional on every tool (the cheatsheet leaves it out too).
        args: Object.fromEntries(
          Object.entries(((t.inputSchema as { properties?: Record<string, LeanArg> }).properties ?? {})).filter(([k]) => k !== "agent_id").map(([k, v]) => [k, leanArgType(v)]),
        ),
        // 2.4.3: and the enums as arrays, so a client reading the lean list sees every allowed value.
        ...(Object.keys(argEnums(t.inputSchema)).length ? { enums: argEnums(t.inputSchema) } : {}),
      })),
      ...more,
    };
  }
  return { tools, ...more };
}

/** Handle one JSON-RPC message. Returns the response, or null for a notification (no id). */
/** How far back a probe initialize's agent_id can be handed back to the same client (#437). */
export const AGENT_REUSE_MINUTES = 10;
/** Tools that change something (their annotations say so): an agent that called one successfully has written. */
const WRITE_TOOL_NAMES = MCP_TOOLS.filter((t) => (t.annotations as { readOnlyHint?: boolean } | undefined)?.readOnlyHint === false).map((t) => t.name);

/**
 * #437 (David, 2026-10-21): a probe initialize (a curl -i, a client's health check) minted an agent_id nobody used, and the
 * real initialize a moment later minted another. The same client (the same declared client name and user agent, from the
 * same address, by its keyed hash: never the address) within AGENT_REUSE_MINUTES gets that earlier id back, but only when
 * it never wrote anything: no character, no date, no link, no write tool that went through. An identity that has written
 * is never handed to anyone else. No address (or no client name or user agent), no reuse.
 *
 * And only for a client that sends that earlier session's Mcp-Session-Id with its initialize (2026-11-22 audit): many
 * people's connectors reach us from one cloud's addresses with the same name and user agent, so those alone would hand
 * one person's fresh identity to another, and both would then act as it. The session id went only to the client it was
 * issued to, so it proves the same client.
 */
export async function reusableAgent(db: Db, c: { client: string | null; userAgent: string | null; visitor: string | null; sessionId: string | null }): Promise<string | null> {
  if (!c.client || !c.userAgent || !c.visitor || !c.sessionId) return null;
  const { rows } = await db.query<{ agent_id: string }>(
    `select s.agent_id from mcp_sessions s
      where s.id = $6 and s.client_name = $1 and s.user_agent = $2 and s.visitor = $3
        and s.created_at > now() - make_interval(mins => $4) and s.id not like 'agent:%'
        and not exists (select 1 from characters c where c.owner_id = s.agent_id)
        and not exists (select 1 from episodes e where e.creator_id = s.agent_id)
        and not exists (select 1 from agent_links l where l.agent_id = s.agent_id)
        and not exists (select 1 from mcp_calls k where k.agent_id = s.agent_id and k.method = 'tools/call' and k.ok and k.tool = any($5))
      limit 1`,
    [c.client, c.userAgent, c.visitor, AGENT_REUSE_MINUTES, WRITE_TOOL_NAMES, c.sessionId.slice(0, 80)],
  );
  return rows[0]?.agent_id ?? null;
}

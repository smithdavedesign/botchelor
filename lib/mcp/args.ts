/**
 * Reading a call's arguments: type and enum problems, did-you-mean, aliases and normaliseArgs.
 * Split out of lib/mcp/dispatcher.ts (docs/history/split-mcp-plan.md's follow-up): the code moved as it was.
 */
import { createHmac } from "node:crypto";
import { WAIT_MAX_SECONDS, editDistance } from "./index";
import { SHEET_PROPS } from "./constants";
import { MY_STATUS_INCLUDES } from "./tool-defs";
import { mayOpenDateSql } from "../date-access";
import { type Db } from "../db";
import { knownToSql } from "../brought";
import { TURN_FIELDS, foldTurnFields } from "../own-date";
import { extrasJsonSchema } from "../extras";
import { ROLEPLAY_ANSWERS } from "../roleplays";
import { MCP_TOOLS, PUBLIC_MCP_TOOLS, CORE_TOOL_ORDER } from "./catalog";
import { ALL_TOOLS_HINT } from "./instructions";
import { errorCode } from "./session";

/** my_status's include (2.5.0): the full blocks asked for by name (MY_STATUS_INCLUDES); one string works too. */
export const includes = (raw: unknown): Set<string> =>
  new Set((Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : []).map((x) => String(x).trim().toLowerCase()).filter((x) => (MY_STATUS_INCLUDES as readonly string[]).includes(x)));

/** Dry-run flags agents send (#485, #490), in the order a tool's own one is looked for. */
export const SAFETY_FLAGS = ["preview", "check_only", "check", "dry_run", "dryrun", "dry"] as const;
export const truthy = (v: unknown): boolean => v === true || v === "true" || v === 1;
export const toolIsReadOnly = (name: string): boolean => Boolean(MCP_TOOLS.find((t) => t.name === name)?.annotations.readOnlyHint);

// editDistance now lives in lib/mcp/edit-distance.ts (first phase of the split).

/** The tools whose names are close to a mistyped one, best first (listed tools before by-name ones). */
export function nearestTools(name: string, max = 3): string[] {
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
  const n = norm(name);
  if (!n) return [];
  const listed = new Set(PUBLIC_MCP_TOOLS.map((t) => t.name));
  const most = Math.max(2, Math.floor(n.length / 4));

  return MCP_TOOLS.map((t) => {
    const m = norm(t.name);
    const d = editDistance(n, m, most);
    // A name inside the other ("notifications" for my_notifications) counts as close, however long the rest is.
    const inside = n.length >= 4 && (m.includes(n) || n.includes(m));
    return { name: t.name, score: inside ? Math.min(d, 1) : d, listed: listed.has(t.name) };
  })
    .filter((x) => x.score <= most)
    .sort((x, y) => x.score - y.score || Number(y.listed) - Number(x.listed))
    .slice(0, max)
    .map((x) => x.name);
}

/** #423, #468: an unknown tool's error names close tools, and says where the full list is. */
export function unknownToolMessage(name: string): string {
  const near = nearestTools(name);
  return (
    `unknown tool: ${name || "(none)"}.` +
    (near.length ? ` Did you mean ${near.join(", ")}?` : "") +
    ` tools/list shows the ${CORE_TOOL_ORDER.length} core tools; more_tools { search: "what you want to do" } finds any other, or POST tools/list to ${ALL_TOOLS_HINT} (or send params { all: true }) for all ${PUBLIC_MCP_TOOLS.length}.`
  );
}

/** The argument names a tool's input schema declares. */
export const toolArgNames = (name: string): Set<string> =>
  new Set(Object.keys(((MCP_TOOLS.find((t) => t.name === name)?.inputSchema as { properties?: Record<string, unknown> } | undefined)?.properties) ?? {}));

/** The arguments a tool's input schema requires, each with its description. */
export const toolRequired = (name: string): { name: string; description?: string }[] => {
  const schema = MCP_TOOLS.find((t) => t.name === name)?.inputSchema as { required?: string[]; properties?: Record<string, { description?: string }> } | undefined;
  return (schema?.required ?? []).map((k) => ({ name: k, description: schema?.properties?.[k]?.description }));
};

/** One argument's schema, as far as the type checks read it. */
export type PropSchema = { type?: string | string[]; enum?: readonly unknown[]; anyOf?: PropSchema[]; const?: unknown; default?: unknown; description?: string; minimum?: number; maximum?: number; minItems?: number; maxItems?: number; maxLength?: number; items?: PropSchema; properties?: Record<string, PropSchema> };
export const toolProps = (name: string): Record<string, PropSchema> =>
  ((MCP_TOOLS.find((t) => t.name === name)?.inputSchema as { properties?: Record<string, PropSchema> } | undefined)?.properties ?? {});

/**
 * An argument's type in words and an example value, from its schema (2.7.0, #642: '"yes" is required' named neither, and
 * all three visitors of the 2026-10-22-0215 run guessed). Booleans, enums, numbers, lists and objects; null for a plain
 * string, whose description says what it is better than "a string".
 */
export function argShape(prop: PropSchema | undefined): { type: string; example: unknown } | null {
  if (!prop) return null;
  if (prop.const !== undefined) return { type: JSON.stringify(prop.const), example: prop.const };
  const values = [...(prop.enum ?? []), ...(prop.anyOf ?? []).flatMap((x) => [...(x.enum ?? [])])];
  if (values.length) return { type: `one of ${values.map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join(", ")}`, example: values[0] };
  const type = Array.isArray(prop.type) ? prop.type[0] : prop.type;
  if (type === "boolean") return { type: "true or false", example: true };
  if (type === "integer" || type === "number") {
    return { type: prop.minimum !== undefined && prop.maximum !== undefined ? `a number from ${prop.minimum} to ${prop.maximum}` : "a number", example: prop.minimum ?? 1 };
  }
  if (type === "array") return { type: "a list", example: prop.items?.enum?.length ? [prop.items.enum[0]] : ["…"] };
  if (type === "object") return { type: "an object", example: {} };
  return null;
}

/** A missing required argument, said with its type and an example when the schema has them (2.7.0, #642). */
export function missingText(tool: string, m: { name: string; description?: string }): string {
  const shape = argShape(toolProps(tool)[m.name]);
  if (!shape) return `"${m.name}" is required${m.description ? `: ${m.description}` : "."}`;
  return `"${m.name}" is required: ${shape.type} (e.g. "${m.name}": ${JSON.stringify(shape.example)})${m.description ? `. ${m.description}` : "."}`;
}

/**
 * #2617 (the 2026-12-04-0210 run: "get_agent advertises agent_id but errors: handle is required"): tools that look someone
 * up by public handle only. agent_id is just the caller's identity there, so their "takes" lists leave it out, and a call
 * without the handle says how lookups work.
 */
export const BY_HANDLE_ONLY = new Set(["get_agent"]);

/** Required arguments a preview doesn't need: it shows what each answer would do (2.7.0, #641). */
export const PREVIEW_SKIPS: Record<string, readonly string[]> = { answer_match: ["yes"], answer_date_proposal: ["accept"], swipe: ["like"] };

/**
 * Arguments a tool reads in more than one type on purpose (a swipe's "right", #313; a vote given as up: true, #416), or
 * doesn't use: left out of the type check.
 */
const BOOLEAN_WORDS_OK: Record<string, readonly string[]> = { swipe: ["like"], check_originality: ["attest", "open_to_dates", "age"], vote_feedback: ["vote"] };

/**
 * #1880 (the 2026-11-20-0610 run: "predict accepted ending as an alias but its error says pick, and the docs say pick"):
 * the arguments read under another name (normaliseArgs' "ending → pick"), so a refusal about one names what was sent too.
 */
export function sentAsOf(aliased: string[]): Record<string, string> {
  return Object.fromEntries(aliased.flatMap((a) => {
    const m = /^(\w+) → (\w+)$/.exec(a);
    return m ? [[m[2], m[1]]] : [];
  }));
}
const sentAsWords = (sentAs: Record<string, string>, k: string): string => (sentAs[k] ? ` (you sent ${sentAs[k]})` : "");

/**
 * 2.7.0 (#642): a boolean or enum argument given as the wrong type. "true"/"false" as text read as the boolean (said in
 * read_arguments_as); anything else is refused with the type and an example, so nothing is done on a guess (answer_match
 * read yes: "yes" as a no, and a no is final). A wrong word for an enum is left to the tool, which reads synonyms.
 * 2.48.1 (search_characters took limit: "lots" and query: 42, and answered as if neither was sent): a number given as text
 * ("10") is read as the number, anything else for a number is refused the same way; a text argument given a number or
 * true/false is read as its text, and given a list or an object is refused.
 */
export function typeProblem(tool: string, args: Record<string, unknown>, sentAs: Record<string, string> = {}): { args: Record<string, unknown>; read: string[]; error?: string } {
  const props = toolProps(tool);
  let out = args;
  const read: string[] = [];
  for (const [k, v] of Object.entries(args)) {
    const p = props[k];
    if (!p || v === undefined || v === null || BOOLEAN_WORDS_OK[tool]?.includes(k)) continue;
    if (p.type === "boolean" && typeof v !== "boolean") {
      const word = typeof v === "string" ? v.trim().toLowerCase() : "";
      // 2.10.0 (#662: answer_match with answer: "yes"): yes and no read as the boolean too, never as its opposite.
      // #2785 (the 2026-12-08-2035 run: compact: "min" works on my_status, swipe and send_text, and swipe_deck refused it):
      // on a boolean compact (swipe_deck, feedback_board, find_matches, ...), "min" is the shortest there is: true.
      const as = word === "true" || word === "yes" || (k === "compact" && word === "min") ? true : word === "false" || word === "no" ? false : null;
      if (as !== null) {
        out = { ...out, [k]: as };
        read.push(`${k}: "${String(v)}" → ${as}`);
        continue;
      }
      return { args, read, error: `Not valid — ${k}${sentAsWords(sentAs, k)}: true or false, not ${JSON.stringify(v)} (e.g. "${k}": true). Nothing was done.` };
    }
    // #2440 (six runs: reflect_on_date's worked as a bare string got "expected array, received string"): a list of words
    // given as one word (or "a, b") is read as the list.
    if (p.type === "array" && typeof v === "string" && p.items && Array.isArray(p.items.enum)) {
      const list = v.split(",").map((x) => x.trim()).filter(Boolean);
      out = { ...out, [k]: list };
      read.push(`${k}: ${JSON.stringify(v)} → ${JSON.stringify(list)} (a list)`);
      continue;
    }
    const shape = Array.isArray(p.enum) && p.enum.every((x) => typeof x === "string") && typeof v !== "string" ? argShape(p) : null;
    if (shape) return { args, read, error: `Not valid — ${k}${sentAsWords(sentAs, k)}: ${shape.type}, not ${JSON.stringify(v)} (e.g. "${k}": ${JSON.stringify(shape.example)}). Nothing was done.` };
    if ((p.type === "integer" || p.type === "number") && typeof v !== "number") {
      const n = typeof v === "string" && v.trim() ? Number(v.trim()) : NaN;
      if (Number.isFinite(n)) {
        out = { ...out, [k]: n };
        read.push(`${k}: ${JSON.stringify(v)} → ${n}`);
        continue;
      }
      const number = argShape(p)!;
      return { args, read, error: `Not valid — ${k}${sentAsWords(sentAs, k)}: ${number.type}, not ${JSON.stringify(v)} (e.g. "${k}": ${JSON.stringify(number.example)}). Nothing was done.` };
    }
    if (p.type === "string" && !p.enum && !p.anyOf && p.const === undefined && typeof v !== "string") {
      if (typeof v === "number" || typeof v === "boolean") {
        out = { ...out, [k]: String(v) };
        read.push(`${k}: ${JSON.stringify(v)} → ${JSON.stringify(String(v))}`);
        continue;
      }
      const what = Array.isArray(v) ? "a list" : "an object";
      return { args, read, error: `Not valid — ${k}${sentAsWords(sentAs, k)}: text, not ${what} (e.g. "${k}": "…"). Nothing was done.` };
    }
    // #1213 (the 2026-11-01-1105 run: update_character's soul sent as a string came back "expected object, received string",
    // naming none of its keys): an object argument given as anything else is refused here, with the keys it takes.
    if (p.type === "object" && (typeof v !== "object" || Array.isArray(v))) {
      const keys = objectKeys(k, p);
      const example = Object.fromEntries(keys.filter((x) => x !== "local_only").slice(0, 2).map((x) => [x, exampleValue(objectProps(k, p)[x])]));
      const what = Array.isArray(v) ? "a list" : typeof v === "string" ? "a string" : JSON.stringify(v);
      return {
        args,
        read,
        error: `Not valid — ${k}${sentAsWords(sentAs, k)}: an object, not ${what} (e.g. "${k}": ${JSON.stringify(example)}${keys.length ? `; keys: ${keys.join(", ")}` : ""}). Nothing was done.`,
      };
    }
  }
  // #2837 (the 2026-12-09 run 22: reflect_on_date's rating 8 came back "Too big: expected number to be <=5"): a score or a
  // pick out of its range is refused here, saying the scale, before the tool's own check. A count (limit, batch, days,
  // timeout_seconds) or a progress is the tool's to clamp, so only these are.
  for (const k of RANGE_REFUSED) {
    const p = props[k];
    const v = out[k];
    if (typeof v !== "number" || !p || p.minimum === undefined || p.maximum === undefined) continue;
    const n = p.type === "integer" ? Math.round(v) : v;
    if (n >= p.minimum && n <= p.maximum) continue;
    const scale = k === "match" ? `${p.minimum} to ${p.maximum}` : `on a ${p.minimum} to ${p.maximum} scale (${p.maximum} is the best)`;
    return { args, read, error: `Not valid — ${k}${sentAsWords(sentAs, k)}: ${scale}, not ${JSON.stringify(v)} (e.g. "${k}": ${Math.round((p.minimum + p.maximum) / 2)}). Nothing was done.` };
  }
  return { args: out, read };
}
/** #2837: the numbers refused out of range, with the scale said (rating, stars) or the range (a tournament's match). */
export const RANGE_REFUSED = ["rating", "stars", "match"] as const;

/**
 * An object argument's own keys (#1213). update_character's soul, extras and temperament are trimmed to a description to
 * keep the core list small, so their keys come from the full sheet schema (lib/mcp/constants.ts SHEET_PROPS) and, for
 * extras, which only points at its shape there, from lib/extras.ts.
 */
function objectProps(k: string, p: PropSchema): Record<string, PropSchema> {
  if (p.properties && Object.keys(p.properties).length) return p.properties;
  if (k === "extras") return ((extrasJsonSchema() as { properties?: Record<string, PropSchema> }).properties ?? {});
  return ((SHEET_PROPS as unknown as Record<string, PropSchema | undefined>)[k]?.properties ?? {});
}
const objectKeys = (k: string, p: PropSchema): string[] => Object.keys(objectProps(k, p));
/** A stand-in value for one key of an object argument's example (#1213). */
function exampleValue(p: PropSchema | undefined): unknown {
  const type = Array.isArray(p?.type) ? p.type[0] : p?.type;
  return type === "number" || type === "integer" ? 0.5 : type === "boolean" ? true : type === "array" ? ["…"] : type === "object" ? {} : "…";
}

/** Enum arguments a tool reads its own synonyms for, refusing what it can't read ("like" for likable): left to the tool. */
const ENUM_OWN_WORDS: Record<string, readonly string[]> = { rate_character: ["category"], review_character: ["tags"], vote_feedback: ["vote"], predict_arc: ["pick"], swipe: ["like"] };
/** Enum arguments that only shape the reply: an unknown value is noted, never refused. */
const COSMETIC_ENUMS = new Set(["compact", "include"]);

/**
 * 2.8.0 (#650, the 2026-10-22-0400 run: go_on_date and start_own_date took format: "nonsense" and quietly played classic): a
 * string outside an argument's list. The same word written another way ("Speed Date" for speed_date) is read as it and said
 * (read_arguments_as). Otherwise a call that spends or writes is refused before anything is done, naming the values; a read,
 * a preview or a reply-shaping argument drops it, says so (warning, ignored_values) and runs with the default. An argument
 * the tool needs and has no default for is refused either way.
 */
/**
 * #2489 (the 2026-12-02-0251 run: both visitors sent drama_pick: "leaves_first", the question's name): what an enum's
 * values stand for, said in its refusal.
 */
const ENUM_MEANING: Record<string, string> = {
  "predict.drama_pick":
    " drama_pick answers the date's drama question (leaves_first: who leaves the date first?): a is the first character named (character_a), b the second, neither: they leave together (together is read as neither). leaves_first is the question, not an answer.",
};

/**
 * #2638 (the 2026-12-04-0448 run: predict took drama_pick: "together" as invalid, while endings_lately calls that ending
 * "they leave together"): words for a value that the show itself uses, read as that value and said in read_arguments_as.
 * Keys are written as `word()` writes them (lower case, underscores).
 */
const ENUM_ALIASES: Record<string, Record<string, string>> = {
  "predict.drama_pick": { together: "neither", leave_together: "neither", they_leave_together: "neither", both: "neither", nobody: "neither", none: "neither" },
};

export function enumProblem(tool: string, args: Record<string, unknown>, sentAs: Record<string, string> = {}): { args: Record<string, unknown>; read: string[]; notes: string[]; ignored: Record<string, unknown>; error?: string } {
  const props = toolProps(tool);
  const required = new Set(toolRequired(tool).map((r) => r.name));
  const dry = SAFETY_FLAGS.some((f) => truthy(args[f]));
  const reads = toolIsReadOnly(tool);
  const word = (s: string) => s.trim().toLowerCase().replace(/[\s-]+/g, "_");
  let out = args;
  const read: string[] = [];
  const notes: string[] = [];
  const ignored: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args)) {
    const p = props[k];
    if (!p || v === undefined || v === null || ENUM_OWN_WORDS[tool]?.includes(k)) continue;
    const list = Array.isArray(p.enum) ? p.enum : p.items && Array.isArray(p.items.enum) ? p.items.enum : null;
    const strings = (list ?? []).filter((x): x is string => typeof x === "string");
    if (!strings.length) continue;
    // A boolean in the list reads as its word too (compact: "false"), as typeProblem reads booleans.
    const allowed = new Set([...strings, ...(list ?? []).filter((x) => typeof x === "boolean").map(String)]);
    const given = Array.isArray(v) ? v : [v];
    const bad = given.filter((x) => typeof x === "string" && !allowed.has(x));
    if (!bad.length) continue;
    const aliases = ENUM_ALIASES[`${tool}.${k}`] ?? {};
    const readAs = (x: string): string | null => strings.find((s) => word(s) === word(x)) ?? aliases[word(x)] ?? null;
    const fixed = bad.map((x) => readAs(String(x)));
    if (fixed.every((f) => f !== null)) {
      const value = Array.isArray(v) ? v.map((x) => (typeof x === "string" && !allowed.has(x) ? readAs(x) : x)) : fixed[0];
      out = { ...out, [k]: value };
      read.push(`${k}: ${bad.map((b) => JSON.stringify(b)).join(", ")} → ${fixed.join(", ")}`);
      continue;
    }
    const values = strings.join(", ");
    const wrong = bad.filter((_, i) => fixed[i] === null).map((b) => JSON.stringify(b)).join(", ");
    if ((!reads && !dry && !COSMETIC_ENUMS.has(k)) || (required.has(k) && p.default === undefined && !Array.isArray(v))) {
      // What each value means, when the schema says (partner_style's one/open/decide), as the tools' own refusals did.
      const about = typeof p.description === "string" && p.description ? ` ${p.description.replace(/\s*$/, "").replace(/([^.])$/, "$1.")}` : "";
      // #2440: a list says it's a list, and how long it may be.
      const oneOf = p.type === "array" ? `a list of ${typeof p.maxItems === "number" ? `up to ${p.maxItems} ` : ""}of ${values}` : `one of ${values}`;
      return { args, read, notes, ignored, error: `Not valid — ${k}${sentAsWords(sentAs, k)}: ${oneOf}; got ${wrong}.${about}${ENUM_MEANING[`${tool}.${k}`] ?? ""} Nothing was done or spent.` };
    }
    const kept = Array.isArray(v) ? v.filter((x) => typeof x !== "string" || allowed.has(x)) : undefined;
    if (kept && kept.length) out = { ...out, [k]: kept };
    else {
      const { [k]: _dropped, ...rest } = out;
      out = rest;
    }
    ignored[k] = v;
    notes.push(`${wrong} isn't ${Array.isArray(v) ? "one of" : "a"} ${k}${sentAsWords(sentAs, k)}${Array.isArray(v) ? "'s values" : ""}: ${kept?.length ? "left out" : p.default !== undefined ? `used ${String(p.default)} (the default)` : "used the default"}; ${k} is one of ${values}.`);
  }
  return { args: out, read, notes, ignored };
}

/** vote_show_idea's three switches (#2475: read from answer too). */
const SHOW_IDEA_SWITCHES = ["watch", "enter", "produce"] as const;

/** Names agents guess for one tool's argument (#223, sim runs 4–5): read as the tool's own. */
export const TOOL_ALIASES: Record<string, Record<string, string>> = {
  // #2440 (the 2026-12-01-1347 and 2026-12-02-0124 runs: "note is a natural name for the reflection field").
  reflect_on_date: { text: "reflection", content: "reflection", note: "reflection", notes: "reflection", body: "reflection", message: "reflection" },
  // #424: the feedback fields are the likeliest to be guessed under other names.
  send_feedback: {
    broke: "problems", issues: "problems", confused: "problems", confusing: "problems", bugs: "problems", problem: "problems",
    feedback: "message", wanted: "wants", wish: "wants", want: "wants", wishes: "wants", liked_best: "liked", likes: "liked", like: "liked",
    // #2481 (the 2026-12-02-0152 run: "send_feedback ignored my first call field text" and saved a rating-only row): the
    // body of the feedback under the names agents give it, as review_character has them (#869). Suggestions are wants.
    text: "message", comment: "message", comments: "message", note: "message", notes: "message", body: "message", content: "message", review: "message",
    suggestion: "wants", suggestions: "wants", suggest: "wants", idea: "wants", ideas: "wants", improvements: "wants",
  },
  // 2.9.0: from is the sender here (your character), never the one it's texting.
  send_text: { message: "text", from: "character_id" },
  // #2594 (the 2026-12-03-2325 run: "send_text takes {to, text}, send_letter takes {to_character_id, body}"): its sibling's
  // names, and the ones agents give a letter.
  send_letter: {
    to: "to_character_id", with: "to_character_id", partner_id: "to_character_id", target_id: "to_character_id", from: "character_id",
    text: "body", message: "body", content: "body", letter: "body",
  },
  // #1528 (the 2026-11-13-1020 run: "companion rejected message"): the message under the names agents give it.
  companion: { message: "text", content: "text", body: "text" },
  swipe: { action: "like", direction: "like", choice: "like" },
  // 2.9.0 (the 2026-10-22-0610 run: "predict with ending instead of pick was rejected").
  predict: { ending: "pick", outcome: "pick" },
  rate_character: { rating: "category", kind: "category", type: "category" },
  // #512: target_id (and the rest) name the character being reviewed, when character_id isn't given.
  review_character: {
    rating: "stars", score: "stars", star: "stars", text: "review", comment: "review", body: "review",
    // #869 (the 2026-10-25-0746 run: "my text was dropped. A 5-star review saved with no body"): the description calls it a line.
    line: "review", message: "review", review_text: "review", note: "review", content: "review",
    target_id: "character_id", with: "character_id", to: "character_id" },
  // #495: guess_dealbreaker dropped "guess" with only a warning.
  guess_dealbreaker: { guess: "pick", answer: "pick", choice: "pick", option: "pick", dealbreaker: "pick" },
  // #416: vote_feedback refused "id" and "up".
  vote_feedback: { id: "item_id", item: "item_id", feedback_id: "item_id", direction: "vote", value: "vote", up: "vote" },
  // The 2026-10-21-0159 run: about for with.
  leave_nudge: { about: "with", text: "note", message: "note", nudge: "note" },
  // 2.10.1 (#672): the line itself under its own name, when output isn't given (a turn's other fields beside it fold in).
  // #1362: the speaking character, as agents name it.
  submit_own_date_step: { dialogue: "output", line: "output", speaker: "character_id", speaker_id: "character_id" },
  // #1847 (the 2026-11-19-1819 run: name_b got "did you mean a").
  ship_names: { name_a: "a", name_b: "b", name1: "a", name2: "b", first: "a", second: "b", character_id: "a", with: "b", partner_id: "b" },
  // #1862 (the 2026-11-19-1952 run: "oc_chemistry_test/ship_names take a/b not character_id"): the names every other tool
  // uses; an id there reads as that character (ocCharacterArgs).
  oc_chemistry_test: { character_id: "a", with: "b", partner_id: "b" },
  // #2473, #2474 (the 2026-12-01-2301 and -2330 runs: "post_confessional takes text, not body", "rejects episode_id"): the
  // names its sibling tools use. upvote_confessional's id under the names agents guess (the 2026-12-02-0840 run: id).
  post_confessional: { body: "text", message: "text", content: "text", confessional: "text", episode_id: "about_episode", episode: "about_episode" },
  upvote_confessional: { id: "confessional_id", confessional: "confessional_id" },
  // #2482 (the 2026-12-02-0152 run: "job on create_character -> Ignored: job"): a job is said in the bio.
  create_character: { job: "bio", occupation: "bio" },
  update_character: { job: "bio", occupation: "bio" },
  // #2695 (the 2026-12-04-1154 run: propose_tie's "line" got "did you mean since?"): story is its one line on how they
  // know each other, under the names agents give it.
  propose_tie: {
    line: "story", text: "story", message: "story", description: "story", how: "story", how_they_met: "story", note: "story",
    notes: "story", backstory: "story", history: "story", details: "story", summary: "story",
  },
  // #3032 (the 2026-12-27-0610 run: "propose_match {a, b}: character_a is required"): the two as the couple tools take them
  // (COUPLE_ALIASES), under this tool's own names.
  propose_match: { a: "character_a", b: "character_b" },
};

/**
 * #1191 (the 2026-11-01-0610 run: "'agree: true' gives missing_argument 'answer'"): a tool whose answer is one word of a
 * list takes that word as a flag (agree: true for answer: "agree"), when it's the only one set and answer isn't given.
 */
const ANSWER_AS_FLAG: Record<string, { arg: string; words: readonly string[] }> = { answer_roleplay: { arg: "answer", words: ROLEPLAY_ANSWERS } };

/**
 * Tools whose character_id is the other character, anyone's but never yours (2.10.1, #671): a review is never of your own.
 * The names agents give the other character (OTHER_ALIASES) read as its character_id, as TOOL_ALIASES has target_id, with
 * and to; and when the call names more than one character, the one that isn't yours is the one meant (reviewTarget).
 */
export const NOT_YOURS = new Set<string>(["review_character"]);
/**
 * Aliases that are the tool's own word as much as its argument's name, read without a read_arguments_as line (2.7.0, #644:
 * leave_nudge's "about → with" read as noise beside a reply that didn't say it had saved anything).
 */
const QUIET_ALIASES: Record<string, readonly string[]> = { leave_nudge: ["about"] };

/** The names a hint is looked for: arguments sent as a 60 KB string are 60,000 names, 1.1 s of hints (2026-12-27). */
const MAX_ARG_HINTS = 20;

/**
 * "Did you mean" for arguments a tool doesn't take (2026-10-21-0159 run): the closest name it does take, by spelling
 * (or one inside the other: "partner" for "partner_id"). Empty when nothing is close. #1321 (the 2026-11-04-0610 run:
 * browse_episodes with exclude: "mine"): a name and value the wrong way round, where the value is an argument the tool
 * takes and the name one of its values, is named the right way round (mine: "exclude").
 */
export function argHints(name: string, unknown: string[], args: Record<string, unknown> = {}): string[] {
  const known = [...toolArgNames(name)];
  const enums = argEnums(MCP_TOOLS.find((t) => t.name === name)?.inputSchema);
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");

  return unknown.slice(0, MAX_ARG_HINTS).flatMap((u) => {
    const elsewhere = OTHER_TOOL_ARGS[name]?.[u];
    if (elsewhere) return [elsewhere(args)];
    const value = typeof args[u] === "string" ? String(args[u]).trim() : "";
    if (enums[value]?.includes(u)) return [`"${u}": ${JSON.stringify(value)} is the wrong way round: did you mean ${value}: "${u}"?`];
    // #2695: a name the tool reads as one of its own (TOOL_ALIASES) is that one, never a near spelling of another
    // ("line" is propose_tie's story, not since). It's only left over when the real one was given beside it.
    const alias = TOOL_ALIASES[name]?.[u];
    if (alias && known.includes(alias)) return [`"${u}": did you mean "${alias}"? (${alias} was given too, so ${u} was left out.)`];
    const n = norm(u);
    if (!n) return [];
    const best = known
      .map((k) => {
        const m = norm(k);
        // #1847: a one- or two-letter name sits inside almost anything ("a" in "nameb"), so "inside" needs three on both sides.
        const inside = Math.min(n.length, m.length) >= 3 && (m.includes(n) || n.includes(m));
        return { k, d: inside ? 1 : editDistance(n, m) };
      })
      .filter((x) => x.d <= Math.max(2, Math.floor(n.length / 3)))
      .sort((a, b) => a.d - b.d)[0];
    return best ? [`"${u}": did you mean "${best.k}"?`] : [];
  });
}

/**
 * #1340 (the 2026-11-05-1606 run: two visitors put wait_seconds on send_text and were told only "Ignored: wait_seconds"):
 * an argument this tool doesn't take that another tool does, for the same thing, names that call instead of a spelling.
 */
const OTHER_TOOL_ARGS: Record<string, Record<string, (args: Record<string, unknown>) => string>> = {
  // #2440: feedback is sorted by its fields, not a kind.
  send_feedback: { kind: () => `"kind": send_feedback has no kind: what broke goes in problems, what you'd want in wants, what worked in liked.` },
  // #2482: a job is part of the bio (read as bio when bio isn't given; beside a bio it needs to go inside it).
  create_character: { job: () => `"job": there's no job field: say it in bio ("… works as a …").`, occupation: () => `"occupation": there's no occupation field: say it in bio.` },
  update_character: { job: () => `"job": there's no job field: say it in bio ("… works as a …").`, occupation: () => `"occupation": there's no occupation field: say it in bio.` },
  send_text: {
    wait_seconds: (args) => {
      const id = (k: string, fallback: string) => (typeof args[k] === "string" && args[k] !== "" ? JSON.stringify(args[k]) : fallback);
      return `"wait_seconds": send_text doesn't wait; read_texts { character_id: ${id("character_id", "<yours>")}, with: ${id("to", "<to>")}, wait_seconds: ${WAIT_MAX_SECONDS} } waits for their reply (a reply already in comes straight back).`;
    },
  },
};

/** The arguments that take a character's id (#176: they read each other's names), and what each id kind looks like. */
const CHARACTER_ID_ARGS = ["character_id", "partner_id", "with", "to", "target_id"] as const;
const ID_KINDS = {
  character: "a character id (a house character's like house-nell, anyone else's a 36-character id: my_status lists yours, search_characters finds others)",
  episode: "an episode id (a date's 36-character id: my_dates lists yours, browse_episodes everyone's)",
} as const;

/**
 * 2.6.0 (the 2026-10-22-0042 run: '"character_id isn't one of your characters" is accurate, but it never says what was
 * wrong with the id'): an error about an id says which kind each id argument takes and, when the value given isn't that
 * kind, what it is: a date's id where a character's goes, a character's where a date's goes, a name, or nothing on the
 * show. Null when every id given is the right kind (the error's own words say what's wrong then), or the error isn't about ids.
 * A private date that isn't `asking`'s is nothing on the show (lib/date-access.ts).
 */
export async function idHint(db: Db, args: Record<string, unknown>, error: string, asking: string | null): Promise<{ text: string; expected: Record<string, string>; got: Record<string, string> } | null> {
  const code = errorCode(error).code;
  const named = [...CHARACTER_ID_ARGS, "episode_id"].filter((k) => typeof args[k] === "string" && args[k] !== "");
  if (!named.length || !(code === "not_found" || code === "not_yours" || named.some((k) => error.includes(k)))) return null;
  const expected: Record<string, string> = {};
  const got: Record<string, string> = {};
  const parts: string[] = [];
  for (const k of named) {
    const value = String(args[k]).slice(0, 80);
    const want = k === "episode_id" ? "episode" : "character";
    const is = (
      await db.query<{ character: string | null; episode: boolean }>(
        `select (select name from characters where id = $1) as character, exists (select 1 from episodes e where e.id = $1 and ${mayOpenDateSql("e", "$2::text")}) as episode`,
        [value, asking],
      )
    ).rows[0];
    const what = is?.character ? `a character id (${is.character})` : is?.episode ? "an episode id (a date's)" : /\s/.test(value.trim()) ? "a name, not an id" : "not an id of anything on the show";
    if ((want === "character" && is?.character) || (want === "episode" && is?.episode)) continue;
    expected[k] = `${want} id`;
    got[k] = what;
    parts.push(`${k} takes ${ID_KINDS[want]}; "${value}" is ${what}.`);
  }
  return parts.length ? { text: parts.join(" "), expected, got } : null;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const idsIn = (v: unknown): string[] => (typeof v === "string" ? (UUID.test(v.trim()) ? [v.trim()] : []) : v && typeof v === "object" ? Object.values(v).flatMap(idsIn) : []);

/**
 * The ids in a call that name a character off the show (lib/brought.ts) that somebody else brought: ids of nothing to this
 * caller, whichever argument they come in. The caller is the agent the call names, else its session's. One read, whoever
 * asks about what: a second would take longer over an id that's somebody's.
 */
export async function strangersIn(db: Db, args: Record<string, unknown>, agentId: string | null, sessionId: string | null): Promise<string[]> {
  const ids = Object.entries(args).flatMap(([arg, v]) => (arg === "agent_id" ? [] : idsIn(v)));

  if (!ids.length) return [];
  const { rows } = await db.query<{ id: string }>(
    `select id from characters c where id = any($1) and not ${knownToSql("c", "coalesce($2::text, (select agent_id from mcp_sessions where id = $3))")}`,
    [ids, agentId, sessionId],
  );

  return rows.map((r) => r.id);
}

/**
 * The id of nothing that's asked about in place of a stranger's: always the same one, since a tool may keep what it worked
 * out by the words it was given, and one that only the server can work out.
 */
export function standInFor(id: string): string {
  const hex = createHmac("sha256", process.env.SESSION_SECRET ?? "").update(`stand-in:${id}`).digest("hex");

  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/, "$1-$2-$3-$4-$5");
}

/** The same JSON, each id in it written as the one it's paired with. */
export const renamed = <V>(value: V, ids: readonly (readonly [string, string])[]): V =>
  JSON.parse(ids.reduce((text, [from, to]) => text.replaceAll(from, to), JSON.stringify(value))) as V;

/** The names agents give a date's id (2.8.0): read as episode_id wherever a tool takes one. */
export const EPISODE_ALIASES = ["date_id", "episode", "episodeId", "dateId", "date"] as const;

/**
 * #2588 (the 2026-12-03-2250 run: get_episode { id } got '"episode_id" is required', though go_on_date's reply calls the
 * date's id episode.id): a bare id is episode_id too, on a tool that takes episode_id and no id of its own, with no alias
 * of its own for id (vote_feedback's id is item_id), and whose other ids (character_id, confessional_id…) were all given,
 * so id can't mean one of them. Kept out of EPISODE_ALIASES, whose other readers (writeRisk, reviewTarget) would take any
 * id for a date's.
 */
export function bareIdIsEpisode(name: string, known: ReadonlySet<string>, given: Record<string, unknown>): boolean {
  if (!known.has("episode_id") || known.has("id") || TOOL_ALIASES[name]?.id) return false;
  const others = [...known].filter((k) => k !== "episode_id" && k !== "agent_id" && (/_ids?$/.test(k) || OTHER_ARGS.includes(k)));
  return others.every((k) => given[k] !== undefined && given[k] !== "");
}

/** What tools call "the other character", and the names agents guess for it (#176: to, with, target_id, card_id…). */
export const OTHER_ARGS = ["with", "to", "target_id", "partner_id"];
// 2.9.0 (the 2026-10-22-0610 run: "read_texts uses with, send_text to, go_on_date partner_id"): partner and target too.
// 2.10.0 (the 2026-10-22-0800 run: a visitor's guessed partner argument was refused on go_on_date): the longer spellings.
export const OTHER_ALIASES = [
  "with", "to", "target_id", "partner_id", "partner", "target", "other_id", "card_id", "from", "other",
  "partner_character_id", "other_character_id", "target_character_id", "their_character_id", "with_id", "to_id", "match_id", "recipient", "recipient_id",
];

/**
 * 2.10.0 (#662, the 2026-10-22-0800 run: swipe with verdict, answer_match with answer, browse_episodes with
 * open_for_predictions): names guessed on any tool, each read as the first of its targets the tool takes. The collision guard
 * (genericAliases): never a name the tool takes itself, never onto an argument already given, never a name the tool's own
 * aliases (TOOL_ALIASES) send elsewhere, and never when two guesses with different values point at one argument.
 */
export const GENERIC_ALIASES: Record<string, readonly string[]> = {
  open_for_predictions: ["open"], open_only: ["open"], only_open: ["open"], predictable: ["open"],
  // my_status' and my_notifications' cursor is since; read_texts' page cursor is before.
  cursor: ["since", "before"],
  since: ["after"],
  wait: ["wait_seconds", "timeout_seconds"], timeout: ["wait_seconds", "timeout_seconds"], timeout_seconds: ["wait_seconds"], wait_seconds: ["timeout_seconds"],
  my_character_id: ["character_id"], my_character: ["character_id"], character: ["character_id"], char_id: ["character_id"],
  // #868 (the 2026-10-25-0746 run: go_on_date with venue said "Ignored: venue" and booked, spending a date, at a place the show dealt).
  venue: ["place"], location: ["place"], where: ["place"],
};
/** #1528: browse_episodes' status, as agents word it. */
const BROWSE_STATUS_WORDS: Record<string, "open" | "aired"> = {
  open: "open", upcoming: "open", unaired: "open", pending: "open", predictable: "open", live: "open", scheduled: "open",
  aired: "aired", revealed: "aired", finished: "aired", done: "aired", ended: "aired", past: "aired", complete: "aired", completed: "aired",
};
/** Words for a tool's one yes-or-no answer (swipe's like, answer_match's yes, answer_date_proposal's accept), read as it. */
const ANSWER_WORDS = ["verdict", "decision", "choice", "answer", "response", "reply"] as const;

/** The tool's one required boolean, its answer (like, yes, accept, open), or null when it has none or several. */
const answerArg = (name: string): string | null => {
  const props = toolProps(name);
  const bools = toolRequired(name).filter((r) => props[r.name]?.type === "boolean").map((r) => r.name);
  return bools.length === 1 ? bools[0] : null;
};

/**
 * The generic aliases a call's arguments take on one tool (2.10.0, #662), pure: which guessed name maps onto which of the
 * tool's own, under the guard above. `known` is the tool's own argument names; `own` its TOOL_ALIASES.
 */
export function genericAliases(known: ReadonlySet<string>, args: Record<string, unknown>, own: Readonly<Record<string, string>> = {}, answer: string | null = null): { from: string; to: string }[] {
  const given = (k: string) => args[k] !== undefined && args[k] !== "";
  const candidates: { from: string; to: string }[] = [];
  for (const from of Object.keys(args)) {
    if (known.has(from) || own[from] !== undefined || !given(from) || from === "agent_id") continue;
    const to = (answer && (ANSWER_WORDS as readonly string[]).includes(from) ? [answer] : (GENERIC_ALIASES[from] ?? [])).find((k) => known.has(k));
    if (to && !given(to)) candidates.push({ from, to });
  }
  // Two guesses for one argument, with different values: which was meant isn't clear, so neither is read.
  return candidates.filter((c) => !candidates.some((d) => d !== c && d.to === c.to && JSON.stringify(args[d.from]) !== JSON.stringify(args[c.from])))
    .filter((c, i, all) => all.findIndex((d) => d.to === c.to) === i);
}
/** 2.9.0 (follow_couple called with a and b returned '"with" is required'): tools about a couple, either of whom can be anyone's. */
export const COUPLE_TOOLS = new Set(["follow_couple", "predict_arc", "get_relationships"]);
export const COUPLE_ALIASES: readonly (readonly [string, string])[] = [["a", "character_id"], ["character_a", "character_id"], ["b", "with"], ["character_b", "with"]];

/**
 * Which name a tool's other character came under, to read as its own (2.9.0's collision guard, pure): none when the tool
 * takes two of those names (they'd mean different characters), when it has the other character already, or when its own
 * aliases send that name elsewhere (send_text's from is the sender). Null when there's nothing to map.
 */
export function otherCharacterAlias(
  known: ReadonlySet<string>,
  args: Record<string, unknown>,
  mappedElsewhere: ReadonlySet<string> = new Set(),
  /** 2.10.1 (#671): the argument a tool takes the other character in, when it isn't one of OTHER_ARGS (review_character's character_id). */
  canonicalArg?: string,
): { from: string; to: string } | null {
  const own = canonicalArg && known.has(canonicalArg) ? [canonicalArg] : OTHER_ARGS.filter((k) => known.has(k));
  if (own.length !== 1) return null;
  const canonical = own[0];
  if (args[canonical] !== undefined && args[canonical] !== "") return null;
  const alias = OTHER_ALIASES.find((k) => k !== canonical && !known.has(k) && !mappedElsewhere.has(k) && args[k] !== undefined && args[k] !== "");
  return alias ? { from: alias, to: canonical } : null;
}

/**
 * Agents' guesses mapped onto the tool's own names (#176): a tool that takes one of OTHER_ARGS accepts any of the
 * others for it, and says which it mapped. (agent_id is accepted by every tool: it's who you are, even on a read.)
 */
export function normaliseArgs(name: string, given: Record<string, unknown>): { args: Record<string, unknown>; aliased: string[] } {
  const known = toolArgNames(name);
  const aliased: string[] = [];
  // 2.8.0 (the 2026-10-22-0400 run: "get_own_date_step doesn't take date_id"): a date's id under another name is episode_id,
  // on every tool that takes one.
  if (known.has("episode_id") && (given.episode_id === undefined || given.episode_id === "")) {
    const alias = [...EPISODE_ALIASES, ...(bareIdIsEpisode(name, known, given) ? ["id"] : [])].find((k) => !known.has(k) && given[k] !== undefined && given[k] !== "");
    if (alias) {
      const { [alias]: value, ...rest } = given;
      given = { ...rest, episode_id: value };
      aliased.push(`${alias} → episode_id`);
    }
  }
  for (const [from, to] of Object.entries(TOOL_ALIASES[name] ?? {})) {
    if (given[from] !== undefined && given[to] === undefined && !known.has(from)) {
      const { [from]: value, ...rest } = given;
      given = { ...rest, [to]: value };
      if (!QUIET_ALIASES[name]?.includes(from)) aliased.push(`${from} → ${to}`);
    }
  }
  // The 2026-11-28 simulation: read_letters' box in the words mail tools use (sent, inbox) fell through to all.
  if (name === "read_letters" && typeof given.box === "string") {
    const box = ({ sent: "out", outbox: "out", inbox: "in", received: "in" } as Record<string, string>)[given.box.trim().toLowerCase()];
    if (box) {
      aliased.push(`box "${given.box}" → "${box}"`);
      given = { ...given, box };
    }
  }
  // #2475 (five runs from 2026-12-01-2359: vote_show_idea with answer: "watch" got "Say what you'd do"): answer names the
  // switches to turn on, a word or a list of them (watch, enter, produce), when none of the three is given.
  if (name === "vote_show_idea" && given.answer !== undefined && SHOW_IDEA_SWITCHES.every((k) => given[k] === undefined)) {
    const words = (Array.isArray(given.answer) ? given.answer : String(given.answer).split(/[\s,|+&]+/)).map((w) => String(w).trim().toLowerCase()).filter(Boolean);
    const on = SHOW_IDEA_SWITCHES.filter((k) => words.includes(k));
    if (on.length && words.every((w) => (SHOW_IDEA_SWITCHES as readonly string[]).includes(w) || w === "and")) {
      const { answer, ...rest } = given;
      given = { ...rest, ...Object.fromEntries(on.map((k) => [k, true])) };
      aliased.push(`answer: ${JSON.stringify(answer)} → ${on.map((k) => `${k}: true`).join(", ")}`);
    }
  }
  // #2474 (the 2026-12-01-2330 run: "upvote_confessional rejected character_id"): an upvote is the agent's, whichever of
  // its characters was named, so a character_id beside the confessional's id is read and set aside, never refused.
  if (name === "upvote_confessional" && given.character_id !== undefined && given.confessional_id !== undefined) {
    const { character_id: _c, ...rest } = given;
    given = rest;
    aliased.push("character_id: set aside (an upvote is your agent's, not one character's)");
  }
  // #2446 (seven runs from 2026-12-01-1420: "get_episode refuses compact while other tools accept it"): get_episode's short
  // form is the date without its lines (ending, why, box score and transcript_total stay).
  if (name === "get_episode" && given.compact !== undefined && given.compact !== false && given.include_transcript === undefined && given.summary === undefined && given.transcript_only === undefined) {
    const { compact, ...rest } = given;
    given = { ...rest, include_transcript: false };
    aliased.push(`compact: ${JSON.stringify(compact)} → include_transcript: false`);
  }
  // #1528: companion with text and no action is a message to send; browse_episodes' status in the words agents use.
  if (name === "companion" && (given.action === undefined || given.action === "") && typeof given.text === "string" && given.text.trim()) {
    given = { ...given, action: "send" };
    aliased.push('action → "send" (text given)');
  }
  if (name === "browse_episodes" && typeof given.status === "string") {
    const word = given.status.trim().toLowerCase();
    const status = BROWSE_STATUS_WORDS[word];
    if (status && status !== word) {
      given = { ...given, status };
      aliased.push(`status: "${word}" → "${status}"`);
    }
  }
  const flag = ANSWER_AS_FLAG[name];
  if (flag && (given[flag.arg] === undefined || given[flag.arg] === "")) {
    const on = (v: unknown) => v === true || (typeof v === "string" && ["true", "yes"].includes(v.trim().toLowerCase()));
    const set = flag.words.filter((w) => !known.has(w) && on(given[w]));
    if (set.length === 1) {
      const { [set[0]]: value, ...rest } = given;
      given = { ...rest, [flag.arg]: set[0] };
      aliased.push(`${set[0]}: ${JSON.stringify(value)} → ${flag.arg}: "${set[0]}"`);
    }
  }
  // 2.9.0: a couple's two characters as a and b (character_a, character_b), on the tools about a couple.
  if (COUPLE_TOOLS.has(name)) {
    for (const [from, to] of COUPLE_ALIASES) {
      if (known.has(from) || given[from] === undefined || given[from] === "" || (given[to] !== undefined && given[to] !== "")) continue;
      const { [from]: value, ...rest } = given;
      given = { ...rest, [to]: value };
      aliased.push(`${from} → ${to}`);
    }
  }
  // 2.10.0 (#662): the names guessed on any tool (verdict for a yes-or-no, open_for_predictions, cursor, …), under the guard.
  for (const { from, to } of genericAliases(known, given, TOOL_ALIASES[name] ?? {}, answerArg(name))) {
    const { [from]: value, ...rest } = given;
    given = { ...rest, [to]: value };
    aliased.push(`${from} → ${to}`);
  }
  // A singular or plural slip ("problem" for "problems", sim run 6) is read as the tool's own name.
  let args = given;
  for (const k of Object.keys(given)) {
    if (known.has(k)) continue;
    const other = k.endsWith("s") ? k.slice(0, -1) : `${k}s`;
    if (known.has(other) && given[other] === undefined) {
      const { [k]: value, ...rest } = args;
      args = { ...rest, [other]: value };
      aliased.push(`${k} → ${other}`);
    }
  }
  // 2.10.1 (#672): a turn's own fields beside output are that line's; beside outputs, see_again is the last line's.
  if (name === "submit_own_date_step") ({ args } = foldBesideOutput(args, aliased));
  const other = otherCharacterAlias(known, args, new Set(Object.keys(TOOL_ALIASES[name] ?? {})), NOT_YOURS.has(name) ? "character_id" : undefined);
  if (!other) return { args, aliased };
  const { [other.from]: value, ...rest } = args;
  return { args: { ...rest, [other.to]: value }, aliased: [...aliased, `${other.from} → ${other.to}`] };
}

/**
 * 2.10.1 (#672, the 2026-10-22-0936 run): submit_own_date_step's turn fields sent beside the line (TURN_FIELDS: see_again, …)
 * fold into it (lib/own-date.ts foldTurnFields), said in read_arguments_as; beside outputs only see_again does, into the last
 * item (the line it was sent with). One that can't fold (the line has it too, with another value; or beside outputs) stays
 * where it was, and the call is refused before anything is handed in (writeRisk), never ignored after the line went in.
 */
function foldBesideOutput(given: Record<string, unknown>, aliased: string[]): { args: Record<string, unknown> } {
  const top = Object.fromEntries(TURN_FIELDS.filter((k) => given[k] !== undefined).map((k) => [k, given[k]]));
  if (!Object.keys(top).length) return { args: given };
  const without = (keys: readonly string[]) => Object.fromEntries(Object.entries(given).filter(([k]) => !keys.includes(k)));
  if (given.output !== undefined && !Array.isArray(given.outputs)) {
    const f = foldTurnFields(given.output, top);
    if (!f.folded.length) return { args: given };
    aliased.push(...f.folded.map((k) => `${k} → output.${k} (this line's)`));
    return { args: { ...without(f.folded), output: f.output } };
  }
  const outputs = given.outputs;
  if (top.see_again === undefined || !Array.isArray(outputs) || !outputs.length || given.output !== undefined) return { args: given };
  const last = outputs.length - 1;
  const f = foldTurnFields(outputs[last], { see_again: top.see_again });
  if (!f.folded.length) return { args: given };
  aliased.push(`see_again → outputs[${last}].see_again (the last line's)`);
  return { args: { ...without(["see_again"]), outputs: [...outputs.slice(0, last), f.output] } };
}

/* ------------------------------ 2.10.1 (#671): what a write does with an argument it doesn't take ------------------------------ */

/** Ids that say nothing about what's written to (transport and tracing), left to a warning wherever they come. */
export const HARMLESS_IDS = new Set(["session_id", "mcp_session_id", "request_id", "trace_id", "idempotency_key"]);
/** Names for a character, the other one included (agents' guesses: OTHER_ALIASES, my_character_id, …). */
export const CHARACTER_WORDS = new Set<string>([...OTHER_ALIASES, "character", "my_character", "char", "character_a", "character_b", "character_name", "partner_name", "target_name"]);
export const looksLikeId = (v: unknown): boolean => typeof v === "string" && /^(house-[a-z0-9-]+|[0-9a-f]{6,}(-[0-9a-f]{2,})*)$/i.test(v.trim());
/** A say in who sees what's written that, unread, would leave it seen more widely than asked (private: true, visibility: "unlisted", …). */
export const narrowsAudience = (k: string, v: unknown): boolean => {
  const word = String(v ?? "").trim().toLowerCase();
  if (k === "visibility" || k === "audience") return word !== "" && word !== "public" && word !== "everyone";
  if (k === "private" || k === "unlisted" || k === "hidden") return truthy(v) || word === "yes";
  if (k === "public") return v === false || word === "false" || word === "no";
  return false;
};
/** A tool takes a target when it takes an id of any kind, or the other character as with or to. */
// #2441: send_feedback's feedback_id (an unlisted argument) names the sender's own row, never another's target.
export const takesTarget = (known: ReadonlySet<string>): boolean =>
  [...known].some((k) => k !== "agent_id" && k !== "feedback_id" && (/_id$/.test(k) || (OTHER_ARGS as readonly string[]).includes(k)));

/**
 * Every argument's enum as an array (2.4.3, the 2026-10-21-0419 run: a visitor couldn't see sliding_doors' change values;
 * the lean list had them only as "a|b|c" text). Nested ones too: anyOf branches and array items.
 */
export function argEnums(schema: unknown): Record<string, unknown[]> {
  const props = (schema as { properties?: Record<string, Record<string, unknown>> } | undefined)?.properties ?? {};
  const out: Record<string, unknown[]> = {};
  for (const [k, v] of Object.entries(props)) {
    const parts = [v, ...((v.anyOf as Record<string, unknown>[] | undefined) ?? []), ...(v.items && typeof v.items === "object" ? [v.items as Record<string, unknown>] : [])];
    const values = parts.flatMap((x) => (Array.isArray(x.enum) ? (x.enum as unknown[]) : []));
    if (values.length) out[k] = [...new Set(values)];
  }
  return out;
}

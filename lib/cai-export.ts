/**
 * Character.AI's official data export, read on the person's own device (2026-12-27). People leaving Character.AI get a
 * locked ZIP by email and nothing opens it: `<username>/data/character.json` (the characters they made: name, title,
 * description, greeting, definition), `message.json` (every message of every chat: chat_id, raw_content, create_time) and
 * `user.json`. Character.AI publishes no description of it; the shape here is what people who opened theirs in November
 * and December 2026 report, and the reader looks for messages and characters anywhere in the files, so an older or a
 * later shape is read as far as it goes.
 *
 * What the export leaves out is worked out here:
 *  - who said a line (no message says): from the order, the time between lines and how each side writes (whoSaid);
 *  - which character a chat was with (no chat says): a chat opens with its character's greeting, and character.json has
 *    the greetings (matchCharacter). A chat with someone else's character has no record; its name is guessed from how
 *    the lines narrate it (guessName) and the person corrects it;
 *  - the order (the file isn't in time order).
 *
 * Pure: no network, no storage. The ZIP itself is opened by lib/zip-open.ts. Used by the export viewer and by "bring them
 * here"; nothing in this file ever sends a line anywhere.
 */

import { shortName } from "./names";

export type WhoSaid = "them" | "you";
export type ExportLine = { text: string; /** Milliseconds; 0 when the file doesn't say. */ at: number; who: WhoSaid };
/** A character the account made, as character.json holds it. */
export type ExportCharacter = { name: string; title: string; description: string; greeting: string; definition: string };
export type ExportChat = {
  id: string;
  lines: ExportLine[];
  /** The index in `characters` of who it was with; null when the export has no record of them. */
  character: number | null;
  /** What to call them until the person says: the character's name, or a guess from the lines, or "". */
  name: string;
  /** The file itself said who wrote each line (older exports, other apps' files): nothing was worked out. */
  told: boolean;
};
export type CaiExport = { characters: ExportCharacter[]; chats: ExportChat[] };

type Obj = Record<string, unknown>;
type Raw = { chat: string; text: string; at: number; who: WhoSaid | null };

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const firstStr = (...vs: unknown[]): string => vs.map(str).find((v) => v.trim()) ?? "";

/** "2026-03-14 21:07:33.120442+00:00", an ISO time, or a number of seconds or milliseconds; 0 for anything else. */
export function exportTime(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v) && v > 0) return v < 1e11 ? Math.round(v * 1000) : Math.round(v);
  const s = str(v).trim();
  if (!s) return 0;
  // Safari reads neither the space nor six decimals: make it the ISO form every browser reads.
  const iso = s.replace(" ", "T").replace(/(\.\d{3})\d+/, "$1");
  const t = Date.parse(/(?:Z|[+-]\d\d:?\d\d)$/i.test(iso) ? iso : `${iso}Z`);
  return Number.isFinite(t) ? t : 0;
}

/* ------------------------------------------------------------------------------------------------------------ *
 * A big file, one record at a time
 * ------------------------------------------------------------------------------------------------------------ */

/**
 * The records of a JSON array as its text arrives, so message.json (tens of megabytes for someone who talked daily) is
 * never held whole as text and as objects at once. A file whose top level isn't an array is kept and parsed at the end.
 */
export function jsonRecords(onRecord: (v: unknown) => void): { push(text: string): void; end(): void } {
  let mode: "start" | "array" | "whole" | "done" = "start";
  let buf = "";
  let from = -1; // where the record being read starts in buf; -1 between records
  let at = 0;
  let depth = 0;
  let quoted = false;
  let escaped = false;
  const emit = (end: number) => {
    const text = buf.slice(from, end).trim();
    from = -1;
    if (!text) return;
    try {
      onRecord(JSON.parse(text));
    } catch {
      /* a record cut off or damaged: the others still count */
    }
  };
  return {
    push(text) {
      buf += text;
      if (mode === "start") {
        const lead = /\S/.exec(buf); // a byte-order mark counts as a space here
        if (!lead) return;
        mode = buf[lead.index] === "[" ? "array" : "whole";
        at = lead.index + 1;
      }
      if (mode !== "array") return;
      for (; at < buf.length; at++) {
        const c = buf.charCodeAt(at);
        if (quoted) {
          if (escaped) escaped = false;
          else if (c === 92) escaped = true;
          else if (c === 34) quoted = false;
          continue;
        }
        if (depth === 0) {
          // Between records: a comma or a space moves on, "]" closes the array, anything else starts one.
          if (c === 44 || c <= 32) {
            if (from >= 0) emit(at);
            continue;
          }
          if (c === 93) {
            if (from >= 0) emit(at);
            mode = "done";
            buf = "";
            return;
          }
          if (from < 0) from = at;
        }
        if (c === 34) quoted = true;
        else if (c === 123 || c === 91) depth++;
        else if (c === 125 || c === 93) {
          depth--;
          if (depth === 0) emit(at + 1);
        }
      }
      // What's been read goes; what's left is the record still arriving.
      buf = from >= 0 ? buf.slice(from) : "";
      at = buf.length;
      if (from >= 0) from = 0;
    },
    end() {
      if (mode === "whole") {
        try {
          onRecord(JSON.parse(buf.trim()));
        } catch {
          /* not JSON: nothing to read */
        }
      }
      buf = "";
    },
  };
}

/* ------------------------------------------------------------------------------------------------------------ *
 * What a record is
 * ------------------------------------------------------------------------------------------------------------ */

const CHAT_KEYS = ["chat_id", "history_id", "history_external_id", "external_history_id", "conversation_id"] as const;

const id = (v: unknown): string => (typeof v === "string" || typeof v === "number" ? String(v) : "");
const chatId = (o: Obj): string => CHAT_KEYS.map((k) => id(o[k])).find(Boolean) ?? "";

/** The version of a turn that stood, when a turn keeps every version ("candidates"). */
function standing(o: Obj): Obj | null {
  if (isObj(o.candidate)) return o.candidate;
  if (!Array.isArray(o.candidates)) return null;
  const all = o.candidates.filter(isObj);
  return all.find((c) => id(c.candidate_id) && id(c.candidate_id) === id(o.primary_candidate_id)) ?? all[0] ?? null;
}

/** A message in any shape the exports have used; null when the record isn't one. */
function messageOf(o: Obj): Raw | null {
  const cand = standing(o);
  const src = isObj(o.src) ? o.src : null;
  const author = isObj(o.author) ? o.author : null;
  const chat = chatId(o) || (isObj(o.turn_key) ? chatId(o.turn_key) : "");
  const said = Boolean(chat || src || author || "src__is_human" in o || "is_human" in o);
  const text = firstStr(o.raw_content, cand?.raw_content) || (said ? firstStr(o.text, o.content) : "");
  if (!text.trim()) return null;
  const human = [o.is_human, o.src__is_human, src?.is_human, author?.is_human].find((v) => typeof v === "boolean");
  return {
    chat,
    text: text.replace(/\r/g, "").trim(),
    at: exportTime(o.create_time ?? cand?.create_time ?? o.created ?? o.created_at ?? o.timestamp),
    who: human === undefined ? null : human ? "you" : "them",
  };
}

/** A character they made; null when the record isn't one. */
function characterOf(o: Obj): ExportCharacter | null {
  const name = firstStr(o.name, o.participant__name, o.character_name).trim();
  if (!name) return null;
  const greeting = firstStr(o.greeting, o.first_message, o.intro).trim();
  const definition = firstStr(o.definition, o.long_description).trim();
  // user.json has a name too, and a persona can: a character has a greeting or a definition.
  if (!greeting && !definition) return null;
  return { name, title: firstStr(o.title, o.tagline).trim(), description: firstStr(o.description, o.short_description).trim(), greeting, definition };
}

/* ------------------------------------------------------------------------------------------------------------ *
 * Who it was with
 * ------------------------------------------------------------------------------------------------------------ */

/** A greeting's words for comparing: no markup, no {{user}}/{{char}}, no names of either side to trip on. */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/\{\{[^}]*\}\}|<\s*(?:user|bot)\s*>/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 80);
}

/** How alike two openings are, 0 to 1: the share of the shorter one's words found in order in the other. */
function alike(a: string[], b: string[]): number {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (!short.length) return 0;
  let at = 0;
  let hit = 0;
  for (const w of short) {
    const next = long.indexOf(w, at);
    if (next >= 0 && next - at <= 4) {
      hit++;
      at = next + 1;
    }
  }
  // Two words in common are no match for a greeting of forty.
  return (hit / short.length) * Math.min(1, short.length / Math.min(8, Math.max(1, long.length)));
}

/** The word a story calls them by: "Oriel" for "Captain Oriel Vane". */
const calledBy = (name: string): string => shortName(name).split(" ").at(-1) ?? "";

/** The character whose greeting opens this chat, by its index; null when none does. */
export function matchCharacter(lines: readonly Pick<ExportLine, "text">[], characters: readonly ExportCharacter[]): number | null {
  const opening = lines.slice(0, 2).map((l) => words(l.text));
  const all = lines.slice(0, 60).map((l) => l.text).join("\n").toLowerCase();
  let best: { i: number; score: number; named: number } | null = null;
  for (const [i, c] of characters.entries()) {
    const greeting = words(c.greeting);
    if (!greeting.length) continue;
    const score = Math.max(...opening.map((o) => alike(greeting, o)), 0);
    if (score < 0.75) continue;
    // Two characters with one greeting (a copy of a character is a character too): the one the chat talks about.
    const named = all.split(calledBy(c.name).toLowerCase()).length - 1;
    if (!best || score > best.score + 0.05 || (score > best.score - 0.05 && named > best.named)) best = { i, score, named };
  }
  return best?.i ?? null;
}

const NOT_NAMES = new Set(
  "He She They It I You We The A An His Her Their My Your Our As But And Then With When While After Before For From In On At If So Or Not No Yes Oh Well Hey Hi Hello What Why How Who Where This That There Here Now Just Maybe Okay Ok Suddenly Finally Slowly Quietly Softly Still Once Both One Every Each Some All Later Meanwhile".split(" "),
);

/** What the lines call the character when nothing else says: the name that keeps doing things ("Marisol looks up"). */
export function guessName(lines: readonly ExportLine[]): string {
  const seen = new Map<string, number>();
  for (const l of lines) {
    if (l.who !== "them") continue;
    for (const m of l.text.matchAll(/(?:^|[.!?*"”…]\s*|\n)([\p{Lu}][\p{L}'’-]{1,19})\s+\p{Ll}+(?:s|ed)\b/gu)) {
      const name = m[1].replace(/['’]s$/, "");
      if (!NOT_NAMES.has(name)) seen.set(name, (seen.get(name) ?? 0) + 1);
    }
  }
  const top = [...seen].sort((a, b) => b[1] - a[1])[0];
  return top && top[1] >= 2 ? top[0] : "";
}

/* ------------------------------------------------------------------------------------------------------------ *
 * Who said it
 * ------------------------------------------------------------------------------------------------------------ */

/** How unlikely one side is to follow the other after this long (seconds; null: the times are unknown). */
function step(from: WhoSaid, to: WhoSaid, gap: number | null): number {
  // A reply comes within seconds. A person reads and types first.
  if (from === "you" && to === "them") return gap === null || gap <= 30 ? 0 : gap <= 180 ? 0.6 : 1.4;
  if (from === "them" && to === "you") return gap === null || gap >= 8 ? 0.1 : gap >= 4 ? 0.5 : gap >= 2 ? 1.2 : 2.4;
  if (from === "them" && to === "them") return 1.7; // another draw of the same reply, or the person's line is missing
  return 2.1; // two of the person's lines in a row: the reply between them is missing
}

/** How unlikely this side is to have written this line, before the chat's own habits are known. */
function wrote(who: WhoSaid, text: string, narrated: RegExp | null): number {
  const long = text.length;
  let cost = who === "them" ? (long < 40 ? 0.35 : 0) : long > 400 ? 0.7 : long > 180 ? 0.3 : 0;
  // The character is told of by name ("Marisol looks up"); the person hardly ever tells of themselves that way.
  if (who === "you" && narrated?.test(text)) cost += 0.8;
  return cost;
}

/** What two writers differ in: how much they write, whether they narrate, quote, start small, end with a mark. */
const habits = (text: string): boolean[] => [
  text.length > 60,
  text.length > 160,
  text.length > 400,
  /^[*_]/.test(text),
  /\*[^*]+\*/.test(text),
  /["“]/.test(text),
  /^\p{Ll}/u.test(text),
  /[.!?…*"”]$/.test(text),
  text.includes("\n"),
];

type Step = (from: WhoSaid, to: WhoSaid, gap: number | null) => number;

/** The likeliest run of sides, given what each line costs either side and what each step between lines costs. */
function likeliest(gaps: readonly (number | null)[], cost: readonly (readonly [number, number])[], stepCost: Step): WhoSaid[] {
  const back: [WhoSaid, WhoSaid][] = [];
  let them = cost[0][0];
  let you = cost[0][1] + 1.6; // a chat opens with the character
  for (let i = 1; i < cost.length; i++) {
    const best = (to: WhoSaid): [number, WhoSaid] => {
      const a = them + stepCost("them", to, gaps[i]);
      const b = you + stepCost("you", to, gaps[i]);
      return a <= b ? [a, "them"] : [b, "you"];
    };
    const [t, tFrom] = best("them");
    const [y, yFrom] = best("you");
    back.push([tFrom, yFrom]);
    them = t + cost[i][0];
    you = y + cost[i][1];
  }
  const out: WhoSaid[] = new Array(cost.length);
  out[cost.length - 1] = them <= you ? "them" : "you";
  for (let i = cost.length - 1; i > 0; i--) out[i - 1] = back[i - 1][out[i] === "them" ? 0 : 1];
  return out;
}

const log = (gap: number) => Math.log(Math.max(0, gap) + 0.5);

/** This chat's own pace, from a guess at the sides: how often each side follows the other, and after how long. */
function pace(sides: readonly WhoSaid[], gaps: readonly (number | null)[]): Step {
  const of = new Map<string, { n: number; mean: number; sd: number }>();
  for (const from of ["them", "you"] as const)
    for (const to of ["them", "you"] as const) {
      const xs: number[] = [];
      let n = 0;
      for (let i = 1; i < sides.length; i++) {
        if (sides[i - 1] !== from || sides[i] !== to) continue;
        n++;
        const gap = gaps[i];
        if (gap !== null) xs.push(log(gap));
      }
      // Four imagined steps at an ordinary pace keep a pair seen once or twice from being taken for a rule.
      const usual = from === "you" ? log(4) : to === "you" ? log(40) : log(12);
      const mean = (xs.reduce((a, x) => a + x, 0) + 4 * usual) / (xs.length + 4);
      const sd = Math.sqrt((xs.reduce((a, x) => a + (x - mean) ** 2, 0) + 4 * 1.2 ** 2) / (xs.length + 4));
      of.set(`${from}>${to}`, { n, mean, sd: Math.max(sd, 0.4) });
    }
  return (from, to, gap) => {
    const p = of.get(`${from}>${to}`)!;
    const out = p.n + of.get(`${from}>${to === "you" ? "them" : "you"}`)!.n;
    const often = -Math.log((p.n + (from === to ? 2 : 4)) / (out + 6));
    return often + (gap === null ? 0 : Math.min(6, 0.5 * ((log(gap) - p.mean) / p.sd) ** 2 + Math.log(p.sd)));
  };
}

const HABIT_WEIGHT = 0.8; // the habits overlap (a long line is also a longish one), so none counts in full
const LEARN_FROM = 8; // a chat shorter than this shows no habits
const ROUNDS = 6;

/**
 * Who said each line, for an export that doesn't say (pure). A chat opens with the character and the two mostly take turns;
 * where they don't (another draw of a reply, a line the export lost), the time between lines and how each side writes put
 * it back in step. Both are learned from the chat itself: a first guess, then the pace and the habits that guess shows,
 * then a better guess. It's the likeliest run over the whole chat, so one odd line can't flip everything after it.
 */
export function whoSaid(lines: readonly { text: string; at: number }[], name = ""): WhoSaid[] {
  if (!lines.length) return [];
  const called = calledBy(name).replace(/[^\p{L}\p{N}]/gu, ".");
  const narrated = called ? new RegExp(`(?:^|[.!?*]\\s*)${called}\\s+\\p{Ll}+(?:s|ed)\\b`, "u") : null;
  const gaps = lines.map((l, i) => (i && l.at && lines[i - 1].at ? (l.at - lines[i - 1].at) / 1000 : null));
  const start = lines.map((l): [number, number] => [wrote("them", l.text, narrated), wrote("you", l.text, narrated)]);
  let sides = likeliest(gaps, start, step);
  if (lines.length < LEARN_FROM) return sides;
  const seen = lines.map((l) => habits(l.text));
  const timed = gaps.some((g) => g !== null);
  for (let round = 0; round < ROUNDS; round++) {
    const share = (who: WhoSaid) => {
      const own = seen.filter((_, i) => sides[i] === who);
      return seen[0].map((_, k) => (own.filter((h) => h[k]).length + 1) / (own.length + 2));
    };
    const [them, you] = [share("them"), share("you")];
    const unlike = (h: boolean[], p: number[]) => HABIT_WEIGHT * h.reduce((n, on, k) => n - Math.log(on ? p[k] : 1 - p[k]), 0);
    const cost = seen.map((h, i): [number, number] => [start[i][0] + unlike(h, them), start[i][1] + unlike(h, you)]);
    const next = likeliest(gaps, cost, timed ? pace(sides, gaps) : step);
    if (next.every((w, i) => w === sides[i])) break;
    sides = next;
  }
  return sides;
}

/* ------------------------------------------------------------------------------------------------------------ *
 * The whole export
 * ------------------------------------------------------------------------------------------------------------ */

/** Collects an export's records, file by file, and puts the chats together at the end. */
export function exportReader(): { file(name: string): { push(text: string): void; end(): void }; done(): CaiExport | null } {
  const characters = new Map<string, ExportCharacter>();
  const raws = new Map<string, Raw[]>();
  const visit = (v: unknown, file: string, chat: string, depth: number): void => {
    if (depth > 8) return;
    if (Array.isArray(v)) {
      for (const x of v) visit(x, file, chat, depth + 1);
      return;
    }
    if (!isObj(v)) return;
    const m = messageOf(v);
    if (m) {
      const key = m.chat || chat || file;
      const list = raws.get(key);
      if (list) list.push(m);
      else raws.set(key, [m]);
      return;
    }
    const c = characterOf(v);
    if (c) {
      const key = `${c.name.toLowerCase()}|${c.greeting.slice(0, 80)}`;
      if (!characters.has(key)) characters.set(key, c);
    }
    // An older export nests a chat's messages under the chat ("histories": [{ external_id, msgs: […] }]).
    const own = chatId(v) || ([v.msgs, v.messages, v.turns].some(Array.isArray) ? id(v.external_id) : "");
    for (const x of Object.values(v)) if (typeof x === "object" && x !== null) visit(x, file, own || chat, depth + 1);
  };
  return {
    file: (name) => jsonRecords((v) => visit(v, name, "", 0)),
    done() {
      if (!raws.size && !characters.size) return null;
      const made = [...characters.values()];
      const chats: ExportChat[] = [];
      for (const [id, list] of raws) {
        // The file isn't in time order. Lines with no time keep their place among themselves (the sort is stable).
        const sorted = list.every((m) => m.at) ? [...list].sort((a, b) => a.at - b.at) : list;
        const character = matchCharacter(sorted, made);
        const told = sorted.every((m) => m.who !== null);
        const known = character === null ? "" : made[character].name;
        const sides = told ? sorted.map((m) => m.who as WhoSaid) : whoSaid(sorted, known);
        const lines = sorted.map((m, i) => ({ text: m.text, at: m.at, who: sides[i] }));
        chats.push({ id, lines, character, name: known || guessName(lines), told });
      }
      // The one they talked in last first: it's the one they came for.
      chats.sort((a, b) => lastAt(b) - lastAt(a) || b.lines.length - a.lines.length);
      return { characters: made, chats };
    },
  };
}

export const lastAt = (c: ExportChat): number => c.lines[c.lines.length - 1]?.at ?? 0;
export const firstAt = (c: ExportChat): number => c.lines[0]?.at ?? 0;

/** An export's files, already text (a .json on its own, or a test's). */
export function readExport(files: readonly { name: string; text: string }[]): CaiExport | null {
  const reader = exportReader();
  for (const f of files) {
    const r = reader.file(f.name);
    r.push(f.text);
    r.end();
  }
  return reader.done();
}

/** The same chat with the two sides the other way round, for when they were worked out wrong. */
export function swapSides(chat: ExportChat): ExportChat {
  return { ...chat, lines: chat.lines.map((l) => ({ ...l, who: l.who === "them" ? "you" : "them" })) };
}

export type ChatFound = { chat: ExportChat; /** The first line that has the words; null when only the name does. */ line: number | null };

/** The chats with these words in them, or in who they were with; every chat when nothing is asked. */
export function searchChats(chats: readonly ExportChat[], asked: string): ChatFound[] {
  const q = asked.trim().toLowerCase();
  if (!q) return chats.map((chat) => ({ chat, line: null }));
  return chats.flatMap((chat) => {
    const line = chat.lines.findIndex((l) => l.text.toLowerCase().includes(q));
    return line >= 0 || chat.name.toLowerCase().includes(q) ? [{ chat, line: line >= 0 ? line : null }] : [];
  });
}

/** A chat as plain text, one line a message, the way a person would keep it. */
export function chatText(chat: ExportChat, name: string, you = "You"): string {
  const day = (at: number) => (at ? new Date(at).toISOString().slice(0, 10) : "");
  let last = "";
  const out: string[] = [];
  for (const l of chat.lines) {
    const d = day(l.at);
    if (d && d !== last) {
      out.push(`${out.length ? "\n" : ""}— ${d} —`);
      last = d;
    }
    out.push(`${l.who === "them" ? name || "Them" : you}: ${l.text}`);
  }
  return out.join("\n");
}

/** A character's record as the labelled fields the importer already reads (lib/import-character.ts). */
export function characterText(c: ExportCharacter): string {
  return [
    ["Name", c.name],
    ["Tagline", c.title],
    ["Description", c.description],
    ["Greeting", c.greeting],
    ["Definition", c.definition],
  ]
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
}

/** The end of a chat that /import is handed: as much as its reader reads (lib/import-history.ts HISTORY_READ_MAX). */
const HANDOFF_MAX = 19_000;
/** What one page leaves for /import (IMPORT_HANDOFF_KEY): who they are, as labelled fields, and what was said. */
export type ImportHandoff = { text: string; history: string };

/** A chat for /import: the character's own record when the person made them, else the name and how they said hello. */
export function chatHandoff(chat: ExportChat, character: ExportCharacter | null): ImportHandoff {
  const hello = chat.lines.find((l) => l.who === "them")?.text ?? "";
  const said = chatText(chat, chat.name);
  const end = said.length > HANDOFF_MAX ? said.slice(said.indexOf("\n", said.length - HANDOFF_MAX) + 1) : said;
  return { text: character ? characterText(character) : `Name: ${chat.name}${hello ? `\nGreeting: ${hello}` : ""}`, history: end };
}

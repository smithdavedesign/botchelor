/**
 * A scene's continuity sheet ("Where things stand"): a few short lines on how things stand, read again after every
 * reply by one small call, said to the writer beside the turn its reply answers (never in the system prompt, so that
 * stays the same from reply to reply and the provider's cache holds), and the person's to correct. The same in the
 * show's companion (lib/companion-sheet.ts) and in After Dark's Step in (lib/adult/step-in-tracker.ts), so crossing
 * from one to the other isn't a jarring change (David, 2026-11-24). Step in had it first (2026-11-24: "a scene tracker,
 * so a character doesn't pick up a sweater she never had").
 *
 * What the lines are is each product's own: Step in keeps where the two are, what each has on and what's within reach;
 * the show keeps the place, the time, who else is there, what's been said and decided, and the things in play, and
 * nothing about clothes. This module is what both share:
 *
 *  - **A line**: on one line, at most SHEET_FIELD_MAX characters, cut at a whole thing; never a "nothing" or an
 *    "unknown" (NOT_A_THING: Step in's first live reads, 2026-11-24, kept "nothing on" as what a character wore).
 *  - **What's kept**: the sheet, the turn it's good as of, and the sheet as it stood before that turn was read. When
 *    that reply is drawn again, taken back or flipped to another draw, the sheet falls back to how things stood before
 *    it (sheetFor), so a discarded reply's events never stay on the sheet.
 *  - **Things**: a line's things split at its commas and semicolons, and the word each is known by (head), so a read
 *    can be held to what the lines mention: nothing on the sheet that neither the lines nor the sheet so far mention.
 *
 * Neutral and client-safe: the show imports it, Step in builds on it (the show never imports After Dark's code:
 * tests/adult-imports.test.ts). The fold that shows it is app/stage/SheetFold.tsx.
 */
import { escapeRegExp as esc } from "./text";

/** Each line of a sheet, at most this long. */
export const SHEET_FIELD_MAX = 160;

/**
 * Ways a model says "nothing here" or "I don't know": never a state of the scene, so never a line of the sheet or a
 * thing on one. Step in's first live reads (2026-11-24) kept "nothing on" as what a character was wearing after an
 * opening that never mentioned her clothes, then "holding nothing" in place of them. ("nothing but a towel" and
 * "nothing left on" do say something, and aren't these.)
 */
export const NOT_A_THING =
  /^(?:(?:holding|carrying|wearing|has|with)\s+)?(?:nothing|none|no ?one|no (?:clothes|clothing|items?|objects?|things?)|n\/?a|unknown|unspecified|undisclosed|empty|null|same|unchanged|as before|no change|not (?:said|stated|known|mentioned|specified|described|applicable|given|clear|noted|yet said|yet known))(?:\s+(?:on|yet|at all|said|stated|known|noted|mentioned|specified|described|held|else|here|so far|in (?:the |her |his |their |your |either |both )?hands?))*[.!]?$|^(?:(?:the |her |his |their |both )?hands? (?:are |is )?(?:empty|free)|empty[- ]handed|empty hands)[.!]?$|^[-–—.?…\s]+$/i;

/** One line of a sheet as it's kept: on one line, held to its length, "" for anything that only says there's nothing. */
export function sheetLine(value: unknown): string {
  if (typeof value !== "string") return "";
  const text = value.replace(/\s+/g, " ").trim().replace(/^["“]+|["”]+$/g, "").trim();
  if (!text || NOT_A_THING.test(text)) return "";
  if (text.length <= SHEET_FIELD_MAX) return text;
  // Too long: cut at the last whole thing that fits, else at the last whole word.
  const cut = text.slice(0, SHEET_FIELD_MAX);
  const at = Math.max(cut.lastIndexOf(";"), cut.lastIndexOf(","));
  return (at > SHEET_FIELD_MAX / 2 ? cut.slice(0, at) : cut.slice(0, cut.lastIndexOf(" ") > 0 ? cut.lastIndexOf(" ") : SHEET_FIELD_MAX)).trim();
}

/* ------------------------------------------------ what's kept ------------------------------------------------ */

/** A sheet: one line a field, "" for a line nothing is known of. */
export type Sheet<F extends string> = Record<F, string>;
/** A sheet and the turn it's good as of (a reply it was read at; the newest turn when the person corrected it; null: before anything was said). */
export type SheetAt<F extends string> = { upto: string | null; sheet: Sheet<F> };
/**
 * What's kept: the sheet, the turn it's good as of, and the sheet as it stood before that turn was read. `reads` and
 * `cost`: how many times it has been read and what that came to (dollars, as the provider reports it), for the books.
 */
export type StoredSheet<F extends string> = SheetAt<F> & { before: SheetAt<F> | null; reads?: number; cost?: number };
/** A standing turn as the sheet needs it: its id, and whether it's the line that says the scene moved somewhere else. */
export type SheetTurn = { id: string; moved?: boolean };

/** The sheet's own reading and keeping for one product's fields. */
export function sheetKit<F extends string>(fields: readonly F[]) {
  const empty = Object.fromEntries(fields.map((f) => [f, ""])) as Sheet<F>;
  const isEmpty = (s: Sheet<F>): boolean => fields.every((f) => !s[f]);

  /** A kept sheet read back: null for anything that isn't one. */
  const of = (raw: unknown): Sheet<F> | null => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const o = raw as Record<string, unknown>;
    if (!fields.some((f) => typeof o[f] === "string")) return null;
    return Object.fromEntries(fields.map((f) => [f, sheetLine(o[f])])) as Sheet<F>;
  };
  const at = (raw: unknown): SheetAt<F> | null => {
    if (!raw || typeof raw !== "object") return null;
    const o = raw as { upto?: unknown; sheet?: unknown };
    const sheet = of(o.sheet);
    return sheet ? { upto: typeof o.upto === "string" && o.upto ? o.upto : null, sheet } : null;
  };
  /** What's kept, read back; null when it keeps nothing readable. */
  const stored = (raw: unknown): StoredSheet<F> | null => {
    const now = at(raw);
    if (!now) return null;
    const o = raw as { before?: unknown; reads?: unknown; cost?: unknown };
    return { ...now, before: at(o.before), reads: typeof o.reads === "number" ? o.reads : 0, cost: typeof o.cost === "number" ? o.cost : 0 };
  };
  /**
   * The sheet that holds for the scene as it stands. `standing`: the ids of the turns standing in the scene (nothing
   * drawn again and set aside, nothing taken back). The kept sheet when the turn it's good as of still stands; else the
   * one before it, on the same condition; else none, and the next read starts from the scene's last turns.
   */
  const sheetFor = (raw: unknown, standing: ReadonlySet<string>): SheetAt<F> | null => {
    const kept = stored(raw);
    if (!kept) return null;
    const stands = (id: string | null) => id === null || standing.has(id);
    if (stands(kept.upto)) return { upto: kept.upto, sheet: kept.sheet };
    return kept.before && stands(kept.before.upto) ? kept.before : null;
  };
  /** The sheet that holds now, and whether the scene has moved somewhere else since it was read (a "moved" turn stands after it). */
  const sheetNow = (raw: unknown, turns: readonly SheetTurn[]): (SheetAt<F> & { moved: boolean }) | null => {
    const now = sheetFor(raw, new Set(turns.map((t) => t.id)));
    if (!now) return null;
    const i = now.upto === null ? -1 : turns.findIndex((t) => t.id === now.upto);
    return { ...now, moved: now.upto !== null && turns.slice(i + 1).some((t) => t.moved) };
  };
  /** The sheet that's kept of a read: a line that fails `ok` (each product's check) isn't kept, and what was there before stays in its place. */
  const hold = (next: Sheet<F>, before: Sheet<F> | null, ok: (text: string) => boolean): Sheet<F> =>
    Object.fromEntries(fields.map((f) => [f, next[f] && !ok(next[f]) ? (before?.[f] ?? "") : next[f]])) as Sheet<F>;
  return { fields, empty, isEmpty, of, stored, sheetFor, sheetNow, hold };
}

/* ------------------------------------------------ things ------------------------------------------------ */

/** A piece of a line tidied: on one line, no quotes round it, no full stop after it. */
export const cleanThing = (s: unknown): string => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().replace(/^["“]+|["”]+$/g, "").replace(/[\s.]+$/, "").trim() : "");

/** How a thing is now, said after it ("a coat, wet from the rain"): part of the thing before it, not a thing of its own. */
const DESCRIBES = /^(?:wet|damp|soaked|dry|open|unbuttoned|undone|unzipped|rolled|torn|still|slightly|half|now|freshly|pushed|hung|hanging|draped|left|lying|tied|wrapped|with|from|in|on|over|under|by|at|against|beside|across)\b/i;

/**
 * A line's things: split at its commas and semicolons, each tidied, the ones that only say "nothing" left out. A part
 * that only says how or where the thing before it is ("a coat, wet from the rain") stays with that thing; `parts`
 * keeps every part apart (a place and the spot in it: "the living room, on the sofa").
 */
export function things(line: unknown, parts = false): string[] {
  const out: string[] = [];
  for (const part of cleanThing(line).split(/\s*[;,]\s*/).map(cleanThing)) {
    if (!part) continue;
    if (!parts && out.length && DESCRIBES.test(part)) out[out.length - 1] = `${out[out.length - 1]} ${part}`;
    else out.push(part);
  }
  return out.filter((t) => !NOT_A_THING.test(t));
}

function stem(w: string): string {
  if (w.length <= 3 || /(?:ss|us|is)$/.test(w)) return w;
  if (w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  if (/(?:[sxz]|ch|sh)es$/.test(w)) return w.slice(0, -2);
  return w.endsWith("s") ? w.slice(0, -1) : w;
}
const LEAD = /^(?:(?:a|an|the|some|my|your|her|his|their|its|two|three|four|both|this|that)\s+|(?:a\s+)?(?:pair|couple) of\s+)+/;
const TAIL =
  /\s+(?:on|onto|over|by|in|into|inside|with|of|from|for|at|under|behind|beside|against|across|around|near|atop|tied|wrapped|filled|full|hung|hanging|draped|folded|left|lying|taken|put|set|propped|resting|wet|damp|soaked|dry|open|unbuttoned|undone|unzipped|rolled|torn|still|now)\b.*$|\s*\(.*$/;
/** The word a thing is known by: its noun, without what it's made of, where it is or how it is ("a small paper parcel tied with string" → "parcel"). */
export function head(item: string): string {
  const words = item.toLowerCase().trim().replace(LEAD, "").replace(TAIL, "").match(/[a-z][a-z'’-]*/g) ?? [];
  return stem((words[words.length - 1] ?? "").replace(/['’]s$/, ""));
}
/** Two things are the same thing: known by the same word. */
export const sameThing = (a: string, b: string): boolean => head(a).length > 1 && head(a) === head(b);
/** Whether a text mentions a thing, by the word it's known by. */
export const saidIn = (text: string, item: string): boolean => head(item).length > 2 && new RegExp(`\\b${esc(head(item))}`, "i").test(text);

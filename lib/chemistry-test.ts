/**
 * The OC chemistry test (app/tools/oc-chemistry-test, the ship compatibility test since 2026-11-23): two original
 * characters in; a 0–100 chemistry score, the ending the date engine's rules give their first date on paper (a second
 * date, just friends or a disaster) and three one-line reasons out. Two names and nothing else get the quick reading
 * instead (readNamePair below, lib/true-love.ts).
 *
 * Pure and deterministic: no model, no randomness, no database. It runs the show's own engine (lib/engine.ts) on the
 * fields a character starts with on /create (a name, three traits, a want and a dealbreaker), leaving out the two things
 * a real date adds that a test can't know: the engine's luck (each variable's seeded jitter, taken out with the engine's
 * own trace) and the secret agenda each side is dealt (every pairing of agendas, averaged). So the same two characters
 * always get the same answer, in either order, and the score moves only when a field does.
 *
 * One rule on top of the engine: a character whose dealbreaker names one of the other's traits makes it a disaster. The
 * engine counts a tripped dealbreaker as its heaviest penalty; the test makes it the verdict.
 *
 * Fields are read with /create's limits, and the show's content filter (lib/safety.ts) refuses what /create refuses,
 * with the same messages. The two characters live in the result's address (a plain GET), so a result is a link to
 * share, and nothing is stored.
 *
 * What it says, the messages and the reasons, is English unless a page passes its own words (lib/i18n/words.ts). What
 * it reads is English, as the engine does: two characters typed in another language go through lib/chemistry-words.ts,
 * which reads them into English words by a word list, and the result's address says which language that was (typedIn).
 */
import {
  cues,
  CURRENT_ENGINE_VERSION,
  dealbreakerTrip,
  deterministicTraced,
  endingScore,
  UNREMARKABLE_SIGNALS,
  V2_FRIENDS_REL,
  V2_SECOND_DATE_REL,
  type EngineTrace,
  type SideSetup,
  type SoulSignals,
  wantMet,
} from "./engine";
import { DEFAULT_LOCALE, isLocale, type Locale } from "./i18n/locales";
import { english, msg, type T } from "./i18n/translate";
import { IN_ENGLISH, listIn, type Words } from "./i18n/words";
import { inAnotherAlphabet, inLatinLetters } from "./latin-letters";
import { shortName } from "./names";
import { AGENDA_IDS, DATE_VARIABLES, DEFAULT_GAME_BUDGET, DEFAULT_STRATEGY, type AgendaId, type DateVariable, type Ending } from "./rules";
import { CHARACTER_REJECTION_MESSAGES, checkFields, type RejectReason, type SafetyResult } from "./safety";
import { sheetSignals } from "./temperament";
import { DEALBREAKER_MAX, NAME_MAX, NAME_MAX_WORDS, nameWords, TRAIT_MAX, WANT_MAX } from "./field-limits";
import { CHEMISTRY_RESULT_PATH, CHEMISTRY_TEST_PATH } from "./tool-paths";

export { CHEMISTRY_RESULT_PATH, CHEMISTRY_TEST_PATH };

/** A character as the test reads it: what /create asks for first, without the age and the bio. */
export type OcSheet = { name: string; traits: [string, string, string]; want: string; dealbreaker: string };

/** The example the test links to, a result anyone can open, and the Tools page previews. Sample characters, and all but one of their lines the random character's (lib/random-oc.ts), which are translated there. */
export const CHEMISTRY_EXAMPLE: readonly [OcSheet, OcSheet] = [
  { name: "Juniper", traits: ["curious", "warm", "dry-witted"], want: "Someone who gets lost on purpose", dealbreaker: "People who are always on their phone" },
  { name: "Dex", traits: ["restless", "funny", "loyal"], want: msg("Someone curious enough to keep up"), dealbreaker: "Cynics" },
];

export type Side = "a" | "b";

export const SIDES: readonly Side[] = ["a", "b"];
export const SHEET_FIELDS = ["name", "trait1", "trait2", "trait3", "want", "dealbreaker"] as const;

export type SheetField = (typeof SHEET_FIELDS)[number];

/** A field's name in the form and the address: a_name, b_trait2… */
export type FieldParam = `${Side}_${SheetField}`;

export type ChemistryForm = Partial<Record<FieldParam, string>>;

/** The longest each field may be: what /create's builder (app/create/CreateWizard.tsx) and its save take. */
export const SHEET_LIMITS: Record<SheetField, number> = { name: NAME_MAX, trait1: TRAIT_MAX, trait2: TRAIT_MAX, trait3: TRAIT_MAX, want: WANT_MAX, dealbreaker: DEALBREAKER_MAX };

/** The most words a name may have, as on /create (POST /api/characters): lib/field-limits.ts. */
export { NAME_MAX_WORDS };

/** Each ending's share of 0–100: the score says how clearly a pair lands where it does. */
export const SCORE_BANDS: Record<Ending, readonly [number, number]> = { disaster: [0, 39], friends: [40, 64], second_date: [65, 100] };

export const fieldParam = (side: Side, field: SheetField): FieldParam => `${side}_${field}`;

function fieldOf(sheet: OcSheet, field: SheetField): string {
  if (field === "name" || field === "want" || field === "dealbreaker") return sheet[field];

  return sheet.traits[Number(field.slice(-1)) - 1];
}

/** Two characters as the form's fields: the form filled in again, or an address. */
export function pairFormValues(a: OcSheet, b: OcSheet): Record<FieldParam, string> {
  // SAFETY: the loops fill in every field of both sides.
  const out = {} as Record<FieldParam, string>;

  for (const [side, sheet] of [["a", a], ["b", b]] as const) for (const f of SHEET_FIELDS) out[fieldParam(side, f)] = fieldOf(sheet, f);

  return out;
}

/** What a result's address and the forms call the language two characters were typed in: "in=es". English goes without. */
export const TYPED_IN = "in";

const inLanguage = (lang: Locale): Record<string, string> => (lang === DEFAULT_LOCALE ? {} : { [TYPED_IN]: lang });

/** The query that carries two characters and the language they're typed in, in a fixed order, so a pair has one address. */
export function chemistryQuery(a: OcSheet, b: OcSheet, lang: Locale = DEFAULT_LOCALE): string {
  return new URLSearchParams({ ...pairFormValues(a, b), ...inLanguage(lang) }).toString();
}

/** The result's own address: the link to share. */
export const chemistryResultHref = (a: OcSheet, b: OcSheet, lang: Locale = DEFAULT_LOCALE) => `${CHEMISTRY_RESULT_PATH}?${chemistryQuery(a, b, lang)}`;

/** "Watch the real date": /create with both characters, the first in the builder (app/create/page.tsx). */
export const createPairHref = (a: OcSheet, b: OcSheet) => `/create?${chemistryQuery(a, b)}`;

/** An address's query as a page gets it, from URLSearchParams (a route handler), keeping a repeated key's first value. */
export const paramsFrom = (search: URLSearchParams) => Object.fromEntries([...search].toReversed());

/* ------------------------------------------------------------------------------------------------------------
 * Reading two characters from an address.
 * ---------------------------------------------------------------------------------------------------------- */

/** The language two characters were typed in, as their address says: the answer goes by it, whoever opens the link. */
export function typedIn(params: Record<string, string | string[] | undefined>): Locale {
  const lang = [params[TYPED_IN]].flat()[0];

  return isLocale(lang) ? lang : DEFAULT_LOCALE;
}

export type ChemistryError =
  | { kind: "invalid"; side: Side; field: SheetField; message: string }
  | { kind: "rejected"; side: Side; field: SheetField; reason: RejectReason; message: string };

export type ChemistryRead =
  | { ok: true; a: OcSheet; b: OcSheet }
  /** No character at all: the address is the tool's. */
  | { ok: false; empty: true }
  /**
   * What's wrong, and the form to show again: every field that passed the filter, cut to its limit. `errors` (#2520):
   * every field whose shape is wrong, both sides, in order (`error` is the first), so a caller can name them all at once.
   */
  | { ok: false; empty: false; error: ChemistryError; errors?: ChemistryError[]; form: ChemistryForm };

/** A field's shape, by /create's rules (POST /api/characters' schema), with its messages; null when it's fine. */
function fieldProblem(field: SheetField, value: string, t: T = english): string | null {
  if (!value) return t("Required.");

  if (value.length > SHEET_LIMITS[field]) return t("At most {count} characters.", { count: SHEET_LIMITS[field] });

  if (field === "name" && nameWords(value) > NAME_MAX_WORDS) return t("At most {count} words.", { count: NAME_MAX_WORDS });

  return null;
}

/** Two characters from the form's fields (a page's searchParams), checked the way /create checks one. */
export function readChemistry(params: Record<string, string | string[] | undefined>, t: T = english): ChemistryRead {
  // SAFETY: the loops fill in every field of both sides.
  const raw = {} as Record<FieldParam, string>;

  for (const side of SIDES) {
    for (const f of SHEET_FIELDS) {
      const value = params[fieldParam(side, f)];
      raw[fieldParam(side, f)] = ((Array.isArray(value) ? value[0] : value) ?? "").trim();
    }
  }

  if (Object.values(raw).every((v) => !v)) return { ok: false, empty: true };

  // Nothing the filter refuses goes back into the form (or anywhere on the page).
  const form: ChemistryForm = {};

  for (const side of SIDES) {
    for (const f of SHEET_FIELDS) {
      const value = raw[fieldParam(side, f)];

      if (value && checkFields({ [f]: value }).ok) form[fieldParam(side, f)] = value.slice(0, SHEET_LIMITS[f]);
    }
  }

  // /create's order: each field's shape first, then the content filter.
  const invalid: ChemistryError[] = [];

  for (const side of SIDES) {
    for (const f of SHEET_FIELDS) {
      const message = fieldProblem(f, raw[fieldParam(side, f)], t);

      if (message) invalid.push({ kind: "invalid", side, field: f, message });
    }
  }

  if (invalid.length) return { ok: false, empty: false, error: invalid[0], errors: invalid, form };

  for (const side of SIDES) {
    const verdict = checkFields(Object.fromEntries(SHEET_FIELDS.map((f) => [f, raw[fieldParam(side, f)]])));

    if (!verdict.ok) {
      // SAFETY: the filter names a field it was given, and those are SHEET_FIELDS.
      const error: ChemistryError = { kind: "rejected", side, field: verdict.field as SheetField, reason: verdict.reason, message: t(CHARACTER_REJECTION_MESSAGES[verdict.reason]) };

      return { ok: false, empty: false, error, form };
    }
  }

  const sheet = (side: Side): OcSheet => ({
    name: raw[fieldParam(side, "name")],
    traits: [raw[fieldParam(side, "trait1")], raw[fieldParam(side, "trait2")], raw[fieldParam(side, "trait3")]],
    want: raw[fieldParam(side, "want")],
    dealbreaker: raw[fieldParam(side, "dealbreaker")],
  });

  return { ok: true, a: sheet("a"), b: sheet("b") };
}

/* ------------------------------------------------------------------------------------------------------------
 * The quick test: two names and nothing else (lib/true-love.ts reads them).
 * ---------------------------------------------------------------------------------------------------------- */

export type NamePairRead = { ok: true; a: string; b: string } | { ok: false; error: ChemistryError; form: ChemistryForm };

/** The quick test's query: the two names alone, the first first, and the language of the page they were typed on. */
export const namesQuery = (a: string, b: string, lang: Locale = DEFAULT_LOCALE) => new URLSearchParams({ a_name: a, b_name: b, ...inLanguage(lang) }).toString();

/** The quick test's result: a link to share, like a full one. */
export const namesResultHref = (a: string, b: string, lang: Locale = DEFAULT_LOCALE) => `${CHEMISTRY_RESULT_PATH}?${namesQuery(a, b, lang)}`;

/** The filter on a name or on the two together, as typed and as the result spells them (only names short enough to have one). */
function checkName(name: string): SafetyResult {
  const typed = checkFields({ name });

  return typed.ok && name.length <= 2 * NAME_MAX + 1 && inAnotherAlphabet(name) ? checkFields({ name: inLatinLetters(name) ?? undefined }) : typed;
}

/**
 * Two names and nothing else of a sheet (the quick form, or a ship page's link), checked the way /create checks a name:
 * each on its own, then the two read together, as the ship name generator does ("Taylor" and "Swift" are fine apart).
 * Then whether each has letters to count: one in kanji has none, and would always score 0.
 * Null when the address carries any other field (the full test reads it) or no name at all (the tool's own address).
 */
export function readNamePair(params: Record<string, string | string[] | undefined>, t: T = english): NamePairRead | null {
  const value = (key: FieldParam) => {
    const v = params[key];

    return ((Array.isArray(v) ? v[0] : v) ?? "").trim();
  };

  for (const side of SIDES) for (const f of SHEET_FIELDS) if (f !== "name" && value(fieldParam(side, f))) return null;
  const names: Record<Side, string> = { a: value("a_name"), b: value("b_name") };

  if (!names.a && !names.b) return null;

  // Nothing the filter refuses goes back into the form (or anywhere on the page).
  const form: ChemistryForm = {};

  for (const side of SIDES) if (names[side] && checkName(names[side]).ok) form[fieldParam(side, "name")] = names[side].slice(0, SHEET_LIMITS.name);

  for (const side of SIDES) {
    const message = fieldProblem("name", names[side], t);

    if (message) return { ok: false, error: { kind: "invalid", side, field: "name", message }, form };
  }

  for (const side of SIDES) {
    const verdict = checkName(names[side]);

    if (!verdict.ok) return { ok: false, error: { kind: "rejected", side, field: "name", reason: verdict.reason, message: t(CHARACTER_REJECTION_MESSAGES[verdict.reason]) }, form };
  }

  const together = checkName(`${names.a} ${names.b}`);

  if (!together.ok) {
    const error: ChemistryError = { kind: "rejected", side: "b", field: "name", reason: together.reason, message: t(CHARACTER_REJECTION_MESSAGES[together.reason]) };

    return { ok: false, error, form: { a_name: form.a_name } };
  }

  for (const side of SIDES) {
    if (inLatinLetters(names[side]) === null) {
      return { ok: false, error: { kind: "invalid", side, field: "name", message: t("Write it in Latin letters, kana or hangul, so its letters can be counted.") }, form };
    }
  }

  return { ok: true, a: names.a, b: names.b };
}

const FIELD_LABELS: Record<SheetField, string> = {
  name: msg("name"),
  trait1: msg("first trait"),
  trait2: msg("second trait"),
  trait3: msg("third trait"),
  want: msg("want"),
  dealbreaker: msg("dealbreaker"),
};

/** Where an error is, in words: "Dex's want", or "the second character's name" when the name can't be shown. */
export function errorPlace(error: ChemistryError, form: ChemistryForm, t: T = english): string {
  const name = error.field === "name" ? undefined : form[fieldParam(error.side, "name")];
  const field = t(FIELD_LABELS[error.field]);

  if (name && !fieldProblem("name", name)) return t("{name}'s {field}", { name, field });

  return error.side === "a" ? t("the first character's {field}", { field }) : t("the second character's {field}", { field });
}

/* ------------------------------------------------------------------------------------------------------------
 * The test: the engine's rules, without luck or agendas.
 * ---------------------------------------------------------------------------------------------------------- */

export type ChemistryResult = { score: number; ending: Ending; reasons: [string, string, string] };

/** The trait or the want a quoted word is from, on each side that has it. */
export type QuotedFrom = Partial<Record<Side, string>>;

/** How a reason quotes one of the two's own words. As typed, unless a page shows them another way (lib/random-ship.ts). */
export type Quote = (word: string, from: QuotedFrom) => string;

/**
 * The reason a pair gets when neither dealbreaker trips. A page that leaves a dealbreaker out (the random ship
 * generator: a show character's stays private) drops this line, since it can't know.
 */
export const NO_DEALBREAKER_REASON = msg("Neither one's dealbreaker comes up.");

/** The margins (the engine's deciding score against an ordinary date) that read as 0 and 100: about the worst and best five fields can do. */
const MARGIN_FLOOR = -40;
const MARGIN_CEILING = 32;

/** How far a temperament has to move the margin before it's worth a reason. */
const TEMPERAMENT_MIN = 1;

/** The longest trait a reason quotes whole when both have it ("rough around the edges"); three fit in a short line. */
const WHOLE_TRAIT_MAX = 24;

/** How many of the traits they share a reason names; the rest it counts. */
const SHARED_NAMED = 3;

/** The seed only draws the engine's luck, which the test leaves out. */
const SEED = 0;

/** A side as the engine takes it. The engine never reads the age or the bio; the rest are the show's defaults. */
function setup(s: OcSheet, agendaId: AgendaId, signals: SoulSignals): SideSetup {
  return {
    sheet: { name: s.name, age: 18, bio: "", traits: s.traits, want: s.want, dealbreaker: s.dealbreaker, house: false },
    signals,
    autonomy: "guided",
    strategy: DEFAULT_STRATEGY,
    agendaId,
    note: null,
    gameBudget: DEFAULT_GAME_BUDGET,
  };
}

function traced(a: OcSheet, b: OcSheet, agendas: readonly [AgendaId, AgendaId], signals: readonly [SoulSignals, SoulSignals]): EngineTrace {
  const { trace } = deterministicTraced({ a: setup(a, agendas[0], signals[0]), b: setup(b, agendas[1], signals[1]) }, SEED, CURRENT_ENGINE_VERSION);

  if (!trace) throw new Error("the engine gave no trace");

  return trace;
}

/** Where the four variables finish with no luck: every term of the engine's sum but the jitter, clamped as the engine does. */
function calmFinals(trace: EngineTrace): Record<DateVariable, number> {
  // SAFETY: the loop fills in every variable.
  const out = {} as Record<DateVariable, number>;

  for (const v of DATE_VARIABLES) {
    const sum = Object.entries(trace.terms[v]).reduce((total, [term, n]) => (term === "jitter" ? total : total + n), 0);
    out[v] = Math.max(0, Math.min(100, Math.round(sum)));
  }

  return out;
}

/** The margin as a score, inside the band of the ending it decides. */
function scoreFor(margin: number): number {
  const span = (from: number, to: number, lo: number, hi: number) => lo + (hi - lo) * Math.max(0, Math.min(1, (margin - from) / (to - from)));

  if (margin >= V2_SECOND_DATE_REL) return Math.round(span(V2_SECOND_DATE_REL, MARGIN_CEILING, ...SCORE_BANDS.second_date));

  if (margin >= V2_FRIENDS_REL) return Math.floor(span(V2_FRIENDS_REL, V2_SECOND_DATE_REL, SCORE_BANDS.friends[0], SCORE_BANDS.second_date[0]));

  return Math.floor(span(MARGIN_FLOOR, V2_FRIENDS_REL, SCORE_BANDS.disaster[0], SCORE_BANDS.friends[0]));
}

/**
 * The other's trait that `self`'s dealbreaker names, by the engine's own word matching, or null: any word of it, or a
 * compound that is only a word when whole ("so-so"), which the engine counts too.
 */
function dealbreakerTrait(self: OcSheet, other: OcSheet): string | null {
  const breaks = cues(self.dealbreaker);
  const whole = dealbreakerTrip(self.dealbreaker, other.traits.join(" "));

  return other.traits.find((t) => [...cues(t)].some((w) => breaks.has(w)) || (whole !== null && dealbreakerTrip(whole, t) !== null)) ?? null;
}

/** The first word of `self`'s text that the engine finds in `there`, as the engine reads it, or null. */
function sharedCue(self: string, there: string): string | null {
  const hay = cues(there);

  for (const w of cues(self)) if (hay.has(w)) return w;

  return null;
}

/** The trait of theirs that has a word the engine reads as `cue`. */
const traitWith = (cue: string, sheet: OcSheet): string | undefined => sheet.traits.find((trait) => cues(trait).has(cue));

/** The word in `text`, as written (lowercased), that the engine reads as `cue`. */
function wordFor(cue: string, text: string): string {
  return text.toLowerCase().split(/[^a-z0-9]+/).find((w) => cues(w).has(cue)) ?? cue;
}

/** What an engine term adds to the deciding score, by the default strategy's weights (awkwardness counts against). */
function worth(trace: EngineTrace, term: string, weights: Record<DateVariable, number>): number {
  return DATE_VARIABLES.reduce((sum, v) => sum + (v === "awkwardness" ? -1 : 1) * weights[v] * (trace.terms[v][term] ?? 0), 0);
}

/** A temperament axis's term in the trace, and its reason when it lifts the score (+) or drags it (-). */
const TEMPERAMENT: { term: string; up: string; down: string }[] = [
  {
    term: "humor",
    up: msg("There's plenty to laugh at between them, which takes the edge off."),
    down: msg("There isn't much joking between them, so the awkward bits stay awkward."),
  },
  {
    term: "warmth",
    up: msg("There's a lot of warmth between them, and warmth builds trust."),
    down: msg("It's a cool pairing: not much warmth to build trust on."),
  },
  {
    term: "guarded",
    up: msg("They're easy to read, so trust comes quickly."),
    down: msg("Their guard is up, which costs trust and adds awkward pauses."),
  },
  {
    term: "openness",
    up: msg("They're game for anything, which feeds the attraction."),
    down: msg("They're set in their ways, which slows the attraction."),
  },
];

/** Two characters in; the score, the predicted ending and three reasons out, the reasons in `words`. */
export function chemistryTest(a: OcSheet, b: OcSheet, words: Words = IN_ENGLISH, quote: Quote = (word) => word): ChemistryResult {
  const signals = [sheetSignals({ traits: a.traits }), sheetSignals({ traits: b.traits })] as const;
  // Every pairing of secret agendas, averaged: the margin an ordinary night of theirs would land on.
  let total = 0;

  for (const ga of AGENDA_IDS) {
    for (const gb of AGENDA_IDS) {
      const trace = traced(a, b, [ga, gb], signals);
      total += endingScore(DEFAULT_STRATEGY, calmFinals(trace), trace.counts.dealbreakers).rel;
    }
  }

  const margin = total / (AGENDA_IDS.length * AGENDA_IDS.length);

  const tripped = [dealbreakerTrait(a, b), dealbreakerTrait(b, a)];
  const ending: Ending = tripped.some(Boolean) ? "disaster" : margin >= V2_SECOND_DATE_REL ? "second_date" : margin >= V2_FRIENDS_REL ? "friends" : "disaster";
  const [lo, hi] = SCORE_BANDS[ending];
  const score = Math.max(lo, Math.min(hi, scoreFor(margin)));

  return { score, ending, reasons: reasonsFor({ a, b, signals, tripped, ending }, words, quote) };
}

/** The three reasons, by how far each moved the score; what's missing fills in when fewer than three did. */
function reasonsFor(
  { a, b, signals, tripped, ending }: { a: OcSheet; b: OcSheet; signals: readonly [SoulSignals, SoulSignals]; tripped: (string | null)[]; ending: Ending },
  { t, locale }: Words,
  quote: Quote,
): [string, string, string] {
  // The agenda-free terms (traits, wants, dealbreakers, temperament) are the same on every agenda; one trace has them.
  const trace = traced(a, b, [AGENDA_IDS[0], AGENDA_IDS[0]], signals);
  const plain = traced(a, b, [AGENDA_IDS[0], AGENDA_IDS[0]], [UNREMARKABLE_SIGNALS, UNREMARKABLE_SIGNALS]);
  const { weights } = endingScore(DEFAULT_STRATEGY, calmFinals(trace), 0);
  const found: { text: string; weight: number }[] = [];
  const [nameA, nameB] = [shortName(a.name), shortName(b.name)];

  const sides = [
    { side: "a", self: a, facing: "b", other: b, trait: tripped[0], who: { name: nameA, other: nameB } },
    { side: "b", self: b, facing: "a", other: a, trait: tripped[1], who: { name: nameB, other: nameA } },
  ] as const;

  // Only what counted: the engine never holds what somebody wants against them, so a dealbreaker that comes up there isn't one.
  for (const { facing, trait, who } of sides) {
    if (!trait) continue;
    const said = quote(trait, { [facing]: trait });
    found.push({ text: t("{name}'s dealbreaker is right there in {other}'s traits: “{trait}”.", { ...who, trait: said }), weight: Number.POSITIVE_INFINITY });
  }

  const wants = trace.counts.wants_met;
  const perWant = wants ? worth(trace, "wants", weights) / wants : 0;
  const sameThing = new Set<string>();

  for (const { side, self, facing, other, who } of sides) {
    const hit = sharedCue(self.want, `${other.traits.join(" ")} ${other.want}`);

    if (!hit) {
      // Engine v7 (#2906): a want met on the same kind of thing, not the same word (lib/want-themes.ts), counts half.
      const met = wantMet(self.want, { traits: other.traits, bio: "", want: other.want }, CURRENT_ENGINE_VERSION);

      if (met?.how === "theme") {
        const word = quote(wordFor(met.cue, other.traits.join(" ")), { [facing]: traitWith(met.cue, other) });
        found.push({ text: t("What {name} wants goes with {other}'s “{word}”.", { ...who, word }), weight: perWant });
      }

      continue;
    }

    const trait = traitWith(hit, other);

    if (trait) {
      const said = quote(trait, { [facing]: trait });
      found.push({ text: t("What {name} wants is right there in {other}'s traits: “{trait}”.", { ...who, trait: said }), weight: perWant });
    } else if (!sameThing.has(hit)) {
      sameThing.add(hit);
      const word = quote(wordFor(hit, self.want), { [side]: self.want, [facing]: other.want });
      found.push({ text: t("{name} and {other} want the same thing: “{word}”.", { ...who, word }), weight: perWant });
    }
  }

  // Every word their traits share counts (the engine reads words), but a short trait both have word for word is named
  // whole: "big-hearted", not "big" and "hearted" (the random ship generator's cast, 2026-11-23). Wording only: the
  // score is the engine's, from the words. A long one keeps the line short with its words.
  const traitsB = cues(b.traits.join(" "));
  const sharedWords = new Set([...cues(a.traits.join(" "))].filter((w) => traitsB.has(w)));
  const same = (trait: string) => trait.trim().length <= WHOLE_TRAIT_MAX && b.traits.some((u) => u.trim().toLowerCase() === trait.trim().toLowerCase());
  const named = new Set<string>();
  // A page that says the whole trait for each of its words says it once.
  const shared = new Set<string>();

  for (const trait of a.traits) {
    const own = [...cues(trait)].filter((w) => sharedWords.has(w) && !named.has(w));
    own.forEach((w) => named.add(w));

    if (own.length && same(trait)) shared.add(quote(trait.trim().toLowerCase(), { a: trait, b: trait }));
    else own.forEach((w) => shared.add(quote(wordFor(w, trait), { a: trait, b: traitWith(w, b) })));
  }

  if (shared.size) {
    const traits = listIn(locale, [...shared].slice(0, SHARED_NAMED).map((word) => t("“{word}”", { word })));
    const more = shared.size - SHARED_NAMED;
    const text = more > 0 ? t("They have {traits} and {count} more in common.", { traits, count: more }) : t("They have {traits} in common.", { traits });
    found.push({ text, weight: worth(trace, "traits", weights) });
  }

  for (const axis of TEMPERAMENT) {
    const moved = worth(trace, axis.term, weights) - worth(plain, axis.term, weights);

    if (Math.abs(moved) >= TEMPERAMENT_MIN) found.push({ text: t(moved > 0 ? axis.up : axis.down), weight: Math.abs(moved) });
  }

  // Stable: equal weights keep the order above (dealbreakers, wants, shared traits, temperament).
  const reasons = found.sort((x, y) => y.weight - x.weight).map((r) => r.text);

  const clear = !tripped.some(Boolean);

  const missing = [
    ...(clear ? [t(NO_DEALBREAKER_REASON)] : []),
    ...(wants === 0 ? [t("Neither has what the other says they want.")] : []),
    ...(shared.size === 0 ? [t("They have no trait in common.")] : []),
  ];

  // A good night leads its gaps with the dealbreaker that didn't trip; a disaster, with what's missing.
  if (ending === "disaster" && clear) missing.push(missing.shift()!);
  const [r1, r2, r3] = [...reasons, ...missing];

  return [r1, r2, r3];
}

/**
 * The simulation engine: the deterministic, seeded rules that decide what happens on a date.
 *
 * This is the "biggest change to the code" the PRD calls for. The showrunner model used to pick the
 * ending; now the engine does, from the two character sheets, each side's private soul, the owner's
 * date settings (autonomy, strategy, agenda, note, game budget) and a seed. The model only narrates
 * (lib/showrunner.ts) toward the outcome the engine already decided.
 *
 * Why deterministic: predictions are only fair if the outcome doesn't depend on model randomness, the
 * box score needs real numbers to show, and Sliding Doors needs a replay with one input changed to be
 * reproducible. Same input + same seed => same outcome, always. No Date.now, no Math.random, no I/O.
 */
import { themeMatch } from "./want-themes";
import {
  agenda,
  DATE_VARIABLES,
  ENDINGS,
  type AgendaId,
  type Autonomy,
  type DateVariable,
  type DramaAnswer,
  type DramaQuestion,
  type Ending,
  type GameBudget,
  type Strategy,
} from "./rules";

/** A character as the engine sees it. Defined here (not showrunner) so showrunner can import it. */
export type CharacterSheet = {
  name: string;
  age: number;
  bio: string;
  traits: readonly string[];
  want: string;
  dealbreaker: string;
  house: boolean;
  /** Optional appearance line (customization). Read for narration and for want/dealbreaker cue matching. */
  appearance?: string;
  /** How others refer to them ("she/her", "he/him", "they/them"). For the prompts only; the engine never reads it. */
  pronouns?: string;
  /** How they talk, in a line ("dry, short sentences; drifts to ghost stories"). Prompts only; never the engine. */
  voice?: string;
};

/** Owner-only signals derived from the private soul. 0..1, where 0 means "absent / neutral". */
export type SoulSignals = { warmth: number; openness: number; guardedness: number; humor: number };
/** The signals a date runs on (SideSetup.signals, the setup's snapshot): the four, and where they came from. */
export type DateSignals = SoulSignals & {
  /**
   * #728: no soul spoke for this temperament: it's the unremarkable baseline nudged by the character's own traits and voice
   * (lib/temperament.ts baseSignals). It rides in the date's signal snapshot (setup.signals_a/b), so a replay reads it too.
   * Engine v4 centres such a temperament on the show's typical one (V4_TYPICAL_SIGNALS); earlier versions ignore it.
   */
  sheet?: boolean;
};
export const NEUTRAL_SIGNALS: SoulSignals = { warmth: 0, openness: 0, guardedness: 0, humor: 0 };

/** The raw private soul the owner writes. Owner-only; never returned to spectators (PRD guardrail). */
export type SoulProfile = {
  values: string;
  insecurities: string;
  humor: string;
  boundaries: string;
  romantic: string;
  communication: string;
};

/** One side's full setup for a date: their character, soul, and the owner's dials for this date. */
export type SideSetup = {
  sheet: CharacterSheet;
  signals: DateSignals;
  autonomy: Autonomy;
  strategy: Strategy;
  agendaId: AgendaId;
  /** The owner's one sentence of advice (PRD "the note in the pocket"); null for no note / house side. */
  note: string | null;
  gameBudget: GameBudget;
};

/**
 * What the pair remembers (PRD "a persistent relationship universe"); absent on a first date. `chemistry` and `trust`
 * are the running relationship state across their dates (lib/relationships.ts, 0..100), present on dates built since
 * the relationship graph: with them, the night starts where they left off instead of from the last ending alone.
 */
export type DateHistory = { dates: number; last_ending: Ending | null; chemistry?: number; trust?: number };

/**
 * `date_number`: which date this is for the couple (setup.date_number, set on a follow-up), for the words only: a happy
 * ending on their third date reads "A fourth date" (lib/rules endingLabel). The engine never reads it.
 */
export type DateInput = {
  a: SideSetup;
  b: SideSetup;
  history?: DateHistory;
  date_number?: number;
  /** v8: whose dealbreaker the other could do tonight, as booked. Left out, nobody does one (an agent's own date, a stepped-in one). */
  crossings?: Crossings;
};

/** v8: the sides whose dealbreaker the other could be shown doing (lib/crossings.ts), on a date the show's model plays whole. */
export type Crossings = { a?: true; b?: true };

/** How one game variable moved over the date: the box score is these four arcs. 0..100. */
export type VariableArc = { start: number; delta: number; final: number };

export type SideOutcome = {
  /** Does this AI want another date? The whole point: it may surprise its owner. */
  wants_another: boolean;
  agenda_met: boolean;
  satisfied: boolean;
  /** The cue word of the other character that tripped this side's dealbreaker, for the debrief; else null. */
  dealbreaker_hit: string | null;
  /** v8: the other does this side's dealbreaker on the date itself, whatever their sheet says. Left out when they don't. */
  crossed?: true;
  /** The cue word of the other character that met this side's want, for the debrief; else null. */
  want_met: string | null;
  /** Whether this side's AI took the owner's note; null when this side had no note. */
  note_followed: boolean | null;
};

/** Whether this side's dealbreaker came up: something on the other's sheet tripped it, or the other did it (v8). */
export const tripped = (side: Pick<SideOutcome, "dealbreaker_hit" | "crossed">): boolean => Boolean(side.dealbreaker_hit) || side.crossed === true;

export type Outcome = {
  ending: Ending;
  drama_question: DramaQuestion;
  drama_answer: DramaAnswer;
  variables: Record<DateVariable, VariableArc>;
  sides: [SideOutcome, SideOutcome];
  seed: number;
  /**
   * The deciding score relative to a perfectly neutral date under the same strategy (v2's yardstick): how
   * clearly the date landed where it did. For calibration and the date's beats; never stored or scored.
   * Absent on outcomes that weren't computed by the engine (tests' fixed outcomes).
   */
  margin?: number;
};

/**
 * Which calibration decided a date. The rules are the same; v2 re-centres where the endings fall. Every date
 * records the version it was decided with (DateSetup.engine_version), and replays (Sliding Doors, the chaos
 * timeline, the async worker's re-decide) use that same version, so an old date still reproduces exactly.
 *
 *   v1 (original): absolute ending thresholds. In practice no date could reach a second date (0% across
 *      ~31,000 simulated dates); a typical player's character met disaster ~95% of the time, and the
 *      adventurous strategies ~99%. Kept only to replay dates decided under it.
 *   v2 (2026-10-14): thresholds measured from the score of a perfectly neutral date *under the same strategy*,
 *      so a strategy changes what matters on the date rather than how doomed it is; and a character with no
 *      soul or trained image reads as an unremarkable temperament instead of a blank zero. Calibrated so a
 *      house-vs-house date at default settings ends roughly a third each way (docs/date-quality.md).
 *   v3 (2026-10-17): having met before is worth one step of familiarity, not one per date (up to four). Under v2 the
 *      bonus compounded: across 2,000 simulated couples, 93% of follow-up dates ended in another date (~100% by date
 *      5) and trust rose for 99% of five-date couples, whatever happened on them. Under v3 it's 87% and 82%, with as
 *      many couples reaching date 5 (tests/engine-arcs.test.ts, docs/relationship-sim-evidence.md). v3 also starts a couple's box score where
 *      they left off (their running chemistry and trust) instead of a stranger's baseline. First dates are unchanged.
 *   v4 (2026-10-23, #728): a fairer mix, and a dealbreaker as one factor among several. Over a seeded, production-shaped
 *      spread of 6,000 dates (house and agent characters, every strategy, autonomy, budget and agenda; tests/engine-sample.ts)
 *      v3 ended 60% second date, 21% friends and 19% disaster (production's show-model dates: 67/15/18), and a tripped
 *      dealbreaker was a disaster 99.9% of the time (production: 9 of 9). Why it dominated agents' own dates: the cue
 *      match tripped on little words ("she", "ask", "without") and on what the *other* character wants rather than what
 *      they are (6 of the 8 trips on agents' dates), a couple re-dating trips the same one every time, and one trip cost
 *      about 27 points against a 6.5-point mark. v4 matches a dealbreaker on what the other is (traits, bio, appearance),
 *      ignores those little words for wants and dealbreakers, costs a trip about a quarter as much (~6.6 points), moves
 *      the marks (friends 11, a second date 16), reads a soul-less temperament as the show's typical one (V4_TYPICAL_SIGNALS) and scales up the two strategies that weighed less in all
 *      (STRATEGY_WEIGHTS_V4): 44/33/23 over the same spread (43/34/23 with every agent character soul-less), every strategy within a few points of it, and a tripped
 *      dealbreaker ends in a disaster about three times in five. On a date agents perform, both sides' wishes also count
 *      for more (lib/wishes.ts). v1 to v3 replay exactly as they were.
 *   v5 (2026-11-01, living dates): the numbers are v4's to the decimal (the same ending, margin and trace for every
 *      input), and what changes is who has the last word. Once a show-model date's lines are in, each side answers
 *      privately "see them again?" (yes / maybe / no, with a reason), and the two answers decide the ending within one
 *      step of the engine's (lib/choices.ts choiceEnding): the engine is the guardrail on the mix, not the author of
 *      every ending. v4 dates keep the old 40% wish roll, so they replay exactly as they were.
 *   v6 (2026-12-04, #2605): v5 with a dealbreaker read on what it means rather than on any one shared word. A
 *      hyphenated compound stays whole ("key-cutting" is one cue, not "key" and "cutting"), and a dealbreaker of two or
 *      more meaningful words needs two of them on the other's sheet ("Cutting in line" no longer trips on a key-cutter's
 *      "cutting"; one-word ones like "Smokers" trip as before). Everything else is v5's to the decimal (dealbreakerTrip).
 *   v7 (2026-12-11, #2906): v6 with a want met on what it means. Under v6 a want was met only by a word both sheets
 *      share, so the house cast's wants (little scenes: "Someone who laughs at the wrong moment too") were met on 7% of
 *      their dates, and an agent's date with one ended friends three times in four, second date one in fourteen. v7 also
 *      meets a want when what the other *is* (traits, bio, appearance) shares one of its themes (lib/want-themes.ts:
 *      "laughs" and "deadpan" are both humor). Dealbreakers, marks and everything else are v6's; a first date can still
 *      end in a disaster as often as before (David, 2026-12-11: no floor). Measured in tests/engine-v7.test.ts.
 *   v8 (2026-12-28): v7 with a dealbreaker that can happen. What people write there is something someone does on a date
 *      ("Calling pigeons rats, even as a joke"), which no sheet says about anybody: by the sheets alone one tripped on 9
 *      of 2,234 sides of real dates, one in nine of those on a word it says "not" about ("People who never ask questions",
 *      on someone who asks). On a date the show's model plays whole (DateInput.crossings), one of the two now does it on
 *      about a date in five, drawn from the date's seed and likelier from the cheeky than from the warm (crossedOn). It is
 *      played on the page (lib/date-turn.ts) and costs a little over half of what one on the sheet does (CROSSED_COST), so
 *      such a date still goes any of the three ways. A word after a "not" no longer trips one. A date where nobody does is
 *      v7's to the decimal. Measured in tests/engine-v8.test.ts.
 */
export type EngineVersion = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export const CURRENT_ENGINE_VERSION: EngineVersion = 8;

export interface Engine {
  decide(input: DateInput, seed: number, version?: EngineVersion): Outcome;
  /** A test's forced outcome that stands exactly as given: the date's wishes don't weigh in on it (lib/wishes.ts). */
  exact?: boolean;
}

/* ---------------------------------- text cues ---------------------------------- */

const STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "of", "to", "in", "on", "at", "for", "with", "that", "this", "who",
  "whom", "whose", "will", "would", "can", "could", "is", "are", "be", "been", "being", "someone",
  "anyone", "people", "person", "them", "they", "their", "your", "you", "me", "my", "it", "its",
  "least", "one", "out", "loud", "before", "after", "just", "not", "no", "never", "always", "very",
  "really", "too", "more", "most", "some", "any", "every", "about", "into", "over", "up", "down",
  "but", "if", "when", "then", "than", "so", "as", "like", "hates", "hate", "loves", "love", "wants",
  "want", "needs", "need", "call", "calls", "called", "talk", "talks", "say", "says", "get", "gets",
]);

/** Normalise a token: lowercased, trailing 's' dropped on longer words so map/maps and surprise/surprises meet. */
function norm(token: string): string {
  const t = token.toLowerCase();
  return t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t;
}

/** The meaningful, de-pluralised words in some text, stopwords removed (also how lib/chemistry-test.ts matches them). */
export function cues(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (!raw || STOPWORDS.has(raw)) continue;
    const n = norm(raw);
    if (n.length >= 3 && !STOPWORDS.has(n)) out.add(n);
  }
  return out;
}

/** The first shared cue between a set and a list of texts, or null. Deterministic (insertion order). */
function firstShared(needle: Set<string>, haystackText: string): string | null {
  const hay = cues(haystackText);
  for (const word of needle) if (hay.has(word)) return word;
  return null;
}

/** Everything the *other* character visibly is: how one side reads the other for wants and dealbreakers. */
function surface(sheet: CharacterSheet): string {
  return `${sheet.traits.join(" ")} ${sheet.bio} ${sheet.want} ${sheet.appearance ?? ""}`;
}

/**
 * v4 (#728): little words that say nothing about who someone is, so they never meet a want or trip a dealbreaker. In
 * production every dealbreaker an agent's date tripped on was one of these or a word of the other character's *want*.
 * In normalised form (norm: a trailing "s" dropped on longer words).
 */
const V4_WEAK_WORDS = new Set([
  "she", "her", "hers", "him", "his", "himself", "herself", "our", "ours", "we", "what", "which", "where", "why", "how",
  "without", "within", "ask", "asked", "asking", "back", "big", "small", "little", "make", "made", "making", "thing",
  "way", "even", "still", "also", "only", "much", "many", "lot", "good", "bad", "new", "old", "other", "time", "day",
  "night", "has", "have", "had", "was", "were", "did", "doe", "don", "won", "all", "each", "both", "own", "same", "while",
  "once", "here", "there", "now", "off", "yet", "ever", "anything", "something", "everything", "nothing", "everyone",
  "kind", "sort", "type", "keep", "take", "give", "got", "let", "put", "see", "seem", "try", "use", "used", "going",
  "come", "know", "think", "feel", "look", "find", "tell", "around", "through", "because", "until", "again", "first",
  "last", "next", "well", "right", "real", "actually", "please",
]);

/** v4: the cues that can carry a want or a dealbreaker: cues() without the little words (also lib/showrunner.ts's trait check). */
export function strongCues(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of cues(text)) if (!V4_WEAK_WORDS.has(w)) out.add(w);
  return out;
}

/** v4: what the other character *is* (traits, bio, appearance), which is what trips a dealbreaker; what they want isn't. */
export function presenceOf(sheet: CharacterSheet): string {
  return `${sheet.traits.join(" ")} ${sheet.bio} ${sheet.appearance ?? ""}`;
}

/** v6 (#2605): cues() with a hyphenated compound kept whole, so "key-cutting" is one cue and never "cutting". */
function compoundCues(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9-]+/)) {
    const token = raw.replace(/^-+|-+$/g, "");
    if (!token) continue;
    if (token.includes("-")) out.add(norm(token));
    else if (!STOPWORDS.has(token)) {
      const n = norm(token);
      if (n.length >= 3 && !STOPWORDS.has(n)) out.add(n);
    }
  }
  return out;
}

/**
 * v7: a want met on a shared theme only counts for this much of one met on the thing itself: "witty" for "laughs at the
 * wrong moment" is the same kind of person, not the same person. Measured so the production-shaped spread moves a few
 * points toward second dates (tests/engine-v7.test.ts), not to v3's 60%.
 */
export const THEME_WANT_WEIGHT = 0.5;

/** v7: words that turn the next two around ("doesn't ask where next" wants no asking, not curiosity). */
const NEGATORS = new Set(["not", "never", "no", "doesn't", "don't", "won't", "isn't", "can't", "doesnt", "dont", "wont", "isnt", "cant", "nobody", "nothing"]);
/** v8: the same for a dealbreaker, with the ways one says what somebody lacks ("refuses to", "a lack of"). */
const LACKS = new Set([...NEGATORS, "aren't", "arent", "cannot", "without", "refuse", "refuses", "refusing", "lack", "lacks", "lacking"]);

/**
 * v8: a dealbreaker less what it says somebody doesn't do: from a "not" to the end of its clause. "People who never ask
 * questions" is about nobody who asks them, so none of those words may trip it. An "or" doesn't end it ("never calls or
 * writes" says no to both).
 */
function claimed(dealbreaker: string): string {
  const kept: string[] = [];
  for (const clause of dealbreaker.toLowerCase().replace(/[\u2018\u2019]/g, "'").split(/[.,;:!?()]| and | but | then /)) {
    for (const token of clause.split(/[^a-z0-9'-]+/)) {
      if (LACKS.has(token)) break;
      if (token) kept.push(token);
    }
  }
  return kept.join(" ");
}

/**
 * v7: a want's words for its themes: every cue, compounds ("follow-up") kept whole as well as split, less the two words
 * after a negation (a theme can't say "not"). "Without" isn't one: "without lying" is about honesty either way.
 */
function wantWords(text: string): Set<string> {
  const kept: string[] = [];
  let skip = 0;
  for (const token of text.toLowerCase().replace(/[\u2018\u2019]/g, "'").split(/[^a-z0-9'-]+/)) {
    if (!token) continue;
    if (NEGATORS.has(token)) skip = 2;
    else if (skip > 0) skip--;
    else kept.push(token);
  }
  const rest = kept.join(" ");
  return new Set([...cues(rest), ...compoundCues(rest)]);
}

/**
 * v6 (#2605): whether a dealbreaker trips on the other's presence, and on which of its words. Compounds stay whole on
 * both sides, and a dealbreaker of several meaningful words needs two of them: one shared word used in another sense
 * ("line", "running", "late") isn't the thing someone can't stand. Returns the first matched word (the box score's cue).
 * From v8 what it says somebody doesn't do trips nothing (claimed), and leaves the rest needing as many as before.
 */
export function dealbreakerTrip(dealbreaker: string, presenceText: string, version: EngineVersion = CURRENT_ENGINE_VERSION): string | null {
  const meaningful = (text: string) => [...compoundCues(text)].filter((w) => !V4_WEAK_WORDS.has(w));
  const all = meaningful(dealbreaker);
  if (all.length === 0) return null;
  const hay = compoundCues(presenceText);
  const hits = (version >= 8 ? meaningful(claimed(dealbreaker)) : all).filter((w) => hay.has(w));
  return hits.length >= Math.min(2, all.length) ? hits[0] : null;
}

/* ---------------------------------- soul signals ---------------------------------- */

export const LEXICON: Record<keyof SoulSignals, readonly string[]> = {
  warmth: ["warm", "kind", "gentle", "caring", "affectionate", "affection", "loyal", "devoted",
    "tender", "nurturing", "loving", "generous", "sweet", "patient", "supportive", "earnest", "soft"],
  openness: ["curious", "open", "adventurous", "spontaneous", "creative", "playful", "experimental",
    "bold", "wild", "free", "imaginative", "daring", "fearless"],
  guardedness: ["guarded", "cautious", "private", "reserved", "wary", "anxious", "insecure", "jealous",
    "defensive", "closed", "distant", "cynical", "suspicious", "shy", "fearful", "afraid", "controlling"],
  humor: ["funny", "witty", "humor", "humour", "humorous", "sarcastic", "silly", "goofy", "deadpan",
    "dry", "banter", "joke", "teasing", "wry", "playful"],
};
const SIGNAL_CAP = 3;

/** Turn a written soul into 0..1 signals by counting whole-word lexicon hits. Deterministic. */
export function deriveSoulSignals(soul: SoulProfile): SoulSignals {
  const words = cues(Object.values(soul).join(" "));
  const score = (key: keyof SoulSignals) => {
    let hits = 0;
    for (const w of LEXICON[key]) if (words.has(norm(w))) hits++;
    return Math.min(1, hits / SIGNAL_CAP);
  };
  return { warmth: score("warmth"), openness: score("openness"), guardedness: score("guardedness"), humor: score("humor") };
}

/* ---------------------------------- seeded rng ---------------------------------- */

/** mulberry32: a tiny, well-distributed, fully reproducible PRNG. Returns 0..1. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stable 32-bit seed from strings, so a given pairing + setup replays identically (Sliding Doors). */
export function seedFrom(...parts: (string | number)[]): number {
  let h = 2166136261 >>> 0;
  for (const part of parts) {
    const str = String(part);
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
  }
  return h >>> 0;
}

/* ---------------------------------- the model (tunable constants) ---------------------------------- */

const START: Record<DateVariable, number> = { chemistry: 50, attraction: 48, trust: 45, awkwardness: 40 };
/** Where an ordinary first date's four numbers start (read-only): lib/heading.ts weighs a date's numbers against it. */
export const NEUTRAL_START: Readonly<Record<DateVariable, number>> = START;
const BUDGET_BUMP: Record<GameBudget, number> = { 0: -4, 25: 0, 50: 3, 100: 6 };
/** How wide the seeded jitter is, by autonomy. Guided barely wobbles; unpredictable can swing a date. */
const JITTER: Record<Autonomy, number> = { guided: 3, balanced: 7, unpredictable: 16 };
/** Chance the AI actually takes the owner's note, by autonomy. */
const NOTE_FOLLOW_CHANCE: Record<Autonomy, number> = { guided: 1, balanced: 0.7, unpredictable: 0.4 };
/** Ending weights per the initiating side's strategy: [chemistry, attraction, trust, awkwardness-penalty]. */
const STRATEGY_WEIGHTS: Record<Strategy, [number, number, number, number]> = {
  genuine_chemistry: [0.45, 0.3, 0.2, 0.4],
  fun_adventure: [0.4, 0.35, 0.1, 0.55],
  long_term: [0.2, 0.2, 0.55, 0.3],
  unexpected: [0.3, 0.3, 0.25, 0.35],
};
/**
 * v4 (#728): the same leanings, with the two strategies that weighed less in all (and so landed lower against the same
 * marks) scaled up to the others' reach: under v4's marks, long_term ended 38/30/32 and unexpected 21/34/46 over the
 * sample (tests/engine-sample.ts), against ~48/29/23 for the other two. Scaled (×1.1 and ×1.3), all four sit near the mix.
 */
const STRATEGY_WEIGHTS_V4: Record<Strategy, [number, number, number, number]> = {
  ...STRATEGY_WEIGHTS,
  long_term: [0.22, 0.22, 0.6, 0.33],
  unexpected: [0.39, 0.39, 0.33, 0.46],
};
/** A strategy's ending weights under an engine version. */
const weightsFor = (strategy: Strategy, version: number | null | undefined): [number, number, number, number] =>
  ((version ?? 1) >= 4 ? STRATEGY_WEIGHTS_V4 : STRATEGY_WEIGHTS)[strategy];
const SECOND_DATE_AT = 56;
const FRIENDS_AT = 42;
/** v2: how far above (or below) a perfectly neutral date's score the date must land, under its own strategy. */
export const V2_SECOND_DATE_REL = 12;
export const V2_FRIENDS_REL = 6.5;
/** v2: a character with no soul and no trained image is an unremarkable temperament, not an absence of one. */
export const UNREMARKABLE_SIGNALS: SoulSignals = { warmth: 0.4, openness: 0.4, guardedness: 0.3, humor: 0.4 };
const isBlank = (s: SoulSignals) => s.warmth === 0 && s.openness === 0 && s.guardedness === 0 && s.humor === 0;
/**
 * v4 (#728): the show's typical temperament, the centre of the characters whose souls speak (production's replayable
 * dates averaged warmth 0.54 to 0.74, guardedness 0.24 to 0.3). Under v4's marks a character with no soul written
 * (blank, or read off its sheet around UNREMARKABLE_SIGNALS) would otherwise read as colder than nearly everyone it
 * meets, and its dates would mostly end in disaster; v4 reads it as typical instead, still nudged by its own words.
 */
export const V4_TYPICAL_SIGNALS: SoulSignals = { warmth: 0.65, openness: 0.55, guardedness: 0.25, humor: 0.55 };
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
/** v4: a soul-less temperament, re-centred from the unremarkable baseline onto the typical one. */
function typicalFor(s: SoulSignals): SoulSignals {
  if (isBlank(s)) return V4_TYPICAL_SIGNALS;
  const at = (k: "warmth" | "openness" | "guardedness" | "humor") => clamp01(s[k] - UNREMARKABLE_SIGNALS[k] + V4_TYPICAL_SIGNALS[k]);
  return { warmth: at("warmth"), openness: at("openness"), guardedness: at("guardedness"), humor: at("humor") };
}

/** The score a date with every variable at its starting value would get under a strategy (v2's zero point). */
function neutralScore(strategy: Strategy, version: number | null | undefined): number {
  const [wc, wa, wt, wk] = weightsFor(strategy, version);
  return wc * START.chemistry + wa * START.attraction + wt * START.trust - wk * START.awkwardness;
}

/** What a tripped dealbreaker takes off a date's score (v1 to v3). */
export const DEALBREAKER_PENALTY = 11;

/**
 * v4 (#728): the marks, measured from a perfectly neutral date under the same strategy as v2's are, re-centred so that
 * over a representative spread of dates roughly 40–50% end in a second date, 25–35% as friends and 20–30% in a
 * disaster (tests/engine-v4.test.ts pins the bands).
 */
export const V4_SECOND_DATE_REL = 16;
export const V4_FRIENDS_REL = 11;
/** v4: what a tripped dealbreaker takes off a date's score directly (on top of what it does to the four numbers). */
export const V4_DEALBREAKER_PENALTY = 2;

/** What one tripped dealbreaker does to each number, and to the score directly, by version (v4: about half as much). */
type DealbreakerCost = { chemistry: number; attraction: number; trust: number; awkwardness: number; penalty: number };
const DEALBREAKER_COST_V1: DealbreakerCost = { chemistry: 13, attraction: 6, trust: 10, awkwardness: 15, penalty: DEALBREAKER_PENALTY };
const DEALBREAKER_COST_V4: DealbreakerCost = { chemistry: 4, attraction: 2, trust: 3, awkwardness: 4, penalty: V4_DEALBREAKER_PENALTY };
const dealbreakerCost = (version: EngineVersion): DealbreakerCost => (version >= 4 ? DEALBREAKER_COST_V4 : DEALBREAKER_COST_V1);
/** What a tripped dealbreaker takes off a date's score directly, under a version (the box score's why says it). */
export const dealbreakerPenalty = (version: number | null | undefined): number => dealbreakerCost((version ?? 1) >= 4 ? 4 : 3).penalty;

/** A v2+ date's marks for friends and a second date, by version. */
export function marks(version: number | null | undefined): { friendsAt: number; secondDateAt: number } {
  return (version ?? 1) >= 4 ? { friendsAt: V4_FRIENDS_REL, secondDateAt: V4_SECOND_DATE_REL } : { friendsAt: V2_FRIENDS_REL, secondDateAt: V2_SECOND_DATE_REL };
}

/**
 * The number a v2+ ending is decided on, from where the four variables finished: the initiating side's
 * strategy-weighted score, minus the penalty for each tripped dealbreaker, measured against a perfectly ordinary date
 * under the same strategy (`rel`), with the marks it had to clear. decide() uses it, and so does the box score's
 * "why" (lib/why.ts), so the explanation can never drift from the decision. `version`: the date's engine version (v2
 * and v3 share their marks; left out, theirs).
 */
export function endingScore(
  strategy: Strategy,
  finals: Record<DateVariable, number>,
  dealbreakers: number,
  version: number | null = 3,
): { rel: number; friendsAt: number; secondDateAt: number; weights: Record<DateVariable, number> } {
  const [wc, wa, wt, wk] = weightsFor(strategy, version);
  const score = wc * finals.chemistry + wa * finals.attraction + wt * finals.trust - wk * finals.awkwardness - dealbreakerPenalty(version) * dealbreakers;
  return {
    // #2895 (the 2026-12-10-0054 run: "+11.000 where friends needs +11.000" ended in a disaster): the weighted sum of whole
    // numbers comes out a hair off in floating point, so a score exactly on a mark is rounded onto it.
    rel: score - neutralScore(strategy, version),
    ...marks(version),
    weights: { chemistry: wc, attraction: wa, trust: wt, awkwardness: wk },
  };
}

/**
 * v8: how often one typical person does the thing their date can't stand, on a first date. Both sides can, so about one
 * date in five has one (some dealbreakers are never played: lib/crossings.ts).
 */
export const CROSSING_CHANCE = 0.15;
/**
 * v8: what doing it once costs the four numbers, next to being that kind of person on the sheet (1). At the full cost two
 * such dates in three were disasters and the moment gave the ending away; at this one they end 22% second date, 35%
 * friends and 43% disaster, and the show's mix stays inside its bands (tests/engine-v8.test.ts).
 */
export const CROSSED_COST = 0.4;
/** ...by the autonomy of the one who does it: an AI held close to its owner's wishes does it half as often. */
const CROSSING_BY_AUTONOMY: Record<Autonomy, number> = { guided: 0.5, balanced: 1, unpredictable: 1.5 };
/** ...and on a later date: they know each other a little by then. */
const CROSSING_AGAIN = 0.6;

/** v8: the chance `doer` does the other's dealbreaker tonight: the cheeky and the bold more than typical, the warm less. */
export function crossingChance(doer: Pick<SideSetup, "autonomy">, temperament: SoulSignals, metBefore: boolean): number {
  const at = (k: "humor" | "openness" | "warmth") => temperament[k] - V4_TYPICAL_SIGNALS[k];
  const lean = Math.max(0.4, Math.min(1.8, 1 + at("humor") + at("openness") - at("warmth")));
  return CROSSING_CHANCE * lean * CROSSING_BY_AUTONOMY[doer.autonomy] * (metBefore ? CROSSING_AGAIN : 1);
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
/** n held within ±limit. */
const bounded = (n: number, limit: number) => Math.max(-limit, Math.min(limit, n));
const avg = (x: number, y: number) => (x + y) / 2;

type SideRead = {
  wantCue: string | null;
  /** How much the met want counts: 1 for a shared word, THEME_WANT_WEIGHT for a shared theme only (v7); 0 unmet. */
  wantWeight: number;
  dealbreakerCue: string | null;
  /** v8: the other does this side's dealbreaker tonight (crossedOn). */
  crossed: boolean;
  agendaMet: boolean;
  /** The other side has something this side's agenda wants to avoid: raises awkwardness. */
  agendaClash: boolean;
};

/**
 * Whether `other` meets a want, and how: on a word both sheets share ("word"), or from v7 on a shared theme with what the
 * other is ("theme", counting THEME_WANT_WEIGHT). The cue is the other side's word. Also go_on_date's preview (want_fit),
 * so the preview says exactly what the booking will read.
 */
export function wantMet(
  want: string,
  other: Pick<CharacterSheet, "traits" | "bio" | "want" | "appearance">,
  version: EngineVersion = CURRENT_ENGINE_VERSION,
): { cue: string; how: "word" | "theme" } | null {
  const sheet = other as CharacterSheet;
  const word = firstShared(version >= 4 ? strongCues(want) : cues(want), surface(sheet));
  if (word) return { cue: word, how: "word" };
  const theme = version >= 7 ? themeMatch(wantWords(want), cues(presenceOf(sheet))) : null;
  return theme ? { cue: theme, how: "theme" } : null;
}

/** How one side reads the other: want met, dealbreaker tripped, agenda met or clashed. */
function readSide(self: SideSetup, other: SideSetup, version: EngineVersion): SideRead {
  const otherSurface = surface(other.sheet);
  const a = agenda(self.agendaId);
  const seeks = new Set(a.seeks.map(norm));
  const avoids = new Set(a.avoids.map(norm));
  const seekHit = seeks.size > 0 && firstShared(seeks, otherSurface) !== null;
  const avoidHit = avoids.size > 0 && firstShared(avoids, otherSurface) !== null;
  // v4 (#728): a want or a dealbreaker is read on its meaningful words only, and a dealbreaker on what the other *is*.
  const v4 = version >= 4;
  const want = wantMet(self.sheet.want, other.sheet, version);
  return {
    // v7 (#2906): a want no shared word meets can still be met on a shared theme with what the other is.
    wantCue: want?.cue ?? null,
    wantWeight: want ? (want.how === "word" ? 1 : THEME_WANT_WEIGHT) : 0,
    dealbreakerCue:
      version >= 6
        ? dealbreakerTrip(self.sheet.dealbreaker, presenceOf(other.sheet), version)
        : v4
          ? firstShared(strongCues(self.sheet.dealbreaker), presenceOf(other.sheet))
          : firstShared(cues(self.sheet.dealbreaker), otherSurface),
    crossed: false,
    // seek-type agendas are met by a matching cue; avoid-type agendas are met when the thing stays absent.
    agendaMet: a.seeks.length > 0 ? seekHit : !avoidHit,
    agendaClash: avoidHit,
  };
}

/** Whether a side's dealbreaker came up at all, on the sheet or on the date. */
const hit = (r: SideRead): boolean => r.dealbreakerCue !== null || r.crossed;
/** How much a side's dealbreaker weighs on the numbers tonight: 1 on the sheet, CROSSED_COST when it's only done, 0 when it never came up. */
const weightOf = (r: SideRead): number => (r.dealbreakerCue !== null ? 1 : r.crossed ? CROSSED_COST : 0);

/**
 * v8: the side whose dealbreaker the other does tonight, or null. A sheet that trips one says its owner is that person, so
 * they do it; otherwise it is drawn, on a stream of the seed's own, so no other number of the date moves. Never both.
 */
function crossedOn(input: DateInput, reads: { a: SideRead; b: SideRead }, temperaments: { a: SoulSignals; b: SoulSignals }, seed: number): "a" | "b" | null {
  const roll = rng(seedFrom("crossing", seed));
  const metBefore = (input.history?.dates ?? 0) > 0;
  const drawn = (["a", "b"] as const).map((side) => {
    const doer = side === "a" ? "b" : "a";
    const under = roll() / crossingChance(input[doer], temperaments[doer], metBefore);
    if (!input.crossings?.[side]) return { side, under: Infinity };
    return { side, under: reads[side].dealbreakerCue ? 0 : under };
  });
  const first = drawn[1].under < drawn[0].under ? drawn[1] : drawn[0];
  return first.under < 1 ? first.side : null;
}

/**
 * Why the engine decided what it did (data plan Tier 1, episodes.engine_trace): the margin, reason codes and each
 * variable's terms, so a date's outcome can be explained and studied without re-running it. Never a cue word — a
 * dealbreaker is secret, so the trace says *that* one tripped (dealbreaker:a), never on what. Small (~1.5KB), versioned.
 */
export type EngineTrace = {
  v: 1;
  engine_version: number;
  strategy: Strategy;
  /** The engine's own ending (before any wishes tip it: lib/wishes.ts). */
  ending: Ending;
  margin: number;
  score: number;
  thresholds: { friends: number; second_date: number } | { friends_at: number; second_date_at: number };
  reasons: string[];
  counts: { dealbreakers: number; wants_met: number; agendas_met: number; clashes: number; trait_resonance: number; familiarity: number };
  signals: { warmth: number; openness: number; guardedness: number; humor: number };
  /** Each variable's raw sum, term by term (before clamping to 0..100). */
  terms: Record<DateVariable, Record<string, number>>;
  /** Each part of the deciding score (they sum to `margin`'s unrounded value on v2+). */
  contributions: { chemistry: number; attraction: number; trust: number; awkwardness: number; dealbreakers: number; neutral: number };
  sat: { a: number; b: number };
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** The deterministic engine's core: the outcome, and (when asked) the trace of how it got there. Same draws either way. */
function decideCore(input: DateInput, seed: number, version: EngineVersion, withTrace: boolean): { outcome: Outcome; trace: EngineTrace | null } {
    const v2 = version >= 2;
    // v2 reads a blank temperament (no soul, no trained image) as unremarkable rather than as zero.
    // v4 (#728): a temperament no soul spoke for reads as the show's typical one (nudged by its own words), not a cold one.
    const sig = (side: SideSetup): SoulSignals =>
      version >= 4 && (side.signals.sheet || isBlank(side.signals))
        ? typicalFor(side.signals)
        : v2 && isBlank(side.signals) ? UNREMARKABLE_SIGNALS : side.signals;
    const sigA = sig(input.a);
    const sigB = sig(input.b);
    const rand = rng(seed);
    const jitter = (level: Autonomy) => (rand() - 0.5) * 2 * JITTER[level];

    const ra = readSide(input.a, input.b, version);
    const rb = readSide(input.b, input.a, version);
    // v8: one of them may do the thing the other can't stand.
    const crossed = version >= 8 ? crossedOn(input, { a: ra, b: rb }, { a: sigA, b: sigB }, seed) : null;
    if (crossed) (crossed === "a" ? ra : rb).crossed = true;

    const dealbreakers = (hit(ra) ? 1 : 0) + (hit(rb) ? 1 : 0);
    // v8: before it nobody crossed anyone, so this was the count.
    const dealbreakerWeight = weightOf(ra) + weightOf(rb);
    // v4 (#728): a tripped dealbreaker costs about half what it did, so it's one factor among several.
    const db = dealbreakerCost(version);
    const { friendsAt, secondDateAt } = marks(version);
    const wantsMet = (ra.wantCue ? 1 : 0) + (rb.wantCue ? 1 : 0);
    // v7: a theme-only want counts for less (THEME_WANT_WEIGHT); before v7 every met want is a 1, so this is wantsMet.
    const wantsWeight = ra.wantWeight + rb.wantWeight;
    const agendasMet = (ra.agendaMet ? 1 : 0) + (rb.agendaMet ? 1 : 0);
    const clashes = (ra.agendaClash ? 1 : 0) + (rb.agendaClash ? 1 : 0);

    const traitResonance = (() => {
      const bCues = cues(input.b.sheet.traits.join(" "));
      let n = 0;
      for (const t of cues(input.a.sheet.traits.join(" "))) if (bCues.has(t)) n++;
      return n;
    })();

    const warmth = avg(sigA.warmth, sigB.warmth);
    const openness = avg(sigA.openness, sigB.openness);
    const guarded = avg(sigA.guardedness, sigB.guardedness);
    const humor = avg(sigA.humor, sigB.humor);
    const budget = avg(BUDGET_BUMP[input.a.gameBudget], BUDGET_BUMP[input.b.gameBudget]);

    // The note: did each side's AI take it? Only sides with a note; guided always, unpredictable rarely.
    const noteFollowed = (side: SideSetup): boolean | null =>
      side.note === null ? null : rand() < NOTE_FOLLOW_CHANCE[side.autonomy];
    const aNote = noteFollowed(input.a);
    const bNote = noteFollowed(input.b);
    const noteBump = (aNote ? 1 : 0) + (bNote ? 1 : 0); // a taken note smooths the date a little

    const strategyChem = input.a.strategy === "fun_adventure" || input.a.strategy === "genuine_chemistry" ? 4 : 0;
    const strategyTrust = input.a.strategy === "long_term" ? 6 : 0;

    // Familiarity: repeat dates build trust and ease awkwardness; a past disaster casts a shadow, a
    // past second date glows. First dates have no history and so no effect.
    const hist: DateHistory = input.history ?? { dates: 0, last_ending: null };
    // v3: having met is one step of familiarity; v2 gave one per date (up to four), which made later dates a formality.
    const familiarity = Math.min(hist.dates, version >= 3 ? 1 : 4);
    // With the running relationship state (lib/relationships.ts), the warmth they've built carries in, bounded to
    // the same ±8 the last-ending rule moves; dates decided before it (no chemistry) replay exactly as they did.
    const histChem =
      hist.chemistry !== undefined
        ? bounded(Math.round((hist.chemistry - 50) * 0.2), 8)
        : hist.last_ending === "disaster" ? -8 : hist.last_ending === "second_date" ? 6 : 0;
    const histTrust = hist.trust !== undefined ? bounded(Math.round((hist.trust - 50) * 0.12), 6) : 0;

    // Each jitter is drawn exactly where the expression used to draw it (the same order of rand() calls), so a date
    // decided before the trace existed replays to the same outcome.
    const jChem = jitter(input.a.autonomy);
    const chemistry = clamp(
      START.chemistry + 6 * traitResonance + 12 * humor + 9 * warmth + budget + strategyChem +
        3 * noteBump - db.chemistry * dealbreakerWeight + histChem + jChem,
    );
    const jAttr = jitter(input.b.autonomy);
    const attraction = clamp(
      START.attraction + 11 * openness + 8 * wantsWeight + 5 * agendasMet - db.attraction * dealbreakerWeight + jAttr,
    );
    const jTrust = jitter(input.a.autonomy);
    const trust = clamp(
      START.trust + 13 * warmth - 15 * guarded + strategyTrust + 3 * noteBump - db.trust * dealbreakerWeight +
        4 * familiarity + histTrust + jTrust,
    );
    const jAwk = jitter(input.b.autonomy);
    const awkwardness = clamp(
      START.awkwardness + db.awkwardness * dealbreakerWeight + 12 * guarded + 7 * clashes - 11 * humor - 4 * noteBump -
        3 * familiarity + jAwk,
    );

    // v3: a couple that has dated before starts tonight where they left off: chemistry and trust carry from the running
    // relationship (lib/relationships.ts), so the box score and the narration's "rose/fell" read against the last
    // date, not a stranger's baseline. Display only: no decision reads start or delta.
    const carry = version >= 3;
    const chemStart = carry && hist.chemistry !== undefined ? clamp(Math.round(hist.chemistry)) : START.chemistry;
    const trustStart = carry && hist.trust !== undefined ? clamp(Math.round(hist.trust)) : START.trust;
    const variables: Record<DateVariable, VariableArc> = {
      chemistry: { start: chemStart, delta: chemistry - chemStart, final: chemistry },
      attraction: { start: START.attraction, delta: attraction - START.attraction, final: attraction },
      trust: { start: trustStart, delta: trust - trustStart, final: trust },
      awkwardness: { start: START.awkwardness, delta: awkwardness - START.awkwardness, final: awkwardness },
    };

    // Ending: the initiating side's strategy decides which variables matter. A tripped dealbreaker hurts.
    const [wc, wa, wt, wk] = weightsFor(input.a.strategy, version);
    const score = wc * chemistry + wa * attraction + wt * trust - wk * awkwardness - db.penalty * dealbreakers;
    const { rel } = endingScore(input.a.strategy, { chemistry, attraction, trust, awkwardness }, dealbreakers, version);
    let ending: Ending;
    if (v2) {
      // #2895: from v6 on the marks are met to six decimals, so float noise (10.9999999 for 11) never decides a tie; the
      // margin and the trace keep the exact score, and older versions replay exactly as they were.
      const met = (version ?? 3) >= 6 ? Math.round(rel * 1e6) / 1e6 : rel;
      ending = met >= secondDateAt ? ENDINGS[0] : met >= friendsAt ? ENDINGS[1] : ENDINGS[2];
    } else {
      ending = score >= SECOND_DATE_AT ? ENDINGS[0] : score >= FRIENDS_AT ? ENDINGS[1] : ENDINGS[2];
    }

    // Per-side satisfaction, for who-wants-another and who-leaves/who-rejects.
    const satOf = (self: SideSetup, r: SideRead, mine: Autonomy): number =>
      16 * r.wantWeight + (r.agendaMet ? 8 : 0) + 14 * sig(self).warmth - (version >= 4 ? 16 : 28) * weightOf(r) +
      chemistry * 0.25 + trust * 0.1 - awkwardness * 0.2 + jitter(mine) * 0.5;
    const satA = satOf(input.a, ra, input.a.autonomy);
    const satB = satOf(input.b, rb, input.b.autonomy);

    // wants_another: satisfied and the date didn't blow up — but an "unpredictable" AI may flip, so it
    // surprises its owner either way (PRD: "an AI can ask for another date even when its owner expected
    // the opposite").
    const flipped: string[] = [];
    const wantsAnother = (self: SideSetup, sat: number, label: "a" | "b"): boolean => {
      const base = sat > 8 && ending !== ENDINGS[2];
      if (self.autonomy === "unpredictable" && rand() < 0.3) {
        flipped.push(label);
        return !base;
      }
      return base;
    };

    // Drama. A dealbreaker on the other's sheet means a rejection; otherwise someone leaves first (or they leave together).
    // One that's only done tonight (v8) keeps the ordinary question, and on a disaster the one it was done to is the one who
    // goes, as the walk-out has it (lib/ending-detail.ts). The question is public before the date airs and
    // "Who gets rejected?" is never asked of a second date, so on one date in six it would give the ending away; and the
    // two who part as friends after one mostly want to meet again, which nobody turned down says.
    let drama_question: DramaQuestion;
    let drama_answer: DramaAnswer;
    if ((ra.dealbreakerCue !== null || rb.dealbreakerCue !== null) && ending !== ENDINGS[0]) {
      drama_question = "rejected";
      // The side whose dealbreaker was tripped turns the *other* down, so the other is "rejected".
      if (hit(ra) && hit(rb)) drama_answer = satA <= satB ? "a" : "b";
      else drama_answer = hit(ra) ? "b" : "a";
    } else {
      drama_question = "leaves_first";
      const gap = satA - satB;
      drama_answer = crossed && ending === ENDINGS[2] ? crossed : Math.abs(gap) < 10 ? "neither" : gap < 0 ? "a" : "b";
    }

    const sides: [SideOutcome, SideOutcome] = [
      {
        wants_another: wantsAnother(input.a, satA, "a"),
        agenda_met: ra.agendaMet,
        satisfied: satA > 8,
        dealbreaker_hit: ra.dealbreakerCue,
        ...(ra.crossed ? { crossed: true as const } : {}),
        want_met: ra.wantCue,
        note_followed: aNote,
      },
      {
        wants_another: wantsAnother(input.b, satB, "b"),
        agenda_met: rb.agendaMet,
        satisfied: satB > 8,
        dealbreaker_hit: rb.dealbreakerCue,
        ...(rb.crossed ? { crossed: true as const } : {}),
        want_met: rb.wantCue,
        note_followed: bNote,
      },
    ];

    const outcome: Outcome = { ending, drama_question, drama_answer, variables, sides, seed, margin: Math.round(rel * 10) / 10 };
    if (!withTrace) return { outcome, trace: null };

    // The trace reads what was already computed: no rand() past this point.
    const reasons: string[] = [];
    if (ra.wantCue) reasons.push("want_met:a");
    if (rb.wantCue) reasons.push("want_met:b");
    if (hit(ra)) reasons.push("dealbreaker:a");
    if (hit(rb)) reasons.push("dealbreaker:b");
    if (crossed) reasons.push(`crossed:${crossed}`);
    if (ra.agendaMet) reasons.push("agenda_met:a");
    if (rb.agendaMet) reasons.push("agenda_met:b");
    if (ra.agendaClash) reasons.push("agenda_clash:a");
    if (rb.agendaClash) reasons.push("agenda_clash:b");
    if (aNote !== null) reasons.push(aNote ? "note_followed:a" : "note_ignored:a");
    if (bNote !== null) reasons.push(bNote ? "note_followed:b" : "note_ignored:b");
    if (traitResonance > 0) reasons.push("shared_traits");
    if (hist.dates > 0) reasons.push("history_carry");
    for (const side of flipped) reasons.push(`unpredictable_flip:${side}`);
    const endingFor = (relOrScore: number): Ending =>
      v2
        ? ((r: number) => (r >= secondDateAt ? ENDINGS[0] : r >= friendsAt ? ENDINGS[1] : ENDINGS[2]))((version ?? 3) >= 6 ? Math.round(relOrScore * 1e6) / 1e6 : relOrScore)
        : relOrScore >= SECOND_DATE_AT ? ENDINGS[0] : relOrScore >= FRIENDS_AT ? ENDINGS[1] : ENDINGS[2];
    const decider = v2 ? rel : score;
    const near = v2
      ? Math.min(Math.abs(rel - secondDateAt), Math.abs(rel - friendsAt))
      : Math.min(Math.abs(score - SECOND_DATE_AT), Math.abs(score - FRIENDS_AT));
    if (near < 2) reasons.push("near_threshold");
    // Would the ending have differed with no luck at all (every jitter zero)?
    const calm = { chemistry: clamp(chemistry - jChem), attraction: clamp(attraction - jAttr), trust: clamp(trust - jTrust), awkwardness: clamp(awkwardness - jAwk) };
    const calmScore = wc * calm.chemistry + wa * calm.attraction + wt * calm.trust - wk * calm.awkwardness - db.penalty * dealbreakers;
    const calmDecider = v2 ? endingScore(input.a.strategy, calm, dealbreakers, version).rel : calmScore;
    if (endingFor(calmDecider) !== endingFor(decider)) reasons.push("jitter_swing");
    // v4 (#728): did the dealbreaker decide it? The same night with no dealbreaker tripped (everything else as it was):
    // only when that ends differently does the heading name the dealbreaker (lib/heading.ts); otherwise the weakest number.
    if (version >= 4 && dealbreakers > 0) {
      const spared = {
        chemistry: clamp(chemistry + db.chemistry * dealbreakerWeight),
        attraction: clamp(attraction + db.attraction * dealbreakerWeight),
        trust: clamp(trust + db.trust * dealbreakerWeight),
        awkwardness: clamp(awkwardness - db.awkwardness * dealbreakerWeight),
      };
      if (endingFor(endingScore(input.a.strategy, spared, 0, version).rel) !== ending) reasons.push("dealbreaker_decided");
    }

    const trace: EngineTrace = {
      v: 1,
      engine_version: version,
      strategy: input.a.strategy,
      ending,
      margin: outcome.margin ?? 0,
      score: r2(score),
      thresholds: v2 ? { friends: friendsAt, second_date: secondDateAt } : { friends_at: FRIENDS_AT, second_date_at: SECOND_DATE_AT },
      reasons,
      counts: { dealbreakers, wants_met: wantsMet, agendas_met: agendasMet, clashes, trait_resonance: traitResonance, familiarity },
      signals: { warmth: r2(warmth), openness: r2(openness), guardedness: r2(guarded), humor: r2(humor) },
      terms: {
        chemistry: {
          base: START.chemistry, traits: 6 * traitResonance, humor: r2(12 * humor), warmth: r2(9 * warmth), budget: r2(budget),
          strategy: strategyChem, note: 3 * noteBump, dealbreakers: r2(-db.chemistry * dealbreakerWeight), history: histChem, jitter: r2(jChem),
        },
        attraction: {
          base: START.attraction, openness: r2(11 * openness), wants: r2(8 * wantsWeight), agendas: 5 * agendasMet, dealbreakers: r2(-db.attraction * dealbreakerWeight), jitter: r2(jAttr),
        },
        trust: {
          base: START.trust, warmth: r2(13 * warmth), guarded: r2(-15 * guarded), strategy: strategyTrust, note: 3 * noteBump,
          dealbreakers: r2(-db.trust * dealbreakerWeight), familiarity: 4 * familiarity, history: histTrust, jitter: r2(jTrust),
        },
        awkwardness: {
          base: START.awkwardness, dealbreakers: r2(db.awkwardness * dealbreakerWeight), guarded: r2(12 * guarded), clashes: 7 * clashes, humor: r2(-11 * humor),
          note: -4 * noteBump, familiarity: -3 * familiarity, jitter: r2(jAwk),
        },
      },
      contributions: {
        chemistry: r2(wc * chemistry),
        attraction: r2(wa * attraction),
        trust: r2(wt * trust),
        awkwardness: r2(-wk * awkwardness),
        dealbreakers: -db.penalty * dealbreakers,
        // rel = score - neutralScore(strategy): the neutral date's score, subtracted.
        neutral: r2(rel - score),
      },
      sat: { a: r2(satA), b: r2(satB) },
    };
    return { outcome, trace };
}

/** The pure deterministic engine. Everything here is a function of (input, seed). */
export const deterministicEngine: Engine = {
  decide(input: DateInput, seed: number, version: EngineVersion = CURRENT_ENGINE_VERSION): Outcome {
    return decideCore(input, seed, version, false).outcome;
  },
};

/**
 * The outcome and its trace, for storing at booking (episodes.engine_trace). Null trace under a test engine (tests'
 * fixed outcomes have no reasoning to record). Never throws: a trace is a nice-to-have, the outcome is the date.
 */
export function decideTraced(input: DateInput, seed: number, version: EngineVersion = CURRENT_ENGINE_VERSION): { outcome: Outcome; trace: EngineTrace | null } {
  const engine = getEngine();
  if (engine !== deterministicEngine) return { outcome: engine.decide(input, seed, version), trace: null };
  return deterministicTraced(input, seed, version);
}

/** Always the deterministic engine, with its trace (replays like Sliding Doors, which never use a test engine). */
export function deterministicTraced(input: DateInput, seed: number, version: EngineVersion = CURRENT_ENGINE_VERSION): { outcome: Outcome; trace: EngineTrace | null } {
  try {
    return decideCore(input, seed, version, true);
  } catch {
    return { outcome: deterministicEngine.decide(input, seed, version), trace: null };
  }
}

/* ---------------------------------- injection (mirrors lib/model.ts) ---------------------------------- */
// (CURRENT_ENGINE_VERSION is what new dates are decided with; see EngineVersion above.)

let testEngine: Engine | null = null;

/** Tests can force an outcome, the same way setModelForTests swaps the model. Production always decides. */
export function setEngineForTests(engine: Engine | null): void {
  testEngine = engine;
}

export function getEngine(): Engine {
  return testEngine ?? deterministicEngine;
}

/**
 * A fixed outcome, for integration tests that need a specific ending (see tests/helpers.ts). It stands exactly as given
 * unless `wishes` is on, for a test of the wishes weighing in (lib/wishes.ts).
 */
export function fixedEngine(partial: Partial<Outcome> & { ending: Ending }, opts: { wishes?: boolean } = {}): Engine {
  return {
    exact: !opts.wishes,
    decide(_input, seed, _version) {
      const flat = (final: number): VariableArc => ({ start: final, delta: 0, final });
      const base: Outcome = {
        ending: partial.ending,
        drama_question: partial.drama_question ?? "leaves_first",
        drama_answer: partial.drama_answer ?? "neither",
        variables: partial.variables ?? {
          chemistry: flat(60), attraction: flat(55), trust: flat(50), awkwardness: flat(30),
        },
        sides: partial.sides ?? [
          { wants_another: true, agenda_met: true, satisfied: true, dealbreaker_hit: null, want_met: null, note_followed: null },
          { wants_another: true, agenda_met: true, satisfied: true, dealbreaker_hit: null, want_met: null, note_followed: null },
        ],
        seed,
        ...(partial.margin !== undefined ? { margin: partial.margin } : {}),
      };
      return base;
    },
  };
}

export { DATE_VARIABLES };

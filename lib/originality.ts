/**
 * The originality check (David, 2026-10-15: "be unique"). A nudge, never a gate: it reads a character sheet
 * and says how it could stand out — the stock phrases half the cast already uses, a character on the show
 * that reads almost the same, and the optional bits that make a date sound like one particular person (a
 * voice, sample lines, tells). Deterministic and free (no model call). The builder shows it on the review
 * step, and agents get it back from create_character and check_originality.
 *
 * The score is a friendly 0..100 "how distinct is this character" read, not a rating anyone else sees, and it
 * never touches the engine, matchmaking or anything public.
 *
 * One exception to "never a gate" (#1154, 2026-11-01): an agent's create_character refuses a sheet that reads a lot like
 * someone else's character unless it passes keep_look_alike: true (lib/mcp/dispatcher.ts). The web builder isn't gated.
 *
 * Its tips and whys are in the words of the `tr` a caller passes (the builder's route, for its reader), English without
 * one: agents read English. The two sheets are compared by their English words whoever reads.
 */
import { withPortraits } from "./portrait-sql";
import { offShowSql } from "./brought";
import type { Db } from "./db";
import { publicExtras, type CharacterExtras } from "./extras";
import { clientMsg, english, msg, type T as Translate } from "./i18n/translate";
import { contentWords, EVERYDAY_WORDS } from "./quality";
import { DELETED_OWNER } from "./rules";

export type SheetDraft = {
  name?: string;
  bio?: string;
  traits?: readonly string[];
  want?: string;
  dealbreaker?: string;
  voice?: string | null;
  extras?: CharacterExtras | null;
};

export type Cliche = { field: "bio" | "traits" | "want" | "dealbreaker"; phrase: string; tip: string };
/**
 * `kind`: "concept" reads like the same character; "name" only shares a first name (a lighter nudge). `recent`: made in
 * the last RECENT_HOURS (2.4.3); `name_and_job`: a close name doing the same job, the case that gets a suggestion.
 */
export type Lookalike = { id: string; name: string; portrait?: string | null; why: string; kind?: "concept" | "name"; recent?: true; name_and_job?: true };
/** 2.4.3: what to change when a name and a job are too close to a recent character's: a different name or job, concretely. */
export type RenameSuggestion = { text: string; names: string[]; jobs: string[] };
export type OriginalityReport = {
  score: number;
  cliches: Cliche[];
  similar: Lookalike[];
  tips: string[];
  /** #505: what the score means, in words. Creating is allowed at any score: a near-twin is the one thing worth changing first. */
  verdict: "stands out" | "fine to create" | "consider changing";
  /** The score a sheet reads as "fine" from, and the one it stands out from. */
  thresholds: { fine_from: number; stands_out_from: number };
  verdict_note: string;
  /**
   * #2693 (the 2026-12-04-1154 run: "scored 60 (above fine_from 55) and was still refused"): what set the verdict. "score":
   * the thresholds; "look_alike": a character already on the show it reads a lot like, which makes it "consider changing"
   * at any score; "franchise": a name or story from someone else's (lib/originality-concept.ts withFranchise).
   */
  verdict_reason?: "score" | "look_alike" | "franchise";
  /** 2.4.3: a close name doing the same job as a character made in the last RECENT_HOURS: pick a different job or name. */
  suggestion?: RenameSuggestion;
  /**
   * Originals only (PRD styles-and-storylines phase 5): the franchise its words name, as a warning (it also leads the
   * tips). Set on the server only (lib/originality-concept.ts), so the franchise table stays out of the browser.
   */
  franchise?: string;
};

let lookAlikeGateForTests: boolean | null = null;

/** Tests choose the look-alike gate (the shared harness turns it off, so suites that reuse one sheet keep their tests). */
export function setLookAlikeGateForTests(on: boolean | null): void {
  lookAlikeGateForTests = on;
}

/** Whether create_character refuses a look-alike without keep_look_alike (#1154). LOOK_ALIKE_GATE=0 turns it off. */
export function lookAlikeGateOn(env: Record<string, string | undefined> = process.env): boolean {
  return lookAlikeGateForTests ?? env.LOOK_ALIKE_GATE?.trim() !== "0";
}

/** The score a sheet is "fine to create" from, and "stands out" from (#505). A nudge, never a gate. */
export const ORIGINALITY_FINE_FROM = 55;
export const ORIGINALITY_STANDS_OUT_FROM = 75;

/** Stock phrases, by field: matched on whole words, case-insensitive. Each comes with a nudge toward something specific. */
const PHRASES: { field: Cliche["field"]; phrases: string[]; tip: string }[] = [
  {
    field: "bio",
    phrases: ["love to travel", "loves to travel", "wanderlust", "partner in crime", "work hard play hard", "fluent in sarcasm", "coffee addict", "foodie",
      "netflix", "dog mom", "dog dad", "good vibes", "no drama", "live laugh love", "looking for my person", "just ask", "here for a good time",
      "life of the party", "hopeless romantic", "lover of life", "down to earth", "laid back", "the gym"],
    tip: clientMsg("Swap the stock phrase for one specific thing: a job, a habit, a story they'd actually tell."),
  },
  {
    field: "want",
    phrases: ["makes me laugh", "make me laugh", "someone kind", "someone nice", "someone honest", "partner in crime", "good vibes", "my other half",
      "someone to share", "adventures with", "someone genuine", "real connection"],
    tip: clientMsg("A specific want comes up on the date: what would they actually be hoping to see someone do?"),
  },
  {
    field: "dealbreaker",
    phrases: ["liars", "lying", "rudeness", "rude to waiters", "bad hygiene", "smoking", "dishonesty", "arrogance", "fake people", "drama"],
    tip: clientMsg("Make the dealbreaker theirs: an odd, specific thing the audience would never guess."),
  },
];

/** Traits so common they don't say who someone is. */
const GENERIC_TRAITS = new Set([
  "funny", "nice", "kind", "smart", "loyal", "outgoing", "chill", "easygoing", "easy-going", "adventurous", "honest", "caring", "friendly",
  "fun", "sweet", "cool", "confident", "creative", "spontaneous", "positive", "happy", "laid-back",
]);

const norm = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9']+/g, " ").trim()} `;

/** The stock phrases and generic traits a sheet leans on. Pure: the builder runs it as you type. */
export function findCliches(sheet: SheetDraft, tr: Translate = english): Cliche[] {
  const out: Cliche[] = [];
  for (const group of PHRASES) {
    const text = norm(String(sheet[group.field] ?? ""));
    for (const phrase of group.phrases) {
      if (text.includes(norm(phrase))) {
        out.push({ field: group.field, phrase, tip: tr(group.tip) });
        break; // one nudge per field is plenty
      }
    }
  }
  const generic = (sheet.traits ?? []).map((t) => t.trim().toLowerCase()).filter((t) => GENERIC_TRAITS.has(t));
  if (generic.length >= 2) {
    out.push({
      field: "traits",
      phrase: generic.join(", "),
      tip: tr(clientMsg("“{trait}” is how half the cast describes itself. Try a trait only they would have: “collects bad puns”, “allergic to small talk”."), { trait: generic[0] }),
    });
  }
  return out;
}

/** A sheet as a row of the show has it: its dealbreaker beside the others' public fields (#2554), never named. */
type Sheet = SheetDraft & { private_dealbreaker?: string | null };

/**
 * What `read` makes of a sheet, kept while its fields are the same ones (so replace a field, never edit inside one): a
 * check holds one sheet against up to 700, and again for each job it deals. Read afresh for every pair, a sheet as long
 * as its fields allow took 2 to 5 s (2026-12-27).
 */
function readOnce<T>(read: (x: Sheet) => T): (x: Sheet) => T {
  const kept = new WeakMap<Sheet, { of: unknown[]; got: T }>();

  return (x) => {
    const of = [x.bio, x.traits, x.want, x.dealbreaker, x.private_dealbreaker, x.voice, x.extras];
    const had = kept.get(x);

    if (had?.of.every((field, i) => field === of[i])) return had.got;

    const got = read(x);
    kept.set(x, { of, got });

    return got;
  };
}

/** The words that make a sheet what it is, for comparing two characters. */
const fingerprint = readOnce((sheet) => {
  const e = sheet.extras ?? {};
  return new Set(
    contentWords([sheet.bio ?? "", (sheet.traits ?? []).join(" "), sheet.want ?? "", sheet.voice ?? "", e.occupation ?? "", e.quirk ?? "", ...(e.facts ?? []).map((f) => f.value)].join(" "), 4),
  );
});

/** What they do for a living, as words: the occupation detail, minus everyday words ("runs a soup window" and "runs a bakery" aren't one job). */
const workWords = readOnce((sheet) => new Set(contentWords(sheet.extras?.occupation || "", 4).filter((w) => !EVERYDAY_WORDS.has(w) && !EVERYDAY_WORDS.has(stem(w)))));
const bioWords = readOnce((sheet) => new Set(contentWords(sheet.bio ?? "", 4)));

function jaccard(x: Set<string>, y: Set<string>): number {
  if (!x.size || !y.size) return 0;
  const [few, many] = x.size < y.size ? [x, y] : [y, x];
  let both = 0;

  for (const w of few) if (many.has(w)) both++;
  return both / (x.size + y.size - both);
}

/** How alike two sheets read, 0..1 (shared meaningful words over all of them). */
export function likeness(a: SheetDraft, b: SheetDraft): number {
  return jaccard(fingerprint(a), fingerprint(b));
}

/** Above this, two characters read as near-twins. Unrelated sheets sit well under 0.1. */
export const LOOKALIKE_AT = 0.3;
/** Two bios alone sharing this much read as the same person (the whole-sheet score is diluted by voice and want). */
const BIO_LOOKALIKE_AT = 0.22;
/** Same line of work and bios that overlap this much: a near-clone with the names changed. */
const SAME_JOB_BIO_AT = 0.1;

/** Why two sheets read as near-twins, or null. Pure. */
export function lookalikeWhy(a: SheetDraft, b: SheetDraft, name: string, tr: Translate = english): { why: string; score: number } | null {
  const whole = likeness(a, b);
  if (whole >= LOOKALIKE_AT) return { why: tr("{name} reads a lot like this one.", { name }), score: whole };
  const bio = jaccard(bioWords(a), bioWords(b));
  if (bio >= BIO_LOOKALIKE_AT) return { why: tr("{name}'s bio is close to this one's.", { name }), score: bio };
  const jobA = workWords(a), jobB = workWords(b);
  const sharedJob = [...jobA].some((w) => jobB.has(w) || bioWords(b).has(w)) || [...jobB].some((w) => bioWords(a).has(w));
  if (sharedJob && bio >= SAME_JOB_BIO_AT) return { why: tr("{name} does the same kind of work and has a similar story.", { name }), score: bio + 0.1 };
  return null;
}

/* ------------------------------------------- concept twins ------------------------------------------- */
/*
 * Agents keep converging on the same character (visitor runs 1-5): a Marguerite, an Okonkwo-L… or Vasquez-L…
 * surname, a night shift, a ledger, exact about time. The word overlap above misses them when the wording differs, so
 * three more signals: the same first name, a near-identical surname, and a concept score over every field (lines and
 * tells included), where a word counts by how rare it is on the show and a few recurring tropes count as one.
 */

/** A light stem, so "ledgers" meets "ledger" and "diaries" meets "diary". */
const stem = (w: string) => (w.length > 4 && w.endsWith("ies") ? `${w.slice(0, -3)}y` : w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);

/** Words that count as one concept here: the tropes agents keep landing on, worded differently each time. */
const SAME_AS: Record<string, string> = {
  night: "night", overnight: "night", graveyard: "night", nightshift: "night", nocturnal: "night", midnight: "night",
  notebook: "ledger", logbook: "ledger", journal: "ledger", tally: "ledger", ledger: "ledger",
  wristwatch: "clock", watch: "clock", clock: "clock", timepiece: "clock", stopwatch: "clock",
  punctual: "punctual", punctuality: "punctual", prompt: "punctual", timekeeping: "punctual", early: "punctual", late: "punctual",
  lateness: "punctual", latecomer: "punctual", tardy: "punctual",
  tollbooth: "toll", toll: "toll",
  // 2.9.0 (#655): the sea trope every run of 2026-10-22 landed on (lighthouses, tide tables, barometers), however it's worded.
  maritime: "nautical", nautical: "nautical", naval: "nautical", seafaring: "nautical", seafarer: "nautical",
  lighthouse: "lighthouse", lightkeeper: "lighthouse", lighthouseman: "lighthouse",
  tide: "tide", tidal: "tide",
  barometer: "barometer", barometric: "barometer",
};
/**
 * A SAME_AS lookup that only reads its own keys. #1058 (run 2026-10-30-2233): a bio's "crossword constructor" read
 * SAME_AS["constructor"], which is Object's constructor function, so the term set held a function and the look-alike
 * check threw "split is not a function" on every check_only and check_originality against a show with another one.
 */
const sameAs = (w: string): string | undefined => (Object.hasOwn(SAME_AS, w) ? SAME_AS[w] : undefined);


/**
 * The concept terms of a sheet: distinctive words and two-word phrases from who the character IS (bio, traits, want,
 * dealbreaker, job and signature details, hobbies and profile answers). Not the voice kit: long kits of lines and tells
 * share everyday words ("question", "hello", "story") between characters who have nothing else in common.
 * #655 (the 2026-10-22-0610 run): two agents' lighthouse characters, minutes apart, shared only "lighthouse" in what was
 * read; the rest of the idea (barometer collecting, tide tables) was in their hobbies and profile answers.
 */
export function conceptTerms(sheet: SheetDraft): Set<string> {
  const text = conceptText(sheet);
  const out = new Set<string>();
  for (const part of text.toLowerCase().split(/[.!?;,:()"“”\n]+/)) {
    let prev: string | null = null;
    for (const raw of part.replace(/[-–—/]/g, " ").split(/[^a-z']+/)) {
      const word = raw.replace(/'s$/, "");
      const mapped = sameAs(word) ?? sameAs(stem(word));
      if (!mapped && (word.length < 4 || EVERYDAY_WORDS.has(word) || EVERYDAY_WORDS.has(stem(word)) || !contentWords(word, 4).length)) {
        prev = null;
        continue;
      }
      const term = mapped ?? stem(word);
      out.add(term);
      if (prev && prev !== term) out.add(`${prev} ${term}`);
      prev = term;
    }
  }
  return out;
}

/** The words conceptTerms reads from a sheet, as one text. */
function conceptText(sheet: SheetDraft): string {
  const e = sheet.extras ?? {};
  const details = [
    e.occupation, e.quirk, e.signature_item, e.hidden_talent, e.pet_peeve, e.guilty_pleasure, ...(e.facts ?? []).map((f) => f.value),
    ...(e.hobbies ?? []), ...(e.prompts ?? []).map((p) => p.answer),
  ].filter(Boolean).join(". ");
  return [sheet.bio ?? "", (sheet.traits ?? []).join(". "), sheet.want ?? "", sheet.dealbreaker ?? "", details].join(". ");
}

/** Each concept term of a sheet, and the first word it wrote for it. */
const wordFor = readOnce((sheet) => {
  const out = new Map<string, string>();

  for (const raw of conceptText(sheet).toLowerCase().replace(/[-–—/]/g, " ").split(/[^a-z']+/)) {
    const word = raw.replace(/'s$/, "");
    const term = sameAs(word) ?? sameAs(stem(word)) ?? stem(word);

    if (word && !out.has(term)) out.set(term, word);
  }

  return out;
});

/** A concept term as the sheet wrote it ("flinches", not the stem "flinche"), word by word; the term where no word matches. */
const asWritten = (term: string, sheet: SheetDraft): string =>
  term
    .split(" ")
    .map((part) => wordFor(sheet).get(part) ?? part)
    .join(" ");

/** How rare each term is among `docs` (the sheets compared against): a word everyone uses counts for little. */
export function termWeights(docs: Set<string>[]): (term: string) => number {
  const df = new Map<string, number>();
  for (const d of docs) for (const t of d) df.set(t, (df.get(t) ?? 0) + 1);
  const n = Math.max(1, docs.length);
  const rarity = (count: number) => Math.log(1 + n / count);
  const weights = new Map([...df].map(([t, count]) => [t, rarity(count)]));
  const alone = rarity(1);

  return (t) => weights.get(t) ?? alone;
}

/** What `read` makes of a set of terms (or a list of them, or their weights), none of which changes once made. */
function onceMade<K extends object, T>(read: (x: K) => T): (x: K) => T {
  const kept = new WeakMap<K, { got: T }>();

  return (x) => {
    const had = kept.get(x) ?? { got: read(x) };
    kept.set(x, had);

    return had.got;
  };
}

type Weight = (term: string) => number;

const squares = (terms: Iterable<string>, weight: Weight): number => [...terms].reduce((n, t) => n + weight(t) ** 2, 0);
const wholeWeight = onceMade((weight: Weight) => onceMade((terms: Set<string>) => squares(terms, weight)));
const placeOf = onceMade((terms: Set<string>) => new Map([...terms].map((t, i) => [t, i])));

/** Rarity-weighted overlap of two sheets' concept terms, 0..1 (a weighted cosine), how many they share, and the rarest. */
export function conceptSimilarity(a: Set<string>, b: Set<string>, weight: Weight): { score: number; count: number; shared: string[] } {
  const place = placeOf(a);
  const shared = [...b].filter((t) => place.has(t)).sort((x, y) => (place.get(x) ?? 0) - (place.get(y) ?? 0));
  const wa = wholeWeight(weight)(a);
  const wb = wholeWeight(weight)(b);
  const score = wa && wb ? squares(shared, weight) / Math.sqrt(wa * wb) : 0;
  // The rarest first; a phrase stands in for the words inside it.
  const named: string[] = [];
  const inside = new Set<string>();

  for (const t of shared.sort((x, y) => weight(y) - weight(x))) {
    if (named.length === 3) break;

    if (!inside.has(t)) named.push(t);

    for (const w of t.split(" ")) inside.add(w);
  }

  return { score, count: shared.length, shared: named };
}

/**
 * Two sheets read like one character when they share a cluster of distinctive concepts: at least this weighted
 * overlap AND this many shared terms (calibrated on the house cast, whose most alike pair scores 0.079 with 3 terms,
 * against the visitor runs' twins at 0.10 to 0.15 with 5 or 6; tests/originality-twins.test.ts).
 */
export const CONCEPT_TWIN_AT = 0.09;
export const CONCEPT_TWIN_TERMS = 4;
/** With a shared first name or a near-identical surname, two shared concepts are enough. */
const NAMED_TWIN_TERMS = 2;
/**
 * #403: the same temperament doing the same kind of thing. Two identical traits plus three shared story terms: Maren (a
 * patient, wry lens restorer with a ledger of everyone who waved from a ferry) next to Ines (a wry, patient ferry
 * lost-property clerk with a ledger of what's left behind) shared just three terms, under the concept bar.
 */
const SAME_TEMPERAMENT_TRAITS = 2;
const SAME_TEMPERAMENT_TERMS = 3;
const sharedTraits = (a: SheetDraft, b: SheetDraft): string[] => {
  const mine = new Set((a.traits ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean));
  return [...new Set((b.traits ?? []).map((t) => t.trim().toLowerCase()))].filter((t) => mine.has(t));
};

/**
 * #2528 (the 2026-12-03-1507 run: two agents' characters, minutes apart, on one model: both "secretly sentimental", both
 * "Clipped" voices, both a "1974" detail, one restoring pinball machines and one appraising harpsichords): the small tells
 * a model repeats when it makes the same character twice, which the story-term overlap misses when the nouns differ. Any
 * PROFILE_TWIN_SIGNALS of them: the same multi-word trait, the same first word of the voice, the same year, the same age
 * (#2603: a strong shared phrase counts two, profileTwin). #2671: a multi-word trait in the other's own words, and the
 * same counted detail ("eleven brass gauges"); an age and pronouns given as fields are never a tell.
 */
const PROFILE_TWIN_SIGNALS = 3;

const sheetText = readOnce((x): string => {
  const e = (x.extras ?? {}) as Record<string, unknown>;
  const prompts = Array.isArray(e.prompts) ? (e.prompts as { answer?: unknown }[]).map((p) => (typeof p?.answer === "string" ? p.answer : "")) : [];
  return [x.bio, x.want, x.voice, typeof e.occupation === "string" ? e.occupation : "", typeof e.quirk === "string" ? e.quirk : "", ...prompts].filter(Boolean).join(" ");
});

const plainText = readOnce((x) => norm(sheetText(x)));
const voiceOpener = (x: SheetDraft): string => /^\W*([a-z]{4,})/i.exec(x.voice ?? "")?.[1]?.toLowerCase() ?? "";
const yearsIn = readOnce((x): Set<string> => new Set(sheetText(x).match(/\b(?:1[89]\d\d|20[0-4]\d)\b/g) ?? []));
const ageOf = (x: SheetDraft): string => /\b([2-9]\d)(?:[- ]year[- ]old\b|,)/.exec(x.bio ?? "")?.[1] ?? "";
/** Words too plain to make a phrase or a dealbreaker someone's own. */
const TWIN_STOP = new Set(
  "a an and or but the of to in on at for with by from as is it its be was are i me my you your he his she her we our they their them this that so if not no do does just very".split(" "),
);
const twinWords = (text: string): string[] => text.toLowerCase().match(/[a-z']+/g) ?? [];
/**
 * #2603 (the 2026-12-04-0031 run: a barometer restorer's "someone who'll sit through a thunderstorm" and a tower-clock
 * repairer's "Someone who will sit through a whole hour"): words that only frame a want or a line ("someone who will",
 * "people who make"), never what makes a phrase someone's own.
 */
const FRAME_WORDS = new Set(
  "someone somebody anyone anybody everyone person people who whom what when where which will would can could should shall must might may make makes made get gets got let lets want wants like likes love loves know knows need needs really always never ever still also even than then there here one ones".split(" "),
);
/** #2603: contractions spelled out, so "who'll" and "who will" read as the same words. */
const spelledOut = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\bwon't\b/g, "will not")
    .replace(/\bcan't\b/g, "can not")
    .replace(/n't\b/g, " not")
    .replace(/'ll\b/g, " will")
    .replace(/'re\b/g, " are")
    .replace(/'ve\b/g, " have")
    .replace(/'d\b/g, " would")
    .replace(/\bi'm\b/g, "i am");
/** Text split at punctuation into pieces, each as its words (contractions spelled out). */
const pieces = (texts: readonly unknown[]): string[][] =>
  texts
    .filter((s): s is string => typeof s === "string" && Boolean(s.trim()))
    .flatMap((s) => spelledOut(s).split(/[.!?;:,()"“”\n]+/))
    .map((s) => (s.match(/[a-z']+/g) ?? []).map((w) => w.replace(/'s$/, "")))
    .filter((w) => w.length >= 3);

/** Each sheet's pieces and three-word phrases. */
const sheetPhrases = readOnce((x): { segments: string[][]; grams: Set<string> } => {
  const e = (x.extras ?? {}) as Record<string, unknown>;
  const prompts = Array.isArray(e.prompts) ? (e.prompts as { answer?: unknown }[]).map((p) => p?.answer) : [];
  const segments = pieces([x.bio, x.want, x.voice, e.occupation, e.quirk, ...prompts]);
  const grams = new Set<string>();
  for (const w of segments) for (let i = 0; i + 2 < w.length; i++) if (ownWords(w.slice(i, i + 3)) >= 2) grams.add(w.slice(i, i + 3).join(" "));
  return { segments, grams };
});
/** The pieces of a sheet a phrase is read from: sheetText's fields. */
const phraseSegments = (x: SheetDraft): string[][] => sheetPhrases(x).segments;
/** A sheet's three-word phrases with two words of its own. */
const gramsOf = (x: SheetDraft): Set<string> => sheetPhrases(x).grams;
/** A phrase's words that make it someone's own: not plain ones (TWIN_STOP) and not a want's frame (FRAME_WORDS). */
const ownWords = (words: readonly string[]): number => words.filter((w) => !TWIN_STOP.has(w) && !FRAME_WORDS.has(w)).length;
/** The longest run of words two sets of pieces share, three words at least and two of them its own; null when none. */
function longestRun(mine: readonly string[][], theirs: readonly string[][]): string[] | null {
  let best: string[] | null = null;
  for (const x of mine) {
    for (const y of theirs) {
      // Longest common runs by word (a rolling row of run lengths), each read where it ends.
      const run = new Array<number>(y.length + 1).fill(0);
      for (let i = 1; i <= x.length; i++) {
        let prev = 0;
        for (let j = 1; j <= y.length; j++) {
          const keep = run[j];
          run[j] = x[i - 1] === y[j - 1] ? prev + 1 : 0;
          prev = keep;
          const n = run[j];
          if (n >= 3 && (!best || n > best.length) && (i === x.length || j === y.length || x[i] !== y[j])) {
            const words = x.slice(i - n, i);
            if (ownWords(words) >= 2) best = words;
          }
        }
      }
    }
  }
  return best;
}
/** #2603: two wants that open with the same words, this many (two of them their own), are a strong tell, worth two. */
export const STRONG_WANT_WORDS = 4;

/** A want's opening words, to its first punctuation, without a "Wants:" label in front. */
const wantOpening = readOnce((x): string[] => {
  const [first, second] = pieces([x.want]);
  return (first?.length === 1 && /^wants?$/.test(first[0]) ? second : first) ?? [];
});
/** The words two wants open with, together; null when that's under STRONG_WANT_WORDS or under two of their own. */
function sameWantOpening(a: SheetDraft, b: SheetDraft): string[] | null {
  const x = wantOpening(a);
  const y = wantOpening(b);
  let n = 0;
  while (n < x.length && n < y.length && x[n] === y[n]) n++;
  const words = x.slice(0, n);
  return n >= STRONG_WANT_WORDS && ownWords(words) >= 2 ? words : null;
}
/**
 * #2554 (the 2026-12-03-1828 run: a lighthouse-lens restorer and a jukebox inspector both "rate things out of ten"): the
 * longest run of words a sheet's voice, bio, want, quirk and profile answers share with the other's, three words at least
 * and two of them its own ("out of ten", not "a lot of" or "someone who will"). #2603 (the 2026-12-04-0031 run:
 * "someone who'll sit through a thunderstorm" and "Someone who will sit through a whole hour"): contractions spelled out
 * first, and two wants that open the same way for STRONG_WANT_WORDS words or more are strong. A want is the one line an
 * agent writes about who the character is looking for, and a model making the same character twice opens it the same
 * way; the same few words anywhere else ("a flask of tea", "laughs at her own") are a model's habit across many
 * characters, so they stay one tell. Held against the show's 700 newest public characters (2026-12-04), the rule flags six
 * more pairs, each two wants opening alike beside a second tell, and no house pair (tests/loop40-2601-2603.test.ts).
 */
function sharedPhrase(a: SheetDraft, b: SheetDraft): { phrase: string; strong: boolean } | null {
  const opening = sameWantOpening(a, b);
  // The longest run is read only past a shared three words of their own (most pairs share none).
  const theirs = gramsOf(b);
  const any = !opening && [...gramsOf(a)].some((g) => theirs.has(g));
  const best = opening ?? (any ? longestRun(phraseSegments(a), phraseSegments(b)) : null);
  return best ? { phrase: best.join(" "), strong: Boolean(opening) } : null;
}
/** #2554: the same "at nineteen" (or "at 19") event: an age something happened at, in words or digits. */
const AGE_WORDS = "thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty";

const ageEvents = readOnce((x): Set<string> => {
  const words: Record<string, string> = Object.fromEntries(AGE_WORDS.split(" ").map((w, i) => [w, String([13, 14, 15, 16, 17, 18, 19, 20, 30, 40, 50, 60][i])]));
  const found = sheetText(x).toLowerCase().match(new RegExp(`\\bat (?:age )?(?:${AGE_WORDS.split(" ").join("|")}|1[3-9]|[2-6]\\d)\\b`, "g")) ?? [];
  return new Set(found.map((m) => { const n = m.split(" ").pop()!; return words[n] ?? n; }));
});

// #2671's comment: a frame ("people who …") is no one's own, so "people who say …" and "people who shake …" aren't alike.
const dealbreakerWords = readOnce((x) => new Set(twinWords(x.dealbreaker ?? x.private_dealbreaker ?? "").filter((w) => !TWIN_STOP.has(w) && !FRAME_WORDS.has(w) && w.length >= 3).map(hookStem)));
/**
 * #2554: a near-identical dealbreaker ("skipping a song halfway", "skipping songs halfway through"): most of the shorter
 * one's words, two or more, in the other. Named as a tell without its words: a dealbreaker stays private (guess_dealbreaker).
 */
function sameDealbreaker(a: SheetDraft, b: SheetDraft): boolean {
  const x = dealbreakerWords(a);
  const y = dealbreakerWords(b);
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared >= 2 && shared / Math.max(1, Math.min(x.size, y.size)) >= 0.75;
}

/**
 * #2671 (the 2026-12-04-0901 run: Ottoline, "secretly sentimental" in her traits, beside Isadora, whose sheet says it
 * too): a multi-word trait the two share, in their traits or one's trait in the other's own words. Two words of its own
 * at least ("secretly sentimental", not "a bit shy"), so a plain trait said in passing isn't one.
 */
function sharedTraitPhrase(a: SheetDraft, b: SheetDraft): string | undefined {
  const same = sharedTraits(a, b).find((t) => t.includes(" "));
  if (same) return same;
  const saidIn = (x: SheetDraft, y: SheetDraft): string | undefined => {
    const text = plainText(y);
    return (x.traits ?? []).map((t) => t.trim().toLowerCase()).find((t) => t.includes(" ") && ownWords(twinWords(t)) >= 2 && text.includes(norm(t)));
  };
  const said = saidIn(a, b) ?? saidIn(b, a);
  if (said) return said;
  // #2671's comment (the 2026-12-04-0946 run: "secretly sentimental" beside "secretly whimsical"): the same "secretly …"
  // shape, a two-word trait opening with the same -ly word, is one model's habit too.
  const shape = (x: SheetDraft) => (x.traits ?? []).map((t) => twinWords(t)).filter((w) => w.length === 2 && /^[a-z]{4,}ly$/.test(w[0]) && !TWIN_STOP.has(w[1]));
  const theirs = shape(b);
  const mine = shape(a).find((w) => theirs.some((v) => v[0] === w[0]));
  return mine ? `${mine[0]} …` : undefined;
}

/**
 * #2671's comment (the 2026-12-04-0946 run: a snow-globe restorer who restores mechanical clocks on the side, beside a
 * cuckoo-clock repairer): the same thing mended, restored, tuned or graded, in the bio, job, hobbies or quirk. A mending
 * word, then the next words of its piece (or the words before "restorer", "repairer"), sharing a thing of their own.
 */
const MEND_WORD = /^(?:restor|repair|mend|tune|tuning|tuner|calibrat|regulat|apprais|refurbish|rebuild)/;
/** Words around a mended thing that aren't the thing ("antique snow globes", "municipal cuckoo clocks"). */
const NOT_A_THING = new Set(
  ("old antique vintage small tiny little big large broken mechanical municipal local hand every all any each other thing things item items piece pieces machine machines stuff work job living trade town city council shop shops " +
    "across through around under over between into onto after before about along behind beside beyond near past since until upon within without toward towards throughout among against " +
    "county counties country coast city cities village villages region europe world").split(" "),
);

const mendedThings = readOnce((x): Map<string, string> => {
  const e = (x.extras ?? {}) as Record<string, unknown>;
  const hobbies = Array.isArray(e.hobbies) ? (e.hobbies as unknown[]) : [];
  const out = new Map<string, string>();
  for (const seg of pieces([x.bio, e.occupation, e.quirk, ...hobbies])) {
    seg.forEach((w, i) => {
      if (!MEND_WORD.test(w)) return;
      const near = /(?:er|ers)$/.test(w) ? [...seg.slice(Math.max(0, i - 3), i), ...seg.slice(i + 1, i + 7)] : seg.slice(i + 1, i + 7);
      for (const v of near) if (v.length >= 4 && !TWIN_STOP.has(v) && !FRAME_WORDS.has(v) && !NOT_A_THING.has(v) && !MEND_WORD.test(v)) out.set(stem(v), v);
    });
  }
  return out;
});
function sameCraft(a: SheetDraft, b: SheetDraft): string | null {
  const theirs = mendedThings(b);
  if (!theirs.size) return null;
  for (const [k, v] of mendedThings(a)) if (theirs.has(k)) return v;
  return null;
}

/** #2671: the counts a concrete detail opens with ("eleven brass gauges"); "one" and "a" are everyone's. */
const COUNT_WORDS = new Set(
  "two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred dozen".split(" "),
);

/** A sheet's counted details: each count, the words of its own that follow it (up to three, stemmed), and as written. */
const countedDetails = readOnce((x) => {
  const out: { count: string; words: string[]; stems: Set<string> }[] = [];
  for (const seg of phraseSegments(x)) {
    for (let i = 0; i < seg.length; i++) {
      const w = seg[i];
      // Not an age or a year (ageOf and yearsIn read those), nor an event "at nineteen" (ageEvents).
      const isCount = COUNT_WORDS.has(w) || (/^\d{1,3}$/.test(w) && Number(w) >= 2);
      if (!isCount || /^years?$|^yr/.test(seg[i + 1] ?? "") || seg[i - 1] === "at" || seg[i - 1] === "age") continue;
      const words = seg.slice(i + 1, i + 4).filter((v) => !TWIN_STOP.has(v) && !FRAME_WORDS.has(v) && !COUNT_WORDS.has(v));
      if (words.length >= 2) out.push({ count: w, words, stems: new Set(words.map(stem)) });
    }
  }
  return out;
});
/**
 * #2671 (the 2026-12-04-0901 run: "I carry eleven brass gauges" and "eleven brass cable gauges"): the same counted thing,
 * the same count and two of the words after it, the odd specific detail a model repeats when it makes one character
 * twice. Named as the first sheet wrote it; null when none.
 */
function sharedCountedDetail(a: SheetDraft, b: SheetDraft): { count: string; phrase: string } | null {
  const theirs = countedDetails(b);
  if (!theirs.length) return null;
  for (const mine of countedDetails(a)) {
    for (const other of theirs) {
      if (other.count !== mine.count) continue;
      const shared = mine.words.filter((w) => other.stems.has(stem(w)));
      if (new Set(shared.map(stem)).size >= 2) return { count: mine.count, phrase: [mine.count, ...shared].join(" ") };
    }
  }
  return null;
}

/**
 * #2725 (the 2026-12-07-0610 run: a patient, literal, sly hold-music composer beside Hollis, a patient, literal,
 * mischievous piano tuner, with near-identical wants, scored "stands out"): the same temperament wanting the same thing.
 * Two identical traits and two wants sharing most of their own words (WANT_TWIN_WORDS or more, WANT_TWIN_SHARE of the
 * two together): a strong tell, worth two. Words only, no model call.
 */
const WANT_TWIN_WORDS = 3;
const WANT_TWIN_SHARE = 0.4;
const wantStems = readOnce((x): Set<string> => new Set(twinWords(spelledOut(x.want ?? "")).filter((w) => w.length >= 3 && !TWIN_STOP.has(w) && !FRAME_WORDS.has(w)).map(stem)));
function sameTemperamentWant(a: SheetDraft, b: SheetDraft): string[] | null {
  const traits = sharedTraits(a, b);
  if (traits.length < 2) return null;
  const [x, y] = [wantStems(a), wantStems(b)];
  const shared = [...x].filter((w) => y.has(w)).length;
  const all = new Set([...x, ...y]).size;
  return shared >= WANT_TWIN_WORDS && all && shared / all >= WANT_TWIN_SHARE ? traits.slice(0, 3) : null;
}

/** #2725: the same odd number ("212"): three digits or more, not a year (yearsIn reads those), in both sheets. */
const oddNumbersIn = readOnce((x): Set<string> =>
  new Set((sheetText(x).match(/\b\d{3,}\b/g) ?? []).filter((n) => !/^(?:1[89]\d\d|20[0-4]\d)$/.test(n) && !/^(?:100|1000|000)$/.test(n))));

export function profileTwinSignals(a: SheetDraft, b: SheetDraft): string[] {
  return twinTells(a, b).tells;
}

function twinTells(a: SheetDraft, b: SheetDraft, tr: Translate = english): { tells: string[]; strong: number } {
  const out: string[] = [];
  const temperament = sameTemperamentWant(a, b);
  if (temperament) out.push(tr("the same traits ({traits}) and a near-identical want", { traits: temperament.join(", ") }));
  const theirNumbers = oddNumbersIn(b);
  const number = [...oddNumbersIn(a)].find((n) => theirNumbers.has(n));
  if (number) out.push(tr("the number {n}", { n: number }));
  const phrase = sharedTraitPhrase(a, b);
  if (phrase) out.push(`"${phrase}"`);
  const opener = voiceOpener(a);
  if (opener && opener === voiceOpener(b)) out.push(tr("a voice that starts \"{word}\"", { word: opener }));
  const theirYears = yearsIn(b);
  const year = [...yearsIn(a)].find((y) => theirYears.has(y));
  if (year) out.push(tr("the year {year}", { year }));
  const age = ageOf(a);
  if (age && age === ageOf(b)) out.push(tr("age {n}", { n: age }));
  const phrase3 = sharedPhrase(a, b);
  if (phrase3) out.push(`"${phrase3.phrase}"`);
  // #2671: a counted detail the shared phrase doesn't already name.
  const detail = sharedCountedDetail(a, b);
  if (detail && !(phrase3 && ` ${phrase3.phrase} `.includes(` ${detail.count} `))) out.push(`"${detail.phrase}"`);
  const craft = sameCraft(a, b);
  if (craft && !(phrase3 && ` ${phrase3.phrase} `.includes(` ${craft} `))) out.push(tr("the same craft ({thing})", { thing: craft }));
  const theirAges = ageEvents(b);
  const event = [...ageEvents(a)].find((e) => theirAges.has(e));
  if (event) out.push(tr("something that happened at {age}", { age: event }));
  if (sameDealbreaker(a, b)) out.push(tr("a near-identical dealbreaker"));
  return { tells: out, strong: (phrase3?.strong === true ? 1 : 0) + (temperament ? 1 : 0) };
}

/**
 * #2603: whether two sheets read like one model's same character twice: profileTwinSignals' tells, each worth one, and a
 * strong shared phrase (sharedPhrase: two wants that open with the same STRONG_WANT_WORDS words or more) worth two; PROFILE_TWIN_SIGNALS points
 * flag it. So the same multi-word trait and the same whole want frame are a twin ("secretly sentimental" and "someone
 * who will sit through a"), where the trait and three words in common are still two.
 */
export function profileTwin(a: SheetDraft, b: SheetDraft, tr: Translate = english): { tells: string[]; points: number; twin: boolean } {
  const { tells, strong } = twinTells(a, b, tr);
  const points = tells.length + strong;
  return { tells, points, twin: points >= PROFILE_TWIN_SIGNALS };
}

const nameParts = (name: string | undefined) => (name ?? "").toLowerCase().replace(/[^a-z\s'-]/g, " ").trim().split(/\s+/).filter(Boolean);
const firstName = (name: string | undefined) => nameParts(name)[0] ?? "";
const surname = (name: string | undefined) => nameParts(name).slice(1).join(" ");

/** Levenshtein distance, for near-identical surnames. */
function editDistance(x: string, y: string): number {
  const row = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= y.length; j++) {
      const keep = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (x[i - 1] === y[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[y.length];
}

/** "Okonkwo-Laine" and "Okonkwo-Lind", "Vasquez-Lind" and "Vasquez-Lund": one part in common, or a letter or two apart. */
export function surnamesClose(a: string | undefined, b: string | undefined): boolean {
  const x = surname(a);
  const y = surname(b);
  if (x.length < 4 || y.length < 4) return false;
  const parts = (s: string) => s.split(/[\s-]+/).filter((p) => p.length >= 4);
  if (parts(x).some((p) => parts(y).includes(p))) return true;
  return Math.min(x.length, y.length) >= 6 && editDistance(x, y) <= 2;
}

type Compared = { id: string; name: string } & SheetDraft;

/* --------------------------------------------- hook twins (#1177) --------------------------------------------- */
/*
 * The 2026-10-31-2052 run: Bevan, who writes postcards to strangers and never signs them, scored 95 with no look-alikes
 * beside Teodor Abalos-Ferreira, "a ferry captain who writes one postcard to a stranger every crossing and has never once
 * signed his name". Different jobs, different bios, one hook: over two whole sheets the shared words are too few for the
 * scores above. So each sentence of who a character is (bio, quirk, details, hobbies, profile answers, tells) is held
 * against each of the other's, with word forms folded ("signed", "signs" → sign), and two sentences that share
 * HOOK_TERMS rare words are one hook. Words only: it works with the embedding pass off, capped or timed out.
 */

/** A firmer stem than `stem`, for one sentence against another: "signed", "signing" and "signs" meet, as "writes" and "writing" do. */
function hookStem(w: string): string {
  let s = stem(w);
  if (s.length > 6 && s.endsWith("ing")) s = s.slice(0, -3);
  else if (s.length > 5 && s.endsWith("ed")) s = s.slice(0, -2);
  if (s.length > 4 && s.endsWith("e")) s = s.slice(0, -1);
  if (/([b-df-hj-np-tv-z])\1$/.test(s) && !/(ss|ll)$/.test(s)) s = s.slice(0, -1);
  return s;
}

/** The sentences a hook is read from: who the character is and what they do, the voice kit's tells too (a habit is often one). */
function hookText(sheet: SheetDraft): string[] {
  const e = sheet.extras ?? {};
  return [
    sheet.bio, e.quirk, e.signature_item, e.hidden_talent, e.pet_peeve, e.guilty_pleasure, ...(e.facts ?? []).map((f) => f.value),
    ...(e.hobbies ?? []), ...(e.prompts ?? []).map((p) => p.answer), ...Object.values(e.tells ?? {}),
  ]
    .filter((s): s is string => typeof s === "string" && Boolean(s.trim()))
    .flatMap((s) => s.split(/[.!?;:()"“”\n]+/))
    .filter((s) => s.trim());
}

/** A sentence's words as hook terms (term → the word as written), dropping everyday ones. */
function hookWords(sentence: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const raw of sentence.toLowerCase().replace(/[-–—/]/g, " ").split(/[^a-z']+/)) {
    const word = raw.replace(/'s$/, "");
    const mapped = sameAs(word) ?? sameAs(stem(word));
    if (!mapped && (word.length < 4 || EVERYDAY_WORDS.has(word) || EVERYDAY_WORDS.has(stem(word)) || !contentWords(word, 4).length)) continue;
    const term = mapped ?? hookStem(word);
    if (!out.has(term)) out.set(term, word);
  }
  return out;
}

/** A sheet's sentences, each as its set of hook terms: what `sharedHook` compares. */
export function hookSentences(sheet: SheetDraft): Set<string>[] {
  return hookText(sheet).map((s) => new Set(hookWords(s).keys())).filter((s) => s.size >= HOOK_TERMS);
}

/** How rare each hook term is among the sheets compared (each sheet's sentences together). */
export const hookWeights = (sheets: Set<string>[][]): ((term: string) => number) => termWeights(sheets.map((s) => new Set(s.flatMap((x) => [...x]))));

/**
 * Two sentences share a hook when they have this many terms in common, each one uncommon on the show (weighted at least
 * HOOK_RARE of the rarest a term can be) and one of them rare (HOOK_RAREST: "postcard", not "write"), and those terms
 * are at least HOOK_COVER of the shorter sentence's weight. Calibrated so no two house characters share one
 * (tests/originality-twins.test.ts).
 */
export const HOOK_TERMS = 3;
const HOOK_RARE = 0.35;
const HOOK_RAREST = 0.6;
const HOOK_COVER = 0.4;

/** Which of a sheet's sentences each hook term is in. */
const sentencesWith = onceMade((sentences: Set<string>[]) => {
  const out = new Map<string, number[]>();

  sentences.forEach((s, i) => {
    for (const t of s) out.set(t, [...(out.get(t) ?? []), i]);
  });

  return out;
});

/** The pairs of sentences with HOOK_TERMS terms in common, in order: found by term, as few of the pairs in two long sheets have one. */
function pairsSharing(mine: Set<string>[], theirs: Set<string>[]): [number, number][] {
  const where = sentencesWith(mine);
  const terms = new Map<number, number>();

  theirs.forEach((s, j) => {
    for (const t of s) for (const i of where.get(t) ?? []) terms.set(i * theirs.length + j, (terms.get(i * theirs.length + j) ?? 0) + 1);
  });

  return [...terms]
    .filter(([, n]) => n >= HOOK_TERMS)
    .sort(([x], [y]) => x - y)
    .map(([k]) => [Math.floor(k / theirs.length), k % theirs.length]);
}

/** The hook two sheets share (the closest pair of sentences, by index into each one's hookSentences), or null. Pure. */
export function sharedHook(mine: Set<string>[], theirs: Set<string>[], weight: (term: string) => number): { score: number; terms: string[]; mine: number; theirs: number } | null {
  // The rarest a term can be, one sheet's alone: termWeights counts a term no sheet has as one sheet's ("" is never a term).
  const rarest = weight("");
  if (!rarest) return null;
  const sum = (ts: Iterable<string>) => [...ts].reduce((n, t) => n + weight(t), 0);
  let best: { score: number; terms: string[]; mine: number; theirs: number } | null = null;

  for (const [i, j] of pairsSharing(mine, theirs)) {
    const terms = [...mine[i]].filter((t) => theirs[j].has(t) && weight(t) >= HOOK_RARE * rarest);
    if (terms.length < HOOK_TERMS || !terms.some((t) => weight(t) >= HOOK_RAREST * rarest)) continue;
    const cover = sum(terms) / Math.min(sum(mine[i]), sum(theirs[j]));
    if (cover >= HOOK_COVER && (!best || cover > best.score)) best = { score: cover, terms, mine: i, theirs: j };
  }
  return best;
}

/**
 * A hook in the words one sheet wrote it: the stretch of its sentence from the first shared word to the last ("writes
 * postcards to strangers, never signs"), or just the shared words when that stretch is long.
 */
function hookAsWritten(sheet: SheetDraft, sentenceIndex: number, terms: string[]): string {
  const sentence = hookText(sheet).filter((s) => hookWords(s).size >= HOOK_TERMS)[sentenceIndex]?.trim() ?? "";
  const words = sentence.split(/\s+/);
  const termOf = (w: string) => [...hookWords(w).keys()][0];
  const at = words.map((w, i) => (terms.includes(termOf(w) ?? "") ? i : -1)).filter((i) => i >= 0);

  if (at.length && at[at.length - 1] - at[0] < 15) return words.slice(at[0], at[at.length - 1] + 1).join(" ").replace(/(?<![,–—-])[,–—-]+$/, "");
  const written = hookWords(sentence);
  return terms.map((t) => written.get(t) ?? t).join(", ");
}

/* ------------------------------------------ recent characters (2.4.3) ------------------------------------------ */
/*
 * The 2026-10-21-0419 run: two agents a few minutes apart made near-namesakes in the same line of work, and the check
 * compared them only as far as its other signals went. Every character made in the last RECENT_HOURS by anyone (public
 * ones: a private character's sheet stays its owner's) is compared too, through an index on created_at, and a close name
 * doing the same job gets a concrete "pick a different job or name" before saving.
 */
export const RECENT_HOURS = 48;
const RECENT_LIMIT = 200;

/** First names a letter or two apart ("Odile" and "Odila"), or the same: close enough to blur on one date. */
function firstNamesClose(a: string | undefined, b: string | undefined): boolean {
  const x = firstName(a);
  const y = firstName(b);
  if (x.length < 3 || y.length < 3) return false;
  if (x === y) return true;
  return Math.min(x.length, y.length) >= 4 && x[0] === y[0] && editDistance(x, y) <= (Math.min(x.length, y.length) >= 6 ? 2 : 1);
}

/** The line of work two sheets share (their occupations, or one's occupation in the other's bio), as words; empty when none. */
export function sharedJob(a: SheetDraft, b: SheetDraft): string[] {
  const ja = workWords(a);
  const jb = workWords(b);
  const ba = bioWords(a);
  const bb = bioWords(b);
  return [...new Set([...[...ja].filter((w) => jb.has(w) || bb.has(w)), ...[...jb].filter((w) => ba.has(w))])];
}

/** A close name (first name or surname) doing the same job: the two would read as one character. Pure. */
export function nameAndJobClose(sheet: SheetDraft, other: Compared): string[] | null {
  if (!(firstNamesClose(sheet.name, other.name) || surnamesClose(sheet.name, other.name))) return null;
  const job = sharedJob(sheet, other);
  return job.length ? job : null;
}

/** A sheet field matchedFields compares, as agents name it. */
export type MatchedField = { field: "name" | "job" | "bio" | "traits" | "want" | "dealbreaker" | "details"; words: string[] };

/**
 * #1712 (the 2026-11-16 runs: "four refusals on a weak name/want overlap"; "say which fields matched"): which fields of two
 * sheets overlap, each with the words they share as this sheet wrote them, and how strong that is: weak (one field), close
 * (two) or strong (three or more). Pure; what a look-alike refusal shows beside its why.
 */
export function matchedFields(sheet: SheetDraft, other: Compared): { matched: MatchedField[]; strength: "weak" | "close" | "strong" } {
  const out: MatchedField[] = [];
  const nameWords = [
    ...(firstNamesClose(sheet.name, other.name) ? [firstName(sheet.name)] : []),
    ...(surnamesClose(sheet.name, other.name) ? [surname(sheet.name)] : []),
  ]
    .filter(Boolean)
    // As the sheet wrote it ("Thaddeus", not "thaddeus").
    .map((w) => (sheet.name ?? "").split(/\s+/).find((x) => x.toLowerCase().replace(/[^a-z]/g, "") === w.replace(/[^a-z]/g, "")) ?? w);
  if (nameWords.length) out.push({ field: "name", words: nameWords });
  const job = sharedJob(sheet, other);
  if (job.length) out.push({ field: "job", words: job });
  const fieldsOf = (d: SheetDraft): Record<Exclude<MatchedField["field"], "name" | "job">, SheetDraft> => ({
    bio: { bio: d.bio },
    traits: { traits: d.traits },
    want: { want: d.want },
    dealbreaker: { dealbreaker: d.dealbreaker },
    details: { extras: d.extras ? { ...d.extras, occupation: undefined } : null },
  });
  const mine = fieldsOf(sheet);
  const theirs = fieldsOf(other);
  for (const field of Object.keys(mine) as (keyof typeof mine)[]) {
    const a = conceptTerms(mine[field]);
    const b = conceptTerms(theirs[field]);
    const shared = [...a].filter((t) => b.has(t) && !t.includes(" "));
    if (shared.length) out.push({ field, words: [...new Set(shared.map((t) => asWritten(t, sheet)))].slice(0, 4) });
  }
  return { matched: out, strength: out.length >= 3 ? "strong" : out.length === 2 ? "close" : "weak" };
}

/** Lines of work to offer instead, a spread of them: one that no recent character shares a word with is suggested. */
export const JOB_IDEAS = [
  "a piano tuner", "a lock restorer", "a beekeeper", "a ferry engineer", "a typeface designer", "a cheese cave keeper", "a bell founder",
  "a hot-air balloon pilot", "a museum night guard", "a puppet repairer", "a seed librarian", "a court stenographer", "a glassblower",
  "a mountain-hut cook", "a canal lock keeper", "a weather balloon launcher", "a subtitle translator", "an organ builder", "a falconer",
  "a crossword setter", "a theatre prop maker", "a tide-table printer", "a skate sharpener", "a perfume tester",
  // #1016: a bigger pool, so agents dealt different jobs rarely meet on the same one.
  "a map engraver", "a violin varnisher", "a kite maker", "a clock-tower winder", "a sign painter", "a rope maker", "a mushroom forager",
  "a stained-glass mender", "a radio-play foley artist", "a lift inspector", "a tea blender", "a fountain pen repairer", "a ski patroller",
  "a cooper", "a botanical illustrator", "a snow-plough driver", "a hat blocker", "a lido lifeguard", "a bookbinder", "a ship-in-a-bottle maker",
  "a vineyard frost watcher", "a model railway builder", "a taxidermy restorer", "an archive mould specialist",
];

/**
 * Loop run 2026-10-31-1329 (three visitors, one complaint): on the live show most of JOB_IDEAS is taken, so everyone was
 * dealt the same few leftovers and saved twins. These make a few hundred more: an odd thing someone looks after, and
 * the kind of work. Only the thing's words are checked against the show's (every second job is "a restorer").
 */
const JOB_THINGS = [
  "carousel horse", "fairground organ", "diving helmet", "weather vane", "neon sign", "jukebox", "snow globe", "shop mannequin",
  "tram bell", "sundial", "barometer", "rocking horse", "marionette", "stage curtain", "abacus", "telescope", "music box",
  "pinball machine", "typewriter", "cuckoo clock", "accordion", "harpsichord", "lantern slide", "zoetrope", "pipe organ",
  "ship figurehead", "lighthouse lamp", "theatre trapdoor", "vending machine", "tapestry", "parade float", "hurdy-gurdy",
  "phonograph", "gas lamp", "funicular", "taxidermy owl", "stained window", "rope bridge", "fountain", "planetarium dome",
];
const JOB_KINDS = ["restorer", "tuner", "mender", "appraiser", "keeper", "carver", "inspector", "cataloguer", "painter", "rebuilder"];
const JOB_COMBOS = JOB_THINGS.flatMap((thing) => JOB_KINDS.map((kind) => ({ job: `${/^[aeiou]/i.test(thing) ? "an" : "a"} ${thing} ${kind}`, thing, kind })));

/** Spare first names, for "pick a different name" (none of them is offered if the show already has it). */
const NAME_IDEAS = ["Wren", "Tamsin", "Ottoline", "Bastien", "Leocadia", "Hollis", "Ysolde", "Casimir", "Peregrine", "Delphine", "Ambrose", "Sabine", "Lucan", "Mireille", "Thaddeus", "Ingrid"];

/** How long one caller keeps the same job suggestions (#1016): long enough for check_only then create, short enough to move on. */
export const JOB_DEAL_MINUTES = 15;

/** A seeded shuffle of `xs` (FNV-1a for the seed, then mulberry32): the same key always deals the same order. Pure. */
function dealt<T>(xs: T[], key: string): T[] {
  let h = 0x811c9dc5;
  for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
  const next = () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Jobs to offer instead: none shares a word with what these others do or say. #1016 (the 2026-10-30-1924 run: two agents
 * on one model got the same "a lock restorer", and the second save was a twin): the order is dealt per caller (`by`, the
 * agent or account; the sheet's name without one) and per JOB_DEAL_MINUTES window, so two agents rarely get the same
 * list, and one agent keeps its list between check_only and create. Pure, given `now`.
 */
export function freshJobs(sheet: SheetDraft, others: SheetDraft[], n = 3, by: string | null = null, now = Date.now(), skip: ReadonlySet<string> = new Set()): string[] {
  const window = Math.floor(now / (JOB_DEAL_MINUTES * 60_000));
  const used = withSynonyms(new Set(others.flatMap((r) => [...workWords(r), ...bioWords(r)])));
  const free = (s: string) => !contentWords(s, 4).some((w) => used.has(w) || used.has(stem(w)));
  const key = `${by ?? ""}|${(sheet.name ?? "x").trim().toLowerCase()}|${window}`;
  // One hand-picked idea while any is free (when few are, everyone would be dealt the same ones), then the combinations,
  // at most one per thing in a deal.
  // #1518: `skip` is the jobs dealt to another agent lately (job_deals), never dealt twice at once.
  const picked = dealt(JOB_IDEAS, key).filter((j) => free(j) && !skip.has(j)).slice(0, Math.min(1, n));
  const things = new Set<string>();
  const kinds = new Set(others.flatMap((r) => [...workWords(r)]).flatMap((w) => JOB_KINDS.filter((k) => k === w || stem(k) === stem(w))));
  for (const c of dealt(JOB_COMBOS, key)) {
    if (picked.length >= n) break;
    // Nor a kind of work their jobs already say ("a carousel horse inspector" beside two lighthouse inspectors).
    if (things.has(c.thing) || !free(c.thing) || kinds.has(c.kind) || skip.has(c.job)) continue;
    things.add(c.thing);
    picked.push(c.job);
  }
  return picked;
}

/**
 * Two names for one job (#1110, the 2026-10-31-1427 run: "a lift inspector" was dealt while two elevator inspectors were on
 * the show). Words of four letters or more, as contentWords keeps them.
 */
const JOB_SYNONYMS: string[][] = [
  ["lift", "elevator"], ["lorry", "truck"], ["chemist", "pharmacist"], ["tram", "streetcar", "trolley"], ["cinema", "movie", "film"],
  ["flat", "apartment"], ["postman", "postal", "mail", "letter"], ["rubbish", "garbage", "trash", "refuse", "bin"], ["taxi", "cabbie"],
  ["shop", "store"], ["pavement", "sidewalk"], ["petrol", "gasoline", "fuel"], ["luggage", "baggage"], ["queue", "line"],
  ["cobbler", "shoemaker", "shoe"], ["tailor", "dressmaker", "seamstress"], ["kite", "glider"], ["lido", "pool", "swimming"],
  ["typeface", "font", "type"], ["subtitle", "caption"], ["skate", "skating", "rink"], ["snow", "plough", "plow"],
];
const SYNONYM_OF = new Map(JOB_SYNONYMS.flatMap((group) => group.map((w) => [w, group] as const)));
function withSynonyms(words: Set<string>): Set<string> {
  const out = new Set(words);
  for (const w of words) for (const s of SYNONYM_OF.get(w) ?? SYNONYM_OF.get(stem(w)) ?? []) out.add(s);
  return out;
}

/**
 * A character's job: its occupation, else the role its bio opens with (#1123: "A perfume tester who can smell a lie…" had
 * no occupation, so "a perfume tester" was dealt again). Up to five words before "who", "with", a comma or the stop.
 */
export function jobOf(sheet: SheetDraft): string {
  const occupation = sheet.extras?.occupation?.trim();
  if (occupation) return occupation;
  const lead = /^(?:i'?m |i am |she'?s |he'?s |they'?re )?(?:an?|the)\s+([a-z][a-z' -]*?)\s*(?:\b(?:who|that|with|and|from|in|at|by|turned)\b|[,.;:(—–-]\s|$)/i.exec((sheet.bio ?? "").trim());
  const words = lead?.[1].trim().split(/\s+/) ?? [];
  return words.length && words.length <= 5 ? words.join(" ") : "";
}

/** Every character's job alone (no bio), to keep suggestions off jobs the show already has (#1016). */
const jobsOnly = (rows: SheetDraft[]): SheetDraft[] => rows.map((r) => ({ extras: { occupation: jobOf(r) } }));

/** #852: jobs no character on the show has yet (by occupation), for a check that found look-alikes but no recent twin. */
export async function unusedJobs(db: Db, sheet: SheetDraft, n = 3, by: string | null = null): Promise<string[]> {
  // #1518: through the look-alike pass too, so each job dealt is one the save's word check would take on this sheet.
  const [{ rows }, pass] = await Promise.all([
    // Each distinct job once (2026-11-29: it read every character's bio). A bio is only read for its job (jobOf) when there's
    // no occupation, so it rides along only then: an occupation with a letter or digit is never blank once trimmed.
    db.query<{ occupation: string | null; bio: string | null }>(
      `select distinct extras->>'occupation' as occupation, case when extras->>'occupation' ~ '[A-Za-z0-9]' then null else bio end as bio from characters c where not ${offShowSql("c")}`,
    ),
    lookalikesWithRecent(db, sheet, null, 3),
  ]);
  return dealJobs(db, sheet, jobsOnly(rows.map((r) => ({ bio: r.bio ?? "", extras: { occupation: r.occupation ?? "" } }))), n, by, pass.fits);
}

/*
 * #1518 (22 votes on the board, nearly every visitor run on 2026-11-13): agents on one model, checking at the same time,
 * were dealt jobs another agent had just been dealt (and saved), and a dealt job was refused as a look-alike on the very
 * next check. So a dealt job is held for its agent for JOB_HOLD_MINUTES (job_deals: nobody else is dealt it meanwhile),
 * and each one is run through the word-based look-alike check on the sheet with that job before it's offered.
 */
export const JOB_HOLD_MINUTES = 30;

/** Who a deal is for: the agent or account, else the sheet's name (an anonymous caller). */
const holderOf = (sheet: SheetDraft, by: string | null): string => by ?? `sheet:${(sheet.name ?? "x").trim().toLowerCase()}`;

/** How long a look-alike check may keep the thread: it holds a sheet against up to 700 others, and again for each job it deals. */
const TURN_MS = 25;

/** `await turn()` between two sheets: once TURN_MS are used up, everything else waiting on the server goes first. */
function takingTurns(): () => Promise<void> {
  let since = performance.now();

  return async () => {
    if (performance.now() - since < TURN_MS) return;
    await new Promise((resume) => setTimeout(resume, 0));
    since = performance.now();
  };
}

/** Whether `job` would do for the sheet it's dealt to. */
type Fits = (job: string) => boolean | Promise<boolean>;

/** Jobs dealt to anyone but `holder` in the last JOB_HOLD_MINUTES. */
async function heldByOthers(db: Db, holder: string): Promise<Set<string>> {
  const { rows } = await db.query<{ job: string }>(
    `select job from job_deals where holder <> $1 and dealt_at > now() - make_interval(mins => $2)`,
    [holder, JOB_HOLD_MINUTES],
  );
  return new Set(rows.map((r) => r.job));
}

/** Holds `jobs` for `holder` (a job free, expired or already theirs); returns the ones it now holds, in order. */
async function holdJobs(db: Db, jobs: string[], holder: string): Promise<string[]> {
  if (!jobs.length) return [];
  await db.query(`delete from job_deals where dealt_at < now() - interval '1 day'`).catch(() => undefined);
  const { rows } = await db.query<{ job: string }>(
    `insert into job_deals (job, holder, dealt_at) select unnest($1::text[]), $2, now()
       on conflict (job) do update set holder = excluded.holder, dealt_at = excluded.dealt_at
       where job_deals.holder = excluded.holder or job_deals.dealt_at <= now() - make_interval(mins => $3)
     returning job`,
    [jobs, holder, JOB_HOLD_MINUTES],
  );
  const held = new Set(rows.map((r) => r.job));
  return jobs.filter((j) => held.has(j));
}

/**
 * Jobs to offer `by` (#1518): freshJobs' deal, minus jobs held for another agent, minus any that `fits` says would still
 * read as a look-alike, then held for `by`. Without the job_deals table (an error), the unheld deal.
 */
export async function dealJobs(db: Db, sheet: SheetDraft, others: SheetDraft[], n = 3, by: string | null = null, fits: Fits = () => true): Promise<string[]> {
  const holder = holderOf(sheet, by);
  const skip = await heldByOthers(db, holder).catch(() => new Set<string>());
  // Checked lazily (each check reads every row): n, and two spare in case another agent holds one meanwhile.
  const deal: string[] = [];
  for (const job of freshJobs(sheet, others, n * 4, by, Date.now(), skip)) {
    if (deal.length >= n + 2) break;
    if (await fits(job)) deal.push(job);
  }
  const held = await holdJobs(db, deal.slice(0, n), holder).catch(() => deal.slice(0, n));
  // Another agent can hold one between our read and our write: the next ones in the deal stand in.
  if (held.length < n && deal.length > n) held.push(...(await holdJobs(db, deal.slice(n, n + 2), holder).catch(() => [])));
  return held.slice(0, n);
}

/** The concrete suggestion: free names (keeping nothing that's close to the twin's) and jobs nobody recent has. */
async function renameSuggestion(db: Db, sheet: SheetDraft, twins: Compared[], recent: Compared[], rows: Compared[], by: string | null, fits: Fits, tr: Translate): Promise<RenameSuggestion> {
  const seed = [...(sheet.name ?? "x")].reduce((n, ch) => n + ch.charCodeAt(0), 0);
  const rotate = <T,>(xs: T[]) => xs.map((_, i) => xs[(seed + i) % xs.length]);
  const surnameOf = surname(sheet.name);
  const keepSurname = surnameOf && !twins.some((t) => surnamesClose(sheet.name, t.name));
  const cap = (s: string) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());
  const candidates = rotate(NAME_IDEAS)
    .filter((n) => !twins.some((t) => firstNamesClose(n, t.name)) && !recent.some((r) => firstNamesClose(n, r.name)))
    .map((n) => (keepSurname ? `${n} ${cap(surnameOf)}` : n));
  const taken = candidates.length
    ? new Set((await db.query<{ name: string }>(`select lower(trim(name)) as name from characters c where lower(trim(name)) = any($1) and not ${offShowSql("c")}`, [candidates.map((n) => n.toLowerCase())])).rows.map((r) => r.name))
    : new Set<string>();
  const names = candidates.filter((n) => !taken.has(n.toLowerCase())).slice(0, 3);
  const jobs = await dealJobs(db, sheet, [...recent, ...twins, ...jobsOnly(rows)], 3, by, fits);

  return { names, jobs, text: renameLine(twins.map((t) => t.name).join(", "), names.join(", "), jobs.join(", "), tr) };
}

/** The suggestion in a sentence. The jobs are the show's own list, in English: another language hears of the names alone. */
function renameLine(who: string, names: string, jobs: string, tr: Translate): string {
  if (tr === english && jobs) {
    const free = names ? `a name like ${names}, or a job like ${jobs}` : `a job like ${jobs}`;

    return `Too close to ${who} (made in the last ${RECENT_HOURS} hours): a close name and the same job. Pick a different job or name before saving: ${free}.`;
  }

  return names
    ? tr("Too close to {who} (made in the last {n} hours): a close name and the same job. Pick a different job or name before saving: a name like {names}.", { who, n: RECENT_HOURS, names })
    : tr("Too close to {who} (made in the last {n} hours): a close name and the same job. Pick a different job or name before saving.", { who, n: RECENT_HOURS });
}

/** Both sheets' hookSentences and the hook terms' weights, for twinWhy's hook signal (#1177). */
export type HookPair = { mine: Set<string>[]; theirs: Set<string>[]; weight: (term: string) => number };

/**
 * Why `sheet` reads like `other`, from every signal, with a score for ordering; or null. Pure, given the term weights.
 * `hooks`: both sheets' sentences and their weights, for a shared hook (#1177); left out, that signal isn't read.
 */
export function twinWhy(sheet: SheetDraft, other: Compared, terms: Set<string>, otherTerms: Set<string>, weight: (term: string) => number, hooks?: HookPair, tr: Translate = english): (Lookalike & { score: number }) | null {
  const { id, name } = other;
  const base = { id, name };
  const concept = conceptSimilarity(terms, otherTerms, weight);
  const words = concept.shared.map((t) => asWritten(t, sheet)).join(", ");
  if (concept.score >= CONCEPT_TWIN_AT && concept.count >= CONCEPT_TWIN_TERMS) {
    return { ...base, kind: "concept", why: tr("{name} reads a lot like this one (both: {words}).", { name, words }), score: 1 + concept.score };
  }
  const alike = lookalikeWhy(sheet, other, name, tr);
  if (alike) return { ...base, kind: "concept", why: alike.why, score: 1 + alike.score };
  const hook = hooks ? sharedHook(hooks.mine, hooks.theirs, hooks.weight) : null;
  if (hook) {
    const yours = hookAsWritten(sheet, hook.mine, hook.terms);
    const theirs = hookAsWritten(other, hook.theirs, hook.terms);
    return { ...base, kind: "concept", why: tr("{name} has the same hook as this one (yours: \"{yours}\"; theirs: \"{theirs}\").", { name, yours, theirs }), score: 0.9 + hook.score / 10 };
  }
  const traits = sharedTraits(sheet, other);
  if (traits.length >= SAME_TEMPERAMENT_TRAITS && concept.count >= SAME_TEMPERAMENT_TERMS) {
    return { ...base, kind: "concept", why: tr("{name} has the same temperament ({traits}) and a similar story (both: {words}).", { name, traits: traits.join(", "), words }), score: 0.8 + concept.score };
  }
  const { tells, points, twin } = profileTwin(sheet, other, tr);
  if (twin) {
    return { ...base, kind: "concept", why: tr("{name} reads like the same character made twice (both: {tells}).", { name, tells: tells.join(", ") }), score: 0.7 + points / 10 };
  }
  const first = firstName(sheet.name);
  const sameFirst = first.length >= 3 && first === firstName(other.name);
  const closeSurname = surnamesClose(sheet.name, other.name);
  if ((sameFirst || closeSurname) && concept.count >= NAMED_TWIN_TERMS) {
    return { ...base, kind: "concept", why: tr("{name} has a name and a story close to this one's (both: {words}).", { name, words }), score: 1 + concept.score };
  }
  if (sameFirst) {
    const why = tr("There's already someone called {first} on the show ({name}). Two on one date blur together: a different first name keeps them apart.", {
      first: first[0].toUpperCase() + first.slice(1),
      name,
    });

    return { ...base, kind: "name", why, score: 0.5 };
  }
  return null;
}

/** `agent`: made over MCP (not the house cast); `made_at`: when it was made (2.6.0, for the recent-twin warning). */
/** `private_dealbreaker` (#2554): theirs, read only as an unnamed tell (profileTwinSignals), never into the terms a note names. */
type Row = { id: string; name: string; bio: string; traits: string[]; want: string; voice: string | null; extras: CharacterExtras | null; recent: boolean; agent: boolean; made_at: string; private_dealbreaker?: string | null };

/** Characters already on the show that read almost the same (or share the name). Excludes `excludeId` (the one being edited). */
export async function findLookalikes(db: Db, sheet: SheetDraft, excludeId: string | null = null, limit = 3): Promise<Lookalike[]> {
  return (await lookalikesWithRecent(db, sheet, excludeId, limit)).found;
}

type Found = Lookalike & { score: number; shared: string[]; row: Row };

async function lookalikesWithRecent(
  db: Db,
  sheet: SheetDraft,
  excludeId: string | null,
  limit: number,
  tr: Translate = english,
): Promise<{ found: Lookalike[]; recent: Compared[]; rows: Compared[]; all: Found[]; fits: Fits }> {
  const recentSql = `created_at > now() - interval '${RECENT_HOURS} hours'`;
  const extra = `created_via = 'mcp' and not is_house as agent, to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as made_at`;
  const [main, fresh] = await Promise.all([
    db.query<Row>(
      // Only characters anyone can see (data plan Tier 2): a twin note names the other character and the terms it
      // shares, so a private character or a deleted account's never takes part.
      `select id, name, bio, traits, want, voice, extras, dealbreaker as private_dealbreaker, ${recentSql} and not is_house and visibility = 'public' as recent, ${extra} from characters
        where ($1::text is null or id <> $1) and visibility = 'public' and owner_id is distinct from $2
        order by is_house desc, created_at desc
        limit 500`,
      [excludeId, DELETED_OWNER],
    ),
    // 2.4.3: every public character made in the last RECENT_HOURS, by anyone (characters_created_idx), whatever the cap above left out.
    db.query<Row>(
      `select id, name, bio, traits, want, voice, extras, dealbreaker as private_dealbreaker, true as recent, ${extra} from characters
        where ${recentSql} and not is_house and visibility = 'public' and owner_id is distinct from $2 and ($1::text is null or id <> $1)
        order by created_at desc
        limit ${RECENT_LIMIT}`,
      [excludeId, DELETED_OWNER],
    ),
  ]);
  const seen = new Set(main.rows.map((r) => r.id));
  const rows = [...main.rows, ...fresh.rows.filter((r) => !seen.has(r.id))];
  const name = sheet.name?.trim().toLowerCase();
  const terms = conceptTerms(sheet);
  // Other characters' private facts and their dealbreaker never take part in the terms: neither is on their card
  // (guess_dealbreaker is a game), and the twin note names shared terms, so it mustn't reveal them. #2554: a dealbreaker
  // nearly the same as this sheet's counts as one unnamed tell (private_dealbreaker, read by profileTwinSignals alone).
  for (const r of rows) r.extras = publicExtras(r.extras);
  const rowTerms = rows.map((r) => conceptTerms(r));
  const weight = termWeights([terms, ...rowTerms]);
  // #1177: one hook in common (a habit, the same few rare words in one sentence each), whatever else differs.
  const hooks = hookSentences(sheet);
  const rowHooks = rows.map((r) => hookSentences(r));
  const hookWeight = hookWeights([hooks, ...rowHooks]);
  const found: Found[] = [];
  const turn = takingTurns();

  for (const [i, r] of rows.entries()) {
    await turn();
    // The concepts the two share (the rarest first), kept for the archetype a recent-twin warning names (2.6.0).
    const shared = () => conceptSimilarity(terms, rowTerms[i], weight).shared;
    if (name && r.name.trim().toLowerCase() === name) {
      found.push({ id: r.id, name: r.name, kind: "concept", why: tr("There's already someone called {name} on the show.", { name: r.name }), score: 3, shared: shared(), row: r });
      continue;
    }
    // 2.4.3: a recent character with a close name doing the same job reads as the same one, whatever else differs.
    const job = r.recent ? nameAndJobClose(sheet, r) : null;
    if (job) {
      const why = tr("{name}, made in the last {n} hours, has a close name and the same job ({words}).", { name: r.name, n: RECENT_HOURS, words: job.slice(0, 2).join(", ") });
      found.push({ id: r.id, name: r.name, kind: "concept", recent: true, name_and_job: true, why, score: 2.5, shared: shared(), row: r });
      continue;
    }
    const twin = twinWhy(sheet, r, terms, rowTerms[i], weight, { mine: hooks, theirs: rowHooks[i], weight: hookWeight }, tr);
    if (twin) found.push({ ...twin, shared: shared(), row: r });
  }
  const sorted = found.sort((x, y) => y.score - x.score);
  // #1518: whether this sheet with `job` as its occupation reads like someone it didn't already (a dealt job that the
  // very next check would refuse). Twins it has whatever the job (a shared hook) don't count against a job.
  const already = new Set(found.filter((f) => f.kind === "concept").map((f) => f.id));
  const fits = async (job: string): Promise<boolean> => {
    const variant: SheetDraft = { ...sheet, extras: { ...(sheet.extras ?? {}), occupation: job } };
    const vTerms = conceptTerms(variant);
    const vHooks = hookSentences(variant);

    for (const [i, r] of rows.entries()) {
      await turn();
      if (already.has(r.id) || (name && r.name.trim().toLowerCase() === name)) continue;
      if (r.recent && nameAndJobClose(variant, r)) return false;
      if (twinWhy(variant, r, vTerms, rowTerms[i], weight, { mine: vHooks, theirs: rowHooks[i], weight: hookWeight })?.kind === "concept") return false;
    }

    return true;
  };
  return {
    fits,
    // Their portrait for the panel's face, only when they have one (the API and MCP shape stays as it was otherwise).
    found: (await withPortraits(db, sorted.slice(0, limit).map(({ score: _s, shared: _t, row: _r, ...l }) => l))).map(({ portrait, ...l }) => (portrait ? { ...l, portrait } : l)),
    recent: rows.filter((r) => r.recent),
    rows,
    all: sorted,
  };
}

/* --------------------------------------- recent agents' twins (2.6.0) --------------------------------------- */
/*
 * The 2026-10-22-0042 run: three visitors on the same model started at once and each made a retired lighthouse inspector
 * within minutes. The look-alike check named at most three (the house cast first), the first of them heard nothing, and
 * the warning came after saving. Agents on one model converge on archetypes, on production too, so create_character
 * names every other agent's character made lately that reads like the sheet, the idea several of them share, and jobs
 * nobody recent has: before saving (check_only) and again at the save.
 */
export const TWIN_WARN_HOURS = 24;
export type RecentTwin = { id: string; name: string; why: string; shared: string[]; made_at: string };

/**
 * Agent-made characters made in the last `hours` that read like `sheet` (concept twins, not just a shared first name),
 * closest first; `archetype` is the concept the most of them share with it, and `sharing` how many do (2.9.0, #655: one is
 * enough, as the sheet makes two: the morning's two lighthouse characters never heard the idea named). `jobs`: lines of work
 * none of them (nor anyone recent, nor any public character's job) has, dealt for `by` (#1016). Public sheets only, as every look-alike check.
 */
export async function recentAgentTwins(
  db: Db,
  sheet: SheetDraft,
  excludeId: string | null = null,
  hours = TWIN_WARN_HOURS,
  by: string | null = null,
): Promise<{ twins: RecentTwin[]; archetype: string | null; sharing: number; jobs: string[] }> {
  const { all, recent, rows, fits } = await lookalikesWithRecent(db, sheet, excludeId, 3);
  const since = Date.now() - hours * 3_600_000;
  const twins = all
    .filter((x) => x.kind === "concept" && x.row.agent && Date.parse(x.row.made_at) >= since)
    // #1498: the shared terms as this sheet wrote them ("meticulous", not the stem "meticulou"), as the twin's why does.
    .map((x) => ({ id: x.id, name: x.name, why: x.why, shared: [...new Set(x.shared.map((t) => asWritten(t, sheet)))], made_at: x.row.made_at }));
  // The idea several share: the shared concept the most twins have in common (a phrase over a single word on a tie).
  const counts = new Map<string, number>();
  for (const t of twins) for (const term of new Set(t.shared)) counts.set(term, (counts.get(term) ?? 0) + 1);
  const best = [...counts].sort((x, y) => y[1] - x[1] || y[0].split(" ").length - x[0].split(" ").length || y[0].length - x[0].length)[0];
  const archetype = best && best[1] >= 1 ? best[0] : null;
  return { twins, archetype, sharing: archetype ? best[1] : 0, jobs: twins.length ? await dealJobs(db, sheet, [...recent, ...all.map((x) => x.row), ...jobsOnly(rows)], 3, by, fits) : [] };
}

const words = (s: string | undefined) => (s ?? "").trim().split(/\s+/).filter(Boolean).length;

/** The voice tips as the web builder words them (its steps by name). */
const TIP_VOICE = msg("Write how they talk (the Voice step). It's the biggest lever for a date that sounds like them.");
const TIP_LINES = msg("Add a couple of lines exactly as they'd say them (Sound like them).");
const TIP_TELLS = msg("Give them a tell or two: what they do when they're nervous, or smitten.");
/**
 * #2666 (the 2026-12-04-0758 run: "the tips still say 'give them a tell' though my voice field describes two tells"): the
 * same tips for an agent, naming the field each one counts (scoreSheet reads only extras.lines and extras.tells), since an
 * agent has no builder steps.
 */
const AGENT_TIPS: Record<string, string> = {
  [TIP_VOICE]: "Write how they talk in voice. It's the biggest lever for a date that sounds like them.",
  [TIP_LINES]: "Add a couple of lines exactly as they'd say them in extras.lines ({hello, dodge, flirt, upset}). Lines quoted in voice don't count here.",
  [TIP_TELLS]: "Give them a tell or two in extras.tells ({nervous, smitten, bored, annoyed}): what they do when they're nervous, or smitten. Tells written in voice don't count here.",
};

/** An originality report as an agent reads it (MCP): its tips name the fields, not the web builder's steps. */
export function originalityForAgents<T extends object>(report: T): T {
  const tips = (report as { tips?: unknown }).tips;
  if (!Array.isArray(tips)) return report;
  return { ...report, tips: tips.map((t) => (typeof t === "string" ? (AGENT_TIPS[t] ?? t) : t)) };
}

/** The score and the nudges, from the clichés and lookalikes already found. Pure. */
export function scoreSheet(sheet: SheetDraft, cliches: Cliche[], similar: Lookalike[], tr: Translate = english): OriginalityReport {
  const e = sheet.extras ?? {};
  const lines = Object.values(e.lines ?? {}).filter(Boolean).length;
  const tells = Object.values(e.tells ?? {}).filter(Boolean).length;
  const details = ["occupation", "hometown", "quirk", "catchphrase", "hidden_talent", "pet_peeve", "guilty_pleasure", "ideal_first_date"].filter(
    (k) => (e as Record<string, unknown>)[k],
  ).length + (e.prompts?.length ?? 0) + (e.hobbies?.length ? 1 : 0) + Math.min(3, e.facts?.length ?? 0);

  let score = 50;
  const tips: string[] = [];
  if (words(sheet.bio) >= 15) score += 10;
  else tips.push(tr("Give the bio one specific detail — a job, a habit, a story they'd tell. Thin bios make generic dates."));
  if (sheet.voice?.trim()) score += 10;
  else tips.push(tr(TIP_VOICE));
  if (lines >= 2) score += 10;
  else tips.push(tr(TIP_LINES));
  if (tells >= 2) score += 5;
  else tips.push(tr(TIP_TELLS));
  if (details >= 3) score += 5;
  else if (details === 0) tips.push(tr("A few details (a job, a quirk, a profile prompt) give their dates something real to talk about."));
  else if (details === 1) tips.push(tr("Two more details (a hometown, a hidden talent, a profile prompt) would give their dates more to talk about."));
  else tips.push(tr("One more detail (a hometown, a hidden talent, a profile prompt) would give their dates more to talk about."));
  score += (e.never_says?.length ? 5 : 0) + (words(sheet.want) >= 6 ? 5 : 0);
  score -= Math.min(30, cliches.length * 10);
  // A character that reads like another costs more than one that only shares a first name.
  if (similar.some((s) => s.kind !== "name")) score -= 20;
  else if (similar.length) score -= 10;
  for (const c of cliches) tips.unshift(c.tip);
  for (const s of similar) tips.unshift(s.kind === "name" ? s.why : tr("{why} What makes yours different?", { why: s.why }));
  const final = Math.max(0, Math.min(100, score));
  const twin = similar.some((s) => s.kind !== "name");
  const verdict = twin || final < ORIGINALITY_FINE_FROM ? "consider changing" : final >= ORIGINALITY_STANDS_OUT_FROM ? "stands out" : "fine to create";
  return {
    score: final,
    cliches,
    similar,
    tips: [...new Set(tips)].slice(0, 5),
    verdict,
    thresholds: { fine_from: ORIGINALITY_FINE_FROM, stands_out_from: ORIGINALITY_STANDS_OUT_FROM },
    verdict_reason: twin ? "look_alike" : "score",
    verdict_note:
      verdict === "consider changing"
        ? twin
          ? `It reads a lot like a character already on the show: change the job in its bio (or extras.occupation) or its story first. A look-alike decides this, not the score: fine_from (${ORIGINALITY_FINE_FROM}) is where a sheet with no look-alike reads as fine, and a look-alike makes it "consider changing" at any score${final >= ORIGINALITY_FINE_FROM ? `, ${final} included` : ""}. You can still create it.`
          : `Under ${ORIGINALITY_FINE_FROM}: the tips say what's missing. Nothing stops you creating it as it is.`
        : verdict === "stands out"
          ? `${ORIGINALITY_STANDS_OUT_FROM} or more: specific and its own. Go ahead.`
          : `${ORIGINALITY_FINE_FROM} to ${ORIGINALITY_STANDS_OUT_FROM - 1}: fine to create; the tips would make its dates more its own. Creating is allowed at any score.`,
  };
}

/**
 * The whole check, with lookalikes from the database (2.4.3: and a suggestion when a name and job are too close to a
 * recent one's). `also`: more look-alikes to weigh after the word-based ones, each character once: the twins by meaning
 * that server callers pass in (lib/originality-concept.ts originalityWithConcepts). This file stays free of server-only
 * imports because the builder imports it in the browser (findCliches).
 */
export async function originality(
  db: Db,
  sheet: SheetDraft,
  excludeId: string | null = null,
  also: Lookalike[] | Promise<Lookalike[]> = [],
  by: string | null = null,
  tr: Translate = english,
): Promise<OriginalityReport> {
  const [words, more] = await Promise.all([lookalikesWithRecent(db, sheet, excludeId, 3, tr), Promise.resolve(also).catch(() => [])]);
  const { recent, rows } = words;
  const found = [...words.found, ...more.filter((c) => !words.found.some((f) => f.id === c.id))].slice(0, 3);
  const report = scoreSheet(sheet, findCliches(sheet, tr), found, tr);
  const close = found.filter((f) => f.name_and_job).flatMap((f) => rows.filter((r) => r.id === f.id));
  if (!close.length) return report;
  const suggestion = await renameSuggestion(db, sheet, close, recent, rows, by, words.fits, tr);
  return { ...report, suggestion, tips: [suggestion.text, ...report.tips.filter((t) => t !== suggestion.text)].slice(0, 5) };
}

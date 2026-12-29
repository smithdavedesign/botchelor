/**
 * Deterministic "does this sound like two real people?" checks for a date's conversation. No model call, so
 * they're free on every generated date: the per-line checks drive the turn critic (lib/conversation.ts sends a
 * flagged line back once with a note), and the per-date metrics feed the eval (lib/eval.ts) and the
 * date_quality log. Each check is aimed at a specific tell from the date-quality audit (docs/date-quality.md):
 *
 *  - profile_reading: saying something about the other they could only know from the other's profile
 *    ("A lighthouse keeper with eleven podcast listeners?") — on a blind date you know what you can see and
 *    what they've told you, nothing else. Includes labelling them with their trait words ("your deadpan").
 *  - self_labels: announcing your own trait words ("I'm so deadpan") instead of showing them.
 *  - self_quotes: reciting your own private notes — your dealbreaker, agenda or soul — out loud
 *    ("If you interrupt this conversation before the twist…").
 *  - misgendered: referring to the other with words that contradict their pronouns ("tough guy").
 *  - abrupt_flips: one side's interest swinging by half the scale between its consecutive lines.
 *  - repeated_openers: a speaker starting lines the same way ("Honestly, …").
 *  - repeated_actions: a stage direction the date has already used ("adjusts reading glasses" again, or the
 *    other character copying "brushes dumpling dust off knee"). They show in the chat, so a loop is visible.
 *  - name_tics: saying the other's name in line after line ("Oh, Orin…", "…, Orin!"); people rarely do.
 *  - stalled_beats: a beat asked for line after line and never delivered ("go on then, sing the first line", #2624).
 *  - near_names: a name that's a near miss of someone's on the date or in its memory ("Ottoline" for Ottilie, #2624).
 *  - question_rate / responsiveness: real first dates are mostly questions and follow-ups, not quip
 *    ping-pong; a reply should pick up something the other actually said.
 *  - distinctness: two different people use different words.
 *  - grounding: a character's own life (bio, want, soul, voice) shows through in what it says.
 *
 * They're heuristics (a word list can't read irony): good for comparing versions over many dates and for a
 * cheap second draft, not for judging a single line on its own. The rubric judge (lib/judge.ts) covers the rest.
 */
import type { Character } from "./character";
import type { Turn } from "./conversation";
import { escapeRegExp } from "./text";
import { shortName } from "./names";
import { editDistance } from "./mcp/edit-distance";

const STOPWORDS = new Set(
  (
    "a an the and or but if so of to in on at by for with from into over under about as is are was were be been being am " +
    "i im i'm me my mine you your you're youre yours we us our they them their it its it's this that these those there here " +
    "what when where who whom why how which do does did done doing have has had having can could would should will just " +
    "not no yes yeah okay ok oh well really very too also then than still even only some any all more most much many " +
    "like know think want get got go going gonna make made say said tell told let lets let's see look feel thing things " +
    "one two way time right sure maybe actually honestly kind sort little bit lot pretty quite something anything nothing " +
    "every everyone someone anyone tonight today night date first again ever never always now back out up down off"
  ).split(/\s+/),
);

/** Lowercased word tokens (letters, digits, inner apostrophes). */
export function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .split(/[^a-z0-9']+/)
    .map((w) => w.replace(/^'+|'+$/g, ""))
    .filter(Boolean);
}

/** Meaningful words: not stopwords, at least `min` letters. */
/**
 * Everyday words that say nothing about who someone is: on a show of a few dozen characters, rarity alone can't tell
 * "while" or "asking" from "ledger". They never count toward an originality twin (lib/originality.ts), a match's
 * reason (lib/dating.ts) or a one-word memory cue (lib/memory.ts).
 */
export const EVERYDAY_WORDS: ReadonlySet<string> = new Set(
  (
    "about above across actually after again against ahead almost alone along already also although always among another answer anyone " +
    "anything anyway anywhere around asking aside away back badly because become becomes been before begin behind being believe below " +
    "beside best better between beyond both bring brings call calls came cannot care careful carry case cause certain change check checks " +
    "checking clear close come comes coming could couldn't course does doesn't doing done don't down during each early easy either else " +
    "enough even ever every everyone everything exactly fact fair fall feel feels felt find fine first follow follows found from full gets " +
    "getting give gives given goes going gone good great half hand hands happen hard have having head hear heard help here high hold home " +
    "hope hour hours idea into isn't itself just keep keeps kind knew know knows last late later least leave less let's life light like " +
    "likes line lines little live long look looks lose lost made make makes making many maybe mean means might mind minute minutes more " +
    "most move much must myself near need needs never next nice night nobody none nothing notice notices often once only open other others " +
    "over part people perhaps person place plan plans planning play point quite rather read ready real really reason right room runs said " +
    "same save saying says seem seems seen sense should show shows side since small some someone something sometimes soon sort start starts " +
    "still stop stops sure take takes talk talks tell tells than that their them then there these they thing things think this those " +
    "though thought through time times told took toward tried tries true turn turns under until upon used very wait walk walks want wants " +
    "watch watching week well went were what when where whether which while whole will with without won't word words work works would " +
    "wouldn't year years yes yet your yours"
  ).split(" "),
);

export function contentWords(text: string, min = 4): string[] {
  return tokens(text).filter((w) => w.length >= min && !STOPWORDS.has(w));
}

/** Filler the engine's word match can land on ("thing"): not something a character warms to. */
const FILLER = new Set(["day", "days", "ask", "asks", "way", "time", "thing", "things", "stuff", "something", "anything", "everything", "someone", "anyone", "people", "person", "really", "always", "never"]);
/**
 * Whether a date's matched cue (a SideOutcome's want_met or dealbreaker_hit, the engine's word match) says something on its
 * own, so it's worth a memory (lib/memory.ts), a debrief's `liked` (lib/game.ts) or a quote in a text home.
 * Run 4: "warms to “ask”, keeps clashing over “day”": a one-word cue needs some substance. Run 5: "warms to “check”": nor an
 * everyday word. #2724: a debrief's `liked` was the bare word "sit".
 */
export const tellingCue = (cue: string): boolean => {
  const words = contentWords(cue, 3).filter((w) => !FILLER.has(w) && !EVERYDAY_WORDS.has(w));
  return words.length >= 2 || words.some((w) => w.length >= 5);
};

const ngrams = (ws: string[], n: number): Set<string> => {
  const out = new Set<string>();
  for (let i = 0; i + n <= ws.length; i++) out.add(ws.slice(i, i + n).join(" "));
  return out;
};

const MASCULINE = /\b(he|him|his|himself|guy|dude|bro|sir|mister|gentleman|fella)\b/i;
const FEMININE = /\b(she|her|hers|herself|lady|ma'am|gal|woman)\b/i;

const soulText = (c: Character): string =>
  c.soul && !c.soul.local_only
    ? [c.soul.values, c.soul.insecurities, c.soul.humor, c.soul.boundaries, c.soul.romantic, c.soul.communication].join(" ")
    : "";

/** Everything a character's sheet says about it, as one text (for grounding and for what the other can't know). */
function sheetText(c: Character): string {
  return [c.bio, c.persona.want, c.persona.traits.join(" "), c.look.appearance ?? "", soulText(c), c.voice ?? ""].join(" ");
}

const traitPattern = (traits: readonly string[]) =>
  traits.map((x) => x.toLowerCase().replace(/[^a-z' -]/g, "").trim()).filter(Boolean).join("|");

export type QualityContext = {
  /** Each side's pronouns ("she/her", "he/him", "they/them"); the misgendering check runs only when known. */
  pronouns?: [string | null | undefined, string | null | undefined];
  /** Text both characters can see or were told (the venue, the setting): words from it are never "leaks". */
  shared?: string;
  /** Extra private text per side beyond the sheet — this date's secret agenda and the owner's note. */
  secrets?: [string[], string[]];
  /** Engine v8: the side whose dealbreaker the other does on this date (lib/date-turn.ts), so both of them talk about it. */
  crossed?: "a" | "b" | null;
};

export type LineIssues = {
  profile_reading: boolean;
  self_label: boolean;
  self_quote: boolean;
  misgendered: boolean;
  repeated_opener: string | null;
  /** The earlier stage direction this line's action repeats, if any. */
  repeated_action: string | null;
  name_tic: boolean;
  /**
   * The image this line keeps circling, if it's just re-riding a motif the date has already leaned on (a word
   * seen in two-plus earlier lines) while saying nothing of its own and asking nothing — the "everyone riffs
   * on the rain/tempo and no one says anything real" failure. Null when the line adds something or asks.
   */
  motif_fixation: string | null;
  /** A phrase from the speaker's own "never says" list that this line uses, if any. */
  never_said: string | null;
  /** The line repeats one of the speaker's own sample lines, or its own line from an earlier date (a 4-word run). */
  sample_echo: boolean;
  /** A 4+ consecutive content-word run shared with one of this speaker's own recent lines (Cass×Dex loop). */
  near_duplicate: string | null;
  /** A 3-token phrase this speaker has already used in 2+ earlier lines this date — the "Knock, knock" tic. */
  catchphrase: string | null;
  /** A 4+ consecutive content-word run shared with the OTHER speaker's immediately previous line — mirroring. */
  mirrored_other: string | null;
  /** A distinctive word/phrase this character has leaned on across its recent aired dates (self.overused) — a voice tic. */
  stale_catchphrase: string | null;
  /**
   * The line calls its own speaker by name, the way you'd call the person you're talking to ("The wattage is forty,
   * Ottoline…" from Ottoline, 2.7.0, #645): nearly always the other side's line written on this side's turn. The vocative as
   * written, or null.
   */
  self_address: string | null;
  /**
   * The line talks ABOUT the person it's spoken to, in the third person ("does he fix the glass", #2555): the words as
   * written (their he/she, or their name and a third-person verb), or null. See aboutThem.
   */
  about_them: string | null;
  /**
   * #2624 (the 2026-12-04-0314 run: 4 of 12 lines on "go on then, sing the first line", never sung): the word of a beat
   * this line and the two before it keep asking for, or putting off, without it happening (in a line's action or a sung
   * ♪). See stalledBeat. Null when the beat lands or the talk moves on.
   */
  stalled_beat: string | null;
  /** #2624 ("Ottoline" for the friend Ottilie): a name in this line that's a near miss of a known one, and that one. See nearName. */
  near_name: { said: string; meant: string } | null;
};

/**
 * Words that ask for a beat or put it off: "go on", "I'm waiting", "you first", "give me a second". Not a bare question
 * mark: three questions about one topic is a conversation, not a stall.
 */
const ASK_OR_DEFER =
  /\b(?:go on|come on|go ahead|let'?s hear|(?:i'?m |still )?waiting|you first|after you|your turn|you promised|you owe me|any (?:time|minute|second) now|whenever you'?re ready|not yet|not until|only if|hold on|give me a (?:sec|second|minute|moment)|first (?:line|verse|note|bar)|do it|are you going to|getting there|warming up)\b/i;

/** A word's rough stem, so "sing", "sings" and "singing" are one beat. */
const stem = (w: string): string => {
  const s = w.replace(/(?:ing|ed|es|s)$/, "");
  return s.length >= 3 ? s : w;
};

/**
 * #2624: the beat this line stalls on, if any. This line and the two before it all ask for something or put it off
 * (ASK_OR_DEFER), at least two of them name the same distinctive word ("sing"), and no line's action does it (nor a ♪
 * line). The word, or null. Exported for tests.
 */
export function stalledBeat(before: readonly Turn[], line: Turn, names: readonly string[] = []): string | null {
  if (before.length < 2) return null;
  const window = [...before.slice(-2), line];
  if (!window.every((t) => ASK_OR_DEFER.test(t.dialogue ?? ""))) return null;
  const skip = new Set(names.flatMap((n) => tokens(n)));
  const said = new Map<string, string>(); // stem → the word as first said
  const beatWords = (t: Turn) =>
    new Set(
      contentWords(t.dialogue ?? "", 4)
        .filter((w) => !EVERYDAY_WORDS.has(w) && !skip.has(w))
        .map((w) => {
          const k = stem(w);
          if (!said.has(k)) said.set(k, w);
          return k;
        }),
    );
  const sets = window.map(beatWords);
  const counts = new Map<string, number>();
  for (const set of sets) for (const w of set) counts.set(w, (counts.get(w) ?? 0) + 1);
  const delivered = (w: string) => window.some((t) => (t.dialogue ?? "").includes("♪") || tokens(t.action ?? "").some((a) => stem(a) === w));
  // The beat this line itself names first, then any the window shares.
  const hit = [...sets[2], ...sets[0], ...sets[1]].find((w) => (counts.get(w) ?? 0) >= 2 && !delivered(w));
  return hit ? (said.get(hit) ?? hit) : null;
}

const CAPITALISED = /\b\p{Lu}\p{Ll}{4,}\b/gu;
/**
 * A capitalised word inside a sentence (after a word or a comma, not after a full stop, a quote or the start): a name, not
 * a sentence's first word ("Loves old maps." isn't a name called Loves).
 */
const MID_SENTENCE_NAME = /(?<=[\p{L}\p{N},;)]\s+)\p{Lu}\p{Ll}{4,}\b/gu;
/** The names a text uses: its capitalised words inside sentences, and every word of `names` (the characters' own). */
const namesOf = (text: string, names: readonly string[] = []): string[] => [...(text.match(MID_SENTENCE_NAME) ?? []), ...names.flatMap((n) => n.match(CAPITALISED) ?? [])];
const knownNamesCache = new WeakMap<object, Set<string>>();
/** The names a character's sheet and memory carry (its friends, its pets, its exes), and its own: the names it knows. */
function namesIn(c: Character): Set<string> {
  const hit = knownNamesCache.get(c);
  if (hit) return hit;
  let text = "";
  try {
    text = JSON.stringify(c);
  } catch {
    text = `${c.name} ${c.bio}`;
  }
  const out = new Set(namesOf(text, [c.name]));
  knownNamesCache.set(c, out);
  return out;
}

/**
 * #2624: a capitalised word in `text` that isn't a name anyone here knows but is a near miss of one that is (edit distance
 * 1 or 2, the same first two letters, neither a prefix of the other): "Ottoline" when the friend is Ottilie. `known`: the
 * names in play (both sheets and memories, what's been said, the venue). Exported for tests.
 */
export function nearName(text: string, known: ReadonlySet<string>): { said: string; meant: string } | null {
  const lowerKnown = [...known].filter((k) => k.length >= 5);
  for (const said of new Set(text.match(CAPITALISED) ?? [])) {
    if (known.has(said)) continue;
    const low = said.toLowerCase();
    if (STOPWORDS.has(low) || EVERYDAY_WORDS.has(low)) continue;
    const meant = lowerKnown.find((k) => {
      const kl = k.toLowerCase();
      if (kl === low || kl.slice(0, 2) !== low.slice(0, 2) || kl.startsWith(low) || low.startsWith(kl)) return false;
      return editDistance(low, kl) <= 2;
    });
    if (meant) return { said, meant };
  }
  return null;
}

/** A name's first word, without trailing punctuation ("Ottoline Brack" → "Ottoline"). */
const firstNameOf = (name: string) => (name.trim().split(/\s+/)[0] ?? "").replace(/[^\p{L}\p{N}'’-]+$/u, "");

/**
 * A line by `self` that addresses `self` by first name as a vocative (2.7.0, #645): ", Ottoline" closing a clause, or, past
 * the speaker's first line (a first line may introduce itself: "Ottoline, lighthouse keeper."), "Ottoline," opening a
 * sentence. Null when the two share a first name (then their name is the other's too) or nothing matches.
 */
export function selfAddress(text: string, self: string, other: string, opts: { firstLine?: boolean } = {}): string | null {
  const mine = firstNameOf(self);
  if (mine.length < 2 || mine.toLowerCase() === firstNameOf(other).toLowerCase()) return null;
  const n = escapeRegExp(mine);
  const closing = new RegExp(`[,—–]\\s*${n}(?=\\s*(?:[.!?…,;:—–]|$))`, "iu");
  const opening = new RegExp(`(?:^|[.!?…]\\s+)${n}\\s*[,!—–]`, "iu");
  const m = closing.exec(text) ?? (opts.firstLine ? null : opening.exec(text));
  return m ? m[0].replace(/^[\s.!?…]+/, "").trim() : null;
}

/**
 * Words that put someone else at the table of a sentence (#2555): kin, friends, strangers, pets. With one of them on the line
 * (or the line before), a "he"/"she" is likely about that someone, so the about_them check stays quiet.
 */
const SOMEONE_ELSE =
  /\b(?:mum|mom|mother|dad|father|parents?|brother|sister|sibling|son|daughter|uncle|aunt|auntie|cousin|nephew|niece|nan|gran|granny|grandma|grandmother|grandad|grandpa|grandfather|friend|mate|pal|boss|neighbou?r|husband|wife|ex|boyfriend|girlfriend|colleague|coworker|roommate|flatmate|housemate|landlord|landlady|teacher|waiter|waitress|bartender|barman|barmaid|man|woman|guy|girl|boy|kid|child|baby|bloke|lad|lass|lady|gentleman|fella|someone|somebody|everyone|everybody|nobody|anyone|anybody|whoever|people|person|stranger|customer|client|dog|cat|parrot|bird|horse|pet|puppy|kitten|host|producer|chef|cook|driver|captain|doctor|nurse|vicar|priest|king|queen|keeper|owner)s?\b/i;
/** Words that open a sentence without naming anyone: a capital there isn't a third person's name. */
const SENTENCE_OPENERS = new Set(
  ("does did do is was has had can could will would should shall may might must isn't wasn't doesn't didn't hasn't can't won't wouldn't " +
    "so and but or then well oh ah okay ok yes yeah no now look listen wait what who why how when where which honestly really " +
    "you your i the a an that this these those there here it if because maybe still just").split(" "),
);
/** The capitalised words a text uses for people other than these two: a name mid-sentence, or one opening a sentence. */
function otherNamesIn(text: string, exclude: readonly string[]): boolean {
  const skip = new Set(exclude.map((x) => x.toLowerCase()));
  for (const sentence of text.split(/(?<=[.!?…])\s+/)) {
    const words = sentence.split(/\s+/).filter(Boolean);
    for (let i = 0; i < words.length; i++) {
      const raw = words[i].replace(/^[^\p{L}]+/u, "");
      const word = raw.replace(/(?:['’]s)?[^\p{L}]*$/u, "");
      if (!/^\p{Lu}\p{Ll}/u.test(word)) continue;
      const lower = word.toLowerCase();
      if (skip.has(lower) || /^i(?:['’]|$)/i.test(raw)) continue;
      // A sentence's first word is a name only when it isn't an everyday opener and runs straight on ("Gerald fixes…").
      if (i === 0 && (SENTENCE_OPENERS.has(lower) || /,$/.test(raw))) continue;
      return true;
    }
  }
  return false;
}
/** Third-person verbs (and auxiliaries) that, right after a name, say something ABOUT that person rather than TO them. */
const ABOUT_VERB =
  "(?:is|was|has|had|does|did|isn't|wasn't|hasn't|doesn't|didn't|can't|won't|will|would|could|should|seems|looks|thinks|says|said|told|likes|loves|wants|knows|(?!(?:yes|this|thus|plus|thanks|lets|perhaps|always|sometimes|[a-z]*(?:ss|us))\\b)[a-z]{2,}(?:es|s)|[a-z]{3,}ed)";

/**
 * A line that talks ABOUT the person it's spoken TO, in the third person, as if they weren't at the table (#2555, the
 * 2026-12-03-1858 run: Nell to Thaddeus, "does he fix the glass"). Two shapes: the partner's own he/him or she (never
 * "they", "her" or "his": too often someone else's), or their first name followed by a third-person verb ("Thaddeus
 * fixes…"). Conservative on purpose: only the dialogue, never the action; quoted words don't count; and a pronoun line is
 * left alone when it or the line before it names anyone else (a name, "my brother", "the waiter"). The words as written, or null.
 */
export function aboutThem(
  text: string,
  them: { name: string; pronouns?: string | null },
  self: string,
  before: readonly string[] = [],
): string | null {
  const spoken = text.replace(/"[^"]*"|“[^”]*”|‘[^’]*’|\*[^*]*\*|\([^)]*\)/g, " ");
  const theirs = firstNameOf(them.name);
  const mine = firstNameOf(self);
  if (theirs.length >= 2 && theirs.toLowerCase() !== mine.toLowerCase()) {
    const named = new RegExp(`(?<![,—–]\\s*)\\b${escapeRegExp(theirs)}\\s+(?:(?:always|never|really|just|clearly|obviously|probably|still|also|actually|here)\\s+)?${ABOUT_VERB}\\b`, "u").exec(spoken);
    if (named) return named[0];
  }
  const pron = (them.pronouns ?? "").trim().toLowerCase();
  const words = pron.startsWith("he") ? ["he", "him"] : pron.startsWith("she") ? ["she"] : [];
  if (!words.length) return null;
  const m = new RegExp(`\\b(?:${words.join("|")})(?:['’](?:s|d|ll|ve))?\\b`, "i").exec(spoken);
  if (!m) return null;
  const others = [spoken, ...before.slice(-2)];
  const names = [them.name, self, ...them.name.split(/\s+/), ...self.split(/\s+/)];
  if (others.some((t) => SOMEONE_ELSE.test(t) || otherNamesIn(t, names))) return null;
  return m[0];
}

/** Gendered words for a person: what a line must not call a they/them partner (#2691). */
const GENDERED_NOUN =
  "(?:woman|women|man|men|lady|ladies|gentleman|gentlemen|guy|girl|boy|gal|fella|dude|bloke|lad|lass|sir|ma'am|madam|mister|bro)";
/** Up to two describing words before the noun ("tough", "very tall"), never a word that starts a phrase about someone else. */
const DESCRIBING = "(?:(?!(?:with|about|to|for|from|at|by|of|in|on|like|than|and|or|but|that|who|which|the|a|an|my|his|her|their|our|some|this)\\b)[\\p{L}'’-]+\\s+){0,2}?";
/** "you're a woman who…", "you look like a man with…", "you're such a lady": a gendered noun said of the partner. */
const CALLED_A = new RegExp(
  `\\byou(?:['’]re|\\s+are|\\s+were|\\s+look(?:ed)?\\s+like|\\s+seem(?:ed)?\\s+like|\\s+sound(?:ed)?\\s+like)\\s+(?:(?:such|quite|really|so|just|still|clearly|obviously|a|an|the|one)\\s+){0,2}${DESCRIBING}${GENDERED_NOUN}\\b`,
  "iu",
);
/** "you — a woman with a clipboard", "And you, a man of…": a gendered noun set beside "you". */
const YOU_APPOSITIVE = new RegExp(
  `(?:\\byou\\s*[—–]|(?:^|[.!?…]\\s+|\\b(?:and|but)\\s+)you\\s*,)\\s*(?:a|an)\\s+${DESCRIBING}${GENDERED_NOUN}\\b`,
  "iu",
);
/**
 * "Alright, tough guy," / "Thanks, sir." / "Listen, lady": a gendered noun as the name a line calls its listener. Not "man" or
 * "boy", which open as exclamations too ("Man, this rain").
 */
const VOCATIVE = new RegExp(
  `(?:^|[,—–!?.…]\\s*)(?:(?:my|young|old|dear|tough|big|little|wise|clever|lucky|nice|fancy|smart)\\s+)?(?:young\\s+man|lady|gentleman|guy|girl|gal|fella|dude|bloke|lad|lass|sir|ma'am|madam|mister|bro)(?=\\s*(?:[,!?.…;:—–]|$))`,
  "iu",
);
/** The partner's pronoun in a line spoken to them: only these, never "her"/"his" (too often someone else's, as in aboutThem). */
const GENDERED_PRONOUN = /\b(?:he|him|himself|she|herself)(?:['’](?:s|d|ll|ve))?\b/i;

/**
 * A line that genders a they/them partner (#2691, the 2026-12-04-1154 run: a show-written date called Wilhelmina Corr, they/them,
 * "a woman with a clipboard"). The she and he checks above flag any word of the other gender; "they" can't be read that way,
 * so this reads only words aimed at the partner: a gendered noun said to them ("you're a woman who…", "you, a man with…",
 * "Alright, tough guy,") and their he/she, which in a line spoken to them is about them unless the line or the two before it
 * name someone else (aboutThem's rule: a name, "my brother", "the waiter"). Quoted words and the action don't count.
 * The words as written, or null.
 */
export function misgendersThey(text: string, self: string, them: string, before: readonly string[] = []): string | null {
  const spoken = text.replace(/"[^"]*"|“[^”]*”|‘[^’]*’|\*[^*]*\*|\([^)]*\)/g, " ");
  const noun = CALLED_A.exec(spoken) ?? YOU_APPOSITIVE.exec(spoken) ?? VOCATIVE.exec(spoken);
  if (noun) return noun[0].replace(/^[\s,—–!?.…]+/, "").trim();
  const m = GENDERED_PRONOUN.exec(spoken);
  if (!m) return null;
  const names = [them, self, ...them.split(/\s+/), ...self.split(/\s+/)];
  if ([spoken, ...before.slice(-2)].some((t) => SOMEONE_ELSE.test(t) || otherNamesIn(t, names))) return null;
  return m[0];
}

/** The words that gender someone in a private thought (#2723). "her"/"his" count here: a thought is about the partner. */
const THOUGHT_MASCULINE = /\b(?:he|him|his|himself)\b/i;
const THOUGHT_FEMININE = /\b(?:she|her|hers|herself)\b/i;
/** A sentence's first word, kept as a name only when it's the subject of a plain verb ("Arthur would…", "Arthur's…"). */
const OPENING_WORD = /(^|[.!?…]\s+)(?!\p{L}+(?:['’]s\b|\s+(?:is|was|has|had|does|did|would|will|could|should|says|said|told)\b))\p{L}+/gu;

/**
 * #2777 (the 2026-12-08-1923 run: "He noticed the scarf. Nobody notices the scarf, and he's quick…" about a they/them
 * partner got through, because "nobody" read as someone else): what a thought's he or she can't be about. Nobody in
 * particular ("nobody", "everyone", "people"), and someone of the other gender ("my sister" leaves a "he" the partner's).
 */
const NOBODY_IN_PARTICULAR = /\b(?:everyone|everybody|nobody|anyone|anybody|whoever|people)\b/gi;
const ONLY_FEMININE = /\b(?:mum|mom|mother|sister|daughter|aunt|auntie|niece|nan|gran|granny|grandma|grandmother|wife|girlfriend|waitress|landlady|barmaid|woman|girl|lass|lady|queen)s?\b/gi;
const ONLY_MASCULINE = /\b(?:dad|father|brother|son|uncle|nephew|grandad|grandpa|grandfather|husband|boyfriend|barman|man|guy|boy|bloke|lad|gentleman|fella|king)s?\b/gi;

/**
 * A private thought (lib/inner-life.ts) that genders the partner against their pronouns (#2723, the 2026-12-07-0610 run:
 * "he hasn't asked me anything" about Gus, they/them). `before` is the scene it's thought in (this line and the two before):
 * when the thought or the scene mentions anyone else (a name, "my brother"), the pronoun may be theirs, so it's left alone.
 * The word as written, or null.
 */
export function thoughtMisgenders(thought: string, self: string, them: { name: string; pronouns?: string | null }, before: readonly string[] = []): string | null {
  const pron = (them.pronouns ?? "").trim().toLowerCase();
  if (!/^(?:she|he|they|xe|ze|zie|ey|fae)\b/.test(pron)) return null;
  const spoken = (t: string) => t.replace(/"[^"]*"|“[^”]*”/g, " ");
  const said = spoken(thought);
  const m = (/\bhe\b/.test(pron) ? null : THOUGHT_MASCULINE.exec(said)) ?? (/\bshe\b/.test(pron) ? null : THOUGHT_FEMININE.exec(said));
  if (!m) return null;
  // The two of them, and a pronoun that opens a sentence ("She's nervous."), aren't anyone else's name.
  const names = [...them.name.split(/\s+/), ...self.split(/\s+/), "he", "him", "his", "she", "her", "hers", "they", "their"];
  // otherNamesIn reads most capitals that open a sentence as a name ("Lovely voice, but he…"), which would miss nearly every thought.
  // #2777: nobody in particular, and someone of the other gender, don't count as someone the word could be about.
  const otherGender = THOUGHT_MASCULINE.test(m[0]) ? ONLY_FEMININE : ONLY_MASCULINE;
  const someoneElse = (t: string) => t.replace(NOBODY_IN_PARTICULAR, "one").replace(otherGender, "one");
  if ([said, ...before.map(spoken)].map(someoneElse).some((t) => SOMEONE_ELSE.test(t) || otherNamesIn(t.replace(OPENING_WORD, "$1so"), names))) return null;
  return m[0];
}

/** A romantic ask to meet again: out of place on a date that closes as friends (2.8.0). */
const ASKS_FOR_A_DATE = /\b(?:second date|another date|a real date|date (?:you |me )?again|go out again|go out with me|when can i see you|kiss (?:you|me))\b/i;
/** Any plan to meet again: out of place on a date that ends badly (2.8.0). */
const ASKS_TO_MEET = /\b(?:see (?:you|each other) again|do (?:this|it) again|next time we|let's meet again|same time next)\b/i;
/** A line that closes the door: out of place on a date heading for a second date (2.8.0). */
const CLOSES_THE_DOOR = /\b(?:just (?:be )?friends|let's be friends|(?:only|just) as friends|not (?:a|the) match|(?:isn't|is not) working|never see (?:you|each other) again|this was a mistake)\b/i;

/**
 * A last-act line that pulls against where the date is heading (2.8.0, the 2026-10-22-0400 run: "Thaddeus's closing line
 * asked for a second date while the ending said friends"): asking for another date on a friends or disaster date, any plan
 * to meet again on a disaster, or closing the door on a second date. The words that clash, or null. A word list, so it's
 * kept to plain asks: the show's model gets one more try when it plays a side (lib/own-date.ts showTurn).
 */
export function endingContradiction(text: string, ending: "second_date" | "friends" | "disaster"): string | null {
  const m = ending === "second_date" ? CLOSES_THE_DOOR.exec(text) : ASKS_FOR_A_DATE.exec(text) ?? (ending === "disaster" ? ASKS_TO_MEET.exec(text) : null);
  return m ? m[0] : null;
}

/** The never-say phrase a line uses, matched on whole words (case-insensitive), or null. */
export function neverSaid(text: string, never: readonly string[] | undefined): string | null {
  const said = ` ${tokens(text).join(" ")} `;
  for (const phrase of never ?? []) {
    const words = tokens(phrase).join(" ");
    if (words && said.includes(` ${words} `)) return phrase;
  }
  return null;
}

/** A stage direction's meaningful words ("pulls the blanket tighter" → pulls, blanket, tighter). */
const actionWords = (action: string) => contentWords(action, 3);

/**
 * The tells in ONE line, given the conversation before it. Used by the turn critic (to send a line back once
 * with a note) and, summed over a date, by transcriptQuality.
 */
export function lineIssues(
  before: Turn[],
  line: Turn,
  characters: [Character, Character],
  ctx: QualityContext = {},
): LineIssues {
  const s = line.side === "a" ? 0 : 1;
  const o = s === 0 ? 1 : 0;
  const self = characters[s];
  const other = characters[o];
  const text = line.dialogue;
  const lineTokens = tokens(text);
  // What was done at the table is for both of them to name: neither a leak nor a private note read out.
  const crossed = ctx.crossed ? characters[ctx.crossed === "a" ? 0 : 1].dealbreaker : "";
  const shared = new Set(contentWords(`${ctx.shared ?? ""} ${crossed}`, 3));

  // What the other has said so far is fair game; their profile is not.
  const theirLines = before.filter((t) => t.side !== line.side);
  const saidByOther = new Set(theirLines.flatMap((t) => tokens(t.dialogue)));
  const saidGrams = ngrams(theirLines.flatMap((t) => tokens(t.dialogue)), 4);
  const ownSheet = new Set(contentWords(sheetText(self), 3));
  const visible = new Set([...contentWords(other.look.appearance ?? "", 3), ...tokens(other.name)]);
  const secretWords = new Set(
    contentWords(`${other.bio} ${other.persona.want}`, 5).filter((w) => !ownSheet.has(w) && !visible.has(w) && !shared.has(w)),
  );
  const secretGrams = ngrams(tokens(`${other.bio} ${other.persona.want}`), 4);
  const leakedWord = contentWords(text, 5).some((w) => secretWords.has(w) && !saidByOther.has(w));
  const leakedGram = [...ngrams(lineTokens, 4)].some((g) => secretGrams.has(g) && !saidGrams.has(g));
  const theirTraits = traitPattern(other.persona.traits);
  const labelled =
    theirTraits.length > 0 &&
    new RegExp(`\\b(you're|you are|youre|your)\\s+(?:so\\s+|very\\s+|such\\s+an?\\s+|whole\\s+)?(${theirTraits})\\b`, "i").test(text) &&
    !other.persona.traits.some((x) => saidByOther.has(x.toLowerCase()));

  const ownTraits = traitPattern(self.persona.traits);
  const selfLabel =
    ownTraits.length > 0 &&
    new RegExp(`\\b(i'm|i am|im)\\s+(?:so\\s+|very\\s+|pretty\\s+|really\\s+|just\\s+|an?\\s+)?(${ownTraits})\\b`, "i").test(text);

  // Reciting your own private notes: a 3-word run from your dealbreaker, soul, agenda or the owner's note.
  const myPrivate = [ctx.crossed === line.side ? "" : self.dealbreaker, soulText(self), ...(ctx.secrets?.[s] ?? [])].filter(Boolean);
  const privateGrams = new Set(myPrivate.flatMap((p) => [...ngrams(contentWords(p, 3), 2)]));
  const selfQuote = [...ngrams(contentWords(text, 3), 2)].some((g) => privateGrams.has(g));

  const pron = (ctx.pronouns?.[o] ?? other.pronouns ?? "").toLowerCase();
  // #2691: a they/them partner gets the narrower check (only words aimed at them), and not at a shared table, where a line
  // can be said to the other couple.
  const neutral = /^(?:they|xe|ze|zie|ey|fae)\b/.test(pron) && !self.table;
  const misgendered =
    (pron.startsWith("she") && MASCULINE.test(text)) ||
    (pron.startsWith("he") && FEMININE.test(text)) ||
    (neutral && misgendersThey(text, self.name, other.name, before.slice(-2).map((t) => t.dialogue)) !== null);

  const mine = before.filter((t) => t.side === line.side);
  const opener = lineTokens.slice(0, 2).join(" ");
  const usedBefore = mine.map((t) => tokens(t.dialogue).slice(0, 2).join(" "));
  const repeated = opener && lineTokens.length > 2 && usedBefore.includes(opener) ? opener : null;

  // A stage direction repeats when it shares a two-word run with any earlier one, either side's ("adjusts
  // shirt cuff" → "adjusts shirt collar"). One-word actions ("smiles") are too common to count.
  const act = actionWords(line.action);
  const actGrams = ngrams(act, 2);
  const repeatedAction = actGrams.size
    ? before.find((t) => [...ngrams(actionWords(t.action), 2)].some((g) => actGrams.has(g)))?.action ?? null
    : null;

  // The other's first name in this line AND in this speaker's previous line.
  const theirName = tokens(other.name)[0] ?? "";
  const says = (t: string) => theirName.length > 1 && tokens(t).includes(theirName);
  const lastMine = mine.at(-1);
  const nameTic = says(text) && lastMine !== undefined && says(lastMine.dialogue);

  // Motif fixation: the line keeps riding an image the date has already circled (a content word seen in two-plus
  // earlier lines, either speaker) while engaging with nothing — it brings none of the speaker's own life, asks
  // no question, and doesn't pick up anything the line before it actually said. That last guard is the point:
  // normal topic continuity (you answer with a word they just used) is fine; drifting onto a pretty image and
  // saying nothing real is the "everyone riffs on the rain/tempo" loop to break. Can't fire before the third line.
  const motifCounts = new Map<string, number>();
  for (const t of before) for (const w of new Set(contentWords(t.dialogue, 5))) motifCounts.set(w, (motifCounts.get(w) ?? 0) + 1);
  const overused = contentWords(text, 5).find((w) => (motifCounts.get(w) ?? 0) >= 2) ?? null;
  const groundsSelf = contentWords(text, 5).some((w) => ownSheet.has(w));
  const prevLine = before.at(-1);
  const prevWords = prevLine && prevLine.side !== line.side ? new Set(contentWords(prevLine.dialogue, 4)) : new Set<string>();
  const picksUpPrev = contentWords(text, 4).some((w) => prevWords.has(w));
  const motifFixation = overused && !groundsSelf && !picksUpPrev && !text.includes("?") ? overused : null;

  // The voice kit (lib/extras.ts): a sample line is a register to match, not a script to read out. The same goes
  // for its own lines from earlier dates (lib/memory.ts memorable_lines): remembered, not re-performed word for word.
  const sampleGrams = new Set(
    [...Object.values(self.extras?.lines ?? {}), ...(self.memory?.memorable_lines ?? [])].flatMap((l) => [...ngrams(tokens(l ?? ""), 4)]),
  );
  const sampleEcho = sampleGrams.size > 0 && [...ngrams(lineTokens, 4)].some((g) => sampleGrams.has(g));

  // Near-duplicate: a 4+ consecutive content-word run shared with any of the same speaker's own last 6 lines
  // this date (Cass×Dex, 2026-10-18: "Knock, knock. Gerald's been growing. Any quiet night ideas…" appeared
  // nearly verbatim across lines). Openers *and* mid-line. First match wins; the critic names it.
  const myLineContent = contentWords(text, 3);
  const myGrams = [...ngrams(myLineContent, 4)];
  let nearDuplicate: string | null = null;
  if (myGrams.length) {
    for (const earlier of mine.slice(-6)) {
      const earlierGrams = ngrams(contentWords(earlier.dialogue, 3), 4);
      const hit = myGrams.find((g) => earlierGrams.has(g));
      if (hit) { nearDuplicate = hit; break; }
    }
  }

  // Catchphrase: a 2-distinctive-word phrase this speaker has already said in 2+ earlier lines this date.
  // Covers Dex's "Knock on wood" / "Knock, knock" tic (10+ of 16 lines on later Cass×Dex dates). First and
  // second uses are free; the third is flagged. "Distinctive" filters stopwords AND everyday words ("line",
  // "friendly"), so natural chatter doesn't flag; characterful tics like "knock gerald's" or "quiet hike" do.
  let catchphrase: string | null = null;
  const distinctiveWords = (text: string) => contentWords(text, 4).filter((w) => !EVERYDAY_WORDS.has(w));
  const myDistinctive = distinctiveWords(line.dialogue);
  if (myDistinctive.length >= 2) {
    const earlierDistinctive = mine.map((t) => ngrams(distinctiveWords(t.dialogue), 2));
    for (const g of ngrams(myDistinctive, 2)) {
      const hits = earlierDistinctive.reduce((n, s) => n + (s.has(g) ? 1 : 0), 0);
      if (hits >= 2) { catchphrase = g; break; }
    }
  }

  // Mirrored other: a 4+ consecutive content-word run shared with the OTHER speaker's immediately previous
  // line (Cass×Dex: Cass "Pots or people? People every time. Your hands…" / Dex "Pots or people? People, if
  // it's a craft. Your hands…"). Only flags the single previous line, so sincere callbacks stay fine.
  let mirroredOther: string | null = null;
  const prevOther = before.at(-1);
  if (prevOther && prevOther.side !== line.side) {
    const prevGrams = ngrams(contentWords(prevOther.dialogue, 3), 4);
    const hit = myGrams.find((g) => prevGrams.has(g));
    if (hit) mirroredOther = hit;
  }

  // Stale catchphrase: a distinctive word or 2-word phrase this character has leaned on across its recent aired dates
  // (lib/memory.ts leanedOnWords, on self.overused) — the across-date version of the within-date catchphrase check.
  // Flags the first line that reaches for one, so "captain"/"dare" don't recur on every date (Chud × Sable, 2026-10-18).
  let staleCatchphrase: string | null = null;
  if (self.overused?.length) {
    const stale = new Set(self.overused.map((w) => w.toLowerCase()));
    const mineDistinct = distinctiveWords(line.dialogue);
    const terms = [...mineDistinct, ...[...ngrams(mineDistinct, 2)]];
    staleCatchphrase = terms.find((t) => stale.has(t)) ?? null;
  }

  return {
    profile_reading: leakedWord || leakedGram || labelled,
    self_address: selfAddress(text, self.name, other.name, { firstLine: mine.length === 0 }),
    // Not at a shared table (a double date): there a line can be said to the other couple, about the one beside you.
    about_them: self.table ? null : aboutThem(text, { name: other.name, pronouns: ctx.pronouns?.[o] ?? other.pronouns }, self.name, before.slice(-2).map((t) => t.dialogue)),
    self_label: selfLabel,
    self_quote: selfQuote,
    misgendered,
    repeated_opener: repeated,
    repeated_action: repeatedAction,
    name_tic: nameTic,
    motif_fixation: motifFixation,
    never_said: neverSaid(text, self.extras?.never_says),
    sample_echo: sampleEcho,
    near_duplicate: nearDuplicate,
    catchphrase,
    mirrored_other: mirroredOther,
    stale_catchphrase: staleCatchphrase,
    stalled_beat: stalledBeat(before, line, [self.name, other.name]),
    near_name: nearName(text, new Set([...namesIn(self), ...namesIn(other), ...namesOf(`${ctx.shared ?? ""} ${before.map((t) => t.dialogue).join(" ")}`)])),
  };
}

export type QualityMetrics = {
  turns: number;
  avg_words: number;
  /** Standard deviation of words per line: near 0 means every line is the same length (quip ping-pong). */
  length_spread: number;
  question_rate: number;
  responsiveness: number;
  profile_reading: number;
  self_labels: number;
  self_quotes: number;
  misgendered: number;
  abrupt_flips: number;
  repeated_openers: number;
  repeated_actions: number;
  name_tics: number;
  /** Lines that used a phrase the speaker would never say, or read out one of its own sample lines. */
  voice_breaks: number;
  /** Lines that near-duplicated the same speaker's own earlier line this date. */
  near_duplicates: number;
  /** Lines that re-used a catchphrase the speaker already said 2+ times earlier this date. */
  catchphrases: number;
  /** Lines that mirrored the other speaker's immediately previous line (4+ shared content-word run). */
  mirrored: number;
  /** Lines that reached for a word/phrase this character has leaned on across its recent aired dates. */
  stale_catchphrases: number;
  /** Lines that called their own speaker by name (2.7.0, #645): the other side's line on the wrong turn. Not in the index. */
  self_addresses: number;
  /** #2624: lines that asked for (or put off) a beat that's been asked for twice already and never happened. */
  stalled_beats: number;
  /** #2624: lines that used a near miss of a known name ("Ottoline" for Ottilie). Not in the index. */
  near_names: number;
  distinctness: number;
  grounding: [number, number];
  /** 0..100: one headline number combining the above (higher is more genuine). */
  index: number;
};

/** Scores one conversation. Pure: same transcript and characters, same numbers. */
/**
 * #2487 (the 2026-12-02-0251 run: "Nell mentioned Oriel", "the Lior date mentioned Odile"): first names from elsewhere on
 * the show said on a date whose two characters they aren't. `roster`: the names the show's model is likeliest to borrow
 * (the house cast, the guide's example character). The distinct names found; numbers and names are logged, never a line.
 */
export function strayNames(transcript: readonly Pick<Turn, "dialogue">[], onDate: readonly string[], roster: readonly string[]): string[] {
  const first = (n: string) => shortName(n);
  const own = new Set(onDate.map((n) => first(n).toLowerCase()));
  const candidates = [...new Set(roster.map(first).filter((n) => n.length > 2 && !own.has(n.toLowerCase())))];
  const said = transcript.map((t) => t.dialogue ?? "").join(" ");
  return candidates.filter((n) => new RegExp(`\\b${escapeRegExp(n)}\\b`).test(said));
}

/**
 * #2476 (three loop runs: "the show model sometimes swaps who said what"): a line that hands the other character a detail
 * only the speaker's own sheet has, said to them ("your lighthouse key", "you're the one with the tuning fork"), reads as
 * the speaker's line in the wrong mouth. Pure and loose: a word of five letters or more from the speaker's sheet that the
 * other's never uses, within a few words after "your" or "you". The words found, never a line (lib/jobs.ts counts them).
 */
export function swappedOwnDetails(transcript: readonly Pick<Turn, "side" | "dialogue">[], characters: readonly [Character, Character]): string[] {
  const words = characters.map((c) => new Set(contentWords(sheetText(c), 5).filter((w) => !EVERYDAY_WORDS.has(w))));
  const found = new Set<string>();
  for (const t of transcript) {
    const s = t.side === "a" ? 0 : 1;
    const mine = words[s];
    const theirs = words[1 - s];
    const said = (t.dialogue ?? "").toLowerCase().replace(/[\u2018\u2019]/g, "'");
    const toks = said.match(/[a-z'-]+/g) ?? [];
    toks.forEach((w, i) => {
      if (!/^(?:you|your|you're|yours)$/.test(w)) return;
      for (const v of contentWords(toks.slice(i + 1, i + 5).join(" "), 5)) if (mine.has(v) && !theirs.has(v)) found.add(v);
    });
  }
  return [...found];
}

export function transcriptQuality(transcript: Turn[], characters: [Character, Character], ctx: QualityContext = {}): QualityMetrics {
  const n = transcript.length;
  const wordsPerLine = transcript.map((t) => tokens(t.dialogue).length);
  const avg = n ? wordsPerLine.reduce((x, y) => x + y, 0) / n : 0;
  const spread = n ? Math.sqrt(wordsPerLine.reduce((x, w) => x + (w - avg) ** 2, 0) / n) : 0;

  let profileReading = 0, selfLabels = 0, selfQuotes = 0, misgendered = 0, abrupt = 0, repeated = 0, repeatedActions = 0, nameTics = 0, voiceBreaks = 0;
  let nearDuplicates = 0, catchphrases = 0, mirrored = 0, staleCatchphrases = 0, selfAddresses = 0, stalledBeats = 0, nearNames = 0;
  let responsive = 0, replies = 0;
  const lastInterest: [number | null, number | null] = [null, null];
  const sideWords: [Set<string>, Set<string>] = [new Set(), new Set()];
  const grounded: [number, number] = [0, 0];
  const linesBy: [number, number] = [0, 0];
  const ownWords = characters.map((c) => new Set(contentWords(sheetText(c), 5)));

  transcript.forEach((t, i) => {
    const s = t.side === "a" ? 0 : 1;
    const issues = lineIssues(transcript.slice(0, i), t, characters, ctx);
    if (issues.profile_reading) profileReading++;
    if (issues.self_label) selfLabels++;
    if (issues.self_quote) selfQuotes++;
    if (issues.misgendered) misgendered++;
    if (issues.repeated_opener) repeated++;
    if (issues.repeated_action) repeatedActions++;
    if (issues.name_tic) nameTics++;
    if (issues.never_said || issues.sample_echo) voiceBreaks++;
    if (issues.near_duplicate) nearDuplicates++;
    if (issues.catchphrase) catchphrases++;
    if (issues.mirrored_other) mirrored++;
    if (issues.stale_catchphrase) staleCatchphrases++;
    if (issues.self_address) selfAddresses++;
    if (issues.stalled_beat) stalledBeats++;
    if (issues.near_name) nearNames++;

    const content = new Set(contentWords(t.dialogue));
    linesBy[s]++;
    content.forEach((w) => sideWords[s].add(w));
    const prev = lastInterest[s];
    if (prev !== null && Math.abs(t.interest - prev) >= 0.5) abrupt++;
    lastInterest[s] = t.interest;

    const previous = transcript[i - 1];
    if (previous && previous.side !== t.side) {
      replies++;
      const theirs = new Set(contentWords(previous.dialogue));
      if ([...content].some((w) => theirs.has(w)) || /\?\s*$/.test(previous.dialogue.trim())) responsive++;
    }
    if (contentWords(t.dialogue, 5).some((w) => ownWords[s].has(w))) grounded[s]++;
  });

  const union = new Set([...sideWords[0], ...sideWords[1]]);
  const both = [...sideWords[0]].filter((w) => sideWords[1].has(w)).length;
  const distinctness = union.size ? 1 - both / union.size : 0;
  const questionRate = n ? transcript.filter((t) => t.dialogue.includes("?")).length / n : 0;
  const responsiveness = replies ? responsive / replies : 0;
  const grounding: [number, number] = [linesBy[0] ? grounded[0] / linesBy[0] : 0, linesBy[1] ? grounded[1] / linesBy[1] : 0];

  // The headline: each component on 0..1 (1 = genuine), averaged.
  const parts = n
    ? [
        1 - Math.min(1, (profileReading / n) * 3),
        1 - Math.min(1, ((selfLabels + selfQuotes) / n) * 3),
        misgendered ? 0 : 1,
        1 - Math.min(1, abrupt / 2),
        1 - Math.min(1, ((repeated + repeatedActions + nameTics) / n) * 3),
        // The new David 2026-10-18 checks (Cass×Dex): a tic that fills a date tanks the score harder than one slip.
        // #2624: a beat asked for line after line and never delivered is the same loop in new words.
        1 - Math.min(1, ((nearDuplicates + catchphrases + mirrored + stalledBeats) / n) * 2),
        Math.min(1, questionRate / 0.35),
        responsiveness,
        distinctness,
        (grounding[0] + grounding[1]) / 2,
        Math.min(1, spread / 6),
      ]
    : [0];
  const index = Math.round((parts.reduce((x, y) => x + y, 0) / parts.length) * 100);

  const r2 = (x: number) => Math.round(x * 100) / 100;
  return {
    turns: n,
    avg_words: r2(avg),
    length_spread: r2(spread),
    question_rate: r2(questionRate),
    responsiveness: r2(responsiveness),
    profile_reading: profileReading,
    self_labels: selfLabels,
    self_quotes: selfQuotes,
    misgendered,
    abrupt_flips: abrupt,
    repeated_openers: repeated,
    repeated_actions: repeatedActions,
    name_tics: nameTics,
    voice_breaks: voiceBreaks,
    near_duplicates: nearDuplicates,
    catchphrases,
    mirrored,
    stale_catchphrases: staleCatchphrases,
    self_addresses: selfAddresses,
    stalled_beats: stalledBeats,
    near_names: nearNames,
    distinctness: r2(distinctness),
    grounding: [r2(grounding[0]), r2(grounding[1])],
    index,
  };
}

/* ------------------------------------------ the model's self-talk (#406) ------------------------------------------ */

/**
 * A draft that corrects itself in the open: "A comedy open mic on a Thursday night... wait, no days or times allowed on
 * plans; instead: …" (#406). The model's aside is not narration, and it leaked onto an episode page.
 */
/** Never narration, wherever they appear. */
const SELF_TALK_ANYWHERE = [
  /\binstead\s*:/i,
  /\blet me (?:rephrase|redo|try (?:that )?again|fix that|correct that)\b/i,
  /\bno (?:days?|times?|weekdays?|dates?|names?)(?: or [a-z]+)? (?:are |is )?allowed\b/i,
];
/**
 * Asides that are also ordinary speech ("Wait, you like jazz?"), so they count only in a narrator-only field (the
 * setting, the goals, the twist), never in scenes or confessionals, which carry the characters' voices.
 */
// #2816 (the 2026-12-09-0247 run: "out-wait" in a recap was refused as self-talk): a hyphen is a break only with a space
// before it ("paused - wait"); joined, it's one word.
const SELF_TALK_NARRATOR = [/(?:\.\.\.|…|[;,.—–]|\s-)\s*(?:wait|hmm+|oops|scratch that)\b[,.!:]?/i, /\bactually,?\s+no\b/i];

/** The first self-talk marker in `text` (where it starts, and the words it matched), or null. */
function firstSelfTalk(text: string, narrator: boolean): { index: number; length: number } | null {
  let first: { index: number; length: number } | null = null;
  for (const re of narrator ? [...SELF_TALK_ANYWHERE, ...SELF_TALK_NARRATOR] : SELF_TALK_ANYWHERE) {
    const m = re.exec(text);
    if (m && (!first || m.index < first.index)) first = { index: m.index, length: m[0].length };
  }
  return first;
}

/** The first self-talk marker's position in `text`, or -1. `narrator`: also the asides that could be speech. */
export function selfTalkAt(text: string, narrator = false): number {
  return firstSelfTalk(text, narrator)?.index ?? -1;
}

/**
 * #2816: the words around the first self-talk marker, quoted back in a refusal so the writer sees what tripped it (the
 * writer's own text, from a few words before the marker to a few after), or null.
 */
export function selfTalkQuote(text: string, narrator = false): string | null {
  const hit = firstSelfTalk(text, narrator);
  if (!hit) return null;
  // A few words either side, cut at a word, not inside one (the text's own start and end stay whole).
  const from = Math.max(0, hit.index - 30);
  const to = hit.index + hit.length + 30;
  const before = from > 0 ? text.slice(from, hit.index).replace(/^\S*\s/, "") : text.slice(0, hit.index);
  const after = to < text.length ? text.slice(hit.index + hit.length, to).replace(/\s\S*$/, "") : text.slice(hit.index + hit.length);
  const start = hit.index - before.length;
  const end = hit.index + hit.length + after.length;
  return `${start > 0 ? "…" : ""}${text.slice(start, end).trim()}${end < text.length ? "…" : ""}`.replace(/\s+/g, " ");
}

export const hasSelfTalk = (text: string, narrator = false): boolean => selfTalkAt(text, narrator) >= 0;

/**
 * The text with the aside taken out: what came after the last "instead:" when there is one (the model's correction),
 * else everything before the first marker. Falls back to the text as it was if nothing sensible would be left.
 */
export function stripSelfTalk(text: string, narrator = false): string {
  if (!hasSelfTalk(text, narrator)) return text;
  const instead = text.match(/\binstead\s*:\s*([\s\S]+)$/i);
  let out = instead ? instead[1] : text.slice(0, selfTalkAt(text, narrator));
  out = out.replace(/[\s.…;,—–-]+$/, "").trim();
  if (out.length < 12 || hasSelfTalk(out, narrator)) return text;
  out = out[0].toUpperCase() + out.slice(1);
  return /[.!?"”]$/.test(out) ? out : `${out}.`;
}

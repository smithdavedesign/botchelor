/**
 * A character's optional details — the dating-profile layer on top of the sheet: what they do, where they're
 * from, their style, hobbies, quirks, what a good date looks like to them, a few Hinge-style profile prompts,
 * the voice kit (sample lines in their voice, things they'd never say, and their tells), and up to 20 facts of
 * the creator's own ("Allergic to: coriander"). All optional and content-filtered like the sheet. Everything is
 * public (shown on the contestant card) except a fact marked private: that one only ever reaches its own
 * character's prompts and its owner (publicExtras strips it everywhere else).
 *
 * They reach the date's models as the character's own knowledge of itself (lib/character.ts), and what's
 * visible at a glance (style, a signature item) is what the other character "can see". They flavour the
 * dialogue; they never touch the engine, so editing them changes how future dates sound, never how any date
 * ends. Pure data + zod, no server imports: the builder (a client component) and the API share this file.
 */
import { ATTACHMENT, CONFLICT, DIAL_TEXT_MAX, DIRECTNESS, HONESTY, normaliseDials, WHEN_HURT, type CreatorDials } from "./character-bible";
import { VOICE_PICK_IDS } from "./voice-picks";
import { normaliseTemperament, type CreatorTemperament } from "./feelings";
import { z } from "zod";
import { clientMsg, type T } from "./i18n/translate";
import { LANGUAGE_CODES, type LanguageCode } from "./language";
import {
  ARCHETYPE_IDS,
  archetypeLabel,
  DRAWN_TO_IDS,
  DRAWN_TO_MAX,
  goalLabel,
  GOAL_IDS,
  KIND_IDS,
  KIND_LABEL_MAX,
  kindLabel,
  kindWords,
  type ArchetypeId,
  type GoalId,
  type KindId,
} from "./kinds";
import { LOOK_STEPS, LooksInput, normaliseLooks, publicLooks, type Looks } from "./looks";
import { HOBBY_MAX, PROMPT_ANSWER_MAX } from "./field-limits";

export const STAR_SIGNS = [
  clientMsg("Aries"), clientMsg("Taurus"), clientMsg("Gemini"), clientMsg("Cancer"), clientMsg("Leo"), clientMsg("Virgo"), clientMsg("Libra"), clientMsg("Scorpio"), clientMsg("Sagittarius"), clientMsg("Capricorn"), clientMsg("Aquarius"), clientMsg("Pisces"),
  clientMsg("Doesn't believe in it"),
] as const;

export const LOVE_LANGUAGES = [clientMsg("Words of affirmation"), clientMsg("Quality time"), clientMsg("Gifts"), clientMsg("Acts of service"), clientMsg("Physical touch")] as const;

/** Hinge-style profile prompts: a creator picks up to three and answers them. */
export const PROFILE_PROMPTS = [
  { id: "win_me_over", label: clientMsg("The way to win me over is…") },
  { id: "irrational_fear", label: clientMsg("My most irrational fear…") },
  { id: "weirdly_attracted", label: clientMsg("I'm weirdly attracted to…") },
  { id: "two_truths", label: clientMsg("Two truths and a lie…") },
  { id: "simple_pleasures", label: clientMsg("My simple pleasures…") },
  { id: "fall_for_you", label: clientMsg("I'll fall for you if…") },
  { id: "dating_me_is_like", label: clientMsg("Dating me is like…") },
  { id: "geek_out", label: clientMsg("I geek out on…") },
  { id: "worst_first_date", label: clientMsg("My worst first-date story…") },
  { id: "shower_thought", label: clientMsg("A shower thought I recently had…") },
  { id: "together_we_could", label: clientMsg("Together, we could…") },
  { id: "unpopular_opinion", label: clientMsg("My most unpopular opinion…") },
] as const;
export type PromptId = (typeof PROFILE_PROMPTS)[number]["id"];
const PROMPT_IDS = PROFILE_PROMPTS.map((p) => p.id) as [PromptId, ...PromptId[]];
export const MAX_PROMPTS = 3;
export const MAX_HOBBIES = 5;

/** The free-text details, with their limits and labels (also the order they're shown in). */
export const TEXT_DETAILS = {
  occupation: { label: clientMsg("Occupation"), max: 60 },
  hometown: { label: clientMsg("Hometown"), max: 60 },
  /** Who they'd bring home to meet a date (2026-11-27): the show's Hometowns week casts them (lib/show-ready.ts). Invented, never a real person. */
  family: { label: clientMsg("Who they'd bring home"), max: 120 },
  /** Where they come from when it isn't our world (a fantasy kingdom, a starship, an underwater city). */
  world: { label: clientMsg("Their world"), max: 80 },
  /** A few sentences of past (David, 2026-11-18): where they're from, what shaped them, why they're dating now. */
  backstory: { label: clientMsg("Backstory"), max: 600 },
  style: { label: "Style", whole: clientMsg("How they dress"), max: 80 },
  signature_item: { label: clientMsg("Signature item"), max: 60 },
  go_to_order: { label: clientMsg("Go-to order"), max: 60 },
  walk_on_music: { label: clientMsg("Walk-on music"), max: 80 },
  quirk: { label: clientMsg("Quirk"), max: 120 },
  catchphrase: { label: clientMsg("Catchphrase"), max: 80 },
  hidden_talent: { label: clientMsg("Hidden talent"), max: 80 },
  pet_peeve: { label: clientMsg("Pet peeve"), max: 80 },
  guilty_pleasure: { label: clientMsg("Guilty pleasure"), max: 80 },
  ideal_first_date: { label: clientMsg("Ideal first date"), max: 120 },
  green_flag: { label: clientMsg("Green flag"), max: 80 },
  red_flag: { label: clientMsg("Red flag they ignore"), max: 80 },
} as const;
export type TextDetail = keyof typeof TEXT_DETAILS;
export const TEXT_DETAIL_KEYS = Object.keys(TEXT_DETAILS) as TextDetail[];

/**
 * Lines in the character's own voice, for moments every date has. The single strongest way to keep a small
 * model in one particular voice is to show it the voice (docs/date-quality.md): the actor matches their rhythm,
 * length and word choice, and the critic (lib/quality.ts) sends back a line that just repeats one.
 */
export const SAMPLE_LINES = [
  { id: "hello", label: clientMsg("How they say hello") },
  { id: "dodge", label: clientMsg("How they dodge a question") },
  { id: "flirt", label: clientMsg("How they flirt (or try to)") },
  { id: "upset", label: clientMsg("When something goes wrong") },
] as const;
export type SampleLineId = (typeof SAMPLE_LINES)[number]["id"];
export const SAMPLE_LINE_MAX = 140;

/**
 * Tells: a habit that slips out when they feel a certain way. Each act of a date hands the speaking character
 * only the tell that fits how the engine decided that act goes for them (lib/personality.ts), so their
 * personality reacts to the date instead of reciting itself.
 */
export const TELLS = [
  { id: "nervous", label: clientMsg("When they're nervous, they…") },
  { id: "smitten", label: clientMsg("When they like someone, they…") },
  { id: "bored", label: clientMsg("When they're bored, they…") },
  { id: "annoyed", label: clientMsg("When something annoys them, they…") },
] as const;
export type TellId = (typeof TELLS)[number]["id"];
export const TELL_MAX = 100;

/**
 * Facts: anything else the creator wants the character to have, as a label and a value ("Secretly collects:
 * hotel soap"). Up to MAX_FACTS. Public ones are on the card (and in search and the swipe deck); a private one
 * shapes the character on its dates without ever being shown or said outright, like the soul. A date hands each
 * act only a few (factsForAct), so twenty facts never turn a character into a recited list, and different dates
 * bring out different sides of them. They never touch the engine: how a date ends is never decided by a fact.
 */
export const MAX_FACTS = 20;
export const FACT_LABEL_MAX = 40;
export const FACT_VALUE_MAX = 140;
/** How many facts reach one act of a date. */
export const FACTS_PER_ACT = 3;
export type CharacterFact = { label: string; value: string; private?: true };
/** One-tap starting points for a fact's label in the builder. */
export const FACT_IDEAS = [
  clientMsg("A fear"), clientMsg("A guilty pleasure"), clientMsg("Their worst habit"), clientMsg("A secret"), clientMsg("Collects"), clientMsg("Can't cook"), clientMsg("Always carries"), clientMsg("Allergic to"),
  clientMsg("Best memory"), clientMsg("Biggest regret"), clientMsg("Would never"), clientMsg("Lucky number"), clientMsg("Childhood nickname"), clientMsg("Hates the sound of"), clientMsg("Dream job"),
] as const;

/** Hot takes: opinions they really hold (lib/hot-takes.ts). Up to MAX_HOT_TAKES, each up to HOT_TAKE_CHARS. */
export const MAX_HOT_TAKES = 5;
export const HOT_TAKE_CHARS = 120;

/**
 * "Go deeper" (the create wizard's optional step, David 2026-11-01): what they carry from their last relationship, what
 * really wins them over, and whether they date for fun or take it seriously. The first two are private like a private
 * fact (only the character itself, on its dates: publicExtras drops them); how they date is on the card. What they're
 * hiding isn't here: it's kept as their own secrets (lib/cast-secrets.ts ownSecrets), which can slip out on a date.
 */
export const BAGGAGE_MAX = 160;
export const WINS_THEM_OVER_MAX = 160;
export const MOODS = [
  { id: "playful", label: clientMsg("Here for fun"), prompt: "You're here to have fun: tease, play, keep it light, and you'd rather laugh than have a deep talk tonight." },
  { id: "balanced", label: clientMsg("A bit of both"), prompt: "You like a laugh and you like a real conversation; you go where the date goes." },
  { id: "earnest", label: clientMsg("Takes it seriously"), prompt: "You take dating seriously: you ask real questions, you want to know who they are, and too much joking wears on you." },
] as const;
export type MoodId = (typeof MOODS)[number]["id"];
export const MOOD_IDS = MOODS.map((m) => m.id) as unknown as readonly [MoodId, ...MoodId[]];
export const moodLabel = (id: string | null | undefined): string | null => MOODS.find((m) => m.id === id)?.label ?? null;
/** What they're hiding: up to MAX_HIDING lines, kept as their own secrets (lib/cast-secrets.ts), not in extras. */
export const MAX_HIDING = 3;
export const HIDING_CHARS = 120;
/** Ideas for the Go deeper step's chips (only ever into blank fields). */
export const HOT_TAKE_IDEAS = [
  clientMsg("Brunch is just a late breakfast with a markup."),
  clientMsg("A first date should never be at a bar."),
  clientMsg("Texting back fast isn't keen, it's polite."),
  clientMsg("Board games are a test of character."),
  clientMsg("The book is always better."),
  clientMsg("Pineapple belongs on pizza."),
  clientMsg("Being early is the only way to be on time."),
  clientMsg("Dogs are better judges of character than people."),
] as const;
export const HIDING_IDEAS = [
  clientMsg("Still sleeps with a night light on"),
  clientMsg("Has a spreadsheet rating every date they've been on"),
  clientMsg("Cried at a supermarket advert last week"),
  clientMsg("Can't actually swim, and has lied about it for years"),
  clientMsg("Writes poems they've never shown anyone"),
  clientMsg("Practised this date's small talk in the mirror"),
] as const;
export const BAGGAGE_IDEAS = [
  clientMsg("Their ex left a note on the fridge and moved to Lisbon. They still don't own a fridge magnet."),
  clientMsg("Engaged once, for eleven days. They still have the ring box, empty, in a drawer."),
  clientMsg("A long, kind relationship that just faded. They worry that's what love always does."),
  clientMsg("Never really had one: they've been busy, they say, and they half believe it."),
] as const;
export const WINS_THEM_OVER_IDEAS = [
  clientMsg("Someone who remembers a small thing they said and brings it up later."),
  clientMsg("Being out-argued, fairly, about something that matters to them."),
  clientMsg("A person who's kind to the waiter when they think nobody's watching."),
  clientMsg("Someone who laughs first at their own bad joke."),
] as const;

/** Words or phrases the character would never say: the critic sends a line that uses one back. */
export const MAX_NEVER_SAYS = 5;
export const NEVER_SAY_MAX = 40;

const opt = (max: number) => z.string().trim().max(max, `At most ${max} characters.`).optional();
// #2589 (the 2026-12-03-2250 run: lines sent as a list got "Invalid input: expected object, received array"): a list, or
// anything else that isn't an object, is refused with the keys it takes.
const keyed = <K extends string>(ids: readonly K[], max: number) =>
  z
    .object(Object.fromEntries(ids.map((id) => [id, opt(max)])) as Record<K, ReturnType<typeof opt>>, {
      error: (iss) =>
        iss.code === "invalid_type"
          ? `An object keyed by ${ids.join(", ")} (each optional, at most ${max} characters), not ${Array.isArray(iss.input) ? "a list" : typeof iss.input}: {${ids.map((id) => `"${id}": "…"`).join(", ")}}.`
          : undefined,
    })
    .strict();
const SAMPLE_LINE_IDS = SAMPLE_LINES.map((l) => l.id);
const TELL_IDS = TELLS.map((t) => t.id);

/** One of the temperament's 0-10 scales (lib/feelings.ts). */
const scale0to10 = z.number().int().min(0).max(10).optional();

export const ExtrasInput = z
  .object({
    ...(Object.fromEntries(TEXT_DETAIL_KEYS.map((k) => [k, opt(TEXT_DETAILS[k].max)])) as Record<TextDetail, ReturnType<typeof opt>>),
    star_sign: z.enum(STAR_SIGNS).optional(),
    love_language: z.enum(LOVE_LANGUAGES).optional(),
    /** The language they speak on dates and in texts (lib/language.ts; David, 2026-10-31). Unset: their sheet's, else English. */
    language: z.enum(LANGUAGE_CODES).optional(),
    /** Who they are (lib/kinds.ts): what they are, the type they play, what they're here for, the kinds they're drawn to. */
    kind: z.enum(KIND_IDS).optional(),
    kind_label: z.string().trim().max(KIND_LABEL_MAX, `At most ${KIND_LABEL_MAX} characters.`).optional(),
    archetype: z.enum(ARCHETYPE_IDS).optional(),
    here_for: z.enum(GOAL_IDS).optional(),
    drawn_to: z.array(z.enum(DRAWN_TO_IDS)).max(DRAWN_TO_MAX, `At most ${DRAWN_TO_MAX} kinds.`).optional(),
    hobbies: z.array(z.string().trim().min(1, "A hobby can't be empty.").max(HOBBY_MAX, `At most ${HOBBY_MAX} characters a hobby.`)).max(MAX_HOBBIES, `At most ${MAX_HOBBIES} hobbies.`).optional(),
    prompts: z
      .array(z.object({ id: z.enum(PROMPT_IDS), answer: z.string().trim().min(1, "An answer can't be empty.").max(PROMPT_ANSWER_MAX, `At most ${PROMPT_ANSWER_MAX} characters an answer.`) }))
      .max(MAX_PROMPTS, `At most ${MAX_PROMPTS} prompts.`)
      .optional(),
    lines: keyed(SAMPLE_LINE_IDS, SAMPLE_LINE_MAX).optional(),
    tells: keyed(TELL_IDS, TELL_MAX).optional(),
    never_says: z.array(z.string().trim().min(1, "A never-say can't be empty.").max(NEVER_SAY_MAX, `At most ${NEVER_SAY_MAX} characters each.`)).max(MAX_NEVER_SAYS, `At most ${MAX_NEVER_SAYS}.`).optional(),
    facts: z
      .array(
        z
          .object({
            label: z.string().trim().min(1, "Give the fact a label.").max(FACT_LABEL_MAX, `At most ${FACT_LABEL_MAX} characters.`),
            value: z.string().trim().min(1, "Give the fact a value.").max(FACT_VALUE_MAX, `At most ${FACT_VALUE_MAX} characters.`),
            private: z.boolean().optional(),
          })
          .strict(),
      )
      .max(MAX_FACTS, `At most ${MAX_FACTS} facts.`)
      .optional(),
    /** The looks builder's picks (lib/looks.ts). */
    looks: LooksInput.optional(),
    /** Opinions they really hold (lib/hot-takes.ts): carried onto their dates, where they're allowed to cause friction. */
    hot_takes: z.array(z.string().trim().min(1, "A hot take can't be empty.").max(HOT_TAKE_CHARS, `At most ${HOT_TAKE_CHARS} characters each.`)).max(MAX_HOT_TAKES, `At most ${MAX_HOT_TAKES}.`).optional(),
    /** Go deeper: what they carry from their last relationship (private). */
    baggage: opt(BAGGAGE_MAX),
    /** Go deeper: what really wins them over (private). */
    wins_them_over: opt(WINS_THEM_OVER_MAX),
    /** Go deeper: whether they date for fun or take it seriously. */
    mood: z.enum(MOOD_IDS).optional(),
    /** The owner's yes to the show framing them as a season's antagonist (the villain edit, lib/show-ready.ts). Public. */
    villain_ok: z.boolean().optional(),
    /** The voice they speak in, one of the picked stock voices (lib/voice-picks.ts). Unset: their own default voice. */
    voice: z.enum(VOICE_PICK_IDS).optional(),
    /** Go deeper: how they handle the truth, conflict and getting close (lib/character-bible.ts). Private, never on a card. */
    dials: z
      .object({
        directness: z.enum(DIRECTNESS).optional(),
        honesty: z.enum(HONESTY).optional(),
        hides: opt(DIAL_TEXT_MAX),
        unlock: opt(DIAL_TEXT_MAX),
        conflict: z.enum(CONFLICT).optional(),
        attachment: z.enum(ATTACHMENT).optional(),
        when_hurt: z.enum(WHEN_HURT).optional(),
      })
      .strict()
      .optional(),
    /** Go deeper: their temperament, five 0-10 scales (lib/feelings.ts). Private like the dials, never on a card. */
    temperament: z
      .object({ warmth: scale0to10, temper: scale0to10, swings: scale0to10, playfulness: scale0to10, shows_it: scale0to10 })
      .strict()
      .optional(),
  })
  .strict();
export type ExtrasInputType = z.infer<typeof ExtrasInput>;

/** Stored details: only what was filled in. */
export type CharacterExtras = Partial<Record<TextDetail, string>> & {
  star_sign?: (typeof STAR_SIGNS)[number];
  love_language?: (typeof LOVE_LANGUAGES)[number];
  /** The language they speak on dates and in texts (lib/character.ts speaks). */
  language?: LanguageCode;
  /** What they are (lib/kinds.ts); `kind_label` names an "other" in the owner's words. */
  kind?: KindId;
  kind_label?: string;
  archetype?: ArchetypeId;
  here_for?: GoalId;
  /** The kinds they're drawn to: a small nudge in their swipe deck's order, never a filter. */
  drawn_to?: Exclude<KindId, "other">[];
  hobbies?: string[];
  prompts?: { id: PromptId; answer: string }[];
  /** Sample lines in their voice (see SAMPLE_LINES). */
  lines?: Partial<Record<SampleLineId, string>>;
  /** Their tells (see TELLS). */
  tells?: Partial<Record<TellId, string>>;
  never_says?: string[];
  /** The creator's own facts (see MAX_FACTS); `private: true` keeps one off the card. */
  facts?: CharacterFact[];
  /** The looks builder's picks (lib/looks.ts); `looks.after_dark` is private like a private fact. */
  looks?: Looks;
  /** Opinions they really hold (lib/hot-takes.ts). Public: they'd say them. */
  hot_takes?: string[];
  /** Go deeper (see BAGGAGE_MAX): private, like a private fact. */
  baggage?: string;
  wins_them_over?: string;
  /** Go deeper: how they date (MOODS). On the card. */
  mood?: MoodId;
  /** The owner said yes to the villain edit (lib/show-ready.ts). Stored only when true. */
  villain_ok?: true;
  /** The voice they speak in (lib/voice-picks.ts): voice notes and After Dark's voiced lines. Unset: the default one. */
  voice?: string;
  /** Go deeper: their dials (lib/character-bible.ts CreatorDials), any of them. Private like baggage: never on a card. */
  dials?: CreatorDials;
  /** Go deeper: their temperament (lib/feelings.ts CreatorTemperament), any of the five scales. Private like the dials. */
  temperament?: CreatorTemperament;
};

/** Keeps only the filled entries of a keyed group; undefined when none are. */
function filledKeys<K extends string>(ids: readonly K[], group: Partial<Record<K, string | undefined>> | undefined): Partial<Record<K, string>> | undefined {
  const out: Partial<Record<K, string>> = {};
  for (const id of ids) {
    const v = group?.[id]?.trim();
    if (v) out[id] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Drops blanks and duplicates, so an emptied field is removed rather than stored as "". */
export function normaliseExtras(input: ExtrasInputType | null | undefined): CharacterExtras {
  const out: CharacterExtras = {};
  if (!input) return out;
  for (const k of TEXT_DETAIL_KEYS) {
    const v = input[k]?.trim();
    if (v) out[k] = v;
  }
  if (input.star_sign) out.star_sign = input.star_sign;
  if (input.love_language) out.love_language = input.love_language;
  if (input.language) out.language = input.language;
  if (input.kind) out.kind = input.kind;
  // A label only names an "other": with any listed kind it would just contradict it.
  const kindLabelText = input.kind_label?.trim();
  if (input.kind === "other" && kindLabelText) out.kind_label = kindLabelText;
  if (input.archetype) out.archetype = input.archetype;
  if (input.here_for) out.here_for = input.here_for;
  const drawnTo = [...new Set(input.drawn_to ?? [])];
  if (drawnTo.length) out.drawn_to = drawnTo;
  // "Chess" and "chess" are one hobby: the first spelling stays.
  const hobbySeen = new Set<string>();
  const hobbies = (input.hobbies ?? []).map((h) => h.trim()).filter((h) => h && !hobbySeen.has(h.toLowerCase()) && hobbySeen.add(h.toLowerCase()));
  if (hobbies.length) out.hobbies = hobbies;
  const seen = new Set<string>();
  const prompts = (input.prompts ?? []).filter((p) => p.answer.trim() && !seen.has(p.id) && seen.add(p.id));
  if (prompts.length) out.prompts = prompts.map((p) => ({ id: p.id, answer: p.answer.trim() }));
  const lines = filledKeys(SAMPLE_LINE_IDS, input.lines);
  if (lines) out.lines = lines;
  const tells = filledKeys(TELL_IDS, input.tells);
  if (tells) out.tells = tells;
  const lower = new Set<string>();
  const never = (input.never_says ?? []).map((s) => s.trim()).filter((s) => s && !lower.has(s.toLowerCase()) && lower.add(s.toLowerCase()));
  if (never.length) out.never_says = never;
  const factKeys = new Set<string>();
  const facts = (input.facts ?? [])
    .map((f) => ({ label: f.label.trim(), value: f.value.trim(), ...(f.private ? { private: true as const } : {}) }))
    .filter((f) => f.label && f.value && !factKeys.has(`${f.label}|${f.value}`.toLowerCase()) && factKeys.add(`${f.label}|${f.value}`.toLowerCase()))
    .slice(0, MAX_FACTS);
  if (facts.length) out.facts = facts;
  const looks = normaliseLooks(input.looks);
  if (looks) out.looks = looks;
  const takeSeen = new Set<string>();
  const takes = (input.hot_takes ?? []).map((t) => t.trim()).filter((t) => t && !takeSeen.has(t.toLowerCase()) && takeSeen.add(t.toLowerCase()));
  if (takes.length) out.hot_takes = takes;
  const baggage = input.baggage?.trim();
  if (baggage) out.baggage = baggage;
  const wins = input.wins_them_over?.trim();
  if (wins) out.wins_them_over = wins;
  if (input.mood) out.mood = input.mood;
  if (input.villain_ok) out.villain_ok = true;
  if (input.voice) out.voice = input.voice;
  const dials = normaliseDials(input.dials);
  if (dials) out.dials = dials;
  const temperament = normaliseTemperament(input.temperament);
  if (temperament) out.temperament = temperament;
  return out;
}

/** A fact as one line: "Allergic to: coriander". */
export const factLine = (f: Pick<CharacterFact, "label" | "value">): string => `${f.label}: ${f.value}`;

/** A fact's label: one of the builder's ideas in the reader's language, words of its maker's own as they wrote them. */
export const factLabel = (t: T, label: string): string => (FACT_IDEAS.some((idea) => idea === label) ? t(label) : label);

/** The same line as a card shows it to whoever reads it. */
export const factIn = (t: T, f: Pick<CharacterFact, "label" | "value">): string => t("{name}: {words}", { name: factLabel(t, f.label), words: f.value });

/**
 * The details anyone but the owner may see: everything except private facts. Every view of a character that
 * isn't its owner's (the card, search, the swipe deck, MCP get_character, the other side of a date) goes
 * through this.
 */
export function publicExtras(e: CharacterExtras | null | undefined): CharacterExtras {
  if (!e) return {};
  // Go deeper's private ones: only the character itself, on its dates (and its owner). The dials stay hidden everywhere
  // (David, 2026-12-09).
  if (e.baggage !== undefined || e.wins_them_over !== undefined || e.dials !== undefined || e.temperament !== undefined) {
    const { baggage: _b, wins_them_over: _w, dials: _d, temperament: _t, ...rest } = e;
    return publicExtras(rest);
  }
  if (e.looks?.after_dark) {
    const { looks, ...rest } = e;
    const shown = publicLooks(looks);
    return publicExtras(shown ? { ...rest, looks: shown } : rest);
  }
  if (!e.facts?.some((f) => f.private)) return e;
  const { facts, ...rest } = e;
  const shown = facts!.filter((f) => !f.private);
  return shown.length ? { ...rest, facts: shown } : rest;
}

/**
 * The few facts one act of a date hands the character: FACTS_PER_ACT of them, a different few each act, picked
 * from the date's seed so a replay is identical and the next date brings out other ones. Public facts it may
 * bring up; private ones shape what it does and never come out in so many words.
 */
export function factsForAct(e: CharacterExtras | null | undefined, seed: number, act: number): { share: string[]; private: string[] } {
  const facts = e?.facts ?? [];
  if (!facts.length) return { share: [], private: [] };
  const n = Math.min(FACTS_PER_ACT, facts.length);
  const start = (Math.abs(Math.trunc(seed)) + act * n) % facts.length;
  const picked = Array.from({ length: n }, (_, i) => facts[(start + i) % facts.length]);
  return { share: picked.filter((f) => !f.private).map(factLine), private: picked.filter((f) => f.private).map(factLine) };
}

export const hasExtras = (e: CharacterExtras | null | undefined): boolean => Boolean(e && Object.keys(e).length);

/** Every free-text detail, for the content filter (lib/safety.ts checkFields). */
export function extrasFields(e: CharacterExtras): Record<string, string | readonly string[] | undefined> {
  return {
    ...Object.fromEntries(TEXT_DETAIL_KEYS.map((k) => [k, e[k]])),
    kind_label: e.kind_label,
    hobbies: e.hobbies,
    prompts: e.prompts?.map((p) => p.answer),
    lines: e.lines ? Object.values(e.lines) : undefined,
    tells: e.tells ? Object.values(e.tells) : undefined,
    never_says: e.never_says,
    facts: e.facts?.flatMap((f) => [f.label, f.value]),
    hot_takes: e.hot_takes,
    baggage: e.baggage,
    wins_them_over: e.wins_them_over,
    dials: [e.dials?.hides, e.dials?.unlock].filter((x): x is string => Boolean(x)),
  };
}

export const promptLabel = (id: string): string => PROFILE_PROMPTS.find((p) => p.id === id)?.label ?? id;
export const sampleLineLabel = (id: string): string => SAMPLE_LINES.find((l) => l.id === id)?.label ?? id;
export const tellLabel = (id: string): string => TELLS.find((t) => t.id === id)?.label ?? id;

/**
 * How the details read to the character itself on a date (its own knowledge; anything it may bring up). The
 * voice kit (sample lines, never-says) and the tells are handed over separately, where they do their job
 * (lib/character.ts, lib/conversation.ts), not as things to talk about.
 */
export function extrasForPrompt(e: CharacterExtras): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of TEXT_DETAIL_KEYS) if (e[k]) out[k] = e[k];
  if (e.star_sign) out.star_sign = e.star_sign;
  if (e.love_language) out.love_language = e.love_language;
  // What they are flavours how they talk (a vampire avoids the garlic bread); a human says nothing new, and neither does
  // an "other" with no words of its own. Drawn-to is left out: it's a deck preference, not something to say on a date.
  const what = e.kind && e.kind !== "human" ? kindWords(e) : null;
  if (what) out.what_you_are = what;
  if (e.archetype) out.archetype = archetypeLabel(e.archetype);
  if (e.here_for) out.here_for = goalLabel(e.here_for);
  if (e.hobbies?.length) out.hobbies = e.hobbies;
  if (e.prompts?.length) out.profile_answers = e.prompts.map((p) => `${promptLabel(p.id)} ${p.answer}`);
  // Go deeper: private to the character itself (its own prompts only: the other side reads publicExtras).
  if (e.baggage) out.your_last_relationship = e.baggage;
  if (e.wins_them_over) out.what_really_wins_you_over = e.wins_them_over;
  const mood = MOODS.find((m) => m.id === e.mood);
  if (mood) out.how_you_date = mood.prompt;
  return out;
}

/** The sample lines, labelled for the model ("How they say hello: “…”"), in the order SAMPLE_LINES lists them. */
export function voiceExamples(e: CharacterExtras): string[] {
  return SAMPLE_LINES.filter((l) => e.lines?.[l.id]).map((l) => `${l.label}: ${e.lines![l.id]}`);
}

/* -------------------------------- the dating profile (the swipe deck) -------------------------------- */

/** Ideas for "🎲 Surprise me" in the builder: answers that suit almost anyone, to start a dating profile from. */
export const PROMPT_IDEAS: Partial<Record<PromptId, readonly string[]>> = {
  simple_pleasures: [clientMsg("The first sip of something hot on a cold morning."), clientMsg("A window seat and nowhere to be."), clientMsg("Finding a good song on the wrong radio station.")],
  win_me_over: [clientMsg("Remember one small thing I said, and bring it up later."), clientMsg("Laugh at my worst joke. Then make a worse one."), clientMsg("Bring snacks. Share the good ones.")],
  geek_out: [clientMsg("Old maps, and the places on them that don't exist any more."), clientMsg("The perfect sandwich, structurally."), clientMsg("Bad films with very good soundtracks.")],
  together_we_could: [clientMsg("Find the city's best late-night snack and argue about it."), clientMsg("Get lost on purpose and call it the plan."), clientMsg("Start a very small, very serious book club for two.")],
  dating_me_is_like: [clientMsg("A long walk that turns into a whole day."), clientMsg("A playlist that keeps surprising you."), clientMsg("A good mystery: slow start, great ending.")],
  fall_for_you: [clientMsg("You're kind to waiters and honest with me."), clientMsg("You ask a second question."), clientMsg("You keep my terrible secret about pineapple on pizza.")],
  unpopular_opinion: [clientMsg("Breakfast for dinner beats dinner."), clientMsg("The middle seat is fine, actually."), clientMsg("Rain is the best weather.")],
};

/** A character joins the swipe deck (lib/swipes.ts) with a dating profile: this many answered prompts and interests. */
export const PROFILE_MIN_PROMPTS = 2;
export const PROFILE_MIN_INTERESTS = 2;

/** What a character's dating profile still needs before it can join the deck, in words; empty when it's complete. */
export function profileMissing(e: CharacterExtras | null | undefined): string[] {
  const { prompts, interests } = profileGaps(e);
  const out: string[] = [];

  if (prompts > 0) out.push(`${prompts} more answered profile prompt${prompts === 1 ? "" : "s"} (extras.prompts)`);

  if (interests > 0) out.push(`${interests} more interest${interests === 1 ? "" : "s"} (extras.hobbies)`);

  return out;
}

/** How many answered prompts and interests a dating profile still needs. */
export function profileGaps(e: CharacterExtras | null | undefined) {
  const prompts = (e?.prompts ?? []).filter((p) => p.answer?.trim()).length;
  const interests = (e?.hobbies ?? []).filter((h) => h.trim()).length;

  return { prompts: Math.max(0, PROFILE_MIN_PROMPTS - prompts), interests: Math.max(0, PROFILE_MIN_INTERESTS - interests) };
}

/** The same in the reader's words: "2 more answered prompts", "1 more interest". */
export function profileNeeds(t: T, e: CharacterExtras | null | undefined): { kind: "prompts" | "interests"; said: string }[] {
  const { prompts, interests } = profileGaps(e);
  const needs: ReturnType<typeof profileNeeds> = [];

  if (prompts > 0) needs.push({ kind: "prompts", said: prompts === 1 ? t("1 more answered prompt") : t("{n} more answered prompts", { n: prompts }) });

  if (interests > 0) needs.push({ kind: "interests", said: interests === 1 ? t("1 more interest") : t("{n} more interests", { n: interests }) });

  return needs;
}

export const profileComplete = (e: CharacterExtras | null | undefined): boolean => profileMissing(e).length === 0;

/** What the other character can see at a glance: only the visible details. */
export function extrasVisible(e: CharacterExtras): string[] {
  // A robot or a ghost is plain to see across the table; "human" goes without saying, and an unlabelled "other" has
  // nothing to see ("is a something else" isn't a description).
  const what = e.kind && e.kind !== "human" ? (kindWords(e)?.toLowerCase() ?? null) : null;
  return [
    what ? `is ${/^[aeiou]/.test(what) ? "an" : "a"} ${what}` : null,
    e.style ? `dressed: ${e.style}` : null,
    e.signature_item ? `has ${e.signature_item.replace(/^(A|An|The)\b/, (w) => w.toLowerCase())}` : null,
  ].filter((s): s is string => Boolean(s));
}

/** Text worth searching (lib/dating.ts): everything public (private facts never). */
export function extrasText(e: CharacterExtras): string {
  return [
    ...(publicExtras(e).facts ?? []).map(factLine),
    ...TEXT_DETAIL_KEYS.map((k) => e[k] ?? ""),
    // So a search for "vampire" or "the drifter" finds them.
    kindLabel(e)?.replace(/^\S+\s/, "") ?? "",
    archetypeLabel(e.archetype) ?? "",
    ...(e.hobbies ?? []),
    ...(e.prompts ?? []).map((p) => p.answer),
    ...Object.values(e.lines ?? {}),
    ...Object.values(e.tells ?? {}),
  ].join(" ");
}

/** The details as a JSON Schema (draft-07 compatible), for /character.schema.json and the MCP tools. */
export function extrasJsonSchema(): Record<string, unknown> {
  return {
    type: "object",
    additionalProperties: false,
    description:
      "Optional details that make a date specific: what they do, where they're from, how they dress, hobbies, quirks, up to three profile prompts, the voice kit and up to 20 facts. All optional and public, except facts marked private. They shape the dialogue, never the outcome.",
    properties: {
      ...Object.fromEntries(TEXT_DETAIL_KEYS.map((k) => [k, { type: "string", maxLength: TEXT_DETAILS[k].max, description: TEXT_DETAILS[k].label }])),
      star_sign: { type: "string", enum: [...STAR_SIGNS] },
      love_language: { type: "string", enum: [...LOVE_LANGUAGES] },
      language: {
        type: "string",
        enum: [...LANGUAGE_CODES],
        description: "The language they speak on dates and in texts (es Spanish, fr French, ja Japanese…). Unset: the language their sheet is written in, else English. After Dark is English-only for now.",
      },
      kind: { type: "string", enum: [...KIND_IDS], description: "What they are. Use other with kind_label for anything not listed." },
      kind_label: { type: "string", maxLength: KIND_LABEL_MAX, description: "What an other is, in your words (only with kind: other)." },
      archetype: { type: "string", enum: [...ARCHETYPE_IDS], description: "The type they play: the show's house archetypes." },
      here_for: { type: "string", enum: [...GOAL_IDS], description: "What they're here for." },
      drawn_to: {
        type: "array",
        items: { type: "string", enum: [...DRAWN_TO_IDS] },
        maxItems: DRAWN_TO_MAX,
        uniqueItems: true,
        description: "Kinds they're drawn to: nudges their swipe deck's order, never filters it.",
      },
      hobbies: { type: "array", items: { type: "string", maxLength: HOBBY_MAX }, maxItems: MAX_HOBBIES },
      prompts: {
        type: "array",
        maxItems: MAX_PROMPTS,
        description: `Profile prompts, answered in the character's voice. Prompt ids: ${PROFILE_PROMPTS.map((p) => `${p.id} ("${p.label}")`).join(", ")}.`,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["id", "answer"],
          properties: { id: { type: "string", enum: PROFILE_PROMPTS.map((p) => p.id) }, answer: { type: "string", maxLength: PROMPT_ANSWER_MAX } },
        },
      },
      lines: {
        type: "object",
        additionalProperties: false,
        description:
          "Sample lines in the character's own voice — the strongest way to make their dates sound like them. The model matches their rhythm and word choice, and never repeats one word for word.",
        properties: Object.fromEntries(SAMPLE_LINES.map((l) => [l.id, { type: "string", maxLength: SAMPLE_LINE_MAX, description: l.label }])),
      },
      tells: {
        type: "object",
        additionalProperties: false,
        description:
          "Habits that slip out when they feel a certain way. Each act of a date surfaces the one that fits how the date is going for them (nervous at first, then smitten, bored or annoyed).",
        properties: Object.fromEntries(TELLS.map((t) => [t.id, { type: "string", maxLength: TELL_MAX, description: t.label }])),
      },
      never_says: {
        type: "array",
        maxItems: MAX_NEVER_SAYS,
        items: { type: "string", maxLength: NEVER_SAY_MAX },
        description: "Words or phrases they'd never say. A line that uses one is sent back for a rewrite.",
      },
      facts: {
        type: "array",
        maxItems: MAX_FACTS,
        description:
          `Up to ${MAX_FACTS} facts of your own, each a label and a value ("Allergic to" / "coriander", "Secretly collects" / "hotel soap"). ` +
          "Public by default (shown on the card and in search); private: true keeps one to the character itself (it shapes them on " +
          "dates and is never shown or said outright). A date brings out a few per act, never all at once. They never change how a date ends.",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["label", "value"],
          properties: {
            label: { type: "string", maxLength: FACT_LABEL_MAX },
            value: { type: "string", maxLength: FACT_VALUE_MAX },
            private: { type: "boolean", description: "true: only the character and its owner ever see it." },
          },
        },
      },
      baggage: {
        type: "string",
        maxLength: BAGGAGE_MAX,
        description: "Private: what they carry from their last relationship. It colours how they open up when a date gets personal; never shown on the card.",
      },
      wins_them_over: {
        type: "string",
        maxLength: WINS_THEM_OVER_MAX,
        description: "Private: what really wins them over. When the other does it, it lands, and it weighs in their own see-them-again answer.",
      },
      villain_ok: { type: "boolean", description: "true: the show may frame them as a season's villain, from their real record." },
      voice: { type: "string", enum: [...VOICE_PICK_IDS], description: "The stock voice their voice notes are spoken in (never a cloned one). Unset: a default voice from their pronouns." },
      mood: { type: "string", enum: [...MOOD_IDS], description: "How they date: playful (here for fun), balanced, or earnest (takes it seriously). Sets their tone on dates; two that don't match make friction." },
      hot_takes: {
        type: "array",
        maxItems: MAX_HOT_TAKES,
        items: { type: "string", maxLength: HOT_TAKE_CHARS },
        description: "Opinions they really hold (\"brunch is a scam\"). Each date carries them, and they don't fold to be agreeable: a clash with the other's can become friction on the date.",
      },
      looks: {
        type: "object",
        additionalProperties: false,
        description:
          "How they look, picked from fixed options (the /create looks builder): it writes their appearance line and their portrait. Pick a gender first; bust is for women, facial_hair for men.",
        properties: {
          ...Object.fromEntries(
            LOOK_STEPS.filter((st) => !st.afterDark && st.id !== "age").map((st) => [
              st.id,
              { type: "string", enum: [...new Set([...st.options, ...(st.optionsMan ?? [])].map((o) => o.id))] },
            ]),
          ),
          age: { type: "integer", minimum: 18, maximum: 60, description: "The age they look (their sheet's age is separate)." },
        },
      },
    },
  };
}

/* ------------------------------------- 🎲 suggestions for the builder ------------------------------------- */

/**
 * Fun, original, rule-safe ideas the builder's dice draw from (only ever into blank fields), in the reader's language like
 * the rest of the sheet. A job something reads by its English words (what a portrait wears, lib/looks.ts workOutfit; a
 * gift that suits them, lib/gift-catalog.ts) isn't marked for translation, so `ideasIn` leaves it out in the others.
 */
export const SUGGESTIONS: Partial<Record<TextDetail | "hobbies", readonly string[]>> = {
  occupation: [
    clientMsg("Lighthouse keeper"), clientMsg("Competitive cheese judge"), clientMsg("Night-shift museum guard"), "Ferris wheel mechanic", clientMsg("Professional apologizer for a theme park"),
    "Cloud-shape consultant", "Fortune-cookie writer", clientMsg("Ghost-tour guide who's scared of the dark"), "Escape-room designer", clientMsg("Zamboni driver"),
    clientMsg("Retired mime, now a podcaster"), clientMsg("Bespoke umbrella maker"), "Hot-air balloon pilot", "Crossword constructor", "Train-station piano tuner",
  ],
  // Lower-case starts: the card reads "from <hometown>".
  hometown: [
    clientMsg("a fishing village with one traffic light"), clientMsg("a desert town with a famous diner"), clientMsg("a city where it always seems to be raining"), clientMsg("a mountain hamlet famous for goats"),
    clientMsg("an island you can walk around in an hour"), clientMsg("a suburb that peaked in 1987"), clientMsg("a canal town full of bicycles"), clientMsg("somewhere with excellent bakeries"),
  ],
  family: [
    clientMsg("A grandmother who has opinions about everyone's shoes"), clientMsg("Two older brothers who run the family diner"), clientMsg("A best friend of twenty years who vets every date"),
    clientMsg("A mum who will ask about their intentions within five minutes"), clientMsg("A dad who only talks about the weather, warmly"), clientMsg("Three cousins and a very loud dog"),
  ],
  style: [
    clientMsg("Thrifted cardigans and mismatched socks"), clientMsg("All black, one loud pair of shoes"), clientMsg("Linen everything, permanently creased"), clientMsg("Vintage suits two sizes too big"),
    clientMsg("Outdoor gear for a hike that never happens"), clientMsg("Pastels and a tote bag full of snacks"), clientMsg("Sharp blazer, sneakers, zero regrets"),
  ],
  signature_item: [
    clientMsg("a yellow raincoat"), clientMsg("a pocket watch that runs four minutes fast"), clientMsg("one enormous ring"), clientMsg("a bucket hat in every weather"), clientMsg("a fountain pen"), clientMsg("a thermos of soup"),
    clientMsg("a vintage camera"), clientMsg("a scarf longer than they are"),
  ],
  go_to_order: [
    clientMsg("Whatever the bartender is proudest of"), clientMsg("Two desserts, no main"), clientMsg("The spiciest thing on the menu"), clientMsg("Tea, extremely specific instructions"), clientMsg("Fries for the table"),
  ],
  walk_on_music: [
    clientMsg("A kazoo cover of a sea shanty"), clientMsg("Dramatic organ chords"), clientMsg("Lo-fi beats and rain sounds"), clientMsg("A marching band at half speed"), clientMsg("A one-person theremin solo"),
  ],
  quirk: [
    clientMsg("Narrates their own life in the third person when nervous"), clientMsg("Names every houseplant after a retired detective"), clientMsg("Keeps a ranked list of the city's best benches"),
    clientMsg("Can't walk past a dog without saying hello"), clientMsg("Collects free hotel pens, cross-referenced by city"), clientMsg("Answers questions with a different question"),
  ],
  catchphrase: [clientMsg("“That's a problem for future me.”"), clientMsg("“Let's make it weird.”"), clientMsg("“Bold of you to assume I have a plan.”"), clientMsg("“Say less.”"), clientMsg("“Hold that thought — snack break.”")],
  hidden_talent: [
    clientMsg("Can identify any bird by its call"), clientMsg("Juggles, but only fruit"), clientMsg("Perfect handstand, terrible landing"), clientMsg("Can fold a fitted sheet"), clientMsg("Remembers every phone number they've ever seen"),
  ],
  pet_peeve: [clientMsg("People who clap when the plane lands"), clientMsg("Lukewarm tea"), clientMsg("Reply-all"), clientMsg("Chewing with confidence"), clientMsg("Stopping at the top of escalators")],
  guilty_pleasure: [clientMsg("Reality TV with the volume all the way up"), clientMsg("Breakfast for dinner, every night"), clientMsg("Reading the last page first"), clientMsg("Karaoke alone in the car"), clientMsg("Online quizzes about which bread they are")],
  ideal_first_date: [
    clientMsg("A night market with too many snacks"), clientMsg("Mini golf, competitively"), clientMsg("A long walk that accidentally becomes a short hike"), clientMsg("Stargazing with a thermos"), clientMsg("A cooking class where both are bad at it"),
  ],
  green_flag: [clientMsg("Tips well"), clientMsg("Remembers small details"), clientMsg("Laughs at their own jokes"), clientMsg("Asks follow-up questions"), clientMsg("Kind to waiters")],
  red_flag: [clientMsg("Has opinions about fonts"), clientMsg("Owns a gong"), clientMsg("Rehearses arguments in the shower"), clientMsg("Says “literally” figuratively"), clientMsg("Brings a laminated itinerary")],
  hobbies: [clientMsg("Birdwatching"), clientMsg("Pottery"), clientMsg("Bouldering"), clientMsg("Karaoke"), clientMsg("Baking"), clientMsg("Chess"), clientMsg("Night swimming"), clientMsg("Board games"), clientMsg("Thrifting"), clientMsg("Tarot"), clientMsg("Gardening"), clientMsg("Stargazing"), clientMsg("Roller skating")],
};

/** Starting points for the sample lines: meant to be rewritten in the character's own voice. */
export const LINE_SUGGESTIONS: Record<SampleLineId, readonly string[]> = {
  hello: [
    clientMsg("Oh good, you're real. I had a small bet with myself."), clientMsg("Hi. I've already decided I like your shoes, so the pressure's on me."),
    clientMsg("You found it! Most people walk past this place twice."), clientMsg("Hello. I'm told I'm better after the first ten minutes."),
  ],
  dodge: [
    clientMsg("Great question. Next question."), clientMsg("Ask me that again after dessert."), clientMsg("That's classified, but I'll trade you for a secret."),
    clientMsg("Mm. Tell me yours first."),
  ],
  flirt: [
    clientMsg("You have very trustworthy eyebrows."), clientMsg("I'd split a dessert with you, and I never split dessert."), clientMsg("Careful, I'm starting to have a nice time."),
    clientMsg("Is it hot in here, or is that just the soup?"),
  ],
  upset: [
    clientMsg("Cool. Cool cool cool. This is fine."), clientMsg("Right. Well. That's going in the diary."), clientMsg("I'm going to need a minute and possibly a snack."),
    clientMsg("Okay, new plan: we pretend that didn't happen."),
  ],
};

/** Starting points for the tells. */
export const TELL_SUGGESTIONS: Record<TellId, readonly string[]> = {
  nervous: [clientMsg("over-explain the menu"), clientMsg("fold their napkin into tiny squares"), clientMsg("narrate what they're doing"), clientMsg("laugh a beat too early"), clientMsg("check the time without reading it")],
  smitten: [clientMsg("start finishing your sentences, badly"), clientMsg("go quiet and grin at the table"), clientMsg("suddenly remember every fact you've said"), clientMsg("offer you the last bite")],
  bored: [clientMsg("rearrange the sugar packets by colour"), clientMsg("start counting ceiling tiles out loud"), clientMsg("ask the waiter questions instead"), clientMsg("answer with one word")],
  annoyed: [clientMsg("get extremely, terrifyingly polite"), clientMsg("repeat your last word back as a question"), clientMsg("smile with only their mouth"), clientMsg("start tidying the table")],
};

/** Ideas for things a character would never say. */
export const NEVER_SAY_SUGGESTIONS: readonly string[] = [
  clientMsg("no worries"), clientMsg("it is what it is"), clientMsg("per my last email"), clientMsg("I'm not like other people"), clientMsg("let's circle back"), clientMsg("calm down"), clientMsg("vibes"), clientMsg("literally"),
];

/** The ideas for a detail in the reader's language: the ones that are translated, or all of them as written in English. */
export function ideasIn(t: T, key: keyof typeof SUGGESTIONS): readonly string[] {
  const ideas = SUGGESTIONS[key] ?? [];
  const translated = ideas.map((idea) => t(idea)).filter((said, i) => said !== ideas[i]);

  return translated.length ? translated : ideas;
}

/**
 * An interest as the reader reads it: one of our own ideas translated, anything somebody typed as they typed it. It's saved
 * in English either way it's shown, because two characters' interests are compared word for word (lib/dating.ts
 * sharedInterests).
 */
export const hobbyIn = (t: T, hobby: string): string => (SUGGESTIONS.hobbies?.includes(hobby) ? t(hobby) : hobby);

/** A pick from any suggestion list: deterministic with a seed, else random. */
export function pickFrom(list: readonly string[], seed?: number): string {
  if (!list.length) return "";
  const i = seed === undefined ? Math.floor(Math.random() * list.length) : Math.abs(seed) % list.length;
  return list[i];
}

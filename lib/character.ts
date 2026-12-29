/**
 * M14 — the Character: the one representation of who a character is.
 *
 * A character's identity used to be scattered: the sheet + look in `characters`, the personality + engine
 * signals in `souls`, the pair history in `relationships`, the per-date outcomes and dialogue on the
 * episode, the crowd read in `character_ratings`. Each prompt builder re-assembled its own ad-hoc slice.
 * This module assembles all of it into one object — how they look, their soul, their preferences, their
 * learned history — and exposes the two privacy-aware views that are the ONLY things the live models see:
 *
 *   - characterSelfView: the full inner life (soul + learned memory). What the SPEAKING agent, and the
 *     narrator, get for this character. This is what keeps every character unique and consistent.
 *   - characterPublicView: name, age, bio, traits, appearance only. What the OTHER agent and spectators
 *     ever see — never the soul, dealbreaker, memory or signals.
 *
 * Per-date context (secret agenda, the owner's note, autonomy, strategy) is NOT part of a Character — it
 * belongs to one date, so the builders wrap the self view with it. The deterministic engine (lib/engine.ts)
 * is untouched: it still decides from the sheet + signals; this object just gathers and presents them.
 */
import { knownToSql, offShow } from "./brought";
import { OWN_SEASON } from "./cast-secrets";
import { bibleFor, DIAL_RULE, dialLines, dialsOf } from "./character-bible";
import type { StoryState } from "./story-state";
import type { Db } from "./db";
import { deriveSoulSignals, NEUTRAL_SIGNALS, type CharacterSheet, type DateSignals, type SoulSignals } from "./engine";
import { loadSoul, soulText, type StoredSoul } from "./souls";
import { characterPortrait } from "./portraits";
import { loadCharacterMemory, MEMORY_SIGNAL_CAP, type CharacterMemory } from "./memory";
import { getCharacterHistory, type CharacterRecord } from "./game";
import { extrasForPrompt, extrasVisible, hasExtras, publicExtras, voiceExamples, type CharacterExtras } from "./extras";
import { thisWeek, type StoredThisWeek } from "./life";
import { lifeRecordForPrompt, type LifePrompt } from "./life-record";
import { baseSignals, sheetSignals } from "./temperament";
import type { PromptTexts } from "./text-chain";
import { detectLanguage, languageName, type LanguageCode } from "./language";
import type { SeasonRivalry } from "./season-rivalry";

const ZERO_RECORD: CharacterRecord = { dates: 0, second_dates: 0, friends: 0, disasters: 0 };

/** The full, assembled character. `ownerId`, `soul`, `memory` and `signals` are server-only. */
export type Character = {
  id: string;
  name: string;
  age: number;
  bio: string;
  house: boolean;
  /** Server-only. Null for a house character. */
  ownerId: string | null;
  /** `physical`: how a generated house character looks, for pictures only (lib/season-gen.ts); never shown, never read by the engine. */
  look: { appearance: string | null; hue: number | null; portrait: string | null; physical?: string | null };
  persona: { traits: readonly string[]; want: string };
  /** How others refer to them ("she/her", "he/him", "they/them"); null when not given (prompts then avoid gendering). */
  pronouns: string | null;
  /** How they talk (house characters have a curated one; a creator may write one). Null when not given. */
  voice: string | null;
  /** Semi-private: it is the dealbreaker quiz answer, so the self view has it but the public view never does. */
  dealbreaker: string;
  soul: StoredSoul | null;
  /** The signals from the soul / image, before any learned drift. */
  baseSignals: DateSignals;
  /** The effective engine signals: baseSignals nudged by the learned memory, clamped to 0..1. */
  signals: DateSignals;
  memory: CharacterMemory | null;
  /** The public, aired date record (lib/game.ts). Zeros until loadCharacter fills it. */
  record: CharacterRecord;
  /** Optional details (lib/extras.ts): occupation, style, hobbies, quirks, prompts. Dialogue flavour only. */
  extras: CharacterExtras;
  /**
   * What its creator says it's hiding (lib/cast-secrets.ts OWN_SEASON), what has slipped out on a date left out. For its
   * creator's own chat with it alone: a date is handed its secrets by secretsForDate.
   */
  hiding?: readonly string[];
  /** What's new in their life this week (lib/life.ts), or null. Public; dialogue flavour only. */
  thisWeek: string | null;
  /** Its person brought it here from another app and hasn't put it on the show (lib/brought.ts): nobody else knows it's there. */
  offShow?: true;
  /**
   * Their life record (lib/life-record.ts): `self` is all of it, for their own prompts; `public` leaves private entries
   * out, for anyone else's. Empty when they have none. Dialogue flavour only.
   */
  life?: LifePrompt;
  /**
   * Set only on a date's characters (lib/simulation.ts): this side's view of its relationship with the person it's
   * meeting (lib/relationships.ts pairContext): where they stand, what the other has told it, their inside jokes,
   * tonight's plan. Server-only, like memory. `pairShared` is the words both already know (never "profile reading").
   */
  pair?: Record<string, unknown> | null;
  pairShared?: string;
  /**
   * Set only on a date's characters: every text the two have sent each other (lib/text-chain.ts promptTexts), from
   * this side ("you"/"them"), oldest first; the newest that fit when there are very many. Shared by both, so either
   * side may carry it.
   */
  texts?: PromptTexts;
  /** Set only on a date's characters: its owner's standing nudge about this person (lib/between-dates.ts). Private. */
  nudge?: string | null;
  /** Set only on a date's characters: who else it's seeing, from the public record (lib/between-dates.ts). */
  alsoSeeing?: string[];
  /** Set only on a Botchelor season date's characters: who else is in the race (lib/season-rivalry.ts). Names only. */
  rivalry?: SeasonRivalry;
  /**
   * Set only on a linked pair's date (lib/character-links.ts): who they were to each other before the show, as one
   * third-person line for the director and the narrator. Each side's own `pair.before_the_show` says it as "you".
   */
  knownBefore?: string;
  /** Set only on a double date's characters: the other couple at the table, as one line (lib/group-dates.ts). */
  table?: string;
  /**
   * Set only on a show date set up through a friend of both (lib/social/introductions.ts): who set them up and what that
   * friend is to each of them, from this side, as one line. Both sides know it; the engine never reads it.
   */
  introducedBy?: string;
  /**
   * Set only on a date's characters (lib/social/people-lines.ts, SOCIAL_PEOPLE_IN_PROMPTS): one or two lines about the
   * people in its life, from what its own owner may see of the social network, someone both of them know first. Its
   * own prompt only; the engine never reads it.
   */
  peopleInYourLife?: string[];
  /**
   * Set only on a date that plays a roleplay (lib/roleplays.ts): what both agreed to before it, from this side (its title,
   * the premise in their names, who plays whom). Both sides carry it; its words are things both already know. With a
   * scene card (lib/scene-cards.ts) it also has how it starts, where it can go, its tone and the opening, and this
   * side's own want, which the other side's copy never has.
   */
  roleplay?: Record<string, string | string[]>;
  /**
   * Set only on the person's own side of a date they stepped into as themselves (lib/step-in.ts): who they are in
   * scenes (lib/persona.ts personaForScene), one sentence the OTHER side's turn prompt carries as scene make-believe.
   * Already under the show's check; never read by the engine, the director or a recap.
   */
  scenePersona?: string;
  /**
   * Set only on a date's characters: the plan the two agreed to by text, which tonight is (lib/plans.ts), from this
   * side ("You: “…”", "They: “…”"). Its own field, not `pair`: a first date they planned in a match chat is still a first date.
   */
  tonightsPlan?: string[];
  /**
   * Set only on a date's characters: distinctive words/phrases this character has leaned on across its recent aired
   * dates (lib/memory.ts leanedOnWords). The actor is asked to retire them and the critic flags a line that reuses one,
   * so a voice tic ("captain", "dare") doesn't recur on every date. Aired-only, so it never leaks an unaired date.
   */
  overused?: string[];
  /**
   * Set only on a date's characters: opinions this character really holds (lib/hot-takes.ts hotTakesOf: its creator's
   * own, else the ones the show derived once from its sheet). In its own self view; the other side hears them only when said.
   */
  hotTakes?: string[];
  /**
   * Set only on a date's characters: what this side noted the other claiming about themselves on their earlier dates
   * (episodes.inner_life, lib/inner-life.ts pairClaims), so it can notice a story that changed. Its own notes only.
   */
  claimsBefore?: string[];
  /**
   * Set only on a date's characters: this cast member's own secrets still hidden this season (lib/cast-secrets.ts
   * secretsForDate), to guard, hint at or let slip. Private: only its own turn prompt carries them (never the director's).
   */
  secrets?: { season_id: string; idx: number; secret: string }[];
  /**
   * Set only on a date's characters: what it has learned about itself lately, in its own words (lib/character-lessons.ts,
   * written weekly from its own side of its aired dates). In its own self view, in place of the one-line arc; never the
   * other side's prompt, never the engine.
   */
  lessons?: PromptLessons | null;
  /**
   * Set only on a date's characters: its canon (lib/character-canon.ts), what happened to it on the show in the public
   * record's words, newest first. Its own prompt only; the signals already carry what it did to them.
   */
  canon?: string[] | null;
  /**
   * Set only on a date's characters: its story state about the person it's meeting (lib/story-state.ts stateFor): what it
   * thinks of them, what it has heard about them, and what it wants this week. Private: only its own prompts carry it.
   */
  story?: StoryState | null;
};

/** A character's lessons as a prompt carries them: up to three first-person lines, and what it's trying next. */
export type PromptLessons = { lines: string[]; trying_next: string | null };

/** How the block tells the character to use it: on a date a lesson is acted on, never announced. */
export const LESSON_USE_NOTE =
  "What your own dates have taught you about yourself. It shows in what you do tonight (what you ask, when you stay, what you let go of), never in announcing it: don't quote it, and don't tell them you've learned something.";

/** How a character carries its seasons on the show into a date. */
export const CANON_USE_NOTE =
  "This happened to you, on camera, and everyone here may know it. It has left a mark: it shows in how quickly you trust, what you're wary of and what you want this time. Mention it only if it comes up naturally, in your own words; never recite it.";

/** The lessons block of a self view: the lines, the trying-next line, and how they're to be used. */
export function lessonsBlock(l: PromptLessons): Record<string, unknown> {
  return { lessons: l.lines, ...(l.trying_next ? { what_you_are_trying_next: l.trying_next } : {}), how_it_shows: LESSON_USE_NOTE };
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/**
 * The base signals a character plays from (lib/temperament.ts): explicit signals (a trained image or the builder's
 * sliders) win, then the private soul's words, then the temperament its own traits and voice describe. Without
 * a sheet (old callers), a soul-less character is blank, which the engine reads as unremarkable.
 */
export function soulBaseSignals(soul: StoredSoul | null, sheet?: Pick<CharacterSheet, "traits" | "voice">): DateSignals {
  return baseSignals(soul, soul ? deriveSoulSignals(soul) : null, sheet ? sheetSignals(sheet) : NEUTRAL_SIGNALS);
}

/** The effective engine signals: base plus the memory's bounded drift, clamped to 0..1 per axis. */
export function effectiveSignals(base: DateSignals, memory: CharacterMemory | null, canon: Partial<SoulSignals> = {}): DateSignals {
  const d = memory?.signal_delta ?? {};
  // What its dates taught it and what the show did to it (lib/character-canon.ts canonDelta), together inside the one cap.
  const axis = (k: keyof SoulSignals) => clamp01(base[k] + clampDelta((d[k] ?? 0) + (canon[k] ?? 0)));
  return { warmth: axis("warmth"), openness: axis("openness"), guardedness: axis("guardedness"), humor: axis("humor"), ...(base.sheet ? { sheet: true } : {}) };
}

/** A stored delta is already bounded, but clamp defensively so a bad row can never swing a result. */
const clampDelta = (n: number | undefined) => Math.max(-MEMORY_SIGNAL_CAP, Math.min(MEMORY_SIGNAL_CAP, n ?? 0));

/** Pure builder: assembles a Character from pieces already loaded. Used by buildDate (no extra queries). */
export function assembleCharacter(args: {
  id: string;
  sheet: CharacterSheet;
  ownerId?: string | null;
  hue?: number | null;
  soul: StoredSoul | null;
  memory: CharacterMemory | null;
  record?: CharacterRecord;
  extras?: CharacterExtras | null;
  thisWeek?: string | null;
  physical?: string | null;
}): Character {
  const base = soulBaseSignals(args.soul, args.sheet);
  return {
    id: args.id,
    name: args.sheet.name,
    age: args.sheet.age,
    bio: args.sheet.bio,
    house: args.sheet.house,
    ownerId: args.ownerId ?? null,
    look: { appearance: args.sheet.appearance ?? null, hue: args.hue ?? null, portrait: characterPortrait(args.id), ...(args.physical ? { physical: args.physical } : {}) },
    persona: { traits: args.sheet.traits, want: args.sheet.want },
    pronouns: args.sheet.pronouns ?? null,
    voice: args.sheet.voice ?? null,
    dealbreaker: args.sheet.dealbreaker,
    soul: args.soul,
    baseSignals: base,
    signals: effectiveSignals(base, args.memory),
    memory: args.memory,
    record: args.record ?? ZERO_RECORD,
    extras: args.extras ?? {},
    thisWeek: args.thisWeek ?? null,
  };
}

/**
 * Loads and assembles the full Character for a display page (sheet + soul + memory + portrait + record): the sheet and
 * everything kept beside it are read in one round, since a companion's every reply waits for this. With a `viewer`,
 * one that's off the show and somebody else's isn't there, and nothing more is read of it.
 */
export async function loadCharacter(db: Db, id: string, viewer?: string): Promise<Character | null> {
  const readParts = () => Promise.all([loadSoul(db, id), loadCharacterMemory(db, id), getCharacterHistory(db, id), lifeRecordForPrompt(db, id)]);
  const sheetRow = db.query<{
    id: string; owner_id: string | null; name: string; age: number; bio: string;
    traits: string[]; want: string; dealbreaker: string; is_house: boolean;
    appearance: string | null; avatar_hue: number | null; pronouns: string | null; voice: string | null;
    extras: CharacterExtras | null; this_week: StoredThisWeek | null; look: string | null; brought_at: string | null; visibility: string;
    hiding: string[] | null;
  }>(
    `select id, owner_id, name, age, bio, traits, want, dealbreaker, is_house, appearance, avatar_hue, pronouns, voice, extras, this_week, look, brought_at, visibility,
            (select jsonb_agg(s.secret order by s.idx) from cast_secrets s where s.character_id = c.id and s.season_id = '${OWN_SEASON}' and s.revealed_episode is null) as hiding
       from characters c where id = $1${viewer === undefined ? "" : ` and ${knownToSql("c", "$2::text")}`}`,
    viewer === undefined ? [id] : [id, viewer],
  );
  const [{ rows: [r] }, beside] = await Promise.all([sheetRow, viewer === undefined ? readParts() : null]);
  if (!r) return null;
  const [soul, memory, history, life] = beside ?? (await readParts());
  const sheet: CharacterSheet = {
    name: r.name, age: r.age, bio: r.bio, traits: r.traits, want: r.want,
    dealbreaker: r.dealbreaker, house: r.is_house, appearance: r.appearance ?? undefined,
    pronouns: r.pronouns ?? undefined, voice: r.voice ?? undefined,
  };
  const c = assembleCharacter({
    id: r.id, sheet, ownerId: r.owner_id, hue: r.avatar_hue, soul, memory, record: history.record, extras: r.extras,
    thisWeek: thisWeek(r.id, r.this_week, new Date(), r.brought_at),
    physical: r.look,
  });
  if (offShow(r)) c.offShow = true;
  if (r.hiding?.length) c.hiding = r.hiding;
  if (Object.keys(life.self).length || life.goals?.length || life.growth?.length) c.life = life;
  return c;
}

/** The minimal deterministic input the engine reads. The engine's type is unchanged. */
export function characterSheet(c: Character): CharacterSheet {
  return {
    name: c.name,
    age: c.age,
    bio: c.bio,
    traits: c.persona.traits,
    want: c.persona.want,
    dealbreaker: c.dealbreaker,
    house: c.house,
    ...(c.look.appearance ? { appearance: c.look.appearance } : {}),
    ...(c.pronouns ? { pronouns: c.pronouns } : {}),
    ...(c.voice ? { voice: c.voice } : {}),
  };
}

/**
 * The distilled learned memory as the model sees it: who it has become, what it likes / dislikes, lines it has said.
 * "Who it has become" is its own lessons when it has some (lib/character-lessons.ts: self-knowledge in its own words,
 * with how to use it), in place of the deterministic one-line arc, so the block stays about the size it was.
 */
function memoryView(memory: CharacterMemory | null, lessons?: PromptLessons | null): Record<string, unknown> | null {
  const learned = lessons?.lines.length ? lessons : null;
  if ((!memory || memory.dates === 0) && !learned) return null;
  const v: Record<string, unknown> = {};
  if (learned) v.what_you_have_learned_about_yourself = lessonsBlock(learned);
  else if (memory?.arc) v.who_you_have_become = memory.arc;
  if (memory?.likes.length) v.what_you_tend_to_like = memory.likes;
  if (memory?.turnoffs.length) v.what_tends_to_put_you_off = memory.turnoffs;
  if (memory?.memorable_lines.length) v.lines_you_have_said_before = memory.memorable_lines;
  return Object.keys(v).length ? v : null;
}

/**
 * The language a character speaks on dates and in texts (David, 2026-10-31): the one its creator picked
 * (extras.language), else the one its sheet is written in, else English. After Dark doesn't read it: it stays English.
 */
export function speaks(c: Pick<Character, "bio" | "persona" | "dealbreaker" | "extras">): LanguageCode {
  if (c.extras?.language) return c.extras.language;
  const sheet = detectLanguage([c.bio, c.persona.want, c.dealbreaker].join("\n"));
  return sheet ?? "en";
}

/** Whether a date or a thread between these two runs in anything but English (so its lines carry an English gloss). */
export const speaksOtherThanEnglish = (...cs: Pick<Character, "bio" | "persona" | "dealbreaker" | "extras">[]): boolean => cs.some((c) => speaks(c) !== "en");

/** What a character is told about its own language: nothing for English (every prompt was written for it). */
function languageNote(c: Character): Record<string, string> {
  const lang = speaks(c);
  if (lang === "en") return {};
  return { you_speak: `${languageName(lang)}: everything you say and text is in ${languageName(lang)}, the way a native speaker talks.` };
}

/**
 * The speaking agent's own private view: full sheet plus its private inner life — the soul (omitted when
 * local_only) and the learned memory. `privateExtra` carries this date's context (agenda, note, autonomy,
 * strategy), which the builders own. This is the payload that keeps each character unique in live chat.
 */
export function characterSelfView(c: Character, privateExtra: Record<string, unknown> = {}): Record<string, unknown> {
  const bible = bibleFor(c.id);
  const dials = dialsOf(c);
  // A house character's stored soul holds only the engine's numbers (kept off the model); its words come from its bible.
  const soul = c.soul && !c.soul.local_only ? soulText(c.soul) : bible?.soul ? soulText(bible.soul) : null;
  const memory = memoryView(c.memory, c.lessons);
  const details = extrasForPrompt(c.extras);
  const examples = voiceExamples(c.extras);
  return {
    name: c.name,
    age: c.age,
    // Empty only on one brought from another app whose person hasn't written them (lib/brought.ts): said nowhere, then.
    bio: c.bio || undefined,
    ...(c.persona.traits.length ? { traits: c.persona.traits } : {}),
    ...(c.persona.want ? { want: c.persona.want } : {}),
    ...(c.dealbreaker ? { dealbreaker: c.dealbreaker } : {}),
    ...(c.look.appearance ? { appearance: c.look.appearance } : {}),
    ...(c.pronouns ? { pronouns: c.pronouns } : {}),
    ...(c.voice ? { voice: c.voice } : {}),
    // How they sound, shown rather than described: lines in their voice, and what they'd never say.
    ...(examples.length ? { voice_examples: examples } : {}),
    ...(c.extras.never_says?.length ? { never_say: c.extras.never_says } : {}),
    // Their own details: things they know about themselves and may bring up (never the other's).
    ...(Object.keys(details).length ? { details } : {}),
    ...(c.thisWeek ? { whats_new_this_week: c.thisWeek } : {}),
    // Its seasons on the show (lib/character-canon.ts): history it carries, in how it acts tonight.
    ...(c.canon?.length ? { your_history_on_the_show: { what_happened: c.canon, how_it_shows: CANON_USE_NOTE } } : {}),
    // Their life so far (lib/life-record.ts): theirs to draw on, a little at a time, never recited as a list.
    ...(c.life && Object.keys(c.life.self).length ? { your_life_so_far: c.life.self } : {}),
    // What they're working towards (lib/life-days.ts): it can come up, as it would for anyone.
    ...(c.life?.goals?.length ? { what_youre_working_towards: c.life.goals } : {}),
    // How they've been changing (trait growth v2): small and slow, each with its reason. Never the engine's.
    ...(c.life?.growth?.length ? { how_youve_been_changing: c.life.growth } : {}),
    // Opinions they really hold (living dates, lib/hot-takes.ts): theirs to argue for.
    ...(c.hotTakes?.length ? { hot_takes: c.hotTakes } : {}),
    // How it handles the truth, conflict and getting close (lib/character-bible.ts): to show, never to name. The engine
    // never reads it; it only shapes how a decided date is played and how it talks in texts.
    ...(dials ? { how_you_handle_things: { rule: DIAL_RULE, dials: dialLines(dials) } } : {}),
    ...languageNote(c),
    private: {
      soul: soul ?? "(none — play from your public sheet)",
      ...(memory ? { memory } : {}),
      ...privateExtra,
    },
  };
}

/** The public persona (the contestant card): public fields only. Never soul, dealbreaker, memory, signals. */
export function characterPublicView(c: Character): Record<string, unknown> {
  return {
    name: c.name,
    age: c.age,
    bio: c.bio || undefined,
    ...(c.persona.traits.length ? { traits: c.persona.traits } : {}),
    ...(c.look.appearance ? { appearance: c.look.appearance } : {}),
    ...(c.pronouns ? { pronouns: c.pronouns } : {}),
    // Public details only: Go deeper's private two (baggage, what wins them over) stay with the character (publicExtras).
    ...(hasExtras(publicExtras(c.extras)) && Object.keys(extrasForPrompt(publicExtras(c.extras))).length ? { details: extrasForPrompt(publicExtras(c.extras)) } : {}),
    ...(c.thisWeek ? { this_week: c.thisWeek } : {}),
    ...(c.life && Object.keys(c.life.public).length ? { life_so_far: c.life.public } : {}),
  };
}

/** "Looks about late twenties": how old someone seems across a table, not a number off a profile. */
export function apparentAge(age: number): string {
  if (age >= 100) return "hard to place — somehow both young and very old";
  // Never "teens": every character is an adult, and the date's models must never be nudged toward minors.
  if (age < 20) return "about twenty";
  const decade = Math.floor(age / 10) * 10;
  const third = age % 10 <= 3 ? "early" : age % 10 <= 6 ? "mid" : "late";
  return `${third} ${({ 20: "twenties", 30: "thirties", 40: "forties", 50: "fifties", 60: "sixties", 70: "seventies", 80: "eighties", 90: "nineties" } as Record<number, string>)[decade] ?? "years"}`;
}

/**
 * The other person as a blind date actually meets them (M15): a name, how to refer to them, and what you can
 * see across the table. Not their bio, traits or want — on a blind date you learn those only when they tell
 * you, so a model handed the other's profile ends up reciting it ("A lighthouse keeper with eleven podcast
 * listeners?"). This is what each agent gets for "them"; the profile stays on the contestant card.
 */
export function characterBlindView(c: Character): Record<string, unknown> {
  return {
    name: c.name,
    pronouns: c.pronouns ?? "not given — use their name, or they/them",
    // Only what shows at a glance: their look, their style and signature item — never their job, hobbies or answers.
    what_you_can_see: [c.look.appearance, `looks ${apparentAge(c.age)}`, ...extrasVisible(c.extras ?? {})].filter(Boolean),
    // What they speak, when it isn't English: the two understand each other whatever each one speaks.
    ...(speaks(c) !== "en" ? { they_speak: `${languageName(speaks(c))} (you understand each other)` } : {}),
  };
}

const PRONOUN_WORDS: Record<string, RegExp> = {
  "he/him": /\b(he|him|his|himself)\b/i,
  "she/her": /\b(she|her|hers|herself)\b/i,
};

/**
 * #194: a hint, never a rule. When a sheet's own words (voice, bio, sample lines) call the character by pronouns other
 * than its own, say so: the show writes lines from the pronouns, so a conflicting voice note can leak into a date.
 * Words about someone else ("her ex") can trip it; that's why it warns instead of refusing.
 */
export function pronounWarnings(sheet: { pronouns?: string | null; voice?: string | null; bio?: string | null; extras?: CharacterExtras | null }): string[] {
  const own = sheet.pronouns;
  if (!own) return [];
  const fields: [string, string][] = [
    ["voice", sheet.voice ?? ""],
    ["bio", sheet.bio ?? ""],
    ["extras.lines", Object.values(sheet.extras?.lines ?? {}).join(" ")],
  ];
  const out: string[] = [];
  for (const [field, text] of fields) {
    if (!text) continue;
    if (PRONOUN_WORDS[own]?.test(text)) continue; // it uses their own pronouns too: likely about someone else
    const other = Object.keys(PRONOUN_WORDS).find((p) => p !== own && PRONOUN_WORDS[p].test(text));
    if (other) out.push(`${field} uses ${other} pronouns but the character's pronouns are ${own}. If that's about them, change one so their dates stay consistent.`);
  }
  return out;
}

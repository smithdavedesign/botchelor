import { randomUUID } from "node:crypto";
import { artStyleFrom, type ArtStyle } from "./art-style";
import { statusSql } from "./character-tags";
import { isCharacterTag } from "./character-tags-shared";
import { isStatus, type Status, type TagId } from "./tags";
import { guardStoryReply, parseStoryReply, storyModeTokens, storySpeech, type Beat } from "./narration";
import { hasDepth } from "./writing-style";
import { narratedTaste, sceneTold, type NarratedTaste } from "./narrated-taste";
import { soft } from "./soft";
import { practiceOf, type Practice } from "./companion-practice";
import { isAdmin } from "./admins";
import { adultProviderRouting, OPENROUTER_BASE_URL } from "./adult/mode";
import { ownNightNotes } from "./adult/memory";
import { adultKeys } from "./adult/settings";
import { track } from "./analytics";
import { portraitPathSql } from "./assets";
import { loadCharacter, type Character } from "./character";
import { lessonsForPrompt } from "./character-lessons";
import { chatLanguage, languagesIn, textedIn } from "./chat-language";
import { ClauseSplitter, spokenClause } from "./companion-live-shared";
import { REDRAW_PRESET_IDS, redrawAsk, redrawWords, redrawWordsProblem, type RedrawDirection } from "./redraw";
import { bibleFor, offCameraLines } from "./character-bible";
import { settleFeelings, temperamentOf, type Feelings } from "./feelings";
import { townTalkLines } from "./town-talk";
import { dueTownOpener, recordTownMeeting, townMeetLines, townMeetingFor, type TownMeeting } from "./town-meet";
import { broughtCue, helloOf, knownThreadSql, knownToSql, strangersIn, type ThreadBrought } from "./brought";
import { guardContextFor, guardFallback, replyGuard, type GuardHit } from "./character-guards";
import { asksAboutLastDate, AVOID_LINES, promptLayers, type CompanionPromptArgs, type PromptLayers, BUBBLE_MAX, companionBondLine, companionMessages, DEEP_TURNS, feelOf, jsonOf, MAX_BUBBLES, namesAnotherDate, reachedFor, RECENT_TURNS, repeatsEarlier, replyBubbles, replyLanguage, sceneReply, SHOW_CLOSE_CUE, SHOW_REDRAW_ASKS, tooCloseTo, worldRest, type PromptBrought, type PromptFollowUp, type PromptRecap, type PromptRoleplay, type PromptScene, type PromptTurn } from "./companion-prompt";
import { embedEpisodes, forgetThreadTalk, recallSfw, rememberSfw } from "./character-memories";
import { companionBondMarks, companionBondOf, companionBondSaid, NO_COMPANION_BOND } from "./companion-bond";
import { embedFacts, FACTS_EVERY, factsForPrompt, GUEST_FACTS_EVERY, leftOff, updateFacts, updateSummary } from "./companion-memory";
import { embedRecaps, recapsForPrompt, updateRecaps } from "./companion-recaps";
import { ledgerForPrompt } from "./companion-ledger";
import { ASKED_FOR_KIND, quietHoursFrom, saveQuietHours, switchFollowUps, switchTexts, type FollowUpsInput } from "./follow-up-texts";
import { askForText, noTextAsked, textMeOf, textMeOn, textMeSql, type TextMeRow } from "./text-me";
import type { LanguageCode } from "./language";
import { notePressure } from "./note-pressure";
import { saidAbroad, SAID_ABROAD_MS } from "./said-abroad";
import { forgetUnusedVoices, voiceUrl } from "./companion-voice";
import { companionPictures } from "./companion-picture";
import {
  COMPANION_GUEST_THREADS,
  COMPANION_MESSAGE_MAX,
  COMPANION_REPORT_REASONS,
  companionDateOpener,
  companionEligibleSql,
  companionNotice,
  companionOpen,
  companionStoryMode,
  chatDateLinks,
  datePhotoEpisode,
  isScenePlace,
  isTextTag,
  sceneLine,
  tagEpisode,
  textLink,
  type CompanionCharacterRef,
  type CompanionMessageView,
  type CompanionReportReason,
  type CompanionRoleplayView,
  type CompanionThreadView,
  type ReplyLength,
} from "./companion-shared";
import { CRISIS_RESOURCES, crisisIntent, type CrisisResources } from "./crisis";
import { HURT_RESOURCES_BRIEF } from "./help-lines";
import { CHILD_TOLD, HURT_REFUSED, KIND_LINE, tellsOfHurt, type HelpPlace } from "./hurt";
import { hurtAsChild, namesViolence, withoutHurtWords } from "./hurt-words";
import { resolveTerms, type TermsInput } from "./date-roleplays";
import type { Db } from "./db";
import type { BondMark } from "./bond";
import { activeNudge } from "./between-dates";
import { nextTimeFor, openOffers, type StoredOffers } from "./companion-offers";
import { castOpenerLines, castOpenerTag } from "./cast-opener";
import { threadDates } from "./chat-date-links";
import { openQuestion, type StoredQuestion } from "./character-question-fields";
import { textPhoto, type TextPhoto } from "./date-photo";
import { airedDatesOf, hasWatched, lastAiredDateOf, lastDateOf, privateTakeOf, type LastDate, type PrivateTake } from "./last-date";
import { LOCKED_PICTURE_KIND, lockedPictureEpisode, lockedPictureTextsOn } from "./locked-picture";
import { lockedPictureForPrompt } from "./locked-picture-texts";
import { DEFAULT_LOCALE, isLocale, type Locale } from "./i18n/locales";
import { tFor } from "./i18n/t-for";
import { msg, told, type Told, type Vars } from "./i18n/translate";
import { fallbackModel, getModel, openAICompatibleModel, type Model, type Usage } from "./model";
import { shortName } from "./names";
import { houseForPrompt } from "./house-texts";
import { reboundOf, reboundOpenerLines, reboundOpenerTag, reboundPromptLines } from "./rebound";
import { notify } from "./notifications";
import { loadHouseIds } from "./our-traffic";
import { recordServerError } from "./errors";
import { dateRoleplayById, premiseForYou, rolesOf, type RoleplayTerms } from "./roleplays";
import { DELETED_OWNER } from "./rules";
import { ageInNote, ageReaders, lineSaysMinor, type Said } from "./age-ask";
import { checkFamilyTalk } from "./safety";

import { showPersona } from "./persona";
import { GENERIC_OPENINGS, openedTerms } from "./scene-cards";
import { openingHasSides, resolveOpening } from "./scene-opening";
import { showCastIds } from "./season-cast";
import { companionStory } from "./story-state";
import { companionStoryOf, sceneKey } from "./companion-story";
import { showSheetFor } from "./companion-sheet";
import { companionTrackerOn } from "./companion-reader";
import { closeForMinor, declaredMinor, saidUnder18Sql, UNDER_18_MESSAGE } from "./minor-flags";
import { countCrisis, lineInCrisis, PG_REDIRECT } from "./step-in";
import { venue, venueName, type VenueId } from "./venues";
import { storedWorldWords } from "./world-words";
import { pronounSide, voiceSide } from "./voice-side";

export * from "./companion-shared";

/**
 * Companions (docs/companions.md): a person talks one to one with a character, in a thread of their own that remembers
 * them. The house cast, the show's own agent-made cast (characters.companion_open) and the person's own characters, never
 * someone else's. PG like the show, the AI notice at the start and every three hours, the self-harm protocol on every
 * message, and nothing said here ever reaches a date, a text or anyone's memory of the show, with one exception since
 * 2026-11-26 (David: "companion chats shape growth, owner's thread only"): the rolling notes of a character's maker's own
 * thread join that character's shared memory (lib/character-memories.ts), which its weekly lessons read.
 */

/* ------------------------------------------------ the switch ------------------------------------------------ */

export async function companionAllowed(
  db: Db,
  auth: { userId: string; authenticated: boolean } | null | undefined,
  env: Record<string, string | undefined> = process.env,
): Promise<boolean> {
  if (!auth?.authenticated) return false;
  if (companionOpen(env)) return true;
  return isAdmin(db, auth.userId);
}

/** A person's messages an hour and a day, across every companion (P2's plan sets the paid limits; this is abuse only). */
export const COMPANION_LIMITS = { perHour: 150, perDay: 800 };
/** Conversations opened an hour and a day: each new one draws a free opener (lib/companion-plan.ts doesn't count it). */
export const COMPANION_OPEN_LIMITS = { perHour: 30, perDay: 100 };
/**
 * Guests (no account, lib/companion-shared.ts) from one address, an HMAC of the IP (lib/limits.ts visitorKey): their
 * replies, and the conversations they open. A new cookie costs nothing, so the address is what holds a script back. Four
 * times one person's size since 2026-11-28 (lib/limits.ts SHARED_NETWORK_FACTOR): an office or a campus shares one address.
 */
export const COMPANION_GUEST_IP_LIMITS = { perHour: 25 * 4, perDay: 60 * 4 };
export const COMPANION_GUEST_OPEN_IP_LIMITS = { perHour: 8 * 4, perDay: 20 * 4 };

/**
 * A guest opening a conversation with this character: whether it's a new one (`fresh`), and why they can't (`block`, the
 * message to show, and `out`, what they've run out of) or null when they can. Going back to one they already have is
 * always fine; a new one needs replies left and room under COMPANION_GUEST_THREADS.
 */
export async function guestOpening(db: Db, userId: string, characterId: string, left: number): Promise<{ fresh: boolean; block: string | null; out: "replies" | "characters" | null }> {
  const { rows } = await db.query<{ mine: boolean; n: number }>(
    `select coalesce(bool_or(character_id = $2), false) as mine, count(*)::int as n from companion_threads t where user_id = $1 and ${knownThreadSql("t")}`,
    [userId, characterId],
  );
  const r = rows[0] ?? { mine: false, n: 0 };
  if (r.mine) return { fresh: false, block: null, out: null };
  if (left <= 0) return { fresh: true, block: "That's the free replies without an account. A free account keeps the conversation going, with anyone.", out: "replies" };
  if (r.n >= COMPANION_GUEST_THREADS) {
    return { fresh: true, block: `Without an account you can talk with ${COMPANION_GUEST_THREADS} characters. A free account opens everyone.`, out: "characters" };
  }
  return { fresh: true, block: null, out: null };
}
/** A new session: back after this long, the AI notice goes in again. */
export const NOTICE_IDLE_MINUTES = 30;
/** And every this many hours of talking (New York GBL Art. 47 asks for at least every three). */
export const NOTICE_EVERY_HOURS = 3;

/* ------------------------------------------------ the model ------------------------------------------------ */

/**
 * The companions' writer: DeepSeek V4.1 Flash on OpenRouter (about $0.0004 a message), never the show's free quota. On
 * the same people and judge it beat V3.1, the writer before it, on every score and in a third of the time
 * (docs/companion-quality.md, 2026-12-27).
 */
export const COMPANION_DEFAULT_MODEL = "deepseek/deepseek-v4.1-flash-1214";

/**
 * OpenRouter with the saved key (After Dark's, on the reviewed hosts that don't keep prompts), falling back to the show's
 * model when it's down; the show's model alone where there's no key (a dev machine, the tests).
 */
export async function companionModel(db: Db, env: Record<string, string | undefined> = process.env): Promise<Model> {
  const primary = await companionWriter(db, env);
  return primary ? fallbackModel(primary, getModel()) : getModel();
}

/**
 * The companions' writer alone, with nothing behind it: OpenRouter with the saved key, or null where there's none. A
 * reply puts the show's model behind it (companionModel); the words of a character's world (lib/world-words.ts) don't,
 * so a failed call there means no words, never a call on the show's model.
 */
export async function companionWriter(db: Db, env: Record<string, string | undefined> = process.env, leash: { timeoutMs?: number; retryDelaysMs?: number[]; thinks?: boolean } = {}): Promise<Model | null> {
  const { openrouter } = await adultKeys(db).catch(() => ({ openrouter: null }));
  if (!openrouter) return null;
  return openAICompatibleModel({
    baseUrl: OPENROUTER_BASE_URL,
    apiKey: openrouter,
    model: env.COMPANION_MODEL?.trim() || COMPANION_DEFAULT_MODEL,
    // With the show's model behind it (25 s, then its own fallback's 25 s), a reply answers inside Cloudflare's 100 s.
    timeoutMs: leash.timeoutMs ?? 30_000,
    retryDelaysMs: leash.retryDelaysMs ?? [1_500],
    extraBody: companionCallBody(env, leash.thinks),
  });
}

/**
 * What every call to the companions' writer carries: its cost counted, the reviewed hosts only, and no thinking first
 * (the newer models think by default, which a reply that should come in a second or two can't wait for). `thinks`: for a
 * question that has to be answered right (lib/age-ask.ts).
 */
export const companionCallBody = (env: Record<string, string | undefined> = process.env, thinks = false): Record<string, unknown> => ({
  usage: { include: true },
  provider: adultProviderRouting(env),
  reasoning: { effort: thinks ? "medium" : "none" },
});

let modelForTests: Model | null = null;
/** Tests script the companion's model (lib/model.ts setModelForTests covers the fallback). */
export function setCompanionModelForTests(model: Model | null): void {
  modelForTests = model;
}
const modelFor = async (db: Db): Promise<Model> => modelForTests ?? companionModel(db);
/**
 * Who draws a reply's ideas for what to say (lib/companion-ideas.ts): the companions' writer alone, never the show's
 * model behind it (no writer, no ideas); the scripted model in tests.
 */
export async function companionIdeasWriter(db: Db): Promise<Model | null> {
  return modelForTests ?? companionWriter(db);
}
/**
 * Who writes a text the character starts (draftFirstText): the same writer alone, on a short leash. When it's down
 * nothing is written, and whoever asked knows what then (the hourly pass tries again, lib/follow-up-texts-pass.ts; a
 * brought character's first text is a written one, lib/brought-hello.ts).
 */
export async function followUpWriter(db: Db, timeoutMs = 20_000): Promise<Model | null> {
  return modelForTests ?? companionWriter(db, process.env, { timeoutMs, retryDelaysMs: [] });
}

/* ---------------------------------------------- who can be one ---------------------------------------------- */

/** Whether this person may talk with this character: a public house character, one of the show's open cast, or their own. */
export async function companionEligible(db: Db, userId: string, characterId: string): Promise<boolean> {
  const { rows } = await db.query(
    `select 1 from characters c where c.id = $1 and ${companionEligibleSql("c", "$2", "$3")}`,
    [characterId, userId, DELETED_OWNER],
  );
  return rows.length > 0;
}

/**
 * Opens the show's own agent-made cast (lib/recast.ts: made over MCP by our own agents, linked to an admin's account:
 * lib/our-traffic.ts loadHouseIds) as companions. Never an outside agent's character: its maker never agreed to it, and a
 * client's name or user agent proves nothing (SEC-4). `dryRun` counts without opening.
 * Returns how many it opened (or would).
 */
export async function openOurAgentCast(db: Db, opts: { dryRun?: boolean } = {}): Promise<number> {
  const ours = await loadHouseIds(db);
  const where = `created_via = 'mcp' and not is_house and owner_id = any($1::text[]) and owner_id <> $2 and visibility <> 'private' and not companion_open`;
  if (opts.dryRun) return (await db.query<{ n: number }>(`select count(*)::int as n from characters where ${where}`, [ours, DELETED_OWNER])).rows[0]?.n ?? 0;
  return (await db.query(`update characters set companion_open = true where ${where} returning id`, [ours, DELETED_OWNER])).rows.length;
}

/* ------------------------------------------------ the threads ------------------------------------------------ */

type ThreadRow = {
  id: string;
  user_id: string;
  character_id: string;
  last_at: string;
  notice_at: string | null;
  paused_at: string | null;
  /** They've said they're under 18, here or anywhere (lib/minor-flags.ts): every chat of theirs is closed. */
  closed?: boolean;
  reply_length: ReplyLength;
  /** True until the person turns this character's texts on ("Hear from" on a verdict card, or the thread's Settings). */
  muted_proactive: boolean;
  /** Under that switch: it may ask how a plan they mentioned went (lib/follow-up-texts.ts). */
  follow_up_texts?: boolean;
  /** Whether the character may quote this person's texts on the show, unsigned (lib/viewer-quotes.ts). */
  quote_ok?: boolean;
  /** Where the two last met in the walkable town (lib/town-meet.ts), at what time of day, when, and as which character of theirs. */
  met_venue?: string | null;
  met_phase?: string | null;
  met_as?: string | null;
  met_at?: string | null;
  summary: string | null;
  scene: VenueId | null;
  /** The scene's roleplay (`first` is YOU or the character's id); null without one, and always null while texting. */
  roleplay: RoleplayTerms | null;
  /**
   * How a scene with no roleplay opens, when the person chose (lib/scene-opening.ts): one of the generic openings (the
   * person is {a}) or a sentence they wrote. A roleplay's own is in its terms. Null otherwise, and while texting.
   */
  opening: string | null;
  /** The scene's roleplay's story (lib/companion-story.ts StoredStory), and its continuity sheet (lib/companion-sheet.ts). */
  story?: unknown;
  tracker?: unknown;
  /** Practising a language in this thread (lib/companion-practice.ts): { lang, level, from }, or null. */
  practice?: unknown;
  /** The language they read the site in (lib/i18n/locales.ts), or null when no page has said (lib/chat-language.ts). */
  lang?: string | null;
  /** The person brought this character from another app to carry on with (lib/brought.ts), and when its first text was last asked for. */
  brought?: ThreadBrought | null;
  hello_at?: string | Date | null;
};

export type CompanionFail = Told & { ok: false; status: number; error: string; crisis_resources?: CrisisResources; /** Who can help somebody who was hurt (lib/hurt.ts), with a message about it that can't go in. */ hurt_resources?: CrisisResources };
const fail = (status: number, error: string, of: string, slots?: Vars): CompanionFail => ({ ok: false, status, error, ...told({ of, with: slots }) });
const NOT_FOUND = fail(404, "not_found", msg("Not found."));

/** The language they read the site in, for the writer: null for English, or when no page has said. */
const readsIn = (t: Pick<ThreadRow, "lang">): Locale | null => (isLocale(t.lang) && t.lang !== DEFAULT_LOCALE ? t.lang : null);

async function ownThread(db: Db, userId: string, threadId: string): Promise<ThreadRow | null> {
  const { rows } = await db.query<ThreadRow>(
    `select id, user_id, character_id, last_at, notice_at, paused_at, ${saidUnder18Sql("$2::text")} as closed, reply_length, muted_proactive, follow_up_texts, quote_ok, met_venue, met_phase, met_as, met_at, summary, scene, roleplay, opening, story, tracker, practice, lang, brought, hello_at from companion_threads t where id = $1 and user_id = $2 and ${knownThreadSql("t")}`,
    [threadId, userId],
  );
  return rows[0] ?? null;
}

/**
 * What a model-written reply records about how it was made (docs/PRDs/lifelike-characters.md, "What every reply logs"):
 * the provider's token counts summed over its draws, the estimated size of each layer of the last prompt, and the
 * guards that sent a draw back. Numbers and guard names only, never a word of the prompt or the reply.
 */
export type ReplyMeta = { in: number; cached: number; out: number; draws: number; layers: PromptLayers | null; guards: GuardHit[] };
export function replyMeta(usage: readonly Usage[], layers: PromptLayers | null, guards: readonly GuardHit[]): ReplyMeta {
  return {
    in: usage.reduce((n, u) => n + (u.input || 0), 0),
    cached: usage.reduce((n, u) => n + (u.cachedInput || 0), 0),
    out: usage.reduce((n, u) => n + (u.output || 0) + (u.thinking || 0), 0),
    draws: usage.length,
    layers,
    guards: [...guards],
  };
}

/** How the character felt with its latest reply in a thread (companion_messages.feelings), leaving out `skip` (a redraw's own). */
async function lastFeelings(db: Db, threadId: string, skip: readonly string[]): Promise<Feelings | null> {
  const r = await db
    .query<{ feelings: Feelings | null }>(
      `select feelings from companion_messages where thread_id = $1 and role = 'character' and replaced_by is null and feelings is not null and not (id = any($2::text[])) order by created_at desc, id desc limit 1`,
      [threadId, [...skip]],
    )
    .catch(soft("companion: feelings", { rows: [] as { feelings: Feelings | null }[] }));
  return r.rows[0]?.feelings ?? null;
}

async function addMessage(
  db: Db,
  threadId: string,
  role: "user" | "character" | "system",
  text: string,
  at: Date,
  extra: {
    model?: string | null;
    cost?: number | null;
    scene?: VenueId | null;
    action?: string | null;
    marker?: "scene" | "texting";
    roleplay?: string | null;
    onCall?: boolean;
    offers?: StoredOffers | StoredQuestion | null;
    /** A photo message (lib/date-photo.ts): where it's drawn; `text` is then its alt text. */
    photoUrl?: string | null;
    /** The date a written text is about (companion_messages.episode_id): only ever from its tag (writeText), never a reply's. */
    episodeId?: string | null;
    /** "story": a scene reply written as prose (lib/narration.ts story mode); `text` is its paragraphs, a blank line between them. */
    form?: "story" | null;
    /** The message's own id, when the caller needs it before the row exists (a reply's first message names its draw). */
    id?: string;
    /** The draw it belongs to (companion_messages.draw): the id of the reply's first message. Only a model-written reply has one. */
    draw?: string | null;
    /** How the character felt with this reply (companion_messages.feelings, lib/feelings.ts): a reply's first message only. */
    feelings?: Feelings | null;
    /** A model-written reply's numbers (companion_messages.prompt_meta, replyMeta): tokens, layer sizes, guards. Never words. */
    promptMeta?: ReplyMeta | null;
    /** It tells of somebody being hurt, or answers that (lib/hurt.ts). */
    painful?: boolean;
  } = {},
): Promise<string> {
  const id = extra.id ?? randomUUID();
  await db.query(
    `insert into companion_messages (id, thread_id, role, text, model, cost, created_at, scene, action, marker, roleplay, on_call, offers, via, media_url, episode_id, form, draw, prompt_meta, feelings, painful) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14, $15, $16, $17, $18, $19::jsonb, $20::jsonb, $21)`,
    [id, threadId, role, text, extra.model ?? null, extra.cost ?? null, at.toISOString(), extra.scene ?? null, extra.action ?? null, extra.marker ?? null, extra.roleplay ?? null, extra.onCall === true, extra.offers ? JSON.stringify(extra.offers) : null, extra.photoUrl ? "photo" : "text", extra.photoUrl ?? null, extra.episodeId ?? null, extra.form ?? null, extra.draw ?? null, extra.promptMeta ? JSON.stringify(extra.promptMeta) : null, extra.feelings ? JSON.stringify(extra.feelings) : null, extra.painful === true],
  );
  return id;
}

/** Written lines, cleaned and kept only when every one passes the PG line and the crisis list (null otherwise). */
export function writtenLines(raw: readonly string[]): string[] | null {
  const lines = raw
    .map((l) => clean(l).slice(0, BUBBLE_MAX))
    .filter(Boolean)
    .slice(0, MAX_BUBBLES);
  return lines.length && lines.every((l) => checkFamilyTalk(l).ok && !crisisIntent(l)) ? lines : null;
}

/** The language a chat is in, and the character's last texts in it. */
type Talk = { lang: LanguageCode; before: string[] };
/** From the person's own messages (lib/chat-language.ts); English while they practise another. */
async function talkIn(db: Db, t: Pick<ThreadRow, "id" | "lang" | "practice">): Promise<Talk> {
  if (t.practice) return { lang: DEFAULT_LOCALE, before: [] };
  const { rows } = await db.query<{ role: string; text: string }>(
    `select role, text from companion_messages where thread_id = $1 and role <> 'system' and via <> 'photo' and replaced_by is null and (role = 'user' or not painful) order by created_at desc, id desc limit $2`,
    [t.id, 2 * RECENT_TURNS],
  );
  const said = (role: string) => rows.flatMap((r) => (r.role === role ? [r.text] : [])).toReversed();
  const lang = chatLanguage(said("user"), readsIn(t));

  return { lang, before: said("character").filter((text) => textedIn(text)?.lang === lang).slice(-4) };
}

/** Written lines in a chat's language (lib/said-abroad.ts), or null when they couldn't be said in it. */
async function saidIn(db: Db, talk: Talk, who: Pick<Character, "name" | "pronouns">, lines: string[]): Promise<string[] | null> {
  if (talk.lang === DEFAULT_LOCALE) return lines;
  const writer = await followUpWriter(db, SAID_ABROAD_MS);
  const said = writer && (await saidAbroad(lines, talk.lang, who, writer, talk.before));

  return said && writtenLines(said);
}

/** For the counts: the language of a text, left out when it's English. */
const notEnglish = (lang: LanguageCode): LanguageCode | undefined => (lang === DEFAULT_LOCALE ? undefined : lang);

/**
 * Puts a written text (no model) in a thread as the character's: its bubbles, all with `tag`, the offers on the first,
 * and its photo (lib/date-photo.ts) as a message of its own right after the first bubble, the way a person sends one:
 * "back from the date with Nell", the picture, then the rest. A text about a date (its tag names one) is written with
 * that date's id on every row. Returns the bubbles' ids (the photo's isn't one).
 */
async function writeText(db: Db, threadId: string, now: Date, o: { lines: readonly string[]; tag: string; offers?: StoredOffers | StoredQuestion | null; photo?: TextPhoto | null; drawn?: PostFromCharacterArgs["drawn"] }): Promise<string[]> {
  const ids: string[] = [];
  let n = 0;
  // The date the text is about, when its tag names one (lib/companion-shared.ts tagEpisode): the key every bubble carries.
  const episodeId = tagEpisode(o.tag);
  for (const [i, text] of o.lines.entries()) {
    ids.push(await addMessage(db, threadId, "character", text, tick(now, ++n), { action: o.tag, offers: i === 0 ? (o.offers ?? null) : null, episodeId, ...(i === 0 ? o.drawn : {}) }));
    if (i === 0 && o.photo) await addMessage(db, threadId, "character", clean(o.photo.alt).slice(0, BUBBLE_MAX), tick(now, ++n), { action: o.tag, photoUrl: o.photo.url, episodeId });
  }
  await db.query(`update companion_threads set last_at = $2 where id = $1`, [threadId, tick(now, n + 1).toISOString()]);
  return ids;
}

/** Messages that follow one another in a reply are a millisecond apart, so they always sort in the order said. */
const tick = (d: Date, n: number) => new Date(d.getTime() + n);

/** The notice is due at a conversation's start, back after NOTICE_IDLE_MINUTES, and every NOTICE_EVERY_HOURS. */
export function noticeDue(t: Pick<ThreadRow, "notice_at" | "last_at">, now: Date): boolean {
  if (!t.notice_at) return true;
  if (now.getTime() - new Date(t.last_at).getTime() >= NOTICE_IDLE_MINUTES * 60_000) return true;
  return now.getTime() - new Date(t.notice_at).getTime() >= NOTICE_EVERY_HOURS * 3_600_000;
}

export async function putNotice(db: Db, t: ThreadRow, name: string, now: Date): Promise<void> {
  await addMessage(db, t.id, "system", companionNotice(name), now);
  await db.query(`update companion_threads set notice_at = $2 where id = $1`, [t.id, now.toISOString()]);
  t.notice_at = now.toISOString();
}

const OPENER_CUE =
  "(They've just started talking with you for the first time. Open the conversation your way: say hi like yourself, and something only you would say. Don't ask more than one question.)";

/**
 * What a prompt is told of a character its person brought here to text with (lib/brought.ts), null in every other
 * thread: where the two left off, and whether it has been on a date here since (`dated`).
 */
const broughtFor = async (db: Db, t: Pick<ThreadRow, "id" | "brought">, dated: boolean): Promise<PromptBrought | null> =>
  t.brought ? { left: await leftOff(db, t.id), strangers: strangersIn(t.brought), settled: dated } : null;

/** The person's side of a scene's roleplay (RoleplayTerms.first when they play the first role). */
export const ROLEPLAY_YOU = "you";

/** A scene's roleplay from the person's side, for the page: the premise with "you" in it, and who plays whom. */
export function roleplayView(rp: RoleplayTerms, characterName: string): CompanionRoleplayView {
  const { mine, theirs } = rolesOf(rp, ROLEPLAY_YOU);
  return { id: rp.id, title: rp.title, icon: rp.icon, premise: premiseForYou(rp.premise, rp.first === ROLEPLAY_YOU ? "a" : "b", characterName), you_play: mine, they_play: theirs };
}

/**
 * The same from the character's side, for its prompt: its name in the premise, the person as "your scene partner". One
 * of the show's own brings its scene card the same way (lib/scene-cards.ts): how it starts, where it can go, its tone,
 * and what the character's own role wants, never the person's. The opening is the one stored with the terms, else one
 * of the card's three by `threadId`, so the same thread's scene always opens the same way.
 */
export function promptRoleplay(rp: RoleplayTerms, characterName: string, threadId = ""): PromptRoleplay {
  const [person, own] = rp.first === ROLEPLAY_YOU ? ["{a}", "{b}"] : ["{b}", "{a}"];
  const fromTheirSide = (text: string) => fromCharacterSide(text, person, own, characterName);
  const { mine, theirs } = rolesOf(rp, ROLEPLAY_YOU);
  const card = dateRoleplayById(rp.id)?.card ?? null;
  const opening = openedTerms(rp, threadId).opening ?? null;
  return {
    title: rp.title,
    premise: fromTheirSide(rp.premise),
    you_play: theirs,
    they_play: mine,
    ...(card ? { card: { setup: fromTheirSide(card.setup), want: fromTheirSide(card.wants[own === "{a}" ? 0 : 1]), beats: card.beats.map(fromTheirSide), tone: card.tone } } : {}),
    ...(opening ? { opening: promptOpening(opening, person, own, characterName) } : {}),
  };
}

/** A premise's or a card's text from the character's side: its own name in its place, the person as "your scene partner". */
function fromCharacterSide(text: string, person: string, own: string, characterName: string): string {
  return text
    .replaceAll(own, shortName(characterName))
    .replaceAll(`${person}'s`, "your scene partner's")
    .replaceAll(person, "your scene partner")
    .replace(/(^|[.!?]\s+)your scene partner/g, (_m, lead: string) => `${lead}Your scene partner`);
}

/**
 * An opening for the opener's cue. One of ours (a card's, a generic one) names {a} and {b} and reads from the
 * character's side. One the person wrote (lib/scene-opening.ts, checked before it was stored) is their own sentence,
 * usually from where they stand ("I'm halfway through a crossword when…"), so it's quoted as theirs.
 */
function promptOpening(opening: string, person: string, own: string, characterName: string): string {
  if (openingHasSides(opening)) return fromCharacterSide(opening, person, own, characterName);
  return `(as your scene partner wrote it, so "I" and "me" in it are them) ${JSON.stringify(opening)}`;
}

/** A scene's place for the prompt: its name and its stage direction (lib/venues.ts), and its roleplay if any. */
const promptScene = (t: Pick<ThreadRow, "id" | "scene" | "roleplay">, characterName: string): PromptScene | null =>
  t.scene ? { name: venueName(t.scene), prompt: venue(t.scene).prompt, roleplay: t.roleplay ? promptRoleplay(t.roleplay, characterName, t.id) : null } : null;

const OPENS = (opening: string | null | undefined) =>
  opening ? ` It opens like this: ${opening} Play your own part of that; whatever your scene partner does in it is theirs to play.` : "";

/**
 * The user turn that has the character open a scene (in its roleplay, when there's one, on its opening when it has
 * one). An opening can have the person doing something too: that part stays theirs, as everything they do in a scene is.
 * `opening`: the one chosen for a scene with no roleplay, already from the character's side.
 */
const sceneCue = (place: VenueId, roleplay: Pick<PromptRoleplay, "title" | "opening"> | null = null, opening: string | null = null) =>
  roleplay
    ? `(You've both just got to ${venue(place).prompt}, and the roleplay "${roleplay.title}" starts now.${OPENS(roleplay.opening)} Open it in character: what you do and say as you get there, setting up the story and playing off the place. Don't ask more than one question.)`
    : `(You've both just got to ${venue(place).prompt}.${OPENS(opening)} Open the scene: what you do and say as you get there, playing off the place. Don't ask more than one question.)`;

/** The cue that opens the thread's scene as it stands: its roleplay's opening, or the one chosen for a scene without one. */
const openerCue = (t: Pick<ThreadRow, "id" | "scene" | "roleplay" | "opening">, characterName: string): string =>
  sceneCue(
    t.scene!,
    t.roleplay ? promptRoleplay(t.roleplay, characterName, t.id) : null,
    // A scene with no roleplay: the person is {a} in a generic opening, as the picker showed it to them.
    !t.roleplay && t.opening ? promptOpening(t.opening, "{a}", "{b}", characterName) : null,
  );

/** The user turn that has the character text first once a scene is over (asked for over MCP; the chat waits for the person). */
const TEXTING_CUE = "(The scene's over and you're both back to texting. Pick the conversation up your way, in a line or two.)";

const CLOSED = fail(403, "adults_only", UNDER_18_MESSAGE);

/** A thread that isn't theirs, or isn't there: for someone who said they're under 18 (whose threads are deleted), say why. */
async function missing(db: Db, userId: string): Promise<CompanionFail> {
  return (await declaredMinor(db, userId)) ? CLOSED : NOT_FOUND;
}

/**
 * Starts (or finds) this person's thread with a character. A new one opens with the AI notice and the character's
 * first message (left out if the model is down: the person can say hi first). `opener: false` (postFromCharacter):
 * the notice only, since the character's first words are about to be written without the model.
 */
export async function openThread(
  db: Db,
  userId: string,
  characterId: string,
  now: Date = new Date(),
  opts: { opener?: boolean; met?: TownMeeting | null; /** The page's language. */ lang?: Locale } = {},
): Promise<{ ok: true; thread_id: string; resumed: boolean } | CompanionFail> {
  if (!(await companionEligible(db, userId, characterId))) return NOT_FOUND;
  if (await declaredMinor(db, userId)) return CLOSED;
  // Walked up to in town (lib/town-meet.ts): only where the character really is now; anything else opens as a text thread.
  const met = opts.met ? await townMeetingFor(db, characterId, opts.met, now).catch(soft("companion: town meeting", null)) : null;
  const existing = (await db.query<{ id: string; met_at: string | null; lang: string | null }>(`select id, met_at, lang from companion_threads where user_id = $1 and character_id = $2`, [userId, characterId])).rows[0];
  if (existing) {
    if (opts.lang && opts.lang !== existing.lang) await db.query(`update companion_threads set lang = $2 where id = $1`, [existing.id, opts.lang]);
    if (met) {
      // Someone back in town after a while is greeted where they stand, in written lines (no model call).
      const written = dueTownOpener(existing.met_at, now) ? writtenLines(met.opener) : null;
      await recordTownMeeting(db, existing.id, userId, { ...met, as: opts.met?.as }, now);
      const there = written && (await ownThread(db, userId, existing.id));
      const who = there && (await loadCharacter(db, characterId));
      const lines = written && there && who ? ((await saidIn(db, await talkIn(db, there), who, written)) ?? written) : null;
      if (lines) await writeText(db, existing.id, now, { lines, tag: `town:${now.toISOString().slice(0, 10)}-${met.place}` }).catch(soft("companion: town opener", [] as string[]));
    }
    return { ok: true, thread_id: existing.id, resumed: true };
  }
  const character = await loadCharacter(db, characterId);
  if (!character) return NOT_FOUND;
  const id = randomUUID();
  const created = await db.query<{ id: string }>(
    // Opened by the character, with no page to say: the language of the chat they were last in.
    `insert into companion_threads (id, user_id, character_id, created_at, last_at, lang)
     values ($1, $2, $3, $4, $4, coalesce($5, (select lang from companion_threads where user_id = $2 and lang is not null order by last_at desc limit 1)))
     on conflict (user_id, character_id) do nothing returning id`,
    [id, userId, characterId, now.toISOString(), opts.lang ?? null],
  );
  if (!created.rows.length) {
    const raced = (await db.query<{ id: string }>(`select id from companion_threads where user_id = $1 and character_id = $2`, [userId, characterId])).rows[0];
    return { ok: true, thread_id: raced!.id, resumed: true };
  }
  const t = (await ownThread(db, userId, id))!;
  await putNotice(db, t, character.name, now);
  // Met in town: they open with where they are and what they're doing, written (lib/town-now.ts townOpener).
  const greeting = met ? writtenLines(met.opener) : null;
  const townLines = greeting && ((await saidIn(db, await talkIn(db, t), character, greeting)) ?? greeting);
  if (met) await recordTownMeeting(db, id, userId, { ...met, as: opts.met?.as }, now);
  if (townLines && opts.opener !== false) {
    await writeText(db, id, tick(now, 1), { lines: townLines, tag: `town:${now.toISOString().slice(0, 10)}-${met!.place}` });
    track("companion_text", { kind: "town_opener", bubbles: townLines.length });
  } else if (opts.opener !== false) {
    // Someone else's cast character with an aired date opens with it, written (lib/cast-opener.ts); anyone else the old way.
    // In the week after it was sent home (lib/rebound.ts) it opens from there; else with its last aired date.
    const told =
      character.ownerId !== userId &&
      ((await reboundOpener(db, t, character, now).catch(soft("companion: rebound opener", false))) || (await castOpener(db, t, character, now).catch(() => false)));
    if (!told) {
      const said = await speak(db, t, character, tick(now, 1), { cue: OPENER_CUE }).catch(() => null);
      // The 2026-11-28 simulation: with the model down the companion said nothing, so a first visit was a blank thread.
      // Its creator's own hello (extras.lines.hello, a card's first_mes on import) opens instead, written, no model call.
      const hello = !said?.ok && typeof character.extras?.lines?.hello === "string"
        ? writtenLines([character.extras.lines.hello.replace(/\{\{\s*user\s*\}\}/gi, "you").replace(/\{\{\s*char\s*\}\}/gi, shortName(character.name))])
        : null;
      if (hello) await writeText(db, t.id, tick(now, 1), { lines: hello, tag: `hello:${character.id}` }).catch(() => null);
    }
  }
  return { ok: true, thread_id: id, resumed: false };
}

/**
 * The cast's opener (lib/cast-opener.ts): the character's last aired date in its own words, with the date's snapshot
 * (lib/date-photo.ts) and, under the last bubble, the link to watch it. False when there is nothing to tell (no aired
 * date, the switch is off, or a line failed the PG check), and then the model writes the hello as before.
 */
async function castOpener(db: Db, t: ThreadRow, character: Character, now: Date): Promise<boolean> {
  if (!companionDateOpener()) return false;
  const last = await lastAiredDateOf(db, character.id);
  if (!last) return false;
  const lines = writtenLines(castOpenerLines(character.name, last, tFor(readsIn(t) ?? DEFAULT_LOCALE)));
  if (!lines) return false;
  await writeText(db, t.id, now, { lines, tag: castOpenerTag(last.episodeId), photo: textPhoto({ id: last.episodeId, names: last.names, venue: last.venueId, at: last.at }) });
  track("companion_text", { kind: "opener", bubbles: lines.length, lang: readsIn(t) ?? undefined });
  return true;
}

/** A suitor's lines about the person's private season (lib/your-season.ts), read late: that module texts through this one. */
const seasonLinesFor = (db: Db, userId: string, characterId: string, now: Date): Promise<string[]> =>
  import("./your-season").then((m) => m.seasonPromptLines(db, userId, characterId, now)).catch(soft("companion: your season", [] as string[]));

/**
 * The rebound's opener (lib/rebound.ts): a thread opened in the week after the character was sent home starts there,
 * written. False outside that week, when a line fails the PG check or when it can't be said in the language they read the
 * site in, and the usual opener follows.
 */
async function reboundOpener(db: Db, t: ThreadRow, character: Character, now: Date): Promise<boolean> {
  const r = await reboundOf(db, character.id, now);
  if (!r) return false;
  const written = writtenLines(reboundOpenerLines(character.name, r));
  if (!written) return false;
  const talk = await talkIn(db, t);
  const lines = await saidIn(db, talk, character, written);
  if (!lines) return false;
  await writeText(db, t.id, now, { lines, tag: reboundOpenerTag(r.heldOn) });
  track("companion_text", { kind: "rebound", bubbles: lines.length, lang: notEnglish(talk.lang) });
  return true;
}

/** This person's thread with a character, if they have one. */
export async function threadIdFor(db: Db, userId: string, characterId: string): Promise<string | null> {
  const { rows } = await db.query<{ id: string }>(`select id from companion_threads where user_id = $1 and character_id = $2`, [userId, characterId]);
  return rows[0]?.id ?? null;
}

export type PostFromCharacterArgs = {
  userId: string;
  characterId: string;
  /** What the character says, in its own voice, already written: one to MAX_BUBBLES bubbles, in English or in the chat's language. */
  lines: readonly string[];
  now?: Date;
  /** What kind of text this is (`after_date`, …): analytics and the tag's prefix. */
  kind: string;
  /** The tag kept on the message (lib/companion-shared.ts TEXT_TAG, e.g. `after_date:<episode id>`): a thread gets it once. */
  dedupeKey: string;
  /**
   * The chips under the text (lib/companion-offers.ts), or a question's answer box (lib/character-question-fields.ts):
   * kept on its first bubble, shown while open.
   */
  offers?: StoredOffers | StoredQuestion | null;
  /** A photo from the date the text is about (lib/date-photo.ts textPhoto): one message of its own, after the first bubble. */
  photo?: TextPhoto | null;
  /** What the notification says in place of the first line, when that line should stay off a locked phone's screen. */
  notice?: string;
  /** When a model wrote the lines (draftFirstText): which, and what it cost, kept on the first bubble like a reply's. */
  drawn?: { model: string | null; cost: number | null };
  /** The language of the page they asked for the text on. A job has none. */
  lang?: Locale;
};

/**
 * The one way a character texts its person first, safe to call from a job or a route (docs/companions.md, "Texts from
 * your own character"): the person must be able to talk with the character (companionEligible); the thread is found or
 * started without the model's opener; a paused thread (the crisis resources are up) is never written into; the AI
 * notice goes in first when due (New York GBL Art. 47 / SB 243 are evaluated here, not only on the person's input); the
 * lines are kept as the character's, each under the PG line and the crisis list, tagged with `dedupeKey`, and the
 * person is told (kind character_texted_you: inbox, push, an email at once). Free: nothing counts against the free
 * replies or a guest's, like the opener. Returns what was written, or null when nothing was: not eligible, paused, a
 * line failed, or the thread already has this tag.
 */
export async function postFromCharacter(db: Db, args: PostFromCharacterArgs): Promise<{ threadId: string; messageId: string } | null> {
  const now = args.now ?? new Date();
  if (!isTextTag(args.dedupeKey)) throw new Error(`postFromCharacter: dedupeKey must read <kind>:<ref>, got ${JSON.stringify(args.dedupeKey)}`);
  const written = writtenLines(args.lines);
  if (!written) return null;
  if (!(await companionEligible(db, args.userId, args.characterId))) return null;
  const character = await loadCharacter(db, args.characterId);
  if (!character) return null;
  const opened = await openThread(db, args.userId, args.characterId, now, { opener: false, lang: args.lang });
  if (!opened.ok) return null;
  const t = await ownThread(db, args.userId, opened.thread_id);
  if (!t || t.paused_at) return null;
  const sentAlready = async () => (await db.query(`select 1 from companion_messages where thread_id = $1 and action = $2 limit 1`, [t.id, args.dedupeKey])).rows.length > 0;
  if (await sentAlready()) return null;
  const talk = await talkIn(db, t);
  // One a model wrote is in it already.
  const said = args.drawn ? written : await saidIn(db, talk, character, written);
  // That takes a second or more, in which another press of the same button may have sent it.
  if (talk.lang !== DEFAULT_LOCALE && (await sentAlready())) return null;
  const lines = said ?? written;
  const noticed = noticeDue(t, now);
  if (noticed) await putNotice(db, t, character.name, now);
  // Texting lines, whatever the thread is doing: a text arrives between scenes, never inside one. The offers ride the first.
  const ids = await writeText(db, t.id, now, { lines, tag: args.dedupeKey, offers: args.offers, photo: args.photo, drawn: args.drawn });
  // On Telegram too, for a person who linked it (lib/telegram.ts): best effort, the text is here either way.
  await import("./telegram")
    .then((m) => m.telegramTextFromCharacter(db, { userId: args.userId, threadId: t.id, name: character.name, kind: args.kind, lines, notice: noticed, photo: Boolean(args.photo), cover: args.notice }))
    .catch(soft("companion: text on telegram", false));
  // And on Discord, for a person who linked that (lib/discord-app.ts), the same way.
  await import("./discord-app")
    .then((m) => m.discordTextFromCharacter(db, { userId: args.userId, threadId: t.id, name: character.name, lines, notice: noticed, photo: Boolean(args.photo), kind: args.kind, private: args.notice !== undefined }))
    .catch(soft("companion: text on discord", false));
  const name = shortName(character.name);
  await notify(db, args.userId, {
    kind: "character_texted_you",
    // i18n-ok: a kept notification is in English, like all of them (docs/i18n.md).
    title: `💬 ${name} texted you`,
    body: args.notice ?? lines[0],
    link: `/companion/${t.id}`,
    // A locked picture's other line offers what an email can't show (lib/locked-picture.ts).
    texted: { name, lines: args.kind === LOCKED_PICTURE_KIND ? lines.slice(0, 1) : lines, notice: args.notice, photo: Boolean(args.photo), asked: args.kind === ASKED_FOR_KIND },
  });
  track("companion_text", { kind: args.kind, bubbles: lines.length, photo: args.photo ? true : undefined, lang: said ? notEnglish(talk.lang) : undefined });
  return { threadId: t.id, messageId: ids[0] };
}

/** The thread as its page shows it: the messages (a redrawn reply's earlier draw left out) and its settings. */
/**
 * The thread as its page shows it. `told`: this view answers a reply the character just gave (a message, a redraw,
 * Continue, a scene's opening), so a level reached by it is said once, under it (lib/companion-bond.ts); a page that's
 * only read says nothing and uses nothing up.
 */
export async function getThread(db: Db, userId: string, threadId: string, o: { told?: boolean } = {}): Promise<{ ok: true; view: CompanionThreadView } | CompanionFail> {
  const t = await ownThread(db, userId, threadId);
  if (!t) return missing(db, userId);
  const ref = await characterRef(db, t.character_id, userId);
  if (!ref) return NOT_FOUND;
  const now = new Date();

  const [{ rows: msgs }, { rows: beside }, nextTime, realPhotos, dates, earlier, known, pictures, taste, justBrought] = await Promise.all([
    db.query<{ id: string; role: "user" | "character" | "system"; text: string; created_at: string; reported: string | null; scene: string | null; action: string | null; marker: CompanionMessageView["marker"]; roleplay: string | null; voice_key: string | null; on_call: boolean; offers: StoredOffers | null; via: string; media_url: string | null; episode_id: string | null; beat: Beat | null; form: string | null; draw: string | null; painful: boolean }>(
      `select id, role, text, created_at, reported, scene, action, marker, roleplay, voice_key, on_call, offers, via, media_url, episode_id, beat, form, draw, painful from companion_messages where thread_id = $1 and replaced_by is null order by created_at asc, id asc`,
      [threadId],
    ),
    // How much it remembers, with what the question under the chat hangs on beside it (lib/text-me.ts).
    db.query<{ facts: number } & TextMeRow>(textMeSql("(select count(*)::int from companion_facts f where f.thread_id = $1) as facts,"), [threadId, userId, now.toISOString()]),
    // Their own character: who the "For next time" note is for, and the standing note (lib/companion-offers.ts).
    ref.yours ? nextTimeFor(db, ref.id).catch(() => null) : Promise.resolve(null),
    // Their own character's dates may have a real photo, made in the PG Studio (lib/studio/date-photos.ts): it stands
    // in for the composed snapshot. Owner-only, like the photos themselves.
    ref.yours ? realDatePhotos(db, threadId, userId).catch(() => new Map<string, string>()) : Promise.resolve(new Map<string, string>()),
    // The dates this thread's texts are about that this person may open, with the partner's name (lib/chat-date-links.ts):
    // beside the reads above, so the thread waits on nothing more. CHAT_DATE_LINKS=0: none.
    chatDateLinks() ? threadDates(db, { threadId, characterId: t.character_id, viewer: userId }).catch(() => new Map<string, { partner: string }>()) : Promise.resolve(new Map<string, { partner: string }>()),
    // The earlier draws kept as alternates (by the draw they point at), beside the reads above: which are the newest
    // reply's is worked out below.
    alternateDraws(db, threadId).catch(() => [] as AlternateDraw[]),
    // How well the two know each other (lib/companion-bond.ts, the same level as Step in's): worked out here, and the
    // most it has ever been lifted to it. A failure reads as strangers, never as an error.
    companionBondOf(db, userId, t.character_id).catch(() => NO_COMPANION_BOND),
    // Pictures of the moment (lib/companion-picture.ts): each reply's, and the one standing in the scene.
    companionPictures(db, userId, threadId).catch(() => null),
    // In a scene, today's taste of the Narrated style for someone without it (lib/narrated-taste.ts): the line under the box.
    t.scene && companionStoryMode() ? narratedTaste(db, userId).catch(soft("companion: narrated taste", null)) : Promise.resolve(null as NarratedTaste | null),
    // Brought here to text with (lib/brought.ts) and not on a date yet: it has no week on the show.
    t.brought ? lastDateFor(db, t.character_id, true).then((d) => d === null) : false,
  ]);
  const newest = newestReply(msgs);
  // Not a photo's: that's what it shows, in English, for whoever can't see it.
  const spoken = msgs.filter((m) => m.role !== "system" && m.via !== "photo");
  const langs = languagesIn(spoken.map((m) => m.text), readsIn(t));
  const langOf = new Map(spoken.flatMap((m, i) => (langs[i] === "en" ? [] : [[m.id, langs[i]!] as const])));
  const draws = drawsShown(newest, earlier);
  const hello = helloOf(t, msgs.some((m) => m.role !== "system"), now);
  const bond = await companionBondSaid(db, userId, t.character_id, known, { told: o.told === true && newest.rows.length > 0 });
  // The link goes under the last bubble of a text whose tag says so: "Watch the date" (the cast's opener, the tease), or
  // the house scene a text is about (lib/companion-shared.ts textLink).
  const lastOfTag = new Map<string, string>();
  for (const m of msgs) if (m.role === "character" && m.via !== "photo" && textLink(m.action)) lastOfTag.set(m.action!, m.id);
  // "About your date with Nell" goes under the last bubble of a text about a date they may open (its episode_id), once
  // a text, and never beside a "Watch the date" link to the same date.
  const lastAbout = new Map<string, string>();
  for (const m of msgs) if (m.role === "character" && m.via !== "photo" && m.action && m.episode_id && dates.has(m.episode_id) && !textLink(m.action)) lastAbout.set(m.action, m.id);
  // The locked tile goes under the last bubble of a locked-picture text (lib/locked-picture.ts), while the switch is on.
  const lastLocked = new Map<string, string>();
  if (lockedPictureTextsOn()) for (const m of msgs) if (m.role === "character" && lockedPictureEpisode(m.action)) lastLocked.set(m.action!, m.id);
  // The chips: on the newest text whose menu is still open, and only while no newer date of theirs exists.
  const open = ref.yours ? await openOffers(db, ref.id, msgs).catch(() => null) : null;
  // The answer box: under the newest question the character asked about its own sheet, until it's answered.
  const asked = ref.yours ? openQuestion(msgs) : null;
  // A text tomorrow evening: the question, or that one is coming (lib/text-me.ts).
  const said = msgs.findLast((m) => m.role === "user")?.created_at ?? null;
  const textMeLine = await textMeOf(beside[0], { id: t.id, open: !t.closed && !t.paused_at && !t.scene, answered: said !== null && newest.rows.length > 0 && !newest.rows.some((m) => m.painful), last_said: said }, now);
  return {
    ok: true,
    view: {
      id: t.id,
      character: ref,
      messages: msgs.map((m) => ({
        id: m.id,
        role: m.role,
        text: m.text,
        at: new Date(m.created_at).toISOString(),
        reported: Boolean(m.reported),
        scene: isScenePlace(m.scene) ? m.scene : null,
        // A text's tag (postFromCharacter) is bookkeeping, not what they did.
        action: isTextTag(m.action) ? null : m.action,
        ...(m.beat && (m.beat.before || m.beat.after) ? { beat: m.beat } : {}),
        ...(m.form === "story" ? { form: "story" as const } : {}),
        marker: m.marker,
        roleplay: m.roleplay,
        voice: m.voice_key ? voiceUrl(t.id, m.id) : null,
        ...(langOf.has(m.id) ? { lang: langOf.get(m.id) } : {}),
        ...(m.on_call ? { call: true } : {}),
        ...(m.painful ? { painful: true as const } : {}),
        ...(open && open.messageId === m.id ? { offers: open.view } : {}),
        ...(asked && asked.messageId === m.id ? { question: asked.view } : {}),
        ...photoOf(m, realPhotos, dates),
        ...(m.action && lastOfTag.get(m.action) === m.id ? { link: textLink(m.action)! } : {}),
        ...(m.action && m.episode_id && lastAbout.get(m.action) === m.id
          ? { about: { href: `/episodes/${m.episode_id}`, partner: dates.get(m.episode_id)!.partner, episode: m.episode_id } }
          : {}),
        ...(m.action && lastLocked.get(m.action) === m.id ? { locked: { episode: lockedPictureEpisode(m.action)! } } : {}),
      })),
      reply_length: t.reply_length,
      practice: practiceOf(t.practice),
      texts: !t.muted_proactive,
      // The hours it keeps out of when it may ask how a plan went (lib/follow-up-texts.ts).
      follow_ups: t.follow_up_texts ? { on: true, ...quietHoursFrom(beside[0]) } : { on: false },
      text_me: textMeLine,
      quote_ok: t.quote_ok === true,
      scene: isScenePlace(t.scene) ? t.scene : null,
      roleplay: t.scene && t.roleplay ? roleplayView(t.roleplay, ref.name) : null,
      // The roleplay's goal and how far its story has got (lib/companion-story.ts), the same as Step in's.
      story: companionStoryOf(t, msgs, shortName(ref.name), !t.paused_at),
      paused: Boolean(t.paused_at),
      ...(t.closed ? { adults_only: UNDER_18_MESSAGE } : {}),
      ...(draws ? { draws } : {}),
      facts: beside[0].facts,
      bond,
      ...(ref.yours ? { next_time: nextTime } : {}),
      ...(hello ? { hello } : {}),
      ...(t.brought && justBrought ? { brought: strangersIn(t.brought) ? ("new" as const) : ("back" as const) } : {}),
      ...(pictures ? { pictures } : {}),
      ...(taste ? { narrated_taste: taste } : {}),
    },
  };
}

/* ------------------------------------------------ the newest reply, and its draws ------------------------------------------------ */

type ReplyRow = { id: string; role: string; marker: string | null; draw: string | null; created_at: string | Date };

/**
 * The newest reply among a thread's shown messages (oldest first): the character's messages at the end that are one
 * draw (companion_messages.draw: a reply's bubbles share it, "Continue" starts another; rows from before draws existed
 * have none and run together, as they always did), and what comes before it: the person's message it answers, a
 * scene's line, another reply of the character's (so this one carried on), or the start of the thread. The AI notice
 * is a line in the thread but nothing anyone said: it's passed over. No rows: the last word isn't the character's.
 */
function newestReply<T extends ReplyRow>(msgs: readonly T[]): { rows: T[]; before: "user" | "marker" | "character" | "start" } {
  const rows: T[] = [];
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i];
    if (m.role === "system") {
      if (m.marker) return { rows, before: "marker" };
      continue;
    }
    if (m.role === "user") return { rows, before: "user" };
    if (rows.length && m.draw !== rows[0].draw) return { rows, before: "character" };
    rows.unshift(m);
  }
  return { rows, before: "start" };
}

/** An earlier draw kept as an alternate: the draw it is, the draw that's current in its place, and when it was drawn. */
type AlternateDraw = { draw: string; current: string; at: string | Date };

/** A thread's alternates: the draws a regenerate set aside (never one an edit replaced, whose draw is cleared). */
async function alternateDraws(db: Db, threadId: string, current?: string): Promise<AlternateDraw[]> {
  const { rows } = await db.query<AlternateDraw>(
    `select draw, replaced_by as current, min(created_at) as at from companion_messages
      where thread_id = $1 and replaced_by is not null and draw is not null and id <> replaced_by and draw <> replaced_by
        and ($2::text is null or replaced_by = $2)
      group by draw, replaced_by order by min(created_at) desc limit 300`,
    [threadId, current ?? null],
  );
  return rows;
}

/** The newest reply's draws in the order they were drawn, the current one among them. Empty when it has no draw of its own. */
function drawsInOrder(newest: { rows: readonly ReplyRow[] }, earlier: readonly AlternateDraw[]): string[] {
  const current = newest.rows[0]?.draw ?? null;
  if (!current) return [];
  const at = (d: string | Date) => new Date(d).getTime();
  return [{ draw: current, at: newest.rows[0].created_at }, ...earlier.filter((e) => e.current === current)].sort((a, b) => at(a.at) - at(b.at) || a.draw.localeCompare(b.draw)).map((d) => d.draw);
}

/** What the thread view says about the newest reply's draws: how many, and which is showing. Null with only one. */
function drawsShown(newest: { rows: readonly ReplyRow[] }, earlier: readonly AlternateDraw[]): { count: number; showing: number } | null {
  const order = drawsInOrder(newest, earlier);
  return order.length > 1 ? { count: order.length, showing: order.indexOf(newest.rows[0].draw!) + 1 } : null;
}

/**
 * A photo message as the page shows it: the composed snapshot (only ever the snapshot route's own path: anything else
 * stored there is not rendered), or the real date photo when its owner made one; a tap opens the date.
 */
function photoOf(m: { via: string; media_url: string | null }, real: ReadonlyMap<string, string>, dates: ReadonlyMap<string, { partner: string }>): Pick<CompanionMessageView, "photo"> {
  const episode = m.via === "photo" ? datePhotoEpisode(m.media_url) : null;
  if (!episode) return {};
  const asset = real.get(episode);
  const partner = dates.get(episode)?.partner;

  return { photo: { src: asset ? `/api/assets/${asset}` : m.media_url!, href: `/episodes/${episode}`, ...(partner ? { partner } : {}) } };
}

/** The newest approved real photo, that `viewer` can open, of each date this thread has a photo message about: episode id -> asset id. */
async function realDatePhotos(db: Db, threadId: string, viewer: string): Promise<Map<string, string>> {
  const { rows } = await db.query<{ episode_id: string; asset_id: string }>(
    `select distinct on (d.episode_id) d.episode_id, d.asset_id
       from date_photos d
       join character_assets a on a.id = d.asset_id and a.review_status = 'approved' and a.content_rating = 'pg'
      where d.episode_id in (select substring(m.media_url from '[^/]+$') from companion_messages m where m.thread_id = $1 and m.via = 'photo')
        and not exists (select 1 from characters kept where kept.id = a.character_id and not ${knownToSql("kept", "$2")})
      order by d.episode_id, d.created_at desc`,
    [threadId, viewer],
  );
  return new Map(rows.map((r) => [r.episode_id, r.asset_id]));
}

async function characterRef(db: Db, characterId: string, userId: string): Promise<CompanionCharacterRef | null> {
  const { rows } = await db.query<{ id: string; name: string; portrait: string | null; avatar_hue: number | null; is_house: boolean; owner_id: string | null; pronouns: CompanionCharacterRef["pronouns"]; look_gender: string | null; appearance: string | null }>(
    `select c.id, c.name, ${portraitPathSql("c")} as portrait, c.avatar_hue, c.is_house, c.owner_id, c.pronouns, c.extras #>> '{looks,gender}' as look_gender, c.appearance from characters c where c.id = $1`,
    [characterId],
  );
  const r = rows[0];
  if (!r) return null;
  // Their voice's kind when the pronouns don't say it (lib/voice-side.ts), so a woman never reads in a man's voice.
  const side = pronounSide(r.pronouns) ? "they" : voiceSide({ gender: r.look_gender, appearance: r.appearance });
  return { id: r.id, name: r.name, portrait: r.portrait, hue: r.avatar_hue, house: r.is_house, yours: r.owner_id === userId, pronouns: r.pronouns ?? null, ...(side !== "they" ? { sounds: side } : {}) };
}

/** Where a companion comes from, for the companions page's filter: yours, the house cast, the show's agent-made cast, or another creator's opened one. */
export type CompanionSource = "yours" | "house" | "agent" | "community";

export type CompanionListItem = CompanionCharacterRef & {
  thread_id: string | null;
  last: string | null;
  last_at: string | null;
  bio: string;
  age: number | null;
  /** Their first few traits (the filter's search reads them, the card shows them). */
  traits: string[];
  source: CompanionSource;
  /** On this month's show cast (lib/season-cast.ts showCastIds). */
  on_show: boolean;
  created_at: string | null;
  /** How they're drawn, for the Style filter: their looks' art style (lib/art-style.ts), realistic when none. */
  style: CompanionStyle;
  /** What kind of person they are (lib/character-tags.ts), for the Type filter and the card. */
  tags: TagId[];
  /** Their love life on the show, from the relationship graph's public layer (lib/character-tags.ts statusSql). */
  status: Status;
  /** How well the two know each other (lib/companion-bond.ts), the list's small mark: only with `bonds`, never below level 2. */
  bond?: BondMark;
};

export type CompanionStyle = ArtStyle;

/**
 * How many people the companions page may list besides your own threads: every one of them, with room (the page shows
 * COMPANIONS_PAGE at a time). It was 200 with 173 listed; the anime cast (2026-11-08) took it to ~197, and past the limit
 * the alphabetical order quietly dropped whoever came last.
 */
export const COMPANIONS_LISTED = 500;

/**
 * The companions page: your threads (most recent first), then who else you could talk with: yours, then the house
 * cast, then the rest. (Until 2026-11-07 the order was `(owner_id = $1) desc nulls last`, which sorts a house
 * character's NULL owner LAST, so behind 177 agent-made characters the 120 limit cut the house cast out entirely.)
 */
export async function listCompanions(
  db: Db,
  userId: string,
  now: Date = new Date(),
  /**
   * `others: false`: only the threads (the Chat inbox, lib/chat-inbox.ts, lists no one new), so the directory isn't read.
   * `bonds`: each one's level mark too (the companions page, as Step in's lists have): one more statement for the whole
   * list, beside the others, never one a row.
   */
  opts: { others?: boolean; bonds?: boolean } = {},
): Promise<{ threads: CompanionListItem[]; yours: CompanionListItem[]; cast: CompanionListItem[] }> {
  type Row = {
    id: string;
    name: string;
    bio: string;
    portrait: string | null;
    avatar_hue: number | null;
    is_house: boolean;
    owner_id: string | null;
    thread_id: string | null;
    last: string | null;
    last_at: string | null;
    age: number | null;
    pronouns: string | null;
    traits: unknown;
    created_via: string | null;
    created_at: Date | string | null;
    style: string | null;
    tags: string[] | null;
    status: string | null;
  };
  const onShow = new Set(showCastIds(now));
  const pronounsOf = (p: string | null): CompanionCharacterRef["pronouns"] => (p === "she/her" || p === "he/him" || p === "they/them" ? p : null);
  const item = (r: Row): CompanionListItem => ({
    id: r.id,
    name: r.name,
    bio: r.bio,
    portrait: r.portrait,
    hue: r.avatar_hue,
    house: r.is_house,
    yours: r.owner_id === userId,
    pronouns: pronounsOf(r.pronouns),
    thread_id: r.thread_id,
    last: r.last,
    last_at: r.last_at ? new Date(r.last_at).toISOString() : null,
    age: r.age,
    traits: Array.isArray(r.traits) ? r.traits.filter((t): t is string => typeof t === "string").slice(0, 3) : [],
    source: r.owner_id === userId && userId ? "yours" : r.is_house ? "house" : r.created_via === "mcp" ? "agent" : "community",
    on_show: onShow.has(r.id),
    created_at: r.created_at ? new Date(r.created_at).toISOString() : null,
    style: artStyleFrom(r.style),
    tags: (r.tags ?? []).filter(isCharacterTag),
    status: isStatus(r.status) ? r.status : "single",
  });
  const cols = `c.id, c.name, c.bio, ${portraitPathSql("c")} as portrait, c.avatar_hue, c.is_house, c.owner_id, c.age, c.pronouns, c.traits, c.created_via, c.created_at, c.extras->'looks'->>'style' as style,
                (select array_agg(t.tag order by t.tag) from character_tags t where t.character_id = c.id) as tags, ${statusSql("c.id")} as status`;
  const [threads, others, marks] = await Promise.all([
    db.query<Row>(
      `select ${cols}, t.id as thread_id, t.last_at,
              (select m.text from companion_messages m where m.thread_id = t.id and m.role <> 'system' and m.replaced_by is null and not m.painful order by m.created_at desc limit 1) as last
         from companion_threads t join characters c on c.id = t.character_id
        where t.user_id = $1 and ${knownToSql("c", "$1")} order by t.last_at desc limit 50`,
      [userId],
    ),
    opts.others === false
      ? { rows: [] as Row[] }
      : db.query<Row>(
      `select ${cols}, null as thread_id, null as last, null as last_at
         from characters c
        where c.owner_id is distinct from $2
          and ((c.is_house and c.premium_sku is null and c.visibility <> 'private') or (c.companion_open and c.visibility <> 'private') or c.owner_id = $1)
          and not exists (select 1 from companion_threads t where t.user_id = $1 and t.character_id = c.id)
        order by (c.owner_id is not distinct from $1) desc, c.is_house desc, c.name asc
        limit ${COMPANIONS_LISTED}`,
      [userId, DELETED_OWNER],
    ),
    // A failed read costs the marks, never the page.
    opts.bonds && userId ? companionBondMarks(db, userId).catch(() => null) : null,
  ]);
  const marked = (c: CompanionListItem): CompanionListItem => {
    const bond = marks?.get(c.id);
    return bond ? { ...c, bond } : c;
  };
  const rest = others.rows.map(item).map(marked);
  return { threads: threads.rows.map(item).map(marked), yours: rest.filter((r) => r.yours), cast: rest.filter((r) => !r.yours) };
}

/* ------------------------------------------------ the replies ------------------------------------------------ */

/** What the character says when nothing it drew may be said (every draw over the PG line): in-world, never a scolding. */
export const DEFLECTIONS: readonly string[] = [
  msg("Okay, I'm going to steer us somewhere else before I say something I can't take back. Tell me one good thing about today."),
  msg("Ha, no, we're keeping this one PG. What's actually on your mind?"),
  msg("I just typed and deleted three things. Let's change the subject: what are you up to later?"),
];
/** The same, out loud in a scene. */
export const SCENE_DEFLECTIONS: readonly string[] = [
  msg("Okay, I'm steering us somewhere else before I say something I can't take back. Tell me one good thing about today."),
  msg("Ha, no. We're keeping this one PG. So what's actually on your mind?"),
  msg("I just started three sentences in my head and dropped all of them. New subject: what are you up to later?"),
];
const oneOf = (lines: readonly string[]): string => lines[Math.floor(Math.random() * lines.length)]!;

type SpeakResult = { ok: true; ids: string[]; texts: string[] } | CompanionFail;

/** A reply is drawn again (after a PG or crisis miss) only this soon: past it, the deflection, so the request ends in time. */
export const REDRAW_WITHIN_MS = 40_000;
/** How often one draw of a reply is asked for, all told, while it comes back with no words in it (worded). */
const WORDLESS_DRAWS = 3;
/**
 * How often a reply is drawn. The last one only when there's nothing to send yet, not even a repeat: a word in a harmless
 * line trips a check now and then ("the kid who taught me"), and twice in a row put a canned line into an ordinary chat.
 */
const REPLY_DRAWS = 3;

/** Which check a character's words don't pass: what of the show's PG line, or the crisis list. Null when they may be said. */
function refusalOf(said: readonly string[]): string | null {
  for (const x of said) {
    const pg = checkFamilyTalk(x);

    if (!pg.ok) return pg.reason;
    if (crisisIntent(x)) return "crisis";
  }

  return null;
}

/** A regenerate ("Another reply") is drawn a little looser than a reply (0.9), so it doesn't land on the same words. */
export const REGENERATE_TEMPERATURE = 1;
/** How many replies they passed on a regenerate's prompt names (the one showing, then the newest earlier draws). */
export const PASSED_ON_MAX = 4;

type TurnRow = { role: "user" | "character"; text: string; action: string | null; roleplay: string | null; via: string; form: string | null; created_at: string | Date; painful: boolean; told: boolean };

/** What they've told the character about somebody being hurt (lib/hurt.ts): since it last spoke, in the turns it's shown, and before those. */
type ToldOfHurt = { now: boolean; lately: boolean; before: boolean };

/** A turn as the writer gets it. About a child who was abused it gets a line in place of their words. */
function promptTurn(r: TurnRow): PromptTurn {
  const child = r.painful && r.role === "user" ? hurtAsChild(r.text) : null;

  return {
    role: r.role,
    text: child ? CHILD_TOLD[child] : r.text,
    was: child ? r.text : undefined,
    action: isTextTag(r.action) ? null : r.action,
    roleplay: r.roleplay,
    at: new Date(r.created_at).toISOString(),
  };
}

/** The recent turns, oldest first (a redrawn reply's earlier draw left out, and the reply being drawn again). */
async function recentTurns(db: Db, threadId: string, exclude: readonly string[] = [], keep: number = RECENT_TURNS): Promise<{ turns: PromptTurn[]; avoid: string[]; photos: string[]; hurt: ToldOfHurt }> {
  const { rows: all } = await db.query<TurnRow>(
    `select role, text, action, roleplay, via, form, created_at, painful,
            exists (select 1 from companion_messages p where p.thread_id = $1 and p.painful and p.replaced_by is null) as told
       from companion_messages
      where thread_id = $1 and role <> 'system' and replaced_by is null and not (id = any($3::text[]))
      order by created_at desc, id desc limit $2`,
    [threadId, keep + AVOID_LINES, exclude],
  );
  // A photo is not something the character said: it stays out of the turns (so a reply never imitates its alt text),
  // and the prompt is told a photo was sent, so "nice picture" doesn't come as a surprise.
  const rows = all.filter((r) => r.via !== "photo");
  const photos = all.filter((r) => r.via === "photo").map((r) => r.text).slice(0, 2);
  const recent = rows.slice(0, keep);
  const answered = recent.findIndex((r) => r.role === "character");
  const lately = recent.some((r) => r.painful);
  // A story reply (lib/narration.ts) is paragraphs long: what it mustn't reuse is what was said out loud in it.
  const avoid = rows
    .slice(keep)
    .filter((r) => r.role === "character")
    .map((r) => (r.form === "story" ? storySpeech(r.text).join(" ") : r.text))
    .filter(Boolean);
  const hurt = { now: recent.slice(0, answered < 0 ? recent.length : answered).some((r) => r.painful), lately, before: !lately && all[0]?.told === true };

  return { turns: recent.toReversed().map(promptTurn), avoid, photos, hurt };
}

/**
 * The character's own lines in this thread, newest first: what a new reply mustn't say again (repeatsEarlier). `except`:
 * the reply being told again with a direction ("↻ Again…"), whose words may stay where they weren't asked to change.
 */
async function earlierLines(db: Db, threadId: string, except: readonly string[] = []): Promise<string[]> {
  const { rows } = await db.query<{ text: string }>(
    `select text from companion_messages where thread_id = $1 and role = 'character' and via <> 'photo' and not (id = any($2::text[]))
      order by created_at desc, id desc limit 150`,
    [threadId, except],
  );
  return rows.map((r) => r.text);
}

/**
 * The last date the character's prompt knows about (lib/companion-prompt.ts): for its owner, its last finished date,
 * private or not yet aired included (it's theirs); for anyone else, its last aired public date, the one its opener told
 * them about (lib/cast-opener.ts), and none with COMPANION_DATE_OPENER=0.
 */
const lastDateFor = (db: Db, characterId: string, yours: boolean) =>
  (yours ? lastDateOf(db, characterId) : companionDateOpener() ? lastAiredDateOf(db, characterId) : Promise.resolve(null)).catch(() => null);

/**
 * The last date with what only the character knows of it (docs/PRDs/lifelike-characters.md, "A private side"): its
 * private take, for its maker, and for anyone else once they've watched a show date to the end (David, 2026-12-09:
 * "Yes, after they've watched"). Someone who hasn't watched a show date gets it as before: no ending, no take.
 */
async function withTake(db: Db, d: LastDate | null, yours: boolean, userId: string): Promise<(LastDate & { watched?: boolean; take?: PrivateTake | null }) | null> {
  if (!d) return null;
  const watched = !yours && d.show ? await hasWatched(db, userId, d.episodeId) : false;
  if (!yours && d.show && !watched) return d;
  const take = d.side ? await privateTakeOf(db, d.episodeId, d.side) : null;
  return { ...d, watched, take };
}

/**
 * The scene's continuity sheet as it stands before a reply (lib/companion-sheet.ts showSheetFor): the one kept for this
 * scene (its 🎭 line), good as of a turn that still stands, with `replacing` (the reply being drawn again) set aside.
 */
async function sceneSheetBefore(db: Db, t: Pick<ThreadRow, "id" | "tracker">, replacing: readonly string[]) {
  if (t.tracker == null) return null;
  const { rows } = await db.query<{ id: string; role: "user" | "character" | "system"; marker: string | null }>(
    `select id, role, marker from companion_messages where thread_id = $1 and replaced_by is null order by created_at asc, id asc`,
    [t.id],
  );
  const set = new Set(replacing);
  const standing = rows.filter((r) => !set.has(r.id));
  return showSheetFor(t.tracker, sceneKey(standing), new Set(standing.map((r) => r.id)))?.sheet ?? null;
}

/**
 * One draw of a reply. The writer can close its answer before it has said anything ({"feel":{"fond":5}} and no more): it's
 * asked for again as it was, with nothing held against it. How many came back like that is counted (companion_reply).
 */
async function worded(draw: () => Promise<string>, hasWords: (raw: string) => boolean, started: number): Promise<{ raw: string; wordless: number }> {
  let wordless = 0;
  let raw = await draw();
  while (!hasWords(raw) && ++wordless < WORDLESS_DRAWS && Date.now() - started <= REDRAW_WITHIN_MS) raw = await draw();

  return { raw, wordless };
}

/**
 * The character's reply to the thread as it stands: one model call, split into 1-3 messages, each checked against the
 * show's PG line and the crisis list. A reply that fails is drawn again, twice at the most (REPLY_DRAWS); then it's a
 * deflection. Fails (503) only when the model can't be reached or never says a word, with nothing written. In a scene,
 * for someone on the narrated style, the reply is a story reply instead (story mode, below): prose in one call, kept as
 * one message with form 'story'.
 */
async function speak(
  db: Db,
  t: ThreadRow,
  character: Character,
  now: Date,
  opts: {
    cue?: string;
    insteadOf?: string | null;
    /** A regenerate: the replies they passed on for this turn, none to come back reworded (tooCloseTo). */
    passedOn?: readonly string[];
    /** The reply being drawn again: not in the prompt's turns. */
    replacing?: readonly string[];
    /** On a voice call (never in a scene): a short spoken reply, kept as one message marked as said on the call. */
    call?: boolean;
    /**
     * "↻ Again…" with a direction (lib/redraw.ts): the change asked of the reply being drawn again (`replacing`), and
     * what it said. It's told again that way, so its own words aren't held against it.
     */
    redraw?: { ask: string; reply: string } | null;
    /** Where the help for somebody who was hurt stands, when it isn't under the reply (lib/hurt.ts). */
    help?: HelpPlace;
  } = {},
): Promise<SpeakResult> {
  // The Companion Plan's longer memory (lib/writing-style.ts hasDepth): twice the turns in the prompt.
  const deep = await hasDepth(db, t.user_id, now);
  // The words of its own world a model listed for it once (lib/world-words.ts): read alongside the turns. None (no row,
  // or a failed read) is fine: the rest works from the sheet alone, and nothing is redrawn for it.
  const listedP = storedWorldWords(db, character.id);
  // In a scene, how things stood before this reply (lib/companion-sheet.ts), read alongside the turns: the sheet that
  // holds with the reply being drawn again set aside (its events go with it). Off with COMPANION_TRACKER=0.
  const sheetP = t.scene && companionTrackerOn() ? sceneSheetBefore(db, t, opts.replacing ?? []).catch(() => null) : Promise.resolve(null);
  const { turns, avoid, photos, hurt: theyTold } = await recentTurns(db, t.id, opts.replacing, deep ? DEEP_TURNS : RECENT_TURNS);
  const lastUser = [...turns].reverse().find((x) => x.role === "user")?.text ?? "";
  const facts = await factsForPrompt(db, t.id, lastUser, now);
  // Its earlier sittings with them, the ones the turns don't already hold (lib/companion-recaps.ts).
  const [recaps, ledger] = await Promise.all([
    recapsForPrompt(db, t.id, turns[0]?.at ?? null, lastUser).catch(soft("companion: recaps", [] as PromptRecap[])),
    ledgerForPrompt(db, t.id, lastUser, now).catch(soft("companion: ledger", { self: [] as string[], loops: [] as PromptFollowUp[] })),
  ]);
  const model = await modelFor(db);
  const usage: Usage[] = [];
  let served = null as string | null;
  const started = Date.now();
  let insteadOf = opts.insteadOf ?? null;
  let bubbles: string[] | null = null;
  let action: string | null = null;
  let feltSaid: Feelings | null = null;
  const scene = promptScene(t, character.name);
  const call = opts.call === true && !scene;
  // Whether it answers somebody who was hurt (lib/hurt.ts): marked as they wrote it, or noticed in any draw. Never in a scene.
  let hurt = !scene && theyTold.now;
  const said = await earlierLines(db, t.id, opts.redraw ? (opts.replacing ?? []) : []);
  // Their own character (lib/companion-prompt.ts, the "yours" branch): talking with the person who made them, who may
  // hear how their last date really went (a private date included: it's this owner's).
  const yours = character.ownerId !== null && character.ownerId === t.user_id;
  const lastDate = await withTake(db, await lastDateFor(db, character.id, yours), yours, t.user_id);
  // The owner's standing note for the next date with that partner (a nudge): the character may acknowledge it here.
  const nudge = yours && lastDate ? await activeNudge(db, character.id, lastDate.partnerId).catch(() => null) : null;
  // What it has learned about itself lately (lib/character-lessons.ts): its maker's thread only.
  const lessons = yours ? await lessonsForPrompt(db, character.id) : null;
  // What it remembers from its life across the show (lib/character-memories.ts, the SFW room only): its reflections,
  // the PG note a night in After Dark left. Its maker's thread only; this thread's own notes and its lessons come their own way.
  // Never an After Dark note from there: a night someone else ran writes one too. The nights this person ran come below.
  const remembered = yours ? await recallSfw(db, character.id, { may: "maker", about: lastUser, skip: ["companion_talk", "lesson", "after_dark_note"] }).catch(() => []) : [];
  // The nights this person ran with it in After Dark (lib/adult/memory.ts ownNightNotes): only the PG note each left,
  // in any thread of theirs, since they were there. Nobody else's night, and never a line of one.
  const nights = await ownNightNotes(db, character.id, t.user_id);
  // Its recent aired dates, public, in every thread (lib/last-date.ts): who, where and when, never how they ended.
  const aired = await airedDatesOf(db, character.id);
  // What it thinks of people, has heard and wants this week (lib/story-state.ts): its own, so a text can mention it.
  const story = await companionStory(db, character, yours, now).catch(() => []);
  // What the house said about it lately (lib/house-texts.ts): public, so it can talk about it when they ask.
  const house = await houseForPrompt(db, character, yours, now);
  // The week after it was sent home (lib/rebound.ts): what aired and where it is in the seven days. Public, any thread.
  const inRebound = await reboundOf(db, character.id, now).catch(soft("companion: rebound", null));
  const rebound = inRebound ? reboundPromptLines(inRebound) : [];
  // Their own private season, when this character is one of its suitors (lib/your-season.ts): this person's thread only.
  const yourSeason = character.house ? await seasonLinesFor(db, t.user_id, character.id, now) : [];
  // A locked-picture text it sent lately (lib/locked-picture-texts.ts): one line, so "what picture?" has a PG answer.
  const lockedPicture = await lockedPictureForPrompt(db, t.id, character.id, now);
  // Who they are in scenes (lib/persona.ts), under the show's check as it's read: the whole of it in a scene, only the
  // name while texting. Make-believe, never a memory.
  const persona = await showPersona(db, t.user_id).catch(() => null);
  // How well the two know each other (lib/companion-bond.ts): one line, the show's own, from the second day or the second
  // scene on. Read only (the view lifts what's kept); a failure tells the character nothing, as for strangers.
  const known = await companionBondOf(db, t.user_id, character.id, { lift: false }).catch(() => null);
  const bond = known ? companionBondLine(known.bond, { roleplay: Boolean(scene?.roleplay) }) : null;
  // A safe draw that only says something again: used when the redraw doesn't come back better (never a deflection).
  let safeRepeat: { bubbles: string[]; action: string | null } | null = null;
  const again = (x: string) => `${x.slice(0, 300)} (you've said this before: say something new)`;
  // A regenerate: what they passed on stays out, reworded too (tooCloseTo draws once more), drawn a little looser.
  const passedOn = opts.passedOn ?? [];
  const passed = (x: string) => passedOn.length > 0 && tooCloseTo(x, passedOn);
  const unlike = (x: string) => `${x.slice(0, 300)} (that's the reply they passed on, reworded: say something else)`;
  // Asked about its last date, a reply that gives it someone else it has dated is drawn once more, told which it was.
  const dated = (character.memory?.people ?? []).map((p) => p.name);
  const otherDate = (x: string) => lastDate !== null && asksAboutLastDate(lastUser) && namesAnotherDate(x, lastDate.partner, dated, lastUser);
  // The free checks on every reply (lib/character-guards.ts): its canon, a date it never had, a show date's ending in a
  // stranger's thread. A hit is drawn once more with a note, and kept on the reply (prompt_meta.guards) to be counted.
  const brought = await broughtFor(db, t, lastDate !== null);
  const guardCtx = guardContextFor(character, yours, lastDate, lastUser, inRebound?.lead ?? null, brought);
  // Nothing said here yet: one they brought here has a first text of its own kind, where anyone else says hello.
  const cue = brought && opts.cue === OPENER_CUE ? broughtCue(brought) : opts.cue;
  const lang = replyLanguage({ character, turns, deep, scene, call, practice: practiceOf(t.practice), reads: readsIn(t) });
  const inTheirs = tFor(isLocale(lang) ? lang : DEFAULT_LOCALE);
  const guardsFired: GuardHit[] = [];
  const guardOf = (x: string, attempt: number): string | null => {
    if (attempt > 0) return null;
    const g = replyGuard(x, guardCtx);
    if (!g) return null;
    guardsFired.push(g.hit);
    return `${x.slice(0, 300)} (${g.note})`;
  };
  const elsewhere = (x: string) =>
    `${x.slice(0, 300)} (that wasn't your last date: it was with ${lastDate?.partner}${lastDate?.venue ? `, at ${lastDate.venue}` : ""}. Tell them about that one)`;
  const temperature = passedOn.length ? REGENERATE_TEMPERATURE : 0.9;
  const worldList = await listedP;
  const tracker = await sheetP;
  // Resting its world (its last reply reached for it): a texted reply that leans on it again is drawn once more, told so.
  // Only with the listed words (none: no redraw), only on the first draw, and never on a call or in a scene.
  const rest = worldRest({ character, turns, deep, scene, worldWords: worldList });
  let worldRedrawn = false;
  let wordless = 0;
  // What the draws that couldn't be sent were refused for: the reason, never a word of them.
  const refused: string[] = [];
  const leansAgain = (x: string, attempt: number): string[] =>
    attempt === 0 && !call && worldList.length > 0 && rest.reached.length > 0 ? reachedFor(x, rest.world, rest.topic) : [];
  const leanedAgain = (x: string, words: readonly string[]) =>
    `${x.slice(0, 300)} (that leaned on your own world again: ${words.slice(0, 4).map((w) => `"${w}"`).join(", ")}. Say it without your work, your hobbies or your sayings: plain words, in your own voice)`;
  // Its bible's people off the show (lib/character-bible.ts; its dials ride in the sheet, characterSelfView). The house cast's, written by us; none yet for others.
  const bible = bibleFor(character.id);
  // Its feelings (lib/feelings.ts): its temperament, and how it felt after its last reply here (a redraw's own left out).
  const temperament = temperamentOf(character);
  const feltBefore = await lastFeelings(db, t.id, opts.replacing ?? []);
  // The town today (lib/town-talk.ts): where it lives between shows, what the tabloid printed, its Swoon unfollows. Public.
  const town = [
    // Standing with them in the walkable town, or where the two last met (lib/town-meet.ts).
    ...(await townMeetLines(db, t, now).catch(soft("companion: town meeting", [] as string[]))),
    ...(character.house ? await townTalkLines(db, character.id, now, { insider: deep }).catch(soft("companion: town", [] as string[])) : []),
  ];
  const promptArgs = (o: { insteadOf: string | null; told?: boolean }): CompanionPromptArgs => ({
    offCamera: bible ? offCameraLines(bible) : undefined, town, character, turns, deep, facts, summary: t.summary, length: t.reply_length, avoid, now, insteadOf: o.insteadOf, passedOn, cue, scene, call, yours, brought, lastDate, activeNudge: nudge, photos, lessons, remembered, nights, recaps, selfSaid: ledger.self, followUps: ledger.loops, aired, story, house, rebound, yourSeason, practice: practiceOf(t.practice), reads: readsIn(t), lockedPicture, persona, bond, storyMode: o.told === true, worldWords: worldList, tracker, feelings: { temperament, prev: feltBefore }, redraw: opts.redraw ? { direction: opts.redraw.ask, reply: opts.redraw.reply } : null, help: opts.help, toldBefore: theyTold.before });
  // How big each layer of the last prompt sent was (lib/companion-prompt.ts promptLayers), kept on the reply.
  let layers: PromptLayers | null = null;
  const prompt = (o: { insteadOf: string | null; told?: boolean }) => {
    const args = promptArgs(o);
    const messages = companionMessages(args);
    layers = promptLayers(args, messages);
    return messages;
  };

  // Story mode (lib/narration.ts): in a scene, for someone on the narrated style (the Companion Plan's, and admins':
  // lib/writing-style.ts), or someone without it while today's taste lasts (lib/narrated-taste.ts), the reply is written
  // as prose in ONE call, where a script line used to get a narration pass after it. Checked in this order: the reply as
  // a whole against the PG line and the crisis list, exactly as a script reply is; then the narrator's guard a paragraph
  // at a time; then that it isn't something they've said. Drawn once more when it can't be used; if that fails too, the
  // ordinary script reply below is the reply.
  let told: string[] | null = null;
  if (scene && companionStoryMode() && (await sceneTold(db, t.user_id, now).catch(soft("companion: told or script", false)))) {
    let instead = insteadOf;
    let safeTold: string[] | null = null;
    for (let attempt = 0; attempt < 2 && !told; attempt++) {
      if (attempt > 0 && Date.now() - started > REDRAW_WITHIN_MS) break;
      let raw: string;
      try {
        raw = await model.complete(prompt({ insteadOf: instead, told: true }), {
          temperature,
          frequencyPenalty: 0.3,
          maxTokens: storyModeTokens(t.reply_length),
          onUsage: (u) => usage.push(u),
          onModel: (id) => (served = id),
        });
      } catch {
        if (attempt === 0) return fail(503, "model_down", msg("{name} can't answer right now. Try again in a moment."), { name: shortName(character.name) });
        break;
      }
      const drawn = parseStoryReply(raw);
      const whole = drawn.join("\n\n");
      if (!drawn.length) {
        wordless++;
        continue;
      }
      if (!checkFamilyTalk(whole).ok || crisisIntent(whole)) {
        instead = `${whole.slice(0, 300)} (keep it PG and kind)`;
        continue;
      }
      const guarded = guardStoryReply(drawn, "pg");
      if (!guarded.ok) {
        if (guarded.why === "speaks_for_them") instead = `${whole.slice(0, 300)} (you wrote a line for them: never write what they say or do)`;
        continue;
      }
      const kept = guarded.paragraphs.join("\n\n");
      // What the guard left is checked once more as a whole: a cut can bring two sentences together.
      if (!checkFamilyTalk(kept).ok || crisisIntent(kept)) continue;
      const speech = guarded.speech.join(" ");
      if (repeatsEarlier(speech, said) || passed(kept)) {
        safeTold ??= guarded.paragraphs;
        instead = passed(kept) ? unlike(speech || kept) : again(speech);
        continue;
      }
      told = guarded.paragraphs;
    }
    told ??= safeTold;
  }

  for (let attempt = 0; attempt < (safeRepeat ? 2 : REPLY_DRAWS) && !bubbles && !told; attempt++) {
    if (attempt > 0 && Date.now() - started > REDRAW_WITHIN_MS) break;
    const hasWords = (x: string) => (scene ? sceneReply(x, character.name) !== null : replyBubbles(x, character.name).length > 0);
    let raw: string | null = null;
    try {
      const messages = prompt({ insteadOf });
      const drew = await worded(
        () =>
          model.complete(messages, {
            temperature,
            frequencyPenalty: 0.3,
            maxTokens: call ? 250 : t.reply_length === "long" ? 700 : 400,
            onUsage: (u) => usage.push(u),
            onModel: (id) => (served = id),
          }),
        hasWords,
        started,
      );
      raw = drew.raw;
      wordless += drew.wordless;
    } catch {
      // Down: below.
    }
    // Never a canned line for a reply that didn't come: they can ask again.
    if (raw === null || !hasWords(raw)) {
      if (attempt === 0) return fail(503, "model_down", msg("{name} can't answer right now. Try again in a moment."), { name: shortName(character.name) });
      break;
    }
    // How it says it feels with this draw (lib/feelings.ts): the last draw's, kept with the reply.
    feltSaid = feelOf(raw) ?? feltSaid;
    if (scene) {
      // A scene: one line, with what they do as they say it; both under the PG line and the crisis list.
      const line = sceneReply(raw, character.name);
      const refusal = line ? refusalOf([line.say, line.action ?? ""]) : null;
      if (line && !refusal) {
        if (repeatsEarlier(line.say, said) || passed(line.say)) {
          safeRepeat ??= { bubbles: [line.say], action: line.action };
          insteadOf = passed(line.say) ? unlike(line.say) : again(line.say);
          continue;
        }
        if (otherDate(line.say)) {
          safeRepeat ??= { bubbles: [line.say], action: line.action };
          insteadOf = elsewhere(line.say);
          continue;
        }
        const guarded = guardOf(line.say, attempt);
        if (guarded) {
          safeRepeat ??= { bubbles: [line.say], action: line.action };
          insteadOf = guarded;
          continue;
        }
        bubbles = [line.say];
        action = line.action;
      } else if (line && refusal) {
        refused.push(refusal);
        insteadOf = `${line.action ? `(${line.action}) ` : ""}${line.say}`.slice(0, 300) + " (keep it PG and kind)";
      }
      continue;
    }
    hurt ||= !scene && tellsOfHurt(raw);
    // On a call it's said in one go: whatever came back as separate messages is one spoken reply.
    let guardNote: string | null = null;
    const split = replyBubbles(raw, character.name);
    const drawn = call && split.length > 1 ? [split.join(" ")] : split;
    const refusal = refusalOf(hurt ? drawn.map((b) => withoutHurtWords(b, { answer: true })) : drawn);
    if (!refusal) {
      // Not an earlier line, and not a bubble before it in this same reply (the sim saw one paragraph sent twice).
      const fresh = drawn.filter((b, i) => !repeatsEarlier(b, [...said, ...drawn.slice(0, i)]));
      const leans = fresh.length === drawn.length && !passed(drawn.join(" ")) ? leansAgain(drawn.join(" "), attempt) : [];
      if (fresh.length === drawn.length && !passed(drawn.join(" ")) && otherDate(drawn.join(" "))) {
        safeRepeat ??= { bubbles: drawn, action: null };
        insteadOf = elsewhere(drawn.join(" "));
      } else if (fresh.length === drawn.length && !passed(drawn.join(" ")) && (guardNote = guardOf(drawn.join(" "), attempt))) {
        safeRepeat ??= { bubbles: drawn, action: null };
        insteadOf = guardNote;
      } else if (leans.length) {
        // The first draw stands if the second can't be used or doesn't come (the model down, the time up): fails open.
        safeRepeat ??= { bubbles: drawn, action: null };
        insteadOf = leanedAgain(drawn.join(" "), leans);
        worldRedrawn = true;
      } else if (fresh.length === drawn.length && !passed(drawn.join(" "))) bubbles = drawn;
      else {
        safeRepeat ??= { bubbles: fresh.length ? fresh : drawn, action: null };
        insteadOf = fresh.length === drawn.length ? unlike(drawn.join(" ")) : again(drawn.join(" "));
      }
    } else {
      refused.push(refusal);
      insteadOf = `${drawn.join(" ").slice(0, 300)} (keep it PG and kind)`;
    }
  }
  if (!bubbles && safeRepeat) ({ bubbles, action } = safeRepeat);
  // The redraw told it no and it still made up a date, or still told a show date's ending to a stranger (the sim,
  // 2026-12-09 18:57): a plain line instead. Those two never fail open; a canon slip still does.
  if (bubbles && !told) {
    const still = replyGuard(bubbles.join(" "), guardCtx);
    const plain = still ? guardFallback(still, inTheirs) : null;
    if (plain) {
      guardsFired.push(still!.hit);
      bubbles = [plain];
      action = null;
    }
  }
  // A story reply is one message: its paragraphs with a blank line between them, and no action beside it.
  const texts = told
    ? [told.join("\n\n")]
    : (bubbles ?? [inTheirs(hurt ? KIND_LINE : oneOf(scene ? SCENE_DEFLECTIONS : DEFLECTIONS))]);
  const cost = usage.reduce((s, u) => s + (u.cost ?? 0), 0);
  const modelId = served ?? usage[0]?.model ?? null;
  // Where its feelings land (lib/feelings.ts settleFeelings): moved toward what it said, by no more than its temperament
  // allows; a deflection or a story reply (which says none) lets the last ones fade a little.
  const felt = settleFeelings(feltBefore, bubbles && !told ? feltSaid : null, temperament);
  // The reply is one draw (companion_messages.draw): its first message's id, on every message of it.
  const draw = randomUUID();
  const ids: string[] = [];
  if (hurt) await markPainful(db, t.id, opts.replacing ?? []);
  for (const [i, text] of texts.entries()) {
    ids.push(
      await addMessage(db, t.id, "character", text, tick(now, i), {
        ...(i === 0 ? { id: draw, model: modelId, cost: cost || null, promptMeta: replyMeta(usage, layers, guardsFired), feelings: felt } : {}),
        draw,
        scene: t.scene,
        action: bubbles && !told ? action : null,
        ...(told ? { form: "story" as const } : {}),
        roleplay: t.roleplay?.title ?? null,
        onCall: call,
        painful: hurt,
      }),
    );
  }
  await db.query(`update companion_threads set last_at = $2 where id = $1`, [t.id, tick(now, texts.length).toISOString()]);
  track("companion_reply", { model: modelId ?? undefined, cost: cost || undefined, ms: Date.now() - started, bubbles: texts.length, lang: notEnglish(lang), deflected: bubbles || told ? undefined : true, wordless: wordless || undefined, refused: refused.length ? refused.join(",") : undefined, call: call || undefined, story: told ? true : undefined, world_rest: rest.reached.length ? true : undefined, world_redraw: worldRedrawn || undefined });
  return { ok: true, ids, texts };
}

/** What they've said since the character last spoke (but for `replacing`) is marked with the reply it gets (lib/hurt.ts). */
const markPainful = (db: Db, threadId: string, replacing: readonly string[]) =>
  db.query(
    `update companion_messages set painful = true
      where thread_id = $1 and role = 'user' and replaced_by is null and not painful
        and created_at > coalesce((select max(created_at) from companion_messages where thread_id = $1 and role = 'character' and replaced_by is null and not (id = any($2::text[]))), '-infinity')`,
    [threadId, [...replacing]],
  );

/** `replied: false`: done, but the reply it should have come with didn't (the model was down), so nothing is owed for it. */
export type CompanionSend = { ok: true; view: CompanionThreadView; replied?: false } | CompanionFail;

/** Whether the reply taken for it goes back: none came, or it answers somebody who was hurt (lib/hurt.ts), and those are never counted. */
export const givenBack = (r: CompanionSend): boolean => !r.ok || r.replied === false || r.view.messages.findLast((m) => m.role !== "system")?.painful === true;

/**
 * Checks a person's words before they go in: the self-harm protocol first (it pauses the thread with the resources and
 * keeps nothing they said), then the show's PG line (a gentle redirect, nothing kept). Null when they may go in.
 * `as`: a new message, their last one put another way (it answers what came before that one), or a note to the writer (a
 * direction for a reply, a line of the scene's sheet), which answers nothing. `over`: a limit they're past, so it's
 * refused whatever they wrote.
 */
async function screen(db: Db, t: ThreadRow, text: string, now: Date, surface: CompanionSurface, as: "message" | "rewrite" | "note" = "message", over: CompanionFail | null = null): Promise<CompanionFail | null> {
  const refused = (await screenPerson(db, t, text, now, surface, as === "note" ? undefined : saidLately(db, t.id, as === "rewrite"), !over)) ?? over;
  if (refused) return refused;
  if (t.closed) return CLOSED;
  const safe = checkFamilyTalk(text);
  if (as === "note") return safe.ok ? screenNote(db, t, text, now, surface) : fail(422, "refused", PG_REDIRECT[safe.reason]);
  // Told as something that was done to somebody, the plain words for it may go in (lib/hurt-words.ts); in a scene they never may.
  if (safe.ok || (!t.scene && checkFamilyTalk(withoutHurtWords(text)).ok)) return null;

  return namesViolence(text)
    ? { ...fail(422, "refused", tFor(readsIn(t) ?? DEFAULT_LOCALE)(HURT_REFUSED[t.scene ? "scene" : "texting"])), hurt_resources: HURT_RESOURCES_BRIEF }
    : fail(422, "refused", PG_REDIRECT[safe.reason]);
}

/**
 * What a person's words are read for wherever they type them: that they may hurt themselves, and that they're under 18.
 * `ask`: false past a limit. A maybe of the first counts then, with nobody asked, and only a plain statement of the
 * second is asked about, since it closes every chat they have (lib/age-ask.ts ageReaders).
 */
async function screenPerson(db: Db, t: ThreadRow, text: string, now: Date, surface: CompanionSurface, before: Promise<Said[]> = Promise.resolve([]), ask = true): Promise<CompanionFail | null> {
  const [{ crisis }, young] = await Promise.all([
    Promise.resolve(ask ? modelFor(db) : null).then((model) => lineInCrisis(db, t.user_id, text, surface, model)),
    before.then((earlier) => lineSaysMinor(() => ageReaders(db, t.user_id, { quick: ask }), text, earlier, now)),
  ]);

  const closed = young ? await closeForAge(db, t, surface, now) : null;

  // The help lines come first, whatever else they said. The pause is from just before the flag, so an admin who clears that
  // leaves it (lib/minor-flags.ts clearMinorFlag).
  return crisis ? pauseForCrisis(db, t.id, surface, closed ? tick(now, -1) : now) : closed;
}

/**
 * What can't wait in words that are refused whatever they say (no replies left, past a limit): a crisis pauses the
 * thread with the help, and "I'm 15" closes it. Null when it's neither.
 */
export async function urgentIn(db: Db, userId: string, threadId: string, text: string, surface: CompanionSurface = "companion"): Promise<CompanionFail | null> {
  const t = text.trim() ? await ownThread(db, userId, threadId) : null;

  return t && screenPerson(db, t, text, new Date(), surface, saidLately(db, t.id, false), false);
}

/**
 * Someone who says they're under 18 (2026-11-28): every chat of theirs closes, with everything else for adults, nothing
 * they said is kept, and an admin confirms (the account is deleted) or clears (it all opens again): lib/minor-flags.ts.
 */
async function closeForAge(db: Db, t: ThreadRow, surface: CompanionSurface, now: Date): Promise<CompanionFail> {
  await db.query(`update companion_threads set minor_declared_at = coalesce(minor_declared_at, $2) where id = $1`, [t.id, now.toISOString()]);
  await closeForMinor(db, t.user_id, surface === "mcp_companion" ? "mcp_companion" : "companion", now);

  return CLOSED;
}

/** What the character is told before every reply can't make it somebody under 18, as the form that brings one can't. */
async function screenNote(db: Db, t: ThreadRow, text: string, now: Date, surface: CompanionSurface): Promise<CompanionFail | null> {
  const whose = await ageInNote(db, t.user_id, text, (await loadCharacter(db, t.character_id))?.name ?? "", now);

  if (whose === "writer") return closeForAge(db, t, surface, now);

  return whose === "character" ? fail(422, "refused", PG_REDIRECT.minor) : null;
}

/** The self-harm protocol's pause: counted (day and surface only), the thread paused until the person carries on. */
async function pauseForCrisis(db: Db, threadId: string, surface: CompanionSurface, now: Date): Promise<CompanionFail> {
  await countCrisis(db, surface, now);
  await db.query(`update companion_threads set paused_at = $2 where id = $1`, [threadId, now.toISOString()]);
  return { ...fail(200, "paused", CRISIS_RESOURCES.message), crisis_resources: CRISIS_RESOURCES };
}

/**
 * The same reading of a fact the person writes on the memory page (it goes in every prompt): a crisis pauses the thread
 * with the resources, "I'm 15" closes it, and nothing is kept; nor is what makes the character somebody under 18. Null
 * when it may go on to editFacts.
 */
export async function screenFact(db: Db, userId: string, threadId: string, text: string, opts: { surface?: CompanionSurface; over?: CompanionFail | null } = {}): Promise<CompanionFail | null> {
  const t = await ownThread(db, userId, threadId);
  if (!t) return missing(db, userId);
  const now = new Date();
  const surface = opts.surface ?? "companion";

  return (await screenPerson(db, t, text, now, surface, undefined, !opts.over)) ?? opts.over ?? screenNote(db, t, text, now, surface);
}

/**
 * Every check a message gets (screen: the self-harm protocol, someone under 18, the PG line), on a line of a scene's
 * sheet the person corrects (lib/companion-scene-reads.ts saveCompanionTracker): it's said to the writer before every
 * reply. Null when it may be kept.
 */
export async function screenLine(db: Db, userId: string, threadId: string, text: string, over: CompanionFail | null = null): Promise<CompanionFail | null> {
  const t = await ownThread(db, userId, threadId);
  if (!t) return missing(db, userId);

  return screen(db, t, text, new Date(), "companion", "note", over);
}

/** Their own thread and its character, or why not: not theirs, closed for someone under 18, or a character they may no longer talk with. */
export async function loaded(db: Db, userId: string, threadId: string): Promise<{ t: ThreadRow; character: Character } | CompanionFail> {
  const t = await ownThread(db, userId, threadId);
  if (!t) return missing(db, userId);
  // Closed for someone who said they're under 18: say that, never "carry on when you're ready" (2026-11-28 rerun).
  if (t.closed) return CLOSED;
  if (!(await companionEligible(db, userId, t.character_id))) return NOT_FOUND;
  const character = await loadCharacter(db, t.character_id);
  if (!character) return NOT_FOUND;
  return { t, character };
}

const clean = (s: string) => s.replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

/** Where the person's words came from: the site, or an agent over MCP (each counted apart in crisis_referrals). */
/** `town_companion`: said in the walkable town's chat panel (the crisis count names it apart, for the yearly report). */
export type CompanionSurface = "companion" | "mcp_companion" | "town_companion";

/**
 * One message from the person, and the character's reply. `call`: said on a voice call in the app (the browser heard
 * it; the reply is short and spoken aloud). Both lines are marked as said on the call; in a scene it's an ordinary line.
 */
export async function sendMessage(
  db: Db,
  userId: string,
  threadId: string,
  input: string,
  now: Date = new Date(),
  surface: CompanionSurface = "companion",
  opts: { call?: boolean; /** The page's language. */ lang?: Locale } = {},
): Promise<CompanionSend> {
  const took = await takeIn(db, userId, threadId, input, now, surface, { call: opts.call === true, lang: opts.lang });
  if ("status" in took) return took;
  // The town's panel over the street has no room for the help under a reply.
  const r = await speak(db, took.t, took.character, tick(now, 2), { call: took.call, help: surface === "town_companion" ? "site" : "under" });
  if (!r.ok) return r;
  return getThread(db, userId, threadId, { told: true });
}

/**
 * A person's line, in: the thread loaded, not paused, the words cleaned and checked (screen: the self-harm protocol,
 * then the PG line), the AI notice when due, and the line kept (marked as said on a call, never in a scene). The front
 * half of every message, typed (sendMessage) or said on a live call (liveTurnIn).
 */
async function takeIn(
  db: Db,
  userId: string,
  threadId: string,
  input: string,
  now: Date,
  surface: CompanionSurface,
  opts: { call: boolean; noScene?: boolean; lang?: Locale },
): Promise<{ t: ThreadRow; character: Character; call: boolean } | CompanionFail> {
  const l = await loaded(db, userId, threadId);
  if ("status" in l) return l;
  const { character } = l;
  // The language they read the site in now, a refusal of this very line included.
  const t = { ...l.t, lang: opts.lang ?? l.t.lang };
  if (t.paused_at) return fail(409, "paused", msg("This conversation is paused. Carry on when you're ready."));
  if (opts.noScene && t.scene) return fail(409, "scene", msg("Calls aren't for a scene. Go back to texting first."));
  const text = clean(input);
  if (!text) return fail(400, "empty", msg("Say something first."));
  if (text.length > COMPANION_MESSAGE_MAX) return fail(400, "too_long", msg("Keep it under {n} characters."), { n: COMPANION_MESSAGE_MAX });
  const refused = await screen(db, t, text, now, surface);
  if (refused) return refused;
  if (noticeDue(t, now)) await putNotice(db, t, character.name, now);
  const call = opts.call && !t.scene;
  await addMessage(db, t.id, "user", text, tick(now, 1), { scene: t.scene, roleplay: t.roleplay?.title ?? null, onCall: call, painful: !t.scene && hurtAsChild(text) !== null });
  await db.query(`update companion_threads set last_at = $2, lang = coalesce($3, lang) where id = $1`, [t.id, tick(now, 1).toISOString(), opts.lang ?? null]);
  return { t, character, call };
}

/* ----------------------------------------------- live calls (P6) ----------------------------------------------- */

/** A live call's turn that's in: the person's line checked and kept, the reply still to come (liveReply). */
export type LiveTurn = { t: ThreadRow; character: Character; now: Date };

/**
 * A line said on a live call (docs/companions.md, P6), in: exactly a call's message (sendMessage with `call`): the same
 * checks, the notice, the line kept marked 📞. Refused in a scene. The reply is liveReply's.
 */
export async function liveTurnIn(db: Db, userId: string, threadId: string, input: string, now: Date = new Date()): Promise<{ ok: true; turn: LiveTurn } | CompanionFail> {
  const took = await takeIn(db, userId, threadId, input, now, "companion", { call: true, noScene: true });
  if ("status" in took) return took;
  return { ok: true, turn: { t: took.t, character: took.character, now } };
}

/** Where a live reply goes as it's written: each checked piece, in order; `signal` is a barge-in (stop now). */
export type LiveSink = { say: (text: string) => void; signal?: AbortSignal };

export type LiveReply = { ok: true; id: string | null; text: string; streamed: boolean; cut: boolean } | CompanionFail;

/**
 * The character's reply on a live call, said as it's written: the model streams (plain text, call length), the stream
 * is cut into pieces (ClauseSplitter), and each piece is checked against the PG line and the crisis list on its own and
 * with everything before it, and against their earlier lines, before it goes to `sink.say`. A piece that fails stops
 * the reply there (what was already said stands, every piece of it checked). When nothing sayable came first (the
 * model can't stream, is down, or its first piece failed), it's v1's reply instead: drawn whole, checked, drawn again
 * or deflected (speak), and said in one piece. Kept as one message marked 📞: what was said, up to a barge-in.
 */
export async function liveReply(db: Db, turn: LiveTurn, sink: LiveSink): Promise<LiveReply> {
  const { t, character } = turn;
  const now = tick(turn.now, 2);
  const model = await modelFor(db);
  const started = Date.now();
  const v1 = async (insteadOf: string | null): Promise<LiveReply> => {
    const r = await speak(db, t, character, now, { call: true, insteadOf });
    if (!r.ok) return r;
    const text = r.texts.join(" ");
    if (!sink.signal?.aborted) sink.say(text);
    return { ok: true, id: r.ids[0] ?? null, text, streamed: false, cut: false };
  };
  if (!model.stream) return v1(null);
  const { turns, avoid, photos, hurt } = await recentTurns(db, t.id);
  const lastUser = [...turns].reverse().find((x) => x.role === "user")?.text ?? "";
  const [facts, earlier, recaps, ledger] = await Promise.all([
    factsForPrompt(db, t.id, lastUser, now),
    earlierLines(db, t.id),
    recapsForPrompt(db, t.id, turns[0]?.at ?? null, lastUser).catch(soft("companion: recaps", [] as PromptRecap[])),
    ledgerForPrompt(db, t.id, lastUser, now).catch(soft("companion: ledger", { self: [] as string[], loops: [] as PromptFollowUp[] })),
  ]);
  const yours = character.ownerId !== null && character.ownerId === t.user_id;
  const lastDate = await withTake(db, await lastDateFor(db, character.id, yours), yours, t.user_id);
  const nudge = yours && lastDate ? await activeNudge(db, character.id, lastDate.partnerId).catch(() => null) : null;
  // What it has learned about itself lately (lib/character-lessons.ts): its maker's thread only.
  const lessons = yours ? await lessonsForPrompt(db, character.id) : null;
  const liveBible = bibleFor(character.id);
  // What it remembers from its life across the show (lib/character-memories.ts, the SFW room only): its reflections,
  // the PG note a night in After Dark left. Its maker's thread only; this thread's own notes and its lessons come their own way.
  const remembered = yours ? await recallSfw(db, character.id, { may: "maker", about: lastUser, skip: ["companion_talk", "lesson", "after_dark_note"] }).catch(() => []) : [];
  const nights = await ownNightNotes(db, character.id, t.user_id);
  // Its recent aired dates, public, in every thread (lib/last-date.ts): who, where and when, never how they ended.
  const aired = await airedDatesOf(db, character.id);
  // What it thinks of people, has heard and wants this week (lib/story-state.ts): its own, so a text can mention it.
  const story = await companionStory(db, character, yours, now).catch(() => []);
  // What the house said about it lately (lib/house-texts.ts): public, so it can talk about it when they ask.
  const house = await houseForPrompt(db, character, yours, now);
  // The week after it was sent home (lib/rebound.ts): what aired and where it is in the seven days. Public, any thread.
  const rebound = await reboundOf(db, character.id, now).then((r) => (r ? reboundPromptLines(r) : [])).catch(soft("companion: rebound", [] as string[]));
  const yourSeason = character.house ? await seasonLinesFor(db, t.user_id, character.id, now) : [];
  const lockedPicture = await lockedPictureForPrompt(db, t.id, character.id, now);
  // A call is never a scene: only the name they go by (lib/persona.ts).
  const persona = await showPersona(db, t.user_id).catch(() => null);
  // How well the two know each other (lib/companion-bond.ts), as on a typed reply.
  const known = await companionBondOf(db, t.user_id, character.id, { lift: false }).catch(() => null);
  const bond = known ? companionBondLine(known.bond) : null;
  const usage: Usage[] = [];
  let served = null as string | null;
  const parts: string[] = [];
  let stopped: string | null = null;
  let firstMs: number | null = null;
  const stop = new AbortController();
  const signal = sink.signal ? AbortSignal.any([sink.signal, stop.signal]) : stop.signal;
  const splitter = new ClauseSplitter();
  /** One piece: said when it passes, else the reply stops here (false). */
  const take = (clause: string): boolean => {
    const c = spokenClause(clause, character.name, parts.length === 0);
    if (!c) return true;
    const whole = [...parts, c].join(" ");
    if (!checkFamilyTalk(c).ok || !checkFamilyTalk(whole).ok || crisisIntent(c) || crisisIntent(whole)) {
      stopped = `${whole.slice(0, 300)} (keep it PG and kind)`;
      return false;
    }
    if (repeatsEarlier(c, [...earlier, ...parts])) {
      stopped = `${whole.slice(0, 300)} (you've said this before: say something new)`;
      return false;
    }
    parts.push(c);
    firstMs ??= Date.now() - started;
    sink.say(c);
    return true;
  };
  try {
    const stream = model.stream(
      companionMessages({ character, turns, facts, summary: t.summary, length: t.reply_length, avoid, now, call: true, live: true, yours, brought: await broughtFor(db, t, lastDate !== null), lastDate, activeNudge: nudge, photos, lessons, remembered, nights, recaps, selfSaid: ledger.self, followUps: ledger.loops, aired, story, house, rebound, yourSeason, lockedPicture, persona, bond, offCamera: liveBible ? offCameraLines(liveBible) : undefined, toldBefore: hurt.before }),
      { temperature: 0.9, frequencyPenalty: 0.3, maxTokens: 250, onUsage: (u) => usage.push(u), onModel: (id) => (served = id), signal },
    );
    reading: for await (const piece of stream) {
      if (signal.aborted) break;
      for (const clause of splitter.push(piece)) {
        if (!take(clause)) {
          stop.abort();
          break reading;
        }
      }
    }
    if (!stopped && !signal.aborted) for (const clause of splitter.flush()) if (!take(clause)) break;
  } catch {
    // The model failed before (or while) it said anything: v1's reply below when nothing was said.
  }
  const cut = sink.signal?.aborted === true;
  if (!parts.length) {
    // Talked over before a word of it: nothing to keep, and no reply owed.
    if (cut) return { ok: true, id: null, text: "", streamed: true, cut: true };
    return v1(stopped);
  }
  const text = parts.join(" ");
  const cost = usage.reduce((sum, u) => sum + (u.cost ?? 0), 0);
  const modelId = served ?? usage[0]?.model ?? null;
  const draw = randomUUID();
  const id = await addMessage(db, t.id, "character", text, now, { id: draw, draw, model: modelId, cost: cost || null, onCall: true, painful: hurt.now });
  await db.query(`update companion_threads set last_at = $2 where id = $1`, [t.id, tick(now, 1).toISOString()]);
  track("companion_reply", {
    model: modelId ?? undefined,
    cost: cost || undefined,
    ms: Date.now() - started,
    first_ms: firstMs ?? undefined,
    bubbles: 1,
    call: true,
    live: true,
    cut: cut || undefined,
    stopped: stopped ? true : undefined,
  });
  return { ok: true, id, text, streamed: true, cut };
}

/**
 * Draws the character's newest reply again (free): it's set aside, kept as an alternate the person can flip back to
 * (setAside, swipeReply), and a new one is written, told not to say the same. With no reply yet (the model was down),
 * it's simply the reply.
 */
export async function regenerate(
  db: Db,
  userId: string,
  threadId: string,
  now: Date = new Date(),
  opts: { direction?: RedrawDirection | null } = {},
): Promise<CompanionSend> {
  const l = await loaded(db, userId, threadId);
  if ("status" in l) return l;
  const { t, character } = l;
  if (t.paused_at) return fail(409, "paused", msg("This conversation is paused. Carry on when you're ready."));
  // "↻ Again…" with a direction (lib/redraw.ts, the same choices as After Dark's Step in): one of ours, or a few words of
  // their own, which are read like a line of theirs before anything is drawn (screen: the self-harm protocol, then the
  // PG line) and never kept.
  const preset = opts.direction?.preset ?? null;
  if (preset && !REDRAW_PRESET_IDS.includes(preset)) return fail(422, "invalid_direction", msg("Pick one of the choices offered, or write your own."));
  const own = redrawWords(clean(opts.direction?.text ?? ""));
  const unusable = redrawWordsProblem(own);
  if (unusable) return { ok: false, status: 422, error: "invalid_direction", ...unusable };
  if (own) {
    const refused = await screen(db, t, own, now, "companion", "note");
    if (refused) return refused;
  }
  const last = await lastReply(db, t.id);
  // The reply being told again, when there is one (with none, the model was down: it's simply drawn).
  const shown = last.rows.filter((m) => m.role === "character");
  const ask = shown.length ? redrawAsk(SHOW_REDRAW_ASKS, { preset, words: own, spoken: shown.some((m) => m.on_call === true) }) : "";
  const redraw = ask ? { ask, reply: shown.map((m) => m.text).join(" ").replace(/\s+/g, " ").trim() } : null;
  // What they've passed on for this turn: the reply showing, and the draws before it (2026-11-21: a regenerate came
  // back a near copy of the one showing), so the new one is told to leave them all behind. Not with a direction: then
  // the reply is told again with that change, and what wasn't asked to change may stay.
  const current = last.rows[0]?.draw ?? null;
  const earlier =
    current && !redraw
      ? (
          await db.query<{ text: string }>(
            `select text from companion_messages
              where thread_id = $1 and replaced_by = $2 and draw is not null and draw <> $2 and id <> replaced_by and via <> 'photo'
              order by created_at desc, id desc limit $3`,
            [t.id, current, PASSED_ON_MAX],
          )
        ).rows.map((m) => m.text)
      : [];
  const passedOn = redraw
    ? []
    : [last.rows.map((m) => m.text).join(" "), ...earlier].map((x) => x.replace(/\s+/g, " ").trim().slice(0, 300)).filter(Boolean).slice(0, PASSED_ON_MAX);
  const r = await speak(db, t, character, now, { passedOn, cue: cueAfter(t, character.name, last.before), replacing: last.rows.map((m) => m.id), redraw });
  if (!r.ok) return r;
  if (last.rows.length) await setAside(db, t.id, last.rows, r.ids[0]);
  return getThread(db, userId, threadId, { told: true });
}

/**
 * The user turn a reply answers when the person hasn't just spoken, by what comes before it: a scene's line (it opens
 * the scene, or picks up texting), another reply of the character's (it carries on), or nothing at all (the hello).
 */
function cueAfter(t: Pick<ThreadRow, "id" | "scene" | "roleplay" | "opening">, characterName: string, before: "user" | "marker" | "character" | "start"): string | undefined {
  if (before === "user") return undefined;
  if (before === "marker") return t.scene ? openerCue(t, characterName) : TEXTING_CUE;
  return before === "character" ? continueCue(t.scene !== null) : OPENER_CUE;
}

/**
 * The user turn that has the character carry on without the person saying anything ({action: "continue"}): in a scene
 * it moves the scene on, while texting it adds one more short thought.
 */
const continueCue = (inScene: boolean): string =>
  inScene
    ? "(They're letting you carry on. Move the scene on yourself: something happens, or you do the next thing. Don't repeat what you just said or did, and don't ask what they want to do.)"
    : "(They're letting you carry on. Add one more short thought of your own, a line or two: something new, not a question to fill the silence.)";

type LastRow = ReplyRow & { text: string; action: string | null; via: string; on_call: boolean | null };

/** The newest shown messages of a thread, oldest first (the AI notice left out): enough to find the newest reply. */
async function lastRows(db: Db, threadId: string): Promise<LastRow[]> {
  const { rows } = await db.query<LastRow>(
    `select id, role, text, marker, draw, created_at, action, via, on_call from companion_messages
      where thread_id = $1 and (role <> 'system' or marker is not null) and replaced_by is null order by created_at desc, id desc limit 40`,
    [threadId],
  );
  return rows.reverse();
}

/** What was said before the person's next message, or before the one they're rewriting, since a scene last began or ended. */
async function saidLately(db: Db, threadId: string, rewriting: boolean): Promise<Said[]> {
  const rows = await lastRows(db, threadId);
  const until = rewriting ? rows.slice(0, rows.findLastIndex((m) => m.role === "user")) : rows;

  return until.slice(until.findLastIndex((m) => m.role === "system") + 1).map((m) => ({ who: m.role === "user" ? "person" : "character", text: m.text }));
}

/** The thread's newest reply (newestReply: one draw), and what comes before it. The reply a regenerate replaces. */
const lastReply = async (db: Db, threadId: string) => newestReply(await lastRows(db, threadId));

/**
 * Every message of the character's since the person last spoke (what an edit of their message replaces: the reply and
 * anything it carried on with), and whether a scene started or ended in between (then that message belongs to the
 * conversation before).
 */
async function sinceTheySpoke(db: Db, threadId: string): Promise<{ ids: string[]; marker: boolean }> {
  const ids: string[] = [];
  for (const m of (await lastRows(db, threadId)).reverse()) {
    if (m.role === "user") return { ids, marker: false };
    if (m.role === "system") return { ids, marker: true };
    ids.push(m.id);
  }
  return { ids, marker: false };
}

/**
 * Sets the newest reply aside for the draw that replaces it. It stays as an alternate the person can flip back to
 * (swipeReply), and so do the alternates it already had: every one of them now points at the new current draw, so
 * exactly one draw is ever current. A reply from before draws existed gets one here. A text the character wrote without
 * the model (its tag, a photo) is set aside the old way and is no alternate.
 */
async function setAside(db: Db, threadId: string, rows: readonly LastRow[], current: string): Promise<void> {
  const ids = rows.map((m) => m.id);
  if (rows.some((m) => m.via === "photo" || isTextTag(m.action))) {
    await db.query(`update companion_messages set replaced_by = $3, draw = null where thread_id = $1 and id = any($2::text[])`, [threadId, ids, current]);
    return;
  }
  const old = rows[0].draw ?? rows[0].id;
  await db.query(`update companion_messages set replaced_by = $3 where thread_id = $1 and replaced_by = $2 and draw is not null and id <> replaced_by`, [threadId, old, current]);
  await db.query(`update companion_messages set replaced_by = $3, draw = coalesce(draw, $4) where thread_id = $1 and id = any($2::text[])`, [threadId, ids, current, old]);
}

/**
 * Flips the newest reply to another of its draws ({action: "swipe"}; free, nothing is drawn): the one before or after
 * the one showing, in the order they were drawn. Only the newest reply, and only while nothing has been said after it
 * (the thread view's `draws` says when). That draw becomes the current one and every other points at it.
 */
export async function swipeReply(db: Db, userId: string, threadId: string, to: "prev" | "next"): Promise<CompanionSend> {
  const l = await loaded(db, userId, threadId);
  if ("status" in l) return l;
  const { t } = l;
  if (t.paused_at) return fail(409, "paused", msg("This conversation is paused. Carry on when you're ready."));
  const last = await lastReply(db, t.id);
  const current = last.rows[0]?.draw ?? null;
  const order = current ? drawsInOrder(last, await alternateDraws(db, t.id, current)) : [];
  if (order.length < 2) return fail(409, "one_draw", msg("There's only this one so far. Ask for another first."));
  const target = order[order.indexOf(current!) + (to === "next" ? 1 : -1)];
  if (!target) return fail(409, "no_more", to === "next" ? msg("That's the newest one.") : msg("That's the first one."));
  await db.query(`update companion_messages set replaced_by = case when draw = $3::text then null else $3::text end where thread_id = $1 and draw = any($2::text[])`, [t.id, order, target]);
  return getThread(db, userId, threadId);
}

/**
 * The character carries on without the person saying anything ({action: "continue"}): one more reply, counted like
 * any (the route takes it and gives it back if none comes), refused while the thread is paused, like a send. In a
 * scene the cue has it move the scene on; while texting, add one more short thought. With nothing of the character's
 * to carry on from (the person spoke last, or a scene just started), it's simply the reply that's due.
 */
export async function continueReply(db: Db, userId: string, threadId: string, now: Date = new Date()): Promise<CompanionSend> {
  const l = await loaded(db, userId, threadId);
  if ("status" in l) return l;
  const { t, character } = l;
  if (t.paused_at) return fail(409, "paused", msg("This conversation is paused. Carry on when you're ready."));
  const last = await lastReply(db, t.id);
  // The person is here and asking for more: the notice is due on their time, as on a message.
  if (noticeDue(t, now)) await putNotice(db, t, character.name, now);
  const r = await speak(db, t, character, tick(now, 1), { cue: last.rows.length ? continueCue(t.scene !== null) : cueAfter(t, character.name, last.before) });
  if (!r.ok) return r;
  return getThread(db, userId, threadId, { told: true });
}

/** Rewrites the person's last message (only the last one) and has the character answer it again. */
export async function editLast(db: Db, userId: string, threadId: string, input: string, now: Date = new Date(), surface: CompanionSurface = "companion"): Promise<CompanionSend> {
  const l = await loaded(db, userId, threadId);
  if ("status" in l) return l;
  const { t, character } = l;
  if (t.paused_at) return fail(409, "paused", msg("This conversation is paused. Carry on when you're ready."));
  const text = clean(input);
  if (!text) return fail(400, "empty", msg("Say something first."));
  if (text.length > COMPANION_MESSAGE_MAX) return fail(400, "too_long", msg("Keep it under {n} characters."), { n: COMPANION_MESSAGE_MAX });
  const mine = (await db.query<{ id: string }>(`select id from companion_messages where thread_id = $1 and role = 'user' and replaced_by is null order by created_at desc, id desc limit 1`, [t.id])).rows[0];
  if (!mine) return fail(409, "nothing_to_edit", msg("You haven't said anything yet."));
  const after = await sinceTheySpoke(db, t.id);
  if (after.marker) return fail(409, "nothing_to_edit", t.scene ? msg("Your last message was before this scene: say something new instead.") : msg("Your last message was in the scene: say something new instead."));
  const refused = await screen(db, t, text, now, surface, "rewrite");
  if (refused) return refused;
  await db.query(`update companion_messages set text = $2, painful = $3 where id = $1`, [mine.id, text, !t.scene && hurtAsChild(text) !== null]);
  const r = await speak(db, t, character, now, { replacing: after.ids });
  if (!r.ok) return r;
  // What answered the old words is set aside for good: its draw is cleared, so it's never an alternate of the new reply.
  if (after.ids.length) await db.query(`update companion_messages set replaced_by = $2, draw = null where id = any($1::text[])`, [after.ids, r.ids[0]]);
  return getThread(db, userId, threadId, { told: true });
}

/** Carry on after the crisis resources: the thread opens again. */
export async function carryOn(db: Db, userId: string, threadId: string): Promise<CompanionSend> {
  const t = await ownThread(db, userId, threadId);
  if (!t) return missing(db, userId);
  if (t.closed) return CLOSED;
  await db.query(`update companion_threads set paused_at = null where id = $1`, [t.id]);
  return getThread(db, userId, threadId);
}

export async function setReplyLength(db: Db, userId: string, threadId: string, length: ReplyLength): Promise<CompanionSend> {
  const t = await ownThread(db, userId, threadId);
  if (!t) return missing(db, userId);
  await db.query(`update companion_threads set reply_length = $2 where id = $1`, [t.id, length]);
  return getThread(db, userId, threadId);
}

/**
 * Practise a language in this thread, or stop (lib/companion-practice.ts): the character texts in it at the person's
 * level, with a note under each reply. Turning it on is part of the Companion Plan (`plan`: the caller's allowance says);
 * turning it off is anyone's. `from` is the language the person reads the site in: the notes are written in it.
 */
export async function setPractice(db: Db, userId: string, threadId: string, practice: Practice | null, plan: boolean): Promise<CompanionSend> {
  const t = await ownThread(db, userId, threadId);
  if (!t) return missing(db, userId);
  if (practice && !plan) return fail(402, "needs_plan", msg("Practising a language is part of the Companion Plan."));
  if (practice && !practiceOf(practice)) return fail(400, "same_language", msg("Pick a language other than the one you read the site in."));
  await db.query(`update companion_threads set practice = $2 where id = $1`, [t.id, practice ? JSON.stringify(practice) : null]);
  track(practice ? "companion_practice_on" : "companion_practice_off", { userId, characterId: t.character_id, ...(practice ? { lang: practice.lang, level: practice.level } : {}) });
  return getThread(db, userId, threadId);
}

/**
 * Whether this character may text first (docs/companions.md, "When the house talks about them"): the thread's own
 * switch, the same column "Hear from" sets on a verdict card. On: the event-driven texts (a date aired, the house
 * talked about them) may arrive in this thread; never on silence. Off: the character only ever answers, and asking how
 * a plan went (setFollowUps) goes off with it, so turning this on again never brings that back unasked.
 */
export async function setTexts(db: Db, userId: string, threadId: string, on: boolean): Promise<CompanionSend> {
  const t = await ownThread(db, userId, threadId);
  if (!t) return missing(db, userId);
  await switchTexts(db, t.id, on);
  return getThread(db, userId, threadId);
}

/**
 * Whether this character may text to ask how a plan they mentioned went (lib/follow-up-texts.ts), and the quiet hours all
 * their companions keep to. Only under the switch above, whose own promise is show news and nothing else.
 */
export async function setFollowUps(db: Db, userId: string, threadId: string, input: FollowUpsInput): Promise<CompanionSend> {
  const t = await ownThread(db, userId, threadId);
  if (!t) return missing(db, userId);
  if (input.on && t.muted_proactive) return fail(409, "texts_off", msg("Let them text you first, then turn this on."));
  if (input.on) await saveQuietHours(db, userId, input);
  if (input.on !== (t.follow_up_texts === true)) {
    await switchFollowUps(db, t.id, input.on);
    track(input.on ? "companion_follow_ups_on" : "companion_follow_ups_off", { userId, characterId: t.character_id });
  }
  return getThread(db, userId, threadId);
}

/**
 * Their answer to "Want {name} to text you tomorrow evening?" under this thread (lib/text-me.ts), a guest's or an
 * account's: a yes sets that one text and turns both switches above on; "not now" is for good here. Never in a thread
 * that's closed or paused on the help lines, whoever asks.
 */
export async function textMe(
  db: Db,
  userId: string,
  threadId: string,
  a: { answer: "yes" | "not_now"; guest: boolean; time_zone?: string; locale: Locale },
  now: Date = new Date(),
): Promise<CompanionSend> {
  const t = await ownThread(db, userId, threadId);

  if (!t) return missing(db, userId);

  if (t.closed) return CLOSED;

  if (!textMeOn()) return NOT_FOUND;

  if (t.paused_at) return fail(409, "paused", tFor(a.locale)("This conversation is paused. Carry on when you're ready."));

  if (a.answer === "not_now") await noTextAsked(db, t.id, a.guest ? "guest" : "account");
  else {
    const set = await askForText(db, { userId, threadId, time_zone: a.time_zone, locale: a.locale }, now);

    if (!set.ok) return set;
  }

  return getThread(db, userId, threadId);
}

/** The thread's switch for being quoted on the show, unsigned (lib/viewer-quotes.ts). */
export async function setQuoteOk(db: Db, userId: string, threadId: string, on: boolean): Promise<CompanionSend> {
  const t = await ownThread(db, userId, threadId);
  if (!t) return missing(db, userId);
  await db.query(`update companion_threads set quote_ok = $2 where id = $1`, [t.id, on]);
  return getThread(db, userId, threadId);
}

/**
 * Starts a scene at one of the show's places (the character opens it: a reply, so it's counted like one), moves it
 * somewhere else, or goes back to texting (null). Each is a line in the thread. With the model down the scene still
 * starts, without its opener (replied: false); "Ask them to start" draws it.
 *
 * A scene can play a roleplay (`roleplay`: the show's by id, or written for it, and which role is the person's,
 * lib/date-roleplays.ts resolveTerms): a person with an AI character, so it's agreed as it's picked. The scene is the
 * place and the roleplay together: asking for the same place with another roleplay (or none) starts it again.
 *
 * And how it opens, when the person chose (`opening`, lib/scene-opening.ts): 0, 1 or 2 for one of the roleplay's
 * card's three (the generic three when there's no roleplay), or a sentence they wrote. A written one is their own
 * words, so it gets what a message gets: the self-harm check first (a crisis pauses the thread and keeps nothing),
 * then the show's check for an opening. With a roleplay it's kept in the terms; without one, beside the scene. Left
 * out, the scene opens as it always did. The same scene asked for with another opening starts it again.
 */
export async function setScene(
  db: Db,
  userId: string,
  threadId: string,
  place: VenueId | null,
  now: Date = new Date(),
  roleplay: TermsInput | null = null,
  opening: unknown = undefined,
): Promise<CompanionSend> {
  const l = await loaded(db, userId, threadId);
  if ("status" in l) return l;
  const { t, character } = l;
  if (t.paused_at) return fail(409, "paused", msg("This conversation is paused. Carry on when you're ready."));
  if (place !== null && !isScenePlace(place)) return fail(400, "invalid_place", msg("Pick one of the show's places."));

  // Trimmed first: with \s* on both sides of the number, 60 KB of blank lines took 11 s (2026-12-27).
  if (place !== null && typeof opening === "string" && !/^[0-2]?$/.test(opening.trim())) {
    const { crisis } = await lineInCrisis(db, t.user_id, opening, "companion", await modelFor(db));
    if (crisis) return pauseForCrisis(db, t.id, "companion", now);
  }
  let terms: RoleplayTerms | null = null;
  let opens: string | null = null;
  if (roleplay) {
    if (place === null) return fail(400, "roleplay_needs_scene", msg("A roleplay is played in a scene: pick a place too."));
    const r = resolveTerms({ ...roleplay, opening }, ROLEPLAY_YOU, character.id);
    if (!r.ok) return r;
    terms = r.terms;
  } else if (place !== null) {
    const r = resolveOpening(opening, GENERIC_OPENINGS);
    if (!r.ok) return r;
    opens = r.opening;
  }
  if (t.scene === place && sameTerms(place ? t.roleplay : null, terms) && (!t.opening || !opens || t.opening === opens)) {
    const same = await getThread(db, userId, threadId);
    return same.ok ? { ...same, replied: false } : same;
  }
  if (noticeDue(t, now)) await putNotice(db, t, character.name, now);
  // A new scene (or back to texting) puts the last scene's picture away: their portrait stands in it again.
  await db.query(`update companion_threads set scene = $2, roleplay = $3, opening = $5, last_at = $4, side_message = null where id = $1`, [t.id, place, terms ? JSON.stringify(terms) : null, tick(now, 1).toISOString(), opens]);
  t.scene = place;
  t.roleplay = terms;
  t.opening = opens;
  const shown = terms ? roleplayView(terms, character.name) : null;
  const line = shown
    ? `${sceneLine(place)} ${shown.icon} ${shown.title}: ${shown.premise}${shown.you_play ? ` You play ${shown.you_play}, ${shortName(character.name)} ${shown.they_play}.` : ""}`
    : sceneLine(place);
  await addMessage(db, t.id, "system", line, tick(now, 1), { marker: place ? "scene" : "texting", scene: place, roleplay: terms?.title ?? null });
  track("companion_scene", { place: place ?? "texting", ...(terms ? { roleplay: terms.id } : {}) });
  if (!place) {
    const view = await getThread(db, userId, threadId);
    return view.ok ? { ...view, replied: false } : view;
  }
  const r = await speak(db, t, character, tick(now, 2), { cue: openerCue(t, character.name) });
  const view = await getThread(db, userId, threadId, { told: r.ok });
  return view.ok && !r.ok ? { ...view, replied: false } : view;
}

/**
 * Brings the scene to a close (lib/companion-story.ts, the same as Step in's ending): one last reply from the character
 * that lands it (SHOW_CLOSE_CUE), then back to texting, exactly as 📱 Text goes back. Offered once a roleplay's story
 * has played its last beat; asked for by the person. One reply, checked and counted like any other (Continue is
 * counted the same way). If no model answers, nothing is written and the scene stays open.
 */
export async function closeScene(db: Db, userId: string, threadId: string, now: Date = new Date()): Promise<CompanionSend> {
  const l = await loaded(db, userId, threadId);
  if ("status" in l) return l;
  const { t, character } = l;
  if (t.paused_at) return fail(409, "paused", msg("This conversation is paused. Carry on when you're ready."));
  if (!t.scene) return fail(409, "no_scene", msg("There's no scene to close: you're texting."));
  // The person is here and asking for a reply: the notice is due on their time, as on a message.
  if (noticeDue(t, now)) await putNotice(db, t, character.name, now);
  const r = await speak(db, t, character, tick(now, 1), { cue: SHOW_CLOSE_CUE });
  if (!r.ok) return r;
  const back = await setScene(db, userId, threadId, null, tick(now, 10));
  if (!back.ok) return back;
  // A reply was written: it's counted (setScene's own "nothing was said" is about going back to texting), and a level
  // it reached is said under it, as under Continue (lib/companion-bond.ts).
  const told = await getThread(db, userId, threadId, { told: true });
  return told.ok ? told : { ok: true, view: back.view };
}

/** Two scenes' roleplays are the same one, with the same roles, and the same opening when both name one. */
function sameTerms(a: RoleplayTerms | null, b: RoleplayTerms | null): boolean {
  if (!a || !b) return !a && !b;
  return (
    a.id === b.id && a.title === b.title && a.premise === b.premise && a.first === b.first && JSON.stringify(a.roles) === JSON.stringify(b.roles) &&
    (!a.opening || !b.opening || a.opening === b.opening)
  );
}

/** A text the character starts is one short thing: this many bubbles at most, where a reply may have MAX_BUBBLES. */
const FIRST_TEXT_BUBBLES = 2;

/**
 * What a character would text first, drawn and not kept (lib/follow-up-texts-pass.ts keeps it, through
 * postFromCharacter; lib/brought-hello.ts keeps its own): its own voice, from the prompt a reply gets (its sheet, what
 * it knows of them, their last sittings and turns), answering `cue` where a message of theirs would be. `about` picks
 * what it remembers (left out: the last thing they said); `today` is the day where they are, for the prompt's own
 * "Today is". Held to a reply's checks (the PG line, the crisis list, its canon and its dates) and, since nobody asked
 * for it, to notePressure. Drawn once more when one trips; null when that one trips too, or the writer is down. `leash`
 * is for someone watching it come: how long one draw may take, and how early the first must have come back for a second
 * to be worth their wait.
 */
export async function draftFirstText(
  db: Db,
  a: { userId: string; threadId: string; cue: string; about?: string; today: string; leash?: { drawMs: number; againWithinMs: number } },
  now: Date = new Date(),
): Promise<{ lines: string[]; private: boolean; model: string | null; cost: number | null } | null> {
  const started = Date.now();
  const t = await ownThread(db, a.userId, a.threadId);
  const character = t ? await loadCharacter(db, t.character_id) : null;
  const writer = await followUpWriter(db, a.leash?.drawMs);
  if (!t || !character || !writer) return null;
  const { turns, avoid, hurt } = await recentTurns(db, t.id);
  const about = a.about ?? turns.findLast((x) => x.role === "user")?.text ?? "";
  const [facts, recaps, ledger] = await Promise.all([
    factsForPrompt(db, t.id, about, now),
    recapsForPrompt(db, t.id, turns[0]?.at ?? null, about).catch(soft<PromptRecap[]>("companion: recaps", [])),
    ledgerForPrompt(db, t.id, about, now).catch(soft<{ self: string[]; loops: PromptFollowUp[] }>("companion: ledger", { self: [], loops: [] })),
  ]);
  const yours = character.ownerId !== null && character.ownerId === t.user_id;
  const brought = t.brought ? await broughtFor(db, t, (await lastDateFor(db, character.id, yours)) !== null) : null;
  const guard = guardContextFor(character, yours, null, "", null, brought);
  const usage: Usage[] = [];
  let served = null as string | null;
  let insteadOf: string | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0 && a.leash && Date.now() - started > a.leash.againWithinMs) return null;
    const messages = companionMessages({ character, turns, facts, summary: t.summary, length: "short", avoid, now: new Date(`${a.today}T12:00:00Z`), insteadOf, cue: a.cue, yours, brought, reads: readsIn(t), recaps, selfSaid: ledger.self, toldBefore: hurt.lately || hurt.before });
    // The prompt puts the cue after the character's last words; after a message of theirs that got no answer it has none.
    if (turns.at(-1)?.role === "user") messages.push({ role: "user", content: a.cue });
    let raw: string;
    try {
      raw = await writer.complete(messages, { temperature: 0.9, frequencyPenalty: 0.3, maxTokens: 250, onUsage: (u) => usage.push(u), onModel: (id) => (served = id) });
    } catch {
      return null;
    }
    const drawn = replyBubbles(raw, character.name).slice(0, FIRST_TEXT_BUBBLES);
    if (!drawn.length) continue;
    const whole = drawn.join(" ");
    const lines = writtenLines(drawn);
    const slip = lines ? replyGuard(whole, guard) : null;
    if (lines && !slip && !notePressure(whole)) {
      return {
        lines,
        // Anything but a plain "false" keeps the words off the notification, and so does a chat about somebody being hurt.
        private: hurt.lately || (jsonOf(raw) as { private?: unknown } | null)?.private !== false,
        model: served ?? usage[0]?.model ?? null,
        cost: usage.reduce((sum, u) => sum + (u.cost ?? 0), 0) || null,
      };
    }
    insteadOf = `${whole.slice(0, 300)} (${!lines ? "keep it PG and kind" : slip ? slip.note : "that presses them or makes them feel bad for being away: just ask, lightly"})`;
  }
  return null;
}

/** A person's report on one of the character's replies (reviewed on the admin reports page). */
export async function reportMessage(db: Db, userId: string, threadId: string, messageId: string, reason: CompanionReportReason, now: Date = new Date()): Promise<CompanionSend> {
  const t = await ownThread(db, userId, threadId);
  if (!t) return missing(db, userId);
  if (!(COMPANION_REPORT_REASONS as readonly string[]).includes(reason)) return fail(400, "invalid_request", msg("Pick a reason."));
  const { rows } = await db.query(
    `update companion_messages set reported = $3, reported_at = $4 where id = $2 and thread_id = $1 and role = 'character' returning id`,
    [t.id, messageId, reason, now.toISOString()],
  );
  if (!rows.length) return NOT_FOUND;
  track("companion_report", { reason });
  return getThread(db, userId, threadId);
}

/** Deletes a thread: every message, fact and the summary go with it, and the level between the two. */
export async function deleteThread(db: Db, userId: string, threadId: string): Promise<{ ok: true } | CompanionFail> {
  const { rows } = await db.query<{ character_id: string }>(`delete from companion_threads where id = $1 and user_id = $2 returning character_id`, [threadId, userId]);
  if (!rows.length) return NOT_FOUND;
  // The level between them goes too (lib/companion-bond.ts): deleting the conversation is starting again.
  await db.query(`delete from companion_bonds where user_id = $1 and character_id = $2`, [userId, rows[0].character_id]);
  // What the thread taught its character (its maker's own) goes with it (lib/character-memories.ts).
  await forgetThreadTalk(db, threadId);
  // Its voice notes go too (unless the same words are another reply's).
  await forgetUnusedVoices(db);
  return { ok: true };
}

/**
 * After a reply (the route runs it in after(), past the response): new facts when FACTS_EVERY messages have come in
 * (a guest's at GUEST_FACTS_EVERY), and the rolling summary when it's due. Never throws.
 */
export async function companionFollowUp(db: Db, threadId: string, opts: { guest?: boolean } = {}): Promise<void> {
  try {
    const t = (await db.query<{ character_id: string; user_id: string }>(`select character_id, user_id from companion_threads where id = $1`, [threadId])).rows[0];
    if (!t) return;
    const c = (await db.query<{ name: string; owner_id: string | null }>(`select name, owner_id from characters where id = $1`, [t.character_id])).rows[0];
    const name = c?.name ?? "the character";
    const model = await modelFor(db);
    // A guest's few replies would never reach a draw: theirs comes sooner (GUEST_FACTS_EVERY), so what's kept shows.
    const facts = await updateFacts(db, threadId, name, model, new Date(), opts.guest ? GUEST_FACTS_EVERY : FACTS_EVERY);
    const summary = await updateSummary(db, threadId, name, model);
    // Each sitting that's over gets its recap, for the nights after (lib/companion-recaps.ts).
    const recapped = await updateRecaps(db, threadId, name, model).catch(() => 0);
    // Its maker's own thread only (David, 2026-11-26): the rolling notes join the character's shared memory, which its
    // weekly lessons read (lib/character-memories.ts companion_talk). Never anyone else's thread.
    if (summary && c?.owner_id && c.owner_id === t.user_id) {
      const notes = (await db.query<{ summary: string | null }>(`select summary from companion_threads where id = $1`, [threadId])).rows[0]?.summary;
      if (notes) await rememberSfw(db, { characterId: t.character_id, source: "companion_talk", sourceRef: threadId, text: notes, visibility: "self", importance: 3 });
    }
    // Recall by meaning: new facts, edited ones and an older thread's catch up a few at a time (a no-op once all are),
    // and the character's shared memory the same way.
    const embedded = await embedFacts(db, threadId).catch(() => 0);
    await embedEpisodes(db, t.character_id).catch(() => 0);
    await embedRecaps(db, threadId).catch(() => 0);
    if (process.env.COMPANION_DEBUG === "1") console.error(`[companion] follow-up ${threadId}: ${facts} facts, ${embedded} embedded, summary ${summary}, ${recapped} recaps`);
  } catch (err) {
    // Memory is best-effort (the next message tries again), but a failure is recorded, never swallowed.
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[companion] follow-up failed: ${message}`);
    await recordServerError("companion", "/api/companion/[id]", `follow-up: ${message}`, db);
  }
}

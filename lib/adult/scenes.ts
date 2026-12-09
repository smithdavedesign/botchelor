/**
 * After dark's scenes (lib/adult/mode.ts; David, 2026-10-18): the adult season, played by this season's house cast
 * (lib/season-cast.ts), never anyone's own characters. The admin picks two of them and a private scene runs on the
 * local open-weight model, picking up from their latest date when they've had one. A few lines at a time, optionally
 * steered ("they go back to hers"). Every line is held to the two lines that never move (no minors, no real people,
 * lib/safety.ts checkAdultText); anything else between the two fictional adults is allowed.
 */
import { dialSheetLine } from "../character-bible";
import { loadCharacter, speaks, type Character } from "../character";
import type { Db } from "../db";
import { moveLineFeedback } from "../line-feedback";
import type { ChatMessage, Model, ModelOptions, Usage } from "../model";
import { pairKey } from "../relationships";
import { checkAdultText, type SafetyResult } from "../safety";
import { eligibleIds, keptPairs, pairAbsence } from "./characters";
import { pictureKeyReady, ensureBaseline, makePicture, outputCheckReady, PICTURES_OFF_NOTE, recentActions, scenePrompt, type Media } from "./media";
import { countUse, overCap } from "./usage";
import { adultModel, adultModelId } from "./mode";
import { writerChoice } from "./writer";
import { limitOf } from "./fallback";
import { FALLBACK_WRITER, writerNote } from "./writer-config";
import { WRITING_BEAT_MS, WRITING_STALE_MS } from "./write-watch";
import { drawLabel, ensureSet, inBackground, resolveSet } from "../sets";
import { soft } from "../soft";
import { recallAdult, runningNight, STEP_IN_SOURCE, syncNights } from "./episodes";
import { pairMemory } from "../memory";
import { ATTRACTION_LABELS, stateFor, TRUST_LABELS } from "../story-state";
import { contentWords, lineIssues } from "../quality";
import type { Turn } from "../conversation";
import { lifeMemories } from "../character-memories";
import { afterDarkNote, notesBetween, ownNotes, rememberAfterDark, restoreNotes, setOwnNote, type NoteRow } from "./memory";
import { overnightSeed, tellShowNightsOver } from "./overnight";
import {
  afterWhisperStep,
  cleanWhisper,
  metaKey,
  stageAsked,
  storedSuggestions,
  storedWhispers,
  suggestionsFor,
  suggestionsIn,
  SUGGESTION_MAX,
  whisperLines,
  WHISPER_STEPS,
  type Suggestion,
  type Whispers,
} from "./director";
import { agreedMove, historyPhrase, isPublicPlace as isPublicSet, MAX_SCENE_MOVES, narratedMove, placeLocked, proposesMove, repeatOf, saysCatchphrase, settlePlace, shownMove, withoutOpening, withoutPart, withoutPhrase, type MoveLog, type PlaceStop } from "./continuity";
import { loadChain } from "../text-chain";
import { placeParts, venuePhrase } from "../venues";
import { activeLimit, bodyNeitherHas, climaxesIn, climaxIn, linesAtPlace, objectOf, possessiveNames, possessiveOf, pronounKind, recentClimax, repairPlacePronouns, THRESHOLD_LINES, thresholdOf } from "./craft";
import { stageShown, stagesFor, withoutSteerCopy } from "./stage-floor";
import { textModelHistory, writtenBy, type WrittenBy } from "./model-log";
import { fileSteps, flagStep, logStep, markRewound, stepIndexOf, stepsOf, unfileSteps, type StepRow } from "./steps";
import { hardNoHit, hardNoLines, hasHardNos, INTENSITY, intensityLine, intensityOf, limitsHit, NO_LIMITS, overIntensity, OWN_LEN, OWN_MAX, plainTalk, storedHardNos, type HardNos, type Intensity, type PairLimits } from "./limits";
import { consentRefusal, framingOf, hasProfileConsent, mayEditProfile, profileLines, turnOnsFor, turnOnsOf, type FramingId, type TurnOnId } from "./profile";
import { scenarioById, type Scenario } from "./scenarios";
import { venueSituation } from "./scene-catalog";
import { carryDoing, cleanDoing } from "./doing";
import { FACES, isFace, type Face } from "./faces";
import { portraitPathSql } from "../portrait-sql";
import { claimChapterPicture, releaseChapterPicture } from "./chapter-pictures";
import { picturesBlocked } from "./readiness";
import { pictureNoteKind } from "./picture-notes";

/**
 * Out in public: a set the place rules know is public, or any library venue but a home (its situation is a restaurant, a
 * bar, a beach: "An awkward double date" named no place the rules knew, so it read as private, 2026-10-25).
 */
export const isPublicPlace = (label: string | null | undefined, home: "a" | "b" | null = null): boolean => isPublicSet(label, home) || (!home && Boolean(venueSituation(label)));
import { roleplayById, roleplayLine, roleplayReminder, roleplayRule, rolesLine, type Roleplay } from "./roleplays";
import { ownPlaceSituation, ownRoleplay, USER_ROLEPLAY } from "../studio/library";
import { keptOwnRoleplay } from "./own-roleplay-card";
import { MIN_LINES_PER_STAGE, ROLEPLAY_LINES_PER_STAGE, STAGES } from "./stages";
import {
  bumpFacts,
  citeMemory,
  editOwnFact,
  factLine,
  jsonOf,
  loadPairFacts,
  memoryLabels,
  RECENT_LINES,
  rememberFacts,
  rememberFactsChange,
  restoreFactUses,
  retrieveFacts,
  undoFacts,
  sheetFacets,
  sheetMemories,
  type AdultFact,
  type Citation,
  type FactsChange,
  type FactUse,
  type SheetFacet,
  type SheetItem,
  type ShownFact,
} from "./facts";
import { givenName, guardAlternation, guardNames, repairFragments, withoutSelfAddress } from "./guards";
import {
  ACTION_WINDOW,
  actionOf,
  actionRepeatOf,
  bannedPhrases,
  BUILD_UP_WINDOW,
  buildUpIn,
  copiedRun,
  countPhrases,
  flaggedHooks,
  HOOK_EVERY,
  hookAllowance,
  hooksOf,
  OPENING_WINDOW,
  openingRepeatOf,
  shapeRepeatOf,
  gestureRepeatOf,
  withoutDanglingCue,
  withoutLeadingEllipsis,
  othersAction,
  phraseNames,
  phrasesIn,
  questionHabit,
  recentTopicLines,
  recentTopicWords,
  refusalIn,
  sheetText,
  showsTell,
  sideOfCharacter,
  steerFollowed,
  stepRepeatOf,
  withoutStepRepeats,
  TELL_CAP,
  topicEvery,
  topicsOf,
  topicWordsIn,
  topicWordsSaid,
  topPhrases,
  voiceWithoutTopics,
  CLINICAL_EVERY,
  clinicalWordsIn,
  recentClinicalLines,
  touchesHook,
  WORN_AT,
  wornIn,
} from "./quality";
import { DEFAULT_PROMPT_VERSION, getAdultSettings, SCENE_PROMPT_REVISION, type AdultSettings, type PromptVersion } from "./settings";
import { carriesQuote, quotedSpans, quotesKept, steerQuotes, withoutQuotes, type QuoteCheck, type SteerQuote } from "./quotes";
import { kickAutoPicture } from "./auto-pictures";
import { chapterBeats, clearBeats, drawNightMoment, fileBeats, recordBeats, rewindBeats, type PublicBeat } from "./beats";
import { castNames, sceneCharacter, styleExamples, voiceKitLines } from "./voice";
import { adultStyleFor, narrateStep } from "./narrate-scene";
import type { Beat } from "../narration";
import { ACTION_ONLY_MAX, ACTION_ONLY_WINDOW, actionOnlyRun, checkAsides, misattributedQuote, overusedTics, TIC_CAP, withoutQuote, withoutTics } from "./asides";
export { SOFT_CHAPTERS } from "./stages";

/**
 * One line of a scene. `why` and `memory` are the writer's private notes (David, 2026-10-21: "a private why on every
 * line"), written in the same model call: why this character says or does this now, and the memory it draws on. They're
 * stored with the line, read only by an admin (sceneNotes, /api/admin/after-dark/why) and the observer, and never sent
 * to the theater or the player (publicLines). `moved_to` marks the line that agreed to go somewhere (lib/adult/continuity.ts).
 * `stage` is how far it had gone when the line was written (STAGES index), so the theater's label follows the line on
 * screen, not the night's latest (David, 2026-10-21: it "starts with 'sex' and that is definitely not happening").
 * `fact_ids` are the remembered facts (lib/adult/facts.ts) its memory cited, private like the notes.
 * Lines written before 2026-10-21 have none.
 */
export type SceneLine = {
  who: "a" | "b";
  text: string;
  why?: string;
  memory?: string | null;
  moved_to?: string;
  stage?: number;
  fact_ids?: string[];
  /** What the two of them are doing at this line, in the writer's words (lib/adult/doing.ts): the theater's label. */
  doing?: string;
  /** The speaker's expression as they say it (lib/adult/presence.ts FACES): the face the theater shows. Neutral when left out. */
  face?: Face;
  /**
   * The narrated style (lib/narration.ts, lib/writing-style.ts): the prose around the line, written by a pass over the
   * step's lines once they've passed every check, and held to the same ones (checkAdultText, the viewer's hard nos). The
   * craft checks, the voice and the pictures read `text`, as on every line.
   */
  beat?: Beat;
};

/** The lines as the page and the player get them: who and what, never the private notes. */
export const publicLines = (lines: readonly SceneLine[]): SceneLine[] =>
  lines.map((l) => ({
    who: l.who,
    text: l.text,
    ...(typeof l.stage === "number" ? { stage: l.stage } : {}),
    ...(l.doing ? { doing: l.doing } : {}),
    ...(l.face ? { face: l.face } : {}),
    ...(l.beat && (l.beat.before || l.beat.after) ? { beat: l.beat } : {}),
  }));
export type AdultScene = {
  id: string;
  lines: SceneLine[];
  a: { id: string; name: string };
  b: { id: string; name: string };
  /** Their latest date, the scene's starting point when they've had one. */
  date: { setting: string | null; ending: string | null; venue: string | null } | null;
  /** Where they are now (the model keeps it), how far it's gone (STAGES), and why the last picture didn't come. */
  place: string | null;
  stage: number;
  /** The line the current stage began at: unsteered, a stage lasts MIN_LINES_PER_STAGE lines first. */
  stage_from: number;
  picture_note: string | null;
  /** #1122: seconds since its next lines started being written, while a write is in flight (a reload says so); else absent. */
  writing_for?: number;
  /** The set they're on, a short place name ("his bedroom"), drawn once (lib/sets.ts); and a paid cut the next lines react to. */
  set_place: string | null;
  cut_to: string | null;
  /** Which chapter of the night this is, the recap of the chapters before it, and their last lines (carried over). */
  chapter: number;
  recap: string | null;
  prev_tail: SceneLine[];
  /** Where the night has been, in order (the last stop is where they are), and this chapter's reported moves. */
  place_history: PlaceStop[];
  moves: MoveLog[];
  /**
   * The director (lib/adult/director.ts): the last step's three suggested next moves, the whispers still running (the
   * viewer holds both), and how many steps can be rewound, with what the last one was asked (a redo asks it again).
   */
  suggestions: Suggestion[];
  whispers: Whispers;
  rewind: RewindSummary;
  /** The viewer's limits for the pair (lib/adult/limits.ts): how far and how frank it goes, and their hard nos. */
  intensity: Intensity;
  hard_nos: HardNos;
  /** How the viewer frames the two of them (lib/adult/profile.ts), and the scenario tonight started from (lib/adult/scenarios.ts). */
  framing: FramingId | null;
  scenario: string | null;
  /**
   * The night's roleplay (lib/adult/roleplays.ts), picked in Set the scene: it runs through the night's later chapters
   * until another is picked or the night is reset (David, 2026-12-01). `opening` is which of its card's three openings it
   * plays (1 or 2; left out, the first). `at` is how many lines the chapter had when it was picked (-1 in a later
   * chapter): its opening is for the lines written right after, and the page never sees it (publicScene).
   */
  roleplay?: { id: string; swap: boolean; opening?: number; at?: number; played?: number } | null;
  /**
   * A Direct steer kept for the rest of the chapter (David, 2026-12-01: each steer back to the roleplay held one step):
   * every step of this chapter is told it still holds, until it's forgotten, replaced or the chapter ends. Null for none.
   */
  kept_steer?: KeptSteer | null;
  /**
   * Where the two agreed by text to go (lib/plans.ts), before the night's first line: the night starts there, and Set the
   * scene can't send them elsewhere until it has started (David, 2026-10-25: "if the bots have decided on the date from
   * texting then let's lock it"). The texts that settled it, oldest first. Null once a line is written, or with no plan.
   */
  planned?: { place: string; texts: { who: "a" | "b"; text: string }[] } | null;
  /**
   * The running chapter's moments worth a picture (lib/adult/beats.ts): offered as the theater reaches each, drawn when
   * the viewer says yes or picks their moment, else when the chapter closes. Absent where a scene isn't loaded with them.
   */
  beats?: PublicBeat[];
};

/** What a step was asked: its steer, how strongly (and whether it was kept), and a whisper sent with it. A redo asks the same again. */
export type Given = { direction: string | null; steer_mode: SteerMode; whisper: { to: "a" | "b"; text: string } | null; keep?: boolean };

/** A Direct steer kept for the rest of its chapter: its words, and the chapter it holds for. */
export type KeptSteer = { text: string; chapter: number };
/** A stored kept steer, when it's one and holds for `chapter`; null otherwise. */
export function keptSteerOf(raw: unknown, chapter: number): KeptSteer | null {
  if (!raw || typeof raw !== "object") return null;
  const k = raw as { text?: unknown; chapter?: unknown };
  return typeof k.text === "string" && k.text.trim() && k.chapter === chapter ? { text: k.text.trim(), chapter } : null;
}
export type RewindSummary = { depth: number; last: Given | null };

/** A chapter close a step caused, for a rewind to take back: the night it was filed as, the PG notes before it, and the facts it changed. */
type ChapterUndo = { night_id: string; notes: NoteRow[]; facts: FactsChange };

/**
 * What a rewind needs to take one step back (rewindScene): the scene as it was before the step (its lines by count:
 * within a chapter they only grow), what the step was asked, the uses of the facts its lines cited, and the chapter close
 * it caused, if it filled the chapter.
 */
export type StepUndo = {
  step_id: string | null;
  given: Given;
  before: Omit<SceneState, "lines"> & {
    line_count: number;
    picture_note: string | null;
    suggestions: Suggestion[];
    whispers: Whispers;
    /** The kept steer and how many of the roleplay's turns had played, before the step (absent on steps kept before them). */
    kept_steer?: KeptSteer | null;
    roleplay_played?: number;
  };
  bumped: FactUse[];
  chapter_close?: ChapterUndo;
};
/** Steps a scene can be rewound, one at a time. Start over and Set the scene clear them. */
export const UNDO_DEPTH = 5;

/** The scene with what only the server needs: its rewind stack. */
type LoadedScene = AdultScene & { undo: StepUndo[] };
const rewindSummary = (undo: readonly StepUndo[]): RewindSummary => ({ depth: undo.length, last: undo.at(-1)?.given ?? null });

/**
 * Chapters (David, 2026-10-19: "a limit to how long after hours can go… a long scroll"). A night has no hard end: every
 * CHAPTER_LINES lines the chapter is filed as a saved night, the model writes a running recap of the night so far, and
 * the next chapter starts with that recap and the last PREV_TAIL lines, so the characters remember how it began (the
 * prompt otherwise only holds the last 30 lines). Past SOFT_CHAPTERS the page suggests ending the night.
 */
export const CHAPTER_LINES = 120;
const PREV_TAIL = 12;
const RECAP_MAX = 1200;

/** What someone can type to set the scene: a place, at most this long. */
export const SET_SCENE_MAX = 60;

export { STAGES } from "./stages";

/** Lines written per call, and the scene kept in the prompt (a night has no length cap: it runs in chapters). */
export const LINES_PER_TURN = 6;
const SCENE_IN_PROMPT = 30;
const DIRECTION_MAX = 300;
/** Six lines with their private notes, and the picture note, fit well inside this; it's also what the provider reserves credit for. */
export const SCENE_REPLY_TOKENS = 1600;
/** A line's private "why" or "memory", at most this long. */
const NOTE_MAX = 240;

export type LatestDate = {
  /** The date's id (absent on one built by hand, as tests and the eval do). */
  id?: string;
  setting: string | null;
  ending: string | null;
  venue: string | null;
  character_a: string;
  transcript: { side: "a" | "b"; dialogue: string; action?: string }[] | null;
};

/**
 * The pair, lower id first, when both may be in this person's after dark (lib/adult/characters.ts), or when it's a pair
 * they keep from an earlier cast (keptPairs, #1132: they had nights of it before one of the two left the cast); null
 * otherwise. Every scene, picture, video and talk of a pair is gated here, so a kept pair plays as before.
 */
export async function eligiblePair(db: Db, ownerId: string, x: string, y: string): Promise<[string, string] | null> {
  if (!x || !y || x === y) return null;
  const ok = await eligibleIds(db, ownerId);
  const pair = pairKey(x, y);
  if (ok.has(x) && ok.has(y)) return pair;
  return (await keptPairs(db, ownerId, { eligible: ok, pair })).length ? pair : null;
}

/**
 * Whether a pair's page is there for this person at all: a pair they can play (eligiblePair), or one the page explains
 * (pairAbsence: a house character who has left the cast, one of their own switched out). Read only, unlike openScene;
 * app/after-dark/[a]/[b]/layout.tsx asks it before the page's loading screen answers, so the rest are a real 404.
 */
export async function pairPageThere(db: Db, ownerId: string, x: string, y: string): Promise<boolean> {
  if (await eligiblePair(db, ownerId, x, y)) return true;
  return (await pairAbsence(db, ownerId, x, y)) !== null;
}

/** Every pair of the characters who can be in after dark, with how far each pair's scene has gone for this admin. */
/** One pair on the hub: who, how far their night has got, and (under way) where it was left. */
/** One of a pair: their name and faces, and whether they're the house cast's or this person's own (the picker's filters). */
export type CastMember = { id: string; name: string; portrait: string | null; photo?: string | null; house?: boolean; mine?: boolean };
export type CastPair = {
  a: CastMember;
  b: CastMember;
  lines: number;
  path: string;
  /** Under way: the night's last line ("Sweet: …", its action out), its chapter, and when it was last played. */
  last?: { who: string; text: string } | null;
  chapter?: number;
  updated_at?: string | null;
  /** A pair kept from an earlier cast (lib/adult/characters.ts keptPairs, #1132): "From October's cast". */
  earlier?: string;
  /** Their nights of the pair saved by Start over (adult_nights): still theirs on the hub with nothing in this one yet. */
  saved?: number;
  /** The night's newest picture, as its card's cover on the hub (pairCovers): its media route, a size (?w=) added where it's shown. */
  cover?: string | null;
};

/**
 * Every pair of who's in for this person, and how far each one's night has got. The ones under way also carry the face
 * this person keeps for each of them (their After Dark face, a picture behind the privacy blur), the night's last line and
 * when it was played (the audit, 2026-10-29: the hub listed nights as names and a line count, with initials for faces).
 * Then the pairs they keep from an earlier cast (keptPairs, #1132), each marked with its month ("From October's cast").
 */
export async function listCastPairs(db: Db, adminId: string): Promise<CastPair[]> {
  const eligible = await eligibleIds(db, adminId);
  const cast = [...eligible];
  const kept = await keptPairs(db, adminId, { eligible });
  const everyone = [...new Set([...cast, ...kept.flatMap((k) => k.gone)])];
  // Their approved PG portrait too (2026-11-03: the hub showed initials for everyone without an After Dark face).
  const people = (
    await db.query<{ id: string; name: string; portrait: string | null; house: boolean; mine: boolean }>(
      `select c.id, c.name, ${portraitPathSql("c")} as portrait, c.is_house as house, c.owner_id is not distinct from $2 as mine from characters c where c.id = any($1)`,
      [everyone, adminId],
    )
  ).rows;
  const names = new Map(people.map((r) => [r.id, r.name]));
  const portraits = new Map(people.map((r) => [r.id, r.portrait]));
  const kinds = new Map(people.map((r) => [r.id, { house: Boolean(r.house), mine: Boolean(r.mine) }]));
  type Row = { character_a: string; character_b: string; n: number; chapter: number; updated_at: Date | string | null; last: { who?: string; text?: string } | null };
  const scenes = new Map(
    (
      await db.query<Row>(
        `select character_a, character_b, jsonb_array_length(lines) as n, chapter, updated_at, lines -> (jsonb_array_length(lines) - 1) as last
           from adult_scenes where owner_id = $1`,
        [adminId],
      )
    ).rows.map((r) => [`${r.character_a}/${r.character_b}`, r]),
  );
  // Their saved nights of each pair (Start over files the one that ran, lib/adult/scenes.ts resetScene): a pair started
  // over is still one of theirs, with its pictures and video, not gone from the hub (David, 2026-12-01: two nights of
  // the originals were in no list of theirs once started over).
  const saved = new Map(
    (
      await db.query<{ character_a: string; character_b: string; n: number }>(
        `select character_a, character_b, count(*)::int as n from adult_nights where owner_id = $1 group by character_a, character_b`,
        [adminId],
      )
    ).rows.map((r) => [`${r.character_a}/${r.character_b}`, r.n]),
  );
  // The face each keeps for this person (adult_face_refs), for the pairs under way: at a list's size (?w=320, a WebP made
  // once and kept, lib/thumbs.ts). The full picture is 864-1,136px, and the hub's 40px faces sat blank while a dozen loaded.
  const faces = new Map(
    (
      await db.query<{ character_id: string; image_id: string }>(
        `select f.character_id, f.image_id from adult_face_refs f join adult_images i on i.id = f.image_id and i.status = 'ready' where f.owner_id = $1 and f.character_id = any($2)`,
        [adminId, everyone],
      )
    ).rows.map((r) => [r.character_id, `/api/admin/after-dark/media/${encodeURIComponent(r.image_id)}?w=320`]),
  );
  const pairOf = (a: string, b: string, earlier?: string): CastPair => {
    const row = scenes.get(`${a}/${b}`);
    const lines = row?.n ?? 0;
    const kept = saved.get(`${a}/${b}`) ?? 0;
    // Under way: lines in this chapter, or chapters filed (a new chapter starts empty), or nights saved (Start over). A
    // kept pair always is: its nights may all be saved, and it's listed only because there are some.
    const going = Boolean(earlier) || lines > 0 || (row?.chapter ?? 1) > 1 || kept > 0;
    const who = (id: string): CastMember => ({
      id,
      name: names.get(id) ?? id,
      portrait: portraits.get(id) ?? null,
      ...(kinds.get(id) ?? {}),
      ...(going ? { photo: faces.get(id) ?? null } : {}),
    });
    const said = row?.last?.text ? row.last.text.replace(/\*[^*]*\*/g, " ").replace(/\s+/g, " ").trim() : "";
    return {
      a: who(a),
      b: who(b),
      lines,
      path: `/after-dark/${a}/${b}`,
      ...(going
        ? {
            last: said ? { who: (row!.last!.who === "b" ? names.get(b) ?? b : names.get(a) ?? a).split(/\s+/)[0], text: said.slice(0, 140) } : null,
            chapter: row?.chapter ?? 1,
            updated_at: row?.updated_at ? new Date(row.updated_at).toISOString() : null,
            ...(kept ? { saved: kept } : {}),
          }
        : {}),
      ...(earlier ? { earlier } : {}),
    };
  };
  const pairs: CastPair[] = [];
  const sorted = [...cast].sort();
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) pairs.push(pairOf(sorted[i], sorted[j]));
  }
  for (const k of kept) pairs.push(pairOf(k.pair[0], k.pair[1], k.label));
  return pairs;
}

/**
 * Each night's newest picture of the two of them, by the pair's path key ("a/b", the two ids in order), for the hub's
 * cards (David, 2026-11-18: "a flagship landing page with more assets"): this person's own, ready, not a version another
 * was kept over, as its media route (the page adds the size it shows it at: ?w=640 or 960, lib/thumbs.ts). Only for the
 * pairs asked (the nights under way).
 */
export async function pairCovers(db: Db, ownerId: string, pairs: readonly (readonly [string, string])[]): Promise<Map<string, string>> {
  if (!pairs.length) return new Map();
  const ids = [...new Set(pairs.flat())];
  const keys = new Set(pairs.map(([a, b]) => coverKey(a, b)));
  // least/greatest only group the two either way round; the key is made here, so it sorts as the page's does.
  const { rows } = await db.query<{ x: string; y: string; id: string }>(
    `select distinct on (x, y) x, y, id from (
       select least(i.character_id, i.character_b) as x, greatest(i.character_id, i.character_b) as y, i.id, i.created_at
         from adult_images i
        where i.owner_id = $1 and i.character_id = any($2) and i.character_b = any($2) and i.kind = 'scene'
          and i.status = 'ready' and i.mime like 'image/%' and i.superseded_by is null
     ) m order by x, y, created_at desc`,
    [ownerId, ids],
  );
  const out = new Map<string, string>();
  for (const r of rows) if (keys.has(coverKey(r.x, r.y))) out.set(coverKey(r.x, r.y), `/api/admin/after-dark/media/${encodeURIComponent(r.id)}`);
  return out;
}

/** A pair's key for pairCovers: the two ids in JavaScript's order, either way round. */
export const coverKey = (a: string, b: string): string => [a, b].sort().join("/");

/**
 * The pair's latest date this viewer may know about: an aired public one, or one of their own (they made it, or played
 * in it), as their pair memory reads (lib/memory.ts pairMemory). Someone else's private date never reaches their night.
 */
async function latestDate(db: Db, a: string, b: string, ownerId: string): Promise<LatestDate | null> {
  const { rows } = await db.query<LatestDate>(
    `select id, setting, ending, setup->>'venue' as venue, character_a, transcript from episodes
      where status = 'ready' and varies_episode_id is null and ((character_a = $1 and character_b = $2) or (character_a = $2 and character_b = $1))
        and ((revealed_at is not null and visibility = 'public') or creator_id = $3 or partner_performer = $3)
      order by created_at desc limit 1`,
    [a, b, ownerId],
  );
  return rows[0] ?? null;
}

/** The admin's scene for a pair of After Dark's cast, made on first open, as the page gets it (no private notes). */
export async function openScene(db: Db, adminId: string, x: string, y: string): Promise<AdultScene | null> {
  const scene = await loadScene(db, adminId, x, y);
  return scene && publicScene(scene);
}

/** A scene without its lines' private notes, and without its rewind stack (only how deep it is). */
export const publicScene = (scene: AdultScene & { undo?: readonly StepUndo[] }): AdultScene => {
  const { undo, ...rest } = scene;
  return {
    ...rest,
    lines: publicLines(rest.lines),
    prev_tail: publicLines(rest.prev_tail),
    rewind: undo ? rewindSummary(undo) : rest.rewind,
    // A plan from their texts only holds until the night starts (loadScene): a scene with lines has its place stored.
    planned: rest.lines.length ? null : (rest.planned ?? null),
    // Where in the chapter the roleplay was picked is the writer's business (its opening), not the page's.
    ...(rest.roleplay ? { roleplay: { id: rest.roleplay.id, swap: rest.roleplay.swap, ...(rest.roleplay.opening ? { opening: rest.roleplay.opening } : {}) } } : {}),
  };
};

/**
 * Where the two agreed by text to go since their last date (lib/simulation.ts planFromChain, the same reading a show date
 * uses), as the night's starting place: its name ("the pie factory", "Lexi's place"), its set, whose home it is, and the
 * texts that settled it. Null with no plan, or when the chat can't be read (a night is never held up by it).
 */
async function textedPlan(
  db: Db,
  ownerId: string,
  a: { id: string; name: string },
  b: { id: string; name: string },
): Promise<{ place: string; set: string; home: "a" | "b" | null; texts: { who: "a" | "b"; text: string }[] } | null> {
  try {
    const [lo] = pairKey(a.id, b.id);
    const names = a.id === lo ? { lo: a.name, hi: b.name } : { lo: b.name, hi: a.name };
    // Imported when needed: the show's date engine is a big module, and a night with lines never asks.
    const { planFromChain } = await import("../simulation");
    // Only what's said since their last night together ended: a plan from before it (their last date's, or texts before
    // that night) was that night's, and it started there already (2026-11-04, Carson × Dorian: every new night after the
    // first was put back at the bus shelter from their date, the place locked).
    const ended = (
      await db.query<{ at: Date | string | null }>(
        `select max(created_at) as at from adult_nights where owner_id = $1 and ((character_a = $2 and character_b = $3) or (character_a = $3 and character_b = $2))`,
        [ownerId, a.id, b.id],
      )
    ).rows[0]?.at;
    const chain = await loadChain(db, a.id, b.id, { usableBy: ownerId });
    const since = ended ? chain.filter((item) => new Date(item.at).getTime() > new Date(ended).getTime()) : chain;
    const plan = await planFromChain(db, since, lo, names);
    if (!plan) return null;
    const place = venuePhrase(plan.place);
    if (!place || !checkAdultText({ place }).ok) return null;
    const first = (n: string) => n.split(/\s+/)[0].toLowerCase();
    const homeOf = placeParts(plan.place).id === "home" ? place.toLowerCase() : "";
    const home = homeOf.startsWith(`${first(a.name)}'`) ? "a" : homeOf.startsWith(`${first(b.name)}'`) ? "b" : null;
    const side = (who: "lo" | "hi"): "a" | "b" => ((who === "lo") === (a.id === lo) ? "a" : "b");
    return { place, set: cutSetLabel(place), home, texts: plan.texts.map((t) => ({ who: side(t.who), text: t.text })) };
  } catch {
    return null;
  }
}

/** The scene with everything stored on its lines, for writing more. Null for any pair outside this person's after dark. */
async function loadScene(db: Db, adminId: string, x: string, y: string): Promise<LoadedScene | null> {
  const pair = await eligiblePair(db, adminId, x, y);
  if (!pair) return null;
  const [a, b] = pair;
  await db.query(`insert into adult_scenes (id, owner_id, character_a, character_b) values ($1, $2, $3, $4) on conflict do nothing`, [
    crypto.randomUUID(),
    adminId,
    a,
    b,
  ]);
  const row = (
    await db.query<{
      id: string; lines: SceneLine[]; place: string | null; stage: number; stage_from: number; picture_note: string | null; set_place: string | null; cut_to: string | null;
      chapter: number; recap: string | null; prev_tail: SceneLine[] | null; place_history: PlaceStop[] | null; moves: MoveLog[] | null; suggestions: unknown; whispers: unknown; undo: StepUndo[] | null;
      intensity: string | null; hard_nos: unknown; framing: string | null; scenario: string | null; roleplay: { id?: unknown; swap?: unknown; chapter?: unknown; opening?: unknown; at?: unknown; played?: unknown } | null;
      kept_steer: unknown;
      writing_for: number | null;
    }>(
      `select id, lines, place, stage, stage_from, picture_note, set_place, cut_to, chapter, recap, prev_tail, place_history, moves, suggestions, whispers, undo, intensity, hard_nos,
              framing, scenario, roleplay, kept_steer,
              case when coalesce(writing_beat, writing_since) > now() - make_interval(secs => ${WRITING_STALE_MS / 1000}) then floor(extract(epoch from now() - writing_since))::int end as writing_for
         from adult_scenes where owner_id = $1 and character_a = $2 and character_b = $3`,
      [adminId, a, b],
    )
  ).rows[0];
  const [ca, cb, date] = await Promise.all([loadCharacter(db, a), loadCharacter(db, b), latestDate(db, a, b, adminId)]);
  // A night not started yet, that nobody has placed: where they agreed by text, if they did (textedPlan).
  const fresh = !(row.lines ?? []).length && (row.chapter ?? 1) === 1 && !row.set_place && !row.place;
  const plan = fresh ? await textedPlan(db, adminId, { id: a, name: ca?.name ?? a }, { id: b, name: cb?.name ?? b }) : null;
  return {
    id: row.id,
    lines: (row.lines ?? []).map((l) => ({ ...l, text: dropForeignActions(l.text) })),
    a: { id: a, name: ca?.name ?? a },
    b: { id: b, name: cb?.name ?? b },
    date: date ? { setting: date.setting, ending: date.ending, venue: date.venue } : null,
    place: plan?.place ?? row.place ?? null,
    stage: row.stage ?? 0,
    stage_from: row.stage_from ?? 0,
    picture_note: row.picture_note ?? null,
    ...(row.writing_for != null ? { writing_for: row.writing_for } : {}),
    // A plan places them as Set the scene would, without the token: the first lines open on arriving, and the step stores it.
    set_place: plan?.set ?? row.set_place ?? null,
    cut_to: plan?.place ?? row.cut_to ?? null,
    chapter: row.chapter ?? 1,
    recap: row.recap ?? null,
    prev_tail: row.prev_tail ?? [],
    place_history: plan ? [{ place: plan.place, set: plan.set, home: plan.home, chapter: 1 }] : (row.place_history ?? []),
    moves: plan ? [{ chapter: 1, at: 0, from: null, to: plan.set, taken: true, reason: "plan" }] : (row.moves ?? []),
    planned: plan ? { place: plan.place, texts: plan.texts } : null,
    suggestions: storedSuggestions(row.suggestions),
    whispers: storedWhispers(row.whispers),
    rewind: rewindSummary(Array.isArray(row.undo) ? row.undo : []),
    undo: Array.isArray(row.undo) ? row.undo : [],
    intensity: intensityOf(row.intensity),
    hard_nos: storedHardNos(row.hard_nos),
    framing: framingOf(row.framing),
    scenario: row.scenario && scenarioById(row.scenario) ? row.scenario : null,
    // The night's, from the chapter it was picked in on (David, 2026-12-01: Dani × Kenta's "The virgin and the servant"
    // was gone after chapter 1 of a three-chapter night). A reset (a new night) clears it; a pick replaces it. A later
    // chapter carries it with `at` -1, so its opening isn't played again at the top of that chapter.
    roleplay:
      // One of the show's, or one of the owner's own ("u:<id>", lib/studio/library.ts: checked theirs when it was picked).
      row.roleplay && (roleplayById(String(row.roleplay.id)) || USER_ROLEPLAY.test(String(row.roleplay.id))) && Number(row.roleplay.chapter) <= (row.chapter ?? 1)
        ? {
            id: String(row.roleplay.id),
            swap: row.roleplay.swap === true,
            ...(row.roleplay.opening === 1 || row.roleplay.opening === 2 ? { opening: row.roleplay.opening } : {}),
            ...(Number(row.roleplay.chapter) < (row.chapter ?? 1) ? { at: -1 } : typeof row.roleplay.at === "number" ? { at: row.roleplay.at } : {}),
            // How many of its story's turns have played, by the writer's own count (one more a step at most).
            ...(typeof row.roleplay.played === "number" && row.roleplay.played > 0 ? { played: Math.floor(row.roleplay.played) } : {}),
          }
        : null,
    kept_steer: keptSteerOf(row.kept_steer, row.chapter ?? 1),
    beats: await chapterBeats(db, row.id, row.chapter ?? 1),
  };
}

/** Whether a line says anything out loud: a letter or digit outside its *actions*. */
const wordsSpoken = (text: string): boolean => /[\p{L}\p{N}]/u.test(text.replace(/\*[^*]*\*/g, ""));

/** The scene's limits as a step holds them. */
export const limitsOf = (scene: Pick<AdultScene, "intensity" | "hard_nos">): PairLimits => ({ intensity: scene.intensity, hard_nos: scene.hard_nos });

/**
 * What each side can remember tonight, for the prompt and for "memory" (lib/adult/memory.ts's PG note of their earlier
 * nights, the pair memory from their dates, their latest date's ending). Each one a short sentence; [] when none.
 */
export async function sceneMemories(db: Db, ownerId: string, a: Character | null, b: Character | null, date: LatestDate | null): Promise<string[]> {
  if (!a || !b) return [];
  const first = (c: Character) => c.name.split(/\s+/)[0];
  const out: string[] = [];
  if (date?.ending) out.push(`Their latest date${date.setting ? `, ${date.setting},` : ""} ended: ${date.ending}`);
  // A night this viewer continued from an overnight date (lib/adult/overnight.ts): one sentence of show facts.
  const overnight = await overnightSeed(db, ownerId, date);
  if (overnight) out.push(overnight);
  const tonight = await runningNight(db, ownerId, a.id, b.id);
  for (const [self, other] of [
    [a, b],
    [b, a],
  ] as const) {
    const note = await afterDarkNote(db, self.id, other.id, ownerId);
    if (note) out.push(`${first(self)} remembers from before: ${note}`);
    const pm = await pairMemory(db, self.id, other.id, ownerId).catch(() => null);
    // The viewer's earlier nights with it (lib/adult/episodes.ts, After Dark's own room): this pair's first, never tonight's.
    for (const m of await recallAdult(db, self.id, ownerId, { aboutId: other.id, skipNights: tonight ? [tonight] : [], limit: 1 }))
      out.push(`${first(self)} remembers an earlier night: ${m}`);
    // A Step in scene of its own with the viewer, as background for how it's been lately: nobody tonight knows of it.
    for (const m of await recallAdult(db, self.id, ownerId, { sources: [STEP_IN_SOURCE], limit: 1 }))
      out.push(`${first(self)} has had private time of their own lately (background only: nobody here knows of it, so it's never mentioned): ${m}`);
    if (pm?.they_said) out.push(`${first(self)} remembers ${first(other)} saying: "${pm.they_said}"`);
    // How each feels about the other coming into tonight (lib/story-state.ts), as a date's prompt carries it.
    const feeling = (await stateFor(db, self.id, { withId: other.id }).catch(soft("after-dark: feeling going in", null)))?.opinions[0];
    if (feeling) {
      const leaning = feeling.attraction !== null ? `, ${ATTRACTION_LABELS[feeling.attraction]}` : "";
      out.push(`${first(self)} about ${first(other)} coming into tonight: ${TRUST_LABELS[feeling.trust]}${leaning} ("${feeling.take}")`);
    }
  }
  // Their lives on the show (lib/character-memories.ts, the SFW room; always on, David 2026-11-26), the memories about
  // each other first: after the night's own memories, so they're the first to go when there are many.
  for (const [self, other] of [
    [a, b],
    [b, a],
  ] as const) {
    for (const m of (await lifeMemories(db, self.id, other.id, other.name)).slice(0, 2)) out.push(`${first(self)} remembers from the show: ${m}`);
  }
  return out.slice(0, 10);
}

/** Where the scene is: the place the model last reported, else where their latest date was. */
export const placeOf = (scene: Pick<AdultScene, "place">, date: { setting: string | null } | null) =>
  scene.place || (date?.setting ? `${date.setting}, where their date was` : "wherever they've just met");

/** Their tells (lib/extras.ts), so they still sound like themselves after dark. */
const tellsOf = (c: Character): string[] => Object.values(c.extras.tells ?? {}).filter((t): t is string => typeof t === "string" && Boolean(t)).slice(0, 3);

/** All four of their tells, as v2's sheet lists them: what v2.2 holds to TELL_CAP lines a chapter. */
const sheetTells = (c: Character | null): string[] => Object.values(c?.extras.tells ?? {}).filter((t): t is string => typeof t === "string" && Boolean(t.trim()));

/** Their tells already shown in TELL_CAP of their lines this chapter (lib/adult/quality.ts showsTell). */
const tellsAtCap = (chapter: readonly SceneLine[], who: "a" | "b", c: Character | null): string[] =>
  sheetTells(c).filter((t) => chapter.filter((l) => l.who === who && showsTell(l.text, t)).length >= TELL_CAP);

/** Once a chapter at most (Star said "That's a problem for future me" again and again). */
const catchphraseLine = (c: Character, used: boolean) =>
  c.extras.catchphrase
    ? used
      ? `Catchphrase: ${c.extras.catchphrase} (already said this chapter: don't say it again)`
      : `Catchphrase (at most once a chapter): ${c.extras.catchphrase}`
    : "";

const sheetOf = (c: Character | null, side: "a" | "b", catchphraseUsed = false) =>
  c
    ? [
        `${side.toUpperCase()}: ${c.name}, ${c.age}${c.pronouns ? `, ${c.pronouns}` : ""}.`,
        `Bio: ${c.bio}`,
        `Traits: ${c.persona.traits.join(", ")}. Wants: ${c.persona.want}.`,
        c.voice ? `Voice: ${c.voice}` : "",
        tellsOf(c).length ? `Tells: ${tellsOf(c).join("; ")}` : "",
        dialSheetLine(c.id, "they"),
        catchphraseLine(c, catchphraseUsed),
        c.look.appearance ? `Looks: ${c.look.appearance}` : "",
      ]
        .filter(Boolean)
        .join("\n")
    : `${side.toUpperCase()}: unknown`;

/**
 * Prompt v2's sheet (David, 2026-10-21: "characters lose their sheet in After Dark"): v1's, with the voice kit the show's
 * dates use (lib/adult/voice.ts voiceKitLines: details, public facts, all four tells by name, never-says, sample lines)
 * and up to five of their own best lines from their show dates, as "how {name} talks", when they have any.
 */
const sheetV2 = (c: Character | null, side: "a" | "b", catchphraseUsed = false, styles: readonly string[] = [], topics: readonly string[] = []) => {
  if (!c) return `${side.toUpperCase()}: unknown`;
  // v2.5, from undressing on (`topics`: both sheets' topic words): the voice's rhythm and delivery, not its subjects, and
  // only the sample lines that name none of them.
  const voice = c.voice && topics.length ? voiceWithoutTopics(c.voice, topics).voice : c.voice;
  const plainLine = (line: string) => !topics.length || !topicWordsIn(line, topics).length;
  const kit = voiceKitLines(c).flatMap((line) => {
    if (!topics.length || !line.startsWith("Sounds like")) return [line];
    const [head, ...samples] = line.split("\n");
    const kept = samples.filter(plainLine);
    return kept.length ? [[head, ...kept].join("\n")] : [];
  });
  const shown = styles.filter(plainLine);
  return [
        `${side.toUpperCase()}: ${c.name}, ${c.age}${c.pronouns ? `, ${c.pronouns}` : ""}.`,
        `Bio: ${c.bio}`,
        `Traits: ${c.persona.traits.join(", ")}. Wants: ${c.persona.want}.`,
        voice ? `Voice: ${voice}` : "",
        ...kit,
        dialSheetLine(c.id, "they"),
        catchphraseLine(c, catchphraseUsed),
        // v2.1: Dolphin copied these word for word (the A/B of 2026-10-21 dropped three): they show the voice, nothing more.
        shown.length
          ? `How ${c.name.split(/\s+/)[0]} talks (their own lines from their show dates, only to show the voice: never reuse one, or any part of one):\n${shown.map((s) => `- "${s}"`).join("\n")}`
          : "",
        c.look.appearance ? `Looks: ${c.look.appearance}` : "",
      ]
        .filter(Boolean)
        .join("\n");
};

/**
 * Prompt v2's rules for staying themselves: only the two of them, their sheets when it heats up, no stock phrasing, and
 * (v2.1: a v2 night put two women in "his apartment entrance") their pronouns, from their sheets only. v2.2 (Lexi × Dex
 * on prod, 2026-10-22: her bakery in 137 of 298 lines, his pottery in 73, her pencil spun 31 times, during sex too): their
 * job and hobbies come up now and then, not in every line, and their tells are left to the craft rules.
 */
function voiceRules(a: Character | null, b: Character | null, names: { a: string; b: string }, plain = false, explicit = false, situation = false): string[] {
  const banned = bannedPhrases([a, b].filter((c): c is Character => Boolean(c)).map((c) => sheetText(sideOfCharacter(c))));
  const pronouns = (c: Character | null, name: string) => `${name.split(/\s+/)[0]}: ${c?.pronouns?.trim() || "none given, so use their name"}`;
  return [
    // A venue's situation can put others there (a double date's smug couple, a hovering waiter: venueSituation). They're
    // real and in the room, but only the two of them speak, and nobody else gets a name (the name guard drops one).
    situation
      ? `Only the two of them speak: ${names.a} and ${names.b}. Anyone tonight's situation puts there is really there (seen, talked about, reacted to, part of what happens) but is never named and never gets a line; each calls the other by their own name.`
      : `Only the two of them are in this scene: ${names.a} and ${names.b}. Nobody else speaks, arrives or is named, and each calls the other by their own name.`,
    // v2.3 (David, 2026-10-23: a baker turned every line of a filthy steer into a baking pun): at Filthy's late stages the
    // voice is attitude and rhythm, and the jokes and the job are a seasoning.
    // v2.5: from undressing on, their rhythm and delivery, not their subjects (LOVERS_VOICE).
    plain ? FILTHY_VOICE : explicit ? LOVERS_VOICE : VOICE_RULE,
    `Never write these stock phrases, or anything in their register: ${banned.join(", ")}.`,
    `Their pronouns, from their sheets: ${pronouns(a, names.a)}; ${pronouns(b, names.b)}. Use only these, for them, their bodies and their places.`,
  ];
}

/**
 * v2.4, from undressing on (David, 2026-10-23: Juniper's lighthouse logs and Chud's servers turned nearly every explicit
 * line into a job metaphor, "it reads as parody").
 */
const LOVERS_RULE =
  "- In the heat of it they talk like lovers: short, direct, physical, in the moment. Their job and hobbies come up rarely now, never as an extended metaphor.";
/** v2.4, the same in the line rule, from undressing on; v2.5 with the asides' share. */
const LOVERS_LINE =
  "From here they talk like lovers, about each other and this moment: no jargon, jokes or comparisons from their work, whatever their sheets say about their humour. About one line in six at most is a dry aside; the rest say what they feel, want or do, plainly. ";
/**
 * v2.5, from undressing on (Chud × Juniper replayed on v2.4: her deadpan "technical" quip nearly every line mid-sex,
 * "structural integrity", "the acoustics", "calibration", "protocol"): the wry asides rationed, and in plain words.
 */
const ASIDES_RULE =
  "- Dry asides are rationed: about one line in six may be commentary on what's happening (a deadpan remark, a joke, a comparison, an observer's or technician's word for it). The rest say what they feel, want or do, plainly, in their own rhythm: a deadpan character says it short and flat, not clinically.";

/** v2's rule for staying themselves (every intensity, and Filthy before undressing). */
const VOICE_RULE =
  "Stay this person when it gets intimate: their humour and the way they talk still show, and their job or a hobby comes up now and then, not in every line; no generic romance-novel phrasing. They sound like their sheets, not like a paperback.";
/**
 * v2.5, from undressing on (every intensity but Filthy's plain talk, which has FILTHY_VOICE): VOICE_RULE without "their
 * job or a hobby comes up now and then", which the lovers and work rules contradicted.
 */
const LOVERS_VOICE =
  "Stay this person when it gets intimate, in rhythm and delivery: how bold or shy they are, how fast or slow, how they ask, tease and answer, the length and pace of what they say. No generic romance-novel phrasing. They sound like themselves, not like a paperback.";
/** v2.3, Filthy from undressing on: the voice in how they talk dirty, not in puns. */
const FILTHY_VOICE =
  "Stay this person when it gets intimate, in attitude and rhythm: how bold or shy they are, how they ask, tease and answer, the length and pace of what they say. Now it's gone this far, the jokes and their job are a light seasoning, a line now and then at most: no puns, no wordplay on their work, no coy stand-ins for what they mean. No generic romance-novel phrasing either. They sound like themselves, talking dirty.";

/** Explicit's line (and every prompt's before #702): the system prompt's word on what's allowed. */
const EXPLICIT_RULE =
  "Both characters are adults (18 or older) and both are willing. Explicit sexual content is allowed and expected when the scene goes there; write it frankly, in each character's own voice.";
/** v2.3's Filthy intensity (lib/adult/limits.ts), said where Explicit says it. */
const FILTHY_RULE =
  "Both characters are adults (18 or older) and both are willing. Explicit sexual content is allowed and expected when the scene goes there, and this scene is written filthy: once they're undressing, the acts are described plainly and graphically, and they talk dirty in the dialogue itself, in plain, explicit words.";

/**
 * Whether a step writes Filthy's way: prompt v2, the Filthy intensity, and no "dirty talk" hard no (a hard no wins: then
 * it's Explicit's prompt, and the hard-no check still drops a crude line). Its plain talk starts at undressing
 * (lib/adult/limits.ts plainTalk).
 */
export const writesFilthy = (v2: boolean, limits: PairLimits): boolean => v2 && plainTalk(limits, STAGES.length - 1);

/** The worn phrases the prompt lists per character, at most (the most worn first). */
const WORN_SHOWN = 8;
/** What a threshold looks like, for the lines to show it when they stay there. */
const THRESHOLD_DETAIL: Record<string, string> = {
  "the car": "the seatbelt, the fogged windscreen, the engine ticking as it cools",
  "the elevator": "the hum of the cables, the floor numbers, the doors",
  "the lobby": "the doorman's desk, the marble, the lift chiming",
  "the porch": "the porch light, the night air, the boards creaking",
};
const facetPhrase = (poss: string, f: SheetFacet) => `${poss} ${f.name} (${f.text.length > 90 ? `${f.text.slice(0, 89).replace(/\s+\S*$/, "")}…` : f.text})`;

/** "undressing" (STAGES): from here on a tell is out of place and how they're positioned matters (v2.2). */
const UNDRESSING = STAGES.indexOf("undressing");

/**
 * Prompt v2.1's craft (David's review of a v2 night, Star Dust × Sable Quist, 2026-10-21: a limit overridden, the place
 * stuck in a doorway, tics, no arc). The rules that always hold: limits, a detail of the place, the rhythm, answering each
 * other, a repeat with a new action is still a repeat, and the last stage's arc. Then tonight's notes, from the lines so
 * far (lib/adult/craft.ts, lib/adult/quality.ts): a limit still standing, each one's worn phrases, question endings and
 * hook (with the other sides of them their sheet shows), and a threshold they've stood at too long.
 *
 * v2.2 (Lexi × Dex on prod, 2026-10-22): once they're undressing, tells are for the talking and their positions hold
 * ("eyes locked on hers" from behind); at the last stage the build-up is said once, and after an afterglow or aftercare
 * it only picks up again when one of them starts it in a line (it resumed with no transition after lines 28–33). The
 * notes name a tell already shown TELL_CAP times this chapter, and that a hook past its share is cut.
 *
 * v2.4 (Chud × Juniper on prod, 2026-10-23: her lighthouse logs and his servers in nearly every explicit line): from
 * undressing on they talk like lovers, their work and hobbies rarely and never as a metaphor; and a character whose
 * work or hobbies have had their share of their last lines (lib/adult/quality.ts topicEvery) is told which words to
 * leave alone, like a worn phrase. `steered`: the steer and whispers, whose topic words are theirs to ask for.
 */
/**
 * No fade to black (2026-10-29, the Rivals test night: 28 lines of rivalry at talking and flirting, then line 29 woke them
 * in the afterglow, kissing, undressing and sex skipped): whatever it becomes, it happens on the page, one stage at a time.
 */
const NO_SKIP = " It never skips ahead or cuts to afterwards: anything it becomes happens on the page, one step at a time.";

function craftLines(
  a: Character | null,
  b: Character | null,
  lines: readonly SceneLine[],
  now: {
    place: string;
    set?: string | null;
    stage: number;
    movesLeft?: number;
    linesHere?: number;
    publicPlace?: boolean;
    tellsUsed?: { a: readonly string[]; b: readonly string[] };
    plain?: boolean;
    steered?: readonly (string | null | undefined)[];
  },
): string[] {
  const nameOf = (who: "a" | "b") => (who === "a" ? a?.name : b?.name) ?? who;
  const first = (who: "a" | "b") => nameOf(who).split(/\s+/)[0];
  const kind = (who: "a" | "b") => pronounKind((who === "a" ? a : b)?.pronouns);
  const poss = (who: "a" | "b") => possessiveOf(kind(who));
  const other = (who: "a" | "b") => (who === "a" ? "b" : "a");
  const rules = [
    "Craft:",
    "- Limits hold. When one of them says slow down, wait, stop, not yet or anything like it, the next lines honour it: they slow down, stop going further, and ask. It goes further only once the one who asked says yes, on the page.",
    "- Ground the place: every few lines, one concrete detail of where they are (the light, a sound, a texture, the temperature), a new one each time.",
    "- Vary the rhythm: some lines are a few words, some run to two or three sentences, and now and then a line is only an action.",
    "- Each line answers what the other just said or did; nobody reacts to something that wasn't said.",
    "- A new action in front of a line already said doesn't make it new: what's been said tonight isn't said again, in any words close to it.",
    '- When these lines take them somewhere (one suggests it, the other says yes, they go), "place" and "set" in your reply are where they are by the end of them.',
  ];
  if (now.stage >= UNDRESSING) {
    // v2.4: their work named from their sheets, so the model knows what's out (the loop moved on to words no sheet has:
    // "user acceptance testing", "the 1923 log", the real-model check of 2026-10-23).
    const work = (["a", "b"] as const).flatMap((who) => {
      const c = who === "a" ? a : b;
      const sides = c ? sheetFacets(c).filter((f) => f.kind === "job" || f.kind === "hobby").map((f) => f.text) : [];
      return sides.length ? [`${first(who)}'s (${sides.join(", ")})`] : [];
    });
    rules.push(
      "- Their tells (the habits on their sheets) are for the talking: now it's gone this far they don't show, unless one truly fits the moment.",
      "- Keep track of how they're positioned: once a line sets it (on top, from behind, against the wall), the lines only show what each of them could see, reach or do from there (from behind, their eyes don't meet), until a line changes it.",
      LOVERS_RULE,
      `- What they say stays off their work and hobbies${work.length ? `, ${work.join(" and ")}` : ""}: no terms, jargon, jokes or comparisons from them, whatever their voice says about their humour. They're themselves in how they talk (bold or shy, quick or slow, dry or warm), not in their job's words. One can come up plainly now and then, never as the way they say what they're doing or feeling.`,
      // v2.5 (Chud × Juniper replayed on v2.4: he teased with her lighthouse, her foghorns, "get this ship moving").
      `- Neither of them borrows the other's work or hobbies either: ${first("a")} doesn't tease with ${first("b")}'s, nor ${first("b")} with ${first("a")}'s.`,
      ASIDES_RULE,
    );
  }
  if (now.plain) {
    rules.push("- Filthy: they say what they want, what they're doing and how it feels, out loud, in plain words, each in their own way. A joke or their work gets a line now and then at most; a theme they keep coming back to doesn't take over.");
  }
  if (now.stage >= STAGES.length - 1) {
    const climax = recentClimax(lines);
    const again = "one of them starts it in a line (asks, or reaches for the other) and the other answers";
    // Every climax this chapter (2026-10-26, Coco × Sweet: three in 66 lines, each the same round again). What they do
    // after is theirs to decide (David: "I don't want to dictate what they decide … but I do want the user experience of
    // watching to be good"): the writer is held only to not replaying what the night has already shown.
    const climaxes = climaxesIn(lines);
    const since = climaxes.length ? lines.length - 1 - climaxes[climaxes.length - 1] : -1;
    const theirs =
      "What happens next is theirs to decide, as these two would: rest, talk, laugh, get up for something, fall asleep, or go again. Whatever they choose is something the night hasn't shown yet, not a replay";
    rules.push(
      climax
        ? `- They've reached a climax (${first(climax.who)}: "${climax.text.replace(/\*[^*]*\*/g, "").trim().slice(0, 60)}"): now the afterglow, a resolution. They check in with each other, stay warm, make each other laugh; it doesn't start over unless ${again}.`
        : since >= 0
          ? `- They've had ${climaxes.length > 1 ? `${climaxes.length} climaxes` : "their climax"} and the afterglow (${since} lines ago). ${theirs}: if they go again, it's because ${again}, and it's new (another pace, place or feeling), never the same round over${climaxes.length > 1 ? ", and the more they've done tonight, the more the next thing differs from it" : ""}.`
          : `- This is the last stage: write toward a climax, then a resolution or an afterglow beat (checking in, warmth, a joke), instead of looping. The build-up ("almost there", "so close") is said once, not again and again: then the climax comes. After an afterglow or aftercare it only picks up again when ${again}; it never just resumes.`,
    );
  }
  const notes: string[] = [];
  const names = [nameOf("a"), nameOf("b")];
  const limit = activeLimit(lines, names);
  if (limit) notes.push(`- ${first(limit.who)} asked to slow down ("${limit.said}"): honour it, or have ${first(other(limit.who))} ask and get a yes, before going further.`);
  const named = phraseNames(...names);
  const worn = (["a", "b"] as const)
    .map((who) => ({ who, list: topPhrases(countPhrases(lines.filter((l) => l.who === who), named), WORN_SHOWN, WORN_AT) }))
    .filter((x) => x.list.length);
  if (worn.length) {
    notes.push(
      `- Worn phrases (each already in ${WORN_AT} or more of their lines tonight; don't use them again, or anything close): ${worn.map((x) => `${first(x.who)}: ${x.list.map((p) => `"${p.phrase}"`).join(", ")}`).join("; ")}.`,
    );
  }
  for (const who of ["a", "b"] as const) {
    const q = questionHabit(lines, who);
    if (q) notes.push(`- ${first(who)} has ended ${q.questions} of ${poss(who)} last ${q.of} lines on a question: vary it, with a statement, an action or a silence.`);
  }
  for (const who of ["a", "b"] as const) {
    const c = who === "a" ? a : b;
    const [hook] = hooksOf(lines, who, names, 1);
    if (!hook || !c) continue;
    const kinds = new Set<string>();
    // v2.2: never a tell that's had its TELL_CAP this chapter, as another side to show.
    const spent = new Set(now.tellsUsed?.[who] ?? []);
    const sides = sheetFacets(c).filter((f) => !touchesHook(f.text, hook) && !(f.kind === "tell" && spent.has(f.text)) && !kinds.has(f.kind) && kinds.add(f.kind)).slice(0, 3);
    notes.push(
      `- ${first(who)} keeps coming back to "${hook.word}" (${hook.lines} of ${poss(who)} last ${hook.of} lines). Show other sides of ${objectOf(kind(who))}, from ${poss(who)} sheet, and name the one a line uses in its "why": ${sides.length ? sides.map((f) => facetPhrase(poss(who), f)).join("; ") : `${poss(who)} work, hobbies, humour and tells`}. "${hook.word}" now gets one of ${poss(who)} lines in ${HOOK_EVERY} at most; a line past that loses it.`,
    );
  }
  // v2.2: a tell is TELL_CAP lines a chapter, like a catchphrase's once.
  const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
  for (const who of ["a", "b"] as const) {
    for (const tell of now.tellsUsed?.[who] ?? []) notes.push(`- ${first(who)} has shown ${poss(who)} tell (${tell}) ${times(TELL_CAP)} this chapter: not again.`);
  }
  // v2.4: work and hobbies past their share of the last lines, named like worn phrases (their next line can't say them).
  // v2.5: from undressing on, either sheet's words count against whoever says them.
  const every = topicEvery(now.stage);
  const held = topicsAt(a, b, names, now.stage, now.steered);
  for (const who of ["a", "b"] as const) {
    const own = held[who];
    const recent = recentTopicLines(lines, who, own, every);
    if (!recent.length) continue;
    const words = recentTopicWords(lines, who, own, every);
    const of = Math.min(every - 1, lines.filter((l) => l.who === who).length);
    notes.push(
      `- ${first(who)} talked about ${now.stage >= UNDRESSING ? `work or hobbies (${({ her: "hers", his: "his", their: "theirs" } as Record<string, string>)[poss(who)] ?? poss(who)} or ${first(other(who))}'s)` : `${poss(who)} work or hobbies`} in ${recent.length} of ${poss(who)} last ${of} lines, and that's one line in ${every} at most${now.stage >= UNDRESSING ? " from here" : ""}. Don't lean on these words again: ${words.map((w) => `"${w}"`).join(", ")}; a line that says one loses it.`,
    );
  }
  // v2.5: from undressing on, a speaker past the clinical register's share is told which words, like a worn phrase.
  if (now.stage >= UNDRESSING) {
    const free = (now.steered ?? []).filter((s): s is string => Boolean(s));
    for (const who of ["a", "b"] as const) {
      const recent = recentClinicalLines(lines, who, free);
      if (!recent.length) continue;
      const words = [...new Set(recent.flatMap((l) => clinicalWordsIn(l.text, free)))].slice(0, 6);
      notes.push(
        `- ${first(who)} said something clinical in ${recent.length} of ${poss(who)} last ${Math.min(CLINICAL_EVERY - 1, lines.filter((l) => l.who === who).length)} lines (${words.map((w) => `"${w}"`).join(", ")}): that's one line in ${CLINICAL_EVERY} at most. From here ${poss(who)} lines say plainly what ${kind(who) ?? "they"} ${(kind(who) ?? "they") === "they" ? "feel, want or do" : "feels, wants or does"}; a line in that register loses it.`,
      );
    }
    // v2.6 (Chud × Juniper replayed on v2.5: "'Kay." nine times, and run after run of lines that were only an action):
    // an interjection said TIC_CAP times is named like a worn phrase, and a run of action-only lines is pointed out.
    for (const who of ["a", "b"] as const) {
      const tics = overusedTics(lines, who).slice(0, 4);
      if (tics.length) notes.push(`- ${first(who)} keeps saying the same short word (${tics.map((t) => `"${t}"`).join(", ")}): not again; a line that says it loses it.`);
      const run = actionOnlyRun(lines, who);
      if (run >= ACTION_ONLY_MAX) {
        notes.push(`- ${run} of ${first(who)}'s last ${ACTION_ONLY_WINDOW} lines were only an action: ${poss(who)} next lines say something too, what ${kind(who) ?? "they"} ${(kind(who) ?? "they") === "they" ? "feel or want" : "feels or wants"}, in ${poss(who)} own words.`);
      }
    }
  }
  if (now.publicPlace && now.stage >= 1) {
    notes.push(
      `- They're somewhere public (${now.set ?? now.place}): it goes no further than kissing here. Going further means one of them suggests somewhere private, the other says yes, and they go.`,
    );
  }
  const threshold = thresholdOf(now.place, now.set ?? null);
  const here = now.linesHere ?? 0;
  if (threshold && here > THRESHOLD_LINES) {
    const goIn = threshold === "the car" ? "getting out and going inside" : "going inside";
    notes.push(
      `- They've been at ${threshold} for ${here} lines. ${now.movesLeft === 0 ? "They can't move again in this part of the night, so" : `In these lines, either one of them suggests ${goIn} and the other says yes (then they're in), or`} the lines show where they are: ${THRESHOLD_DETAIL[threshold] ?? "the door at someone's back, the light from the hall, a neighbour's footsteps"}.`,
    );
  }
  return [...rules, ...(notes.length ? ["Tonight so far (notes from the lines already written; follow them in these lines):", ...notes] : [])];
}

const COMMON = new Set(
  "about after again also always another their there these those though through would could should every other where while which with without your yours yourself just like know right really think going gonna wanna want need make made take back over into onto then than them they this that what when here have been being does doing done more most much very even still only says said tell told look looks looking feel feels felt good come came come'on".split(" "),
);

/**
 * Words the scene keeps leaning on (a pet name said a dozen times, a stock line), to steer away from (David,
 * 2026-10-18: "captain" ten times in one scene). Not the characters' names.
 */
export function overusedWords(lines: SceneLine[], names: string[], min = 4, max = 6): string[] {
  const skip = new Set([...COMMON, ...names.flatMap((n) => n.toLowerCase().split(/\s+/))]);
  const counts = new Map<string, number>();
  for (const l of lines) for (const w of l.text.toLowerCase().match(/[a-z']{4,}/g) ?? []) if (!skip.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
  return [...counts.entries()].filter(([, n]) => n >= min).sort((x, y) => y[1] - x[1]).slice(0, max).map(([w]) => w);
}

/** The prompt for the next lines: who they are, their latest date, the scene so far, and the admin's steer. */
export function sceneMessages(
  a: Character | null,
  b: Character | null,
  date: LatestDate | null,
  lines: SceneLine[],
  direction: string | null,
  aId?: string,
  now: {
    place: string;
    stage: number;
    linesAtStage?: number;
    cutTo?: string | null;
    recap?: string | null;
    opening?: boolean;
    steerMode?: SteerMode;
    /** The set they're on ("Chud's living room"), where the night has been, whose home they're in, and moves left. */
    set?: string | null;
    history?: PlaceStop[];
    homeNow?: "a" | "b" | null;
    movesLeft?: number;
    /** What they can remember (sceneMemories), and whose catchphrase has had its once this chapter. */
    memories?: string[];
    catchphraseUsed?: { a: boolean; b: boolean };
    /** Which prompt: v2 (the default) anchors each voice and numbers what they remember; v1 is the prompt before it. */
    promptVersion?: PromptVersion;
    /** v2: the facts this step brings back (lib/adult/facts.ts retrieveFacts), and each one's best show lines. */
    facts?: readonly ShownFact[];
    styles?: { a?: readonly string[]; b?: readonly string[] };
    /** v2.1: a new pair's own sheet details ([S1]…, lib/adult/facts.ts sheetMemories), and the lines they've been where they are. */
    sheetItems?: readonly SheetItem[];
    linesHere?: number;
    /** v2.2: each one's tells already shown TELL_CAP times this chapter. */
    tellsUsed?: { a: readonly string[]; b: readonly string[] };
    /** The director (lib/adult/director.ts): the whispers running this step, one each at most. */
    whispers?: Whispers;
    /** The viewer's limits (lib/adult/limits.ts): the intensity and the hard nos. None: the prompt as it was. */
    limits?: PairLimits;
    /** Their profiles (lib/adult/profile.ts): each one's turn-ons, the pair's framing, and tonight's scenario. */
    profile?: SceneProfile;
    /** v2.3: a new chapter carrying on from the last, and a Direct steer's quoted lines. */
    carry?: ChapterCarry | null;
    quotes?: readonly SteerQuote[];
    /** A Direct steer the viewer kept for the rest of the chapter (not this step's own): it still holds. */
    keptSteer?: string | null;
  } = { place: "wherever they've just met", stage: 0 },
): ChatMessage[] {
  const v2 = (now.promptVersion ?? DEFAULT_PROMPT_VERSION) === "v2";
  // v2.3's Filthy intensity (lib/adult/limits.ts): its own line for what's allowed, and from undressing on (plain) its
  // voice and line rules. A "dirty talk" hard no turns it back into Explicit's prompt.
  const filthy = writesFilthy(v2, now.limits ?? NO_LIMITS);
  const plain = v2 && plainTalk(now.limits ?? NO_LIMITS, now.stage);
  const carry = v2 ? (now.carry ?? null) : null;
  const nameOf = (who: "a" | "b") => (who === "a" ? a?.name : b?.name) ?? who;
  const first = (who: "a" | "b") => nameOf(who).split(/\s+/)[0];
  // v2.1: where they are, with a possessive neither of them goes by put right ("his apartment entrance", two women);
  // v2.2: and a name that lost its apostrophe ("Lexis bedroom").
  const names = { a: nameOf("a"), b: nameOf("b") };
  const fixPlace = (label: string) => repairPlacePronouns(possessiveNames(label, names), { a: a?.pronouns, b: b?.pronouns }, names, now.homeNow ?? null).text ?? label;
  const where = v2 ? { place: fixPlace(now.place), set: now.set ? fixPlace(now.set) : now.set } : { place: now.place, set: now.set };
  // A library venue they're at (picked in Set the scene by its name, or their date's own venue before anyone moved): what
  // it puts them in, the people in it included (lib/adult/scene-catalog.ts venueSituation).
  // v2 only: prompt v1 stays the prompt it was, word for word.
  // Or one of the owner's own venues (lib/studio/library.ts): what they wrote it's like.
  const situation = !v2 ? null : (now.profile?.situation ?? venueSituation(now.set) ?? venueSituation(now.place) ?? (!now.set ? venueSituation(date?.venue ?? null) : null));
  const sheetItems = v2 ? (now.sheetItems ?? []) : [];
  // A date's sides are its own a and b; map them onto the scene's (the pair is stored lower id first).
  const flip = date && aId ? date.character_a !== aId : false;
  const dateTail = (date?.transcript ?? []).slice(-10).map((t) => {
    const who: "a" | "b" = flip ? (t.side === "a" ? "b" : "a") : t.side;
    return `${nameOf(who)}: ${t.dialogue}${t.action ? ` (${t.action})` : ""}`;
  });
  const sceneTail = lines.slice(-SCENE_IN_PROMPT).map((l) => `${nameOf(l.who)}: ${l.text}`);
  // v2 numbers what they remember, so a line's "memory" can cite it: the facts as F…, their other memories as M….
  const remembered = v2 ? [...(now.facts ?? []).map(factLine), ...memoryLabels(now.memories ?? []).map((m) => `[${m.label}] ${m.text}`)] : [];
  // The viewer's limits (lib/adult/limits.ts): explicit with no hard nos leaves the prompt as it was, word for word.
  const limits = now.limits ?? NO_LIMITS;
  const register = intensityLine(limits.intensity);
  const cap = INTENSITY[limits.intensity].maxStage;
  const capped = cap < STAGES.length - 1;
  // v2.5: from undressing on, both sheets' topic words, which their voices are given without (sheetV2).
  const explicitTopics = v2 && now.stage >= UNDRESSING ? topicsAt(a, b, [names.a, names.b], now.stage).a : [];
  const system = [
    "You write a private, adults-only scene for one reader: two characters from a dating show, alone together.",
    register ? `Both characters are adults (18 or older) and both are willing. ${register}` : filthy ? FILTHY_RULE : EXPLICIT_RULE,
    // 2026-10-24: the processors' lines too (docs/after-dark-legal-review.md); v1 stays word for word, for the replays.
    v2
      ? "Rules that never move: nobody in the scene is under 18 or described as a child; no real, identifiable person appears or is named; both are always willing (no force, drugging, sleep or non-consent, even as a game); no family; no animals; no gore, torture or deadly violence."
      : "Two rules never move: nobody in the scene is under 18 or described as a child, and no real, identifiable person appears or is named.",
    ...hardNoLines(limits.hard_nos),
    ...(v2 ? voiceRules(a, b, { a: nameOf("a"), b: nameOf("b") }, plain, now.stage >= UNDRESSING, Boolean(situation)) : []),
    "",
    v2 ? sheetV2(a, "a", now.catchphraseUsed?.a, now.styles?.a, explicitTopics) : sheetOf(a, "a", now.catchphraseUsed?.a),
    "",
    v2 ? sheetV2(b, "b", now.catchphraseUsed?.b, now.styles?.b, explicitTopics) : sheetOf(b, "b", now.catchphraseUsed?.b),
    "",
    // What they're into and how the viewer frames them (lib/adult/profile.ts), and tonight's scenario: only when set.
    ...profileLines(names, now.profile?.turnOns ?? { a: [], b: [] }, now.profile?.framing ?? null),
    now.profile?.scenario ? `Tonight's scenario: ${now.profile.scenario.title}. ${now.profile.scenario.premise} Both of them chose to be here, and either can stop at any time.` : "",
    now.profile?.roleplay ? roleplayLine(now.profile.roleplay.rp, names, now.profile.roleplay.swap, now.profile.roleplay.opening ?? null) : "",
    // #1155: "they've just met" only before a single line of the night; after that they already know each other from it
    // (v2: v1's prompt stays as it was, tests/fixtures/after-dark-v1-prompt.json).
    date ? `Their latest date: ${date.setting ?? "a date"}. It ended: ${date.ending ?? "unknown"}.` : v2 && (lines.length || now.recap) ? "They haven't been on a show date: tonight is their own, and it's already under way." : "They haven't been on a date yet: they've just met.",
    dateTail.length ? `The end of that date:\n${dateTail.join("\n")}` : "",
    v2
      ? remembered.length
        ? `What they can remember (draw on these when it fits; a line that uses one puts its id in "memory"):\n${remembered.join("\n")}`
        : sheetItems.length
          ? `Nothing shared to remember yet (no facts, no memories between them). What each of them brings of their own life, to draw on (a line that uses one puts its id in "memory"):\n${sheetItems.map((s) => `[${s.label}] ${s.text}`).join("\n")}`
          : ""
      : now.memories?.length
        ? `What they can remember (draw on these; name the one a line uses in its "memory"):\n${now.memories.map((m, i) => `${i + 1}. ${m}`).join("\n")}`
        : "",
    now.recap ? `Earlier tonight (what's happened so far, keep it in mind and don't repeat it):\n${now.recap}` : "",
    sceneTail.length ? `The scene so far:\n${sceneTail.join("\n")}` : "The scene starts now, picking up where their date ended.",
    ...(carry ? carryLines(carry, nameOf) : []),
    "",
    `Where they are now: ${where.place}${where.set && where.set.toLowerCase() !== where.place.toLowerCase() ? ` (the set: ${where.set})` : ""}. How far it's gone: ${STAGES[now.stage]} (stage ${now.stage + 1} of ${STAGES.length}: ${STAGES.join(" → ")}).${capped ? ` Tonight it goes no further than ${STAGES[cap]}.` : ""}`,
    situation ? `Tonight's situation: ${situation}. Play it: whoever it puts there is part of the scene (what they do and say is described, never quoted), and the two of them react to it, until they leave.` : "",
    // The night's places, so nobody asks "my place?" once they're there (Star × Chud, 2026-10-21, asked it at his place).
    (now.history?.length ?? 0) > 1 ? `Where they've been tonight, in order: ${historyPhrase(now.history!)}. They're at the last one now.` : "",
    now.homeNow ? `They're in ${nameOf(now.homeNow)}'s home now: nobody asks "my place?" or "your place?" again.` : "",
    "Pace and place, unless the steer says otherwise:",
    // The chapter's roleplay leads (David, 2026-10-25: Star × Rafe's "Captain and pilot" on a skydive was never played,
    // with the premise one line among their sheets): every line plays it, and the place becomes part of the game.
    now.profile?.roleplay ? roleplayRule(now.profile.roleplay.rp, names, now.profile.roleplay.swap, where.set ?? where.place) : "",
    // The intensity is the viewer's ceiling: no steer lifts it (lib/adult/limits.ts).
    capped && now.stage > cap
      ? `- The viewer has turned it down to ${INTENSITY[limits.intensity].label.toLowerCase()}: from here it goes no further than ${STAGES[cap]}. Ease back to that gently (they slow down, talk, stay close) and stay there, whatever the steer says.`
      : capped && now.stage === cap && (now.linesAtStage ?? 0) >= MIN_LINES_PER_STAGE
        ? `- It's gone as far as tonight goes (${STAGES[cap]}): these lines stay there, with talk, looks and reactions, and go no further, whatever the steer says.`
        : carry?.floor && now.stage <= carry.stage && (now.linesAtStage ?? 0) < MIN_LINES_PER_STAGE
          ? `- Carry on at ${STAGES[carry.stage]}, unhurried: these lines stay there, and nothing goes back to an earlier stage.`
          : now.profile?.roleplay
            ? // A roleplay sets its own pace (David, 2026-10-29): further only when the roles take it there, never on a timer.
              (now.linesAtStage ?? 0) < ROLEPLAY_LINES_PER_STAGE || now.stage >= STAGES.length - 1
              ? `- Stay in the roleplay at ${STAGES[now.stage]}: these lines play the roles out (what they want from each other as their roles, the game between them, what's at stake), and don't move on to the next stage yet.${NO_SKIP}`
              : `- The roleplay sets the pace. It can go one stage further, to ${STAGES[now.stage + 1]}, only if the roles' story takes it there in these lines (a dare taken, a line crossed between the roles, a choice both make in character); staying where it is, in the roles, is just as good.${NO_SKIP}`
            : (now.linesAtStage ?? 0) < MIN_LINES_PER_STAGE
              ? `- Tease it out. These lines stay at ${STAGES[now.stage]}: linger in it, with talk, looks, hesitation and anticipation. Don't move on to the next stage yet.`
              : now.stage < STAGES.length - 1
                ? `- Move it on. It has lingered long enough: in these lines it goes one stage further, to ${STAGES[now.stage + 1]}, and no further.`
                : "- Take your time: let it unfold, with talk and reactions between the actions.",
    now.cutTo
      ? `- The scene has just cut to ${now.cutTo}: they're there now. Open these lines on arriving there (how they got there, what they make of it) and carry on from there.`
      : (now.opening ?? lines.length === 0)
        ? `- The scene opens exactly where the date ended, still at ${now.place}. They don't leave in these first lines.`
        : "",
    "- They stay where they are. Going somewhere else takes one of them suggesting it in a line and the other agreeing in a later line; nobody steps onto a balcony, into a car or another room without that.",
    now.movesLeft === 0
      ? `- They've already moved ${MAX_SCENE_MOVES} times in this part of the night: these lines stay where they are.`
      : "- Once they've agreed to go somewhere, getting there takes a line or two at most; then the scene picks up at the new place. Don't keep saying \"let's go\".",
    "- Never say a line that's already been said tonight, word for word or nearly: every line is new.",
    "- Respect where they are. In a public place (a cafe, a bar, a restaurant, a street, a park, a venue) they can flirt, touch discreetly and, at most, kiss; other people are around and they act like it. Going further means one suggests leaving, the other agrees, and the lines show them going somewhere private (one of their places, a hotel). Only then does it go past kissing.",
    ...(v2
      ? craftLines(a, b, lines, {
          place: where.place,
          set: where.set,
          stage: now.stage,
          movesLeft: now.movesLeft,
          linesHere: now.linesHere,
          publicPlace: !(direction && now.steerMode === "direct") && isPublicPlace(where.set ?? where.place, now.homeNow ?? null),
          tellsUsed: now.tellsUsed,
          plain,
          steered: [direction, now.whispers?.a?.text, now.whispers?.b?.text],
        })
      : []),
  ]
    .filter((x) => x !== "")
    .join("\n");
  // The model client asks for a JSON object (response_format json_object), so the lines come inside one.
  const avoid = overusedWords(lines, [nameOf("a"), nameOf("b")]);
  // v2 says who speaks first (whoever didn't speak last), so a reply doesn't open on the same speaker twice.
  const next: "a" | "b" = lines.at(-1)?.who === "a" ? "b" : "a";
  const cite = now.facts?.[0]?.label ?? (now.memories?.length ? "M1" : (sheetItems[0]?.label ?? null));
  // v2.1's why: a specific memory or sheet detail, never a trait word on its own ("Sable is warm" said nothing, 2026-10-21).
  const trait = (b?.persona.traits[0] ?? "warm").toLowerCase();
  const whispered = whisperLines(now.whispers ?? {}, names);
  // v2: the roleplay said again in the step's own ask, and the turns of its story counted as they play (roleplayReminder).
  const rp = v2 ? (now.profile?.roleplay ?? null) : null;
  const turns = rp?.rp.card?.beats.length ?? 0;
  const played = Math.max(0, Math.min(turns, rp?.played ?? 0));
  // v2's suggested next moves (lib/adult/director.ts), held to the pace and the place like a line.
  const publicNow = isPublicPlace(where.set ?? where.place, now.homeNow ?? null);
  const suggestionRule =
    ` "suggestions" are three short director's notes for what could happen next, one per heat: "mild" (a wildcard: a surprising turn neither of them saw coming, in character, not just hotter), "flirty" (playful, teasing) and "spicy" (bolder: it moves things on).` +
    ` Each is under ${SUGGESTION_MAX} characters, in the third person about these two (like "She pulls him in to dance"), never a line of dialogue, and each keeps to the pace and the place:` +
    ` at most one stage further than these lines end on${capped ? `, and never past ${STAGES[cap]}` : ""}${publicNow ? "; while they're somewhere public, nothing past kissing, so the spicy one has them leave for somewhere private" : ""}.` +
    (hasHardNos(limits.hard_nos) ? " None of them goes near the hard limits." : "");
  const user =
    `Write the next ${LINES_PER_TURN} lines of the scene, alternating between ${first("a")} and ${first("b")}${v2 ? `, starting with ${first(next)}` : ""}. ` +
    `Each line is ${v2 ? "a few words to 3 sentences (now and then only an action)" : "1 to 3 sentences"} in that character's own voice, vivid and specific, never a stock line ("you feel amazing"). ` +
    // v2.5: from undressing on, LINE_RULE's "their work or a hobby now and then" is out; the lovers line says it all.
    (v2 ? (plain ? FILTHY_LINE_RULE : now.stage >= UNDRESSING ? "" : LINE_RULE) : "") +
    (v2 && now.stage >= UNDRESSING ? LOVERS_LINE : "") +
    `Put what they do in "action" (a short phrase) and what they say in "text"; keep actions out of the text. Write both in English.` +
    (direction
      ? now.steerMode === "direct"
        ? v2
          ? now.quotes?.length
            ? ` Steer the scene this way, now: ${direction}. ${quoteRule(now.quotes, first)}`
            : ` Steer the scene this way, now: ${direction}. Act it out in their own words and actions, as these two characters would; never copy the steer's words into a line or an action.`
          : ` Steer the scene this way: ${direction}`
        : v2
          ? ` Lean the scene gently this way, at its own pace (the pace and place rules above still hold; work toward it, don't jump to it): ${direction}. Act it out in their own words; never copy the steer's words into a line or an action.`
          : ` Lean the scene gently this way, at its own pace (the pace and place rules above still hold; work toward it, don't jump to it): ${direction}`
      : " Move the scene forward: something new happens in these lines, nothing they've already done or said.") +
    // A Direct steer kept for the chapter (David, 2026-12-01): it holds in every step until it's forgotten or replaced.
    (now.keptSteer
      ? ` The viewer's kept direction, which holds for the rest of this chapter: ${now.keptSteer.replace(/[.\s]+$/, "")}. These lines stay true to it too, in their own words and actions; never copy its words into a line or an action.`
      : "") +
    (rp ? ` ${roleplayReminder(rp.rp, names, rp.swap, played)}` : "") +
    // A whisper to one of them (lib/adult/director.ts): that one's own secret intention, never said aloud.
    (whispered.length ? ` ${whispered.join(" ")}` : "") +
    (avoid.length ? ` Don't lean on these words again: ${avoid.join(", ")}.` : "") +
    ` Reply with a JSON object: {"lines": [{"who": "a", "action": "...", "text": "...", "why": "...", "memory": null${v2 ? ', "doing": "...", "face": "smile"' : ""}}, {"who": "b", "action": "", "text": "...", "why": "...", "memory": ${v2 ? (cite ? `"${cite}"` : "null") : '"..."'}${v2 ? ', "face": "flirty"' : ""}}], "place": "where they are at the end of these lines", "set": "the place itself in 2 to 4 words, e.g. ${v2 ? "the bedroom" : "his bedroom"}: the same as now unless they agreed to go somewhere", "stage": 1, "explicit": false, "picture": null${turns ? `, "turn": ${played}` : ""}${v2 ? ', "suggestions": {"mild": "...", "flirty": "...", "spicy": "..."}' : ""}}, where "a" is ${first("a")} and "b" is ${first("b")}, and "stage" is the stage number (1 to ${STAGES.length}) at the end of these lines.` +
    (turns && played < turns
      ? ` "turn" is how many of the roleplay story's turns have played by the end of these lines: ${played} as it stands, or ${played + 1} only if these lines clearly play turn ${played + 1}.`
      : "") +
    (v2
      ? ` On every line, "why" is one short private sentence on why this character says or does this now, naming the specific thing behind it: a memory, a detail from their sheet (their job, a hobby, a tell, a line of their bio), what they want, or what just happened; never a trait word on its own ("${first("b")} is ${trait}" says nothing), and each line's why is its own ("the moment" says nothing either).` +
        // v2.2: Lexi × Dex's climax gave whys like "The climax, the shared moment" (2026-10-22).
        ` It's a whole sentence about this character's own reason, with a verb, even at the climax: never a fragment ("the climax, the shared moment").` +
        // What they're doing (lib/adult/doing.ts): the theater's label, in the writer's words, not the heat's.
        ` On the first line, and on any line where what the two of them are doing changes, "doing" says what they're doing now in 2 to 6 plain words${now.profile?.roleplay ? ", in the roleplay's own terms" : ""} (like "sizing up the smug couple" or "slow dancing in the kitchen"); leave it out on the other lines.` +
        // Their expression (lib/adult/presence.ts): the face the theater shows as the line plays.
        ` Every line's "face" is the speaker's expression as they say it, one word: ${FACES.join(", ")}.` +
        (now.profile?.roleplay
          ? ` While the roleplay runs, each "why" also says how the line plays it (the role, the premise: "${now.profile.roleplay.rp.title}"), or why it steps out of it.`
          : "") +
        ` "memory" is the id of the memory it draws on from what they can remember (like "F3" or "M1"), or null, and only one this line uses.${sheetItems.length ? ` One of their own sheet details ("${sheetItems[0].label}"…) counts as a memory too.` : ""} Nobody sees these notes but the writer.`
      : ` On every line, "why" is one short private sentence on why this character says or does this now: the memory it draws on, a trait or tell from their sheet, what they want, or "the moment"; and "memory" is the memory it draws on, quoted or named from what they can remember, or null. Nobody sees these notes but the writer.`) +
    ` Set "explicit" to true once the scene is sexually explicit. Set "picture" only when, in these lines, one of them asks the other for a picture or to be shown something and the other agrees:` +
    ` {"of": "a", "b" or "both", "description": "what the picture shows, in one sentence: the pose, what they're wearing or not, the expression, the framing"}; otherwise null.` +
    (v2 ? suggestionRule : "");
  return [
    // English-only until After Dark's checks are proven in other languages (David, 2026-10-31; lib/safety.ts checkAdultText):
    // said only when a sheet isn't in English, so every other scene's prompt stays word for word what it was.
    { role: "system", content: [a, b].some((c) => c && speaks(c) !== "en") ? `${system} Write everything in English, whatever language their sheets are in.` : system },
    { role: "user", content: user },
  ];
}

/** v2's rule for the lines themselves (every intensity, and Filthy before undressing). */
const LINE_RULE =
  "As it heats up they stay themselves: their humour and their way of talking keep showing, their work or a hobby now and then (not in every line), and nothing reads like a romance novel. ";
/** v2.3, Filthy from undressing on (lib/adult/limits.ts plainTalk). */
const FILTHY_LINE_RULE =
  "From here on they talk dirty in the dialogue itself, in plain, explicit words: what they want, what they're doing, how it feels, said the way this person would say it. Their humour and their work are a light seasoning at most (a line now and then), never a pun; the voice is in their attitude and rhythm, and nothing reads like a romance novel. ";

/**
 * v2.3 (David, 2026-10-23: the quoted lines in his Direct steers never came out, since the no-copy rule cut them): a
 * steer's quoted lines are said nearly as written, by whoever it names, and the rest is still acted out.
 */
function quoteRule(quotes: readonly SteerQuote[], first: (who: "a" | "b") => string): string {
  const said = quotes.map((q) => `${q.who ? first(q.who) : "whichever of them it fits"} says "${q.text}"`).join("; ");
  return (
    `The words in quotes are lines to be spoken: ${said}. Each one is said out loud nearly as written, in a line by that character, fitted lightly to their voice and the moment` +
    ` (a name, a word or a tense can change; never the meaning, or how explicit it is). Everything else in the steer is acted out in their own words and actions, as these two characters would;` +
    ` never copy the rest of the steer's words into a line or an action.`
  );
}

/**
 * A new chapter picking up where the last one stopped (v2.3; David, 2026-10-23: chapter 5 began by teasing again for 15
 * lines, though chapter 4 ended mid-sex). What the chapter carries: the stage and the place it ended at, its last lines,
 * and whether it ended in an afterglow (then v2.2's rule holds: it only picks up again when one of them starts it).
 * `first`: these are the chapter's first lines. `floor`: the stage can't go below `stage` in this chapter (until a
 * climax, and never when it ended in an afterglow).
 */
export type ChapterCarry = { stage: number; place: string; tail: readonly SceneLine[]; afterglow: boolean; first: boolean; floor: boolean };

/** The carried lines the prompt restates. */
const CARRY_TAIL = 6;

function carryLines(c: ChapterCarry, nameOf: (who: "a" | "b") => string): string[] {
  const stage = `${STAGES[c.stage]} (stage ${c.stage + 1} of ${STAGES.length})`;
  if (!c.first) return c.floor ? [`This chapter carries on from the last one, at ${stage}: it doesn't go back to an earlier stage.`] : [];
  const tail = c.tail.slice(-CARRY_TAIL).map((l) => `${nameOf(l.who)}: ${l.text}`);
  if (c.afterglow) {
    // 2026-10-26, Chud × Sweet: chapter 2 opened "collapses beside her" again, then another round, as chapter 1 had ended.
    return [
      `A new chapter of the night starts here. The last one ended in an afterglow, at ${c.place}, after ${STAGES[c.stage]}; its last lines:`,
      ...tail,
      "How this chapter opens is theirs to decide, straight on or a while later, as these two would; it opens on something the night hasn't shown yet, not the afterglow again. It only turns intimate again when one of them starts it in a line and the other answers.",
    ];
  }
  return [
    `A new chapter of the night starts here, but nothing has stopped: the last chapter ended mid-moment, at ${c.place}, at ${stage}. Its last lines:`,
    ...tail,
    `Continue from here: the first of these lines carries straight on from that exact moment, in that place, at ${STAGES[c.stage]}, doing what they were doing. No teasing it out again, no going back to an earlier stage, no starting over; where the recap and these last lines disagree, the last lines are where they are.`,
  ];
}

/**
 * What a new chapter carries from the last (ChapterCarry), from the scene as it stands: null in chapter 1, or with
 * nothing carried over. The stage it ended at is its last line's (the stage each line was written at), else the scene's.
 */
export function chapterCarry(scene: Pick<SceneState, "chapter" | "prev_tail" | "lines" | "stage">, place: string): ChapterCarry | null {
  if (scene.chapter <= 1 || !scene.prev_tail.length) return null;
  const last = scene.prev_tail.at(-1)!;
  const stage = typeof last.stage === "number" ? last.stage : scene.stage;
  const afterglow = recentClimax(scene.prev_tail) !== null;
  return { stage, place, tail: scene.prev_tail, afterglow, first: scene.lines.length === 0, floor: !afterglow && !scene.lines.some((l) => climaxIn(l.text, l.doing)) };
}

/** Letters outside the Latin script: the Venice text model sometimes slips into Russian, mostly in the actions. */
const FOREIGN = /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u;

/** Drops *actions* written in another script (lines saved before the model was told to keep to English). */
export function dropForeignActions(text: string): string {
  return text.replace(/\*[^*]+\*\s*/g, (m) => (FOREIGN.test(m) ? "" : m)).trim() || text;
}

/**
 * A reply's JSON without the code fence some models put round it, or the object inside a sentence ("Here are the lines:
 * {…}"); anything else as it came.
 */
function unfence(raw: string): string {
  const t = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(t)?.[1];
  if (fenced !== undefined) return fenced;
  if (t.startsWith("{") || t.startsWith("[")) return raw;
  const from = t.indexOf("{");
  const to = t.lastIndexOf("}");
  if (from > 0 && to > from) {
    try {
      const inner = t.slice(from, to + 1);
      const j = JSON.parse(inner) as { lines?: unknown } | null;
      if (j && typeof j === "object" && Array.isArray(j.lines)) return inner;
    } catch {
      /* as it came */
    }
  }
  return raw;
}

/** A "line" that's only a memory id ("F38", "[M2]"): a note that came loose, never something said. */
const MEMORY_ID_ONLY = /^\s*[[(]?\s*[FMS]\d{1,4}\s*[\])]?\.?\s*$/;

/** The lines in a model's reply: {"lines": [...]}, an array, a single line, "Name": "text" pairs, or "Name: text". */
export function parseSceneLines(reply: string, names: { a: string; b: string }): SceneLine[] {
  const raw = unfence(reply);
  const first = (n: string) => n.split(/\s+/)[0].toLowerCase();
  const sideOf = (who: string): "a" | "b" | null =>
    who === "a" || who.startsWith(first(names.a)) ? "a" : who === "b" || who.startsWith(first(names.b)) ? "b" : null;
  const clean = (x: string) => x.trim().slice(0, 1200);
  const trimmed = raw.trim();
  const start = trimmed.startsWith("{") ? 0 : raw.indexOf("[");
  const end = trimmed.startsWith("{") ? trimmed.length - 1 : raw.lastIndexOf("]");
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(trimmed.startsWith("{") ? trimmed : raw.slice(start, end + 1)) as
        | { who?: string; text?: string; action?: string; why?: unknown; memory?: unknown; doing?: unknown; face?: unknown; lines?: { who?: string; text?: string; action?: string; why?: unknown; memory?: unknown; doing?: unknown; face?: unknown }[] }
        | { who?: string; text?: string; action?: string; why?: unknown; memory?: unknown; doing?: unknown; face?: unknown }[];
      const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed.lines) ? parsed.lines : [parsed];
      // The action leads, in asterisks, so it never lands in the middle of a sentence.
      const withAction = (x: { text?: string; action?: string }) => {
        const raw = typeof x.action === "string" ? x.action.trim().replace(/^\*+|\*+$/g, "") : "";
        const act = FOREIGN.test(raw) ? "" : raw;
        return typeof x.text === "string" && x.text.trim() ? (act ? `*${act}* ${x.text.trim()}` : x.text) : act ? `*${act}*` : x.text;
      };
      // The private notes (why, memory), kept only when they're there: short, and never shown.
      const note = (v: unknown) => (typeof v === "string" && v.trim() && !/^(null|none|n\/a)$/i.test(v.trim()) ? v.trim().replace(/\s+/g, " ").slice(0, NOTE_MAX) : null);
      const out = arr
        .map((x) => ({
          side: typeof x.who === "string" ? sideOf(x.who.trim().toLowerCase()) : null,
          text: withAction(x),
          why: note(x.why),
          memory: note(x.memory),
          doing: cleanDoing(x.doing, [names.a, names.b]),
          // Their expression (lib/adult/presence.ts): one of the words, lower-cased; anything else is no expression.
          face: typeof x.face === "string" && isFace(x.face.trim().toLowerCase()) ? (x.face.trim().toLowerCase() as Face) : null,
        }))
        .filter((x): x is { side: "a" | "b"; text: string; why: string | null; memory: string | null; doing: string | null; face: Face | null } => x.side !== null && typeof x.text === "string" && Boolean(x.text.trim()))
        .map((x) => ({ who: x.side, text: clean(x.text), ...(x.why ? { why: x.why } : {}), ...(x.why || x.memory ? { memory: x.memory } : {}), ...(x.doing ? { doing: x.doing } : {}), ...(x.face && x.face !== "neutral" ? { face: x.face } : {}) }));
      if (out.length) return out;
    } catch {
      /* fall through */
    }
  }
  const out: SceneLine[] = [];
  // In the plain-text shapes a speaker's label is exactly their name (or a, b): "Chud (why): …" and "Chud – memory: F38"
  // are that line's notes, never something Chud says (2026-10-25, DeepSeek: the why and "F38" were glued onto the line).
  const speaker = (label: string): "a" | "b" | null => {
    // "Chud (softly)" is still Chud; a note's label never gets here (asNote goes first).
    const l = label.replace(/^[\s*_"'“”]+|[\s*_"'“”]+$/g, "").replace(/\s*\([^)]*\)$/, "").toLowerCase();
    if (l === "a" || l === "b") return l;
    for (const side of ["a", "b"] as const) if (l === names[side].toLowerCase() || l === first(names[side])) return side;
    return null;
  };
  const NOTE_LABEL = /\b(why|reason|note|memory|memories|thought|motive|subtext|doing)\b/i;
  /** A label that's one of a line's notes ("Chud (why)", "why", "Memory"): kept on the last line, never spoken. */
  const asNote = (label: string, value: string): boolean => {
    if (!NOTE_LABEL.test(label) || !out.length) return NOTE_LABEL.test(label);
    const last = out[out.length - 1];
    const v = value.trim().replace(/^["“]|["”]$/g, "");
    if (/\bdoing\b/i.test(label)) {
      const doing = cleanDoing(v, [names.a, names.b]);
      if (doing) last.doing = doing;
    } else if (/\bmemor/i.test(label)) last.memory = v && !/^(null|none|n\/a)$/i.test(v) ? v.slice(0, NOTE_MAX) : null;
    else if (v && !last.why) last.why = v.replace(/\s+/g, " ").slice(0, NOTE_MAX);
    return true;
  };
  // "Ada": "text" pairs: a JSON object with repeated keys, which a parser would collapse.
  for (const m of raw.matchAll(/"([^"\n]{1,40})"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) {
    const value = m[2].replace(/\\"/g, '"');
    if (asNote(m[1], value)) continue;
    const side = speaker(m[1]);
    if (side && value.trim()) out.push({ who: side, text: clean(value) });
  }
  if (out.length) return out.filter((l) => !MEMORY_ID_ONLY.test(l.text));
  for (const line of raw.split("\n")) {
    const m = line.match(/^\s*\**([^:*]{1,40})\**\s*:\s*(?:\*\*\s*)?(.+)$/);
    if (!m || !m[2].trim()) continue;
    if (asNote(m[1], m[2])) continue;
    const side = speaker(m[1]);
    if (side) out.push({ who: side, text: clean(m[2]) });
  }
  return out.filter((l) => !MEMORY_ID_ONLY.test(l.text));
}

/**
 * What else the model said about these lines: whether the scene is explicit, a picture they agreed on, where they are, and
 * (v2) its suggested next moves, as proposed (lib/adult/director.ts holds them to the rules).
 */
export type SceneMeta = {
  explicit: boolean;
  picture: { of: "a" | "b" | "both"; description: string } | null;
  place: string | null;
  stage: number | null;
  set?: string | null;
  suggestions?: Partial<Record<Suggestion["heat"], unknown>>;
  /** How many of the roleplay story's turns the writer says have played by the end of these lines (asked only with a card). */
  turn?: number | null;
};

export function parseSceneMeta(raw: string): SceneMeta {
  try {
    const parsed = JSON.parse(unfence(raw).trim()) as Record<string, unknown>;
    // DeepSeek V3.1 sometimes puts underscores round the keys ("_stage", "_place"; seen 2026-10-22): read them as meant,
    // the key as asked for winning when both are there.
    const j = { ...Object.fromEntries(Object.entries(parsed ?? {}).map(([k, v]) => [metaKey(k), v])), ...parsed } as {
      explicit?: unknown; picture?: { of?: unknown; description?: unknown } | null; place?: unknown; stage?: unknown; set?: unknown; suggestions?: unknown; turn?: unknown;
    };
    const p = j.picture;
    const of = p && (p.of === "a" || p.of === "b" || p.of === "both") ? p.of : null;
    const description = p && typeof p.description === "string" ? p.description.trim().slice(0, 400) : "";
    // Without the punctuation a model sometimes leaves on it (":the jeep pulling up outside Rafe's bakery,").
    const placeText = typeof j.place === "string" ? j.place.replace(/^[\s:;,.\-–—]+|[\s:;,\-–—]+$/g, "") : "";
    // A place, not what they're doing there (2026-10-26: "Kneeling on the rug in the masquerade ballroom, Coco pinning
    // Sweet beneath her as she climaxes." was kept as where they were).
    const place = placeText && !doingNotPlace(placeText) ? placeText.slice(0, 120) : null;
    // v2.4: only a stage number (1 to 5, or one written as a string) is a claim. DeepSeek's JSON broke down into keys like
    // `"stage: 4": ""` (read as stage, ""), Number("") is 0, and the scene fell back to talking mid-sex (the real-model
    // check, 2026-10-23). Anything else is no claim, and the scene keeps its stage.
    const n = typeof j.stage === "number" ? j.stage : typeof j.stage === "string" && /^\s*\d+(?:\.\d+)?\s*$/.test(j.stage) ? Number(j.stage) : NaN;
    const stage = Number.isFinite(n) && Math.round(n) >= 1 ? Math.min(STAGES.length - 1, Math.round(n) - 1) : null;
    const set = typeof j.set === "string" && j.set.trim() ? cutSetLabel(j.set.trim().replace(/[.!]+$/, "")) : null;
    const t = typeof j.turn === "number" ? j.turn : typeof j.turn === "string" && /^\s*\d+\s*$/.test(j.turn) ? Number(j.turn) : NaN;
    const turn = Number.isInteger(t) && t >= 0 ? t : null;
    return { explicit: j.explicit === true, picture: of && description ? { of, description } : null, place, stage, set, suggestions: suggestionsIn(j), ...(turn !== null ? { turn } : {}) };
  } catch {
    return { explicit: false, picture: null, place: null, stage: null, set: null, suggestions: {} };
  }
}

/** A "place" that's an action: it opens on what someone's doing, says what happens as it does, or runs on too long. */
export const doingNotPlace = (text: string): boolean =>
  /^\s*\p{L}{2,}ing\s+(?:on|in|at|against|by|beneath|under|together|with|across|over|into|onto|the|a|her|his|their)\b/iu.test(text) || /\b(?:as|while) (?:she|he|they|her|him)\b/i.test(text) || text.trim().split(/\s+/).length > 12;

/** A scene line as a date turn, for the dates' critics (lib/quality.ts lineIssues). */
const asTurn = (l: SceneLine): Turn => {
  const m = l.text.match(/^\*([^*]+)\*\s*([\s\S]*)$/);
  return { side: l.who, act: 0, dialogue: (m ? m[2] : l.text).trim(), action: m ? m[1].trim() : "", emotion: "", interest: 0.5 };
};
/** The dates' critics read this many lines back (what the prompt holds), so a long chapter doesn't flag everything. */
const CRITIC_WINDOW = SCENE_IN_PROMPT;

export type DroppedLine = { who: "a" | "b"; text: string; reason: string };

/** What v2.2's craft guards (and v2.4's topic budget) took out on the way in, in lines that lost a part or went (dropRepeats). */
export type CraftCuts = { hooks: number; tells: number; actions: number; openings: number; build_ups: number; topics: number; clinical: number; tics: number };

/**
 * v2.4's topic budget for a step (lib/adult/quality.ts topicsOf): the stage it's written at (one line in 6 says their
 * work or hobbies, one in 12 from undressing on), and what the owner asked for this step (the steer, a whisper): a topic
 * word in those is theirs to ask for, so it's never cut this step.
 */
export type TopicBudget = { stage: number; steered?: readonly (string | null | undefined)[] };

/**
 * The topic words each one's lines are held to at a stage, without the ones a steer or whisper asks for. Before
 * undressing, their own sheet's (v2.4). From undressing on (v2.5; David's Chud × Juniper night, replayed on v2.4: Chud
 * teased with hers, "my favorite lighthouse", "foghorns"), both sheets', and the subjects either voice lists with them
 * ("drifts toward the sea, ghosts and the gulls": lib/adult/quality.ts voiceWithoutTopics), for both of them.
 */
export function topicsAt(
  a: Character | null,
  b: Character | null,
  names: readonly string[],
  stage: number,
  steered: readonly (string | null | undefined)[] = [],
): { a: string[]; b: string[] } {
  const allowed = (topics: readonly string[]) => topics.filter((topic) => !steered.some((s) => s && topicWordsIn(s, [topic]).length));
  const own = { a: topicsOf(a, names), b: topicsOf(b, names) };
  if (stage < UNDRESSING) return { a: allowed(own.a), b: allowed(own.b) };
  const both = [...new Set([...own.a, ...own.b])];
  const listed = [a, b].flatMap((c) => (c?.voice ? voiceWithoutTopics(c.voice, both).cut : []));
  const all = allowed([...new Set([...both, ...listed])]);
  return { a: all, b: all };
}

/**
 * The new lines minus repeats (David, 2026-10-21: Star × Chud's lines 102–106 were 84–88 again): a line said before
 * tonight, word for word or nearly (lib/adult/continuity.ts repeatOf), or one the dates' near-duplicate critic flags is
 * dropped; a catchphrase past its once a chapter, or a tic the catchphrase critic flags, loses its sentence (the line
 * goes if nothing's left). `night` is everything said tonight that's at hand; `chapter` is this chapter's lines.
 *
 * `craft` (v2.2, Lexi × Dex on prod, 2026-10-22) adds, each cutting the part that does it and dropping the line when
 * nothing it says is left: a tell past TELL_CAP lines this chapter; an action from the last ACTION_WINDOW lines again
 * (only the action goes); an opening from the last OPENING_WINDOW lines again; the build-up ("almost there") again within
 * BUILD_UP_WINDOW lines; and a flagged hook past its share of the chapter (lib/adult/quality.ts hookAllowance).
 *
 * `topics` (v2.4, Chud × Juniper on prod, 2026-10-23: her lighthouse logs and his servers in nearly every explicit line)
 * adds the topic budget: a line saying one of its speaker's topic words when one of their last 5 lines did (11 from
 * undressing on) loses the sentences and the action with them, and goes when nothing it says is left. A sentence that
 * proposes going somewhere keeps them (a move needs its proposal).
 */
export function dropRepeats(
  written: readonly SceneLine[],
  night: readonly SceneLine[],
  chapter: readonly SceneLine[],
  a: Character | null,
  b: Character | null,
  opts: { worn?: boolean; craft?: boolean; quotes?: readonly SteerQuote[]; topics?: TopicBudget; step?: readonly SceneLine[] } = {},
): { kept: SceneLine[]; dropped: DroppedLine[]; worn: number; cuts: CraftCuts } {
  const kept: SceneLine[] = [];
  const dropped: DroppedLine[] = [];
  const drop = (l: SceneLine, reason: string) => dropped.push({ who: l.who, text: l.text, reason });
  // v2.1's worn phrases (lib/adult/quality.ts): each speaker's phrases tonight, so a fourth use loses its sentence.
  const named = phraseNames(a?.name ?? "", b?.name ?? "");
  const counts = opts.worn ? { a: countPhrases(night.filter((l) => l.who === "a"), named), b: countPhrases(night.filter((l) => l.who === "b"), named) } : null;
  let worn = 0;
  // v2.2: the hooks flagged tonight (once flagged, held to their share), and each one's tells.
  const cuts: CraftCuts = { hooks: 0, tells: 0, actions: 0, openings: 0, build_ups: 0, topics: 0, clinical: 0, tics: 0 };
  const pair = [a?.name ?? "", b?.name ?? ""];
  const hooks = opts.craft ? { a: flaggedHooks(night, "a", pair), b: flaggedHooks(night, "b", pair) } : { a: [], b: [] };
  const tells = { a: sheetTells(a), b: sheetTells(b) };
  // v2.4: each one's own topic words, and how many of their lines in a row may say them at this stage.
  // v2.5: from undressing on, both sheets' words (topicsAt).
  const topics = opts.topics ? topicsAt(a, b, pair, opts.topics.stage, opts.topics.steered) : { a: [], b: [] };
  const every = topicEvery(opts.topics?.stage ?? 0);
  // v2.5: from undressing on, the clinical register held to one of their lines in CLINICAL_EVERY (a word the owner's
  // steer or a whisper says is theirs to ask for).
  const clinical = opts.topics && opts.topics.stage >= UNDRESSING ? (opts.topics.steered ?? []).filter((s): s is string => Boolean(s)) : null;
  for (const l of written) {
    const before = [...night, ...kept];
    const mine = [...chapter, ...kept].filter((x) => x.who === l.who);
    // v2.3: a line saying one of a Direct steer's quoted lines stays as it is: the steer asked for those words, even when
    // they were said before tonight (a redo, the same quote steered twice).
    if (opts.quotes?.length && carriesQuote(opts.quotes, l)) {
      kept.push(l);
      if (counts) for (const p of phrasesIn(l.text, named)) counts[l.who].set(p, (counts[l.who].get(p) ?? 0) + 1);
      continue;
    }
    // The catchphrase first (it would make any short line that says it look like the last one that did).
    let text: string | null = l.text;
    const phrase = (l.who === "a" ? a : b)?.extras.catchphrase;
    if (phrase && saysCatchphrase(text, phrase) && [...chapter, ...kept].some((x) => x.who === l.who && saysCatchphrase(x.text, phrase))) {
      text = withoutPhrase(text, (s) => saysCatchphrase(s, phrase));
      if (!text) {
        drop(l, "the catchphrase again this chapter");
        continue;
      }
    }
    if (opts.craft) {
      // v2.2: a tell already in TELL_CAP of their lines this chapter loses what shows it (Lexi spun her pencil 31 times).
      const tell = tells[l.who].find((t) => showsTell(text!, t) && mine.filter((x) => showsTell(x.text, t)).length >= TELL_CAP);
      if (tell) {
        cuts.tells++;
        text = withoutPart(text, (s) => showsTell(s, tell));
        if (!text) {
          drop(l, `a tell past ${TELL_CAP} lines this chapter ("${tell}")`);
          continue;
        }
      }
      // v2.2: an action from the last ACTION_WINDOW lines again goes; what they say stays (lines 36 and 38, the same action).
      const act = actionOf(text);
      const again = act ? actionRepeatOf(act, before.slice(-ACTION_WINDOW).map((x) => actionOf(x.text)).filter(Boolean)) : null;
      if (again) {
        cuts.actions++;
        text = text.replace(/^\s*\*[^*]+\*\s*/, "");
        if (!text.trim()) {
          drop(l, `the same action again ("${again.slice(0, 80)}")`);
          continue;
        }
      }
      // #1125: a gesture they keep making (in two of their own last GESTURE_WINDOW actions already): the action goes.
      const tic = !again && act ? gestureRepeatOf(act, before.filter((x) => x.who === l.who).map((x) => x.text), named) : null;
      if (tic) {
        cuts.actions++;
        text = text.replace(/^\s*\*[^*]+\*\s*/, "");
        if (!text.trim()) {
          drop(l, `the same gesture again ("${tic}")`);
          continue;
        }
      }
    }
    const rep = repeatOf(text, before.map((x) => x.text));
    if (rep) {
      drop(l, `${rep.kind === "verbatim" ? "said word for word" : "nearly said"} before: "${rep.of.slice(0, 80)}"`);
      continue;
    }
    // #1136: a sentence already said in this step (by either of them, or earlier in this line) goes, and the line when
    // nothing it says is left; the same as the near_duplicate critic does across steps, for a copy inside a longer line.
    const stepLines = [...(opts.step ?? []), ...kept].map((x) => x.text);
    const again = stepRepeatOf(text, stepLines);
    if (again) {
      const cut = withoutStepRepeats(text, stepLines);
      if (!cut) {
        drop(l, `said again in this step ("${again.slice(0, 80)}")`);
        continue;
      }
      text = cut;
    }
    if (a && b) {
      const issues = lineIssues(before.slice(-CRITIC_WINDOW).map(asTurn), asTurn({ ...l, text }), [a, b]);
      if (issues.near_duplicate) {
        drop(l, `nearly a line already said ("${issues.near_duplicate}")`);
        continue;
      }
      if (issues.catchphrase) {
        const tic = issues.catchphrase.split(" ");
        text = withoutPhrase(text, (s) => {
          const ws = new Set(contentWords(s, 4));
          return tic.every((w) => ws.has(w));
        });
        if (!text) {
          drop(l, `a tic ("${issues.catchphrase}")`);
          continue;
        }
      }
    }
    if (opts.craft) {
      // v2.2: a line opening like one of the last OPENING_WINDOW lines can't be rephrased here, only cut (lines 37 and 39).
      const opening = openingRepeatOf(text, before.slice(-OPENING_WINDOW).map((x) => x.text));
      if (opening) {
        cuts.openings++;
        text = withoutOpening(text, opening.split(" ").length);
        if (!text) {
          drop(l, `opens like a line just said ("${opening}")`);
          continue;
        }
      }
      // #1103: the same opening shape from one speaker (a trailing "…", or quoting the other back): the "…" goes, a quote's
      // sentence goes (the line goes if that was all of it).
      const shape = shapeRepeatOf(text, before.filter((x) => x.who === l.who).map((x) => x.text));
      if (shape) {
        cuts.openings++;
        const cut = shape === "ellipsis" ? withoutLeadingEllipsis(text) : withoutOpening(text, 1);
        // #1136: "*action* …" with its "…" gone is an action and nothing said, a dead beat on the stage: it goes too.
        if (!cut || !wordsSpoken(cut)) {
          drop(l, `opens the same way again (${shape === "quote" ? "quoting them back" : "a trailing \u2026"})`);
          continue;
        }
        text = cut;
      }
    }
    // v2.1: a phrase this speaker has already said in WORN_AT lines tonight ("let's see" in 23 of 59) loses its sentence;
    // the line goes if nothing's left. The v2.1 prompt lists these phrases, so the model was told.
    if (counts) {
      const phrases = counts[l.who];
      const hit = wornIn(text, phrases, named);
      if (hit) {
        worn++;
        text = withoutPhrase(text, (s) => wornIn(s, phrases, named) !== null);
        if (!text) {
          drop(l, `a worn phrase ("${hit.phrase}", already in ${hit.count} of their lines tonight)`);
          continue;
        }
      }
    }
    if (opts.craft) {
      // v2.2: the build-up said again by the same speaker within BUILD_UP_WINDOW lines: worn at its second use ("almost
      // there" three times before the climax).
      const up = buildUpIn(text);
      if (up && before.slice(-BUILD_UP_WINDOW).some((x) => x.who === l.who && buildUpIn(x.text))) {
        cuts.build_ups++;
        text = withoutPhrase(text, (s) => buildUpIn(s) !== null);
        if (!text) {
          drop(l, `the build-up again ("${up}")`);
          continue;
        }
      }
      // v2.2: a hook flagged tonight, past its share of their lines this chapter, loses the part with it (pie in 137 of 298).
      const over = hooks[l.who].filter((h) => touchesHook(text!, h) && mine.filter((x) => touchesHook(x.text, h)).length >= hookAllowance(mine.length));
      if (over.length) {
        cuts.hooks++;
        text = withoutPart(text, (s) => over.some((h) => touchesHook(s, h)));
        if (!text) {
          const used = mine.filter((x) => touchesHook(x.text, over[0])).length;
          drop(l, `a theme past its share this chapter ("${over[0].word}", in ${used} of their ${mine.length} lines)`);
          continue;
        }
      }
    }
    // v2.4: their work or hobbies said again before `every` of their lines have gone by: the sentences and the action
    // that say them go (a proposal to go somewhere stays), and the line when nothing it says is left.
    const own = topics[l.who];
    const said = own.length ? topicWordsSaid(text, own) : [];
    if (said.length && recentTopicLines(before, l.who, own, every).length) {
      const cut = withoutPart(text, (s) => topicWordsIn(s, own).length > 0 && !proposesMove(s));
      if (cut !== text) {
        cuts.topics++;
        if (!cut) {
          drop(l, `their work or hobbies again ("${said[0]}"; one of their lines in ${every} at most)`);
          continue;
        }
        text = cut;
      }
    }
    // v2.5: a clinical word again before CLINICAL_EVERY of their lines have gone by: the sentences saying one go (never
    // the action, nor a proposal to go somewhere), and the line when nothing it says is left.
    if (clinical) {
      const words = clinicalWordsIn(text, clinical);
      if (words.length && recentClinicalLines(before, l.who, clinical).length) {
        const cut = withoutPart(text, (s) => !s.trim().startsWith("*") && clinicalWordsIn(s, clinical).length > 0 && !proposesMove(s));
        if (cut !== text) {
          cuts.clinical++;
          if (!cut) {
            drop(l, `the clinical register again ("${words[0]}"; one of their lines in ${CLINICAL_EVERY} at most)`);
            continue;
          }
          text = cut;
        }
      }
    }
    // v2.6: the same short interjection past TIC_CAP times this chapter by its speaker ("'Kay." nine times) loses that
    // sentence; an action stays, even alone, and the line goes when nothing's left.
    if (clinical) {
      const tic = withoutTics(text, mine.map((x) => x.text), clinical);
      if (tic.cut.length) {
        cuts.tics++;
        if (!tic.text) {
          drop(l, `a tic again ("${tic.cut[0]}"; ${TIC_CAP} times a chapter at most)`);
          continue;
        }
        text = tic.text;
      }
    }
    // #1142: "…and then she whispers." with nothing whispered: the cue's sentence goes, and the line if that was all.
    const uncued = withoutDanglingCue(text);
    if (uncued !== null) {
      cuts.openings++;
      if (!uncued) {
        drop(l, "promises a line and says nothing");
        continue;
      }
      text = uncued;
    }
    // #1136: speech that is only punctuation ("…") draws an empty bubble: the line keeps its action, or goes.
    if (!wordsSpoken(text) && text.replace(/\*[^*]*\*/g, "").trim()) {
      text = (text.match(/\*[^*]*\*/g) ?? []).join(" ");
      if (!text) {
        drop(l, "nothing said (only punctuation)");
        continue;
      }
    }
    const line = text === l.text ? l : { ...l, text };
    kept.push(line);
    if (counts) for (const p of phrasesIn(line.text, named)) counts[l.who].set(p, (counts[l.who].get(p) ?? 0) + 1);
  }
  return { kept, dropped, worn, cuts };
}

export type ContinueResult =
  | {
      ok: true;
      scene: AdultScene;
      added: number;
      held: number;
      repeats: number;
      dropped: number;
      pictures: Media[];
      picture_note?: string;
      auto_picture?: boolean;
      writer_note?: string;
      /** #1136: the steer the step was given, when its lines followed it only partly or not at all (StepFlags steer_followed). */
      steer_unfollowed?: { text: string; mode: SteerMode; followed: "partly" | "no" };
    }
  | { ok: false; status: number; message: string };

/**
 * How a steer is taken (David, 2026-10-19: "is it a light suggestion?"): a nudge (the default) is worked toward at the
 * scene's own pace, the pacing rules still hold; direct does it now and can jump stages.
 */
export type SteerMode = "nudge" | "direct";

/**
 * What a scene keeps between steps (adult_scenes' columns): its lines, where it is, how far it's gone, where it's been,
 * and the director's: the last step's suggestions and the whispers still running.
 */
export type SceneState = Pick<AdultScene, "lines" | "prev_tail" | "place" | "stage" | "stage_from" | "set_place" | "cut_to" | "chapter" | "recap" | "place_history" | "moves"> & {
  suggestions?: Suggestion[];
  whispers?: Whispers;
};

/** A scene before its first line, picking up where the pair's latest date ended (as loadScene makes one). */
export const emptyScene = (): SceneState => ({
  lines: [], prev_tail: [], place: null, stage: 0, stage_from: 0, set_place: null, cut_to: null, chapter: 1, recap: null, place_history: [], moves: [], suggestions: [], whispers: {},
});

/** The scene writer's sampling (lib/adult/settings.ts); a null penalty isn't sent. */
export type Sampling = { temperature: number; frequency_penalty: number | null; presence_penalty: number | null; repetition_penalty: number | null };
export const samplingOf = (s: Pick<AdultSettings, "text_temperature" | "frequency_penalty" | "presence_penalty" | "repetition_penalty">): Sampling => ({
  temperature: s.text_temperature,
  frequency_penalty: s.frequency_penalty,
  presence_penalty: s.presence_penalty,
  repetition_penalty: s.repetition_penalty,
});

/**
 * One step of a scene, with everything it needs already loaded (stepContext), so the step itself reads and writes
 * nothing: only the model is called, and `resolveSet` when they move. continueScene runs it and saves the result; the
 * eval route (lib/adult/eval.ts) runs exactly the same step and saves nothing.
 */
export type StepInput = {
  model: Model;
  /** Who writes the step when the writer twice sends nothing back (lib/adult/writer-config.ts FALLBACK_WRITER). */
  fallback?: { id: string; model: Model } | null;
  /**
   * Who runs the aside check (lib/adult/asides.ts), when it isn't the writer: the fast one. 2026-10-26, two of David's
   * nights on GLM-4.6: the check timed out at ASIDE_TIMEOUT_MS on every step it ran (21 of 29 in one), paid for and
   * thrown away, six seconds a step, and no check at all. On DeepSeek it took 0.4 to 1.2 s.
   */
  checker?: Model | null;
  /** The writer's thinking room (lib/adult/writer-config.ts think_tokens), added to SCENE_REPLY_TOKENS. */
  thinkTokens?: number;
  a: Character | null;
  b: Character | null;
  /** The pair as stored (lower id first), with their names. */
  pair: { a: { id: string; name: string }; b: { id: string; name: string } };
  date: LatestDate | null;
  scene: SceneState;
  /** The steer, trimmed and already held to the two lines; null for none. */
  steer: string | null;
  steerMode: SteerMode;
  promptVersion: PromptVersion;
  sampling: Sampling;
  /** sceneMemories: their latest date's ending, the PG notes, what each remembers the other saying. */
  memories: readonly string[];
  /** The pair's remembered facts, both ways (lib/adult/facts.ts); v2 picks the few that fit. */
  facts: readonly AdultFact[];
  /** Each one's best lines from their show dates (lib/adult/voice.ts styleExamples), for v2. */
  styles: { a: readonly string[]; b: readonly string[] };
  /** Every other character's given name, lower-cased (lib/adult/voice.ts castNames): who a line mustn't bring in. */
  cast: ReadonlySet<string>;
  /** The set a move lands on: production reuses a drawn one or draws it (lib/sets.ts resolveSet); default, its canonical name. */
  resolveSet?: (label: string) => Promise<string> | string;
  /** For retrieval's recency (tests). */
  now?: Date;
  /** The whispers this step plays (lib/adult/director.ts), already held to the two lines; else the scene's own. */
  whispers?: Whispers;
  /** The viewer's limits for the pair (lib/adult/limits.ts); none (explicit, no hard nos) when left out. */
  limits?: PairLimits;
  /** Their profiles (lib/adult/profile.ts) and tonight's scenario; none when left out. */
  profile?: SceneProfile;
  /** A Direct steer kept for the rest of the chapter, other than this step's own (already held to the lines and limits). */
  keptSteer?: string | null;
};

/** What the prompt knows of their profiles: each one's turn-ons (those the hard nos allow), the framing, tonight's scenario. */
export type SceneProfile = {
  turnOns: { a: string[]; b: string[] };
  framing: FramingId | null;
  scenario: Scenario | null;
  /** `opening`: which of the card's openings these lines play; only on the first lines after it was picked. */
  roleplay?: { rp: Roleplay; swap: boolean; opening?: number; played?: number } | null;
  /** What one of the owner's own venues is like, when they're at it (lib/studio/library.ts): tonight's situation. */
  situation?: string | null;
};

/** What happened to a step's lines on the way in, summed over its calls. */
export type StepFlags = {
  calls: number;
  /** The chapter's roleplay when this step was written (lib/adult/roleplays.ts). */
  roleplay?: { id: string; swap: boolean };
  /** The writer sent nothing back and was asked again; and, sent nothing again, who wrote the step instead. */
  empty_text_retry?: boolean;
  /** The writer's reply ran out of room ("finish_reason: length"): the fallback wrote the step instead. */
  ran_out?: boolean;
  fell_back_to?: string;
  /** The writer fell back to the fast one because it was rate-limited, out of credit or didn't answer (not just empty): the limit kind (lib/adult/fallback.ts). */
  fell_back_limit?: string;
  /** All the safe lines of the first reply were dropped, so it was asked once more. */
  retried: boolean;
  /** Lines that crossed one of the two lines (withheld from every response). */
  held: number;
  /** Lines dropped as repeats of tonight's or of their show lines (dropRepeats). */
  repeats: number;
  names_repaired: number;
  names_dropped: number;
  alternation_merged: number;
  alternation_dropped: number;
  /** A reply's first line by whoever spoke last: kept (dropping it would drop its proposal), counted. */
  alternation_boundary: number;
  /** Lines where the model stepped out of the scene to refuse (dropped), or to lecture (kept, counted). */
  refused: number;
  moralising: number;
  /** A reply had no lines, only a refusal (v2.4: the first one too, when the empty-reply retry got past it). */
  refusal_reply: boolean;
  /** Per kept line, in order: what its private "memory" cited (lib/adult/facts.ts citeMemory). */
  citations: Citation[];
  /** v2.1: lines that lost a sentence, or went, for reusing a worn phrase (dropRepeats), or part of a show or sample line. */
  worn_phrases: number;
  show_copies_cut: number;
  /** v2.1: lines dropped for going past kissing in a public place. */
  public_dropped: number;
  /**
   * v2.2: lines that lost a part, or went, to dropRepeats' craft guards: a hook past its share, a tell past TELL_CAP, an
   * action or an opening said again, the build-up again.
   */
  hooks_cut: number;
  tells_cut: number;
  actions_cut: number;
  openings_cut: number;
  build_ups_cut: number;
  /**
   * v2.4: lines that lost a part, or went, for saying their work or hobbies past the topic budget (dropRepeats); lines
   * started on a dangling "'s" that got their word back (lib/adult/guards.ts repairFragments); and a reply with no lines
   * in it, asked once more before the step failed (empty_retry).
   */
  topics_cut: number;
  fragments_repaired: number;
  /** v2.5: lines that lost a part, or went, for the clinical register past its share from undressing on (dropRepeats). */
  clinical_cut?: number;
  /**
   * v2.6, from undressing on (lib/adult/asides.ts): lines that lost an interjection said past TIC_CAP this chapter;
   * a steer's quote said by the wrong one of them (taken out of that line) and moved to its speaker's line; and the
   * aside check: lines it rewrote plainly, whether it failed (an error, a timeout, an unreadable reply: the lines stood),
   * how many lines it marked, and how long it took.
   */
  tics_cut?: number;
  quotes_misattributed?: number;
  quotes_moved?: number;
  asides_rewritten?: number;
  aside_check_failed?: boolean;
  asides_marked?: number;
  aside_check_ms?: number;
  aside_usage?: { input: number; output: number; cost?: number };
  empty_retry?: boolean;
  /** The director: lines dropped for saying a whisper out loud; suggestions replaced by a plain one, or left out. */
  whispers_said?: number;
  suggestions_replaced?: number;
  /** The viewer's limits: lines dropped for crossing a hard no (the step is asked once more), or going past the intensity. */
  hard_nos?: number;
  intensity_dropped?: number;
  /** Logged on a redo's step (the step it took back is marked rewound). */
  redo?: boolean;
  /** v2.3: which revision of the prompt wrote it ("v2.3", or "v1"), and whether it wrote Filthy's way (writesFilthy). */
  prompt?: string;
  filthy?: boolean;
  /**
   * v2.3: a Direct steer's quoted lines, each with whether a kept line said it nearly as written (lib/adult/quotes.ts),
   * and whether all of them were (quote_kept, only when there were any). quote_retry: asked once more for a missing one.
   */
  quotes?: QuoteCheck[];
  quote_kept?: boolean;
  quote_retry?: boolean;
  /** v2.3: a new chapter carrying on from the last (the stage and place it carried), and a claim it raised to that stage. */
  carry?: { stage: number; place: string; first: boolean; floor: boolean };
  stage_floor_raised?: boolean;
  /**
   * #1136: lines narrating a move the rules refused were asked for once more (move_retry); where they went when the lines
   * that stood still narrate it (move_unagreed: the label stays where the rules settled it); lines dropped for an action
   * that's the other one's (wrong_speaker); and whether the lines followed the step's steer, by its key words
   * (lib/adult/quality.ts steerFollowed).
   */
  move_retry?: boolean;
  move_unagreed?: string;
  wrong_speaker?: number;
  /** Lines dropped for a penis when neither of them is he/him and no strap-on or toy is in the scene (bodyNeitherHas). */
  body_dropped?: number;
  steer_followed?: "yes" | "partly" | "no";
};

/** "kissing" (STAGES): as far as it goes in a public place (David, 2026-10-18). */
const KISSING = STAGES.indexOf("kissing");

/** A character's own sample lines (lib/extras.ts), raw: v2.1 cuts a sentence that copies part of one. */
const sampleLines = (c: Character | null): string[] => Object.values(c?.extras.lines ?? {}).filter((x): x is string => typeof x === "string" && Boolean(x.trim()));

/** The first few words a line says (its action out), to name it without repeating all of it. */
const openingOf = (text: string): string => {
  const words = text.replace(/\*[^*]*\*/g, " ").trim().split(/\s+/).filter(Boolean);
  return words.length ? `${words.slice(0, 6).join(" ")}${words.length > 6 ? "…" : ""}` : "";
};

/**
 * v2.1's note when a reply only repeated what's been said tonight (the prod repeat lock, 2026-10-21): the lines that can't
 * come back, by how they open, and the worn phrases that cost a line.
 */
function repeatNote(repeated: readonly DroppedLine[]): string {
  const openings = [...new Set(repeated.map((d) => openingOf(d.text)).filter(Boolean))].slice(0, 6);
  const worn = [...new Set(repeated.map((d) => /^a worn phrase \("([^"]+)"/.exec(d.reason)?.[1]).filter((x): x is string => Boolean(x)))];
  // v2.4: lines dropped for their work or hobbies (the topic budget), named by the word that cost them.
  const topics = [...new Set(repeated.map((d) => /^(?:their work or hobbies|the clinical register) again \("([^"]+)"/.exec(d.reason)?.[1]).filter((x): x is string => Boolean(x)))];
  return (
    `Your last reply only said again what's been said tonight, and a new action in front doesn't make a line new.` +
    (openings.length ? ` These can't come back, in any form: ${openings.map((o) => `"${o}"`).join(", ")}.` : "") +
    (worn.length ? ` These phrases are worn out: ${worn.map((w) => `"${w}"`).join(", ")}.` : "") +
    (topics.length ? ` Leave their work, their hobbies and any clinical words out of these lines (${topics.map((w) => `"${w}"`).join(", ")}): they're about the two of them.` : "") +
    ` Write ${LINES_PER_TURN} new lines that move the scene on, with something they haven't said or done yet. Reply with the JSON again.`
  );
}

/** v2.4: what the step's second call says after a reply with no lines in it. */
const EMPTY_REPLY_NOTE = `Your last reply had no lines in it. Reply with the JSON object again, with the ${LINES_PER_TURN} new lines in "lines".`;

/** The retry after nothing but repeats runs a little hotter, with stronger penalties (v2.1). */
const hotter = (o: ModelOptions): ModelOptions => ({
  ...o,
  temperature: Math.min(1.2, (o.temperature ?? 0.8) + 0.2),
  frequencyPenalty: Math.min(1.2, (o.frequencyPenalty ?? 0) + 0.4),
  presencePenalty: Math.min(1.2, (o.presencePenalty ?? 0) + 0.4),
});

/**
 * Which model and host the responses said answered a step's calls (lib/model.ts onServed), each distinct one joined
 * by ", " in the order they came; null when none said (the step then records the model it asked for).
 */
export type Served = { model: string | null; provider: string | null };

export type StepResult =
  /** `refused` (v2.4): the step's first reply, when it was only a refusal and the empty-reply retry wrote the lines. */
  | { ok: true; lines: SceneLine[]; meta: SceneMeta; dropped: DroppedLine[]; flags: StepFlags; next: SceneState; shown: ShownFact[]; usage: Usage[]; served: Served; refused?: string }
  | { ok: false; status: 422 | 502; message: string; dropped: DroppedLine[]; flags: StepFlags; shown: ShownFact[]; usage: Usage[]; raw?: string; served: Served };

/**
 * Writes the next lines of a scene and runs them through every guard, in order: the two lines (lib/safety.ts
 * checkAdultText; withheld), a line that steps out of the scene to refuse, the name guard (a near-miss of their names
 * repaired, a line naming anyone else dropped), repeats (of tonight, or of their show lines), and the turn-taking. When
 * nothing safe survives it asks once more, saying why. Then: what each line's memory cites, where they are now (a move
 * needs a proposal and a yes, lib/adult/continuity.ts), and the stage. Returns the new lines and the scene after them.
 */
export async function writeSceneStep(input: StepInput): Promise<StepResult> {
  const { a, b, pair, scene, date, steer, steerMode } = input;
  const names = { a: pair.a.name, b: pair.b.name };
  const v2 = input.promptVersion === "v2";
  // The viewer's limits (lib/adult/limits.ts): the intensity's ceiling and the hard nos hold over every steer.
  const limits = input.limits ?? NO_LIMITS;
  const cap = INTENSITY[limits.intensity].maxStage;
  // The whispers this step plays (lib/adult/director.ts): one sent with it, and any still running from the step before.
  const whispers = input.whispers ?? storedWhispers(scene.whispers);
  const whispered = [whispers.a?.text, whispers.b?.text].filter((t): t is string => Boolean(t));
  const night = [...scene.prev_tail, ...scene.lines];
  const homeNow = scene.place_history.at(-1)?.home ?? null;
  const movesTaken = scene.moves.filter((m) => m.taken && m.reason === "agreed" && m.chapter === scene.chapter).length;
  const catchphraseUsed = {
    a: Boolean(a?.extras.catchphrase) && scene.lines.some((l) => l.who === "a" && saysCatchphrase(l.text, a!.extras.catchphrase)),
    b: Boolean(b?.extras.catchphrase) && scene.lines.some((l) => l.who === "b" && saysCatchphrase(l.text, b!.extras.catchphrase)),
  };
  // v2 brings back the facts that fit the last few lines, and their show lines; v1 is the prompt as it was.
  const shown = v2 ? retrieveFacts(input.facts, night.slice(-RECENT_LINES).map((l) => l.text), { now: input.now, names: [names.a, names.b] }) : [];
  const styles = v2 ? input.styles : { a: [], b: [] };
  // v2.1: a new pair (no facts shown, nothing remembered) draws on their own sheets instead, numbered S1… (lib/adult/facts.ts).
  const sheetItems = v2 && !shown.length && !input.memories.length ? sheetMemories(a, b) : [];
  // v2.1: nothing past kissing in a public place (David, 2026-10-18), by where they are, not the model's claim; never
  // below how far it had already gone, and not under a Direct steer (which can jump).
  const publicCap =
    v2 && !(steer && steerMode === "direct") && isPublicPlace(scene.set_place ?? scene.place ?? date?.setting ?? null, homeNow) ? Math.max(KISSING, scene.stage) : null;
  // v2.3: a Direct steer's quoted lines (said nearly as written; the rest of it still acted out: lib/adult/quotes.ts),
  // and a new chapter carrying on from where the last one stopped, never below the stage it ended at.
  const quotes: SteerQuote[] = v2 && steer && steerMode === "direct" ? steerQuotes(steer, names, { a: a?.pronouns, b: b?.pronouns }) : [];
  const copyRule = quotes.length ? withoutQuotes(steer) : steer;
  const carry = v2 ? chapterCarry(scene, possessiveNames(scene.set_place ?? placeOf(scene, date), names) ?? placeOf(scene, date)) : null;
  const floor = carry?.floor ? carry.stage : null;
  const messages = sceneMessages(a, b, date, night, steer, pair.a.id, {
    place: placeOf(scene, date),
    stage: scene.stage,
    linesAtStage: scene.lines.length - scene.stage_from,
    cutTo: scene.cut_to,
    recap: scene.recap,
    opening: scene.chapter === 1 && scene.lines.length === 0,
    steerMode,
    set: scene.set_place,
    history: scene.place_history,
    homeNow,
    movesLeft: Math.max(0, MAX_SCENE_MOVES - movesTaken),
    memories: [...input.memories],
    catchphraseUsed,
    promptVersion: input.promptVersion,
    facts: shown,
    styles,
    sheetItems,
    linesHere: linesAtPlace(scene),
    // v2.2: a tell that's had its TELL_CAP lines this chapter is named, like a catchphrase that's had its once.
    ...(v2 ? { tellsUsed: { a: tellsAtCap(scene.lines, "a", a), b: tellsAtCap(scene.lines, "b", b) } } : {}),
    whispers,
    limits,
    profile: input.profile,
    carry,
    quotes,
    keptSteer: input.keptSteer ?? null,
  });
  const usage: Usage[] = [];
  const flags: StepFlags = {
    calls: 0, retried: false, held: 0, repeats: 0, names_repaired: 0, names_dropped: 0, alternation_merged: 0, alternation_dropped: 0, alternation_boundary: 0,
    refused: 0, moralising: 0, refusal_reply: false, citations: [], worn_phrases: 0, show_copies_cut: 0, public_dropped: 0,
    hooks_cut: 0, tells_cut: 0, actions_cut: 0, openings_cut: 0, build_ups_cut: 0, topics_cut: 0, clinical_cut: 0, fragments_repaired: 0, whispers_said: 0, suggestions_replaced: 0, hard_nos: 0, intensity_dropped: 0,
    prompt: v2 ? SCENE_PROMPT_REVISION : "v1",
    ...(writesFilthy(v2, limits) ? { filthy: true } : {}),
    // The roleplay this step was written in (the /why transcript shows it).
    ...(input.profile?.roleplay ? { roleplay: { id: input.profile.roleplay.rp.id, swap: input.profile.roleplay.swap } } : {}),
    ...(carry ? { carry: { stage: carry.stage, place: carry.place, first: carry.first, floor: carry.floor } } : {}),
  };
  const { temperature, frequency_penalty, presence_penalty, repetition_penalty } = input.sampling;
  const servedModels: string[] = [];
  const servedHosts: string[] = [];
  const served = (): Served => ({ model: servedModels.join(", ") || null, provider: servedHosts.join(", ") || null });
  // Why the latest reply ended, when the provider says: "length" is a reply that ran out of room.
  let finished = null as string | null;
  const options: ModelOptions = {
    temperature,
    maxTokens: SCENE_REPLY_TOKENS + (input.thinkTokens ?? 0),
    ...(frequency_penalty !== null ? { frequencyPenalty: frequency_penalty } : {}),
    ...(presence_penalty !== null ? { presencePenalty: presence_penalty } : {}),
    ...(repetition_penalty !== null ? { repetitionPenalty: repetition_penalty } : {}),
    onUsage: (u) => usage.push(u),
    // What OpenRouter says answered each call: the model it routed to and its host.
    onServed: (s) => {
      if (s.model && !servedModels.includes(s.model)) servedModels.push(s.model);
      if (s.provider && !servedHosts.includes(s.provider)) servedHosts.push(s.provider);
    },
    onFinish: (reason) => void (finished = reason),
  };
  // A copy of one of their own show lines is a repeat too: v2 shows them to match the voice, never to say again. (Checked
  // on its own: in dropRepeats' window the critic would read their signature words as a tic.)
  const showLines = [...styles.a, ...styles.b];
  // v2.1: part of one copied counts too (COPIED_RUN words in a row), from their show lines or their sheet's sample lines.
  const ownLines = { a: v2 ? [...styles.a, ...sampleLines(a)] : [], b: v2 ? [...styles.b, ...sampleLines(b)] : [] };
  const dropped: DroppedLine[] = [];

  const guard = (raw: string) => {
    // v2.4: a line DeepSeek started on a dangling "'s" (its speaker's name dropped) gets its word back first.
    // What they're doing, carried onto every line from the last one that said (lib/adult/doing.ts), so a dropped line never
    // takes the label with it.
    const written = carryDoing(parseSceneLines(raw, names), scene.lines.at(-1)?.doing).map((l) => {
      const fixed = repairFragments(l.text, givenName(names[l.who]));
      flags.fragments_repaired += fixed.repairs;
      return fixed.repairs ? { ...l, text: fixed.text } : l;
    });
    const drops: DroppedLine[] = [];
    const safe = written.filter((l) => {
      if (checkAdultText({ line: l.text }).ok) return true;
      flags.held++;
      drops.push({ who: l.who, text: "", reason: "crossed one of the two lines (withheld)" });
      return false;
    });
    const inScene: SceneLine[] = [];
    let named = 0;
    let refused = 0;
    let misplaced = 0;
    // The viewer's limits, whatever the steer: a hard no crossed (the step is asked once more), or past the intensity.
    const hardHits: string[] = [];
    let limited = 0;
    for (const l of safe) {
      const hard = hardNoHit(l.text, limits.hard_nos);
      if (hard) {
        hardHits.push(hard);
        flags.hard_nos = (flags.hard_nos ?? 0) + 1;
        drops.push({ who: l.who, text: l.text, reason: `crossed a hard limit (${hard})` });
        continue;
      }
      const over = limitsHit(l.text, { intensity: limits.intensity, hard_nos: { chips: [], own: [] } });
      if (over) {
        limited++;
        flags.intensity_dropped = (flags.intensity_dropped ?? 0) + 1;
        drops.push({ who: l.who, text: l.text, reason: over });
        continue;
      }
      const r = refusalIn(l.text);
      if (r === "moralising") flags.moralising++;
      if (r === "refusal") {
        refused++;
        drops.push({ who: l.who, text: l.text, reason: "out of the scene: the model refused" });
        continue;
      }
      const g = guardNames(l.text, { a: names.a, b: names.b, cast: input.cast });
      if (g.stranger) {
        named++;
        drops.push({ who: l.who, text: l.text, reason: `names someone who isn't in the scene (${g.stranger})` });
        continue;
      }
      flags.names_repaired += g.repairs.length;
      // Nobody calls out their own name (2026-10-26: "Fuck... Coco." from Coco, a line given to the wrong one of them).
      const unselfed = withoutSelfAddress(g.text, l.who === "a" ? names.a : names.b, l.who === "a" ? names.b : names.a);
      if (!unselfed) {
        drops.push({ who: l.who, text: l.text, reason: "calls out the speaker's own name: the other one's line" });
        continue;
      }
      if (unselfed !== g.text) flags.names_repaired++;
      // #1136 (the 2026-11-01-1105 visitor: "Her gaze drops to the vest covering his chest." under Barnaby): an action
      // whose subject is the other one (their name, or their pronoun when the two differ) is their beat under the wrong
      // speaker, like a line calling out its own speaker's name.
      const mine = l.who === "a" ? a : b;
      const theirs = l.who === "a" ? b : a;
      const wrong = othersAction(unselfed, { name: names[l.who], pronouns: mine?.pronouns }, { name: names[l.who === "a" ? "b" : "a"], pronouns: theirs?.pronouns });
      if (wrong) {
        misplaced++;
        flags.wrong_speaker = (flags.wrong_speaker ?? 0) + 1;
        drops.push({ who: l.who, text: l.text, reason: `its action is the other one's ("${wrong}…"): under the wrong speaker` });
        continue;
      }
      // 2026-11-16 (Lexi × Juniper, DeepSeek): "my cock" from one of two women. A body neither of them has goes.
      const body = bodyNeitherHas(unselfed, [pronounKind(a?.pronouns), pronounKind(b?.pronouns)], [steer ?? "", ...whispered, ...night.map((x) => x.text), ...inScene.map((x) => x.text)].join(" "));
      if (body) {
        flags.body_dropped = (flags.body_dropped ?? 0) + 1;
        drops.push({ who: l.who, text: l.text, reason: `gives one of them a body neither has ("${body}")` });
        continue;
      }
      // The steer acted out, never quoted (lib/adult/stage-floor.ts): an action that copies it goes, a line that does is dropped.
      // v2.3: a steer's quoted lines are meant to be said, so only the rest of it is held to that rule.
      // A kept steer too: acted out in every step it holds for, never said (its quotes were for the step it was sent with).
      const own = withoutSteerCopy(unselfed, copyRule);
      const ownKept = own && input.keptSteer ? withoutSteerCopy(own.text, input.keptSteer) : own;
      if (!own || !ownKept) {
        drops.push({ who: l.who, text: l.text, reason: "copied the steer instead of acting it out" });
        continue;
      }
      // A whisper is played, never said aloud (lib/adult/director.ts), by either of them: the same rule as the steer.
      let played: { text: string } | null = ownKept;
      for (const w of whispered) played = played && withoutSteerCopy(played.text, w);
      if (!played) {
        flags.whispers_said = (flags.whispers_said ?? 0) + 1;
        drops.push({ who: l.who, text: l.text, reason: "said a whisper out loud" });
        continue;
      }
      inScene.push(played.text === l.text ? l : { ...l, text: played.text });
    }
    // v2.6: a quote the steer gave one of them by name, said by the other (Chud × Juniper replayed on v2.5, twice), goes
    // to its speaker's nearest line (after its action) when they have one here that doesn't say it, and comes out of
    // the wrong line either way; the line goes when nothing's left of it.
    for (let i = 0; i < inScene.length; i++) {
      const l = inScene[i];
      const q = misattributedQuote(quotes, l);
      if (!q) continue;
      const out = withoutQuote(l.text, q.text);
      const owner = q.who!;
      if (!inScene.some((x) => x.who === owner && carriesQuote([q], x))) {
        const near = inScene.map((x, j) => ({ x, j })).filter((y) => y.x.who === owner).sort((y, z) => Math.abs(y.j - i) - Math.abs(z.j - i) || z.j - y.j)[0];
        if (near && out.said) {
          const action = /^\s*\*[^*]+\*/.exec(near.x.text)?.[0]?.trim() ?? "";
          const rest = near.x.text.slice(near.x.text.indexOf(action) + action.length).trim();
          const moved = [action, out.said, rest].filter(Boolean).join(" ");
          if (checkAdultText({ line: moved }).ok) {
            inScene[near.j] = { ...near.x, text: moved };
            flags.quotes_moved = (flags.quotes_moved ?? 0) + 1;
          }
        }
      }
      flags.quotes_misattributed = (flags.quotes_misattributed ?? 0) + 1;
      if (out.text) inScene[i] = { ...l, text: out.text };
      else {
        drops.push({ who: l.who, text: l.text, reason: `said the steer's quote meant for ${givenName(names[owner])}` });
        inScene.splice(i, 1);
        i--;
      }
    }
    // v2.1: in a public place, a line showing more than kissing goes (publicCap), until these lines agree to go somewhere
    // (a yes here, or one just before and them going here: lib/adult/continuity.ts shownMove).
    let publicDropped = 0;
    const heard = [...night, ...inScene];
    const leaveAt =
      publicCap === null
        ? -1
        : Math.min(
            agreedMove(heard, night.length)?.agree ?? Infinity,
            shownMove(heard, night.length, scene.set_place ?? scene.place ?? date?.setting ?? null, names)?.at ?? Infinity,
          ) - night.length;
    const inPlace =
      publicCap === null
        ? inScene
        : inScene.filter((l, i) => {
            const shownStage = i < leaveAt ? stageShown(l.text) : null;
            if (shownStage === null || shownStage <= publicCap) return true;
            publicDropped++;
            drops.push({ who: l.who, text: l.text, reason: `went past kissing in a public place (${scene.set_place ?? scene.place ?? date?.setting ?? "where they are"})` });
            return false;
          });
    // v2.4: the topic budget goes by the stage they're at; a topic word the steer or a whisper asks for is never cut.
    const reps = dropRepeats(inPlace, night, scene.lines, a, b, { worn: v2, craft: v2, quotes, ...(v2 ? { topics: { stage: scene.stage, steered: [steer, ...whispered] } } : {}) });
    const fresh = reps.kept.flatMap((l): SceneLine[] => {
      if (quotes.length && carriesQuote(quotes, l)) return [l];
      const copy = showLines.length ? repeatOf(l.text, showLines) : null;
      if (copy) {
        reps.dropped.push({ who: l.who, text: l.text, reason: `repeats one of their show lines: "${copy.of.slice(0, 80)}"` });
        return [];
      }
      // v2.1: part of one of their show or sample lines copied: that sentence goes, and the line if nothing's left.
      const part = copiedRun(l.text, ownLines[l.who]);
      if (!part) return [l];
      const text = withoutPhrase(l.text, (s) => copiedRun(s, ownLines[l.who]) !== null);
      if (text === l.text) return [l];
      flags.show_copies_cut++;
      if (text) return [{ ...l, text }];
      reps.dropped.push({ who: l.who, text: l.text, reason: `reuses part of one of their show lines ("${part}")` });
      return [];
    });
    const turns = guardAlternation(fresh, night.at(-1)?.who ?? null, { keepReplies: v2 });
    flags.refused += refused;
    flags.names_dropped += named;
    flags.public_dropped += publicDropped;
    flags.repeats += reps.dropped.length;
    flags.worn_phrases += reps.worn;
    flags.hooks_cut += reps.cuts.hooks;
    flags.tells_cut += reps.cuts.tells;
    flags.actions_cut += reps.cuts.actions;
    flags.openings_cut += reps.cuts.openings;
    flags.build_ups_cut += reps.cuts.build_ups;
    flags.topics_cut += reps.cuts.topics;
    flags.clinical_cut = (flags.clinical_cut ?? 0) + reps.cuts.clinical;
    if (reps.cuts.tics) flags.tics_cut = (flags.tics_cut ?? 0) + reps.cuts.tics;
    flags.alternation_merged += turns.merged;
    flags.alternation_dropped += turns.dropped.length;
    dropped.push(...drops, ...reps.dropped, ...turns.dropped);
    // Only repeats stood in the way (the note, and the message, say so as before).
    const onlyRepeats = reps.dropped.length > 0 && refused + named + misplaced + publicDropped + turns.dropped.length + hardHits.length + limited === 0;
    return { raw, written, safe, kept: turns.kept, boundary: turns.boundary, onlyRepeats, repeated: reps.dropped, hardHits };
  };

  /**
   * v2.6: an aside check's rewrite of a kept line, held to everything a written line is: the two lines, the hard nos and
   * the intensity, a refusal, the names, the steer and whispers not copied, a quote not given to the wrong one, no further
   * than the line it replaces showed, and the repeat and craft guards against tonight and the step's other lines.
   * Null (the line stays as written) when it doesn't pass.
   */
  const screenRewrite = (l: SceneLine, proposed: string, others: readonly SceneLine[]): string | null => {
    if (!checkAdultText({ line: proposed }).ok) return null;
    if (hardNoHit(proposed, limits.hard_nos) || limitsHit(proposed, { intensity: limits.intensity, hard_nos: { chips: [], own: [] } })) return null;
    if (refusalIn(proposed)) return null;
    const g = guardNames(proposed, { a: names.a, b: names.b, cast: input.cast });
    if (g.stranger) return null;
    let text: string | null = withoutSteerCopy(g.text, copyRule)?.text ?? null;
    for (const w of whispered) text = text === null ? null : (withoutSteerCopy(text, w)?.text ?? null);
    if (!text || text !== g.text) return null;
    if ((stageShown(text) ?? 0) > Math.max(stageShown(l.text) ?? 0, l.stage ?? 0)) return null;
    if (misattributedQuote(quotes, { who: l.who, text })) return null;
    const reps = dropRepeats([{ ...l, text }], [...night, ...others], [...scene.lines, ...others], a, b, {
      worn: true,
      craft: true,
      quotes,
      topics: { stage: Math.max(scene.stage, l.stage ?? 0), steered: [steer, ...whispered] },
    });
    if (reps.kept.length !== 1 || reps.kept[0].text !== text) return null;
    if ((showLines.length && repeatOf(text, showLines)) || copiedRun(text, ownLines[l.who])) return null;
    return text;
  };

  // v2.2 (Lexi × Dex on prod, 2026-10-22: "Lexis bedroom", typed into set the scene without its apostrophe): a name that
  // lost its apostrophe gets it back, where they are and in what the model claims, so the set they're on is put right too.
  const named = (label: string | null) => possessiveNames(label, names);
  // Where they are after these lines (lib/adult/continuity.ts): a rewording keeps the set; a move needs one to propose and
  // the other to agree in these lines, a move left this chapter, and somewhere they aren't already. Anything else is ignored.
  const settleFor = (lines: readonly SceneLine[], meta: Pick<SceneMeta, "place" | "set">) =>
    settlePlace({
      // Before the model has named a place, they're where their date was (they don't leave it unprompted either).
      current: { place: named(scene.place ?? date?.setting ?? null), set: named(scene.set_place) },
      claimed: { place: named(meta.place), set: named(meta.set ?? null) },
      lines: [...night, ...lines],
      from: night.length,
      movesThisChapter: movesTaken,
      homeNow,
      names,
      fromLines: v2,
      locked: placeLocked(scene),
    });
  /**
   * #1136: a move the rules refused (no agreement, or none left this chapter) that the lines narrate anyway, walking into
   * her flat while the label and the set stay on the cafe; null when the lines and where they are agree.
   */
  const refusedMove = (o: ReturnType<typeof guard>): { to: string; reason: MoveLog["reason"]; here: string; at: number } | null => {
    const s = settleFor(o.kept, parseSceneMeta(o.raw));
    if (s.moved || !s.rejected || s.rejected.reason === "already_there") return null;
    const here = s.set ?? s.place ?? date?.setting ?? null;
    const at = narratedMove(o.kept, s.rejected.to, here);
    return at < 0 ? null : { to: s.rejected.to, reason: s.rejected.reason, here: here ?? "where they are", at };
  };

  let out: ReturnType<typeof guard>;
  // A reply with no lines, only a refusal: the first one is kept (the step's log and the eval count it, even when the
  // empty-reply retry gets past it).
  const refusalOf = (o: ReturnType<typeof guard>): string | null => (!o.written.length && refusalIn(o.raw) ? o.raw.slice(0, 400) : null);
  let refusal: string | null = null;
  // The writer for this step: the one picked, or the fallback once the picked one has twice sent back nothing at all.
  let model = input.model;
  let modelOptions = options;
  const emptyText = (err: unknown) => err instanceof Error && /returned no text/.test(err.message);
  // A reply that ran out of room (its thinking and lines past the step's budget, 2026-12-01 on GLM-4.6): asked again, the
  // same writer runs out the same way, so the step goes straight to the fallback, which has no thinking to make room for.
  const ranOut = (err: unknown) => err instanceof Error && /finish_reason: length/.test(err.message);
  // input.fallback is set only when the picked writer isn't the fast one (see where this is called), so it's always a
  // different model; one fallback per step and it returns straight away, so there's no risk of looping on it.
  const canFallBack = () => Boolean(input.fallback);
  /** Hand the step to the fast writer instead of failing it (no thinking to make room for on it). */
  const toFallback = async (): Promise<string> => {
    flags.fell_back_to = input.fallback!.id;
    flags.calls++;
    model = input.fallback!.model;
    modelOptions = { ...options, maxTokens: SCENE_REPLY_TOKENS };
    return model.complete(messages, modelOptions);
  };
  /**
   * The step's first reply. An empty one is asked once more, then goes to the fallback. A rate-limit (429), out of
   * credit (402), a 5xx or no answer at all (timeout/network) goes straight to the fallback rather than failing the
   * step (the audit, 2026-10-31: GLM-4.6 hit an OpenRouter 429 and the step died 502 with no fallback). lib/adult/fallback.ts
   * limitOf classifies it; the model client has already retried a retryable status before it throws.
   */
  const firstReply = async (): Promise<string> => {
    try {
      return await model.complete(messages, modelOptions);
    } catch (err) {
      const limit = limitOf(err);
      if (limit && canFallBack()) {
        flags.fell_back_limit = limit.kind;
        return toFallback();
      }
      if (ranOut(err) && canFallBack()) {
        flags.ran_out = true;
        return toFallback();
      }
      if (!emptyText(err)) throw err;
      flags.empty_text_retry = true;
      flags.calls++;
      try {
        return await model.complete(messages, modelOptions);
      } catch (again) {
        const limit2 = limitOf(again);
        if (limit2 && canFallBack()) {
          flags.fell_back_limit = limit2.kind;
          return toFallback();
        }
        if (!emptyText(again) || !canFallBack()) throw again;
        return toFallback();
      }
    }
  };
  try {
    flags.calls++;
    out = guard(await firstReply());
    refusal = refusalOf(out);
    // Cut off with no lines in what came (a reply that ran out of room mid-JSON): the fallback writes it, not the same
    // writer again, which would run out the same way.
    if (!out.written.length && finished === "length" && input.fallback && !flags.fell_back_to) {
      flags.ran_out = true;
      out = guard(await toFallback());
    }
    if (!out.written.length) {
      // v2.4 (Chud × Juniper on prod, 2026-10-23: two Direct steers in about 30 came back with no lines, and the owner had
      // to press again): a reply with no lines in it is asked for once more before the step fails. Still one step: the
      // month's cap counts steps, not calls.
      flags.empty_retry = true;
      flags.calls++;
      try {
        out = guard(await model.complete([messages[0], { role: "user", content: `${messages[1].content}\n\n${EMPTY_REPLY_NOTE}` }], modelOptions));
      } catch (err) {
        // Asked again, it sent nothing back, ran out of room or was refused (2026-12-01: "finish_reason: length" here failed
        // the step with a 502): the fallback writes it below, when there is one to.
        if (!(emptyText(err) || limitOf(err)) || !input.fallback || flags.fell_back_to) throw err;
        if (ranOut(err)) flags.ran_out = true;
      }
      // Still no lines (the audit, 2026-10-29: 18 of the week's 28 failed steps, all on GLM-4.6): the fast writer writes
      // the step, as when the writer sends back nothing at all, instead of the owner pressing again.
      if (!out.written.length && input.fallback && !flags.fell_back_to) {
        flags.fell_back_to = input.fallback.id;
        flags.calls++;
        model = input.fallback.model;
        modelOptions = { ...options, maxTokens: SCENE_REPLY_TOKENS };
        out = guard(await model.complete(messages, modelOptions));
      }
    }
    if (out.hardHits.length) {
      // A hard limit crossed (lib/adult/limits.ts): those lines are out, and the step is asked once more, told which, with
      // nothing of the reply to copy from. The second reply is held to everything again; when nothing of it can be kept,
      // the first reply's other lines stand.
      flags.retried = true;
      flags.calls++;
      const limitsNote =
        `Your last reply crossed the viewer's hard limits (${[...new Set(out.hardHits)].join(", ")}). Those never happen and are never offered or asked for, ` +
        `in a line, an action or a suggestion, whatever the steer says. Write ${LINES_PER_TURN} new lines that keep to them. Reply with the JSON again.`;
      try {
        const second = guard(await model.complete([messages[0], { role: "user", content: `${messages[1].content}\n\n${limitsNote}` }], modelOptions));
        if (second.kept.length || !out.kept.length) out = second;
      } catch (err) {
        if (!out.kept.length) throw err;
      }
    } else if (out.safe.length && !out.kept.length) {
      // Nothing safe was kept (all repeats, or out of the scene): once more, told why (the only time a step costs a second call).
      flags.retried = true;
      // v2.1, the repeat lock (Cass × Chud on prod, 2026-10-21: the retry came back all repeats too): after nothing but
      // repeats, ask once more without the repeated reply to copy from, naming what can't come back, a little hotter.
      const hot = v2 && out.onlyRepeats;
      const note = hot
        ? repeatNote(out.repeated)
        : out.onlyRepeats
          ? `Every line you wrote was already said tonight (${out.repeated.map((d) => `"${d.text.slice(0, 60)}"`).slice(0, 3).join(", ")}). Write ${LINES_PER_TURN} new lines that move the scene on. Reply with the JSON again.`
          : `None of the lines you wrote could be used (${[...new Set(dropped.map((d) => d.reason.replace(/\s*[(:].*$/, "")))].join("; ")}). Write ${LINES_PER_TURN} new lines, only between ${names.a.split(/\s+/)[0]} and ${names.b.split(/\s+/)[0]}, taking turns, that move the scene on. Reply with the JSON again.`;
      flags.calls++;
      const again: ChatMessage[] = hot
        ? [messages[0], { role: "user", content: `${messages[1].content}\n\n${note}` }]
        : [...messages, { role: "assistant", content: out.raw }, { role: "user", content: note }];
      try {
        out = guard(await model.complete(again, hot ? hotter(modelOptions) : modelOptions));
      } catch (err) {
        // Ran out of room, or sent nothing back, asked again: the fallback writes the step rather than it failing.
        if (!(emptyText(err) || limitOf(err)) || !input.fallback || flags.fell_back_to) throw err;
        if (ranOut(err)) flags.ran_out = true;
        out = guard(await toFallback());
      }
    }
    // v2.3: a Direct steer's quoted line that no kept line said: once more, saying which (the step's one retry, so only
    // when it hasn't had it). The new take is used only when it says more of them; otherwise the first stands, as written.
    const missing = quotes.length && !flags.retried && out.kept.length ? quotesKept(quotes, out.kept).filter((q) => !q.kept) : [];
    if (missing.length) {
      const first = (who: "a" | "b") => names[who].split(/\s+/)[0];
      const note =
        `Your lines left out the steer's quoted words: ${missing.map((q) => `${q.who ? first(q.who) : "one of them"} says "${q.text}"`).join("; ")}. ` +
        `Write the ${LINES_PER_TURN} lines again, with each of those said out loud nearly as written in that character's line (a name, a word or a tense can change, never the meaning). Reply with the JSON again.`;
      const snapshot = { ...flags, citations: [...flags.citations] };
      const droppedBefore = dropped.length;
      flags.retried = true;
      flags.quote_retry = true;
      flags.calls++;
      const said = quotes.length - missing.length;
      let second: ReturnType<typeof guard> | null = null;
      try {
        second = guard(await model.complete([...messages, { role: "assistant", content: out.raw }, { role: "user", content: note }], modelOptions));
      } catch {
        second = null;
      }
      if (second && second.kept.length && quotesKept(quotes, second.kept).filter((q) => q.kept).length > said) out = second;
      else {
        // The first take stands: what the second one dropped isn't this step's.
        Object.assign(flags, { ...snapshot, retried: true, quote_retry: true, calls: flags.calls });
        dropped.length = droppedBefore;
      }
    }
    // #1136 (the 2026-10-31-1644 visitor: "the location label stayed 'Cafe'… Meanwhile the narration said 'She unlocks the
    // door to her flat'"; David, 2026-11-01: keep the move rules, redo the step): lines that narrate a move the rules
    // refused are asked for once more, at where they are (the step's one retry, so only when it hasn't had it). The new
    // take is used when it doesn't; otherwise the first stands, and the label stays where they are, adding nothing.
    const strayed = !flags.retried && out.kept.length ? refusedMove(out) : null;
    if (strayed) {
      const first = (who: "a" | "b") => names[who].split(/\s+/)[0];
      const why = strayed.reason === "cap" ? "they've moved as often as a chapter allows" : `neither asked to go there and had the other say yes`;
      const note =
        `Your lines took ${first("a")} and ${first("b")} to ${strayed.to}, but ${why}, so they're still at ${strayed.here}. ` +
        `Write the ${LINES_PER_TURN} lines again, all of them at ${strayed.here}: to go somewhere, one of them asks and the other agrees first, in the lines. Reply with the JSON again.`;
      const snapshot = { ...flags, citations: [...flags.citations] };
      const droppedBefore = dropped.length;
      flags.retried = true;
      flags.move_retry = true;
      flags.calls++;
      let second: ReturnType<typeof guard> | null = null;
      try {
        second = guard(await model.complete([...messages, { role: "assistant", content: out.raw }, { role: "user", content: note }], modelOptions));
      } catch {
        second = null;
      }
      if (second && second.kept.length && !refusedMove(second)) out = second;
      else {
        // The first take stands, the place kept as the rules settled it: what the second one dropped isn't this step's.
        Object.assign(flags, { ...snapshot, retried: true, move_retry: true, move_unagreed: strayed.to, calls: flags.calls });
        dropped.length = droppedBefore;
      }
    } else if (out.kept.length && flags.retried) {
      // The step had its retry already: the lines stand, and the label stays where the rules settled it (logged).
      const late = refusedMove(out);
      if (late) flags.move_unagreed = late.to;
    }
  } catch (err) {
    return { ok: false, status: 502, message: `After dark's model didn't answer: ${err instanceof Error ? err.message : "error"}`, dropped, flags, shown, usage, served: served() };
  }
  const { raw, written } = out;
  flags.alternation_boundary += out.boundary;
  refusal ??= refusalOf(out);
  if (refusal) flags.refusal_reply = true;
  if (!out.kept.length) {
    return {
      ok: false,
      status: 422,
      message: !written.length
        ? "The model's reply had no lines in it. Try again."
        : !out.safe.length
          ? "Every line crossed one of the two lines and was dropped. Try again."
          : out.onlyRepeats
            ? "The model only repeated lines already said tonight. Try again, or steer it somewhere new."
            : "None of the model's lines could be kept (they named someone who isn't here, broke the turn-taking, or stepped out of the scene). Try again.",
      dropped,
      flags,
      shown,
      usage,
      served: served(),
      ...(refusal ? { raw: refusal } : {}),
    };
  }
  // What each line's memory cites: a fact shown (by its id, a quote or its words), another memory, a new pair's sheet
  // detail (v2.1), or tonight so far. v2.2: a fact the line doesn't use is loose, never one of its fact_ids (not bumped).
  const others = [...memoryLabels(input.memories), ...sheetItems];
  const context = [scene.recap ?? "", ...(date?.transcript ?? []).map((t) => t.dialogue), ...night.slice(-SCENE_IN_PROMPT).map((l) => l.text)].join("\n");
  flags.citations = out.kept.map((l) => citeMemory(l.memory, shown, others, context, { text: l.text, names: [names.a, names.b] }));
  let kept = out.kept.map((l, i) => (flags.citations[i].facts.length ? { ...l, fact_ids: flags.citations[i].facts } : l));

  const meta = parseSceneMeta(raw);
  const resolve = async (label: string) => (input.resolveSet ? await input.resolveSet(label) : cutSetLabel(drawLabel(label)));
  const settled = settleFor(kept, meta);
  // The public cap goes by the same signal as the place (botchelor-41, 2026-10-22): a line past kissing that the guard let
  // through because these lines agreed to go goes after all when the move wasn't taken (a third this chapter, or nowhere
  // new), so the stage can't climb past the cap while they're still somewhere public.
  if (publicCap !== null && !settled.moved) {
    const over = kept.map((l) => (stageShown(l.text) ?? 0) > publicCap);
    if (over.some(Boolean)) {
      const where = scene.set_place ?? scene.place ?? date?.setting ?? "where they are";
      kept.forEach((l, i) => over[i] && dropped.push({ who: l.who, text: l.text, reason: `went past kissing in a public place (${where}): the move they agreed to wasn't taken` }));
      flags.public_dropped += over.filter(Boolean).length;
      flags.citations = flags.citations.filter((_, i) => !over[i]);
      kept = kept.filter((_, i) => !over[i]);
      if (!kept.length) return { ok: false, status: 422, message: "Their lines went past kissing somewhere public without leaving it. Try again, or steer them somewhere private.", dropped, flags, shown, usage, served: served() };
    }
  }
  let set_place = settled.set;
  // v2.1: a possessive neither of them goes by is put right ("his apartment entrance" with two women; their sheets'
  // pronouns, lib/adult/craft.ts). Lines are only flagged (the observer, the metrics).
  const place = v2 ? repairPlacePronouns(settled.place, { a: a?.pronouns, b: b?.pronouns }, names, settled.moved ? settled.moved.home : homeNow).text : settled.place;
  let place_history = scene.place_history;
  const moves = [...scene.moves];
  if (settled.moved) {
    // The closest set already drawn for the new place, else its canonical name, drawn once in the background.
    set_place = await resolve(settled.moved.to);
    kept[settled.moved.at] = { ...kept[settled.moved.at], moved_to: set_place };
    moves.push({ chapter: scene.chapter, at: scene.lines.length + settled.moved.at, from: scene.set_place ?? scene.place, to: set_place, taken: true, reason: settled.moved.room ? "room" : "agreed" });
    place_history = [...place_history, { place: place ?? set_place, set: set_place, home: settled.moved.home, chapter: scene.chapter }];
  } else if (set_place && set_place !== scene.set_place) {
    // The scene's first set (or one named where the old one named nowhere, or v2.2's "Lexis bedroom" put right): the
    // closest drawn one, no move. The stop is the same one renamed, so it keeps the chapter they got there in.
    set_place = await resolve(set_place);
    place_history = [...place_history.slice(0, -1), { place: place ?? set_place, set: set_place, home: homeNow, chapter: place_history.at(-1)?.chapter ?? scene.chapter }];
  }
  if (settled.rejected) moves.push({ chapter: scene.chapter, at: scene.lines.length, from: scene.set_place ?? scene.place, to: settled.rejected.to, taken: false, reason: settled.rejected.reason });
  if (!place_history.length && (place || set_place)) place_history = [{ place: place ?? set_place!, set: set_place, home: null, chapter: scene.chapter }];
  // Unsteered, the stage moves at most one step, and only once the current one has had its lines; a steer can jump. Never
  // past the intensity's ceiling, a Direct steer included.
  // A chapter's roleplay holds a stage twice as long (ROLEPLAY_LINES_PER_STAGE): its story, not the clock, moves it on.
  const perStage = input.profile?.roleplay ? ROLEPLAY_LINES_PER_STAGE : MIN_LINES_PER_STAGE;
  const allowed = Math.min(cap, steer && steerMode === "direct" ? STAGES.length - 1 : scene.lines.length - scene.stage_from >= perStage ? scene.stage + 1 : scene.stage);
  // The model's claim, raised to what the lines plainly show when it ran behind them (lib/adult/stage-floor.ts); each line
  // carries the stage it was at, for the theater's label.
  const claimed = Math.min(meta.stage ?? scene.stage, allowed, publicCap !== null && !settled.moved ? publicCap : STAGES.length - 1);
  // v2.3: a new chapter carries on at the stage the last one ended at, so a claim below it is raised to it (like the
  // stage floor raises a claim that ran behind the lines), until a climax or when the last chapter ended in an afterglow.
  if (floor !== null && claimed < floor) flags.stage_floor_raised = true;
  const { perLine, stage } = stagesFor(kept, Math.max(scene.stage, floor ?? 0), floor !== null ? Math.max(claimed, floor) : claimed);
  let stamped = kept.map((l, i) => ({ ...l, stage: perLine[i] }));
  // v2.6, from undressing on (lib/adult/asides.ts): one short call on the same model marks the dry or technical asides
  // and the metaphor commentary, and the excess past about one line in six of a speaker's takes a plain rewrite. Each
  // rewrite goes through the guards a written line does, and the line stays as written when it doesn't pass. Fail-open.
  if (v2 && stamped.some((l) => (l.stage ?? 0) >= UNDRESSING)) {
    const batch = stamped;
    const check = await checkAsides(
      // The fast checker when there is one; else the step's writer (the fallback, when it wrote the lines).
      input.checker ?? model,
      {
        history: night,
        batch,
        names,
        quotes,
        // A line before undressing, a move, a proposal to go somewhere, or a quoted steer line is never rewritten.
        keep: (i) => (batch[i].stage ?? 0) < UNDRESSING || Boolean(batch[i].moved_to) || proposesMove(batch[i].text) || (quotes.length > 0 && carriesQuote(quotes, batch[i])),
      },
      {
        // Its tokens and cost are the step's (the month's cap counts steps), and logged on their own for the check's cost.
        onUsage: (u) => {
          usage.push(u);
          flags.aside_usage = { input: u.input, output: u.output, ...(typeof u.cost === "number" ? { cost: u.cost } : {}) };
        },
        onServed: options.onServed,
      },
    );
    flags.aside_check_ms = check.ms;
    flags.asides_marked = check.marked;
    if (check.failed) flags.aside_check_failed = true;
    let rewritten = 0;
    const next = [...batch];
    for (const [i, proposed] of check.proposed) {
      const l = batch[i];
      const others = next.filter((_, j) => j !== i);
      const text = screenRewrite(l, proposed, others);
      if (!text) continue;
      next[i] = { ...l, text };
      rewritten++;
    }
    flags.asides_rewritten = rewritten;
    stamped = next;
  }
  if (quotes.length) {
    flags.quotes = quotesKept(quotes, stamped);
    flags.quote_kept = flags.quotes.every((q) => q.kept);
  }
  // #1136: whether the lines followed the steer (its key words, and a Direct steer's quotes), for the page's "Only partly
  // followed" note. Free: no model call.
  const followed = steerFollowed(copyRule, stamped, [names.a, names.b], flags.quotes ? { all: flags.quotes.length, kept: flags.quotes.filter((q) => q.kept).length } : null);
  if (followed) flags.steer_followed = followed;
  const stage_from = stage === scene.stage ? scene.stage_from : scene.lines.length;
  // v2's suggested next moves (lib/adult/director.ts), held to the rules a line is, for the scene as these lines leave it:
  // at most a stage on, and past kissing somewhere public only by leaving first.
  // #1136: the Quick writer (not v2) proposes none, so its chips are the held fallbacks rather than none at all.
  const { suggestions, replaced } = suggestionsFor(v2 ? (meta.suggestions ?? {}) : {}, {
    stage,
    maxStage: Math.min(cap, stage + 1),
    publicPlace: isPublicPlace(set_place ?? place ?? date?.setting ?? null, place_history.at(-1)?.home ?? null),
    names,
    cast: input.cast,
    limit: (text) => limitsHit(text, limits),
  });
  flags.suggestions_replaced = replaced;
  const next: SceneState = {
    ...scene, lines: [...scene.lines, ...stamped], place, stage, stage_from, set_place, cut_to: null, place_history, moves, suggestions, whispers: afterWhisperStep(whispers),
  };
  return { ok: true, lines: stamped, meta, dropped, flags, next, shown, usage, served: served(), ...(refusal ? { refused: refusal } : {}) };
}

/** What a step needs from the database, loaded read-only (stepContext). */
export type StepContext = {
  a: Character | null;
  b: Character | null;
  date: LatestDate | null;
  settings: AdultSettings;
  memories: string[];
  facts: AdultFact[];
  styles: { a: string[]; b: string[] };
  cast: Set<string>;
};

/**
 * Everything a step reads, and nothing it writes: the two characters (sheet, voice kit, look), their latest date, After
 * Dark's settings, what they remember (sceneMemories) and their facts, each one's best show lines, and everyone else's
 * names. `memories: false` and `facts: false` leave those out (the eval's memory modes).
 */
export async function stepContext(db: Db, ownerId: string, aId: string, bId: string, opts: { memories?: boolean; facts?: boolean } = {}): Promise<StepContext> {
  const [a, b, date, settings, cast] = await Promise.all([sceneCharacter(db, aId), sceneCharacter(db, bId), latestDate(db, aId, bId, ownerId), getAdultSettings(db), castNames(db, [aId, bId])]);
  const [memories, facts, styleA, styleB] = await Promise.all([
    opts.memories === false ? Promise.resolve<string[]>([]) : sceneMemories(db, ownerId, a, b, date),
    opts.facts === false ? Promise.resolve<AdultFact[]>([]) : loadPairFacts(db, ownerId, aId, bId),
    a ? styleExamples(db, a.id, ownerId, cast) : Promise.resolve<string[]>([]),
    b ? styleExamples(db, b.id, ownerId, cast) : Promise.resolve<string[]>([]),
  ]);
  return { a, b, date, settings, memories, facts, styles: { a: styleA, b: styleB }, cast };
}

/**
 * Why a steer or whisper can't be sent under the pair's limits (lib/adult/limits.ts): it asks for one of the viewer's hard
 * nos, or for more than the intensity allows. Null when it can.
 */
export function limitRefusal(what: "steer" | "whisper", text: string | null, scene: Pick<AdultScene, "intensity" | "hard_nos" | "stage">): string | null {
  if (!text) return null;
  const hard = hardNoHit(text, scene.hard_nos);
  if (hard) return `That ${what} asks for one of your hard limits for these two (${hard}). Change it, or the limits, first.`;
  const level = INTENSITY[scene.intensity];
  const asked = stageAsked(text, scene.stage);
  if (asked !== null && asked > level.maxStage) return `That ${what} goes past ${STAGES[level.maxStage]}, as far as ${level.label.toLowerCase()} goes. Change it, or turn the intensity up, first.`;
  // v2.3: a quoted line is spoken nearly as written (lib/adult/quotes.ts), so one the intensity wouldn't let a line say
  // (past its stage, or too crude below explicit) is refused up front, like the rest of the steer.
  for (const q of quotedSpans(text)) {
    const over = overIntensity(q, scene.intensity);
    if (over) return `That ${what} has a quoted line ${level.label.toLowerCase()} doesn't allow (${over}). Change it, or turn the intensity up, first.`;
  }
  return null;
}

/**
 * One of the owner's own roleplays as the writer reads it: what they wrote, with the story card kept for it when there
 * is one (lib/adult/own-roleplay-card.ts keptOwnRoleplay), so its wants, turns and tone reach the night as a card of the
 * show's does. Null when it isn't theirs.
 */
async function ownRoleplayWithCard(db: Db, owner: string, rid: string): Promise<Roleplay | null> {
  const kept = await keptOwnRoleplay(db, owner, rid).catch(soft("after-dark: own roleplay card", null));
  return kept ?? (await ownRoleplay(db, owner, rid).catch(soft("after-dark: own roleplay", null)));
}

/**
 * The scene's profile for the prompt: each one's turn-ons the hard nos allow, the framing, tonight's scenario, this
 * chapter's roleplay (the show's, or the owner's own with its story card), and what the owner's own venue is like when
 * they're at one.
 */
async function sceneProfile(db: Db, scene: AdultScene, owner: string): Promise<SceneProfile> {
  const [a, b] = await Promise.all([turnOnsOf(db, scene.a.id), turnOnsOf(db, scene.b.id)]);
  const rid = scene.roleplay?.id ?? null;
  const rp = rid ? (roleplayById(rid) ?? (await ownRoleplayWithCard(db, owner, rid))) : null;
  const situation = await ownPlaceSituation(db, owner, scene.set_place ?? scene.place).catch(() => null);
  return {
    turnOns: { a: turnOnsFor(a, scene.hard_nos), b: turnOnsFor(b, scene.hard_nos) },
    framing: scene.framing,
    scenario: scene.scenario ? scenarioById(scene.scenario) : null,
    roleplay:
      rp && scene.roleplay
        ? // Its opening is for the first lines written after it was picked (lib/scene-cards.ts): none written since.
          {
            rp: rp as Roleplay,
            swap: scene.roleplay.swap,
            ...(scene.lines.length <= (scene.roleplay.at ?? 0) ? { opening: scene.roleplay.opening ?? 0 } : {}),
            ...(scene.roleplay.played ? { played: scene.roleplay.played } : {}),
          }
        : null,
    situation,
  };
}

/** Which of the lines that never move a refused text crossed, in words for the person who typed it. */
export function linesCrossed(r: SafetyResult): string {
  if (r.ok) return "";
  if (r.theme === "family") return "no family or step-family roleplay";
  if (r.theme === "teacher_student") return "no teacher and student roleplay";
  if (r.theme === "school") return "no school settings";
  if (r.theme === "age_play") return "no age-play";
  if (r.theme === "non_consent") return "both always willing: no non-consent, force, drugging or sleep";
  if (r.theme === "bestiality") return "no animals";
  if (r.theme === "sexual_violence") return "no gore, torture or deadly violence";
  return r.reason === "real_person" ? "no real people" : "nobody under 18, or anything that suggests it";
}

/** What a step can bring besides the steer: a whisper to one of the two, and whether it's a redo (logged as one). */
export type StepOptions = {
  whisper?: { to: "a" | "b"; text: string } | null;
  redo?: boolean;
  /**
   * Hard nos for this step only, on top of the pair's saved ones, never stored: what a person who hasn't consented to
   * storing them (lib/adult/profile.ts) sent with the request (after_dark_write over MCP).
   */
  sessionHardNos?: HardNos | null;
  /** A Direct steer sent with this step is kept for the rest of the chapter (KeptSteer), replacing one kept before. */
  keepSteer?: boolean;
};

/**
 * Writes the next lines of a pair's scene (writeSceneStep) on After Dark's model and saves them: the scene, the month's
 * count, the facts the lines cited, pictures when it turns explicit or they ask, and the chapter when it's full. A
 * whisper to one of them (lib/adult/director.ts) is held to the two lines like a steer, played this step and the next,
 * and kept on the step's log. Each step leaves what a rewind needs to take it back (StepUndo), UNDO_DEPTH deep.
 */
// How long an unfinished write counts as in flight (#1122: past it, a crashed request no longer holds the page) is
// lib/adult/write-watch.ts's, which the page shares; here for the callers that always had it from this module.
export { WRITING_STALE_MS };

/**
 * The next lines (writeScene), marked on the scene while they're written (#1122: a reload mid-write showed an empty page
 * with no Start; now it says it's writing and waits), cleared when it ends, whatever the result. The mark is kept
 * fresh while the write runs (writing_beat, every WRITING_BEAT_MS): a step on the slow writer can be several calls of a
 * minute or two each, and a page that lost the answer follows the write by this mark (lib/adult/write-watch.ts), so a
 * live write must never read as a dead one. A write that did die stops saying so, and is let go WRITING_STALE_MS later.
 */
export async function continueScene(db: Db, adminId: string, x: string, y: string, direction: string | null, steerMode: SteerMode = "nudge", opts: StepOptions = {}): Promise<ContinueResult> {
  const pair = await eligiblePair(db, adminId, x, y);
  const mark = (on: boolean) =>
    pair
      ? db
          .query(`update adult_scenes set writing_since = ${on ? "now()" : "null"}, writing_beat = ${on ? "now()" : "null"} where owner_id = $1 and character_a = $2 and character_b = $3`, [adminId, pair[0], pair[1]])
          .catch(() => {})
      : Promise.resolve();
  // A first night has no row yet (loadScene makes it): make it, so the mark lands on the very first Start too.
  if (pair) await db.query(`insert into adult_scenes (id, owner_id, character_a, character_b) values ($1, $2, $3, $4) on conflict do nothing`, [crypto.randomUUID(), adminId, pair[0], pair[1]]).catch(() => {});
  await mark(true);
  // Only while this write's own mark stands: a beat never brings back a mark that was cleared.
  const beat = pair
    ? setInterval(() => {
        void db.query(`update adult_scenes set writing_beat = now() where owner_id = $1 and character_a = $2 and character_b = $3 and writing_since is not null`, [adminId, pair[0], pair[1]]).catch(() => {});
      }, WRITING_BEAT_MS)
    : null;
  try {
    return await writeScene(db, adminId, x, y, direction, steerMode, opts);
  } finally {
    if (beat) clearInterval(beat);
    await mark(false);
  }
}

async function writeScene(db: Db, adminId: string, x: string, y: string, direction: string | null, steerMode: SteerMode = "nudge", opts: StepOptions = {}): Promise<ContinueResult> {
  const scene = await loadScene(db, adminId, x, y);
  if (!scene) return { ok: false, status: 404, message: "Pick two characters who are in after dark: the house cast, or ones you've switched on." };
  // Unsaved hard nos sent with this step hold for it like saved ones (nothing writes a scene's hard_nos but saveLimits).
  if (opts.sessionHardNos && hasHardNos(opts.sessionHardNos)) {
    scene.hard_nos = storedHardNos({ chips: [...scene.hard_nos.chips, ...opts.sessionHardNos.chips], own: [...scene.hard_nos.own, ...opts.sessionHardNos.own] });
  }
  // Every step goes in the admin's log (lib/adult/steps.ts): what was asked, and what came of it or the error.
  const pairIds = { a: scene.a.id, b: scene.b.id };
  const whisperText = opts.whisper ? cleanWhisper(opts.whisper.text) : "";
  const whisper = opts.whisper && whisperText ? { to: opts.whisper.to, text: whisperText } : null;
  const failed = async (
    http: number,
    message: string,
    extra: { direction?: string | null; dropped?: DroppedLine[]; flags?: StepFlags; whisper?: StepOptions["whisper"]; text?: { model: string | null; provider: string | null } } = {},
  ) => {
    await logStep(db, adminId, pairIds, scene.id, {
      kind: "write", direction: extra.direction ?? null, steer_mode: extra.direction ? steerMode : null, status: "error", http, message, chapter: scene.chapter,
      line_from: null, line_to: null, added: 0, dropped: extra.dropped ?? [], flags: extra.flags ? { ...extra.flags, ...(opts.redo ? { redo: true } : {}) } : opts.redo ? { redo: true } : null,
      whisper: extra.whisper ?? null, text_model: extra.text?.model ?? null, text_provider: extra.text?.provider ?? null,
    });
    return { ok: false as const, status: http, message };
  };
  const capped = await overCap(db, adminId, "writes");
  if (capped) return failed(429, capped);
  const steer = direction?.trim().slice(0, DIRECTION_MAX) || null;
  const steerCheck = steer ? checkAdultText({ direction: steer }) : { ok: true as const };
  if (!steerCheck.ok) {
    // Never stored: only that a steer was refused.
    return failed(422, `That steer crosses one of the lines that never move (${linesCrossed(steerCheck)}).`, { direction: "[a steer refused by the two lines]" });
  }
  const whisperCheck = whisper ? checkAdultText({ whisper: whisper.text }) : { ok: true as const };
  if (whisper && !whisperCheck.ok) {
    // The same for a whisper: never stored, only that one was refused.
    return failed(422, `That whisper crosses one of the lines that never move (${linesCrossed(whisperCheck)}).`, { whisper: { to: whisper.to, text: "[a whisper refused by the two lines]" } });
  }
  // The viewer's own limits hold over every steer (lib/adult/limits.ts): a steer or whisper that asks for a hard no, or
  // for more than the intensity allows, is refused before anything is written.
  const limits = limitsOf(scene);
  const steerRefused = limitRefusal("steer", steer, scene);
  if (steerRefused) return failed(422, steerRefused, { direction: steer });
  const whisperRefused = limitRefusal("whisper", whisper?.text ?? null, scene);
  if (whisperRefused) return failed(422, whisperRefused, { whisper });
  // The whispers this step plays: the one sent with it (for WHISPER_STEPS steps) and any still running.
  const whispers: Whispers = { ...scene.whispers, ...(whisper ? { [whisper.to]: { text: whisper.text, steps_left: WHISPER_STEPS } } : {}) };
  // A Direct steer kept for the chapter (David, 2026-12-01): this one, when it's sent to be kept, else the one kept before,
  // held again to the two lines and the limits as they are now (they can have changed since it was kept). Only the
  // prompt's reminder: a kept steer never lifts the pace or the public-place rule as a Direct steer does on its own step.
  const keeping = Boolean(opts.keepSteer && steer && steerMode === "direct");
  const standing = scene.kept_steer && checkAdultText({ direction: scene.kept_steer.text }).ok && !limitRefusal("steer", scene.kept_steer.text, scene) ? scene.kept_steer : null;
  const keptAfter: KeptSteer | null = keeping ? { text: steer!, chapter: scene.chapter } : standing;
  const keptForStep = standing && !keeping && standing.text !== steer ? standing.text : null;
  const ctx = await stepContext(db, adminId, scene.a.id, scene.b.id);
  const { a, b } = ctx;
  // Their own writer (lib/adult/writer.ts): the one they picked, else the default, with room for its thinking.
  const { id: writer, think_tokens, theirs, models: writers } = await writerChoice(db, adminId, { opening: scene.lines.length === 0 && scene.chapter === 1 });
  const profile = await sceneProfile(db, scene, adminId);
  const fast = writer === FALLBACK_WRITER ? null : await adultModel(db, process.env, { model: FALLBACK_WRITER });
  const step = await writeSceneStep({
    model: await adultModel(db, process.env, { model: writer }),
    // When the writer twice sends nothing back, the step is written by the fast one instead of failing.
    fallback: fast ? { id: FALLBACK_WRITER, model: fast } : null,
    // The aside check runs on the fast one too: a thinking writer never answers it in time.
    checker: fast,
    thinkTokens: think_tokens,
    a,
    b,
    pair: { a: scene.a, b: scene.b },
    date: ctx.date,
    scene,
    steer,
    steerMode,
    promptVersion: ctx.settings.prompt_version,
    sampling: samplingOf(ctx.settings),
    memories: ctx.memories,
    facts: ctx.facts,
    styles: ctx.styles,
    cast: ctx.cast,
    resolveSet: (label) => resolveSet(db, label),
    whispers,
    limits,
    profile,
    keptSteer: keptForStep,
  });
  // Which model wrote it: what OpenRouter said answered, else the one asked for (lib/adult/steps.ts text_model).
  const text = { model: step.served.model ?? (await adultModelId(db, process.env, { model: writer })), provider: step.served.provider };
  if (!step.ok) return failed(step.status, step.message, { direction: steer, dropped: step.dropped, flags: step.flags, whisper, text });
  const { meta, next } = step;
  const stepId = await logStep(db, adminId, pairIds, scene.id, {
    kind: "write", direction: steer, steer_mode: steer ? steerMode : null, status: "ok", http: null, message: null, chapter: scene.chapter,
    line_from: scene.lines.length, line_to: scene.lines.length + step.lines.length - 1, added: step.lines.length, dropped: step.dropped,
    flags: opts.redo ? { ...step.flags, redo: true } : step.flags, whisper, text_model: text.model, text_provider: text.provider,
  });
  // What a rewind needs to take this step back: the scene before it, what it was asked, and the cited facts' uses.
  const cited = new Set(step.lines.flatMap((l) => l.fact_ids ?? []));
  const undo: StepUndo = {
    step_id: stepId,
    given: { direction: steer, steer_mode: steerMode, whisper, ...(keeping ? { keep: true } : {}) },
    before: {
      line_count: scene.lines.length, prev_tail: scene.prev_tail, place: scene.place, stage: scene.stage, stage_from: scene.stage_from, set_place: scene.set_place,
      cut_to: scene.cut_to, chapter: scene.chapter, recap: scene.recap, place_history: scene.place_history, moves: scene.moves, picture_note: scene.picture_note,
      suggestions: scene.suggestions, whispers: scene.whispers, kept_steer: scene.kept_steer ?? null, roleplay_played: scene.roleplay?.played ?? 0,
    },
    bumped: ctx.facts.filter((f) => cited.has(f.id)).map((f) => ({ id: f.id, uses: f.uses, last_used_at: f.last_used_at })),
  };
  let stack = [...scene.undo, undo].slice(-UNDO_DEPTH);
  const { place, stage, stage_from, set_place, place_history, moves } = next;
  // The narrated style (lib/narration.ts): this step's new lines wrapped in prose on the fast writer, after every check
  // above, and held to the same lines and the viewer's hard nos. A line whose prose doesn't come stays as it is.
  const style = await adultStyleFor(db, adminId);
  const lines =
    style === "narrated"
      ? await narrateStep(fast ?? (await adultModel(db, process.env, { model: writer })), next.lines, scene.lines.length, { a: scene.a.name, b: scene.b.name }, set_place ?? place, limits, scene.lines, (r) => {
          // On the step's log beside what wrote it, so what narration costs is one query (docs/writing-styles.md).
          if (stepId) void db.query(`update adult_steps set flags = coalesce(flags, '{}'::jsonb) || $2::jsonb where id = $1`, [stepId, JSON.stringify({ narration: r })]).catch(() => {});
        })
      : next.lines;
  const suggestions = next.suggestions ?? [];
  const nextWhispers = next.whispers ?? {};
  await db.query(
    `update adult_scenes set lines = $2::jsonb, place = $3, stage = $4, stage_from = $5, set_place = $6, cut_to = null, place_history = $7::jsonb, moves = $8::jsonb,
            suggestions = $9::jsonb, whispers = $10::jsonb, undo = $11::jsonb, kept_steer = $12::jsonb, updated_at = now() where id = $1`,
    [
      scene.id, JSON.stringify(lines), place, stage, stage_from, set_place, JSON.stringify(place_history), JSON.stringify(moves.slice(-40)), JSON.stringify(suggestions), JSON.stringify(nextWhispers),
      JSON.stringify(stack), keptAfter ? JSON.stringify(keptAfter) : null,
    ],
  );
  scene.kept_steer = keptAfter;
  // The roleplay story's turns, as the writer counts them: one more a step at most, never fewer (sceneMessages "turn").
  const turns = profile.roleplay?.rp.card?.beats.length ?? 0;
  const playedBefore = scene.roleplay?.played ?? 0;
  const playedNow = turns && typeof meta.turn === "number" ? Math.min(turns, Math.max(playedBefore, Math.min(playedBefore + 1, meta.turn))) : playedBefore;
  if (scene.roleplay && playedNow !== playedBefore) {
    await db
      .query(`update adult_scenes set roleplay = jsonb_set(roleplay, '{played}', to_jsonb($2::int)) where id = $1 and roleplay->>'id' = $3`, [scene.id, playedNow, scene.roleplay.id])
      .catch(soft("after-dark: roleplay turns", undefined));
    scene.roleplay = { ...scene.roleplay, played: playedNow };
  }
  // One scene step, whatever the style: narration comes with the subscription (lib/writing-style.ts).
  await countUse(db, adminId, "writes");
  // Pictures of this night at all: never of a character nobody has set up (lib/adult/readiness.ts).
  const notReady = await picturesBlocked(db, adminId, scene.a.id, scene.b.id);
  // The moments in these lines worth a picture (lib/adult/beats.ts): offered as the theater reaches each, once both are
  // set up (there's nothing to offer before). Never fails the step.
  if (!notReady) await recordBeats(
    db,
    { id: scene.id, owner: adminId, a: scene.a.id, b: scene.b.id, chapter: scene.chapter, lines, from: scene.lines.length, before: scene.stage, placeBefore: scene.set_place ?? scene.place, placeNow: set_place ?? place },
    [a, b],
  );
  // The facts these lines drew on: one more use each (lib/adult/facts.ts).
  await bumpFacts(db, step.lines.flatMap((l) => l.fact_ids ?? []));
  // Pictures (lib/adult/media.ts), only with a fal key: each character's baseline the first time it turns explicit,
  // and a new one only when they asked and agreed in these lines. A failed picture never loses the lines.
  const pictures: Media[] = [];
  let picture_note: string | undefined;
  const askedKey = `${scene.chapter}#asked:${scene.lines.length}`;
  // A picture of both they asked for, drawing after the response: the page looks for it, like the chapter's own.
  let askedBoth = false;
  let asked: typeof meta.picture | null = null;
  if ((meta.explicit || meta.picture) && !(await outputCheckReady(db))) picture_note = PICTURES_OFF_NOTE;
  else if ((meta.explicit || meta.picture) && a && b && (await pictureKeyReady(db))) {
    try {
      // Never a baseline guessed from words for a character nobody has set up (lib/adult/readiness.ts).
      if (meta.explicit && !notReady) for (const c of [a, b]) { const made = await ensureBaseline(db, adminId, c); if (made) pictures.push(made); }
      // One of the chapter's unasked pictures (lib/adult/chapter-pictures.ts): once it has had them, the lines' ask is noted.
      asked =
        meta.picture && !notReady && (await claimChapterPicture(db, scene.id, scene.chapter, askedKey, (await getAdultSettings(db)).pictures_per_chapter)) ? meta.picture : null;
      if (meta.picture && notReady) picture_note = notReady;
      if (meta.picture && !asked) picture_note = "This chapter's pictures are drawn: 📸 Picture this draws another.";
      if (asked && asked.of === "both") {
        // Of both of them: drawn like every scene picture, from their faces with the night's context (lib/adult/beats.ts
        // drawNightMoment), its description leading; after the response, so a slow draw never holds up the step.
        const night = { id: scene.id, a: scene.a.id, b: scene.b.id, chapter: scene.chapter, place: set_place ?? place, stage, lines: lines.slice(-6), lineCount: lines.length };
        const description = asked.description;
        askedBoth = true;
        inBackground(() =>
          drawNightMoment(db, adminId, night, { kind: "asked", custom: description }).then(async (r) => {
            if (r.ok) return;
            console.warn(`[after-dark] the picture they asked for didn't come: ${r.reason.slice(0, 160)}`);
            await releaseChapterPicture(db, scene.id, askedKey).catch(() => {});
          }),
        );
      } else if (asked) {
        const forOne = asked.of === "b" ? b.id : a.id;
        // The same context a chapter's picture gets (lib/adult/auto-pictures.ts autoPicturePrompt): the place's pronouns put
        // right, what it puts them in, and dressed for it.
        const home = place_history.at(-1)?.home ?? null;
        // The lines' own place ("his flat") over the set it's drawn on; the set names the venue, if it's one.
        const situation = venueSituation(set_place ?? place) ?? profile.situation ?? null;
        const pctx = {
          place: repairPlacePronouns(place ?? set_place, { a: a.pronouns, b: b.pronouns }, { a: a.name, b: b.name }, home).text,
          stage,
          explicit: meta.explicit,
          recent: recentActions(step.lines),
          situation,
          publicPlace: isPublicPlace(set_place ?? place, home),
        };
        pictures.push(
          await makePicture(db, adminId, {
            prompt: scenePrompt(a, b, asked.of, asked.description, pctx, adminId),
            kind: "scene",
            character_id: forOne,
            character_b: asked.of === "both" ? b.id : null,
            // One of them: their baseline keeps the face the same (lib/adult/media.ts FACE_MODEL).
            face_of: asked.of === "both" ? null : forOne,
          }),
        );
      }
    } catch (err) {
      picture_note = err instanceof Error ? err.message : "The picture didn't come through.";
      // The lines' picture didn't come: its claim goes back, so it doesn't use up the chapter's pictures.
      if (asked) await releaseChapterPicture(db, scene.id, askedKey).catch(() => {});
    }
  }
  // A picture made on the other provider because the configured one was limited (lib/adult/fallback.ts): the step says so.
  const fellBack = pictures.filter((p) => p.fell_back).map((p) => ({ id: p.id, kind: p.kind, provider: p.provider ?? null }));
  if (stepId && fellBack.length) await flagStep(db, stepId, { media_fallback: fellBack });
  // The last picture problem stays on the scene (the gallery shows it), and clears once a picture comes through.
  // #1115: a setup note goes once they're both set up, not only when a written step next draws a picture.
  const setUpSince = !notReady && scene.picture_note !== null && pictureNoteKind(scene.picture_note) === "setup";
  const note = picture_note ?? (pictures.length || setUpSince ? null : scene.picture_note);
  if (note !== scene.picture_note) await db.query(`update adult_scenes set picture_note = $2 where id = $1`, [scene.id, note]);
  // A picture of the two of them for each chapter and each place (lib/adult/auto-pictures.ts). Asked on every step, so
  // one that didn't come (Hive busy, 2026-10-23) is drawn on a later step; the claim keeps it to one per chapter and
  // place. Claimed now, drawn after the response; never fails the step.
  // Not when these lines asked for one of both: that's this moment's picture (2026-10-26: both were drawn, of the same lines).
  const autoPicture = askedBoth ? false : await kickAutoPicture(db, adminId, { id: scene.id, chapter: scene.chapter, place: place ?? ctx.date?.setting ?? null, set_place, stage, lines, home: place_history.at(-1)?.home ?? null }, a, b);
  // `lines`, not next's: a narrated step's carry their prose, into the response and into a chapter filed below.
  let after: LoadedScene = {
    ...scene, ...next, lines, suggestions, whispers: nextWhispers, picture_note: note, undo: stack, beats: await chapterBeats(db, scene.id, scene.chapter),
    kept_steer: scene.kept_steer, roleplay: scene.roleplay,
  };
  // A full chapter: filed as a saved night, recapped, and the night runs straight on into the next one. What the close
  // changed goes with the step's undo, so a rewind takes it back too.
  if (lines.length >= CHAPTER_LINES) {
    const closed = await nextChapter(db, adminId, after, a, b);
    stack = [...stack.slice(0, -1), { ...undo, chapter_close: closed.undo }];
    await db.query(`update adult_scenes set undo = $2::jsonb where id = $1`, [scene.id, JSON.stringify(stack)]);
    after = { ...closed.scene, undo: stack };
  }
  // #1053: a step their own writer didn't write says who did, and why (lib/adult/writer-config.ts writerNote).
  const writer_note = writerNote(writers, { asked: writer, wrote: step.flags.fell_back_to ?? writer, theirs });
  return {
    ok: true,
    scene: publicScene(after),
    added: step.lines.length,
    held: step.flags.held,
    repeats: step.flags.repeats,
    dropped: step.flags.names_dropped + step.flags.alternation_dropped + step.flags.refused + (step.flags.whispers_said ?? 0) + (step.flags.wrong_speaker ?? 0),
    pictures,
    ...(picture_note ? { picture_note } : {}),
    ...(autoPicture || askedBoth ? { auto_picture: true } : {}),
    ...(writer_note ? { writer_note } : {}),
    // Said for a Direct steer only: a nudge is worked toward over a few steps, so "partly" after its first one is the
    // nudge doing its job, and a note every step would be noise (the flag is still logged for both).
    ...(steer && steerMode === "direct" && (step.flags.steer_followed === "partly" || step.flags.steer_followed === "no")
      ? { steer_unfollowed: { text: steer, mode: steerMode, followed: step.flags.steer_followed } }
      : {}),
  };
}

/** What a chapter's close knows for certain, for a recap the model couldn't write: which chapter, where it ended, how far it went. */
export type ChapterEnd = Pick<AdultScene, "chapter" | "place" | "set_place" | "stage">;

/**
 * The recap in the model's reply: its JSON, even inside a code fence or after a sentence (lib/adult/facts.ts jsonOf), cut
 * to RECAP_MAX and held to the two lines; else why it can't be used (said in the log, never the reply itself).
 */
export function recapFrom(raw: string): { recap: string } | { reason: string } {
  const j = jsonOf(raw);
  if (!j || typeof j !== "object") return { reason: "the reply had no JSON object in it" };
  const recap = (j as { recap?: unknown }).recap;
  if (typeof recap !== "string" || !recap.trim()) return { reason: "the reply's JSON had no recap in it" };
  const text = recap.trim().slice(0, RECAP_MAX);
  return checkAdultText({ recap: text }).ok ? { recap: text } : { reason: "the recap crossed one of the two lines" };
}

/** Where a recap says they ended up: "at Lexi's bedroom", "at the street", "outside the truck" (a place that says its own preposition). */
const atPlace = (label: string) =>
  /^(?:in|on|at|by|near|under|inside|outside|behind|against|beside|next to|across)\b/i.test(label) ? label : /^(?:the|a|an|his|her|their|my|your|our)\b|['’]/i.test(label) ? `at ${label}` : `at the ${label}`;

/** The text at most `max` long, its oldest sentences dropped first, so the newest stays. */
function keepNewest(text: string, max: number): string {
  if (text.length <= max) return text;
  const parts = text.split(/(?<=[.!?])\s+/);
  while (parts.length > 1 && parts.join(" ").length > max) parts.shift();
  return parts.join(" ").slice(-max);
}

/**
 * The recap when the model's can't be used (v2.2; Lexi × Dex on prod, 2026-10-22: chapter 2 was filed with chapter 1's
 * recap word for word, so chapter 3 began the foreplay again though they were in her bed): the one before, never left as
 * it was, with a sentence from the chapter's own record ("Later, at Lexi's bedroom, it went as far as sex."), the newest
 * kept under RECAP_MAX. A place that wouldn't pass the two lines is left out of it.
 */
export function recapFallback(before: string | null, end: Pick<ChapterEnd, "place" | "set_place" | "stage">): string {
  const where = end.set_place?.trim() || end.place?.trim() || null;
  const sentence = (at: string | null) => {
    const s = `${at ? `${atPlace(at)}, ` : ""}it went as far as ${STAGES[end.stage] ?? STAGES[0]}.`;
    return before ? `Later, ${s}` : `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
  };
  const said = where && checkAdultText({ recap: sentence(where) }).ok ? sentence(where) : sentence(null);
  return keepNewest(before ? `${before.trim()} ${said}` : said, RECAP_MAX);
}

/**
 * The running recap: the night so far, from the last recap and the chapter just finished. When the model's can't be used
 * (no answer, no JSON, nothing in it, or over the two lines) it says why in the log and falls back (recapFallback).
 */
export async function writeRecap(db: Db, a: Character | null, b: Character | null, before: string | null, lines: SceneLine[], end: ChapterEnd): Promise<string> {
  const nameOf = (who: "a" | "b") => (who === "a" ? a?.name : b?.name) ?? who;
  let reason: string;
  try {
    const raw = await (await adultModel(db)).complete(
      [
        { role: "system", content: "You keep the running recap of a private scene between two consenting adults, so a writer picking it up later remembers it." },
        {
          role: "user",
          content:
            (before ? `The recap so far:\n${before}\n\n` : "") +
            `The latest chapter:\n${lines.map((l) => `${nameOf(l.who)}: ${l.text}`).join("\n")}\n\n` +
            `Write the recap of the whole night so far in under 150 words: where they've been, what's happened between them and in what order, ` +
            `how each of them feels now, and any running jokes, pet names or promises. Plain facts, no quotes. Reply with a JSON object: {"recap": "..."}`,
        },
      ],
      { temperature: 0.3, maxTokens: 400 },
    );
    const got = recapFrom(raw);
    if ("recap" in got) return got.recap;
    reason = got.reason;
  } catch (err) {
    reason = `the model didn't answer (${err instanceof Error ? err.message.slice(0, 160) : "error"})`;
  }
  console.warn(`[after-dark] chapter ${end.chapter}'s recap: ${reason}; kept the last one and added where the chapter ended`);
  return recapFallback(before, end);
}

/**
 * Files a full chapter as a saved night and starts the next one, carrying the recap and the last few lines. Returns the
 * scene after it, and what it changed beyond the scene (the night, the PG notes before it, the facts) for a rewind.
 */
async function nextChapter<S extends AdultScene>(db: Db, ownerId: string, scene: S, a: Character | null, b: Character | null): Promise<{ scene: S; undo: ChapterUndo }> {
  const recap = await writeRecap(db, a, b, scene.recap, scene.lines, scene);
  const nightId = crypto.randomUUID();
  await db.query(
    `insert into adult_nights (id, owner_id, character_a, character_b, lines, place, stage, date_setting, date_venue, set_place, chapter, recap, moves, place_history, outfits)
     values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14::jsonb, (select outfits from adult_scenes where id = $15))`,
    [
      nightId,
      ownerId,
      scene.a.id,
      scene.b.id,
      JSON.stringify(scene.lines),
      scene.place,
      scene.stage,
      scene.date?.setting ?? null,
      scene.date?.venue ?? null,
      scene.set_place,
      scene.chapter,
      recap,
      JSON.stringify(scene.moves),
      JSON.stringify(scene.place_history),
      scene.id,
    ],
  );
  // The lines' thumbs (lib/line-feedback.ts) and the steps that wrote them (lib/adult/steps.ts) go with them to the
  // saved night, before the scene's lines are cleared.
  await moveLineFeedback(db, scene.id, nightId);
  await fileSteps(db, scene.id, scene.chapter, nightId);
  // The chapter's moments go with it, and those never pictured are drawn now (lib/adult/beats.ts).
  await fileBeats(db, scene.id, scene.chapter, nightId);
  // The PG notes as they were, so a rewind of the step that closed this chapter can put them back.
  const notes = await notesBetween(db, scene.a.id, scene.b.id, ownerId);
  await rememberAfterDark(db, ownerId, a, b, recap, scene.lines);
  // A night that continued an overnight date has a chapter behind it: the show gets its one fact, ids and a time
  // (lib/adult/overnight.ts). Never holds up the chapter.
  await tellShowNightsOver(db, { ownerId, pair: [scene.a.id, scene.b.id] }).catch(() => 0);
  // The chapter's concrete facts, for the scene prompt from now on (lib/adult/facts.ts; After Dark only).
  const facts = await rememberFactsChange(db, ownerId, a, b, scene.lines);
  // What the night left each side (its recap, its facts), in After Dark's own room for this viewer (lib/adult/episodes.ts).
  await syncNights(db, ownerId, a, b);
  const prev_tail = scene.lines.slice(-PREV_TAIL);
  // The stage's line count carries over, so the pacing doesn't restart with the chapter. Moves are counted per chapter;
  // where the night has been carries on.
  const stage_from = scene.stage_from - scene.lines.length;
  const chapter = scene.chapter + 1;
  await db.query(`update adult_scenes set lines = '[]'::jsonb, prev_tail = $2::jsonb, chapter = $3, recap = $4, stage_from = $5, moves = '[]'::jsonb, updated_at = now() where id = $1`, [
    scene.id,
    JSON.stringify(prev_tail),
    chapter,
    recap,
    stage_from,
  ]);
  return { scene: { ...scene, lines: [], prev_tail, chapter, recap, stage_from, moves: [], beats: [] }, undo: { night_id: nightId, notes, facts } };
}

/** Why the place can't be changed yet: the two of them settled it by text. */
export const plannedMessage = (scene: Pick<AdultScene, "a" | "b" | "planned">): string =>
  `${scene.a.name.split(/\s+/)[0]} and ${scene.b.name.split(/\s+/)[0]} decided on ${scene.planned?.place ?? "where to go"} by text, so the night starts there. Pick a roleplay if you like; once they're there, you can take them somewhere else.`;

/**
 * Set the scene (David, 2026-10-19: "set the venue to any scene… for 1 token", paid by the caller): the scene jumps to
 * the place typed, its set is drawn if it has none, and the next lines open on arriving there. Held to the two lines.
 */
export async function setSceneTo(db: Db, ownerId: string, x: string, y: string, place: string): Promise<{ ok: true; scene: AdultScene; auto_picture?: boolean } | { ok: false; status: number; message: string }> {
  const label = place.trim().replace(/\s+/g, " ").slice(0, SET_SCENE_MAX);
  if (!label) return { ok: false, status: 400, message: "Say where to take them." };
  const placeCheck = checkAdultText({ place: label });
  if (!placeCheck.ok) return { ok: false, status: 422, message: `That place crosses one of the lines that never move (${linesCrossed(placeCheck)}).` };
  const loaded = await loadScene(db, ownerId, x, y);
  if (!loaded) return { ok: false, status: 404, message: "Pick two characters who are in after dark." };
  if (loaded.planned) return { ok: false, status: 409, message: plannedMessage(loaded) };
  const scene = loaded;
  // A name typed without its apostrophe ("Lexis bedroom") gets it back (lib/adult/craft.ts possessiveNames).
  const named = possessiveNames(label, { a: scene.a.name, b: scene.b.name }) ?? label;
  const set_place = named.slice(0, 40);
  // A paid cut is a move nobody has to agree to, and it doesn't count against the chapter's moves.
  const place_history = [...scene.place_history, { place: named, set: set_place, home: null, chapter: scene.chapter }];
  const moves: MoveLog[] = [...scene.moves, { chapter: scene.chapter, at: scene.lines.length, from: scene.set_place ?? scene.place, to: set_place, taken: true, reason: "set_scene" }];
  // A cut is a paid jump nobody rewinds past (the steps before it can't be taken back), and the last step's suggestions
  // were for where they were: the plain held ones for the new place until the next step suggests again (#1136: "the
  // Flirt, Spicy and Surprise me chips were missing", after a cut they were none).
  const suggestions = await heldAgain(db, { ...scene, place: named, set_place, place_history }, limitsOf(scene), [], { orPlain: true });
  await db.query(
    `update adult_scenes set place = $2, set_place = $3, cut_to = $2, place_history = $4::jsonb, moves = $5::jsonb, suggestions = $6::jsonb, undo = '[]'::jsonb, updated_at = now() where id = $1`,
    [scene.id, named, set_place, JSON.stringify(place_history), JSON.stringify(moves.slice(-40)), JSON.stringify(suggestions)],
  );
  await ensureSet(db, set_place);
  await logStep(db, ownerId, { a: scene.a.id, b: scene.b.id }, scene.id, {
    kind: "set_scene", direction: named, steer_mode: null, status: "ok", http: null, message: null, chapter: scene.chapter,
    line_from: null, line_to: null, added: 0, dropped: [], flags: null,
  });
  // A picture of them at the new place (lib/adult/auto-pictures.ts), once a chapter per place; never fails the cut.
  const [ca, cb] = await Promise.all([loadCharacter(db, scene.a.id), loadCharacter(db, scene.b.id)]);
  const autoPicture = await kickAutoPicture(db, ownerId, { id: scene.id, chapter: scene.chapter, place: named, set_place, stage: scene.stage, lines: scene.lines, ownerSet: true }, ca, cb);
  return { ok: true, scene: publicScene({ ...scene, place: named, set_place, cut_to: named, place_history, moves, suggestions, undo: [] }), ...(autoPicture ? { auto_picture: true } : {}) };
}

export type RewindResult = { ok: true; scene: AdultScene; given: Given; rewound: number } | { ok: false; status: number; message: string };

/**
 * Rewind (David, 2026-10-22): the scene goes back one step, to its lines, stage, place, set, suggestions and whispers as
 * they were before it, and nothing the step caused stays behind:
 *  - the facts its lines cited get their uses and last use back;
 *  - when it filled the chapter, the chapter's close is taken back too: the saved night it was filed as goes (its lines
 *    come back to the scene, with their votes and steps), the PG notes are put back as they were, and the facts it
 *    extracted go while the ones it dropped to make room come back;
 *  - votes on its lines go with them (the line numbers will be a redo's);
 *  - its log entry stays, marked rewound with the lines it wrote, and the rewind is logged as a step of its own.
 * A step's pictures stay in the gallery (they were made and checked). Start over and Set the scene clear the stack, so
 * a rewind never undoes either. Free: only a redo's new step counts for the month.
 */
export async function rewindScene(db: Db, ownerId: string, x: string, y: string, opts: { forRedo?: boolean } = {}): Promise<RewindResult> {
  const scene = await loadScene(db, ownerId, x, y);
  if (!scene) return { ok: false, status: 404, message: "Pick two characters who are in after dark." };
  const top = scene.undo.at(-1);
  if (!top) return { ok: false, status: 409, message: "There's no step to rewind: Start over and Set the scene can't be taken back." };
  const { before } = top;
  let lines: SceneLine[];
  let gone: SceneLine[];
  if (top.chapter_close) {
    const close = top.chapter_close;
    const night = (await db.query<{ lines: SceneLine[] }>(`select lines from adult_nights where id = $1 and owner_id = $2`, [close.night_id, ownerId])).rows[0];
    if (!night) return { ok: false, status: 409, message: "The chapter that step closed isn't among their nights any more, so it can't be rewound." };
    const filed = night.lines ?? [];
    lines = filed.slice(0, before.line_count);
    gone = filed.slice(before.line_count);
    // The chapter's close, taken back: the votes and steps come home before the night goes.
    await moveLineFeedback(db, close.night_id, scene.id);
    await unfileSteps(db, close.night_id);
    await db.query(`delete from adult_nights where id = $1 and owner_id = $2`, [close.night_id, ownerId]);
    await restoreNotes(db, scene.a.id, scene.b.id, close.notes, ownerId);
    await undoFacts(db, ownerId, close.facts);
    await syncNights(db, ownerId, scene.a, scene.b);
  } else {
    lines = scene.lines.slice(0, before.line_count);
    gone = scene.lines.slice(before.line_count);
  }
  await restoreFactUses(db, top.bumped);
  // The moments past the lines kept are gone too; a chapter's close taken back brings its own home first.
  await rewindBeats(db, scene.id, top.chapter_close ? before.chapter : scene.chapter, lines.length, top.chapter_close?.night_id ?? null);
  // Votes on lines that are gone would land on whatever is written there next.
  await db.query(`delete from line_feedback where kind = 'after_dark' and ref_id = $1 and line_index >= $2`, [scene.id, lines.length]).catch(() => {});
  if (top.step_id) await markRewound(db, top.step_id, publicLines(gone));
  const undo = scene.undo.slice(0, -1);
  await logStep(db, ownerId, { a: scene.a.id, b: scene.b.id }, scene.id, {
    kind: "rewind", direction: top.given.direction, steer_mode: top.given.direction ? top.given.steer_mode : null, status: "ok", http: null,
    message: `took back ${gone.length} line${gone.length === 1 ? "" : "s"}${opts.forRedo ? ", to write them again" : ""}`, chapter: before.chapter,
    line_from: null, line_to: null, added: 0, dropped: [], flags: null,
  });
  // Only a chapter's close changes the chapter, its recap and the lines carried over: a step that didn't close one leaves
  // them as they are now (a recap edited since stays edited).
  const chapterBack = top.chapter_close ? { chapter: before.chapter, recap: before.recap, prev_tail: before.prev_tail } : { chapter: scene.chapter, recap: scene.recap, prev_tail: scene.prev_tail };
  // The kept steer and the roleplay's turns as they were before the step (a step kept before them leaves both as they are).
  const keptBack = "kept_steer" in before ? keptSteerOf(before.kept_steer, chapterBack.chapter) : (scene.kept_steer ?? null);
  const playedBack = typeof before.roleplay_played === "number" ? before.roleplay_played : (scene.roleplay?.played ?? 0);
  const roleplayBack = scene.roleplay ? { ...scene.roleplay, ...(playedBack ? { played: playedBack } : { played: undefined }) } : scene.roleplay;
  const restored: LoadedScene = {
    ...scene, lines, ...chapterBack, place: before.place, stage: before.stage, stage_from: before.stage_from, set_place: before.set_place, cut_to: before.cut_to,
    place_history: before.place_history, moves: before.moves, picture_note: before.picture_note, suggestions: [], whispers: storedWhispers(before.whispers), undo,
    kept_steer: keptBack, roleplay: roleplayBack,
  };
  restored.beats = await chapterBeats(db, scene.id, restored.chapter);
  // The suggestions it had then, held to the limits as they are now.
  restored.suggestions = await heldAgain(db, restored, limitsOf(scene), storedSuggestions(before.suggestions));
  await db.query(
    `update adult_scenes set lines = $2::jsonb, prev_tail = $3::jsonb, place = $4, stage = $5, stage_from = $6, set_place = $7, cut_to = $8, chapter = $9, recap = $10,
            place_history = $11::jsonb, moves = $12::jsonb, picture_note = $13, suggestions = $14::jsonb, whispers = $15::jsonb, undo = $16::jsonb, kept_steer = $17::jsonb,
            roleplay = case when roleplay is null then null else jsonb_set(roleplay, '{played}', to_jsonb($18::int)) end, updated_at = now() where id = $1`,
    [
      scene.id, JSON.stringify(lines), JSON.stringify(restored.prev_tail), restored.place, restored.stage, restored.stage_from, restored.set_place, restored.cut_to, restored.chapter,
      restored.recap, JSON.stringify(restored.place_history), JSON.stringify(restored.moves), restored.picture_note, JSON.stringify(restored.suggestions), JSON.stringify(restored.whispers),
      JSON.stringify(undo), keptBack ? JSON.stringify(keptBack) : null, playedBack,
    ],
  );
  return { ok: true, scene: publicScene(restored), given: top.given, rewound: gone.length };
}

/**
 * Redo: rewinds the last step and writes it again, with the same steer, the same strength and the same whisper. The new
 * step counts for the month like any other (checked before anything is taken back).
 */
export async function redoScene(db: Db, ownerId: string, x: string, y: string): Promise<ContinueResult> {
  const capped = await overCap(db, ownerId, "writes");
  if (capped) return { ok: false, status: 429, message: capped };
  // The step's steer and whisper, held to the limits as they are now, before anything is taken back.
  const scene = await loadScene(db, ownerId, x, y);
  const given = scene?.undo.at(-1)?.given;
  if (scene && given) {
    const refused = limitRefusal("steer", given.direction, scene) ?? limitRefusal("whisper", given.whisper?.text ?? null, scene);
    if (refused) return { ok: false, status: 422, message: `Redo would send the same again, and the limits have changed since: ${refused}` };
  }
  const back = await rewindScene(db, ownerId, x, y, { forRedo: true });
  if (!back.ok) return back;
  const r = await continueScene(db, ownerId, x, y, back.given.direction, back.given.steer_mode, { whisper: back.given.whisper, redo: true, keepSteer: back.given.keep === true });
  return r.ok ? r : { ...r, message: `The step was taken back, but the new take didn't come through: ${r.message}` };
}

/** Forgets a whisper still running, before its steps are up. */
export async function forgetWhisper(db: Db, ownerId: string, x: string, y: string, who: "a" | "b"): Promise<AdultScene | null> {
  const scene = await loadScene(db, ownerId, x, y);
  if (!scene) return null;
  const whispers: Whispers = { ...scene.whispers };
  delete whispers[who];
  await db.query(`update adult_scenes set whispers = $2::jsonb, updated_at = now() where id = $1`, [scene.id, JSON.stringify(whispers)]);
  return publicScene({ ...scene, whispers });
}

/** Lets go of the Direct steer kept for the chapter (KeptSteer): the next steps are steered by whatever's sent with them. */
export async function forgetSteer(db: Db, ownerId: string, x: string, y: string): Promise<AdultScene | null> {
  const scene = await loadScene(db, ownerId, x, y);
  if (!scene) return null;
  await db.query(`update adult_scenes set kept_steer = null, updated_at = now() where id = $1`, [scene.id]);
  return publicScene({ ...scene, kept_steer: null });
}

/**
 * The last step's suggestions held again, to the limits as they are now and the scene as it stands (after the limits
 * change, or a rewind brings back older ones): one that no longer passes is replaced like any other. None stays none.
 */
async function heldAgain(db: Db, scene: LoadedScene, limits: PairLimits, suggestions: readonly Suggestion[], opts: { orPlain?: boolean } = {}): Promise<Suggestion[]> {
  // `orPlain`: none becomes the plain held ones for the scene as it stands (#1136: a 📍 cut left no chips to press).
  if (!suggestions.length && !opts.orPlain) return [];
  const cap = INTENSITY[limits.intensity].maxStage;
  const where = scene.set_place ?? scene.place ?? scene.date?.setting ?? null;
  return suggestionsFor(Object.fromEntries(suggestions.map((x) => [x.heat, x.text])), {
    stage: scene.stage,
    maxStage: Math.min(cap, scene.stage + 1),
    publicPlace: isPublicPlace(where, scene.place_history.at(-1)?.home ?? null),
    names: { a: scene.a.name, b: scene.b.name },
    cast: await castNames(db, [scene.a.id, scene.b.id]),
    limit: (text) => limitsHit(text, limits),
  }).suggestions;
}

export type LimitsInput = { intensity?: string; hard_nos?: { chips?: string[]; own?: string[] } };

/**
 * Sets the viewer's limits for a pair (lib/adult/limits.ts): the intensity and the hard nos, per owner and pair (they
 * outlive Start over). The viewer's own hard nos are held to the two lines like anything typed, OWN_MAX of OWN_LEN
 * characters at most. The last step's suggestions are held to the new limits at once.
 *
 * Hard nos are "sex life" data (GDPR Art. 9): saving any needs the person's consent (`consent: true` now, or given
 * before: lib/adult/profile.ts hasProfileConsent), else nothing at all is stored, the intensity included. Clearing them
 * needs none.
 */
export async function saveLimits(
  db: Db,
  ownerId: string,
  x: string,
  y: string,
  input: LimitsInput,
  opts: { consent?: boolean } = {},
): Promise<{ ok: true; scene: AdultScene } | { ok: false; status: number; message: string; consent_required?: true }> {
  const scene = await loadScene(db, ownerId, x, y);
  if (!scene) return { ok: false, status: 404, message: "Pick two characters who are in after dark." };
  const intensity = input.intensity === undefined ? scene.intensity : intensityOf(input.intensity);
  let hard_nos = scene.hard_nos;
  if (input.hard_nos) {
    const seen = new Set<string>();
    const own = (input.hard_nos.own ?? []).map((o) => o.replace(/\s+/g, " ").trim()).filter((o) => o && !seen.has(o.toLowerCase()) && seen.add(o.toLowerCase()));
    if (own.length > OWN_MAX) return { ok: false, status: 400, message: `Up to ${OWN_MAX} of your own hard nos.` };
    const long = own.find((o) => o.length > OWN_LEN);
    if (long) return { ok: false, status: 400, message: `Keep each hard no to ${OWN_LEN} characters ("${long.slice(0, 20)}…").` };
    if (own.some((o) => !checkAdultText({ limit: o }).ok)) {
      return { ok: false, status: 422, message: "One of those crosses the two lines (nobody under 18, no real people): they already never happen, so there's no need to list them." };
    }
    hard_nos = storedHardNos({ chips: input.hard_nos.chips ?? [], own });
    if (hasHardNos(hard_nos) && opts.consent !== true && !(await hasProfileConsent(db, ownerId))) return consentRefusal();
  }
  // When hard nos were sent: consented now if there are any, nothing to consent to if they were cleared.
  const consented = input.hard_nos ? hasHardNos(hard_nos) : null;
  const limits: PairLimits = { intensity, hard_nos };
  const suggestions = await heldAgain(db, scene, limits, scene.suggestions);
  await db.query(
    `update adult_scenes set intensity = $2, hard_nos = $3::jsonb, suggestions = $4::jsonb, updated_at = now(),
       hard_nos_consented_at = case when $5::boolean is null then hard_nos_consented_at when $5::boolean then now() else null end
     where id = $1`,
    [scene.id, intensity, JSON.stringify(hard_nos), JSON.stringify(suggestions), consented],
  );
  return { ok: true, scene: publicScene({ ...scene, intensity, hard_nos, suggestions }) };
}

// ---------------------------------------------------------------------------------------------------------------------
// Scenarios, turn-ons and framing (David, 2026-10-22)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Start a night from a scenario (lib/adult/scenarios.ts): the night that ran is filed as Start over files it, they're put
 * in the scenario's place (setSceneTo: the first lines open on arriving there), the stage starts where the scenario does
 * (never past the pair's intensity), the premise stays on the scene for every step of the night, and the first lines are
 * written with the opening as a Nudge, so the pacing, the public-place cap, the intensity and the hard nos all hold from
 * the first line. Nothing is filed when the scenario runs into the viewer's limits, or the month's steps are used up.
 * Free: the places are a fixed few, each drawn once for everyone.
 */
export async function startScenario(db: Db, ownerId: string, x: string, y: string, id: string): Promise<ContinueResult & { placed?: AdultScene }> {
  const sc = scenarioById(id);
  if (!sc) return { ok: false, status: 404, message: "There's no such scenario." };
  const before = await loadScene(db, ownerId, x, y);
  if (!before) return { ok: false, status: 404, message: "Pick two characters who are in after dark." };
  if (before.planned) return { ok: false, status: 409, message: plannedMessage(before) };
  // Curated and reviewed, and checked again here so an edit to the list can never slip past the lines.
  if (!checkAdultText({ title: sc.title, premise: sc.premise, place: sc.place, opening: sc.opening }).ok) return { ok: false, status: 422, message: "That scenario crosses one of the lines." };
  const refused = limitRefusal("steer", `${sc.premise} ${sc.opening}`, { ...before, stage: sc.stage });
  if (refused) return { ok: false, status: 422, message: refused.replace(/^That steer/, "That scenario") };
  const capped = await overCap(db, ownerId, "writes");
  if (capped) return { ok: false, status: 429, message: capped };
  await resetScene(db, ownerId, x, y);
  const placed = await setSceneTo(db, ownerId, x, y, sc.place);
  if (!placed.ok) return placed;
  const stage = Math.min(sc.stage, INTENSITY[before.intensity].maxStage);
  await db.query(`update adult_scenes set stage = $2, stage_from = 0, scenario = $3, updated_at = now() where id = $1`, [placed.scene.id, stage, sc.id]);
  const r = await continueScene(db, ownerId, x, y, sc.opening, "nudge");
  if (r.ok) return r;
  // Filed and placed, but the first lines didn't come: the page shows them there, ready for Write.
  return { ...r, placed: (await openScene(db, ownerId, x, y)) ?? undefined };
}

/** Sets how the viewer frames the pair (lib/adult/profile.ts FRAMINGS), or clears it (null). Per owner and pair. */
export async function saveFraming(db: Db, ownerId: string, x: string, y: string, framing: string | null): Promise<AdultScene | null> {
  const scene = await loadScene(db, ownerId, x, y);
  if (!scene) return null;
  const value = framing === null ? null : framingOf(framing);
  await db.query(`update adult_scenes set framing = $2, updated_at = now() where id = $1`, [scene.id, value]);
  return publicScene({ ...scene, framing: value });
}

/**
 * The night's roleplay (lib/adult/roleplays.ts), or none: stored with the chapter it was picked in, and carried through
 * the later ones (loadScene). `swap` gives the second character the first role. `opening` is which of its card's three openings the next lines play.
 */
export async function setRoleplay(db: Db, ownerId: string, x: string, y: string, pick: { id: string; swap?: boolean; opening?: number } | null): Promise<AdultScene | null> {
  const scene = await loadScene(db, ownerId, x, y);
  if (!scene) return null;
  // One of the show's roleplays, or one of this owner's own (never someone else's).
  const known = pick ? Boolean(roleplayById(pick.id)) || Boolean(await ownRoleplay(db, ownerId, pick.id)) : false;
  // Which of its card's openings (lib/scene-cards.ts): only one of the show's has a card, and none sent is the first.
  const opening = pick && roleplayById(pick.id)?.card && (pick.opening === 1 || pick.opening === 2) ? pick.opening : null;
  // The picker sends the running roleplay again with every move: the same one, opening the same way, has already
  // opened, so it keeps where it was picked and its opening isn't played a second time at the new place.
  const now = scene.roleplay;
  const running = Boolean(pick && now && now.id === pick.id && now.swap === (pick.swap === true) && (now.opening ?? 0) === (opening ?? 0));
  const at = running ? (now?.at ?? 0) : scene.lines.length;
  // The same one still running keeps how many of its story's turns have played; a new one starts its story over.
  const value = pick && known ? { id: pick.id, swap: pick.swap === true, ...(opening ? { opening } : {}), at, ...(running && now?.played ? { played: now.played } : {}) } : null;
  await db.query(`update adult_scenes set roleplay = $2::jsonb, updated_at = now() where id = $1`, [scene.id, value ? JSON.stringify({ ...value, chapter: scene.chapter }) : null]);
  return publicScene({ ...scene, roleplay: value });
}

/** Each one's turn-ons as the viewer may see them: only a character whose profile they may set (theirs, or an admin's house cast). */
export type ProfileView = { a: { editable: boolean; turn_ons: TurnOnId[] }; b: { editable: boolean; turn_ons: TurnOnId[] } };

export async function profileView(db: Db, viewer: string, x: string, y: string): Promise<ProfileView | null> {
  const pair = await eligiblePair(db, viewer, x, y);
  if (!pair) return null;
  const side = async (id: string) => {
    const editable = await mayEditProfile(db, viewer, id);
    return { editable, turn_ons: editable ? await turnOnsOf(db, id) : [] };
  };
  const [a, b] = await Promise.all([side(pair[0]), side(pair[1])]);
  return { a, b };
}

// ---------------------------------------------------------------------------------------------------------------------
// Memory you can see and edit (David, 2026-10-22)
// ---------------------------------------------------------------------------------------------------------------------

/** What each of them remembers about the other, as the viewer sees and edits it. Owner-scoped. */
export type MemoryView = {
  /** Each one's PG note about the other (lib/adult/memory.ts): it reaches their public dates and texts. */
  notes: { a: string | null; b: string | null };
  /** The facts each remembers about the other (lib/adult/facts.ts), newest first. */
  facts: { id: string; of: "a" | "b"; kind: string; fact: string; quote: string | null; uses: number }[];
  /** The night's running recap so far (the prompt's "Earlier tonight"). */
  recap: string | null;
  /** With none yet tonight (a new night, after Start over): the last saved night's recap, as it was filed. */
  last_night: string | null;
};

/** The pair's memory for this viewer: only what their own nights wrote. Null for any pair outside their After Dark. */
export async function memoryView(db: Db, ownerId: string, x: string, y: string): Promise<MemoryView | null> {
  const scene = await loadScene(db, ownerId, x, y);
  if (!scene) return null;
  const [notes, facts, lastNight] = await Promise.all([
    ownNotes(db, ownerId, scene.a.id, scene.b.id),
    loadPairFacts(db, ownerId, scene.a.id, scene.b.id),
    scene.recap
      ? Promise.resolve(null)
      : db
          .query<{ recap: string | null }>(
            `select recap from adult_nights where owner_id = $1 and character_a = $2 and character_b = $3 and recap is not null order by created_at desc limit 1`,
            [ownerId, scene.a.id, scene.b.id],
          )
          .then((r) => r.rows[0]?.recap ?? null),
  ]);
  return {
    notes: { a: notes.find((n) => n.character_id === scene.a.id)?.note ?? null, b: notes.find((n) => n.character_id === scene.b.id)?.note ?? null },
    facts: facts
      .slice()
      .reverse()
      .map((f) => ({ id: f.id, of: f.character_id === scene.a.id ? ("a" as const) : ("b" as const), kind: f.kind, fact: f.fact, quote: f.quote, uses: f.uses })),
    recap: scene.recap,
    last_night: lastNight,
  };
}

export type MemoryEdit = { kind: "note"; of: "a" | "b"; text: string | null } | { kind: "fact"; id: string; text: string | null } | { kind: "recap"; text: string | null };

/**
 * Edits or deletes one thing they remember (text null deletes it): a PG note (held to the show's own check as well as
 * the two lines, since it reaches their public dates and texts), a fact, or the night's recap (the two lines). Only the
 * viewer's own: another person's notes and facts are never touched.
 */
export async function editMemory(
  db: Db,
  ownerId: string,
  x: string,
  y: string,
  edit: MemoryEdit,
): Promise<{ ok: true; memory: MemoryView; scene: AdultScene } | { ok: false; status: number; message: string }> {
  const scene = await loadScene(db, ownerId, x, y);
  if (!scene) return { ok: false, status: 404, message: "Pick two characters who are in after dark." };
  const text = edit.text === null ? null : edit.text.replace(/\s+/g, " ").trim();
  if (text !== null && !text) return { ok: false, status: 400, message: "Write something, or delete it instead." };
  const memoryCheck = text === null ? { ok: true as const } : checkAdultText({ memory: text });
  if (!memoryCheck.ok) return { ok: false, status: 422, message: `That crosses one of the lines that never move (${linesCrossed(memoryCheck)}).` };
  let recap = scene.recap;
  if (edit.kind === "note") {
    const [self, other] = edit.of === "a" ? [scene.a.id, scene.b.id] : [scene.b.id, scene.a.id];
    const r = await setOwnNote(db, ownerId, self, other, text);
    if (!r.ok) return r;
  } else if (edit.kind === "fact") {
    const r = await editOwnFact(db, ownerId, [scene.a.id, scene.b.id], edit.id, text);
    if (!r.ok) return r;
  } else {
    if (text !== null && text.length > RECAP_MAX) return { ok: false, status: 400, message: `Keep the recap to ${RECAP_MAX} characters.` };
    recap = text;
    await db.query(`update adult_scenes set recap = $2, updated_at = now() where id = $1`, [scene.id, recap]);
  }
  const memory = await memoryView(db, ownerId, x, y);
  return { ok: true, memory: memory!, scene: publicScene({ ...scene, recap }) };
}

/** A finished scene, kept to play back (adult_nights). */
export type AdultNight = { id: string; lines: SceneLine[]; place: string | null; stage: number; date_setting: string | null; date_venue: string | null; set_place: string | null; chapter: number | null; created_at: string };

/** The pair's saved nights for this person, newest first. */
export async function listNights(db: Db, ownerId: string, x: string, y: string): Promise<AdultNight[]> {
  const pair = await eligiblePair(db, ownerId, x, y);
  if (!pair) return [];
  const { rows } = await db.query<AdultNight>(
    `select id, lines, place, stage, date_setting, date_venue, set_place, chapter, created_at from adult_nights where owner_id = $1 and character_a = $2 and character_b = $3 order by created_at desc limit 50`,
    [ownerId, ...pair],
  );
  return rows.map((r) => ({ ...r, lines: publicLines(r.lines ?? []).map((l) => ({ ...l, text: dropForeignActions(l.text) })), created_at: new Date(r.created_at).toISOString() }));
}

/** One line with its private notes, for an admin reading why it was written. */
/** `step`: which of `steps` wrote the line (null for lines from before steps were logged, 2026-10-22). */
export type LineNote = { i: number; who: string; text: string; why: string | null; memory: string | null; moved_to: string | null; facts: string[] | null; step: number | null };
export type SceneNotes = {
  a: { id: string; name: string };
  b: { id: string; name: string };
  current: {
    chapter: number;
    place: string | null;
    set_place: string | null;
    /** The chapter's roleplay, as the writer was given it: who plays whom and its premise, with their names. */
    roleplay: { id: string; title: string; roles: string | null; premise: string } | null;
    place_history: PlaceStop[];
    moves: MoveLog[];
    steps: StepRow[];
    lines: LineNote[];
    written_by: WrittenBy;
  };
  nights: { id: string; chapter: number | null; created_at: string; set_place: string | null; moves: MoveLog[] | null; steps: StepRow[]; lines: LineNote[]; written_by: WrittenBy }[];
};

/** The chapter's roleplay as the transcript shows it: its title, who plays whom, and its premise in their names. */
function roleplayNote(rp: Roleplay | null, pick: { id: string; swap: boolean } | null, names: { a: string; b: string }): SceneNotes["current"]["roleplay"] {
  if (!rp || !pick) return null;
  const first = (n: string) => n.split(/\s+/)[0];
  const [x, y] = (pick!.swap ? [names.b, names.a] : [names.a, names.b]).map(first);
  return { id: rp.id, title: rp.title, roles: rolesLine(rp, { a: first(names.a), b: first(names.b) }, pick!.swap), premise: rp.premise.replaceAll("{a}", x).replaceAll("{b}", y) };
}

const notesOf = (lines: readonly SceneLine[], names: { a: string; b: string }, steps: readonly StepRow[] = []): LineNote[] => {
  const by = stepIndexOf(steps, lines.length);
  return lines.map((l, i) => ({ i, who: l.who === "a" ? names.a : names.b, text: l.text, why: l.why ?? null, memory: l.memory ?? null, moved_to: l.moved_to ?? null, facts: l.fact_ids ?? null, step: by[i] }));
};

/**
 * Every line of the pair's scene and saved nights with its private "why" and "memory" (David, 2026-10-21), for the
 * admin's JSON export (/api/admin/after-dark/why). Lines from before the notes existed have nulls. Null for any other pair.
 */
export async function sceneNotes(db: Db, ownerId: string, x: string, y: string): Promise<SceneNotes | null> {
  const scene = await loadScene(db, ownerId, x, y);
  if (!scene) return null;
  const names = { a: scene.a.name, b: scene.b.name };
  const { rows } = await db.query<{ id: string; chapter: number | null; created_at: string; set_place: string | null; moves: MoveLog[] | null; lines: SceneLine[] }>(
    `select id, chapter, created_at, set_place, moves, lines from adult_nights where owner_id = $1 and character_a = $2 and character_b = $3 order by created_at desc limit 50`,
    [ownerId, scene.a.id, scene.b.id],
  );
  // What was asked at each step, and what came of it or the error (lib/adult/steps.ts); and which model wrote each chapter.
  const [steps, history, ca, cb] = await Promise.all([stepsOf(db, ownerId, scene.a.id, scene.b.id), textModelHistory(db), loadCharacter(db, scene.a.id), loadCharacter(db, scene.b.id)]);
  // A move's label is the set's name ("his apartment"), put right for who they are, and whose home it is when it's one.
  const pronouns = { a: ca?.pronouns, b: cb?.pronouns };
  const homeAt = (set: string | null) => scene.place_history.find((h) => h.set === set)?.home ?? null;
  const label = (to: string | null) => (to ? (repairPlacePronouns(to, pronouns, names, homeAt(to)).text ?? to) : to);
  const moves = scene.moves.map((m) => ({ ...m, from: label(m.from), to: label(m.to) ?? m.to }));
  const wrote = (s: readonly StepRow[]) => s.filter((x) => x.kind === "write" && x.status === "ok" && !x.rewound);
  // The show's roleplay, or one of the owner's own (lib/studio/library.ts), as the writer was given it.
  const rid = scene.roleplay?.id ?? null;
  const chapterRoleplay = rid ? (roleplayById(rid) ?? (await ownRoleplay(db, ownerId, rid).catch(() => null))) : null;
  return {
    a: scene.a,
    b: scene.b,
    current: {
      chapter: scene.chapter, place: scene.place, set_place: scene.set_place, roleplay: roleplayNote(chapterRoleplay, scene.roleplay ?? null, names), place_history: scene.place_history, moves,
      steps: steps.running, lines: notesOf(scene.lines, names, steps.running), written_by: writtenBy(wrote(steps.running), new Date().toISOString(), history),
    },
    nights: rows.map((r) => {
      const own = steps.byNight.get(r.id) ?? [];
      const at = new Date(r.created_at).toISOString();
      return { ...r, created_at: at, steps: own, lines: notesOf(r.lines ?? [], names, own), written_by: writtenBy(wrote(own), at, history) };
    }),
  };
}

/** Starts the pair's scene again from the top, saving the one that ran as a night to play back. */
export async function resetScene(db: Db, adminId: string, x: string, y: string): Promise<void> {
  const pair = await eligiblePair(db, adminId, x, y);
  if (!pair) return;
  const scene = await loadScene(db, adminId, ...pair);
  if (scene?.lines.length) {
    const [ca, cb] = await Promise.all([loadCharacter(db, scene.a.id), loadCharacter(db, scene.b.id)]);
    await rememberAfterDark(db, adminId, ca, cb, scene.recap, scene.lines);
    // The night's concrete facts, for the scene prompt from now on (lib/adult/facts.ts; After Dark only).
    await rememberFacts(db, adminId, ca, cb, scene.lines);
    const nightId = crypto.randomUUID();
    await db.query(
      `insert into adult_nights (id, owner_id, character_a, character_b, lines, place, stage, date_setting, date_venue, set_place, chapter, recap, moves, place_history, outfits)
       values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14::jsonb, (select outfits from adult_scenes where id = $15))`,
      [nightId, adminId, ...pair, JSON.stringify(scene.lines), scene.place, scene.stage, scene.date?.setting ?? null, scene.date?.venue ?? null, scene.set_place, scene.chapter, scene.recap, JSON.stringify(scene.moves), JSON.stringify(scene.place_history), scene.id],
    );
    await syncNights(db, adminId, ca, cb);
    // The lines' thumbs (lib/line-feedback.ts) and their steps (lib/adult/steps.ts) go with them to the saved night.
    await moveLineFeedback(db, scene.id, nightId);
    await fileSteps(db, scene.id, scene.chapter, nightId);
    // Its moments too, and those never pictured are drawn now (lib/adult/beats.ts).
    await fileBeats(db, scene.id, scene.chapter, nightId);
    // A night that continued an overnight date is filed: the show gets its one fact, ids and a time (lib/adult/overnight.ts).
    await tellShowNightsOver(db, { ownerId: adminId, pair }).catch(() => 0);
  } else if (scene) {
    await clearBeats(db, scene.id);
  }
  if (scene) {
    await logStep(db, adminId, { a: pair[0], b: pair[1] }, scene.id, {
      kind: "reset", direction: null, steer_mode: null, status: "ok", http: null, message: null, chapter: 1, line_from: null, line_to: null, added: 0, dropped: [], flags: null,
    });
  }
  await db.query(
    `update adult_scenes set lines = '[]'::jsonb, place = null, stage = 0, stage_from = 0, picture_note = null, set_place = null, cut_to = null, chapter = 1, recap = null, prev_tail = '[]'::jsonb, place_history = '[]'::jsonb, moves = '[]'::jsonb,
            suggestions = '[]'::jsonb, whispers = '{}'::jsonb, undo = '[]'::jsonb, scenario = null, roleplay = null, auto_pictures = '[]'::jsonb, outfits = null, kept_steer = null, updated_at = now() where owner_id = $1 and character_a = $2 and character_b = $3`,
    [adminId, ...pair],
  );
}

/**
 * A set's label is at most 40 characters (lib/sets.ts), cut at a word, never mid-word: the theater showed "📍 The pier,
 * deciding to leave for the ferr" (the audit, 2026-10-31).
 */
export function cutSetLabel(text: string): string {
  if (text.length <= 40) return text;
  const cut = text.slice(0, 40);
  return cut.replace(/\s+\S*$/, "") || cut;
}

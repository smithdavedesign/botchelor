"use client";

import Icon from "@/app/Icon";
import { afterDarkHref } from "@/lib/after-dark-host";
import { showSetPath } from "@/lib/show-sets";
import { shortName } from "@/lib/names";
import { takenNote } from "@/lib/partners-shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import AirChoice from "../AirChoice";
import Avatar from "../Avatar";
import DateConfirm from "../DateConfirm";
import RememberCharacter from "../RememberCharacter";
import { saySpent } from "../spent";
import { useWeeklyWords } from "../weekly-time";
import OutOfDates, { outOfDatesFrom, type OutOfDatesData } from "../OutOfDates";
import ModalSheet from "../Sheet";
import CrisisNotice, { crisisFrom } from "../CrisisNotice";
import { refusalLinkOf, requestJson } from "../request";
import RoleplayPicker, { choiceReady, roleplayFields, type RoleplayChoice } from "../RoleplayPicker";
import { openingField, type OpeningChoice } from "@/lib/opening-choice";
import type { CrisisResources } from "@/lib/crisis";
import DetailsStep, { DetailField } from "./DetailsStep";
import OriginalityPanel from "./OriginalityPanel";
import TemperamentSliders, { type TemperamentSource } from "./TemperamentSliders";
import { deriveSoulSignals, type SoulSignals } from "@/lib/engine";
import { sheetSignals } from "@/lib/temperament";
import SpokenVoicePicker from "./SpokenVoicePicker";
import VoiceStep, { voiceIn } from "./VoiceStep";
import LooksBuilder from "./LooksBuilder";
import { isLooksLine, looksAppearance, looksInWords } from "@/lib/looks";
import FactsStep from "./FactsStep";
import DeeperStep from "./DeeperStep";
import DepthMeter from "./DepthMeter";
import ShowReadyPanel from "./ShowReadyPanel";
import { sheetWords } from "@/lib/sheet-words";
import { SPARKS } from "@/lib/sparks";
import DeckPreview, { EXAMPLE } from "./DeckPreview";
import { HouseStrip } from "./HouseDeck";
import type { DeckCard } from "@/lib/house-deck";
import { findCliches } from "@/lib/originality";
import { AVATAR_HUES, imageTraits, paletteIn, type ImageSignals } from "@/lib/avatar";
import { languageName, languageNameIn } from "@/lib/language";
import { useT, useWords } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";
import { NotInStoreApp } from "@/app/StoreApp";
import { msg, type T } from "@/lib/i18n/translate";
import { DEFAULT_LOCALE, newCharacterLanguage } from "@/lib/i18n/locales";
import { formFor, labelIn, listIn, midSentence, rowIn, type Label, type Words } from "@/lib/i18n/words";
import {
  hasExtras,
  hobbyIn,
  LOVE_LANGUAGES,
  moodLabel,
  normaliseExtras,
  PROFILE_MIN_INTERESTS,
  PROFILE_MIN_PROMPTS,
  promptLabel,
  sampleLineLabel,
  tellLabel,
  TEXT_DETAILS,
  TEXT_DETAIL_KEYS,
  type CharacterExtras,
  profileComplete,
} from "@/lib/extras";
import { archetypeLabel, goalLabel, KIND_FIELD, kindLabel, kindName } from "@/lib/kinds";
import { LOOK_GALLERY, type ResolvedLook } from "@/lib/presets";
import { DEFAULT_FORMAT, FORMATS, format as showFormat, type FormatId } from "@/lib/formats";
import { trackConversion } from "@/app/conversion";
import { useCasting } from "@/app/CastingContext";
import type { OcSheet } from "@/lib/chemistry-test";
import {
  AGENDAS,
  AUTONOMY_BLURBS,
  AUTONOMY_LABELS,
  AUTONOMY_LEVELS,
  CONVERSATION_TURNS,
  ENDING_LABELS,
  ENDINGS,
  GAME_BUDGETS,
  PRONOUNS,
  STRATEGIES,
  STRATEGY_LABELS,
  WRITE_TIME_SPEED,
  formatGameBudget,
  pronounsIn,
  type Autonomy,
  type Ending,
  type GameBudget,
  type Strategy,
} from "@/lib/rules";
import ChoosePicture from "@/app/studio/ChoosePicture";
import CharacterName from "@/app/CharacterName";
import { useNewFace } from "@/app/useNewFace";
import { APPEARANCE_MAX, DEALBREAKER_MAX, NAME_MAX_WORDS, nameWords, TRAIT_MAX, WANT_MAX } from "@/lib/field-limits";
import { THIS_WEEK_MAX } from "@/lib/life";
import type { ImportedDraft } from "@/lib/import-character";
import { IMPORT_BUILDER_PATH, IMPORT_STORAGE_KEY } from "@/lib/import-paths";
import { sendHeldUs, type ImportMemoryNote } from "@/app/import/held-history";
import ImportMemory from "@/app/import/ImportMemory";
import { stampDateStarted } from "@/lib/engagement-keys";
import { DEFAULT_FIRST_DATE_FORMAT, FIRST_DATE_STEPS, offerFirstDate, pickFirstPartner } from "@/lib/first-date";
import { fillProfile } from "@/lib/profile-fill";
import { queueEvent } from "@/app/engagement";
import TypeTagChips from "./TypeTagChips";
import {
  EXPRESS_CLIENT_TIMEOUT_MS,
  EXPRESS_EXAMPLES,
  EXPRESS_TEXT_MAX,
  EXPRESS_TEXT_MIN,
  expressDraftedEvent,
  expressEventAt,
  EXPRESS_SAY_KEY,
  expressFailedEvent,
  expressFailureLine,
  expressStartedEvent,
  isExpressFailure,
  type ExpressEvent,
  type ExpressFailure,
} from "@/lib/express-text";
import { isPastPg } from "@/lib/safety-reasons";
import PastPgDoor, { type PastPgDoorLink } from "./PastPgDoor";
import NameTaken from "./NameTaken";
import Appear from "./Appear";
import { faceFor, useDraftFace } from "./useDraftFace";
import { FieldIssue, IssueContext, invalidProps } from "./FieldIssue";
import { APPEARANCE, placedTexts, placeServerIssues, selectorOf, sheetIssues, type FormIssue, type IssueStep, type SheetDraft } from "./sheet-issues";

export type Partner = {
  id: string;
  name: string;
  age: number;
  bio: string;
  traits: string[];
  archetype?: string;
  hue?: number | null;
  premium?: boolean;
  /** An approved portrait from the ledger (/api/assets/<id>), for a house character whose face isn't a committed file. */
  portrait?: string | null;
};

/** Tokens left for this viewer: free ones this week, plus any topped up. One token = one date. */
export type Tokens = { free_left: number; free_per_season: number; pack_left: number; left: number };

/** Another creator's character that's open to dates (made by a person or an AI agent). */
export type OpenCharacter = { id: string; name: string; age: number; bio: string; traits: string[]; hue: number | null; portrait: string | null; agent: boolean };

type Sheet = { name: string; age: string; bio: string; want: string; dealbreaker: string };
export type Soul = { values: string; insecurities: string; humor: string; boundaries: string; romantic: string; communication: string; local_only: boolean };

/** Editing an existing character: everything the owner may change, as it stands now. */
export type EditInitial = {
  name: string;
  age: number;
  bio: string;
  traits: string[];
  want: string;
  dealbreaker: string;
  pronouns: string | null;
  voice: string | null;
  appearance: string | null;
  hue: number | null;
  soul: Soul | null;
  openToDates: boolean;
  /** Their owner's own type tags (lib/character-tags.ts), or null when the show reads them from the traits. */
  ownTags?: string[] | null;
  extras: CharacterExtras;
  /** Their behaviour was trained from an image or a curated look (kept unless re-trained). */
  imageTrained: boolean;
  /** Their explicit temperament (a trained image or the sliders), or null when their words decide it. */
  temperament?: SoulSignals | null;
  /** Their generated (BYOK) portrait, as the card shows it, or null for the drawn avatar. */
  portrait: string | null;
  /** The creator's own "this week" update for the current season, or null when the show is dealing one. */
  thisWeek?: string | null;
  /** What the show dealt them this week (shown as the field's placeholder); null for one it deals nothing (lib/life.ts thisWeek). */
  thisWeekDealt?: string | null;
  /** Only its owner knows of it (lib/brought.ts): it's saved with what a date needs still blank, and nobody's deck has it. */
  offShow?: boolean;
  /** Signed in to an account: choosing one of their pictures needs one (app/api/characters/[id]/pictures). */
  signedIn?: boolean;
  /** Go deeper's what they're hiding, as stored (their own secrets, lib/cast-secrets.ts), the ones not out yet included. */
  hiding?: string[];
  /** The ones of those that already slipped out on a date: they can't be taken back. */
  hidingOut?: string[];
};
const EMPTY_SHEET: Sheet = { name: "", age: "", bio: "", want: "", dealbreaker: "" };
const EMPTY_SOUL: Soul = { values: "", insecurities: "", humor: "", boundaries: "", romantic: "", communication: "", local_only: false };

/**
 * In English for every reader, like the sparks (lib/sparks.ts): a sheet is in one language, and the engine, the type tags
 * and the portraits read its traits, voice and colour line by their English words (lib/temperament.ts,
 * lib/character-tags-shared.ts, lib/agent-portraits.ts).
 */
export const SAMPLES: { name: string; age: string; bio: string; traits: string[]; want: string; dealbreaker: string; appearance: string; hue: number; pronouns: string; voice: string; extras: CharacterExtras }[] = [
  { name: "Juno Marlowe", age: "28", bio: "A tarot reader who only predicts the weather, and is weirdly accurate.", traits: ["mystic", "cheeky", "kind"], want: "Someone who'll dance in the rain she forecast", dealbreaker: "People who check their phone for the forecast", appearance: "a cool violet palette, soft and vivid", hue: 275, pronouns: "she/her", voice: "Cheeky and cryptic: answers questions with forecasts, teases gently, then says something unexpectedly sincere.", extras: { prompts: [{ id: "geek_out", answer: "Cloud types, old almanacs, and why the forecast is always wrong on Tuesdays." }, { id: "together_we_could", answer: "Dance in the rain I predicted. Bring a coat you don't mind ruining." }], hobbies: ["Tarot", "Weather watching", "Dancing in the rain"], lines: { hello: "Clear skies, light breeze, and you. My forecast was right.", dodge: "Ask me again when the fog lifts." }, tells: { nervous: "check the sky through the nearest window", smitten: "forecast the other person's week instead of the sky" }, never_says: ["no worries"] } }, // i18n-ok
  { name: "Cass Vega", age: "33", bio: "A demolition expert turned florist. Still flinches at loud bouquets.", traits: ["bold", "gentle", "precise"], want: "A quiet evening that doesn't blow up", dealbreaker: "Surprise fireworks", appearance: "a warm amber palette, bright and bold", hue: 30, pronouns: "she/her", voice: "Calm and exact: short sentences, a quiet laugh, explains flowers like explosives and explosives like flowers.", extras: { prompts: [{ id: "simple_pleasures", answer: "A bouquet that stays exactly where I put it." }, { id: "irrational_fear", answer: "Party poppers. Small, unpredictable, loud." }], hobbies: ["Flower arranging", "Quiet evenings", "Puzzles"], lines: { hello: "Hi. You're on time. I like that.", upset: "Okay. Nobody move. It's fine." }, tells: { nervous: "straighten everything on the table to right angles", annoyed: "go very still and very quiet" } } }, // i18n-ok
  { name: "Ira Fenn", age: "26", bio: "Runs a 24-hour library for insomniac poets. Knows which books are sleeping.", traits: ["bookish", "warm", "stubborn"], want: "Someone who reads the last page first, bravely", dealbreaker: "Dog-earing a page", appearance: "a cool teal palette, soft and balanced", hue: 160, pronouns: "they/them", voice: "Soft-spoken and bookish: quotes half a line then trails off, asks what you're reading, gets fierce about bad habits with books.", extras: { prompts: [{ id: "fall_for_you", answer: "You read the last page first, and you tell me how it ends." }, { id: "unpopular_opinion", answer: "A library at 3am is the best party in town." }], hobbies: ["Reading", "Night walks", "Poetry"], lines: { hello: "Hello. Sorry. I was in the middle of a chapter. Hi.", flirt: "You'd be a good bookmark. That's a compliment." }, tells: { nervous: "quote half a line and trail off", bored: "read the menu like it's a novel" } } }, // i18n-ok
  { name: "Dorian Sol", age: "31", bio: "A retired game-show host who still announces his own breakfast.", traits: ["dramatic", "generous", "loud"], want: "An audience of one who claps anyway", dealbreaker: "Silence during the big reveal", appearance: "a warm red palette, bright and vivid", hue: 340, pronouns: "he/him", voice: "Booming game-show patter: narrates his own life, counts down to everything, and keeps checking if you're having fun.", extras: { prompts: [{ id: "dating_me_is_like", answer: "A game show where everyone wins a little and I narrate it all." }, { id: "win_me_over", answer: "Clap at the reveal. Even if the reveal is breakfast." }], hobbies: ["Game shows", "Karaoke", "Applause"], lines: { hello: "And here they are, folks! Give it up for my date!", upset: "Ladies and gentlemen, a brief technical difficulty." }, tells: { nervous: "count down to things that don't need counting", smitten: "drop to an actual human volume" }, never_says: ["no comment"] } }, // i18n-ok
];

/** Whether a name is already on the show (app/api/characters/name), and free ones like it; null when the check fails. */
async function checkName(name: string, except?: string): Promise<{ taken: boolean; free: string[] } | null> {
  try {
    const q = new URLSearchParams({ name, ...(except ? { except } : {}) });
    const res = await fetch(`/api/characters/name?${q}`);
    if (!res.ok) return null;
    const data = (await res.json()) as { taken?: boolean; free_names?: string[] };
    return { taken: data.taken === true, free: data.free_names ?? [] };
  } catch {
    return null;
  }
}

/** How many samples "Start from a sample character" checks by name before it settles for one that's taken. */
export const SAMPLE_TRIES = 4;

/**
 * Which sample to deal (2026-11-20): one nobody has saved yet. The People's tab was filling with the same four samples,
 * and a taken one renamed under a free first name still kept its bio, so three characters shared one. It tries up to
 * SAMPLE_TRIES samples in a random order and deals the first whose name is free; when all of them are taken, the last
 * one keeps its surname under a free first name, as before. A failed check deals that sample as it is.
 */
export async function pickSample<T extends { name: string }>(
  pool: readonly T[],
  check: (name: string) => Promise<{ taken: boolean; free: string[] } | null>,
  random: () => number = Math.random,
): Promise<{ sample: T; name: string }> {
  const order = [...pool];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const tries = order.slice(0, Math.max(1, Math.min(SAMPLE_TRIES, order.length)));
  let last: { sample: T; name: string } = { sample: tries[0], name: tries[0].name };
  for (const sample of tries) {
    const result = await check(sample.name);
    if (!result || !result.taken) return { sample, name: sample.name };
    last = { sample, name: result.free[0] ?? sample.name };
  }
  return last;
}

/** The steps, by name, so their order can change without renumbering every check. */
const S = { identity: 0, voice: 1, look: 2, details: 3, facts: 4, deeper: 5, soul: 6, review: 7 } as const;
// "Inner life" in both (2026-10-31 UX audit, B6): the step is the private soul; autonomy moved to the send sheet.
// "Go deeper" (David 2026-11-01): hot takes, what they're hiding, their last relationship, what wins them over, fun or serious.
const STEPS = [msg("Identity"), msg("Voice"), msg("Look"), msg("Dating profile"), msg("More about them"), msg("Go deeper"), msg("Inner life"), msg("Review")] as const;
const EDIT_STEPS = STEPS;
const DRAFT_KEY = "botchelor:create-draft:v1";

function words(s: string): number {
  return s.trim().split(/\s+/).filter(Boolean).length;
}

/** A translated line split around its `{key}`, for a line with a button in the middle. */
const around = (line: string, key: string): [string, string] => {
  const [before = "", after = ""] = line.split(`{${key}}`);
  return [before, after];
};

/** What they're hiding, as it's sent: trimmed, blanks left out. */
const hidingList = (xs: readonly string[]) => xs.map((x) => x.trim()).filter(Boolean);

/** Labels whose one English word is something else elsewhere on the site: the catalogs have the whole phrase. */
const DONE: Label = { label: "Done", whole: msg("Done picking") }; // i18n-ok: its `whole` is translated
const LOOKS: Label = { label: "Looks", whole: msg("Their look") }; // i18n-ok: its `whole` is translated
const HIDING: Label = { label: "Hiding", whole: msg("What they're hiding") }; // i18n-ok: its `whole` is translated
const LAST_RELATIONSHIP: Label = { label: "Last relationship", whole: msg("Their last relationship") }; // i18n-ok: its `whole` is translated
const WINS_THEM_OVER: Label = { label: "What wins them over", whole: msg("What really wins them over") }; // i18n-ok: its `whole` is translated
const HOW_THEY_DATE: Label = { label: "Dates", whole: msg("How they date") }; // i18n-ok: its `whole` is translated

/** Where the lines about the two of them that /import kept are going. */
const sharedLines = (t: T, n: number): string =>
  n === 1
    ? t("The line about the two of you goes into their memory of you once they exist.")
    : t("The {n} lines about the two of you go into their memory of you once they exist.", { n });

/** The steps a new character can skip: everything but who they are, their look, the dating profile and the review. */
const OPTIONAL_STEPS: readonly number[] = [S.voice, S.facts, S.deeper, S.soul];
/**
 * The two tracks through the steps (the 2026-11-11 audit, 2.2: the hero promised "under a minute", the rail promised
 * eight steps). A new character takes the quick track, four steps; "Add depth" on the review, or editing later, opens
 * every step. `maxStep` keeps counting real step indexes, so the depth track's rail knows what's been reached.
 * The look stays on the quick track (David, 2026-11-11: "it's important"): their free portrait is drawn from the picks.
 */
const ALL_STEPS: readonly number[] = [S.identity, S.voice, S.look, S.details, S.facts, S.deeper, S.soul, S.review];
/**
 * A first character takes three steps (lib/first-date.ts FIRST_DATE_STEPS): the dating profile stood between a newcomer
 * and their first date, so it's filled from the sheet at Create (lib/profile-fill.ts) and stays on the depth track. A
 * creator's next character keeps the four-step quick track, profile included: by then they know what the deck is for.
 */
const quickTrack = (firstCharacter: boolean): readonly number[] =>
  firstCharacter ? FIRST_DATE_STEPS.map((name) => S[name]) : [S.identity, S.look, S.details, S.review];

/**
 * The step Next goes to, and names (2026-11-14 design audit: Next's label must always be the next step on the rail): the
 * next one on the track, the step after the last staying the last. A step off the track (none should be) goes to the
 * track's next step after it, never to a hidden one. Pure, so it's tested on its own (tests/creator-quick-track.test.ts).
 */
export function nextOnTrack(track: readonly number[], step: number): number {
  const at = track.indexOf(step);
  if (at >= 0) return track[Math.min(at + 1, track.length - 1)];
  return track.find((s) => s > step) ?? track[track.length - 1];
}

/**
 * By Save (or Create): every text on the sheet that won't pass the PG show's check, each a link to its field, so the
 * person sees all of them at once and can go straight to each (app/create/sheet-issues.ts).
 */
function SheetIssueList({ issues, edit, stepLabel, onGo }: { issues: readonly FormIssue[]; edit: boolean; stepLabel: (s: IssueStep) => string; onGo: (i: FormIssue) => void }) {
  const tr = useT();
  const SHOWN = 8;
  const n = issues.length;
  return (
    <div className="sheet-issues" role="status">
      <p className="sheet-issues-title">
        {n === 1
          ? edit
            ? tr("One thing doesn't fit the PG show yet. Fix it to save:")
            : tr("One thing doesn't fit the PG show yet. Fix it to create them:")
          : edit
            ? tr("{n} things don't fit the PG show yet. Fix them to save:", { n })
            : tr("{n} things don't fit the PG show yet. Fix them to create them:", { n })}
      </p>
      <ul>
        {issues.slice(0, SHOWN).map((i) => (
          <li key={i.key}>
            <button type="button" className="link-button" onClick={() => onGo(i)}>
              {i.label}
            </button>
            <span className="muted"> ({stepLabel(i.step)})</span>
            {i.phrase && <span className="sheet-issue-phrase"> {tr("“{word}”", { word: i.phrase })}</span>}
          </li>
        ))}
      </ul>
      {n > SHOWN && <p className="muted small">{tr("and {n} more, marked on their steps.", { n: n - SHOWN })}</p>}
    </div>
  );
}

/** The build steps, shown as a tappable progress rail. The ones that can be skipped say so (2026-10-31 UX audit). */
function Stepper({
  step,
  max,
  onJump,
  labels,
  optional = [],
  issues = [],
  filled,
}: {
  step: number;
  max: number;
  onJump: (i: number) => void;
  labels: readonly string[];
  optional?: readonly number[];
  /** Per step, how many of its texts won't pass the show's check (app/create/sheet-issues.ts): those steps say so. */
  issues?: readonly number[];
  /**
   * Per step, whether it holds anything. Given (an edit, where every step is open), a step is ticked only when it does
   * (2026-11-22 audit: the edit rail ticked steps that were never filled in); without it, reached is done.
   */
  filled?: readonly boolean[];
}) {
  const tr = useT();
  // Seven steps don't fit a 375px phone: the rail scrolls sideways, so bring the current step into view.
  const rail = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const current = rail.current?.querySelector<HTMLElement>(".wizard-rail-step.current");
    current?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [step]);
  return (
    <ol ref={rail} className="wizard-rail" aria-label={tr("Progress")}>
      {labels.map((label, i) => {
        const done = i < max && (filled?.[i] ?? true);
        const state = i === step ? "current" : done ? "done" : "todo";
        const fix = issues[i] ?? 0;
        return (
          <li key={label} className={`wizard-rail-step ${state}${optional.includes(i) ? " optional" : ""}${fix ? " has-issues" : ""}`}>
            <button
              type="button"
              className="wizard-rail-dot"
              aria-current={i === step ? "step" : undefined}
              aria-label={`${tr("Step {n}: {label}", { n: i + 1, label: tr(label) })}${i === step ? tr(" (this step)") : done ? tr(" (done)") : i < max ? tr(" (empty)") : ""}${fix ? tr(", {n} to fix", { n: fix }) : ""}`}
              disabled={i > max}
              onClick={() => i <= max && onJump(i)}
            >
              <span className="wizard-rail-num">{fix ? "!" : done && i !== step ? "✓" : i + 1}</span>
            </button>
            <span className="wizard-rail-label">
              {tr(label)}
              {optional.includes(i) && <span className="wizard-rail-optional">{tr("optional")}</span>}
            </span>
          </li>
        );
      })}
      {/* On a phone the labels are hidden: the current one, said once under the dots. */}
      <li className="wizard-rail-caption" aria-hidden="true">
        {tr("Step {n} of {total} · {label}", { n: step + 1, total: labels.length, label: tr(labels[step] ?? "") })}
        {optional.includes(step) && tr(" (optional)")}
      </li>
    </ol>
  );
}

const NO_TOKENS: Tokens = { free_left: 0, free_per_season: 0, pack_left: 0, left: 0 };

/** Two characters from the OC chemistry test: `a` goes in the builder; `otherHref` opens it with `b` in instead. */
export type StartPair = { a: OcSheet; b: OcSheet; otherHref: string };

export default function CreateWizard({
  partners = [],
  openCharacters = [],
  swipeGate = false,
  tokens = NO_TOKENS,
  offer = null,
  myCharacters = [],
  startSample = false,
  startCharacterId = null,
  startName = null,
  startHometown = null,
  startPair = null,
  startImported = false,
  startMeet = null,
  startArt = null,
  firstFormat = DEFAULT_FIRST_DATE_FORMAT,
  lookTiles = [],
  afterDark = false,
  afterDarkOpen = false,
  pastPgDoor = null,
  returnTo = null,
  signedIn = false,
  express = false,
  startSay = null,
  startSaid = false,
  houseDeck = [],
  edit,
}: {
  partners?: Partner[];
  openCharacters?: OpenCharacter[];
  /** The swipe gate is on (lib/swipe-gate.ts): another creator's character takes a match first, so point to /swipe. */
  swipeGate?: boolean;
  tokens?: Tokens;
  offer?: string | null;
  /** `taken`: with someone and wanting only them (lib/partners.ts takenWith), so they date only that partner for now. */
  myCharacters?: SendProps["character"][];
  startSample?: boolean;
  startCharacterId?: string | null;
  /** A new character with this name already in (/create?name=, from a ship name page: app/ship/[a]/[b]). */
  startName?: string | null;
  /** A new character from this place (/create?hometown=, from the place name generator: app/tools/place-name-generator). */
  startHometown?: string | null;
  /** Two characters from the OC chemistry test's "Watch the real date" (/create?a_name=…&b_name=…). */
  startPair?: StartPair | null;
  /** From "Bring your character" (/import, then /create?imported=1): the draft it left in this browser goes in. */
  startImported?: boolean;
  /** A house cast member a post named (/create?meet=<id>): a first character's first date is with them. */
  startMeet?: string | null;
  /** A picture of original art on the showcase (/create?art=<id>): their portrait once they're saved, if still free. */
  startArt?: { id: string; title: string; image: string } | null;
  /** The format a first character's instant first date plays in (lib/first-date.ts firstDateFormat, FIRST_DATE_FORMAT). */
  firstFormat?: FormatId;
  /** The looks builder's tiles that have a picture (lib/looks-draw.ts readyTiles). */
  lookTiles?: readonly string[];
  /** This viewer can open After Dark, so its looks tab is unlocked (lib/adult/entitlement.ts). */
  afterDark?: boolean;
  /** After Dark is open to this viewer at all (#1176): the finish screen says how to bring the new character in. */
  afterDarkOpen?: boolean;
  /**
   * The past-PG door for this viewer (lib/adult/past-pg.ts, asked by the page): a refusal for going past PG, from the one
   * box or the save, offers it beside keeping them PG. Null: the refusal stays the plain sentence.
   */
  pastPgDoor?: PastPgDoorLink | null;
  /** Where they came from when something needed a character (/create?next=): offered once the character exists. */
  returnTo?: { href: string; label: string } | null;
  /** Signed in to an account: the roleplay picker's ✨ Yours (the Create library) is accounts only. */
  signedIn?: boolean;
  /**
   * One-sentence create is on (EXPRESS_CREATE, lib/express-create.ts): a first character's first screen is one box, and
   * the server drafts the sheet. Off (the default here, so the page decides): today's form.
   */
  express?: boolean;
  /**
   * The sentence typed into the home page's box (app/HomeExpressBox.tsx): the one box opens with it and drafts at once,
   * as if "Meet them" had been tapped here. `startSaid`: it is waiting in this browser (sessionStorage EXPRESS_SAY_KEY);
   * `startSay`: it came in the address (/create?say=…, the box without script). Ignored when the one box isn't offered.
   */
  startSay?: string | null;
  startSaid?: boolean;
  /** Three of the house cast (lib/house-deck.ts): the example deck beside an empty form, a strip of faces on a phone. */
  houseDeck?: readonly DeckCard[];
  /** Edit an existing character instead of creating one: every field is prefilled and every step open. */
  edit?: { id: string; initial: EditInitial };
}) {
  const router = useRouter();
  const init = edit?.initial;
  const kept = init?.offShow === true;
  const labels = edit ? EDIT_STEPS : STEPS;
  const last = labels.length - 1;

  // Build-phase state (the character being made, or edited).
  const [step, setStep] = useState(0);
  const [maxStep, setMaxStep] = useState(edit ? last : 0); // the furthest step reached; editing opens them all
  // Depth: the five optional steps in the rail. On for an edit; a new character opts in from the review.
  const [depth, setDepth] = useState(Boolean(edit));
  // Their first character (none before this page): three steps, and the date step leads with a date that plays at once.
  // Latched when the page opens (2026-11-14 feedback): creating the character refreshes the page, after which they have
  // one, and the instant first date's card unmounted ~2 s after it showed ("3 dates left" in the nav was the refresh).
  const [firstCharacter] = useState(() => !edit && myCharacters.length === 0);
  const track = depth ? ALL_STEPS : quickTrack(firstCharacter);
  const [sheet, setSheet] = useState<Sheet>(
    init
      ? { name: init.name, age: String(init.age), bio: init.bio, want: init.want, dealbreaker: init.dealbreaker }
      : startPair
        ? { ...EMPTY_SHEET, name: startPair.a.name, want: startPair.a.want, dealbreaker: startPair.a.dealbreaker }
        : startName
          ? { ...EMPTY_SHEET, name: startName }
          : EMPTY_SHEET,
  );
  const [pronouns, setPronouns] = useState(init?.pronouns ?? "");
  const [traits, setTraits] = useState(
    init ? [init.traits[0] ?? "", init.traits[1] ?? "", init.traits[2] ?? ""] : startPair ? [...startPair.a.traits] : ["", "", ""],
  );
  const [voice, setVoice] = useState(init?.voice ?? "");
  const [appearance, setAppearance] = useState(init?.appearance ?? "");
  const [hue, setHue] = useState(init?.hue ?? 0);
  const [lookId, setLookId] = useState<string | null>(null);
  const [imageSignals, setImageSignals] = useState<ImageSignals | null>(null);
  const [styledFromImage, setStyledFromImage] = useState(false);
  const [soul, setSoul] = useState<Soul>(init?.soul ?? EMPTY_SOUL);
  // A new character speaks the site's language (docs/i18n.md; David, 2026-11-27) unless one is picked, so someone using
  // the site in Spanish gets a character whose dates and texts are in Spanish. English adds nothing: unset is the sheet's
  // own language, as before. "Speaks" (DetailsStep) shows it and can change it; an edit keeps what was saved.
  const reader = useWords();
  const { t: tr, locale: siteLocale } = reader;
  const withSiteLanguage = (e: CharacterExtras): CharacterExtras => {
    const language = newCharacterLanguage(siteLocale);
    return edit || !language || e.language ? e : { ...e, language };
  };
  const [extras, setExtrasState] = useState<CharacterExtras>(() => init?.extras ?? withSiteLanguage(startHometown ? { hometown: startHometown } : {}));
  const setExtras = useCallback((update: (prev: CharacterExtras) => CharacterExtras) => setExtrasState(update), []);
  // The appearance line the looks builder last wrote: replaced as the picks change, unless it's been typed over.
  const autoAppearance = useRef<string | null>(init?.extras.looks ? looksAppearance(init.extras.looks) : null);
  // Typed by hand (here, or saved before): the looks builder leaves it alone. A sample's line it replaces, and its own line
  // too, in today's words or the ones it was saved in (isLooksLine).
  const appearanceTyped = useRef(Boolean(init?.appearance?.trim() && !isLooksLine(init.appearance, init.extras.looks)));
  function looksAppearanceChanged(line: string) {
    setAppearance((prev) => (appearanceTyped.current && prev.trim() && prev !== autoAppearance.current ? prev : line));
    autoAppearance.current = line;
  }
  const [autonomy, setAutonomy] = useState<Autonomy>("balanced");
  const [attest, setAttest] = useState(false);
  // A new character fills in its dating profile, so it joins the swipe deck unless its creator says not to.
  const [openToDates, setOpenToDates] = useState(init?.openToDates ?? !edit);
  const [saved, setSaved] = useState(false);
  const [redraw, setRedraw] = useState<null | "ask" | "working" | { error: string }>(null);
  const [portrait, setPortrait] = useState<string | null>(init?.portrait ?? null);
  const [week, setWeek] = useState(init?.thisWeek ?? "");
  // What they're hiding (Go deeper): saved as their own secrets beside the sheet, not in extras.
  const [hiding, setHiding] = useState<string[]>(init?.hiding ?? []);
  // What kind of person (docs/tags.md): null until they choose, and the show reads them from the traits.
  const [typeTags, setTypeTags] = useState<string[] | null>(init?.ownTags ?? null);
  // Filled from a sample (applySample): Review says so, and how to change it.
  const [fromSample, setFromSample] = useState(false);
  // Brought in from another app (/import): what came in, what's still needed and what was left out, said on step one.
  const [imported, setImported] = useState<ImportNote | null>(null);
  // "Bring their history" (lib/import-history.ts): what became of the lines about the two of them, once Create answered.
  const [importMemory, setImportMemory] = useState<ImportMemoryNote | null>(null);
  // Editing: the owner chose to drop the explicit temperament and let the character's words decide again.
  const [temperamentCleared, setTemperamentCleared] = useState(false);
  // One-sentence create (lib/express-create.ts): offered to someone making their first character who arrived with
  // nothing in hand (no sample, name, pair, import or character to send). `expressOpen`: the one box is the screen.
  const expressOffered = express && firstCharacter && !startSample && !startCharacterId && !startName && !startHometown && !startPair && !startImported;
  const [expressOpen, setExpressOpen] = useState(expressOffered);
  const [expressText, setExpressText] = useState("");
  // Where the sentence was typed when it wasn't here: the express events carry it (place: "home").
  const expressPlace = useRef<string | null>(null);
  const fromHome = expressOffered && (Boolean(startSay) || startSaid);
  // The home page's sentence is in the box: draft it (once), from a render that has it.
  const [saidReady, setSaidReady] = useState(false);
  const saidStarted = useRef(false);
  const [expressName, setExpressName] = useState("");
  const [expressBusy, setExpressBusy] = useState(false);
  // From the home page they're on their way in from the first paint, before the sentence has been picked up.
  const [arriving, setArriving] = useState(fromHome);
  // Made from a sentence: their review is the one screen they appear on (app/create/Appear.tsx), not the read-back.
  const [appear, setAppear] = useState(false);
  const takes = useRef(0);
  // The take before this one, one tap away; and what to say when another didn't come.
  const [before, setBefore] = useState<Take | null>(null);
  const [takeNote, setTakeNote] = useState<string | null>(null);
  // Which example filled the box, if one did and it wasn't typed over (the started event says so).
  const expressExample = useRef<string | null>(null);
  // What the draft was, said where it matters: on the form when it fell short or failed, on Look and Review when it came.
  const [expressNote, setExpressNote] = useState<ExpressNote | null>(null);
  // Picked by hand since the draft suggested one: the Look note stops calling it "already picked" (2026-11-22 audit).
  const [lookChanged, setLookChanged] = useState(false);
  // The save's refusal when it was for going past PG (lib/adult/past-pg.ts): the door shows under that error, and only that one.
  const [savePastPg, setSavePastPg] = useState<string | null>(null);

  // Flow state.
  // Returning with ?character=id starts at the date step itself (not a flash of the builder before it).
  const [created, setCreated] = useState<SendProps["character"] | null>(
    () => (startCharacterId ? (myCharacters.find((c) => c.id === startCharacterId) ?? null) : null),
  );
  const [busy, setBusy] = useState<null | "character" | "episode">(null);
  const [error, setError] = useState<string | null>(null);
  const [outOfTokens, setOutOfTokens] = useState(false);
  const draftLoaded = useRef(false);

  // What won't pass the PG show's sheet check (app/create/sheet-issues.ts), field by field, as they type: the same check
  // the save runs, so each one is marked where it is instead of a refusal at the bottom that names nothing.
  const draft = useMemo<SheetDraft>(
    () => ({ name: sheet.name, bio: sheet.bio, traits, want: sheet.want, dealbreaker: sheet.dealbreaker, appearance, voice, week, hiding, extras }),
    [sheet.name, sheet.bio, sheet.want, sheet.dealbreaker, traits, appearance, voice, week, hiding, extras],
  );
  const liveIssues = useMemo(() => sheetIssues(draft, tr), [draft, tr]);
  // What the save's refusal named that the form didn't (a text the server read in translation): kept until that text changes.
  const [serverIssues, setServerIssues] = useState<{ issue: FormIssue; text: string }[]>([]);
  const issues = useMemo(() => {
    const now = new Map(placedTexts(draft).map((p) => [p.key, p.text]));
    const extra = serverIssues.filter((s) => now.get(s.issue.key) === s.text && !liveIssues.some((l) => l.key === s.issue.key)).map((s) => s.issue);
    return [...liveIssues, ...extra];
  }, [draft, liveIssues, serverIssues]);
  const issueMap = useMemo(() => new Map(issues.map((i) => [i.key, i.message])), [issues]);
  // Save or Create was pressed with issues on the form: the list by the button stays up from then on.
  const [triedSave, setTriedSave] = useState(false);
  // The input to bring into view once its step has rendered (goToIssue).
  const [focusKey, setFocusKey] = useState<string | null>(null);

  // The name is checked once it's been typed or filled in here, never on a draft brought back from an earlier visit: a
  // returning visitor met a red "taken" line before touching anything (2026-12-06 designer's-eye audit, item 9).
  const [nameTouched, setNameTouched] = useState(false);
  const setField = (k: keyof Sheet, v: string) => {
    if (k === "name") setNameTouched(true);
    setSheet((p) => ({ ...p, [k]: v }));
  };

  // Names are unique on the show (#249, as create_character keeps them): a name someone already has is flagged as
  // you type, with free ones like it to pick (lib/name-check.ts). Editing, the character's own name is theirs, and one
  // only its owner knows of can share a name with anybody.
  const [nameTaken, setNameTaken] = useState<{ name: string; free: string[] } | null>(null);
  useEffect(() => {
    const name = sheet.name.trim();
    if (!name || !nameTouched || kept || (edit && name.toLowerCase() === (init?.name ?? "").trim().toLowerCase())) {
      setNameTaken(null);
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      void checkName(name, edit?.id).then((r) => {
        if (live) setNameTaken(r && r.taken ? { name, free: r.free } : null);
      });
    }, 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [sheet.name, edit, init?.name, nameTouched, kept]);
  const showAppear = appear && step === S.review;
  const nameClash = nameTaken !== null && nameTaken.name.toLowerCase() === sheet.name.trim().toLowerCase();
  const setSoulField = (k: keyof Soul, v: string | boolean) => setSoul((p) => ({ ...p, [k]: v }));

  // Their face, drawn while the person reads about them (lib/draft-face.ts). A picture they came with is their face.
  const { face, drawing, ...faceStore } = useDraftFace(showAppear && !startArt && !created, faceFor(Number(sheet.age), extras));

  // Returning here with ?character=id: skip the build and go straight to picking who they meet.
  useEffect(() => {
    if (!startCharacterId) return;
    const found = myCharacters.find((c) => c.id === startCharacterId);
    if (found) setCreated(found);
  }, [startCharacterId, myCharacters]);

  // Pre-fill from a sample (the "in a hurry" quick start), or restore an unsent draft from this browser. Once, on arrival.
  const restoreDraft = useEffectEvent(() => {
    if (draftLoaded.current || startCharacterId || edit) return;
    draftLoaded.current = true;
    if (startSample) {
      void applySample();
      return;
    }
    // Arrived with a name to make (a ship name page), a hometown (the place name generator) or a pair (the chemistry
    // test): start that character fresh, not an older draft.
    if (startName || startHometown || startPair) return;
    if (startImported && applyImport()) return;
    // A sentence from the home page starts that character fresh too.
    if (fromHome) return;
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      // A draft they were in the middle of beats the one box: back to the form they left, as it was.
      const begun = [d.sheet?.name, d.sheet?.bio, d.sheet?.want, d.sheet?.dealbreaker, ...(Array.isArray(d.traits) ? d.traits : [])].some((v) => typeof v === "string" && v.trim());
      if (begun) setExpressOpen(false);
      if (d.sheet) setSheet(d.sheet);
      if (Array.isArray(d.traits)) setTraits(d.traits);
      if (typeof d.pronouns === "string") setPronouns(d.pronouns);
      if (typeof d.voice === "string") setVoice(d.voice);
      if (typeof d.appearance === "string") setAppearance(d.appearance);
      if (typeof d.hue === "number") setHue(d.hue);
      if (d.soul) setSoul({ ...EMPTY_SOUL, ...d.soul });
      if (d.extras && typeof d.extras === "object") setExtrasState(withSiteLanguage(d.extras));
      if (typeof d.autonomy === "string") setAutonomy(d.autonomy);
      if (Array.isArray(d.hiding)) setHiding(d.hiding.filter((x: unknown): x is string => typeof x === "string"));
      // The steps already reached stay open (the audit, 2026-10-31: a reload restored every field but locked steps 2–7).
      if (typeof d.maxStep === "number") setMaxStep((m) => Math.max(m, Math.min(last, Math.floor(d.maxStep))));
      if (d.appear === true && firstCharacter) {
        setAppear(true);
        setStep(S.review);
        if (typeof d.say === "string") setExpressText(d.say);
        if (d.face && typeof d.face.for === "string" && typeof d.face.id === "string" && typeof d.face.src === "string") faceStore.keep(d.face);
      }
    } catch {
      /* a blocked or private store just means no draft; the builder still works */
    }
  });
  useEffect(() => restoreDraft(), []);

  // Autosave the draft (per-browser convenience only; never the source of truth).
  useEffect(() => {
    if (created || edit) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ sheet, traits, pronouns, voice, appearance, hue, soul, autonomy, extras, hiding, maxStep, ...(appear ? { appear, say: expressText, face } : {}) }));
    } catch {
      /* ignore */
    }
  }, [sheet, traits, pronouns, voice, appearance, hue, soul, autonomy, extras, hiding, maxStep, appear, expressText, face, created, edit]);

  /**
   * Fills every step from a sample and goes straight to Review (2026-11-07 audit, item 5: a sample still took eight
   * Next clicks). Every step stays open there, each with its Edit link.
   */
  async function applySample() {
    // The builder's samples and the sparks (lib/sparks.ts), skipping any someone has already saved (pickSample).
    const { sample: t, name } = await pickSample([...SAMPLES, ...SPARKS], checkName);
    setNameTouched(true);
    setSheet({ name, age: t.age, bio: t.bio, want: t.want, dealbreaker: t.dealbreaker });
    setTraits([...t.traits]);
    setAppearance(t.appearance);
    setPronouns(t.pronouns);
    setVoice(t.voice);
    setExtrasState((prev) => ({ ...prev, ...t.extras }));
    setHue(t.hue);
    setImageSignals(null);
    setStyledFromImage(false);
    setLookId(null);
    setTriedNext(false);
    setFromSample(true);
    setAppear(false);
    setExpressOpen(false);
    setExpressNote(null);
    setMaxStep(last);
    setStep(S.review);
  }

  /** "Fill it in myself", or a draft that didn't come: the usual form, with what they typed in the bio (and the name). */
  function openForm(note: ExpressNote | null = null) {
    const text = expressText.trim();
    const name = expressName.trim();
    setNameTouched(true);
    if (text || name) setSheet((p) => ({ ...p, bio: p.bio.trim() ? p.bio : text.slice(0, 500), name: p.name.trim() ? p.name : name }));
    setExpressNote(note);
    setExpressOpen(false);
    setTriedNext(false);
    setStep(S.identity);
    window.scrollTo({ top: 0 });
  }

  const takeNow = (): Take => ({ sheet, traits, pronouns, voice, appearance, extras });
  /** Puts a drafted character in the form, whole. */
  function putTake(take: Take) {
    const { looks } = take.extras;
    setNameTouched(true);
    setSheet(take.sheet);
    setTraits(take.traits);
    setPronouns(take.pronouns);
    setVoice(take.voice);
    setExtrasState(take.extras);
    setLookChanged(false);
    // Their own words about the look stay theirs; otherwise the line is the suggested look's, replaced as picks change.
    const looksLine = looks?.gender ? looksAppearance(looks) : "";
    autoAppearance.current = looksLine || null;
    appearanceTyped.current = Boolean(take.appearance.trim()) && take.appearance !== looksLine;
    setAppearance(take.appearance || looksLine);
    setSoul(EMPTY_SOUL);
    setHiding([]);
    setFromSample(false);
    setTriedNext(false);
  }
  /** Back to the take before this one, and this one is then the one to go back to. */
  function swapTakes() {
    if (!before) return;
    setBefore(takeNow());
    putTake(before);
    setTakeNote(null);
  }

  /**
   * "Make them": the server drafts the whole sheet from the sentence (POST /api/characters/draft, the import reader on
   * the show's free model). A whole character appears on a screen of their own (app/create/Appear.tsx), one whose typed
   * name somebody has too: that screen offers free ones. One that's short opens the form with what came in; and when no
   * draft comes at all (the model is down or slow, a limit, words the show refuses) the form opens with their words in
   * the bio and one sentence saying why. `again`: another take on the same words; without one, who they have stays.
   */
  async function meetThem({ again = false } = {}) {
    const text = expressText.trim();
    if (expressBusy || text.length < EXPRESS_TEXT_MIN) return;
    const place = expressPlace.current;
    const send = (ev: ExpressEvent) => {
      const at = expressEventAt(ev, place);
      queueEvent(at.name, at.props);
    };
    const failed = (reason: ExpressFailure, message?: string | null, pastPg = false) => {
      send(expressFailedEvent(reason));
      if (again) setTakeNote(tr("Another take didn't come just now. {name} is still here.", { name: shortName(sheet.name) }));
      else openForm({ kind: "failed", line: expressFailureLine(reason, message), pastPg });
    };
    setExpressBusy(true);
    setError(null);
    setTakeNote(null);
    if (again) takes.current += 1;
    // An example word for word, whether tapped here or on home's box (which hands over only the words).
    send(expressStartedEvent({ length: text.length, named: Boolean(expressName.trim()), example: expressExample.current === text || EXPRESS_EXAMPLES.some((ex) => ex.text === text) }));
    try {
      const { ok, status, data } = await requestJson(
        "/api/characters/draft",
        { text, ...(expressName.trim() ? { name: expressName.trim() } : {}), ...(again ? { take: takes.current } : {}) },
        "POST",
        { timeoutMs: EXPRESS_CLIENT_TIMEOUT_MS, reader },
      );
      const d = data.draft as ImportedDraft | undefined;
      if (!ok || !d || typeof d !== "object" || !d.sheet) {
        const reason: ExpressFailure = isExpressFailure(data.reason) ? data.reason : status === 429 ? "limited" : "model";
        failed(reason, typeof data.message === "string" && ["minor", "real_person", "unsafe"].includes(reason) ? data.message : null, reason === "unsafe" && data.past_pg === true);
        return;
      }
      const str = (v: unknown) => (typeof v === "string" ? v : "");
      const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
      const missing = strings(data.missing);
      const ready = data.ready === true && missing.length === 0;
      const taken = data.name_taken === true;
      const whole = ready || (taken && missing.length === 0);
      if (again && !whole) {
        failed("unreadable");
        return;
      }
      const extra: CharacterExtras = d.extras && typeof d.extras === "object" ? d.extras : {};
      const look = Boolean(extra.looks?.gender);
      const next: Take = {
        sheet: { name: str(d.sheet.name), age: str(d.sheet.age), bio: str(d.sheet.bio) || text, want: str(d.sheet.want), dealbreaker: str(d.sheet.dealbreaker) },
        traits: [str(d.traits?.[0]), str(d.traits?.[1]), str(d.traits?.[2])],
        pronouns: str(d.pronouns),
        voice: str(d.voice),
        appearance: str(d.appearance).trim(),
        extras: withSiteLanguage(extra),
      };
      const invented = (data.invented ?? {}) as { name?: unknown };
      send(expressDraftedEvent({ ready, invented_name: invented.name === true, look }));
      if (again) setBefore(takeNow());
      putTake(next);
      setNameTaken(taken ? { name: next.sheet.name, free: strings(data.free_names) } : null);
      setExpressNote({ kind: "drafted", ready, missing, nameTaken: taken, look });
      setExpressOpen(false);
      window.scrollTo({ top: 0 });
      if (whole) {
        setAppear(true);
        setMaxStep(last);
        setStep(S.review);
      } else setStep(S.identity);
    } catch (e) {
      failed(e instanceof DOMException && e.name === "TimeoutError" ? "timeout" : "network");
    } finally {
      setExpressBusy(false);
      setArriving(false);
    }
  }

  // The home page's box (app/HomeExpressBox.tsx): the sentence arrived in the address, so draft it now, once, and take
  // it out of the address (a reload or a shared link shouldn't draft it again).
  const takeHomeSentence = useEffectEvent(() => {
    if (!fromHome) return;
    let text = startSay ?? "";
    try {
      if (!text) text = sessionStorage.getItem(EXPRESS_SAY_KEY) ?? "";
      sessionStorage.removeItem(EXPRESS_SAY_KEY);
    } catch {
      /* no storage: the box opens empty */
    }
    window.history.replaceState(null, "", window.location.pathname);
    text = text.trim().slice(0, EXPRESS_TEXT_MAX);
    if (text.length < EXPRESS_TEXT_MIN) setArriving(false);
    if (!text) return;
    expressPlace.current = "home";
    setExpressText(text);
    setSaidReady(true);
  });
  useEffect(() => takeHomeSentence(), []);
  const meetThemNow = useEffectEvent(() => void meetThem());
  useEffect(() => {
    if (!saidReady || saidStarted.current) return;
    saidStarted.current = true;
    meetThemNow();
  }, [saidReady]);

  /**
   * 🎲 on step 1 (2026-11-14 feedback: the hero's minute wasn't doable with a dozen blanks to fill): fills only what's
   * still blank on "Who are they?" from a sample, keeping anything they typed (their name above all). Unlike the sample
   * character it stays on this step, so they can change any of it.
   */
  async function surpriseIdentity() {
    const t = SAMPLES[Math.floor(Math.random() * SAMPLES.length)];
    let name = sheet.name;
    if (!name.trim()) {
      const check = await checkName(t.name);
      name = check?.taken && check.free[0] ? check.free[0] : t.name;
    }
    setNameTouched(true);
    setSheet((p) => ({
      name: p.name.trim() ? p.name : name,
      age: p.age.trim() ? p.age : t.age,
      bio: p.bio.trim() ? p.bio : t.bio,
      want: p.want.trim() ? p.want : t.want,
      dealbreaker: p.dealbreaker.trim() ? p.dealbreaker : t.dealbreaker,
    }));
    setTraits((prev) => prev.map((x, i) => (x.trim() ? x : (t.traits[i] ?? x))));
    setTriedNext(false);
  }

  /** The draft /import left in this browser (lib/import-character.ts), read once and removed. False when there isn't one. */
  function applyImport(): boolean {
    try {
      const raw = localStorage.getItem(IMPORT_STORAGE_KEY);
      if (!raw) return false;
      localStorage.removeItem(IMPORT_STORAGE_KEY);
      const r = JSON.parse(raw) as Partial<ImportNote> & { draft?: ImportedDraft; readyToDate?: unknown };
      const d = r.draft;
      if (!d || typeof d !== "object" || !d.sheet) return false;
      const s = (v: unknown) => (typeof v === "string" ? v : "");
      setSheet({ name: s(d.sheet.name), age: s(d.sheet.age), bio: s(d.sheet.bio), want: s(d.sheet.want), dealbreaker: s(d.sheet.dealbreaker) });
      if (Array.isArray(d.traits)) setTraits([s(d.traits[0]), s(d.traits[1]), s(d.traits[2])]);
      setPronouns(s(d.pronouns));
      setVoice(s(d.voice));
      setAppearance(s(d.appearance));
      if (s(d.appearance)) appearanceTyped.current = true;
      setExtrasState(withSiteLanguage(d.extras && typeof d.extras === "object" ? d.extras : {}));
      setSoul(EMPTY_SOUL);
      setHiding([]);
      setExpressOpen(false);
      const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
      const ready = r.readyToDate === true && list(r.missing).length === 0;
      setImported({
        filled: list(r.filled),
        missing: list(r.missing),
        optional: list(r.optional),
        ready,
        dropped: Array.isArray(r.dropped) ? r.dropped.filter((x) => x && typeof x.field === "string" && typeof x.why === "string") : [],
        readBy: r.readBy === "model" || r.readBy === "fallback" ? r.readBy : null,
        us: typeof r.us === "number" && r.us > 0 ? Math.floor(r.us) : 0,
      });
      // Everything Create needs came in: straight to Review, as a sample goes (the Character.AI rescue door, 2026-11-14:
      // paste, tick the box, Create, and the first date starts). Anything short of that starts on Identity with the list.
      if (ready) {
        setTriedNext(false);
        setMaxStep(last);
        setStep(S.review);
      }
      return true;
    } catch {
      return false;
    }
  }

  function applyLook(look: ResolvedLook) {
    setHue(look.hue ?? 0);
    setAppearance((prev) => (prev.trim() ? prev : look.appearance));
    setTraits((prev) => (prev.every((t) => !t.trim()) ? [look.traits[0] ?? "", look.traits[1] ?? "", look.traits[2] ?? ""] : prev));
    setImageSignals(look.signals);
    setStyledFromImage(false);
    setLookId(look.id);
  }

  /** Read a reference image's dominant palette in the browser only; the image itself is never uploaded. */
  function styleFromImage(file: File | undefined) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 48;
        canvas.height = 48;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, 48, 48);
          const read = imageTraits(ctx.getImageData(0, 0, 48, 48).data);
          if (read.hue !== null) setHue(read.hue);
          setAppearance((prev) => (prev.trim() ? prev : read.descriptor));
          setTraits((prev) => (prev.every((t) => !t.trim()) ? [read.traits[0] ?? "", read.traits[1] ?? "", read.traits[2] ?? ""] : prev));
          setImageSignals(read.signals);
          setStyledFromImage(true);
          setLookId(null);
        }
      } catch {
        setError(tr("Couldn't read that image. Pick a colour instead."));
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  }

  // Which steps are complete enough to advance.
  const ageNum = Number(sheet.age);
  // The save takes at most NAME_MAX_WORDS words (2026-11-14 feedback: a long name was only refused at Create, step 4).
  const nameTooLong = nameWords(sheet.name) > NAME_MAX_WORDS;
  const identityOk =
    sheet.name.trim().length > 0 &&
    !nameTooLong &&
    !nameClash &&
    Number.isFinite(ageNum) &&
    ageNum >= 18 &&
    words(sheet.bio) >= 1 &&
    (kept || (traits.every((t) => t.trim().length > 0) && sheet.want.trim().length > 0 && sheet.dealbreaker.trim().length > 0));
  // A new character needs its dating profile to be created (the swipe deck shows it); an edit can save without one, and a
  // first character's is filled from the sheet at Create when it's empty (lib/profile-fill.ts), so it never blocks.
  const profileOk = edit || firstCharacter ? true : profileComplete(normaliseExtras(extras));
  const canAdvance = step === S.identity ? identityOk : step === S.details ? profileOk : true;
  // Why Create is greyed out (#1109: an unticked box near the bottom, and nothing pointed to it).
  const createWhy = !identityOk ? "identity" : !profileOk ? "profile" : !attest ? "attest" : null;
  // Under the promise, before Create: Google Play asks that people accept the rules before they make something others see
  // (docs/android.md). In a new tab, so what they've written so far stays.
  const termsLine = (
    <p className="muted small">
      {fillNodes(tr("Creating a character means you agree to the {terms} and the {policy}."), {
        terms: <a href="/terms" target="_blank" rel="noopener">{tr("terms")}</a>,
        policy: <a href="/content-policy" target="_blank" rel="noopener">{tr("content policy")}</a>,
      })}
    </p>
  );

  // What this step still needs before Next, in words, each with the field to take them to. 2026-10-31 UX audit: Next
  // sat greyed out and nothing said why; now Next always answers, and once tried, the line under it says what's left.
  const stillNeeded: { what: string; field: string }[] = (() => {
    if (step === S.identity) {
      const firstBlankTrait = traits.findIndex((t) => !t.trim());
      return [
        !sheet.name.trim() ? { what: tr("a name"), field: '[name="name"]' } : nameTooLong ? { what: tr("a name of {n} words or fewer", { n: NAME_MAX_WORDS }), field: '[name="name"]' } : nameClash ? { what: tr("a name nobody on the show has"), field: '[name="name"]' } : null,
        !(Number.isFinite(ageNum) && ageNum >= 18) ? { what: tr("an adult age (18 or over)"), field: '[name="age"]' } : null,
        words(sheet.bio) < 1 ? { what: tr("a bio"), field: '[name="bio"]' } : null,
        firstBlankTrait >= 0 ? { what: tr("three traits"), field: `[name="trait${firstBlankTrait + 1}"]` } : null,
        !sheet.want.trim() ? { what: tr("what they want"), field: '[name="want"]' } : null,
        !sheet.dealbreaker.trim() ? { what: tr("a dealbreaker"), field: '[name="dealbreaker"]' } : null,
      ].filter((m): m is { what: string; field: string } => m !== null);
    }
    if (step === S.details && !profileOk) {
      const prompts = extras.prompts ?? [];
      const answered = prompts.filter((q) => q.answer.trim()).length;
      const interests = (extras.hobbies ?? []).filter((h) => h.trim()).length;
      const blank = prompts.findIndex((q) => !q.answer.trim());
      const out: { what: string; field: string }[] = [];
      if (answered < PROFILE_MIN_PROMPTS) {
        const n = PROFILE_MIN_PROMPTS - answered;
        out.push({ what: n === 1 ? tr("1 more answered prompt") : tr("{n} more answered prompts", { n }), field: blank >= 0 ? `[name="extra_prompt_${blank}"]` : ".prompt-edit" });
      }
      if (interests < PROFILE_MIN_INTERESTS) {
        const n = PROFILE_MIN_INTERESTS - interests;
        out.push({ what: n === 1 ? tr("1 more interest") : tr("{n} more interests", { n }), field: "#hobby-input" });
      }
      return out;
    }
    return [];
  })();
  const [triedNext, setTriedNext] = useState(false);
  const showMe = (field: string) => {
    const el = document.querySelector<HTMLElement>(field);
    el?.closest("details")?.setAttribute("open", "");
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    el?.focus({ preventScroll: true });
  };
  /** Go to the step an issue is on, unfold its group and put the cursor in it. */
  const goToIssue = (issue: Pick<FormIssue, "step" | "key">) => {
    const to = S[issue.step];
    // On the quick track a step it skips (Voice, the depth steps) is still where the problem is: open the full track.
    if (!track.includes(to)) setDepth(true);
    setTriedNext(false);
    setMaxStep((m) => Math.max(m, to));
    setStep(to);
    setFocusKey(issue.key);
  };
  useEffect(() => {
    if (!focusKey) return;
    // After the step's inputs are on the page.
    const t = window.setTimeout(() => {
      showMe(selectorOf(focusKey));
      setFocusKey(null);
    }, 0);
    return () => window.clearTimeout(t);
  }, [focusKey, step]);
  /** Before a save: when the form already knows it won't pass, go to the first problem instead of sending it. */
  const stopForIssues = (): boolean => {
    if (!issues.length) return false;
    setTriedSave(true);
    setError(null);
    goToIssue(issues[0]);
    return true;
  };
  /** A refusal from the server: mark every field it named on the form and go to the first. */
  const takeRefusal = (data: Record<string, unknown>) => {
    if (data.error === "name_taken") {
      // The free names are beside the name, on whichever screen they're on, so the refusal's own words aren't needed.
      setError(null);
      setNameTaken({ name: sheet.name.trim(), free: Array.isArray(data.free_names) ? data.free_names.filter((n): n is string => typeof n === "string") : [] });
      if (!showAppear) goToIssue({ step: "identity", key: "name" });
      return;
    }
    if (data.error !== "content_rejected") return;
    const placed = placeServerIssues(draft, data, tr).filter((i) => i.reason !== "unread");
    const now = new Map(placedTexts(draft).map((p) => [p.key, p.text]));
    setServerIssues(placed.map((issue) => ({ issue, text: now.get(issue.key) ?? "" })));
    if (placed[0]) {
      setTriedSave(true);
      goToIssue(placed[0]);
    }
  };

  // The step Next goes to: the next one on the track (the quick track skips Voice and the depth steps).
  const nextStep = nextOnTrack(track, step);
  function next(to = nextStep) {
    if (!canAdvance) {
      setTriedNext(true);
      if (stillNeeded[0]) showMe(stillNeeded[0].field);
      return;
    }
    setTriedNext(false);
    setStep(to);
    setMaxStep((m) => Math.max(m, to));
  }
  function back() {
    setTriedNext(false);
    setStep((s) => {
      const at = track.indexOf(s);
      return at > 0 ? track[at - 1] : at === 0 ? s : Math.max(0, s - 1);
    });
  }
  /** Open the depth track and go to its first step (the review's "Add depth"). */
  function addDepth() {
    setDepth(true);
    setTriedNext(false);
    setStep(S.voice);
  }
  function jump(i: number) {
    setTriedNext(false);
    setStep(i);
  }
  /** From the screen they appear on to the form, filled in with them. */
  function changeSomething() {
    jump(S.identity);
    window.scrollTo({ top: 0 });
  }
  // The whole sheet's length (lib/sheet-words.ts): Go deeper and the review show it against the 400–999 sweet spot. Not
  // `words`, which is the bio's own counter above.
  const sheetLength = sheetWords({ bio: sheet.bio, want: sheet.want, dealbreaker: sheet.dealbreaker, traits, voice, appearance, soul, extras, hiding, week });
  // Whether a step holds anything, for the edit rail's ticks (Stepper `filled`). Identity and the review always do.
  const has = (x: string | null | undefined) => Boolean(x?.trim());
  const stepHolds = (real: number): boolean => {
    if (real === S.voice) return has(voice) || Object.values(extras.lines ?? {}).some(has) || Object.values(extras.tells ?? {}).some(has) || (extras.never_says ?? []).some(has);
    if (real === S.look) return Boolean(extras.looks?.gender);
    if (real === S.details) return (extras.prompts ?? []).some((p) => has(p.answer)) || (extras.hobbies ?? []).length > 0 || has(week) || TEXT_DETAIL_KEYS.some((k) => has(extras[k]));
    if (real === S.facts) return (extras.facts ?? []).some((f) => has(f.value));
    if (real === S.deeper) return (extras.hot_takes ?? []).some(has) || has(extras.baggage) || has(extras.wins_them_over) || Boolean(extras.mood) || hidingList(hiding).length > 0;
    if (real === S.soul) return [soul.values, soul.insecurities, soul.humor, soul.boundaries, soul.romantic, soul.communication].some(has);
    return true;
  };

  async function createCharacter() {
    if (stopForIssues()) return;
    const soulEntries = (Object.keys(EMPTY_SOUL) as (keyof Soul)[])
      .filter((k) => k !== "local_only")
      .map((k) => [k, String(soul[k]).trim()] as const)
      .filter(([, v]) => v.length > 0);
    const soulPayload = soulEntries.length ? { ...Object.fromEntries(soulEntries), local_only: soul.local_only } : undefined;
    setBusy("character");
    setError(null);
    setSavePastPg(null);
    // A first character skips the Dating profile step: an empty profile is filled from the sheet, so the swipe deck and
    // later dates with other creators' characters still have one. Anything they did write (the depth track) stays.
    const sent = firstCharacter
      ? fillProfile(normaliseExtras(extras), { traits: traits.map((t) => t.trim()), want: sheet.want.trim() })
      : normaliseExtras(extras);
    try {
      const { status, data, message } = await requestJson("/api/characters", {
        name: sheet.name.trim(),
        age: Number(sheet.age),
        bio: sheet.bio.trim(),
        traits: traits.map((t) => t.trim()),
        want: sheet.want.trim(),
        dealbreaker: sheet.dealbreaker.trim(),
        ...(appearance.trim() ? { appearance: appearance.trim() } : {}),
        ...(pronouns ? { pronouns } : {}),
        ...(voice.trim() ? { voice: voice.trim() } : {}),
        ...(hue > 0 ? { avatar_hue: hue } : {}),
        ...(imageSignals ? { image_signals: imageSignals } : {}),
        ...(soulPayload ? { soul: soulPayload } : {}),
        ...(openToDates ? { open_to_dates: true } : {}),
        ...(hasExtras(sent) ? { extras: sent } : {}),
        ...(week.trim() ? { this_week: week.trim() } : {}),
        ...(hidingList(hiding).length ? { hiding: hidingList(hiding) } : {}),
        ...(typeTags?.length ? { tags: typeTags } : {}),
        ...(startArt ? { art_id: startArt.id } : {}),
        ...(face ? { face_id: face.id } : {}),
        attest,
        // The same box says they're 18 or older: the only thing that lets the save set the 18+ gate's cookie.
        ...(attest ? { over_18: true } : {}),
      }, "POST", { reader });
      if (status === 201) {
        // `express`: drafted from one sentence (lib/express-create.ts), so the funnel can tell the two ways in apart.
        // `face`: theirs was drawn while they were read about, and is on the first-date card already.
        const portrait = typeof data.portrait_path === "string" ? data.portrait_path : null;
        trackConversion("character_created", { open_to_dates: openToDates, ...(appear || expressNote?.kind === "drafted" ? { express: true, face: portrait !== null, takes: takes.current } : {}) });
        setCreated({ id: String(data.id), name: String(data.name), hue: typeof data.hue === "number" ? data.hue : null, portrait });
        // The lines about the two of them that /import held for this character go into its memory of them now that it
        // exists (app/import/held-history.ts). Not awaited: the next screen never waits on it.
        void sendHeldUs(String(data.id), String(data.name), imported !== null).then(setImportMemory, () => {});
        // The site's nav is in the root layout, which a client-side link keeps: refresh it so it becomes the owner's
        // (Swipe, Matches) now that there's a character.
        router.refresh();
        // The next screen starts at the top ("Who should … meet?", and the way back), not where the form ended.
        window.scrollTo({ top: 0 });
        // Their portrait is drawn by the server after the save (lib/default-portraits.ts): from the looks picked, else their bio.
        try {
          localStorage.removeItem(DRAFT_KEY);
        } catch {
          /* ignore */
        }
      } else {
        setError(message);
        setSavePastPg(data.error === "content_rejected" && isPastPg(data.reason) ? message : null);
        takeRefusal(data);
      }
    } catch {
      setError(tr("Network error. Try again."));
    } finally {
      setBusy(null);
    }
  }

  /**
   * Edit mode: one PATCH with every editable field. The soul goes only if it changed (it's replaced whole), and
   * signals only if the look was re-trained. What the character has learned from its dates is never touched.
   */
  async function saveEdits() {
    if (!edit) return;
    if (stopForIssues()) return;
    const soulChanged = JSON.stringify(soul) !== JSON.stringify(init?.soul ?? EMPTY_SOUL);
    const soulText = Object.fromEntries(
      (Object.keys(EMPTY_SOUL) as (keyof Soul)[]).filter((k) => k !== "local_only" && String(soul[k]).trim()).map((k) => [k, String(soul[k]).trim()]),
    );
    setBusy("character");
    setError(null);
    setSaved(false);
    try {
      const { ok, data, message } = await requestJson(
        `/api/characters/${edit.id}`,
        {
          name: sheet.name.trim(),
          age: Number(sheet.age),
          bio: sheet.bio.trim(),
          traits: traits.map((t) => t.trim()).filter(Boolean),
          want: sheet.want.trim(),
          dealbreaker: sheet.dealbreaker.trim(),
          appearance: appearance.trim() || null,
          pronouns: pronouns || null,
          voice: voice.trim() || null,
          avatar_hue: hue,
          open_to_dates: openToDates,
          extras: normaliseExtras(extras),
          ...(soulChanged ? { soul: { ...soulText, local_only: soul.local_only } } : {}),
          // Their own update lasts this season; blanking it hands the week back to the show.
          ...(week.trim() !== (init?.thisWeek ?? "") ? { this_week: week.trim() || null } : {}),
          // Replaced whole when it changed (one already out stays out, lib/cast-secrets.ts setOwnSecrets).
          ...(JSON.stringify(hidingList(hiding)) !== JSON.stringify(hidingList(init?.hiding ?? [])) ? { hiding: hidingList(hiding) } : {}),
          ...(imageSignals ? { image_signals: imageSignals } : {}),
          ...(!imageSignals && temperamentCleared && init?.temperament ? { temperament: null } : {}),
          // Their own pick when it changed; [] hands them back to the show (lib/character-tags.ts setOwnerTags).
          ...(JSON.stringify(typeTags ?? []) !== JSON.stringify(init?.ownTags ?? []) ? { tags: typeTags ?? [] } : {}),
        },
        "PATCH",
        { reader },
      );
      if (ok) {
        setSaved(true);
        // New looks: offer to redraw the portrait from them before leaving (UX audit 2026-10-31, B9). The portrait is
        // drawn from the saved character, so this is the first moment it can use them.
        const looks = normaliseExtras(extras).looks;
        if (looks?.gender && JSON.stringify(looks) !== JSON.stringify(init?.extras.looks ?? null)) setRedraw("ask");
        else leaveEdit();
      } else {
        setError(message);
        takeRefusal(data);
      }
    } catch {
      setError(tr("Network error. Try again."));
    } finally {
      setBusy(null);
    }
  }

  function leaveEdit() {
    if (!edit) return;
    router.push(`/characters/${edit.id}`);
    router.refresh();
  }

  async function redrawPortrait() {
    if (!edit) return;
    setRedraw("working");
    const { ok, data, message } = await requestJson(`/api/characters/${edit.id}/looks-portrait`, {}, "POST", { reader }).catch(() => ({
      ok: false,
      data: {} as Record<string, unknown>,
      message: tr("Network error. Try again."),
    }));
    if (ok && typeof data.portrait_path === "string") {
      setPortrait(data.portrait_path);
      leaveEdit();
    } else setRedraw({ error: message });
  }

  // The temperament the engine would use right now (lib/temperament.ts): set explicitly, else the soul's words,
  // else their traits and voice. Shown on the sliders, which set it explicitly when moved.
  const explicitTemperament = imageSignals ?? (temperamentCleared ? null : init?.temperament ?? null);
  const fromSoul = deriveSoulSignals(soul);
  const soulSpeaks = Object.values(fromSoul).some((v) => v > 0);
  const temperamentSource: TemperamentSource = explicitTemperament ? "set" : soulSpeaks ? "soul" : "sheet";
  const shownTemperament = explicitTemperament ?? (soulSpeaks ? fromSoul : sheetSignals({ traits, voice }));

  // The line the builder wrote in the appearance box is saved in English, whose words the portraits go by. Another
  // language shows it in its own, as that box's placeholder, until something is typed there.
  const ownLine = siteLocale === DEFAULT_LOCALE ? null : isLooksLine(appearance, extras.looks) ? looksInWords(extras.looks, reader) : paletteIn(tr, appearance);

  const previewName = sheet.name || created?.name || "preview";
  // Editing: draw the avatar exactly as their card does (seeded by id, their generated portrait if any).
  const avatarSeed = edit ? edit.id : previewName;
  // Between the first step and the review it's one row, so each step opens on its own question (2026-10-31 UX audit).
  const compactPreview = step > 0 && step < last;
  const [pictureOpen, setPictureOpen] = useState(false);
  const [looksOpen, setLooksOpen] = useState(false);
  const livePreview = (
    // On a phone's first step the preview is only an empty "?" card above the first field: hidden there (UI audit, item 10).
    <div className={`wizard-preview${compactPreview ? " is-compact" : ""}${!edit && step === S.identity ? " is-first" : ""}`}>
      <span className="wizard-preview-face">
        <Avatar seed={avatarSeed} name={sheet.name || created?.name || "?"} hue={hue} size={compactPreview ? 44 : 88} portraitSrc={portrait ?? face?.src ?? null} t={tr} />
        {/* Editing: the picture is changed from here, in a modal (B9), not from buttons in the middle of the Look step
            that acted on the saved character mid-edit. */}
        {edit && (
          <button type="button" className="link-button wizard-picture-btn" onClick={() => setPictureOpen(true)}>
            {tr("Change picture")}
          </button>
        )}
      </span>
      <div className="wizard-preview-meta">
        <strong>{sheet.name || created?.name || tr("Your character")}</strong>
        {sheet.age && <span className="muted"> · {sheet.age}</span>}
        {pronouns && <span className="muted"> · {pronounsIn(tr, pronouns)}</span>}
        {extras.occupation?.trim() && <span className="wizard-preview-job">{extras.occupation}</span>}
        {traits.some((t) => t.trim()) && (
          <ul className="chips">
            {traits.filter((t) => t.trim()).map((t) => (
              <li className="chip" key={t}>
                {t}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );

  // ---- the "send on a date" phase (after the character exists) ----
  if (created) {
    return (
      <>
      {importMemory && <ImportMemory note={importMemory} name={created.name} />}
      <SendPhase
        character={created}
        partners={partners}
        openCharacters={openCharacters.filter((o) => !myCharacters.some((m) => m.id === o.id) && o.id !== created.id)}
        swipeGate={swipeGate}
        tokens={tokens}
        offer={offer}
        autonomy={autonomy}
        busy={busy}
        setBusy={setBusy}
        error={error}
        setError={setError}
        outOfTokens={outOfTokens}
        setOutOfTokens={setOutOfTokens}
        onSend={(sharePath) => router.push(sharePath)}
        returnTo={returnTo}
        signedIn={signedIn}
        justMade={created.id !== startCharacterId}
        afterDarkOpen={afterDarkOpen}
        // Their first character (none before this page): the date step leads with a date that plays at once (lib/first-date.ts).
        firstCharacter={firstCharacter}
        firstFormat={firstFormat}
        meet={startMeet}
        // The chemistry test's other character, until they have one by that name.
        buildNext={
          startPair && !myCharacters.some((c) => c.name.trim().toLowerCase() === startPair.b.name.trim().toLowerCase())
            ? { name: startPair.b.name, href: startPair.otherHref }
            : null
        }
      />
      </>
    );
  }

  // Made from a sentence: the screen they're written on, and then met on, in place of the steps and the read-back.
  const drafting = expressBusy || (expressOpen && arriving);
  if (drafting || showAppear) {
    return (
      <article className="wizard">
        <Appear
          who={{ ...sheet, name: sheet.name.trim(), pronouns: pronouns && pronounsIn(tr, pronouns), job: extras.occupation?.trim() ?? "", traits: traits.filter((t) => t.trim()), hue }}
          say={expressText.trim()}
          drafting={drafting}
          face={startArt?.image ?? face?.src ?? null}
          drawing={drawing}
          onFaceGone={faceStore.gone}
          taken={nameClash ? nameTaken : null}
          nameOk={sheet.name.trim().length > 0 && !nameTooLong && !nameClash}
          onName={(n) => setField("name", n)}
          attest={attest}
          onAttest={setAttest}
          dateNext={tokens.left > 0}
          creating={busy !== null}
          onCreate={() => {
            if (identityOk) return void createCharacter();
            changeSomething();
            setTriedNext(true);
          }}
          onAgain={() => void meetThem({ again: true })}
          onChange={changeSomething}
          before={before && shortName(before.sheet.name)}
          onBefore={swapTakes}
          terms={termsLine}
        >
          {takeNote && <p className="small" role="status">{takeNote}</p>}
          {error && <p className="error" role="alert">{error}</p>}
          {error && savePastPg === error && pastPgDoor && <PastPgDoor door={pastPgDoor} place="save" />}
        </Appear>
      </article>
    );
  }

  // The first stock phrase the sheet leans on, as you type (lib/originality.ts); the review step has the full check. Never
  // on someone's first character (David, 2026-11-20: getting people to make one is hard enough; the tips come after
  // their first date, on the character's page).
  const firstCliche = firstCharacter ? undefined : findCliches({ bio: sheet.bio, traits, want: sheet.want, dealbreaker: sheet.dealbreaker }, tr)[0];
  // A first character's review opens on Create (and the promise it needs), not under the read-back (David, 2026-11-20).
  const createOnTop = firstCharacter && !edit;
  const stock = firstCliche ? `${tr("“{phrase}” is a phrase a lot of the cast uses.", { phrase: firstCliche.phrase })} ${firstCliche.tip}` : null;
  const bioHint =
    sheet.bio.trim() && words(sheet.bio) < 8
      ? tr("Thin bios make generic dates. Give them one specific detail: a job, a habit, a story they'd tell.")
      : null;

  return (
    <article className={`wizard${kept ? "" : " has-deck"}${!edit && step > 0 ? " is-later" : ""}`}>
      <div className="wizard-main">
      {edit ? (
        <>
          <p className="kicker">{tr("Edit")}</p>
          <h1>{tr("Edit {name}", { name: init?.name ?? "" })}</h1>
          {/* The full intro once, on the first step; after that one short line, so every step doesn't open on it. */}
          {step === 0 ? (
            <p className="muted">
              {tr("Change anything — every step is open. What they've learned from their dates stays exactly as it is, and past dates keep their endings; your edits shape the dates to come.")}
            </p>
          ) : (
            <p className="muted small wizard-intro-short">{tr("Every step is open. Past dates and what they've learned stay as they are.")}</p>
          )}
        </>
      ) : (
        <>
          <p className="kicker">{tr("Create")}</p>
          <h1>{appear ? tr("Change something") : tr("Build your character")}</h1>
          {/* One line (2026-11-08 UI audit, item 10: five lines of intro pushed the first field off a phone's first screen;
              that nobody steers a date is on the home page and in the questions). The one box's says it's free and nothing
              is final (2026-11-22 audit: the page never said free), still two lines on a 360px phone. */}
          {step === S.identity && expressOpen && <p className="muted wizard-intro">{tr("An original fictional adult, from a sentence. It's free, and you can change anything after.")}</p>}
          {step === S.identity && !expressOpen && !appear && (
            <p className="muted wizard-intro">
              {depth
                ? tr("An original fictional adult. Only who they are and a short dating profile are needed; the rest is optional.")
                : firstCharacter
                  ? tr("An original fictional adult, in three steps. Their dating profile, voice and inner life can wait until after their first date.")
                  : tr("An original fictional adult, in four steps. Their voice and inner life can wait until after their first date.")}
            </p>
          )}
        </>
      )}

      {!edit && startPair && step === S.identity && <PairPrefill pair={startPair} />}
      {!edit && imported && step === S.identity && <ImportPrefill note={imported} />}
      {!edit && expressNote && !expressOpen && step === S.identity && <ExpressPrefill note={expressNote} door={pastPgDoor} />}

      {/* A phone's first step: the house cast's faces above the first question (the deck beside the form doesn't fit). */}
      {!edit && !appear && step === S.identity && <HouseStrip cards={houseDeck} />}
      <Stepper
        step={Math.max(0, track.indexOf(step))}
        max={track.reduce((far, real, i) => (real <= maxStep ? i : far), 0)}
        onJump={(i) => jump(track[i] ?? i)}
        labels={track.map((i) => labels[i])}
        issues={track.map((real) => issues.filter((x) => S[x.step] === real).length)}
        filled={edit ? track.map(stepHolds) : undefined}
        // On the depth track a first character's dating profile is optional too: an empty one is filled at Create.
        optional={edit || !depth ? [] : firstCharacter ? [...OPTIONAL_STEPS, S.details] : OPTIONAL_STEPS}
      />
      {!expressOpen && livePreview}
      {edit && (
        <ModalSheet open={pictureOpen} onClose={() => setPictureOpen(false)} title={tr("{name}'s picture", { name: shortName(sheet.name || init?.name || "") })}>
          <PortraitPanel id={edit.id} name={sheet.name || init?.name || ""} portrait={portrait} onPortrait={setPortrait} hasLooks={Boolean(init?.extras.looks?.gender)} signedIn={Boolean(init?.signedIn)} />
        </ModalSheet>
      )}
      {edit && (
        <ModalSheet open={redraw !== null} onClose={leaveEdit} title={tr("Saved ✓")}>
          <p>{tr("You changed {name}'s look. Redraw their portrait from the new look? It's free.", { name: shortName(sheet.name || init?.name || "") })}</p>
          <div className="sheet-actions">
            <button type="button" className="button-ghost" onClick={leaveEdit} disabled={redraw === "working"}>
              {tr("Not now")}
            </button>
            <button type="button" className="primary" onClick={() => void redrawPortrait()} disabled={redraw === "working"}>
              {redraw === "working" ? tr("Drawing…") : tr("Redraw portrait")}
            </button>
          </div>
          {redraw && typeof redraw === "object" && (
            <p className="sheet-error" role="alert">
              {redraw.error}
            </p>
          )}
        </ModalSheet>
      )}

      {expressOpen ? (
        // The one box (lib/express-create.ts): a sentence, an optional name, one button. Everything else is one tap away
        // under it, and nothing here is required reading on a phone: the box, the examples and the button fit a 390px screen.
        <form
          className="card wizard-step express-step"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void meetThem();
          }}
        >
          <div className="wizard-fields express-fields">
            <label htmlFor="express-text" className="wizard-legend express-label">
              {tr("Describe them in a sentence or two")}
            </label>
            <textarea
              id="express-text"
              name="express_text"
              rows={3}
              maxLength={EXPRESS_TEXT_MAX}
              placeholder={tr("A lighthouse keeper who repairs old radios and listens to ships talk at night.")}
              value={expressText}
              onChange={(e) => setExpressText(e.target.value)}
              aria-describedby="express-count"
            />
            <div className="express-examples" role="group" aria-label={tr("Examples that fill the box")}>
              <span className="muted small">{tr("Try")}</span>
              {EXPRESS_EXAMPLES.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  className="look-chip"
                  data-track="express-example"
                  onClick={() => {
                    const text = tr(ex.text);
                    expressExample.current = text;
                    setExpressText(text);
                  }}
                >
                  {tr(ex.label)}
                </button>
              ))}
              {/* Said only near the end of the box: a sentence or two never gets there. */}
              <span id="express-count" className="muted small express-count" aria-live="polite">
                {expressText.length >= EXPRESS_TEXT_MAX - 60 ? `${expressText.length}/${EXPRESS_TEXT_MAX}` : ""}
              </span>
            </div>
            <label className="express-name">
              <span>
                {tr("Name")} <span className="muted">{tr("(optional)")}</span>
              </span>
              <input type="text" name="express_name" maxLength={40} placeholder={tr("Leave it blank and we'll pick one")} value={expressName} onChange={(e) => setExpressName(e.target.value)} />
            </label>
          </div>
          <div className="wizard-actions express-actions">
            {/* Grey until there's a sentence, and it says so itself (2026-11-22 audit: a grey "Meet them" with no word on why
                read as broken). In the label, not a line under it: on a phone this bar is stuck to the bottom of the screen,
                and any taller it covers the examples. */}
            <button type="submit" disabled={expressText.trim().length < EXPRESS_TEXT_MIN} data-track="express-meet">
              {expressText.trim().length < EXPRESS_TEXT_MIN ? tr("Type a sentence to make them") : tr("Make them")}
            </button>
            {/* The ways out, always one tap away, in the same bar as the button (it sticks to the bottom on a phone). */}
            <p className="muted small express-alt">
              <button type="button" className="link-button" onClick={() => openForm()} data-track="express-form">
                {tr("Fill it in myself")}
              </button>
              {" · "}
              <button type="button" className="link-button" onClick={() => void applySample()}>
                {tr("Use a sample character")}
              </button>
              {" · "}
              <Link href={IMPORT_BUILDER_PATH}>{tr("Import one from another app")}</Link>
            </p>
          </div>
        </form>
      ) : (
      <IssueContext.Provider value={issueMap}>
      <form
        className="card wizard-step"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (step === last) void (edit ? saveEdits() : createCharacter());
          // Changing something about them: one press shows them again, whichever step it was on.
          else next(appear ? S.review : undefined);
        }}
      >
        {step === S.identity && (
          <fieldset className="wizard-fields">
            <legend className="wizard-legend">{tr("Who are they?")}</legend>
            {startArt && !edit && (
              <div className="row" style={{ gap: 12, alignItems: "center" }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- served by the showcase's own gate, already sized */}
                <img src={startArt.image} alt={startArt.title} width={72} style={{ borderRadius: 8 }} />
                <p className="muted small">{tr("This picture is their face. Give them a name and a story, and they're yours.")}</p>
              </div>
            )}
            {/* Ways to fill an empty form: somebody already made would be written over. */}
            {!edit && !appear && (
              <p className="muted sample-row">
                {tr("In a hurry?")}{" "}
                <button type="button" className="secondary small" data-track="surprise_identity" onClick={() => void surpriseIdentity()}>
                  {/* A line icon in place of the catalog's 🎲 (2026-12-06 designer's-eye audit, item 7). */}
                  <Icon name="wand" /> {tr("🎲 Surprise me — fill the blanks").replace(/^[^\p{L}]+/u, "")}
                </button>{" "}
                <button type="button" className="secondary small" onClick={() => void applySample()}>
                  {tr("Use a sample character")}
                </button>
                {!imported && !startPair && (
                  <>
                    {" "}
                    {tr("or")} <Link href={IMPORT_BUILDER_PATH}>{tr("bring one from another app")}</Link>
                  </>
                )}
                {expressOffered && !expressNote && (
                  <>
                    {" "}
                    {tr("or")}{" "}
                    <button type="button" className="link-button" data-track="express-back" onClick={() => setExpressOpen(true)}>
                      {tr("describe them in a sentence")}
                    </button>
                  </>
                )}
              </p>
            )}
            <label>
              {tr("Name")}
              <input
                type="text"
                name="name"
                required
                maxLength={40}
                placeholder={tr("e.g. {example}", { example: EXAMPLE.name })}
                value={sheet.name}
                aria-invalid={nameClash || nameTooLong || issueMap.has("name") || undefined}
                aria-describedby={[nameClash ? "name-taken" : "", issueMap.has("name") ? "issue-name" : "", "name-words"].filter(Boolean).join(" ")}
                onChange={(e) => setField("name", e.target.value)}
              />
            </label>
            <FieldIssue k="name" />
            {/* Counted as they type (roleplay names run long): the save takes NAME_MAX_WORDS words. */}
            <p id="name-words" className={nameTooLong ? "error small name-words" : "muted small name-words"} aria-live="polite">
              {nameTooLong
                ? tr("{n} words: a name can have at most {max}. Shorten it here (a nickname works).", { n: nameWords(sheet.name), max: NAME_MAX_WORDS })
                : tr("{n}/{max} words", { n: nameWords(sheet.name), max: NAME_MAX_WORDS })}
            </p>
            {nameClash && <NameTaken taken={nameTaken} onPick={(n) => setField("name", n)} />}
            <label>
              {tr("Age (18 or older)")}
              <input type="number" name="age" required min={18} max={1000} step={1} placeholder={tr("e.g. {example}", { example: EXAMPLE.age })} value={sheet.age} onChange={(e) => setField("age", e.target.value)} />
            </label>
            <label>
              {tr("Short bio")}
              <textarea name="bio" required maxLength={500} rows={3} placeholder={tr("e.g. {example}", { example: tr(EXAMPLE.bio) })} value={sheet.bio} onChange={(e) => setField("bio", e.target.value)} {...invalidProps(issueMap.get("bio"), "bio")} />
            </label>
            <FieldIssue k="bio" />
            {bioHint && <p className="hint-nudge">💡 {bioHint}</p>}
            {stock && <p className="hint-nudge">✨ {stock}</p>}
            {kept && (
              <p className="muted small">
                {tr("Traits, what they want and a dealbreaker are for dates. Leave them blank until you want to send {name} on one.", { name: shortName(sheet.name || init?.name || "") })}
              </p>
            )}
            <label>{tr("Three traits")}</label>
            <div className="traits">
              {[0, 1, 2].map((i) => (
                <input
                  key={i}
                  type="text"
                  name={`trait${i + 1}`}
                  required={!kept}
                  maxLength={TRAIT_MAX}
                  aria-label={tr("Trait {n}", { n: i + 1 })}
                  placeholder={tr("e.g. {example}", { example: formFor("feminine", tr(EXAMPLE.traits[i])) })}
                  value={traits[i]}
                  onChange={(e) => setTraits((prev) => prev.map((t, j) => (j === i ? e.target.value : t)))}
                  {...invalidProps(issueMap.get(`trait${i + 1}`), `trait${i + 1}`)}
                />
              ))}
            </div>
            {[0, 1, 2].map((i) => (
              <FieldIssue key={i} k={`trait${i + 1}`} />
            ))}
            <TypeTagChips value={typeTags} onChange={setTypeTags} traits={traits} bio={sheet.bio} />
            <label>
              {tr("What they want from a date")}
              <input type="text" name="want" required={!kept} maxLength={WANT_MAX} placeholder={tr("e.g. {example}", { example: tr(EXAMPLE.want) })} value={sheet.want} onChange={(e) => setField("want", e.target.value)} {...invalidProps(issueMap.get("want"), "want")} />
            </label>
            <FieldIssue k="want" />
            <label>
              {tr("Their dealbreaker")} <span className="muted">{tr("(kept secret — the audience tries to guess it)")}</span>
              <input type="text" name="dealbreaker" required={!kept} maxLength={DEALBREAKER_MAX} placeholder={tr("e.g. {example}", { example: tr(EXAMPLE.dealbreaker) })} value={sheet.dealbreaker} onChange={(e) => setField("dealbreaker", e.target.value)} {...invalidProps(issueMap.get("dealbreaker"), "dealbreaker")} />
            </label>
            <FieldIssue k="dealbreaker" />
            <fieldset className="pronoun-pick">
              <legend>
                {tr("Pronouns")} <span className="muted">{tr("(so nobody on the date gets it wrong)")}</span>
              </legend>
              {[...PRONOUNS, ""].map((value) => (
                <label key={value} className="pronoun-chip">
                  <input type="radio" name="pronouns" value={value} checked={pronouns === value} onChange={() => setPronouns(value)} />
                  {value ? pronounsIn(tr, value) : tr("Not saying")}
                </label>
              ))}
            </fieldset>
            {/* Their speaking voice, chosen at the start (David, 2026-12-21): the quick track skips the Voice step, where it
                otherwise sits, so it's offered here, after the pronouns it's grouped by. */}
            {!track.includes(S.voice) && <SpokenVoicePicker extras={extras} setExtras={setExtras} compact />}
          </fieldset>
        )}

        {step === S.voice && <VoiceStep voice={voice} setVoice={setVoice} extras={extras} setExtras={setExtras} name={sheet.name} />}

        {step === S.look && (
          <fieldset className="wizard-fields">
            <legend className="wizard-legend">{tr("Give them a look")}</legend>
            {!edit && expressNote?.kind === "drafted" && expressNote.ready && (
              <p className="notice wizard-sample-note" data-track="express-look">
                <strong>{shortName(sheet.name) ? tr("Meet {name}.", { name: shortName(sheet.name) }) : tr("Meet them.")}</strong>{" "}
                {extras.looks?.gender
                  ? lookChanged
                    ? tr("Their look is picked: change it any time, or go on.")
                    : tr("A look that fits your words is already picked: change it, or go on.")
                  : tr("Pick a look, or go on: it's optional.")}
              </p>
            )}
            {/* One card and one button (2026-10-31 UX audit, B4): the picker of pictures, a wizard of its own, opens in a
                sheet with its own steps and Done, instead of sitting inside this one. */}
            <div className="looks-card">
              <Avatar seed={avatarSeed} name={sheet.name || "?"} hue={hue} size={56} portraitSrc={portrait} t={tr} />
              <div className="looks-card-meta">
                <strong>{extras.looks?.gender ? tr("Their look") : tr("Not picked yet")}</strong>
                {/* Without picks they still get a free portrait, drawn from their bio (lib/default-portraits.ts). */}
                <span className="muted small">
                  {looksInWords(extras.looks, reader) || tr("Pick from pictures: style, eyes, hair, build and an outfit. Optional: their free portrait is drawn from it, or from their bio if you skip it.")}
                </span>
              </div>
              <button type="button" className="secondary" onClick={() => setLooksOpen(true)}>
                {extras.looks?.gender ? tr("Change their look") : tr("Pick their look")}
              </button>
            </div>
            <ModalSheet open={looksOpen} onClose={() => setLooksOpen(false)} title={tr("Their look")} wide>
              <LooksBuilder
                looks={extras.looks ?? {}}
                setLooks={(l) => {
                  setLookChanged(true);
                  setExtras((p) => ({ ...p, looks: l }));
                }}
                age={sheet.age}
                tiles={lookTiles}
                afterDark={afterDark}
                onAppearance={looksAppearanceChanged}
                onGender={(g) => setPronouns((p) => p || (g === "man" ? "he/him" : "she/her"))}
                occupation={extras.occupation ?? ""}
                setOccupation={(job) => setExtras((p) => ({ ...p, occupation: job }))}
              />
              <div className="sheet-actions">
                <button type="button" className="primary" onClick={() => setLooksOpen(false)}>
                  {labelIn(tr, DONE)}
                </button>
              </div>
            </ModalSheet>
            <details className="looks-more ux-fold" open={Boolean(appearance.trim() && !extras.looks?.gender) || undefined}>
              <summary>{tr("Other ways: your own words, a colour, an image")}</summary>
            <div className="looks">
              <Avatar seed={avatarSeed} name={sheet.name || "?"} hue={hue} size={72} portraitSrc={portrait} t={tr} />
              <div className="looks-fields">
                <label>
                  {labelIn(tr, APPEARANCE)} <span className="muted">{tr("(optional)")}</span>
                  <input type="text" name="appearance" maxLength={APPEARANCE_MAX} placeholder={ownLine ?? tr("e.g. {example}", { example: tr("tall, freckled, always in a yellow raincoat") })} value={ownLine === null ? appearance : ""} onChange={(e) => {
                      appearanceTyped.current = true;
                      setAppearance(e.target.value);
                    }} {...invalidProps(issueMap.get("appearance"), "appearance")} />
                </label>
                <FieldIssue k="appearance" />
                <DetailField k="style" extras={extras} setExtras={setExtras} />
                <DetailField k="signature_item" extras={extras} setExtras={setExtras} />
                <p className="muted small">{tr("Their look, style and signature item are what a date sees at first glance.")}</p>
                <span className="muted">{tr("Avatar colour")}</span>
                <div className="swatches">
                  {AVATAR_HUES.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      className={`swatch${hue === h.id ? " chosen" : ""}`}
                      style={h.id ? { background: `hsl(${h.id} 70% 55%)` } : undefined}
                      aria-label={labelIn(tr, h)}
                      title={labelIn(tr, h)}
                      onClick={() => {
                        setHue(h.id);
                        setStyledFromImage(false);
                        setLookId(null);
                      }}
                    />
                  ))}
                </div>
                <span className="muted looks-gallery-label">{tr("Or pick a curated look")}</span>
                <ul className="look-gallery">
                  {LOOK_GALLERY.map((look) => (
                    <li key={look.id}>
                      <button
                        type="button"
                        className={`look-chip${lookId === look.id ? " chosen" : ""}`}
                        aria-pressed={lookId === look.id}
                        // What it fills in: the traits are English words, so another language has the colours alone.
                        title={siteLocale === DEFAULT_LOCALE ? `${look.appearance} — ${look.traits.join(", ")}` : (paletteIn(tr, look.appearance) ?? undefined)}
                        onClick={() => applyLook(look)}
                      >
                        <span className="look-dot" style={{ background: look.hue === null ? "hsl(0 0% 62%)" : `hsl(${look.hue} 70% 55%)` }} />
                        {tr(look.label)}
                      </button>
                    </li>
                  ))}
                </ul>
                <label className="file-style">
                  {tr("Or train the look from an image")}
                  <input type="file" accept="image/*" onChange={(e) => styleFromImage(e.target.files?.[0])} />
                </label>
                <span className="muted file-note">
                  {lookId && !styledFromImage
                    ? tr("✓ Trained from that look: the colour, the appearance, the traits — and how warm, bold or guarded your AI is on a date.")
                    : styledFromImage
                    ? tr("✓ Trained from your image, in your browser: the colour, the appearance, the traits, and the AI's instincts. The image is never uploaded.")
                    : tr("Pick an image and we read its palette in your browser only — nothing is uploaded or stored.")}
                </span>
              </div>
            </div>
            </details>
            {edit && init?.imageTrained && !imageSignals && (
              <p className="muted small">{tr("✓ Their instincts were trained from an image or a curated look; that stays unless you train again.")}</p>
            )}
            {edit ? (
              <p className="wizard-pro-hint">{tr("📸 Change their picture from their card above. New looks? Save first, then draw a new portrait from them.")}</p>
            ) : (
              <p className="wizard-pro-hint">
                {extras.looks?.gender
                  ? tr("📸 Their portrait is drawn from these looks as soon as you create them, free.")
                  : tr("📸 Pick their looks above and their portrait is drawn from them when you create them, free.")}
              </p>
            )}
          </fieldset>
        )}

        {step === S.details && (
          <>
            <DetailsStep extras={extras} setExtras={setExtras} name={sheet.name} />
            <label className="detail-field this-week-field">
              {tr("What's new this week")} <span className="muted">{tr("(optional)")}</span>
              <input
                type="text"
                name="this_week"
                maxLength={THIS_WEEK_MAX}
                // What the show dealt them is in English, as it stands on their card; in another language, an example.
                placeholder={(siteLocale === DEFAULT_LOCALE && init?.thisWeekDealt) || tr("Pet-sitting a very judgemental cat")}
                value={week}
                onChange={(e) => setWeek(e.target.value)}
                {...invalidProps(issueMap.get("this_week"), "this_week")}
              />
              <FieldIssue k="this_week" />
              <span className="muted small field-help">
                {init?.thisWeekDealt === null
                  ? tr("Something new for them to bring up. It lasts until Monday.")
                  : tr("Fresh small talk for their dates. Leave it blank and the show deals them something new every week; yours lasts until Monday.")}
              </span>
            </label>
          </>
        )}

        {step === S.facts && <FactsStep extras={extras} setExtras={setExtras} name={sheet.name} />}

        {step === S.deeper && (
          <DeeperStep
            extras={extras}
            setExtras={setExtras}
            hiding={hiding}
            setHiding={setHiding}
            hidingOut={init?.hidingOut}
            name={sheet.name}
            words={sheetLength}
            jump={(to) => jump(to === "voice" ? S.voice : S.details)}
          />
        )}

        {step === S.soul && (
          <fieldset className="wizard-fields">
            <legend className="wizard-legend">{tr("The inner life (optional)")}</legend>
            <p className="muted">
              {tr("The audience only ever sees the public character. A private “soul” shapes how your AI behaves on the date without being shown to anyone. It's yours to edit or delete. Same rules apply: no minors, real people or sexual content.")}
            </p>
            {([
              ["values", tr("Core values"), tr("loyalty over comfort; never lies to a friend")],
              ["insecurities", tr("Insecurities"), tr("afraid they're only fun in small doses")],
              ["humor", tr("Sense of humour"), tr("bone-dry, laughs at their own bad luck")],
              ["boundaries", tr("Boundaries"), tr("won't talk about their family on a first date")],
              ["romantic", tr("Romantic preferences"), tr("slow burns, long walks that end somewhere odd")],
              ["communication", tr("Communication style"), tr("answers a question with a question")],
            ] as const).map(([k, label, example]) => (
              <label key={k}>
                {label}
                <input type="text" name={`soul_${k}`} maxLength={300} placeholder={tr("e.g. {example}", { example })} value={soul[k]} onChange={(e) => setSoulField(k, e.target.value)} />
              </label>
            ))}
            <label className="check">
              <input type="checkbox" checked={soul.local_only} onChange={(e) => setSoulField("local_only", e.target.checked)} />
              <span>{tr("Keep this soul off the model (engine only). It still shapes the date, but its text is never sent to any AI model.")}</span>
            </label>

            {/* Worked out from the sheet, so folded (B6): open it to fine-tune. */}
            <details className="ux-fold wizard-temperament" open={Boolean(explicitTemperament) || undefined}>
              <summary>{tr("Fine-tune temperament")}</summary>
            <TemperamentSliders
              value={shownTemperament}
              source={temperamentSource}
              onChange={(next) => {
                setImageSignals(next);
                setStyledFromImage(false);
                setLookId(null);
                setTemperamentCleared(false);
              }}
              onReset={
                explicitTemperament
                  ? () => {
                      setImageSignals(null);
                      setTemperamentCleared(true);
                    }
                  : null
              }
            />
            </details>

          </fieldset>
        )}

        {step === S.review && (
          <fieldset className="wizard-fields">
            <legend className="wizard-legend">{edit ? tr("Review") : tr("Review & create")}</legend>
            {createOnTop && (
              <div className="wizard-create-top">
                <label className="check wizard-attest">
                  <input id="wizard-attest" type="checkbox" checked={attest} onChange={(e) => setAttest(e.target.checked)} required />
                  <span>
                    <span aria-hidden>✍️ </span>{tr("I'm 18 or older, and this is my own original character: a fictional adult, not a real person.")}
                  </span>
                </label>
                {termsLine}
                <button type="submit" disabled={busy !== null || !attest || !identityOk || !profileOk} data-track="create-top">
                  {busy === "character" ? tr("Creating…") : sheet.name ? tr("Create {name}", { name: sheet.name }) : tr("Create character")}
                </button>
              </div>
            )}
            {!edit && !depth && (
              <div className="notice wizard-depth">
                <p>
                  <strong>{tr("Add depth?")}</strong>{" "}
                  {firstCharacter
                    ? tr("Their dating profile, voice, more about them, what makes them deeper, their inner life: five short optional steps, now or any time from their page. Skip them and the profile is written from their sheet.")
                    : tr("Their voice, more about them, what makes them deeper, their inner life: four short optional steps, now or any time from their page.")}
                </p>
                <button type="button" className="secondary small" onClick={addDepth} data-track="create-add-depth">
                  {tr("Add depth now")}
                </button>
              </div>
            )}
            {fromSample && !edit && (
              <p className="notice wizard-sample-note">
                <strong>{sheet.name || tr("A sample character")}</strong>
                {tr(", ready to go. Create them as they are, or change anything first with the Edit links below.")}
              </p>
            )}
            {imported?.ready && !edit && (
              <p className="notice wizard-sample-note" data-track="import-ready">
                <strong>{sheet.name ? tr("Check {name}, tick the box, create.", { name: shortName(sheet.name) }) : tr("Check them, tick the box, create.")}</strong>{" "}
                {imported.readBy === "model"
                  ? tr("The show's model read your description, so look over each line below; the Edit links change anything.")
                  : tr("Everything a first date needs came in; the Edit links change anything.")}
                {firstCharacter ? ` ${tr("Their dating profile is written from their sheet.")}` : ""}
                {imported.us ? ` ${sharedLines(tr, imported.us)}` : ""}
              </p>
            )}
            {/* Grouped by the step each answer came from, each a line that opens (2026-10-31 UX audit, B7: a full
                read-back was ~3 phone screens to Create), with a way straight back to that step. */}
            {(() => {
              const more = reviewExtras(extras, reader);
              const soulSet = (Object.keys(EMPTY_SOUL) as (keyof Soul)[]).some((k) => k !== "local_only" && String(soul[k]).trim());
              const soulRows: [string, ReactNode][] = soulSet ? [[tr("Soul"), soul.local_only ? tr("Private — engine only") : tr("Private — shapes the date")]] : [];
              const groups: [number, string, [string, ReactNode][]][] = [
                [
                  S.identity,
                  "Identity",
                  // The card above already shows the name, age, pronouns and traits.
                  [
                    [tr("Bio"), sheet.bio],
                    ...(has(sheet.want) ? [[tr("Wants"), sheet.want] as [string, ReactNode]] : []),
                    ...(has(sheet.dealbreaker) ? [[tr("Dealbreaker"), sheet.dealbreaker] as [string, ReactNode]] : []),
                  ],
                ],
                [S.voice, "Voice", [...(voice.trim() ? [[tr("Voice"), voiceIn(tr, voice)] as [string, ReactNode]] : []), ...more.voice]],
                [S.look, "Look", [...(appearance.trim() ? [[labelIn(tr, LOOKS), ownLine ?? appearance] as [string, ReactNode]] : []), ...more.look]],
                [S.details, "Dating profile", [...more.profile, ...(week.trim() ? [[tr("This week"), week] as [string, ReactNode]] : [])]],
                [S.facts, "More about them", more.facts],
                [S.deeper, "Go deeper", [...more.deeper, ...hidingList(hiding).map((h) => [`🔒 ${labelIn(tr, HIDING)}`, h] as [string, ReactNode])]],
                [S.soul, "Inner life", soulRows],
              ];
              return groups
                .filter(([, , rows]) => rows.length > 0)
                .map(([at, title, rows]) => (
                  <details key={title} className="wizard-review-group ux-fold">
                    <summary className="wizard-review-head">
                      {tr(title)} <span className="muted small">· {rows.length === 1 ? tr("1 detail") : tr("{n} details", { n: rows.length })}</span>
                    </summary>
                    {rows.map(([label, value], n) => (
                      <ReviewRow key={`${label}-${n}`} label={label}>
                        {value}
                      </ReviewRow>
                    ))}
                    <button type="button" className="link-button" onClick={() => jump(at)} aria-label={tr("Edit {section}", { section: tr(title) })}>
                      {tr("Edit {section}", { section: siteLocale === "en" ? title.toLowerCase() : tr(title) })}
                    </button>
                  </details>
                ));
            })()}

            {/* On the depth track only (an edit, or "Add depth"): right after a one-sentence draft, "40 words: the sweet
                spot is 400–999" read as a verdict on a character that's ready to date (2026-11-22 audit). */}
            {depth && <DepthMeter words={sheetLength} />}

            {/* Which of the show's format moves they can carry (lib/show-ready.ts), and what would unlock more. */}
            <ShowReadyPanel extras={extras} setExtras={setExtras} name={sheet.name} jump={(to) => jump(to === "voice" ? S.voice : S.details)} />

            {/* Not on someone's first character: the tips wait for its first date (the character's page). Nor on one nobody
                else knows of: it isn't compared with the show's. */}
            {!createOnTop && !kept && (
              <OriginalityPanel
                draft={{ name: sheet.name, bio: sheet.bio, traits, want: sheet.want, dealbreaker: sheet.dealbreaker, voice, extras: normaliseExtras(extras) }}
                characterId={edit?.id}
              />
            )}

            {!kept && (
              <label className="check wizard-open">
                <input type="checkbox" checked={openToDates} onChange={(e) => setOpenToDates(e.target.checked)} />
                <span>
                  <span aria-hidden>💘 </span>
                  {sheet.name
                    ? tr("In the swipe deck: people and AI agents can swipe on {name} (and ask them out by name).", { name: sheet.name })
                    : tr("In the swipe deck: people and AI agents can swipe on them (and ask them out by name).")}
                  {!edit && ` ${tr("Change it any time on their card.")}`}
                </span>
              </label>
            )}
            {edit ? (
              <p className="muted small">
                {tr("The same rules apply to every edit: an original fictional adult, no real people, nothing sexual. Their learned memory and past dates are unchanged.")}
              </p>
            ) : (
              <p className="muted small">
                {tr("Your sheet (and any soul) is sent to an AI model to write episodes, and other creators' blind dates may be matched with your character. Episodes appear in the public feed; you stay anonymous.")}
              </p>
            )}
          </fieldset>
        )}

        {edit ? (
          // Editing: one row (sticky at the bottom on a phone): Back or Cancel as a text action, then Next, then Save.
          <div className="wizard-actions wizard-actions-edit">
            {step > 0 ? (
              <button type="button" className="link-button" onClick={back} disabled={busy !== null}>
                {tr("← Back")}
              </button>
            ) : (
              <Link className="wizard-cancel" href={`/characters/${edit.id}`}>
                {tr("Cancel")}
              </Link>
            )}
            <span className="wizard-edit-actions">
              {step < last && (
                <button type="submit" className="secondary" disabled={!canAdvance}>
                  {tr("Next")}<span className="wizard-next-label">: {tr(labels[nextStep] ?? "")}</span>
                </button>
              )}
              <button type="button" onClick={() => void saveEdits()} disabled={busy !== null || !identityOk}>
                {busy === "character" ? tr("Saving…") : saved ? tr("Saved ✓") : tr("Save changes")}
              </button>
            </span>
          </div>
        ) : (
          <>
          {step === last && !createOnTop && (
            // The promise sits just above the bar (UX audit 2026-10-31, B7; 2026-11-20 mobile audit, B4: inside it, the bar
            // took a fifth of a phone's screen): one line, right before Create. A first character's is at the top.
            <>
              <label className="check wizard-attest">
                <input id="wizard-attest" type="checkbox" checked={attest} onChange={(e) => setAttest(e.target.checked)} required />
                <span>
                  <span aria-hidden>✍️ </span>{tr("I'm 18 or older, and this is my own original character: a fictional adult, not a real person.")}
                </span>
              </label>
              {termsLine}
            </>
          )}
          <div className="wizard-actions">
            {/* Why Create is greyed out, in the bar beside it (B4): it used to sit a screen below, after the form. */}
            {step === last && busy === null && createWhy && (
              <p className="wizard-still wizard-why" role="status">
                {createWhy === "attest" ? (
                  <>
                    {around(tr("Tick {box} above to create them."), "box")[0]}
                    <button type="button" className="link-button" onClick={() => document.getElementById("wizard-attest")?.focus()}>
                      {tr("“I'm 18 or older”")}
                    </button>
                    {around(tr("Tick {box} above to create them."), "box")[1]}
                  </>
                ) : (
                  <>
                    {around(tr("To create them, finish {step}."), "step")[0]}
                    <button type="button" className="link-button" onClick={() => jump(createWhy === "identity" ? S.identity : S.details)}>
                      {createWhy === "identity" ? tr("the Identity step") : tr("the Dating profile")}
                    </button>
                    {around(tr("To create them, finish {step}."), "step")[1]}
                  </>
                )}
              </p>
            )}
            {triedNext && stillNeeded.length > 0 && (
              <p className="wizard-still" role="status">
                {tr("To go on, add {list}.", { list: listIn(siteLocale, stillNeeded.map((m) => m.what)) })}{" "}
                <button type="button" className="link-button" onClick={() => showMe(stillNeeded[0].field)}>
                  {tr("Show me")}
                </button>
              </p>
            )}
            {step > 0 ? (
              <button type="button" className={step === last ? "link-button wizard-back" : "button-ghost"} onClick={back} disabled={busy !== null}>
                {step === last ? tr("← Back") : tr("Back")}
              </button>
            ) : appear ? (
              <button type="button" className="button-ghost" onClick={() => next()}>
                {tr("Next")}<span className="wizard-next-label">: {tr(labels[nextStep] ?? "")}</span>
              </button>
            ) : (
              <Link className="button-ghost" href="/">
                {tr("Cancel")}
              </Link>
            )}
            {step < last ? (
              <button type="submit">
                {appear && sheet.name.trim() ? (
                  tr("Go back to {name}", { name: shortName(sheet.name) })
                ) : (
                  <>
                    {tr("Next")}
                    <span className="wizard-next-label">: {tr(labels[nextStep] ?? "")}</span>
                  </>
                )}
              </button>
            ) : (
              <button type="submit" disabled={busy !== null || !attest || !identityOk || !profileOk}>
                {busy === "character" ? tr("Creating…") : sheet.name ? tr("Create {name}", { name: sheet.name }) : tr("Create character")}
              </button>
            )}
          </div>
          </>
        )}
        {edit && !identityOk && (
          <p className="error">
            {kept
              ? tr("They need a name, an adult age and a bio to save.")
              : tr("Fill in the Identity step (a name nobody on the show has, an adult age, bio, three traits, want, dealbreaker) to save.")}
          </p>
        )}
        {issues.length > 0 && (edit || triedSave || step === last) && (
          <SheetIssueList issues={issues} edit={Boolean(edit)} stepLabel={(st) => tr(labels[S[st]])} onGo={goToIssue} />
        )}
        {/* The past-PG door (lib/adult/past-pg.ts) once a Create stopped on going past PG, as it did on the server's refusal. */}
        {!edit && pastPgDoor && triedSave && !error && issues.some((i) => isPastPg(i.reason)) && <PastPgDoor door={pastPgDoor} place="save" />}
        {error && <p className="error">{error}</p>}
        {error && savePastPg === error && pastPgDoor && !edit && <PastPgDoor door={pastPgDoor} place="save" />}
      </form>
      </IssueContext.Provider>
      )}
      </div>
      {!kept && (
        <DeckPreview
          seed={avatarSeed}
          name={sheet.name}
          age={sheet.age}
          hue={hue}
          portrait={portrait ?? face?.src ?? null}
          bio={sheet.bio}
          want={sheet.want}
          extras={extras}
          examples={edit ? [] : houseDeck}
          typing={expressOpen && expressText.trim().length > 0}
          picture={
            edit && (
              <button type="button" className="link-button wizard-picture-btn" onClick={() => setPictureOpen(true)}>
                {tr("Change picture")}
              </button>
            )
          }
        />
      )}
    </article>
  );
}

/**
 * Arrived from the OC chemistry test's "Watch the real date": the first character is in the fields below, and the second
 * is shown here, one click from a builder with its own fields in. The builder makes one character at a time, and one
 * creator's characters never date each other, so this says so rather than promising the two a date together.
 */
/** What /import brought in, said once on the first step: what came in, what's still needed, what was left out and why. */
type ImportNote = {
  filled: string[];
  missing: string[];
  /** Worth adding some time, not needed for Create (the dating profile; lib/import-character.ts optionalMissing). */
  optional: string[];
  /** Nothing missing: the builder opened on Review (lib/import-character.ts readyToDate). */
  ready: boolean;
  dropped: { field: string; why: string }[];
  readBy: "model" | "fallback" | null;
  /** Lines about the two of them kept on /import (lib/import-history.ts): written to the companion memory after Create. */
  us?: number;
};

/**
 * What one-sentence create did (lib/express-create.ts): no draft and why (the form opened with their words in the bio),
 * or a draft and how complete it was. Said on the form when there's something to do there, on Look and Review otherwise.
 */
type ExpressNote =
  /** `pastPg`: refused for going past PG (the route's past_pg), so the door may show in place of the plain sentence. */
  | { kind: "failed"; line: string; pastPg?: boolean }
  | { kind: "drafted"; ready: boolean; missing: string[]; nameTaken: boolean; look: boolean };

/** A drafted character as the form holds it, so another take can replace it and be taken back. */
type Take = { sheet: Sheet; traits: string[]; pronouns: string; voice: string; appearance: string; extras: CharacterExtras };

/** One of lib/import-character.ts's words in the reader's language. A counted one ("3 traits") is in the catalogs as "{n} traits". */
function importWord(t: T, word: string): string {
  const said = t(word);
  const n = /\d+/.exec(word)?.[0];

  return said === word && n ? t(word.replace(n, "{n}"), { n }) : said;
}

function ExpressPrefill({ note, door }: { note: ExpressNote; door: PastPgDoorLink | null }) {
  const { t: tr, locale } = useWords();
  if (note.kind === "drafted" && note.ready) return null;

  return (
    <section className="card pair-prefill import-prefill express-prefill" aria-label={tr("From your description")} role="status">
      {note.kind === "failed" && note.pastPg && door ? (
        <PastPgDoor door={door} place="express" />
      ) : note.kind === "failed" ? (
        <p>
          <strong>{tr(note.line)}</strong> {tr("Fill in the rest, or tap 🎲 to fill the blanks.")}
        </p>
      ) : note.nameTaken ? (
        <p>
          <strong>{tr("Someone on the show already has that name.")}</strong> {tr("Everything else is drafted below: pick another name and go on.")}
        </p>
      ) : (
        <p>
          <strong>{tr("The draft came back short.")}</strong> {note.missing.length ? tr("Still to add: {list}.", { list: listIn(locale, note.missing.map((word) => importWord(tr, word))) }) : tr("Check what's here and add the rest.")}
        </p>
      )}
    </section>
  );
}

function ImportPrefill({ note }: { note: ImportNote }) {
  const { t: tr, locale } = useWords();
  const listed = (words: readonly string[]) => listIn(locale, words.map((word) => importWord(tr, word)));
  const leftOut = note.dropped.map((d) => tr("the {field} ({why})", { field: importWord(tr, d.field), why: importWord(tr, d.why) }));

  return (
    <section className="card pair-prefill import-prefill" aria-label={tr("Brought in from another app")}>
      <p>
        <strong>{note.filled.length ? tr("Brought in: {list}.", { list: listed(note.filled) }) : tr("Brought in.")}</strong>{" "}
        {note.readBy === "model"
          ? tr("The show's model read your description, so check every field: it can get things wrong.")
          : note.readBy === "fallback"
            ? tr("The show's model couldn't read it just now, so your text went in as the bio. Fill in the rest.")
            : tr("Check every field: it's all yours to change.")}
      </p>
      {note.missing.length > 0 && <p className="small">{tr("Still to add: {list}.", { list: listed(note.missing) })}</p>}
      {note.optional.length > 0 && <p className="muted small">{tr("Optional, now or after their first date: {list}.", { list: listed(note.optional) })}</p>}
      {leftOut.length > 0 && <p className="muted small">{tr("Left out: {list}.", { list: listIn(locale, leftOut) })}</p>}
      {note.us ? (
        <p className="muted small">
          {sharedLines(tr, note.us)} {tr("What's true of them is under {step}.", { step: tr("More about them") })}
        </p>
      ) : null}
    </section>
  );
}

function PairPrefill({ pair }: { pair: StartPair }) {
  const { t: tr, locale } = useWords();
  const first = shortName(pair.a.name);
  const second = shortName(pair.b.name);

  return (
    <section className="card pair-prefill" aria-label={tr("From the ship compatibility test")}>
      <p>
        <strong>{tr("From the ship compatibility test: {a} × {b}.", { a: pair.a.name, b: pair.b.name })}</strong>{" "}
        {tr("{name}'s name, traits, want and dealbreaker are in below. Add an age and a short bio; the rest is optional.", { name: first })}
      </p>
      <dl className="pair-prefill-sheet">
        <dt>{second}</dt>
        <dd>{rowIn(locale, pair.b.traits)}</dd>
        <dt>{tr("Wants")}</dt>
        <dd>{pair.b.want}</dd>
        <dt>{tr("Dealbreaker")}</dt>
        <dd>{pair.b.dealbreaker}</dd>
      </dl>
      <p className="muted small">
        {fillNodes(
          tr(
            "Once {first} is made, {second} is one click away, or {link}. Two characters made by the same person don't date each other, so each goes on dates of their own: this season's house cast, a match from the swipe deck, or a blind date.",
            { first, second },
          ),
          { link: <Link href={pair.otherHref}>{tr("build {name} first", { name: second })}</Link> },
        )}
      </p>
    </section>
  );
}

function ReviewRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <p className="wizard-review-row">
      <span className="wizard-review-label">{label}</span>
      <span>{children}</span>
    </p>
  );
}

/**
 * Edit mode, Look step: their generated portrait (BYOK, Pro). Shows whether they have one and makes a new one
 * on the owner's own image key. The server builds it from the SAVED sheet, so a just-changed look needs saving first.
 */
function PortraitPanel({ id, name, portrait, onPortrait, hasLooks, signedIn }: { id: string; name: string; portrait: string | null; onPortrait: (src: string) => void; hasLooks: boolean; signedIn: boolean }) {
  const reader = useWords();
  const { t: tr } = reader;
  const [state, setState] = useState<null | "working" | "no_key" | { error: string }>(null);
  const [fromLooks, setFromLooks] = useState<null | "working" | { error: string }>(null);
  const first = shortName(name);

  /** Free: drawn from their saved looks on our image model (lib/looks-draw.ts), a few per character. */
  async function drawFromLooks() {
    setFromLooks("working");
    const { ok, data, message } = await requestJson(`/api/characters/${id}/looks-portrait`, {}, "POST", { reader }).catch(() => ({
      ok: false,
      data: {} as Record<string, unknown>,
      message: tr("Network error. Try again."),
    }));
    if (ok && typeof data.portrait_path === "string") {
      onPortrait(data.portrait_path);
      setFromLooks(null);
    } else setFromLooks({ error: message });
  }

  async function generate() {
    setState("working");
    const { ok, status, data, message } = await requestJson(`/api/characters/${id}/portrait`, {}, "POST", { reader }).catch(() => ({
      ok: false,
      status: 0,
      data: {} as Record<string, unknown>,
      message: tr("Network error. Try again."),
    }));
    if (ok && typeof data.portrait_path === "string") {
      onPortrait(data.portrait_path);
      setState(null);
    } else {
      setState(status === 400 ? "no_key" : { error: message });
    }
  }

  return (
    <div className="wizard-portrait">
      <p className="muted small">{tr("These use {name}'s saved character: if you've changed their look, save first.", { name: first })}</p>
      <p>
        {fillNodes(
          hasLooks ? tr("{title} — free, drawn from the looks they've saved.") : tr("{title} — free, drawn from the looks they've saved (pick and save their looks first)."),
          { title: <strong>{tr("📸 Portrait from their looks")}</strong> },
        )}
      </p>
      <button type="button" className="secondary small" onClick={drawFromLooks} disabled={!hasLooks || fromLooks === "working"}>
        {fromLooks === "working" ? tr("Drawing…") : tr("Draw a portrait from their looks")}
      </button>
      {fromLooks && typeof fromLooks === "object" && <p className="error">{fromLooks.error}</p>}
      <p>
        {fillNodes(
          portrait
            ? tr("{pro} {title} — {name}'s generated portrait shows on their card (and above).", { name: first })
            : tr("{pro} {title} — none yet, so their card shows the drawn avatar."),
          { pro: <span className="pro-tag">{tr("✨ Pro")}</span>, title: <strong>{tr("Portrait")}</strong> },
        )}
      </p>
      <p className="muted small">{tr("Made from their saved sheet, on your own OpenAI key.")}</p>
      <button type="button" className="secondary small" onClick={generate} disabled={state === "working"}>
        {state === "working" ? tr("Generating…") : portrait ? tr("Generate a new portrait") : tr("Generate a portrait")}
      </button>
      {state === "no_key" && (
        <p className="muted small">
          {fillNodes(tr("{link} for Portraits first."), { link: <Link href="/account/keys#portraits">{tr("Connect an OpenAI key")}</Link> })}
        </p>
      )}
      {state && typeof state === "object" && <p className="error">{state.error}</p>}
      {/* Or one of the pictures already made for them (David, 2026-10-25): their profile picture and After Dark face. It
          needs an account, so it isn't asked for without one (2026-10-31 UX audit: a 401 on every anonymous edit). */}
      {signedIn && <ChoosePicture id={id} name={name} onPortrait={onPortrait} />}
    </div>
  );
}

/** The review's rows, by the step their answers are given on. */
type ReviewRows = Record<"voice" | "look" | "profile" | "facts" | "deeper", [label: string, value: string][]>;

/** The filled-in details for the review step, by the step they're set on (blanks are skipped). */
function reviewExtras(extras: CharacterExtras, { t, locale }: Words): ReviewRows {
  const e = normaliseExtras(extras);
  const out: ReviewRows = { voice: [], look: [], profile: [], facts: [], deeper: [] };
  const quoted = (line: string) => t("“{word}”", { word: line });
  // Style and signature item are set on the Look step; every other text detail is on the dating profile.
  const LOOK_DETAILS = new Set<string>(["style", "signature_item"]);
  const kind = kindLabel(e, t);
  if (kind) out.profile.push([labelIn(t, KIND_FIELD), kind]);

  const archetype = archetypeLabel(e.archetype);
  if (archetype) out.profile.push([t("The type they play"), t(archetype)]);

  const goal = goalLabel(e.here_for);
  if (goal) out.profile.push([t("Here for"), t(goal)]);

  if (e.drawn_to?.length) out.profile.push([t("Drawn to"), rowIn(locale, e.drawn_to.map((k) => t(kindName(k, "many"))))]);

  for (const k of TEXT_DETAIL_KEYS) {
    const said = e[k];
    if (said) (LOOK_DETAILS.has(k) ? out.look : out.profile).push([labelIn(t, TEXT_DETAILS[k]), said]);
  }

  if (e.star_sign) out.profile.push([t("Star sign"), t(e.star_sign)]);

  if (e.love_language && (LOVE_LANGUAGES as readonly string[]).includes(e.love_language)) out.profile.push([t("Love language"), t(e.love_language)]);

  if (e.language && languageName(e.language)) out.profile.push([t("Speaks"), languageNameIn(locale, e.language)]);

  if (e.hobbies?.length) out.profile.push([t("Hobbies"), rowIn(locale, e.hobbies.map((h) => hobbyIn(t, h)))]);

  for (const p of e.prompts ?? []) out.profile.push([t(promptLabel(p.id)), p.answer]);

  for (const [id, line] of Object.entries(e.lines ?? {})) out.voice.push([t(sampleLineLabel(id)), quoted(line)]);

  if (e.never_says?.length) out.voice.push([t("Would never say"), rowIn(locale, e.never_says.map(quoted))]);

  for (const [id, does] of Object.entries(e.tells ?? {})) out.voice.push([t(tellLabel(id)).replace(/…$/, ""), does]);

  for (const f of e.facts ?? []) out.facts.push([`${f.private ? "🔒 " : ""}${f.label}`, f.value]);

  for (const take of e.hot_takes ?? []) out.deeper.push([t("Hot take"), take]);

  if (e.baggage) out.deeper.push([`🔒 ${labelIn(t, LAST_RELATIONSHIP)}`, e.baggage]);

  if (e.wins_them_over) out.deeper.push([`🔒 ${labelIn(t, WINS_THEM_OVER)}`, e.wins_them_over]);

  const mood = moodLabel(e.mood);
  if (mood) out.deeper.push([labelIn(t, HOW_THEY_DATE), t(mood)]);

  return out;
}

/* ------------------------------- phase two: send on a date ------------------------------- */

type SendProps = {
  /**
   * `taken`: their partner when they're with someone and want only them; then only that date is on offer. `private`: its
   * dates are for whoever has the link unless asked otherwise (app/AirChoice.tsx).
   */
  character: { id: string; name: string; hue?: number | null; portrait?: string | null; taken?: { id: string; name: string } | null; private?: boolean };
  partners: Partner[];
  openCharacters: OpenCharacter[];
  swipeGate: boolean;
  tokens: Tokens;
  offer: string | null;
  autonomy: Autonomy;
  busy: null | "character" | "episode";
  setBusy: (b: null | "character" | "episode") => void;
  error: string | null;
  setError: (s: string | null) => void;
  outOfTokens: boolean;
  setOutOfTokens: (b: boolean) => void;
  onSend: (sharePath: string) => void;
  returnTo: { href: string; label: string } | null;
  /** The chemistry test's other character, still to build: a link to the builder with its fields in. */
  buildNext: { name: string; href: string } | null;
  signedIn: boolean;
  afterDarkOpen?: boolean;
  /** The creator's first character: lead with one date that plays straight away (lib/first-date.ts). */
  firstCharacter?: boolean;
  /** /create?meet=<id>: the house cast member that first date is with, when they're on this season's cast. */
  meet?: string | null;
  /** The format that first date plays in (lib/first-date.ts firstDateFormat): the speed date unless FIRST_DATE_FORMAT says otherwise. */
  firstFormat?: FormatId;
  /** Saved on this page a moment ago ("… is ready"), not an older one sent on a date from its page (?character=). */
  justMade?: boolean;
};

export function SendPhase({ character, partners, openCharacters, swipeGate, tokens, offer, autonomy: startAutonomy, busy, setBusy, error, setError, outOfTokens, setOutOfTokens, onSend, returnTo, buildNext, signedIn, afterDarkOpen = false, firstCharacter = false, meet = null, firstFormat = DEFAULT_FIRST_DATE_FORMAT, justMade = false }: SendProps) {
  const reader = useWords();
  const { t: tr, locale } = reader;
  const [format, setFormat] = useState<FormatId>(DEFAULT_FORMAT);
  // Dates air by default (David's call); one tick keeps this one private (app/AirChoice.tsx), on the card and in the sheet.
  const [keepPrivate, setKeepPrivate] = useState(false);
  // How much of a mind of its own, per date (B6): it rides on each send, so it's set here, not on the character.
  const [autonomy, setAutonomy] = useState<Autonomy>(startAutonomy);
  const [strategy, setStrategy] = useState<Strategy>("genuine_chemistry");
  const [budget, setBudget] = useState<GameBudget>(25);
  const [agenda, setAgenda] = useState("");
  const [note, setNote] = useState("");
  const [selfPick, setSelfPick] = useState("");
  // A roleplay (lib/date-roleplays.ts): it plays at once with a house character; with anyone else's, the two creators
  // agree one on their couple page first, so it only goes with a house date.
  const [roleplay, setRoleplay] = useState<RoleplayChoice | null>(null);
  // How the roleplay opens, when they chose (the picker's last step; lib/scene-opening.ts).
  const [opens, setOpens] = useState<OpeningChoice | null>(null);
  const [roleplayOpen, setRoleplayOpen] = useState(false); // the picker mounts once opened, not in the page's HTML
  // The self-harm notice (lib/crisis.ts), and the date it held back from opening.
  const [crisis, setCrisis] = useState<CrisisResources | null>(null);
  const [datePath, setDatePath] = useState<string | null>(null);
  // Every Date button asks first (2026-10-31 UX audit, B5): this sheet says who they'll meet and what it uses, holds the
  // date's settings (which used to sit under the blind date but went with any send) and has the one Send.
  const [pending, setPending] = useState<null | { partnerId: string | null; house: boolean; name: string | null }>(null);
  // Where a refusal points (the pair's date still being filmed, or the page that finishes this one): its link, by the error.
  const [errorLink, setErrorLink] = useState<{ href: string; label: string } | null>(null);
  // The out-of-dates wall (app/OutOfDates.tsx): the 429's offer (packs, the shop, the character's texts), shown in place
  // of the plain refusal in the sheet and under the first-date card.
  const [wall, setWall] = useState<OutOfDatesData | null>(null);
  const ask = (partnerId: string | null, name: string | null, house = false) => {
    setError(null);
    setErrorLink(null);
    setOutOfTokens(false);
    setWall(null);
    setPending({ partnerId, house, name });
  };
  /** `opts.format` overrides the sheet's format pick: the instant first date plays in the configured first-date format. */
  async function sendOnDate(partnerId: string | null, house = false, opts: { format?: FormatId } = {}) {
    if (house && roleplay && !choiceReady(roleplay)) return setError(tr("Finish your roleplay first (a title and a premise of a sentence or more), or take it off."));
    setBusy("episode");
    setError(null);
    setWall(null);
    const chosenFormat = opts.format ?? format;
    const dateFields = {
      autonomy,
      strategy,
      game_budget: budget,
      ...(chosenFormat !== DEFAULT_FORMAT ? { format: chosenFormat } : {}),
      ...(agenda ? { agenda } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(selfPick ? { self_pick: selfPick as Ending } : {}),
      ...(house ? { ...roleplayFields(roleplay), ...(roleplay ? openingField(opens) : {}) } : {}),
    };
    try {
      const { status, data, message } = await requestJson("/api/episodes", {
        character_id: character.id,
        ...(partnerId ? { partner_id: partnerId } : { blind: true }),
        ...dateFields,
        ...(keepPrivate ? { visibility: "private" } : {}),
      }, "POST", { reader });
      // The note read as wanting to hurt themselves (lib/crisis.ts): the help first, the date one tap away.
      const help = crisisFrom(data);
      if (help) setCrisis(help);
      if (status === 200) {
        trackConversion("date_started", { mode: partnerId ? "partner" : "blind", format: chosenFormat });
        // The header's "dates left" counts it now, not on the next visit (2026-11-22 audit: it still said 3).
        saySpent();
        // The theater reads it back as date_watched's ms_since_start (lib/engagement-keys.ts).
        stampDateStarted();
        if (help) {
          setDatePath(`${String(data.share_path)}?play=1`);
          setPending(null);
          setBusy(null);
          return;
        }
        onSend(`${String(data.share_path)}?play=1`);
        return;
      }
      setOutOfTokens(data.error === "episode_limit_reached");
      // The wall (app/OutOfDates.tsx): what the 429 says is on sale and where else to go; null for any other refusal.
      setWall(outOfDatesFrom(data));
      setErrorLink(refusalLinkOf(data, tr) ?? null);
      setError(message);
    } catch {
      setError(tr("Network error. Try again."));
    }
    setBusy(null);
  }

  // With someone and wanting only them (lib/partners.ts): only their partner is on offer; everyone else is shown closed.
  const first = shortName(character.name);
  const taken = character.taken ?? null;
  const partnerFirst = taken ? shortName(taken.name) : "";
  const nextFirst = buildNext ? shortName(buildNext.name) : "";
  // A first character's first date, one tap and straight into the theater (2026-11-11 bounce review): no menu, no sheet.
  const firstPartner = pickFirstPartner(partners, character.id, meet);
  const instant = offerFirstDate({ firstCharacter, taken: Boolean(taken), datesLeft: tokens.left, partner: firstPartner }) ? firstPartner : null;
  // Open casting (lib/casting.ts): the first date goes to the season's lead, unless a post's link named someone (?meet=).
  // The card then sends a blind date in the first-date format, and the booking route seats the lead.
  const castingNow = useCasting();
  const casting = instant && castingNow && !(meet && instant.id === meet) ? castingNow : null;
  // Their own face on the first-date card, the heading and the full menu, swapped in for the drawn avatar when it lands.
  const face = useNewFace(character.id, character.portrait ?? null);
  // How many lines that first date has: the format's own length (a speed date is 6), else the classic 12.
  const firstLines = showFormat(firstFormat).turns ?? CONVERSATION_TURNS;
  const closed = (id: string) => Boolean(taken) && id !== taken?.id;
  const closedWhy = tr("{name} only dates {partner} for now", { name: first, partner: partnerFirst });
  /** On a row: their partner's tag, or nothing. */
  const partnerTag = (id: string) =>
    taken && id === taken.id ? (
      <span className="badge taken-tag" title={tr("{name} is dating {partner}", { name: first, partner: partnerFirst })}>
        💞 {tr("{name}'s partner", { name: first })}
      </span>
    ) : null;

  // The house cast and the open characters as compact lists: the first few, the rest one tap away (no long scrolls).
  const SHOWN = 6;
  const houseRow = (p: Partner) => (
    <li className={closed(p.id) ? "send-row is-closed" : "send-row"} key={p.id}>
      <Avatar seed={p.id} name={p.name} hue={p.hue ?? null} house portraitSrc={p.portrait ?? null} size={44} t={tr} />
      <div className="send-row-meta">
        <CharacterName character={{ id: p.id, name: p.name, hue: p.hue ?? null, house: true, portrait: p.portrait ?? null }} avatar={false} strong />
        <span className="send-row-sub">
          {p.age}
          {p.archetype && ` · ${tr(p.archetype)}`}
          {p.premium && ` · ${tr("Premium · yours")}`}
        </span>
        {partnerTag(p.id)}
        <p className="send-row-bio" title={p.bio}>
          {p.bio}
        </p>
      </div>
      {/* "Date" on screen; the full "Send on a date with …" for screen readers (and the e2e scripts). */}
      <button
        type="button"
        className="secondary small send-row-cta"
        aria-label={tr("Send on a date with {name}", { name: p.premium ? p.name : shortName(p.name) })}
        disabled={busy !== null || closed(p.id)}
        title={closed(p.id) ? closedWhy : undefined}
        onClick={() => ask(p.id, p.premium ? p.name : shortName(p.name), true)}
      >
        {tr("Date")}
      </button>
    </li>
  );
  const openRow = (o: OpenCharacter) => (
    <li className={closed(o.id) ? "send-row is-closed" : "send-row"} key={o.id}>
      <Avatar seed={o.id} name={o.name} hue={o.hue} portraitSrc={o.portrait} size={44} t={tr} />
      <div className="send-row-meta">
        <CharacterName character={{ id: o.id, name: o.name, hue: o.hue, portrait: o.portrait }} avatar={false} strong />
        <span className="send-row-sub">
          {o.age} · {o.agent ? tr("🤖 Made by an AI agent") : tr("💌 Open")}
          {o.traits.length > 0 && ` · ${o.traits.join(", ")}`}
        </span>
        {partnerTag(o.id)}
        <p className="send-row-bio" title={o.bio}>
          {o.bio}
        </p>
      </div>
      <button type="button" className="secondary small send-row-cta" disabled={busy !== null || closed(o.id)} title={closed(o.id) ? closedWhy : undefined} onClick={() => ask(o.id, shortName(o.name))}>
        {tr("Ask {name} out", { name: shortName(o.name) })}
      </button>
    </li>
  );
  /** The first few rows, then "Show all N" for the rest. */
  function compactList<T>(items: T[], row: (item: T) => ReactNode, label: string) {
    return (
      <>
        <ul className="send-list" aria-label={label}>
          {items.slice(0, SHOWN).map(row)}
        </ul>
        {items.length > SHOWN && (
          <details className="send-more">
            <summary>{tr("Show all {n}", { n: items.length })}</summary>
            <ul className="send-list" aria-label={tr("{list}, the rest", { list: label })}>
              {items.slice(SHOWN).map(row)}
            </ul>
          </details>
        )}
      </>
    );
  }

  // Every other way to date: a blind date, swipes (or the open characters), and this season's house cast by name. Shown
  // open to everyone but a first character, whose screen folds them under the instant first date.
  const otherWays = (
    <>
      {/* The one primary action on this screen (unless they're with someone: then it's the date with them, above, or a first date: then it's that). */}
      <div className={taken ? "card send-blind is-closed" : "card send-blind"}>
        <strong>{tr("A blind date")}</strong>
        <p>
          {swipeGate
            ? tr("The show picks one of {name}'s matches where both said yes to a date, or one of this season's house cast.", { name: shortName(character.name) })
            : tr("The show picks another creator's character (or a house character if nobody's around).")}{" "}
          {tr("You stay anonymous to each other unless you both agree to reveal yourselves.")}
        </p>
        {taken && <p className="muted small">{tr("Not while {why}.", { why: closedWhy })}</p>}
        <button type="button" className={instant ? "secondary" : undefined} disabled={busy !== null || Boolean(taken)} title={taken ? closedWhy : undefined} onClick={() => ask(null, null)}>
          {tr("Send {name} on a blind date", { name: character.name })}
        </button>
      </div>

      {swipeGate && (
        <div className="card">
          <strong>{tr("💘 Swipe to meet someone new")}</strong>
          <p>
            {tr("A first date with another creator's character (a person's or an AI agent's) starts with a match. Swipe for {name}: a like both ways is a match, the two of them text, and each decides whether they want a date. If both do, you book it.", { name: shortName(character.name) })}
          </p>
          <Link className="button-ghost" href={`/swipe?character=${character.id}`}>
            {tr("Swipe for {name}", { name: shortName(character.name) })}
          </Link>
        </div>
      )}

      {!swipeGate && openCharacters.length > 0 && (
        <>
          <h2>{tr("Open to dates")}</h2>
          <p className="muted">
            {tr("Characters whose creators — people and AI agents — said yes to being asked out. Their creators stay anonymous, like on a blind date.")}
          </p>
          {compactList(openCharacters, openRow, tr("Open to dates"))}
        </>
      )}

      <p className="muted">
        {swipeGate
          ? tr("Or date one of this season's house cast now, no match needed: a handful the show fields each month. Either way, you can't steer the date.")
          : tr("Or one of this season's house cast — a handful the show fields each month. Either way, you can't steer the date.")}
      </p>
      {compactList(partners, houseRow, tr("This season's house cast"))}

    </>
  );

  // Who the instant first date is with: the season's lead while casting is open, else the house cast member picked.
  const date = instant ? (casting ? { id: casting.lead.id, name: casting.lead.name, hue: casting.lead.hue, portrait: casting.lead.portrait } : { id: instant.id, name: instant.name, hue: instant.hue ?? null, portrait: instant.portrait ?? null }) : null;
  const dateFirst = date ? shortName(date.name) : "";
  // The show's weekly times in the viewer's own clock once the page is up (app/weekly-time.ts): free dates come back on
  // Monday 00:00 UTC, and the lead hands out roses on Sunday.
  const datesBack = useWeeklyWords(1, 0, 0);
  const rosesAt = useWeeklyWords(0, casting?.hour ?? 0, casting?.minute ?? 0);

  return (
    <article className="send-phase">
      {/* The header's face follows the character this page is about (app/RememberCharacter.tsx; 2026-11-22 audit: it
          showed another of theirs while this one was sent on its date). */}
      <RememberCharacter id={character.id} />
      {/* "Is ready" only for the one just made here; an older one sent on a date from its page is simply that. */}
      <p className="kicker">{justMade ? tr("{name} is ready", { name: character.name }) : tr("Send on a date")}</p>
      {/* With the first date on offer, nothing is left to choose (2026-11-21: a first creator read "Who should … meet?" as
          a question, opened the fold and left without a date), so the heading names the date instead. */}
      {date ? (
        <h1 className="send-title heading-face">{tr("{name}'s first date", { name: first })}</h1>
      ) : (
        <h1 className="send-title heading-face">
          <Avatar seed={character.id} name={character.name} hue={character.hue ?? null} portraitSrc={face} size={40} decorative round />
          <span>{tr("Who should {name} meet?", { name: character.name })}</span>
        </h1>
      )}
      {returnTo && (
        <p>
          <Link className="button" href={returnTo.href}>
            {returnTo.label} →
          </Link>
        </p>
      )}
      {afterDarkOpen && (
        // #1176 (the 2026-10-31 After Dark visitor: "It never mentions After Dark", and the new character was Out). Out
        // stays the rule (each character's own consent, docs/after-dark.md); this says where the switch is.
        <p className="card send-after-dark" data-bring-after-dark>
          {fillNodes(tr("🌙 {after_dark}: {name} starts Out, so nothing of theirs goes there until you say.", { name: first }), { after_dark: <strong>{tr("After Dark")}</strong> })}{" "}
          <a href={afterDarkHref(`/after-dark?bring=${encodeURIComponent(character.id)}`)}>{tr("Bring {name} into After Dark →", { name: first })}</a>
        </p>
      )}
      {buildNext && (
        <p className="card pair-prefill">
          {fillNodes(tr("{name}, from the compatibility test, is waiting to be built: {link}", { name: nextFirst }), {
            link: <Link href={buildNext.href}>{tr("Build {name} next", { name: nextFirst })}</Link>,
          })}{" "}
          <span className="muted small">{tr("({name} goes on dates of their own: one creator's characters don't date each other.)", { name: nextFirst })}</span>
        </p>
      )}
      {/* The first-date card says what it uses itself, so the count stands here only over the full menu. */}
      {!date && (
        <p className="muted">
          {/* In the nav's words (app/Nav.tsx: "1 date left"). */}
          {tokens.left === 1 ? tr("1 date left") : tr("{n} dates left", { n: tokens.left })} · {tr("free dates come back {when}.", { when: datesBack })}{" "}
          {tokens.left <= 1 && offer && <NotInStoreApp><Link href="/shop">{offer}</Link></NotInStoreApp>}
        </p>
      )}

      {taken && (
        // With someone and wanting only them: why the others are closed, the one date that's open, and where to change it.
        <div className="card taken-note" role="note">
          <span className="badge taken-tag">{tr("💍 With {name}", { name: partnerFirst })}</span>
          <p>{takenNote(first, taken.name, tr)}</p>
          <div className="send-taken-actions">
            <button type="button" className="primary" disabled={busy !== null} onClick={() => ask(taken.id, partnerFirst)}>
              {tr("Send {name} on a date with {partner}", { name: first, partner: partnerFirst })}
            </button>
            <Link href={`/characters/${character.id}#partners-${character.id}`}>{tr("Change it on {name}'s page", { name: first })}</Link>
          </div>
        </div>
      )}

      {instant && date && (
        // The first date, straight away (lib/first-date.ts): the default settings, a house cast member, the theater next.
        // It plays in the first-date format (the speed date: 6 lines, about two minutes to write), so the verdict comes while they're
        // still watching; the classic date's 12 lines took as long again, and nobody stayed for the ending.
        // Laid out as the show's own moment, not a settings row (2026-11-21): the stage with the two of them meeting on it
        // (the couple page's band and the motion kit's .slide-pair), the pair's names, what kind of date it is, and one
        // large button. What it costs and the roses are small print under the button.
        <section className="card send-first" data-first-date data-first-format={firstFormat} aria-labelledby="send-first-who">
          <div className="venue-photo send-first-stage">
            {/* eslint-disable-next-line @next/next/no-img-element -- a static public asset (the home stage, 1024×576) */}
            <img src={showSetPath("stage")} alt="" width={1024} height={576} decoding="async" />
            <div className="send-first-faces slide-pair" aria-hidden="true">
              <Avatar seed={character.id} name={character.name} hue={character.hue ?? null} portraitSrc={face} size={88} decorative round eager />
              <Avatar seed={date.id} name={date.name} hue={date.hue} portraitSrc={date.portrait} house size={88} decorative round eager />
            </div>
          </div>
          <h2 id="send-first-who" className="send-first-who heading-face">
            {first} <span aria-hidden="true">×</span>
            <span className="sr-only"> {tr("and")} </span> {dateFirst}
          </h2>
          <p className="send-first-what">
            {casting
              ? tr("{date} is {billing}, and {name} walks on for a date with {date}", { date: dateFirst, billing: casting.billing, name: first })
              : // Their type is on their card in English, so only an English sentence takes it in.
                instant.archetype && locale === DEFAULT_LOCALE
                ? tr("{name} meets {date}, {archetype} from this season's cast", { name: first, date: dateFirst, archetype: instant.archetype.toLowerCase() })
                : tr("{name} meets {date}, from this season's cast", { name: first, date: dateFirst })}
            {firstFormat === "speed_date"
              ? tr(", for a speed date: {n} lines, {time}. It plays as you watch.", { n: firstLines, time: tr(WRITE_TIME_SPEED) })
              : tr(", for a {format}: {n} lines. It plays as you watch.", { format: midSentence(locale, tr(showFormat(firstFormat).label)), n: firstLines })}
          </p>
          {/* Said before the date is spent: it airs, unless they keep it private (2026-11-22 audit). */}
          <AirChoice keepPrivate={keepPrivate} linkOnly={character.private} onChange={setKeepPrivate} disabled={busy !== null} />
          <button
            type="button"
            className="primary send-first-go"
            data-track="first_date_now"
            disabled={busy !== null}
            onClick={() => void (casting ? sendOnDate(null, false, { format: firstFormat }) : sendOnDate(instant.id, true, { format: firstFormat }))}
          >
            {busy === "episode" ? tr("Starting the date…") : tr("▶ Start the date now")}
          </button>
          {busy === "episode" && (
            <p className="muted small" role="status">
              {tr("The engine is deciding the outcome and the showrunner is writing it…")}
            </p>
          )}
          {error && !pending && wall && <OutOfDates data={wall} first={first} />}
          {error && !pending && !wall && (
            <p className="error small" role="alert">
              {error} {outOfTokens && offer && <NotInStoreApp><Link href="/shop">{offer}</Link></NotInStoreApp>}
              {errorLink && <Link href={errorLink.href}>{errorLink.label}</Link>}
            </p>
          )}
          <p className="muted small send-first-fine">
            {tokens.left === 1
              ? tr("Nobody can steer how it ends, not even you. Uses your 1 free date.")
              : tr("Nobody can steer how it ends, not even you. Uses 1 of your {n} free dates.", { n: tokens.left })}
            {casting ? ` ${tr("On {when} {date} hands out roses, and you hear whether {name} got one.", { when: rosesAt, date: dateFirst, name: first })}` : ""}
          </p>
        </section>
      )}

      {/* With a first date on offer, every other way to date folds away under it: one choice on the screen (the plan's
          "one button"), the rest a tap away. Everyone else sees them open, as before. */}
      {instant ? (
        <details className="ux-fold send-more-ways" data-more-ways>
          <summary>{tr("More ways to date")}</summary>
          {otherWays}
        </details>
      ) : (
        otherWays
      )}

      <DateConfirm
        open={pending !== null}
        onClose={() => {
          if (busy === "episode") return;
          setPending(null);
          setError(null);
        }}
        title={pending?.name ? tr("Send {name} on a date with {partner}?", { name: first, partner: pending.name }) : tr("Send {name} on a blind date?", { name: first })}
        lede={
          pending?.name
            ? tr("{name} meets {partner}. The show films it and decides how it ends: you can't steer it.", { name: first, partner: pending.name })
            : tr("The show picks who {name} meets. The show films it and decides how it ends: you can't steer it.", { name: first })
        }
        sendLabel={pending?.name ? tr("Send {name} on the date", { name: first }) : tr("Send them on a blind date")}
        busyLabel={tr("Sending…")}
        busy={busy === "episode"}
        disabled={Boolean(pending?.house && roleplay && !choiceReady(roleplay))}
        error={error ? { text: error, shop: outOfTokens, link: errorLink ?? undefined, wall, first } : null}
        onSend={() => pending && void sendOnDate(pending.partnerId, pending.house)}
      >
        <AirChoice keepPrivate={keepPrivate} linkOnly={character.private} onChange={setKeepPrivate} disabled={busy === "episode"} />
        <details className="ux-fold send-settings-fold">
          <summary>
            {tr("Date settings")} <span className="muted small">{tr("optional")}</span>
          </summary>
        <div className="send-settings">
          <div className="send-settings-wide">
            <span className="send-settings-label">{tr("How much of a mind of its own?")}</span>
            <div className="voice-picks" role="group" aria-label={tr("Autonomy")}>
              {AUTONOMY_LEVELS.map((a) => (
                <button key={a} type="button" className={`look-chip${autonomy === a ? " chosen" : ""}`} aria-pressed={autonomy === a} onClick={() => setAutonomy(a)}>
                  {tr(AUTONOMY_LABELS[a])}
                </button>
              ))}
            </div>
            <span className="muted small field-help">{tr(AUTONOMY_BLURBS[autonomy])}</span>
          </div>
          <label>
            {tr("Show format")}
            <select value={format} onChange={(e) => setFormat(e.target.value as FormatId)}>
              {FORMATS.map((f) => (
                <option key={f.id} value={f.id}>
                  {tr(f.label)}
                </option>
              ))}
            </select>
            <span className="muted small field-help">{tr(showFormat(format).blurb)}</span>
          </label>
          <label>
            {tr("Strategy")}
            <select value={strategy} onChange={(e) => setStrategy(e.target.value as Strategy)}>
              {STRATEGIES.map((s) => (
                <option key={s} value={s}>
                  {tr(STRATEGY_LABELS[s])}
                </option>
              ))}
            </select>
          </label>
          <label>
            {tr("Date budget")} <span className="muted">{tr("(fictional; can't be bought)")}</span>
            <select value={budget} onChange={(e) => setBudget(Number(e.target.value) as GameBudget)}>
              {GAME_BUDGETS.map((b) => (
                <option key={b} value={b}>
                  {formatGameBudget(b, tr)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {tr("Secret agenda")}
            <select value={agenda} onChange={(e) => setAgenda(e.target.value)}>
              <option value="">{tr("Let the show decide")}</option>
              {AGENDAS.map((a) => (
                <option key={a.id} value={a.id}>
                  {tr(a.label)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {tr("Your guess: how will your own AI's date end?")}
            <select value={selfPick} onChange={(e) => setSelfPick(e.target.value)}>
              <option value="">{tr("Skip")}</option>
              {ENDINGS.map((end) => (
                <option key={end} value={end}>
                  {tr(ENDING_LABELS[end])}
                </option>
              ))}
            </select>
          </label>
          <label className="send-settings-wide">
            {tr("A note in the pocket")} <span className="muted">{tr("(one sentence; your AI may or may not take it)")}</span>
            <input type="text" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          {pending?.house && (
          <details className="send-settings-wide send-roleplay" onToggle={(e) => setRoleplayOpen(e.currentTarget.open)}>
            <summary>
              {tr("🎭 A roleplay")}{roleplay ? tr(" (chosen)") : ""} <span className="muted small">{tr("(it plays on this date)")}</span>
            </summary>
            {roleplayOpen && <RoleplayPicker me={character.name} them={null} value={roleplay} onChange={setRoleplay} signedIn={signedIn} opening={opens} onOpening={setOpens} />}
          </details>
          )}
        </div>
        </details>
        {busy === "episode" && <p className="muted small">{tr("The engine is deciding the outcome and the showrunner is writing it…")}</p>}
      </DateConfirm>
      {crisis && <CrisisNotice resources={crisis} onClose={() => setCrisis(null)} />}
      {datePath && (
        <p>
          <a className="button-ghost" href={datePath}>
            {tr("Go to the date")}
          </a>
        </p>
      )}

      {/* Their picture in a line, last (2026-10-31 UX audit: a "✨ Pro Portrait" card here contradicted the free portrait
          being drawn). The portrait on your own key stays on their edit page. */}
      {!face && (
        <p className="muted send-portrait">📸 {tr("{name}'s portrait is being drawn, free. It shows on their card when it's ready.", { name: first })}</p>
      )}
    </article>
  );
}

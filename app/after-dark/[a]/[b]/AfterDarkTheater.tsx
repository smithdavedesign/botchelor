"use client";

import { Fragment, useEffect, useEffectEvent, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import Scene from "@/app/Scene";
import OverlayClose from "@/app/OverlayClose";
import { useOverlay } from "@/app/useOverlay";
import ChatThread from "@/app/ChatThread";
import { useReplay } from "@/app/useReplay";
import { AUTOPLAY_THEATER_AHEAD } from "@/lib/adult/autoplay";
import type { PublicBeat } from "@/lib/adult/beats";
import type { MoveLog } from "@/lib/adult/continuity";
import type { Suggestion } from "@/lib/adult/director";
import type { SceneLine } from "@/lib/adult/scenes";
import type { Turn } from "@/lib/conversation";
import type { CharacterRef } from "@/lib/game";
import { PLACE_LABEL_MAX, venueName, type PlaceId } from "@/lib/venues";
import { useSteadySet } from "./useSteadySet";
import { TheaterListen } from "./Listen";
import PlaceSound from "./PlaceSound";
import CaptureMenu from "./CaptureMenu";
import SceneBackdrop from "./SceneBackdrop";
import { useSceneMedia } from "./useSceneMedia";
import { presenceUrl, usePresence } from "./usePresence";
import { talkUrl, useTalks } from "./useTalks";
import { stagePicture, threadPictures, useMomentPictures } from "./useMomentPictures";
import { useDrawAhead } from "./useDrawAhead";
import TalkPlayer from "./TalkPlayer";
import LivingFace from "../../LivingFace";
import Avatar from "@/app/Avatar";
import Loading from "@/app/Loading";
import VideoChoice from "./VideoChoice";
import type { NightChapter } from "@/lib/adult/nights";
import type { ReelScope } from "@/lib/adult/reels";
import CharacterName from "@/app/CharacterName";
import WriterPicker from "../../WriterPicker";
import type { WriterOptions } from "@/lib/adult/writer";
import { libraryVenueFor, type CatalogScene } from "@/lib/adult/scene-catalog";
import SetSceneModal, { preloadScenes, type RoleplayPick } from "./SetSceneModal";
import PictureContext from "./PictureContext";
import type { Readiness } from "@/lib/adult/readiness";
import SetupForPictures from "../../SetupForPictures";
import type { PictureEdit } from "@/lib/adult/beats";
import { roleplayById, type Roleplay } from "@/lib/adult/roleplays";
import TokenPrice from "../../TokenPrice";

/** A saved chapter the 📖 menu can play again (lib/adult/scenes.ts AdultNight, trimmed). */
export type ChapterEntry = { id: string; chapter: number | null; lines: number; created_at: string; place: string | null; night?: number };

/**
 * A scene line as a date turn: its *actions* apart from what they say. #1040 (the 2026-10-30 ad visitor: "stage
 * directions under the wrong speaker, or as bare '…' lines"): every *…* run counts, leading, in the middle, trailing or
 * several, joined in order; what's left is the speech, with no stray asterisk and no quotes left wrapping nothing. A line
 * that's only actions says "…" (the thread shows it as that line's stage direction).
 */
export function lineToTurn(l: SceneLine): Turn {
  const actions: string[] = [];
  const spoken = l.text
    .replace(/\*+([^*]*?)\*+/g, (_, act: string) => {
      if (act.trim()) actions.push(act.trim());
      return " ";
    })
    // An unclosed * (the writer cut off mid-direction): the rest of the line is that direction.
    .replace(/\*([^*]*)$/, (_, act: string) => {
      if (act.trim()) actions.push(act.trim());
      return " ";
    })
    // Quotes that wrapped a direction and nothing else ("'*clears throat*'").
    .replace(/(["'“‘])\s*(["'”’])/g, " ")
    .replace(/\s+([,.!?;:…])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
  const dialogue = /^["'“”‘’\s]*$/.test(spoken) ? "" : spoken;
  // The narrated style (lib/narration.ts): the line's prose goes with it, and ChatThread shows it around the words.
  return { side: l.who, act: 0, dialogue: dialogue || "…", action: actions.join(" · "), emotion: "", interest: 0, ...(l.beat && (l.beat.before || l.beat.after) ? { beat: l.beat } : {}) };
}

/** A steer said back, in quotes, cut at 80 characters. */
const quotedSteer = (direction: string): string => {
  const words = direction.trim().replace(/\s+/g, " ");
  return `"${words.length > 80 ? `${words.slice(0, 79).trimEnd()}…` : words}"`;
};

/**
 * #1136 (the 2026-10-31-1644 visitor's top suggestion: "show when it was only partly followed"; the 2026-11-01-1105 one:
 * a nudge "acknowledged… but only loosely followed, with no sign of it"): a steer whose lines didn't show it, said under
 * them in place of "Steered", with Steer again beside it (lib/adult/quality.ts steerFollowed reads it from its key words).
 */
export function unfollowedNote(u: { text: string; followed: "partly" | "no" }): string {
  return `${u.followed === "no" ? "Not followed" : "Only partly followed"}: ${quotedSteer(u.text)}.`;
}

/**
 * #1017 (the 2026-10-30 ad visitors: "I only found out the steer was queued by seeing the lines change", "nothing on
 * screen showed the steer was queued or used"): the steer said back under the bar, while its lines are written and once
 * they're in, with what the mode does, so a nudge that's only worked toward doesn't look ignored.
 */
export function steerEcho(direction: string, mode: "nudge" | "direct", done: boolean): string {
  const quoted = quotedSteer(direction);
  if (!done) return `🎬 Steering (${mode}): ${quoted}. Writing the next lines…`;
  return mode === "direct"
    ? `🎬 Steered (direct): ${quoted}. These lines act on it now.`
    : `🎬 Steered (nudge): ${quoted}. They work toward it at the scene's own pace, over this step and the next few.`;
}

/**
 * The set to stand them in: the date's own venue while they're still there, else a named stage for wherever the scene
 * has gone ("elsewhere@his apartment"), which the scene draws as a generic set with the place's name.
 */
export function stageFor(place: string | null, dateVenue: string | null): PlaceId | null {
  if (!place) return (dateVenue as PlaceId | null) ?? null;
  // A library venue picked by name in the scene picker: its own reviewed set.
  const library = libraryVenueFor(place);
  if (library) return library as PlaceId;
  if (dateVenue) {
    // Whole words that name the place, never a time of day ("a rooftop pool at midnight" isn't "bowling on league night").
    const words = (venueName(dateVenue).toLowerCase().match(/[a-z]{5,}/g) ?? []).filter((w) => !TIME_WORDS.has(w));
    const said = new Set(place.toLowerCase().match(/[a-z]+/g) ?? []);
    if (words.some((w) => said.has(w))) return dateVenue as PlaceId;
  }
  return `elsewhere@${place.slice(0, PLACE_LABEL_MAX)}` as PlaceId;
}

/**
 * The label over the stage: the chapter's roleplay, and what they're doing at the line on screen in the writer's own words
 * (lib/adult/doing.ts): "🕶️ The bodyguard · holding the stalled lift's door". Never a stock phrase for how far it's gone
 * (David, 2026-10-25: "talking and flirting is still wrong, we can't hard code this: he is entering as a bodyguard who
 * has never crossed the line"): a line the writer didn't say it for shows the roleplay alone, or nothing. A new chapter
 * with no lines yet says which chapter it is.
 */
export function stageLabel(
  scene: { lines: SceneLine[]; stage: number; chapter?: number; roleplay?: RoleplayPick },
  shown: number,
  /** The owner's own roleplays (lib/studio/library.ts), beside the show's. */
  mine: readonly Roleplay[] = [],
): string | null {
  const rp = scene.roleplay ? (roleplayById(scene.roleplay.id) ?? mine.find((r) => r.id === scene.roleplay!.id) ?? null) : null;
  const withRoleplay = (label: string | null) => (rp ? (label ? `${rp.icon} ${rp.title} · ${label}` : `${rp.icon} ${rp.title}`) : label);
  if (!scene.lines.length) return withRoleplay(scene.chapter && scene.chapter > 1 ? `Chapter ${scene.chapter}` : null);
  return withRoleplay(scene.lines[Math.max(0, shown - 1)]?.doing ?? null);
}

/**
 * Before the night's first line (David, 2026-10-25: "we shouldn't get the date started until the user hits play or sets
 * the scene"): where they'll be and who they're playing, with Start. A later chapter carries straight on.
 */
export const awaitingStart = (scene: { lines: readonly unknown[]; chapter?: number }): boolean => !scene.lines.length && (scene.chapter ?? 1) === 1;

/**
 * #1030 (the 2026-10-30 ad visitor: "after switching to the hotel corridor, the first line was still the old diner
 * conversation"): where this chapter's paid cuts (Set the scene, lib/adult/scenes.ts setSceneTo) start, so the thread
 * can draw a "Now: <place>" divider there and the stage can leave the old place's bubbles behind. The last cut at a line
 * wins (a second pick before Next replaces the first); a cut past the lines there are (a rewind) is dropped.
 */
export function sceneCuts(scene: { lines: readonly unknown[]; chapter?: number; moves?: readonly MoveLog[] | null }): { at: number; place: string }[] {
  const byLine = new Map<number, string>();
  for (const m of scene.moves ?? []) {
    if (m.taken && m.reason === "set_scene" && m.chapter === (scene.chapter ?? 1) && m.at <= scene.lines.length) byLine.set(m.at, m.to);
  }
  return [...byLine].sort(([x], [y]) => x - y).map(([at, place]) => ({ at, place }));
}

/** #1029: discreet mode's one-time hint in the theater, remembered per browser (a convenience: without storage it shows again next time). */
const BLUR_HINT_KEY = "bz_ad_blur_hint_seen";

/**
 * #1029 (the 2026-10-30 ad visitor: "Dex and Nell are blurred colored squares … nothing on screen says which"): while
 * discreet mode blurs pictures (app/after-dark/discreet.css), the theater says so once, the first time it opens in this
 * browser, and how to see them. It goes after 20 seconds or on ✕.
 */
function BlurHint() {
  const ref = useRef<HTMLParagraphElement>(null);
  const [show, setShow] = useState(false);
  useEffect(() => {
    // Only when blur is on here: the layouts' wrapper says so (lib/adult/discreet.ts DISCREET_ATTR).
    if (!ref.current?.closest('[data-ad-discreet="blur"]')) return;
    try {
      if (window.localStorage.getItem(BLUR_HINT_KEY)) return;
      window.localStorage.setItem(BLUR_HINT_KEY, "1");
    } catch {
      // No storage (a private window): show it this time all the same.
    }
    setShow(true);
    const t = window.setTimeout(() => setShow(false), 20_000);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <p ref={ref} className="ad-blur-hint" role="status" hidden={!show}>
      <span>
        🔒 Pictures are blurred for privacy: tap one to show it, or turn blur off in <a href="/after-dark/account#privacy">🔒&nbsp;Privacy</a>.
      </span>
      <button type="button" className="ad-blur-hint-close" aria-label="Dismiss" onClick={() => setShow(false)}>
        ✕
      </button>
    </p>
  );
}

/** The heats' labels on the suggestion chips (the page's are the same). */
// "mild" is the wildcard now (lib/adult/director.ts): the key stays so stored scenes still read.
const HEAT_WORD: Record<Suggestion["heat"], string> = { mild: "Surprise me", flirty: "Flirt", spicy: "Spicy" };

const TIME_WORDS: ReadonlySet<string> = new Set(["night", "nights", "evening", "morning", "midnight", "after", "late", "dusk", "sunset", "golden", "hour"]);

const lastOf = (turns: Turn[], side: "a" | "b") => {
  for (let i = turns.length - 1; i >= 0; i--) if (turns[i].side === side) return turns[i].dialogue;
  return null;
};

/**
 * After Dark's theater (David, 2026-10-18: "more immersive"): the show's stage, full screen, the two of them in the
 * place the scene has got to, line by line, with the steer and "Next" inside it, so the scene carries on without
 * leaving. Opens on the latest lines; ↻ plays it from the top. A saved night (no onWrite) plays back from the top.
 * The steer has the page's Nudge/Direct choice too (David, 2026-10-21: no direct way to steer from the theater).
 * Autoplay (lib/adult/autoplay.ts) writes the next lines by itself while the last few are still playing. The last step's
 * suggested next moves (lib/adult/director.ts) sit over the steer: one tap sends one as a nudge.
 * Beat pictures (lib/adult/beats.ts): when playback reaches a moment worth a picture, it stops and asks; 📸 pictures the
 * line on screen whenever the viewer likes.
 * The theater is the only way to watch now (David, 2026-10-25: "force them to watch in theaters"): the page opens on it,
 * and what the page's form did lives here too: the whisper to one of them, Rewind, Redo and Start over. The top bar has
 * 📖 the chapter (and every saved one to play again), 📍 Set the scene (a picker of every place, SetSceneModal.tsx) and
 * 🎬 the video; play, pause, from the top, catch up and listen sit bottom right, like a video player's.
 */
export default function AfterDarkTheater({
  scene,
  characters,
  busy = false,
  note = null,
  noteShort = null,
  steerAgain = null,
  onWrite,
  steerDraft,
  steerMode = "nudge",
  onSteerMode,
  keepSteer = false,
  onKeepSteer,
  autoplay = false,
  onAutoplay,
  onSetScene,
  onMakeVideo,
  onPlanVideo,
  writer = null,
  videoChapters = [],
  videoTokens = 8,
  videoFree = "on your key",
  moveTokens = 1,
  chapterTokens = 0,
  chapterIncluded = false,
  readiness = [],
  videoNote = null,
  mediaPaused = null,
  feedbackRef = null,
  suggestions = [],
  onSuggest,
  beats = [],
  onBeat,
  onPictureNow,
  onPicturesLanded,
  picture = null,
  onExit,
  pageTabs,
  onPageTab,
  lastNight = null,
  crisis = null,
  whisperTo = null,
  onWhisperTo,
  whispers = null,
  steps = null,
  chapters = [],
  night,
  onReplayChapter,
  scenes = [],
  myRoleplays = [],
  onScenario,
  makeMore = false,
  phoneSheet = false,
  studios = [],
}: {
  scene: {
    lines: SceneLine[];
    place: string | null;
    stage: number;
    dateVenue: string | null;
    set?: string | null;
    chapter?: number;
    roleplay?: RoleplayPick;
    /** Their latest date's setting, where an unplaced night picks up. */
    dateSetting?: string | null;
    /** Where they agreed by text to go (lib/adult/scenes.ts textedPlan): the night starts there, and the place is locked. */
    planned?: { place: string } | null;
    /** This chapter's moves (lib/adult/continuity.ts MoveLog): a paid cut draws its "Now: <place>" divider (#1030). */
    moves?: readonly MoveLog[] | null;
    /** The pair's hard-no chips (lib/adult/limits.ts): Set the scene marks a roleplay whose heat runs into one. */
    hardNos?: readonly string[];
  };
  characters: [CharacterRef, CharacterRef];
  busy?: boolean;
  note?: string | null;
  /** The writing note in a few words, for a phone (writingShortFor). */
  noteShort?: string | null;
  /** #1136: the last steer, when its lines followed it only partly or not at all, and sending it again (unfollowedNote). */
  steerAgain?: { text: string; followed: "partly" | "no"; onResend: () => void } | null;
  /** The crisis notice (app/CrisisNotice.tsx), when the viewer's own steer tripped lib/crisis.ts: shown over the stage. */
  crisis?: ReactNode;
  /** Writes the next lines; without it, this is a saved night's playback. */
  onWrite?: (direction: string) => Promise<boolean | void>;
  /** A steer to put back in the box (#1147: one sent before the page closed that never reached the writer). */
  steerDraft?: string | null;
  /** How strongly a steer is taken: worked toward (nudge) or done now (direct). Shared with the page's form. */
  steerMode?: "nudge" | "direct";
  onSteerMode?: (mode: "nudge" | "direct") => void;
  /** Whether a Direct steer is sent to be kept for the rest of the chapter (lib/adult/scenes.ts KeptSteer), and its switch. */
  keepSteer?: boolean;
  onKeepSteer?: (keep: boolean) => void;
  /** The scene carries on by itself, no Next needed. Shared with the page's form, which says when it stops. */
  autoplay?: boolean;
  onAutoplay?: (on: boolean) => void;
  /** Scene & roleplay: take them anywhere (1 token; null stays put) and set the chapter's roleplay (lib/adult/roleplays.ts). */
  onSetScene?: (place: string | null, roleplay: RoleplayPick) => Promise<void>;
  /**
   * The video of the night (lib/adult/reels.ts), in their voices, for `videoTokens`: of this chapter, or of the whole
   * night (`videoChapters`, every chapter since it began), as the viewer picks.
   */
  onMakeVideo?: (scope: ReelScope) => Promise<void>;
  /** Plan the video as a storyboard instead of filming it straight away (docs/PRDs/reel-storyboard.md). */
  onPlanVideo?: (scope: ReelScope) => Promise<void>;
  /** Who writes the lines (lib/adult/writer.ts): the ✍️ button in the tool row, live only. */
  writer?: WriterOptions | null;
  videoChapters?: readonly NightChapter[];
  videoTokens?: number;
  /** What a video that costs no tokens says (SceneWriter videoFree): "on your key", or "free" for an admin. */
  videoFree?: string;
  /** Taking them somewhere else mid-night (lib/allowance.ts SET_SCENE_TOKEN_COST; 0 for an admin): on the picker's Go. */
  moveTokens?: number;
  /** A chapter's price for this viewer (0: free, an admin): Start and the Next that opens a chapter say it. */
  chapterTokens?: number;
  /** Chapters are included with the viewer's subscription (#1005; David, 2026-10-30): Start and Next say "included". */
  chapterIncluded?: boolean;
  /** Whether each of them is set up for pictures (lib/adult/readiness.ts): the start card's checklist. */
  readiness?: readonly Readiness[];
  videoNote?: string | null;
  /** Hive's breaker is open (lib/adult/hive-limit.ts): the clip and video buttons are disabled, with this as their tooltip. */
  mediaPaused?: string | null;
  /**
   * What these lines are, for their 👍/👎 (lib/line-feedback.ts): the running scene's id, or the saved night's. A scene's
   * votes move to the night its chapter is filed as, so the running scene's are read again when its lines are replaced.
   */
  feedbackRef?: string | null;
  /** The last step's suggested next moves, and what a tap does (sends it as a nudge). */
  suggestions?: Suggestion[];
  onSuggest?: (text: string) => Promise<void>;
  /** The chapter's moments worth a picture; the viewer's answer to one; and Picture this, at a line. */
  beats?: readonly PublicBeat[];
  onBeat?: (id: string, answer: "now" | "later", guide?: { custom?: string; edit?: PictureEdit }) => Promise<void>;
  onPictureNow?: (line: number, guide?: { custom?: string; edit?: PictureEdit }) => Promise<void>;
  /** A moment's picture the stage hadn't seen drawn has landed (Draw ahead's come in the background): the gallery asks again. */
  onPicturesLanded?: () => void;
  /**
   * #1039 (the 2026-10-30 ad visitor: "after pressing 'Create picture' there was no visible progress"): a picture the
   * viewer asked for is being drawn (said at once, from the press), or has just landed (said for a few seconds).
   */
  picture?: "drawing" | "landed" | null;
  onExit: () => void;
  /**
   * #1061 (the 2026-10-30 ad visitor: "the Gallery / Make / Set up / Two sides tabs are hidden under the full-screen
   * theater"): the page's tabs. A strip along the theater's bottom since the 2026-11-01 After Dark review (they were in ⋯,
   * and picking one left the theater): the page opens one over the scene.
   */
  pageTabs?: readonly { id: string; label: string }[];
  onPageTab?: (id: string) => void;
  /**
   * The night that just ended, while the new one hasn't started (David, 2026-11-01: "once the night is over you can't go
   * back and make a video of the night"): where it went, to watch again or film.
   */
  lastNight?: {
    label: string;
    videoTokens: number;
    canVideo: boolean;
    /** Its video being made (the progress line), or already made: then it's watched, not made again. */
    videoMaking?: string | null;
    videoReady?: boolean;
    onWatch: () => void;
    onVideo: () => void;
    onPlayVideo?: () => void;
  } | null;
  /** The steer goes to one of them only, as a whisper (lib/adult/director.ts); null: to the scene. Shared with the page. */
  whisperTo?: "a" | "b" | null;
  onWhisperTo?: (who: "a" | "b" | null) => void;
  /** The whispers they're carrying, with a way to forget each (the page draws them). */
  whispers?: ReactNode;
  /** Rewind, Redo and Start over, in the ⋯ menu: live only. */
  steps?: { canRewind: boolean; redoTitle: string; canReset: boolean; onRewind: () => void; onRedo: () => void; onReset: () => void } | null;
  /** The saved chapters, newest night first, for the 📖 menu: one plays again over the theater. */
  chapters?: readonly ChapterEntry[];
  /** Which night this is, counted from the pair's first (lib/adult/nights.ts nightNumbers): the 📖 chip says it. */
  night?: number;
  onReplayChapter?: (id: string) => void;
  /** Every place Set the scene can pick (lib/adult/scene-catalog.ts), and a scenario card's Start this story. */
  scenes?: readonly CatalogScene[];
  /** The owner's own roleplays (lib/studio/library.ts), beside the show's in the picker and the labels. */
  myRoleplays?: readonly Roleplay[];
  onScenario?: (id: string) => Promise<void>;
  /**
   * "Make more" (lib/adult/rollout.ts make_more; the design kit's MakeMore, admins only until it's opened): everything that
   * makes more in one priced menu (the video, a picture or clip, draw ahead, a talking moment, bringing them to life, a new
   * place, the Studio, and Keep going / Fix from the Gallery), in place of the separate buttons; ⋯ keeps the writer and
   * the steps (rewind, redo, end the night).
   */
  makeMore?: boolean;
  /**
   * The phone's ⋯ sheet (lib/adult/rollout.ts phone_sheet): on a phone the top bar keeps the 📖 chapter chip, ⋯ and Exit,
   * play and Listen stay bottom right, and every other tool is in one sheet from the bottom.
   */
  phoneSheet?: boolean;
  /** Whose Studio is the viewer's to open (lib/adult/studio.ts studioAccess), for Make more. */
  studios?: readonly { id: string; name: string }[];
}) {
  const live = Boolean(onWrite);
  // What a step that opens a chapter costs (Surprise me and Autoplay with no lines yet, like Next): the kit's price rule.
  const chapterPrice =
    chapterTokens && !scene.lines.length ? (
      <>
        {" · "}
        <TokenPrice tokens={chapterTokens} />
      </>
    ) : null;
  const turns = useMemo(() => scene.lines.map(lineToTurn), [scene.lines]);
  // Both open at the end: a replay of a night already watched (David, 2026-10-24: revisiting shouldn't make you sit
  // through it again; ▶ or From the top replays it), and a night still going, which waits at the newest line and carries
  // on as the next ones are written. #1214 (the 2026-11-01 After Dark visitor: "the next Next reveals lines that were
  // already written; the home list's 24 lines ran ahead of the theater's 20"): it used to replay its last six on opening,
  // so the first Next only skipped to the end, and the counts disagreed until it had.
  const [startAt] = useState(() => scene.lines.length);
  const [listenHold, setListenHold] = useState(false);
  // 🔈 on: the voices, and the place's sound under them.
  const [listening, setListening] = useState(false);
  // A moment worth a picture, reached: playback waits for the viewer's answer.
  const [beatHold, setBeatHold] = useState(false);
  // A talking moment playing over the stage (TalkPlayer.tsx): the theater waits for it.
  const [talking, setTalking] = useState<{ id: string; name: string } | null>(null);
  const [answered, setAnswered] = useState<ReadonlySet<string>>(() => new Set());
  // Hitting 📸 opens a panel to agree on what the picture shows before it's drawn (David, 2026-10-24); its line.
  const [picturing, setPicturing] = useState<{ line: number } | null>(null);
  // A replay doesn't auto-play on open; the running scene still catches up and carries on.
  const replay = useReplay(turns, live, { live, startAt, hold: listenHold || beatHold || Boolean(talking) });
  const [convo, setConvo] = useState(false);
  // The backdrop's shape while one shows (SceneBackdrop.tsx): a phone sizes the stage to it instead of a thin strip.
  // "Full" gives a phone's whole stage to it, the lines as captions over it (David, 2026-10-25: "more immersive").
  const [mediaShape, setMediaShape] = useState<number | null>(null);
  const [mediaFull, setMediaFull] = useState(false);
  useEffect(() => {
    if (mediaShape === null) setMediaFull(false);
  }, [mediaShape]);
  // Rewind, Redo and Start over fold into "⋯".
  const [tools, setTools] = useState(false);
  // Make more's menu (makeMore), and whether this is a phone the ⋯ sheet is for (phoneSheet).
  const [making, setMaking] = useState(false);
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    if (!phoneSheet) return;
    const mq = window.matchMedia("(max-width: 600px)");
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [phoneSheet]);
  const sheet = phoneSheet && phone;
  // Up to 1360px the page's tabs leave the top bar for ⋯ (and the Gallery for the player's row): the bar has no room.
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1360px)");
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  // Make more and the ⋯ tools are menus on the overlay primitive (app/useOverlay.ts; 2026-11-20 mobile audit, C6): Escape,
  // their ✕ or a tap anywhere else closes the one on top (#1004: the ⋯ menu stayed open after other controls), and the
  // night behind them is inert and still while one is open.
  const makeRef = useRef<HTMLDivElement>(null);
  // Inside the phone's ⋯ sheet it's a fold, not a modal: as a modal it left the rest of the sheet, seen right under it,
  // dead to a tap (2026-12-10, the theater's phone test: Writer and End the night did nothing while it was open).
  useOverlay(making, { root: makeRef, onClose: () => setMaking(false), modal: !sheet });
  // End the night asks once: the first tap says where its chapters go, the second ends it; the menu closing forgets it.
  const [ending, setEnding] = useState(false);
  useEffect(() => {
    if (!tools) setEnding(false);
  }, [tools]);
  // The theater is the whole screen: the page behind it is inert and still while it's up (Exit is the way out).
  const theaterRef = useRef<HTMLDivElement>(null);
  useOverlay(true, { root: theaterRef, outside: false });
  const toolsRef = useRef<HTMLDivElement>(null);
  useOverlay(tools, { root: toolsRef, onClose: () => setTools(false) });
  // How a steer is taken and the suggested moves, in one menu beside the steer box (Dave, 2026-12-10: "the mobile theater
  // is way too crowded, I can't even see the autoplay"): it was a select there and a second row under it.
  const [steerMenu, setSteerMenu] = useState(false);
  const steerRef = useRef<HTMLDivElement>(null);
  useOverlay(steerMenu, { root: steerRef, onClose: () => setSteerMenu(false), modal: false });
  const [direction, setDirection] = useState("");
  // #1204 (the 2026-11-01 After Dark visitor: "While it writes, the steer box is disabled, so there is nothing to do"): a
  // steer typed while a step is being written waits here, and goes with the next step as soon as this one lands.
  const [queued, setQueued] = useState<string | null>(null);
  useEffect(() => {
    if (steerDraft) setDirection(steerDraft);
  }, [steerDraft]);
  // The scene picker (SetSceneModal.tsx) and the 📖 chapter menu.
  const [picking, setPicking] = useState<false | "where" | "who">(false);
  // The picker stays mounted once opened, and its pictures load in the background while the scene plays.
  const [pickerOpened, setPickerOpened] = useState(false);
  const canSetScene = live && Boolean(onSetScene);
  useEffect(() => (canSetScene && scenes.length ? preloadScenes(scenes) : undefined), [canSetScene, scenes]);
  const [chapterMenu, setChapterMenu] = useState(false);
  const shown = replay.shown;
  const [a, b] = characters;
  // Media the pair already has of the moment (a picture to offer, a clip to loop behind the scene), live scenes only.
  const sceneMedia = useSceneMedia(a.id, b.id, shown.length, live);
  // A moment being pictured is on the stage when its line comes (docs/PRDs/theater-immersion.md #5): its picture when
  // it's drawn, the closest one they already have until then; otherwise the scene's own backdrop.
  // A saved chapter played again shows its own drawn moments too, on the stage and in the thread (David, 2026-12-01).
  const replayNight = live ? null : (feedbackRef ?? null);
  const moments = useMomentPictures(a.id, b.id, beats, live || Boolean(replayNight), replayNight);
  const momentOnStage = stagePicture(moments, shown.length - 1);
  const linePictures = useMemo(() => threadPictures(moments, shown.length - 1).map((p) => ({ at: p.at, src: `/api/admin/after-dark/media/${p.id}` })), [moments, shown.length]);
  // Pictures drawn in the background (Draw ahead) land on the stage here first; the gallery is told, or they'd only show
  // up there on the next reload (David, 2026-11-03: "I dont see these images saved to the gallery during the date").
  const drawnSeen = useRef<Set<string> | null>(null);
  useEffect(() => {
    const drawn = moments.flatMap((m) => (m.status === "drawn" && m.picture_id ? [m.picture_id] : []));
    if (!drawnSeen.current) {
      drawnSeen.current = new Set(drawn);
      return;
    }
    const fresh = drawn.filter((id) => !drawnSeen.current?.has(id));
    for (const id of fresh) drawnSeen.current.add(id);
    if (fresh.length) onPicturesLanded?.();
  }, [moments, onPicturesLanded]);
  const backdrop = momentOnStage ? { kind: "image" as const, id: momentOnStage.id } : sceneMedia.backdrop;
  // Draw ahead (lib/adult/draw-ahead.ts): the viewer's choice in ⋯, paid by the chapter. Asked again as the chapter and
  // its moments change (it turns itself off when a chapter can't be paid for).
  const drawAhead = useDrawAhead(a.id, b.id, `${scene.chapter ?? 1}:${beats.length}`, live && Boolean(onBeat));
  // Their living faces (lib/adult/presence.ts): the speaker's expression, the listener's loop, else the face.
  const { presence, make: makePresence, asking: presenceAsking } = usePresence(a.id, b.id);
  const [presenceNote, setPresenceNote] = useState<string | null>(null);
  // Once what was asked for has settled, what couldn't be made is said.
  const [presenceAsked, setPresenceAsked] = useState(false);
  useEffect(() => {
    if (!presenceAsked || presenceAsking) return;
    setPresenceAsked(false);
    const wrong = [a, b].flatMap((c) => (presence[c.id]?.failed ? [`${c.name.split(/\s+/)[0]}: ${presence[c.id].failed}`] : []));
    if (wrong.length) setPresenceNote(`Not all of it could be made. ${wrong.join(" ")}`);
  }, [presenceAsked, presenceAsking, presence, a, b]);
  useEffect(() => {
    if (!presenceNote) return;
    const t = window.setTimeout(() => setPresenceNote(null), 12_000);
    return () => window.clearTimeout(t);
  }, [presenceNote]);
  const faceOf = (side: "a" | "b") => {
    const c = side === "a" ? a : b;
    const p = presence[c.id];
    if (!p) return undefined;
    // Their line's expression while it's the one on screen; listening, their loop if they have one, else that look held.
    let expression: string | undefined;
    for (let i = shown.length - 1; i >= 0; i--) {
      if (scene.lines[i]?.who !== side) continue;
      const f = scene.lines[i].face;
      const speaking = i === shown.length - 1;
      expression = f && f !== "neutral" && (speaking || !p.loop) ? p.expressions[f] : undefined;
      break;
    }
    return (
      <LivingFace
        face={p.portrait ? presenceUrl(p.portrait) : `/api/admin/after-dark/media/${encodeURIComponent(p.face_id)}`}
        expression={expression ? presenceUrl(expression) : null}
        loop={p.loop ? presenceUrl(p.loop) : null}
        name={c.name}
        size={132}
        figure
        fallback={<Avatar seed={c.id} name={c.name} hue={c.hue} house={c.house} portraitSrc={c.portrait} photoSrc={c.photo} size={132} />}
      />
    );
  };
  // 🗣 The line on stage, said by its speaker (lib/adult/talks.ts): offered once they have a portrait; the one asked for
  // opens over the stage when it's ready.
  const talks = useTalks(a.id, b.id);
  const onStage = shown.length - 1;
  const stageLine = onStage >= 0 ? scene.lines[onStage] : undefined;
  const stageSpeaker = stageLine ? (stageLine.who === "a" ? a : b) : null;
  const stageTalk = stageLine ? talks.talks.find((t) => t.who === stageLine.who && t.text === stageLine.text) : undefined;
  const speakerPortrait = stageSpeaker ? Boolean(presence[stageSpeaker.id]?.portrait) : false;
  const sayable = Boolean(stageLine && shown[onStage]?.dialogue && shown[onStage].dialogue !== "…");
  // The one asked for, and whose it is: its progress line shows until it opens (2026-11-22: after a 12-second note, nothing
  // but a tooltip said it was coming, for about four minutes).
  const [awaitingTalk, setAwaitingTalk] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    if (!awaitingTalk) return;
    const t = talks.talks.find((x) => x.id === awaitingTalk.id);
    if (t?.status === "ready") {
      setAwaitingTalk(null);
      setTalking({ id: t.id, name: (t.who === "a" ? a : b).name });
    } else if (t?.status === "failed") {
      setAwaitingTalk(null);
      setPresenceNote(`The talking moment couldn't be made (${t.error ?? "error"}). Any tokens are back.`);
    }
  }, [awaitingTalk, talks.talks, a, b]);
  const hearIt = async () => {
    if (!stageLine || !stageSpeaker) return;
    setTools(false);
    if (stageTalk?.status === "ready") return setTalking({ id: stageTalk.id, name: stageSpeaker.name });
    const got = await talks.ask(onStage, stageLine.text, live ? null : (feedbackRef ?? null));
    if ("message" in got) return setPresenceNote(got.message);
    if (got.talk.status === "ready") return setTalking({ id: got.talk.id, name: stageSpeaker.name });
    setAwaitingTalk({ id: got.talk.id, name: stageSpeaker.name.split(/\s+/)[0] });
  };
  const talkNote = awaitingTalk ? `🗣 Making ${awaitingTalk.name}'s talking moment… about 4 minutes: it opens here when it's ready.` : null;
  // "✨ Bring them to life" is offered while either still lacks some of it and nothing's on its way.
  const canBringToLife = [a, b].some((c) => !presence[c.id] || (!presence[c.id].making && presence[c.id].missing > 0));
  const toggleDrawAhead = async () => {
    setTools(false);
    setPresenceNote(await drawAhead.set(!drawAhead.view?.on, Math.max(0, shown.length - 1)));
  };
  const bringToLife = async () => {
    setTools(false);
    setPresenceNote("Bringing them to life: their expressions and a living portrait, ready in a few minutes (no tokens; it counts toward this month's pictures). They change here when it's done.");
    const why = await makePresence();
    if (why) setPresenceNote(why);
    else setPresenceAsked(true);
  };
  const caughtUp = shown.length >= turns.length;
  const left = turns.length - shown.length;
  // Autoplay: the next lines are on their way before the stage runs out (paused playback stops it writing further ahead).
  // Never before the night has started: Start does that, so ticking Autoplay first doesn't begin it.
  const waiting = live && awaitingStart(scene);
  useEffect(() => {
    if (live && autoplay && !busy && !waiting && !queued && left <= AUTOPLAY_THEATER_AHEAD) void onWrite?.("");
  }, [live, autoplay, busy, waiting, queued, left, onWrite]);
  // The queued steer goes once the step being written has landed; refused, it's back in the box to reword.
  useEffect(() => {
    if (!live || busy || !queued) return;
    const words = queued;
    setQueued(null);
    void onWrite?.(words).then((ok) => ok === false && setDirection((d) => d || words));
  }, [live, busy, queued, onWrite]);
  // Autoplay means play (the audit, 2026-10-31: a paused player under Autoplay sat at 94 lines for ten minutes and
  // nothing said why): switching it on starts playback, and the viewer's own pause (below) switches it off.
  // Only as Autoplay is switched on (or the night goes live), never on every play/pause: the player is read, not watched.
  const startPlaying = useEffectEvent(() => {
    if (!replay.playing) replay.toggle();
  });
  useEffect(() => {
    if (live && autoplay) startPlaying();
  }, [live, autoplay]);
  const offer = live && onBeat ? (beats.find((x) => x.status === "offered" && !answered.has(x.id) && x.line < shown.length) ?? null) : null;
  useEffect(() => setBeatHold(Boolean(offer)), [offer]);
  async function answer(id: string, a: "now" | "later", edit?: PictureEdit) {
    setAnswered((s) => new Set([...s, id]));
    await onBeat?.(id, a, a === "now" && edit ? { edit } : undefined);
  }
  // #1030: the last cut playback has reached. The stage shows only the lines since it (never the old place's bubbles), and
  // until the first of them, "Now: <place>" with the Next hint; the thread draws the same divider where the cut is.
  const cuts = useMemo(() => sceneCuts(scene), [scene]);
  const cut = [...cuts].reverse().find((c) => c.at <= shown.length) ?? null;
  const onStageNow = cut ? shown.slice(cut.at) : shown;
  const arriving = Boolean(cut && !onStageNow.length);
  const arriveHint = live ? "Press Next to see them arrive." : null;
  const dividers = useMemo(() => cuts.map((c) => ({ at: c.at, text: `Now: ${c.place}`, hint: c.at === scene.lines.length ? arriveHint : null })), [cuts, scene.lines.length, arriveHint]);
  const latestAction = onStageNow.length ? onStageNow[onStageNow.length - 1].action : "";
  // Arriving, the label is the roleplay alone: the line before the cut said what they were doing at the old place.
  const label = arriving ? stageLabel({ ...scene, lines: [], chapter: 1 }, 0, myRoleplays) : stageLabel(scene, shown.length, myRoleplays);
  // A roleplay by id: the show's, or one of the owner's own.
  const rpOf = (id: string | null | undefined): Roleplay | null => (id ? (roleplayById(id) ?? myRoleplays.find((r) => r.id === id) ?? null) : null);
  // The set: preloaded, so the last ready one stays up until the next has loaded (never the placeholder in between).
  const stage = useSteadySet(stageFor(scene.set || scene.place, scene.dateVenue));
  // The chapter and its first line say which lines these are: both change when a chapter is filed or Start over runs.
  const epoch = `${scene.chapter ?? 1}:${scene.lines[0]?.text.slice(0, 60) ?? ""}`;
  const feedback = useMemo(() => (feedbackRef ? { kind: "after_dark" as const, refId: feedbackRef, epoch } : null), [feedbackRef, epoch]);

  const firstName = (c: CharacterRef) => c.name.split(/\s+/)[0];
  const whisperName = whisperTo ? firstName(whisperTo === "a" ? a : b) : null;
  // The page's tabs (Gallery, Make, Set up, Two sides): along the top bar on a wide screen; on a phone the Gallery is in
  // the player's row, with its count, and the rest are in ⋯ (2026-12-10: the strip along the foot ran off the screen).
  const nightTabs = onPageTab && pageTabs?.length ? pageTabs : [];
  const galleryTab = nightTabs.find((t) => t.id === "gallery") ?? null;
  const galleryCount = galleryTab?.label.match(/\((\d+)\)/)?.[1] ?? null;
  // The Gallery has its own button in the player's row, so ⋯ lists the other pages only (Dave, 2026-12-10: "we have two
  // ways to get to the gallery").
  const menuTabs = galleryTab ? nightTabs.filter((t) => t !== galleryTab) : nightTabs;
  const howLabel = whisperName ? `🤫 ${whisperName}` : steerMode === "direct" ? "Direct" : "Nudge";
  const ideas = onSuggest ? suggestions : [];

  async function next(e: FormEvent) {
    e.preventDefault();
    // A whisper needs its words; a refused steer or whisper stays in the box, to be reworded.
    if (whisperTo && !direction.trim()) return;
    // Mid-write, the words wait for the next step (#1204); with nothing typed there's nothing to do until it lands.
    if (busy) {
      if (direction.trim()) {
        setQueued(direction.trim());
        setDirection("");
      }
      return;
    }
    // #1155 (the 2026-10-31-1808 visitor: "the popup blocks Next"): Next with a picture offer open answers it "later".
    if (offer) void answer(offer.id, "later");
    // The 2026-10-30 prod loop (run 4: "the Playing… lock was the biggest obstacle"): Next during playback jumps to the end
    // and carries on, rather than waiting out a replay of the last lines on every visit.
    // A steer leaves playback running: its lines come after what's playing. Carrying on means playing on: skip() also
    // paused it, so the step's own lines never came on stage and their "Picture this?" never asked (#1061's e2e).
    if (!caughtUp && !direction.trim()) replay.catchUp();
    if ((await onWrite?.(direction.trim())) !== false) setDirection("");
  }

  // The steer bar sits over the stage's foot, and grows with its options and notes: the cast stands on top of it, not
  // behind it (David, 2026-11-04: the names were under the text box). Its height as --ad-bottom (app/ux/after-dark.css).
  const stageRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const stage = stageRef.current;
    const bottom = bottomRef.current;
    if (!stage || !bottom || typeof ResizeObserver === "undefined") return;
    const set = () => stage.style.setProperty("--ad-bottom", `${Math.round(bottom.getBoundingClientRect().height)}px`);
    set();
    const watch = new ResizeObserver(set);
    watch.observe(bottom);
    return () => watch.disconnect();
  }, []);
  // The top bar's tools, as pieces (lib/adult/rollout.ts): in the row as before; with Make more (makeMore), what makes
  // more goes in its one menu; on a phone with the ⋯ sheet (phoneSheet), everything but ⋯ and Exit goes in the sheet.
  const closeMenus = () => (setTools(false), setMaking(false));
  const sceneTool = (
    <>
      {live && onSetScene && (
        <button
          type="button"
          className="secondary small ad-set-scene"
          onClick={() => (closeMenus(), setPicking(waiting && scene.planned ? "who" : "where"), setPickerOpened(true))}
          disabled={busy}
          title={waiting && scene.planned ? `They decided on ${scene.planned.place} by text: pick who they are this chapter` : "Take them anywhere (1 token), and pick who they are this chapter"}
        >
          📍 <span className="ad-tool-word">Scene &amp; roleplay</span>
        </button>
      )}
    </>
  );
  const videoTool = (
    <>
      {/* Before the first line there's nothing to film or picture yet: fewer buttons on the first screen. */}
      {onMakeVideo && !(waiting && !videoChapters.length) && (
        <VideoChoice chapters={videoChapters} scene={{ chapter: scene.chapter ?? 1, lines: scene.lines.length }} tokens={videoTokens} free={videoFree} busy={busy} paused={mediaPaused} onMake={onMakeVideo} onPlan={onPlanVideo} />
      )}
    </>
  );
  const storyTool = (
    <>
      <button
        type="button"
        className={`theater-icon theater-icon-wide${convo ? " on" : ""}`}
        onClick={() => (closeMenus(), setConvo((v) => !v))}
        aria-pressed={convo}
        aria-label="The scene so far"
        title="The scene so far"
      >
        {/* #1099 (the 2026-10-31-1329 visitor: "the small 📜 icon. Its meaning is unlabeled"): a word beside it. */}
        📜 <span className="theater-icon-word">Story</span>
      </button>
    </>
  );
  const captureTool = (
    <>
      {!waiting && (
        <CaptureMenu
          a={a.id}
          b={b.id}
          at={shown.length - 1}
          nightId={live ? null : feedbackRef}
          paused={mediaPaused}
          // Make more and ⋯ close as the picture's form opens: left open, they covered it (2026-12-10, the theater's browser test).
          onPicture={live && onPictureNow ? () => (closeMenus(), setPicturing({ line: Math.max(0, shown.length - 1) })) : null}
          canPicture={shown.length > 0}
          match={live ? sceneMedia.match : null}
          worded={makeMore}
        />
      )}
    </>
  );
  const writerItem = (
    <>
      {/* Who writes the lines (David, 2026-10-25: "the writer drop down as a logo in the theatre mode"), first in ⋯
          since the design review (2026-11-11): it's picked once a night, and the top bar keeps the in-the-moment
          tools. The hub (/after-dark) still has it as a card. */}
      {live && writer && <WriterPicker initial={writer} icon inMenu />}
    </>
  );
  const stepItems = steps ? (
    <>
      <button type="button" className="button-ghost small" disabled={busy || !steps.canRewind} onClick={() => (setTools(false), steps.onRewind())} title={steps.canRewind ? "Take the last step back: its lines, and where the scene was" : "Nothing to rewind yet"}>
        ↺ Rewind
      </button>
      <button type="button" className="button-ghost small" disabled={busy || !steps.canRewind} onClick={() => (setTools(false), steps.onRedo())} title={steps.redoTitle}>
        ↻ Redo
      </button>
      {/* Ending the night was "Start over", one tap (David, 2026-11-01: "ending the night or date is confusing,
          where are the previous 3 chapter nights stored?"): it says what it does, and asks once. */}
      <button
        type="button"
        className={`button-ghost small${ending ? " ad-end-confirm" : ""}`}
        disabled={busy || !steps.canReset}
        onClick={() => (ending ? (setTools(false), setEnding(false), steps.onReset()) : setEnding(true))}
        title="Files tonight's chapters under Gallery → Nights (watch them again or make their video there) and starts a new night"
      >
        {ending ? "Yes, end it: its chapters go to Gallery → Nights" : "🌙 End the night"}
      </button>
    </>
  ) : null;
  const madeItems = (
    <>
      {stageSpeaker && sayable && (
        <button
          type="button"
          className="button-ghost small"
          disabled={!speakerPortrait || stageTalk?.status === "making"}
          onClick={() => void hearIt()}
          title={
            !speakerPortrait
              ? `✨ Bring them to life first: a talking moment starts from ${firstName(stageSpeaker)}'s portrait`
              : stageTalk?.status === "making"
                ? "Being made: it opens here when it's ready"
                : `A few seconds of ${firstName(stageSpeaker)} saying the line on screen, in their voice`
          }
        >
          🗣 Hear it from {firstName(stageSpeaker)}
          {stageTalk?.status !== "ready" && talks.price > 0 ? (
            <>
              {" · "}
              <TokenPrice tokens={talks.price} />
            </>
          ) : null}
        </button>
      )}
      {/* #1099: why it's greyed out, on screen (a title never shows on a phone or to a keyboard). */}
      {stageSpeaker && sayable && !speakerPortrait && (
        <span className="muted small ad-tools-why">Bring them to life first: a talking moment starts from {firstName(stageSpeaker)}&apos;s portrait.</span>
      )}
      {canBringToLife && (
        <button type="button" className="button-ghost small" onClick={() => void bringToLife()} title="Their expressions as they speak, and a living portrait in place of the still face: made once, kept for every night. No tokens: it counts toward this month's pictures, and takes a few minutes">
          {/* #1099: what it costs and how long, before it starts. */}
          ✨ Bring them to life · no tokens, a few minutes
        </button>
      )}
      {drawAhead.view?.offered && (
        <button
          type="button"
          className="button-ghost small"
          aria-pressed={drawAhead.view.on}
          onClick={() => void toggleDrawAhead()}
          title={
            drawAhead.view.on
              ? "Each moment is drawn as soon as it's written. Tap to stop: moments wait for \"Picture this?\" again"
              : `Each moment drawn as soon as it's written, so it's on the stage when its line plays: up to ${drawAhead.view.pictures} more pictures a chapter, without agreeing on each first (Redraw stays)`
          }
        >
          {drawAhead.view.on ? (
            "⚡ Drawing ahead ✓"
          ) : (
            <>
              ⚡ Draw ahead
              {drawAhead.view.price > 0 || drawAhead.view.included ? (
                <>
                  {" · "}
                  <TokenPrice tokens={drawAhead.view.price} included={drawAhead.view.price <= 0 && drawAhead.view.included} per={drawAhead.view.price > 0 ? "a chapter" : undefined} />
                </>
              ) : null}
            </>
          )}
        </button>
      )}
    </>
  );
  // Make more (the design kit's one menu, each item priced): the video, a picture or clip of the moment, draw ahead, a
  // talking moment, bringing them to life, a new place, their Studio, and Keep going / Fix, which live on a clip or a
  // picture in the Gallery.
  const makeMenu = makeMore ? (
    <div className={`ad-make-more${making ? " open" : ""}`} data-make-more ref={makeRef}>
      <button type="button" className="secondary small ad-make-toggle" aria-expanded={making} onClick={() => setMaking((v) => !v)} title="Everything that makes more of tonight, each with its price">
        ✨ <span className="ad-tool-word">Make more</span>
      </button>
      <div
        className="ad-make-items"
        role="group"
        aria-label="Make more"
        // A pick closes the menu (it stayed open over what it opened: the talking moment, the picture's form; 2026-12-10,
        // the theater's browser test). Not a pick that opens a menu of its own (📷's).
        onClick={(e) => {
          const hit = (e.target as HTMLElement).closest("button, a");
          if (hit && !hit.closest(".ad-capture") && !hit.closest(".ad-make-head")) setMaking(false);
        }}
      >
        <p className="ad-sheet-head ad-make-head">
          <strong>✨ Make more</strong>
          <OverlayClose onClose={() => setMaking(false)} label="Close Make more" />
        </p>
        {videoTool}
        {captureTool}
        {madeItems}
        {live && onSetScene && !waiting && (
          <button type="button" className="button-ghost small" disabled={busy} onClick={() => (closeMenus(), setPicking("where"), setPickerOpened(true))} title="Mid-night, a new room">
            📍 Take them somewhere else · <TokenPrice tokens={moveTokens} />
          </button>
        )}
        {studios.map((c) => (
          <a key={c.id} className="button-ghost small" href={`/after-dark/studio/${c.id}`} title="Pose them, pick the light, shoot four at a time">
            🎨 {c.name.split(/\s+/)[0]}&apos;s Studio <span className="muted small">· priced per shoot</span>
          </a>
        ))}
        {onPageTab && pageTabs?.some((t) => t.id === "gallery") && (
          <button type="button" className="button-ghost small" onClick={() => (closeMenus(), onPageTab("gallery"))} title="On a clip's moment the video carries on from there; on a picture, redraw what came out wrong">
            ▶▶ Keep going · 🩹 Fix <span className="muted small">· on a clip or a picture in the Gallery</span>
          </button>
        )}
      </div>
    </div>
  ) : null;
  /** One saved chapter in the 📖 menu: plays it again over the theater. */
  const chapterItem = (c: ChapterEntry) => (
    <button
      key={c.id}
      type="button"
      role="menuitem"
      className="ad-chapter-item"
      onClick={() => {
        setChapterMenu(false);
        onReplayChapter?.(c.id);
      }}
    >
      ↺ {c.chapter ? `Chapter ${c.chapter}` : "A night"}{" "}
      <span className="muted small">
        {c.night ? "" : `· ${new Date(c.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })} `}· {c.lines} lines{c.place ? ` · ${c.place}` : ""}
      </span>
    </button>
  );
  return (
    <div
      ref={theaterRef}
      className="theater theater-clean theater-after-dark"
      role="dialog"
      aria-label={`${a.name} and ${b.name}, after dark`}
    >
      <div
        ref={stageRef}
        className={`theater-stage${convo ? " with-convo" : ""}${mediaShape ? " has-media" : ""}${mediaFull ? " media-full" : ""}`}
        style={mediaShape ? ({ "--ad-media-ar": String(mediaShape) } as CSSProperties) : undefined}
      >
        <div className="theater-scene-area">
          {(live || momentOnStage) && <SceneBackdrop backdrop={backdrop} onShape={setMediaShape} />}
          {picture === "drawing" ? (
            <p className="ad-moment-drawing" role="status">
              📸 Drawing your picture… about half a minute
            </p>
          ) : picture === "landed" ? (
            <p className="ad-moment-drawing is-landed" role="status">
              📸 Your picture is here: on the stage, and first in the gallery
            </p>
          ) : (
            live &&
            momentOnStage?.drawing && (
              <p className="ad-moment-drawing" role="status">
                📸 Drawing this moment: the closest one they have, until it lands
              </p>
            )
          )}
          {talking && <TalkPlayer src={talkUrl(talking.id)} name={talking.name} onClose={() => setTalking(null)} />}
          {!talking && stageTalk?.status === "ready" && stageSpeaker && (
            <button type="button" className="button-ghost small ad-talk-chip" onClick={() => setTalking({ id: stageTalk.id, name: stageSpeaker.name })}>
              🗣 Hear {stageSpeaker.name.split(/\s+/)[0]} say it ▶
            </button>
          )}
          {mediaShape && (
            // A phone only (CSS): the clip on the whole stage, or back to the thread under it.
            <button type="button" className="ad-media-full-toggle" onClick={() => setMediaFull((v) => !v)} aria-pressed={mediaFull} title={mediaFull ? "Back to the thread" : "Watch it full screen"}>
              {mediaFull ? "↙ Thread" : "⛶ Full"}
            </button>
          )}
          {mediaFull && shown.length > 0 && (
            // The line on screen as a caption over the clip, like subtitles.
            <p className="ad-media-caption" aria-live="polite">
              <strong>{(shown[shown.length - 1].side === "a" ? a : b).name.split(/\s+/)[0]}:</strong> {shown[shown.length - 1].dialogue}
            </p>
          )}
          <Scene
            characters={characters}
            venue={stage.venue}
            setUrl={stage.setUrl}
            lineA={lastOf(onStageNow, "a")}
            lineB={lastOf(onStageNow, "b")}
            faceA={faceOf("a")}
            faceB={faceOf("b")}
            actLabel={label}
            placeholder={waiting || arriving ? "" : scene.lines.length ? "…" : "Press Next to begin."}
            // Both of them standing, one each side (2026-11-28, Dave: "the same for after dark"): always the night's light.
            staged={{ speaking: stageLine?.who ?? null, act: 2, push: false }}
          />
          {arriving && cut && !waiting && (
            <p className="ad-scene-cut" role="status">
              <strong>📍 Now: {cut.place}</strong>
              {cut.at === scene.lines.length && arriveHint && <span>{arriveHint}</span>}
            </p>
          )}
          <BlurHint />
          {/* While the next lines are written and nothing is left to play, the stage itself says so. */}
          {busy && caughtUp && !waiting && <Loading size="lg" label="Writing the next lines" status className="ad-stage-writing" />}
          {waiting && (
            <div className="ad-start-card" role="group" aria-label="Before the night starts">
              <p className="kicker">Tonight</p>
              {lastNight && (
                <p className="muted small ad-start-last" data-last-night>
                  🌙 Your last night ({lastNight.label}) is kept under 🖼 Gallery → Nights.{" "}
                  <button type="button" className="linklike" onClick={lastNight.onWatch}>
                    ▶ Watch it
                  </button>
                  {" · "}
                  {lastNight.videoMaking ? (
                    <span data-last-video="making">{lastNight.videoMaking}</span>
                  ) : lastNight.videoReady && lastNight.onPlayVideo ? (
                    <button type="button" className="linklike" data-last-video="ready" onClick={lastNight.onPlayVideo}>
                      🎬 Watch its video
                    </button>
                  ) : (
                    <button type="button" className="linklike" disabled={!lastNight.canVideo} onClick={lastNight.onVideo}>
                      🎬 Make its video · <TokenPrice tokens={lastNight.videoTokens} free={videoFree} />
                    </button>
                  )}
                </p>
              )}
              <p className="ad-start-where">
                📍{" "}
                {scene.planned
                  ? scene.planned.place
                  : (scene.set ?? scene.place ?? (scene.dateSetting ? `${scene.dateSetting}, where their date was` : "Wherever they meet: pick a place, or let them choose"))}
              </p>
              {scene.planned && (
                <p className="muted small ad-start-plan">
                  💬 {firstName(a)} × {firstName(b)} decided on {scene.planned.place} by text.
                </p>
              )}
              {readiness.some((r) => !r.ready) && (
                // Creation → their face and body → After Dark (David, 2026-10-25): what's missing, and where to set it.
                <ul className="ad-start-ready" aria-label="Pictures">
                  {readiness.map((r) => (
                    <li key={r.id}>
                      <strong>{r.name.split(/\s+/)[0]}</strong>{" "}
                      {r.ready ? (
                        "✓ ready for pictures"
                      ) : (
                        <>
                          {`${r.face ? "✓" : "○"} face · ${r.body ? "✓" : "○"} body`}{" "}
                          {/* #1207: one tap that sets both up (the first one included), or the Studio step for what's missing. */}
                          {r.own && <SetupForPictures r={r} />}
                        </>
                      )}
                    </li>
                  ))}
                  <li className="muted small">Until both are set up, the night runs without pictures: nothing is guessed.</li>
                </ul>
              )}
              {/* How it goes, once, before it starts (the 2026-11-01 After Dark review: visitors hunted for what to press). */}
              <p className="muted small ad-start-how">
                ▶ Start, then <strong>Next</strong> for each step, or tick Autoplay. Once it starts, a box at the foot steers them.
                {live && writer ? ` ✍️ ${writer.models.find((m) => m.id === writer.chosen)?.label ?? "The writer"} writes it: switch at the top.` : ""}
              </p>
              <p className="ad-start-rp">{rpOf(scene.roleplay?.id) ? `${rpOf(scene.roleplay?.id)!.icon} ${rpOf(scene.roleplay?.id)!.title}` : "💬 No roleplay: just the two of them"}</p>
              <div className="ad-start-actions">
                {onSetScene && (
                  <button type="button" className="secondary small" disabled={busy} onClick={() => (setPicking(scene.planned ? "who" : "where"), setPickerOpened(true))}>
                    {scene.planned ? "🎭 Pick a roleplay" : "📍 Scene & roleplay"}
                  </button>
                )}
                <button type="button" className="primary" disabled={busy} onClick={() => void onWrite?.(direction.trim()).then((ok) => ok !== false && setDirection(""))}>
                  {busy ? (
                    "Starting…"
                  ) : (
                    <>
                      ▶ Start the night{chapterTokens || chapterIncluded ? " · " : ""}
                      {chapterTokens || chapterIncluded ? <TokenPrice tokens={chapterTokens} included={!chapterTokens && chapterIncluded} /> : null}
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
          {latestAction && <p className="ad-theater-action">{latestAction}</p>}
          {offer && (
            <div className="ad-beat-offer" role="dialog" aria-label="Picture this moment?">
              <p>
                <strong>📸 {offer.label}</strong>
                <span className="muted small"> Picture this moment? It&apos;s drawn from the last few lines and lands in their gallery.</span>
              </p>
              {/* What it'll be drawn from, field by field, each one the owner's to change (lib/adult/beats.ts PictureEdit). */}
              <PictureContext a={a.id} b={b.id} target={{ beat: offer.id }} disabled={Boolean(mediaPaused)} submitLabel="Picture it" cancelLabel="Not now" onSubmit={(edit) => void answer(offer.id, "now", edit)} onCancel={() => void answer(offer.id, "later")} />
            </div>
          )}
          {picturing && onPictureNow && (
            // Agree on what the picture shows before it's drawn (David, 2026-10-24): the moment, and anything to add.
            <div className="ad-beat-offer" role="dialog" aria-label="Create a picture of this moment">
              <p>
                <strong>📸 Picture this moment</strong>
                <span className="muted small"> It draws the two of them from here. Check what it&apos;ll show and put right anything that&apos;s off, then create it.</span>
              </p>
              <PictureContext
                a={a.id}
                b={b.id}
                target={{ line: picturing.line }}
                disabled={Boolean(mediaPaused)}
                submitLabel="Create picture"
                onSubmit={(edit) => {
                  const line = picturing.line;
                  setPicturing(null);
                  void onPictureNow(line, edit ? { edit } : undefined);
                }}
                onCancel={() => setPicturing(null)}
              />
            </div>
          )}
        </div>
        <div className="theater-convo">
          {/* #1040: meta shows each line's actions beside that line, and an action-only line as a stage direction. */}
          <ChatThread characters={characters} turns={shown} typing={busy ? null : replay.typing} tone="dark" follow meta empty={waiting ? null : "The scene appears here, line by line."} feedback={feedback} dividers={dividers} pictures={linePictures} nameEvery />
        </div>

        <header className="theater-hud">
          <div className="theater-id">
            <strong>
              <CharacterName character={a} /> <span className="vs">×</span> <CharacterName character={b} />
            </strong>
            {/* The chapter and tonight's roleplay share one row; on a phone it runs the full width under the names and ⋯,
                every word shown (Dave, 2026-12-10: "the role-playing shouldn't be ellipsed"). */}
            <div className="ad-theater-chips">
            {/* The chapter, and every saved one to play again (David, 2026-10-25: "an icon to the chapter label"). */}
            <div className="ad-chapter">
              <button
                type="button"
                className="chip ad-chapter-chip"
                aria-expanded={chapterMenu}
                aria-haspopup="menu"
                disabled={!chapters.length || !onReplayChapter}
                title={chapters.length && onReplayChapter ? "Chapters: play an earlier one again" : undefined}
                onClick={() => setChapterMenu((v) => !v)}
              >
                📖 {night ? `Night ${night} · ` : ""}
                {live ? `Chapter ${scene.chapter ?? 1}` : scene.chapter ? `Chapter ${scene.chapter} · replay` : "Replay"}
                {chapters.length > 0 && onReplayChapter ? " ▾" : ""}
              </button>
              {chapterMenu && onReplayChapter && (
                <div className="ad-chapter-menu" role="menu" aria-label="Chapters">
                  {/* Each night under its own heading, tonight's first, its chapters in order (David, 2026-11-04: "I don't see
                      a way to see separate nights and their chapters"). */}
                  {live && night && (
                    <span className="ad-chapter-night muted small" role="presentation">
                      Night {night} · tonight
                    </span>
                  )}
                  {(live ? chapters.filter((c) => c.night === night) : []).map(chapterItem)}
                  {live && (
                    <span className="ad-chapter-item on">
                      ▶ Chapter {scene.chapter ?? 1} <span className="muted small">· now · {scene.lines.length} lines</span>
                    </span>
                  )}
                  {(live ? chapters.filter((c) => c.night !== night) : chapters).map((c, i, list) => (
                    <Fragment key={c.id}>
                      {c.night && c.night !== list[i - 1]?.night && (
                        <span className="ad-chapter-night muted small" role="presentation">
                          Night {c.night}
                          {c.night === night ? " · this one" : ` · ${new Date(c.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`}
                        </span>
                      )}
                      {chapterItem(c)}
                    </Fragment>
                  ))}
                </div>
              )}
            </div>
            {/* Tonight's roleplay: opens the picker on its second screen to change or end it. */}
            {live && scene.roleplay && rpOf(scene.roleplay.id) && (
              <button type="button" className="chip ad-roleplay-chip" title="Tonight's roleplay: change or end it" onClick={() => (setPicking("who"), setPickerOpened(true))}>
                {rpOf(scene.roleplay.id)!.icon} {rpOf(scene.roleplay.id)!.title}
              </button>
            )}
            </div>
          </div>
          {nightTabs.length > 0 && (
            <nav className="ad-theater-tabs" aria-label="Their night">
              <span className="ad-theater-tab on" aria-current="page">
                🎬 Scene
              </span>
              {nightTabs.map((t) => (
                <button key={t.id} type="button" className="ad-theater-tab" onClick={() => onPageTab?.(t.id)}>
                  {t.label}
                </button>
              ))}
            </nav>
          )}
          <div className={`theater-tools${sheet ? " ad-sheet-mode" : ""}`}>
            {!sheet && (
              <>
                {sceneTool}
                {makeMore ? makeMenu : videoTool}
                {storyTool}
                {!makeMore && captureTool}
              </>
            )}
            {(steps || sheet || (narrow && menuTabs.length > 0)) && (
              <div className={`ad-tools-more${tools ? " open" : ""}${sheet ? " ad-sheet" : ""}`} ref={toolsRef}>
                <button
                  type="button"
                  className="theater-icon ad-tools-toggle"
                  aria-expanded={tools}
                  aria-label={sheet ? "Tools" : "More tools"}
                  title={sheet ? "Every tool: the scene, making more, the story, the writer and the steps" : "Who writes the lines, rewind, redo, end the night and more"}
                  onClick={() => setTools((v) => !v)}
                >
                  ⋯
                </button>
                <div className="ad-tools-items ad-tools-steps" {...(sheet ? { role: "dialog", "aria-label": "Tools" } : {})}>
                  <p className="ad-sheet-head">
                    <strong>{sheet ? "Tools" : "More tools"}</strong>
                    <OverlayClose onClose={() => setTools(false)} label="Close the tools" />
                  </p>
                  {sheet && (
                    <>
                      {sceneTool}
                      {makeMore ? (
                        makeMenu
                      ) : (
                        <>
                          {videoTool}
                          {captureTool}
                        </>
                      )}
                      {storyTool}
                    </>
                  )}
                  {/* On a phone ⏮ and ⏭ leave the player's row for here: play and pause are what's pressed (Dave,
                      2026-12-10: "fast forward, rewind and pause don't seem critical enough to take that much space"). */}
                  {!waiting && (
                    <div className="ad-tools-night ad-tools-playback" role="group" aria-label="Playback">
                      <button type="button" className="button-ghost small" onClick={() => (setTools(false), replay.restart())}>
                        ⏮ From the top
                      </button>
                      <button type="button" className="button-ghost small" onClick={() => (setTools(false), replay.skip())}>
                        ⏭ Catch up
                      </button>
                    </div>
                  )}
                  {narrow && menuTabs.length > 0 && (
                    <div className="ad-tools-night" role="group" aria-label="Their night">
                      {menuTabs.map((t) => (
                        <button key={t.id} type="button" className="button-ghost small" onClick={() => (setTools(false), onPageTab?.(t.id))}>
                          {t.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {writerItem}
                  {stepItems}
                  {!makeMore && madeItems}
                </div>
              </div>
            )}
            <button type="button" className="secondary small" onClick={onExit}>
              Exit
            </button>
          </div>
        </header>

        <div className="ad-theater-bottom" ref={bottomRef}>
          {/* Like a video player's controls (David, 2026-10-25): bottom right, over the stage. */}
          {/* Nothing plays before the night starts, so Start the night is the one thing to press (mobile audit C2). */}
          {!waiting && (
          <div className="ad-player" role="group" aria-label="Playback">
            <button type="button" className="theater-icon ad-player-jump" onClick={replay.restart} aria-label="From the top" title="From the top">
              ⏮
            </button>
            <button type="button" className="theater-icon ad-player-main" onClick={() => (replay.playing && autoplay && onAutoplay?.(false), replay.toggle())} aria-label={replay.playing ? "Pause" : "Play"} title={replay.playing ? "Pause" : "Play"}>
              {replay.playing ? "⏸" : "▶"}
            </button>
            <button type="button" className="theater-icon ad-player-jump" onClick={replay.skip} aria-label="Catch up" title="Catch up">
              ⏭
            </button>
            {live && onAutoplay && (
              // Autoplay beside play and pause, where it is seen (2026-12-10: on a phone it was a row below the screen).
              <label className="ad-autoplay" title="It carries on by itself, no Next needed, until the chapter ends">
                <input type="checkbox" role="switch" checked={autoplay} onChange={(e) => onAutoplay(e.target.checked)} />
                <span className="ad-auto-switch" aria-hidden="true" />
                <span>
                  Auto<span className="ad-autoplay-word">play</span>
                </span>
                {/* With no lines yet it opens the chapter, which is paid for then (the kit's price rule). */}
                {chapterPrice}
              </label>
            )}
            <span className="ad-player-gap" aria-hidden="true" />
            <TheaterListen lines={scene.lines} shown={shown.length} playing={replay.playing} a={a.id} b={b.id} nightId={live ? null : feedbackRef} onHold={setListenHold} onListening={setListening} />
            <PlaceSound venue={stage.venue} on={listening} playing={replay.playing} />
            {galleryTab && (
              <button type="button" className="ad-player-gallery" onClick={() => onPageTab?.("gallery")} aria-label={galleryCount ? `Gallery, ${galleryCount}` : "Gallery"} title="Their pictures, clips and nights">
                🖼{galleryCount ? <span>{galleryCount}</span> : null}
              </button>
            )}
          </div>
          )}
          {live ? (
            <form className="ad-theater-bar" onSubmit={next}>
              {whispers}
              {!waiting && (
              <div className="ad-theater-steer">
                {/* Nudge, Direct or a whisper to one of them: one control beside the box, not a row of radios (mobile
                    audit C3: the dock was five rows). */}
                {(onSteerMode || ideas.length > 0) && (
                  <div className={`ad-steer-menu${steerMenu ? " open" : ""}`} ref={steerRef}>
                    <button
                      type="button"
                      className="ad-steer-how"
                      aria-expanded={steerMenu}
                      aria-haspopup="dialog"
                      aria-label={`How to steer: ${howLabel}${keepSteer && steerMode === "direct" && !whisperTo ? ", kept" : ""}${ideas.length ? ", and ideas" : ""}`}
                      title="Nudge: worked toward at the scene's own pace. Direct: done now, it can skip ahead. 🤫: a secret for one of them alone. And ideas for the next move."
                      onClick={() => setSteerMenu((v) => !v)}
                    >
                      {howLabel}
                      {ideas.length > 0 && <span className="ad-steer-dot" aria-hidden="true" />}
                      <span className="ad-steer-caret" aria-hidden="true">
                        ▴
                      </span>
                    </button>
                    {steerMenu && (
                      <div className="ad-steer-pop" role="dialog" aria-label="How to steer">
                        <p className="ad-sheet-head">
                          <strong>Steer</strong>
                          <OverlayClose onClose={() => setSteerMenu(false)} label="Close" />
                        </p>
                        {onSteerMode && (
                          <div className="ad-steer-hows" role="group" aria-label="How strongly">
                            {(
                              [
                                ["nudge", "Nudge", "at the scene's own pace"],
                                ["direct", "Direct", "done now, it can skip ahead"],
                              ] as const
                            ).map(([mode, word, says]) => (
                              <button
                                key={mode}
                                type="button"
                                aria-pressed={!whisperTo && steerMode === mode}
                                onClick={() => (onWhisperTo?.(null), onSteerMode(mode), setSteerMenu(false))}
                              >
                                <strong>{word}</strong>
                                <span>{says}</span>
                              </button>
                            ))}
                            {onWhisperTo &&
                              (["a", "b"] as const).map((who) => (
                                <button key={who} type="button" aria-pressed={whisperTo === who} onClick={() => (onWhisperTo(who), setSteerMenu(false))}>
                                  <strong>🤫 {firstName(who === "a" ? a : b)}</strong>
                                  <span>a secret for them alone</span>
                                </button>
                              ))}
                          </div>
                        )}
                        {/* A Direct steer can be kept for the rest of the chapter (David, 2026-12-01: each steer back to the
                            roleplay lasted one step). */}
                        {onKeepSteer && steerMode === "direct" && !whisperTo && (
                          <label className="ad-steer-keep" title="Keep this steer for the rest of the chapter, not just the next lines">
                            <input type="checkbox" checked={keepSteer} onChange={(e) => onKeepSteer(e.target.checked)} /> Keep it for the rest of the chapter
                          </label>
                        )}
                        {ideas.length > 0 && (
                          <>
                            <p className="ad-steer-pop-label">Ideas</p>
                            <span className="ad-suggestions" role="group" aria-label="Suggested next moves">
                              {ideas.map((sg) => (
                                <button
                                  key={sg.heat}
                                  type="button"
                                  className={`ad-suggestion is-${sg.heat}`}
                                  disabled={busy}
                                  // #1155: Flirt and Spicy put their words in the steer box, to send as they are or change first;
                                  // Surprise me stays a surprise and goes at once.
                                  onClick={() => (setSteerMenu(false), sg.heat === "mild" ? void onSuggest?.(sg.text) : (setDirection(sg.text), onWhisperTo?.(null), onSteerMode?.("nudge")))}
                                  title={sg.heat === "mild" ? "A surprise: something they didn't see coming (sent at once)" : `Puts it in the steer box: "${sg.text}"`}
                                  aria-label={sg.heat === "mild" ? `Surprise me: send a surprise turn${chapterTokens && !scene.lines.length ? `, ${chapterTokens} token${chapterTokens === 1 ? "" : "s"}` : ""}` : `${HEAT_WORD[sg.heat]}: put "${sg.text}" in the steer box`}
                                >
                                  <span className="ad-heat">{HEAT_WORD[sg.heat]}</span>
                                  {sg.heat === "mild" && chapterPrice}
                                </button>
                              ))}
                            </span>
                            <p className="muted small">Flirt and Spicy fill the box for you to send or change. Surprise me goes at once.</p>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}
                <input
                  aria-label={whisperName ? `Whisper to ${whisperName}` : "Steer it (optional)"}
                  value={direction}
                  maxLength={whisperTo ? 200 : 300}
                  onChange={(e) => setDirection(e.target.value)}
                  placeholder={whisperName ? `A secret for ${whisperName} alone…` : busy ? "Type the next steer: it goes when these lines land…" : "Steer it (optional)…"}
                />
                {/* Autoplay is always writing ahead, so a steer goes as soon as it's typed. */}
                {/* #1017 (the 2026-10-30 prod loop: "pressing Enter in the steer box did nothing"): a typed steer goes while the
                    last lines still play, as with autoplay; a browser won't submit a form whose button is disabled. */}
                <button
                  type="submit"
                  className="primary"
                  disabled={(busy && !direction.trim()) || (Boolean(whisperTo) && !direction.trim())}
                  title={busy ? "Sent with the next step, as soon as these lines land" : caughtUp ? undefined : "Skips to the end of what's playing and carries on"}
                >
                  {busy
                    ? direction.trim()
                      ? "Queue it"
                      : (
                          <>
                            <Loading tone="current" size="sm" /> Writing…
                          </>
                        )
                    : whisperTo
                      ? "Whisper"
                      : // #1148: the button stays Next; a typed steer rides with it (it skips to the end of what's playing).
                        !caughtUp && direction.trim()
                        ? "Next · with steer"
                        : // The Next that opens a chapter pays for it (lib/adult/settings.ts chapter_tokens).
                          // #1005: after that, Next says it's already paid for, so no step looks free or unexplained.
                          // A subscriber's chapters are included (#1005, David 2026-10-30): every Next says so.
                          <>
                            Next
                            {chapterTokens && !scene.lines.length ? (
                              <>
                                {" · "}
                                <TokenPrice tokens={chapterTokens} />
                              </>
                            ) : chapterTokens || chapterIncluded ? (
                              " · included"
                            ) : null}
                          </>}
                </button>
              </div>
              )}
              {queued && (
                <p className="ad-theater-note ad-steer-queued" role="status">
                  ⏳ Next step{whisperName ? `, whispered to ${whisperName}` : ""}: &ldquo;{queued}&rdquo;{" "}
                  <button type="button" className="linklike" onClick={() => (setDirection(queued), setQueued(null))}>
                    Change it
                  </button>
                </p>
              )}
              {(videoNote || note || presenceNote) && (
                <p className="ad-theater-note" role="status">
                  {busy && !videoNote && note && <Loading tone="current" size="sm" />}{" "}
                  {/* While a step is written, a phone reads one short line, not three (Dave, 2026-12-10: "the status
                      message scrunched things up"); the whole note is still there for a screen reader. */}
                  {!videoNote && note && noteShort ? (
                    <>
                      <span className="ad-note-long">{note}</span>
                      <span className="ad-note-short" aria-hidden="true">
                        {noteShort}
                      </span>
                    </>
                  ) : (
                    videoNote || note || presenceNote
                  )}
                </p>
              )}
              {talkNote && (
                <p className="ad-theater-note" role="status" data-talk-making>
                  {talkNote}
                </p>
              )}
              {steerAgain && !busy && (
                <p className="ad-theater-note ad-steer-partly" role="status">
                  {unfollowedNote(steerAgain)}{" "}
                  <button type="button" className="linklike" onClick={steerAgain.onResend}>
                    Steer again?
                  </button>
                </p>
              )}
              {crisis}
            </form>
          ) : (
            replay.done && (
              <div className="theater-verdict">
                <p className="muted">
                  That&apos;s the night.{" "}
                  <button type="button" className="linklike" onClick={replay.restart}>
                    Watch again
                  </button>
                </p>
              </div>
            )
          )}
        </div>
        {pickerOpened && onSetScene && (
          <SetSceneModal
            open={Boolean(picking)}
            openAt={picking || "where"}
            scenes={scenes}
            busy={busy}
            current={scene.set || scene.place}
            locked={waiting && scene.planned ? `${firstName(a)} × ${firstName(b)} decided on ${scene.planned.place} by text, so the night starts there. Once they're there you can take them somewhere else.` : null}
            names={{ a: firstName(a), b: firstName(b) }}
            roleplay={scene.roleplay ?? null}
            myRoleplays={myRoleplays}
            hardNos={scene.hardNos}
            createHref={`/after-dark/studio/${a.id}?tab=create`}
            onGo={onSetScene}
            onScenario={onScenario}
            onClose={() => setPicking(false)}
            moveTokens={moveTokens}
            chapterTokens={chapterTokens}
            chapterIncluded={chapterIncluded}
          />
        )}
      </div>
    </div>
  );
}

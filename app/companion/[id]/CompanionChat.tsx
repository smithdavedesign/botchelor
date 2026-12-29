"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Avatar from "@/app/Avatar";
import { useT } from "@/app/I18nProvider";
import { useStoreApp } from "@/app/StoreApp";
import { useNewFace } from "@/app/useNewFace";
import { english, type T } from "@/lib/i18n/translate";
import { characterPortrait, sized } from "@/lib/portraits";
import CrisisNotice, { crisisFrom } from "@/app/CrisisNotice";
import HurtHelp from "./HurtHelp";
import { helpUnder } from "@/lib/help-lines";
import { queueEvent } from "@/app/engagement";
import { refusalLinkOf, requestJson } from "@/app/request";
import { linkSafety } from "@/app/safetyLink";
import Scene from "@/app/Scene";
import CrisisPause from "@/app/stage/CrisisPause";
import RoleplayPicker, { choiceReady, roleplayFields, type RoleplayChoice } from "@/app/RoleplayPicker";
import PlacePicker from "@/app/stage/PlacePicker";
import { AgainSheet, Draws } from "@/app/stage/Again";
import { BondChip, BondReached } from "@/app/stage/Bond";
import MomentPicture, { useWhileDrawing } from "@/app/stage/MomentPicture";
import { besidePicture } from "@/lib/moment-picture";
import SheetFold from "@/app/stage/SheetFold";
import { StoryEnding, StoryHere, StoryLine, useStoryReading, type StageKit } from "@/app/stage/Story";
import { SHOW_SHEET_FIELDS, SHOW_SHEET_LABELS } from "@/lib/companion-sheet";
import type { SceneStory } from "@/lib/scene-story";
import { redrawChoicesFor, type RedrawDirection } from "@/lib/redraw";
import OverlayClose from "@/app/OverlayClose";
import { useOverlay } from "@/app/useOverlay";
import { openingField, type OpeningChoice } from "@/lib/opening-choice";
import { storyParagraphs, storySegments, storySpeech } from "@/lib/story-reply";
import { useSpeech, type Speaker, type SpeechPart } from "@/app/stage/useSpeech";
import { useNarrator } from "@/app/stage/useNarrator";
import { replyParts } from "@/lib/narrator";
import { shortName } from "@/lib/names";
import type { CrisisResources } from "@/lib/crisis";
import type { CompanionAllowance } from "@/lib/companion-plan";
import type { DiscordLinkEnd } from "@/lib/discord-app";
import {
  COMPANION_MESSAGE_MAX,
  COMPANION_EXTRAS,
  COMPANION_NEXT_TIME_MAX,
  COMPANION_TRIAL_DAYS,
  COMPANION_REPORT_LABELS,
  COMPANION_REPORT_REASONS,
  companionPictureUrl,
  extraPrice,
  aboutDateLabel,
  companionNotice,
  offerLabel,
  sceneLineIn,
  onlyThePlanPays,
  REPLY_LENGTH_LABELS,
  REPLY_LENGTHS,
  SCENE_PLACES,
  textMeShown,
  type TypedAddress,
  type CompanionExtraKind,
  type CompanionExtraState,
  type CompanionMessageView,
  type CompanionOfferKind,
  type CompanionReportReason,
  type CompanionThreadView,
  type ReplyLength,
} from "@/lib/companion-shared";
import { followEnd, IDEA_TONE_LABELS, IDEAS_AFTER_MS, IDEAS_KEY, ideasReplyFor, type CompanionIdea, type CompanionIdeas } from "@/lib/companion-ideas-shared";
import type { CharacterRef } from "@/lib/game";
import { venueName, type VenueId } from "@/lib/venues";
import type { FaceKit } from "@/lib/face-kit-shared";
import type { LockedDoor } from "@/lib/locked-picture";
import AnswerBox from "./AnswerBox";
import DiscordLink from "./DiscordLink";
import FollowUps from "./FollowUps";
import GuestWall from "./GuestWall";
import TextMe, { type WayBackAsk } from "./TextMe";
import type { FollowUpsInput } from "@/lib/follow-up-texts";
import { deviceTimeZone } from "@/lib/quiet-hours";
import TelegramLink from "./TelegramLink";
import { isPracticeNote, PRACTICE_LANG_CODES, PRACTICE_LANGS, PRACTICE_LEVEL_LABELS, PRACTICE_LEVELS, practiceNoteText, type PracticeLang, type PracticeLevel } from "@/lib/companion-practice";
import type { Locale } from "@/lib/i18n/locales";
import CompanionCall, { callSupported, liveSupported, type CallStats, type CallTurn, type CallVoice } from "./CompanionCall";
import DatePhoto from "./DatePhoto";
import LockedPicture from "./LockedPicture";
import { useFirstText } from "./useFirstText";

type Extras = Record<CompanionExtraKind, CompanionExtraState> | null;
/** Who they are, for the panel beside the thread (the page reads it): their job, the first line of their bio, their week on the show. */
export type CompanionAbout = { job: string | null; hook: string | null; week: string | null };

/** What a move in the thread answers with: the view and the count as they are now, or a refusal and where it points. */
type Reply = { view?: CompanionThreadView; error?: string; message?: string; href?: string; allowance?: CompanionAllowance; extras?: Extras; voice?: { message_id: string; url: string } };

/** The chat was opened from its email in another browser (lib/way-back.ts openedElsewhere): what this one says, and where to get a link. */
type Elsewhere = { message: string; href: string };

const elsewhereFrom = (data: Reply | null): Elsewhere | null => (data?.error === "opened_elsewhere" && data.message && data.href ? { message: data.message, href: data.href } : null);

/** "in 5 hours", "in 40 minutes": until the free count starts again. */
function untilReset(iso: string, now = Date.now(), t: T = english): string {
  const mins = Math.max(1, Math.round((new Date(iso).getTime() - now) / 60000));
  return mins >= 90 ? t("in {n} hours", { n: Math.round(mins / 60) }) : t("in {n} minutes", { n: mins });
}

/** You, on the stage across from them. */
const YOU: CharacterRef = { id: "you", name: "You", house: false, hue: 210, portrait: null };

/**
 * The story's goal and dots, the ending, and "Where things stand" (app/stage/Story.tsx, app/stage/SheetFold.tsx): the
 * same pieces as After Dark's Step in, under the stage kit's own classes (app/ux/stage.css) and the show's data names.
 */
const STAGE: StageKit = { cls: "stage", data: "companion" };
/** "Keep going", remembered for the scene on this device so the ending isn't offered again under every reply. */
const KEEP_GOING_KEY = "bz_companion_keep_going";

const MARK: Record<NonNullable<CompanionMessageView["marker"]> | "notice", string> = { scene: "🎭", texting: "📱", notice: "🤖" };

/** How much room is kept above the reply being read when the thread follows its ideas down (CSS pixels). */
const REPLY_TOP_ROOM_PX = 12;
/** Where reading starts when the help for somebody who was hurt is the last thing in the thread. */
const READ_FROM = "[data-read-from]";
/** How far down the scroller something starts, less that room. */
const topIn = (el: Element, child: Element) => child.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - REPLY_TOP_ROOM_PX;

/**
 * What's read aloud of a reply (lib/narrator.ts replyParts), in order: with the narrator on, a story reply's narration
 * (lib/narration.ts story mode), a narrated reply's prose or a script reply's action in the narrator's voice (`who`
 * null), and what they say in theirs; off, only what they say. Never a stage direction ("(slides his phone across the
 * bar)"): the bubble keeps it, the voice doesn't say it.
 */
const partsOf = (m: Pick<CompanionMessageView, "text" | "form" | "action" | "beat">, name: string, narrator: boolean, who: Speaker): SpeechPart[] =>
  replyParts(m, name, narrator).map((p) => ({ text: p.text, who: p.who === "narrator" ? null : who }));

/**
 * A companion thread (lib/companion.ts) as a phone-style chat: the character on the left, you on the right, the AI
 * notice as a line in the thread. Draw the last reply again, rewrite your last message, set how much they say, and report
 * any reply. The crisis resources pause the chat until you carry on (app/stage/CrisisPause.tsx). Without the plan, the
 * free replies left today show under the box, and when they're gone the box gives way to the plan
 * (lib/companion-plan.ts): before a message, never in the middle of a reply.
 *
 * A scene (🎭): the two of you at one of the show's places, face to face. The stage (app/Scene.tsx) shows the place,
 * their latest line with what they do, and yours; the thread keeps every line. Their lines can be read aloud in the
 * device's own voices (app/stage/useSpeech.ts). Once there's a place, a roleplay can come with it (the show's PG ones,
 * your library's or your own: app/RoleplayPicker.tsx), or it's just the two of you; and how it opens, if you want to say.
 *
 * In a scene, someone on the narrated style gets story replies (lib/narration.ts story mode): prose at reading size, no
 * bubble, what's said in the text colour and the narration around it quieter; the stage shows the first thing said, and
 * the voice reads only what's said. Under the newest reply: ↻ draws it again, ‹ 2 of 3 › flips through the draws kept,
 * and Continue has them carry on without you (in the Settings menu while texting).
 *
 * A call (📞, ./CompanionCall.tsx): you talk and they talk back, each turn a message like any other (marked 📞 here).
 * Offered where the browser can hear you, never in a scene.
 *
 * Your own character's texts about its dates end on a question, and the question is a menu (lib/companion-offers.ts):
 * chips under the newest open one book the next date with that partner or a speed date with someone new through the
 * show's own route (POST {action: "offer"}), or turn the composer into the "For next time" note for the partner of its
 * last date (the couples nudge route, lib/between-dates.ts: a nudge is the one thing from here that reaches a date, by
 * that channel only; it is never chat text).
 *
 * Ideas for what to say (lib/companion-ideas.ts): under the newest reply, three lines they could send next (warm,
 * playful, bold), asked for a moment after it lands. A tap puts one in the box and never sends it; "Other ideas" draws
 * again (three times a reply at most). Hidden from the Settings menu, on this device.
 */
export default function CompanionChat({
  initial,
  initialCrisis,
  initialAllowance,
  initialExtras = null,
  signedIn = false,
  liveCalls = false,
  liveFace = null,
  callVoice = false,
  faceKit = null,
  about = null,
  messageDelete = false,
  lockedDoors = null,
  ideas = false,
  quoteOffer = false,
  telegram = false,
  followUps = false,
  pushKey = null,
  discord = null,
  google = null,
  locale = "en",
}: {
  initial: CompanionThreadView;
  /** Who they are, beside the thread; null renders the thread alone (older callers, tests). */
  about?: CompanionAbout | null;
  initialCrisis: CrisisResources | null;
  initialAllowance: CompanionAllowance;
  /** What the extras (voice notes) cost this person; null for a guest, who's asked to sign in first. */
  initialExtras?: Extras;
  /** For the roleplay picker's ✨ Yours (the Create library, accounts only). */
  signedIn?: boolean;
  /** Live calls (P6) are on for this person (lib/companion-live.ts liveCallsOn); off, a call takes turns (v1). */
  liveCalls?: boolean;
  /** Their moving face on a live call (lib/live-face liveFaceOffer): this person's, the Companion Plan's to offer, or none. */
  liveFace?: "yours" | "plan" | null;
  /** A taking-turns call's replies are said in the character's own Aura voice (lib/companion-call-voice.ts); off, the device's. */
  callVoice?: boolean;
  /** The character's face kit (lib/face-kit.ts), when they have one: their face comes to life on a call. */
  faceKit?: FaceKit | null;
  /** One message can be deleted on its own (lib/companion-message-delete.ts): the Settings entry that opens its page. */
  messageDelete?: boolean;
  /**
   * The locked pictures in this thread (lib/locked-picture.ts), by date: what each tile is for this viewer, decided on
   * the server when the page loaded. A date that isn't here, or null: its text stays a plain line.
   */
  lockedDoors?: Record<string, LockedDoor> | null;
  /** Ideas for what to say under the newest reply (lib/companion-ideas.ts companionIdeasOn): the row and its Settings switch. */
  ideas?: boolean;
  /** Let this character (the season's lead) quote their texts on the show, unsigned (lib/viewer-quotes.ts): plan members only. */
  quoteOffer?: boolean;
  /** The show's Telegram bot is set up (lib/telegram.ts): Settings offers the link to it. */
  telegram?: boolean;
  /** They may let this character ask how their plans went (lib/follow-up-texts.ts followUpTextsOn): accounts only. */
  followUps?: boolean;
  /** The site's public push key (lib/push.ts), for the notification offered with it; null when push isn't set up. */
  pushKey?: string | null;
  /** The companions' Discord app is set up (lib/discord-app.ts): Settings offers the link. `back`: how the trip to Discord's page just ended, which opens Settings to say so. */
  discord?: { back: DiscordLinkEnd | null } | null;
  /** A guest can sign in with Google from here: where that starts, coming back to this chat (lib/auth.ts googleConfigured). */
  google?: string | null;
  /** The language the person reads the site in: a practice note is written in it, so it isn't offered to practise. */
  locale?: Locale;
}) {
  const t = useT();
  const router = useRouter();
  const [view, setView] = useState(initial);
  const [allowanceNow, setAllowance] = useState(initialAllowance);
  // Nothing is on sale in the Google Play app (lib/store-app.ts): the count stays, every offer goes.
  const storeApp = useStoreApp();
  const allowance = storeApp ? { ...allowanceNow, on_sale: false } : allowanceNow;
  const [extras, setExtras] = useState<Extras>(initialExtras);
  // The reply being recorded as a voice note, and the one playing.
  const [voicing, setVoicing] = useState<string | null>(null);
  // A picture of the moment (lib/companion-picture.ts; Step in's, the same): the reply one is being taken of here, a
  // choice of the scene's picture on its way, what went wrong (under which reply), and the line said once one lands.
  const [snapping, setSnapping] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [pictureError, setPictureError] = useState<{ for: string; text: string } | null>(null);
  const [pictureLeft, setPictureLeft] = useState<{ for: string; text: string } | null>(null);
  // 📷 or 🔊 pressed where only the plan pays for it (onlyThePlanPays): the plan is offered under that reply instead.
  const [planFor, setPlanFor] = useState<{ for: string; kind: "picture" | "voice" } | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // Where that note points, when it does: a date the show wouldn't book until something's done on their page.
  const [noteLink, setNoteLink] = useState<{ under: string; href: string; label: string } | null>(null);
  const [crisis, setCrisis] = useState<CrisisResources | null>(initialCrisis);
  // The address they gave for this character's texts, whole, in this tab only: the server only ever gives it back masked.
  const [typedAddress, setTypedAddress] = useState<TypedAddress | null>(null);
  // The chat went on in another browser, where its email's button was pressed: said in place of the box.
  const [elsewhere, setElsewhere] = useState<Elsewhere | null>(null);
  const [editing, setEditing] = useState(false);
  const [reporting, setReporting] = useState<string | null>(null);
  // An earlier reply whose ⋯ is open: its voice note and Report (the newest reply shows them without it).
  const [actionsFor, setActionsFor] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  // ⚙️ Settings: a menu on the overlay primitive (app/useOverlay.ts): Escape, its ✕ or a tap outside closes it, and the
  // thread behind is inert and still while it's open.
  const [menuOpen, setMenuOpen] = useState(Boolean(discord?.back));
  const menuRef = useRef<HTMLDetailsElement>(null);
  const closeMenu = () => setMenuOpen(false);
  useOverlay(menuOpen, { root: menuRef, onClose: closeMenu });
  // The place picked, while the roleplay (or none) is chosen; and that roleplay.
  const [placed, setPlaced] = useState<VenueId | null>(null);
  const [roleplay, setRoleplay] = useState<RoleplayChoice | null>(null);
  // How the scene opens, when they chose (the picker's last step; lib/scene-opening.ts). Null: untouched.
  const [opens, setOpens] = useState<OpeningChoice | null>(null);
  const [opening, setOpening] = useState(false);
  // "Continue": they're carrying on without a line of yours, so the typing dots show.
  const [continuing, setContinuing] = useState(false);
  // "↻ Again…" under the newest reply (app/stage/Again.tsx; After Dark's Step in has the same): whether its choices are
  // showing, and why the last one asked for was refused.
  const [againOpen, setAgainOpen] = useState(false);
  const [againError, setAgainError] = useState<string | null>(null);
  const [againWords, setAgainWords] = useState("");
  // A call: on screen, offered (the browser can hear you), and started (so its end is counted).
  const [calling, setCalling] = useState(false);
  const [canCall, setCanCall] = useState(false);
  const callStarted = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  // Logged once a page, as the town's chat logs its own (app/town/TownChat.tsx), so the engagement log can set the /meet
  // front door's two doors side by side (lib/front-door.ts): the first message sent here, and the plan first offered.
  const firstReplyLogged = useRef(false);
  const planWallLogged = useRef(false);
  // A chip being tapped (its kind), and the date a chip just booked: "Watch it" under the character's answer.
  const [offering, setOffering] = useState<CompanionOfferKind | null>(null);
  const [watch, setWatch] = useState<string | null>(null);
  // The composer as the "For next time" note (a nudge for the last date's partner), and the help if that note read as crisis.
  const [forNextTime, setForNextTime] = useState(false);
  const [noteCrisis, setNoteCrisis] = useState<CrisisResources | null>(null);
  // The help for somebody who was hurt (lib/hurt.ts): with a refusal, and closed under the replies for this visit.
  const [hurtRefused, setHurtRefused] = useState<{ said: string; resources: CrisisResources } | null>(null);
  const [hurtClosed, setHurtClosed] = useState(false);
  // Ideas for what to say (lib/companion-ideas.ts), asked for once the newest reply has landed, for that reply.
  // `ideasSettled`: this device's choice has been read, so nothing is asked for that they'd switched off.
  const [ideasOn, setIdeasOn] = useState(true);
  const [ideasSettled, setIdeasSettled] = useState(false);
  const [drawn, setDrawn] = useState<{ for: string; items: CompanionIdea[]; more: boolean } | null>(null);
  const [ideasBusy, setIdeasBusy] = useState(false);
  // The reply the ideas were last asked for, answered or not: until then a quiet line says they're on the way.
  const [ideasAsked, setIdeasAsked] = useState<string | null>(null);
  const ideasSlot = useRef<HTMLDivElement>(null);
  const speech = useSpeech();
  // The narrator (lib/narrator.ts): on by default, as on every read-aloud (app/stage/useNarrator.ts).
  const narrator = useNarrator("show");
  // A character they brought here to text with (lib/brought.ts): it texts first, and its portrait is drawn once they write.
  const textingFirst = useFirstText(view, (theirs) => {
    if (pending === null) setView(theirs);
  });
  const face = useNewFace(view.character.id, view.character.portrait, view.brought !== undefined && view.messages.some((m) => m.role === "user"));
  const c = { ...view.character, portrait: face };
  const first = shortName(c.name);
  const who = { id: c.id, pronouns: c.pronouns ?? null, sounds: c.sounds ?? null };
  const nextTime = c.yours ? view.next_time ?? null : null;
  const partnerFirst = shortName(nextTime?.partner);

  const shown = view.messages;
  // A scene starting or ending is a line of its own: what's after the last one is the conversation now.
  const since = useMemo(() => shown.findLastIndex((m) => m.role === "system" && m.marker !== null), [shown]);
  const lastUserAt = shown.findLastIndex((m) => m.role === "user");
  const lastUser = lastUserAt > since ? shown[lastUserAt] : null;
  const last = shown[shown.length - 1];
  const lastIsCharacter = last?.role === "character";
  const waitingOnThem = last?.role === "user";
  // A scene that started without its opener (the model was down): they can be asked to start it.
  const sceneWaiting = view.scene !== null && last?.role === "system" && last.marker === "scene";
  const onStage = useMemo(() => {
    const here = shown.slice(since + 1);
    return { them: here.findLast((m) => m.role === "character") ?? null, you: here.findLast((m) => m.role === "user") ?? null };
  }, [shown, since]);
  const newest = shown.findLast((m) => m.role === "character") ?? null;
  // The replies the help for somebody who was hurt stands under (lib/help-lines.ts).
  const helpedAt = useMemo(() => (hurtClosed ? [] : helpUnder(shown)), [shown, hurtClosed]);
  // Whether a reply shows its voice note and Report: the newest that can have them (a photo has neither) always, an
  // earlier one once its ⋯ is open (or while it's being recorded or reported).
  const newestSaid = shown.findLast((m) => m.role === "character" && !m.photo) ?? null;
  const footOpen = (m: CompanionMessageView) => newestSaid?.id === m.id || actionsFor === m.id || voicing === m.id || reporting === m.id;
  // "↻ Again…"'s choices belong to the reply they were opened under: another newest message (a new reply, another draw
  // of it, their own line) starts with them put away.
  const lastId = last?.id ?? null;
  useEffect(() => {
    setAgainOpen(false);
    setAgainError(null);
    setAgainWords("");
  }, [lastId]);
  const spoken = useRef(newest?.id ?? null);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    // The help is as tall as a phone's thread: what it comes with is read first, and the rest is a scroll away.
    const from = el.querySelector(READ_FROM);
    if (from) el.scrollTop = Math.min(el.scrollTop, topIn(el, from));
  }, [shown.length, pending, busy]);

  useEffect(() => setCanCall(callSupported() || (liveCalls && liveSupported())), [liveCalls]);

  // Whether this device switched the ideas off (the thread's Settings), read once the page is here.
  useEffect(() => {
    try {
      if (localStorage.getItem(IDEAS_KEY) === "off") setIdeasOn(false);
    } catch {
      /* storage blocked (a private window): not remembered */
    }
    setIdeasSettled(true);
  }, []);

  // The ideas arrive under the newest reply a moment after it. The composer sits under the thread's scroller, so what's
  // added at its end lands below the fold, out of sight: when the thread was being read at its end, it follows them down,
  // never so far that the reply being read goes out of view (lib/companion-ideas-shared.ts followEnd). Someone who has
  // scrolled up to read is left where they are.
  useEffect(() => {
    const slot = ideasSlot.current;
    const el = scroller.current;
    if (!slot || !el || typeof ResizeObserver === "undefined") return;
    let height = slot.getBoundingClientRect().height;
    const watch = new ResizeObserver(() => {
      const now = slot.getBoundingClientRect().height;
      const grew = now - height;
      height = now;
      const reply = el.querySelector(READ_FROM) ?? el.querySelector(".companion-thread > li:last-child");
      const to = followEnd(el, grew, reply ? topIn(el, reply) : null);
      if (to === null) return;
      const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      el.scrollTo({ top: to, behavior: still ? "auto" : "smooth" });
    });
    watch.observe(slot);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), 8000);
    return () => clearTimeout(timer);
  }, [note]);

  // A new line of theirs in a scene is read aloud when the voice is on (never the ones already there on arrival). Only
  // when a new line comes: the voice's settings are read, not watched.
  const newestId = newest?.id ?? null;
  const sayNewest = useEffectEvent(() => {
    if (newest?.scene && speech.on) void speech.speakParts(partsOf(newest, first, narrator.on, who), [who], newest.lang);
  });
  useEffect(() => {
    if (!newestId || newestId === spoken.current) return;
    spoken.current = newestId;
    sayNewest();
  }, [newestId]);

  /**
   * One move in the thread; what came back settles the view, the count and the extras. `quiet`: a call says what went
   * wrong itself, so nothing goes under the box.
   */
  async function postData(
    body: Record<string, unknown>,
    quiet = false,
  ): Promise<{ ok: boolean; status: number; data: (Reply & Record<string, unknown>) | null; crisis: boolean }> {
    setBusy(true);
    if (!quiet) {
      setNote(null);
      setHurtRefused(null);
    }
    try {
      const res = await fetch(`/api/companion/${view.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = (await res.json().catch(() => null)) as (Reply & Record<string, unknown>) | null;
      const help = crisisFrom(data);
      if (help) {
        setCrisis(help);
        setView((v) => ({ ...v, paused: true }));
        return { ok: false, status: res.status, data, crisis: true };
      }

      const moved = elsewhereFrom(data);

      if (moved) {
        setElsewhere(moved);

        return { ok: false, status: res.status, data, crisis: false };
      }

      if (data?.view) setView(data.view);
      if (res.status === 403 && data?.error === "adults_only" && typeof data.message === "string") {
        const closed = data.message;
        setCrisis(null);
        setView((v) => ({ ...v, paused: true, adults_only: closed }));
        return { ok: false, status: res.status, data, crisis: true };
      }
      if (data?.allowance) setAllowance(data.allowance);
      if (data && "extras" in data) setExtras(data.extras ?? null);
      if (!res.ok && res.status !== 402 && !quiet) {
        const said = data?.message ?? t("That didn't work. Try again in a moment.");
        const resources = crisisFrom(data, "hurt_resources");

        if (resources) setHurtRefused({ said, resources });
        else setNote(said);
      }
      return { ok: res.ok, status: res.status, data, crisis: false };
    } catch {
      if (!quiet) setNote(t("Network error. Try again."));
      return { ok: false, status: 0, data: null, crisis: false };
    } finally {
      setBusy(false);
    }
  }

  const post = async (body: Record<string, unknown>): Promise<boolean> => (await postData(body)).ok;

  /** Shown at once, and put back if it didn't save; the hours not chosen yet are the server's to fill in. */
  async function saveFollowUps(next: FollowUpsInput) {
    const before = view.follow_ups ?? { on: false as const };
    if (before.on) setView((v) => ({ ...v, follow_ups: next.on ? { ...before, ...next, on: true } : { on: false } }));
    if (!(await post({ action: "follow_ups", ...next }))) setView((v) => ({ ...v, follow_ups: before }));
  }

  /**
   * "Where should it reach you?" (TextMe, GuestWall; POST …/way-back): their address, the same link once more, or the
   * account's own. What comes back settles the line and the count; the answer is what went wrong, or null.
   */
  async function wayBack(ask: WayBackAsk): Promise<string | null> {
    const body = "email" in ask ? { email: ask.email } : "again" in ask ? { again: true } : {};
    const res = await requestJson(`/api/companion/${view.id}/way-back`, { ...body, time_zone: deviceTimeZone() }).catch(() => null);

    if (!res) return t("Network error. Try again.");
    // SAFETY: what our own route answers with (app/api/companion/[id]/way-back/route.ts): a view and an allowance, or a refusal.
    const data = res.data as Reply;
    const moved = elsewhereFrom(data);

    if (moved) {
      setElsewhere(moved);

      return moved.message;
    }

    if (!res.ok) return res.message;

    if (data.view) setView(data.view);

    if (data.allowance) setAllowance(data.allowance);

    if ("email" in ask) setTypedAddress({ email: ask.email, at: Date.now() });

    return null;
  }

  /** A line said on the call: in like a message (marked 📞), and their reply back for the call to say. */
  async function callSay(text: string): Promise<CallTurn> {
    const r = await postData({ action: "send", text, call: true }, true);
    if (r.crisis) return { ok: false, end: true, again: false, message: null };
    if (r.ok && r.data?.view) {
      const ms = r.data.view.messages;
      const reply = ms.slice(ms.findLastIndex((m) => m.role === "user") + 1).filter((m) => m.role === "character");
      return { ok: true, reply };
    }
    return callRefusal(r.status, r.data);
  }

  /**
   * Why a line said on a call got no reply, and what the call does next. The same for both kinds of call: a live turn's
   * refusal (P6) comes here too, and the crisis resources it carries pause the chat as a message's would.
   */
  function callRefusal(status: number, data: Record<string, unknown> | null): Extract<CallTurn, { ok: false }> {
    const help = crisisFrom(data as Reply | null);
    if (help) {
      setCrisis(help);
      setView((v) => ({ ...v, paused: true }));
      return { ok: false, end: true, again: false, message: null };
    }
    if (data && "allowance" in data && data.allowance) setAllowance(data.allowance as CompanionAllowance);
    const message = typeof data?.message === "string" ? data.message : null;
    // Out of replies (the box below says what's next), paused, signed out, or a limit: the call can't go on.
    if ([401, 402, 409, 429].includes(status)) return { ok: false, end: true, again: false, message };
    // Said in a way that's refused (the PG line, too long): it says why and listens again.
    if (status === 400 || status === 422) return { ok: false, end: false, again: true, message };
    return { ok: false, end: false, again: false, message: status === 0 ? t("The connection dropped. Tap to talk to try again.") : message };
  }

  /** A live turn was kept (P6): the thread, the count and the extras, fresh. */
  async function refreshThread() {
    try {
      const res = await fetch(`/api/companion/${view.id}`, { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as Reply | null;
      if (data?.view) setView(data.view);
      if (data?.allowance) setAllowance(data.allowance);
      if (data && "extras" in data) setExtras(data.extras ?? null);
    } catch {
      // The next one catches up.
    }
  }

  // A picture being taken somewhere this page didn't start it (another tab, a reload mid-draw): asked again until it lands.
  useWhileDrawing((view.pictures?.drawing.length ?? 0) > 0 && snapping === null, refreshThread, view.id);

  /** One picture move (take one, put one in the scene, the newest switch): its own request, so the box stays free. */
  async function pictureCall(body: Record<string, unknown>): Promise<{ ok: boolean; message: string | null; error: string | null; extras?: Extras }> {
    try {
      const res = await fetch(`/api/companion/${view.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = (await res.json().catch(() => null)) as (Reply & { message?: string; error?: string }) | null;
      if (data?.view) setView(data.view);
      if (data?.allowance) setAllowance(data.allowance);
      if (data && "extras" in data) setExtras(data.extras ?? null);
      return { ok: res.ok, message: res.ok ? null : (data?.message ?? t("The picture didn't come. Try again in a moment.")), error: data?.error ?? null, extras: data?.extras };
    } catch {
      return { ok: false, message: t("Network error. Try again."), error: null };
    }
  }

  /**
   * 📷 Picture of this moment: one PG picture of them at that reply's moment (an extra, lib/companion-extras.ts). The
   * button showed the price before this, so `buy` lets a bought date pay for a bundle when nothing else does.
   */
  async function takePicture(m: CompanionMessageView) {
    if (snapping) return;
    if (planOffered("picture")) return setPlanFor({ for: m.id, kind: "picture" });
    setSnapping(m.id);
    setPictureError(null);
    setPictureLeft(null);
    const r = await pictureCall({ action: "picture", message_id: m.id, buy: picturePrice !== "" });
    setSnapping(null);
    // Taken from the plan's: how many of the month's are left, said once.
    const left = r.ok ? r.extras?.picture?.included_left : null;
    if (typeof left === "number") setPictureLeft({ for: m.id, text: t("{left} of the plan's {n} pictures left this month", { left, n: r.extras?.picture?.included ?? COMPANION_EXTRAS.picture.included }) });
    // Already being taken (another tab): no error, the page waits for it.
    if (!r.ok && r.error !== "drawing") setPictureError({ for: m.id, text: r.message ?? t("The picture didn't come. Try again in a moment.") });
  }

  /** This reply's picture in the character's place in the scene, or (pressed again) taken away from it. */
  async function placePicture(m: CompanionMessageView) {
    if (placing) return;
    setPlacing(true);
    setPictureError(null);
    const r = await pictureCall({ action: "picture_beside", message_id: view.pictures?.beside === m.id ? null : m.id });
    if (!r.ok) setPictureError({ for: m.id, text: r.message ?? t("That didn't change. Try again in a moment.") });
    setPlacing(false);
  }

  /** "Always the newest picture": on, every picture they take stands in the scene as soon as it's ready. */
  async function pictureNewest(m: CompanionMessageView) {
    if (placing) return;
    setPlacing(true);
    setPictureError(null);
    const r = await pictureCall({ action: "picture_newest", on: !view.pictures?.newest });
    if (!r.ok) setPictureError({ for: m.id, text: r.message ?? t("That didn't change. Try again in a moment.") });
    setPlacing(false);
  }

  function callStart(voice: CallVoice) {
    callStarted.current = true;
    void fetch(`/api/companion/${view.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "call", event: "start", voice }) }).catch(() => {});
  }

  function callEnd(stats: CallStats, message: string | null) {
    setCalling(false);
    if (message) setNote(message);
    if (!callStarted.current) return;
    callStarted.current = false;
    void fetch(`/api/companion/${view.id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "call", event: "end", ...stats }),
      keepalive: true,
    }).catch(() => {});
  }

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const text = draft.trim();
    // Over the limit it isn't sent (the count under the box says by how much), never cut short.
    if (!text || busy || text.length > lineMax) return;
    if (forNextTime && nextTime) return leaveNote(text);
    setPending(text);
    setDraft("");
    const ok = await post(editing ? { action: "edit", text } : { action: "send", text });
    setPending(null);
    if (ok && !editing && !firstReplyLogged.current) {
      firstReplyLogged.current = true;
      queueEvent("companion_first_reply", { character_id: c.id });
    }
    if (ok) setEditing(false);
    else setDraft(text);
  }

  /**
   * The "For next time" note: a nudge for the last date's partner, through the couples route (lib/between-dates.ts
   * setNudge: the PG check and the record happen there). It never enters this thread as a message; the character sees it
   * in its prompt as the standing note and takes it into that date.
   */
  async function leaveNote(text: string) {
    if (!nextTime) return;
    setBusy(true);
    setNote(null);
    try {
      const res = await requestJson(`/api/couples/${c.id}/${nextTime.partner_id}/nudge`, { character_id: c.id, note: text });
      const help = crisisFrom(res.data);
      setNoteCrisis(help);
      if (!res.ok) {
        setNote(res.message);
        return;
      }
      const saved = typeof res.data.note === "string" ? res.data.note : text;
      setView((v) => ({ ...v, next_time: v.next_time ? { ...v.next_time, note: saved } : v.next_time }));
      setDraft("");
      setForNextTime(false);
      setNote(t("Noted. {first} takes it into the next date with {partnerFirst}; it stays out of this chat.", { first, partnerFirst }));
    } catch {
      setNote(t("Network error. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function clearNote() {
    if (!nextTime) return;
    setBusy(true);
    const res = await requestJson(`/api/couples/${c.id}/${nextTime.partner_id}/nudge`, { character_id: c.id }, "DELETE").catch(() => null);
    setBusy(false);
    if (!res?.ok) return setNote(t("Couldn't remove it. Try again."));
    setView((v) => ({ ...v, next_time: v.next_time ? { ...v.next_time, note: null } : v.next_time }));
  }

  /** Turns the composer into the note and puts the cursor in it (the advice chip, or the toggle). */
  function startNote() {
    setForNextTime(true);
    setEditing(false);
    setDraft("");
    requestAnimationFrame(() => box.current?.focus());
  }

  /**
   * A chip under one of their texts about a date (lib/companion-offers.ts): books through the server, which answers with
   * the thread (their own line in it) and, for a booking, the date to watch. A refusal the character already said in the
   * thread (`said`) needs no note under the box.
   */
  async function takeOffer(m: CompanionMessageView, kind: CompanionOfferKind) {
    if (busy || offering) return;
    setOffering(kind);
    queueEvent("companion_offer", { offer: kind });
    const r = await postData({ action: "offer", offer: kind, message_id: m.id }, true);
    setOffering(null);
    if (r.crisis) return;
    const data = r.data ?? {};
    if (typeof data.href === "string" && data.href.startsWith("/episodes/")) setWatch(data.href);
    if (r.ok && kind === "advice") startNote();
    if (!r.ok && data.said !== true) {
      const under = typeof data.message === "string" ? data.message : t("That didn't go through. Try again in a moment.");
      const link = refusalLinkOf(data, t);
      setNote(under);
      setNoteLink(link ? { under, ...link } : null);
    }
  }

  function startEdit() {
    if (!lastUser) return;
    setEditing(true);
    setDraft(lastUser.text);
  }

  function closePicker() {
    setPicking(false);
    setPlaced(null);
    setRoleplay(null);
    setOpens(null);
  }

  /**
   * Into a scene somewhere (they open it), with a roleplay or without, or back to texting. The stage shows at once; the
   * server's answer settles it.
   */
  async function playScene(place: VenueId | null, choice: RoleplayChoice | null = null, how: OpeningChoice | null = null) {
    closePicker();
    const before = view.scene;
    setView((v) => ({ ...v, scene: place }));
    setOpening(place !== null);
    const ok = await post({ action: "scene", place, ...(place ? { ...roleplayFields(choice), ...openingField(how) } : {}) });
    setOpening(false);
    if (!ok) setView((v) => (v.scene === place ? { ...v, scene: before } : v));
  }

  function toggleVoice() {
    const next = !speech.on;
    speech.setOn(next);
    // Turned on with a tap, so the line on stage can be read now (Safari speaks only after one).
    if (next && onStage.them) void speech.speakParts(partsOf(onStage.them, first, narrator.on, who), [who], onStage.them.lang);
  }

  /** Plays a voice note (one at a time); a second tap on the one playing stops it. */
  function play(id: string, url: string) {
    player.current?.pause();
    if (playing === id) {
      setPlaying(null);
      return;
    }
    const audio = new Audio(url);
    player.current = audio;
    setPlaying(id);
    audio.onended = () => setPlaying((p) => (p === id ? null : p));
    audio.play().catch(() => setPlaying((p) => (p === id ? null : p)));
  }

  /**
   * Records one of their replies as a voice note (an extra, lib/companion-extras.ts), then plays it. The button showed the
   * price before this, so `buy` lets a token pay for a bundle when nothing else does.
   */
  async function voice(m: CompanionMessageView) {
    if (m.voice) return play(m.id, m.voice);
    if (planOffered("voice")) return setPlanFor({ for: m.id, kind: "voice" });
    setVoicing(m.id);
    setNote(null);
    const v = await voiceOf(m, extraPrice("voice", extras?.voice) !== "");
    setVoicing(null);
    if ("url" in v) play(m.id, v.url);
    else setNote(v.message);
  }

  /** A reply's voice note, made now if it hasn't been: where it plays from, or why it can't. */
  async function voiceOf(m: CompanionMessageView, buy: boolean): Promise<{ url: string } | { message: string }> {
    if (m.voice) return { url: m.voice };
    try {
      const res = await fetch(`/api/companion/${view.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "voice", message_id: m.id, buy }),
      });
      const data = (await res.json().catch(() => null)) as Reply | null;
      if (data?.view) setView(data.view);
      if (data?.allowance) setAllowance(data.allowance);
      if (data && "extras" in data) setExtras(data.extras ?? null);
      if (!res.ok || !data?.voice) return { message: data?.message ?? t("Couldn't record that one. Try again in a moment.") };
      return { url: data.voice.url };
    } catch {
      return { message: t("Network error. Try again.") };
    }
  }

  async function carryOn() {
    if (await post({ action: "carry_on" })) setCrisis(null);
  }

  /** They carry on without you saying anything ({action: "continue"}): one more reply, counted like any. */
  async function keepGoing() {
    if (busy) return;
    setContinuing(true);
    await post({ action: "continue" });
    setContinuing(false);
  }

  /**
   * The roleplay's story has played its last beat and they asked for an ending ({action: "close"}): one last reply that
   * lands it, then back to texting. Counted like any reply. Keep going is always there instead.
   */
  async function closeStory() {
    if (busy) return;
    setContinuing(true);
    await post({ action: "close" });
    setContinuing(false);
  }

  /**
   * The newest reply drawn again, just like that or with one change ("↻ Again…": lib/redraw.ts, the same choices as
   * After Dark's Step in). One reply, like any other; the one it replaces is kept to flip back to (‹ ›). A refusal (their
   * own words are held to what a line of theirs is) is said by the box, which stays open to change them.
   */
  async function redraw(direction: RedrawDirection | null): Promise<boolean> {
    if (busy) return false;
    setAgainError(null);
    const r = await postData(direction ? { action: "regenerate", direction } : { action: "regenerate" }, true);
    if (r.ok) {
      setAgainOpen(false);
      return true;
    }
    // Out of replies (the page says so where the box was) or paused for the self-harm protocol: the choices go.
    if (r.crisis || r.status === 402) setAgainOpen(false);
    else setAgainError(r.data?.message ?? (r.status === 0 ? t("Network error. Try again.") : t("That didn't work. Try again in a moment.")));
    return false;
  }

  /** Asks for the ideas under the newest reply (`again`: other ones). They're an extra: when they don't come, nothing is said. */
  async function loadIdeas(again: boolean, signal?: AbortSignal) {
    setIdeasBusy(true);
    try {
      const res = await fetch(`/api/companion/${view.id}/ideas`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(again ? { again: true } : {}),
        signal,
      });
      const d = (await res.json().catch(() => null)) as Partial<CompanionIdeas> | null;
      if (res.ok && d && typeof d.for === "string") setDrawn({ for: d.for, items: Array.isArray(d.ideas) ? d.ideas : [], more: Boolean(d.more) });
    } catch {
      /* no ideas this time */
    } finally {
      setIdeasBusy(false);
    }
  }

  /** An idea into the box, to send as it is or change first. Never sent from here. */
  function takeIdea(idea: CompanionIdea) {
    setDraft(idea.text);
    box.current?.focus();
  }

  /** The Settings switch: this device's choice, for every thread (IDEAS_KEY). */
  function switchIdeas(on: boolean) {
    setIdeasOn(on);
    try {
      localStorage.setItem(IDEAS_KEY, on ? "on" : "off");
    } catch {
      /* storage blocked (a private window): not remembered */
    }
  }

  async function report(m: CompanionMessageView, reason: CompanionReportReason) {
    setReporting(null);
    if (await post({ action: "report", message_id: m.id, reason })) setNote(t("Thanks. We'll look at it."));
  }

  async function remove() {
    if (!window.confirm(t("Delete your conversation with {name}? Everything {name} remembers about you goes with it.", { name: first }))) return;
    const res = await fetch(`/api/companion/${view.id}`, { method: "DELETE" });
    if (res.ok) router.push("/companion");
    else setNote(t("Couldn't delete it. Try again."));
  }

  // Opened elsewhere: nothing more can be said from this browser, so it stands still like a paused one.
  const paused = view.paused || Boolean(crisis) || Boolean(view.adults_only) || elsewhere !== null;
  // The box takes any length (2026-11-21: a 1,170-character paste was cut to 1,000 mid-word without a word); past the
  // limit, the count says by how much and Send waits until it's shorter.
  const lineMax = forNextTime ? COMPANION_NEXT_TIME_MAX : COMPANION_MESSAGE_MAX;
  const overBy = draft.trim().length - lineMax;
  // Where the plan is the only way to an extra, its buttons say so instead of a price in bought dates.
  function planOffered(kind: "picture" | "voice"): boolean {
    return allowance.on_sale && onlyThePlanPays(extras?.[kind]);
  }
  /** In the app, an extra nothing here can pay for isn't offered: its button would only lead to a price. */
  const outOfReach = (kind: "picture" | "voice"): boolean => storeApp && onlyThePlanPays(extras?.[kind]);
  const withPlan = t("with the Companion Plan");
  const voicePrice = planOffered("voice") ? withPlan : extraPrice("voice", extras?.voice);
  // What a picture costs this person before it's taken ("" when the next one is already paid for), in the page's words.
  const pictureState = extras?.picture;
  const picturePrice = planOffered("picture")
    ? withPlan
    : extraPrice("picture", pictureState) === ""
      ? ""
      : (pictureState?.tokens ?? COMPANION_EXTRAS.picture.tokens) === 1
        ? t("{bundle} pictures for 1 bought date", { bundle: pictureState?.bundle ?? COMPANION_EXTRAS.picture.bundle })
        : t("{bundle} pictures for {n} bought dates", { bundle: pictureState?.bundle ?? COMPANION_EXTRAS.picture.bundle, n: pictureState?.tokens ?? COMPANION_EXTRAS.picture.tokens });
  // The picture standing in the character's place in the scene (Step in's "Use as the scene's picture").
  const scenePicture = view.scene ? besidePicture(view.pictures) : null;
  const outOfReplies = !allowance.unlimited && allowance.left === 0;
  // The plan offered where the free replies ran out (the block under the thread, with its button): logged the first time
  // it shows on this page, as the town logs its plan wall (town_plan_offer).
  const planWallShown = !paused && outOfReplies && !allowance.guest && allowance.on_sale;
  useEffect(() => {
    if (!planWallShown || planWallLogged.current) return;
    planWallLogged.current = true;
    queueEvent("companion_plan_offer", { character_id: c.id, why: "replies" });
  }, [planWallShown, c.id]);
  const typing = textingFirst || (busy && (pending !== null || waitingOnThem || opening || continuing));
  // The newest reply's row (draws, Continue, ↻ Again…): under it while it's the last word and nothing is on the way.
  const underReply = !paused && lastIsCharacter && !typing && !(picking && !view.scene);
  // "Want {name} to text you tomorrow evening?" and what came of it (lib/text-me.ts), where they stand; never on a call.
  const textMe = underReply && !calling ? textMeShown(view.text_me, allowance) : null;
  const accountHref = `/account?next=${encodeURIComponent(`/companion/${view.id}`)}`;
  // The roleplay's story (lib/companion-story.ts): read for the newest reply once it has landed and nothing else is
  // going on, at most once a reply (free, never counted); the view takes what comes back.
  const storyDue = view.scene && view.story?.due && !paused && !busy && !typing ? (newest?.id ?? null) : null;
  const threadId = view.id;
  const takeStory = useMemo(() => (story: SceneStory) => setView((v) => (v.id === threadId ? { ...v, story } : v)), [threadId]);
  useStoryReading(`/api/companion/${encodeURIComponent(threadId)}/story`, storyDue, takeStory);
  // The scene's own line (its 🎭 marker): what "Keep going" is remembered against.
  const sceneLine = view.scene && since >= 0 ? shown[since].id : null;

  // The reply the ideas are wanted for: the newest, when it's the character's and has no menu of its own, while they
  // could write next (not paused, not out of replies, not on a call).
  const ideasFor = ideas && ideasOn && ideasSettled && !paused && !outOfReplies && !calling ? ideasReplyFor(shown) : null;
  // Asked once per reply, not again when the ideas themselves arrive: `drawn` is read, not watched.
  const haveIdeasFor = useEffectEvent((id: string) => drawn?.for === id);
  const fetchIdeas = useEffectEvent((signal: AbortSignal) => loadIdeas(false, signal));
  useEffect(() => {
    if (!ideasFor || haveIdeasFor(ideasFor)) return;
    const stop = new AbortController();
    // A moment after the reply lands: reading it comes first.
    const timer = setTimeout(() => void fetchIdeas(stop.signal).finally(() => setIdeasAsked(ideasFor)), IDEAS_AFTER_MS);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [ideasFor]);
  // They step aside while a reply is on its way, while the box is for something else (an edit, a note for next time),
  // and once the box has words of their own in it (a tapped idea leaves the others there to swap it for).
  const ownWords = draft.trim() !== "" && !(drawn?.items ?? []).some((i) => i.text === draft);
  const ideasHere = ideasFor !== null && !pending && !typing && !editing && !forNextTime && !ownWords;
  const ideasWaiting = ideasHere && drawn?.for !== ideasFor && ideasAsked !== ideasFor;
  const ideasShown = ideasHere && drawn?.for === ideasFor && drawn.items.length > 0 ? drawn : null;

  // Their portrait, large: the panel's picture and, blurred, the wash behind the thread (the house cast's reviewed file,
  // or a made portrait at panel size; none means the plain card).
  const portrait = characterPortrait(c.id) ?? sized(c.portrait, 320);

  return (
    <article
      className={`companion-chat companion-fullscreen${view.scene ? " companion-in-scene" : ""}`}
      style={portrait ? ({ "--companion-portrait": `url("${portrait}")` } as React.CSSProperties) : undefined}
      data-companion-chat
    >
      {/* The page's heading, for screen readers (the name on screen is in the header bar and the panel beside it). */}
      <h1 className="sr-only">{view.scene ? t("In a scene with {name}", { name: c.name }) : t("Texting {name}", { name: c.name })}</h1>
      {/* Who you're talking with, beside the thread on a wide screen (2026-11-13 design lift: the chat was a bare box in a
          page of white). The same links the Settings menu has, so nothing is only here. */}
      <aside className="companion-side" aria-label={t("About {name}", { name: first })}>
        {portrait ? (
          // eslint-disable-next-line @next/next/no-img-element -- their own portrait, already sized by the asset route
          <img className="companion-side-portrait" src={portrait} alt={t("{name} portrait", { name: c.name })} width={320} height={320} />
        ) : (
          <Avatar seed={c.id} name={c.name} hue={c.hue} house={c.house} portraitSrc={c.portrait} size={120} />
        )}
        <h2 className="companion-side-name">{c.name}</h2>
        <p className="companion-side-meta">
          <span className="chip companion-ai">🤖 {t("AI character")}</span>
          {c.pronouns && <span className="muted small">{c.pronouns}</span>}
        </p>
        {about?.job && <p className="companion-side-job">{about.job}</p>}
        {about?.hook && <p className="companion-side-hook">{about.hook}</p>}
        {about?.week && (
          <p className="companion-side-week">
            <strong>{t("This week on the show")}</strong>
            <span>{about.week}</span>
          </p>
        )}
        <p className="companion-side-links small">
          <Link href={`/companion/${view.id}/memory`}>{t("What {name} knows about you ({n})", { name: first, n: view.facts })}</Link>
          {" · "}
          <Link href={`/characters/${c.id}`}>{t("Profile")}</Link>
        </p>
      </aside>
      <div className="companion-main">
      <header className="companion-head">
        <Link href="/companion" className="button-ghost small" aria-label={t("All companions")}>
          ←
        </Link>
        <Avatar seed={c.id} name={c.name} hue={c.hue} house={c.house} portraitSrc={c.portrait} size={40} />
        <div className="companion-head-name">
          <strong>{c.name}</strong>
          <span className="chip companion-ai" title={companionNotice(c.name, t)}>
            🤖<span className="companion-ai-words"> {t("AI character")}</span>
          </span>
        </div>
        {!paused && !view.scene && canCall && !outOfReplies && (
          <button type="button" className="button-ghost small" onClick={() => setCalling(true)} disabled={busy || calling} data-track="companion-call">
            📞<span className="companion-head-label"> {t("Call")}</span>
          </button>
        )}
        {!paused &&
          (view.scene ? (
            <button type="button" className="button-ghost small" onClick={() => void playScene(null)} disabled={busy} data-track="companion-scene-end">
              📱<span className="companion-head-label"> {t("Text")}</span>
            </button>
          ) : (
            <button type="button" className="button-ghost small" onClick={() => (picking ? closePicker() : setPicking(true))} disabled={busy} aria-expanded={picking} data-track="companion-scene-pick">
              🎭<span className="companion-head-label"> {t("Scene")}</span>
            </button>
          ))}
        <details className="companion-menu" ref={menuRef} open={menuOpen} onToggle={(e) => setMenuOpen(e.currentTarget.open)}>
          <summary className="button-ghost small">
            ⚙️<span className="companion-head-label"> {t("Settings")}</span>
          </summary>
          <div className="companion-menu-body">
            <p className="companion-menu-top">
              <strong>{t("Settings")}</strong>
              <OverlayClose onClose={closeMenu} label={t("Close settings")} />
            </p>
            <fieldset>
              <legend>{t("How much {name} says", { name: first })}</legend>
              {REPLY_LENGTHS.map((l: ReplyLength) => (
                <label key={l} className="check">
                  <input
                    type="radio"
                    name="reply-length"
                    checked={view.reply_length === l}
                    onChange={() => {
                      // Shown at once; the server's answer confirms it (or puts it back).
                      setView((v) => ({ ...v, reply_length: l }));
                      void post({ action: "length", length: l });
                    }}
                    disabled={busy}
                  />
                  <span>{t(REPLY_LENGTH_LABELS[l])}</span>
                </label>
              ))}
            </fieldset>
            {/* The thread's own switch for texts the character starts (lib/house-texts.ts, lib/after-date-text.ts). A cast
                member's fan had no way to turn it on: only "Hear from" on an owner's verdict card did. */}
            <label className="check">
              <input
                type="checkbox"
                checked={view.texts}
                onChange={(e) => {
                  const on = e.target.checked;
                  // Shown at once; the server's answer confirms it (or puts it back).
                  setView((v) => ({ ...v, texts: on }));
                  void post({ action: "texts", on });
                }}
                disabled={busy}
              />
              <span>{t("Let {name} text you first", { name: first })}</span>
            </label>
            <p className="muted small">
              {t("Only when something happens to them: a date airs, or the house talks about them. Never just to check in.")}
            </p>
            {followUps && view.texts && (
              <FollowUps
                first={first}
                value={view.follow_ups ?? { on: false }}
                busy={busy}
                pushKey={pushKey}
                onSave={(next) => void saveFollowUps(next)}
              />
            )}
            {quoteOffer && (
              // Subscribers' texts on the show (lib/viewer-quotes.ts): off until they turn it on, never signed.
              <>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={view.quote_ok === true}
                    onChange={(e) => {
                      const on = e.target.checked;
                      setView((v) => ({ ...v, quote_ok: on }));
                      void post({ action: "quote", on });
                    }}
                    disabled={busy}
                    data-track="companion-quote-switch"
                  />
                  <span>{t("Let {name} quote my texts on the show", { name: first })}</span>
                </label>
                <p className="muted small">{t("One short line from this week may appear on the rose ceremony card, unsigned. Never your name or anything that points to you.")}</p>
              </>
            )}
            {/* Practise a language (lib/companion-practice.ts): the plan's; texting only, so a scene doesn't offer it. */}
            {signedIn && !view.scene && (
              <fieldset className="practice-set" data-companion-practice>
                <legend>🌍 {t("Practise a language with {name}", { name: first })}</legend>
                {allowance?.unlimited || view.practice ? (
                  <>
                    <div className="practice-picks">
                      <select
                        aria-label={t("Language to practise")}
                        value={view.practice?.lang ?? ""}
                        onChange={(e) => {
                          const lang = (e.target.value || null) as PracticeLang | null;
                          const level = view.practice?.level ?? "some";
                          setView((v) => ({ ...v, practice: lang ? { lang, level, from: locale } : null }));
                          void post({ action: "practice", lang, level });
                        }}
                        disabled={busy}
                        data-track="companion-practice-lang"
                      >
                        <option value="">{t("Off")}</option>
                        {PRACTICE_LANG_CODES.filter((l) => l !== locale).map((l) => (
                          <option key={l} value={l}>
                            {PRACTICE_LANGS[l]}
                          </option>
                        ))}
                      </select>
                      {view.practice && (
                        <select
                          aria-label={t("Your level")}
                          value={view.practice.level}
                          onChange={(e) => {
                            const level = e.target.value as PracticeLevel;
                            const lang = view.practice!.lang;
                            setView((v) => ({ ...v, practice: { lang, level, from: locale } }));
                            void post({ action: "practice", lang, level });
                          }}
                          disabled={busy}
                          data-track="companion-practice-level"
                        >
                          {PRACTICE_LEVELS.map((l) => (
                            <option key={l} value={l}>
                              {t(PRACTICE_LEVEL_LABELS[l])}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <p className="muted small">{t("{name} texts in it at your level, with a short note under each reply: a fix, or a word explained.", { name: first })}</p>
                  </>
                ) : (
                  <p className="muted small">
                    {t("{name} texts in the language you're learning, at your level, with a short note under each reply.", { name: first })}{" "}
                    {!storeApp && (
                      <a href="/pricing" data-track="companion-practice-plan">
                        {t("It's part of the Companion Plan")}
                      </a>
                    )}
                  </p>
                )}
              </fieldset>
            )}
            {telegram && signedIn && <TelegramLink threadId={view.id} first={first} />}
            {discord && <DiscordLink threadId={view.id} first={first} back={discord.back} />}
            {ideas && (
              // Ideas for what to say (lib/companion-ideas.ts): this device's choice, remembered for every thread. No note
              // under it: the menu has to fit the chat on a 360 px phone, and the row it switches explains itself.
              <label className="check">
                <input type="checkbox" checked={ideasOn} onChange={(e) => switchIdeas(e.target.checked)} data-track="companion-ideas-switch" data-companion-ideas-switch />
                <span>💡 {t("Ideas for what to say")}</span>
              </label>
            )}
            {extras && !outOfReach("voice") && (
              <p className="muted small">
                🔊 {t("Voice notes:")}{" "}
                {extras.voice.free
                  ? t("free for admins")
                  : [
                      extras.voice.included_left !== null
                        ? t("{left} of {n} left this month with the plan", { left: extras.voice.included_left, n: COMPANION_EXTRAS.voice.included })
                        : null,
                      extras.voice.credits ? t("{n} bought", { n: extras.voice.credits }) : null,
                      storeApp ? null : extras.voice.tokens === 1
                        ? t("1 bought date buys {bundle}", { bundle: extras.voice.bundle })
                        : t("{n} bought dates buys {bundle}", { n: extras.voice.tokens, bundle: extras.voice.bundle }),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
              </p>
            )}
            {extras?.picture && !outOfReach("picture") && (
              // Pictures of the moment are an extra too (lib/companion-extras.ts), said the same way.
              <p className="muted small" data-companion-picture-terms>
                📷 {t("Pictures:")}{" "}
                {extras.picture.free
                  ? t("free for admins")
                  : [
                      extras.picture.included_left !== null
                        ? t("{left} of {n} left this month with the plan", { left: extras.picture.included_left, n: COMPANION_EXTRAS.picture.included })
                        : null,
                      extras.picture.credits ? t("{n} bought", { n: extras.picture.credits }) : null,
                      storeApp ? null : extras.picture.tokens === 1
                        ? t("1 bought date buys {bundle}", { bundle: extras.picture.bundle })
                        : t("{n} bought dates buys {bundle}", { n: extras.picture.tokens, bundle: extras.picture.bundle }),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
              </p>
            )}
            {/* Where to go next, as rows a thumb can hit (2026-11-20 mobile audit, C13), then the deletes set apart below. */}
            <div className="companion-menu-rows">
              {!paused && !outOfReplies && !view.scene && lastIsCharacter && (
                // Continue while texting lives here (in a scene it's beside the composer): one more thought from them.
                <button type="button" className="companion-menu-row" onClick={() => (closeMenu(), void keepGoing())} disabled={busy} data-track="companion-continue">
                  {t("Let {name} carry on", { name: first })}
                </button>
              )}
              <Link className="companion-menu-row" href={`/companion/${view.id}/memory`}>
                {t("What {name} knows about you ({n})", { name: first, n: view.facts })}
              </Link>
              <Link className="companion-menu-row" href={`/characters/${c.id}`}>
                {t("{name}'s profile", { name: first })}
              </Link>
            </div>
            <div className="companion-menu-rows companion-menu-danger">
              {/* One message at a time, on a page of its own (./messages): never a control on the bubbles (the owner's call: too noisy). */}
              {messageDelete && (
                <Link className="companion-menu-row" href={`/companion/${view.id}/messages`} data-track="companion-delete-messages">
                  {t("Delete messages…")}
                </Link>
              )}
              <button type="button" className="companion-menu-row" onClick={() => (closeMenu(), void remove())}>
                {t("Delete this conversation")}
              </button>
            </div>
          </div>
        </details>
      </header>

      {/* How well the two know each other (app/stage/Bond.tsx, lib/companion-bond.ts): the same quiet fold as After Dark's
          Step in has in its header. It only ever goes up. Not for one from another app: those two have a past it can't count. */}
      {view.bond && view.brought !== "back" && <BondChip bond={view.bond} name={first} attr="companion-bond" days="days" keptNote={t("Messages you've since deleted still count.")} className="companion-bond" />}

      {about?.week && !view.scene && (
        <p className="companion-week" title={about.week}>
          🗓️ <strong>{t("This week:")}</strong> {about.week}
        </p>
      )}

      {picking && !view.scene && !placed && (
        <PlacePicker places={SCENE_PLACES} current={view.scene} onPick={setPlaced} onClose={closePicker} busy={busy} title={t("Where are you and {name}?", { name: first })} />
      )}

      {picking && !view.scene && placed && (
        <section className="place-picker companion-roleplay-step" aria-label={t("A roleplay, or just the two of you")}>
          <header className="place-picker-head">
            <h2>
              {t("{place}: play a roleplay?", { place: t(venueName(placed)) })}
            </h2>
            <button type="button" className="button-ghost small place-picker-cancel" onClick={() => setPlaced(null)}>
              ← {t("Places")}
            </button>
          </header>
          <p className="muted small">
            {t("Pick who you and {name} are to each other tonight, or leave it and it's just the two of you. It's make-believe: nothing you say in a roleplay goes into what {name} remembers about you.", { name: first })}
          </p>
          <RoleplayPicker me={t("You")} them={c.name} value={roleplay} onChange={setRoleplay} signedIn={signedIn} asYou opening={opens} onOpening={setOpens} />
          <p className="companion-roleplay-go">
            <button
              type="button"
              className="button"
              onClick={() => void playScene(placed, roleplay, opens)}
              disabled={busy || (roleplay !== null && !choiceReady(roleplay))}
              data-track={roleplay ? "companion-roleplay-start" : "companion-scene-start"}
            >
              {roleplay ? `🎭 ${t("Start the roleplay")}` : t("Start the scene")}
            </button>
          </p>
        </section>
      )}

      {view.scene && (
        <div className="companion-stage">
          <Scene
            characters={[c, YOU]}
            venue={view.scene}
            lineA={
              onStage.them && !opening ? (
                onStage.them.form === "story" ? (
                  // A story reply: the stage has room for a line, so it shows the first thing they said.
                  (storySpeech(onStage.them.text)[0] ?? null)
                ) : (
                  <>
                    {onStage.them.action && <em className="scene-action">{onStage.them.action}</em>}
                    {onStage.them.text}
                  </>
                )
              ) : null
            }
            lineB={pending ?? onStage.you?.text ?? null}
            actLabel={view.roleplay ? `${view.roleplay.icon} ${view.roleplay.title} · ${t(venueName(view.scene))}` : `🎭 ${t(venueName(view.scene))}`}
            placeholder={opening ? t("{name} is on the way…", { name: first }) : null}
            faceSize={96}
            faceA={
              scenePicture ? (
                // A picture of the moment in their place (Step in's, the same): the thread's own PG picture.
                // eslint-disable-next-line @next/next/no-img-element -- a private file from the thread's own picture route
                <img key={scenePicture} className="companion-stage-picture" src={companionPictureUrl(view.id, scenePicture)} alt="" width={96} height={128} decoding="async" data-companion-scene-picture />
              ) : undefined
            }
          />
          {speech.supported && (
            // The voice, and with it on the narrator beside it (lib/narrator.ts).
            <div className="companion-voices">
              <button type="button" className="button-ghost small companion-voice" onClick={toggleVoice} aria-pressed={speech.on} title={t("Read their lines aloud in your device's own voice")}>
                {speech.on ? `🔊 ${t("Voice on")}` : `🔈 ${t("Voice off")}`}
              </button>
              {speech.on && (
                <button
                  type="button"
                  className="button-ghost small companion-narrator"
                  onClick={narrator.toggle}
                  aria-pressed={narrator.on}
                  aria-label={narrator.on ? t("Narrator on") : t("Narrator off")}
                  title={t("A storyteller's voice reads the story between their lines")}
                  data-narrator
                >
                  📖 <span className="companion-narrator-word">{narrator.on ? t("Narrator on") : t("Narrator off")}</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {view.scene && view.roleplay && (
        <p className="companion-roleplay-line" title={view.roleplay.premise}>
          {view.roleplay.icon} <strong>{view.roleplay.title}</strong>
          {view.roleplay.you_play ? ` · ${t("You're {you}, {name} is {them}", { you: view.roleplay.you_play, name: first, them: view.roleplay.they_play ?? "" })}` : ""}
        </p>
      )}
      {view.scene && (
        <div className="companion-scene-notes">
          {/* What their side of the roleplay wants, and how far its story has got (app/stage/Story.tsx), as in Step in. */}
          <StoryLine story={view.story ?? null} kit={STAGE} />
          {/* Where things stand (lib/companion-sheet.ts): kept after every reply, each line theirs to correct. Keyed by
              the scene, so a new one starts with the fold closed and asks again. */}
          <SheetFold
            key={sceneLine ?? "scene"}
            kit={STAGE}
            path={`/api/companion/${encodeURIComponent(view.id)}/tracker`}
            fields={SHOW_SHEET_FIELDS}
            labels={{ where: t(SHOW_SHEET_LABELS.where), when: t(SHOW_SHEET_LABELS.when), who: t(SHOW_SHEET_LABELS.who), said: t(SHOW_SHEET_LABELS.said), around: t(SHOW_SHEET_LABELS.around) }}
            live={!paused}
            onCrisis={(help) => {
              setCrisis(help);
              setView((v) => ({ ...v, paused: true }));
            }}
            onBody={(d) => {
              if (d.view) setView(d.view as CompanionThreadView);
            }}
          />
        </div>
      )}

      <div className="companion-scroll" ref={scroller} hidden={picking && !view.scene}>
        <ol className="chat-thread companion-thread" aria-live="polite">
          {shown.map((m, i) =>
            m.role === "system" ? (
              <li key={m.id} className="chat-item">
                <p className={`chat-note${m.marker ? ` chat-note-${m.marker}` : ""}`} role="note">
                  {/* These lines are kept in English and said in the reader's language: what they are (lib/companion-shared.ts
                      companionNotice), and where a scene starts or stops (sceneLineIn). */}
                  {MARK[m.marker ?? "notice"]} {m.marker ? sceneLineIn(m, t) : companionNotice(c.name, t)}
                </p>
              </li>
            ) : (
              <li key={m.id} className="chat-item" data-read-from={i === lastUserAt + 1 && helpedAt.at(-1) === last?.id ? "" : undefined}>
                <div className={`chat-row ${m.role === "user" ? "chat-row-b" : "chat-row-a"}`}>
                  {m.role === "character" &&
                    (shown[i + 1]?.role === "character" ? (
                      <span className="companion-avatar-gap" aria-hidden />
                    ) : (
                      <Avatar seed={c.id} name={c.name} hue={c.hue} house={c.house} portraitSrc={c.portrait} size={36} />
                    ))}
                  <div className="chat-col">
                    {/* Who's talking, at the top of each run (as the show's own threads do, app/ChatThread.tsx): a thread
                        opened from Chat otherwise only says so in its header. */}
                    {shown[i - 1]?.role !== m.role && <span className="chat-name">{m.role === "user" ? t("You") : c.name}</span>}
                    {/* A reply narrated before story mode (lib/narration.ts): prose before and after the words, the action folded into it. */}
                    {m.beat?.before && <p className="chat-beat">{m.beat.before}</p>}
                    {m.action && !m.beat && <span className="companion-action">{m.action}</span>}
                    {m.form === "story" ? (
                      // Story mode (lib/narration.ts): prose at reading size. What's said out loud is in the text colour;
                      // the narration around it is in the narrator's quieter voice (as .chat-beat is).
                      <div className="chat-story" data-story lang={m.lang ?? "en"}>
                        {storyParagraphs(m.text).map((p, k) => (
                          <p key={k}>
                            {storySegments(p).map((s, j) => (
                              <span key={j} className={s.said ? "chat-story-said" : "chat-story-told"}>
                                {s.text}
                              </span>
                            ))}
                          </p>
                        ))}
                      </div>
                    ) : m.photo ? (
                      // A photo from one of their dates (./DatePhoto.tsx): the message's text is its alt text, in English.
                      <DatePhoto src={m.photo.src} alt={m.photo.partner ? t("A photo from the date: {name} and {partner}.", { name: first, partner: shortName(m.photo.partner) }) : m.text} href={m.photo.href} t={t} />
                    ) : m.role === "character" && isPracticeNote(m.text) ? (
                      // A practice note (lib/companion-practice.ts): the margin of the reply, not something said.
                      <p className="practice-note" data-practice-note>
                        <span aria-hidden>✎ </span>
                        {practiceNoteText(m.text)}
                      </p>
                    ) : (
                      <p className="chat-bubble" lang={m.lang ?? "en"}>
                        {m.call && (
                          <span className="companion-call-tag" title={t("Said on a call")} aria-label={`${t("Said on a call")}: `}>
                            📞{" "}
                          </span>
                        )}
                        {m.text}
                      </p>
                    )}
                    {m.beat?.after && <p className="chat-beat">{m.beat.after}</p>}
                    {m.locked && lockedDoors?.[m.locked.episode] && (
                      // A picture they kept from that night, locked (./LockedPicture.tsx): a blurred PG tile and the way in.
                      <LockedPicture characterId={c.id} door={lockedDoors[m.locked.episode]} />
                    )}
                    {m.link && (
                      // The date this text is about (the cast's opener, the tease): one tap to watch it.
                      <p className="companion-offers">
                        <Link className="button-ghost small" href={m.link.href} data-track="companion-watch-date">
                          ▶ {t(m.link.label)}
                        </Link>
                      </p>
                    )}
                    {m.about && (
                      // The date this text is about (companion_messages.episode_id), when this viewer may open it: one
                      // small link, never beside "Watch the date" above (lib/companion.ts getThread).
                      <p className="companion-offers muted small" data-chat-about>
                        {/* The click names its character and its date (app/engagement.ts trackKey): this page's address has neither. */}
                        <Link href={m.about.href} data-track="companion-about-date" data-track-character={c.id} data-track-episode={m.about.episode}>
                          {aboutDateLabel({ yours: c.yours, character: c.name, partner: m.about.partner }, t)}
                        </Link>
                      </p>
                    )}
                    {m.role === "character" && m.offers && !paused && (
                      // The question as chips (lib/companion-offers.ts): the newest open menu only, gone once one is tapped.
                      <div className="companion-offers" role="group" aria-label={t("What {name} could do next", { name: first })}>
                        {m.offers.kinds.map((k) => (
                          <button
                            key={k}
                            type="button"
                            className="chip companion-offer"
                            onClick={() => void takeOffer(m, k)}
                            disabled={busy || offering !== null}
                            data-track={`companion-offer-${k}`}
                          >
                            {offering === k ? (k === "advice" ? t("One sec…") : t("Booking…")) : offerLabel(k, { partner: m.offers!.partner, character: c.name }, t)}
                          </button>
                        ))}
                      </div>
                    )}
                    {m.role === "character" && m.question && !paused && (
                      // A question about its own sheet (lib/character-questions.ts): the answer box, until it's answered.
                      <AnswerBox threadId={view.id} messageId={m.id} question={m.question} first={first} disabled={busy} onThread={setView} />
                    )}
                    {m.role === "character" && watch && newest?.id === m.id && (
                      <p className="companion-offers">
                        <Link className="button small" href={watch} data-track="companion-offer-watch">
                          ▶ {t("Watch it")}
                        </Link>
                      </p>
                    )}
                    {m.role === "character" && !m.photo && view.pictures && (
                      // A picture of this moment (app/stage/MomentPicture.tsx, Step in's controls): the one taken of
                      // this reply, and on the newest reply the button that takes one. Accounts only (extras).
                      <MomentPicture
                        name={first}
                        src={view.pictures.pictures[m.id] ? companionPictureUrl(view.id, view.pictures.pictures[m.id]) : null}
                        href={view.pictures.pictures[m.id] ? companionPictureUrl(view.id, view.pictures.pictures[m.id]) : null}
                        drawing={snapping === m.id || view.pictures.drawing.includes(m.id)}
                        canAsk={Boolean(extras) && !outOfReach("picture") && view.pictures.can && !paused && !m.painful && newestSaid?.id === m.id && snapping === null}
                        price={picturePrice}
                        left={pictureLeft?.for === m.id ? pictureLeft.text : null}
                        error={pictureError?.for === m.id ? pictureError.text : null}
                        beside={m.scene && view.scene ? view.pictures.beside === m.id : null}
                        newest={view.pictures.newest}
                        moving={placing}
                        onAsk={() => void takePicture(m)}
                        onBeside={() => void placePicture(m)}
                        onNewest={() => void pictureNewest(m)}
                        track="companion-picture"
                      />
                    )}
                    {m.role === "character" && planFor?.for === m.id && (
                      <ExtraPlanOffer kind={planFor.kind} name={first} price={allowance.price} onClose={() => setPlanFor(null)} />
                    )}
                    {m.role === "character" && !m.photo && (
                      // A voice note and Report under the newest reply; an earlier one keeps a voice note it has and opens
                      // the rest from its ⋯ (2026-11-22: a pill and a link under every reply, 28 pills on one thread).
                      <div className="companion-foot">
                        {newestSaid?.id !== m.id && (
                          <button
                            type="button"
                            className="linklike small muted companion-more"
                            onClick={() => {
                              if (footOpen(m)) {
                                setActionsFor(null);
                                if (reporting === m.id) setReporting(null);
                              } else setActionsFor(m.id);
                            }}
                            aria-expanded={footOpen(m)}
                            aria-label={t("More for {name}'s message", { name: first })}
                            title={t("More")}
                          >
                            ⋯
                          </button>
                        )}
                        {m.voice ? (
                          <button type="button" className="button-ghost small companion-voice-note" onClick={() => play(m.id, m.voice!)} aria-pressed={playing === m.id} data-track="companion-voice-play">
                            {playing === m.id ? `⏸ ${t("Playing")}` : `▶ ${t("Voice note")}`}
                          </button>
                        ) : !footOpen(m) ? null : extras ? (
                          !paused && !m.lang && !outOfReach("voice") && (
                            <button
                              type="button"
                              className="button-ghost small companion-voice-note"
                              onClick={() => void voice(m)}
                              disabled={voicing !== null}
                              title={voicePrice && voicePrice !== withPlan ? t("Voice notes: {price}. Taken only if it's made.", { price: voicePrice }) : t("Hear {name} say it", { name: first })}
                              data-track="companion-voice"
                            >
                              {voicing === m.id ? `🔊 ${t("Recording…")}` : voicePrice ? `🔊 ${t("Voice note")} · ${voicePrice}` : `🔊 ${t("Voice note")}`}
                            </button>
                          )
                        ) : (
                          // A guest: asked once, on the newest reply, to sign in for them.
                          newestSaid?.id === m.id && !m.lang && (
                            <Link className="button-ghost small companion-voice-note" href={accountHref} title={t("Voice notes come with a free account")} data-track="companion-voice-signin">
                              🔊 {t("Voice notes with a free account")}
                            </Link>
                          )
                        )}
                        {m.reported ? (
                          <span className="muted small">{t("Reported")}</span>
                        ) : !footOpen(m) ? null : reporting === m.id ? (
                          <span className="companion-report">
                            {COMPANION_REPORT_REASONS.map((r) => (
                              <button key={r} type="button" className="button-ghost small" onClick={() => void report(m, r)} disabled={busy}>
                                {t(COMPANION_REPORT_LABELS[r])}
                              </button>
                            ))}
                            <button type="button" className="button-ghost small" onClick={() => setReporting(null)}>
                              {t("Cancel")}
                            </button>
                          </span>
                        ) : (
                          <button type="button" className="linklike small muted" onClick={() => setReporting(m.id)} aria-label={t("Report {name}'s message", { name: first })}>
                            {t("Report")}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                {helpedAt.includes(m.id) && (
                  <HurtHelp name={first} busy={busy} onClose={() => setHurtClosed(true)} onDelete={messageDelete ? () => void post({ action: "delete_painful" }) : undefined} />
                )}
              </li>
            ),
          )}
          {pending && (
            <li className="chat-item">
              <div className="chat-row chat-row-b">
                <div className="chat-col">
                  {shown[shown.length - 1]?.role !== "user" && <span className="chat-name">{t("You")}</span>}
                  <p className="chat-bubble">{pending}</p>
                </div>
              </div>
            </li>
          )}
          {typing && (
            <li className="chat-item" aria-label={t("{name} is typing", { name: first })}>
              <div className="chat-row chat-row-a">
                <Avatar seed={c.id} name={c.name} hue={c.hue} house={c.house} portraitSrc={c.portrait} size={36} />
                <div className="chat-col">
                  {shown[shown.length - 1]?.role !== "character" && <span className="chat-name">{c.name}</span>}
                  <p className="chat-bubble chat-typing" aria-hidden>
                    <span />
                    <span />
                    <span />
                  </p>
                </div>
              </div>
            </li>
          )}
        </ol>
        {hurtRefused && (
          <div data-read-from>
            <CrisisNotice said={hurtRefused.said} resources={hurtRefused.resources} onClose={() => setHurtRefused(null)} />
          </div>
        )}
        {/* A level reached by the reply just above: said once, in one line, as in Step in (app/stage/Bond.tsx). Never
            under an answer to somebody who was hurt. */}
        {!typing && view.brought !== "back" && !newest?.painful && <BondReached bond={view.bond} name={first} attr="companion-bond" className="companion-bond-up" />}
        {/* Under the newest reply, as in After Dark's Step in: its row (‹ 2 of 3 › · Continue · ↻ Again…, app/stage/Again.tsx),
            the choices "↻ Again…" opens, then ideas for what to say (lib/companion-ideas.ts: up to three lines, each with
            its tone, on your side of the thread; a tap puts one in the box and nothing is sent until they send it). The
            slot is always here, so the thread can follow what arrives in it (the ResizeObserver above). */}
        <div className="companion-ideas-slot" ref={ideasSlot}>
          {underReply && (
            <p className="stage-under companion-under" data-companion-under>
              {view.draws && (
                // The newest reply's draws (lib/companion.ts swipeReply): flip to the one before or after. Free.
                <Draws showing={view.draws.showing} count={view.draws.count} name={first} busy={busy} onFlip={(to) => void post({ action: "swipe", to })} track="companion-swipe" />
              )}
              {view.scene && !outOfReplies && (
                <button type="button" className="button-ghost small" onClick={() => void keepGoing()} disabled={busy} data-track="companion-continue">
                  {t("Continue")}
                </button>
              )}
              {!outOfReplies && (
                <button
                  type="button"
                  className="button-ghost small"
                  onClick={() => setAgainOpen((open) => !open)}
                  disabled={busy}
                  aria-expanded={againOpen}
                  aria-controls="companion-again"
                  data-track="companion-again-open"
                  data-companion-again-open
                >
                  ↻ {t("Again…")}
                </button>
              )}
              {/* The story's dots again, where they're reading (app/stage/Story.tsx StoryHere, as in Step in). */}
              {view.scene && <StoryHere story={view.story ?? null} kit={STAGE} />}
            </p>
          )}
          {underReply && !outOfReplies && againOpen && (
            <AgainSheet
              id="companion-again"
              className="companion-again"
              name={first}
              choices={redrawChoicesFor({ talk: view.scene !== null && !last?.call })}
              busy={busy}
              error={againError}
              onAgain={redraw}
              onEdit={() => setAgainError(null)}
              words={againWords}
              onWords={setAgainWords}
              track="companion-redraw"
              data-companion-again
            />
          )}
          {textMe && (
            <TextMe
              line={textMe}
              threadId={view.id}
              name={first}
              guest={allowance.guest === true}
              busy={busy}
              typed={typedAddress}
              google={google}
              pushKey={pushKey}
              onAnswer={(answer) => void post({ action: "text_me", answer, time_zone: deviceTimeZone() })}
              onSend={wayBack}
            />
          )}
          {ideasWaiting && (
            <p className="companion-ideas-label companion-ideas-wait" aria-hidden="true" data-companion-ideas-wait>
              💡 {t("Ideas for what to say…")}
            </p>
          )}
          {ideasShown && (
            <div className="companion-ideas" role="group" aria-label={t("Ideas for what to say")} data-companion-ideas={ideasShown.for}>
              <p className="companion-ideas-label" aria-hidden="true">
                💡 {t("You could say")}
              </p>
              {ideasShown.items.map((idea) => (
                <button
                  key={idea.tone}
                  type="button"
                  className="companion-idea"
                  onClick={() => takeIdea(idea)}
                  disabled={busy}
                  data-idea={idea.tone}
                  data-track="companion-idea"
                  data-track-tone={idea.tone}
                >
                  <span className="companion-idea-tone">{t(IDEA_TONE_LABELS[idea.tone])}</span>
                  <span className="sr-only">: </span>
                  {idea.text}
                </button>
              ))}
              {ideasShown.more && (
                <button
                  type="button"
                  className="linklike small muted companion-ideas-again"
                  onClick={() => void loadIdeas(true)}
                  disabled={ideasBusy || busy}
                  data-track="companion-ideas-again"
                  data-companion-ideas-again
                >
                  {ideasBusy ? t("Thinking…") : `↻ ${t("Other ideas")}`}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {view.adults_only && (
        <div className="companion-pause" role="status">
          <p>{linkSafety(t(view.adults_only))}</p>
        </div>
      )}

      {crisis && !view.adults_only && (
        <CrisisPause
          className="companion-pause"
          resources={crisis}
          paused={t("The conversation is paused. {name} won't say anything more until you choose to carry on.", { name: first })}
          carryOn={{ label: t("Carry on talking"), onClick: () => void carryOn() }}
          leave={
            <Link className="button-ghost" href="/companion">
              {t("Leave for now")}
            </Link>
          }
          busy={busy}
        />
      )}

      {elsewhere && (
        <div className="companion-out" role="status" data-opened-elsewhere>
          <p>{elsewhere.message}</p>
          <p className="cta-row">
            {/* A full load: the account page signs this browser in, and the nav is drawn again for it. */}
            <a className="button" href={elsewhere.href}>
              {t("Get a link")}
            </a>
          </p>
        </div>
      )}

      {!paused && outOfReplies && allowance.guest && (
        // A guest's free replies are gone: where should the character text them (./GuestWall.tsx)?
        <GuestWall allowance={allowance} name={first} account={accountHref} google={google} typed={typedAddress} busy={busy} onSend={wayBack} />
      )}

      {!paused && outOfReplies && !allowance.guest && (
        <div className="companion-out" role="status">
          <p>
            <strong>{t("That's today's {n} free replies.", { n: allowance.per_day })}</strong>{" "}
            {t("They come back {when}. Your conversation is kept, and {name} will remember it.", { when: untilReset(allowance.resets_at, Date.now(), t), name: first })}
          </p>
          {/* Sold as a status, not a feature list (2026-12-09 competitor teardown: Replika sells "Romantic Partner"). */}
          {allowance.on_sale && <p className="companion-out-pitch">{t("Plan members are the ones {name} texts back all day.", { name: first })}</p>}
          {allowance.on_sale && (
            <p className="muted small">
              {t("The plan also brings {pictures} pictures of the moment and {voice} voice notes a month.", {
                pictures: COMPANION_EXTRAS.picture.included,
                voice: COMPANION_EXTRAS.voice.included,
              })}
            </p>
          )}
          {allowance.on_sale && (
            <p className="cta-row">
              <Link className="button" href={`/companion/plan?with=${encodeURIComponent(c.id)}`} data-track="companion-plan-upsell">
                {COMPANION_TRIAL_DAYS > 0
                  ? t("Keep texting {name}: {n}-day free trial", { name: first, n: COMPANION_TRIAL_DAYS })
                  : t("Keep texting {name}: {price}", { name: first, price: allowance.price })}
              </Link>
            </p>
          )}
        </div>
      )}

      {/* The story has played its last beat: an ending is offered (one last reply, then back to texting), never forced. */}
      {view.scene && sceneLine && !paused && !outOfReplies && !typing && (
        <StoryEnding story={view.story ?? null} sceneId={sceneLine} name={first} busy={busy} onClose={() => void closeStory()} kit={STAGE} keepKey={KEEP_GOING_KEY} />
      )}
      {/* Not while a scene is being picked (C14): Send under the picker sent a text mid-choice. */}
      {!paused && !outOfReplies && !(picking && !view.scene) && (
        <form className="companion-composer" onSubmit={send}>
          <div className="companion-actions">
            {/* Nothing has answered yet (the model was down, or the scene never opened): ask for it. The newest reply's own
                draws, Continue and ↻ Again… are under it (above), as in After Dark's Step in. */}
            {(waitingOnThem || sceneWaiting) && (
              <button type="button" className="button-ghost small" onClick={() => void post({ action: "regenerate" })} disabled={busy} data-track="companion-regenerate">
                {sceneWaiting ? t("Ask {name} to start", { name: first }) : t("Ask {name} again", { name: first })}
              </button>
            )}
            {lastUser && !editing && (
              <button type="button" className="button-ghost small" onClick={startEdit} disabled={busy}>
                ✎ {t("Edit your last message")}
              </button>
            )}
            {editing && (
              <button
                type="button"
                className="button-ghost small"
                onClick={() => {
                  setEditing(false);
                  setDraft("");
                }}
              >
                {t("Cancel the edit")}
              </button>
            )}
            {nextTime && !view.scene && (
              // Your own character with a date behind it: the box can be a note for next time instead of a message.
              <label className="check companion-next-time">
                <input type="checkbox" checked={forNextTime} onChange={(e) => (e.target.checked ? startNote() : setForNextTime(false))} disabled={busy} data-track="companion-next-time" />
                <span>📌 {t("For next time with {name}", { name: partnerFirst ?? "" })}</span>
              </label>
            )}
          </div>
          {nextTime?.note && !view.scene && (
            <p className="companion-standing-note small" role="status">
              📌 {t("Next time with {name}: “{note}”", { name: partnerFirst ?? "", note: nextTime.note })}{" "}
              <button type="button" className="linklike small" onClick={() => void clearNote()} disabled={busy}>
                {t("Remove")}
              </button>
            </p>
          )}
          <label className="sr-only" htmlFor="companion-line">
            {forNextTime ? t("A note for {name}'s next date with {partner}", { name: first, partner: partnerFirst ?? "" }) : t("Your message")}
          </label>
          <textarea
            id="companion-line"
            ref={box}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            aria-invalid={overBy > 0 || undefined}
            aria-describedby="companion-count"
            rows={2}
            placeholder={
              forNextTime
                ? t("What should {name} do differently with {partner}? Private; it goes into that date, not this chat.", { name: first, partner: partnerFirst ?? "" })
                : editing
                  ? t("Rewrite your last message…")
                  : view.scene
                    ? t("Say something to {name}…", { name: first })
                    : t("Message {name}…", { name: first })
            }
            disabled={busy}
          />
          <div className="companion-send">
            <span className="muted small">
              <span id="companion-count" className={overBy > 0 ? "companion-over" : undefined}>
                {draft.trim().length}/{lineMax}
                {overBy > 0 && ` · ${t("{n} over the limit: shorten it to send", { n: overBy })}`}
              </span>
              {forNextTime && ` · ${t("a nudge, not a message: it costs no reply")}`}
              {!forNextTime && allowance.guest && allowance.left !== null && (
                <>
                  {" · "}
                  {allowance.left === 1 ? t("1 free reply left") : t("{n} free replies left", { n: allowance.left })} ·{" "}
                  <Link href={accountHref}>{t("Free account: keep going")}</Link>
                </>
              )}
              {!forNextTime && !allowance.guest && !allowance.unlimited && allowance.left !== null && (
                <>
                  {" · "}
                  {allowance.left === 1 ? t("1 free reply left today") : t("{n} free replies left today", { n: allowance.left })}
                  {allowance.on_sale && (
                    <>
                      {" · "}
                      <Link href="/companion/plan">{t("No limit with the plan")}</Link>
                    </>
                  )}
                </>
              )}
              {/* A taste of Narrated (lib/narrated-taste.ts): the first few scene replies a day told as prose without the plan. */}
              {!forNextTime && view.scene && view.narrated_taste && (
                <span className="companion-taste">
                  {" · ✍️\u00a0"}
                  {view.narrated_taste.left === 0
                    ? t("Narrated again tomorrow")
                    : view.narrated_taste.left === 1
                      ? t("1 narrated reply left today")
                      : t("{n} narrated replies left today", { n: view.narrated_taste.left })}
                  {!allowance.guest && allowance.on_sale && (
                    <>
                      {" · "}
                      <Link href="/companion/plan" data-track="companion-taste-plan">
                        {t("Every scene narrated with the plan")}
                      </Link>
                    </>
                  )}
                </span>
              )}
            </span>
            <button type="submit" className="button" disabled={busy || !draft.trim() || overBy > 0} data-track={forNextTime ? "companion-next-time-send" : "companion-send"}>
              {forNextTime ? t("Leave the note") : editing ? t("Send again") : view.scene ? t("Say it") : t("Send")}
            </button>
          </div>
        </form>
      )}
      {note && (
        <p className="companion-note" role="status">
          {note}
          {noteLink?.under === note && (
            <>
              {" "}
              <Link href={noteLink.href}>{noteLink.label}</Link>
            </>
          )}
        </p>
      )}
      {noteCrisis && <CrisisNotice resources={noteCrisis} onClose={() => setNoteCrisis(null)} />}
      </div>
      {calling && (
        <CompanionCall
          character={c}
          left={allowance.unlimited ? null : allowance.left}
          voicePrice={extras && !outOfReach("voice") ? voicePrice : null}
          onSay={callSay}
          onVoice={voiceOf}
          onStart={callStart}
          onEnd={callEnd}
          live={liveCalls && extras ? { url: `/api/companion/${view.id}/live`, minutes: extras.minute ?? null, face: liveFace } : null}
          speakUrl={callVoice ? `/api/companion/${view.id}/speak` : null}
          onRefused={callRefusal}
          onKept={() => void refreshThread()}
          kit={faceKit}
        />
      )}
    </article>
  );
}

/**
 * 📷 or 🔊 pressed by someone the plan is the only way for (lib/companion-shared.ts onlyThePlanPays): what the plan
 * brings, with its price, under that reply (2026-12-08 checkout walk: the refusal sent them to the shop for "bought
 * dates", and the plan, which includes a month of both, was never named). The shop stays as the second way.
 */
function ExtraPlanOffer({ kind, name, price, onClose }: { kind: "picture" | "voice"; name: string; price: string; onClose: () => void }) {
  const t = useT();
  return (
    <div className="companion-plan-offer" role="status" data-companion-plan-offer={kind} data-track-area="companion-plan-offer">
      <p>
        <strong>
          {kind === "picture"
            ? t("Pictures of {name} come with the Companion Plan.", { name })
            : t("Voice notes from {name} come with the Companion Plan.", { name })}
        </strong>{" "}
        {COMPANION_TRIAL_DAYS > 0
          ? t("{pictures} pictures and {voice} voice notes a month, and no daily limit on replies. Starts with a {n}-day free trial, then {price}. Cancel any time.", {
              pictures: COMPANION_EXTRAS.picture.included,
              voice: COMPANION_EXTRAS.voice.included,
              n: COMPANION_TRIAL_DAYS,
              price,
            })
          : t("{pictures} pictures and {voice} voice notes a month, and no daily limit on replies. {price}, cancel any time.", {
              pictures: COMPANION_EXTRAS.picture.included,
              voice: COMPANION_EXTRAS.voice.included,
              price,
            })}
      </p>
      <p className="cta-row">
        <Link className="button small" href={`/companion/plan?from=${kind}`} data-track={`companion-${kind}-plan`}>
          {t("See the Companion Plan")}
        </Link>
        <Link className="button-ghost small" href="/shop" data-track={`companion-${kind}-shop`}>
          {t("Or buy a few with a date pack")}
        </Link>
        <button type="button" className="linklike small muted" onClick={onClose}>
          {t("Not now")}
        </button>
      </p>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import Link from "next/link";
import Avatar from "@/app/Avatar";
import { characterPortrait, sized } from "@/lib/portraits";
import { useSpeech } from "@/app/stage/useSpeech";
import { useVoiceRing } from "@/app/stage/useVoiceRing";
import { extraPrice, type CompanionCharacterRef, type CompanionExtraState, type CompanionMessageView } from "@/lib/companion-shared";
import { heardIn, heardSoFar, LIVE_CONNECT_MS, LIVE_START, liveStep, spokenClause, withoutStageDirections, type Heard, type LiveEvent, type LiveState } from "@/lib/companion-live-shared";
import { followVoice } from "@/lib/call-captions";
import { sseData } from "@/lib/sse";
import { kitComplete, type FaceKit } from "@/lib/face-kit-shared";
import { CLIP_HOLD_MS, CLIP_LATE_MS, LISTEN_MIN_SPEECH_MS, LISTEN_PAUSE_MS, REACTION_GAP_MS, type ReactionKind, voiceForLiveFace, type LiveFaceSession } from "@/lib/live-face-shared";
import { TRANSCRIPT_START, transcriptStep, type Transcript, type TranscriptEvent } from "@/lib/companion-call-transcript";
import { shortName } from "@/lib/names";
import { fillNodes } from "@/app/fillNodes";
import { useT } from "@/app/I18nProvider";
import { NotInStoreApp } from "@/app/StoreApp";
import { clientMsg, english, type T } from "@/lib/i18n/translate";
import CallNotice from "./CallNotice";
import CallTranscript from "./CallTranscript";
import LiveFace, { type LiveFaceHandle } from "./LiveFace";
import { listen as listenLive, liveSupported, Mic, newAudioContext, PcmPlayer, type Listening } from "./live-audio";
import { okJson } from "@/lib/ok-json";

export type CallVoice = "device" | "own";

/** One turn of the call, from the chat (it owns the thread): their reply, or why there isn't one. */
export type CallTurn =
  | { ok: true; reply: CompanionMessageView[] }
  | {
      ok: false;
      /** The call can't go on (the crisis resources, no replies left, a limit): it ends, and the chat says why. */
      end: boolean;
      /** Say it another way (the PG line): it listens again at once. Otherwise it waits for a tap. */
      again: boolean;
      message: string | null;
    };

export type CallStats = { seconds: number; turns: number; voice: CallVoice };

type Phase = "ready" | "connecting" | "listening" | "thinking" | "speaking" | "paused";

/** The most the face draws at on a call (the tile's height is capped in companion.css), for the portrait's size. */
const BIG_FACE = 768;

/** How the call goes: live (P6: Deepgram hears you as you talk, either of you can talk over the other) or taking turns (v1). */
export type CallMode = "live" | "classic";

/**
 * Live calls (P6), when they're on for this person: the route, where they stand on call minutes, and their moving face
 * (lib/live-face liveFaceOffer): "yours" on their calls, "plan" when it comes with the Companion Plan, else none.
 */
export type LiveOffer = { url: string; minutes: CompanionExtraState | null; face?: "yours" | "plan" | null };

/** Their call minutes, in words: free (an admin), what's left, or the price of the next ten. */
export function minutesWords(s: CompanionExtraState | null | undefined, t: T = english): string {
  if (!s || s.free) return t("free for you");
  if ((s.included_left ?? 0) > 0)
    return s.included_left === 1 ? t("1 minute left this month with the plan") : t("{n} minutes left this month with the plan", { n: s.included_left ?? 0 });
  if (s.credits > 0) return s.credits === 1 ? t("1 minute left") : t("{n} minutes left", { n: s.credits });
  return extraPrice("minute", s, t);
}

/** The browser's speech recognition, as much of it as a call uses (not in TypeScript's DOM types). */
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

function recognition(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Calls need the browser to hear you (Chrome, Edge, Safari) and to speak (all of them). */
export function callSupported(): boolean {
  return recognition() !== null && typeof window !== "undefined" && "speechSynthesis" in window;
}

/** A live call needs only a microphone, Web Audio and a socket (./live-audio.ts), so Firefox can call live too. */
export { liveSupported };

/** Remembered in this browser: which voice and way of calling they pick. "How calls work" starts folded every time
 * (mobile audit C1: open, it pushed Call and Not now off a phone), so whether it was read isn't kept. */
const VOICE_KEY = "bz_call_voice";
const MODE_KEY = "bz_call_mode";
/** The 💬 Transcript open or closed, remembered on this device (closed until it's opened once). */
const SCRIPT_KEY = "bz_call_transcript";
const SCRIPT_ID = "companion-call-transcript";
/** On a live call, a minute with nobody talking pauses it, so the quiet isn't paid for. */
const LIVE_QUIET_MS = 60_000;
/** How often a live call's started minutes are taken (the server counts from the start either way). */
const TICK_MS = 30_000;
/** Nothing said for this long, and the call ends on its own. */
const QUIET_END_MS = 5 * 60_000;
/** Silences in a row before it stops listening and waits for a tap. */
const SILENCES = 3;

function stored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function store(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Not remembered: it still works for this call.
  }
}

/** A moment of silence, played from the tap that starts a call so a phone lets the call play their voice later (Safari). */
const SILENCE = "data:audio/wav;base64,UklGRjQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YRAAAAAAAAAAAAAAAAAAAAAAAAAA";
/** Their voice that can't come back this call (off, down, busy): the device's voice says the rest. */
const AURA_GONE = new Set(["voice_off", "voice_down", "busy"]);

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

const MIC_BLOCKED = clientMsg(
  "Your browser didn't let the call use the microphone. Allow it for this site (on an iPhone, turn on Dictation in Settings → General → Keyboard), then tap to talk.",
);
/** A live call that didn't connect in LIVE_CONNECT_MS: most often the browser's microphone question, still unanswered. */
const CONNECT_TIMED_OUT = clientMsg("The call didn't connect. If your browser is asking to use the microphone, allow it, then try again.");
const RECOGNITION_ERRORS: Record<string, string> = {
  "not-allowed": MIC_BLOCKED,
  "service-not-allowed": MIC_BLOCKED,
  "audio-capture": clientMsg("No microphone was found. Plug one in or pick another, then tap to talk."),
  network: clientMsg("Hearing you needs a connection, and it dropped. Tap to talk when you're back online."),
  "language-not-supported": clientMsg("Your browser can't hear this language. Try another browser, or text instead."),
};

/**
 * A voice call with a companion (docs/companions.md, Calls): you talk, they talk back. The browser hears you (its own
 * speech recognition), what you said goes through the same route as a text (one reply each, the same checks, kept in
 * the thread marked 📞), and their answer is said aloud in the device's voice (free) or their own voice (voice notes).
 * One of you at a time: it doesn't listen while they talk, so it never hears them. Interrupt stops them and listens.
 * Ends when you end it, when a turn can't go on (the crisis resources, no replies left), or after five quiet minutes.
 * 💬 Transcript opens what's been said so far on this call (./CallTranscript.tsx), held only in the page.
 */
export default function CompanionCall({
  character,
  left,
  voicePrice,
  onSay,
  onVoice,
  onStart,
  onEnd,
  live = null,
  speakUrl = null,
  onRefused,
  onKept,
  kit = null,
}: {
  character: CompanionCharacterRef;
  /** Free replies left (null: no limit). */
  left: number | null;
  /** What their own voice costs this person ("" when the plan or bought ones cover it); null when it isn't offered (a guest). */
  voicePrice: string | null;
  onSay: (text: string) => Promise<CallTurn>;
  /** Their reply in their own voice (a voice note): where it plays from, or why it can't. `buy`: the price was shown. */
  onVoice: (m: CompanionMessageView, buy: boolean) => Promise<{ url: string } | { message: string }>;
  onStart: (voice: CallVoice) => void;
  onEnd: (stats: CallStats, message: string | null) => void;
  /** Live calls (P6), when they're on for this person; null: a call takes turns (v1), exactly as before. */
  live?: LiveOffer | null;
  /**
   * Taking turns: where a reply is said in the character's own Aura voice (lib/companion-call-voice.ts), in place of the
   * device's; null, or when it fails, the device's voice.
   */
  speakUrl?: string | null;
  /** A live turn that was refused (the chat takes the crisis resources from it): what the call does next. */
  onRefused?: (status: number, data: Record<string, unknown> | null) => Extract<CallTurn, { ok: false }>;
  /** A live turn was kept: the chat shows it. */
  onKept?: () => void;
  /** Their face kit (lib/face-kit.ts), when they have one: the still portrait comes to life on the call (./LiveFace.tsx). */
  kit?: FaceKit | null;
}) {
  const t = useT();
  const first = shortName(character.name);
  const who = { id: character.id, pronouns: character.pronouns ?? null, sounds: character.sounds ?? null };
  const speech = useSpeech();
  const [phase, setPhase] = useState<Phase>("ready");
  const [voice, setVoice] = useState<CallVoice>("device");
  const [heard, setHeard] = useState("");
  const [you, setYou] = useState<string | null>(null);
  // Their answer: all of it so far (what a screen reader hears), and as much as their voice has said (on screen).
  const [line, setLine] = useState("");
  const [them, setThem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const canLive = live !== null && liveSupported();
  // Live first where it's on, unless they picked taking turns last time. Read as it opens (the call screen only ever
  // renders in the browser, after a tap), so the first thing on screen is already the right choice.
  const [mode, setMode] = useState<CallMode>(() => (canLive && stored(MODE_KEY) !== "classic" ? "live" : "classic"));
  const [minutes, setMinutes] = useState<CompanionExtraState | null>(live?.minutes ?? null);
  // Paused because the call minutes ran out: the button to go on shows the price.
  const [buyOffer, setBuyOffer] = useState(false);
  // Paused because a live call didn't connect in time: the button to go on says Try again.
  const [retryOffer, setRetryOffer] = useState(false);
  // What's been said on this call (lib/companion-call-transcript.ts), and whether the 💬 Transcript is open.
  const [script, setScript] = useState<Transcript>(TRANSCRIPT_START);
  const [showScript, setShowScript] = useState(false);
  // Their face for the call, and what's come of it since the page loaded (a kit being drawn arrives part by part).
  const [faceKit, setFaceKit] = useState<FaceKit | null>(kit);
  // A live face (lib/live-face): the renderer's session the call started with, and the face itself once it streams.
  const [faceSession, setFaceSession] = useState<LiveFaceSession | null>(null);
  const face = useRef<LiveFaceHandle>(null);
  const faceWas = useRef<string | null>(null);

  // What the callbacks below read (they outlive renders): the phase now, how the call is going, the latest props.
  const phaseNow = useRef<Phase>("ready");
  const ended = useRef(false);
  const startedAt = useRef(0);
  const lastAt = useRef(0);
  const turns = useRef(0);
  const silences = useRef(0);
  const voiceNow = useRef<CallVoice>("device");
  const paid = useRef(false);
  const rec = useRef<Recognition | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const props = useRef({ onSay, onVoice, onStart, onEnd, speech, onRefused, onKept, live, speakUrl });
  props.current = { onSay, onVoice, onStart, onEnd, speech, onRefused, onKept, live, speakUrl };
  // Taking turns in their Aura voice: the <audio> unlocked by the tap that started the call, and whether it's gone for this call.
  const spare = useRef<HTMLAudioElement | null>(null);
  const auraGone = useRef(false);
  // A live call's parts (P6): which way the call goes now, the server's call, the microphone, Deepgram's socket, their
  // voice, the turn-taking state, and the turn in flight (a barge-in drops it).
  const modeNow = useRef<CallMode>("classic");
  const callId = useRef<string | null>(null);
  const segmentAt = useRef(0);
  const ctx = useRef<AudioContext | null>(null);
  const mic = useRef<Mic | null>(null);
  const socket = useRef<Listening | null>(null);
  const player = useRef<PcmPlayer | null>(null);
  const liveState = useRef<LiveState>(LIVE_START);
  const turnSeq = useRef(0);
  const turnAbort = useRef<AbortController | null>(null);
  const heardAt = useRef(0);
  const lastTick = useRef(0);
  const firstAudio = useRef<number[]>([]);
  const bargeIns = useRef(0);
  const voiceOff = useRef(false);
  const minutesNow = useRef<CompanionExtraState | null>(live?.minutes ?? null);
  // Each try at connecting a live call (a later one makes an earlier one stale), its deadline, and the face warmed once.
  const attempt = useRef(0);
  const connectTimer = useRef(0);
  const warmed = useRef(false);
  const mainButton = useRef<HTMLButtonElement>(null);
  const endButton = useRef<HTMLButtonElement>(null);

  // On arrival only.
  const restore = useEffectEvent(() => {
    const v = stored(VOICE_KEY);
    if (v === "own" && voicePrice !== null) setVoice("own");
    setShowScript(stored(SCRIPT_KEY) === "1");
    mainButton.current?.focus();
  });
  useEffect(() => restore(), []);

  // The call sheet is open, on a live call with their moving face: its worker starts booting now (the route's "warm"),
  // so the call's first clause finds it hot. Never for a look at the thread: it rents a GPU. Watched on the offer too
  // (the thread's extras can come after the switch to a live call); `warmed` keeps it to once.
  useEffect(() => {
    if (warmed.current || !canLive || mode !== "live" || live?.face !== "yours") return;
    warmed.current = true;
    void livePost({ action: "warm" });
  }, [mode, canLive, live?.face]);

  function go(p: Phase) {
    phaseNow.current = p;
    setPhase(p);
  }

  /** A step of the transcript: only ever kept in the page for this call. */
  function log(e: TranscriptEvent) {
    setScript((s) => transcriptStep(s, e));
  }

  /** What's heard of your turn so far: on the call screen, and muted at the end of the transcript. */
  function hear(text: string) {
    setHeard(text);
    log({ kind: "heard", text });
  }

  function toggleScript() {
    const open = !showScript;
    setShowScript(open);
    store(SCRIPT_KEY, open ? "1" : "0");
  }

  function stopListening() {
    const r = rec.current;
    rec.current = null;
    if (r) {
      r.onend = null;
      r.onresult = null;
      r.onerror = null;
      try {
        r.abort();
      } catch {
        // Already stopped.
      }
    }
  }

  function stopTalking() {
    stopReply();
    props.current.speech.stop();
    const a = audio.current;
    audio.current = null;
    if (a) {
      a.pause();
      a.dispatchEvent(new Event("ended"));
    }
  }

  function end(message: string | null = null) {
    if (ended.current) return;
    ended.current = true;
    log({ kind: "cut" });
    stopListening();
    stopTalking();
    closeLive();
    void ctx.current?.close().catch(() => {});
    const secs = startedAt.current ? Math.round((Date.now() - startedAt.current) / 1000) : 0;
    props.current.onEnd({ seconds: secs, turns: turns.current, voice: voiceNow.current }, message);
  }

  /**
   * Stops listening (or talking) and waits for a tap, saying why when there's a reason. A live call hangs up its line
   * too (nothing's heard or paid for while paused); `buy`: it paused because the call minutes ran out; `retry`: it
   * didn't connect in time.
   */
  function pause(why: string | null, buy = false, retry = false) {
    go("paused");
    // Their reply stops here, so whatever of it was still to come is cut off.
    log({ kind: "cut" });
    stopListening();
    stopTalking();
    closeLive();
    hear("");
    setNote(why);
    setBuyOffer(buy);
    setRetryOffer(retry);
  }

  function listen() {
    if (ended.current) return;
    // Their answer came while the tab was in the background: wait for them to come back rather than listen to the room.
    if (document.visibilityState === "hidden") return pause(t("Paused while you were away."));
    const Ctor = recognition();
    if (!Ctor) return end(t("This browser can't hear you, so calls don't work here. Try Chrome, Edge or Safari."));
    stopListening();
    go("listening");
    const r = new Ctor();
    r.lang = navigator.language || "en-US";
    r.continuous = false;
    r.interimResults = true;
    r.maxAlternatives = 1;
    let said = "";
    let sofar = "";
    let error: string | null = null;
    r.onresult = (e) => {
      ({ said, sofar } = heardIn(e.results));
      hear(sofar);
    };
    r.onerror = (e) => {
      error = e.error;
    };
    r.onend = () => {
      if (rec.current !== r) return;
      rec.current = null;
      if (ended.current || phaseNow.current !== "listening") return;
      // What they said: the settled words, or what was heard when the session ended with none settled (heardIn).
      const text = said || sofar;
      if (text) {
        silences.current = 0;
        void turn(text);
        return;
      }
      if (error && RECOGNITION_ERRORS[error]) return pause(t(RECOGNITION_ERRORS[error]));
      // Nothing heard: listen again a few times, then wait for a tap (a phone left on the table stops listening).
      if (++silences.current >= SILENCES) return pause(null);
      listen();
    };
    rec.current = r;
    try {
      r.start();
    } catch {
      pause(t("The microphone didn't start. Tap to talk to try again."));
    }
  }

  /** What you said goes in, their reply comes back and is said aloud, then it listens again. */
  async function turn(text: string) {
    go("thinking");
    setYou(text);
    log({ kind: "you", text });
    setHeard("");
    setNote(null);
    turns.current += 1;
    lastAt.current = Date.now();
    const r = await props.current.onSay(text);
    if (ended.current) return;
    if (!r.ok) {
      if (r.end) return end(r.message);
      if (r.again) {
        setNote(r.message);
        listen();
        return;
      }
      return pause(r.message);
    }
    const words = r.reply.map((m) => m.text).join(" ");
    // Their own voice is made first (a voice note), so they're still thinking until it's ready.
    let url: string | null = null;
    if (voiceNow.current === "own" && r.reply[0]) {
      const v = await props.current.onVoice(r.reply[0], paid.current);
      if (ended.current) return;
      if ("url" in v) url = v.url;
      else {
        voiceNow.current = "device";
        setVoice("device");
        setNote(t("{first}'s own voice stopped ({replace}), so it's your device's voice for now.", { first, replace: v.message.replace(/\.$/, "") }));
      }
    }
    // Otherwise their call voice (Aura), made on the server from the reply that was kept; the device's when it can't be.
    let made: string | null = null;
    if (!url && voiceNow.current === "device" && r.reply.length) {
      made = await aura(r.reply.map((m) => m.id));
      if (ended.current) {
        if (made) URL.revokeObjectURL(made);
        return;
      }
    }
    // The caption is what their voice says (no stage directions, as live calls show it), word by word as it's said: a
    // voice note says the first message, their call voice all of them.
    const spoken = r.reply.map((m, i) => spokenClause(m.text, character.name, i === 0)).filter(Boolean).join(" ") || words;
    const paced = url && r.reply[0] ? spokenClause(r.reply[0].text, character.name) || spoken : spoken;
    setLine(spoken);
    setThem(url || made ? "" : spoken);
    log({ kind: "reply", text: words });
    go("speaking");
    const played = url || made ? await play((url ?? made)!, paced) : false;
    setThem(spoken);
    if (made) URL.revokeObjectURL(made);
    // Not played (a phone that wouldn't, a file that broke): the device says it, unless they stopped it meanwhile.
    if (!played && !ended.current && phaseNow.current === "speaking") await props.current.speech.speakAll(withoutStageDirections(words), who);
    // Said to the end (stopped by Interrupt, a pause or the end, it was already marked cut off).
    log({ kind: "done" });
    lastAt.current = Date.now();
    // Stopped by Interrupt: listen now. Paused or ended meanwhile: stay that way.
    if (ended.current || phaseNow.current !== "speaking") return;
    listen();
  }

  /** Plays a voice to its end (or until it's stopped), `caption` coming up as it's said: true, or false when it couldn't play at all. */
  function play(url: string, caption: string): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      const a = spare.current ?? new Audio();
      a.src = url;
      audio.current = a;
      const stopCaption = followVoice(a, caption, setThem);
      let done = false;
      const finish = (ok: boolean) => {
        if (done) return;
        done = true;
        stopCaption();
        a.removeEventListener("ended", onEnded);
        a.removeEventListener("error", failed);
        if (audio.current === a) audio.current = null;
        resolve(ok);
      };
      const onEnded = () => finish(true);
      const failed = () => finish(false);
      a.addEventListener("ended", onEnded);
      a.addEventListener("error", failed);
      a.play().catch(failed);
    });
  }

  /** The reply (its messages) in their Aura voice, as a file to play; null when it can't be (the device's voice then). */
  async function aura(ids: string[]): Promise<string | null> {
    const url = props.current.speakUrl;
    if (!url || auraGone.current) return null;
    try {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message_ids: ids }) });
      if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("audio/")) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        if (data?.error && AURA_GONE.has(data.error)) auraGone.current = true;
        return null;
      }
      return URL.createObjectURL(await res.blob());
    } catch {
      return null;
    }
  }

  function start() {
    // From the tap, so the browser lets it play their voice (Safari) and speak if it must fall back; and one player for
    // both ways of calling, so their face (LiveFace) can read how loud their voice is.
    ctx.current ??= newAudioContext();
    if (ctx.current) player.current ??= new PcmPlayer(ctx.current);
    // From the tap, so a phone lets the call play a voice later (taking turns: their own, or their call voice).
    unlockAudio();
    if (canLive) store(MODE_KEY, mode);
    if (canLive && mode === "live") {
      modeNow.current = "live";
      props.current.speech.unlock();
      startedAt.current = Date.now();
      lastAt.current = Date.now();
      // `buy` only when the button showed the price.
      void liveBegin(extraPrice("minute", minutesNow.current) !== "");
      return;
    }
    classicStart();
  }

  /** Taking turns (v1): the browser hears a phrase, it goes in as a message, their answer is said. */
  function classicStart() {
    modeNow.current = "classic";
    store(VOICE_KEY, voice);
    voiceNow.current = voice;
    paid.current = voice === "own" && voicePrice !== "";
    // A tap: browsers that speak only after one (Safari) can speak for the rest of the call, and play their voice.
    props.current.speech.unlock();
    startedAt.current = Date.now();
    lastAt.current = Date.now();
    props.current.onStart(voice);
    listen();
  }

  /** From a tap: one <audio> plays a moment of silence, so the phone lets it play their voice for the rest of the call. */
  function unlockAudio() {
    if (spare.current || typeof Audio === "undefined") return;
    try {
      const a = new Audio(SILENCE);
      spare.current = a;
      // Through the call's analyser, so the face moves with a voice played from a file too.
      player.current?.attach(a);
      void a.play().catch(() => {});
      // And the face's own element, so a live face's clips may play with sound later (phones).
      face.current?.unlock(SILENCE);
    } catch {
      // No audio element: the device's voice.
    }
  }

  function resume() {
    silences.current = 0;
    lastAt.current = Date.now();
    setNote(null);
    if (modeNow.current === "live") {
      const priced = extraPrice("minute", minutesNow.current) !== "";
      setBuyOffer(false);
      setRetryOffer(false);
      void liveBegin(priced);
      return;
    }
    listen();
  }

  function interrupt() {
    log({ kind: "cut" });
    if (modeNow.current === "live") {
      const { state, effects } = liveStep(liveState.current, { kind: "interrupt" });
      liveState.current = state;
      if (effects.length) bargeIns.current += 1;
      stopReply();
      props.current.speech.stop();
      lastAt.current = Date.now();
      heardAt.current = Date.now();
      go("listening");
      return;
    }
    // turn() sees it's still "speaking" when the voice stops, and listens.
    stopTalking();
  }

  /* ------------------------------------------------ live (P6) ------------------------------------------------ */

  type LivePost = { status: number; data: (Record<string, unknown> & { message?: string; extras?: Record<string, CompanionExtraState> | null }) | null };

  async function livePost(body: Record<string, unknown>, keepalive = false): Promise<LivePost> {
    const url = props.current.live?.url;
    if (!url) return { status: 0, data: null };
    try {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive });
      const data = (await res.json().catch(() => null)) as LivePost["data"];
      const m = data?.extras?.minute;
      if (m) {
        minutesNow.current = m;
        setMinutes(m);
      }
      return { status: res.status, data };
    } catch {
      return { status: 0, data: null };
    }
  }

  /**
   * Starts (or, after a pause, starts again) the live line: the microphone first, so nothing is taken while the browser
   * asks for it, then the call (a minute taken, a token) and the socket. Not connected in LIVE_CONNECT_MS (the question
   * about the microphone unanswered, a line that won't open), it pauses, says why and offers to try again.
   */
  async function liveBegin(buy: boolean) {
    const mine = ++attempt.current;
    // Ended, paused, timed out or tried again since: this try lets go.
    const stale = () => ended.current || attempt.current !== mine || phaseNow.current !== "connecting";
    go("connecting");
    hear("");
    window.clearTimeout(connectTimer.current);
    connectTimer.current = window.setTimeout(() => {
      if (!stale()) pause(t(CONNECT_TIMED_OUT), false, true);
    }, LIVE_CONNECT_MS);
    const audio = ctx.current;
    if (!audio) return classicInstead(t("This browser can't play a live call."));
    player.current ??= new PcmPlayer(audio);
    try {
      mic.current?.stop();
      mic.current = new Mic();
      await mic.current.start(audio, (pcm) => socket.current?.send(pcm));
    } catch {
      if (stale()) return;
      return pause(t(MIC_BLOCKED));
    }
    if (stale()) return;
    const r = await livePost({ action: "start", buy, lang: navigator.language });
    const call = r.data?.call as { id?: string } | undefined;
    if (stale()) {
      // Ended, paused or timed out while it connected: hang up the call that just started (a quick one gives its minute back).
      if (call?.id) void livePost({ action: "end", call_id: call.id, seconds: 0 }, true);
      return;
    }
    const stt = r.data?.stt as { url?: string; token?: string } | undefined;
    if (r.status === 200 && call?.id && stt?.url && stt.token) {
      callId.current = call.id;
      segmentAt.current = Date.now();
      lastTick.current = Date.now();
      // Their live face, when the server offered one: it opens beside the line and takes the voice once it streams.
      const offered = r.data?.face as LiveFaceSession | null | undefined;
      setFaceSession(offered ?? null);
      return liveOpen(stt.url, stt.token, stale);
    }
    const message = typeof r.data?.message === "string" ? r.data.message : null;
    if (r.status === 402) return pause(message, true);
    if (r.status === 401 || r.status === 409 || r.status === 429) return end(message);
    // Off, down or unreachable: the free way, if this browser can hear.
    return classicInstead(t("Live calls aren't working right now."));
  }

  /** The socket to Deepgram, once the microphone is on and the call has started. */
  async function liveOpen(url: string, token: string, stale: () => boolean) {
    let line: Listening;
    try {
      line = await listenLive(url, token, { heard: onHeard, closed: () => void reconnect() });
    } catch {
      if (stale()) return;
      closeLive();
      return classicInstead(t("The live line didn't connect."));
    }
    // Let go of meanwhile (pause and End call already hung up the rest): only this socket is left to close.
    if (stale()) return line.close();
    socket.current = line;
    window.clearTimeout(connectTimer.current);
    liveState.current = LIVE_START;
    heardAt.current = Date.now();
    go("listening");
  }

  /** The socket dropped mid-call: a fresh token and it opens again, or it pauses. */
  async function reconnect() {
    socket.current = null;
    if (ended.current || !callId.current || phaseNow.current === "paused") return;
    const r = await livePost({ action: "token", call_id: callId.current, lang: navigator.language });
    const stt = r.data?.stt as { url?: string; token?: string } | undefined;
    if (ended.current || (phaseNow.current as Phase) === "paused") return;
    if (r.status === 402) return pause(typeof r.data?.message === "string" ? r.data.message : null, true);
    if (r.status !== 200 || !stt?.url || !stt.token) return pause(t("The connection dropped. Tap to talk to try again."));
    if (!face.current?.live()) setFaceSession((r.data?.face as LiveFaceSession | null | undefined) ?? null);
    try {
      socket.current = await listenLive(stt.url, stt.token, { heard: onHeard, closed: () => void reconnect() });
    } catch {
      pause(t("The connection dropped. Tap to talk to try again."));
    }
  }

  /** Hangs up the live line: the socket, the microphone, the reply in flight, and the server's call (its minutes settle). */
  function closeLive() {
    window.clearTimeout(connectTimer.current);
    socket.current?.close();
    socket.current = null;
    mic.current?.stop();
    mic.current = null;
    stopReply();
    const id = callId.current;
    callId.current = null;
    if (!id) return;
    const sorted = [...firstAudio.current].sort((a, b) => a - b);
    const faceSeconds = face.current?.seconds() ?? 0;
    face.current?.stop();
    setFaceSession(null);
    void livePost(
      {
        action: "end",
        call_id: id,
        seconds: Math.round((Date.now() - segmentAt.current) / 1000),
        first_audio_ms: sorted.length ? Math.round(sorted[Math.floor(sorted.length / 2)]) : undefined,
        barge_ins: bargeIns.current,
        voice_off: voiceOff.current || undefined,
        face: faceSeconds > 0 && faceWas.current ? faceWas.current : undefined,
        face_seconds: faceSeconds > 0 ? faceSeconds : undefined,
      },
      true,
    );
  }

  /** Their voice stops and the reply in flight is dropped (a barge-in, Interrupt, a pause). */
  function stopReply() {
    turnSeq.current += 1;
    turnAbort.current?.abort();
    turnAbort.current = null;
    player.current?.stop();
    face.current?.clear();
  }

  /** The free way instead, saying `why` (a whole sentence) and then that it is. */
  function classicInstead(why: string) {
    closeLive();
    if (!callSupported()) return end(`${why} ${t("This browser can't take turns either. Try Chrome, Edge or Safari, or text instead.")}`);
    modeNow.current = "classic";
    setMode("classic");
    setNote(`${why} ${t("You two take turns on this call instead.")}`);
    voiceNow.current = "device";
    setVoice("device");
    props.current.onStart("device");
    listen();
  }

  // A reaction between replies (LiveFace.react: Ditto's nod, tilt or brow raise), not every time and not too often, so
  // it reads as listening rather than a tic: a brow raise as they start talking, a nod at a pause once they've been
  // talking a while, a nod as what they said goes in, a tilt as the reply is thought about (the listening rules
  // AVTR-1's paper measured: the listener's motion follows the speaker's speech within a few seconds).
  const lastReaction = useRef(0);
  function maybeReact(kind: ReactionKind, odds: number) {
    if (Date.now() - lastReaction.current < REACTION_GAP_MS || Math.random() >= odds) return;
    lastReaction.current = Date.now();
    face.current?.react(kind);
  }
  // While they talk: when their words started, when the last ones landed, and a timer that fires at a pause.
  const speechFrom = useRef(0);
  const pauseTimer = useRef(0);
  function heardWords() {
    const now = Date.now();
    if (!speechFrom.current) {
      speechFrom.current = now;
      maybeReact("brow", 0.35);
    }
    window.clearTimeout(pauseTimer.current);
    pauseTimer.current = window.setTimeout(() => {
      if (phaseNow.current === "listening" && speechFrom.current && Date.now() - speechFrom.current >= LISTEN_MIN_SPEECH_MS) maybeReact("nod", 0.5);
    }, LISTEN_PAUSE_MS);
  }
  function speechOver() {
    window.clearTimeout(pauseTimer.current);
    speechFrom.current = 0;
  }

  /** What Deepgram heard: the turn-taking (lib/companion-live-shared.ts liveStep) decides what it means. */
  function onHeard(e: Heard) {
    if (ended.current || modeNow.current !== "live") return;
    const p = phaseNow.current;
    if (p !== "listening" && p !== "thinking" && p !== "speaking") return;
    if (e.kind === "words" && e.text.trim()) {
      heardAt.current = Date.now();
      if (p === "listening") heardWords();
    }
    const { state, effects } = liveStep(liveState.current, e);
    liveState.current = state;
    for (const fx of effects) {
      if (fx.kind === "barge_in") {
        log({ kind: "cut" });
        bargeIns.current += 1;
        stopReply();
        props.current.speech.stop();
        go("listening");
      } else {
        speechOver();
        maybeReact("nod", 0.7);
        void liveTurn(fx.text);
      }
    }
    // After a barge-in's cut, so what they've started saying follows the reply it cut off.
    if (state.phase === "listening") hear(heardSoFar(state));
  }

  /** What they said goes in; the reply streams back, shown and said piece by piece as it comes; then the floor is theirs. */
  async function liveTurn(text: string) {
    const url = props.current.live?.url;
    const id = callId.current;
    if (!url || !id) return;
    stopReply();
    const mine = turnSeq.current;
    const abort = new AbortController();
    turnAbort.current = abort;
    go("thinking");
    maybeReact("tilt", 0.5);
    setYou(text);
    log({ kind: "you", text });
    setHeard("");
    setThem(null);
    setNote(null);
    turns.current += 1;
    lastAt.current = Date.now();
    const sentAt = performance.now();
    const current = () => mine === turnSeq.current && !ended.current;
    let res: Response;
    try {
      // `frags`: this browser can play streamed clauses (LiveFace.frags), so Ditto's clips may come as fragments while they render.
      res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "turn", call_id: id, text, frags: face.current?.frags() === true }), signal: abort.signal });
    } catch {
      if (current()) pause(t("The connection dropped. Tap to talk to try again."));
      return;
    }
    if (!current()) return;
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("event-stream") || !res.body) {
      const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (!current()) return;
      return refused(res.status, data);
    }
    let said = "";
    const texts: string[] = [];
    const voiced = new Set<number>();
    // The caption keeps time with their voice: a piece's words come up as its voice starts, not as its text arrives.
    let shown = -1;
    const show = (i: number) => {
      if (i <= shown || !current()) return;
      shown = i;
      setThem(texts.slice(0, i + 1).filter(Boolean).join(" "));
    };
    const started = new Set<number>();
    /** Piece `i`'s voice starts in `seconds`: its words come up then (its first sound only). */
    const showIn = (i: number, seconds: number) => {
      if (started.has(i)) return;
      started.add(i);
      if (seconds > 0.05) window.setTimeout(() => show(i), seconds * 1000);
      else show(i);
    };
    let device: Promise<void> = Promise.resolve();
    let failed: { status: number; data: Record<string, unknown> } | null = null;
    const begin = () => {
      if (phaseNow.current === "speaking") return;
      firstAudio.current.push(performance.now() - sentAt);
      liveState.current = liveStep(liveState.current, { kind: "reply_started" }).state;
      go("speaking");
    };
    const sayOnDevice = (i: number, t: string) => {
      begin();
      device = device.then(() => {
        if (!current()) return;
        show(i);
        return props.current.speech.speakAll(t, who);
      });
    };
    // A live face that comes as clips (lib/live-face: MuseTalk, Ditto): one mouth per reply, never both. Each piece's voice
    // is held for its clip, and the first piece decides. Its clip in time (CLIP_HOLD_MS after its voice ended) makes
    // this a clip reply: every piece waits for its own clip (CLIP_LATE_MS at most) and plays through the face, in
    // order. Late or failed, and it's a plain reply: every piece plays the plain way (the kit's mouth moving to it) as
    // it comes, and the reply's clips are dropped when they arrive.
    let mode: "undecided" | "clips" | "plain" = face.current?.clips() && !voiceOff.current ? "undecided" : "plain";
    const held = new Map<number, { pcm: string; rate: number }[]>();
    const holds = new Map<number, number>();
    const clipped = new Set<number>();
    const fallen = new Set<number>();
    const early = new Map<number, { mp4: string; end: number | null }>(); // clips in before the first piece's
    face.current?.turn();
    const playPlain = (i: number) => {
      window.clearTimeout(holds.get(i));
      holds.delete(i);
      const pieces = held.get(i);
      held.delete(i);
      if (!pieces || clipped.has(i) || fallen.has(i) || !current()) return;
      fallen.add(i);
      if (!player.current) return;
      begin();
      const play = () => {
        if (!current() || !player.current) return Promise.resolve();
        for (const p of pieces) showIn(i, player.current.push(p.pcm, p.rate));
        return player.current.idle();
      };
      // Under a clip session every plain piece goes through the face, in order, so the kit's mouth moves to it and the
      // loop steps aside (LiveFace.plain); with no clip session it plays now.
      if (face.current?.clips()) face.current.plain(i, play);
      else void play();
    };
    const goPlain = () => {
      if (mode === "plain") return;
      mode = "plain";
      early.clear();
      for (const i of Array.from(held.keys()).sort((a, b) => a - b)) playPlain(i);
    };
    const arm = (i: number, again = false) => {
      if (again) window.clearTimeout(holds.get(i));
      else if (holds.has(i)) return;
      const wait = mode === "clips" ? CLIP_LATE_MS : CLIP_HOLD_MS;
      holds.set(
        i,
        window.setTimeout(() => {
          holds.delete(i);
          if (mode === "undecided") goPlain();
          else playPlain(i);
        }, wait),
      );
    };
    const showClip = (i: number, mp4: string, end: number | null) => {
      clipped.add(i);
      window.clearTimeout(holds.get(i));
      holds.delete(i);
      held.delete(i);
      begin();
      showIn(i, 0);
      face.current?.clip(i, Uint8Array.from(atob(mp4), (c) => c.charCodeAt(0)), end);
    };
    // Streamed pieces (video_start / video_frag / video_end): a piece's start counts as its clip arriving; what came
    // for later pieces before the first piece's start waits and replays once the reply is a clip reply.
    const earlyFrags: LiveEvent[] = [];
    const takeFrag = (ev: LiveEvent) => {
      if (ev.type === "video_start") {
        clipped.add(ev.i);
        window.clearTimeout(holds.get(ev.i));
        holds.delete(ev.i);
        held.delete(ev.i);
        begin();
        showIn(ev.i, 0);
        face.current?.fragStart(ev.i);
      } else if (ev.type === "video_frag") {
        face.current?.frag(ev.i, ev.seq, Uint8Array.from(atob(ev.b64), (c) => c.charCodeAt(0)));
      } else if (ev.type === "video_end") {
        face.current?.fragEnd(ev.i);
      }
    };
    try {
      for await (const raw of sseData(res.body)) {
        if (!current()) break;
        let ev: LiveEvent;
        try {
          ev = JSON.parse(raw) as LiveEvent;
        } catch {
          continue;
        }
        if (ev.type === "say") {
          texts[ev.i] = ev.text;
          if (face.current?.clips()) face.current.expect(ev.i);
          said = `${said} ${ev.text}`.trim();
          setLine(said);
          log({ kind: "piece", text: ev.text });
          liveState.current = liveStep(liveState.current, { kind: "reply_text", text: ev.text }).state;
          if (voiceOff.current) sayOnDevice(ev.i, ev.text);
        } else if (ev.type === "audio") {
          if (voiceOff.current) {
            // Nothing: the device says the words.
          } else if (face.current?.clips()) {
            // Held for the piece's clip, which says it with the voice in it (or, in a plain reply, for its turn as a
            // whole piece through the face).
            const pieces = held.get(ev.i) ?? [];
            pieces.push({ pcm: ev.pcm, rate: ev.rate });
            held.set(ev.i, pieces);
          } else if (face.current?.live()) {
            // The live face says it, lips and all; its own audio plays the voice.
            begin();
            showIn(ev.i, 0);
            face.current.sendAudio(voiceForLiveFace(ev.pcm, ev.rate));
          } else if (player.current) {
            begin();
            showIn(ev.i, player.current.push(ev.pcm, ev.rate));
          }
        } else if (ev.type === "audio_end") {
          voiced.add(ev.i);
          if (held.has(ev.i)) {
            if (mode === "plain") playPlain(ev.i);
            else arm(ev.i);
          }
        } else if (ev.type === "video") {
          const end = ev.end_frame ?? null;
          if (mode === "plain" || fallen.has(ev.i) || voiceOff.current || !face.current?.clips()) {
            // Dropped: this reply plays plain (or this piece already did).
          } else if (mode === "clips") {
            showClip(ev.i, ev.mp4, end);
          } else if (ev.i === 0) {
            mode = "clips";
            showClip(0, ev.mp4, end);
            for (const [i, c] of Array.from(early.entries()).sort((a, b) => a[0] - b[0])) showClip(i, c.mp4, c.end);
            early.clear();
            for (const i of Array.from(holds.keys())) arm(i, true);
          } else {
            early.set(ev.i, { mp4: ev.mp4, end });
          }
        } else if (ev.type === "video_start" || ev.type === "video_frag" || ev.type === "video_end") {
          if (mode === "plain" || fallen.has(ev.i) || voiceOff.current || !face.current?.clips()) {
            // Dropped: this reply plays plain (or this piece already did).
          } else if (mode === "clips") {
            takeFrag(ev);
          } else if (ev.type === "video_start" && ev.i === 0) {
            mode = "clips";
            takeFrag(ev);
            for (const e of earlyFrags) takeFrag(e);
            earlyFrags.length = 0;
            for (const i of Array.from(holds.keys())) arm(i, true);
          } else {
            earlyFrags.push(ev);
          }
        } else if (ev.type === "video_fail") {
          if (mode === "undecided" && ev.i === 0) goPlain();
          else if (mode === "clips") playPlain(ev.i);
        } else if (ev.type === "voice_off") {
          voiceOff.current = true;
          setNote(t("{first}'s voice dropped out, so it's your device's voice for now.", { first }));
          texts.forEach((t, i) => {
            if (t && !voiced.has(i)) sayOnDevice(i, t);
          });
        } else if (ev.type === "done") {
          face.current?.fragDone();
          props.current.onKept?.();
        } else if (ev.type === "fail") {
          failed = { status: ev.status, data: { error: ev.error, message: ev.message } };
        }
      }
    } catch {
      // Dropped (a barge-in aborts it): nothing more to say.
    }
    // Pieces whose clip never came play the plain way (nothing when the turn was dropped: playPlain checks).
    if (mode === "undecided") goPlain();
    else for (const i of Array.from(held.keys()).sort((a, b) => a - b)) playPlain(i);
    holds.forEach((h) => window.clearTimeout(h));
    if (!current()) return;
    if (failed) {
      log({ kind: "done" });
      return refused(failed.status, failed.data);
    }
    await Promise.all([player.current?.idle(), device, face.current?.idle()]);
    if (!current() || phaseNow.current === "paused") return;
    liveState.current = liveStep(liveState.current, { kind: "reply_done" }).state;
    log({ kind: "done" });
    lastAt.current = Date.now();
    heardAt.current = Date.now();
    go("listening");
  }

  /** A turn that didn't get a reply: the minutes ran out (pause and show the price), or what the chat says it means. */
  function refused(status: number, data: Record<string, unknown> | null) {
    const message = typeof data?.message === "string" ? data.message : null;
    if (status === 402 && data && "price" in data) return pause(message, true);
    const o = props.current.onRefused?.(status, data) ?? { ok: false as const, end: false, again: false, message };
    if (o.end) return end(o.message);
    if (o.again) {
      setNote(o.message);
      liveState.current = LIVE_START;
      go("listening");
      return;
    }
    pause(o.message);
  }

  /** How loud their voice is right now, for the ring around their face; -1 when nothing of theirs is playing (the device's voice, say). */
  const faceLevel = useCallback(() => player.current?.level() ?? -1, []);
  // The face is a living loop, so no mouth says who's talking: the ring around it swells with their voice instead.
  const faceTile = useRef<HTMLDivElement>(null);
  useVoiceRing(faceTile, faceLevel, phase === "speaking");

  // Their kit, if it's still being drawn (a first call draws it): asked for every so often while the call is on. Asked
  // again when the call starts, or a kit stops being complete (it can't).
  const ready = phase === "ready";
  const kitDone = kitComplete(faceKit);
  useEffect(() => {
    if (ready || kitDone) return;
    let tries = 0;
    const timer = setInterval(() => {
      if (++tries > 40) return clearInterval(timer);
      fetch(`/api/face-kit?character=${encodeURIComponent(character.id)}`)
        .then(okJson)
        .then((data: { kit?: FaceKit | null } | null) => {
          if (!data) return;
          setFaceKit(data.kit ?? null);
          // Nothing on its way and nothing more will come: stop asking.
          if (data.kit && !data.kit.making && (data.kit.failed || kitComplete(data.kit))) clearInterval(timer);
          if (!data.kit) clearInterval(timer);
        })
        .catch(() => {});
    }, 15_000);
    return () => clearInterval(timer);
  }, [ready, kitDone, character.id]);

  // Once it's started, the keyboard is on End call (the button that started it has gone). Only when the call starts,
  // not on each phase after it.
  useEffect(() => {
    if (!ready) endButton.current?.focus();
  }, [ready]);

  // The clock, and the call ends after five quiet minutes.
  const tick = useEffectEvent(() => {
    if (ended.current) return;
    setSeconds(Math.round((Date.now() - startedAt.current) / 1000));
    if (Date.now() - lastAt.current > QUIET_END_MS && phaseNow.current !== "thinking" && phaseNow.current !== "speaking") {
      end(t("The call with {name} ended after five quiet minutes.", { name: first }));
      return;
    }
    if (modeNow.current !== "live" || !callId.current) return;
    // Still connecting: no minute ticks until it has (LIVE_CONNECT_MS stops it trying, and gives the first one back).
    if (phaseNow.current === "connecting") return;
    if (phaseNow.current === "listening" && !liveState.current.said && !liveState.current.interim && Date.now() - Math.max(heardAt.current, lastAt.current) > LIVE_QUIET_MS) {
      pause(t("Paused after a quiet minute, so it isn't using your call minutes."));
      return;
    }
    if (Date.now() - lastTick.current >= TICK_MS) {
      lastTick.current = Date.now();
      const id = callId.current;
      void livePost({ action: "tick", call_id: id }).then((r) => {
        if (r.status === 402 && callId.current === id && !ended.current) pause(typeof r.data?.message === "string" ? r.data.message : null, true);
      });
    }
  });
  useEffect(() => {
    if (ready) return;
    const timer = setInterval(() => tick(), 1000);
    return () => clearInterval(timer);
  }, [ready]);

  // Away from the tab: it stops listening and talking until you're back and tap.
  const awayPause = useEffectEvent(() => pause(t("Paused while you were away.")));
  useEffect(() => {
    const away = () => {
      if (document.visibilityState === "hidden" && (phaseNow.current === "listening" || phaseNow.current === "speaking")) awayPause();
    };
    document.addEventListener("visibilitychange", away);
    return () => document.removeEventListener("visibilitychange", away);
  }, []);

  // Leaving the page ends the call.
  useEffect(
    () => () => {
      if (!ended.current && startedAt.current) end();
    },
    [],
  );

  // Once the call is on: before it, there's nothing said to show.
  const scriptOpen = showScript && phase !== "ready";
  // Once the call is on, their face grows from the small circle into a tile 80% of the screen wide (David 2026-11-14:
  // "it's small on desktop"). The kit's portrait is 512 px, so the face stays a square as tall as the tile and a blurred
  // copy of their portrait fills the sides, instead of stretching it to the full width (blurry, with the head cut off).
  const big = phase !== "ready";
  const portrait = characterPortrait(character.id) ?? sized(character.portrait, BIG_FACE);
  const backdrop = faceKit?.stills.portrait ?? portrait;

  const status =
    phase === "connecting"
      ? t("Connecting…")
      : phase === "listening"
      ? t("Listening…")
      : phase === "thinking"
        ? t("{name} is thinking…", { name: first })
        : phase === "speaking"
          ? t("{name} is talking", { name: first })
          : phase === "paused"
            ? t("Paused")
            : t("Call {name}", { name: first });

  return (
    <div
      className={`companion-call is-${phase}${scriptOpen ? " has-script" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={t("Call with {name}", { name: first })}
      onKeyDown={(e) => {
        if (e.key === "Escape") phase === "ready" ? props.current.onEnd({ seconds: 0, turns: 0, voice }, null) : end();
      }}
    >
      <div className="companion-call-inner">
        <p className="companion-call-top">
          <span className="chip companion-ai">🤖 {t("AI character")}</span>
          {phase !== "ready" && modeNow.current === "live" && <span className="chip companion-call-live">{t("Live")}</span>}
          {phase !== "ready" && <span className="companion-call-clock">{clock(seconds)}</span>}
        </p>
        <div className="companion-call-face" ref={faceTile}>
          {big && backdrop && (
            // eslint-disable-next-line @next/next/no-img-element -- the face's own portrait, blurred behind it
            <img src={backdrop} alt="" className="companion-call-backdrop" aria-hidden="true" draggable={false} />
          )}
          <LiveFace
            ref={face}
            kit={faceKit}
            phase={phase}
            name={first}
            // On the call the tile is a size container (companion.css): a square as tall as the tile.
            size={big ? "100cqh" : 136}
            session={faceSession}
            onLive={(on) => {
              if (on) faceWas.current = faceSession?.provider ?? "simli";
            }}
            fallback={
              big && portrait ? (
                // eslint-disable-next-line @next/next/no-img-element -- their portrait at the tile's size (Avatar draws a fixed one)
                <img src={portrait} alt="" className="companion-call-portrait" draggable={false} />
              ) : (
                <Avatar seed={character.id} name={character.name} hue={character.hue} house={character.house} portraitSrc={character.portrait} size={big ? 200 : 136} round t={t} />
              )
            }
          />
        </div>
        <h2 className="companion-call-name">{character.name}</h2>
        <p className="companion-call-status" role="status">
          {status}
        </p>

        {phase === "ready" ? (
          <div className="companion-call-ready">
            {canLive && (
              <fieldset className="companion-call-voices companion-call-modes">
                <legend>{t("How to talk")}</legend>
                <label className="check">
                  <input type="radio" name="call-mode" checked={mode === "live"} onChange={() => setMode("live")} />
                  <span>
                    {t("Live")} · {minutesWords(minutes, t)}
                    <span className="muted small">
                      {" "}
                      (
                      {live?.face === "yours"
                        ? t("talk over each other, {name}'s own voice and moving face", { name: first })
                        : t("talk over each other, {name}'s own voice", { name: first })}
                      )
                    </span>
                  </span>
                </label>
                <label className="check">
                  <input type="radio" name="call-mode" checked={mode === "classic"} onChange={() => setMode("classic")} />
                  <span>{t("Taking turns · free")}</span>
                </label>
              </fieldset>
            )}
            {canLive && mode === "live" && live?.face === "plan" && (
              <NotInStoreApp><p className="muted small" data-testid="call-face-offer">
                {fillNodes(t("With the {plan}, {name}'s face moves as they talk on a live call.", { name: first }), {
                  plan: (
                    <Link href="/companion/plan" data-track="companion-call-face-plan">
                      {/* i18n-ok: the plan's name */}Companion Plan
                    </Link>
                  ),
                })}
              </p></NotInStoreApp>
            )}
            {voicePrice !== null && !(canLive && mode === "live") && (
              <fieldset className="companion-call-voices">
                <legend>{t("Their voice")}</legend>
                <label className="check">
                  <input type="radio" name="call-voice" checked={voice === "device"} onChange={() => setVoice("device")} />
                  <span>{speakUrl ? t("{name}'s call voice · free", { name: first }) : t("Your device's voice · free")}</span>
                </label>
                <label className="check">
                  <input type="radio" name="call-voice" checked={voice === "own"} onChange={() => setVoice("own")} />
                  <span>
                    {t("{name}'s own voice", { name: first })} · {voicePrice || t("from your voice notes")}
                    <span className="muted small"> ({t("a moment slower each time")})</span>
                  </span>
                </label>
              </fieldset>
            )}
            <details className="companion-call-how">
              <summary>{t("How calls work")}</summary>
              {canLive && mode === "live" ? (
                <>
                  <p>
                    {t("A live call is like a phone call: talk whenever you like, and if you start talking while {name} is, {name} stops to listen. Your voice goes from your browser to Deepgram, which turns it into words as you speak and keeps it only while it does; only the words come to Botchelor, kept in this conversation like messages. {name} is an AI character, and the voice is made by Deepgram from {name}'s words, never a real person's.", { name: first })}
                  </p>
                  <p>
                    {t("It's by the minute: each minute on the line is a call minute ({minutes}), and a quiet minute pauses it so silence isn't paid for.", { minutes: minutesWords(minutes, t) })}
                    {live?.face === "yours"
                      ? ` ${t("{name}'s moving face costs nothing more: our own renderer draws it from {name}'s portrait and voice as they speak, and your voice never goes to it.", { name: first })}`
                      : ""}
                  </p>
                </>
              ) : (
                <p>
                  {speakUrl
                    ? t("You talk, {name} talks back. Your browser turns what you say into words (Chrome sends your voice to Google to do it, Safari to Apple), and only the words come to Botchelor, kept in this conversation like messages. {name} is an AI character, and the voice is made, never a real person's: Deepgram makes it from {name}'s words (your device's own voice when it can't).", { name: first })
                    : t("You talk, {name} talks back. Your browser turns what you say into words (Chrome sends your voice to Google to do it, Safari to Apple), and only the words come to Botchelor, kept in this conversation like messages. {name} is an AI character, and the voice is made, never a real person's.", { name: first })}
                </p>
              )}
              <p>
                {t("Each time {name} answers counts as one reply, the same as a text.", { name: first })}
                {left !== null ? ` ${t("You have {n} left.", { n: left })}` : ""}
              </p>
            </details>
            {/* Always there, above the button that turns the microphone on: "How calls work" starts folded. */}
            <CallNotice mode={canLive && mode === "live" ? "live" : "classic"} />
            <p className="companion-call-controls">
              <button type="button" className="button companion-call-go" onClick={start} ref={mainButton} data-track="companion-call-start">
                📞 {t("Call {name}", { name: first })}
              </button>
              <button type="button" className="button-ghost" onClick={() => props.current.onEnd({ seconds: 0, turns: 0, voice }, null)}>
                {t("Not now")}
              </button>
            </p>
          </div>
        ) : (
          <>
            {scriptOpen ? (
              <CallTranscript id={SCRIPT_ID} script={script} name={first} />
            ) : (
              <div className="companion-call-words" aria-live="polite">
                {phase === "listening" && <p className="companion-call-heard">{heard || t("Say something…")}</p>}
                {(phase === "thinking" || (phase === "speaking" && !them)) && you && <p className="companion-call-heard">“{you}”</p>}
                {(phase === "speaking" || phase === "paused") && them && (
                  <p className="companion-call-said">
                    <span aria-hidden="true">{them}</span>
                    <span className="sr-only">{line}</span>
                  </p>
                )}
              </div>
            )}
            {note && <p className="companion-call-note">{note}</p>}
            {left !== null && <p className="companion-call-left">{left === 1 ? t("1 reply left") : t("{n} replies left", { n: left })}</p>}
            <p className="companion-call-controls">
              <button
                type="button"
                className="button-ghost companion-call-script-toggle"
                onClick={toggleScript}
                aria-expanded={showScript}
                aria-controls={showScript ? SCRIPT_ID : undefined}
                data-track="companion-call-transcript"
              >
                💬 {t("Transcript")}
              </button>
              {phase === "speaking" && (
                <button type="button" className="button-ghost" onClick={interrupt} data-track="companion-call-interrupt">
                  ✋ {t("Interrupt")}
                </button>
              )}
              {phase === "paused" ? (
                <button type="button" className="button" onClick={resume} ref={mainButton} data-track="companion-call-resume">
                  {retryOffer
                    ? `↻ ${t("Try again")}${modeNow.current === "live" && extraPrice("minute", minutes) !== "" ? ` · ${extraPrice("minute", minutes, t)}` : ""}`
                    : modeNow.current === "live" && extraPrice("minute", minutes) !== ""
                      ? `🎙 ${buyOffer ? t("Keep talking") : t("Tap to talk")} · ${extraPrice("minute", minutes, t)}`
                      : `🎙 ${t("Tap to talk")}`}
                </button>
              ) : (
                <button type="button" className="button-ghost" onClick={() => pause(null)} disabled={phase === "thinking" || phase === "connecting"}>
                  🔇 {t("Mute")}
                </button>
              )}
              <button type="button" className="button companion-call-end" onClick={() => end()} ref={endButton} data-track="companion-call-end">
                {t("End call")}
              </button>
            </p>
          </>
        )}
      </div>
    </div>
  );
}

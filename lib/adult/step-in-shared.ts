/**
 * What Step in's pages and its engine share (lib/adult/step-in.ts; docs/after-dark.md "Step in"): the scene as its page
 * shows it, and the few limits and words both sides say. Client-safe: no server imports.
 */
import type { PronounKind } from "./craft";
import { echoOf } from "../companion-live-shared";
import { REDRAW_CHOICES, type RedrawAsk, type RedrawPresetId } from "../redraw";
import { proseParts, type ReadPart } from "../narrator";
import { storySpeech } from "../story-reply";
import type { PairLimits } from "./limits";
import type { StepInBond } from "./step-in-bond";
import type { StepInStory } from "./step-in-story";

/** The viewer's line, at most this long (the PG companion's message is the same). */
export const STEP_IN_LINE_MAX = 1000;
/** The line under the title of every Step in page. */
export const STEP_IN_TAGLINE = "An AI character. Fiction between adults.";

/**
 * Something to say first (2026-11-22, from the field's teardown: the best-known sites put two tappable starters under a
 * character's greeting, because an empty box is where a new conversation stalls). Under a scene's opening, until the
 * viewer has written anything, in a scene with no roleplay (a roleplay's opening already says what's going on): a tap
 * puts the line in the box to send or change, never sends it. Plain, mild lines that fit any place, each held to every
 * check a typed line is (tests/after-dark-step-in-voice.test.ts).
 */
export const STEP_IN_STARTERS: readonly string[] = ["Hi. I've been looking forward to this.", "Tell me what you've been up to tonight.", "I look around, then at you. \"So this is where you hide.\""];

/**
 * Something the viewer could write next (lib/adult/step-in-ideas.ts), with the tone it's in: three under the
 * character's newest reply, one of each. A tap puts it in the box; nothing is sent for them.
 */
export const IDEA_TONES = ["warm", "playful", "bold"] as const;
export type IdeaTone = (typeof IDEA_TONES)[number];
export const IDEA_TONE_LABELS: Record<IdeaTone, string> = { warm: "Warm", playful: "Playful", bold: "Bold" };
export type StepInIdea = { tone: IdeaTone; text: string };

/**
 * The month's replies are fair use, not a countdown (the subscribe page: "unlimited replies (fair use: N a month)";
 * row 10 of docs/audits/2026-11-22-companion-field.md: on every site in the field text is unlimited and only media is
 * metered). So a scene and a call say how many are left only once they're running low, STEPS_LOW or fewer; the count
 * is always on /after-dark/tokens. The replies have their own cap (lib/adult/usage.ts "step_in"), apart from a night's.
 */
export const STEPS_LOW = 25;
export const stepsLeftLine = (left: number | null): string | null =>
  left === null || left > STEPS_LOW ? null : left === 1 ? "1 reply left this month" : `${left} replies left this month`;

/**
 * A direction on a redraw ("↻ Again…" under the newest reply; David, 2026-11-23: '"Another reply, but slower / more
 * teasing": a direction on a redraw', after Kindroid's "Suggest" and SpicyChat's /cmd). The newest reply is drawn again
 * with one change asked for: one of these, the viewer's own few words, or both.
 *
 * The chips (their ids, labels and order) are the show's companion's too (lib/redraw.ts, 2026-11-24: both products
 * offer the same "↻ Again…"); what each tells the writer is After Dark's own, here. `ask` is what the writer is told,
 * and `spoken` what it's told when the reply being drawn again is a spoken one (a call's, or Talk's: a sentence or three,
 * no narration to trim). Each is written to change how the reply is told, never how far it goes: "bolder" takes the
 * lead inside how far the viewer has already taken things, and none of them names an act. The viewer's own words go
 * through every check a line of theirs does before anything is drawn (lib/adult/step-in.ts regenerateStepIn), and are
 * never kept.
 */
export const REDRAW_ASKS: Readonly<Record<RedrawPresetId, RedrawAsk>> = {
  slower: {
    ask: "slower: stay in this moment and let it breathe, with less happening and what does happen told more closely",
    spoken: "slower: unhurried, staying with this moment and moving nothing on",
  },
  teasing: {
    ask: "more teasing: playful and light, a little wicked, holding something back and enjoying making them wait",
    spoken: "more teasing: playful and light, a little wicked, holding something back and enjoying making them wait",
  },
  bolder: {
    ask: "bolder: you take the lead and make the next move yourself, inside how far they have already taken things",
    spoken: "bolder: you take the lead and say what you want next, inside how far they have already taken things",
  },
  softer: {
    ask: "softer: warmer and more tender, gentle and careful with them",
    spoken: "softer: warmer and more tender, gentle and careful with them",
  },
  shorter: {
    ask: "shorter: about half the length, one or two short paragraphs, only what matters",
    spoken: "shorter: one short sentence",
  },
  talk: {
    ask: "more talk: most of it said out loud in your own voice, with only a line or two of narration around it",
    spoken: "a little more said: two or three sentences in your own voice",
  },
};
/** Step in's choices: the show's companion's (lib/redraw.ts: the same labels, in the same order), with After Dark's asks. */
export const REDRAW_PRESETS = REDRAW_CHOICES.map((c) => ({ ...c, ...REDRAW_ASKS[c.id] }));
export { REDRAW_PRESET_IDS, REDRAW_TEXT_MAX, type RedrawDirection, type RedrawPresetId } from "../redraw";

/** A piece of speech a voice says in one go: about a sentence or two, so the first words are heard soon. */
export const VOICE_PIECE_MAX = 220;
/** The most pieces of one reply that are voiced (a reply is two to four short paragraphs; a call line a few sentences). */
export const VOICE_PIECES_MAX = 8;

/**
 * What of a reply can be heard, as the pieces a voice says one after another (lib/adult/step-in-voice.ts): only what's
 * said out loud, the lines inside its double quotes (a line said on a call is kept as one quoted line, so all of it),
 * never the narration. A long line is cut at its sentences. The same on the server, which voices piece n of the stored
 * reply, and on the page, which asks for them in order.
 */
export function spokenPieces(text: string): string[] {
  return storySpeech(text).flatMap(atSentences).slice(0, VOICE_PIECES_MAX);
}

/** A run of words cut at its sentences into pieces of about VOICE_PIECE_MAX, so the first words are heard soon. */
function atSentences(line: string): string[] {
  const out: string[] = [];
  let piece = "";
  for (const sentence of line.match(/[^.!?…]+(?:[.!?…]+["'’”)\]]*\s*|$)/g) ?? [line]) {
    const s = sentence.trim();
    if (!s) continue;
    if (piece && piece.length + 1 + s.length > VOICE_PIECE_MAX) {
      out.push(piece);
      piece = s;
    } else piece = piece ? `${piece} ${s}` : s;
  }
  if (piece) out.push(piece);
  return out;
}

/** The most pieces of one reply read with the narrator on: its narration and its speech (a reply is two to four short paragraphs). */
export const READ_PIECES_MAX = 16;

/**
 * A reply read with the narrator on (lib/narrator.ts): its narration in the narrator's voice and what's quoted in the
 * character's, in order, each cut at its sentences like spokenPieces. The same on the server, which voices piece n of
 * the stored reply, and on the page, which asks for them in order.
 */
export function readPieces(text: string): ReadPart[] {
  return proseParts(text, "a")
    .flatMap((p) => atSentences(p.text).map((t) => ({ who: p.who, text: t })))
    .slice(0, READ_PIECES_MAX);
}

/** Words heard while the character talks that count as the viewer cutting in (one is too often a cough or "mm"). */
export const CUT_IN_WORDS = 2;

/**
 * Whether what the microphone heard while the character talks is the viewer cutting in (the call stops the character
 * and listens): CUT_IN_WORDS or more, and not the character's own voice coming back through the speaker
 * (lib/companion-live-shared.ts echoOf: most of the words are in what's being said). The show's live call decides it
 * the same way.
 */
export function cutsIn(heard: string, replying: string): boolean {
  const said = heard.trim().split(/\s+/).filter(Boolean);
  return said.length >= CUT_IN_WORDS && !echoOf(heard, replying);
}

/** Chrome's first version whose speech recognition listens on a microphone track of the page's own (SpeechRecognition.start(audioTrack)). */
export const CUT_IN_CHROME = 135;

/**
 * Whether a browser can hear the viewer while the character talks without taking the character's voice for theirs
 * (`ua`: its navigator.userAgentData): Google Chrome on a computer, CUT_IN_CHROME or later. There the call opens its own
 * microphone track with the browser's echo cancelling on, and Chrome's speech recognition listens on that track, so
 * what the speakers play is taken out before anything is heard. Everywhere else (a phone or tablet, where the system's
 * own recogniser does the hearing; Safari and Firefox; Edge and the other Chromium browsers, whose recognisers aren't
 * known to take the track) the recogniser listens on the plain microphone, so a call takes turns there, as before.
 */
export function cutInCapable(ua: { mobile?: boolean; platform?: string; brands?: readonly { brand: string; version: string }[] } | null | undefined): boolean {
  if (!ua || ua.mobile || ua.platform === "Android") return false;
  const chrome = ua.brands?.find((b) => b.brand === "Google Chrome");
  return Boolean(chrome && Number.parseInt(chrome.version, 10) >= CUT_IN_CHROME);
}

/** A line said on a call, as the page's captions show it: without the quote marks it's kept in. */
export const callWords = (text: string): string => storySpeech(text).join(" ") || text.replace(/^["“]|["”]$/g, "").trim();

/**
 * A place's name inside a sentence: its first letter lowered ("A corner café that closes in an hour" → "a corner café
 * that closes in an hour"). The catalog's names all start with a common word, never a proper noun.
 */
export const placeInSentence = (label: string): string => (label ? label.charAt(0).toLowerCase() + label.slice(1) : label);

/**
 * `house`: one of the show's own cast (set where the set-up's picker groups them, lib/adult/step-in.ts stepInCast).
 * `kind`: which pronouns their sheet gives (lib/adult/craft.ts pronounKind), for the picker's Women / Men / Non-binary;
 * null when it gives none we know. Set where the picker needs it (stepInCast).
 */
export type StepInCharacter = { id: string; name: string; portrait: string | null; hue: number | null; house?: boolean; kind?: PronounKind | null };

/**
 * One picture in the Who step's carousel (lib/adult/step-in-who.ts): their portrait, a profile photo (PG), one of the
 * viewer's own After Dark pictures of them, a showcase post of them, or a locked one (a server-blurred tile, for a plan
 * without pictures: the way in instead of the picture).
 */
export type WhoSlide = { key: string; kind: "portrait" | "photo" | "made" | "showcase" | "locked"; src: string; alt: string };

/** The Who step's card for the character picked: who they are, and a few pictures of them. */
export type WhoDetails = {
  id: string;
  name: string;
  bio: string;
  /** Their type (lib/tags.ts), as the character page shows it. */
  tags: { id: string; label: string; icon: string }[];
  /** Nights the viewer has had with them. */
  nights: number;
  house: boolean;
  mine: boolean;
  slides: WhoSlide[];
  /** What's held back from this viewer's plan, and the way to it; null when nothing is. */
  locked: { count: number; href: string } | null;
  /** Their After Dark page. */
  page: string;
};

/**
 * The place a scene is started at when it's started where its roleplay's own story is set (lib/adult/roleplays.ts
 * `at`): what the set-up sends as its place, and the id such a place carries. Only with a roleplay that has one.
 */
export const STORY_PLACE = "story";

/** A roleplay's own place as a page shows it before a scene exists: its name, and whether it's out in public. */
export type StoryPlace = { title: string; public: boolean };

export type StepInPlace = {
  /** The catalog's id (lib/adult/scene-catalog.ts); STORY_PLACE for a roleplay's own place; empty for a place the catalog no longer has. */
  id: string;
  title: string;
  /** The place as the scene keeps it and the prompt says it. */
  place: string;
  /** Its card's picture, and the full backdrop behind the scene; null paints the page's own gradient. */
  image: string | null;
  backdrop: string | null;
  /** Out in public (lib/adult/scenes.ts isPublicPlace): a kiss at most there. */
  public: boolean;
};

/**
 * `kind`: "call" is a line said out loud (the viewer's on a call, or the character's answer, which is all speech);
 * "call_aside" the character's spoken stand-in when a spoken reply couldn't be used. "talk" is the character's short
 * spoken answer to a line the viewer wrote (Talk, the composer's switch), "talk_aside" its stand-in. `spoken`: how many
 * pieces of a character's reply can be heard (spokenPieces), 0 when nothing in it is said out loud.
 */
export type StepInMessageView = {
  id: string;
  role: "viewer" | "character" | "system";
  /** "note": the character wrote first while the viewer was away (lib/adult/step-in-notes.ts). */
  kind: "aside" | "notice" | "place" | "call" | "call_aside" | "talk" | "talk_aside" | "note" | null;
  text: string;
  at: string;
  spoken?: number;
};

/** One thing a character remembers about the viewer (lib/adult/step-in-memory.ts). `yours`: the viewer wrote or changed it. */
export type StepInFact = { id: string; text: string; pinned: boolean; yours: boolean; at: string };

export type StepInSceneView = {
  id: string;
  character: StepInCharacter;
  /** They're no longer in the viewer's After Dark (switched out, left the cast, deleted): the scene is read-only. */
  character_out: boolean;
  place: StepInPlace;
  /** The roleplay from the viewer's side: who plays whom, and how it starts with "you" in it (lib/scene-cards.ts cardForYou). */
  roleplay: { id: string; title: string; icon: string; you_play: string | null; they_play: string | null; setup: string } | null;
  /** The name the viewer goes by in scenes, when their persona is used; null: none, or one After Dark's lines left out. */
  persona: { name: string } | null;
  /** They have a persona, and the scene's checks leave it out (it plays without it). */
  persona_left_out: boolean;
  limits: PairLimits;
  /**
   * The viewer's own opening line, when they wrote one (null for one of ours, which sets the scene and isn't a line
   * anyone said): shown as their first line, since the character's first reply answers it.
   */
  opening: string | null;
  /** The scene as it stands: a redrawn reply's earlier draws left out. */
  messages: StepInMessageView[];
  /** The newest reply's draws, when there's more than one: how many, and which is showing. */
  draws: { count: number; showing: number } | null;
  paused: boolean;
  /** Ended and filed: when, and its short recap. */
  ended: { at: string; recap: string | null } | null;
  can: { regenerate: boolean; carry_on: boolean; take_back: boolean };
  /** Scene steps left this month; null for an admin, who's never capped. */
  steps_left: number | null;
  /** The viewer's memory switch (off until they agree), and how many things this character remembers about them. */
  memory: { on: boolean; facts: number };
  /**
   * The character writing first (lib/adult/step-in-notes.ts): whether the viewer has it on, whether this scene was told
   * not to, whether a note is waiting that they haven't seen, and whether they may try one now (an admin, to see it work).
   */
  notes: { on: boolean; scene_off: boolean; waiting: boolean; try_now: boolean };
  /** How well the viewer and this character know each other (lib/adult/step-in-bond.ts): a level that never drops. */
  bond: StepInBond;
  /** The roleplay's story (lib/adult/step-in-story.ts): its goal, how far it has got, whether an ending is offered. Null without one. */
  story: StepInStory | null;
  /**
   * The roleplay's cover of this character in this part (lib/adult/roleplay-covers.ts coverInScene), while the scene is
   * where its story is set: it stands in the character's place beside the scene from the first line, unless one of the
   * scene's own pictures has been put there. `focus`: where they stand across it, in percent. `off`: the viewer asked
   * for the character's own portrait instead. Null: no such picture, or the scene has moved somewhere else.
   */
  cover: { src: string; alt: string; focus: number; off: boolean } | null;
  started_at: string;
};

export type StepInSceneRef = {
  id: string;
  character: StepInCharacter;
  place: string;
  roleplay: string | null;
  last_at: string;
  ended_at: string | null;
  /** An ended scene's one line (what the next one with them remembers). */
  line: string | null;
};

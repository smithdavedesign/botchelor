/**
 * The narrator (David, 2026-12-01: "The listen to the storyline for after dark or sfw doesnt read the nariation or sub
 * text, should we add a baseline comentry voice to say these lines?"). Listen used to say only what a character says
 * out loud: a narrated line's prose, a story reply's narration and a script line's *actions* were silent. Now one fixed
 * voice, apart from both characters', reads them, the way an audiobook does:
 *
 *  - the narrated style's prose (a line's beat, lib/narration.ts) before and after the line, and a story reply's
 *    narration between its quotes; what's quoted switches to the speaker's own voice mid-passage;
 *  - in the script style, a line's actions, briefly ("Mara sets her glass down."), where they were silent before;
 *  - with the Narrator switch off, only what's said out loud, as before.
 *
 * Every surface reads a line the same way, through these: what's said and by whom, in order (ReadPart). The voices
 * are each side's own: After Dark's are made on the server (lib/adult/voice-lines.ts, lib/adult/step-in-voice.ts) in
 * Kokoro's NARRATOR_VOICE; the show's are the browser's own (app/stage/useSpeech.ts narratorVoice), free.
 *
 * Pure and client-safe: the pages and the server split a line the same way, so the server voices only parts of a
 * stored line, never words a browser sends.
 */
import { withoutStageDirections } from "./companion-live-shared";
import { storyParagraphs, storySegments } from "./story-reply";

/** Who reads a part: the narrator, or one of the pair (a story reply's character is "a"). */
export type ReadWho = "narrator" | "a" | "b";
export type ReadPart = { who: ReadWho; text: string };

/**
 * After Dark's narrator: Kokoro's "George" (bm_george), a warm, low British storyteller. No character is ever given a
 * British voice (lib/voice.ts voiceFor picks from the American ones), so the narrator never sounds like either of them,
 * and the show's short cuts already use it as their host on Venice (scripts/clips/episode-cut.mjs HOST_VOICE).
 */
export const NARRATOR_VOICE = "bm_george";

/**
 * A narrator passage weighs this much of a voiced line toward the month's cap (`cap_voice_lines`, lib/adult/usage.ts
 * countNarration): it's mostly short prose that keeps the story going, so a night with the narrator on doesn't use
 * the month twice as fast.
 */
export const NARRATOR_WEIGHT = 0.5;

/** The most of one part that's said in one go (lib/voice.ts VOICE_TEXT_MAX, Kokoro's input). */
const PART_MAX = 600;

/** Something worth saying: a letter or a number in it, not only punctuation. */
const sayableText = (s: string) => /[\p{L}\p{N}]/u.test(s);

/** A part tidied for a voice: one line, no asterisks. The narrator's also loses the commas and dashes a quote was cut from. */
function tidy(s: string, edges = false): string {
  const t = s.replace(/\*/g, " ").replace(/\s+/g, " ").trim();
  return (edges ? t.replace(/^[\s,;:—–-]+/, "").replace(/[\s,;:—–-]+$/, "") : t).slice(0, PART_MAX);
}

/**
 * What a line says out loud, exactly as lib/voice.ts sayable has it (every *action* out), so a line heard with the
 * narrator on is the same kept audio as with it off.
 */
const sayableWords = (text: string) => text.replace(/\*[^*]*\*/g, " ").replace(/\*/g, " ").replace(/\s+/g, " ").trim().slice(0, PART_MAX);

/** Adds a part, joined to the one before when the same voice reads it. */
function push(out: ReadPart[], who: ReadWho, raw: string): void {
  const text = tidy(raw, who === "narrator");
  if (!text || !sayableText(text)) return;
  const last = out[out.length - 1];
  if (last && last.who === who) last.text = `${last.text} ${text}`.slice(0, PART_MAX);
  else out.push({ who, text });
}

/** Parts joined where the same voice reads two in a row. */
function merged(parts: readonly ReadPart[]): ReadPart[] {
  const out: ReadPart[] = [];
  for (const p of parts) push(out, p.who, p.text);
  return out;
}

/**
 * Prose as it's read aloud: the narrator's runs, and what's quoted in `speaker`'s voice, in order (a story reply's
 * paragraphs, or a beat's before and after).
 */
export function proseParts(prose: string, speaker: "a" | "b"): ReadPart[] {
  const out: ReadPart[] = [];
  for (const p of storyParagraphs(prose ?? "")) {
    for (const s of storySegments(p)) push(out, s.said ? speaker : "narrator", s.said ? s.text.slice(1, -1) : s.text);
  }
  return out;
}

/** The words that start a sentence with its own subject: the action is read as it's written. */
const OWN_SUBJECT = new Set(["she", "he", "they", "i", "her", "his", "their", "the", "a", "an", "it", "its", "both", "someone", "something"]);

/**
 * A script line's action, read by the narrator as a short sentence about its speaker: "sets her glass down" is
 * "Mara sets her glass down.", "smiling" is "Mara, smiling.", "Her hand finds the glass" stays as it is. `name` is the
 * speaker's first name.
 */
export function actionSentence(action: string, name: string): string {
  const a = tidy(action.replace(/\s*·\s*/g, "; "), true);
  if (!a) return "";
  const first = (a.match(/^[\p{L}']+/u)?.[0] ?? "").toLowerCase();
  const own = OWN_SUBJECT.has(first) || (name && first === name.toLowerCase());
  const body = own ? a.charAt(0).toUpperCase() + a.slice(1) : `${name}${first.endsWith("ing") ? "," : ""} ${a.charAt(0).toLowerCase()}${a.slice(1)}`;
  return /[.!?…]$/.test(body) ? body : `${body}.`;
}

/** A line's prose (lib/narration.ts Beat), when it has some. */
type BeatLike = { before?: string | null; after?: string | null } | null | undefined;
const hasBeat = (b: BeatLike): b is { before?: string | null; after?: string | null } => Boolean(b && ((b.before ?? "").trim() || (b.after ?? "").trim()));

/**
 * A scene line as it's read (After Dark's nights and theater: `text` with its *actions* in asterisks, and maybe a beat).
 *  - Narrator off: only what's said, as Listen always did (nothing for a line that's only an action).
 *  - Narrated (a beat): its prose before, the words in the speaker's voice, its prose after. The action is folded into
 *    the prose already (the narrator's own rule), so it isn't read again.
 *  - Script: each action, briefly, where it comes in the line, and the words between them.
 */
export function sceneLineParts(line: { who: "a" | "b"; text: string; beat?: BeatLike }, name: string, narrator: boolean): ReadPart[] {
  const runs: { action: boolean; text: string }[] = [];
  let last = 0;
  for (const m of line.text.matchAll(/\*([^*]*)\*|\*([^*]*)$/g)) {
    const at = m.index ?? 0;
    if (at > last) runs.push({ action: false, text: line.text.slice(last, at) });
    runs.push({ action: true, text: m[1] ?? m[2] ?? "" });
    last = at + m[0].length;
  }
  if (last < line.text.length) runs.push({ action: false, text: line.text.slice(last) });
  // Quotes left around a direction and nothing else ("'*clears throat*'") say nothing.
  const said = (s: string) => s.replace(/(["'“‘])\s*(["'”’])/g, " ");
  const words = sayableWords(line.text);
  if (!narrator) return merged([{ who: line.who, text: words }]);
  if (hasBeat(line.beat)) return merged([...proseParts(line.beat.before ?? "", line.who), { who: line.who, text: words }, ...proseParts(line.beat.after ?? "", line.who)]);
  return merged(runs.map((r) => (r.action ? { who: "narrator" as const, text: actionSentence(r.text, name) } : { who: line.who, text: said(r.text) })));
}

/**
 * A show date's line as it's read (lib/conversation.ts Turn: what's said, what's done, and maybe a beat). "…" says
 * nothing. Narrated: the beat around the words. Script: the action, briefly, then the words.
 */
export function turnParts(t: { side: "a" | "b"; dialogue: string; action?: string | null; beat?: BeatLike }, name: string, narrator: boolean): ReadPart[] {
  const words = /^[.…\s]*$/.test(t.dialogue ?? "") ? "" : t.dialogue;
  if (!narrator) return merged([{ who: t.side, text: words }]);
  if (hasBeat(t.beat)) return merged([...proseParts(t.beat.before ?? "", t.side), { who: t.side, text: words }, ...proseParts(t.beat.after ?? "", t.side)]);
  return merged([{ who: "narrator", text: t.action ? actionSentence(t.action, name) : "" }, { who: t.side, text: words }]);
}

/**
 * A companion's scene reply as it's read (lib/companion-shared.ts CompanionMessageView), the character as "a". A story
 * reply: its narration and its quotes; narrator off, only the quotes. A script reply: as a show line. What the voice
 * says of the character never has a stage direction in it (lib/companion-live-shared.ts withoutStageDirections).
 */
export function replyParts(m: { text: string; form?: "story" | null; action?: string | null; beat?: BeatLike }, name: string, narrator: boolean): ReadPart[] {
  const parts =
    m.form === "story"
      ? proseParts(m.text, "a").filter((p) => narrator || p.who !== "narrator")
      : turnParts({ side: "a", dialogue: m.text, action: m.action, beat: m.beat }, name, narrator);
  return merged(parts.map((p) => (p.who === "narrator" ? p : { who: p.who, text: withoutStageDirections(p.text) })));
}

/** Whether a scene has narration (the narrated style's prose): the Narrator switch is on by default for it. */
export const hasNarration = (lines: readonly Record<string, unknown>[]): boolean => lines.some((l) => l.form === "story" || hasBeat(l.beat as BeatLike));

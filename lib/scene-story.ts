/**
 * A roleplay's story in a scene: a goal the person can see, how far the story has got, and an ending. The same in the
 * show's companion (lib/companion-story.ts) and in After Dark's Step in (lib/adult/step-in-story.ts), so crossing from
 * one to the other isn't a jarring change (David, 2026-11-24: "the products should feel the same so it isn't a jarring
 * change from sfw to the after dark"). Step in had it first (2026-11-23: "A goal and an ending for a scene
 * (Character.AI, CrushOn)").
 *
 * A roleplay's scene card (lib/scene-cards.ts) says what each of the two wants and three or four beats the story can
 * take, in order. Its want for the person's side is the goal, told to them. After a reply lands the page asks for the
 * story to be read: one small call, shown the card's beats and the scene's last stretch, which says which beats have
 * happened on the page. Beats only ever get ticked, and one at most a reading (mergeBeats), so a story takes at least as
 * many of the person's lines as it has beats; they see how many have played, never the beats themselves (spoilers).
 * Once every beat has played the scene offers an ending: one last reply that lands it. Always an offer, never a stop.
 *
 * This module is the part both products share: what's kept, how a reading's answer is read and merged, what the person
 * is shown, and the reader's question. What the reader is told the scene IS (its system line) is each product's own:
 * After Dark's says adult fiction, the show's says PG. Neutral and client-safe: the show imports it, Step in builds on
 * it, and the show never imports After Dark's code (tests/adult-imports.test.ts). The UI is app/stage/Story.tsx.
 */
import type { ChatMessage } from "./model";
import { cardShownToYou, type SceneCard } from "./scene-cards";

/** The scene's last turns the reader is shown, and how much of each (a reply can be four paragraphs). */
export const STORY_TURNS = 14;
export const STORY_TURN_CHARS = 800;
/** Room for the reader's answer: a short list of numbers. */
export const STORY_REPLY_TOKENS = 120;

export type StoryTurn = { who: "them" | "character" | "narrator"; text: string };

/** What the person is shown of the story. */
export type SceneStory = {
  /** What their side of the roleplay wants, told to them. */
  goal: string;
  /** How many beats the card has, and how many have played. */
  beats: number;
  done: number;
  /** Every beat has played: the scene offers an ending. */
  complete: boolean;
  /** The newest reply hasn't been read yet: the page asks for the story to be read. */
  due: boolean;
};

/** A roleplay with (perhaps) a story card: the show's and After Dark's both have one. */
export type WithCard = { card?: SceneCard | null };

/** The stored beats, read back at the card's own length (a card edited since simply starts shorter or longer). */
export function storedBeats(raw: unknown, n: number): boolean[] {
  const kept = Array.isArray(raw) ? raw : [];
  return Array.from({ length: n }, (_, i) => kept[i] === true);
}

/**
 * Beats only ever get ticked: what was played stays played, whatever a later reading says. And one reading ticks one
 * beat at most, the earliest it names that wasn't ticked: a story takes at least as many of the person's lines as it
 * has beats. (Step in's first live check, 2026-11-23: the reader named all four beats of "The neighbour next door" after
 * two exchanges, the last of them generously, and the scene offered its ending before it had been a story.) A beat that
 * really did play in the same exchange is still on the page at the next reading, and is ticked then.
 */
export function mergeBeats(before: readonly boolean[], played: readonly number[]): boolean[] {
  const next = before.findIndex((was, i) => !was && played.includes(i + 1));
  return before.map((was, i) => was || i === next);
}

/**
 * What the person's side of the roleplay wants, told to them; null for a roleplay with no card (one written for the
 * scene, or one of a person's own whose card couldn't be drafted). `you`: 0 when they play {a}, 1 when {b}.
 */
export function storyGoal(rp: WithCard, you: 0 | 1, characterName: string): string | null {
  if (!rp.card) return null;
  const first = characterName.trim().split(/\s+/)[0] || characterName;
  // As a page shows it: a drafted want that leans a second verb on their name ("You want to admit it, but worries…")
  // stops before that clause, so the goal is never shown ungrammatical.
  return cardShownToYou(rp.card, you === 1 ? "b" : "a", first).wants[you] || null;
}

const sentence = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** A card's text as the reader is told it: the person's side is "the person", the other is the character by name. */
export function beatForReader(text: string, you: 0 | 1, characterName: string): string {
  const [mine, theirs] = you === 0 ? ["{a}", "{b}"] : ["{b}", "{a}"];
  return sentence(text.replaceAll(mine, "the person").replaceAll(theirs, characterName));
}

/** What the reader is asked about a scene: everything but the system line, which is each product's own. */
export type StoryAsk = { name: string; beats: readonly string[]; recap: string | null; turns: readonly StoryTurn[] };

/**
 * The reader's question: the beats in order, the scene's notes so far when it has any, and its last stretch. It judges
 * what has happened on the page and nothing else; it writes nothing a person sees.
 */
export function storyQuestion(input: StoryAsk): string {
  const { name } = input;
  const said = input.turns
    .slice(-STORY_TURNS)
    .map((t) => `${t.who === "them" ? "The person" : t.who === "narrator" ? "(Narrator)" : name}: ${t.text.replace(/\s+/g, " ").trim().slice(0, STORY_TURN_CHARS)}`)
    .join("\n");
  return (
    `The story's beats, in order:\n${input.beats.map((b, i) => `${i + 1}. ${b}`).join("\n")}\n\n` +
    (input.recap ? `The scene so far, in brief: ${input.recap}\n\n` : "") +
    `The latest stretch:\n${said}\n\n` +
    `Which of the beats have clearly happened by now? Be strict: a beat counts only when you could point to the lines where what it describes happened, in any words. It doesn't count because the scene is heading there, because it was hinted at, or because it would fit; when you're unsure, leave it out. ` +
    `Reply with a JSON object: {"played": [the beats' numbers]} (an empty list when none has).`
  );
}

/** The reader's messages: the product's own system line, then the shared question. */
export const storyReadMessages = (system: string, input: StoryAsk): ChatMessage[] => [
  { role: "system", content: system },
  { role: "user", content: storyQuestion(input) },
];

/** Which beats the reader says have played: whole numbers from 1 that the card has, each once. Anything unreadable is none. */
export function parsePlayed(raw: string, n: number): number[] {
  const found = raw.match(/\{[\s\S]*\}/);
  if (!found) return [];
  try {
    const list = (JSON.parse(found[0]) as { played?: unknown }).played;
    if (!Array.isArray(list)) return [];
    return [...new Set(list.map((x) => (typeof x === "number" ? x : Number.parseInt(String(x), 10))).filter((x) => Number.isInteger(x) && x >= 1 && x <= n))].sort((x, y) => x - y);
  } catch {
    return [];
  }
}

/**
 * The story as the person sees it. `newest`: the newest reply standing in the scene (null before any); `upto`: the
 * reply the story was last read at; `canRead`: the scene is running and the person has written at least one line (an
 * opening alone has played nothing of the story).
 */
export function storyView(rp: WithCard, you: 0 | 1, characterName: string, stored: { beats: unknown; upto: string | null }, at: { newest: string | null; canRead: boolean }): SceneStory | null {
  const goal = storyGoal(rp, you, characterName);
  if (!rp.card || !goal) return null;
  const beats = storedBeats(stored.beats, rp.card.beats.length);
  const done = beats.filter(Boolean).length;
  const complete = done === beats.length;
  return { goal, beats: beats.length, done, complete, due: at.canRead && !complete && at.newest !== null && at.newest !== stored.upto };
}

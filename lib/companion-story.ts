/**
 * A roleplay's story in a companion scene: a goal the person can see, how far the story has got, and an ending, the
 * same as After Dark's Step in (docs/companions.md "A goal, an ending and where things stand, the same as Step in";
 * David, 2026-11-24: "the products should feel the same so it isn't a jarring change from sfw to the after dark").
 *
 * The shared part is lib/scene-story.ts (what's kept, the one-beat-a-reading merge, the view, the reader's question)
 * and app/stage/Story.tsx (the goal and dots, the dots under the newest reply, the ending). What's the show's own:
 *
 *  - **Which roleplays**: the show's own, which each have a scene card (lib/roleplays.ts DATE_ROLEPLAYS). One written
 *    for the scene has no card, so no goal and no dots: it plays as it always did.
 *  - **The reader's line**: a PG roleplay on a dating show (STORY_SYSTEM), never After Dark's.
 *  - **What's kept**: companion_threads.story, `{ scene, beats, upto }`. `scene` is the id of the line that started the
 *    scene (its 🎭 marker), so a new scene, a new roleplay or going back to texting starts the story afresh without
 *    anything having to clear it.
 *
 * Pure and client-safe; the read itself is lib/companion-scene-reads.ts.
 */
import { storyReadMessages, storyView, type SceneStory, type StoryAsk } from "./scene-story";
import type { ChatMessage } from "./model";
import { dateRoleplayById, type RoleplayTerms } from "./roleplays";

/** The person's side of a scene's roleplay (lib/companion.ts ROLEPLAY_YOU). */
const YOU = "you";

/** What the thread keeps of its scene's story. */
export type StoredStory = { scene: string; beats: boolean[]; upto: string | null };

/** The stored story, read back for this scene (the one its marker line `scene` started); null for another scene's or none. */
export function storedStory(raw: unknown, scene: string | null): StoredStory | null {
  if (!scene || !raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as { scene?: unknown; beats?: unknown; upto?: unknown };
  if (o.scene !== scene) return null;
  return { scene, beats: Array.isArray(o.beats) ? o.beats.map((b) => b === true) : [], upto: typeof o.upto === "string" && o.upto ? o.upto : null };
}

/** The scene's roleplay with its card, and which side the person plays: 0 when they play {a}, 1 when {b}. */
export function storyRoleplay(rp: RoleplayTerms | null): { card: NonNullable<ReturnType<typeof dateRoleplayById>>["card"]; you: 0 | 1 } | null {
  const card = rp ? (dateRoleplayById(rp.id)?.card ?? null) : null;
  return rp && card ? { card, you: rp.first === YOU ? 0 : 1 } : null;
}

/** A message as the story needs it. */
export type StoryRow = { id: string; role: "user" | "character" | "system"; marker?: string | null };

/** The id of the line that started the scene on now (its 🎭 marker): the newest marker, when it's a scene's. */
export function sceneKey(rows: readonly StoryRow[]): string | null {
  for (let i = rows.length - 1; i >= 0; i--) if (rows[i].role === "system" && rows[i].marker) return rows[i].marker === "scene" ? rows[i].id : null;
  return null;
}

/**
 * The story as the person sees it, for the thread view: null outside a scene, without a roleplay, or for one with no
 * card. `rows`: the thread's standing messages, oldest first; `live`: the thread isn't paused.
 */
export function companionStoryOf(t: { scene: string | null; roleplay: RoleplayTerms | null; story?: unknown }, rows: readonly StoryRow[], characterName: string, live: boolean): SceneStory | null {
  if (!t.scene) return null;
  const rp = storyRoleplay(t.roleplay);
  const key = sceneKey(rows);
  if (!rp || !key) return null;
  const at = rows.findIndex((r) => r.id === key);
  const since = rows.slice(at + 1);
  const newest = since.filter((r) => r.role === "character").at(-1)?.id ?? null;
  // An opening alone has played nothing of the story: it's read once the person has written a line in this scene.
  const canRead = live && since.some((r) => r.role === "user");
  const kept = storedStory(t.story, key);
  return storyView(rp, rp.you, characterName, { beats: kept?.beats ?? [], upto: kept?.upto ?? null }, { newest, canRead });
}

/** What the show's reader is told the scene is: a PG roleplay, judged on the page and nothing else. */
export const storySystem = (name: string): string =>
  `You read a roleplay scene between a person and ${name}, an AI character, on a PG dating show, and say how far its story has got. You judge only what has happened on the page, never what might happen next. You answer with JSON and nothing else.`;

/** The show's reader's messages: its own line, then the question both products ask (lib/scene-story.ts). */
export const companionStoryMessages = (input: StoryAsk): ChatMessage[] => storyReadMessages(storySystem(input.name), input);

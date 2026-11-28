/**
 * A roleplay's story in Step in: a goal the viewer can see, how far the story has got, and an ending. David,
 * 2026-11-23: "A goal and an ending for a scene (Character.AI, CrushOn)".
 *
 * What the field does (docs/audits/2026-11-23-scenes-and-side-pictures.md, row 5): Character.AI's Scenes give the player
 * a goal and say "Goal Complete"; CrushOn's Target Play has a score, a progress bar and a round limit. Step in's
 * roleplays already had the story written down (lib/scene-cards.ts: what each of the two wants, and three or four
 * beats the story can take, in order), but only the writer ever read it. A scene started in a roleplay ran until the
 * viewer got tired of it or the month ran out: nothing said what they were playing for, and nothing ever ended.
 *
 *  - **The goal** is the card's own "want" for the viewer's side, told to them ("You want to stop inventing reasons
 *    to knock…"): on the roleplay's card on the front page, and under the roleplay's name in the scene.
 *  - **How far it's got**: after a reply lands, the page asks for the story to be read (readStepInStory in
 *    lib/adult/step-in.ts): one small call on After Dark's own model, which is shown the card's beats and the scene's
 *    last stretch and says which beats have happened on the page. Beats only ever get ticked (a later reading can't
 *    untick one) and one at most a reading (mergeBeats), so a story takes at least as many of the viewer's lines as it
 *    has beats; the viewer sees how many of them have played, never the beats themselves (they'd be spoilers).
 *    Nothing in the writer's own prompt changes: its reply is exactly what it was.
 *  - **The ending**: once every beat has played, the scene offers to bring the story to a close: one last reply from
 *    the character that lands it (lib/adult/step-in-prompt.ts CLOSE_CUE), and the scene ends and is filed like any
 *    other. Keep going is always there: an ending is an offer, never a stop. A closing line can be asked for in any
 *    scene from the ⋯ menu, roleplay or not.
 *  - **Played**: a roleplay whose last beat has played counts as played for that viewer (story_done_at): its card
 *    says so on the front page, and the front page says how many of the 45 they've played.
 *  - **A roleplay they wrote themselves** (the Create library) has all of it too: its card is drafted from what they
 *    wrote (lib/adult/own-roleplay-card.ts) and kept with the scene, so nothing here tells the two kinds apart.
 *
 * The pure part is shared with the show's companion (lib/scene-story.ts, 2026-11-28: "so it isn't a jarring change
 * from sfw to the after dark"): what's kept, how a reading is merged, what the viewer is shown, and the reader's
 * question. What the reader is told the scene is stays After Dark's own (storyMessages, below); the scene's own rows are
 * lib/adult/step-in.ts's. Client-safe: no server imports.
 */
import type { ChatMessage } from "../model";
import { storyReadMessages, type SceneStory, type StoryAsk } from "../scene-story";

export { beatForReader, mergeBeats, parsePlayed, storedBeats, storyGoal, storyView, STORY_TURN_CHARS, STORY_TURNS, type StoryTurn } from "../scene-story";

/** What the viewer is shown of the story (lib/scene-story.ts SceneStory). */
export type StepInStory = SceneStory;

/**
 * What the reader is asked: After Dark's own line on what the scene is, then the shared question (the beats in order,
 * the scene's notes so far when it has any, and its last stretch). It judges what has happened on the page and nothing
 * else; it writes nothing a person sees.
 */
export function storyMessages(input: StoryAsk): ChatMessage[] {
  return storyReadMessages(
    `You read a private scene of adult fiction between a person and ${input.name}, an AI character, and say how far its story has got. You judge only what has happened on the page, never what might happen next. You answer with JSON and nothing else.`,
    input,
  );
}

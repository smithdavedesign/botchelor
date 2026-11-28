/**
 * A picture of the moment: under a reply, a picture of the character at that very moment, kept with the reply and
 * shown under it from then on, one of which can stand in the character's place beside the scene. The same in the
 * show's companion (lib/companion-picture.ts, PG) and in After Dark's Step in (lib/adult/step-in-picture.ts), so
 * someone who crosses from one to the other finds the same thing in the same place (David, 2026-11-24: "the products
 * should feel the same so it isn't a jarring change from sfw to the after dark").
 *
 * What's the same is here: the shape of a scene's pictures as its page holds them, how long a reply's draw is claimed,
 * how long a page waits for one drawn somewhere else, and the rule that the person is never in the picture (they're
 * where the camera is). How a picture is drawn, checked and paid for is each product's own: the show's is PG, drawn in
 * the PG Studio's safe mode (lib/studio/pg.ts) and paid as a companion extra; After Dark's is its own pipeline. The
 * controls that offer it are app/stage/MomentPicture.tsx's.
 *
 * Neutral and client-safe (no server imports): the show imports it, and After Dark builds on it (the show never
 * imports After Dark's code: tests/adult-imports.test.ts).
 */
import { escapeRegExp } from "./text";

/** A reply's picture still being drawn after this long was cut off: it can be asked for again. */
export const MOMENT_PICTURE_CLAIM_MINUTES = 3;

/** How often a page asks whether a picture drawn somewhere else (another tab, a reload mid-draw) has landed, and how many times at most. */
export const MOMENT_PICTURE_ASK_EVERY_MS = 4000;
export const MOMENT_PICTURE_ASK_TIMES = 45;

/** A scene's pictures, as its page holds them: what each product's state carries (its price is its own). */
export type MomentPictures = {
  /** Whether a picture can be asked for here now. */
  can: boolean;
  /** Each reply's picture, by the reply's id: the newest one made of it (its id). */
  pictures: Record<string, string>;
  /** The replies whose picture is being drawn right now. */
  drawing: string[];
  /**
   * The reply whose picture stands in the character's place beside the scene (the person's choice, or the newest one
   * made when `newest` is on); null: none, so the character's own portrait (or a roleplay's cover) stands there.
   * Always a reply that has a picture.
   */
  beside: string | null;
  /** "Always the newest picture": the person's own switch. On, each picture they make takes that place as it lands. */
  newest: boolean;
};

/** The reply whose picture stands beside the scene: the one chosen, when it still has a picture; else none. */
export const besideOf = (chosen: string | null | undefined, pictures: Readonly<Record<string, string>>): string | null => (chosen && pictures[chosen] ? chosen : null);

/** The picture that stands beside the scene, by its id; null when none does. */
export const besidePicture = (s: Pick<MomentPictures, "beside" | "pictures"> | null | undefined): string | null => (s?.beside ? (s.pictures[s.beside] ?? null) : null);

/** Words about the other person: the person is never in the picture, so words that bring them in aren't used. */
const THE_VIEWER = /\b(?:you|your|yours|yourself|the viewer|the other (?:one|person)|(?:her|his|their) (?:partner|lover|date|companion))\b/i;

/**
 * Whether words bring the person into the picture: "you", "your partner", or what they go by (`names`, should a reply
 * have said it). Such words never reach a picture's prompt, in either product.
 */
export function bringsInViewer(words: string, names: readonly string[] = []): boolean {
  if (THE_VIEWER.test(words)) return true;
  return names.some((n) => n.length >= 2 && new RegExp(`\\b${escapeRegExp(n)}\\b`, "i").test(words));
}

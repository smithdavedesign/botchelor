/**
 * Who reads a companion scene's story and its continuity sheet (lib/companion-scene-reads.ts): the companions' writer
 * on a short leash, else the show's free model (never After Dark's). Apart from the reads themselves so a test can
 * script them, or leave them off, without touching the writer's model: a sheet's read runs past the response, so in a
 * test it would land in the writer's scripted model at no particular moment (tests start with it off, as they do with
 * Step in's: tests/setup-no-live-checks.ts).
 */
import type { Model } from "./model";

/** A read gives up after this long and isn't tried again: the next reply's read covers the same lines. */
export const READ_TIMEOUT_MS = 20_000;

/**
 * On unless COMPANION_TRACKER=0 (docs/switches.md): "0" stops the sheet's reads and stops the sheet being said to the
 * writer (the sheets already kept stay where they are). The story's reads aren't behind it: they say nothing to the
 * writer.
 */
export function companionTrackerOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.COMPANION_TRACKER?.trim() !== "0";
}

let testReader: Model | null | undefined;
/** A scripted model for the reads (tests); null turns them off. Unset, they run on the show's own models. */
export function setCompanionReaderForTests(model: Model | null | undefined): void {
  testReader = model;
}
/** The scripted reader, null (off), or undefined: none set, so the real one. */
export const companionReaderForTests = (): Model | null | undefined => testReader;

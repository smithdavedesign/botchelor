/**
 * A finished show date narrated (lib/narration.ts): each line of the transcript gets its prose, written on the show's
 * director model once the conversation is done, before the date is saved. The lines themselves never change, and a
 * line whose prose didn't come or failed the show's checks stays a script line.
 */
import type { Character } from "./character";
import type { Turn } from "./conversation";
import { frontierConfigured, getDirectorModel, getFrontierModel, type Model, type Usage } from "./model";
import { NARRATE_BATCH, narrate, type NarrateLine, type Narration } from "./narration";
import { shortName } from "./names";
import { summarizeUsage, type DateUsage } from "./pricing";
import { soft } from "./soft";
import { venueName } from "./venues";

/** Sent with every narrator call on the frontier: prose needs no thinking, which bills (and counts) as output. */
const NO_THINKING = { reasoning: { effort: "none" } };

/**
 * The show's narrator, for a date's prose and its story: the frontier model when it's configured (as show dates are),
 * with its thinking off, else the director model. The first live date (2026-11-17) spent 649 of its 1,452 narration
 * output tokens thinking, and its story's reply was cut off by the length cap before it closed.
 */
export function showNarrator(): Model {
  return (frontierConfigured() ? getFrontierModel(NO_THINKING) : null) ?? getDirectorModel(process.env, undefined, false);
}

/** A line as the narrator reads it: its speaker's first name, what's said ("…" is nothing said) and what's done. */
export function turnToNarrate(t: Pick<Turn, "side" | "dialogue" | "action">, names: { a: string; b: string }): NarrateLine {
  const said = t.dialogue.trim();
  return { who: t.side === "a" ? names.a : names.b, dialogue: /^[.…\s]*$/.test(said) ? "" : said, action: t.action };
}

/** A character in a few words for the narrator: their traits, never anything private. */
export const aboutOf = (c: Pick<Character, "persona" | "age">): string => [c.age ? `${c.age}` : "", ...c.persona.traits.slice(0, 3)].filter(Boolean).join(", ");

/** Where a date is said to be, by name. */
function placeOf(venue: string | null | undefined): string | null {
  if (!venue) return null;
  try {
    return venueName(venue);
  } catch {
    return venue;
  }
}

export async function narrateDate(
  model: Model,
  turns: readonly Turn[],
  characters: readonly [Pick<Character, "name" | "persona" | "age">, Pick<Character, "name" | "persona" | "age">],
  venue: string | null | undefined,
  onUsage?: (u: Usage) => void,
  /** The lines' private thoughts are shown beside them (a 💭 each): the prose stays outside their heads. */
  opts: { outside?: boolean } = {},
): Promise<{ turns: Turn[]; narration: Narration }> {
  const names = { a: shortName(characters[0].name), b: shortName(characters[1].name) };
  const narration = await narrate(
    model,
    {
      rating: "pg",
      people: [
        { name: names.a, about: aboutOf(characters[0]) },
        { name: names.b, about: aboutOf(characters[1]) },
      ],
      place: placeOf(venue),
      lines: turns.map((t) => turnToNarrate(t, names)),
      ...(opts.outside ? { outside: true } : {}),
    },
    onUsage ? { onUsage } : {},
  );
  return { turns: turns.map((t, i) => (narration.beats[i] ? { ...t, beat: narration.beats[i]! } : t)), narration };
}

/** What narrating a date did, kept beside it (episodes.generated_with.narration; docs/writing-styles.md reads it). */
export type NarrationRecord =
  | { beats: number; of: number; held: number; worn: number; failed: boolean; ms: number; usage: DateUsage; models: string[] }
  | { failed: true; of: number };

/**
 * A finished date's lines narrated before it's saved, with the record of what it did and cost: the turns with their
 * beats, or the turns as they were when the narrator failed outright (never throws: a date always saves). `label`
 * names the caller in the run log. The models that wrote the prose are kept apart from the lines' own writers.
 */
export async function narrateForSave(
  narrator: Model,
  turns: readonly Turn[],
  characters: readonly [Pick<Character, "name" | "persona" | "age">, Pick<Character, "name" | "persona" | "age">],
  venue: string | null | undefined,
  label: string,
  opts: { outside?: boolean } = {},
): Promise<{ turns: Turn[]; record: NarrationRecord }> {
  const used: Usage[] = [];
  const t0 = Date.now();
  const narratedBy = new Set<string>();
  const recording: Model = { complete: (m, o) => narrator.complete(m, { ...o, onModel: (id) => (narratedBy.add(id), o?.onModel?.(id)) }) };
  const done = await narrateDate(recording, turns, characters, venue, (u) => void used.push(u), opts).catch(soft(label, null));
  if (!done) return { turns: [...turns], record: { failed: true, of: turns.length } };
  return {
    turns: done.turns,
    record: {
      beats: done.narration.beats.filter(Boolean).length,
      of: turns.length,
      held: done.narration.held,
      worn: done.narration.worn,
      failed: done.narration.failed,
      ms: Date.now() - t0,
      usage: summarizeUsage(used, Math.ceil(turns.length / NARRATE_BATCH)),
      models: [...narratedBy],
    },
  };
}

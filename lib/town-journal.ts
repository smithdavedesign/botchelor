/**
 * The town's journal (~/.botchelor-wave/town-art-lab/SPEC-F-play.md, P2): everyone you have walked up to, newest first,
 * with where and on which day, and the first thing they said. Pure: the page keeps it in localStorage (JOURNAL_KEY) and
 * nowhere else, so where someone walked stays in their browser. Not a collection: nothing here counts people or says who
 * you haven't met.
 */

export const JOURNAL_KEY = "bz_town_journal";
export const JOURNAL_MAX = 200;

export type JournalEntry = {
  id: string;
  name: string;
  kind: "cast" | "local";
  /** The place's name where you met. */
  where: string;
  /** The day you met, as YYYY-MM-DD in your own clock. */
  day: string;
  /** The first thing they said to you. */
  line: string;
  portrait: string | null;
  hue: number;
};

const isEntry = (e: unknown): e is JournalEntry => {
  const x = e as Partial<JournalEntry> | null;

  return !!x && typeof x.id === "string" && typeof x.name === "string" && (x.kind === "cast" || x.kind === "local") && typeof x.where === "string" && typeof x.day === "string" && typeof x.line === "string" && typeof x.hue === "number";
};

/** The journal as kept, or an empty one for anything else. */
export function readJournal(raw: string | null): JournalEntry[] {
  try {
    const list: unknown = raw ? JSON.parse(raw) : [];

    return Array.isArray(list) ? list.filter(isEntry).slice(0, JOURNAL_MAX) : [];
  } catch {
    return [];
  }
}

/** Meeting someone: new ones go first; someone met before keeps the day and the first line they said. */
export function journalMeet(list: readonly JournalEntry[], e: JournalEntry): readonly JournalEntry[] {
  if (list.some((x) => x.id === e.id)) return list;

  return [e, ...list].slice(0, JOURNAL_MAX);
}

/** Forget my journal. */
export const journalForget = (): readonly JournalEntry[] => [];

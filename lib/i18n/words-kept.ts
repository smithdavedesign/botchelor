/**
 * The words client components show in the page's language, by the address of their file (lib/i18n/words-file.ts). They
 * aren't in the page: a browser fetches them once and keeps them (docs/i18n.md "How the words reach the browser").
 *
 * The server draws client components too, in a copy of the code of their own. What it has is on globalThis, where that
 * copy finds it, so nothing on the server ever waits for them.
 */
import type { Messages } from "./translate";

type Kept = Map<string, Messages | Promise<Messages>>;

// SAFETY: only this module writes this name, and only this map.
const shared = globalThis as typeof globalThis & { __botchelorWords?: Kept };
const kept: Kept = (shared.__botchelorWords ??= new Map());

/** On the server, once a language: `words` are what the page names as `path`. */
export function keepWords(path: string, words: Messages): void {
  kept.set(path, words);
}

const TRIES = 3;
/** Nothing on the page answers until its words are here, so an answer that hasn't begun by then isn't waited for. */
const ANSWER_MS = 6_000;
/** One that has begun gets longer: a slow phone reads it at its own pace. */
const READ_MS = 25_000;

/** One try at the words: null when the answer never comes, stops half way or isn't the words. */
async function ask(path: string): Promise<Messages | null> {
  const stop = new AbortController();
  let limit = setTimeout(() => stop.abort(), ANSWER_MS);

  try {
    // As the page's head asked for it (app/layout.tsx), so this is that same request.
    const res = await fetch(path, { signal: stop.signal });
    clearTimeout(limit);
    limit = setTimeout(() => stop.abort(), READ_MS);

    return res.ok ? await res.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(limit);
  }
}

/**
 * With none after three tries, what client components show is in English. It isn't what the server drew, so React draws
 * the page again; what server components say is still in the page's language.
 */
async function fetchWords(path: string): Promise<Messages> {
  for (let i = 0; i < TRIES; i++) {
    if (i) await new Promise((ok) => setTimeout(ok, i * 1_000));
    const words = await ask(path);

    if (words) return words;
  }

  return {};
}

/** The words at `path`: here already, or on their way. */
export function wordsAt(path: string): Messages | Promise<Messages> {
  const there = kept.get(path);

  if (there) return there;
  const coming = fetchWords(path);
  kept.set(path, coming);

  return coming;
}

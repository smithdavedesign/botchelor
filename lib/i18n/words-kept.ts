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

/** With none after three tries, what client components show is in English. The rest of the page stays as it came. */
async function fetchWords(path: string): Promise<Messages> {
  for (let i = 0; i < TRIES; i++) {
    if (i) await new Promise((ok) => setTimeout(ok, i * 1_000));

    try {
      // As the page's head asked for it (app/layout.tsx), so this is that same request.
      const res = await fetch(path);

      if (res.ok) return await res.json();
    } catch {
      // Offline, or cut off: asked again.
    }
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

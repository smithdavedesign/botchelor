/**
 * What somebody has written on the short form so far (app/import/BringForm.tsx), for a reload or a trip to make an
 * account: this tab only, and gone once it's sent.
 */
const KEPT_KEY = "bz_bring";

const SAID = ["name", "age", "pronouns", "who", "left_off", "call_you"] as const;

/** What each box says; `pronouns` is "" until they pick. */
export type Words = Record<(typeof SAID)[number], string>;

/** A box they write in. */
export type Box = Exclude<keyof Words, "pronouns">;

/** Words as they were sent, and the id they went with. */
export type Sent = { id: string; words: Words };

/**
 * `filled`: what an export or a paste put in the boxes, when one did. Anything else in them the person wrote. `pasted`:
 * it was a paste on the page itself (lib/import-paste.ts), not an export's character.
 */
type Kept = { words: Words; sent: Sent | null; filled: Words | null; pasted?: boolean };

export const BLANK: Words = { name: "", age: "", pronouns: "", who: "", left_off: "", call_you: "" };

export function wordsIn(form: HTMLFormElement): Words {
  const data = new FormData(form);
  const said = (box: keyof Words) => String(data.get(box) ?? "").trim();

  return { name: said("name"), age: said("age"), pronouns: said("pronouns"), who: said("who"), left_off: said("left_off"), call_you: said("call_you") };
}

export function kept(): Kept | null {
  try {
    const raw = sessionStorage.getItem(KEPT_KEY);
    const was: Partial<Kept> | null = raw ? JSON.parse(raw) : null;

    return was && { words: { ...BLANK, ...was.words }, sent: was.sent ?? null, filled: was.filled ? { ...BLANK, ...was.filled } : null, pasted: was.pasted === true };
  } catch {
    return null;
  }
}

export function keep(now: Kept | null) {
  try {
    if (now) sessionStorage.setItem(KEPT_KEY, JSON.stringify(now));
    else sessionStorage.removeItem(KEPT_KEY);
  } catch {
    // A private window: they'd write it again.
  }
}

/**
 * These words with the id they went with before, or a new one: pressed twice, or again after a lost answer or a reload,
 * they make one character.
 */
export function toSend(words: Words, before: Sent | null): Sent {
  return before && SAID.every((s) => before.words[s] === words[s]) ? before : { id: crypto.randomUUID(), words };
}

/**
 * A character from an export in the boxes, over what was there. For the same character, a box somebody filled in themselves
 * keeps their words. For another only what they're called stays, which no export has.
 */
export function filledOver(was: Kept, theirs: Words, same: boolean): Words {
  const pick = (box: keyof Words) => ((same || box === "call_you") && was.words[box] !== was.filled?.[box] && was.words[box]) || theirs[box];

  return { name: pick("name"), age: pick("age"), pronouns: pick("pronouns"), who: pick("who"), left_off: pick("left_off"), call_you: pick("call_you") };
}

/** The boxes after a paste, and what the paste itself put in them (`filled`): the rest the person wrote. */
type Pasted = { words: Words; filled: Words };

/**
 * A paste in the boxes (lib/import-paste.ts), over what was there: the words for each box, and which of them the paste
 * put there (`filled`). A box the paste has words for takes them, unless the person wrote their own there; a box it has
 * none for keeps what it had, so a chat pasted after a card adds where the two of them left off. For another character
 * the boxes start over, as they do for an export, and only what they're called stays.
 */
export function pastedOver(was: Kept, theirs: Words, same: boolean): Pasted {
  const typed = (box: keyof Words) => was.words[box] !== "" && was.words[box] !== (was.filled?.[box] ?? "");
  const kept = (box: keyof Words) => same || box === "call_you";
  // The same character by a fuller name keeps it: a chat only knows them by what they were called in it.
  const fuller = (box: keyof Words) => box === "name" && same && was.words.name.length > theirs.name.length;
  const word = (box: keyof Words) => (fuller(box) || (kept(box) && typed(box)) ? was.words[box] : theirs[box] || (kept(box) ? was.words[box] : ""));
  // What the person wrote stays theirs: the fill's record of that box is left as it was, so it still reads as written.
  const fill = (box: keyof Words) => (kept(box) && typed(box) ? (was.filled?.[box] ?? "") : word(box));
  const each = (of: (box: keyof Words) => string): Words => ({ name: of("name"), age: of("age"), pronouns: of("pronouns"), who: of("who"), left_off: of("left_off"), call_you: of("call_you") });

  return { words: each(word), filled: each(fill) };
}

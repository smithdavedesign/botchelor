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

/** `filled`: what an export put in the boxes, when one did. Anything else in them the person wrote. */
type Kept = { words: Words; sent: Sent | null; filled: Words | null };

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

    return was && { words: { ...BLANK, ...was.words }, sent: was.sent ?? null, filled: was.filled ? { ...BLANK, ...was.filled } : null };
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

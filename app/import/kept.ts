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

/** `filled`: an export filled the boxes, not the person. */
type Kept = { words: Words; sent: Sent | null; filled: boolean };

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

    return was && { words: { ...BLANK, ...was.words }, sent: was.sent ?? null, filled: was.filled === true };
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

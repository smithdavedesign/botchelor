/**
 * What somebody has written on the short form so far (app/import/BringForm.tsx), for a reload or a trip to make an
 * account: this tab only, and gone once it's sent.
 */
const KEPT_KEY = "bz_bring";

export const BOXES = ["name", "age", "who", "left_off", "call_you"] as const;

export type Box = (typeof BOXES)[number];

export type Words = Record<Box, string>;

/** Words as they were sent, and the id they went with. */
export type Sent = { id: string; words: Words };

type Kept = { words: Words; sent: Sent | null };

export const BLANK: Words = { name: "", age: "", who: "", left_off: "", call_you: "" };

export function wordsIn(form: HTMLFormElement): Words {
  const data = new FormData(form);
  const said = (box: Box) => String(data.get(box) ?? "").trim();

  return { name: said("name"), age: said("age"), who: said("who"), left_off: said("left_off"), call_you: said("call_you") };
}

export function kept(): Kept | null {
  try {
    const raw = sessionStorage.getItem(KEPT_KEY);
    const was: Partial<Kept> | null = raw ? JSON.parse(raw) : null;

    return was && { words: { ...BLANK, ...was.words }, sent: was.sent ?? null };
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
  return before && BOXES.every((b) => before.words[b] === words[b]) ? before : { id: crypto.randomUUID(), words };
}

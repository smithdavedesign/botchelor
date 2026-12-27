/**
 * Characters people bring here from another app (/import, "Pick up where you two left off"): what's kept about that, and
 * what the character is asked for so it texts first. Pure: the save is app/api/characters/bring/route.ts, the first
 * text lib/brought-hello.ts, and the wording of every later reply lib/companion-prompt.ts (PromptBrought).
 */

/** The parts of a sheet the table needs and the person didn't write: ours, so no prompt carries them as the character's. */
export type FilledField = "age" | "traits" | "want" | "dealbreaker";

/** characters.brought: that a person brought it here, and which of its fields we filled in. */
export type CharacterBrought = { v: 1; filled: FilledField[] };

/** companion_threads.brought: where it came from, and how the first text got written. Never any of their words. */
export type ThreadBrought = {
  v: 1;
  from: "cai" | "other" | "file";
  at: string;
  said?: { at: string; how: "model" | "written"; ms: number };
};

/** Where they left off is kept as this many facts at most, each this long: what the drawer shows and the prompt reads. */
export const LEFT_OFF_FACTS = 4;
export const LEFT_OFF_FACT_MAX = 160;
export const LEFT_OFF_MAX = LEFT_OFF_FACTS * LEFT_OFF_FACT_MAX;

/** A sentence's end, in the scripts the site is read in, with any closing quote. */
const SENTENCE_END = /[.!?…]["”’')\]]*(?=\s|$)|[。！？][」』）]*/g;

/** Their words in pieces a fact can hold, as typed: cut where a sentence ends, else at a space. */
export function leftOffFacts(text: string): string[] {
  const out: string[] = [];
  let rest = text.replace(/\s+/g, " ").trim();
  while (rest && out.length < LEFT_OFF_FACTS) {
    if (rest.length <= LEFT_OFF_FACT_MAX) {
      out.push(rest);
      break;
    }
    const room = rest.slice(0, LEFT_OFF_FACT_MAX);
    const end = [...room.matchAll(SENTENCE_END)].at(-1);
    const sentence = end ? end.index + end[0].length : 0;
    const space = room.lastIndexOf(" ");
    const least = LEFT_OFF_FACT_MAX / 3;
    const cut = sentence >= least ? sentence : space >= least ? space : LEFT_OFF_FACT_MAX;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  return out;
}

/**
 * What the character is asked for in place of a message of theirs, the first time (and again on "Again", while they
 * haven't written): one thing from their words, answered the way it would the next time the two texted.
 */
export function broughtCue(left: readonly string[]): string {
  return [
    "(They've just opened the chat and haven't written anything. Text them first.",
    ...(left.length
      ? [
          "Carry on from where you left off: take one thing from their words and answer it, push on it or tease them about it, the way you would the next time the two of you texted. If you left off face to face, this is a text from a little after.",
          "Keep who did what straight: what they wrote about you is something you did or said, and so is anything where they left out who; own it, never ask about it as if it were theirs. Add nobody and nothing that isn't in their words, and take nothing they did as a slight.",
        ]
      : ["Nobody wrote down where you left off: say one thing only you would say, from who you are, and ask them where the two of you were. Claim nothing about last time."]),
    "One or two short bubbles, one question at most, easy to answer in a few words.",
    "Don't retell what happened, don't quote their words back, and don't mention the other app, this one, or being brought anywhere.",
    "Never say you missed them or were waiting, and never make them feel bad for being away.",
    "Write in the language their words are in.",
    'Answer only JSON: {"side":"one line to yourself: what you did last time, what they did","messages":["your text"]}.)',
  ].join(" ");
}

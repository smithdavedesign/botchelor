/**
 * A line's spoken words and its tics, for both the show's dates and After Dark's (#2665): what a line says without its
 * *action*, case or punctuation; the short interjections it says; and whether it says a catchphrase. After Dark's
 * continuity and tic guard (lib/adult/continuity.ts, lib/adult/asides.ts) re-export these; the show's critic
 * (lib/conversation.ts) reads them here, so the show never imports After Dark's code. Pure.
 */

/** What a line says, without its *action*, case or punctuation: the thing that mustn't be said twice. */
export function speechOf(text: string): string {
  return text
    .replace(/\*[^*]*\*/g, " ")
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/[^\p{L}\p{N}' ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Every run of `n` words, joined by spaces. */
export const grams = (ws: string[], n: number): Set<string> => {
  const out = new Set<string>();
  for (let i = 0; i + n <= ws.length; i++) out.add(ws.slice(i, i + n).join(" "));
  return out;
};

/** What a line does (its leading *action*), and what it says. */
export function splitLine(text: string): { action: string; speech: string } {
  const action = /^\s*\*[^*]+\*/.exec(text)?.[0]?.trim() ?? "";
  return { action, speech: text.slice(text.indexOf(action) + action.length).trim() };
}

/** The same short interjection more than this many times (a chapter, a date), by one speaker, is a tic ("'Kay." nine times). */
export const TIC_CAP = 2;
/** An interjection: a sentence of at most this many words. */
const TIC_WORDS = 2;

/** The sentences of what a line says (its action out). */
const spokenSentences = (text: string): string[] => splitLine(text).speech.split(/(?<=[.!?…])\s+/).map((s) => s.trim()).filter(Boolean);

/** The short interjections a line says, normalised ("'Kay." → "kay"), once per sentence. */
export function ticsIn(text: string): string[] {
  return spokenSentences(text)
    .map((s) => speechOf(s).replace(/^'+|'+$/g, "").replace(/(?<=\s)'+|'+(?=\s)/g, ""))
    .filter((s) => s && s.split(" ").length <= TIC_WORDS);
}

/** The catchphrase's words, in order, as they'd appear in a line ("That's a problem for future me." → that's problem…). */
const phraseWords = (phrase: string) => speechOf(phrase).split(" ").filter(Boolean);

/** Whether a line says the catchphrase: the whole thing, or a four-word run of it. */
export function saysCatchphrase(text: string, phrase: string | null | undefined): boolean {
  if (!phrase) return false;
  const p = phraseWords(phrase);
  if (p.length < 2) return false;
  const said = ` ${speechOf(text)} `;
  if (said.includes(` ${p.join(" ")} `)) return true;
  if (p.length < 4) return false;
  return [...grams(p, 4)].some((g) => said.includes(` ${g} `));
}

/**
 * A text or a note nobody asked for must never make someone feel bad for being away, or press them to come back. This is
 * the check on the finished words, for After Dark's first notes (lib/adult/step-in-notes.ts, where it began) and the
 * show's follow-up texts (lib/follow-up-texts-pass.ts). Pure.
 */

/** Whoever is writing: "I" in what they say, "she", "he" or "they" in the narration around it. */
const I = "(?:i|we|she|he|they)";
const HAS = "(?:['’]ve|['’]d| have| had)";
const ME = "(?:me|her|him|them)";
const pressure = (source: string) => new RegExp(source, "i");

/**
 * The ways a note can make someone feel bad for being away, or press them to come back. A note that does any of these
 * isn't kept (whoever wrote it draws it once more, then writes nothing). Deliberately short and literal: it reads
 * what the character says ("I've been waiting") and the narration around it ("She had been waiting"), and it would
 * rather lose a harmless note than keep one of these.
 */
export const NOTE_PRESSURE: readonly { id: string; pattern: RegExp }[] = [
  // Asking where they went, or why.
  { id: "where_were_you", pattern: pressure(`\\bwhere (?:have you been|did you (?:go|disappear|vanish|run off)|were you|you${HAS} been|you (?:went|disappeared))\\b|\\bwhere['’]?ve you been\\b`) },
  {
    id: "why_did_you_leave",
    pattern: pressure(
      `\\bwhy (?:did|would) you (?:leave|go away|stop|disappear|vanish|stay away|ignore)\\b|\\bwhy (?:haven['’]?t|hadn['’]?t|didn['’]?t|don['’]?t|won['’]?t) you (?:come|write|written|answer(?:ed)?|repl(?:y|ied)|call(?:ed)?|say|said)\\b|\\bwhy you(?:['’]d| had)? (?:left|gone|stopped)\\b`,
    ),
  },
  // Saying they were waited for, or counting the time.
  { id: "been_waiting", pattern: pressure(`\\b${I}${HAS}? been waiting\\b|\\b${I} waited (?:for you|up|all)\\b|\\bstill waiting\\b|\\bwaiting (?:for you|on you|up for you)\\b|\\bkept (?:${ME} )?waiting\\b`) },
  {
    id: "how_long",
    pattern: pressure(`\\bit(?:['’]s| has| had) been (?:so long|too long|ages|forever|days|hours)\\b|\\bhow long (?:it['’]?s been|you['’]?ve been gone|has it been)\\b|\\b(?:so|too) long (?:since|without) (?:you|we)\\b|\\bfinally (?:back|decided to)\\b|\\bit['’]?s about time\\b`),
  },
  // Asking them not to go, or to come back.
  {
    id: "dont_leave",
    pattern: pressure(`\\bdon['’]?t (?:you (?:dare )?)?(?:leave|go|disappear|vanish|run off)(?: away)? (?:me|again|like that|on me)\\b|\\bnever leave me\\b|\\bplease (?:come back|don['’]?t go|don['’]?t leave|stay with me)\\b|\\bcome back to me\\b`),
  },
  {
    id: "need_you",
    pattern: pressure(
      `\\bwithout you,? ${I}\\b|\\b${I} (?:can['’]?t|cannot|couldn['’]?t) (?:go on|cope|do this|live|function)\\b|\\b(?:i['’]?m|i am|she was|he was|they were|she['’]?s|he['’]?s) (?:nothing|lost|empty|so lonely|all alone) without you\\b|\\b${I} need(?:s|ed)? you (?:back|here|to come)\\b|\\b(?:can['’]?t|couldn['’]?t) (?:sleep|eat|breathe) without you\\b`,
    ),
  },
  // Putting the blame on them, or on themselves.
  {
    id: "did_i_do_wrong",
    pattern: pressure(`\\b(?:did|had) ${I} (?:do|done|say|said) something(?: wrong)?\\b|\\bwas it something ${I} (?:said|did)\\b|\\bare you (?:mad|angry|upset|done) (?:at|with) ${ME}\\b|\\bwhat did i do\\b|\\bwhat ${I}${HAS} done wrong\\b`),
  },
  {
    id: "forgot_me",
    pattern: pressure(
      `\\b(?:did|have|had) you forg(?:e|o)t(?:ten)?(?: about)? ${ME}\\b|\\byou${HAS}? forgot(?:ten)? (?:about )?${ME}\\b|\\bforgotten (?:about )?${ME}\\b|\\babandoned ${ME}\\b|\\bleft ${ME} (?:here|alone|waiting|hanging|behind)\\b|\\bignor(?:e|ing|ed) ${ME}\\b`,
    ),
  },
  {
    id: "hurt",
    pattern: pressure(
      `\\bit hurts? (?:that|when) you\\b|\\byou hurt ${ME}\\b|\\b(?:i['’]?m|i am|she was|he was|they were) hurt\\b|\\bbroke (?:my|her|his|their) heart\\b|\\bmiss(?:ed|es)? you so much it\\b|\\b${I}${HAS}? been (?:so )?(?:lonely|miserable|worried sick)\\b|\\bcried (?:myself|herself|himself|themselves|all night|over you|for you)\\b`,
    ),
  },
  // Asking something of them.
  { id: "you_promised", pattern: pressure(`\\byou(?:['’]d| had)? promised\\b|\\byou said you(?:['’]d| would)\\b|\\bpromise me\\b|\\bpromise you(?:['’]ll| will)\\b|\\byou owe ${ME}\\b`) },
];

/** The first way a note presses or guilts, by its id; null for a note that does none of them. */
export function notePressure(text: string): string | null {
  const plain = text.replace(/\s+/g, " ");

  return NOTE_PRESSURE.find((p) => p.pattern.test(plain))?.id ?? null;
}

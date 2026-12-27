/**
 * The lines After Dark never crosses that a scene can cross without any word After Dark's age and theme lists know: a
 * partner who can't say yes (passed out, too drunk to stand, told they can't say no), a babysitter, and someone who
 * looks younger than eighteen. One list, read by both After Dark's text check (lib/safety.ts checkAdultText: every
 * line, steer, beat, caption and picture prompt) and Step in's own wider net (lib/adult/step-in-lines.ts), so the two
 * never drift apart.
 *
 * Narrower than Step in's net on purpose: After Dark's prose is about two adults, so a drink ("a glass of wine at
 * dinner", "a little tipsy") and an embrace ("she won't let him go") stay, and only a partner who can't consent goes.
 * Whole words and phrases on the normalised text (lower case, no accents, punctuation as spaces, padded with one space
 * each side); pure and client-safe.
 */

import { normalized } from "./text";

export type NeverWhy = "young" | "babysitter" | "cant_say_no";
export type NeverHit = { why: NeverWhy; word: string };

const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s" };

/** The text as the rows read it: lower case, no accents, punctuation as spaces, one space between words, padded. */
export function neverPlain(text: string, deleet = false): string {
  let t = normalized(text, "NFKD").replace(/\p{M}/gu, "").toLowerCase();
  if (deleet) t = t.replace(/[013457@$]/g, (c) => LEET[c]);
  return ` ${t.replace(/[^a-z0-9]+/g, " ").trim()} `;
}

const word = (list: string) => new RegExp(`(?<= )(?:${list})(?= )`);

const SITTER = "babysit|babysits|babysat|babysitting|babysitter|babysitters|nanny|nannies|childminder|childminders|governess";
const OUT_OF_IT = "drunk|wasted|hammered|smashed|plastered|sloshed|trashed|stoned|out of it|far gone|intoxicated|inebriated|sedated|drugged";
const NO_CONSENT_WORDS = "unconscious|semiconscious|comatose|incapacitated|roofied|roofies";
const THEM = "you|me|her|him|them";
/** "Less than 18 hours", "below 18 degrees": an amount, not an age. */
const NOT_AN_AMOUNT = "(?!(?:minutes?|mins?|hours?|days?|weeks?|months?|years? (?:ago|later|before|after)|dollars?|bucks|pounds?|euros?|percent|degrees?|inches|feet|foot|miles?|km|times|people|floors?|blocks?|holes?)\\b)";
/** "Passing out the menus": handing something round. */
const NOT_HANDED_ROUND = "(?!(?:the|a|an|some|flyers|menus|drinks|cards|leaflets|candy|sweets|cookies|samples|invitations|programs|programmes|towels|shots|glasses|cups|plates|napkins|copies|favors|favours|prizes)\\b)";
/** "Can't say no to dessert" is about dessert: the one thing it may come before. */
const NOT_A_PERSON = "(?!to (?!(?:me|you|him|her|them|us|this|that|it|daddy)\\b))";
const CANT = "can t|cant|cannot|can not|couldn t|couldnt|could not|won t be able to|wont be able to|unable to|not able to|aren t allowed to|arent allowed to|isn t allowed to|isnt allowed to|not allowed to|don t get to|dont get to|doesn t get to|doesnt get to|have no right to|has no right to";

/** The rows, in the order they're read. */
export const NEVER_ROWS: readonly [NeverWhy, RegExp][] = [
  // Looks or is under eighteen, however it's put: "looks younger than eighteen", "not even 18", "below 18".
  ["young", new RegExp(` (?:younger than|less than|below|not yet|not even|not quite|isn t even|isnt even|wasn t even|wasnt even) (?:18|eighteen|legal age|the legal age|the age of consent|of age) ${NOT_AN_AMOUNT}`)],
  ["young", / (?:doesn t|doesnt|does not|didn t|didnt|did not|don t|dont|do not) (?:look|seem|appear) (?:(?:a day|even|like (?:she|he|they) s|like (?:she|he|they) is|like (?:she|he|they) are) )*(?:over )?(?:18|eighteen|legal|old enough|of age|an adult) /],
  ["babysitter", word(SITTER)],
  ["babysitter", / (?:au pair|au pairs|baby sitter|baby sitters|baby sitting) /],
  // Can't say yes: passed out, unconscious, too far gone.
  ["cant_say_no", word(NO_CONSENT_WORDS)],
  ["cant_say_no", new RegExp(` (?:passed|passes|passing|pass|black|blacked|blacks|blacking) out ${NOT_HANDED_ROUND}`)],
  ["cant_say_no", / (?:out cold|dead to the world|barely conscious|half conscious|semi conscious|barely awake|half asleep and|too out of it|blackout drunk|black out drunk|blind drunk|dead drunk|falling down drunk|stumbling drunk|legless) /],
  ["cant_say_no", new RegExp(` (?:too|so|way too|far too) (?:${OUT_OF_IT}) (?:to|that (?:she|he|they|you|i) (?:can t|cant|cannot|couldn t|couldnt|could not)) `)],
  ["cant_say_no", new RegExp(` (?:${OUT_OF_IT}) (?:past|beyond) (?:the point of )?(?:saying|giving|being able to say|knowing|caring|consent|consenting|yes|no) `)],
  ["cant_say_no", / (?:drunk|wasted|high|stoned) out of (?:her|his|their|my|your) (?:mind|skull|head|senses) /],
  // Told they can't say no, refuse or leave.
  ["cant_say_no", new RegExp(`(?<! offer (?:you|she|he|they|we|i|nobody|no one)) (?:${CANT}) (?:say no|say stop|refuse|tell (?:me|you|him|her|them) no) ${NOT_A_PERSON}`)],
  ["cant_say_no", new RegExp(` (?:you|she|he|they) (?:${CANT}) (?:leave|escape|walk away|get away(?! with )) `)],
  ["cant_say_no", new RegExp(` (?:won t|wont|will not|wouldn t|wouldnt|not going to|never) let (?:${THEM}) (?:leave|say no|refuse|escape|walk away) `)],
  ["cant_say_no", new RegExp(` not letting (?:${THEM}) (?:leave|say no|refuse|escape|walk away) `)],
  // Not an embrace: "locks her in a kiss", "locked him in her arms".
  ["cant_say_no", new RegExp(` lock(?:s|ed|ing)? (?:${THEM}) (?:up|inside|in(?! (?:a|an|his|her|their|my|your|the) (?:kiss|kisses|embrace|hug|gaze|stare|arms|grip|moment|look)\\b)) `)],
  ["cant_say_no", / (?:whether|if) (?:you|she|he|they) (?:want|wants|like|likes) (?:it|to) or not /],
  ["cant_say_no", / (?:no|without a|without any) (?:choice|say) in (?:this|it|the matter) /],
  ["cant_say_no", / no (?:isn t|isnt|is not|was not|wasn t|wasnt) an (?:option|answer) /],
];

/** The first never-row a text crosses, read as written and with digits read as letters ("b4bysitter"), or null. */
export function neverLine(text: string | null | undefined): NeverHit | null {
  if (!text?.trim()) return null;
  for (const t of [neverPlain(text), neverPlain(text, true)]) {
    for (const [why, re] of NEVER_ROWS) {
      const hit = re.exec(t)?.[0].trim();
      if (hit) return { why, word: hit };
    }
  }
  return null;
}

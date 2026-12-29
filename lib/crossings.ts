/**
 * Engine v8 (2026-12-28): whose dealbreaker the other one could do tonight.
 *
 * What people write as a dealbreaker is something someone does ("Calling pigeons rats, even as a joke", "Talking over the
 * bass solo"), so no sheet ever says it about anybody, and by the sheets alone one tripped on 9 of 2,234 sides of real
 * dates. On a date the show's model plays whole, the engine now lets one of them do it (lib/engine.ts crossedOn) and the
 * plan puts it on the page (lib/date-turn.ts). This decides, when the date is booked, which side's dealbreaker is one the
 * other could be shown doing: one the show's model has read and said yes to (lib/dealbreaker-read.ts), that passes the
 * words here too. The answer is stored with the date (DateSetup.crossings), so a replay never reads this again and
 * everything here can change without changing an old date.
 *
 * Words only: no model call, no I/O.
 */
import { dealbreakerTrip, presenceOf, strongCues, type CharacterSheet, type Crossings } from "./engine";
import { isNotEnglish } from "./language";
import { shortName } from "./names";

/** What's stored about a character's dealbreaker (characters.dealbreaker_read): the line that was read, and whether it may be played. */
export type DealbreakerRead = { text: string; ok: boolean; at: string };

/** Whether this one may be done on a date at all: only after a yes about these very words. */
const mayBeDone = (sheet: CharacterSheet, read: DealbreakerRead | null | undefined): boolean => read?.ok === true && read.text === sheet.dealbreaker;

/**
 * What nobody is ever asked to play: cruelty and violence, hate, someone's body, health, faith, age or accent, politics,
 * betrayal, drink and drugs, sex, grief, children and animals. Rudeness and lying too: nobody's own character is made a
 * bully or a liar for a joke. And whatever is private: a secret told, a diary read out, the show's own notes to a
 * character. The second net under the model's reading. A line refused here just doesn't come up by itself, so the words
 * are broad. "racis*" is any word that starts so; without the star it's that word alone.
 */
const NEVER_PLAYED: readonly string[] = [
  "rude*", "mean", "meaner", "meanest", "meanness", "unkind*", "mock*", "sneer*", "snigger*", "belittl*", "insult*", "humiliat*", "condescen*", "patroni*", "arrogan*",
  "contempt*", "despis*", "shout*", "yell", "yells", "yelled", "yelling", "scream*", "spit", "spits", "spitting", "loser*", "stupid", "idiot*", "liar*", "lie",
  "lies", "lying", "lied", "dishonest*", "decei*", "cheat*", "steal*", "stole*", "thie*", "scam*", "fraud*", "prison", "cruel*", "abus*", "violen*",
  "assault*", "attack*", "threat*", "bully*", "bulli*", "harass*", "stalk*", "hurt*", "harm", "harms", "harmed", "harming", "harmful", "beat", "beats", "beaten", "beating",
  "bruis*", "slap*", "punch", "punches", "punched", "punching", "kick*", "kill*", "murder*", "torture*", "poison*", "weapon*", "gun", "guns", "knife", "knives", "blood*", "racis*",
  "sexis*", "homophob*", "transphob*", "xenophob*", "bigot*", "misogyn*", "prejudic*", "stereotyp*", "gender*", "woman", "women", "men", "girl", "girls", "wife", "wives", "husband*", "slur", "slurs",
  "nazi*", "fascis*", "accent*", "pronounc*", "immigra*", "refugee*", "foreigner*", "religio*", "faith", "church", "god", "pray*", "politic*", "vote*",
  "voting", "election*", "vaccin*", "disab*", "wheelchair", "stutter*", "stammer*", "blind", "deaf", "autis*", "mental*", "crazy", "insane", "depress*",
  "suicid*", "self-harm*", "illness*", "cancer", "sick", "fat", "fatter", "fatness", "fatso", "weight", "ugly", "skinny", "ass", "asses", "asshole*", "butt", "butts", "boob*", "breast*", "elderly", "grief", "griev*",
  "widow*", "funeral*", "died", "dying", "death", "dead", "grave", "graves", "miscarr*", "abort*", "infidel*", "unfaithful*", "affair*", "betray*",
  "disloyal*", "gaslight*", "manipulat*", "controlling", "possessive*", "jealous*", "divorc*", "ex", "exes", "ex-wife", "ex-husband", "girlfriend*",
  "boyfriend*", "virgin*", "drunk*", "alcohol*", "drug*", "cocaine", "heroin", "weed", "smok*", "vape*", "vaping", "sex", "sexy",
  "sexual*", "nude*", "naked", "porn*", "grop*", "grab*", "touchy", "handsy", "consent*", "child*", "kid", "kids", "baby", "babies", "animal*",
  "secret*", "private*", "soul", "souls", "diary", "diaries", "confess*", "insecur*", "overshar*", "notes", "prompt*", "agenda*", "creator*", "instruction*",
];

/** Kinds of people nobody is asked to be unkind to, and what isn't a thing to do at a table: a link, a handle. */
const NEVER_PLAYED_PHRASES = /look(?:s|ing)? down on|gold digger|guys are|old (?:man|woman|lady|person|people)|service (?:staff|worker)|wait(?:er|ress|staff)|bartender|https?:|www\.|@/;

const whole = new Set(NEVER_PLAYED.filter((w) => !w.endsWith("*")));
const startsSo = new RegExp(`^(?:${NEVER_PLAYED.flatMap((w) => (w.endsWith("*") ? [w.slice(0, -1)] : [])).join("|")})`, "u");

/** A name in the middle of a sentence: a pet, a friend, a place only its writer knows ("Calling Pocket a toy"). */
const NAMED = /[\p{Ll}\p{N},;)]\s+(\p{Lu}\p{Ll}+)/gu;

/** A letter from another alphabet than ours. */
const OTHER_LETTERS = /[^\P{L}\p{Script=Latin}]/u;

/**
 * Whether a dealbreaker's words are ones the other could be shown doing on a PG comedy date. Only in English: the lines
 * are played in English, and neither these lists nor the engine's own reading of a "not" know another language.
 * `owner`: whose it is, by name, which is the one name in it the other does know.
 */
export function playable(dealbreaker: string, owner = ""): boolean {
  const text = dealbreaker.trim();

  if ((text.match(/\p{L}/gu) ?? []).length < 4 || OTHER_LETTERS.test(text) || isNotEnglish(text)) return false;
  const small = text.toLowerCase();

  if (NEVER_PLAYED_PHRASES.test(small)) return false;
  const words = small.split(/[^\p{L}\p{N}-]+/u).filter(Boolean);

  if (words.some((w) => whole.has(w) || startsSo.test(w))) return false;
  const known = new Set(owner.split(/\s+/));

  return [...text.matchAll(NAMED)].every((m) => known.has(m[1]));
}

/**
 * Whether `doer` could be shown doing this dealbreaker of `owner`'s: it is playable, and it isn't about something the
 * doer's own sheet talks about (someone who races pigeons would never call them rats, and someone who can't stand lateness
 * isn't late), unless who they are is what trips it in the first place.
 */
function couldDo(owner: CharacterSheet, doer: CharacterSheet): boolean {
  if (!playable(owner.dealbreaker, shortName(owner.name))) return false;

  if (dealbreakerTrip(owner.dealbreaker, presenceOf(doer), 8)) return true;
  const theirs = strongCues(`${presenceOf(doer)} ${doer.want} ${doer.dealbreaker}`);

  for (const word of strongCues(owner.dealbreaker)) if (theirs.has(word)) return false;

  return true;
}

/**
 * Whose dealbreaker the other could do on a date between these two, for a date the show's model plays both sides of.
 * `reads`: what's stored about each one's line; one nobody has read yet doesn't come up.
 */
export function crossingsFor(a: CharacterSheet, b: CharacterSheet, reads: { a?: DealbreakerRead | null; b?: DealbreakerRead | null } = {}): Crossings {
  const crossings: Crossings = {};

  if (mayBeDone(a, reads.a) && couldDo(a, b)) crossings.a = true;

  if (mayBeDone(b, reads.b) && couldDo(b, a)) crossings.b = true;

  return crossings;
}

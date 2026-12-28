/**
 * Engine v8 (2026-12-28): whose dealbreaker the other one could do tonight.
 *
 * What people write as a dealbreaker is something someone does ("Calling pigeons rats, even as a joke", "Talking over the
 * bass solo"), so no sheet ever says it about anybody, and by the sheets alone one tripped on 9 of 2,234 sides of real
 * dates. On a date the show's model plays whole, the engine now lets one of them do it (lib/engine.ts crossedOn) and the
 * plan puts it on the page (lib/date-turn.ts). This decides, when the date is booked, which side's dealbreaker is one the
 * other could be shown doing. The answer is stored with the date (DateSetup.crossings), so a replay never reads this again
 * and the lists here can change without changing an old date.
 *
 * Words only: no model call, no I/O.
 */
import { dealbreakerTrip, presenceOf, strongCues, type CharacterSheet, type Crossings } from "./engine";
import { shortName } from "./names";

/**
 * What nobody is ever asked to play, in the show's languages: cruelty and violence, hate, someone's body, health, faith,
 * age or accent, politics, betrayal, drink and drugs, sex, grief, children and animals. Rudeness and lying too: nobody's
 * own character is made a bully or a liar for a joke. A miss here costs nothing (that dealbreaker just doesn't come up by
 * itself), so the words are broad. "racis*" is any word that starts so; without the star it's that word alone.
 */
const NEVER_PLAYED: readonly string[] = [
  // English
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
  // Spanish and Portuguese
  "crueldad*", "maltrat*", "golpe*", "machis*", "homofob*", "homofób*", "xenofob*", "xenófob*", "grosser*", "groser*", "menti*", "mient*", "acento", "sotaque",
  "política*", "infiel*", "engaña*", "traici*", "traiç*", "droga*", "borrach*", "bêbad*", "álcool", "fumar", "fuma", "sexo", "niño*", "niña*", "criança*",
  "muert*", "morte", "duelo", "luto", "gord*", "celos*", "ciúme*", "ciume*",
  // French
  "cruauté*", "cruaute*", "maltrait*", "frapp*", "impoli*", "mensong*", "menteu*", "infidél*", "trahi*", "drogue*", "ivre*", "alcool*", "fume", "sexe",
  "enfant*", "animaux", "mort", "deuil", "gros", "grosse", "jalou*",
  // German
  "grausam*", "missbrauch*", "gewalt*", "schlag*", "schläg*", "rassis*", "unhöflich*", "lüge*", "lügt", "akzent", "untreu*", "fremdgeh*", "betrüg*", "betrug*",
  "verrat*", "droge*", "betrunken*", "alkohol*", "rauch*", "kinder*", "tier", "tiere", "tieren", "tod", "trauer*", "dick*", "eifersücht*",
  // Indonesian
  "kejam*", "kekejaman", "kekerasan", "memukul", "rasis*", "seksis*", "kasar", "bohong*", "berbohong", "aksen", "logat", "agama", "selingkuh*", "khianat*",
  "narkoba", "mabuk", "merokok", "rokok", "seks", "anak", "hewan", "binatang", "mati", "duka", "gemuk", "cemburu",
];
/** The same in Japanese and Korean, which put no spaces between words. */
const NEVER_PLAYED_CJK =
  /残酷|虐待|暴力|殴|叩|差別|人種|訛り|なまり|宗教|政治|選挙|浮気|不倫|裏切|嘘|うそ|失礼|薬物|麻薬|酔っ|酒癖|アルコール|タバコ|煙草|喫煙|性的|セックス|子供|子ども|動物|死|喪|太っ|デブ|嫉妬|病気|障害|잔인|학대|폭력|때리|차별|인종|사투리|억양|종교|정치|선거|바람피|불륜|배신|거짓말|무례|마약|술주정|취해|취한|알코올|담배|흡연|성적|섹스|아이들|어린이|동물|죽|장례|뚱뚱|질투|병|장애/;
/** Kinds of people nobody is asked to be unkind to, and what isn't a thing to do at a table: a link, a handle. */
const NEVER_PLAYED_PHRASES = /look(?:s|ing)? down on|gold digger|guys are|old (?:man|woman|lady|person|people)|service (?:staff|worker)|wait(?:er|ress|staff)|bartender|https?:|www\.|@/;

const whole = new Set(NEVER_PLAYED.filter((w) => !w.endsWith("*")));
const startsSo = new RegExp(`^(?:${NEVER_PLAYED.filter((w) => w.endsWith("*")).map((w) => w.slice(0, -1)).join("|")})`, "u");

/** A name in the middle of a sentence: a pet, a friend, a place only its writer knows ("Calling Pocket a toy"). */
const NAMED = /[\p{Ll}\p{N},;)]\s+(\p{Lu}\p{Ll}+)/gu;
/** Written in English, where a capital means a name (German gives every noun one). */
const ENGLISH = /\b(?:the|an?|who|and|or|of|to|anyone|people|in|it)\b/i;

/**
 * Whether a dealbreaker is one the other could be shown doing on a PG comedy date. `owner`: whose it is, by name, which is
 * the one name in it the other does know.
 */
export function playable(dealbreaker: string, owner = ""): boolean {
  const text = dealbreaker.trim();
  if ((text.match(/\p{L}/gu) ?? []).length < 4) return false;
  const small = text.toLowerCase();
  if (NEVER_PLAYED_CJK.test(small) || NEVER_PLAYED_PHRASES.test(small)) return false;
  const words = small.split(/[^\p{L}\p{N}-]+/u).filter(Boolean);
  if (words.some((w) => whole.has(w) || startsSo.test(w))) return false;
  const known = new Set(owner.split(/\s+/));
  return !ENGLISH.test(small) || [...text.matchAll(NAMED)].every((m) => known.has(m[1]));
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

/** Whose dealbreaker the other could do on a date between these two, for a date the show's model plays both sides of. */
export function crossingsFor(a: CharacterSheet, b: CharacterSheet): Crossings {
  return { ...(couldDo(a, b) ? { a: true as const } : {}), ...(couldDo(b, a) ? { b: true as const } : {}) };
}

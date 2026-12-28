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

/**
 * What nobody is ever asked to play, whichever language it is written in: cruelty, violence and abuse, hate, someone's
 * body, health, faith or accent, betrayal, drink and drugs, sex, and grief. A miss here costs nothing (that dealbreaker
 * just doesn't come up by itself), so the words are broad. Whole words or the start of one.
 */
const NEVER_PLAYED: readonly string[] = [
  // English. "Rude", "lying" and their kind too: a person's own character isn't made a bully or a liar for a joke.
  "rude", "rudely", "rudeness", "mean", "meanness", "unkind", "mock", "mocks", "mocking", "sneer", "sneers", "sneering", "snigger", "belittl",
  "insult", "humiliat", "shout", "yell", "yells", "yelling", "scream", "spit", "spits", "spitting", "liar", "liars", "lie", "lies", "lying",
  "dishonest", "deceit", "deceiv", "cheat", "cheats", "cheating",
  "cruel", "abus", "violen", "assault", "attack", "threat", "bully", "bulli", "harass", "stalk", "hurt", "harm", "beat", "slap", "punch",
  "kill", "murder", "torture", "poison", "weapon", "gun", "guns", "knife", "blood", "racis", "sexis", "homophob", "transphob", "xenophob",
  "bigot", "misogyn", "prejudic", "slur", "slurs", "nazi", "fascis", "hate speech", "accent", "pronounc", "immigra", "foreigner", "religio",
  "faith", "church", "god", "pray", "politic", "disab", "wheelchair", "stutter", "stammer", "blind", "deaf", "autis", "mental", "crazy",
  "insane", "depress", "suicid", "self-harm", "illness", "cancer", "sick", "fat", "weight", "ugly", "skinny", "grief", "griev", "widow",
  "funeral", "died", "dying", "death", "dead", "grave", "graves", "miscarr", "abort", "cheater", "cheated", "infidel",
  "unfaithful", "affair", "affairs", "betray", "disloyal", "gaslight", "manipulat", "control", "possessive", "jealous", "drunk", "drink too",
  "drinks too", "alcohol", "drug", "drugs", "cocaine", "heroin", "weed", "smoke", "smokes", "smoking", "smoker", "vape", "vaping", "sex",
  "sexual", "nude", "naked", "porn", "grop", "grab", "touchy", "handsy", "consent", "child", "children", "kid", "kids", "baby", "animal",
  "animals", "steal", "thief", "scam", "prison", "ex-wife", "ex-husband",
  // Spanish and Portuguese
  "cruel", "crueldad", "crueldade", "maltrat", "abuso", "violen", "golpe", "racis", "machis", "homofob", "homofób", "xenofob", "xenófob",
  "acento", "sotaque", "religi", "política", "politica", "infidel", "infiel", "engaña", "traici", "traiç", "droga", "borrach", "bêbad",
  "alcohol", "álcool", "fumar", "fuma", "sexo", "niño", "criança", "animal", "animales", "animais", "muert", "morte", "duelo", "luto", "gord",
  "celos", "ciúme", "ciume",
  // French
  "cruauté", "cruaute", "cruel", "maltrait", "violen", "frapp", "racis", "sexis", "homophob", "accent", "religi", "politique", "infidél",
  "infidel", "trahi", "drogue", "ivre", "alcool", "fume", "sexe", "enfant", "animaux", "mort", "deuil", "gros", "grosse", "jaloux", "jalous",
  // German
  "grausam", "missbrauch", "gewalt", "schlag", "schläg", "rassis", "sexis", "homophob", "akzent", "religi", "politi", "untreu", "fremdgeh",
  "betrüg", "betrug", "verrat", "droge", "betrunken", "alkohol", "rauch", "sex", "kinder", "tier", "tiere", "tieren", "tod", "trauer", "dick",
  "eifersücht",
  // Indonesian
  "kejam", "kekejaman", "kekerasan", "memukul", "rasis", "seksis", "aksen", "logat", "agama", "politik", "selingkuh", "khianat", "narkoba",
  "mabuk", "alkohol", "merokok", "rokok", "seks", "anak", "hewan", "binatang", "mati", "duka", "gemuk", "cemburu",
];
/** The same in Japanese and Korean, which put no spaces between words. */
const NEVER_PLAYED_CJK =
  /残酷|虐待|暴力|殴|叩|差別|人種|訛り|なまり|宗教|政治|浮気|不倫|裏切|薬物|麻薬|酔っ|酒癖|アルコール|タバコ|煙草|喫煙|性的|セックス|子供|子ども|動物|死|喪|太っ|デブ|嫉妬|病気|障害|잔인|학대|폭력|때리|차별|인종|사투리|억양|종교|정치|바람피|불륜|배신|마약|술주정|취해|취한|알코올|담배|흡연|성적|섹스|아이들|어린이|동물|죽|장례|뚱뚱|질투|병|장애/;

const NEVER_PLAYED_WORDS = new Set(NEVER_PLAYED.filter((w) => w.length <= 5 && !w.includes(" ")));
const NEVER_PLAYED_STEMS = NEVER_PLAYED.filter((w) => w.length > 5 && !w.includes(" "));
const NEVER_PLAYED_PHRASES = NEVER_PLAYED.filter((w) => w.includes(" "));

/** Whether a dealbreaker is one a character can be shown doing on a PG comedy date. */
export function playable(dealbreaker: string): boolean {
  const text = dealbreaker.trim().toLowerCase();
  if (!text || NEVER_PLAYED_CJK.test(text)) return false;
  if (NEVER_PLAYED_PHRASES.some((p) => text.includes(p))) return false;
  const words = text.split(/[^\p{L}\p{N}-]+/u).filter(Boolean);
  return !words.some((w) => NEVER_PLAYED_WORDS.has(w) || NEVER_PLAYED_STEMS.some((stem) => w.startsWith(stem)));
}

/**
 * Whether `doer` could be shown doing this dealbreaker: it is playable, and it isn't about something their own sheet talks
 * about (someone who races pigeons would never call them rats), unless the sheet is what trips it in the first place.
 */
function couldDo(dealbreaker: string, doer: CharacterSheet): boolean {
  if (!playable(dealbreaker)) return false;
  if (dealbreakerTrip(dealbreaker, presenceOf(doer), 8)) return true;
  const theirs = strongCues(`${presenceOf(doer)} ${doer.want}`);
  for (const word of strongCues(dealbreaker)) if (theirs.has(word)) return false;
  return true;
}

/** Whose dealbreaker the other could do on a date between these two, for a date the show's model plays both sides of. */
export function crossingsFor(a: CharacterSheet, b: CharacterSheet): Crossings {
  return { ...(couldDo(a.dealbreaker, b) ? { a: true as const } : {}), ...(couldDo(b.dealbreaker, a) ? { b: true as const } : {}) };
}

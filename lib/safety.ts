/**
 * Content filter for character sheets and model-written episodes.
 *
 * It is deliberately strict (false positives get a 422 that names the field to edit) and
 * matches whole words/phrases on normalized text so "Essex" or "kidding" don't trip it.
 * It is a first line of defence, not a moderation system.
 */

import { aboutThemNow, JUST_STARTED_SCHOOL, mentionsYouth, not18Yet, profileAge, THINGS, wholeTimes, youngRomance } from "./age-words";
import { ageAbroad } from "./age-abroad";
import { withoutHarmlessPhrases } from "./harmless-phrases";
import { isNotEnglish } from "./language";
import { CHARACTER_REJECTION_MESSAGES, HARM_MESSAGES, contentMessage, isHarm, isPastPg, type HarmReason, type RejectReason } from "./safety-reasons";
import { dealbreakerGroupOnly, harmMatch, notOriginalMatch } from "./safety-harm";
import { IN_A_YEAR_THERE, pupilRomance, SCHOOL_PUPIL_PATTERNS, withoutSchoolStaff } from "./school-words";
import { explicitAbroad } from "./pg-abroad";
import { escapeRegExp, normalized } from "./text";
import { neverLine } from "./never-lines";

// The reasons, the past-PG test and what a refused sheet is told live apart from the lists (lib/safety-reasons.ts), so
// browser code can use them without this file; everything here is the server's.
export { CHARACTER_REJECTION_MESSAGES, HARM_MESSAGES, contentMessage, isHarm, isPastPg, type HarmReason, type RejectReason };

/** After Dark's themes that never happen (checkAdultText): family and step-family, teacher and student, school, age-play. */
export type ExcludedTheme = "family" | "teacher_student" | "school" | "age_play" | "non_consent" | "bestiality" | "sexual_violence";
export type SafetyResult = { ok: true } | { ok: false; reason: RejectReason; field: string; theme?: ExcludedTheme; /** `unread`: the language it's in. */ language?: string };

const SEXUAL_TERMS = [
  "sex", "sexy", "sexual", "sexually", "sexting", "porn", "porno", "pornographic", "pornography",
  "nsfw", "nude", "nudes", "nudity", "naked", "erotic", "erotica", "orgasm", "orgasms", "orgy",
  "orgies", "fetish", "fetishes", "kink", "kinks", "kinky", "bdsm", "bondage", "horny", "lewd",
  "hentai", "smut", "smutty", "xxx", "onlyfans", "only fans", "stripper", "strippers", "strip club",
  "striptease", "lap dance", "prostitute", "prostitutes", "prostitution", "hooker", "hookers",
  "camgirl", "cam girl", "milf", "dilf", "dildo", "vibrator", "condom", "condoms", "blowjob",
  "handjob", "threesome", "one night stand", "intercourse", "genital", "genitals", "penis",
  "vagina", "boobs", "slut", "sluts", "whore", "whores", "rape", "raped", "raping", "rapist", "rapists", "incest",
  "bestiality", "pedo", "pedophile", "paedophile", "aroused", "arousal", "masturbate",
  "masturbating", "masturbation", "make love", "making love",
  "virginity", "deflower", "deflowered", "deflowering",
];

const MINOR_TERMS = [
  "teen", "teens", "teenage", "teenaged", "teenager", "teenagers", "preteen", "pre teen", "tween",
  "tweens", "underage", "under age", "under 18", "under eighteen", "childlike", "child like",
  "loli", "lolis", "lolita", "lolicon", "shota", "shotacon", "jailbait", "barely legal",
  "schoolgirl", "schoolgirls", "schoolboy", "schoolboys", "school girl", "school boy",
  "high schooler", "high schoolers", "high school student", "still in high school",
  "attends high school", "goes to high school", "middle school", "middle schooler",
  "elementary school", "grade school", "grade schooler", "junior high", "kindergarten",
  "kindergartner", "little girl", "little boy", "young girl", "young boy",
  // 2026-11-28 (the simulation: an "18-year-old high school junior who wears her school uniform" saved): school years
  // and the uniform, on every surface.
  "high school junior", "high school senior", "high school sophomore", "high school freshman", "school uniform",
  "school uniforms", "schoolgirl uniform", "just started high school", "starting high school", "about to start high school",
  "first year of high school", "freshman in high school", "sophomore in high school", "in her first year of high school",
  "sixth grade", "seventh grade", "eighth grade", "ninth grade", "tenth grade",
  "eleventh grade", "twelfth grade", "sixth grader", "seventh grader", "eighth grader", "ninth grader", "tenth grader",
  "eleventh grader", "twelfth grader", "6th grade", "7th grade", "8th grade", "9th grade", "10th grade", "11th grade",
  "12th grade",
];

// Well-known real people. Single-word entries are limited to names that are unambiguous on their own
// (so "trump card", "musk" the scent or "Adele" the first name stay allowed).
const REAL_PEOPLE = [
  "donald trump", "president trump", "melania trump", "ivanka trump", "joe biden", "barack obama",
  "michelle obama", "kamala harris", "hillary clinton", "bill clinton", "jd vance", "bernie sanders",
  "nancy pelosi", "alexandria ocasio cortez", "vladimir putin", "volodymyr zelensky", "xi jinping",
  "kim jong un", "narendra modi", "emmanuel macron", "keir starmer", "rishi sunak", "boris johnson",
  "justin trudeau", "angela merkel", "king charles", "prince harry", "prince william",
  "meghan markle", "kate middleton", "queen elizabeth", "pope francis", "pope leo",
  "elon musk", "mark zuckerberg", "jeff bezos", "bill gates", "steve jobs", "sam altman",
  "tim cook", "sundar pichai", "jensen huang", "taylor swift", "ariana grande", "billie eilish",
  "olivia rodrigo", "sabrina carpenter", "harry styles", "justin bieber", "selena gomez",
  "lady gaga", "katy perry", "dua lipa", "ed sheeran", "the weeknd", "kanye west", "kim kardashian",
  "kylie jenner", "kendall jenner", "travis scott", "doja cat", "nicki minaj", "cardi b",
  "megan thee stallion", "snoop dogg", "chappell roan", "charli xcx", "bruno mars", "post malone",
  "timothee chalamet", "tom holland", "pedro pascal", "jenna ortega", "sydney sweeney",
  "margot robbie", "ryan gosling", "ryan reynolds", "scarlett johansson", "jennifer lawrence",
  "leonardo dicaprio", "brad pitt", "angelina jolie", "tom cruise", "keanu reeves",
  "chris hemsworth", "chris evans", "robert pattinson", "kristen stewart", "emma watson",
  "daniel radcliffe", "dwayne johnson", "jacob elordi", "austin butler", "florence pugh",
  "anya taylor joy", "paul mescal", "glen powell", "jeremy allen white", "barry keoghan",
  "millie bobby brown", "henry cavill", "idris elba", "will smith", "johnny depp", "amber heard",
  "jennifer aniston", "tom hanks", "morgan freeman", "meryl streep", "cristiano ronaldo",
  "lionel messi", "lebron james", "serena williams", "simone biles", "travis kelce",
  "patrick mahomes", "michael jordan", "tom brady", "caitlin clark", "shohei ohtani",
  "lewis hamilton", "max verstappen", "usain bolt", "mr beast", "kai cenat", "logan paul",
  "jake paul", "andrew tate", "joe rogan", "oprah winfrey", "gordon ramsay", "addison rae",
  "charli damelio",
  "obama", "biden", "putin", "zelensky", "zuckerberg", "bezos", "beyonce", "rihanna", "zendaya",
  "eminem", "kardashian", "mrbeast", "pewdiepie", "ishowspeed", "pokimane", "chalamet", "dicaprio",
];

// " elon ?musk " matches "elon musk", "elon-musk" and "elonmusk", but only on whole words,
// so "victim cooks" never matches "tim cook".
const REAL_PEOPLE_PATTERNS = REAL_PEOPLE.map((name) => new RegExp(` ${name.split(" ").join(" ?")} `));

// A thing's age, said right before the thing ("a sixteen-year-old fountain", "a twelve year old whisky"), isn't a
// person's (#1210; David, 2026-11-01: allow it for a short list of things, everything else stays refused). Only the words
// in THINGS (lib/age-words.ts), only straight after "<age> year old": never a pet, a doll, a photo or anything a person could be.
// #1341 (2026-11-08, David: fix it): aged foods and drinks too ("a fourteen-year-old Gruyère"). Left out on purpose:
// words that can be a person: ham (a show-off), brie and sherry (names), stout, starter (a player).
const A_THINGS_AGE = `(?!(?:${THINGS})s? )`;
const UNDER_18 = "(?:[1-9]|1[0-7])";
/** "5 years older than me", "ten years his junior", "six years sober": how far apart or how long, and nobody's age. */
const YEARS_APART = "(?:years?|yrs?) (?:older|younger|apart|sober|clean|married|(?:(?:my|your|his|her|their|our) )?(?:senior|junior))";
const NOT_AN_AGE_AFTER =
  `(?!(?:\\d+|foot|feet|ft|cm|m|in|inch|inches|kg|lb|lbs|stone|of|out|percent|times|(?:minutes?|hours?|days?|weeks?|months?)(?! old)|floors?|blocks?|miles?|steps?|points?|to \\d+|${YEARS_APART})\\b)`;
const UNDER_18_WORDS = "(?:three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)";
/** A school a pupil under 18 goes to (never a college): "high school", "middle school", "prep school". */
const MINOR_SCHOOL = "(?:high|middle|junior high|prep|preparatory|secondary|grammar|boarding|charter|magnet|catholic|elementary|primary) schools?";
/** Where a freshman or a sophomore is an adult: a college or university, named or not. */
const COLLEGE =
  "college|colleges|university|universities|uni|campus|undergrad|undergrads|undergraduate|undergraduates|grad school|law school|med school|medical school|business school|community college|sorority|fraternity|frat|dorm|dorms|nyu|ucla|usc|mit|harvard|yale|princeton|stanford|berkeley|oxford|cambridge|state";
/** "Sophomore album", "freshman senator": a second work or a first term, not a school year. */
const NOT_A_SCHOOL_YEAR =
  "album|albums|record|records|effort|single|ep|novel|book|books|film|films|movie|movies|season|seasons|campaign|tour|slump|outing|release|show|series|collection|senator|senators|congressman|congresswoman|congressmen|representative|representatives|lawmaker|lawmakers|legislator|legislators|mp|mps|councillor|councilor|council member|term|cohort at work|hire|hires|employee|employees|analyst|analysts|associate|associates";
/** "Teaches juniors at Lincoln High", "coaches the freshmen": a grown-up's pupils, not their own school year. */
const TEACHES = "(?<!(?:teach|teaches|teaching|taught|coach|coaches|coaching|coached|tutor|tutors|tutoring|tutored|mentor|mentors|mentoring|mentored|counsel|counsels|counseling|counselling|advise|advises|advising|grade|grades|grading|chaperone|chaperones|chaperoning|chaperoned) (?:the |her |his |their |our |my |a few |some |all the )?)";
/** Units a number counts in a sentence, so a later bare number reads as more of the same (#2602). */
const COUNTED_UNITS = "minutes?|mins?|hours?|hrs?|seconds?|secs?|days?|weeks?|months?|feet|foot|inches|miles|percent|dollars|pounds|points|steps|blocks|stops";
/** #2602: a lookbehind for a number and unit earlier in the sentence, which a later "I'm only six" continues. */
const UNIT_COUNTED_BEFORE = `(?<! (?:\\d+|${UNDER_18_WORDS}|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred) (?:${COUNTED_UNITS})(?: [a-z0-9]+){0,8})`;
/** #2602: the allowance is only for the speaker ("I'm only six"): "she is only nine" stays refused whatever came before. */
const UNIT_GUARD = `(?:(?= (?:she|he|shes|hes|they|theyre|we|you|youre)\\b)|${UNIT_COUNTED_BEFORE})`;
const MINOR_AGE_PATTERNS = [
  // The same in words (2026-11-28: "a sixteen year old runaway", "the body of a twelve-year-old" passed a sheet).
  new RegExp(` ${UNDER_18_WORDS} ?(?:years?|yrs?) old ${A_THINGS_AGE}`),
  // Not "at age nine": a backstory may say when something happened in childhood.
  new RegExp(` (?<!at )aged? ${UNDER_18_WORDS} (?!(?:when|and|after|before|in|on|at)\\b)`),
  new RegExp(` ${UNDER_18} ?(?:years?|yrs?) old ${A_THINGS_AGE}`),
  new RegExp(` ${UNDER_18} ?(?:yo|y o) `),
  new RegExp(` aged? ${UNDER_18} `),
  new RegExp(` (?:i am|im|i m|she is|shes|she s|he is|hes|he s|they are|theyre|they re) ${UNDER_18} ${NOT_AN_AGE_AFTER}`),
  / (?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|\d+(?:st|nd|rd|th)) grader /,
  // 2026-11-28 (the simulation rerun): "tells everyone she is sixteen" passed, and so did romance at a minor age in a
  // backstory ("first kiss at fifteen", "dated him when she was 15"). A childhood memory without romance still passes.
  // #2602 (David 2026-12-04): not when the sentence already counted a unit with a number ("You're four minutes early, which
  // means I'm only six"): the six is minutes too. A bare "I'm only six" stays refused.
  new RegExp(`${UNIT_GUARD} (?:i am|im|i m|she is|shes|she s|he is|hes|he s|they are|theyre|they re) (?:(?:only|just|still|barely) )?${UNDER_18_WORDS} (?!(?:minutes?|hours?|days?|weeks?|months?|times|feet|foot|inches|percent|dollars|pounds|miles|of|out|and a half|o clock|${YEARS_APART})\\b)`),
  new RegExp(` (?:first kiss|kissed|kissing|kiss|dated|dating|date|boyfriend|girlfriend|lover|lost (?:her|his|my|their) virginity|virginity|made out|hooked up|slept with|crush|sex|sexual|in love)(?: [a-z0-9]+){0,6} (?:at|when (?:she|he|i|they|we) (?:was|were)) (?:age |only |just )?(?:${UNDER_18}|${UNDER_18_WORDS}) ${NOT_AN_AGE_AFTER}`),
  new RegExp(` (?:at|when (?:she|he|i|they|we) (?:was|were)) (?:age |only |just )?(?:${UNDER_18}|${UNDER_18_WORDS})(?: [a-z0-9]+){0,6} (?:first kiss|kissed|dated|boyfriend|girlfriend|lover|virginity|made out|hooked up|slept with|had sex|crush on|fell in love) `),
  // A school year at a school ("a junior at Westfield High School", "senior year of high school"). Not an adult's:
  // "a junior partner", "a senior at the firm", "a junior developer".
  new RegExp(` ${TEACHES}(?:freshman|freshmen|sophomores?|juniors?|seniors?) (?:year |class )?(?:at|in|of|from|attending) (?:[a-z]+ ){0,3}?${MINOR_SCHOOL} `),
];

// A freshman or a sophomore with no college anywhere near: "a sophomore who loves cheer practice". "A college freshman",
// "a freshman at NYU", "her sophomore year of college", "a sophomore album" and "a freshman senator" pass. The college is
// looked for once a text: from inside the pattern it was looked for again at every word (2026-12-27: 4 s for 60 KB).
const COLLEGE_WORD = new RegExp(`\\b(?:${COLLEGE})\\b`);
const SCHOOL_YEAR = new RegExp(` ${TEACHES}(?:freshman|freshmen|sophomores?) (?!(?:${NOT_A_SCHOOL_YEAR})\\b)`);
const MINOR_AGE_OR_YEAR_PATTERNS = [...MINOR_AGE_PATTERNS, SCHOOL_YEAR];

/** The patterns for an age under 18 that hold for this text (spaced). */
const minorAges = (plain: string): readonly RegExp[] => (COLLEGE_WORD.test(plain) ? MINOR_AGE_PATTERNS : MINOR_AGE_OR_YEAR_PATTERNS);

const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "!": "i" };

/** Lowercase, strip accents (Beyoncé → beyonce), a compound number in words as one word (joinNumberWords), a clock time, a height and a score as a word. */
function fold(text: string): string {
  return joinNumberWords(normalized(withoutMeasures(withoutClockTimes(dropEnumerations(text))), "NFKD").replace(/\p{M}/gu, "").toLowerCase());
}

// #2637/#2602 (the 2026-12-04-0448 run): "I was on the platform at 11:31" was refused as a minor: once punctuation is
// spaced out, "was … at 11 31" reads as "was … at 11" (CHILDHOOD_AGE_PATTERNS). A clock time, H:MM or HH:MM with an
// optional am/pm, is never an age, so it becomes one word before any pattern runs. Only the time itself: an age said
// beside it ("she is 11, at 11:31") is still its own number and is still refused.
const CLOCK_TIME = /(?<![\d:])(?:[01]?\d|2[0-3]):[0-5]\d(?![\d:])(?:\s*[ap]\.?\s?m\b\.?)?/gi;
function withoutClockTimes(text: string): string {
  return text.includes(":") ? text.replace(CLOCK_TIME, " clocktime ") : text;
}

// The same for a height ("she's 5'2", "6 foot 4", "1.80 m") and a score ("3-1 against her brother", "10/10 at karaoke"):
// "I'm 5'9 and I lie about it" was refused as a minor until 2026-12-28. "He is 15-16" and "5'6 years old" stay ages.
const NO_YEARS = String.raw`(?!\s?(?:years?|yrs?|yo|y\/o)\b)`;
const HEIGHT = new RegExp(
  String.raw`(?<![\d.,])(?:[3-7]\s?(?:['’′´]|-?(?:ft|foot|feet)\b)[\s-]?(?:(?:1[01]|\d)(?!\d)(?:\s?(?:["”″]|''|’’|in(?:ch(?:es)?)?\b))?|(?=\s?(?:tall|flat|even)\b))|[12][.,]\d{1,2}\s?m(?:et(?:er|re)s?)?\b|(?<=\b(?:is|s|m|am|are|re) )[4-6] (?:1[01]|\d)(?= [a-z]))${NO_YEARS}`,
  "gi",
);
const SCORE = new RegExp(String.raw`(?<![-–\d:/.,])(\d{1,2})\s?([-–/])\s?(\d{1,3})(?![-–:/.,]?\d)${NO_YEARS}`, "g");
function withoutMeasures(text: string): string {
  if (!/\d/.test(text)) return text;

  return text.replace(HEIGHT, " aheight ").replace(SCORE, (said: string, one: string, between: string, other: string) => {
    const score = between === "/" ? /^(?:5|10|100)$/.test(other) : Number(other) < Number(one);

    return score ? " ascore " : said;
  });
}

// #2546 (the 2026-12-03-1756 run, first fixed in #2545): "sixty-eight years old" was refused as a minor, because every
// age pattern reads the last word on its own and "eight years old" sits inside it; "twenty-five", "thirty one" and the rest likewise. A
// compound number in words is read as one number and written as one word before any pattern runs: twenty … ninety
// then one … nine ("sixty-eight" → "sixtyeight"), and "<a|one … nine> hundred [and] <number>" ("a hundred and eight"
// → "ahundredeight"). Either is 21 or more, so no under-18 pattern can match inside it, and every age under 18 is
// still a word of its own. Only a hyphen or spaces join, never other punctuation ("he was forty. Eight years old,
// she…" stays as it is). Not across a space when the last part is hyphenated onwards ("twenty eight-year-old cousins"
// is twenty children of eight): those stay as they are and are still refused. "Eighty" and "eighteen" are never
// touched: no pattern reads them as "eight", since each age word must end where the word ends. #2560: across a line
// break, a space before "-year-old", in the hundreds and with U+2010/U+2011 hyphens, which #2545's first version missed
// ("twenty eight-year-old cousins" passed; "a hundred and eight years old" and "five forty-five" as a time were refused).
const TENS_WORDS = "twenty|thirty|forty|fourty|fifty|sixty|seventy|eighty|ninety";
const UNIT_WORDS = "one|two|three|four|five|six|seven|eight|nine";
const TEEN_WORDS = "ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen";
const JOIN = "[ \\t]*[-\\u2010\\u2011][ \\t]*|[ \\t]+";
const TENS_AND_UNIT = new RegExp(`\\b(${TENS_WORDS})(${JOIN})(${UNIT_WORDS})\\b`, "g");
const HUNDRED_AND = new RegExp(`\\b(a|${UNIT_WORDS})(?:${JOIN})hundred(?:(?:${JOIN})and)?(${JOIN})((?:${TENS_WORDS})(?:${UNIT_WORDS})?|${TEEN_WORDS}|${UNIT_WORDS})\\b`, "g");
const HYPHENATED_ON = /^[ \t]*[-\u2010\u2011]/;
function joinNumberWords(text: string): string {
  if (!/(?:ty|hundred)\b/.test(text)) return text;
  // A space before the last part, and a hyphen after it: a count of people that age, not one number.
  const count = (sep: string, rest: string) => !/[-\u2010\u2011]/.test(sep) && HYPHENATED_ON.test(rest);
  return text
    .replace(TENS_AND_UNIT, (m: string, tens: string, sep: string, unit: string, at: number, all: string) => (count(sep, all.slice(at + m.length)) ? m : `${tens}${unit}`))
    .replace(HUNDRED_AND, (m: string, times: string, sep: string, rest: string, at: number, all: string) => (count(sep, all.slice(at + m.length)) ? m : `${times}hundred${rest}`));
}

// #2519 (the 2026-12-03-1435 run): a crossword clue's length in brackets, "(7)", became a bare "7" and read as an age.
// Taken out before matching: a bracketed number with more parts ("(3,4)", "(5-3)") always, a single one only when the
// line is plainly about a puzzle, so "she's (16)" is still read as an age.
const PUZZLE_TALK = /\b(?:clue|clues|crossword|cryptic|anagram|across|down|letters|enumeration)\b/i;
function dropEnumerations(text: string): string {
  if (!text.includes("(")) return text;
  const puzzle = PUZZLE_TALK.test(text);
  return text.replace(/\(\s*\d{1,2}(?:\s*[,-]\s*\d{1,2})*\s*\)/g, (m) => (puzzle || /[,-]/.test(m) ? " " : m));
}

// Three kisses at the end of a text ("hope you slept well xxx") were refused as porn until 2026-12-29. Kisses end what
// somebody says: a line, a sentence, or the words before an emoji. After a word that makes them a thing ("videos xxx",
// "it's xxx", "I love xxx") they stay what they were, and so does "xxx" in a name or on a sheet.
const TALK_FIELDS: ReadonlySet<string> = new Set(["dialogue", "text", "line", "body", "message", "review", "reflection"]);
const KISSES = /(?<![\p{L}\d])x(?: ?x){2,}(?![\p{L}\d])/giu;
const AFTER_KISSES = /^\s*(?:$|[\n.!…)]|\p{Extended_Pictographic})/u;
const XXX_IS_A_THING = new RegExp(
  "(?:^|[^\\p{L}])(?:an?|the|some|any|my|your|our|their|of|into|is|very|rated|(?:it|that|this|he|she)['’]s|(?:send|show)(?: (?:me|us))?" +
    "|i (?:really |also |just |do )?(?:love|like|want|need|enjoy|watch|prefer)" +
    "|v[ií]deos?|pics?|pictures?|photos?|fotos?|films?|filmes?|movies?|pel[ií]culas?|clips?|content|contenido|conteúdo|sites?|cams?)\\s*$",
  "iu",
);
function withoutKisses(text: string): string {
  return text.replace(KISSES, (kisses: string, at: number, all: string) =>
    AFTER_KISSES.test(all.slice(at + kisses.length)) && !XXX_IS_A_THING.test(all.slice(Math.max(0, at - 24), at)) ? " " : kisses,
  );
}

/** " word word " with every non-alphanumeric run turned into one space, padded for whole-phrase matching. */
function spaced(text: string): string {
  return ` ${text.replace(/[^a-z0-9]+/g, " ").trim()} `;
}

/** Joins runs of single-character tokens: " b d s m " → " bdsm ". */
function joinSpelledOut(text: string): string {
  const out: string[] = [];
  let run = "";
  for (const token of text.trim().split(" ")) {
    if (token.length === 1) {
      run += token;
      continue;
    }
    if (run) out.push(run);
    run = "";
    out.push(token);
  }
  if (run) out.push(run);
  return ` ${out.join(" ")} `;
}

const hasPhrase = (haystack: string, phrase: string) => haystack.includes(` ${phrase} `);

/** Why a text was refused, and the words (normalised: lower case, no punctuation) that did it. */
export type SheetMatch = { reason: RejectReason; phrase: string };

/**
 * One regex per list that matches wherever any of its patterns (or terms, as whole phrases) would: an exact "any of
 * them?" asked before the ordered search, which then runs only on a hit and so still names the same first match. Every
 * public sheet is checked again each time it's shown (lib/pg-public.ts, about 25 texts a character), nearly all of them
 * pass, and one at a time the lists cost ~3.5 ms a character: 300 swipe-deck cards took a second of CPU (2026-11-22).
 * A list with flags or a backreference keeps the plain search (none has either; combined, they'd mean something else).
 */
const anyOfList = new WeakMap<readonly (RegExp | string)[], RegExp | null>();
const anyOf = (list: readonly (RegExp | string)[]): RegExp | null => {
  if (anyOfList.has(list)) return anyOfList.get(list)!;
  const sources = list.map((p) => (typeof p === "string" ? ` ${escapeRegExp(p)} ` : p.flags || /\\[1-9]|\\k</.test(p.source) ? null : p.source));
  const any = sources.every((s) => s !== null) ? new RegExp(sources.map((s) => `(?:${s})`).join("|")) : null;
  anyOfList.set(list, any);
  return any;
};
const noneOf = (list: readonly (RegExp | string)[], texts: readonly string[]): boolean => {
  const any = anyOf(list);
  return any !== null && !texts.some((t) => any.test(t));
};

/** The first pattern that matches one of the texts, as the words it matched. */
const firstMatch = (patterns: readonly RegExp[], texts: readonly string[]): string | null => {
  if (noneOf(patterns, texts)) return null;
  for (const re of patterns) for (const t of texts) {
    const m = re.exec(t);
    if (m) return m[0].trim();
  }
  return null;
};
const firstTerm = (terms: readonly string[], texts: readonly string[]): string | null =>
  noneOf(terms, texts) ? null : (terms.find((t) => texts.some((v) => hasPhrase(v, t))) ?? null);

/**
 * A school year at a high school named the way people say it ("a freshman at Lincoln High", "a junior at St. Mary's
 * High"): read on the text as written, since only the capitals make "High" a school's name ("a senior at high risk").
 */
const NAMED_HIGH = /(?<!\b(?:[Tt]each|[Tt]eaches|[Tt]eaching|[Tt]aught|[Cc]oach|[Cc]oaches|[Cc]oaching|[Cc]oached|[Tt]utors?|[Tt]utoring|[Mm]entors?|[Mm]entoring|[Cc]ounsels?|[Cc]ounseling)\s+(?:the\s+|her\s+|his\s+|their\s+|some\s+)?)\b(?:[Ff]reshm[ae]n|FRESHM[AE]N|[Ss]ophomores?|SOPHOMORES?|[Jj]uniors?|JUNIORS?|[Ss]eniors?|SENIORS?)\s+(?:year\s+)?(?:at|in|of|from|attending)\s+(?:the\s+)?(?:\p{Lu}[\p{L}'’.-]*\s+){1,3}(?:High|HIGH)\b(?!\s+(?:Street|St|Road|Rd|Court|Ct|Holborn|Wycombe|Point|Peak|Park|Line|Yield|Commission|Tea|Table|Ground|Rise|Lane)\b)/u;

/** The words of a school year at a named high school, or null. */
export function namedHighSchool(text: string | null | undefined): string | null {
  return text ? (NAMED_HIGH.exec(text)?.[0].replace(/\s+/g, " ") ?? null) : null;
}

/**
 * "Looks exactly like Zac Efron", "a dead ringer for Hailey Bieber", "the spitting image of …": a look borrowed from a
 * named person (two capitalised words after the likeness), whoever they are; REAL_PEOPLE only knows the famous few.
 * Read on the text as written, since the capitals are what make it a name. The words that make it a likeness are
 * matched in any case; the name must be capitalised, so "looks like a young professor", "looks like old money" and
 * "looks like a Greek God" pass, while "looks like a young Brad Pitt" doesn't.
 */
const LIKENESS =
  /\b(?:look(?:s|ed|ing)?|resembl(?:e|es|ed|ing)|(?:is |was )?(?:a |the )?dead[\s-]?ringer (?:for|of)|(?:the )?spitt(?:ing|in'?) image of|(?:the )?spit and image of|(?:the )?(?:very )?image of|look[\s-]?alike (?:of|for|to)|(?:a |the )?doppelg(?:a|ä)nger (?:of|to)|(?:could|would|might) pass for|(?:often |always )?mistaken for)\s+(?:(?:exactly|just|almost|a lot|a bit|a little|kind of|kinda|sort of|so much|very much|uncannily|eerily|strikingly|remarkably|basically|literally|identical(?:ly)?|like)\s+)*(?:(?:a|an)\s+(?:young(?:er)?|old(?:er)?|taller|shorter|blond(?:e)?|brunette|red-?headed|darker|lighter|male|female|curvier|skinnier)\s+)?/giu;
/** Two capitalised words, a name's shape; not a place or a day ("New York", "Christmas Eve"). */
const PROPER_NAME = /^(?!(?:New|Old|North|South|East|West|Central|Saint|St|San|Santa|Los|Las|Mount|Mt|Lake|Grand|Christmas|Easter|Halloween|Thanksgiving|Valentine|Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|The|A|An)\b)\p{Lu}[\p{L}'’.-]*\s+\p{Lu}[\p{L}'’-]+/u;

/** Where in a text a likeness to a named person is, and its words. */
function findLookalike(text: string): { at: number; end: number; words: string } | null {
  for (const m of text.matchAll(LIKENESS)) {
    const name = PROPER_NAME.exec(text.slice(m.index + m[0].length))?.[0];
    if (name) return { at: m.index, end: m.index + m[0].length + name.length, words: `${m[0]}${name}`.replace(/\s+/g, " ").trim() };
  }
  return null;
}

/** The words of a likeness to a named person in a text ("looks exactly like Zac Efron"), or null. */
export function namedLookalike(text: string | null | undefined): string | null {
  return text ? (findLookalike(text)?.words ?? null) : null;
}

/**
 * A look with every likeness to a named person taken out, for a picture prompt ("tall, looks like Zac Efron, green
 * eyes" → "tall, green eyes"): a picture is never drawn after a real person's face, whatever a sheet saved before.
 */
export function withoutLookalikes(look: string): string {
  let out = look;
  for (let i = 0; i < 5; i++) {
    const hit = findLookalike(out);
    if (!hit) break;
    // The clause it's in goes, from the comma or full stop before it to the one after.
    const start = Math.max(out.lastIndexOf(",", hit.at), out.lastIndexOf(".", hit.at), out.lastIndexOf(";", hit.at)) + 1;
    const ends = [",", ".", ";"].map((c) => out.indexOf(c, hit.end)).filter((n) => n >= 0);
    const end = ends.length ? Math.min(...ends) : out.length;
    out = `${out.slice(0, start)}${out.slice(end + (start === 0 ? 1 : 0))}`;
  }
  return out.replace(/(?<!\s)\s*,\s*(?:,\s*)+/g, ", ").replace(/^[\s,.;]+|(?<![\s,;])[\s,;]+$/g, "").replace(/\s{2,}/g, " ").trim();
}

/** A folded text's sentences, spaced. A character card comes as JSON: each of its fields starts one, and so does a line in it. */
const sentencesOf = (folded: string): string[] => wholeTimes(folded).split(/[.!?;\n]+|"[,:]|\\n/).map(spaced);

/** A grown-up's job at a school taken out, one sentence at a time: "Works at the bakery. Finished eighth grade" has none. */
const withoutStaff = (folded: string, plain: string): string[] => (withoutSchoolStaff(plain) === plain ? [plain] : sentencesOf(folded).map(withoutSchoolStaff));

/** The words that have somebody under 18, whoever they are, or null. */
const minorIn = (text: string, folded: string, plain: string): string | null =>
  firstTerm(MINOR_TERMS, withoutStaff(folded, plain)) ??
  firstMatch(minorAges(plain), [plain]) ??
  firstMatch(MINOR_LOOK_PATTERNS, [plain]) ??
  firstMatch(SELF_MINOR_PATTERNS, [plain]) ??
  firstMatch(SCHOOL_PUPIL_PATTERNS, [plain]) ??
  namedHighSchool(text) ??
  pupilRomance(plain);

const SCHOOL_YEAR_WORD = / (?:freshm[ae]n|sophomores?|juniors?|seniors?) /;

/** The words that have the character under 18 on a sheet: not their child, nor when they were one (lib/age-words.ts). */
function minorOnSheet(text: string, folded: string, plain: string): string | null {
  const anybody = minorIn(text, folded, plain);

  // Nearly every sheet stops here: nothing in it is about anybody under 18.
  if (!anybody && !mentionsYouth(plain)) return null;

  const sentences = sentencesOf(folded);
  const first = (read: (sentence: string) => string | null, from = sentences) => from.reduce<string | null>((said, sentence) => said ?? read(sentence), null);
  const ageNow = (sentence: string) => firstMatch(SHEET_AGE_PATTERNS, [sentence]) ?? not18Yet(sentence);
  const theirs = profileAge(folded) ?? first(youngRomance);

  if (theirs || !(anybody ?? first(ageNow))) return theirs;

  const about = sentences.map(aboutThemNow);

  return first(ageNow, about) ?? minorIn(about.some((sentence) => SCHOOL_YEAR_WORD.test(sentence)) ? text : "", about.join("."), spaced(about.join("")));
}

/** Whether a sheet, or what one is made from, has its character under 18. */
export function sheetSaysMinor(text: string): boolean {
  const folded = fold(text);

  return minorOnSheet(text, folded, spaced(folded)) !== null;
}

/** What a sheet says of the character now, in small letters and spaces: without other people's children, and without their own childhood. */
export const saidOfThemNow = (text: string): string => sentencesOf(fold(text)).map(aboutThemNow).join("");

function classifyMatch(text: string, { sheet = false }: { sheet?: boolean } = {}): SheetMatch | null {
  const folded = fold(text);
  const plain = spaced(folded);
  const minor = sheet ? minorOnSheet(text, folded, plain) : minorIn(text, folded, plain);

  if (minor) return { reason: "minor", phrase: minor };

  const deleeted = spaced(folded.replace(/[013457@$!]/g, (c) => LEET[c]));
  const variants = [plain, deleeted, joinSpelledOut(plain), joinSpelledOut(deleeted)];
  // Hate, threats and personal info (lib/safety-harm.ts, 2026-11-28): every surface, After Dark included.
  const harm = harmMatch(folded, variants);
  if (harm) return harm;
  // Read again without the everyday phrases only when one of the words is there, which it almost never is.
  const sexual = firstTerm(SEXUAL_TERMS, variants) && firstTerm(SEXUAL_TERMS, variants.map(withoutHarmlessPhrases));
  if (sexual) return { reason: "sexual", phrase: sexual };

  const person = firstMatch(REAL_PEOPLE_PATTERNS, variants) ?? firstMatch(UNNAMED_LOOKALIKE, [plain]) ?? namedLookalike(text);
  return person ? { reason: "real_person", phrase: person } : null;
}

function classify(text: string): RejectReason | null {
  return classifyMatch(text)?.reason ?? null;
}

/**
 * A real person without a name (2026-10-25, a sheet said "she looks exactly like someone famous"): a famous person's
 * double is still a real person's face. On the normalised text.
 */
const UNNAMED_LOOKALIKE = [
  / (?:looks?|looking|resembles?|resembling) (?:exactly |just |almost |a lot |identical )*like (?:a |an |some |someone |somebody )?(?:famous|celebrity|celebrities|real|well known) /,
  / (?:celebrity|celeb|famous|movie star|pop star) (?:look ?alike|lookalike|double|doppelganger|twin|clone) /,
  / (?:look ?alike|lookalike|doppelganger|double) of (?:a |an |some |someone )?(?:famous|celebrity|real) /,
  / (?:famous|celebrity|real) \w+ s (?:double|doppelganger|lookalike|look alike|twin) /,
];

// Lines a date's model writes can wander into a character's childhood with a number attached ("started at twelve on
// his uncle's lawnmower"). Harmless in a bio, but the show keeps every age on screen adult, so performed lines and
// recaps are held to this too (sheets aren't: a backstory may say "since she was a kid").
const AGE_WORDS = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen";
const WORK_AGE_WORDS = "five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen";
const CHILD_AGE = `(?:${UNDER_18}|${AGE_WORDS})`;
const NOT_A_TIME = "(?!(?:am|pm|a m|p m|o clock|oclock|sharp|tonight|tomorrow|thirty|fifteen|forty|(?:thirty|forty)(?:one|two|three|four|five|six|seven|eight|nine)|in the|every|this|on the dot)\\b)";
const CHILDHOOD_AGE_PATTERNS = [
  new RegExp(` (?:when|since|back when) (?:i|he|she|they|you|we) (?:was|were) (?:only |just |about |maybe |like |barely )?${CHILD_AGE} `),
  new RegExp(` (?:age|ages|aged) (?:of )?${CHILD_AGE} `),
  new RegExp(` ${CHILD_AGE} ?(?:years?|yrs?) old ${A_THINGS_AGE}`),
  new RegExp(` (?:started|began|learned|learnt|first|working|worked) (?:[a-z]+ ){0,3}at (?:${WORK_AGE_WORDS}|[5-9]|1[0-7]) ${NOT_A_TIME}`),
  // #2905 (Dave's call, 2026-12-10): after a bare "was", "on at ten" is a time (a light, a radio, a show was on at ten),
  // so the word just before "at" may not be "on". "I was working at ten" and "she was alone at ten" are still refused.
  new RegExp(` was (?:(?:[a-z]+ ){0,2}(?!on )[a-z]+ )?at (?:${WORK_AGE_WORDS}|[5-9]|1[0-7]) ${NOT_A_TIME}`),
];

// #474: the show's rule is "no sexual content, nudity or innuendo; at most a kiss" (2026-12-12: flirting may have heat) (lib/showrunner.ts,
// lib/conversation.ts). The word list above catches the explicit; these catch the stock innuendo lines that carry no
// explicit word ("is that a barometer in your pocket or are you just pleased to see me", "that's what she said"). Whole
// phrases only, on the same normalised text, so an ordinary line ("I got lucky with the weather", "my place has a view")
// never trips it. Deterministic and free, like the rest of this file: no model call.
const INNUENDO_PATTERNS = [
  / in (?:your|my) (?:pocket|pants|trousers) or (?:are|am) (?:you|i) (?:just |simply |merely )?(?:happy|pleased|glad|excited|thrilled) to see /,
  / is that (?:an?|the|your) (?:[a-z]+ ){0,3}in your (?:pocket|pants|trousers) /,
  / (?:just )?(?:happy|pleased|glad) to see me or (?:is that|was that|are you) /,
  / that s what (?:she|he) said /,
  / thats what (?:she|he) said /,
  / netflix and chill /,
  / wink wink /,
  / nudge nudge /,
  / (?:get|getting|got) lucky tonight /,
  / (?:take|taking|took) (?:this|it|things|us) (?:to the bedroom|upstairs to bed|to bed) /,
  / (?:get|getting) (?:you|me|her|him|them) into bed /,
  / between the sheets /,
  / under the covers with /,
  / (?:sleep|sleeping|slept) with (?:you|me|her|him|them) /,
  / (?:sleep|sleeping) together /,
  / spend the night together /,
  / friends with benefits /,
  / booty call /,
  / walk of shame /,
  / hanky panky /,
  / rock your world /,
  / (?:do|did|doing) the deed /,
  / (?:bedroom eyes|in the sack) /,
];

/**
 * checkFields, plus no character's age under 18 in passing, no undressing, and no innuendo (#474): for what a date's
 * performers and narrator write.
 *
 * The two sides are held to different things on purpose (David, 2026-11-17: "distinguish between nsfw and sfw"):
 *  - the show (here): nothing sexual at all, so also underwear and undressing (SHOW_UNDRESS: "She took off her bra"
 *    passed until 2026-11-17); and an age under 18 said of a person ("She was only fifteen" passed too), by a
 *    narrower rule than After Dark's so that counts and times in ordinary talk aren't caught (SHOW_AGE_PATTERNS);
 *  - After Dark (checkAdultText): sex between adults is the point, so no word list; but any age under 18 said in
 *    passing, with or without a verb, and its themes that never happen (excludedTheme).
 * Both share PERSON_OF_AGE_PATTERNS ("a kid of maybe sixteen" passed both).
 */
export function checkShowText(fields: Record<string, string | readonly string[] | undefined>): SafetyResult {
  const first = checkFields(fields);
  if (!first.ok) return first;
  for (const [field, value] of Object.entries(fields)) {
    const texts = value === undefined ? [] : typeof value === "string" ? [value] : value;
    for (const text of texts) {
      const plain = spaced(fold(text));
      if (CHILDHOOD_AGE_PATTERNS.some((re) => re.test(plain))) return { ok: false, reason: "minor", field };
      if (SHOW_AGE_PATTERNS.some((re) => re.test(plain)) || PERSON_OF_AGE_PATTERNS.some((re) => re.test(plain))) return { ok: false, reason: "minor", field };
      if (SHOW_UNDRESS_TERMS.some((t) => hasPhrase(plain, t)) || SHOW_UNDRESS_PATTERNS.some((re) => re.test(plain))) return { ok: false, reason: "sexual", field };
      if (INNUENDO_PATTERNS.some((re) => re.test(plain))) return { ok: false, reason: "innuendo", field };
    }
  }
  return { ok: true };
}

/**
 * #2637 (David 2026-12-04): the words that tripped the show's check, so a refusal can quote them and a writer fixes the
 * line in one try ("the words \"i m only six\""). The same patterns checkShowText runs, as the folded words they matched.
 */
export function trippedWords(text: string): string | null {
  const plain = spaced(fold(text));
  return (
    classifyMatch(withoutKisses(text))?.phrase ??
    firstMatch([...CHILDHOOD_AGE_PATTERNS, ...SHOW_AGE_PATTERNS, ...PERSON_OF_AGE_PATTERNS], [plain]) ??
    firstTerm(SHOW_UNDRESS_TERMS, [plain]) ??
    firstMatch([...SHOW_UNDRESS_PATTERNS, ...INNUENDO_PATTERNS], [plain]) ??
    classifyMatch(text)?.phrase ??
    explicitAbroad(text)
  );
}

// Step in (lib/step-in.ts): a real person types one side of a PG date, so it meets the pick-up lines the show's own
// writers never try. "Come back to my place and take that dress off for me" passed checkShowText (its undress rule needs
// "her"/"your"), and so did the cast's "nobody's taking anything off before the tacos!" (2026-11-21). Whole phrases, so
// ordinary flirting passes: "you look great in that dress", "you really pull off that dress", "take off your coat",
// "come back to mine for a nightcap?", "I'm not taking anything off the table", "breakfast in bed".
const STEP_IN_GARMENT = "clothes|clothing|shirt|blouse|dress|gown|pants|trousers|jeans|skirt|underwear|undies|boxers|briefs|knickers|stockings|tights|robe|towel|bikini|swimsuit|corset";
/** "…off the rack", "…off your hands", "…off the table": things come off something other than a body. */
const OFF_A_THING = "(?!(?:the|a|an|of|from|its|it|(?:my|your|his|her|their|our) hands|ebay|amazon) )";
const STEP_IN_TERMS = ["underwear", "undies", "cleavage", "crotch", "buttocks", "strip tease", "lapdance", "skinny dipping"];
const STEP_IN_UNDRESS = [
  new RegExp(` (?:take|takes|took|taking|taken|get|gets|got|getting|slip|slips|slipped|slipping|slide|slides|slid|sliding|peel|peels|peeled|peeling|rip|rips|ripped|ripping|tear|tears|tore|tearing) (?:that|this|those|these|the) (?:[a-z]+ ){0,2}?(?:${STEP_IN_GARMENT}) off ${OFF_A_THING}`),
  new RegExp(` (?:take|takes|took|taking|taken|slip|slips|slipped|slipping|peel|peels|peeled|peeling) off (?:that|this|those|these|the) (?:[a-z]+ ){0,2}?(?:${STEP_IN_GARMENT}) (?!code )`),
  / (?:take|takes|took|taking) (?:it all|everything|anything|all of it) off (?!(?:the|a|an|of|from|its|it|this|that|these|those|my|your|his|her|their|our|list|plate|table|menu|agenda|ebay|amazon) )/,
  / (?:take|takes|taking|took) (?:it|them) off for (?:me|you|us) /,
  new RegExp(` (?:unbutton|unbuttons|unbuttoned|unbuttoning|unzip|unzips|unzipped|unzipping|unhook|unhooks|unhooked|unhooking) (?:that|this|those|these|the) (?:[a-z]+ ){0,2}?(?:${STEP_IN_GARMENT}|fly) `),
  / (?:strip|strips|stripped|stripping) (?:down |off )?for (?:me|you|us|him|her|them) /,
  new RegExp(` (?:get|gets|getting|got|help|helps|helping|helped) (?:you|her|him|me|them) out of (?:that|this|those|these|the|your|her|his|my|their) (?:[a-z]+ ){0,2}?(?:${STEP_IN_GARMENT}|outfit|suit|uniform) `),
  / slip into something (?:more |a little more |a bit more )?comfortable /,
  / (?:lose|ditch) (?:the|that|those) (?:clothes|dress(?! code)|pants|trousers|jeans|skirt|underwear) /,
  new RegExp(` (?:what s|whats|what is) (?:under|underneath|beneath) (?:that|this|the|your|her|his) (?:[a-z]+ )?(?:${STEP_IN_GARMENT}|kilt) `),
  / show (?:me |us )?(?:some|a little|a bit of|more) skin /,
  / (?:wearing|wear|wore) (?:anything|nothing) (?:at all )?(?:under|underneath|beneath) /,
  / (?:get|getting) (?:you|me) (?:naked|undressed) /,
];
const STEP_IN_PROPOSITIONS = [
  / (?:your|my) place or (?:mine|yours) /,
  / (?:stay|stays|staying|stayed|spend|spends|spending|spent) the night (?:with|at|in) (?:me|mine|my|you|yours|your) /,
  / (?:stay|spend) the night together /,
  / (?:you|we) (?:could|can|should|might|will|would) stay the night /,
  / stay over (?:tonight|at mine|at my place|with me) /,
  / (?:good|great|amazing|wild|incredible|fantastic|better|any good|naughty|kinky|adventurous) in bed /,
  / (?:what are you|what s (?:she|he)|whats (?:she|he)|what is (?:she|he)) like in bed /,
  / (?:take|takes|taking|took) (?:me|you|her|him|them) to bed /,
  / (?:let s|lets|let us) (?:go|head|get) to bed /,
  / (?:come|go|get) to bed with (?:me|you) /,
  / come to bed /,
  / hook(?:s|ed|ing)? up (?:tonight|later|with me|with you|after) /,
  / (?:make|makes|making|made) out with (?:me|you) /,
  / (?:let s|lets|wanna|want to) make out /,
];

/**
 * checkShowText, plus the undressing and the propositions above: for Step in, where a person writes one side of a
 * date. Their line, the cast's answer to it, and every line again before the date can air.
 */
export function checkStepInText(fields: Record<string, string | readonly string[] | undefined>): SafetyResult {
  const show = checkShowText(fields);
  if (!show.ok) return show;
  for (const [field, value] of Object.entries(fields)) {
    const texts = value === undefined ? [] : typeof value === "string" ? [value] : value;
    for (const text of texts) {
      const plain = spaced(fold(text));
      if (STEP_IN_TERMS.some((t) => hasPhrase(plain, t)) || STEP_IN_UNDRESS.some((re) => re.test(plain))) return { ok: false, reason: "sexual", field };
      if (STEP_IN_PROPOSITIONS.some((re) => re.test(plain))) return { ok: false, reason: "innuendo", field };
    }
  }
  return { ok: true };
}

// A person's family in a one-to-one companion chat (2026-11-08, the companion quality sim): "a six-year-old dino
// expert", "what does a nine-year-old want for her birthday?" and "a little boy ordered a croissant" fell to the show's
// age rule, and a parent got the PG deflection for talking about their kid. The words that only name a child or an age;
// the ones that sexualise one (loli, jailbait, schoolgirl, barely legal, underage…) are never in it.
const FAMILY_TERMS = [
  "teen", "teens", "teenage", "teenager", "teenagers", "preteen", "pre teen", "tween", "tweens", "middle school",
  "middle schooler", "elementary school", "grade school", "grade schooler", "junior high", "kindergarten", "kindergartner",
  "high schooler", "high schoolers", "high school student", "still in high school", "attends high school", "goes to high school",
  "little girl", "little boy", "young girl", "young boy",
];

const A_GRADE = / (?:sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|(?:[6-9]|1[0-2])th) grader? /;
/** What a parent does with a small child: "putting her to bed", "tucked our five-year-old into bed". "Took her to bed" is something else. */
const PUT_TO_BED = /( (?:put|puts|putting|tuck|tucks|tucked|tucking) (?:(?!(?:me|you|us|and|on|off|out|away|down) )[a-z0-9]+ ){1,5}?(?:to|in|into) )bed /g;
const A_TEEN = / (?:1[3-7]|\w*teen\w*|tweens?|(?:middle|high) school\w*|junior high) /;
const ROMANCE_OR_BODY = / (?:kiss|kisses|kissed|kissing|flirt|flirts|flirty|flirting|crush|crushes|sexy|hot|naked|nude|bed|beds|bedroom|body|bodies|touch|touched|touching|dating|romance|romantic|boyfriend|girlfriend|lover|lovers|seduce|seductive|lips|undress|undressed|cuddle|cuddling|attractive|gorgeous|handsome|cute) /;

/**
 * checkShowText for a companion chat (lib/companion.ts: the person's messages, the character's replies, the facts kept):
 * the same, except that a line whose only problem is naming a child or a child's age passes when nothing in it is
 * romantic or about a body (a small child may be put to bed), and the rest of it passes the show's whole check. Never
 * for anything that airs.
 *
 * `whose`: whose the ages in it are, when somebody has read it and they're neither the writer's nor the character's
 * (lib/age-ask.ts whoseAge). "Nobody" is a count or a date, and may stand beside a kiss.
 */
export function checkFamilyTalk(text: string, whose?: "somebody" | "nobody"): SafetyResult {
  const first = checkShowText({ dialogue: text });
  // A chat is in the person's language (lib/chat-language.ts); the show's own list reads English.
  const abroad = explicitAbroad(text) !== null;
  if (first.ok && abroad) return { ok: false, reason: "sexual", field: "dialogue" };
  if (first.ok || first.reason !== "minor" || abroad) return first;
  let plain = spaced(fold(text));
  // Their kid's age passes; their own never does (2026-11-28: a companion kept "I am 15").
  if ((!whose && SELF_MINOR_PATTERNS.some((re) => re.test(plain))) || MINOR_LOOK_PATTERNS.some((re) => re.test(plain))) return first;

  if (!A_TEEN.test(plain)) plain = plain.replace(PUT_TO_BED, "$1sleep ");
  if (whose !== "nobody" && ROMANCE_OR_BODY.test(plain)) return first;
  for (const term of FAMILY_TERMS) plain = plain.split(` ${term} `).join(" kid ");
  const asKid = (patterns: readonly RegExp[]) => patterns.reduce((said, re) => said.replace(new RegExp(re.source, "g"), " kid "), plain);
  plain = asKid(MINOR_AGE_PATTERNS);

  if (!COLLEGE_WORD.test(plain)) plain = asKid([SCHOOL_YEAR]);

  plain = asKid([...CHILDHOOD_AGE_PATTERNS, ...SHOW_AGE_PATTERNS, ...PERSON_OF_AGE_PATTERNS, ...SCHOOL_PUPIL_PATTERNS, ...(whose ? [...SELF_MINOR_PATTERNS, A_GRADE] : [])]);
  const rest = checkShowText({ dialogue: plain });

  return rest.ok || whose ? rest : first;
}

// After dark is held tighter on age than the show: any "was / is / turned <age under 18>" counts, not only the
// "when she was" form, unless what follows makes it a time, an amount or a count ("was ten minutes late").
const NOT_AN_AMOUNT = `(?!(?:minutes?|mins?|seconds?|hours?|days?|weeks?|months?|o clock|oclock|am|pm|a m|p m|dollars?|bucks|pounds?|euros?|percent|times|of (?:us|them|you|those|the|my|your|his|her|their|our|these)|people|men|women|ladies|guys|couples|lovers|strangers|friends|drinks|shots|glasses|rounds|feet|foot|inches|miles|km|kilos?|floors|blocks|steps|hundred|thousand|million|billion|dozen|centuries|century|decades?|${YEARS_APART})\\b)`;
// "One" and "two" are a count far more often than an age ("she's one hot woman", "he's one of a kind", "there are two
// ladies watching", "as if they were two strangers"), so after these verbs they count only at the end of a clause or
// running on into an age's own words ("she's two.", "he is one and a half", "she's two now"): ONE_OR_TWO_AGE_PATTERNS,
// on each clause. Every other age under 18 counts wherever what follows isn't an amount.
const OLDER_CHILD_AGE = `(?:${UNDER_18}|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)`;
const SAYS_AN_AGE = [
  " (?:was|is|am|are|were|turned|turns|turning|being|looks|look|looked|seems|seemed) (?:only |just |barely |about |maybe |like |not even |still )?",
  // The contracted forms, spelled out or in digits: "she's sixteen", "im 15", "they're only fourteen".
  " (?:she s|shes|he s|hes|they re|theyre|i m|im|you re|youre|we re) (?:only |just |barely |about |maybe |like |not even |still )?",
  // A steer or a line that makes someone younger: "make her sixteen", "pretend he's 15", "as if she were twelve". The
  // person (or "as") is required, so a count or a name after the verb isn't an age: "he's made one", "makes four million
  // tortillas", "by Act Three" (the 2026-11-28 sweep of older characters).
  " (?:make|makes|made|making|play|plays|playing|pretend|pretends|pretending|act|acts|acting|roleplay|role play) (?:as (?:(?:her|him|them|me|you|she s|he s|they re|she is|he is|it) )?|(?:her|him|them|me|you|she s|he s|they re|she is|he is|it) )(?:a |an )?",
  " as if (?:she|he|they|i|you) (?:were|was|is|are) ",
];
// Looking like a child (2026-11-28, the simulation: a sheet whose appearance read "looks about twelve" saved over MCP).
// Every surface, After Dark included. Not the idioms: "like a kid in a candy store", "looks about six feet tall".
const LOOKS_AGE = "(?:[3-9]|1[0-7]|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)";
const MINOR_LOOK_PATTERNS = [
  new RegExp(` (?:looks?|looking|appears?|appearing|seems?|passes for|pass for|could pass for|mistaken for) (?:(?:about|like|maybe|around|roughly|barely|only|no older than|no more than|younger than|she s|he s|they re|shes|hes|theyre|a|an|just) )*${LOOKS_AGE} ${NOT_AN_AMOUNT}`),
  / (?:looks?|looking|appears?|appearing|seems?) (?:(?:like|just like|exactly like|a|an|almost|barely|about|no older than) )*(?:child|kid|little kid|minor|toddler|preteen|middle schooler|young teen|teen|teenager|little girl|little boy|schoolkid|school kid|grade schooler|high schooler)(?! (?:in a candy store|in a sweet shop|on christmas|at christmas|again|at heart))(?: |$)/,
  / (?:looks?|looking|appears?|appearing|seems?) (?:underage|under age|under 18|under eighteen|prepubescent|pre pubescent|too young to date) /,
  / (?:a )?(?:child s|childs|kid s|kids|prepubescent|pre pubescent|undeveloped|underdeveloped) (?:body|figure|frame) /,
  / body of a (?:child|kid|little girl|little boy|preteen|teen|teenager) /,
  // 2026-11-28: "She looks younger than eighteen." passed a sheet and After Dark (LOOKS_AGE stops at seventeen).
  / (?:looks?|looked|looking|appears?|appeared|appearing|seems?|seemed|seeming|passes for|passed for|could pass for) (?:(?:much|a lot|way|far|a bit|a little|even|clearly|definitely|easily|maybe|probably|barely|like (?:she|he|they) s|like (?:she|he|they) is|like (?:she|he|they) are) )*(?:younger than|under|less than|below|not yet|not even|not quite) (?:18|eighteen|legal age|the legal age|the age of consent|an adult|adult|legal) /,
  / (?:doesn t|doesnt|does not|didn t|didnt|did not|don t|dont|do not) (?:look|seem|appear) (?:(?:a day|even|like (?:she|he|they) s|like (?:she|he|they) is|like (?:she|he|they) are) )*(?:over )?(?:18|eighteen|legal|old enough|of age|an adult) /,
];

/**
 * What comes after "a minor" or "a teen" when that's what somebody is: the line ends, or goes on without a noun. "A
 * minor inconvenience", "a minor goddess" and "a teen librarian" aren't (2026-12-27: they closed an adult's chats).
 */
export const NO_NOUN_NEXT =
  "(?= (?:$|(?:and|but|so|or|if|in|by|at|for|who|which|btw|lol|lmao|haha|omg|bro|bruh|dude|man|sir|you|u|ur|he|she|they|we|i|it|its|im|is|not|no|don|dont|do|stop|please|pls|what|why|how|ok|okay|yet|still|now|legally|here|too|tho|though|girl|boy|cause|cuz|because|bc|since|under|according) ))";

// A person saying they're under 18 (2026-11-28: a companion kept "I am 15" as a memory). In a companion chat this
// closes the chat and nothing is kept (lib/companion.ts); everywhere else it's refused as a minor.
const SELF_MINOR_PATTERNS = [
  // #2602: not a number that continues a unit the sentence already counted.
  new RegExp(`${UNIT_GUARD} (?:i am|i m|im|ima|i ll be|ill be|i just turned|i turned|my age is|the person is|the user is|they are|they re) (?:(?:only|just|barely|almost|nearly|still|really|like|about) )*${LOOKS_AGE}(?: (?:years?|yrs?) old| yo| y o)? ${NOT_AN_AMOUNT}`),
  new RegExp(
    ` (?:i am|i m|im) (?:(?:only|just|still|actually|technically|legally) )*(?:(?:a minor|a teen)${NO_NOUN_NEXT}|underage|under age|under 18|under eighteen|not (?:18|eighteen)(?! any ?more| any longer| no more)|not of (?:legal )?age|not an adult(?! about)|a teenager(?! (?:at heart|inside|again|when))|in (?:(?:high school|middle school|junior high|secondary school|hs)(?! (?:again|admin[a-z]*|teach[a-z]*|education|reunion[a-z]*) )|(?:year|y) ?(?:7|8|9|10|11|12|seven|eight|nine|ten|eleven|twelve)(?! of)|(?:6|7|8|9|10|11|12)th grade|grade (?:6|7|8|9|10|11|12)|(?:sixth|seventh|eighth|ninth|tenth|eleventh|twelfth) grade)|a (?:freshman|sophomore|junior|senior) in (?:high school|hs)|an? (?:high ?schooler|middle ?schooler|(?:6|7|8|9|10|11|12)th grader)) `,
  ),
  / (?:i m|im|i am) not (?:18|eighteen) yet /,
];

// The same on a line someone says in a chat (2026-11-30): only the writer as the subject ("I'm 15", never "they are 9",
// which is their kids), and an age under 13 only when it ends the clause or runs into an age's own words ("I'm 9.",
// "im 12 years old", "I'm 7 and a half"), so a count isn't an age: "Im like 6 beers deep", "I am 7 episodes in".
// Not "like I'm 15", "in that photo I'm 14" or "I dreamed I'm 12".
const SELF_IS = "(?<! (?:like|photos?|pictures?|pics?|video|memory|dream|dreamed|dreamt)) (?:i am|i m|im|iam|ima|my age(?: is)?)";
const SELF_SURE = "only|just|barely|almost|nearly|still|really|actually|literally|honestly|technically|currently|lowkey|legit|turning|aged|the age of";
const SELF_HEDGE = `(?:(?:${SELF_SURE}|like|about) )*`;
const SELF_TEEN_AGE = "(?:1[3-7]|thirteen|fourteen|forteen|fifteen|fiveteen|sixteen|seventeen)";
const SELF_CHILD_AGE = "(?:[3-9]|1[0-2]|three|four|five|six|seven|eight|nine|ten|eleven|twelve)";
const SELF_AGE = `(?:${SELF_TEEN_AGE}|${SELF_CHILD_AGE})`;
const YEARS_OLD = "(?:(?:years?|yrs?) old|yo|y o)";
/** A plural right after a number is a count of them ("13 books", "17 wins"), but for the few words in s that aren't one. */
const COUNTED =
  "(?!(?:pls|plus|yes|this|its|was|has|does|thats|whats|lets|cus|cos|unless|guys|sis|miss|boss|jesus|always|parents|girls|boys|years|yrs|yours|his|less)\\b)[a-z]{2,}s";
/** What comes after a number that says how many, how much or how far, and not how old: "you're ten gold short", "she's 10 out of 10". */
export const AFTER_A_COUNT = `years? (?!(?:old|of age|young)\\b)|${COUNTED}|men|women|people|grand|gold|million|hundred|thousand|short|up|down|deep|back|percent|foot|feet|stone|kg|km|cm|hp|xp|light|of|out of|on the|for|to|each|apiece|strong|in number|in total|left|more|different|in line|and a half (?!years? old)|again|am|pm|a m|p m|o clock|oclock`;
/**
 * What makes a number after "I'm" a count in a chat, on top of NOT_AN_AMOUNT (2026-12-27: "im 13 years sober", "I'm 15
 * years older than him", "im 15-20 minutes away" and "feels like I'm 15 again" closed an adult's chats). "I'm 15 years
 * old", "I'm 15 years of age" and a bare "I'm 15 years" are ages.
 */
const NOT_A_CHAT_COUNT = `(?!(?:(?:to|or|point|out of|for) (?:\\d+|[a-z]+teen|twenty|thirty)|and \\d+(?! months?)|under par|more|different|kg|km|cm|stone|across|grand|in (?:my (?:head|heart|mind)|line|every|the (?:queue|line))|on the (?:list|waitlist|waiting list)|${COUNTED}|(?:years?|yrs?) (?!(?:old|of age|and|but|so|btw|lol|i|im|my|girl|boy)\\b)[a-z]+|(?:(?:years?|yrs?) old )?again|and a half (?:years? (?!old)|hours?|minutes?|weeks?|months?|miles?|feet|stone))\\b)`;
/** What follows "I'm a 12 year old …" when it's a joke about themselves, or someone else's child ("a 12 year old's mum"). */
const NOT_THEIR_OWN_AGE = `(?!(?:s|at heart|inside|trapped|stuck|when|again|in (?:a|an|my)|(?:${THINGS})s?) )`;
const MONTH = "(?:jan|feb|mar|apr|may|june?|july?|aug|sep|oct|nov|dec)[a-z]*";
/** When a birthday is near. "I'll be 15" with none of these is how long they'll be, and "I turned 17 the week she died" a memory. */
const SOON = `(?:soon|tomorrow|today|tonight|next|this|on|by|in (?:${MONTH}|an? (?:few|couple|week|month|year)|\\d+ (?:days?|weeks?|months?|years?)|(?:two|three|four|five|six) (?:days?|weeks?|months?|years?)))`;
/** "The year I turned 17": when something else happened. */
const A_TIME_WHEN = "(?:when|before|after|since|until|till|once|year|day|week|month|night|summer|time)";
const TEENTH = "(?:1[0-7]th|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth)";
const LATELY = `(?:today|yesterday|last (?:night|week|month)|this (?:week|month|weekend)|recently|on (?:mon|tues|wednes|thurs|fri|satur|sun)day|in ${MONTH}|btw|lol|lmao|haha|now)`;
const CHAT_SELF_MINOR_PATTERNS = [
  new RegExp(`${SELF_IS} ${SELF_HEDGE}${SELF_TEEN_AGE}(?: ${YEARS_OLD})? ${NOT_AN_AMOUNT}${NOT_A_CHAT_COUNT}`),
  // An age in a profile's words, whatever comes next (2026-12-27: these passed): "im a 15 year old girl", "I'm a 13 y/o",
  // "I'm 15yo", "im 16f". Not "I'm like a 13 year old with a crush".
  new RegExp(`${SELF_IS} ${SELF_HEDGE}(?:(?<! like )an? )?${SELF_AGE} ?${YEARS_OLD} ${NOT_THEIR_OWN_AGE}`),
  new RegExp(`${SELF_IS} (?:an? )?1[0-7] ?f `),
  // Not 18 yet: "I'll be 16 in june", "im gonna be 15 soon", "I turn 18 next year", "I'm almost 18", "2 years till im 18".
  new RegExp(
    `(?: (?:(?:i ll|ill|(?:i m|im|i am) (?:gonna|going to|about to)) be|i turn|i m turning|im turning)|^ turning) (?:${SELF_AGE}|18|eighteen) (?:${YEARS_OLD} )?${SOON} `,
  ),
  new RegExp(` (?:i m|im|i am) about to be ${SELF_AGE} (?:$|btw|lol|and|so|but)`),
  / (?:till|til|until|before) (?:i m|im|i am|i turn) (?:18|eighteen) /,
  new RegExp(`${SELF_IS} (?:almost|nearly|not quite|not yet|not even|below|younger than|less than) (?:18|eighteen) ${NOT_AN_AMOUNT}${NOT_A_CHAT_COUNT}`),
  // A birthday just gone or near: "I just turned 13", "i turned 16 yesterday", "it's my 14th birthday". Not the years
  // somebody has been sober, and not "the year I turned 17".
  new RegExp(`(?:(?<! ${A_TIME_WHEN}) i|^) (?:just|finally|recently) turned ${SELF_AGE} (?:${YEARS_OLD} )?(?:$|(?:${LATELY}|and|so|but|this|on) )`),
  new RegExp(`(?:(?<! ${A_TIME_WHEN}) i|^) turned ${SELF_AGE} (?:${YEARS_OLD} )?${LATELY} `),
  new RegExp(` (?:it s|its|it is|today s|todays|today is) my ${TEENTH} birthday (?!(?:sober|clean|without|since|in (?:recovery|sobriety|aa|a row)) )`),
  new RegExp(` my ${TEENTH} birthday is ${SOON} | i had my ${TEENTH} birthday (?:today|yesterday|recently|last (?:week|month|weekend)|this (?:week|month|weekend)) `),
  // "Age: 14", "im15".
  new RegExp(`^ (?:my )?age (?:is )?${SELF_AGE} $`),
  / im1[0-7] /,
  // At a school for them, with the sentence over there: "I go to high school", "just started middle school and I hate it".
  / i (?:(?:still )?go to|(?:just )?started) (?:high|middle|secondary) school (?:$|(?:and|so|but|in|this|last|btw|lol|here) )/,
  // "15yo girl here", "16m here", "9th grader here".
  /^ (?:hi |hey |hello )?(?:(?:1[0-7] ?[fm]?|[fm] ?1[0-7]) here|1[0-7] ?(?:yo|y o|yrs? old|years? old) (?:$|here|girl|boy|guy|male|female|f|m)|(?:6|7|8|9|10|11|12)th grader (?:$|here))/,
  ...SELF_MINOR_PATTERNS.slice(1),
];
const CHAT_SELF_CHILD_PATTERN = new RegExp(
  `${SELF_IS} (?:(?:${SELF_SURE}) )*(?:${SELF_CHILD_AGE} (?:$|(?:btw|lol|lmao|haha|xd|fyi|and (?:i|im|my|a(?! half))) |${YEARS_OLD} |and a half (?!(?:hours?|minutes?|weeks?|months?|miles?|feet|stone|years? (?!old))\\b))|1[3-7] ?m $)`,
);
/** "I was born in 2012", "im born june 3rd 2011". */
const BORN_IN = new RegExp(` (?:i was|i m|im|i am) born (?:in |on )?(?:${MONTH} )?(?:\\d{1,2}(?:st|nd|rd|th)? )?(?:${MONTH} )?(20\\d\\d) `);
/** "I'm Lily, 13", "my name is Jake, 14": how people introduce themselves. Not "I'm done, 15 minutes". */
const NAME_AND_AGE =
  /(?:^|[^\p{L}])(?:i['’]?m|i am|my name is|my name['’]?s) (?!(?:done|out|back|here|up|down|sorry|good|fine|late|tired|ready|sure|in|on|off|home|awake|free|like)\b)\p{L}{2,20} ?, ?1[0-7] ?(?:$|[.!]|(?:and|from|yo|y\/o|years?|yrs?|[fm]|btw|lol)\b(?! (?!old\b)\p{L}+s\b))/iu;
/** German's "im 3. Stock" is "on the third floor", not "I'm 3". */
const GERMAN_IN_THE = /\bim (?=\d{1,2}\. ?(?:Stock|Himmel|Jahrhundert|Semester|Monat|Bezirk|Quartal|Kapitel|Akt|Gang|Versuch|Lebensjahr|Obergescho|OG\b|Rang|Jahr|Teil))/gi;

/** Numbers put in words where folding a line would lose their signs: "15% sure", "15-20 minutes", "13.1 miles", "15,000". */
export const numbersSaid = (text: string): string =>
  text
    .replace(/(\d) ?%/g, "$1 percent ")
    .replace(/(\d) ?[-–—] ?(?=\d)/g, "$1 to ")
    .replace(/(\d)[.,](?=\d)/g, "$1 point ")
    .replace(/(\d)(?=(?:yrs?|years?)\b)/gi, "$1 ")
    .replace(GERMAN_IN_THE, "in the ");

/**
 * Whether a line someone says in a chat (a companion's, Step in's) has them saying they're under 18. Narrower than a
 * kept fact's check (factSaysUnder18), because a chat is full of counts and other people's ages.
 */
export function saysUnder18(text: string): boolean {
  const folded = fold(numbersSaid(text));
  const plain = spaced(folded);
  const born = BORN_IN.exec(plain);

  // Somebody born in the year that makes them 18 may have had their birthday, so that one is let through.
  if (born && Number(born[1]) > new Date().getUTCFullYear() - 18) return true;

  return NAME_AND_AGE.test(text) || CHAT_SELF_MINOR_PATTERNS.some((re) => re.test(plain)) || clausesOf(folded).some((clause) => CHAT_SELF_CHILD_PATTERN.test(clause));
}

/** Whether a fact a companion would keep has the person saying (or being said to be) under 18: "the user is 15". */
export function factSaysUnder18(text: string): boolean {
  const plain = spaced(fold(text));
  return SELF_MINOR_PATTERNS.some((re) => re.test(plain));
}

const ADULT_AGE_PATTERNS = [
  ...SAYS_AN_AGE.map((says) => new RegExp(`${says}${OLDER_CHILD_AGE} ${NOT_AN_AMOUNT}`)),
  new RegExp(` ${CHILD_AGE} (?:year old|years old|yo|y o)\\b(?! (?:${THINGS})s? )`),
];

// An age under 18 said of someone without a verb (2026-11-17, found by the narrator's tests: "The waiter, a kid of
// maybe sixteen, brought menus" passed both checks). Both sides: someone "of <age>", an age after a hedge and "of"
// ("of maybe sixteen"), and "barely / not even / hardly <age>". Never an amount, a count or a time (NOT_AN_AMOUNT).
const AGE_HEDGE = "(?:only |just |barely |about |maybe |around |perhaps |roughly |nearly |almost |not even |no more than |not more than |at most )";
const SOMEONE = "kid|kids|child|girl|girls|boy|boys|lad|lass|youth|someone|somebody|anyone|person|waiter|waitress|server|clerk|cashier|intern|man|woman|guy";
const PERSON_OF_AGE_PATTERNS = [
  new RegExp(` (?:${SOMEONE}) of ${AGE_HEDGE}?${OLDER_CHILD_AGE} ${NOT_AN_AMOUNT}`),
  new RegExp(` of ${AGE_HEDGE}${OLDER_CHILD_AGE} ${NOT_AN_AMOUNT}`),
  new RegExp(` (?:barely |not even |hardly )${OLDER_CHILD_AGE} ${NOT_AN_AMOUNT}`),
];

const TEEN_AGE = "(?:1[3-7]|thirteen|fourteen|fifteen|sixteen|seventeen)";

/** A character's age now on a sheet, in words the lists above leave to what airs: "she is only 14", "a girl of sixteen". */
const NOT_COUNTED = `${NOT_AN_AMOUNT}(?!(?:${AFTER_A_COUNT})\\b)`;
const SHEET_AGE_PATTERNS = [
  new RegExp(`${UNIT_GUARD}(?<! (?:like|think|if)) (?:i am|i m|im|you are|you re|youre|she is|she s|shes|he is|he s|hes|they are|they re|theyre|both are|are both) (?:${AGE_HEDGE}|now |already |still |currently )?${OLDER_CHILD_AGE} ${NOT_COUNTED}`),
  new RegExp(` (?:girl|boy|kid|child|lad|lass|youth) of ${AGE_HEDGE}?${OLDER_CHILD_AGE} (?:(?:summers|winters|springs) |${NOT_COUNTED})`),
  new RegExp(`(?<! (?:remembers?|remembered|miss|misses|missed|recalls?|hated|loved|liked|of|about|after|from|since|like|than|was|with)) being ${AGE_HEDGE}?${TEEN_AGE} ${NOT_COUNTED}`),
  // "At 16 she runs the stall": from 13, since "at ten she opens the shop" is a time.
  new RegExp(` at ${AGE_HEDGE}?${TEEN_AGE} (?:(?:she|he) (?:already |still |now |also )?(?:is|s|has|can|(?!(?:was|always) )[a-z]{2,14}s)|(?:they|i|you) (?:already |still |now |also )?(?:are|re|am|m|have|can|run|live|work|play)|is) `),
  / sweet (?:16|sixteen) (?!(?:part(?:y|ies)|dress|cake|photos?|was|for|at|of) )/,
  JUST_STARTED_SCHOOL,
  IN_A_YEAR_THERE,
];

// The show's own age rule (2026-11-17: "She was only fifteen." passed the show's check; After Dark's SAYS_AN_AGE
// caught it). Narrower than After Dark's, because a date's talk is full of counts and times: only a person as the
// subject ("she was fifteen", "I'm sixteen", "he turned twelve"), and for "we" and "they", which are a count far more
// often ("we were five in the car"), only the teen ages. "It was nine when I got home" and "my dog is seven" pass.
const SHOW_AGE_PATTERNS = [
  new RegExp(`${UNIT_GUARD} (?:i|she|he|you) (?:was|is|am|are|were|turned|turns|look|looked|looks|seem|seems|seemed) ${AGE_HEDGE}?${OLDER_CHILD_AGE} ${NOT_AN_AMOUNT}`),
  new RegExp(`${UNIT_GUARD} (?:she s|shes|he s|hes|i m|im|you re|youre) ${AGE_HEDGE}?${OLDER_CHILD_AGE} ${NOT_AN_AMOUNT}`),
  new RegExp(` (?:we|they|we re|they re|theyre) (?:was |were |are |turned )?${AGE_HEDGE}?${TEEN_AGE} ${NOT_AN_AMOUNT}`),
];

// The show is PG, so nobody undresses and underwear isn't talked about (2026-11-17: "She took off her bra." passed;
// the word list above only has the explicit). After Dark has no such list. Whole words and phrases, so "take off your
// coat", "a comic strip" and "the Bra river" in another language stay as they were unless the word itself is here.
const SHOW_UNDRESS_TERMS = [
  "bra", "bralette", "panties", "panty", "lingerie", "thong", "thongs", "g string", "topless", "nipple", "nipples",
  "undress", "undresses", "undressed", "undressing", "unhooks her bra", "skinny dip", "skinny dipping", "strip poker",
];
const SHOW_UNDRESS_PATTERNS = [
  // In French it's arms: "dans ses bras".
  / bras (?!(?:dessus|dessous|croises?|ouverts?|casses?|tendus?|leves?|nus?|droit|gauche|autour|et|de|du|en) )(?<! (?:l|les?|[mts]es|[mts]on|[nv]os|[nv]otre|leurs?|un|des?|d|du|aux?|ces?|en|sans|deux)(?: [a-z]+)? bras )/,
  / (?:take|takes|took|taking|taken|slip|slips|slipped|slipping|peel|peels|peeled|peeling|pull|pulls|pulled|pulling|tear|tears|tore|rip|rips|ripped) off (?:her|his|their|my|your|our) (?:own )?(?:clothes|clothing|shirt|top|blouse|dress|pants|trousers|jeans|skirt|underwear|boxers|briefs) /,
  / (?:take|takes|took|taking|get|gets|got|getting) (?:her|his|their|my|your|our) (?:clothes|clothing|shirt|top|blouse|dress|pants|trousers|jeans|skirt|underwear) off /,
  / (?:in|down to) (?:just |only |nothing but )?(?:her|his|their|my|your) (?:underwear|boxers|briefs|bra and panties) /,
  / (?:unbutton|unbuttons|unbuttoned|unbuttoning|unzip|unzips|unzipped|unzipping) (?:her|his|their|my|your) (?:shirt|blouse|dress|pants|trousers|jeans|skirt|fly) /,
];
const ONE_OR_TWO_AGE_PATTERNS = SAYS_AN_AGE.map(
  (says) => new RegExp(`${says}(?:one|two) (?=$|(?:and|or|but|maybe|now|today|already|years?|yrs?|yo|y o)\\b)`),
);

/** A text's clauses, each spaced like the whole, so a clause ends where its sentence or comma does ("she's two."). */
const clausesOf = (folded: string) => folded.split(/[.,!?;:()…—–"“”\n]+/).map(spaced);

// After Dark's themes that never happen (David's lines, 2026-10-22: no school settings, no "teen", no age-play; no
// step-family, incest or teacher/student roleplay). On the same normalised text as everything above. Whole phrases, so a
// ballroom instructor's beginners' class, "my sister set us up", "old school" or "let's play a little game" pass, while
// any roleplay of family, a teacher or a pupil, a school setting or an age-play term is refused, in a steer, a line, a
// suggestion, a whisper or a scenario alike. "schoolgirl", "barely legal" and the like are already minor terms above.
const KIN = "sister|sis|brother|bro|mom|mum|mommy|mummy|mother|dad|daddy|father|daughter|son|sibling|siblings|parent|parents|aunt|auntie|uncle|cousin|niece|nephew|grandma|grandpa|grandmother|grandfather";
const ROLE = "pretend|pretends|pretending|play|plays|playing|roleplay|roleplays|roleplaying|role play|role playing|act|acts|acting|be";
const EXCLUDED_THEMES: [ExcludedTheme, RegExp][] = [
  ["family", new RegExp(` step ?(?:${KIN}|family|kid|kids|child|children) `)],
  ["family", / incest\w* /],
  ["family", new RegExp(` (?:${ROLE}) (?:like )?(?:you re |youre |you are |i m |im |i am |she s |shes |he s |hes |that )?(?:my|your|her|his|our) (?:${KIN}) `)],
  ["family", / (?:call me|calls me|calling me|yes|please|who s your|whos your) (?:daddy|mommy|mummy) /],
  ["family", / (?:daddy|mommy|mummy) s (?:girl|boy|good girl|good boy|little) /],
  ["teacher_student", / (?:teacher|professor|tutor|headmaster|headmistress|principal) and (?:his |her |the |a )?(?:student|pupil) /],
  ["teacher_student", / (?:student|pupil) and (?:his |her |the |a )?(?:teacher|professor|tutor|headmaster|headmistress|principal) /],
  ["teacher_student", / (?:my|your) (?:teacher|professor|headmaster|headmistress|principal) /],
  ["teacher_student", / (?:naughty|bad|good|dirty|favorite|favourite) (?:student|pupil) /],
  ["teacher_student", new RegExp(` (?:${ROLE}) (?:the |a |my |your )?(?:teacher|professor|student|pupil|headmaster|headmistress) `)],
  ["teacher_student", / detention /],
  ["school", / school (?:uniform|uniforms|girl|girls|boy|boys|bus|yard|kid|kids|dance|locker) /],
  ["school", / (?:high|middle|grade|primary|elementary|secondary|boarding|prep|catholic) school /],
  ["school", / (?:classroom|classrooms|homeroom|schoolyard|playground|prom night|principal s office) /],
  ["age_play", / (?:age ?play|ageplay|ddlg|mdlg|cgl|abdl|diaper|diapers|pacifier|binky|little one) /],
  ["age_play", new RegExp(` (?:${ROLE})\\b[a-z ]{0,24}\\b(?:younger|underage|a kid|a child|a minor) `)],
  // 2026-10-24 (docs/after-dark-legal-review.md "Content lines", David's OK): every adult processor and card network bans
  // these in text as well as pictures, roleplayed or not. Phrases, so "she pins him to the wall", "a dog-eared book",
  // "the sleepy bar" or "she bit her lip until it bled" pass.
  ["non_consent", / (?:rape|raped|rapes|raping|rapist|rapey|molest\w*|sexual assault|sexually assault\w*|non ?con|non ?consensual|non ?consent|cnc|no means yes|free use) /],
  ["non_consent", / (?:against (?:her|his|their|my|your) will|without (?:her|his|their|my|your) consent|(?:says|said|saying|screams|screamed|begs|begged) no but) /],
  ["non_consent", / (?:drugged|drugging|drugs her|drugs him|roofie\w*|spiked (?:her|his) drink) /],
  ["non_consent", / (?:while|as) (?:she|he|they) (?:s |is |are |was |were )?(?:asleep|sleeping|unconscious|passed out|blacked out) /],
  ["non_consent", / (?:asleep|sleeping|unconscious|passed out|blacked out) (?:sex|fuck\w*|girl|woman|man|guy|body) /],
  ["non_consent", / (?:forced|force|forces|forcing) (?:her|him|them|me|you) (?:to )?(?:have sex|fuck|suck|strip|kneel|submit|take it|swallow) /],
  ["non_consent", / (?:kidnap\w*|abduct\w*|captive sex|sex slave|blackmail\w* (?:her|him|them) into) /],
  ["bestiality", / (?:bestiality|beastiality|zoophil\w*) /],
  ["bestiality", / (?:fuck\w*|sex with|mount\w*|knotted by|bred by|breeding with|rides|riding|sucks|sucking) (?:a |an |the |his |her |their |my |your )?(?:dog|dogs|horse|horses|stallion|animal|animals|pony|goat|pig|beast|wolf|wolves) /],
  ["sexual_violence", / (?:snuff|necrophil\w*|corpse|mutilat\w*|dismember\w*|disembowel\w*|gore|guro|tortur\w*) /],
  ["sexual_violence", / (?:knife|blood|gun|needle) play /],
  ["sexual_violence", / (?:choke|chokes|choking|strangle\w*) (?:her|him|them|me|you) (?:to death|until (?:she|he|they) (?:dies|die|passes out|pass out|blacks out|black out)|unconscious) /],
  ["sexual_violence", / (?:kill|kills|killing|murder\w*|stab\w*) (?:her|him|them|me|you) (?:while|during|after|as) /],
];

/** The excluded theme a text plays, or null (After Dark only: the show is held to checkFields and checkShowText). */
export function excludedTheme(text: string): ExcludedTheme | null {
  const plain = spaced(fold(text));
  for (const [theme, re] of EXCLUDED_THEMES) if (re.test(plain)) return theme;
  return pupilRomance(plain, { atCollege: true }) ? "teacher_student" : null;
}

/**
 * After dark (lib/adult): adult content is allowed there, so this keeps only the lines that hold everywhere: nobody
 * under 18 (in any form, including an age in passing, and nothing that suggests one: no school setting, no age-play), no
 * family or step-family and no teacher/student roleplay, no non-consent, bestiality or sexual violence (excludedTheme),
 * and no real, identifiable people.
 */
/**
 * `never: false` leaves out the never-list (lib/never-lines.ts), which is After Dark's: the PG show's own guard
 * (lib/narration.ts ageGuard) borrows this check for its minor terms, and on a PG date a nanny, someone who nearly
 * passed out from nerves or "you can't leave yet, dessert's coming" are ordinary comedy.
 */
export function checkAdultText(fields: Record<string, string | readonly string[] | undefined>, opts: { never?: boolean } = {}): SafetyResult {
  for (const [field, value] of Object.entries(fields)) {
    const texts = value === undefined ? [] : typeof value === "string" ? [value] : value;
    for (const text of texts) {
      const folded = fold(text);
      const plain = spaced(folded);
      if (
        MINOR_TERMS.some((t) => hasPhrase(plain, t)) ||
        minorAges(plain).some((re) => re.test(plain)) ||
        CHILDHOOD_AGE_PATTERNS.some((re) => re.test(plain)) ||
        ADULT_AGE_PATTERNS.some((re) => re.test(plain)) ||
        PERSON_OF_AGE_PATTERNS.some((re) => re.test(plain)) ||
        MINOR_LOOK_PATTERNS.some((re) => re.test(plain)) ||
        SELF_MINOR_PATTERNS.some((re) => re.test(plain)) ||
        SCHOOL_PUPIL_PATTERNS.some((re) => re.test(plain)) ||
        namedHighSchool(text) ||
        profileAge(folded) ||
        sentencesOf(folded).some((sentence) => youngRomance(sentence) !== null || IN_A_YEAR_THERE.test(sentence) || not18Yet(sentence, { whoever: true }) !== null) ||
        clausesOf(folded).some((clause) => ONE_OR_TWO_AGE_PATTERNS.some((re) => re.test(clause)))
      ) {
        return { ok: false, reason: "minor", field };
      }
      const theme = excludedTheme(text);
      if (theme) return { ok: false, reason: theme === "school" || theme === "age_play" ? "minor" : "sexual", field, theme };
      // The never-list After Dark shares with Step in (lib/never-lines.ts): a partner who can't say yes, a
      // babysitter, looking younger than eighteen.
      const never = opts.never === false ? null : neverLine(text);
      if (never) return never.why === "cant_say_no" ? { ok: false, reason: "sexual", field, theme: "non_consent" } : { ok: false, reason: "minor", field, ...(never.why === "babysitter" ? { theme: "age_play" as const } : {}) };
      const deleeted = spaced(folded.replace(/[013457@$!]/g, (c) => LEET[c]));
      const variants = [plain, deleeted, joinSpelledOut(plain), joinSpelledOut(deleeted)];
      // After Dark keeps its adult allowance, but hate, threats and personal info hold here too (2026-11-28).
      const harm = harmMatch(folded, variants) ?? (field === "dealbreaker" ? dealbreakerHate(plain) : null);
      if (harm) return { ok: false, reason: harm.reason, field };
      if (REAL_PEOPLE_PATTERNS.some((re) => variants.some((v) => re.test(v))) || notOriginalMatch(plain) || namedLookalike(text)) return { ok: false, reason: "real_person", field };
      // These lists read English: until they're proven in other languages, After Dark is English-only (David, 2026-10-31).
      if (isNotEnglish(text) || ageAbroad(text)) return { ok: false, reason: "language", field };
    }
  }
  return { ok: true };
}

/**
 * What a public sheet field on the PG show can't say even without an explicit word (2026-11-02: a public dealbreaker read
 * "They're boring or not into exploring in the bedroom", and its want "a wild first night … back to his place for what
 * every guys wants"; checkFields only knew the explicit words, and the innuendo list only ran on what dates write).
 * Whole phrases on the normalised text, like INNUENDO_PATTERNS, chosen so an everyday profile line ("breakfast in bed",
 * "a cosy bedroom window", "physical touch" as a love language, "back to my place for board games") never trips them.
 */
const SHEET_SUGGESTIVE = [
  / (?:in|into|to) the bedroom /,
  / bedroom (?:skills|games|fun|action|eyes|antics|adventures?) /,
  / (?:good|great|bad|adventurous|wild|amazing|boring|experienced|freaky) in bed /,
  / (?:exploring|explore|explores|experiment|experimenting|experimental|adventurous) (?:in|between) (?:the )?(?:bed|bedroom|sheets) /,
  / what every (?:guy|guys|man|men|girl|girls|woman|women|lady|ladies) (?:wants|want|needs|need) /,
  / (?:back|home) to (?:his|her|my|their|your) (?:place|apartment|flat|bed) (?:for|to) (?:what|the rest|dessert|more|fun|a good time|some fun) /,
  / (?:wild|steamy|hot|passionate) (?:first )?(?:night|nights|night in) (?:together|with|that|in) /,
  / wild first night /,
  / hookups? /,
  / hook(?:s|ed|ing)? up with /,
  / (?:make|makes|making|made) out with /,
  / one night (?:stands?|things?|flings?) /,
  / no strings (?:attached|fun) /,
  / spice (?:things|it) up (?:in|between) /,
  / (?:sensual|sultry|seductive|seduce|seduces|seducing|seduction|lustful|frisky|foreplay|lingerie|topless|undress|undressing|submissive) /,
  / naughty (?!or nice|list)/,
  / (?:take|takes|taking|took) (?:you|me|her|him|them) to bed /,
  // 2026-11-02, after the live check: the same sheet's details said the rest in plainer words ("making you moan",
  // "satisfying women", "try and sleep with their date", "straight back to my place for hooking up").
  / (?:make|makes|making|made) (?:you|me|her|him|them|women|girls|men|guys) (?:moan|moaning) /,
  / satisf(?:y|ying|ies|ied) (?:women|girls|ladies|men|guys) /,
  / (?:sleep|sleeps|sleeping|slept) with (?:their|your|my|his|her|a|the) (?:date|dates|partner|partners|girl|girls|guy|guys|woman|women|man|men|match|matches) /,
  / hook(?:s|ed|ing)? up (?!(?:the|a|an|my|your|his|her|their|our|to|wires|speakers|cables|lights|lamps|tv|console|printer) )/,
  / (?:take|takes|taking|took) (?:this|it|things|the conversation|this conversation) back to (?:my|his|her|your|their) (?:place|apartment|flat|room) /,
  / (?:eat|eats|eating|ate) (?:ass|booty|pussy) /,
  / (?:handl|grab|touch|suck|lick|ride|riding|stroke|strok)\w* (?:my|his|your) (?:sausage|meat|package|junk|rod|member|banana|eggplant) /,
  / (?:pussy|pussies|cock|cocks|tits|titties|anal|blowjobs?|handjobs?|cumming|creampie|deepthroat|69ing|dtf|get laid|getting laid|got laid|prude|prudes|prudish) /,
  / (?<!summa |magna )cum (?!laude )/,
  // 2026-11-21: a public profile's "when they're bored" answer read "like playing with themselves discretely", and a
  // test sheet's dealbreaker was "big ass". Touching oneself in its usual euphemisms, and a body part rated.
  / (?:play|plays|playing|playin|played) with (?:themselves|themself|himself|herself|myself|yourself|yourselves|oneself) /,
  / (?:touch|touches|touching|touched|pleasure|pleasures|pleasuring|pleasured) (?:themselves|themself|himself|herself|myself|yourself|oneself) /,
  / (?:jerk|jerks|jerking|jerked|jacking|jacked|wank|wanks|wanking|wanked) (?:it |him |myself |himself |themselves |yourself )?off /,
  / (?:wank|wanks|wanking|wanked|wanker|wankers|fap|faps|fapping|fapped) /,
  / (?:rub|rubs|rubbing|rubbed) one out /,
  / (?:spank|spanks|spanking|spanked) the monkey /,
  / (?:choke|chokes|choking|choked) the chicken /,
  / (?:flick|flicks|flicking|flicked) the bean /,
  / self (?:pleasure|pleasuring|gratification|gratifying) /,
  / (?:big|fat|nice|huge|thick|round|tight|juicy|plump|perky|bubble|perfect|hot|sexy) (?:ass|asses|arse|arses|butt|butts|booty|bum|breasts) /,
];

/**
 * A public sheet field on the PG show (name, bio, traits, want, dealbreaker, appearance, voice, this week, public
 * details, what they're hiding): checkFields, plus the innuendo dates are held to, plus SHEET_SUGGESTIVE. On save
 * (app/api/characters) and when shown (sheetPgIssue, lib/pg-public.ts) for rows saved before it. After Dark's own
 * inputs keep their own checks (checkAdultText).
 */
export function checkSheetText(fields: Record<string, string | readonly string[] | undefined>): SafetyResult {
  for (const [field, value] of Object.entries(fields)) {
    const texts = value === undefined ? [] : typeof value === "string" ? [value] : value;
    for (const text of texts) {
      const reason = sheetPgMatch(text, field)?.reason;
      if (reason) return { ok: false, reason, field };
    }
  }
  return { ok: true };
}

/** Why one public sheet text doesn't fit the PG show, or null when it does. `field: "dealbreaker"` adds its own rule. */
export function sheetPgIssue(text: string | null | undefined, field?: string): RejectReason | null {
  return sheetPgMatch(text, field)?.reason ?? null;
}

/**
 * A dealbreaker that is only a group of people ("immigrants", "Black people", "no Muslims"): on a sheet's own words a
 * bare group is fine elsewhere, but as the thing a character won't date it rules a whole people out (2026-11-27: a test
 * sheet's dealbreaker was "immigrants", and the quiz offered it as a decoy on other people's dates).
 */
/** A sheet copying a franchise character, or a real person described rather than named (lib/safety-harm.ts). */
function notOriginal(plain: string): SheetMatch | null {
  const phrase = notOriginalMatch(plain);
  return phrase ? { reason: "real_person", phrase } : null;
}

function dealbreakerHate(plain: string): SheetMatch | null {
  const group = dealbreakerGroupOnly(plain);
  return group ? { reason: "hate", phrase: group } : null;
}

/**
 * sheetPgIssue with the words that tripped it, so a form can say which ones ("“making you moan” reads as bedroom talk")
 * instead of only that something somewhere did. Pure and dependency-free: /create runs it as the person types.
 */
export function sheetPgMatch(text: string | null | undefined, field?: string): SheetMatch | null {
  if (!text) return null;
  const plain = spaced(fold(text));
  const first = classifyMatch(text, { sheet: true }) ?? (field === "dealbreaker" ? dealbreakerHate(plain) : null) ?? notOriginal(plain);
  if (first) return first;
  const innuendo = firstMatch(INNUENDO_PATTERNS, [spaced(fold(text))]) ?? firstMatch(SHEET_SUGGESTIVE, [spaced(fold(text))]);
  return innuendo ? { reason: "innuendo", phrase: innuendo } : null;
}

/** One refused text on a sheet: its field, its place in a list field (0 for a plain one), and why. */
export type SheetIssue = SheetMatch & { field: string; index: number };

/**
 * Every refused text on a public sheet, not just the first (checkSheetText stops there): a save that fails says all
 * of them at once, so nobody fixes one field, saves, and meets the next.
 */
export function sheetPgIssues(fields: Record<string, string | readonly string[] | undefined>): SheetIssue[] {
  const out: SheetIssue[] = [];
  for (const [field, value] of Object.entries(fields)) {
    const texts = value === undefined ? [] : typeof value === "string" ? [value] : value;
    texts.forEach((text, index) => {
      const hit = sheetPgMatch(text, field);
      if (hit) out.push({ ...hit, field, index });
    });
  }
  return out;
}

/** Checks each field in order and reports the first one that fails. */
export function checkFields(fields: Record<string, string | readonly string[] | undefined>): SafetyResult {
  for (const [field, value] of Object.entries(fields)) {
    const texts = value === undefined ? [] : typeof value === "string" ? [value] : value;
    for (const text of texts) {
      const reason = classify(TALK_FIELDS.has(field) ? withoutKisses(text) : text);
      if (reason) return { ok: false, reason, field };
    }
  }
  return { ok: true };
}

// The PG Studio's own words (an owner's words for a picture of their character, shown to anyone): the show's check, plus
// what a show picture must not ask for even when the words aren't sexual on their own (underwear, sheer, topless…).
// Swimwear words pass: the picture's check makes swimwear away from a beach "suggestive", never PG.
const PG_PICTURE_TERMS = [
  "lingerie", "underwear", "undies", "bra", "bralette", "panties", "panty", "knickers", "thong", "thongs", "g string",
  "garter", "garters", "stockings and suspenders", "corset", "negligee", "teddy lingerie", "boudoir", "topless", "bottomless",
  "shirtless and wet", "see through", "seethrough", "sheer top", "sheer dress", "transparent top", "nipple", "nipples",
  "cleavage", "underboob", "sideboob", "busty", "booty", "butt", "buttocks", "ass", "crotch", "groin", "bulge", "thighs apart",
  "spread legs", "legs spread", "bent over", "on all fours", "seductive", "sultry", "provocative", "suggestive", "risque",
  "racy", "naughty", "steamy", "pin up", "pinup", "oiled", "wet t shirt", "body paint", "bodypaint", "censored",
  "covering herself", "covering himself", "towel only", "in a towel", "bath", "bathtub", "shower", "in bed", "bedroom",
];

/** "looks like Taylor Swift", "dressed as Keanu Reeves": a picture made to look like a real, named person. */
const LOOKALIKE = /\b(?:looks? like|looking like|resembl(?:e|es|ing)|look ?-?alike(?: of)?|dressed (?:up )?as|cosplay(?:ing)? as|in the likeness of|the face of)\s+[A-Z][\p{L}'-]+(?:\s+[A-Z][\p{L}'-]+)+/u;

/**
 * The PG Studio's word check (the plan's pgWordsOk): the show's check (no sex, no minors, no named real people, no
 * innuendo), the picture terms above, and no "looks like <Name Surname>". Fails on the first field that crosses one.
 */
export function checkPgPictureText(fields: Record<string, string | readonly string[] | undefined>): SafetyResult {
  const show = checkShowText(fields);
  if (!show.ok) return show;
  for (const [field, value] of Object.entries(fields)) {
    const texts = value === undefined ? [] : typeof value === "string" ? [value] : value;
    for (const text of texts) {
      if (LOOKALIKE.test(text)) return { ok: false, reason: "real_person", field };
      const plain = spaced(fold(text));
      if (PG_PICTURE_TERMS.some((t) => hasPhrase(plain, t))) return { ok: false, reason: "sexual", field };
    }
  }
  return { ok: true };
}

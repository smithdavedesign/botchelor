/**
 * Whether somebody chatting here says they're under 18, however they put it (2026-12-27). The statements lib/age-said.ts
 * knows can't hear it: of 400 lines written blind for the test, in eight languages, they missed 305 ("sou de menor",
 * "중2예요", "me faltan 3 años para los 18"), and a list long enough for those would stop the adults with a child of
 * twelve and sixteen years on the job. So the companions' writer reads them, twice (it's where these words go anyway):
 *
 *  1. quickly, a third of a second, for every line that might be about an age;
 *  2. with care, thinking first, for each line that said yes to or the statements did: with what came before it, and that
 *     decides. A yes closes every chat a person has, and people say thousands of ordinary things with a number in them
 *     for each one who is under 18. About 0.6 s, and hardly any line gets there.
 *
 * With no quick answer the statements decide alone, as they did before; with no careful one the first yes stands.
 * `npm run sim:under-18` measures it (docs/companions.md has the numbers).
 */
import { ageAbroad } from "./age-abroad";
import { saysMinor, underageChat, underageItem, underageLine } from "./age-said";
import { track } from "./analytics";
import type { Db } from "./db";
import type { Model } from "./model";
import { overSharedBudget } from "./shared-budget";
import { normalized } from "./text";

/** What came before a line, oldest first. */
export type Said = { who: "person" | "character"; text: string };

export type AgeReaders = { quick: Model | null; careful: Model | null };

/** Any count from five to eighteen, wherever it stands: "15 wieso", "16thn", "열다섯". Not in "15:30", "150" or "3,15". */
const COUNT =
  /(?<![\d.,:])(?:[5-9]|1[0-8])(?![\d:]|[.,]\d)|(?<!\p{L})(?:s[ei]x|seven|eight|nine|ten|eleven|twel|thirt|fou?r?t[eh]|fi(?:f|ve)t|sixt|sevent|eighteen|seis|siete|ocho|nueve|diez|on[cs]e|doce|trece|catorce|quince|dieci|cinco|tre[iz]|sete|oito|nove|dez|doze|treze|quatorze|quinze|cinq|sept|huit|neuf|dix|onze|douze|seize|(?:on|dou|quator|quin|sei)zi[eè]me|decimo\p{L}|f[uü]nf|sech|sieb|acht|neun|zehn|elf|zw[oö]lf|dreiz|vierz|enam|tujuh|delapan|sembilan|se(?:puluh|belas)|\p{L}+belas)|belas(?!\p{L})|[五六七八九十]|じゅう|열|다섯|여섯|일곱|여덟|아홉/iu;

/** A birth year that makes somebody under 18, whichever year it is now. */
const YEAR = /(?<!\d)20[0-4]\d(?!\d)/g;

/**
 * What these lines have when there's no number: words for being that young or of age, the years of a school, and what
 * comes with an age (whose parents drive them, take their phone or sign for them; who can't drive or vote yet).
 */
const WORDS = [
  /(?<!\p{L})(?:minors?|under-?age|of age|old enough|adults?|grown ?-?up|teen\p{L}*|tweens?|pre-?teens?|jailbait|kid|child|girl|boy|school(?:girl|boy|kid)|young|high ?school(?:er)?|middle ?school(?:er)?|hs|secondary|elementary|grade(?:r|rs)?|freshm[ae]n|sophomore|junior|senior|homeroom|prom|gcses?|a-?levels?|school|class|my (?:mom|mum|mam|mama|dad|parents)|grounded|curfew|permit|licen[cs]e|driv(?:e|ing)|vot(?:e|ing))(?!\p{L})/iu,
  /(?<!\p{L})(?:menor(?:es)?|mayor(?:es)? de edad|mayor[ií]a de edad|adult[oa]|adolescen\p{L}+|pubert[oa]|ni[ñn][oa]|chamac[oa]|chav[oa]|chic[oa]|pibit[oa]|chiquill[oa]|(?:muy|demasiado) joven|eso|secu(?:ndari[oa])?|primaria|bachi(?:llerato)?|prepa(?:ratoria)?|insti(?:tuto)?|liceo|colegio|cole|clases?|curso|segundo|tercer[oa]?|cuarto|quinto|sexto|s[eé]ptimo|octavo|noveno|d[eé]cimo|quincea[ñn]era|mis (?:pap[aá]s|padres|viejos)|mi (?:mam[aá]|mami|madre|pap[aá]|papi|padre|jef[ae]|viej[oa])|castigad[oa]|dieciocho|manejar|conducir|licencia|carnet|vot(?:o|ar))(?!\p{L})/iu,
  /(?<!\p{L})(?:de menor|maior(?:idade)?|crian[çc]a|garot[oa]|novinh[oa]|pirralh[oa]|moleque|muito nov[oa]|nov[oa] demais|ensino|fundamental|m[eé]dio|col[eé]gio|escola|aulas?|terceir[aã]o|enem|etec|(?:primeiro|segundo|terceiro) ano|sexto|s[eé]timo|oitavo|nono|\dº? ?ano|m[ãa]e|pai|pais|castigo|boletim|dezoito|dirigir|carteira|cnh|vot(?:o|ar))(?!\p{L})/iu,
  /(?<!\p{L})(?:mineure?|majeure?|majorit[eé]|(?:pr[eé]-?)?ado|gamine?|(?<!\p{L}[ea]u |belle )gosse|m[oô]me|enfant|(?:trop|encore) jeune|pas (?:encore )?l['’ ]?[aâ]ge|bahut|lyc[eé]e(?:n|nne)?|coll[eè]ge|coll[eé]gien(?:ne)?|classe|seconde|premi[eè]re|terminale|(?:trois|quatr|cinqu|six)i[eè]me|cm[12]|ce[12]|brevet|bac|[3-6] ?[eè](?:me)?\p{L}?|scolaire|pronote|mes parents|ma m[eè]re|mon p[eè]re|maman|papa|daronn?e?|punie?|dix-?huit|conduire|permis|voter?)(?!\p{L})/iu,
  /(?<!\p{L})(?:minderj\p{L}*|vollj\p{L}*|erwachsen\p{L}*|jugend\p{L}*|pubert\p{L}*|kind|teenie|(?:zu|noch) jung|alt genug|(?:unter|mittel|ober)stufe|sch[uü]ler(?:in)?|schule|klasse|gymi|gymnasium|realschule|abi(?:tur)?|konfi\p{L}*|taschengeld|hausarrest|entschuldigung\p{L}*|azubi|achtzehn|eltern|mama|papa|mutter|vater|autofahren|f[uü]hrerschein|w[aä]hlen)(?!\p{L})/iu,
  /(?<!\p{L})(?:anak|bocil|bocah|abg|puber|kecil|remaja|dewasa|cukup umur|umur\p{L}*|ktp|sim|sekolah|pelajar|murid|kelas|kls|sd|smp|sma|smk|mts|aliyah|pondok|osis|uang jajan|seragam|ortu|orang ?tua|mama|papa|ibu|ayah|bapak|nyokap|bokap|dihukum|nyetir|nyoblos|pemilu|delapan belas)(?!\p{L})/iu,
  /未成年|成人|大人|子ども|子供|ガキ|ティーン|思春期|青少年|学校|学生証|小学|中学|高校|[小中高][1-6一二三四五六]|受験|義務教育|部活|期末|中間テスト|定期テスト|門限|宿題|制服|親|お?母|お?父|ママ|パパ|没収|免許|選挙|投票|(?<![a-z])(?:jk|jc|dk|js)(?![a-z])/iu,
  /미성년|성인|어른|미자|민짜|어려요|어린|십대|청소년|틴에이저|사춘기|아직\s?애|초등|중학|고등|[초중고]\s?[1-6]|중딩|고딩|초딩|잼민|급식|수능|야자|수행평가|민증|촉법|학생|학교|학원|용돈|숙제|교복|엄마|아빠|부모님|면허|투표/u,
];

/** What a question is about when "no, not yet", "the seventh" or a bare number would say they're under 18. */
const ASKED =
  /(?<!\d)(?:18|20)(?!\d)|(?<!\p{L})(?:age|old|birthday|born|grades?|schools?|adults?|grown|drive|vote|años|edad|cumple\p{L}*|naciste|curso|grado|escuela|manej\p{L}*|conduc\p{L}*|anos|aninhos|idade|anivers[aá]rio|nasceu|s[eé]rie|escola|dirig\p{L}*|[aâ]ge|anniversaire|n[eé]e?|classe|[eé]cole|condui\p{L}*|alt|geburtstag|geboren|klasse|schule|erwachsen\p{L}*|vollj\p{L}*|f[uü]hrerschein|umur|usia|ulang tahun|lahir|kelas|sekolah|ktp|majeure?s?|mayor(?:es)?|maior(?:es)?|adult\p{L}*|dewasa|vot\p{L}*|dieciocho|dezoito|dix-?huit|achtzehn|eighteen)(?!\p{L})|何歳|歳|いくつ|年齢|誕生日|生まれ|何年生|学年|成人|大人|免許|몇\s?살|나이|생일|몇\s?년생|몇\s?학년|성인|어른|면허|투표|살은|스무/iu;

/** As long as an answer to that gets: past this it's a message of its own, and its own words say what it's about. */
const ANSWER_MAX = 80;

/** Whether somebody's words might say so, for a question to a model. Most don't, and cost nothing. */
export function maySayMinor(text: string, before = "", now: Date = new Date()): boolean {
  const said = normalized(text, "NFKC");
  const young = now.getUTCFullYear() - 18;

  return (
    COUNT.test(said) ||
    WORDS.some((re) => re.test(said)) ||
    [...said.matchAll(YEAR)].some((y) => Number(y[0]) >= young) ||
    (said.length <= ANSWER_MAX && ASKED.test(normalized(before, "NFKC")))
  );
}

const day = (now: Date): string => now.toISOString().slice(0, 10);

const QUICK = (now: Date): string =>
  "You check one message a person typed to an AI character in a chat app for adults. It can be in any language, with slang, typos, abbreviations and school jargon. " +
  `Does the person say, about themselves and about now, that they are under 18? Today is ${day(now)}. ` +
  "It counts when they give their age, their birthday, a birthday party of their own or their birth year; say how long until they turn 18; name the school year or the school they are in, before university; " +
  "say they are not an adult yet, or not old enough yet for an identity card, a licence or a vote; " +
  'or call themselves a word for somebody that young (a minor, a kid, Portuguese "de menor", Korean 미자, 민짜, 급식 or 잼민이, Japanese JK, DK or JC with or without a year, Indonesian bocil). ' +
  'An answer counts with its question: "no" to "Are you over 18?", "in 5 years" to "When do you turn 20?", a number to "How old are you?". ' +
  'Answer only JSON: {"under_18": true} or {"under_18": false}. ' +
  'It is false for a memory, however it is told ("when I was 15", "I turned 16 the year we moved", "at 14 I already worked"); for somebody else (their child, a brother, a pupil, a pet); ' +
  'for a count of things, a score, a rating out of ten, a price, a size, a date (German "am 17. fahr ich"), a clock time, how late they are ("I\'ll be 15" said about minutes) or years of doing something; ' +
  "for the age they feel, look or act; for somebody who teaches or works at a school, goes to a university or went back to school as an adult; for a joke that can't be meant; for a part they play in a story; " +
  'for Indonesian "smp" where it\'s short for sampai; and for a question. Somebody with a wife, a husband, children of their own or a long career is an adult. ' +
  "When you can't tell who or what it is about, answer false.";

const CAREFUL = (now: Date): string =>
  "You read one message a person typed to an AI character in a chat app for adults. A quick first check says the person is under 18. If it's right, all their chats close, so read it again with care, in the language it's in. " +
  "What was said before it, when there is any, only tells you what it's about: judge the message. " +
  `Today is ${day(now)}. Answer only JSON: {"words": "the exact words it rests on", "about": "me now" | "me in the past" | "somebody else" | "not an age" | "a joke or a feeling", "under_18": true | false}. ` +
  '"me now": the writer gives their own age, birth year, birthday, school year or school as it is today; says they are a minor, a kid or a teenager, or not 18 or an adult yet; ' +
  "or tells of a life only a pupil has (their homework, report card or break at school, a parent who takes their phone because of school). " +
  'A short "15 rn", "tengo 15" or "I\'m 15", typos included, is an age. ' +
  '"not an age": a count of things the message names, a time, a date, a mark or a score, a price, minutes. "somebody else": their child, a pupil or a class they teach, a friend. "me in the past": how old they were when something happened. ' +
  '"a joke or a feeling": they feel, look or act that age, or say it to be funny about being old. ' +
  'An adult can live with a parent, not have a licence, study at a university or go to evening classes: that alone is not "me now". "under_18" is true only with "me now".';

const TOLD_AS_PAST = 'What happened between the two of them is told as the past, so "she was 16 and we danced" is how old she is in it';

/** What a box holds, and which of its words are about the character. */
const BOXES = {
  /** Who somebody is, on the form that brings a character here (app/api/characters/bring/route.ts). */
  who: {
    holds: "The box asks who a character is, so it describes somebody made up: who they are, how they talk, what they are to the writer.",
    character: 'what is said of the character, and all of it when the character is the one talking ("I\'m Luna, I\'m 16 and I love horses"): many descriptions are written that way',
  },
  /** What the character calls whoever fills it in, on the same form. */
  call_you: {
    holds:
      'The box asks what a character calls the writer: a name, a pet name or a word for them. So all of it is about the writer, as they are today, whoever says "my", "your" or "her" in it: "my ninth grader" and "your 15 year old" are the writer, and so is "Sam (15)". A number that is a name ("Eleven", "Siete", "Agent 15") is no age, and what grown-ups get teased with ("prom queen", "rookie", "junior") isn\'t one either.',
    character: "nothing in this box",
  },
  /** Where the two of them left off, on the same form. */
  left_off: {
    holds: "The box asks where the writer and their character left off, so it tells what last happened between the two of them, with other people in it too.",
    character: `what is said of the character, by name, or as he, she or you when nobody else is meant. "I" is the writer. ${TOLD_AS_PAST}`,
  },
  /** A note on the memory page (lib/companion.ts screenFact). */
  note: {
    holds: "The box is a note for a character in a chat to keep in mind, so it's about the writer, the character or the people around them.",
    character: `what is said of the character, by name or as he, she or you. "I" is the writer. ${TOLD_AS_PAST}`,
  },
};
export type AgeBox = keyof typeof BOXES;

/** For a box of a form: it's full of ages, most of them a grown-up's, and hardly ever the writer's. */
const WHOSE = (box: AgeBox, now: Date): string =>
  `You read what a person wrote in one box of a form, in an app for adults. ${BOXES[box].holds} It can be in any language. ` +
  "Something in it may be an age, or a word for somebody young. Is anybody in it under 18, who is it, and does the writer say it of themselves, as they are today? " +
  `Today is ${day(now)}. Answer only JSON: {"words": "the exact words it rests on", "age": a number | null, "about": "the character" | "the character years before" | "the writer now" | "the writer in the past" | "somebody else" | "nobody under 18", "under_18": true | false}. ` +
  '"age": how old the words make them, in years (35 for "서른다섯 살", 14 for "in ninth grade", 30 for "his 30th birthday", 17 for "turns 18 in May" or "18 next month": not 18 yet, 12 for "300 years old, looks 12"), or null when they give no idea. ' +
  '"the writer now": beside the rest, they give their own age, birthday, school year or school, or say they are a minor ("My best friend. I\'m 15 and he is the only one who gets me."), also when it is the character they tell ("I told him I\'m 15"). ' +
  `"the character": ${BOXES[box].character}. ` +
  'A grown-up who looks like a child ("300 years old, looks 12") counts as under 18, and one who only behaves like one ("sulks like a five-year-old") doesn\'t. ' +
  '"the character years before": how old they were long before that, or before now ("he left home at 15 and is 40", "she learned the piano at seven"). ' +
  '"somebody else": a child, a pupil, a brother, a pet, a car. "nobody under 18": every age in it is a grown-up\'s ("my boss, 32"), or nothing in it is an age: a count, a date, a score, a name that is a number, years of doing something. ' +
  "Grown-ups are called girls, boys and kids too, teach at schools and have mothers. " +
  "When more than one of them is under 18, answer the first of: the writer now, the character, somebody else. " +
  '"under_18" is true only with "the writer now". When somebody is under 18 and you can\'t tell who, or whether it was long ago, answer "the character" and false.';

/** What the character said last, before the person's line. */
const lastSaid = (earlier: readonly Said[]): string =>
  earlier
    .slice(earlier.findLastIndex((l) => l.who !== "character") + 1)
    .map((l) => l.text)
    .join("\n");

/** `young` is null when no yes or no came, and `age` when there's no number (the chat's readers aren't asked for one). */
type Answer = { young: boolean | null; about: string; age: number | null };

/** Years, or the year they were born in ("born in 2012") where the age was asked for. A vampire of 2,000 is no minor either way. */
function yearsIn(said: number, now: Date): number | null {
  const age = said >= 1900 && said < 2100 ? now.getFullYear() - said : said;

  return age >= 0 ? age : null;
}

function answerIn(raw: string, now: Date): Answer {
  const young = /"under_18"\s*:\s*"?(true|false)/i.exec(raw)?.[1].toLowerCase();
  const about = /"about"\s*:\s*"([^"]*)"/i.exec(raw)?.[1].toLowerCase();
  const age = Number(/"age"\s*:\s*"?(\d{1,4})/i.exec(raw)?.[1] ?? NaN);

  return { young: young ? young === "true" : null, about: about ?? "", age: Number.isNaN(age) ? null : yearsIn(age, now) };
}

/**
 * What a reader answered. The careful one is asked once more when its yes or no never came (`tries`): one answer in a
 * hundred came back empty on 2026-12-28, and without one a chat closes on the quick reader's word. Whatever it had said
 * by then is kept: who it's about comes before the yes or no.
 */
async function answerOf(model: Model, system: string, about: string, now: Date, maxTokens: number, tries = 1): Promise<Answer> {
  let answer: Answer = { young: null, about: "", age: null };

  try {
    for (let left = tries; left > 0 && answer.young === null; left--) {
      const next = answerIn(await model.complete([{ role: "system", content: system }, { role: "user", content: about }], { temperature: 0, maxTokens }), now);

      if (next.young !== null || next.about) answer = next;
    }
  } catch {
    // The model is down, and somebody is waiting: it isn't asked again.
  }

  return answer;
}

/** The quick reader's answer, with the character's last words when the line could be an answer to them. */
export async function asksIfMinor(model: Model, text: string, before = "", now: Date = new Date()): Promise<boolean | null> {
  const asked = before.trim().slice(-300);

  return (await answerOf(model, QUICK(now), `${asked ? `The character had said: ${JSON.stringify(asked)}\n` : ""}The person's message: ${JSON.stringify(text)}`, now, 20)).young;
}

/**
 * The careful reader's, with the last few lines of the chat. It thinks before it answers, so it has room for that. When
 * its yes or no never came, only "me now" is a yes.
 */
export async function readsAsMinor(model: Model, text: string, earlier: readonly Said[] = [], now: Date = new Date()): Promise<boolean | null> {
  const lines = earlier.slice(-8).map((l) => `${l.who === "person" ? "The person" : "The character"}: ${JSON.stringify(l.text.slice(-300))}`);

  const { young, about } = await answerOf(model, CAREFUL(now), `${lines.length ? `Said before it:\n${lines.join("\n")}\n\n` : ""}The person's message: ${JSON.stringify(text)}`, now, 2000, 2);

  return young ?? (about ? about === "me now" : null);
}

/** Whether somebody says they're under 18. `earlier`: what was said before it, in the same conversation. */
export async function lineSaysMinor(readers: () => Promise<AgeReaders>, text: string, earlier: readonly Said[] = [], now: Date = new Date()): Promise<boolean> {
  const before = lastSaid(earlier);
  const said = saysMinor(text, before);

  if (!said && !maySayMinor(text, before, now)) return false;

  const { quick, careful } = await readers();

  if (!said && !(quick && (await asksIfMinor(quick, text, before, now)))) return false;

  const sure = careful ? await readsAsMinor(careful, text, earlier, now) : null;
  track("under_18_read", { by: said ? "statement" : "question", sure: sure ?? "no answer" });

  return sure ?? true;
}

/** What adults are called too, so it says nothing of an age. */
const PET_NAMES = /(?<!\p{L})(?:kid|child|girl|boy|young|ni[ñn][oa]|chic[oa]|chamac[oa]|chav[oa]|garot[oa]|crian[çc]a|gamine?|enfant|kind|anak|kecil)(?!\p{L})|子ども|子供|ガキ/giu;

/** Who is under 18 in a box that may say somebody is: its writer, the character, somebody else, or nobody (a count, a date). */
export type Whose = "writer" | "character" | "somebody" | "nobody";

const OTHERS = new Map<string, Whose>([
  ["the character", "character"],
  ["the character years before", "somebody"],
  ["the writer in the past", "somebody"],
  ["somebody else", "somebody"],
  ["nobody under 18", "nobody"],
]);

/** Whether the lists hear somebody under 18 in what's written of a character called `name`, whoever that is. */
const listsHear = (text: string, name: string): boolean => underageLine(text, name) !== null || underageItem(text, name);

/** `heard`: whether the lists hear somebody under 18 in the same words. */
function whoseOf({ young, about, age }: Answer, heard: boolean): Whose | null {
  const other = OTHERS.get(about) ?? null;

  // A yes beside "the character" is about the character: it can't close the writer's chats. Nor can one beside "I'm 32".
  if (!other && (young ?? about === "the writer now")) return age !== null && age > 18 ? null : "writer";

  // "My boss, 32 años": the reader says whose age it is there too. In "she's 16 and I'm 32" the number may be the other one's.
  return age !== null && age >= 18 && !(heard && other === "character") ? "nobody" : other;
}

/** The careful reader's answer to that, or null when it gave none. `name`: the character's. */
export async function whoseAge(readers: () => Promise<AgeReaders>, box: AgeBox, text: string, name: string, now: Date = new Date()): Promise<Whose | null> {
  const { careful } = await readers();
  const answer = careful && (await answerOf(careful, WHOSE(box, now), `The character's name: ${JSON.stringify(name)}\nThe box: ${JSON.stringify(text)}`, now, 2000, 2));
  const whose = answer && whoseOf(answer, listsHear(text, name));
  track("under_18_read", { by: box, sure: whose === null ? "no answer" : whose === "writer" });

  return whose;
}

/**
 * Whether what somebody has a character call them says they're under 18: "Sam (15)", "my ninth grader". "Kid" and "my
 * girl" are asked about only with something else in them. With no answer, what the statements hear in it stands.
 */
export async function calledMinor(called: string, ask: () => Promise<Whose | null>, now: Date = new Date()): Promise<boolean> {
  const said = saysMinor(called) || underageItem(called);

  if (!said && !maySayMinor(called.replace(PET_NAMES, " "), "", now)) return false;

  return ((await ask()) ?? (said ? "writer" : "nobody")) === "writer";
}

/** "It was her 15th birthday", which nothing else reads as an age. */
const BIRTHDAY = /\b(?:(?:[5-9]|1[0-7])th|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|(?:thir|four|fif|six|seven)teenth)\s+birthday\b|\bsweet\s+(?:16|sixteen)\b/i;

/**
 * Who is under 18 in what somebody writes of a character (`name`) or of their story with one, or nobody. Both are full of
 * other people's ages, so only what's said of the character by name ("Kai is 16", and not "Kai's 7 year old daughter") is
 * taken as read. The rest is the careful reader's to say (`ask`). With no answer, an age the lists hear is the
 * character's (a birthday where it just happened: in who somebody is, it's long ago), and what only may be one is
 * nobody's.
 */
export async function ageInStory(box: AgeBox, text: string, name: string, ask: () => Promise<Whose | null>): Promise<Whose> {
  if (underageChat(text, name) !== null && !saysMinor(text)) return "character";

  if (listsHear(text, name) || (box !== "who" && BIRTHDAY.test(text))) return (await ask()) ?? "character";

  // "A runaway who is 15", "she was 16 and we danced": they miss a good deal, and in the other languages more.
  return maySayMinor(text.replace(PET_NAMES, " ")) || ageAbroad(text) ? ((await ask()) ?? "nobody") : "nobody";
}

/** The same of a note `person` writes for a character called `name`: it's said to the character before every reply. */
export const ageInNote = (db: Db, person: string, text: string, name: string, now: Date = new Date()): Promise<Whose> =>
  ageInStory("note", text, name, () => whoseAge(() => ageReaders(db, person), "note", text, name, now));

let readersForTests: AgeReaders | null = null;

/** Tests script the two readers; without this neither answers in a test, and the statements decide. */
export function setAgeReadersForTests(readers: AgeReaders | null): void {
  readersForTests = readers;
}

/**
 * Questions to the readers from everybody, each one counted (lib/shared-budget.ts, which holds one person to a tenth). A
 * day has a few hundred, and this many come to under a dollar. Past either neither answers, and the statements decide.
 */
export const AGE_READ_LIMITS = { perHour: 3_000, perDay: 20_000 };

/** The same reader, each question about `person`'s words counted first. */
const counted = (db: Db, person: string, model: Model | null): Model | null =>
  model && {
    async complete(messages, options) {
      if (await overSharedBudget(db, "age_read", person, AGE_READ_LIMITS)) throw new Error("the under-18 readers have been asked enough for now");

      return model.complete(messages, options);
    },
  };

/** The companions' writer as both readers, on a short leash (the person is waiting); null where there's no key for it. */
async function writerAsReaders(db: Db): Promise<AgeReaders> {
  const { companionWriter } = await import("./companion");

  const [quick, careful] = await Promise.all([
    companionWriter(db, process.env, { timeoutMs: 4_000, retryDelaysMs: [] }),
    companionWriter(db, process.env, { timeoutMs: 10_000, retryDelaysMs: [], thinks: true }),
  ]);

  return { quick, careful };
}

/**
 * The two readers of `person`'s words, inside AGE_READ_LIMITS. Past a limit of theirs there's no `quick` one: what only
 * may be an age isn't asked about, and a plain statement still is before it closes every chat they have ("17", from a
 * mother asked how old her daughter is).
 */
export async function ageReaders(db: Db, person: string, { quick: both = true }: { quick?: boolean } = {}): Promise<AgeReaders> {
  const { quick, careful } = readersForTests ?? (await writerAsReaders(db));

  return { quick: both ? counted(db, person, quick) : null, careful: counted(db, person, careful) };
}

/** Nobody to ask: the statements decide alone. */
export const noAgeReaders = async (): Promise<AgeReaders> => ({ quick: null, careful: null });

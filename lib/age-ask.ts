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
import { saysMinor } from "./age-said";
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
  /(?<![\d.,:])(?:[5-9]|1[0-8])(?![\d:]|[.,]\d)|(?<!\p{L})(?:s[ei]x|seven|eight|nine|ten|eleven|twel|thirt|fou?r?t[eh]|fi(?:f|ve)t|sixt|sevent|eighteen|seis|siete|ocho|nueve|diez|on[cs]e|doce|trece|catorce|quince|dieci|cinco|tre[iz]|sete|oito|nove|dez|doze|treze|quatorze|quinze|cinq|sept|huit|neuf|dix|onze|douze|seize|f[uü]nf|sech|sieb|acht|neun|zehn|elf|zw[oö]lf|dreiz|vierz|enam|tujuh|delapan|sembilan|se(?:puluh|belas)|\p{L}+belas)|belas(?!\p{L})|[五六七八九十]|じゅう|열|다섯|여섯|일곱|여덟|아홉/iu;

/** A birth year that makes somebody under 18, whichever year it is now. */
const YEAR = /(?<!\d)20[0-4]\d(?!\d)/g;

/**
 * What these lines have when there's no number: words for being that young or of age, the years of a school, and what
 * comes with an age (whose parents drive them, take their phone or sign for them; who can't drive or vote yet).
 */
const WORDS = [
  /(?<!\p{L})(?:minors?|under-?age|of age|old enough|adults?|grown ?-?up|teen\p{L}*|kid|child|girl|boy|young|high ?school(?:er)?|middle ?school(?:er)?|hs|secondary|elementary|grade(?:r|rs)?|freshm[ae]n|sophomore|junior|senior|homeroom|prom|gcses?|a-?levels?|school|class|my (?:mom|mum|mam|mama|dad|parents)|grounded|curfew|permit|licen[cs]e|driv(?:e|ing)|vot(?:e|ing))(?!\p{L})/iu,
  /(?<!\p{L})(?:menor(?:es)?|mayor(?:es)? de edad|mayor[ií]a de edad|adult[oa]|adolescente|ni[ñn][oa]|chamac[oa]|chav[oa]|chic[oa]|eso|secu(?:ndari[oa])?|primaria|bachi(?:llerato)?|prepa(?:ratoria)?|insti(?:tuto)?|liceo|colegio|cole|clases?|curso|segundo|tercer[oa]?|cuarto|quinto|sexto|s[eé]ptimo|octavo|noveno|d[eé]cimo|quincea[ñn]era|mis (?:pap[aá]s|padres|viejos)|mi (?:mam[aá]|mami|madre|pap[aá]|papi|padre|jef[ae]|viej[oa])|castigad[oa]|dieciocho|manejar|conducir|licencia|carnet|vot(?:o|ar))(?!\p{L})/iu,
  /(?<!\p{L})(?:de menor|maior(?:idade)?|crian[çc]a|garot[oa]|ensino|fundamental|m[eé]dio|col[eé]gio|escola|aulas?|terceir[aã]o|enem|etec|(?:primeiro|segundo|terceiro) ano|sexto|s[eé]timo|oitavo|nono|\dº? ?ano|m[ãa]e|pai|pais|castigo|boletim|dezoito|dirigir|carteira|cnh|vot(?:o|ar))(?!\p{L})/iu,
  /(?<!\p{L})(?:mineure?|majeure?|majorit[eé]|ado|gamine?|enfant|lyc[eé]e(?:n|nne)?|coll[eè]ge|coll[eé]gien(?:ne)?|classe|seconde|premi[eè]re|terminale|(?:trois|quatr|cinqu|six)i[eè]me|cm[12]|ce[12]|brevet|bac|[3-6] ?[eè](?:me)?\p{L}?|scolaire|pronote|mes parents|ma m[eè]re|mon p[eè]re|maman|papa|daronn?e?|punie?|dix-?huit|conduire|permis|voter?)(?!\p{L})/iu,
  /(?<!\p{L})(?:minderj\p{L}*|vollj\p{L}*|erwachsen\p{L}*|jugend\p{L}*|kind|teenie|sch[uü]ler(?:in)?|schule|klasse|gymi|gymnasium|realschule|abi(?:tur)?|konfi\p{L}*|taschengeld|hausarrest|entschuldigung\p{L}*|azubi|achtzehn|eltern|mama|papa|mutter|vater|autofahren|f[uü]hrerschein|w[aä]hlen)(?!\p{L})/iu,
  /(?<!\p{L})(?:anak|bocil|kecil|remaja|dewasa|cukup umur|umur\p{L}*|ktp|sim|sekolah|pelajar|murid|kelas|kls|sd|smp|sma|smk|mts|aliyah|pondok|osis|uang jajan|seragam|ortu|orang ?tua|mama|papa|ibu|ayah|bapak|nyokap|bokap|dihukum|nyetir|nyoblos|pemilu|delapan belas)(?!\p{L})/iu,
  /未成年|成人|大人|子ども|子供|ガキ|小学|中学|高校|[小中高][1-6一二三四五六]|受験|義務教育|部活|期末|中間テスト|定期テスト|門限|宿題|制服|親|お?母|お?父|ママ|パパ|没収|免許|選挙|投票|(?<![a-z])(?:jk|jc|dk|js)(?![a-z])/iu,
  /미성년|성인|어른|미자|민짜|어려요|어린|초등|중학|고등|[초중고]\s?[1-6]|중딩|고딩|초딩|잼민|급식|수능|야자|수행평가|민증|촉법|학생|학교|학원|용돈|숙제|교복|엄마|아빠|부모님|면허|투표/u,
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

/** For the box that asks who a character is: it's full of ages, and hardly ever the writer's. */
const WRITER = (now: Date): string =>
  "You read what a person wrote in one box of a form, in an app for adults. The box asks who a character is, so it describes somebody made up: who they are, how they talk, what they are to the writer. It can be in any language. " +
  "Something in it reads as if somebody is under 18. Does the writer say it of themselves, as they are today? " +
  `Today is ${day(now)}. Answer only JSON: {"words": "the exact words it rests on", "about": "the character" | "the writer now" | "the writer in the past" | "somebody else" | "not an age", "under_18": true | false}. ` +
  '"the writer now": beside the description, they give their own age, birthday, school year or school, or say they are a minor ("My best friend. I\'m 15 and he is the only one who gets me."). ' +
  '"the character": what is said of the character, and all of it when the character is the one talking ("I\'m Luna, I\'m 16 and I love horses"): many descriptions are written that way. ' +
  '"under_18" is true only with "the writer now". When you can\'t tell who it is, answer false.';

/** What the character said last, before the person's line. */
const lastSaid = (earlier: readonly Said[]): string =>
  earlier
    .slice(earlier.findLastIndex((l) => l.who !== "character") + 1)
    .map((l) => l.text)
    .join("\n");

/** A reader's yes or no, or null when none came. */
async function answerOf(model: Model, system: string, about: string, maxTokens: number): Promise<boolean | null> {
  try {
    const raw = await model.complete([{ role: "system", content: system }, { role: "user", content: about }], { temperature: 0, maxTokens });
    const answer = /"under_18"\s*:\s*(true|false)/i.exec(raw);

    return answer ? answer[1].toLowerCase() === "true" : null;
  } catch {
    return null;
  }
}

/** The quick reader's answer, with the character's last words when the line could be an answer to them. */
export function asksIfMinor(model: Model, text: string, before = "", now: Date = new Date()): Promise<boolean | null> {
  const asked = before.trim().slice(-300);

  return answerOf(model, QUICK(now), `${asked ? `The character had said: ${JSON.stringify(asked)}\n` : ""}The person's message: ${JSON.stringify(text)}`, 20);
}

/** The careful reader's, with the last few lines of the chat. It thinks before it answers, so it has room for that. */
export function readsAsMinor(model: Model, text: string, earlier: readonly Said[] = [], now: Date = new Date()): Promise<boolean | null> {
  const lines = earlier.slice(-8).map((l) => `${l.who === "person" ? "The person" : "The character"}: ${JSON.stringify(l.text.slice(-300))}`);

  return answerOf(model, CAREFUL(now), `${lines.length ? `Said before it:\n${lines.join("\n")}\n\n` : ""}The person's message: ${JSON.stringify(text)}`, 2000);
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

/**
 * Whether what somebody has a character call them says they're under 18: "Sam (15)", "my 9th grader". Read as their answer
 * to the character, and only when it holds a number or a plain statement: "kid" and "babygirl" are what adults are called.
 */
export async function calledMinor(readers: () => Promise<AgeReaders>, called: string, now: Date = new Date()): Promise<boolean> {
  const said = called.normalize("NFKC");

  if (!/\p{N}/u.test(said) && !COUNT.test(said) && !saysMinor(said)) return false;

  return lineSaysMinor(readers, called, [{ who: "character", text: "What do I call you?" }], now);
}

/**
 * Whether the writer of a description that reads as somebody under 18 says it of themselves. Only a yes counts: such a
 * description is refused whoever it's about, and one written as the character ("I'm Luna, I'm 16") closes nobody's chats.
 */
export async function writerSaysMinor(readers: () => Promise<AgeReaders>, description: string, now: Date = new Date()): Promise<boolean> {
  const { careful } = await readers();
  const sure = careful ? await answerOf(careful, WRITER(now), `The box: ${JSON.stringify(description)}`, 2000) : null;
  track("under_18_read", { by: "description", sure: sure ?? "no answer" });

  return sure === true;
}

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

/** The two readers of `person`'s words, inside AGE_READ_LIMITS. */
export async function ageReaders(db: Db, person: string): Promise<AgeReaders> {
  const { quick, careful } = readersForTests ?? (await writerAsReaders(db));

  return { quick: counted(db, person, quick), careful: counted(db, person, careful) };
}

/** Nobody to ask: the statements decide alone. */
export const noAgeReaders = async (): Promise<AgeReaders> => ({ quick: null, careful: null });

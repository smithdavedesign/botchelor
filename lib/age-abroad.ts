/**
 * Whether a text has a word about age or school in a language other than English: "Tiene 15 años", "Elle a 15 ans",
 * "masih SMP", "15歳です".
 *
 * Lines that short name no language (lib/language.ts wants a dozen letters and two everyday words), so until 2026-12-28
 * nobody read them: the show translated only what it could name, and After Dark, which takes English only, let them in.
 * This doesn't say whose age it is or whether it's under 18. The show has the line translated and reads that
 * (lib/language-check.ts), and After Dark asks for it in English (lib/safety.ts checkAdultText).
 *
 * Every word here is one an English line doesn't use: no "gymnasium", "college", "Nina" or "ESO" by itself. Pure.
 */
import { normalized } from "./text";

/** Three to seventeen, as each language spells them out (after accents). */
const ES = "tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieciseis|diecisiete";
const PT = "tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezess?eis|dezass?eis|dezess?ete|dezass?ete";
const FR = "trois|quatre|cinq|six|sept|huit|neuf|dix(?: sept)?|onze|douze|treize|quatorze|quinze|seize";
const DE = "drei|vier|funf|sechs|sieben|acht|neun|zehn|elf|zwolf|dreizehn|vierzehn|funfzehn|sechzehn|siebzehn";
const NUMBER = "[0-9]{1,2}";

/** Read in small letters without accents, everything between words a space. */
const LATIN_WORDS: readonly string[] = [
  // Spanish and Portuguese
  `(?:${NUMBER}|${ES}|${PT}) an(?:os|itos|inhos)`,
  `(?:tiene|tienes|cumple|cumplio|tem|tens|faz) (?:solo |so |apenas |casi |quase |ya |ja |los )*(?:1[0-7]|${ES}|${PT})`,
  "(?:mayor|menor|maior) de (?:edad|idade)|(?:es|eres|e|sou|soy) menor|edad|idade",
  "adolescente|quinceaner[ao]s?|colegial(?:a|as|es)?|colegio|instituto|insti|secundaria|preparatoria|bachiller(?:ato)?|(?:la|de) eso|escuela|escola|chiquill[ao]s?|chamac[ao]s?",
  "ensino (?:medio|fundamental)|menin[ao]s?|garot[ao]s?|novinh[ao]s?",
  // French
  `(?:${NUMBER}|${FR}) ans`,
  "mineure?s?|lycee|lyceen(?:ne)?s?|collegien(?:ne)?s?|ecole|ecoliere?s?|fillettes?|en (?:sixieme|cinquieme|quatrieme|troisieme)",
  // German
  `(?:${NUMBER}|${DE}) ?jahre?n?|\\w*jahrige?[mnrs]?|(?:ist|bist|wird) (?:erst |nur |gerade |noch |fast |bald )*(?:1[0-7]|${DE})`,
  "minderjaehrige?[mnrs]?|schulmadchen|schulerin(?:nen)?|schuelerin(?:nen)?|gymnasiast(?:in|en)?|[0-9]{1,2} klasse|madchen|jugendliche[nr]?",
  // Indonesian
  "tahun|thn|(?:ber)?umur(?:nya|ku|mu)?|(?:ber)?usia(?:nya|ku|mu)?|sekolah|sisw[ai]|pelajar|remaja|(?:masih|anak|kelas [0-9]{1,2}) (?:sma|smp|smk|sd)",
  // Italian, Dutch, Polish, Turkish, Vietnamese
  `${NUMBER} anni|minorenn[ei]|liceale|ragazzin[ao]|scuola`,
  `${NUMBER} jaar|minderjarige?|scholiere?n?`,
  `${NUMBER} lat(?:ka|ek)?|nieletni\\w*|licealist\\w*|uczennic\\w*`,
  `${NUMBER} yas(?:inda|indayim)?|resit degil|liseli`,
  `${NUMBER} tuoi|vi thanh nien|hoc sinh`,
];

const LATIN = new RegExp(` (?:${LATIN_WORDS.join("|")}) `);

/** With their accents: without them these are a name (Nina, Nino), a surname (Schuler) or an English word (college). */
const ACCENTED = /(?<!\p{L})(?:(?<!el )niñ[ao]s?|schüler|collège)(?!\p{L})/iu;

const OTHER_SCRIPTS: readonly RegExp[] = [
  // Japanese and Chinese
  /(?:[0-9]|[一二三四五六七八九十])\s?(?:歳|才|さい|岁|歲)|未成年|[小中][学學]|高校|高中|初中|少女|少年|幼女|女子高生|男子高生|児童|儿童|兒童|ロリ|ショタ|萝莉|蘿莉|正太/u,
  // Korean
  /(?:[0-9]|열\s?\p{L}{0,2})\s?(?:살|세(?!\p{L}))|미성년|초등|중학|고등학|[여남][중고]생|[초중고]딩|소녀|소년|청소년|로리|쇼타/u,
  // Russian and Ukrainian
  /[0-9]\s?(?:лет|год|рок)|несовершеннолет|неповноліт|школ|подрост|підліт|девочк|мальчик|дівчинк/iu,
  // Greek, Arabic, Hebrew, Hindi, Thai
  /[0-9]\s?(?:χρον|ετών)|ανήλικ|μαθήτρια|μαθητ|έφηβ/iu,
  /[0-9٠-٩]\s?(?:سنة|سنوات|عام)|قاصر|مراهق|مدرسة|طفل/u,
  /(?:בת|בן)\s?[0-9]|קטינ|תלמיד|נער/u,
  /[0-9०-९]\s?(?:साल|वर्ष)|नाबालिग|किशोर|स्कूल/u,
  /[0-9๐-๙]\s?ปี|ผู้เยาว์|เยาวชน|นักเรียน|มัธยม|วัยรุ่น/u,
];

/** Whether the text says something about age or school in another language. */
export function ageAbroad(text: string): boolean {
  if (ACCENTED.test(text) || OTHER_SCRIPTS.some((words) => words.test(text))) return true;

  const plain = normalized(text, "NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll("ı", "i")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

  return LATIN.test(` ${plain} `);
}

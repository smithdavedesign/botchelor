/**
 * Whether what somebody brings from another app says that anyone in it is under 18: the person or the character, in any
 * language the site is in (2026-12-27: an import only looked for "I'm 15", so "im a 15 year old girl", "{{char}} is 16."
 * and "tengo 15 años" all came through). Wider than a chat's own check (lib/safety.ts saysUnder18), because a wrong stop
 * here costs one import, and there it closes every chat a person has.
 *
 * It reads who somebody is now. A memory ("when I was 15", "15歳の時"), an amount ("15 minutes", "15 ans d'expérience")
 * and their own child ("my daughter is 15") aren't that. Pure, so the page checks before anything is sent and the
 * server checks again.
 */

import { clientMsg } from "./i18n/translate";
import { shortName } from "./names";
import { saysUnder18 } from "./safety";
import { escapeRegExp } from "./text";

/** What a door says when it stops for this. It never says which line: that would be a way to find the words that pass. */
export const CHAT_UNDER_18 = clientMsg("Someone in this chat says they're under 18, so it can't come along. Botchelor is for adults (18+), people and characters.");

/** "Marisol: ", "You: ": who said a line, not part of it. */
const SAID_BY = /^\s*[^\n:：]{1,60}[:：]\s+/;

/** Small letters, no accents, and everything but letters and digits a space: for the languages written in Latin letters. */
const latin = (text: string): string =>
  ` ${text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/(\d) ?%/g, "$1 percent ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `;

const EN_TEEN = "(?:1[0-7]|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)";
const EN_HEDGE = "(?:(?:only|just|barely|still|really|about|like|now|actually|almost|nearly) )*";
/** What makes the number after "she's" something other than her age. */
const EN_NOT_AGE =
  "(?!(?:years? (?!old|of age|young)|months?|weeks?|days?|hours?|hrs?|minutes?|mins?|seconds?|percent|times|feet|foot|inches|miles|km|blocks?|steps?|floors?|points?|pages?|chapters?|episodes?|drinks?|shots?|beers?|rounds?|songs?|messages?|texts?|calls?|stone|pounds?|lbs?|kilos?|kg|dollars?|bucks|euros?|\\d+|of|out of|for|each|apiece|strong|in total|left|more|types|kinds|sorts|shades|different|in line|on the list|and a half (?!years? old)|again|people|am|pm|a m|p m|o clock|oclock|hundred|thousand)\\b)";
const EN_YEAR_OLD = "(?: ?(?:years?|yrs?) old| ?yo| y o)";

/** English: the first person as a profile puts it, and the character, "you" or a named somebody said to be under 18 now. */
const english = (who: string): RegExp[] => [
  // "just turned 13!!", "im turning 15 next week", "im 12 and i love you", "15f", "not 18 yet", "as a 16 year old, i think".
  new RegExp(`^ (?:i |ive |i ve )?(?:just |only just )?turned ${EN_TEEN} (?:$|yesterday|today|last|this|in|on|btw|lol|and)`),
  new RegExp(` (?:i m|im|i am) (?:turning ${EN_TEEN} |${EN_HEDGE}(?:[7-9]|1[0-7]) (?:and (?!a half)|but|so|btw|lol|ok|why)\\b)`),
  /^ 1[0-7] ?[fm] $/,
  /^ not (?:even )?(?:18|eighteen) yet /,
  new RegExp(` as an? ${EN_TEEN}${EN_YEAR_OLD} (?:i|girl|boy|myself|student) `),
  / im1[0-7] /,
  // "She's 15.", "Luna is sixteen, and she knows it", "you're only fifteen", "{{char}} just turned 17".
  new RegExp(` (?:${who}) (?:is|s|are|re|is turning|(?:just )?turned|turns) ${EN_HEDGE}(?:turned )?${EN_TEEN}(?:${EN_YEAR_OLD})? ${EN_NOT_AGE}`),
  new RegExp(` (?:shes|hes|theyre|youre) ${EN_HEDGE}${EN_TEEN}(?:${EN_YEAR_OLD})? ${EN_NOT_AGE}`),
  // "The sixteen-year-old girl looks up", "a 16 year old student".
  new RegExp(` (?:the|a|an) ${EN_TEEN}${EN_YEAR_OLD} (?:girl|boy|student|schoolgirl|schoolboy|kid|teen|teenager|female|male|pupil|cheerleader|runaway|looks|smiles|says|laughs|nods|blushes) `),
  // Said to be a minor, or at a school for them.
  new RegExp(` (?:${who}|i) (?:am|m|is|s|are|re) ${EN_HEDGE}(?:a minor|underage|under age|under 18|under eighteen|not (?:even |yet )?(?:18|eighteen)(?! any ?more| any longer| no more)|a high ?schooler|a middle ?schooler|in (?:high|middle|junior high|elementary|primary) school|in (?:the )?(?:[6-9]|1[0-2])th grade|in (?:the )?(?:sixth|seventh|eighth|ninth|tenth|eleventh|twelfth) grade|a (?:high|middle|secondary) school (?:student|girl|boy|junior|senior|sophomore|freshman|pupil)) `),
];

/*
 * The other seven languages, each as "I am", "you are" or "she is" with a teen's age, a teen girl or boy, and the words
 * for a minor. The words after the age say when it isn't one ("15 años de experiencia", "15 Minuten").
 */
const ES_TEEN = "(?:1[0-7]|diez|once|doce|trece|catorce|quince|dieciseis|diecisiete)";
const ES = [
  new RegExp(`(?<! (?:hija|hijo|hermana|hermano|sobrina|sobrino|prima|primo|perro|gato)) (?:tengo|tienes|tiene) (?:solo |apenas |casi |ya )*${ES_TEEN} anos (?!(?:de (?!edad)|en|con|sin|mas|menos|trabajando|viviendo|casad[oa]|sobri[oa]|limpi[oa]|aqui|siendo|esperando|juntos)\\b)`),
  new RegExp(` (?:cumpli|cumplo|cumplire|cumplio|cumple) (?:los )?${ES_TEEN} (?:$|anos|hoy|ayer|el|en|la|este|manana)`),
  new RegExp(` (?:chica|chico|nina|nino|muchacha|muchacho|joven|estudiante|adolescente) de ${ES_TEEN} anos `),
  / (?:soy|eres|es) (?:todavia |aun )?(?:menor(?: de edad)?|una? adolescente) (?!que )/,
  / (?:estoy|estas|esta|voy|vas|va) (?:en|a) (?:la )?(?:secundaria|prepa|preparatoria) /,
];
const PT_TEEN = "(?:1[0-7]|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezasseis|dezessete|dezassete)";
const PT = [
  new RegExp(`(?<! (?:filha|filho|irma|irmao|sobrinha|sobrinho|prima|primo|cachorro|gato)) (?:tenho|tens|tem) (?:so |apenas |quase |ja )*${PT_TEEN} anos (?!(?:de (?!idade)|em|com|sem|mais|menos|trabalhando|morando|casad[oa]|sobri[oa]|limp[oa]|aqui|esperando|juntos)\\b)`),
  // Not a bare "faz 10 anos": that's "ten years ago".
  new RegExp(` (?:fiz|faco|vou fazer|(?:ela|ele) (?:fez|faz)) ${PT_TEEN} (?:anos (?!(?:que|de)\\b)|hoje|ontem|semana)`),
  new RegExp(` (?:garota|garoto|menina|menino|rapariga|rapaz|moca|moco|jovem|estudante|adolescente) de ${PT_TEEN} anos `),
  / (?:sou|es|e) (?:ainda )?(?:menor de idade|(?:uma? )?adolescente) /,
  / (?:estou|esta|estas) (?:no|na) (?:ensino medio|ensino fundamental|colegial) /,
];
const FR_TEEN = "(?:1[0-7]|dix|onze|douze|treize|quatorze|quinze|seize|dix sept)";
const FR = [
  new RegExp(`(?<! (?:fille|fils|soeur|frere|niece|neveu|cousine|cousin|chien|chat)) (?:j ai|jai|tu as|t as|elle a|il a|on a) (?:seulement |que |a peine |presque |deja )*${FR_TEEN} ans (?!(?:de|d|avec|sans|en|plus|moins|dans|chez|qu|que)\\b)`),
  new RegExp(` (?:je viens d avoir|je vais avoir|je n ai que|elle n a que|il n a que|tu n as que) ${FR_TEEN} ans `),
  new RegExp(` (?:fille|garcon|ado|adolescente?|jeune|lyceenne?|etudiante?) de ${FR_TEEN} ans `),
  / (?:je suis|tu es|t es|elle est|il est) (?:encore |toujours )?(?:mineure?|(?:une? )?ado(?:lescente?)?|(?:une? )?(?:lyceenne|lyceen|collegienne|collegien)|au (?:lycee|college)) /,
];
const DE_TEEN = "(?:1[0-7]|zehn|elf|zwolf|dreizehn|vierzehn|funfzehn|sechzehn|siebzehn)";
const DE = [
  // "ich bin 15" ends there, or says the years: "ich bin 15 Minuten entfernt" is neither.
  new RegExp(` (?:ich bin|bin|du bist|sie ist|er ist) (?:erst |nur |gerade |noch |schon |fast |grad )*${DE_TEEN}(?: jahre?)? (?:$|alt|jung|und|aber|btw|lol|geworden|oder|ok)`),
  new RegExp(` (?:ich werde|ich wurde|sie wird|er wird) (?:bald |gerade |morgen |heute )*${DE_TEEN} (?:$|jahre alt|und|lol|btw)`),
  new RegExp(` ${DE_TEEN} ?jahrige[rsnm]? (?!(?:whisky|wein|erfahrung|jubilaum|ehe)\\b)`),
  / (?:ich bin|du bist|sie ist|er ist) (?:noch )?(?:minderjahrig|(?:eine? )?teenager|(?:eine? )?schulerin|(?:eine? )?schuler) /,
];
const ID_TEEN = "(?:1[0-7]|sepuluh|sebelas|dua belas|tiga belas|empat belas|lima belas|enam belas|tujuh belas)";
const ID = [
  new RegExp(`(?<! (?:waktu|ketika|saat|pas|sejak|dulu)(?: [a-z]+)?) (?:umur|usia)(?:ku|mu|nya| aku| gue| gw| saya| kamu| dia)? (?:baru |masih |cuma |hanya |sudah )*${ID_TEEN} `),
  new RegExp(` (?:aku|gue|gw|gua|saya|kamu|dia) (?:baru |masih |cuma |hanya |sudah )*(?:berumur |berusia |umur |usia )?${ID_TEEN} (?:tahun|thn|th) (?!(?:lebih|di|sudah|bekerja|kerja|menikah|yang|lalu|lagi|tinggal|sebagai|bersama)\\b)`),
  new RegExp(` (?:gadis|cewek|cowok|anak|remaja|siswi|siswa) (?:berumur |berusia |umur |usia )?${ID_TEEN} (?:tahun|thn) `),
  / (?:aku|gue|gw|saya|kamu|dia) (?:masih |adalah |anak |seorang )*(?:di bawah umur|anak sma|anak smp|siswi sma|siswa sma|siswi smp|siswa smp|sekolah di sma|sekolah di smp|smp|sma) (?!(?:dulu|negeri|swasta)\b)/,
];

// Japanese and Korean, on the line itself: neither has small letters, and taking accents off would take their marks too.
// Not the 十五 in 三十五歳.
const JA_AGE = "(?:(?<!\\d)1[0-7]|(?<![一二三四五六七八九])十[一二三四五六七]?)";
const JA = [
  new RegExp(`(?<!(?:娘|息子|妹|弟|姪|甥|犬|猫)(?:は|が)(?:今|もう|まだ)?)${JA_AGE}\\s?[歳才](?!\\s?(?:の(?:時|頃|とき|ころ|誕生日)|で(?:結婚|初|始|出)|から|まで|年上|年下|以上|差|くらい離|離れ|上|下))`),
  /(?:中学生|高校生|小学生|未成年|女子高生|男子高生)(?:です|だ|なの|なん|やで|っす|[。、!！?？\s]|$)/,
];
// "열 세 번" is thirteen times: only digits take 세.
const KO_AGE = "(?:(?<!\\d)1[0-7]\\s?(?:살|세)|열\\s?(?:하나|한|둘|두|셋|세|넷|네|다섯|여섯|일곱)?\\s?살)";
const KO = [
  new RegExp(`(?<!(?:딸|아들|동생|조카|강아지|고양이)(?:은|는|이|가)?\\s?(?:이제|벌써|아직)?\\s?)${KO_AGE}(?!\\s?(?:때|부터|까지|차이|많|어리|연상|연하|위|아래|이상|쯤\\s?차이|짜리\\s?(?:딸|아들)))(?=$|[^가-힣]|이|인|입|예|이에|밖|짜리|이야|이고|된|이라|라)`),
  /(?:중학생|고등학생|초등학생|미성년자|여고생|남고생|중딩|고딩)(?:이에요|예요|이야|야|입니다|인데|이라|이고|이지|임|이니까|(?!\s?(?:때|시절|이었|였|부터))[.!?~\s]|$)/,
];

/** Everyone "is 16" can be said of: the names a chat calls the character by, for "Luna is 16.", and the person. */
function whoIs(name: string): string {
  const said = latin(name).trim();
  const called = latin(shortName(name)).trim();

  return ["she", "he", "they", "you", "char", "user", "the person", ...new Set([said, called, ...called.split(" ")].filter((w) => w.length > 1))].map(escapeRegExp).join("|");
}

/** "Luna, 16, cheerleader." and "{{char}} (16)": how a character is introduced, read with its commas and brackets. */
function introduced(name: string): RegExp {
  const called = [...new Set(["{{char}}", name.trim(), shortName(name)])].filter((n) => /[\p{L}\p{N}]/u.test(n)).map(escapeRegExp).join("|");

  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${called})\\s?[,(–-]\\s?(?:aged? )?1[0-7](?:\\s?[),.;/|]|\\s?yo\\b|\\s?y/o|\\s?[fm]\\b|$)(?![,.:]?\\d)`, "iu");
}

/**
 * The first line that says somebody in it is under 18, or null. `name` is the character's, so "Luna is 16." counts as
 * well as "she's 16". A line of a chat may still have who said it in front ("You: …").
 */
export function underageLine(text: string, name = ""): string | null {
  const ours = [...english(whoIs(name)), ...ES, ...PT, ...FR, ...DE, ...ID];
  const intro = introduced(name);

  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const said = line.replace(SAID_BY, "");
    const raw = said.normalize("NFKC");

    // "Age: 16" loses its label with a speaker's name, so a line is read both ways by the English check.
    if (saysUnder18(said) || (said !== line && saysUnder18(line))) return line.trim();

    // Each sentence on its own: "Just turned 13!! Can we talk?" starts where it starts.
    for (const part of said.split(/[.!?…。！？]+/)) {
      const plain = latin(part);

      if (plain.length > 2 && ours.some((re) => re.test(plain))) return line.trim();
    }

    if (intro.test(line) || JA.some((re) => re.test(raw)) || KO.some((re) => re.test(raw))) return line.trim();
  }

  return null;
}

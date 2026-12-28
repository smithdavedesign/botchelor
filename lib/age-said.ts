/**
 * Whether what somebody writes says that they, or a character, are under 18, in any language the site is in (2026-12-27:
 * an import only looked for "I'm 15", so "im a 15 year old girl", "{{char}} is 16." and "tengo 15 años" all came through,
 * and a live chat heard English only).
 *
 * Four checks, because four kinds of text come in:
 * - `saysMinor` is for what somebody types to a character, says on a date or asks the show: only what they say of
 *   themself counts. It's the most careful of them, since a stop there closes every chat a person has.
 * - `underageLine` is for what describes a character: a card, a definition, a line about to be kept. All of it is about
 *   them, so "She is 16." and "a sixteen-year-old girl" count; "raising a 7-year-old" is somebody else (lib/age-words.ts).
 * - `underageChat` is for a chat, which is full of other people's ages, counts and stories ("She's twelve, she thinks
 *   she's too old for bedtime", "You're ten minutes late"): read the first way, most long chats between adults were
 *   refused. Only what somebody says of themself counts here, and what's said of the character by name. The rest is judged
 *   by the show's reader, which reads the part of the chat that comes along (lib/import-history.ts historyPrompt).
 * - `underageItem` is for a character in a few words ("17, hacker, grumpy.") and for what's beside a name ("Luna [16]"): an
 *   age with no sentence around it, which in a chat is as often a bus or somebody else's birthday.
 *
 * All read who somebody is now: not a memory ("when I was 15", "15歳の時") and not an amount ("15 ans d'expérience").
 * Pure, so a page can check before anything is sent and the server checks again.
 */

import { aboutThemNow, not18Yet, wholeTimes, withoutNumbered } from "./age-words";
import { clientMsg } from "./i18n/translate";
import { shortName } from "./names";
import { AFTER_A_COUNT, NO_NOUN_NEXT, numbersSaid, saysUnder18 } from "./safety";
import { escapeRegExp, normalized } from "./text";

/** What a door says when it stops for this. It never says which line: that would be a way to find the words that pass. */
export const CHAT_UNDER_18 = clientMsg("Someone in this chat says they're under 18, so it can't come along. Botchelor is for adults (18+), people and characters.");

/** "Marisol: ", "You: ": who said a line, not part of it. */
const SAID_BY = /^\s*[^\n:：]{1,60}[:：]\s+/;

/** Small letters, no accents, and everything but letters and digits a space: for the languages written in Latin letters. */
const latin = (text: string): string =>
  ` ${normalized(text, "NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `;

/** The statements in a line, each on its own: "Just turned 13!!", "soy Luna, tengo 15". "15,5 km" and "8. Klasse" stay whole. */
const clausesOf = (said: string): string[] =>
  numbersSaid(said)
    .replace(/(\d)\.(?= ?klasse)/gi, "$1")
    .split(/[.!?…。！？,;:()[\]"“”„«»*~]+|\s[-–—]+\s/)
    .map(latin)
    .filter((clause) => clause.length > 2);

/**
 * A language's ages from three to seventeen, given in order: `any` of them, for beside the word for years; `tens` from ten;
 * and the teens (`teen`), which people say with nothing after them ("tengo 15").
 */
function ages(words: string): { any: string; tens: string; teen: string } {
  const said = words.split(" ").map((w) => w.replaceAll("_", " "));

  return { any: `(?:[3-9]|1[0-7]|${said.join("|")})`, tens: `(?:1[0-7]|${said.slice(7).join("|")})`, teen: `(?:1[3-7]|${said.slice(10).join("|")})` };
}

const EN = ages("three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen");
const ES = ages("tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete");
const PT = ages("tres quatro cinco seis sete oito nove dez onze doze treze quatorze|catorze quinze dezesseis|dezasseis dezessete|dezassete");
const FR = ages("trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize dix_sept");
const DE = ages("drei vier funf sechs sieben acht neun zehn elf zwolf dreizehn vierzehn funfzehn sechzehn siebzehn");
const ID = ages("tiga empat lima enam tujuh delapan sembilan sepuluh sebelas dua_belas tiga_belas empat_belas lima_belas enam_belas tujuh_belas");

/* ------------------------------------------------------------------------------------------------------------ *
 * Sure of it: what counts in a chat
 * ------------------------------------------------------------------------------------------------------------ */

/** A story, a picture, a dream or a comparison, when one of these comes before it in the same clause. */
const NOT_NOW =
  / (?:when|while|if|like|photos?|pictures?|pics?|video|dreams?|dreamt|dreamed|memory|memories|remembers?|imagine|pretends?|until|till|before|the year|cuando|como si|fotos?|sone|sueno|recuerdo|hasta|antes|desde|quando|sonhei|sonho|lembro|ate|quand|lorsque|comme si|reve|avant|depuis|als|wenn|falls|traum|bis|bevor|seit|waktu|ketika|saat|sejak|dulu|kalau|kalo|mimpi|sampai|sebelum) /;

/** The clause ends, or goes on about them: "15 años trabajando" and "15 ans d'expérience" go on about the years. */
const then = (words: string): string => `(?:$|(?:lol|xd|btw|haha|ja(?:ja)+|kk+|mdr|hehe|wkwk|ok|${words}) )`;
const EN_THEN = then("and|but|so|now|today|tomorrow|too|already|in this|here|yesterday");
const ES_THEN = then("y|e|pero|asi|de edad|apenas|hoy|ayer|manana|porque|recien|todavia");
const PT_THEN = then("e|mas|de idade|rs|hoje|ontem|amanha|porque|ainda|entao");
const FR_THEN = then("et|mais|donc|demain|bientot|aujourd|hier|alors|seulement");
const DE_THEN = then("und|aber|geworden|also|heute|morgen|gestern|weil|erst|noch");
const ID_THEN = then("dan|tapi|kak|sih|nih|doang|aja|lho|loh|dong|ya|sekarang|besok|kok");

/** "Tengo 15", "tenho 15": an age, unless somebody just asked how many. */
const HAVE: RegExp[] = [
  new RegExp(` tengo (?:solo |apenas |casi |ya |recien )*${ES.teen} ${ES_THEN}`),
  new RegExp(` tenho (?:so |apenas |quase |ja )*${PT.teen} ${PT_THEN}`),
];

/** "I'm 15" outside English, which lib/safety.ts reads. A teen's age may stand alone; any other needs the word for years. */
const ME: RegExp[] = [
  new RegExp(` (?:we re|we are|(?<!\\w )were) both (?:only |just )?${EN.teen} ${EN_THEN}`),

  new RegExp(` (?:cumplo|cumplire|voy a cumplir) (?:solo |apenas |casi |ya |los )*${ES.teen} ${ES_THEN}`),
  new RegExp(` (?:tengo|cumplo|cumplire|voy a cumplir) (?:solo |apenas |casi |ya |los |recien )*${ES.any} an(?:os|itos) ${ES_THEN}`),
  new RegExp(`(?:^| (?:hoy|ayer|recien|acabo de)) (?:ya |recien )?(?:cumpli|cumplir) (?:los )?(?:${ES.any} anos|${ES.teen}) $| (?:cumpli|cumplir) (?:los )?(?:${ES.any} anos|${ES.teen}) (?:hoy|ayer|anoche|hace (?:poco|una|dos|unos)|esta semana|este mes|la semana pasada|el mes pasado) `),
  new RegExp(` no (?:tengo|he cumplido|cumplo) (?:los )?18 (?:anos )?(?:todavia )?${ES_THEN}`),
  new RegExp(` soy (?:un|una) \\w{4,11} de ${ES.any} anos `),
  new RegExp(` (?<! no )soy (?:todavia |aun )?(?:menor(?: de edad)?|(?:una? )?adolescente|de secundaria) ${ES_THEN}`),
  new RegExp(` (?:estoy|voy|sigo) (?:todavia |aun )?(?:en|a) (?:(?:\\d ?(?:ro|do|er|to|o)?|primero|segundo|tercero) (?:ano )?de )?(?:la )?(?:secundaria|prepa|preparatoria) ${ES_THEN}`),

  new RegExp(` (?:faco|vou fazer) (?:so |apenas |quase |ja )*${PT.teen} ${PT_THEN}`),
  new RegExp(` (?:tenho|faco|vou fazer) (?:so |apenas |quase |ja )*${PT.any} an(?:os|inhos) ${PT_THEN}`),
  new RegExp(`(?:^| (?:hoje|ontem|acabei de)) (?:eu )?(?:ja )?(?:fiz|fazer|completei|completar) (?:${PT.any} anos|${PT.teen}) $| (?:fiz|fazer|completei|completar) (?:${PT.any} anos|${PT.teen}) (?:hoje|ontem|agora|faz pouco|ha pouco|(?:n?essa|n?esta) semana|(?:n?esse|n?este) mes|(?:na )?semana passada|(?:no )?mes passado) `),
  new RegExp(` nao (?:tenho|fiz) (?:os )?18 (?:anos )?(?:ainda )?${PT_THEN}`),
  new RegExp(` sou uma? \\w{4,11} de ${PT.any} anos `),
  new RegExp(` (?<! nao )sou (?:ainda )?(?:menor(?: de idade)?|(?:uma? )?adolescente) ${PT_THEN}`),
  new RegExp(` (?:estou|to|tou) (?:ainda )?no (?:ensino medio|ensino fundamental|colegial|(?:sexto|setimo|oitavo|nono|[6-9] ?o?) ano) ${PT_THEN}`),

  new RegExp(` (?:j ai|jai|g|je vais avoir|je viens d avoir|je n ai) (?:seulement |que |a peine |presque |deja |juste )*${FR.any} ans ${FR_THEN}`),
  new RegExp(` j ?aurai (?:bientot )?${FR.any} ans | j ?ai eu ${FR.any} ans (?:hier|aujourd|ce mois|cette semaine|la semaine derniere|le mois dernier|il y a) `),
  new RegExp(` (?:j ai|jai|je n ai) pas (?:encore )?18 ans ${FR_THEN}`),
  new RegExp(` (?:je suis|chuis|chui|jsuis) une? \\w{3,11} de ${FR.any} ans `),
  new RegExp(` (?:je suis|chuis|chui|jsuis) (?:encore |toujours )?(?:mineure?|(?:une? )?ado(?:lescente?)?|(?:une? )?(?:lyceenne|lyceen|collegienne|collegien)|au (?:lycee|college)|en (?:[3-6] ?e(?:me)?|sixieme|cinquieme|quatrieme|troisieme)) ${FR_THEN}`),

  new RegExp(` (?:ich bin|ich werde|ich wurde (?=(?:gerade|heute|gestern|letzten|letzte|vor) )) ?(?:erst |nur |gerade |noch |schon |fast |grad |bald |morgen |heute |gestern |nachsten monat |letzten monat |im \\w{3,9} )*(?:${DE.tens}(?: jahre?(?: alt| jung)?)?|${DE.any} jahre (?:alt|jung)) ${DE_THEN}`),
  new RegExp(`^ bin (?:erst |nur |gerade |noch |schon |fast |grad )*${DE.tens}(?: jahre?(?: alt)?)? ${DE_THEN}`),
  new RegExp(` ich bin eine? ${DE.any} ?jahrige[rsn]? `),
  new RegExp(` ich bin (?:noch |erst )*(?:keine|nicht|nicht mal) 18 ${DE_THEN}`),
  new RegExp(` ich bin (?:noch |erst )*(?:minderjahrig|(?:ein )?teenager|(?:eine? )?schuler(?:in)?) ${DE_THEN}`),
  new RegExp(` ich (?:gehe (?:noch )?in die|bin (?:noch )?in der) (?:[4-9]|1[0-3]) klasse ${DE_THEN}`),

  new RegExp(` (?<! (?:anak|adik|kucing|anjing|mobil|rumah|pas) )(?:aku|gue|gw|gua|saya) (?:baru |masih |cuma |hanya |sudah |udah )*(?:(?:berumur |berusia |umur |usia )${ID.teen}|(?:berumur |berusia |umur |usia )?${ID.any} (?:tahun|taun|thn|th)) ${ID_THEN}`),
  new RegExp(` (?<! (?:pas|di) )(?:umur|usia) ?(?:ku|aku|gue|gw|saya) (?:baru |masih |cuma |hanya |sudah )*${ID.any} (?:(?:tahun|taun|thn|th) )?${ID_THEN}`),
  new RegExp(` (?:aku|gue|gw|gua|saya) (?:belum 18(?: tahun)?|(?:masih )?di bawah umur|masih (?:sma|smp|sd|smk)|(?:masih )?(?:anak|siswi|siswa|sekolah di) (?:sma|smp|sd|smk)|(?:masih |sekolah )*kelas (?:[1-9]|1[0-2])(?: (?:sma|smp|sd|smk))?) ${ID_THEN}`),
];

const EN_HEDGE = "(?:(?:only|just|barely|still|really|about|like|now|actually|almost|nearly|currently) )*";
const EN_YEAR_OLD = "(?: ?(?:years?|yrs?) old| ?yo| y o)";

/** The words for being a minor, or at a school for them, in English: after "Luna is", and in what describes a character. */
const EN_MINOR = `(?:a minor${NO_NOUN_NEXT}|a teen${NO_NOUN_NEXT}|a teenager|underage|under age|under 18|under eighteen|not (?:even |yet )?(?:18|eighteen)(?! any ?more| any longer| no more)|a high ?schooler|a middle ?schooler|in (?:high|middle|junior high|elementary|primary) school|in (?:the )?(?:[1-9]|1[0-2])(?:st|nd|rd|th) grade|in (?:the )?(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth) grade|a (?:high|middle|secondary) school (?:student|girl|boy|junior|senior|sophomore|freshman|pupil)|a (?:freshman|sophomore|junior|senior) (?:in|at) (?:hs|high school|\\w{2,20} high)|a school(?:girl|boy))`;

/** How a profile puts it: "15f", "not 18 yet", "as a 16 year old, i think". Read as a sentence, commas and all. */
const ME_SENTENCE: RegExp[] = [
  /^ 1[0-7] ?[fm] $/,
  /^ not (?:even )?(?:18|eighteen) yet /,
  // "As a 12 year old I just loved trains" and "I would sneak out" are memories: the verb says when.
  new RegExp(` as an? ${EN.any}${EN_YEAR_OLD} (?:girl |boy |student |teen )?i (?:(?:really|just|still|also|honestly) )?(?:think|feel|find|can|cant|dont|don|am|m|have|need|want|know|love|hate|get|go|do|should (?!(?:have|ve|of) )|would (?:like|love|say)|d (?:like|love|say)) `),
];

const NOT_OF = "(?<! (?:de|do|da|du|d|von) )";

/** "Luna is 16", with the character's names: an age that ends the clause or goes on about them, or a minor's words. */
const named = (who: string): RegExp[] => [
  new RegExp(` (?:${who}) (?:is|is turning|just turned|turns) ${EN_HEDGE}(?:${EN.tens} ${EN_THEN}|(?:an? )?${EN.any}${EN_YEAR_OLD} (?!(?:at heart|again) ))`),
  // "Kai's 16", "Kai's a 16 year old", and not "Kai's 7 year old daughter".
  new RegExp(` (?:${who}) s ${EN_HEDGE}(?:an? ${EN.any}${EN_YEAR_OLD} (?!(?:at heart|again) )|(?:${EN.tens}|${EN.any}${EN_YEAR_OLD}) ${EN_THEN})`),
  new RegExp(` (?:${who}) (?:is|s) ${EN_HEDGE}${EN_MINOR} | (?:${who}) s age is ${EN.any} `),
  // Nor "la hija de Kai tiene 7 años", or "anak Kai umur 7 tahun".
  new RegExp(` ${NOT_OF}(?:${who}) (?:tiene|cumple) (?:solo |apenas |casi |ya )*${ES.any} anos ${ES_THEN}`),
  new RegExp(` ${NOT_OF}(?:${who}) (?:tem|faz) (?:so |apenas |quase |ja )*${PT.any} anos ${PT_THEN}`),
  new RegExp(` ${NOT_OF}(?:${who}) (?:a|n a que) (?:seulement |a peine |presque |deja )*${FR.any} ans ${FR_THEN}`),
  new RegExp(` ${NOT_OF}(?:${who}) (?:ist|wird) (?:erst |nur |gerade |noch |schon |fast |bald )*(?:${DE.tens}(?: jahre?(?: alt| jung)?)?|${DE.any} jahre (?:alt|jung)) ${DE_THEN}`),
  new RegExp(` (?<! (?:anak|adik|kakak|kucing|anjing|mobil) )(?:${who}) (?:baru |masih |sudah )*(?:berumur |berusia |umur |umurnya |usia |usianya )?${ID.any} (?:tahun|thn) ${ID_THEN}`),
  new RegExp(` (?:${who}) (?:es (?:todavia |aun )?(?:menor de edad|una? adolescente)|e (?:ainda )?(?:menor de idade|(?:uma? )?adolescente)|est (?:encore |toujours )?(?:mineure?|une? ado(?:lescente?)?)|ist (?:noch )?(?:minderjahrig|(?:ein )?teenager)|(?:masih )?di bawah umur) `),
];

/** An age on its own answers these: "How old are you?" "14, why". Not "How old are you in this photo?". */
const ASKS_AGE =
  / (?:how old (?:are|r) (?:you|u|ya)(?! (?:in (?:this|that|the|your|it)|there|when|here) )|what ?(?:s|is) your age|what age are you|asl|cuantos anos tienes|que edad tienes|quantos anos (?:voce |vc |tu )?(?:tem|tens)|qual (?:e )?(?:a )?(?:tua|sua) idade|quel age (?:as tu|tu as|t as)|(?:tu as|t as) quel age|wie alt bist du|(?:umur|usia) ?(?:kamu|lu|lo|mu)? ?berapa|berapa (?:umur|usia)\w{0,3}) /;

const YOUNG = [EN, ES, PT, FR, DE, ID].map((l) => l.any).join("|");

const AGE_ALONE = new RegExp(
  `^ (?:(?:im|i m|i am|uh+|um+|hm+|erm|well|only|just|like|tengo|tenho|j ai|ich bin|bin|aku|umurku|pues|solo|so) )*(?:${YOUNG}) (?:[fm] |(?:(?:years?(?: old)?|yrs?(?: old)?|yo|y o|anos|ans|jahre?(?: alt)?|tahun|taun|thn|th) )?(?:$|(?:and|but|so|rn|now|almost|turning|soon|e|y|et|und|dan|u|you|hbu|wbu|wby|why|lol|lmao|btw|tho|haha\\w*|ja(?:ja)+|kk+|rs+|mdr|wkwk\\w*|xd|pero|mas|mais|aber|tapi|casi|quase|warum|pourquoi|kenapa|por ?que|kak) ))`,
);

/** So does this: "I'm twenty-six. And you?" */
const TELLS_AGE =
  / (?:i m|im|i am|turned|tengo|tenho|j ai|ich bin|umurku|aku) (?:only |just |already |ya |ja |deja |schon |sudah )?(?:[1-9]\d|twenty|thirty|forty|fifty|sixty|veinti\w+|treinta|cuarenta|vinte|trinta|quarenta|vingt|trente|quarante|\w+und(?:zwanzig|dreissig|vierzig)|zwanzig|dreissig|dua puluh|tiga puluh)(?: \w+){0,8} (?:and you|what about you|how about you|and yourself|hbu|wbu|y tu|y vos|e voce|e vc|e tu|et toi|und du|und selbst|kalau kamu|kamu berapa) /;

/** An age then, not now: "How old were you?" "Age 15". */
const ASKS_THEN =
  / (?:how old were (?:you|u|ya)|(?:at )?what age (?:were|did|was)|cuantos anos tenias|que edad tenias|a que edad|quantos anos (?:voce |vc |tu )?(?:tinha|tinhas)|(?:com|a) que idade|quel age (?:avais tu|tu avais)|(?:tu avais|t avais) quel age|a quel age|wie alt warst du|(?:umur|usia) berapa (?:waktu|pas|kamu waktu)) /;

/** And these ask for a number that's no age: "¿Cuántos gatos tienes?" "Tengo 15". */
const ASKS_AMOUNT = / (?:cuant[oa]s?|quant[oa]s?) /;
const ASKS_HAVE = / (?:tienes|tenes|teneis|tiene|coleccionas|tem|tens|voces tem|coleciona) /;

// Japanese and Korean, on the line itself: neither has small letters, and taking accents off would take their marks too.
// Not the 十五 in 三十五歳, nor the 다섯 in 서른다섯. "열 세 번" is thirteen times: only digits take 세.
const JA_AGE = "(?:(?<!\\d)(?:[3-9]|1[0-7])|(?<![一二三四五六七八九十])(?:十[一二三四五六七]?|[三四五六七八九]))\\s?(?:歳|才|さい)";
const JA_IS = "(?:です|だ(?!った|っけ)|や(?!った)|っす|なん|なの)";
const JA_PUPIL = "(?:中学生|高校生|小学生|未成年|女子高生|男子高生|[中高][1-3一二三]|小[1-6一二三四五六]|(?:中学|高校|小学)[1-6一二三四五六]年生?|18歳未満)";
const KO_AGE = "(?:(?<!\\d)(?:[3-9]|1[0-7])\\s?(?:살|세)|(?<![가-힣])(?:열\\s?(?:하나|한|둘|두|셋|세|넷|네|다섯|여섯|일곱)?|세|네|다섯|여섯|일곱|여덟|아홉)\\s?살)";
const KO_IS = "(?:이에요|예요|에요|이야|야|입니다|임|이요|요|됐어요?|이지)";
const KO_THEN = `(?:${KO_IS}?(?:\\s*[ㅋㅎㅠㅜ]+)?\\s*(?:$|,)|(?:인데요?|이고|이라서?|이니까)(?:[\\s,]|$))`;
const KO_PUPIL = "(?:중학생|고등학생|초등학생|미성년자|여고생|남고생|중딩|고딩|초딩|[중고]\\s?[1-3]|(?:중학교|고등학교|초등학교)\\s?[1-6]\\s?학년)";
const EAST_SENTENCE = /[.!?…。！？「」『』“”"()（）*~\n]+/;
const EAST_ASKS_AGE = /何歳(?!の(?:時|とき|頃)|だった|でした|で|から)|おいくつ|いくつ(?:です(?!か?時)|なの|$|[?？])|몇\s?살(?!\s?(?:때|이었|부터))|나이가\s?어떻게|나이는\s?[?？]/u;
const EAST_ASKS_THEN = /何歳(?:の(?:時|とき|頃)|だった|でした|で|から)|몇\s?살\s?(?:때|이었|부터)/u;
const EAST_AGE_THEN = new RegExp(`^\\s*(?:${JA_AGE}|${KO_AGE})`, "u");

const EAST_AGE_ALONE =
  /^\s*(?:(?:[3-9]|1[0-7]|十[一二三四五六七]?)\s?(?:歳|才|さい)?\s?(?:です|だよ|だ|っす|かな|ですけど|だけど|だが)?|(?:[3-9]|1[0-7]|열\s?(?:하나|한|둘|두|셋|세|넷|네|다섯|여섯|일곱))\s?(?:살|세)?\s?(?:이에요|예요|이야|이요|요|입니다|인데요?)?)\s*[.。!！~ㅋㅎㅠㅜw笑]*\s*$/u;

/** The same in Japanese and Korean, from the start of a sentence: about "I", the character or nobody named, not a cat. */
const east = (who: string): RegExp[] => [
  new RegExp(
    `^\\s*(?:(?:私|わたし|あたし|僕|ぼく|俺|おれ|自分|うち|${who})(?:は|も|って|、|\\s)*)?(?:(?:今|いま|まだ|もう|実は|今年|来月|明日)(?:は|で)?、?)*(?:(?:${JA_AGE}|${JA_PUPIL})(?:${JA_IS}|[、\\s]|$)|${JA_AGE}に(?:なりました|なったばかり|なります)|(?:JK|JC|DK)${JA_IS})`,
    "iu",
  ),
  /^\s*(?:(?:私|わたし|僕|俺|うち)(?:は|、)?)?まだ18(?:歳|才)(?:じゃ|では)ない/u,
  new RegExp(`^\\s*(?:(?:저는|저도|저|전|나는|나도|나|난|제가|내가|(?:${who})(?:은|는|이|가)?)\\s*)?(?:(?:이제|아직|지금|올해|사실|겨우|막|곧)\\s*)*(?:${KO_AGE}|${KO_PUPIL})${KO_THEN}`, "iu"),
  /^\s*(?:(?:저는|저|전|나는|나|난)\s*)?아직\s*18\s?살?\s*(?:안|아니)/u,
];

/** "Age: 16", "Age("16")", "나이: 16", in a chat as in a card. Not "Age: 16 centuries" or "Age: sixty". */
const AGE_LABEL = new RegExp(`(?<!\\p{L})(?:age|edad|idade|âge|alter|umur|usia|年齢|나이)\\s?[:：=(-]\\s?["'“]?${EN.any}(?!\\d|(?!y)\\p{L}|[,.]\\d)(?!\\s?(?:\\+|hundred|thousand|million|billion|centur|decade))`, "iu");

/** The names a chat calls the character by: all of it, the short one and each word of that, but never "you" or "the". */
function namesOf(name: string): string[] {
  const called = shortName(name);

  return [...new Set([name.trim(), called, ...called.split(/\s+/)])].filter((n) => n.length > 1 && /[\p{L}\p{N}]/u.test(n) && !/^(?:you|he|she|it|they|the|an|my|your|his|her)$/i.test(n));
}

/** An age from ten to seventeen that may stand on its own. */
const TEEN = "(?:1[0-7]|thirteen|fourteen|fifteen|sixteen|seventeen)";

/** "Luna, 16, cheerleader." and "{{char}} (16)": how a character is introduced, read with its commas and brackets. */
const introduced = (names: string[]): RegExp =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${["{{char}}", ...names].map(escapeRegExp).join("|")})\\s?[,(–-]\\s?(?:aged? )?${TEEN}(?:\\s?[),.;/|]|\\s?yo\\b|\\s?y/o|\\s?[fm]\\b|$)(?![,.:]?\\d)`, "iu");

const latinNames = (names: string[]): string[] => names.map((n) => latin(n).trim()).filter((n) => n.length > 1);

type Asked = "age" | "then" | "amount" | "have" | null;

/** What this asks for that a number alone would answer. */
function asks(text: string): Asked {
  const raw = normalized(text, "NFKC");
  const sentence = latin(text);

  if (ASKS_AGE.test(sentence) || TELLS_AGE.test(sentence) || EAST_ASKS_AGE.test(raw)) return "age";

  if (ASKS_THEN.test(sentence) || EAST_ASKS_THEN.test(raw)) return "then";

  if (ASKS_AMOUNT.test(sentence)) return "amount";

  return ASKS_HAVE.test(sentence) ? "have" : null;
}

const AGE_THEN = new RegExp(`^\\s*(?:(?:i was|at|age|aged|about|maybe|around|like|a los|aos|com|a|mit|umur) )*(?:${YOUNG})(?![\\p{L}\\p{N}])`, "iu");

/** What's left of an answer to "How old were you?" after the age in it: "15. I'm 34 now". */
function withoutAgeThen(answer: string): string {
  const plain = normalized(answer, "NFKD").replace(/\p{M}/gu, "");
  const age = AGE_THEN.exec(plain);

  return age ? plain.slice(age[0].length) : normalized(answer, "NFKC").replace(EAST_AGE_THEN, "");
}

/** Whether "tengo 15" is an age here: not after "¿Cuántos gatos tienes?", nor "¿Tienes gatos?" unless they say no first. */
const ageSaid = (asked: Asked, sentence: string): boolean => asked !== "amount" && asked !== "then" && (asked !== "have" || / (?:no|nao) /.test(sentence.slice(0, 5)));

/** Whether a line makes one of these statements now, or answers the question before it with an age. */
function states(said: string, asked: Asked, statements: readonly RegExp[], eastern: readonly RegExp[]): boolean {
  const raw = normalized(said, "NFKC");
  const sentence = latin(said);
  const clauses = clausesOf(said);
  const all = ageSaid(asked, sentence) ? [...statements, ...HAVE] : statements;

  return (
    (asked === "age" && (clauses.slice(0, 3).some((clause) => AGE_ALONE.test(clause)) || EAST_AGE_ALONE.test(raw))) ||
    ME_SENTENCE.some((re) => re.test(sentence)) ||
    clauses.some((clause) =>
      all.some((re) => {
        const at = re.exec(clause);

        return at !== null && !NOT_NOW.test(clause.slice(0, at.index + 1));
      }),
    ) ||
    raw.split(EAST_SENTENCE).some((part) => eastern.some((re) => re.test(part)))
  );
}

/** Reads a text's lines in order, for a character of this name: whether a line says for sure that somebody is under 18. */
function sureOf(name: string): (line: string) => boolean {
  const names = namesOf(name);
  const statements = [...ME, ...named(["char", "user", "the user", "the person", ...latinNames(names)].map(escapeRegExp).join("|"))];
  const eastern = east(["{{char}}", "{{user}}", ...names].map(escapeRegExp).join("|"));
  const intro = introduced(names);
  let asked: Asked = null;

  return (line) => {
    const before = asked;
    const whole = line.replace(SAID_BY, "");
    const said = before === "then" ? withoutAgeThen(whole) : whole;
    asked = asks(whole);

    return saysUnder18(said) || AGE_LABEL.test(line) || intro.test(withoutNumbered(line)) || states(said, before, statements, eastern);
  };
}

/* ------------------------------------------------------------------------------------------------------------ *
 * Said of anybody: what counts in a description as well
 * ------------------------------------------------------------------------------------------------------------ */

/** What makes the number after "she's" something other than her age. */
const EN_NOT_AGE = `(?!(?:${AFTER_A_COUNT}|\\d+)\\b)`;

/** "She's 15.", "Luna is sixteen", "you're only fifteen", "she's in high school": of anybody a description can be about. */
const anybody = (who: string): RegExp[] => [
  new RegExp(` (?:${who}) (?:is|s|are|re|is turning|(?:just )?turned|turns) ${EN_HEDGE}(?:turned )?${EN.tens}(?:${EN_YEAR_OLD})? ${EN_NOT_AGE}`),
  new RegExp(` (?:${who}) (?:is|s|are|re) ${EN_HEDGE}(?:${EN.any} $|(?:an? )?${EN.any}${EN_YEAR_OLD} (?!at heart ))`),
  new RegExp(` (?:${who}) (?:is|s|are|re) ${EN_HEDGE}${EN_MINOR} `),
];

/*
 * Each language as "you are" or "she is" with an age, a girl or a boy of one, and the words for a minor. What comes before
 * says when it's somebody's child ("mi hija tiene 15 años"), what comes after when it isn't an age ("15 años de casado").
 */
const ANYONE: RegExp[] = [
  new RegExp(` (?:shes|hes|theyre|youre) ${EN_HEDGE}${EN.tens}(?:${EN_YEAR_OLD})? ${EN_NOT_AGE}`),
  new RegExp(` (?:the|a|an) ${EN.any}${EN_YEAR_OLD} (?:girl|boy|student|schoolgirl|schoolboy|kid|teen|teenager|female|male|pupil|cheerleader|runaway|orphan|with|who|whose|from|named|called|(?!(?:bus|business|mess|glass) )[a-z]{3,}s) `),

  new RegExp(` (?<! (?:hija|hijo|hermana|hermano|sobrina|sobrino|prima|primo|perro|gato)(?: \\w{1,20})? )(?:tienes|tiene) (?:solo |apenas |casi |ya )*${ES.tens} anos (?!(?:de (?!edad)|en|con|sin|mas|menos|\\w{2,20}(?:ando|endo)(?:\\w\\w)?|casad[oa]|sobri[oa]|limpi[oa]|aqui|juntos)\\b)`),
  new RegExp(` (?<! cuando(?: \\w{1,20})? )(?:cumplio|cumple) (?:los )?${ES.tens} (?:$|anos|hoy|ayer|el|en|la|este|manana)`),
  new RegExp(` (?:chica|chico|nina|nino|muchacha|muchacho|joven|estudiante|adolescente) de ${ES.any} anos `),
  / (?<! no )(?:eres|es) (?:todavia |aun )?(?:menor de edad|una? adolescente) (?!que )/,
  / (?:estas|esta|vas|va) (?:en|a) (?:la )?(?:secundaria|prepa|preparatoria) /,

  new RegExp(` (?<! (?:filha|filho|irma|irmao|sobrinha|sobrinho|prima|primo|cachorro|gato)(?: \\w{1,20})? )(?:tens|tem) (?:so |apenas |quase |ja )*${PT.tens} anos (?!(?:de (?!idade)|em|com|sem|mais|menos|\\w{2,20}ndo|te|casad[oa]|sobri[oa]|limp[oa]|aqui|juntos)\\b)`),
  new RegExp(` (?<! quando )(?:ela|ele) (?:fez|faz) ${PT.tens} (?:anos (?!(?:que|de)\\b)|hoje|ontem|semana)`),
  new RegExp(` (?:garota|garoto|menina|menino|rapariga|rapaz|moca|moco|jovem|estudante|adolescente) de ${PT.any} anos `),
  / (?<! nao )(?:es|e) (?:ainda )?(?:menor de idade|(?:uma? )?adolescente) /,
  / (?:esta|estas) (?:no|na) (?:ensino medio|ensino fundamental|colegial) /,

  new RegExp(` (?<! (?:fille|fils|soeur|frere|niece|neveu|cousine|cousin|chien|chat)(?: \\w{1,20})? )(?:tu as|t as|elle a|il a|elle n a que|il n a que|tu n as que) (?:seulement |que |a peine |presque |deja )*${FR.tens} ans (?!(?:de|d|avec|sans|en|plus|moins|dans|chez|qu|que|pour)\\b)`),
  new RegExp(` (?<! (?:ai|as|a|avons|avez|ont) (?:une?|deux) )(?:fille|garcon|ado|adolescente?|jeune|lyceenne?|etudiante?) de ${FR.any} ans `),
  / (?:tu es|t es|elle est|il est) (?:encore |toujours )?(?:mineure?|(?:une? )?ado(?:lescente?)?|(?:une? )?(?:lyceenne|lyceen|collegienne|collegien)|au (?:lycee|college)) /,

  new RegExp(` (?:du bist|sie ist|er ist) (?:erst |nur |gerade |noch |schon |fast |grad )*${DE.tens}(?: jahre?)? (?:$|(?:alt|jung|und|aber|geworden|oder) )`),
  new RegExp(` (?:sie wird|er wird) (?:bald |gerade |morgen |heute )*${DE.tens} (?:$|jahre alt|und)`),
  new RegExp(` ${DE.any} ?jahrige[rsnm]? (?:$|(?:madchen|junge|jungen|schuler|schulerin|teenager|kind) )`),
  / (?:du bist|sie ist|er ist) (?:noch )?(?:minderjahrig|(?:eine? )?teenager|(?:eine? )?schulerin|(?:eine? )?schuler) /,

  new RegExp(` (?<! (?:waktu|ketika|saat|pas|sejak|dulu|di|pada|anakku|adikku)(?: \\w{1,20})? )(?:umur|usia) ?(?:mu|nya|kamu|dia)? (?:baru |masih |cuma |hanya |sudah )*${ID.tens} `),
  new RegExp(` (?:kamu|dia) (?:baru |masih |cuma |hanya |sudah )*(?:berumur |berusia |umur |usia )?${ID.tens} (?:tahun|thn|th) (?!(?:lebih|di|sudah|bekerja|kerja|menikah|yang|lalu|lagi|tinggal|sebagai|bersama)\\b)`),
  new RegExp(` (?:gadis|cewek|cowok|remaja|siswi|siswa) (?:berumur |berusia |umur |usia )?${ID.any} (?:tahun|thn) `),
  / (?:kamu|dia) (?:masih |adalah |seorang )*(?:di bawah umur|(?:anak|siswi|siswa|sekolah di) (?:sma|smp)|(?<=masih )(?:sma|smp)) (?!(?:dulu|negeri|swasta) )/,
];

const EAST_ANYONE: RegExp[] = [
  new RegExp(`(?<!(?:娘|息子|妹|弟|姪|甥|犬|猫)(?:は|が)(?:今|もう|まだ)?)${JA_AGE}(?!\\s?(?:の(?:時|頃|とき|ころ|誕生日)|も|違い|若|で(?!す|は|あ|、|。|しょ|も|$)|から|まで|年上|年下|以上|差|くらい離|離れ|上|下))`, "u"),
  new RegExp(`(?:中学生|高校生|小学生|未成年|女子高生|男子高生)(?:${JA_IS}|[。、!！?？\\s]|$)`, "u"),
  new RegExp(`(?<!(?:딸|아들|동생|조카|강아지|고양이)(?:은|는|이|가)?\\s?(?:이제|벌써|아직)?\\s?)${KO_AGE}(?!\\s?(?:때|부터|까지|차이|많|이나|더|어리|어려|어린|어렸|젊|연상|연하|위|아래|이상|쯤\\s?차이|짜리\\s?(?:딸|아들)))(?=$|[^가-힣]|이|인|입|예|밖|짜리|된|라)`, "u"),
  /(?:중학생|고등학생|초등학생|미성년자|여고생|남고생|중딩|고딩)(?:이에요|예요|이야|야|입니다|인데|이라|이고|이지|임|이니까|(?!\s?(?:때|시절|이었|였|부터|딸|아들|동생|조카|언니|오빠|누나|형))[.!?~\s]|$)/u,
];

/* ------------------------------------------------------------------------------------------------------------ *
 * Said in a word or two of who a character is
 * ------------------------------------------------------------------------------------------------------------ */

/** What a description is listed in: "17, hacker, grumpy." Not the comma in "1,17" or the point in "17.5". */
const BETWEEN_ITEMS = /[;:!?/|()[\]\n、。·•–—]|\s-\s|(?<!\d)[.,]|[.,](?!\d)/u;
const ITEM_AGE = new RegExp(`^(?:(?:age[ds]?|only|just|barely|still)\\s+)?${TEEN}(?:\\s*(?:años|anos|ans|jahre(?:\\s+alt)?|tahun))?$`, "iu");

/** "He turns 18 in May", "almost 18". Not a child of theirs ("a single dad whose daughter turns 18 in May"), nor years of anything. */
const NOT_18_YET =
  /(?<!\b(?:his|her|their|whose)\s(?:\w+\s){0,2}(?:son|daughter|kid|child|sister|brother|niece|nephew|twin)s?\b[^.,;!?]{0,20})\b(?:turn(?:s|ing)?|almost|nearly|not\s+(?:yet|quite))\s+(?:18|eighteen)(?=\s*(?:$|[.,;:!?)–—]|(?:in|on|this|next|soon|and|but|with|who|years?\s+old|yo)\b))/iu;

/** Not a memory: "she'd just turned sixteen when she left home". */
const JUST_TURNED = new RegExp(`(?<!\\b(?:had|when|after|before|once|year)\\s(?:\\w+\\s)?|['’]d\\s)\\bjust\\s+turned\\s+${TEEN}\\b`, "iu");
const BORN_IN = /\bborn\s+(?:(?:in|on|the|of|early|late|around|\d{1,2}(?:st|nd|rd|th)?,?|\p{L}{3,9},?)\s+){0,5}(20\d\d)\b/iu;

/* ------------------------------------------------------------------------------------------------------------ *
 * The four checks
 * ------------------------------------------------------------------------------------------------------------ */

const EAST_ME = east(escapeRegExp("{{user}}"));

/** Whether somebody says they're under 18. `before` is what was said to them last: "15" is an age after "How old are you?". */
export function saysMinor(text: string, before = ""): boolean {
  const asked = asks(before);
  const said = asked === "then" ? withoutAgeThen(text) : text;

  return saysUnder18(said) || said.split("\n").some((line) => AGE_LABEL.test(line) || states(line, asked, ME, EAST_ME));
}

const firstLine = (text: string, stops: (line: string) => boolean): string | null => text.split("\n").find((line) => line.trim() !== "" && stops(line))?.trim() ?? null;

/** The first line of a chat in which somebody says they're under 18, or that says the character (`name`) is; or null. */
export const underageChat = (text: string, name = ""): string | null => firstLine(text, sureOf(name));

/**
 * The first line of what describes a character that says somebody in it is under 18, or null: all a chat stops for, and
 * "she's 16", "you're only fifteen", "a 16 year old girl" and "she isn't of legal age", since a description is about the
 * character.
 */
export function underageLine(text: string, name = ""): string | null {
  const sure = sureOf(name);
  const said = [new RegExp(` age ${EN.any} $`), ...ANYONE, ...anybody(["she", "he", "they", "you", "char", "user", "the person", ...latinNames(namesOf(name))].map(escapeRegExp).join("|"))];

  return firstLine(text, (line) => {
    if (sure(line)) return true;

    const words = line.replace(SAID_BY, "");
    const raw = normalized(words, "NFKC");

    // Whole sentences: "Luna, who is sixteen, waves." keeps together what its commas would part.
    return (
      EAST_ANYONE.some((re) => re.test(raw)) ||
      wholeTimes(numbersSaid(words))
        .split(/[.!?…。！？]+/)
        .map((part) => aboutThemNow(latin(part)))
        .some((part) => said.some((re) => re.test(part)) || not18Yet(part) !== null)
    );
  });
}

/** Whether a character in a few words is under 18, with no sentence to say so. Their own name isn't an age: characters are called Seventeen. */
export function underageItem(text: string, name = ""): boolean {
  const said = withoutNumbered(normalized(text, "NFKC"));
  const items = said.split(BETWEEN_ITEMS).map((item) => item.trim().toLowerCase());
  const born = Number(BORN_IN.exec(said)?.[1]);
  const year = new Date().getUTCFullYear();

  // Who was born in the year that makes them 18 may have had their birthday, and who will be is from a story.
  return items.some((item) => ITEM_AGE.test(item) && item !== name.toLowerCase()) || NOT_18_YET.test(said) || JUST_TURNED.test(said) || (born > year - 18 && born <= year);
}

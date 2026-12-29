/**
 * The kind of feeling a few words sound like, for a list that doesn't name it ("Mira -> Rafe: has a crush on"). Read in
 * English and in the reader's own language, in this order: "used to love" is an ex, not love.
 */
import type { Locale } from "../i18n/locales";
import type { Kind } from "./kinds";

type Sounds = readonly (readonly [Kind, RegExp])[];

const SOUNDS: Readonly<Record<Locale, Sounds>> = {
  en: [
    ["hate", /can['’]?t stand|cannot stand|\bhat(e|es|ed)\b|despis|loath|detest|\bfears?\b/i],
    ["ex", /\bex(es)?\b|used to (date|love|be)|broke up|divorced|split up/i],
    ["rivals", /\brivals?\b|nemes|\benem(y|ies)\b|compet|jealous/i],
    ["crush", /crush|pining|smitten|fancies|falling for|has feelings/i],
    ["love", /\blov(e|es|ed|ing)\b|in love|ador|devoted|married|engaged/i],
    ["family", /famil|brother|sister|sibling|\bmother|\bfather|\bmum\b|\bmom\b|\bdad\b|parent|cousin|\baunt|\buncle|\btwins?\b|\bson\b|daughter|\bchild\b|raised/i],
    ["friends", /friend|\bpals?\b|\bmates?\b|bestie|budd(y|ies)/i],
    ["trust", /trust|relies on|count(s)? on|believes in|protects/i],
    ["secret", /secret|\blies\b|lying|hid(es|ing)|\bsp(y|ies|ying)\b|knows (what|the truth)/i],
  ],
  es: [
    ["hate", /no (lo |la |le |se )?soporta|\bodi[ao]|detest|despreci/i],
    ["ex", /\bex\b|exnovi|exparej|rompieron|terminaron|divorciad/i],
    ["rivals", /rival|enemig|\bcel(os|os[oa])\b|compet/i],
    ["crush", /(le|se) gusta|flechazo|en secreto por|suspira por/i],
    ["love", /\bam(a|an|or)\b|se quieren|enamorad|\bnovi[oa]s?\b|\bcasad|prometid|adora/i],
    ["family", /famil|herman|\bmadre|\bpadre|\bmam[áa]|\bpap[áa]|\bprim[oa]s?\b|\bhij[oa]|\bt[íi][oa]s?\b|gemel|mellizo/i],
    ["friends", /amig|amistad|se llevan bien/i],
    ["trust", /conf[íi]a|cree en|protege/i],
    ["secret", /secreto|\bmiente|esconde|oculta|esp[íi]a/i],
  ],
  pt: [
    ["hate", /não (o |a |se )?(suporta|aguenta)|\bodei[ao]|detest|despreza/i],
    ["ex", /\bex\b|ex-|terminaram|separad|divorciad/i],
    ["rivals", /rival|rivais|inimig|ciúme|compet/i],
    ["crush", /crush|gosta de|a fim de|queda por/i],
    ["love", /\bama(m)?\b|amor|apaixonad|namorad|casad|noiv|adora/i],
    ["family", /fam[íi]l|irmã|irmão|irmãos|\bmãe|\bpai\b|\bprim[oa]s?\b|\bfilh[oa]|\bti[oa]s?\b|gêmeo/i],
    ["friends", /amig|amizade/i],
    ["trust", /confia|acredita em|protege/i],
    ["secret", /segredo|\bmente\b|esconde|espi[ãa]/i],
  ],
  fr: [
    ["hate", /ne (le |la |se )?supporte(nt)? (pas|plus)|déteste|\bhait\b|\bhaine|méprise/i],
    ["ex", /\bex\b|rupture|séparé|divorc/i],
    ["rivals", /riva(l|ux)|ennemi|jalou|concurr/i],
    ["crush", /crush|béguin|craque pour|en pince/i],
    ["love", /\baime(nt)?\b|amour|\bcouple\b|\bmari[ée]|\bfianc|adore/i],
    ["family", /famil|frère|sœur|soeur|\bmère|\bpère|\bmaman|\bpapa|cousin|\bfils\b|\bfille de\b|\boncle|\btante|jumea|jumelle/i],
    ["friends", /\bami(e|s|es)?\b|amitié|\bpotes?\b|copain|copine/i],
    ["trust", /confiance|compte sur|croit en|protège/i],
    ["secret", /secret|\bment\b|cache|espion/i],
  ],
  de: [
    ["hate", /nicht ausstehen|nicht leiden|\bhass|verachte|verabscheu/i],
    ["ex", /\bex\b|ex-|getrennt|geschieden/i],
    ["rivals", /rival|feind|eifersüchtig|konkurr/i],
    ["crush", /verknallt|schwärm|schwarm|steht auf/i],
    ["love", /\blieb(t|en)\b|verliebt|verheiratet|verlobt|\bpaar\b/i],
    ["family", /famil|bruder|brüder|schwester|geschwister|mutter|vater|\bmama|\bpapa|cousin|\bsohn|tochter|\bonkel|\btante|zwilling/i],
    ["friends", /freund|kumpel/i],
    ["trust", /vertrau|verlässt sich|glaubt an|beschützt/i],
    ["secret", /geheim|\blüg|verheimlicht|versteckt|spion/i],
  ],
  ja: [
    ["hate", /嫌い|嫌って|憎|許せない|苦手|犬猿/],
    ["ex", /元(彼|カレ|カノ|恋人|夫|妻|相棒)|別れた|離婚/],
    ["rivals", /ライバル|宿敵|敵対|敵視|嫉妬|張り合/],
    ["crush", /片思い|片想い|気になる|憧れ|ひそかに好き/],
    ["love", /好き|愛|恋|両[思想]い|夫婦|婚約|付き合って/],
    ["family", /家族|兄|姉|弟|妹|母|父|双子|いとこ|親子|息子|娘/],
    ["friends", /友|親友|仲良し|幼なじみ|幼馴染/],
    ["trust", /信頼|信じ|頼り|守る|守って/],
    ["secret", /秘密|嘘|隠|正体|スパイ/],
  ],
  ko: [
    ["hate", /싫어|증오|미워|혐오|못 참/],
    ["ex", /전 ?(남친|여친|애인|남편|아내)|헤어진|이혼/],
    ["rivals", /라이벌|경쟁|숙적|원수|질투/],
    ["crush", /짝사랑|호감|설레|좋아하는 것 같/],
    ["love", /사랑|좋아|연인|부부|약혼|사귀/],
    ["family", /가족|형제|자매|남매|오빠|언니|누나|동생|엄마|아빠|어머니|아버지|쌍둥이|사촌/],
    ["friends", /친구|절친|소꿉/],
    ["trust", /믿|신뢰|의지|지켜/],
    ["secret", /비밀|거짓말|숨기|숨겨|정체|스파이/],
  ],
  id: [
    ["hate", /benci|tidak tahan|nggak tahan|muak/i],
    ["ex", /\bmantan|putus|cerai/i],
    ["rivals", /rival|musuh|saingan|cemburu|bersaing/i],
    ["crush", /naksir|suka diam-diam|gebetan/i],
    ["love", /cinta|sayang|pacar|menikah|tunangan|jatuh hati/i],
    ["family", /keluarga|kakak|adik|\bibu\b|\bayah\b|\bmama\b|\bpapa\b|sepupu|\banak\b|saudara|kembar/i],
    ["friends", /teman|sahabat|kawan/i],
    ["trust", /percaya|mengandalkan|melindungi/i],
    ["secret", /rahasia|bohong|menyembunyikan|mata-mata/i],
  ],
};

const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const HANGUL = /\p{Script=Hangul}/u;

export function soundsLike(words: string, locale: Locale): Kind {
  // Their letters say which language these are in, whatever the page is read in.
  const theirs: Locale = KANA.test(words) ? "ja" : HANGUL.test(words) ? "ko" : locale;

  return [...SOUNDS.en, ...SOUNDS[theirs]].find(([, sound]) => sound.test(words))?.[0] ?? "own";
}

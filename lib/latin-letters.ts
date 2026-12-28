/**
 * Names spelled in Latin letters, for a count that knows only those (the ship compatibility test's TRUE LOVE,
 * lib/true-love.ts): さくら is Sakura, 지민 is Jimin, Юлия is Yuliya, Søren is Soren.
 *
 * By the usual tables: Hepburn for kana, with the mark for a long vowel left out (ラーメン is ramen); the Revised
 * Romanization for hangul; the English spelling of Cyrillic; the Greek standard ELOT 743. Letter by letter, with no
 * word list and nothing of the server's language in it, so a name is spelled the same everywhere.
 *
 * Kanji and hanzi have no one spelling (翔 is Shō, Kakeru or Tsubasa), and no table here covers Arabic, Hebrew, Thai and
 * the rest: a name with a letter like that has none.
 */
import { normalized } from "./text";

type Table = ReadonlyMap<string, string>;

/** "しshi しゃsha": each entry is what's written, then how it's spelled, which is nothing for a silent letter. */
function table(entries: string): Table {
  return new Map(
    entries
      .trim()
      .split(/\s+/)
      .map((entry): [string, string] => {
        const at = entry.search(/[a-z]|$/);

        return [entry.slice(0, at), entry.slice(at)];
      }),
  );
}

/** Latin letters that aren't one of the 26 with an accent on it. */
const LATIN = table("øo ßss łl æae œoe đd ðd þth ıi ŋng ħh ŧt əe");

const CYRILLIC = table(`
  аa бb вv гg дd еe ёyo жzh зz иi йy кk лl мm нn оo пp рr сs тt уu фf хkh цts чch шsh щshch ъ ыy ь эe юyu яya
  іi їyi єye ґg ўw ђdj јj љlj њnj ћc џdz ѓgj ќkj ѕdz әa ғg қq ңn өo ұu үu һh
`);

const GREEK = table("αa βv γg δd εe ζz ηi θth ιi κk λl μm νn ξx οo πp ρr σs ςs τt υy φf χch ψps ωo");

/** Hiragana, one by one and with the small kana that change the one before. Katakana is read as its hiragana. */
const KANA = table(`
  あa いi うu えe おo かka きki くku けke こko さsa しshi すsu せse そso たta ちchi つtsu てte とto なna にni ぬnu ねne のno
  はha ひhi ふfu へhe ほho まma みmi むmu めme もmo やya ゆyu よyo らra りri るru れre ろro わwa ゐi ゑe をo んn
  がga ぎgi ぐgu げge ごgo ざza じji ずzu ぜze ぞzo だda ぢji づzu でde どdo ばba びbi ぶbu べbe ぼbo ぱpa ぴpi ぷpu ぺpe ぽpo ゔvu
  ぁa ぃi ぅu ぇe ぉo ゃya ゅyu ょyo ゎwa ゕka ゖke
  きゃkya きゅkyu きょkyo しゃsha しゅshu しょsho ちゃcha ちゅchu ちょcho にゃnya にゅnyu にょnyo ひゃhya ひゅhyu ひょhyo
  みゃmya みゅmyu みょmyo りゃrya りゅryu りょryo ぎゃgya ぎゅgyu ぎょgyo じゃja じゅju じょjo ぢゃja ぢゅju ぢょjo
  びゃbya びゅbyu びょbyo ぴゃpya ぴゅpyu ぴょpyo
  ふぁfa ふぃfi ふぇfe ふぉfo ふゅfyu ゔぁva ゔぃvi ゔぇve ゔぉvo ゔゅvyu うぃwi うぇwe うぉwo いぇye しぇshe じぇje ちぇche
  てぃti でぃdi てゅtyu でゅdyu とぅtu どぅdu つぁtsa つぃtsi つぇtse つぉtso くぁkwa くぃkwi くぇkwe くぉkwo ぐぁgwa すぃsi ずぃzi
`);

/** A hangul syllable's parts, in Unicode's order: what opens it, its vowel, what closes it, and that same close before a vowel. */
const HANGUL = {
  opens: "g kk n d tt r m b pp s ss _ j jj ch k t p h".split(" "),
  vowels: "a ae ya yae eo e yeo ye o wa wae oe yo u wo we wi yu eu ui i".split(" "),
  closes: "_ k k k n n n t l k m l l l p l m p p t t ng t t k t p t".split(" "),
  carries: "_ g kk ks n nj n d r lg lm lb ls lt lp r m b ps s ss ng j ch k t p _".split(" "),
};

const FIRST_SYLLABLE = "가".charCodeAt(0);

function spellHangul(syllables: string): string {
  const { opens, vowels, closes, carries } = HANGUL;

  const parts = [...syllables].map((syllable) => {
    const at = syllable.charCodeAt(0) - FIRST_SYLLABLE;

    return { open: opens[Math.floor(at / (vowels.length * closes.length))], vowel: vowels[Math.floor(at / closes.length) % vowels.length], close: at % closes.length };
  });

  return parts
    .map(({ open, vowel, close }, i) => {
      // 달래 is Dallae: an r after an l is one too.
      const first = open === "r" && i > 0 && closes[parts[i - 1].close] === "l" ? "l" : open;
      const last = (parts.at(i + 1)?.open === "_" ? carries : closes)[close];

      return first + vowel + last;
    })
    .join("")
    .replaceAll("_", "");
}

export const inHiragana = (text: string): string => text.replace(/[ァ-ヶヽヾ]/g, (kana) => String.fromCharCode(kana.charCodeAt(0) - 0x60));

function spellKana(text: string): string {
  return (
    inHiragana(text)
      // ゝ says the kana before it again, and ゞ says it voiced (みすゞ is Misuzu).
      .replace(/([ぁ-ゖ])([ゝゞ])/g, (_, kana: string, mark: string) => kana + normalized(mark === "ゞ" ? `${kana}\u3099` : kana, "NFC"))
      .replace(/[ぁ-ゖ][ぁぃぅぇぉゃゅょゎ]|[ぁ-ゖ]/g, (kana) => KANA.get(kana) ?? [...kana].map((one) => KANA.get(one) ?? one).join(""))
      // っ doubles the letter after it, a t before ch (まっちゃ is matcha), and says nothing at the end.
      .replace(/っ+(ch|[^aeiou\W])/g, (_, after: string) => (after === "ch" ? "tch" : after + after))
      .replace(/[っー]/g, "")
  );
}

/** The pairs of Greek letters that are spelled together: Λουκάς is Loukas, Εύα is Eva, Άγγελος is Angelos, Μπάμπης is Bampis. */
function spellGreekPairs(text: string): string {
  return text
    .replace(/^μπ/, "b")
    .replace(/ο[υύ]/g, "ou")
    .replace(/([αεη])[υύ](?=([θκξπσςτφχψ]|$)?)/g, (_, vowel: string, hard: string | undefined) => `${GREEK.get(vowel)}${hard === undefined ? "v" : "f"}`)
    .replace(/γ(?=[γξχ])/g, "n");
}

const ALPHABETS: Table = new Map([...LATIN, ...CYRILLIC, ...GREEK]);

/** One word of a name in small Latin letters, or null when a letter in it has no spelling here. */
function spellWord(word: string): string | null {
  const text = spellGreekPairs(spellKana(normalized(word, "NFKC").toLowerCase().replace(/[가-힣]+/g, spellHangul)));
  let out = "";

  for (const letter of text) {
    // As it's written first: й and ё are letters of their own, not и and е with an accent.
    const spelled = ALPHABETS.get(letter) ?? [...normalized(letter, "NFKD").replace(/\p{M}+/gu, "")].map((bare) => ALPHABETS.get(bare) ?? bare).join("");

    if (/[^a-z\p{Lm}]/u.test(spelled)) return null;
    out += spelled.replace(/[^a-z]+/g, "");
  }

  return out;
}

const WORDS = /[\p{L}\p{M}]+/gu;

/**
 * A name in Latin letters, each word with a capital ("Анна-Мария" is "Anna-Mariya"), whatever isn't a letter left as it is.
 * Null when it has a letter that can't be spelled (桜), or no letter at all.
 */
export function inLatinLetters(name: string): string | null {
  const spelled = new Map((name.match(WORDS) ?? []).map((word) => [word, spellWord(word)]));

  if (![...spelled.values()].some(Boolean) || [...spelled.values()].includes(null)) return null;

  return name.replace(WORDS, (word) => {
    const latin = spelled.get(word) ?? "";

    return latin.charAt(0).toUpperCase() + latin.slice(1);
  });
}

/** Whether a name has a letter from another alphabet. */
export const inAnotherAlphabet = (name: string): boolean => /(?=[\p{Lu}\p{Ll}\p{Lo}])\P{Script=Latin}/u.test(name);

/** "さくら → Sakura" for each of the names in another alphabet: a page that counts their letters says which ones it counted. */
export const spelledOut = (names: readonly string[]): string[] => names.flatMap((name) => (inAnotherAlphabet(name) ? [`${name} → ${inLatinLetters(name)}`] : []));

/** Small Latin letters with no accents, and ß, ø and the like spelled out. Other alphabets come out as they are. */
export const bareLatin = (text: string): string =>
  [...normalized(text.toLowerCase(), "NFKD").replace(/\p{M}+/gu, "")].map((letter) => LATIN.get(letter) ?? letter).join("");

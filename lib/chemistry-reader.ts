/**
 * How a trait, a want or a dealbreaker typed in Spanish, Portuguese, French, German, Japanese, Korean or Indonesian is
 * read into the English words the date engine knows (lib/engine.ts, lib/temperament.ts, lib/want-themes.ts), by that
 * language's word list. lib/chemistry-words.ts has the lists, and the test they're for.
 *
 * Word by word, the first of these that fits:
 *  1. the list's English word with the longest beginning that fits;
 *  2. nothing, for a word that says nothing about a person ("alguien", "que");
 *  3. the word itself, when it's English the engine knows (people mix languages) and not another word there (German "Kind");
 *  4. a stand-in, so that a word nobody knows still meets itself in the other's sheet.
 *
 * A "not" makes another word of the one it's about: "sin humor" meets another "sin humor" and never "humor", so somebody
 * who can't stand people without a sense of humour isn't put off by a funny one. That's the next word that says something
 * in its clause ("nunca llega tarde"), or the last one before it when none comes after ("lügt nie", 의리 없는).
 */
import { cues, strongCues } from "./engine";
import type { Locale } from "./i18n/locales";
import { bareLatin, inHiragana } from "./latin-letters";
import { temperamentWords } from "./temperament";
import { normalized } from "./text";
import { themesOf } from "./want-themes";

/** A language that is read through a word list. */
export type TypedLanguage = Exclude<Locale, "en">;

/**
 * A language's words, as its translator wrote them (lib/chemistry-lists/<code>.json):
 *  - `words`: an English word, and how the words people type for it begin ("cálid" for cálido and cálidas; "=mar" for that
 *    word and no other). Japanese has no spaces, so there a beginning is looked for anywhere in the text;
 *  - `little`: the words that say nothing about a person;
 *  - `theirs`: English words that mean something else in that language.
 */
export type WordList = { words: Readonly<Record<string, string>>; little: string; theirs: string };

/** A word as the engine gets it, and as it was typed. */
type ReadWord = { english: string; typed: string };

/** A trait, a want or a dealbreaker the same way, and its words. */
export type Reading = ReadWord & { words: readonly ReadWord[] };

const split = (words: string): string[] => words.split(/\s+/).filter(Boolean);

/** A text as it's matched, in small letters. With its accents in Japanese and Korean, whose letters come apart without them (が is か and a mark). */
export const plain = (lang: TypedLanguage, text: string): string => (lang === "ja" || lang === "ko" ? normalized(text, "NFKC").toLowerCase() : bareLatin(text));

/**
 * A word the engine doesn't know, as one it can hold: letters only, whatever it's written in, after an x that opens no
 * word, theme or temperament of the engine's (tests/chemistry-words.test.ts).
 */
export const standIn = (word: string): string => `x${word.replace(/[^a-z]/gu, (sign) => String(sign.codePointAt(0)).replace(/\d/g, (digit) => "abcdefghij"[Number(digit)]))}`;

/** What a word is with a "not": another word. */
export const turned = (english: string): string => standIn(`not${english}`);

/** One of a list's English words as the engine gets it. The engine skips "loud" (as in "out loud"), so two loud characters meet on a stand-in. */
export const held = (english: string): string => (cues(english).size ? english : standIn(english));

/** Whether an English word means something to the engine: in a temperament, in a theme, or as one that says little ("good"). */
const engineKnows = (word: string): boolean => strongCues(word).size === 0 || temperamentWords({ traits: [word] }).length > 0 || themesOf(cues(word)).size > 0;

/** How a language that writes spaces is read, past what its list says. */
type Grammar = {
  /**
   * What comes off a word nobody knows, one piece at a time, so that "fumadora" and "fumadores" are one word, and a word
   * the list has alone is found with a particle on it. Four letters stay at least (three before a long French ending).
   */
  ending: RegExp;
  /** Where one word may be two ("l'humour", 배려없는), and what stands there in the list ("cabeça-dura", 말많): people write those apart too. */
  joint: RegExp;
  glue: string;
  /** Words that say nothing, past the list's little ones: they stand between a "not" and its word ("sin sentido del humor", "nunca llega tarde"). */
  hollow?: string;
  /** The words that turn another one around: "sin humor", "poco paciente". */
  not: string;
  /** Those that only say it again after the word that was turned: "no miente nunca", "ne ment pas". */
  again?: string;
  /** The words a new clause begins with, where a "not" before them doesn't reach: "no me gusta la gente que miente" is about people who lie. */
  opens?: string;
  /** The one that takes back a "not" before it: "no puede vivir sin café" is about somebody who drinks coffee. */
  without?: string;
  /** Those that turn the word before them, with the word after them when it's part of the "not" (지각 안 하는). */
  notBefore?: RegExp;
  /** What may stand between that word and its "not": 웃을 줄 모르는, 유머 감각이 없는. */
  between?: RegExp;
  /** The list's words that a "not" belongs to, and doesn't turn: "sin rodeos" is blunt. */
  withNot?: RegExp;
  /** The particle that ties a word to the next one, which it isn't quoted with (계획을 is quoted as 계획, 거짓말쟁이 and 엉망이어도 whole). */
  particle?: RegExp;
  /** The next word that belongs to one it's quoted with: 사려 깊은. */
  whole?: RegExp;
};

const LATIN = { joint: /['’]|(?<=..)-/, glue: "-" };

/** The hangul syllables that end in a vowel. Which of a pair of particles follows a word depends on its last one (커피를, 책을). */
const OPEN = `[${Array.from({ length: 399 }, (_, i) => String.fromCharCode("가".charCodeAt(0) + i * 28)).join("")}]`;
const CLOSED = OPEN.replace("[", "[^");

const GRAMMAR: Record<Exclude<TypedLanguage, "ja">, Grammar> = {
  es: {
    ...LATIN,
    ending: /(?<=^.{4,})(?:es|[ao]s?|[es])$/,
    hollow: "sentido tipo llega llegan llego llegar llegue lleguen pone ponen pongo suele suelen",
    not: "no sin ni ningun ninguna tampoco nunca jamas nada falta cero poco poca pocos pocas apenas",
    again: "nunca jamas nada",
    opens: "que quien quienes y e o u pero aunque porque cuando",
    without: "sin",
    withNot: /^(?:rodeos|dobleces)$/,
  },
  pt: {
    ...LATIN,
    ending: /(?<=^.{4,})(?:oes|onas?|aos?|es|[ao]s?|[es])$/,
    hollow: "senso sentido tipo chega chegam chego chegar chegue cheguem fica ficam fico costuma costumam",
    not: "nao sem nem nenhum nenhuma nunca jamais nada falta zero pouco pouca poucos poucas raramente",
    again: "nunca jamais nada",
    opens: "que quem e ou mas porque quando",
    without: "sem",
    withNot: /^(?:rodeios|papas)$/,
  },
  fr: {
    ...LATIN,
    ending: /(?<=^.{4,})(?:es|[esx])$|(?<=^.{3,})(?:euses?|eurs?|eux|ives?|ifs?)$|(?<=^.{3,}([lnst]))\1$/,
    hollow: "sens moindre arrive arrivent arriver devient",
    not: "ne n sans ni aucun aucune pas jamais rien non manque peu guere rarement",
    again: "pas jamais rien",
    opens: "que qu qui et ou mais car quand",
    without: "sans",
    withNot: /^filtre$/,
  },
  de: {
    ...LATIN,
    ending: /(?<=^.{4,})(?:innen|in|e[mnrs]|[enst])$/,
    hollow: "sinn jeden jede jeglichen jegliche schnell leicht",
    not: "nicht nichts nie niemals niemand niemandem niemanden kein keine keinen keinem keiner ohne weder mangel mangelnde mangelnder fehlende fehlender wenig kaum selten",
    opens: "und oder aber sondern wenn weil dass",
    without: "ohne",
  },
  id: {
    ...LATIN,
    ending: /^(?:ber|di|me|pe|ter)(?=.{4,})|(?<=^.{4,})(?:nya|ku|mu)$/,
    hollow: "selera sense datang",
    not: "tidak tak tdk nggak ngga gak ga gk enggak engga kagak ndak no bukan bkn belum blm tanpa kurang jarang gada gabisa gapernah gapunya gasuka gamau",
    opens: "dan atau tapi tetapi kalau karena saat",
    without: "tanpa",
    withNot: /^(?:gentar|ajar|ditebak|diprediksi)$/,
  },
  ko: {
    hollow: "감각 센스",
    joint: /(?<=.)(?=[않없]|못[하한할함해])|-/,
    glue: "",
    ending: new RegExp(
      `(?<=${OPEN})[는를]$|(?<=${CLOSED})[은을이]$|(?<=.${OPEN})(?:가|와|로|랑)$|(?<=.${CLOSED})(?:과|으로|이랑)$|(?<=..)(?:에게|한테|에서|까지|부터|처럼|보다|마다|[들에도만]|하는|하고|하며|하지|하게|해서|[한함할해]|스러운|스러움|로운|로움|적인)$`,
    ),
    not: "안 못",
    notBefore: /^(?:않|없(?!\S* [안못])|못[하한할함해]|모[르른를름]|[안못] [하한할함해되좋싫원주준줄줌보]|부족)/,
    between: /^(?:[줄수적잘]|[하주보있오]지|(?:감각|센스|능력|개념|관념|마음)[이은을도]?|전혀|절대로?|하나도?|조금도|별로|그다지|아예|거의)$/,
    withNot: /^(?:가만있지|곁을|내색|말수|방심|속내|숫기|종잡)/,
    particle: new RegExp(`(?<=${OPEN})[가를와로]$|(?<=${CLOSED})(?:[을과]|(?<![쟁둥])이|으로)$|(?:에|(?<![어아해])도|(?<!지)만|에서|에게|한테|보다)$`),
    whole: /^(?:(?:많|넓|깊|높|좋)[은음고]|있[는음고]|강[한함]|심[한함]|넘치는|넘침|[센셈])$/,
  },
};

/** "Un poco tímido" is a bit shy, and "poco tímido" isn't. */
const A_BIT = /^(?:un poc[oa]|um pouco|(?:un|petit) peu|ein wenig)$/;

/*
 * The same for Japanese, which has no spaces.
 */

/** What says nothing after a word: ユーモアのセンス. */
const JA_HOLLOW = /の(?:センス|感覚|能力|気持ち|心)/y;

/** What turns the word before it (料理しない, 連絡なし), though not over an "and" (やさしくてせつない), and the list's words it belongs to (じっとしていられない is restless). */
const JA_NOT = /(?:(?:(?!(?<=く)て)[ぁ-ゖ])*?(?:な(?:い(?!と)|く|かっ|し(?!では|じゃ))|ません|ずに?(?![ぁ-ゖ])|足りな)|が好き(?:じゃ|では)ない(?=人|ひと|方|タイプ|やつ|奴|子)|に欠け|不足)/y;
const JA_WITH_NOT = new Set(["じっとして", "融通が", "物怖じ", "包み隠さ"]);

/** The list's words that are half of what's typed: the 堅い of ガードが堅い goes with it. */
const JA_HALF = new Set(["ガードが", "融通が"]);

/** What a word is quoted with, its ending, less the particles after that: 笑ってくれる whole, 猫が as 猫. The last letters of 読んで, 泳いで, こと and わざと are their own. */
const JA_ENDING = /[的屋家派性者系感]?[ぁ-ゖー]*/y;
const JA_PARTICLES = /(?:(?<![んい])で|(?<!ん)だ|(?<![こひざっん])と|(?<!大き|小さ)な|(?<!ど)も|[がをのにはへや]|だけど?|けど|から|まで|より|ばかり|くらい|ほど|ほう|です|なし|ないと)+$/;

/** The particle some of the list's words have: 海を, が怖い. */
const JA_EDGES = /^が(?=怖|こわ)|(?<=[^ぁ-ゖ])[がをのに]$/g;

const HIRAGANA = /^[ぁ-ゖー]+$/;
const KATAKANA = /^[ァ-ヺー]+$/;

/** What `pattern` (a sticky one) finds in a text right at a place in it. */
function foundAt(pattern: RegExp, text: string, at: number): string {
  pattern.lastIndex = at;

  return pattern.exec(text)?.[0] ?? "";
}

const SENTENCE = /[^,.;:!?¿¡…()"“”«»„—–]+/g;
const WORD = /[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu;

const CUTTER = new Intl.Segmenter("ja", { granularity: "word" });

/** What a word says: the engine's word for it, nothing, or null when nobody knows it. */
type Known = (word: string) => string | null;

/** The list's word for the longest beginning of a word that's longer than `past`. */
type StartOf = (word: string, past: number) => string | undefined;

/**
 * Reads texts typed in `lang` by its word list. A text that is one of `lines` (as `plain` has it, then the English line it
 * says) is that line, and is read word by word only to be quoted.
 */
export function wordReader(lang: TypedLanguage, { words, little, theirs }: WordList, lines: ReadonlyMap<string, string> = new Map()): (typed: string) => Reading {
  const grammar = lang === "ja" ? null : GRAMMAR[lang];
  const whole = new Map<string, string>();
  const starts = new Map<string, string>();

  for (const [english, beginnings] of Object.entries(words)) {
    for (const beginning of split(beginnings)) {
      const [into, word] = beginning.startsWith("=") ? [whole, beginning.slice(1)] : [starts, beginning];
      const key = plain(lang, word);

      if (!into.has(key)) into.set(key, held(english));
    }
  }

  const wordSet = (text: string) => new Set(split(text).map((word) => plain(lang, word)));
  const listed = new Set(Object.keys(words));
  const [silent, foreign] = [wordSet(`${little} ${grammar?.hollow ?? ""}`), wordSet(theirs)];

  const longest = Math.max(0, ...Array.from(starts.keys(), (beginning) => beginning.length));

  const startOf: StartOf = (word, past) => {
    for (let end = Math.min(word.length, longest); end > past; end--) {
      const found = starts.get(word.slice(0, end));

      if (found !== undefined) return found;
    }
  };

  const known: Known = (word) => {
    // In two words written as one, a beginning of the whole: "hati-hati" isn't "hati" twice.
    const joint = grammar?.joint.exec(word);
    const found = whole.get(word) ?? startOf(word, joint ? joint.index + joint[0].length : 0);

    if (found !== undefined) return found;

    // A hangul syllable by itself is a helper verb or half a word.
    if (silent.has(word) || /^[가-힣]$/.test(word)) return "";

    if (foreign.has(word)) return null;

    if (listed.has(word)) return held(word);

    if (!/^[a-z0-9]+$/.test(word)) return null;

    return cues(word).size === 0 ? "" : engineKnows(word) ? word : null;
  };

  const cut = grammar ? spaced((text) => plain(lang, text), grammar, known, startOf) : japanese(starts, silent, known);

  return (typed) => {
    const said = cut(typed);

    return { english: lines.get(plain(lang, typed.trim())) ?? said.map(({ english }) => english).join(" "), typed, words: said };
  };
}

type Cut = (typed: string) => ReadWord[];

/**
 * No word anybody types is longer, German's included, so one that is keeps its ending. Off "ssss…" French takes a letter at a
 * time, and looks the rest up again after each: 180 "ß" held the server's one thread for a quarter of a second.
 */
const LONGEST_WORD = 60;

/** Word by word, where words have spaces between them. */
function spaced(small: (text: string) => string, grammar: Grammar, known: Known, startOf: StartOf): Cut {
  const { ending, joint, glue, without, notBefore, between, withNot, particle, whole } = grammar;
  const [nots, agains, openers] = [grammar.not, grammar.again ?? "", grammar.opens ?? ""].map((words) => new Set(split(words)));

  const read = (word: string): string => {
    const shorter = word.length > LONGEST_WORD ? word : word.replace(ending, "");

    return known(word) ?? (shorter === word ? standIn(word) : read(shorter));
  };

  const bare = (word: string): string => (particle ? word.replace(particle, "") : word);
  // A 이 or 가 on a word nobody knows may be its own: 목걸이 (necklace), 애주가 (drinker).
  const tied = (word: string, english: string): boolean => read(bare(word)) === english && !(english.startsWith("x") && /[이가]$/.test(word));

  const wordsOf = (sentence: string) => {
    const words = [...sentence.matchAll(WORD)].flatMap(({ 0: token, index }) => {
      let to = index;

      return (known(small(token)) === null ? token.split(joint) : [token]).map((part) => {
        const from = sentence.indexOf(part, to);
        to = from + part.length;

        return { word: small(part), from, to };
      });
    });

    // Words the list has as one, written apart: 말 많은 is its 말많, "cabeça dura" its cabeça-dura. At least half of the last is in it.
    for (let i = 0; i < words.length; i++) {
      for (const count of [3, 2]) {
        const run = words.slice(i, i + count);
        const last = run[run.length - 1];
        const one = [...run.slice(0, -1).map(({ word }) => bare(word)), last.word].join(glue);

        if (run.length > 1 && startOf(one, one.length - Math.floor(last.word.length / 2) - 1) !== undefined) words.splice(i, run.length, { word: one, from: words[i].from, to: last.to });
      }
    }

    return words;
  };

  const readSentence = (sentence: string): ReadWord[] => {
    const words = wordsOf(sentence);
    const said: { word: string; english: string; not: boolean; from: number; to: number }[] = [];
    /** Where a "not" that waits for its word begins, the word a "not" has just turned, and whether one was more than a "without". */
    let waiting: number | null = null;
    let done: number | null = null;
    let denied = false;
    let clause = 0;

    /** A clause ends before the word at `next`: a "not" still waiting is about the last word it said (안 and 못 never are). */
    const close = (next: number) => {
      const last = said.at(-1);

      if (waiting !== null && !notBefore && last && said.length > clause && !last.not) Object.assign(last, { not: true, to: words[next - 1].to });
      waiting = null;
      clause = said.length;
    };

    words.forEach(({ word, from, to }, i) => {
      const next = words.at(i + 1);

      if (i > 0 && notBefore?.test(`${word} ${next?.word}`)) {
        const at = words.findLastIndex((before, k) => k < i && !between?.test(before.word));

        if (at < 0) return;
        const about = words[at];

        while (said.length && said[said.length - 1].from >= about.from) said.pop();
        said.push({ word: about.word, english: read(about.word) || about.word, not: true, from: about.from, to: nots.has(word) && next ? next.to : to });
      } else if (openers.has(sentence.slice(from, to).toLowerCase())) {
        // As typed: with its accent off, the Portuguese "é" (is) would be "e" (and).
        close(i);
      } else if (word === without && denied) {
        waiting = null;
      } else if (nots.has(word) && !A_BIT.test(`${words[i - 1]?.word} ${word}`)) {
        denied ||= word !== without;

        if (!agains.has(word) || done !== i - 1 || /^d[eu]?$/.test(next?.word ?? "")) waiting ??= from;
      } else {
        const english = read(word);

        if (!english) return;
        said.push({ word, english, not: waiting !== null, from: waiting ?? from, to: next && whole?.test(next.word) ? next.to : to });

        if (waiting !== null) done = i;
        waiting = null;
      }
    });
    close(words.length);

    return said.map(({ word, english, not, from, to }) => {
      const phrase = sentence.slice(from, to);

      if (not) return { english: withNot?.test(word) ? english : turned(english), typed: phrase };

      return { english, typed: to < words[words.length - 1].to && tied(word, english) ? bare(phrase) : phrase };
    });
  };

  return (typed) => (typed.match(SENTENCE) ?? []).flatMap(readSentence);
}

/** Japanese: the list's beginnings, the longest first, wherever they are, and what's left word by word as the segmenter cuts it. */
function japanese(starts: ReadonlyMap<string, string>, silent: ReadonlySet<string>, known: Known): Cut {
  const byLength = [...starts].sort(([x], [y]) => y.length - x.length);

  return (typed) => {
    const [text, lower] = [normalized(typed, "NFKC"), plain("ja", typed)];
    // A place in one is the same place in the other, but for a letter whose small form is two (İ).
    const shown = text.length === lower.length ? text : lower;
    const found: { from: number; to: number; english: string; withNot?: boolean }[] = [];
    let rest = lower;

    for (const [beginning, english] of byLength) {
      if (!rest.includes(beginning)) continue;

      rest = rest.replaceAll(beginning, (_, from: number) => {
        const to = from + beginning.length;

        // 不正直 isn't 正直.
        if (/[不無非未]/.test(lower.charAt(from - 1))) found.push({ from: from - 1, to, english: turned(english) });
        else found.push({ from, to: to + (JA_HALF.has(beginning) ? lower.slice(to).search(/(?!\p{Script=Han})|$/u) : 0), english, withNot: JA_WITH_NOT.has(beginning) });

        return " ".repeat(beginning.length);
      });
    }

    found.sort((x, y) => x.from - y.from);
    const pieces: { segment: string; from: number; to: number }[] = [];

    for (const { segment, index } of CUTTER.segment(shown)) {
      const last = pieces.at(-1);

      // What's written in katakana is one word: the segmenter cuts ポッドキャスト in three.
      if (last && KATAKANA.test(last.segment) && KATAKANA.test(segment)) Object.assign(last, { segment: last.segment + segment, to: last.to + segment.length });
      else pieces.push({ segment, from: index, to: index + segment.length });
    }

    /** What a piece says that no beginning is in. Short hiragana is an ending or a particle, and one kanji is as often half a word as a word. */
    const left = ({ segment, from }: (typeof pieces)[number]): string => {
      const word = segment.replace(/(?<=\p{Script=Han})[ぁ-ゖ]+$/u, "");

      if (silent.has(segment) || !/[\p{L}\p{N}]/u.test(segment) || (from > 0 && foundAt(JA_HOLLOW, shown, from - 1).length > segment.length)) return "";

      if (segment !== shown && (HIRAGANA.test(segment) ? segment.length <= 4 : /^\p{Script=Han}$/u.test(word))) return "";
      const small = inHiragana(word.toLowerCase());

      return known(small) ?? standIn(small);
    };

    /** The words that begin in each piece: the beginnings, or what it says by itself. Each is quoted from where its piece begins. */
    const said = pieces.flatMap((piece) => {
      const here = found.filter(({ from, to }) => from < piece.to && to > piece.from);
      const words = here.length ? here.filter(({ from }) => from >= piece.from) : [{ ...piece, english: left(piece) }];

      return words.filter(({ english }) => english).map((word) => ({ ...word, start: piece.from }));
    });

    return said.map(({ to, english, withNot, start }, i) => {
      const end = pieces.find((piece) => piece.to >= to)?.to ?? to;
      // Up to the next word: in やさしいけどつまらない, the ない isn't about やさしい.
      const text = shown.slice(0, said.at(i + 1)?.from);
      const hollow = foundAt(JA_HOLLOW, text, end);
      const not = foundAt(JA_NOT, text, end + hollow.length);
      const tail = not && hollow + not;
      const ending = foundAt(JA_ENDING, text, end + tail.length).replace(JA_PARTICLES, "");

      return { english: not && !withNot ? turned(english) : english, typed: `${shown.slice(start, end)}${tail}${ending}`.replace(JA_EDGES, "") };
    });
  };
}

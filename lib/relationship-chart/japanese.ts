/** Where a line of Japanese may start: a language without spaces, whose lines still read best when no word is torn. */

const splitter = "Segmenter" in Intl ? new Intl.Segmenter("ja", { granularity: "word" }) : null;

const PARTICLE = /^(?:[はがをにもへのとで]|から|まで)$/;

/** The ends of verbs and other small words that lean on the one before. */
const LEANS = /^(?:いる|いた|いてる|てい|てる|てた|ある|ない|なく|する|した|して|たい|って|だって|だけ|けど|だけど|のに|です|ます|よう|そう|みたい)$/;
const POLITE = /^[おご]$/;
const HIRAGANA = /\p{Script=Hiragana}/u;

/** Whether a line may start with `word`, between `before` and `after`: "手紙を|隠している", never "手紙を隠|している". */
function opens(word: string, before: string, after: string): boolean {
  if (PARTICLE.test(word) || POLITE.test(before)) return false;

  if (PARTICLE.test(before) || POLITE.test(word) || /^\p{Ps}/u.test(word)) return true;

  if (!HIRAGANA.test(word[0])) {
    // A kanji after kana starts a word, and so does one that kana follow: "全部|知っている", but "相関図|を".
    if (HIRAGANA.test(before.at(-1) ?? "") || (HIRAGANA.test(after[0] ?? "") && !PARTICLE.test(after))) return true;
  }

  return word.length > 1 && !LEANS.test(word);
}

/** The places in a text a line may start without tearing a word, as offsets into it. Null when this browser can't tell. */
export function phraseStarts(text: string): ReadonlySet<number> | null {
  if (!splitter) return null;

  const words = [...splitter.segment(text)];

  return new Set(words.flatMap(({ segment, index }, i) => (i > 0 && opens(segment, words[i - 1].segment, words[i + 1]?.segment ?? "") ? [index] : [])));
}

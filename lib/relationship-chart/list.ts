/**
 * A chart as a plain list, one feeling to a line, to read and to write: "Mira -> Rafe: has a crush on",
 * "Mira <-> Dex: rivals". A name on its own adds somebody, "# The Lantern Court" is the title, and "[love] would burn
 * the city down" names the kind outright; without that the words decide. The graphs assistants write are read too
 * (./mermaid.ts).
 */
import { clientMsg, type Sentence, type T } from "../i18n/translate";
import type { Locale } from "../i18n/locales";
import { HUES, KIND, KINDS, type Kind } from "./kinds";
import { asList } from "./mermaid";
import { LIMIT, TALL, WIDE, type Chart, type Person, type Tie } from "./model";
import { soundsLike } from "./sounds";
import { cutShort, letters } from "./text";

/** Whose words a list is read and written in. */
export type Reader = { t: T; locale: Locale };

/** A line that couldn't be read as it stands, and why. Nothing is ever left out in silence. */
export type Problem = { line: number; text: string; why: Sentence };

/** What an arrow says to this reader: somebody's own words, or its kind's in their language. */
export const wordsOf = (tie: Pick<Tie, "kind" | "words" | "both">, t: T): string => tie.words || t(tie.both ? KIND[tie.kind].both : KIND[tie.kind].words);

const ARROW = /\s*(<\s*[-=–—]+\s*>|[↔⇄⇆⟷⇔]|[-=–—]+\s*>|[→⇒⟶➜➔])\s*/;
const BOTH_WAYS = /[<↔⇄⇆⟷⇔]/;
const BACKWARDS = /\s*(<\s*[-=–—]+(?!\s*>)|←)\s*/;
const ANY_ARROW = new RegExp(`${ARROW.source}|${BACKWARDS.source}`, "g");

/** A name as a list can hold it: nothing in it that reads as an arrow, a colon, a line's end or a list's own marks. */
export const nameFrom = (typed: string): string =>
  typed
    .replace(ANY_ARROW, " ")
    .replace(/[;；:："*\p{Cc}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** An arrow's words or a title, on one line and without the sign that ends a feeling in a link. */
export const wordsFrom = (typed: string): string =>
  typed
    .replace(/[;；\p{Cc}]+/gu, ",")
    .replace(/\s+/g, " ")
    .trim();

/** A name for something new on a chart, unlike any other's. */
export const newId = (): string => Math.random().toString(36).slice(2, 10);

const NO_ARROW: Sentence = { of: clientMsg("There's no arrow in it. Write it like “Mira -> Rafe: trusts”.") };
const NO_NAME: Sentence = { of: clientMsg("There's no name on one side of the arrow.") };

const plain = (name: string): string => name.trim().toLowerCase().replace(/[’']/g, "").replace(/\s+/g, " ");

/** The kind somebody named in square brackets: by its own id, or its name in English or in their language. */
const kindNamed = (name: string, t: T): Kind | undefined => KINDS.find((kind) => [kind, KIND[kind].name, t(KIND[kind].name)].some((known) => plain(known) === plain(name)));

/** Whether these are a kind's own words, in English or the reader's language: then the arrow has none of its own. */
const itsKinds = (words: string, kind: Kind, both: boolean, t: T): boolean => {
  const own = both ? KIND[kind].both : KIND[kind].words;

  return [own, t(own)].some((known) => plain(known) === plain(words));
};

/** What a list's line says, once it's known to be one feeling. */
type Said = { from: string; to: string; both: boolean; kind: Kind; words: string };

/** More than any chart's list needs, in case somebody pastes a book. */
const LONGEST = { text: 20_000, row: 400 };

export type Listed = Pick<Chart, "title" | "people" | "ties"> & { problems: Problem[] };

export function fromList(text: string, { t, locale }: Reader): Listed {
  const people: Person[] = [];
  const problems: Problem[] = [];
  let ties: Tie[] = [];
  let title = "";

  const known = (name: string) => people.find((p) => p.name.toLowerCase() === name.toLowerCase());

  const readLine = (raw: string, line: number) => {
    const row = raw.replace(/^\s*(?:[-*•]\s+|\d+[.)]\s+)/, "").trim();

    if (!row) return;

    const say = (why: Sentence) => problems.push({ line, text: letters(row).length > 44 ? `${cutShort(row, 42)}…` : row, why });

    const personCalled = (typed: string): Person | null => {
      const whole = nameFrom(typed);
      const name = cutShort(whole, LIMIT.name);
      const before = known(name);

      if (before) return before;

      if (name !== whole) say({ of: clientMsg("A name can have {max} letters, so this one is cut to “{name}”."), with: { max: LIMIT.name, name } });

      if (people.length >= LIMIT.people) {
        say({ of: clientMsg("A chart holds {max} characters, so {name} is left out."), with: { max: LIMIT.people, name } });

        return null;
      }

      const person: Person = { id: newId(), name, hue: people.length % HUES.length, own: true, x: WIDE / 2, y: TALL / 2 };
      people.push(person);

      return person;
    };

    const forward = row.match(ARROW);
    const heading = forward ? null : row.match(/^(?:#+\s*|title\s*[:：]\s*)(\S.*)$/i);

    if (heading) {
      title = cutShort(wordsFrom(heading[1]), LIMIT.title);

      return;
    }

    const arrow = forward ?? row.match(BACKWARDS);

    if (!arrow) {
      const names = /^".*"$/.test(row)
        ? [row]
        : row
            .split(/[,、，]/)
            .map((name) => name.trim())
            .filter(Boolean);

      const sentence = /[:：]|\s[-–—]\s/.test(row) || (names.length === 1 && /\s(and|likes?|loves?|hates?|is|has|trusts?|feels?)\s/i.test(row));

      if (sentence) say(NO_ARROW);
      else for (const name of names) if (nameFrom(name)) personCalled(name);

      return;
    }

    const said = saidIn(row, arrow, { t, locale }, say);

    if (!said) return;

    const [a, b] = [personCalled(said.from), personCalled(said.to)];

    if (!a || !b) return;

    if (a === b) {
      say({ of: clientMsg("{name} points at themselves. An arrow needs two characters."), with: { name: a.name } });

      return;
    }

    // The same pair twice: the later line is the one they meant.
    const replaced = (tie: Tie) => (tie.a === a.id && tie.b === b.id) || (tie.a === b.id && tie.b === a.id && (said.both || tie.both));

    if (ties.some(replaced)) say({ of: clientMsg("{one} and {other} had an arrow there already. This one takes its place."), with: { one: a.name, other: b.name } });

    ties = ties.filter((tie) => !replaced(tie));

    if (ties.length >= LIMIT.ties) say({ of: clientMsg("A chart holds {max} feelings, so this one is left out."), with: { max: LIMIT.ties } });
    else ties.push({ id: newId(), a: a.id, b: b.id, kind: said.kind, words: said.words, both: said.both, own: true });
  };

  const rows = text
    .slice(0, LONGEST.text)
    .replace(/\r/g, "")
    .split("\n")
    .map((row) => row.slice(0, LONGEST.row));

  asList(rows.join("\n"))
    .split(/[\n;；]/)
    .forEach((raw, i) => readLine(raw, i + 1));

  return { title, people, ties, problems };
}

/** One feeling as its line says it, or null when it can't be read (and `say` has said why). */
function saidIn(row: string, arrow: RegExpMatchArray, { t, locale }: Reader, say: (why: Sentence) => void): Said | null {
  // "Mira -loves-> Rafe" says it on the arrow itself.
  const onIt = row.slice(0, arrow.index).match(/^(.*\S)\s+[-=–—]+\s*(\S.*)$/);
  const before = onIt ? onIt[1] : row.slice(0, arrow.index);
  const after = row.slice(arrow.index! + arrow[0].length);
  const colon = after.search(/[:：]/);
  const to = colon < 0 ? after : after.slice(0, colon);

  if (!nameFrom(before) || !nameFrom(to)) {
    say(NO_NAME);

    return null;
  }

  if (ARROW.test(to)) {
    say({ of: clientMsg("There are two arrows in it. Give each feeling its own line.") });

    return null;
  }

  const both = ARROW.test(arrow[0]) && BOTH_WAYS.test(arrow[1]);
  const backwards = !ARROW.test(arrow[0]);
  const typed = wordsFrom(colon < 0 ? (onIt?.[2] ?? "") : after.slice(colon + 1));
  const tag = typed.match(/^\[([^\]]+)\]\s*/);
  const named = tag ? kindNamed(tag[1], t) : undefined;

  if (tag && !named) say({ of: clientMsg("“{name}” isn't a kind of feeling here, so the words decide."), with: { name: tag[1] } });

  const whole = tag ? typed.slice(tag[0].length) : typed;
  const words = cutShort(whole, LIMIT.words);

  if (words !== whole) say({ of: clientMsg("An arrow has room for {max} letters, so it says “{words}”."), with: { max: LIMIT.words, words } });

  const theirs = KINDS.find((one) => words && itsKinds(words, one, both, t));
  const kind = named ?? theirs ?? (words ? soundsLike(words, locale) : "own");
  const [from, towards] = backwards ? [to, before] : [before, to];

  return { from, to: towards, both, kind, words: words && itsKinds(words, kind, both, t) ? "" : words };
}

/** One feeling as a line. Its kind is named only when the words wouldn't give it away to this reader. */
function lineOf(chart: Pick<Chart, "people">, tie: Tie, { t, locale }: Reader): string {
  const name = (id: string) => nameFrom(chart.people.find((p) => p.id === id)!.name);
  const words = tie.words || (tie.kind === "own" ? "" : wordsOf(tie, t));
  const read = words && !tie.words ? tie.kind : soundsLike(words, locale);
  const tag = read === tie.kind ? "" : `[${t(KIND[tie.kind].name).toLowerCase()}]`;
  const said = [tag, words].filter(Boolean).join(" ");

  return `${name(tie.a)} ${tie.both ? "<->" : "->"} ${name(tie.b)}${said ? `: ${said}` : ""}`;
}

/**
 * The people a list has to name on lines of their own: nobody, when the arrows alone would bring everybody in, in the
 * order they're in.
 */
export function namesAlone(chart: Pick<Chart, "people" | "ties">): string[] {
  const met = [...new Set(chart.ties.flatMap((t) => [t.a, t.b]))];
  const inOrder = met.length === chart.people.length && chart.people.every((p, i) => met[i] === p.id);

  return inOrder ? [] : chart.people.map((p) => (/[,、，]/.test(p.name) ? `"${nameFrom(p.name)}"` : nameFrom(p.name)));
}

/** The chart as the list it could be read back from, in the reader's language. */
export const toList = (chart: Pick<Chart, "title" | "people" | "ties">, reader: Reader): string =>
  [...(chart.title ? [`# ${chart.title}`] : []), ...namesAlone(chart), ...chart.ties.map((tie) => lineOf(chart, tie, reader))].join("\n");

/** What can be done to a chart. Each gives a new one back: nothing here changes the chart it's handed. */
import { freeName } from "./casts";
import { KIND, type Kind } from "./kinds";
import { newId } from "./list";
import { answerTo, feelingOf, type Chart, type Person, type Point, type Tie } from "./model";

const withPerson = (chart: Chart, id: string, change: Partial<Person>): Chart => ({ ...chart, people: chart.people.map((p) => (p.id === id ? { ...p, ...change } : p)) });

const withTie = (chart: Chart, id: string, change: Partial<Tie>): Chart => ({ ...chart, ties: chart.ties.map((t) => (t.id === id ? { ...t, ...change } : t)) });

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/**
 * A name somebody typed. Two characters can't share one: a list and a link tell them apart by it. The example's
 * stand-in gives way to it; somebody's own twin doesn't, so this one gets a number.
 */
export function named(chart: Chart, id: string, name: string, standIns: string): Chart {
  const others = chart.people.filter((p) => p.id !== id);
  const twin = others.find((p) => same(p.name, name));

  if (!twin) return withPerson(chart, id, { name, own: true });

  const taken = others.map((p) => p.name);

  if (!twin.own) return withPerson(withPerson(chart, twin.id, { name: freeName(standIns, [...taken, name]) }), id, { name, own: true });

  let number = 2;

  while (taken.some((other) => same(other, `${name} ${number}`))) number++;

  return withPerson(chart, id, { name: `${name} ${number}`, own: true });
}

export const joinedBy = (chart: Chart, person: Person): Chart => ({ ...chart, people: [...chart.people, person] });

/** Without somebody, and without everything they feel or that's felt about them. */
export const without = (chart: Chart, id: string): Chart => ({
  ...chart,
  people: chart.people.filter((p) => p.id !== id),
  ties: chart.ties.filter((t) => t.a !== id && t.b !== id),
});

/** Somebody put somewhere by hand: from then on only "Tidy up" moves everybody. */
export const moved = (chart: Chart, id: string, { x, y }: Point): Chart => ({ ...withPerson(chart, id, { x, y }), hand: true });

/** Friends, family, rivals and exes are usually both: choosing one says it for the two of them, until told otherwise. */
const usuallyBoth = (chart: Chart, a: string, b: string, kind: Kind): boolean => KIND[kind].mutual === true && !answerTo(chart, a, b);

function newFeeling(chart: Chart, a: string, b: string, kind: Kind, words: string): Chart {
  const both = usuallyBoth(chart, a, b, kind);

  return { ...chart, ties: [...chart.ties, { id: newId(), a, b, kind, words, both, auto: both, own: true }] };
}

/** What `a` feels about `b` is this kind now. The example's words go with the example's feeling; somebody's own stay. */
export function withKind(chart: Chart, a: string, b: string, kind: Kind): Chart {
  const tie = feelingOf(chart, a, b);

  if (!tie) return newFeeling(chart, a, b, kind, "");

  const goesBoth = !tie.both && usuallyBoth(chart, a, b, kind);
  const both = goesBoth || (tie.both && !(tie.auto && !KIND[kind].mutual));

  return withTie(chart, tie.id, {
    // An arrow that goes one way again is the one of whoever was asked about.
    a: both ? tie.a : a,
    b: both ? tie.b : b,
    kind,
    both,
    auto: goesBoth || (tie.auto && both),
    words: tie.own ? tie.words : "",
    own: true,
  });
}

/** What the arrow says. On two people with nothing between them yet, it's a feeling in somebody's own words. */
export function withWords(chart: Chart, a: string, b: string, words: string): Chart {
  const tie = feelingOf(chart, a, b);

  return tie ? withTie(chart, tie.id, { words, own: true }) : newFeeling(chart, a, b, "own", words);
}

/** The same both ways, or each their own again: then the second starts out like the first. */
export function bothWays(chart: Chart, a: string, b: string): Chart {
  const tie = feelingOf(chart, a, b);

  if (!tie) return chart;

  if (tie.both) {
    const apart = withTie(chart, tie.id, { both: false, auto: false, own: true });

    return { ...apart, ties: [...apart.ties, { id: newId(), a: tie.b, b: tie.a, kind: tie.kind, words: tie.words, both: false, own: true }] };
  }

  const between = (t: Tie) => (t.a === a && t.b === b) || (t.a === b && t.b === a);

  return withTie({ ...chart, ties: chart.ties.filter((t) => t.id === tie.id || !between(t)) }, tie.id, { both: true, auto: false, own: true });
}

export const withoutTie = (chart: Chart, id: string): Chart => ({ ...chart, ties: chart.ties.filter((t) => t.id !== id) });

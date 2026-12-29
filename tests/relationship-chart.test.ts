import { existsSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { llmsText } from "@/lib/agents";
import { LOCALES } from "@/lib/i18n/locales";
import { english } from "@/lib/i18n/translate";
import { CASTS, castWith, freeHue, freeName, STAND_INS } from "@/lib/relationship-chart/casts";
import { ChartDesk, type Fresh } from "@/lib/relationship-chart/desk";
import { bothWays, joinedBy, moved, named, withKind, without, withWords } from "@/lib/relationship-chart/edits";
import { examplePicture, linkSample } from "@/lib/relationship-chart/example";
import { KIND, KINDS } from "@/lib/relationship-chart/kinds";
import { fromLink, toLink } from "@/lib/relationship-chart/link";
import { fromList, toList } from "@/lib/relationship-chart/list";
import { dice, feelingOf, LIMIT, NOWHERE, TALL, WIDE, type Chart, type Person, type Tie } from "@/lib/relationship-chart/model";
import { arranged, clearSpot, emptySpot, kept, tidied, type Arranged } from "@/lib/relationship-chart/places";
import { faultsIn, sceneOf } from "@/lib/relationship-chart/scene";
import { measured } from "@/lib/relationship-chart/sizes";
import { soundsLike } from "@/lib/relationship-chart/sounds";
import { cutShort, initialOf, letters, linesOf } from "@/lib/relationship-chart/text";
import { charted, handIn, IN_ENGLISH, readerIn, told } from "./chart-hand";

const hand = handIn(IN_ENGLISH);

const faults = (chart: Chart, laid: Arranged) => faultsIn(sceneOf({ ...chart, people: laid.people }, laid.M, laid.ways));

const NAMES = ["Mira", "Rafe", "Isolde Vale", "Dex", "Lady Maren Vale", "Bo", "Caspian", "Odette", "Juniper", "Wick", "Duke Thorne", "Sera"];
const WORDS = ["", "trusts with everything", "owes money", "can't forget", "", "secretly married", "lets them win", "wants a second chance"];

/** `people` characters with `ties` feelings between them at random, the same every time. */
function crowd(people: number, ties: number, names = NAMES): Chart {
  const chance = dice(`${people} and ${ties}`);
  const pick = (count: number) => Math.floor(chance() * count);
  const out: Tie[] = [];

  while (out.length < ties) {
    const [a, b] = [`p${pick(people)}`, `p${pick(people)}`];

    if (a === b || feelingOf({ ties: out }, a, b)) continue;

    out.push({ id: `t${out.length}`, a, b, kind: KINDS[pick(KINDS.length)], words: WORDS[pick(WORDS.length)], both: !feelingOf({ ties: out }, b, a) && chance() < 0.25, own: true });
  }

  return { title: "The Lantern Court", people: Array.from({ length: people }, (_, i): Person => ({ id: `p${i}`, name: names[i % names.length], hue: i, own: true, ...NOWHERE })), ties: out, hand: false };
}

/** A cast of eight with fourteen feelings, laid out once for whichever tests need a full chart. */
let eight: { chart: Chart; laid: Arranged } | undefined;

function fullChart() {
  const chart = crowd(8, 14);

  eight ??= { chart, laid: tidied(chart, hand) };

  return { ...eight, chart: { ...chart, people: eight.laid.people } };
}

// The search stops when its time is up: with a clock that stands still, it finds the same places on a slow machine.
beforeEach(() => void vi.useFakeTimers({ now: 1_000, toFake: ["Date"] }));

afterEach(() => void vi.useRealTimers());

describe("a chart laid out", () => {
  it.each(CASTS.map((cast) => [cast.id, cast] as const))("opens the %s cast with nothing on anything else", (_, cast) => {
    const chart = { ...charted(cast.list), title: cast.name };
    const { hard, under, crossed } = faults(chart, tidied(chart, hand));

    expect({ hard, under, crossed }).toEqual({ hard: [], under: 0, crossed: 0 });
  });

  it.each([
    ["one character", crowd(1, 0)],
    ["three, each feeling something about each", crowd(3, 4)],
    ["twelve and nobody feeling anything", crowd(12, 0)],
    ["names as long as they may be", crowd(8, 12, Array.from({ length: 8 }, (_, i) => `${"Maximiliana Featherstonehaugh-Cholmondeley".slice(0, 38)} ${i}`))],
    ["names of one letter", crowd(6, 9, ["A", "B", "C", "D", "E", "F"])],
    ["Japanese names", crowd(5, 8, ["アオイ", "レン", "月城ハル", "ミオ", "九条院桜子"])],
    ["emoji for names", crowd(4, 5, ["🦊", "👨‍👩‍👧", "🌙✨", "🐉 Ash"])],
  ])("finds places for %s", (_, chart) => {
    const laid = tidied(chart, hand, { quick: chart.people.length > 6 });

    expect(faults(chart, laid).hard).toEqual([]);

    for (const p of laid.people) {
      expect(p.x, p.name).toBeGreaterThan(laid.M.r);
      expect(p.x, p.name).toBeLessThan(WIDE - laid.M.r);
      expect(p.y, p.name).toBeGreaterThan(laid.M.r);
      expect(p.y, p.name).toBeLessThan(TALL - laid.M.r);
    }
  });

  it("keeps every arrow of a cast of eight apart", () => {
    const { chart, laid } = fullChart();

    expect(faults(chart, laid)).toMatchObject({ hard: [], through: 0 });
  });

  it("holds as many feelings as it says it does, with no words on other words", () => {
    const chart = crowd(12, LIMIT.ties);

    expect(faults(chart, tidied(chart, hand, { quick: true })).hard).toEqual([]);
  });

  it("is the same every time, and leaves the chart it was given alone", () => {
    const chart = charted(CASTS[0].list);
    const before = JSON.stringify(chart);

    expect(tidied(chart, hand)).toEqual(tidied(chart, hand));
    expect(JSON.stringify(chart)).toBe(before);
  });

  it("keeps everybody where they are for one change, and most arrows as they were", () => {
    const { chart, laid } = fullChart();
    const { ways } = laid;
    const edited = { ...chart, ties: chart.ties.map((t, i) => (i ? t : { ...t, words: "keeps every single letter" })) };
    const next = arranged(edited, hand, ways);

    expect(next.people.map(({ x, y }) => [x, y])).toEqual(chart.people.map(({ x, y }) => [x, y]));
    expect(chart.ties.filter((t) => next.ways[t.id].bow === ways[t.id].bow).length).toBeGreaterThan(8);
    expect(faults(edited, next).hard).toEqual([]);
  });

  it.each(CASTS.map((cast) => [cast.id, cast] as const))("hardly moves the %s cast when somebody comes or goes", (_, cast) => {
    const chart = charted(cast.list);
    const { people } = tidied(chart, hand);
    const [first, ...others] = people;

    const walked = (next: Pick<Chart, "people" | "ties">) => {
      const now = tidied({ ...chart, ...next }, hand, { quick: true, effort: 0.6, budget: 300 });
      const steps = now.people.flatMap((p) => people.filter((q) => q.id === p.id).map((q) => Math.hypot(p.x - q.x, p.y - q.y)));

      expect(faults({ ...chart, ...next }, now).hard).toEqual([]);

      return steps.reduce((a, b) => a + b, 0) / steps.length;
    };

    // The picture is 1600 across. As if nobody had a place, it was 700 to 1,400 for most of these.
    expect(walked({ people: [...people, { id: "new", name: "Wren", hue: 5, own: false, ...NOWHERE }], ties: chart.ties })).toBeLessThan(350);

    // Two left of three are another picture: they may cross it.
    expect(walked({ people: others, ties: chart.ties.filter((t) => t.a !== first.id && t.b !== first.id) })).toBeLessThan(others.length > 2 ? 350 : 800);
  });

  it("opens a chart as it was left while that still holds, and not once its words have grown into something", () => {
    const { chart, laid } = fullChart();

    expect(kept(chart, hand, laid.ways)?.ways).toBe(laid.ways);
    expect(kept(chart, { ...hand, width: (text, font) => hand.width(text, font) * 2.2 }, laid.ways)).toBeNull();
    expect(kept(chart, hand, {})).toBeNull();
  });

  it("puts a face let go on somebody beside them, and a new one where there's room", () => {
    const chart = crowd(6, 6);
    const { people, M } = tidied(chart, hand);
    const laid = { ...chart, people };
    const spot = clearSpot(laid, M, "p0", people[1].x + 5, people[1].y + 5);

    expect(Math.hypot(spot.x - people[1].x, spot.y - people[1].y)).toBeGreaterThan(M.r * 2);

    const more = joinedBy(laid, { id: "new", name: "Wren", hue: 7, own: false, x: 800, y: 1000 });
    const sizes = measured(more, hand);
    const room = emptySpot(more, sizes, "new");

    for (const p of people) expect(Math.hypot(room.x - p.x, room.y - p.y), p.name).toBeGreaterThan(sizes.r * 2);
  });
});

describe("a list", () => {
  it.each([
    ["Mira -> Rafe: has a crush on", ["Mira -> Rafe [crush]"]],
    ["Mira→Rafe：can’t stand", ["Mira -> Rafe [hate]"]],
    ["- Mira => Rafe: thinks they're friends", ["Mira -> Rafe [friends] thinks they're friends"]],
    ["1. Mira <-> Dex: rivals", ["Mira <-> Dex [rivals]"]],
    ["Mira ⇄ Dex: siblings", ["Mira <-> Dex [family] siblings"]],
    ["Rafe <- Dex: trusts", ["Dex -> Rafe [trust]"]],
    ["Mira -loves-> Rafe", ["Mira -> Rafe [love]"]],
    ["Mira -> Rafe: [love] would burn the city down", ["Mira -> Rafe [love] would burn the city down"]],
    ["Mira -> Rafe: used to love", ["Mira -> Rafe [ex] used to love"]],
    ["Mira -> Rafe", ["Mira -> Rafe [own]"]],
    ["Jean-Luc -> Mary-Jane: loves", ["Jean-Luc -> Mary-Jane [love]"]],
    ["ミラ → レイフ：片思い", ["ミラ -> レイフ [crush] 片思い"]],
    ["미라 -> 레이: 짝사랑", ["미라 -> 레이 [crush] 짝사랑"]],
  ])("reads “%s”", (list, ties) => {
    const got = fromList(list, IN_ENGLISH);

    expect(told(got)).toEqual(ties);
    expect(got.problems).toEqual([]);
  });

  it("takes a title, and names with no feelings yet", () => {
    const got = fromList('# The Lantern Court\nMira, Rafe\n"Smith, John"\nJo', IN_ENGLISH);

    expect(got.title).toBe("The Lantern Court");
    expect(got.people.map((p) => p.name)).toEqual(["Mira", "Rafe", "Smith, John", "Jo"]);
    expect(got.ties).toEqual([]);
  });

  it("says, line by line, what it couldn't read and what it left out", () => {
    const got = fromList(["Mira - Rafe", "Mira likes Rafe", "-> Rafe: loves", "Mira -> Mira: loves", "A -> B -> C: loves", "Mira -> Rafe: [blurgh] winks at", "Mira -> Rafe: loves"].join("\n"), IN_ENGLISH);

    expect(got.problems.map(({ line, why }) => `${line}: ${english(why.of, why.with)}`)).toEqual([
      "1: There's no arrow in it. Write it like “Mira -> Rafe: trusts”.",
      "2: There's no arrow in it. Write it like “Mira -> Rafe: trusts”.",
      "3: There's no name on one side of the arrow.",
      "4: Mira points at themselves. An arrow needs two characters.",
      "5: There are two arrows in it. Give each feeling its own line.",
      "6: “blurgh” isn't a kind of feeling here, so the words decide.",
      "7: Mira and Rafe had an arrow there already. This one takes its place.",
    ]);

    expect(told(got)).toEqual(["Mira -> Rafe [love]"]);
  });

  it("holds twelve characters and cuts what's too long, saying so", () => {
    const crowded = fromList(Array.from({ length: 13 }, (_, i) => `Nr ${i}`).join("\n"), IN_ENGLISH);

    expect(crowded.people).toHaveLength(LIMIT.people);
    expect(crowded.problems).toHaveLength(1);

    const wordy = fromList("Mira -> Rafe: these are words that go on for much longer than there is room for", IN_ENGLISH);

    expect(wordy.ties[0].words).toBe("these are words that go on");
    expect(wordy.problems).toHaveLength(1);
  });

  it("reads the graph an assistant writes, and not the talk around it", () => {
    const answer = ["Here's your chart:", "```mermaid", "graph TD", '  M["Mira"] -->|has a crush on| R(Rafe Vale)', "  R -- best friend --> M", "  M -.->|secretly hates| D((Dex))", "  D <--> R", "  D --- Lady_Maren", "  style M fill:#f9f", "```", "Shall I add more: a rival?"].join("\n");
    const got = fromList(answer, IN_ENGLISH);

    expect(told(got)).toEqual(["Mira -> Rafe Vale [crush]", "Rafe Vale -> Mira [friends] best friend", "Mira -> Dex [hate] secretly hates", "Dex <-> Rafe Vale [own]", "Dex <-> Lady Maren [own]"]);
    expect(got.problems).toEqual([]);
  });

  it.each(LOCALES)("comes back the same when it's written out and read again, in %s", (locale) => {
    const reader = readerIn(locale);

    for (const cast of CASTS) {
      const chart = charted(reader.t(cast.list), reader);
      const written = toList({ ...chart, title: reader.t(cast.name) }, reader);
      const back = fromList(written, reader);

      expect(back.problems, written).toEqual([]);
      expect(told(back), written).toEqual(told(chart));
      expect(back.title).toBe(reader.t(cast.name));
    }

    const plain = crowd(5, 9);
    const back = fromList(toList(plain, reader), reader);

    expect(back.problems).toEqual([]);
    expect(told(back)).toEqual(told(plain));
  });

  it("takes a whole book without stopping to think", () => {
    vi.useRealTimers();
    const began = Date.now();

    fromList(`graph TD\n${"A --> B ".repeat(4_000)}\n${" ".repeat(50_000)}x\n${"a - ".repeat(20_000)}`, IN_ENGLISH);
    expect(Date.now() - began).toBeLessThan(1_000);
  });
});

describe("a link", () => {
  const chart = { ...charted(CASTS[1].list), title: "Enemies, to (lovers)_2!" };
  const laid = tidied(chart, hand);
  const whole = { ...chart, people: laid.people };

  it("opens on the same picture: names, words, title, places and every arrow's way", () => {
    const link = toLink(whole, laid.ways);
    const back = fromLink(link, IN_ENGLISH);

    expect(back?.problems).toEqual([]);
    expect(told(back!.chart)).toEqual(told(whole));
    expect(back?.chart.title).toBe(whole.title);
    expect(back?.chart.hand).toBe(true);
    expect(toLink(back!.chart, back!.ways!)).toBe(link);

    for (const [i, p] of back!.chart.people.entries()) expect(Math.hypot(p.x - whole.people[i].x, p.y - whole.people[i].y), p.name).toBeLessThan(3);
  });

  it("has nothing in it a chat app would end it at", () => {
    const tricky = { ...charted("Mira -> Rafe: loves (a lot)! *sigh* \"no\" <3"), title: "It's ~fine~, really_" };

    expect(toLink(tricky, tidied(tricky, hand).ways)).toMatch(/^#[\w%.:;,&=-]+\w$/);
  });

  it("can be written by hand", () => {
    const back = fromLink("#Mira->Rafe:_loves;Mira<->Dex:_rivals&t=My_cast", IN_ENGLISH);

    expect(told(back!.chart)).toEqual(["Mira -> Rafe [love]", "Mira <-> Dex [rivals]"]);
    expect(back?.chart).toMatchObject({ title: "My cast", hand: false });
    expect(back?.ways).toBeNull();
    expect(told(fromLink("#Mira -> Rafe: keeps it under_wraps", IN_ENGLISH)!.chart)).toEqual(["Mira -> Rafe [own] keeps it under_wraps"]);
  });

  it.each(LOCALES)("can be written the way the page shows it, in %s", (locale) => {
    const reader = readerIn(locale);
    const read = fromLink(linkSample(reader.t), reader);

    expect(read?.problems).toEqual([]);
    expect(read?.chart.title).toBe(reader.t("My characters"));
    expect(read?.chart.ties.map(({ kind, both }) => [kind, both])).toEqual([["crush", false], ["rivals", true]]);
    expect(read?.chart.people).toHaveLength(3);
  });

  it("is written right where assistants read how to make one (/llms.txt)", () => {
    const [, link] = llmsText("https://botchelor.com").match(/botchelor\.com\/tools\/relationship-chart(#[^`]+)`/) ?? [];
    const read = fromLink(link, IN_ENGLISH);

    expect(told(read!.chart)).toEqual(["Mira -> Rafe [crush]", "Rafe -> Mira [trust] only trusts", "Mira <-> Dex [rivals]"]);
    expect(read).toMatchObject({ problems: [], chart: { title: "My cast" } });
  });

  it("reads a kind's own words in the language of whoever opens it", () => {
    const plain = { ...charted("Mira -> Rafe: loves"), title: "" };
    const back = fromLink(toLink(plain, tidied(plain, hand).ways), readerIn("es"));

    expect(back?.chart.ties[0]).toMatchObject({ kind: "love", words: "" });
  });

  it("is nothing when there's nobody in it, and forgets numbers that make no sense", () => {
    for (const nothing of ["", "#", "#top", "#&at=5.5", "#%E0%A4%A", `#${"x".repeat(30_000)}`]) {
      const got = fromLink(nothing, IN_ENGLISH);

      if (got) expect(got.chart.people.length, nothing).toBe(1);
    }

    const odd = fromLink("#Mira->Rafe:loves&at=99999.1,2.3&w=1.2&c=99,-1", IN_ENGLISH);

    expect(odd?.ways).toBeNull();
    expect(odd?.chart.hand).toBe(false);
    expect(odd?.chart.people.map((p) => p.hue)).toEqual([0, 1]);
  });
});

describe("the finished chart to look at", () => {
  it.each(LOCALES)("is there in %s", (locale) => {
    expect(existsSync(new URL(`../public${examplePicture(locale)}`, import.meta.url))).toBe(true);
  });
});

describe("the casts to start from", () => {
  it.each(LOCALES)("are whole in %s: every line read, every kind named, nobody twice", (locale) => {
    const reader = readerIn(locale);

    for (const cast of CASTS) {
      const got = fromList(reader.t(cast.list), reader);
      const inEnglish = fromList(cast.list, IN_ENGLISH);

      expect(got.problems, `${locale} ${cast.id}`).toEqual([]);
      expect(got.ties.map((t) => [t.kind, t.both]), `${locale} ${cast.id}`).toEqual(inEnglish.ties.map((t) => [t.kind, t.both]));
      expect(got.people.length, `${locale} ${cast.id}`).toBe(inEnglish.people.length);

      for (const t of got.ties) expect(letters(t.words).length, t.words).toBeLessThanOrEqual(LIMIT.words);
    }

    const spares = reader.t(STAND_INS).split(/[,、]\s*/);

    expect(new Set(spares).size).toBe(spares.length);
    expect(spares.length).toBeGreaterThanOrEqual(LIMIT.people);
  });

  it.each(LOCALES.filter((locale) => locale !== "en"))("open with nothing on anything else in %s", (locale) => {
    const reader = readerIn(locale);

    for (const cast of CASTS) {
      const chart = { ...charted(reader.t(cast.list), reader), title: reader.t(cast.name) };

      expect(faults(chart, tidied(chart, handIn(reader), { quick: true, effort: 0.6 })).hard, cast.id).toEqual([]);
    }
  });

  it("keep somebody's own characters, colours and all, and give way to them", () => {
    const cast = fromList(CASTS[0].list, IN_ENGLISH);
    const own: Person[] = [{ id: "me", name: "dex", hue: 1, own: true, x: 3, y: 4 }];
    const { people, ties } = castWith(cast, own, STAND_INS);

    expect(people.map((p) => p.name)).toEqual(["dex", "Mira", "Wren"]);
    expect(new Set(people.map((p) => p.hue)).size).toBe(3);
    expect(told({ people, ties })[0]).toBe("dex -> Mira [love] hopelessly in love");
    expect(ties.every((t) => !t.own)).toBe(true);

    const five = ["A", "B", "C", "D", "E"].map((name, i): Person => ({ id: name, name, hue: i, own: true, x: 0, y: 0 }));

    expect(castWith(cast, five, STAND_INS).people.map((p) => p.name)).toEqual(["A", "B", "C", "D", "E"]);
  });

  it("have a name and a colour for whoever is added", () => {
    expect(freeName("Wren, Sable", ["wren"])).toBe("Sable");
    expect(freeName("ミオ、ソラ", ["ミオ", "ソラ"])).toBe("ミオ 2");
    expect(freeHue([0, 1, 3])).toBe(2);
  });
});

describe("a change to a chart", () => {
  const chart = charted("Mira -> Rafe: loves\nRafe -> Mira: trusts\nMira -> Dex: a friend");
  const id = (name: string) => chart.people.find((p) => p.name === name)!.id;
  const [mira, rafe, dex] = ["Mira", "Rafe", "Dex"].map(id);

  it("never touches the chart it's made to", () => {
    const before = JSON.stringify(chart);

    withKind(chart, mira, rafe, "hate");
    withWords(chart, mira, dex, "since school");
    bothWays(chart, mira, rafe);
    without(chart, mira);
    named(chart, mira, "Ash", STAND_INS);
    moved(chart, mira, { x: 1, y: 2 });
    expect(JSON.stringify(chart)).toBe(before);
  });

  it("gives a friend back, but not somebody who already has a feeling of their own", () => {
    expect(told(withKind(chart, dex, rafe, "friends"))).toContain("Dex <-> Rafe [friends]");
    expect(told(withKind(chart, mira, rafe, "friends"))).toEqual(["Mira -> Rafe [friends]", "Rafe -> Mira [trust]", "Mira -> Dex [friends]"]);
  });

  it("turns a line that was both only by habit into one arrow, from whoever was asked about", () => {
    const friends = withKind(chart, dex, rafe, "friends");

    expect(told(withKind(friends, rafe, dex, "crush"))).toContain("Rafe -> Dex [crush]");
    // Somebody who said it's the same both ways keeps it that way.
    expect(told(withKind(bothWays(bothWays(friends, dex, rafe), dex, rafe), rafe, dex, "love"))).toContain("Dex <-> Rafe [love]");
  });

  it("keeps somebody's own words when the kind changes, and lets the example's go", () => {
    const wordy = withWords(chart, mira, rafe, "would burn the city down");

    expect(told(withKind(wordy, mira, rafe, "hate"))).toContain("Mira -> Rafe [hate] would burn the city down");

    const example = { ...chart, ties: chart.ties.map((t) => ({ ...t, words: "hopelessly in love", own: false })) };

    expect(told(withKind(example, mira, rafe, "hate"))).toContain("Mira -> Rafe [hate]");
  });

  it("starts a feeling from words alone", () => {
    expect(told(withWords(chart, dex, mira, "owes money"))).toContain("Dex -> Mira [own] owes money");
  });

  it("makes one line of two arrows, and two of one", () => {
    const both = bothWays(chart, mira, rafe);

    expect(told(both)).toEqual(["Mira <-> Rafe [love]", "Mira -> Dex [friends]"]);
    expect(told(bothWays(both, mira, rafe))).toEqual(["Mira -> Rafe [love]", "Mira -> Dex [friends]", "Rafe -> Mira [love]"]);
  });

  it("never leaves two characters with one name", () => {
    expect(named(chart, mira, "rafe", STAND_INS).people.map((p) => p.name)).toEqual(["rafe 2", "Rafe", "Dex"]);

    const standIn = { ...chart, people: chart.people.map((p) => ({ ...p, own: p.name !== "Rafe" })) };

    expect(named(standIn, mira, "Rafe", STAND_INS).people.map((p) => p.name)).toEqual(["Rafe", "Wren", "Dex"]);
  });
});

describe("the desk", () => {
  const start = (): Fresh => ({ chart: { ...charted(CASTS[0].list), title: "Love triangle" }, cast: "triangle", titled: false, pictures: {} });
  const breathe = () => Promise.resolve();
  const title = (chart: Chart, to: string) => ({ chart: { ...chart, title: to } });

  it("takes back a word typed in one go as one step, and tells whoever listens", () => {
    const desk = new ChartDesk(hand, start(), breathe);
    const heard = vi.fn();

    desk.subscribe(heard);

    for (const word of ["T", "Th", "The"]) desk.change(({ chart }) => title(chart, word), { tag: "title" });

    desk.change(({ chart }) => title(chart, "Something else"));
    expect(heard).toHaveBeenCalledTimes(4);
    expect(desk.undo()).toBe(true);
    expect(desk.get().chart.title).toBe("The");
    desk.undo();
    expect(desk.get()).toMatchObject({ canUndo: false, chart: { title: "Love triangle" } });
    expect(desk.undo()).toBe(false);
  });

  it("lets an arrow's words grow where they are, and finds them a place once the typing stops", () => {
    vi.useRealTimers();
    vi.useFakeTimers({ now: 1_000 });
    const desk = new ChartDesk(hand, start(), breathe);
    const { ways, chart } = desk.get();
    const [first] = chart.ties;

    desk.change((sheet) => ({ chart: withWords(sheet.chart, first.a, first.b, "keeps every letter") }), { tag: "words", light: true });
    expect(desk.get().ways).toBe(ways);
    expect(desk.get().M.words[first.id][0].lines).toEqual(["keeps every letter"]);
    vi.runAllTimers();
    expect(faultsIn(sceneOf(desk.get().chart, desk.get().M, desk.get().ways)).hard).toEqual([]);
  });

  it("drops a chart still being worked out when something else is asked for", async () => {
    const desk = new ChartDesk(hand, start(), breathe);
    const slow = desk.renew({ ...start(), chart: { ...crowd(7, 9), title: "Slow" }, cast: null });

    desk.change(({ chart }) => title(chart, "Mine"));
    expect(await slow).toBe(false);
    expect(desk.get()).toMatchObject({ busy: false, chart: { title: "Mine" } });

    expect(await desk.renew({ ...start(), chart: { ...crowd(5, 6), title: "Quick" }, cast: null })).toBe(true);
    expect(desk.get().chart.title).toBe("Quick");
    desk.undo();
    expect(desk.get().chart.title).toBe("Mine");
  });

  it("shows a chart from a link with no step back to the one before", () => {
    const desk = new ChartDesk(hand, start(), breathe);

    desk.change(({ chart }) => title(chart, "Mine"));
    desk.show({ ...start(), chart: { ...crowd(3, 3), title: "Theirs" } }, true);
    expect(desk.get()).toMatchObject({ canUndo: false, chart: { title: "Theirs" }, move: { arriving: true } });
  });
});

describe("words", () => {
  it("says which kind of feeling they sound like, the stronger reading last", () => {
    const heard = ["can't stand", "an ex", "used to love", "jealous of", "has a crush on", "hopelessly in love", "twins", "best friends", "relies on", "lies to", "borrows socks from"].map((words) => soundsLike(words, "en"));

    expect(heard).toEqual(["hate", "ex", "ex", "rivals", "crush", "love", "family", "friends", "trust", "secret", "own"]);
  });

  it.each(LOCALES)("know each kind's own words again in %s", (locale) => {
    const { t } = readerIn(locale);

    for (const kind of KINDS) {
      if (kind === "own") continue;

      for (const words of [KIND[kind].words, KIND[kind].both]) expect(told(charted(`Mira -> Rafe: ${t(words)}`, readerIn(locale))), `${locale} ${words}`).toEqual([expect.stringContaining(`[${kind}]`)]);
    }
  });

  it("break where a phrase starts in Japanese, not in the middle of a word", () => {
    const even = (text: string) => letters(text).length;
    const inTwo = ["地図を任せている", "手紙を隠している", "兄妹みたいにけんか", "こっそりおやつをあげる", "一度だけ母さんと呼んだ", "全部知っている", "マレン・ヴェイル夫人", "うちの子相関図"].map((text) => linesOf(text, "", 2, even)?.lines);

    expect(inTwo).toEqual([
      ["地図を", "任せている"],
      ["手紙を", "隠している"],
      ["兄妹みたいに", "けんか"],
      ["こっそり", "おやつをあげる"],
      ["一度だけ", "母さんと呼んだ"],
      ["全部", "知っている"],
      ["マレン・", "ヴェイル夫人"],
      ["うちの子", "相関図"],
    ]);
  });

  it("are cut between letters as people see them, at a word's end where that costs little", () => {
    expect(cutShort("one two three", 9)).toBe("one two");
    expect(cutShort("one two three", 7)).toBe("one two");
    expect(cutShort("Maximiliana", 5)).toBe("Maxim");
    expect(cutShort("👨‍👩‍👧👨‍👩‍👧👨‍👩‍👧", 2)).toBe("👨‍👩‍👧👨‍👩‍👧");
    expect(initialOf("“élodie”")).toBe("É");
    expect(initialOf("🦊")).toBe("🦊");
  });
});

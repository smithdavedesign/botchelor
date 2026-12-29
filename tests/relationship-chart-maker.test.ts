/** The relationship chart's page without a page: everything a press, a letter or a link does, and what the browser keeps. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COACH, seatsFor } from "@/app/tools/relationship-chart/coach";
import { firstCut, heldTo } from "@/app/tools/relationship-chart/crop";
import { focusOf, Maker, personOf, TITLE, type Env } from "@/app/tools/relationship-chart/maker";
import { strongestPair } from "@/app/tools/relationship-chart/NextCard";
import { scrollFor } from "@/app/tools/relationship-chart/reveal";
import { fileNameFor } from "@/app/tools/relationship-chart/save";
import { Shelf } from "@/app/tools/relationship-chart/shelf";
import { LOCALES } from "@/lib/i18n/locales";
import { CASTS } from "@/lib/relationship-chart/casts";
import { shared, type Box } from "@/lib/relationship-chart/geometry";
import { feelingOf, LIMIT, WIDE } from "@/lib/relationship-chart/model";
import { sceneOf } from "@/lib/relationship-chart/scene";
import { linesOf } from "@/lib/relationship-chart/text";
import { charted, handIn, IN_ENGLISH, readerIn, told } from "./chart-hand";

const hand = handIn(IN_ENGLISH);
const PICTURE = "data:image/jpeg;base64,AAAA";

/** What a browser keeps for a page, with room for `room` letters. */
class Drawer {
  readonly things = new Map<string, string>();
  readonly written: string[] = [];

  constructor(private readonly room = Infinity) {}

  getItem = (key: string) => this.things.get(key) ?? null;

  setItem = (key: string, value: string) => {
    if (value.length > this.room) throw new Error("full");

    this.written.push(key);
    this.things.set(key, value);
  };

  removeItem = (key: string) => void this.things.delete(key);
}

let made: Maker[] = [];

function opened({ store = new Drawer(), hash = "", ...rest }: Partial<Env> & { store?: Drawer } = {}) {
  const count = vi.fn();
  const leaveLink = vi.fn();
  const maker = new Maker({ hand, reader: IN_ENGLISH, shelf: new Shelf(store, IN_ENGLISH), hash, look: "light", breathe: async () => {}, count, leaveLink, ...rest });
  made.push(maker);
  const chart = () => maker.desk.get().chart;
  const names = () => chart().people.map((p) => p.name);
  const idOf = (name: string) => chart().people.find((p) => p.name === name)!.id;

  return { maker, store, count, leaveLink, chart, names, idOf, face: (name: string) => maker.touch({ kind: "face", id: idOf(name) }), toast: () => maker.get().toast?.text ?? null };
}

/** A name typed where it stands, and Enter. */
function type(maker: Maker, name: string) {
  maker.typeName(name);
  maker.nextName();
}

beforeEach(() => void vi.useFakeTimers({ now: 1_000, toFake: ["Date", "setTimeout", "clearTimeout"] }));

afterEach(() => {
  for (const maker of made) maker.stop();

  made = [];
  vi.useRealTimers();
});

describe("making a chart", () => {
  it("names a whole cast from one touch: Enter brings up the next of the example's, and stops when there's none", () => {
    const { maker, names, idOf, chart } = opened();
    maker.touch({ kind: "name", id: idOf("Rafe") });
    type(maker, "Juno");
    const next = maker.get().naming!.text;

    expect(["Mira", "Dex"]).toContain(next);

    // Left as it was: the example's name is theirs now too.
    type(maker, next);
    type(maker, "Solenne");

    expect(maker.get().naming).toBeNull();
    expect(names()).toEqual(expect.arrayContaining(["Juno", next, "Solenne"]));
    expect(chart().people.every((p) => p.own)).toBe(true);
  });

  it("opens the two of them when one face is touched after another, and closes on the same face again", () => {
    const { maker, face, idOf } = opened();
    face("Mira");

    expect(maker.get().open).toEqual({ type: "face", id: idOf("Mira") });

    face("Dex");

    expect(maker.get().open).toMatchObject({ type: "pair", a: idOf("Mira"), b: idOf("Dex") });
    expect(focusOf(maker.get())).toEqual({ pair: [idOf("Mira"), idOf("Dex")] });

    maker.touch(null);
    face("Mira");
    face("Mira");

    expect(maker.get().open).toBeNull();
  });

  it("changes what one feels about the other, says so, and gives each back a step at a time", () => {
    const { maker, face, chart } = opened();
    face("Mira");
    face("Rafe");
    maker.chooseKind("hate");

    expect(maker.get().said).toBe("Mira about Rafe: can't stand");

    maker.typeWords("won't share a");
    maker.typeWords("won't share a taxi");
    maker.turn(true);

    expect(told(chart())).toContain("Mira -> Rafe [hate] won't share a taxi");

    maker.undo();
    maker.undo();

    expect(told(chart())).toEqual(told(charted(CASTS[0].list)));
  });

  it("asks how a new character is felt about once they have a name", () => {
    const { maker, idOf, chart } = opened();
    maker.add(idOf("Dex"));
    type(maker, "Wren");

    expect(maker.get().open).toMatchObject({ type: "pair", a: idOf("Dex"), b: idOf("Wren") });

    maker.chooseKind("friends");

    // Friends are usually both, until somebody says otherwise.
    expect(told(chart())).toContain("Dex <-> Wren [friends]");
  });

  it("puts somebody new where there's room, and nobody else moves, once faces were placed by hand", () => {
    const { maker, chart, idOf } = opened();
    maker.putDown(idOf("Mira"), { x: 420, y: 1200 });
    const before = chart().people;
    maker.add();

    expect(chart().people.slice(0, before.length)).toEqual(before);
    expect(chart().people).toHaveLength(before.length + 1);
  });

  it("closes the panel with the last feeling between two people, and brings both back", () => {
    const { maker, face, chart, toast, idOf } = opened();
    face("Rafe");
    face("Dex");
    maker.takeAway(feelingOf(chart(), idOf("Rafe"), idOf("Dex"))!.id);

    expect(maker.get().open).toBeNull();
    expect(toast()).toBe("Rafe and Dex: gone.");

    maker.undo();

    expect(told(chart())).toContain("Rafe <-> Dex [rivals] rivals since day one");
  });

  it("holds as many characters and feelings as it says", async () => {
    // Time passes while places are looked for, so the search for this crowd ends.
    const { maker, chart, toast, face } = opened({ breathe: async () => void vi.advanceTimersByTime(700) });
    const names = Array.from({ length: LIMIT.people }, (_, i) => `P${i}`);
    const pairs = names.flatMap((a) => names.flatMap((b) => (a === b ? [] : [`${a} -> ${b}: owes money`]))).slice(0, LIMIT.ties);
    await maker.drawList([...names, ...pairs].join("\n"));
    maker.add();

    expect(chart().people).toHaveLength(LIMIT.people);
    expect(toast()).toContain("12 characters");

    face("P11");
    face("P10");
    maker.chooseKind("love");

    expect(chart().ties).toHaveLength(LIMIT.ties);
    expect(toast()).toContain("40 feelings");
  });

  it("lets two share a name while it's typed, and not after", () => {
    const { maker, names, idOf, toast } = opened();
    const [rafe, mira] = [idOf("Rafe"), idOf("Mira")];
    maker.retype(mira, "Solenne");
    maker.retype(rafe, "Sol");
    maker.retype(rafe, "Solenne");
    maker.retyped(rafe);

    expect(names()).toEqual(expect.arrayContaining(["Solenne", "Solenne 2"]));
    expect(toast()).toBe("Two characters can't share a name, so this one is Solenne 2.");
  });

  it("takes a title once somebody types one, and the next cast's until then", async () => {
    const { maker, chart } = opened();
    await maker.startFrom("family");

    expect(chart().title).toBe("Found family");

    maker.touch({ kind: "title" });

    expect(maker.get().naming).toMatchObject({ id: TITLE, text: "Found family" });

    type(maker, "The Lantern Court");
    await maker.startFrom("houses");

    expect(chart().title).toBe("The Lantern Court");
  });

  it("keeps somebody's own characters, faces and all, when they start from another cast", async () => {
    const { maker, idOf, names, toast } = opened();
    const mira = idOf("Mira");
    maker.touch({ kind: "name", id: mira });
    maker.typeName("Solenne");
    maker.commitName();
    maker.setPicture(mira, PICTURE);
    await maker.startFrom("family");

    expect(names()).toContain("Solenne");
    expect(names()).not.toContain("Rafe");
    expect(maker.desk.get().pictures).toEqual({ [mira]: PICTURE });
    expect(toast()).toBe("Found family, with your characters in it.");
  });

  it("says when there's nothing left to tidy", async () => {
    const { maker, toast, idOf, chart } = opened();
    await maker.tidyUp();
    await maker.tidyUp();

    expect(toast()).toBe("This is as tidy as it gets.");

    maker.hush();
    maker.putDown(idOf("Rafe"), { x: 1300, y: 1700 });
    await maker.tidyUp();

    expect(toast()).toBeNull();
    expect(chart().hand).toBe(false);
  });
});

describe("a list", () => {
  it("draws a chart, and whoever was on it already keeps their face", async () => {
    const { maker, idOf, chart, toast } = opened();
    maker.setPicture(idOf("Mira"), PICTURE);
    const { drawn, problems } = await maker.drawList("# The Lantern Court\nmira -> Corin: wants a duel\nCorin -> \nSera");

    expect(drawn).toBe(true);
    expect(problems).toHaveLength(1);
    expect(toast()).toBe("Drawn, but not every line could be read. See under the list.");
    expect(chart().title).toBe("The Lantern Court");
    expect(maker.desk.get().pictures).toEqual({ [idOf("mira")]: PICTURE });
  });

  it("with nobody in it changes nothing, and says so", async () => {
    const { maker, chart } = opened();
    const before = chart();

    expect(await maker.drawList("  \n")).toMatchObject({ drawn: false, problems: [{ why: { of: "There's nothing here yet." } }] });
    expect(chart()).toBe(before);
  });
});

describe("somebody else's chart", () => {
  const theirs = () => {
    const other = opened();
    other.maker.touch({ kind: "name", id: other.idOf("Mira") });
    type(other.maker, "Isolde");

    return other.maker.toLink();
  };

  it("is only looked at: a touch follows somebody, and nothing is kept", () => {
    const { maker, face, store, idOf } = opened({ hash: theirs() });
    face("Isolde");

    expect(maker.get()).toMatchObject({ guest: true, open: null, eye: idOf("Isolde") });
    expect(focusOf(maker.get())).toEqual({ face: idOf("Isolde") });

    vi.advanceTimersByTime(5_000);
    maker.stop();

    expect(store.things.size).toBe(0);
  });

  it("is a copy once it's taken over, and the chart that was here is put aside and comes back", () => {
    const { maker, names, leaveLink, idOf } = opened();
    maker.touch({ kind: "name", id: idOf("Rafe") });
    maker.typeName("Juno");
    maker.commitName();
    maker.visit(theirs());

    expect(maker.get()).toMatchObject({ guest: true, mine: true });
    expect(names()).toContain("Isolde");

    maker.takeOver();

    expect(leaveLink).toHaveBeenCalledOnce();
    expect(maker.get()).toMatchObject({ guest: false, aside: true });

    maker.swap();

    expect(names()).toContain("Juno");

    maker.swap();

    expect(names()).toContain("Isolde");
  });

  it("is left for one's own again", () => {
    const { maker, names, idOf } = opened();
    maker.touch({ kind: "name", id: idOf("Rafe") });
    maker.typeName("Juno");
    maker.commitName();
    maker.visit(theirs());
    maker.goHome();

    expect(maker.get().guest).toBe(false);
    expect(names()).toContain("Juno");
  });

  it("written by hand is there at once, and gets better places with no step back to the hurried ones", async () => {
    const lines = CASTS.find((cast) => cast.id === "friends")!.list.split("\n");
    const { maker } = opened({ hash: `#${encodeURIComponent(lines.join(";"))}` });
    const hurried = maker.desk.get();

    expect(hurried.chart.people).toHaveLength(7);

    await vi.waitFor(() => expect(maker.desk.get().move.count).toBeGreaterThan(hurried.move.count));

    expect(maker.desk.get()).toMatchObject({ busy: false, canUndo: false });
  });
});

describe("what this browser keeps", () => {
  it("is the chart as it was left: who, where, what they feel, their faces, and what's been pointed out", () => {
    const { maker, store, idOf } = opened();
    maker.touch({ kind: "name", id: idOf("Mira") });
    maker.typeName("Solenne");
    maker.commitName();
    maker.putDown(idOf("Solenne"), { x: 400, y: 1300 });
    maker.setPicture(idOf("Solenne"), PICTURE);
    maker.setLook("night");
    maker.stop();
    const again = opened({ store }).maker;

    expect(again.get()).toMatchObject({ look: "night", guest: false, seen: { name: true, arrow: false } });
    expect(told(again.desk.get().chart)).toEqual(told(maker.desk.get().chart));
    expect(again.desk.get().pictures).toEqual(maker.desk.get().pictures);

    for (const { id, x, y } of maker.desk.get().chart.people) {
      const now = personOf(again.desk.get().chart, id)!;

      // A link's places are in thousandths of the picture.
      expect(Math.hypot(now.x - x, now.y - y)).toBeLessThan(3);
    }
  });

  it("writes a picture once, not with every word", () => {
    const { maker, store, idOf, face } = opened();
    maker.setPicture(idOf("Mira"), PICTURE);
    face("Mira");
    face("Rafe");

    for (const kind of ["love", "hate", "trust"] as const) {
      maker.chooseKind(kind);
      vi.advanceTimersByTime(300);
    }

    expect(store.written.filter((key) => key.startsWith("bz_chart_face_"))).toHaveLength(1);
    expect(store.written.filter((key) => key === "bz_chart").length).toBeGreaterThan(2);
  });

  it("goes without the pictures when there's no room for them, and says so once", () => {
    const { maker, store, idOf, toast } = opened({ store: new Drawer(2_000) });
    maker.setPicture(idOf("Mira"), `${PICTURE}${"A".repeat(3_000)}`);
    vi.advanceTimersByTime(300);

    expect(toast()).toContain("no room left");
    expect(store.things.has("bz_chart")).toBe(true);

    maker.hush();
    maker.setLook("night");
    vi.advanceTimersByTime(300);

    expect(toast()).toBeNull();
  });

  it.each(["", "nonsense", "link=%23&ids=a", "link=%23Mira->Rafe:_loves&ids=a"])("is the example again when it can't be read: %s", (stored) => {
    const store = new Drawer();
    store.setItem("bz_chart", stored);

    expect(opened({ store }).chart().title).toBe("Love triangle");
  });

  it("is nothing where a browser keeps nothing, and the page works all the same", () => {
    const { maker, names, idOf, toast } = opened({ shelf: new Shelf(null, IN_ENGLISH) });
    maker.touch({ kind: "name", id: idOf("Mira") });
    maker.typeName("Solenne");
    maker.commitName();
    maker.stop();

    expect(names()).toContain("Solenne");
    expect(toast()).toBeNull();
  });
});

describe("what's counted", () => {
  it("never holds a name or a word somebody typed", async () => {
    const { maker, count, idOf, face } = opened();
    maker.touch({ kind: "name", id: idOf("Mira") });
    type(maker, "Solenne");
    maker.touch({ kind: "title" });
    type(maker, "Lantern");
    face("Solenne");
    face("Dex");
    maker.typeWords("stole a lantern");
    await maker.drawList("Solenne -> Corin: stole a lantern");
    maker.visit("#Isolde->Corin:_stole_a_lantern");
    maker.takeOver();

    expect(count.mock.calls).toEqual([
      ["chart_started", { from: "triangle" }],
      ["chart_started", { from: "link" }],
    ]);
  });
});

describe("the bubble that says what to try", () => {
  it.each(LOCALES)("covers no name and no arrow's words of the first chart on a phone, in %s", (locale) => {
    const reader = readerIn(locale);
    const inTheirs = handIn(reader);
    const { chart, M, ways } = opened({ reader, hand: inTheirs, shelf: new Shelf(null, reader) }).maker.desk.get();
    const scene = sceneOf(chart, M, ways);
    const unit = WIDE / 372;
    const font = "600 14px Inter";

    for (const coach of ["name", "arrow", "face"] as const) {
      const words = reader.t(COACH[coach]);
      const onTwo = linesOf(words, font, 2, inTheirs.width);

      const [seat] = seatsFor(coach, scene, {}, [
        { line: true, w: (inTheirs.width(words, font) + 28) * unit, h: 32 * unit },
        { line: false, w: ((onTwo?.width ?? 0) + 28) * unit, h: 50 * unit },
      ]);

      const bubble = { x0: seat.x - seat.w / 2, y0: seat.y - seat.h / 2, x1: seat.x + seat.w / 2, y1: seat.y + seat.h / 2 };
      // A hair over the edge of an arrow's pill hides none of its letters.
      const under = ({ x0, y0, x1, y1 }: Box) => shared(bubble, x0, y0, x1, y1) > (x1 - x0) * (y1 - y0) * 0.04;

      expect(scene.nodes.flatMap((n) => (under(n.at) ? [n.person.name] : [])), coach).toEqual([]);
      expect(scene.ties.flatMap((t) => (under(t.label) ? [t.label.lines.join(" ")] : [])), coach).toEqual([]);
    }
  });
});

describe("the small sums", () => {
  it("scrolls a chart into what's free of the screen, or the part of it that matters when it's too tall", () => {
    const free = { top: 50, bottom: 650 };

    expect(scrollFor({ top: 100, bottom: 600 }, { top: 300, bottom: 400 }, free)).toBe(0);
    expect(scrollFor({ top: 300, bottom: 800 }, { top: 300, bottom: 400 }, free)).toBe(150);
    expect(scrollFor({ top: -100, bottom: 400 }, { top: 300, bottom: 400 }, free)).toBe(-150);
    // Too tall for it: from the top of what's being changed, and no further than that.
    expect(scrollFor({ top: 0, bottom: 900 }, { top: 500, bottom: 800 }, free)).toBe(150);
    expect(scrollFor({ top: 0, bottom: 900 }, { top: 100, bottom: 880 }, free)).toBe(50);
  });

  it("finds the two whose story it is, among somebody's own", () => {
    const chart = charted("Mira -> Rafe: [friends]\nDex <-> Mira: [rivals]\nRafe -> Dex: [love]");
    const pairIn = (owned: readonly string[]) => strongestPair({ ...chart, people: chart.people.map((p) => ({ ...p, own: owned.includes(p.name) })) })?.map((p) => p.name) ?? null;

    expect(pairIn(["Mira", "Rafe", "Dex"])).toEqual(["Rafe", "Dex"]);
    expect(pairIn(["Mira", "Dex"])).toEqual(["Dex", "Mira"]);
    expect(pairIn(["Mira"])).toBeNull();
  });

  it("names the picture after the chart, with nothing a file system trips over", () => {
    expect(fileNameFor("The Lantern Court")).toBe("the-lantern-court.png");
    expect(fileNameFor(' ../a:b*?"<c>|.\n')).toBe("a-b-c.png");
    expect(fileNameFor("相関図")).toBe("相関図.png");
    expect(fileNameFor("…")).toBe("….png");
    expect(fileNameFor("   ")).toBe("relationship-chart.png");
  });

  it("cuts a face from near the top of a tall drawing, and never past an edge", () => {
    const tall = { naturalWidth: 800, naturalHeight: 1600 };

    expect(firstCut(tall)).toEqual({ x: 400, y: 496, zoom: 1 });
    expect(firstCut({ naturalWidth: 900, naturalHeight: 900 })).toEqual({ x: 450, y: 450, zoom: 1 });
    expect(heldTo(tall, { x: -50, y: 5_000, zoom: 2 })).toEqual({ x: 200, y: 1_400, zoom: 2 });
  });
});

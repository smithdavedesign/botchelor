/**
 * Where a chart is kept: in this browser and nowhere else. It's kept as its link (lib/relationship-chart/link.ts), with
 * what a link doesn't say beside it, and each picture under a key of its own, so a changed word doesn't write every
 * picture again. One more chart can be put aside: the one that was here when somebody took over another's.
 */
import type { Sheet } from "@/lib/relationship-chart/desk";
import type { Look } from "@/lib/relationship-chart/draw";
import { fromLink, toLink } from "@/lib/relationship-chart/link";
import type { Reader } from "@/lib/relationship-chart/list";

/** What the page points at once each, and whether it's been done. */
export type Seen = { name: boolean; arrow: boolean; face: boolean };

export type Kept = { sheet: Sheet; look: Look; seen: Seen };

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const HERE = "bz_chart";
const ASIDE = "bz_chart_aside";
const pictureKey = (id: string): string => `bz_chart_face_${id}`;

/** One sign for each: "1" where it's so. */
function marks<Item>(list: readonly Item[], so: (item: Item) => boolean | undefined): string {
  return list.map((item) => (so(item) ? "1" : "0")).join("");
}

const idsIn = (text: string | null): string[] => new URLSearchParams(text ?? "").get("ids")?.split(",") ?? [];

function written({ sheet: { chart, ways, cast, titled }, look, seen }: Kept): string {
  return new URLSearchParams({
    link: toLink(chart, ways),
    ids: chart.people.map((p) => p.id).join(","),
    people: marks(chart.people, (p) => p.own),
    ties: marks(chart.ties, (t) => t.own),
    auto: marks(chart.ties, (t) => t.auto),
    hand: chart.hand ? "1" : "",
    cast: cast ?? "",
    titled: titled ? "1" : "",
    look,
    seen: marks([seen.name, seen.arrow, seen.face], Boolean),
  }).toString();
}

export class Shelf {
  readonly #store: Store | null;
  readonly #reader: Reader;
  /** The pictures as they're stored now, so only a new one is written. */
  readonly #stored = new Map<string, string>();

  /** `store`: null where the browser gives a page nothing to keep things in. */
  constructor(store: Store | null, reader: Reader) {
    this.#store = store;
    this.#reader = reader;
  }

  /** The chart being made, or null when there's none yet, or none this page can read. */
  get here(): Kept | null {
    return this.#read(HERE);
  }

  get aside(): Kept | null {
    return this.#read(ASIDE);
  }

  /** False when the browser has no room left. The words are written first, so it's the pictures that go missing. */
  keep(kept: Kept): boolean {
    return this.#write(HERE, kept);
  }

  putAside(kept: Kept): boolean {
    return this.#write(ASIDE, kept);
  }

  #read(key: string): Kept | null {
    const parts = new URLSearchParams(this.#store?.getItem(key) ?? "");
    const linked = fromLink(parts.get("link") ?? "", this.#reader);
    const ids = parts.get("ids")?.split(",") ?? [];

    if (!linked || linked.chart.people.length !== ids.length || new Set(ids).size !== ids.length) return null;

    const { people, ties, title } = linked.chart;
    const idOf = new Map(people.map((p, i) => [p.id, ids[i]]));
    const marked = (name: string, i: number): boolean => parts.get(name)?.[i] === "1";

    return {
      sheet: {
        chart: {
          title,
          people: people.map((p, i) => ({ ...p, id: ids[i], own: marked("people", i) })),
          ties: ties.map((t, i) => ({ ...t, a: idOf.get(t.a) ?? t.a, b: idOf.get(t.b) ?? t.b, own: marked("ties", i), auto: marked("auto", i) })),
          hand: marked("hand", 0),
        },
        ways: linked.ways ?? {},
        shrink: 1,
        cast: parts.get("cast") || null,
        titled: marked("titled", 0),
        pictures: this.#pictures(ids),
      },
      look: parts.get("look") === "night" ? "night" : "light",
      seen: { name: marked("seen", 0), arrow: marked("seen", 1), face: marked("seen", 2) },
    };
  }

  #pictures(ids: readonly string[]): Sheet["pictures"] {
    return Object.fromEntries(
      ids.flatMap((id) => {
        const picture = this.#store?.getItem(pictureKey(id));

        if (!picture?.startsWith("data:image/")) return [];

        this.#stored.set(id, picture);

        return [[id, picture]];
      }),
    );
  }

  #write(key: string, kept: Kept): boolean {
    const store = this.#store;

    if (!store) return true;

    const { chart, pictures } = kept.sheet;
    const before = idsIn(store.getItem(key));
    const elsewhere = new Set(idsIn(store.getItem(key === HERE ? ASIDE : HERE)));

    try {
      store.setItem(key, written(kept));

      for (const id of before) if (!pictures[id] && !elsewhere.has(id)) this.#drop(store, id);

      for (const { id } of chart.people) {
        const picture = pictures[id];

        if (!picture || this.#stored.get(id) === picture) continue;

        store.setItem(pictureKey(id), picture);
        this.#stored.set(id, picture);
      }

      return true;
    } catch {
      // Full, or closed to this page.
      return false;
    }
  }

  #drop(store: Store, id: string) {
    store.removeItem(pictureKey(id));
    this.#stored.delete(id);
  }
}

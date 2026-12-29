/**
 * A client component as somebody uses it. The repo has no DOM library, so this runs its state, refs, contexts and
 * effects as React's own renderer would, over elements that hold what's typed and take the focus. It's for what only
 * happens in use: what a form keeps and sends, and what it puts in front of somebody. How a page looks is
 * renderToStaticMarkup's, and the browser suite's (scripts/e2e.mjs).
 */
import * as React from "react";
import { vi } from "vitest";

type Heard = "onClick" | "onChange" | "onSubmit" | "onFocusCapture" | "onKeyDown";

type Keys = { key?: string; repeat?: boolean };

type Handler = (e: Keys & { preventDefault(): void; currentTarget: El; target: El }) => void;

type Props = { [name: string]: unknown; children?: React.ReactNode; ref?: { current: El | null } } & { [handler in Heard]?: Handler };

type Hook = { value?: unknown; deps?: readonly unknown[]; undo?: (() => void) | void };

type Page = { focused: El | null };

const CAN_FOCUS = new Set(["a", "button", "input", "textarea"]);
const TICKED = new Set(["checkbox", "radio"]);

/** An element on the page. A box keeps what's typed in it until it's another box (a new `key`), as in a browser. */
export class El {
  kids: (El | string)[] = [];
  parent: El | null = null;
  value: string;
  checked: boolean;
  readonly elements = { namedItem: (name: string): El | null => this.all.find((el) => el.props.name === name) ?? null };

  constructor(
    readonly tag: string,
    public props: Props,
    private readonly page: Page,
  ) {
    this.value = String(props.defaultValue ?? props.value ?? "");
    this.checked = props.defaultChecked === true;
  }

  get all(): El[] {
    return [this, ...this.kids.flatMap((k) => (k instanceof El ? k.all : []))];
  }

  get text(): string {
    return this.kids.map((k) => (k instanceof El ? k.text : k)).join("");
  }

  focus() {
    if (CAN_FOCUS.has(this.tag) || this.props.tabIndex !== undefined) this.page.focused = this;
  }

  /** A chat brings its newest line into view: there is nothing to scroll here, and nothing breaks for asking. */
  scrollIntoView() {}
}

/** What a form would send: a box's words, a tick or a choice only when it's made. */
class FormWords {
  constructor(private readonly form: El) {}

  get(name: string): string | null {
    const box = this.form.all.find((el) => el.props.name === name && (el.checked || !TICKED.has(String(el.props.type))));

    return box ? box.value || (box.checked ? "on" : "") : null;
  }
}

/** What a component finds around it in a browser. `tab` is this tab's own storage: it outlives a reload. */
export function aBrowser() {
  const tab = new Map<string, string>();
  const wentTo: string[] = [];
  vi.stubGlobal("sessionStorage", { getItem: (k: string) => tab.get(k) ?? null, setItem: (k: string, v: string) => void tab.set(k, v), removeItem: (k: string) => void tab.delete(k) });
  vi.stubGlobal("location", { pathname: "/", search: "", assign: (to: string) => void wentTo.push(to) });
  vi.stubGlobal("addEventListener", () => {});
  vi.stubGlobal("removeEventListener", () => {});
  vi.stubGlobal("FormData", FormWords);
  vi.stubGlobal("HTMLElement", El);

  return { tab, wentTo };
}

// SAFETY: where React's own renderers put the hooks a component is run with. If React moves it, every test here fails.
const running = (React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown } }).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;

const same = (a?: readonly unknown[], b?: readonly unknown[]) => a !== undefined && b !== undefined && b.every((d, i) => Object.is(d, a[i]));

export function inUse(ui: React.ReactNode) {
  const page: Page = { focused: null };
  const root = new El("body", {}, page);
  const given = new Map<unknown, unknown>();
  let parts = new Map<string, Hook[] | El>();
  let were = parts;
  let due: (() => void)[] = [];
  let stale = true;
  let ids = 0;

  /** What's at this place on the page: the same one as last time, or a new one. */
  function at<P extends Hook[] | El>(place: string, make: () => P): P {
    // SAFETY: a place's name ends in what's there, so it's always made by the same call.
    const part = (were.get(place) as P | undefined) ?? make();
    parts.set(place, part);

    return part;
  }

  function run(hooks: Hook[], component: () => React.ReactNode): React.ReactNode {
    let n = 0;
    const own: (() => void)[] = [];

    const hook = (first: () => unknown) => {
      hooks[n] ??= { value: first() };

      return hooks[n++];
    };

    const before = running.H;
    running.H = {
      useContext: (c: { _currentValue: unknown }) => (given.has(c) ? given.get(c) : c._currentValue),
      useRef: (first: unknown) => hook(() => ({ current: first })).value,
      // One for each place it's asked from, the same on every draw.
      useId: () => hook(() => `:in-use-${++ids}:`).value,
      useState: (first: unknown) => {
        const h = hook(() => (typeof first === "function" ? first() : first));

        const set = (to: unknown) => {
          const now = typeof to === "function" ? to(h.value) : to;
          stale ||= !Object.is(now, h.value);
          h.value = now;
        };

        return [h.value, set];
      },
      useMemo: (make: () => unknown, deps: readonly unknown[]) => {
        const h = hook(() => undefined);

        if (!same(h.deps, deps)) Object.assign(h, { value: make(), deps });

        return h.value;
      },
      // What it starts is done at once, and never drawn as under way.
      useTransition: () => [false, (act: () => void) => act()],
      useEffect: (effect: () => (() => void) | void, deps?: readonly unknown[]) => {
        const h = hook(() => undefined);

        if (same(h.deps, deps)) return;
        h.deps = deps;
        own.push(() => {
          h.undo?.();
          h.undo = effect();
        });
      },
    };

    try {
      return component();
    } finally {
      running.H = before;
      due.push(...own);
    }
  }

  function build(node: React.ReactNode, place: string): (El | string)[] {
    if (typeof node === "string" || typeof node === "number") return [String(node)];

    if (Array.isArray(node)) return node.flatMap((n, i) => build(n, `${place}.${i}`));

    if (!React.isValidElement<Props>(node)) return [];

    const { type, key, props } = node;
    const here = `${place}/${key ?? ""}:${typeof type === "string" ? type : typeof type === "function" ? type.name : ""}`;

    if (type === React.Fragment) return build(props.children, here);

    if (typeof type === "function") {
      const hooks = at<Hook[]>(here, () => []);
      const mine = due;
      due = [];
      // SAFETY: nothing here is a class component.
      const drawn = run(hooks, () => (type as (p: Props) => React.ReactNode)(props));
      const own = due;
      due = mine;
      const kids = build(drawn, here);
      due.push(...own);

      return kids;
    }

    if (Object(type).$$typeof === Symbol.for("react.context")) {
      given.set(type, props.value);

      return build(props.children, here);
    }

    // What's left that isn't an element of its own is next/link: an <a>.
    const el = at(here, () => new El(typeof type === "string" ? type : "a", props, page));
    el.props = props;
    el.kids = build(props.children, here);

    for (const kid of el.kids) if (kid instanceof El) kid.parent = el;

    if (props.ref) props.ref.current = el;

    return [el];
  }

  function draw() {
    while (stale) {
      stale = false;
      were = parts;
      parts = new Map();
      due = [];
      root.kids = build(ui, "");

      for (const [place, part] of were) {
        if (parts.has(place)) continue;

        if (part instanceof El) {
          if (part.props.ref) part.props.ref.current = null;

          if (page.focused === part) page.focused = null;
        } else for (const h of part) h.undo?.();
      }

      for (const effect of due) effect();
    }
  }

  draw();

  /** Something happens to an element: it hears of it, then everything around it. False when the browser is told to do nothing itself. */
  function fire(el: El, handler: Heard, keys: Keys = {}): boolean {
    let goesOn = true;

    const preventDefault = () => {
      goesOn = false;
    };

    for (let at: El | null = el; at; at = at.parent) at.props[handler]?.({ ...keys, preventDefault, currentTarget: at, target: el });
    draw();

    return goesOn;
  }

  return {
    text: () => root.text,
    focused: () => page.focused,
    find: (by: (el: El) => boolean) => root.all.find(by) ?? null,
    named: (name: string) => root.elements.namedItem(name)!,
    fire,
    /** A press that ticks, or makes a choice: then the others of its name let go. It's only a change the first time. */
    tick(el: El) {
      const was = el.checked;

      for (const other of root.all) if (el.props.type === "radio" && other.props.name === el.props.name) other.checked = false;

      el.checked = true;
      fire(el, "onClick");

      if (!was) fire(el, "onChange");
    },
    /** For what the component waits on: an answer, a file. */
    until: (check: () => void) =>
      vi.waitFor(
        () => {
          draw();
          check();
        },
        { timeout: 15_000, interval: 5 },
      ),
  };
}

// The walkable town's stylesheet (app/ux/town.css; docs/PRDs/walkable-heartsease.md), read the way a browser reads it
// for the windows people have: what Windows' contrast themes leave of the boards' edges, the grid the town's pixel
// letters stand on, where the card of who you have walked up to stands in the smallest window, and how many lines the
// action button's words take beside a phone's pad. What only a browser can see is the browser suite's
// (scripts/e2e-town.mjs).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOGS } from "@/lib/i18n/catalogs";
import { TOWN_LOCALS } from "@/lib/town-map";
import { TOWN_SIGNS, signWidth } from "@/lib/town-signs";
import { letterScale, viewScale } from "@/lib/town-walk";

const read = (file: string) => readFileSync(join(__dirname, "..", file), "utf8");
const css = read("app/ux/town.css");
const globals = read("app/globals.css");

type Rule = { media: string; selector: string; body: string };
/** Every rule of a stylesheet in its order, with the media query it stands in ("" for none). */
const rulesIn = (sheet: string): Rule[] => {
  const rules: Rule[] = [];
  let media = "";
  for (const [, query, selector, body] of sheet.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/@media ([^{]+)\{|([^{}]+)\{([^{}]*)\}|\}/g)) {
    if (query !== undefined) media = query.trim();
    else if (selector !== undefined) rules.push({ media, selector: selector.trim().replace(/\s+/g, " "), body });
    else media = "";
  }
  return rules;
};
const rules = rulesIn(css);
/** Some text split where `at` says, never inside brackets: a selector list at its commas, a value at its spaces. */
const split = (text: string, at: string): string[] => {
  const parts = [""];
  let depth = 0;
  for (const c of text) {
    depth += c === "(" ? 1 : c === ")" ? -1 : 0;
    if (c === at && depth === 0) parts.push("");
    else parts[parts.length - 1] += c;
  }
  return parts.map((s) => s.trim()).filter(Boolean);
};
const listOf = (selector: string) => split(selector, ",");
const partsOf = (value: string) => split(value, " ");
/** What a rule's body sets a property to (the last time it does), or "" where it sets none. */
const valueOf = (body: string, prop: string): string => [...body.matchAll(new RegExp(`(?:^|[;\\s])${prop}:\\s*([^;]+);`, "g"))].pop()?.[1].trim() ?? "";

type Screen = { width: number; height: number; coarse: boolean };
/** Whether a media query of the town's holds in a window: its pointer and its size (it is never in forced colours here). */
const holds = (query: string, s: Screen): boolean =>
  query === "" ||
  query.split(", ").some((one) =>
    one.split(" and ").every((feature) => {
      const pointer = feature.match(/^\(pointer: (coarse|fine)\)$/);
      if (pointer) return (pointer[1] === "coarse") === s.coarse;
      const least = feature.match(/^\(min-(width|height): (\d+)px\)$/);
      if (least) return s[least[1] as "width" | "height"] >= Number(least[2]);
      const range = feature.match(/^\((width|height) (<|>=) (\d+)px\)$/);
      if (range) return range[2] === "<" ? s[range[1] as "width" | "height"] < Number(range[3]) : s[range[1] as "width" | "height"] >= Number(range[3]);
      if (feature === "(forced-colors: active)" || feature === "(prefers-reduced-motion: reduce)") return false;
      throw new Error(`a media query this test can't read: ${feature}`);
    }),
  );
/** What the stylesheet gives `prop` on what `selector` names in a window: the last rule written for that selector that holds there. */
const styleOf = (selector: string, prop: string, s: Screen): string => {
  let value = "";
  for (const r of rules) if (holds(r.media, s) && listOf(r.selector).includes(selector)) value = valueOf(r.body, prop) || value;
  return value;
};

/** The site's own lengths the town uses (app/globals.css), its small type as a phone has it (the phone type floor). */
const floor = globals.slice(globals.indexOf("@media (max-width: 720px) {\n  :root {"));
const SITE: Record<string, string> = {
  "--space-1": globals.match(/--space-1: ([^;]+);/)?.[1] ?? "NaN",
  "--space-2": globals.match(/--space-2: ([^;]+);/)?.[1] ?? "NaN",
  "--space-3": globals.match(/--space-3: ([^;]+);/)?.[1] ?? "NaN",
  "--text-xs": floor.match(/--text-xs: ([^;]+);/)?.[1] ?? "NaN",
  "--town-nudge": valueOf(rules[0]?.body ?? "", "--town-nudge"),
  "--town-inset-right": "0px",
};
/**
 * A length in CSS pixels in a window `width` across: a var() its value in `vars` or its fallback, a rem 16px, a vw a
 * hundredth of the window, an env() nothing.
 */
const lengthOf = (value: string, vars: Record<string, string>, width: number): number => {
  const sum = value
    .replace(/env\([^()]*\)/g, "0px")
    .replace(/var\((--[\w-]+)(?:, ([^()]+))?\)/g, (_, name: string, fallback?: string) => `(${lengthOf(vars[name] ?? fallback ?? "NaN", vars, width)})`)
    .replace(/(\d*\.?\d+)(px|rem|vw)\b/g, (_, n: string, unit: string) => String(Number(n) * (unit === "rem" ? 16 : unit === "vw" ? width / 100 : 1)))
    .replace(/\bclamp\(/g, "clampTo(")
    .replace(/\b(min|max)\(/g, "Math.$1(")
    .replace(/\bcalc\(/g, "(");
  return new Function("clampTo", `return ${sum};`)((least: number, want: number, most: number) => Math.min(most, Math.max(least, want))) as number;
};
/** A phone held upright, as the stylesheet lays it out: what it gives a selector, a length worked out there, and the town's letter. */
const phone = (width: number, height: number, dpr: number) => {
  const s = { width, height, coarse: true };
  const letter = letterScale(viewScale(width, height, dpr), dpr);
  const vars = { ...SITE, "--town-letter": `${letter}px` };
  return { letter, style: (selector: string, prop: string) => styleOf(selector, prop, s), px: (value: string) => lengthOf(value, vars, width) };
};

/** Some words as lines break them: at a space, and beside a Japanese or Korean letter, which the font doesn't have. */
const wordsOf = (label: string): string[] => [...label].map((c) => (c > "⺀" ? ` ${c} ` : c)).join("").split(" ").filter(Boolean);
/** How many lines some words take in lines `room` of the font's pixels long (balanced lines are never more). */
const linesOf = (label: string, room: number): number => {
  const space = signWidth(" ");
  let lines = 1;
  let at = 0;
  for (const word of wordsOf(label).map(signWidth)) {
    if (at === 0) at = word;
    else if (at + space + word <= room) at += space + word;
    else {
      lines++;
      at = word;
    }
  }
  return lines;
};
/**
 * How long a line of the action button's words can be on a phone held upright, in the font's own pixels: the box's
 * column beside the pad, less the button's padding.
 */
const lineAt = (width: number, height: number, dpr: number): number => {
  const { letter, style, px } = phone(width, height, dpr);
  const [padColumn] = partsOf(style(".town-meet", "grid-template-columns"));
  const [, right, , left] = partsOf(style(".town .town-act", "padding"));
  return (width - px(style(".town-meet", "left")) - px(style(".town-meet", "right")) - px(padColumn) - px(right) - px(left)) / letter;
};
/** Some words as the page says them: as written, and in each of the site's catalogs. */
const TONGUES = [(s: string) => s, ...Object.values(CATALOGS).map((c) => (s: string) => (c.client as Record<string, string>)[s] ?? s)];
/** What the action button says to a local you have walked up to, in every language: talk to them or listen to them. */
const LOCALS = TONGUES.flatMap((say) => TOWN_LOCALS.flatMap(({ name }) => [say("Talk to {name}"), say("Listen to {name}")].map((s) => s.replace("{name}", name))));

describe("Windows' contrast themes (forced colours)", () => {
  const forced = rules.filter((r) => r.media === "(forced-colors: active)");
  /** The last compound of a selector: what it styles. */
  const subjectOf = (selector: string): string => {
    let depth = 0;
    let from = 0;
    [...selector].forEach((c, i) => {
      depth += c === "(" ? 1 : c === ")" ? -1 : 0;
      if (depth === 0 && /[\s>+~]/.test(c)) from = i + 1;
    });
    return selector.slice(from);
  };
  /** Whether what a compound styles is a button, or a link drawn as one. */
  const isButton = (compound: string): boolean => {
    const any = compound.match(/^:is\((.*)\)$/);
    return any ? listOf(any[1]).every(isButton) : /^(button|a\.button)(?![\w-])/.test(compound);
  };
  /** Whether a selector has a :has() that no :is() or :where() holds. */
  const bareHas = (selector: string): boolean => {
    const open: string[] = [];
    for (const [, name, close] of selector.matchAll(/(:[\w-]+)?\(|(\))/g)) {
      if (close) open.pop();
      else if (name === ":has" && !open.some((held) => held === ":is" || held === ":where")) return true;
      else open.push(name ?? "");
    }
    return false;
  };

  // They draw no shadow, and the boards' edges are shadows: About, your figure, a place, the paper and a local's sheet
  // were boxes with no edge, and so was the line of news over a phone's pad, and so were a place's marker and what
  // somebody says, edged in the art's dark line written out.
  it("keeps an edge on every box the town edges with its shadow line", () => {
    // The art's dark line, and every property of the stylesheet drawn with it (the boards' line and frame, the action
    // button's frame).
    const edges = new Set(["--town-outline"]);
    for (let more = true; more; ) {
      more = false;
      for (const r of rules) {
        for (const [, name, value] of r.body.matchAll(/(--town-[\w-]+):([^;]+);/g)) {
          if (edges.has(name) || ![...edges].some((e) => value.includes(`var(${e})`))) continue;
          edges.add(name);
          more = true;
        }
      }
    }
    expect([...edges]).toEqual(expect.arrayContaining(["--town-line", "--town-frame", "--town-act-frame"]));
    // What the forced block draws a line round, and what keeps its own colours there (its shadows with them).
    const lined = forced.filter((r) => /(^|[;\s])border: 1px solid/.test(r.body)).flatMap((r) => listOf(r.selector));
    const own = forced.filter((r) => valueOf(r.body, "forced-color-adjust") === "none").flatMap((r) => listOf(r.selector));
    // A button, and a link drawn as one, has the site's own line there: the sheets' buttons and the news line's.
    const site = globals.slice(globals.lastIndexOf("@media (forced-colors: active) {"));
    const buttons = rulesIn(site.slice(0, site.indexOf("\n}\n") + 2))
      .filter((r) => /(^|[;\s])border: 1px solid ButtonText;/.test(r.body))
      .flatMap((r) => listOf(r.selector));
    expect(buttons).toEqual(expect.arrayContaining(["button:not(.link-button):not(.linklike)", "a.button"]));
    const bare: string[] = [];
    for (const r of rules.filter((r) => r.media !== "(forced-colors: active)" && [...edges].some((e) => valueOf(r.body, "box-shadow").includes(`var(${e})`)))) {
      for (const selector of listOf(r.selector)) {
        // Under the pointer or pressed, a box keeps the edge it has at rest.
        const box = selector.replace(/:is\(:hover, :active\)|:hover|:active|:not\(:disabled\)/g, "");
        if (!lined.includes(box) && !own.includes(box) && !isButton(subjectOf(box))) bare.push(selector);
      }
    }
    expect(bare).toEqual([]);
    // Each by the very selector that drew its edge, so the line weighs as much, and comes later: the forced block is the
    // stylesheet's last. And weighs as much once built: the build (Lightning CSS, for browsers without :has()) leaves a
    // :has() inside an :is() or a :where() as it is, but a list holding a bare one it wraps in :is(), where every box
    // weighs as the heaviest, or splits it off.
    expect(rules[rules.length - 1]?.media).toBe("(forced-colors: active)");
    expect(forced.flatMap((r) => listOf(r.selector)).filter(bareHas)).toEqual([]);
  });

  // The dot on the bar's button for what folded away unread is a square of colour and nothing else. Forced, its colour
  // was the page's own, which in every Windows contrast theme is the button's too, and it was gone.
  it("gives the unread dot a colour of its own there, never the page's or the button's", () => {
    const dot = forced.find((r) => listOf(r.selector).includes(".town-dot"))?.body ?? "";
    expect(valueOf(dot, "forced-color-adjust")).toBe("none");
    expect(["Highlight", "CanvasText", "ButtonText"]).toContain(valueOf(dot, "background"));
  });

  // In Your figure, the look you chose was ringed by a shadow and framed in pink: forced, every look's frame is the site's
  // line for a button (app/globals.css, weighing more than the town's), so only its picture told it from the others: the
  // ring round its feet, and its walking on the spot where motion isn't reduced.
  it("rings the look you chose there in a colour of the theme's, where its shadow was, and leaves the focus ring be", () => {
    const shadowed = rules.find((r) => r.media === "" && listOf(r.selector).includes(".town-look.is-on"));
    expect(valueOf(shadowed?.body ?? "", "box-shadow")).toContain("var(--town-glow)");
    const ring = forced.filter((r) => listOf(r.selector).some((s) => s.startsWith(".town-look.is-on")));
    expect(ring.flatMap((r) => listOf(r.selector))).toEqual([".town-look.is-on:not(:focus-visible)"]);
    expect(ring.map((r) => valueOf(r.body, "outline"))).toEqual(["2px solid Highlight"]);
  });
});

describe("the town's pixel letters", () => {
  // Pixelify Sans is drawn on a grid of 0.0904em, so at 11.06 of a town letter (lib/town-walk.ts letterScale, a whole
  // number of the screen's pixels) each of its pixels is a whole number of the screen's. "Today's story" at the start of
  // the news line was at the line's size, and its strokes fell between the screen's pixels.
  it("sets every kind of words in them at 11.06 of a town letter, none at any other size, and moves each onto the screen's pixels", () => {
    const lettered = rules.filter((r) => /font-family:\s*var\(--town-font\)/.test(r.body));
    expect(lettered).toHaveLength(1);
    // A selector that ends in :is() is a kind for each thing it names there.
    const kinds = (selector: string): string[] =>
      listOf(selector).flatMap((s) => {
        const tail = s.match(/^(.*\s):is\(([^()]*)\)$/);
        return tail ? listOf(tail[2]).map((kind) => tail[1] + kind) : [s];
      });
    const all = kinds(lettered[0].selector);
    expect(all).toContain(".town-news-kind");
    // A sign on its board has a letter of its own, as big as the board allows (lib/town-signs.ts signLetter).
    const grid = /^calc\(11\.06 \* var\(--town-(letter|sign-letter, var\(--town-art\))\)\)$/;
    const sized = rules.filter((r) => grid.test(valueOf(r.body, "font-size"))).flatMap((r) => kinds(r.selector));
    expect(all.filter((kind) => !sized.some((s) => s === kind || (s.startsWith(kind) && /^[.[:]/.test(s.slice(kind.length)))))).toEqual([]);
    // Any other size written for one of them (the place's name has the site's, in the bar's own rule) must be overridden
    // by a rule after it that puts it on the grid in every window.
    const other = rules.flatMap((r, i) => {
      const size = valueOf(r.body, "font-size");
      if (!size || grid.test(size)) return [];
      const after = rules.slice(i + 1).filter((later) => later.media === "" && grid.test(valueOf(later.body, "font-size")));
      return kinds(r.selector).filter((kind) => all.includes(kind) && !after.some((later) => kinds(later.selector).includes(kind)));
    });
    expect(other).toEqual([]);
    // And each moved onto the screen's pixels by the nudge, the news line's label and the names in About's list of who
    // is out among them; a sign on its board by as much of its own letter, on the words inside it.
    const nudged = rules.filter((r) => r.body.includes("var(--town-nudge)")).flatMap((r) => kinds(r.selector));
    expect(all.filter((kind) => !nudged.some((s) => s === kind || (s.startsWith(kind) && /^[.[:]/.test(s.slice(kind.length)))))).toEqual([".has-scene .town-sign"]);
    expect(valueOf(rules.find((r) => r.selector === ".town-sign.is-board > span")?.body ?? "", "left")).toBe("calc(0.28 * var(--town-sign-letter, var(--town-art)))");
    expect(valueOf(rules.find((r) => r.selector === ".town-news-kind")?.body ?? "", "padding-left")).toBe("var(--town-nudge)");
  });
});

describe("the card of who you have walked up to, in the smallest windows", () => {
  // At 320 by 453, walking up to Wally on Neon Mile, the card lay across the middle of the window over him and over you:
  // 453px have no room for the bar, what he says, him, you, a card across the window and the pad under it. Beside the
  // pad over the action button it takes none of that height, or a little where the button's words take three lines or
  // four. The camera keeps you above whatever stands across the view's foot, measured where it is (TownStreet's AT_FOOT).
  it("stands beside the pad over the action button in a window under 500px high and 560px across, smaller, and from 360px across no higher than the pad's top", () => {
    for (const [width, height] of [[320, 453], [390, 453], [559, 499]] as const) {
      for (const dpr of [2, 3]) {
        const { style, px } = phone(width, height, dpr);
        const where = `${width} by ${height} at ${dpr}`;
        // In the button's column beside the pad's, stacked on the button, not in a row of its own over the pad's strip (as
        // it is under 360px across in a taller window, below).
        expect(style(".town-met", "grid-column"), where).toBe("2");
        expect(style(".town .town-act", "grid-column"), where).toBe("2");
        expect(style(".town-meet", "grid-template-rows"), where).toBe("");
        // A smaller portrait, a local's figure as high, and two lines of what they're doing.
        const face = [".town-met-face .avatar-fill", ".town-met-face .town-person"].map((selector) => px(style(selector, "height")));
        expect(face, where).toEqual([40, 40]);
        expect(style(".town-met-words span", "-webkit-line-clamp"), where).toBe("2");
        // The card over the button, the button's words on one line or two, is no taller than the pad, on the same foot:
        // its top is no higher than the pad's. From 360px across a local's name takes those words to two lines at most
        // (and any label: tests below). At 320 a name in two words ("Captain Marge") takes them to three, or four in
        // Indonesian ("Bicara dengan Captain Marge"), and the card's top stands as much over the pad's: 29px at two of the
        // screen's pixels to a CSS one. The camera keeps you above it there as above the pad, measuring both.
        expect(style(".town-meet", "bottom"), where).toBe(style(".town-pad", "bottom"));
        const [top, , bottom] = partsOf(style(".town-met-card", "padding")).map(px);
        const name = px(style(".town-met-words strong", "font-size")) * Number(style(".town-met-words strong", "line-height"));
        const words = Number(style(".town-met-words span", "-webkit-line-clamp")) * px(style(".town-met-words span", "font-size")) * Number(style(".town-met-words", "line-height"));
        const card = top + name + px(style(".town-met-card", "row-gap")) + Math.max(...face, words) + bottom;
        const [actTop, , actBottom] = partsOf(style(".town .town-act", "padding")).map(px);
        const line = px(style(".town .town-act", "font-size")) * Number(style(".town .town-act", "line-height"));
        const [, rows, size] = style(".town-pad", "grid-template").match(/^repeat\((\d+), (\d+)px\) \//) ?? [];
        const strip = Number(rows) * Number(size);
        for (const lines of [1, 2]) {
          const act = Math.max(px(style(".town .town-act", "min-height")), actTop + lines * line + actBottom);
          expect(card + px(style(".town-meet", "gap")) + act, `${where}, the button on ${lines} line(s)`).toBeLessThanOrEqual(strip);
        }
        const room = lineAt(width, height, dpr);
        expect(Math.max(...LOCALS.map((label) => linesOf(label, room))), where).toBeLessThanOrEqual(width < 360 ? 4 : 2);
        // A word too long for the button there gives it the row over the pad (TownStreet's is-long), and the card keeps
        // the strip beside the pad, which is the pad's height.
        expect(style(".town-meet.is-long .town-met", "grid-row"), where).toBe("3");
        expect(partsOf(style(".town-meet.is-long", "grid-template-rows"))[2], where).toBe(`${strip}px`);
        expect(card, where).toBeLessThanOrEqual(strip);
      }
    }
    // Under 360px across in a window tall enough for it, the card is the window's width over the pad and the button, as
    // before, and over the button's own row too.
    const { style } = phone(320, 640, 2);
    expect(style(".town-met", "grid-column")).toBe("1 / -1");
    expect(style(".town-meet", "grid-template-rows")).toBe("auto minmax(144px, auto)");
    expect(style(".town-meet.is-long .town-met", "grid-row")).toBe("");
    // And from 500px high a phone 360px across or more keeps the card's whole portrait and three lines.
    const roomy = phone(390, 664, 3);
    expect(roomy.px(roomy.style(".town-met-face .avatar-fill", "height"))).toBe(64);
    expect(roomy.style(".town-met-words span", "-webkit-line-clamp")).toBe("3");
    expect(roomy.style(".town-meet.is-long .town-met", "grid-row")).toBe("");
  });
});

describe("the action button's words beside a phone's pad", () => {
  // The browser suite's doorstep. A window 390px across at one of the screen's pixels to a CSS one is a desktop's, not a
  // phone's (an iPhone that wide has three, an Android about 2.6): its letters are 2px there, and the words take two
  // lines, as long ones may anywhere. Every English door is one line at 390 by 844 at three (tests/town-pages.test.ts).
  it("has 'Go into Karaoke' on one line at 390 and 393px across at 2, 2.625 and 3 of the screen's pixels to a CSS one", () => {
    for (const [width, height, dpr] of [[390, 844, 2], [390, 844, 2.625], [390, 844, 3], [393, 851, 2.625]] as const) {
      expect(linesOf("Go into Karaoke", lineAt(width, height, dpr)), `${width} by ${height} at ${dpr}`).toBe(1);
    }
  });

  // Not every door is one line there: at 390px across at 2.625, "Go into Haunted house" is wider than all the room
  // beside the pad, and Spanish "Entrar en Mercado nocturno" is wider at any of a phone's densities. Two lines are the
  // most any of them takes, and no word is too long for a line, which would give the button the row over the pad.
  it("takes two lines at most for any door, any local and the paper, in every language, on a phone 360 to 430px across", () => {
    // Every sign in and onto, as written and with its article small as the button has it mid-sentence (lib/town-signs.ts
    // doorLabel): more words than the button ever says, never fewer.
    const labels = new Set([
      ...TONGUES.flatMap((say) => {
        const places = [...Object.keys(TOWN_SIGNS).filter((id) => id !== "newsstand").map((id) => say(TOWN_SIGNS[id])), say("The house"), say("The villa")].flatMap((sign) => [sign, sign[0].toLowerCase() + sign.slice(1)]);
        return [...places.flatMap((place) => [say("Go into {place}"), say("Go onto {place}")].map((s) => s.replace("{place}", place))), say("Read the paper")];
      }),
      ...LOCALS,
    ]);
    expect(labels.size).toBeGreaterThan(400);
    const over: string[] = [];
    for (const [width, height, dpr] of [[360, 664, 3], [360, 780, 3], [375, 553, 2], [375, 667, 2], [390, 664, 3], [390, 844, 2], [390, 844, 2.625], [390, 844, 3], [393, 851, 2.625], [412, 915, 2.625], [430, 932, 3]] as const) {
      const room = lineAt(width, height, dpr);
      for (const label of labels) {
        if (linesOf(label, room) > 2 || wordsOf(label).some((word) => signWidth(word) > room)) over.push(`${label} (${width} by ${height} at ${dpr})`);
      }
    }
    expect(over).toEqual([]);
  });
});

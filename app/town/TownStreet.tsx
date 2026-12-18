"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import Link from "next/link";
import Avatar from "@/app/Avatar";
import { useLocale, useT } from "@/app/I18nProvider";
import Sheet from "@/app/Sheet";
import { queueEvent } from "@/app/engagement";
import { useOverlay } from "@/app/useOverlay";
import type { CrisisResources } from "@/lib/crisis";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { TOWN_LOOKS, townPhase } from "@/lib/town-shared";
import type { TownWorldView, WorldFigure, WorldPlaceView } from "@/lib/town-now";
import { okJson } from "@/lib/ok-json";
import { TOWN_SIGNS, signLetter } from "@/lib/town-signs";
import type { Look } from "@/lib/town-sprite";
import { TILE, centreOf, districtAt, floorUnder, letterScale, padLift, padPoints, padPress, tileOf, viewScale, type PadHold } from "@/lib/town-walk";
import { createGame, type GameHandle, type GameWorld, type Reach, type Speech } from "./TownGame";
import type { Board, WorldSceneHandle, YouLook } from "./TownWorldScene";
import TownChat from "./TownChat";
import TownLooks, { TownPerson } from "./TownLooks";
import TownPanel from "./TownPanel";

export type TownMe = { id: string; name: string; portrait: string | null; hue: number | null; /** How they look as a small figure on the map. */ look: Look };

const LOOK_KEY = "bz_town_look";
const AS_KEY = "bz_town_as";
/** Where you last stood, kept on this device only, so coming back to a neighbourhood puts you where you were. */
const AT_KEY = "bz_town_at";
/**
 * A screen with room beside the map: the chat stands there instead of over it. Room is height too: a phone on its side
 * is wide enough, but so short that the chat would leave it no map and cover its pad. app/ux/town.css lays out the bar
 * and its cards by this same query.
 */
const WIDE = "(min-width: 900px) and (min-height: 500px)";
/**
 * A window where today's story has a corner of its own, the foot of the map on the left, and opens there by itself after
 * your first step: wide, tall enough that you stand clear above it, and worked with a mouse (a touch screen has its pad
 * in that corner). Anywhere else the card hangs under the bar and waits to be asked for. app/ux/town.css puts it in the
 * corner by this same query.
 */
const ROOMY = "(min-width: 900px) and (min-height: 640px) and (pointer: fine)";
/**
 * A phone on its side: a window too short to have what somebody says under the bar, and wide enough to have it beside
 * the bar instead, between its two halves. app/ux/town.css keeps the words there by this same query, so the script
 * and the stylesheet agree at any size, a fraction of a pixel either side of it included.
 */
const SIDEWAYS = "(height < 500px) and (width >= 560px)";
/** The least the map has to be wide, in CSS pixels, for the story to open by itself: its card, and beside it the action button with the card of who you have walked up to. */
const STORY_ROOM = 800;
/** Kept clear between the top of what somebody says and whatever is above it, in CSS pixels. */
const SAY_GAP = 6;
/** How far below your feet you are drawn, in the map's pixels: your shadow in the picture, the foot of the plain map's figure. */
const UNDER_FEET = TILE / 4;
/** Half as wide as you are drawn, in the map's pixels: nine of the picture's own pixels either side of your feet. */
const HALF_YOU = (9 * TILE) / 16;
/**
 * What can stand across the middle of the map's foot, where you stand: the first-run hint (its box on a small screen, the
 * hint by itself on a wide one), the card of who you have walked up to and, in a big window, their figure standing up
 * out of it, its head about a hundred pixels above the card's own box; the action button, and a touch screen's pad. Room
 * made for what somebody says never stands you under any of it.
 */
const AT_FOOT = ".town-tips, .town-hint, .town-met-card, .town-met-figure, .town-act, .town-pad button";

/**
 * Whatever has focus already, for useOverlay, which moves focus into what it opens. Today's story opens over a map that
 * stays live, so for that one focus stays where it is.
 */
const FOCUS_NOW = {
  get current() {
    return document.activeElement instanceof HTMLElement ? document.activeElement : null;
  },
};

type Open =
  // `beside`: there was room beside the map when the chat opened, so that is where it stands until it closes, whatever
  // the window does meanwhile. Moving it would start it again (TownPanel).
  | { kind: "chat"; figure: WorldFigure; story: boolean; beside: boolean }
  | { kind: "local"; figure: WorldFigure }
  | { kind: "place"; place: WorldPlaceView }
  | { kind: "paper" }
  | { kind: "you" }
  | null;

/** A plain standing figure in one colour: you, the locals, and anyone without a picture, when the map can't be drawn. Decorative. */
function Body({ hue, portrait }: { hue: number; portrait?: string | null }) {
  const fill = `hsl(${hue} 62% 56%)`;
  const shade = `hsl(${hue} 55% 38%)`;
  return (
    <svg viewBox="0 0 60 150" width="60" height="150" aria-hidden="true" focusable="false">
      <ellipse cx="30" cy="146" rx="20" ry="4" fill="rgba(0,0,0,0.28)" />
      <path d="M12 142 L16 78 Q16 58 30 58 Q44 58 44 78 L48 142 Z" fill={fill} />
      <path d="M22 142 L24 100 L36 100 L38 142 Z" fill={shade} />
      <rect x="25" y="46" width="10" height="14" rx="4" fill={shade} />
      {portrait ? (
        <>
          <clipPath id={`head-${hue}`}>
            <circle cx="30" cy="30" r="20" />
          </clipPath>
          <image href={portrait} x="10" y="10" width="40" height="40" preserveAspectRatio="xMidYMin slice" clipPath={`url(#head-${hue})`} />
          <circle cx="30" cy="30" r="20" fill="none" stroke={shade} strokeWidth="2" />
        </>
      ) : (
        <circle cx="30" cy="30" r="18" fill={fill} stroke={shade} strokeWidth="2" />
      )}
    </svg>
  );
}

/** The top bar's own icons, drawn like the town's pictures: twelve pixels by twelve, in the text's colour. */
const GLYPHS = {
  story: ["############", "#..........#", "#.########.#", "#..........#", "#.####.###.#", "#.####.....#", "#.####.###.#", "#..........#", "#.########.#", "#..........#", "############"],
  figure: ["....####....", "...######...", "...######...", "...######...", "....####....", "............", "...######...", "..########..", ".##########.", ".##########.", ".##########."],
  about: ["..########..", ".#........#.", "#....##....#", "#....##....#", "#..........#", "#...###....#", "#....##....#", "#....##....#", "#...####...#", ".#........#.", "..########.."],
  full: ["####....####", "#..........#", "#..........#", "#..........#", "............", "............", "............", "............", "#..........#", "#..........#", "#..........#", "####....####"],
  window: ["...#....#...", "...#....#...", "...#....#...", "####....####", "............", "............", "............", "............", "####....####", "...#....#...", "...#....#...", "...#....#..."],
} as const;
/** Each run of pixels in a row as one box. */
const boxes = (rows: readonly string[]): string => rows.flatMap((row, y) => [...row.matchAll(/#+/g)].map((run) => `M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`)).join("");

/** One of them, each of its pixels two of the page's. Decorative: the button it sits in carries the name. */
function Glyph({ name }: { name: keyof typeof GLYPHS }) {
  return (
    <svg className="town-glyph" viewBox="0 0 12 12" width="24" height="24" fill="currentColor" aria-hidden="true" focusable="false">
      <path d={boxes(GLYPHS[name])} />
    </svg>
  );
}

/**
 * A length on the map (world pixels) as the page lays it out: times `--town-k`, the scale the root carries. Done in
 * CSS, not here, so every button follows a change of scale without being drawn again.
 */
const onMap = (px: number): string => `calc(${px}px * var(--town-k))`;

/** Which map a kept spot is on: the town was laid out again once, and where you stood on the old one means nothing on the new. */
const mapSize = (v: TownWorldView): string => `${v.map.cols}x${v.map.rows}`;

/**
 * What the stylesheet gives the map's box past the map itself (app/ux/town.css), in CSS pixels, read off the box: to the
 * west what a phone's pad covers with the phone on its side, to the south what the pad and cards cover of the window's foot.
 */
const pastOf = (ground: HTMLElement | null): { west: number; foot: number } => {
  const box = ground ? getComputedStyle(ground) : null;
  return { west: parseFloat(box?.marginLeft ?? "") || 0, foot: parseFloat(box?.paddingBottom ?? "") || 0 };
};

/**
 * A marker over a place's sign board, where the picture has one: what is on there tonight. It is centred on the board,
 * and says how far that is from the map's two sides, so a long one beside the edge stays whole (app/ux/town.css).
 */
const overBoard = (b: Board | undefined, p: WorldPlaceView, cols: number): CSSProperties | undefined => {
  if (!b) return undefined;
  const x = p.tx * TILE + b.x + b.w / 2;
  return { left: onMap(b.x + b.w / 2), top: onMap(b.y), "--town-west": onMap(x), "--town-east": onMap(cols * TILE - x) } as CSSProperties;
};
/** Whether two boxes on the screen lie over each other, the first one counted `slack` wider on each side. */
const overlap = (a: DOMRect, b: DOMRect, slack: number): boolean => a.left - slack < b.right && a.right + slack > b.left && a.top < b.bottom && a.bottom > b.top;
const NOBODY: readonly string[] = [];

/** Who speaks first as you arrive, when they have something to say today. */
const greeterOf = (v: TownWorldView) => v.figures.find((f) => f.bubble && f.greets) ?? null;

const gameWorld = (v: TownWorldView): GameWorld => ({
  map: v.map,
  people: v.figures.map((f) => ({ id: f.id, x: f.x, y: f.y, tx: f.tx, ty: f.ty, inside: f.inside })),
  doors: v.places.map((p) => ({ key: p.key, tx: p.door.tx, ty: p.door.ty })),
  greeter: greeterOf(v),
});

/**
 * The walkable town (docs/PRDs/walkable-heartsease.md): all of Heartsease-on-Sea as one map seen from above. Walk with
 * the arrow keys or W A S D, the pad on a phone, or tap where you want to go; walk up to someone and press Talk
 * (TownChat); stand on a doorstep to go in. The loop, input and camera are TownGame.ts; the picture is
 * TownWorldScene.ts (PixiJS), loaded after the page is up.
 *
 * It is the whole window, like a game (app/ux/town.css hides the site's header and footer while it is in the page): the
 * map fills it, enlarged so the picture's pixels land on the screen's (lib/town-walk.ts viewScale, kept here as
 * `--town-k`), and everything else floats over it. A bar across the top holds the way out, where you are and the
 * buttons for today's story, your figure, About and full screen; cards hang under it; the pad and the action button
 * keep the bottom corners. On a wide screen a conversation stands beside the map instead of over it (TownPanel).
 *
 * Every person and place is also a real button laid over the map where they stand, so the town works with a keyboard
 * and a screen reader, the names and signs are text that translates, and if the picture can't start the buttons are
 * the town. Where you stand is kept in the page and on this device, and nowhere else.
 *
 * `about` is drawn by the page on the server (who is out, the other streets, the rest of the site), so it is in the
 * page's own HTML for a search engine; here it sits in a <dialog> that is always in the page and closed until asked for.
 * `help` is who to call or text, for a chat the self-harm protocol has paused (TownChat); it comes from the page too,
 * because lib/crisis.ts is the server's.
 */
export default function TownStreet({ initial, pinned, mine, signedIn, find, help, about }: { initial: TownWorldView; pinned: boolean; mine: TownMe[]; signedIn: boolean; find: string | null; help: CrisisResources; about: ReactNode }) {
  const t = useT();
  const locale = useLocale();
  const uid = useId();
  const [view, setView] = useState(initial);
  const [moved, setMoved] = useState(false);
  const [open, setOpen] = useState<Open>(null);
  /** CSS pixels to one world pixel. One until the script has measured the window: what the server drew the page with. */
  const [k, setK] = useState(1);
  /** The screen's own pixels to a CSS one. */
  const [dpr, setDpr] = useState(1);
  /** CSS pixels to one pixel of the town's own letters. */
  const letter = letterScale(k, dpr);
  const [roomy, setRoomy] = useState(false);
  /** The frame's own width, in CSS pixels. */
  const [width, setWidth] = useState(0);
  /**
   * What the map's box has past the map itself, in CSS pixels, where the stylesheet gives it some (app/ux/town.css): to
   * the south what a phone's pad and cards cover of the window's foot, to the west what the pad covers with the phone on
   * its side.
   */
  const [past, setPast] = useState({ west: 0, foot: 0 });
  /** How much of the window the chat beside the map covers, in CSS pixels. */
  const [inset, setInset] = useState(0);
  /** Today's story, open or shut by hand; null until then, when it opens by itself after your first step where it has a corner of its own. */
  const [story, setStory] = useState<boolean | null>(null);
  /** The places whose marker lies under what somebody is saying: it steps aside until they have said it. */
  const [covered, setCovered] = useState<readonly string[]>(NOBODY);
  /** The notices closed on this visit. Kept in the page only. */
  const [closed, setClosed] = useState<string[]>([]);
  const [canFull, setCanFull] = useState(false);
  const [full, setFull] = useState(false);
  /** Somebody has pressed Tab since the page opened: from then on the map shows when it has focus (below). */
  const [tabbed, setTabbed] = useState(false);
  const [look, setLook] = useState<string>(TOWN_LOOKS[0].id);
  const [walkingAs, setWalkingAs] = useState<string | null>(null);
  const [readPaper, setReadPaper] = useState(false);
  const [talked, setTalked] = useState<string[]>([]);
  /** Whether the town is at the visitor's own hour by now, or as near as it will get. */
  const [settled, setSettled] = useState(false);
  const [line, setLine] = useState(0);
  const [reach, setReach] = useState<Reach>(null);
  const [district, setDistrict] = useState(initial.slug);
  /** The picture's blank sign boards by place, for their names to be written on. Null while the map is the plain one. */
  const [boards, setBoards] = useState<Readonly<Record<string, Board>> | null>(null);
  const drawn = boards !== null;
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const you = useRef<HTMLDivElement>(null);
  const questCard = useRef<HTMLElement>(null);
  const aboutSheet = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);
  const game = useRef<GameHandle | null>(null);
  const scene = useRef<WorldSceneHandle | null>(null);
  const lookNow = useRef<YouLook>(TOWN_LOOKS[0].id);
  const viewNow = useRef(initial);
  const kNow = useRef(1);
  const insetNow = useRef(0);
  const speechNow = useRef<Speech | null>(null);
  /** The fingers on the phone's pad and what each holds, the newest press last (lib/town-walk.ts). */
  const padHeld = useRef<readonly PadHold[]>([]);
  const openNow = useRef<Open>(null);
  const wasOpen = useRef(false);
  const act = useRef<() => void>(() => {});
  const slug = view.slug;
  kNow.current = k;
  insetNow.current = inset;
  openNow.current = open;
  /** The map takes the keys: called when the page opens and whenever something over the map closes. */
  const toMap = useCallback(() => stage.current?.focus({ preventScroll: true }), []);

  // The town as the visitor's own clock has it, once; the choices they made last time.
  useEffect(() => {
    queueEvent("town_open", { street: slug, phase: initial.phase });
    try {
      const l = localStorage.getItem(LOOK_KEY);
      if (l && l.length <= 24) setLook(l);
      const as = localStorage.getItem(AS_KEY);
      if (as && mine.some((c) => c.id === as)) setWalkingAs(as);
    } catch {
      /* storage blocked: the default look */
    }
    const local = townPhase(new Date().getHours());
    if (pinned || local === initial.phase) {
      setSettled(true);
      return;
    }
    let gone = false;
    void (async () => {
      try {
        const v = (await okJson(await fetch(`/api/town/${slug}?phase=${local}`))) as TownWorldView | null;
        if (!gone && v && Array.isArray(v.figures)) setView(v);
      } catch {
        /* the evening town stays */
      }
      if (!gone) setSettled(true);
    })();
    return () => {
      gone = true;
    };
    // Once, for the town this page was drawn with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // How much the map is enlarged (lib/town-walk.ts viewScale): from the frame's size and the screen's density, and
  // again whenever either changes. A layout effect, so the first frame the script draws is already the right size.
  useLayoutEffect(() => {
    const host = frame.current;
    if (!host) return;
    const measure = () => {
      const density = window.devicePixelRatio || 1;
      setK(viewScale(host.clientWidth, host.clientHeight, density));
      setDpr(density);
      setWidth(host.clientWidth);
      // What the stylesheet gives the map's box past the map itself: it changes with the window, as this does.
      const now = pastOf(ground.current);
      setPast((was) => (was.west === now.west && was.foot === now.foot ? was : now));
    };
    measure();
    const sized = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    sized?.observe(host);
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);
    // The density changes on its own when the window is dragged to another screen: a query for the density it has now
    // says when, and is asked again for the new one.
    let dense: MediaQueryList | null = null;
    const onDense = () => {
      measure();
      watchDense();
    };
    const watchDense = () => {
      dense?.removeEventListener("change", onDense);
      dense = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      dense.addEventListener("change", onDense);
    };
    watchDense();
    return () => {
      sized?.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("orientationchange", measure);
      dense?.removeEventListener("change", onDense);
    };
  }, []);
  // The page's own elements follow `--town-k` in CSS (set on the root below); the loop is told here, in the same
  // frame, after the map's box has its new size, so the camera it sets is one the box can scroll to.
  useLayoutEffect(() => {
    game.current?.setScale(k);
  }, [k]);
  // The same for the strip a panel beside the map covers, and for the foot of the window under a phone's pad and cards:
  // the map's box grows by them (`--town-inset-right`, `--town-inset-bottom`), then the camera is told, and keeps you
  // in the middle of what is left. West of the map the box only gives the camera room to look.
  useLayoutEffect(() => {
    game.current?.setInsets({ right: inset, bottom: past.foot });
    game.current?.setWest(past.west);
  }, [inset, past]);

  useEffect(() => {
    const screen = window.matchMedia(ROOMY);
    const read = () => setRoomy(screen.matches);
    read();
    screen.addEventListener("change", read);
    return () => screen.removeEventListener("change", read);
  }, []);

  // The script gives the map the keys as the page opens and each time something over it closes, and a browser rings
  // whatever a script focuses: round the whole window, on a phone for good. So the map's own ring waits for the first Tab
  // (town.css, `has-tabbed`): from then on somebody is moving focus about by key, and has to see where it is.
  useEffect(() => {
    const onTab = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      setTabbed(true);
      window.removeEventListener("keydown", onTab, true);
    };
    window.addEventListener("keydown", onTab, true);
    return () => window.removeEventListener("keydown", onTab, true);
  }, []);

  // Full screen is the browser's own, where it has one (a phone's browser often doesn't: the town already fills it).
  useEffect(() => {
    setCanFull(Boolean(document.fullscreenEnabled));
    const read = () => setFull(document.fullscreenElement !== null && document.fullscreenElement === root.current);
    document.addEventListener("fullscreenchange", read);
    return () => document.removeEventListener("fullscreenchange", read);
  }, []);
  function openAbout() {
    const sheet = aboutSheet.current;
    if (sheet && !sheet.open) sheet.showModal();
  }
  async function toggleFull() {
    const el = root.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await el.requestFullscreen();
    } catch {
      /* The browser said no (a page inside a frame, a setting): the town fills the window as it is. */
    } finally {
      // Left on the button, the arrows would be dead and the talk keys (Enter, Space) would press it again.
      toMap();
    }
  }

  // When whatever was over the map closes, the map takes the keys again, so the arrows walk at once.
  useEffect(() => {
    if (wasOpen.current && !open) toMap();
    wasOpen.current = open !== null;
  }, [open, toMap]);

  const meet = useCallback(
    (f: WorldFigure, story = false) => {
      if (f.kind === "local") {
        setLine(0);
        setOpen({ kind: "local", figure: f });
      } else if (f.talk) {
        queueEvent("town_talk_open", { street: f.slug, character_id: f.id, from_story: story });
        if (story) queueEvent("world_text_from_story", { where: "town", character_id: f.id });
        setOpen({ kind: "chat", figure: f, story, beside: window.matchMedia(WIDE).matches });
      } else {
        const place = viewNow.current.places.find((p) => p.id === f.place && p.slug === f.slug);
        if (place) setOpen({ kind: "place", place });
      }
    },
    [],
  );
  const enter = useCallback((p: WorldPlaceView) => {
    if (p.kind === "newsstand") {
      setReadPaper(true);
      queueEvent("world_tabloid_open", { where: "town" });
      setOpen({ kind: "paper" });
    } else {
      if (p.date) queueEvent("town_marker_open", { street: p.slug, marker: "date" });
      setOpen({ kind: "place", place: p });
    }
  }, []);

  /** Walk up to someone, wherever in town they are, and talk when you get there. */
  const walkUp = useCallback(
    (f: WorldFigure, story = false) => {
      const g = game.current;
      // Already talking to them (the chat beside the map leaves them in reach of a click): walk back over, and leave
      // the conversation as it is.
      const talking = openNow.current?.kind === "chat" && openNow.current.figure.id === f.id;
      if (talking && g) return g.walkUpTo(f.id);
      setOpen(null);
      if (!g) return meet(f, story);
      // As the town has them when you get there: its hour may have changed on the way.
      g.walkUpTo(f.id, () => meet(viewNow.current.figures.find((x) => x.id === f.id) ?? f, story));
    },
    [meet],
  );
  const openPlace = useCallback(
    (p: WorldPlaceView) => {
      setOpen(null);
      const g = game.current;
      if (!g) return enter(p);
      g.walkToTile(p.door, () => enter(p));
    },
    [enter],
  );

  // The loop: made once the map is in the page. It moves your figure and the camera, and says who is in reach.
  useEffect(() => {
    const scroller = stage.current;
    const me = you.current;
    if (!scroller || !me) return;
    let start = centreOf(initial.spawn);
    try {
      const saved = find ? null : (JSON.parse(localStorage.getItem(AT_KEY) ?? "null") as { x?: unknown; y?: unknown; slug?: unknown; map?: unknown } | null);
      if (saved && saved.map === mapSize(initial) && saved.slug === initial.slug && typeof saved.x === "number" && typeof saved.y === "number") start = { x: saved.x, y: saved.y };
    } catch {
      /* nothing kept: the newsstand */
    }
    // What lies over the map's edges, read off its box now: the page's own measure of it is still a render away, and a
    // loop told only then opened as if a phone's pad took no room, and slid the map to its place.
    const lies = pastOf(ground.current);
    const g = createGame({
      stage: scroller,
      you: me,
      world: gameWorld(viewNow.current),
      // The scale the page's elements have right now: the loop and the map's box always agree.
      scale: kNow.current,
      start,
      insets: { right: insetNow.current, bottom: lies.foot },
      west: lies.west,
      calm: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      onReach: setReach,
      onAction: () => act.current(),
      onStop: (x, y) => {
        const here = districtAt(viewNow.current.map.districts, tileOf(x, y)).slug;
        setDistrict(here);
        try {
          localStorage.setItem(AT_KEY, JSON.stringify({ x: Math.round(x), y: Math.round(y), slug: here, map: mapSize(viewNow.current) }));
        } catch {
          /* storage blocked */
        }
      },
      onFirstMove: () => {
        setMoved(true);
        queueEvent("town_first_move", { street: initial.slug });
      },
      // The picture broke while it was being drawn (a graphics card reset, a bug): the plain map is the town again.
      onLost: (e) => {
        if (process.env.NODE_ENV !== "production") console.warn("[town] the picture stopped", e);
        scene.current?.destroy();
        scene.current = null;
        setBoards(null);
      },
    });
    game.current = g;
    // Who is speaking was measured before there was a loop to tell.
    g.setSpeech(speechNow.current);
    // The arrow keys walk from the moment the page opens: the map takes focus, unless something else has it already.
    if (!document.activeElement || document.activeElement === document.body) scroller.focus({ preventScroll: true });
    return () => {
      g.destroy();
      game.current = null;
    };
    // Made once; a new view reaches it through its handle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The picture (TownWorldScene.ts, PixiJS), loaded after the map is up: if it can't load or can't draw, the plain map
  // stays, and everything still works.
  useEffect(() => {
    const host = frame.current;
    if (!host) return;
    let gone = false;
    void (async () => {
      try {
        const { mountWorldScene } = await import("./TownWorldScene");
        if (gone) return;
        const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const drawnWith = viewNow.current;
        const handle = await mountWorldScene({ frame: host, view: drawnWith, look: lookNow.current, calm });
        if (gone) {
          handle.destroy();
          return;
        }
        scene.current = handle;
        // What changed while the picture was starting had no handle to reach it by: who you are, and the town at your own
        // time of day, which is fetched as the page opens.
        handle.setLook(lookNow.current);
        if (viewNow.current !== drawnWith) handle.setView(viewNow.current);
        setBoards(handle.boards());
        game.current?.setDrawer(handle);
      } catch (e) {
        if (process.env.NODE_ENV !== "production") console.warn("[town] the picture didn't start", e);
        // No WebGL, a blocked script, a failed download: the plain map is the town.
      }
    })();
    return () => {
      gone = true;
      game.current?.setDrawer(null);
      scene.current?.destroy();
      scene.current = null;
      setBoards(null);
    };
    // Mounted once; a new view or look reaches it through its handle.
  }, []);

  function onGround(e: MouseEvent<HTMLDivElement>) {
    const world = e.currentTarget.getBoundingClientRect();
    // The tap is in screen pixels; the loop walks in the map's own.
    const x = (e.clientX - world.left) / k;
    const y = (e.clientY - world.top) / k;
    // On the top of a building, above its button: the same as pressing that. On a house or the fountain: to the front of it, not round behind.
    const thing = scene.current?.at(x, y);
    const place = thing && view.places.find((p) => p.key === thing.place);
    if (place) openPlace(place);
    else if (thing) game.current?.walkToTile(thing.front);
    else game.current?.walkTo(x, y);
  }
  /** The fingers on the pad have changed: you walk where the newest one still down points (lib/town-walk.ts). */
  const padTo = (held: readonly PadHold[]) => {
    padHeld.current = held;
    const { dx, dy } = padPoints(held);
    game.current?.setPad(dx, dy);
  };
  const padUp = (e: PointerEvent<HTMLButtonElement>) => padTo(padLift(padHeld.current, e.pointerId));
  const pad = (dx: number, dy: number) => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      // The first finger down finds nobody else on the pad: whatever is still kept is of a lift that never got here
      // (a call coming in, the pad put away under a held thumb), and would walk you by itself once this one lifted.
      padTo(padPress(e.isPrimary ? [] : padHeld.current, { id: e.pointerId, dx, dy }));
    },
    onPointerUp: padUp,
    onPointerLeave: padUp,
    onPointerCancel: padUp,
    onClick: (e: MouseEvent<HTMLButtonElement>) => e.stopPropagation(),
  });

  function chooseLook(id: string) {
    setLook(id);
    setWalkingAs(null);
    try {
      localStorage.setItem(LOOK_KEY, id);
      localStorage.removeItem(AS_KEY);
    } catch {
      /* storage blocked */
    }
  }
  function chooseAs(id: string) {
    setWalkingAs(id);
    queueEvent("town_walk_as", { street: slug });
    try {
      localStorage.setItem(AS_KEY, id);
    } catch {
      /* storage blocked */
    }
  }

  const me = walkingAs ? mine.find((c) => c.id === walkingAs) : null;
  // The plain map's figure is one colour; the picture has the real one.
  const myHue = me?.hue ?? TOWN_LOOKS.find((o) => o.id === look)?.hue ?? TOWN_LOOKS[0].hue;
  const myLook: YouLook = me?.look ?? look;
  // The picture follows what's chosen here: who you are, and the town as the time of day has it.
  lookNow.current = myLook;
  viewNow.current = view;
  useEffect(() => {
    scene.current?.setLook(myLook);
  }, [myLook]);
  useEffect(() => {
    game.current?.setWorld(gameWorld(view));
    if (!scene.current) return;
    scene.current.setView(view);
    setBoards(scene.current.boards());
  }, [view]);
  // Sent here to find someone (the story thread, a local's pointer, back from signing up): straight up to them, once the
  // town is at the hour it stays at. At another hour they are somewhere else.
  useEffect(() => {
    const sought = settled && find ? viewNow.current.figures.find((f) => f.id === find) : null;
    if (sought) walkUp(sought, true);
  }, [settled, find, walkUp]);

  const reachFigure = reach?.kind === "person" ? (view.figures.find((f) => f.id === reach.id) ?? null) : null;
  const reachPlace = reach?.kind === "door" ? (view.places.find((p) => p.key === reach.key) ?? null) : null;
  const chat = open?.kind === "chat" ? open : null;
  // With the chat beside the map the map is still live, so there is still something to do where you stand. Nobody is
  // offered "Talk to" the one they are already talking to.
  const beside = chat !== null && chat.beside;
  const canAct = (reachFigure !== null || reachPlace !== null) && (!open || beside) && !(chat !== null && reachFigure?.id === chat.figure.id);
  // What the action key does where you stand.
  act.current = () => {
    if (!canAct) return;
    if (reachFigure) meet(reachFigure);
    else if (reachPlace) enter(reachPlace);
  };
  const quest = view.quest;
  const questFigure = quest ? view.figures.find((f) => f.id === quest.character_id && f.talk) : null;
  const questTalked = quest ? talked.includes(quest.character_id) : false;
  const weatherWords: Record<string, string> = { clear: t("Clear skies"), rain: t("Raining"), fog: t("Sea fog"), wind: t("Windy"), storm: t("Storm") };
  const phaseWords: Record<string, string> = { morning: t("Morning"), afternoon: t("Afternoon"), evening: t("Evening"), late: t("Late") };
  // One bubble at a time: whoever you've walked up to, or (before you move) the one who greets you. Not the one you are
  // talking to: with the chat beside the map, what they have to say is in there.
  const saying = (reachFigure?.bubble ? reachFigure : !moved ? greeterOf(view) : null)?.id ?? null;
  const speaker = saying === chat?.figure.id ? null : saying;
  const speaking = speaker ? view.figures.find((f) => f.id === speaker) : undefined;
  const speakerX = speaking?.x ?? null;
  const speakerY = speaking?.y ?? null;
  /** Whose card is up over the action button: who you have walked up to. */
  const met = canAct && reachFigure ? reachFigure.id : null;
  // What somebody says has to be read whole. The loop is told how much room that takes above their feet, the bar across
  // the top included, and its camera makes it, never standing you under what stands across the foot of the view: the
  // first-run hint until your first step (`moved`), the card of who you have walked up to (`met`), the action button
  // (`canAct`, on a doorstep too), the pad. And a place's marker that lies under the words steps aside for them.
  useLayoutEffect(() => {
    const world = ground.current;
    const bubble = speakerY === null ? null : world?.querySelector<HTMLElement>(".town-bubble");
    if (!world || !bubble || speakerX === null || speakerY === null) {
      speechNow.current = null;
      game.current?.setSpeech(null);
      setCovered(NOBODY);
      return;
    }
    const sideways = window.matchMedia(SIDEWAYS);
    const tell = () => {
      const says = bubble.getBoundingClientRect();
      // Put away by the stylesheet (under today's story, open on a narrow phone): nothing to make room for.
      if (says.width === 0 && says.height === 0) {
        speechNow.current = null;
        game.current?.setSpeech(null);
        setCovered(NOBODY);
        return;
      }
      const edges = frame.current?.getBoundingClientRect();
      const top = edges?.top ?? 0;
      const bar = root.current?.querySelector(".town-hud")?.getBoundingClientRect();
      // A phone on its side has the words come up beside the bar, between its two halves: app/ux/town.css keeps them
      // there by the same query, asked of the same window.
      const ceiling = bar ? (sideways.matches ? bar.top : bar.bottom) - top : 0;
      const feet = world.getBoundingClientRect().top + speakerY * k;
      // Whatever stands across the middle of the view's foot, where you stand, is measured up from that foot (above a
      // phone's pad): your feet, and your shadow under them, keep above the top of it.
      const foot = (edges?.bottom ?? 0) - pastOf(world).foot;
      const middle = (edges?.left ?? 0) + ((edges?.width ?? 0) - inset) / 2;
      const boxes = [...(root.current?.querySelectorAll<HTMLElement>(AT_FOOT) ?? [])].map((over) => over.getBoundingClientRect());
      const floor = floorUnder(boxes, middle, HALF_YOU * k, foot, UNDER_FEET * k);
      speechNow.current = { x: speakerX, y: speakerY, above: feet - says.top + ceiling + SAY_GAP, floor };
      game.current?.setSpeech(speechNow.current);
      // The words slide sideways to stay in the window, so a marker a tile to either side counts as under them too.
      const under = [...world.querySelectorAll<HTMLElement>(".town-marker")].filter((m) => overlap(says, m.getBoundingClientRect(), TILE * k)).map((m) => m.closest<HTMLElement>("[data-key]")?.dataset.key ?? "");
      setCovered((was) => (was.length === under.length && was.every((key, i) => key === under[i]) ? was : under));
    };
    tell();
    // Again whenever any of it changes size (a font arriving, another hour's words), and when the window turns into a
    // phone on its side or back.
    const sized = typeof ResizeObserver === "function" ? new ResizeObserver(tell) : null;
    sized?.observe(bubble);
    for (const over of root.current?.querySelectorAll<HTMLElement>(AT_FOOT) ?? []) sized?.observe(over);
    sideways.addEventListener("change", tell);
    return () => {
      sized?.disconnect();
      sideways.removeEventListener("change", tell);
    };
  }, [speaker, speakerX, speakerY, k, letter, drawn, past, inset, met, canAct, moved, view]);
  const placeOpen = open?.kind === "place" ? open.place : null;
  const herePeople = placeOpen ? view.figures.filter((f) => f.place === placeOpen.id && f.slug === placeOpen.slug) : [];
  const localOpen = open?.kind === "local" ? open.figure : null;
  const localLine = localOpen?.lines?.[Math.min(line, (localOpen.lines?.length ?? 1) - 1)] ?? null;
  const pointed = localLine?.about ? (view.figures.find((f) => f.id === localLine.about) ?? null) : null;
  const here = view.map.districts.find((d) => d.slug === district) ?? view.map.districts[0];
  const eventAt = view.event ? view.map.districts.find((d) => d.slug === view.event!.slug) : null;
  const placeName = (p: WorldPlaceView): string => (p.kind === "newsstand" ? t("Newsstand") : p.kind === "house" ? t("The house") : p.kind === "villa" ? t("The villa") : p.name);
  /** What a place's sign says: a word or two of its own (lib/town-signs.ts), where its name is a sentence or its board is small. */
  const signText = (p: WorldPlaceView): string => (TOWN_SIGNS[p.id] ? t(TOWN_SIGNS[p.id]) : placeName(p));
  /**
   * A place as the action button says it, mid-sentence: its own name with the article small ("Go into an ice rink"). A
   * venue's own name is English, so in another language it is the words on its sign, which are in that language: under
   * "Eisbahn" the button read "An ice rink betreten".
   */
  const doorName = (p: WorldPlaceView): string => (locale === DEFAULT_LOCALE ? placeName(p).replace(/^(A|An|The) /, (article) => article.toLowerCase()) : signText(p));
  /** The newsstand nearest to where you stand. */
  const nearestStand = (): WorldPlaceView | null => {
    const s = game.current?.state();
    const stands = view.places.filter((p) => p.kind === "newsstand");
    if (!s) return stands.find((p) => p.slug === slug) ?? stands[0] ?? null;
    const at = tileOf(s.x, s.y);
    return [...stands].sort((a, b) => Math.hypot(a.door.tx - at.tx, a.door.ty - at.ty) - Math.hypot(b.door.tx - at.tx, b.door.ty - at.ty))[0] ?? null;
  };
  // By itself only once you have taken a step: until then whoever greets you has the screen, and the hint.
  const storyOpen = story ?? (roomy && moved && width - inset >= STORY_ROOM);
  /** Open in its corner at the foot of the map, with room beside it: what else stands along the foot keeps clear of it. */
  const storyLow = quest !== null && storyOpen && roomy && width - inset >= STORY_ROOM;
  /** Today's story shut by hand: the map takes the keys, except from someone typing in the chat beside it. */
  const closeStory = () => {
    setStory(false);
    if (!document.activeElement?.closest(".town-panel")) toMap();
  };
  // Escape shuts it too, unless something opened since is still open over the map. The map stays live under it.
  useOverlay(storyOpen && quest !== null, { root: questCard, focus: FOCUS_NOW, onClose: closeStory, outside: false, modal: false });
  const showCeremony = view.ceremony && !closed.includes("ceremony");
  const showEvent = view.event !== null && !closed.includes("event");
  /** A notice closed by hand: gone for this visit. Its button went with it, so the map takes the keys. */
  const dismiss = (which: string) => {
    setClosed((gone) => [...gone, which]);
    toMap();
  };
  /**
   * A step of today's story. Where its card hangs under the bar it lies over the map, so it steps aside for the walk.
   * The map takes the keys either way, so the arrows can take over on the way there.
   */
  const fromStory = (go: () => void) => {
    if (!roomy) setStory(false);
    toMap();
    go();
  };
  const figureLabel = me ? t("Walking as {name}", { name: me.name }) : t("Your figure");
  const fullLabel = full ? t("Exit full screen") : t("Full screen");

  return (
    <div
      ref={root}
      className={`town town-full town-${view.phase} town-weather-${view.weather}${drawn ? " has-scene" : ""}${moved ? " has-moved" : ""}${tabbed ? " has-tabbed" : ""}${inset > 0 ? " is-docked" : ""}${speaker ? " is-speaking" : ""}${canAct ? " has-act" : ""}${storyLow ? " has-story-low" : ""}`}
      style={{ "--town-k": k, "--town-letter": `${letter}px`, "--town-inset-right": `${inset}px` } as CSSProperties}
      data-town={slug}
      data-phase={view.phase}
      data-scene={drawn ? "drawn" : "plain"}
      data-district={district}
      data-story={storyOpen ? "open" : "closed"}
    >
      {/* What floats over the top of the map: the bar, then the cards under it. First in the page, so it is read and tabbed to before the map. */}
      <div className="town-top">
        <header className="town-hud">
          <div className="town-hud-left">
            <Link href="/" prefetch={false} className="town-out" aria-label={t("Botchelor")} data-track="town-out">
              <span className="town-out-mark" style={{ backgroundImage: "url(/icon.svg)" }} aria-hidden="true" />
              <span className="town-out-name">{t("Botchelor")}</span>
            </Link>
            <div className="town-title">
              <h1 className="town-where" aria-live="polite">
                {here.name}
              </h1>
              <span className="town-when">{phaseWords[view.phase]}</span>
              <span className="town-when">{weatherWords[view.weather]}</span>
            </div>
            {/* One copy of the AI line, in the page's own HTML. On a wide screen it sits here in the bar; on a small one
                app/ux/town.css moves this box to the foot of the map, the hint with the AI line under it. */}
            <div className="town-tips">
              {!moved && <p className="town-hint">{t("Walk with the arrow keys or the pad, or tap where you want to go. Walk up to someone to talk.")}</p>}
              <p className="town-ai">{t("Everyone you meet here is an AI character.")}</p>
            </div>
          </div>
          <div className="town-hud-right">
            {/* Pressed with the mouse it takes no focus, so the arrows go on walking with the card open too. */}
            {quest && (
              <button type="button" className="town-hud-btn" aria-label={t("Today's story")} title={t("Today's story")} aria-expanded={storyOpen} aria-controls="town-quest" onMouseDown={(e) => e.preventDefault()} onClick={() => (storyOpen ? closeStory() : setStory(true))} data-track="town-story">
                <Glyph name="story" />
                <span className="town-hud-label">{t("Today's story")}</span>
              </button>
            )}
            <button type="button" className="town-hud-btn" aria-label={figureLabel} title={figureLabel} aria-haspopup="dialog" onClick={() => setOpen({ kind: "you" })} data-track="town-you">
              <Glyph name="figure" />
              <span className="town-hud-label">{figureLabel}</span>
            </button>
            <button type="button" className="town-hud-btn" aria-label={t("About")} title={t("About")} aria-haspopup="dialog" onClick={openAbout} data-track="town-about">
              <Glyph name="about" />
              <span className="town-hud-label">{t("About")}</span>
            </button>
            {canFull && (
              <button type="button" className="town-hud-btn" aria-label={fullLabel} title={fullLabel} onClick={() => void toggleFull()} data-track="town-fullscreen">
                <Glyph name={full ? "window" : "full"} />
                <span className="town-hud-label">{fullLabel}</span>
              </button>
            )}
          </div>
        </header>
        {(quest || showCeremony || showEvent) && (
          <div className="town-cards">
            {quest && (
              <section ref={questCard} id="town-quest" className="town-quest town-card" aria-labelledby="town-quest-title">
                <div className="town-card-head">
                  <h2 id="town-quest-title" className="kicker">
                    {t("Today's story")}
                  </h2>
                  <button type="button" className="town-x" aria-label={t("Close")} onClick={closeStory}>
                    ×
                  </button>
                </div>
                <p>{quest.headline}</p>
                <ol>
                  <li className={readPaper ? "is-done" : undefined}>
                    <button
                      type="button"
                      className="town-link"
                      onClick={() =>
                        fromStory(() => {
                          const s = nearestStand();
                          if (s) openPlace(s);
                        })
                      }
                      data-track="town-quest-paper"
                    >
                      {t("Read the paper at the newsstand")}
                    </button>
                  </li>
                  <li className={questTalked ? "is-done" : undefined}>
                    {questFigure ? (
                      <button type="button" className="town-link" onClick={() => fromStory(() => walkUp(questFigure, true))} data-track="town-quest-ask">
                        {t("Ask {name} what really happened", { name: quest.name })}
                      </button>
                    ) : (
                      <Link className="town-link" href={`/town/${quest.slug}?find=${encodeURIComponent(quest.character_id)}`} data-track="town-quest-find">
                        {t("Find {name} and ask what really happened", { name: quest.name })}
                      </Link>
                    )}
                  </li>
                  <li>
                    <Link className="town-link" href={quest.action.href} data-track="town-quest-end">
                      {quest.action.kind === "watch" ? t("Watch the date it's about") : quest.action.kind === "vote" ? t("Cast your vote") : t("Keep texting {name}", { name: quest.name })}
                    </Link>
                  </li>
                </ol>
              </section>
            )}
            {(showCeremony || showEvent) && (
              <div className="town-notices">
                {showCeremony && (
                  <p className="town-notice town-card">
                    <span>
                      {t("Rose ceremony tonight. The town is watching the house.")}{" "}
                      <Link className="town-link" href="/watch">
                        {t("Watch it")}
                      </Link>
                    </span>
                    <button type="button" className="town-x" aria-label={t("Dismiss")} onClick={() => dismiss("ceremony")}>
                      ×
                    </button>
                  </p>
                )}
                {showEvent && view.event && (
                  <p className="town-notice town-card">
                    <span>
                      <strong>{view.event.name}.</strong> {view.event.line}{" "}
                      {eventAt && eventAt.slug !== district && (
                        <button
                          type="button"
                          className="town-link"
                          onClick={() => {
                            game.current?.walkToTile(eventAt.spawn);
                            // This button goes when you get there, and would take the keys with it.
                            toMap();
                          }}
                          data-track="town-event-go"
                        >
                          {t("Go there")}
                        </button>
                      )}
                    </span>
                    <button type="button" className="town-x" aria-label={t("Dismiss")} onClick={() => dismiss("event")}>
                      ×
                    </button>
                  </p>
                )}
              </div>
            )}
          </div>
        )}
        {/* The day's notices, said once as they come up at your first step, and left as said: taking out one closed by hand
            would say the other again. Not by their own box: the stylesheet keeps that out of the page until then, and
            again whenever somebody speaks, and each time it came back it would be said again. */}
        <p className="sr-only" role="status">
          {moved && view.ceremony && t("Rose ceremony tonight. The town is watching the house.")}
          {moved && view.event && ` ${view.event.name}. ${view.event.line}`}
        </p>
      </div>

      {/* Before the map in the page, so Tab goes straight from the one to the other: after the map come all its places and
          people. A panel of its own for each person, so it opens, and takes the keys, afresh for the next one you talk to. */}
      <TownPanel key={chat?.figure.id ?? "none"} open={chat !== null} docked={beside} onClose={() => setOpen(null)} title={chat?.figure.name ?? ""} onWidth={setInset}>
        {chat && (
          <TownChat
            figure={chat.figure}
            place={chat.figure.place}
            phase={view.phase}
            slug={chat.figure.slug}
            walkingAs={walkingAs}
            fromStory={chat.story}
            // Not on a touch screen: focus in the box would bring its keyboard up over the conversation.
            focusBox={beside && !window.matchMedia("(pointer: coarse)").matches}
            help={help}
            onFirstReply={() => setTalked((ids) => (ids.includes(chat.figure.id) ? ids : [...ids, chat.figure.id]))}
          />
        )}
      </TownPanel>

      <div ref={frame} className="town-frame">
        <div ref={stage} className="town-stage" tabIndex={0} role="application" aria-label={t("Heartsease-on-Sea, seen from above: walk with the arrow keys, press Enter to talk, or choose a person or place")}>
          {/* A panel beside the map takes a strip of the window, and the camera centres you in the rest: near the map's
              right-hand edge that means scrolling past it by the strip's width, so the map's box is that much wider. */}
          <div ref={ground} className="town-world" style={{ width: `calc(${view.map.cols * TILE}px * var(--town-k) + var(--town-inset-right, 0px))`, height: onMap(view.map.rows * TILE) }} onClick={onGround} data-testid="town-world">
            {view.places.map((p) => {
              const sign = signText(p);
              const name = placeName(p);
              const board = boards?.[p.key];
              const marker = `town-marker${covered.includes(p.key) ? " is-covered" : ""}`;
              return (
                <button
                  key={p.key}
                  type="button"
                  className={`town-place town-place-${p.kind}`}
                  style={{ left: onMap(p.tx * TILE), top: onMap(p.ty * TILE), width: onMap(p.w * TILE), height: onMap(p.h * TILE) }}
                  title={name === sign ? undefined : name}
                  onClick={(e) => {
                    e.stopPropagation();
                    openPlace(p);
                  }}
                  data-place={p.id}
                  data-key={p.key}
                  data-street={p.slug}
                  data-tx={p.tx}
                  data-ty={p.ty}
                  data-track={p.kind === "newsstand" ? "town-newsstand" : "town-place"}
                >
                  {board ? (
                    // Written on the board the picture left for it, as big as its words allow.
                    <span className="town-sign is-board" style={{ left: onMap(board.x), top: onMap(board.y), width: onMap(board.w), height: onMap(board.h), color: board.ink, "--town-sign-letter": `${signLetter(sign, board.room, board.tall, k, dpr)}px` } as CSSProperties}>
                      <span>{sign}</span>
                    </span>
                  ) : (
                    <span className="town-sign">{sign}</span>
                  )}
                  {p.date && (
                    <span className={`${marker} town-marker-date`} style={overBoard(board, p, view.map.cols)}>
                      {p.date.aired ? t("Tonight's date") : t("Airing soon")}
                    </span>
                  )}
                  {p.kind === "newsstand" && view.paper && (
                    <span className={`${marker} town-marker-paper`} style={overBoard(board, p, view.map.cols)}>
                      {t("Today's paper")}
                    </span>
                  )}
                </button>
              );
            })}
            {view.figures.map((f) => {
              const says = f.bubble && f.id === speaker;
              return (
                <button
                  key={f.id}
                  type="button"
                  className={`town-figure town-figure-${f.kind}${f.inside ? " is-inside" : ""}${reachFigure?.id === f.id ? " is-near" : ""}`}
                  style={{ left: onMap(f.x), top: onMap(f.y) }}
                  onClick={(e) => {
                    e.stopPropagation();
                    walkUp(f);
                  }}
                  data-figure={f.id}
                  data-street={f.slug}
                  data-x={f.x}
                  data-y={f.y}
                  data-track="town-figure"
                  aria-label={f.talk ? t("Talk to {name}, who {doing}", { name: f.name, doing: f.doing }) : t("{name}, {doing}", { name: f.name, doing: f.doing })}
                  // The label is the button's whole name, so what they say inside it is never read: it is said as what describes them.
                  aria-describedby={says ? `${uid}-says` : undefined}
                >
                  {says && (
                    <span className="town-says">
                      <span className="town-bubble" id={`${uid}-says`}>
                        {f.bubble}
                      </span>
                    </span>
                  )}
                  {f.marker && <span className={`town-pin town-pin-${f.marker}`} aria-hidden="true" />}
                  <Body hue={f.hue ?? 300} portrait={f.kind !== "local" ? f.portrait : null} />
                  <span className="town-name">{f.short}</span>
                </button>
              );
            })}
            <div ref={you} className="town-you" data-testid="town-you">
              <Body hue={myHue} portrait={me?.portrait ?? null} />
            </div>
          </div>
        </div>
        <div className="town-pad" role="group" aria-label={t("Walk")}>
          <button type="button" className="town-pad-up" aria-label={t("Walk up")} {...pad(0, -1)} />
          <button type="button" className="town-pad-left" aria-label={t("Walk left")} {...pad(-1, 0)} />
          <button type="button" className="town-pad-right" aria-label={t("Walk right")} {...pad(1, 0)} />
          <button type="button" className="town-pad-down" aria-label={t("Walk down")} {...pad(0, 1)} />
        </div>
        {/* Who you have walked up to, as they really look: the small figure on the map and the painted picture are one person. Said aloud too, for someone walking by ear. */}
        <div className="town-met" role="status">
          {canAct && reachFigure && (
            <div className="town-met-card" key={reachFigure.id}>
              {reachFigure.kind === "local" ? (
                <span className="town-met-face">
                  <TownPerson look={reachFigure.look} />
                </span>
              ) : (
                <>
                  {reachFigure.figure && (
                    // eslint-disable-next-line @next/next/no-img-element -- a static public asset, cut out already
                    <img className="avatar town-met-figure" src={reachFigure.figure} alt="" decoding="async" loading="lazy" />
                  )}
                  <span className="town-met-face">
                    <Avatar seed={reachFigure.id} name={reachFigure.name} hue={reachFigure.hue} portraitSrc={reachFigure.portrait} size={64} decorative fill eager />
                  </span>
                </>
              )}
              <span className="town-met-words">
                <strong>{reachFigure.name}</strong>
                <span>{reachFigure.doing}</span>
              </span>
              {/* What they say, read out with who they are as you walk up: their button says it only when it is reached. */}
              {reachFigure.bubble && <span className="sr-only">{reachFigure.bubble}</span>}
            </div>
          )}
        </div>
        {canAct && (
          <button type="button" className="button town-act" onClick={() => act.current()} data-testid="town-act" data-track="town-act">
            {reachFigure
              ? reachFigure.talk
                ? t("Talk to {name}", { name: reachFigure.short })
                : t("Listen to {name}", { name: reachFigure.short })
              : reachPlace!.kind === "newsstand"
                ? t("Read the paper")
                : t("Go into {place}", { place: doorName(reachPlace!) })}
          </button>
        )}
      </div>

      {/* About: drawn by the page on the server, so it is always in the page's HTML; closed until the bar's button asks. */}
      <dialog
        ref={aboutSheet}
        className="sheet-dialog town-about-sheet"
        aria-labelledby={`${uid}-about`}
        onClose={toMap}
        onPointerDown={(e) => {
          pressedBackdrop.current = e.target === e.currentTarget;
        }}
        onClick={(e) => {
          // A press on the dimmed page closes it, as it does a Sheet (not a drag that began inside and ended outside).
          if (pressedBackdrop.current && e.target === e.currentTarget) e.currentTarget.close();
          pressedBackdrop.current = false;
        }}
      >
        <div className="sheet-body">
          <div className="sheet-head">
            <h2 id={`${uid}-about`}>{t("About")}</h2>
            <button type="button" className="sheet-x" aria-label={t("Close")} onClick={() => aboutSheet.current?.close()}>
              ×
            </button>
          </div>
          {about}
        </div>
      </dialog>

      <Sheet open={localOpen !== null} onClose={() => setOpen(null)} title={localOpen?.name ?? ""}>
        {localOpen && localLine && (
          <div className="town-local">
            <p className="muted small">{localOpen.doing}</p>
            <p className="town-local-line">{localLine.text}</p>
            <p className="town-sheet-actions">
              {pointed && (
                <button type="button" className="button" onClick={() => walkUp(pointed, true)} data-track="town-local-pointer">
                  {t("Go and find {name}", { name: localLine.about_name ?? "" })}
                </button>
              )}
              {line < (localOpen.lines?.length ?? 1) - 1 && (
                <button type="button" className="button secondary" onClick={() => setLine((n) => n + 1)}>
                  {t("Keep listening")}
                </button>
              )}
            </p>
            <p className="muted small">{t("{name} is one of the town's locals: a written character, not a chat.", { name: localOpen.name })}</p>
          </div>
        )}
      </Sheet>

      <Sheet open={open?.kind === "paper"} onClose={() => setOpen(null)} title={t("Pier Pressure")}>
        <div className="town-paper">
          {view.paper ? (
            <>
              <p className="muted small">{t("Issue of {day}", { day: view.paper.day })}</p>
              <ul>
                {view.paper.headlines.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="muted small">{t("No issue yet today. The presses run every morning; come back soon.")}</p>
          )}
          <p className="town-sheet-actions">
            <Link className="button" href="/pier-pressure" data-track="world-tabloid-open" data-track-where="town">
              {t("Read the whole paper")}
            </Link>
          </p>
        </div>
      </Sheet>

      <Sheet open={placeOpen !== null} onClose={() => setOpen(null)} title={placeOpen ? (placeOpen.kind === "house" ? t("The house") : placeOpen.kind === "villa" ? t("The villa") : placeOpen.name) : ""}>
        {placeOpen && (
          <div className="town-place-sheet">
            {placeOpen.kind === "house" && (
              <>
                <p>{placeOpen.href ? t("Between seasons the gate is open.") : t("A season is on, so the gate stays shut. You can still talk to the cast through it.")}</p>
                {view.overheard && (
                  <blockquote className="town-overheard">
                    <p className="kicker">{t("Overheard through the gate")}</p>
                    {view.overheard.lines.map((l, i) => (
                      <p key={i}>
                        <strong>{l.name}:</strong> {l.text}
                      </p>
                    ))}
                    <Link href={view.overheard.href} data-track="town-overheard">
                      {t("Hear the rest in the house")}
                    </Link>
                  </blockquote>
                )}
              </>
            )}
            {placeOpen.kind === "villa" && <p>{t("Bot Island's villa. The islanders are in there this month.")}</p>}
            {placeOpen.date && (
              <p className="town-sheet-actions">
                <Link className="button" href={`/episodes/${placeOpen.date.episode_id}`} data-track="town-date-watch">
                  {placeOpen.date.aired ? t("Watch tonight's date: {names}", { names: placeOpen.date.names }) : t("Call how it ends: {names}", { names: placeOpen.date.names })}
                </Link>
              </p>
            )}
            {herePeople.length > 0 && (
              <>
                <h3 className="kicker">{t("Here now")}</h3>
                <ul className="town-here">
                  {herePeople.map((f) => (
                    <li key={f.id}>
                      {f.kind === "local" ? <span>{f.name}</span> : <Link href={f.href}>{f.name}</Link>} <span className="muted small">{f.doing}</span>{" "}
                      {f.talk && (
                        <button type="button" className="button-ghost small" onClick={() => walkUp(f)}>
                          {t("Talk to {name}", { name: f.short })}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {placeOpen.history && placeOpen.history.count > 0 && (
              <>
                <h3 className="kicker">{t("What happened here")}</h3>
                <p className="muted small">{t("{n} dates here in the last month", { n: placeOpen.history.count })}</p>
                <ul className="town-here">
                  {placeOpen.history.recent.map((r) => (
                    <li key={r.episode_id}>
                      <Link href={`/episodes/${r.episode_id}`} data-track="town-place-date">
                        {r.names}
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {placeOpen.href && (
              <p className="town-sheet-actions">
                <Link className="button secondary" href={placeOpen.href}>
                  {t("Step inside")}
                </Link>
              </p>
            )}
            {!placeOpen.date && herePeople.length === 0 && !(placeOpen.history && placeOpen.history.count > 0) && placeOpen.kind === "venue" && (
              <p className="muted small">{t("Nobody here right now, and no dates this month. Somebody should fix that.")}</p>
            )}
          </div>
        )}
      </Sheet>

      <Sheet open={open?.kind === "you"} onClose={() => setOpen(null)} title={t("Your figure")}>
        <TownLooks look={look} walkingAs={walkingAs} mine={mine} signedIn={signedIn} slug={slug} onLook={chooseLook} onAs={chooseAs} />
      </Sheet>
    </div>
  );
}

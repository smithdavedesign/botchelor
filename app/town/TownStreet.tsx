"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import Link from "next/link";
import Avatar from "@/app/Avatar";
import { useLocale, useT } from "@/app/I18nProvider";
import Sheet from "@/app/Sheet";
import { queueEvent } from "@/app/engagement";
import { useOverlay } from "@/app/useOverlay";
import type { CrisisResources } from "@/lib/crisis";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { shortName } from "@/lib/names";
import { TOWN_LOOKS, townPhase } from "@/lib/town-shared";
import type { TownWorldView, WorldFigure, WorldPlaceView } from "@/lib/town-now";
import { aboutDot, foldLater, listedInAbout, nextHi, type Hi, type News } from "@/lib/town-news";
import { okJson } from "@/lib/ok-json";
import { soft } from "@/lib/soft";
import { TOWN_SIGNS, doorLabel, layNames, placeWords, signLetter, wordsBetween, type ScreenBox } from "@/lib/town-signs";
import { JOURNAL_KEY, journalForget, journalMeet, readJournal, type JournalEntry } from "@/lib/town-journal";
import { TELESCOPE, TOKEN_KEY, TOKEN_STORY, readToken, tokenDone, tokenLook, tokenMeet, tokenNext, tokenSpeaker, type TokenState } from "@/lib/town-last-token";
import { roomOfVenue, roomSize } from "@/lib/town-rooms";
import { STANDING, footfallOn, mixFor, walkOn } from "@/lib/town-sound";
import type { Look } from "@/lib/town-sprite";
import { HALF_BODY, TILE, UNDER_FEET, centreOf, districtAt, letterScale, padLift, padPoints, padPress, tileOf, viewScale, type Front, type Over, type PadHold } from "@/lib/town-walk";
import { createGame, type GameHandle, type GameWorld, type Reach, type Speech } from "./TownGame";
import type { TownSoundHandle } from "./TownSound";
import type { Board, Picture, WorldSceneHandle, YouLook } from "./TownWorldScene";
import Cabinet from "./Cabinet";
import TownChat from "./TownChat";
import TownJournal from "./TownJournal";
import TownLooks, { TownPerson } from "./TownLooks";
import TownPanel from "./TownPanel";

export type TownMe = { id: string; name: string; portrait: string | null; hue: number | null; /** How they look as a small figure on the map. */ look: Look };

const LOOK_KEY = "bz_town_look";
const AS_KEY = "bz_town_as";

/** Set once a plan member has been greeted by name on this tab's visit (sessionStorage). */
const HI_KEY = "bz_town_hi";

/** Where you last stood, kept on this device only, so coming back to a neighbourhood puts you where you were. */
const AT_KEY = "bz_town_at";

/** "1" once the visitor has turned the town's sound on, kept on this device: the town is silent until somebody asks. */
const SOUND_KEY = "bz_town_sound";

/**
 * What carries the sound (an AudioContext, the browser's own): one for the page, made the first time the sound is
 * wanted and never before. Made here and not by the sound's code (TownSound.ts), because that is only loaded after the
 * press, and some browsers let sound start only from inside the press that asked for it. Null where a browser has none.
 */
let carrier: AudioContext | null = null;

function soundCarrier(): AudioContext | null {
  if (carrier || !("AudioContext" in window)) return carrier;

  try {
    carrier = new AudioContext();
  } catch {
    carrier = null;
  }

  return carrier;
}

/** A room's mat as a door (TownGame's doors): standing on it, the action button takes you back out onto the street. */
const ROOM_OUT = "room:out";

/** The floor in front of a room's lit cabinet, as a door: standing there, the action button plays it. */
const ROOM_CABINET = "room:cabinet";

/** The floor in front of the coin telescope on the Heights, as a door: standing there, the action button looks through it. */
const THING_TELESCOPE = "thing:telescope";

/** Kept on this device only (the journal, The Last Token): nothing of it is posted. */
const keep = (key: string, value: unknown): void => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage blocked: kept for this page only */
  }
};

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

/**
 * A window as narrow as a phone held upright. Nothing new comes up under its bar: the day's news is one line in the slot
 * above the pad that the first-run hint leaves at your first step (today's story first, then each notice), and today's
 * story opens from the foot, over the pad, never over you. app/ux/town.css lays it out by this same query.
 */
const NARROW = "(width < 560px)";

/** How long a line of the day's news stays up before it folds away by itself into a dot on the bar's button for it, in ms. */
const NEWS_FOR = 8000;

/** The least the map has to be wide, in CSS pixels, for the story to open by itself: its card, and beside it the action button with the card of who you have walked up to. */
const STORY_ROOM = 800;

/** Kept clear between the top of what somebody says and whatever is above it, in CSS pixels. */
const SAY_GAP = 6;

/**
 * A window worked with a mouse or a trackpad and no touch screen: a laptop's or a desk's, which shows more of the town
 * when it is wide (lib/town-walk.ts viewScale). A touch laptop counts as a touch screen.
 */
const FINE = "(pointer: fine)";
const TOUCH = "(any-pointer: coarse)";

/**
 * What can stand across the middle of the map's foot, where you stand: the first-run hint (its box on a small screen, the
 * hint by itself on a wide one), the line of the day's news that takes its slot on a phone, the card of who you have
 * walked up to and, in a big window, their figure standing up out of it, its head about a hundred pixels above the card's
 * own box; the action button, and a touch screen's pad. Room made for what somebody says never stands you under any of
 * it. On a phone today's story opens there too (NARROW): the page counts it while it is open.
 */
const AT_FOOT = ".town-tips, .town-hint, .town-news, .town-met-card, .town-met-figure, .town-act, .town-pad button";

/**
 * What lies over the map that no name under somebody's feet is left under (lib/town-signs.ts layNames): the bar, the
 * cards under it, and all that stands across the map's foot. A name there goes over its owner's head, or fades: under
 * the pad's up arrow or the first-run hint it was hidden, with the room over their head free.
 */
const GLASS = `.town-hud-left, .town-hud-right, .town-card, ${AT_FOOT}`;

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
  | { kind: "cabinet" }
  | { kind: "journal" }
  // What you see through the coin telescope (lib/town-last-token.ts): the show's English, like what people say.
  | { kind: "note"; title: string; text: string }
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
  journal: [".##########.", ".#..#.....#.", ".#..#.###.#.", ".#..#.....#.", ".#..#.###.#.", ".#..#.....#.", ".#..#.###.#.", ".#..#.....#.", ".#..#.....#.", ".##########.", "............"],
  sound: ["............", ".....#......", "....##...#..", "...###....#.", "######.#..#.", "######..#.#.", "######..#.#.", "######.#..#.", "...###....#.", "....##...#..", ".....#......"],
  mute: ["............", ".....#......", "....##......", "...###......", "######.#...#", "######..#.#.", "######...#..", "######..#.#.", "...###.#...#", "....##......", ".....#......"],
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

/**
 * The town as somebody walking as one of their own characters sees it: without that character's own figure, where they
 * live or work in town or are out tonight. They are you, walking about; a second of them stood at their place, to be
 * walked up to and told about themselves.
 */
export const withoutYou = (v: TownWorldView, walkingAs: string | null): TownWorldView =>
  walkingAs && v.figures.some((f) => f.id === walkingAs) ? { ...v, figures: v.figures.filter((f) => f.id !== walkingAs) } : v;

/** A place's picture on the map (lib/town-walk.ts Front), from the box the picture draws it in; null before the picture is up. */
const frontOf = (p: WorldPlaceView, pictures: Readonly<Record<string, Picture>>): Front | null => {
  const f = pictures[p.key];

  return f ? { left: p.tx * TILE + f.x, right: p.tx * TILE + f.x + f.w, top: p.ty * TILE + f.y } : null;
};

/** What the street you arrive in is about: of its places, the one nearest the way in that isn't the newsstand (in the Heights, the House). */
const sightOf = (v: TownWorldView, pictures: Readonly<Record<string, Picture>>): Front | null => {
  const off = (p: WorldPlaceView) => Math.hypot(p.door.tx - v.spawn.tx, p.door.ty - v.spawn.ty);
  const best = v.places.filter((p) => p.slug === v.slug && p.kind !== "newsstand").sort((a, b) => off(a) - off(b))[0];

  return best ? frontOf(best, pictures) : null;
};

/**
 * The town as the loop needs it. `pictures` are the buildings' pictures (TownWorldScene's fronts), for the camera to look
 * up at; `arrived`, whether you came in by the street's way in, not back where you last stood: only then does the first
 * camera look up at what the street is about.
 */
/**
 * The town as the loop has it. `scope`: The Last Token is on its telescope step, so the floor in front of the telescope
 * is a door to stand on; any other time it is road like the rest, with no doorstep camera (TownGame doorCamera) on it.
 */
const gameWorld = (v: TownWorldView, pictures: Readonly<Record<string, Picture>> = {}, arrived = false, scope = false): GameWorld => ({
  map: v.map,
  people: v.figures.map((f) => ({ id: f.id, x: f.x, y: f.y, tx: f.tx, ty: f.ty, inside: f.inside, stroll: f.stroll })),
  mood: { phase: v.phase, weather: v.weather },
  doors: v.room
    ? [{ key: ROOM_OUT, tx: v.room.mat.tx, ty: v.room.mat.ty, front: null, toward: "down" as const }, ...(v.room.cabinet ? [{ key: ROOM_CABINET, tx: v.room.cabinet.front.tx, ty: v.room.cabinet.front.ty, front: null }] : [])]
    : [
        ...v.places.map((p) => ({ key: p.key, tx: p.door.tx, ty: p.door.ty, front: frontOf(p, pictures) })),
        ...(scope ? v.map.decor.filter((d) => d.kind === TELESCOPE).map((d) => ({ key: THING_TELESCOPE, tx: d.tx, ty: d.ty + d.h, front: null })) : []),
      ],
  greeter: greeterOf(v),
  sight: arrived ? sightOf(v, pictures) : null,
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
 *
 * `find` walks straight up to someone (?find=); `findFromStory` (?story=1) says the day's story sent the visitor to
 * them, so the chat opens on asking about it. A visitor from /meet/<who> is sent to find someone with no story.
 */
export default function TownStreet({
  initial,
  pinned,
  mine,
  member = false,
  signedIn,
  find,
  findFromStory = false,
  back = false,
  help,
  helpAgain,
  about,
}: {
  initial: TownWorldView;
  pinned: boolean;
  mine: TownMe[];
  /** On the companion plan: the first local you walk up to on a visit greets the character you walk as by name. */
  member?: boolean;
  signedIn: boolean;
  find: string | null;
  findFromStory?: boolean;
  /** Back out of a room onto its doorstep (the page's ?at=): you start there, not where you last stood. */
  back?: boolean;
  help: CrisisResources;
  /** What a chat paused a second time within a day shows (lib/crisis.ts CRISIS_RESOURCES_AGAIN). */
  helpAgain: CrisisResources;
  about: ReactNode;
}) {
  const t = useT();
  const locale = useLocale();
  const uid = useId();
  /** The town as the server laid it out, at the visitor's own hour once that has come. */
  const [laidOut, setLaidOut] = useState(initial);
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
  /** A window as narrow as a phone held upright (NARROW). */
  const [narrow, setNarrow] = useState(false);
  /** The day's news a phone's one line has folded away by itself on this visit, into a dot on the bar's button for each. */
  const [folded, setFolded] = useState<News[]>([]);
  /** The line of news opened to be read whole. */
  const [whole, setWhole] = useState<News | null>(null);
  /** The notices About listed when it was last opened: read, whether they had folded into its dot by then or not. */
  const [readInAbout, setReadInAbout] = useState<News[]>([]);
  /**
   * Who was speaking when today's story was opened by hand, where its card hangs under the bar: they are hushed while it
   * is open, as it was asked for over them. Anyone who speaks after has the card step aside instead.
   */
  const [hush, setHush] = useState<string | null>(null);
  /** The action button's words are wider than its corner beside a phone's pad: it takes a row of its own above the pad. */
  const [longFor, setLongFor] = useState<string | null>(null);
  const [canFull, setCanFull] = useState(false);
  const [full, setFull] = useState(false);
  /** The town's sound (TownSound.ts): off until the visitor turns it on, and then on again next time. */
  const [sound, setSound] = useState(false);
  /** The sound was on from last time and you came in by a door: its bell rings once, as the page opens. */
  const ringIn = useRef(false);
  /** Somebody has pressed Tab since the page opened: from then on the map shows when it has focus (below). */
  const [tabbed, setTabbed] = useState(false);
  const [look, setLook] = useState<string>(TOWN_LOOKS[0].id);
  const [walkingAs, setWalkingAs] = useState<string | null>(null);
  /** The local who greeted you by name this visit, and whether you're still beside them (member). */
  const [hi, setHi] = useState<Hi>(null);
  /** The town as you see it: everything the page, the loop and the picture are given, all without a second you in it. */
  const view = useMemo(() => withoutYou(laidOut, walkingAs), [laidOut, walkingAs]);
  const [readPaper, setReadPaper] = useState(false);
  const [talked, setTalked] = useState<string[]>([]);
  /** Everyone you have walked up to (lib/town-journal.ts), and how far The Last Token has gone (lib/town-last-token.ts): this device only. */
  const [journal, setJournal] = useState<readonly JournalEntry[]>([]);
  const [token, setToken] = useState<TokenState>({ done: 0 });
  /** The Last Token's step as somebody just said it, over their head while you stand by them. */
  const [tokenSaid, setTokenSaid] = useState<{ id: string; line: string } | null>(null);
  const reached = useRef<string | null>(null);
  /** Whether The Last Token is on its telescope step, for the loop's doors (gameWorld). */
  const scope = tokenNext(token)?.who === TELESCOPE;
  const scopeNow = useRef(scope);
  scopeNow.current = scope;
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
  const storyButton = useRef<HTMLButtonElement>(null);
  const aboutButton = useRef<HTMLButtonElement>(null);
  const actButton = useRef<HTMLButtonElement>(null);
  /**
   * What last had focus in the day's news (today's story, the notices, a phone's line of news) and the bar's button that
   * holds it, to take focus when the stylesheet or the page puts it away (below).
   */
  const lastFocus = useRef<{ el: HTMLElement; home: "story" | "about" } | null>(null);
  const pressedBackdrop = useRef(false);
  const game = useRef<GameHandle | null>(null);
  const scene = useRef<WorldSceneHandle | null>(null);
  const lookNow = useRef<YouLook>(TOWN_LOOKS[0].id);
  const viewNow = useRef(initial);
  const kNow = useRef(1);
  const insetNow = useRef(0);
  const speechNow = useRef<Speech | null>(null);
  /** What lies over the view, as the loop was last told (its setRoom). */
  const roomNow = useRef<{ ceiling: number; over: Over[] }>({ ceiling: 0, over: [] });
  /** The buildings' pictures (TownWorldScene's fronts), once the picture is up; and whether you came in by the street's way in. */
  const picturesNow = useRef<Readonly<Record<string, Picture>>>({});
  const arrivedNow = useRef(false);
  /** In a room, its size: the map zooms in until it fills the window (lib/town-walk.ts viewScale). */
  const fit = useRef(initial.room ? roomSize(initial.room.id) : undefined);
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
    // The time of day the visitor sees the town at: their own clock's, unless the address pins one (?t=). Before
    // 2027-01-01 this sent the hour the page was first laid out for, the evening for nearly everybody.
    const local = townPhase(new Date().getHours());

    queueEvent("town_open", { street: slug, phase: pinned ? initial.phase : local });

    try {
      const l = localStorage.getItem(LOOK_KEY);

      if (l && l.length <= 24) setLook(l);
      const as = localStorage.getItem(AS_KEY);

      if (as && mine.some((c) => c.id === as)) setWalkingAs(as);
      setJournal(readJournal(localStorage.getItem(JOURNAL_KEY)));
      setToken(readToken(localStorage.getItem(TOKEN_KEY)));

      if (localStorage.getItem(SOUND_KEY) === "1") {
        ringIn.current = !!initial.room || back;
        setSound(true);
      }
    } catch {
      /* storage blocked: the default look */
    }

    if (pinned || local === initial.phase) {
      setSettled(true);

      return;
    }

    let gone = false;
    void (async () => {
      try {
        const v = (await okJson(await fetch(`/api/town/${slug}?phase=${local}${initial.room ? `&room=${initial.room.id}` : ""}`))) as TownWorldView | null;

        if (!gone && v && Array.isArray(v.figures)) setLaidOut(v);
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
      setK(viewScale(host.clientWidth, host.clientHeight, density, window.matchMedia(FINE).matches && !window.matchMedia(TOUCH).matches, fit.current));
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
    const thin = window.matchMedia(NARROW);

    const read = () => {
      setRoomy(screen.matches);
      setNarrow(thin.matches);
    };

    read();
    screen.addEventListener("change", read);
    thin.addEventListener("change", read);

    return () => {
      screen.removeEventListener("change", read);
      thin.removeEventListener("change", read);
    };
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
    // It lists the day's notices at its top, whole: they are read, those yet to fold into its dot too.
    setReadInAbout(listedInAbout(view));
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

  /**
   * The sound on or off, kept for next time. What carries it is opened here, inside the press (soundCarrier says why).
   * `bar` is the bar's button when it was pressed there: pressed with the keyboard it has the keys, and hands them back
   * to the map; a mouse leaves them where they were (the chat beside the map).
   */
  function toggleSound(bar?: HTMLElement) {
    const on = !sound;

    ringIn.current = false;

    if (on) void soundCarrier()?.resume().catch(soft("town: sound"));
    setSound(on);

    try {
      if (on) localStorage.setItem(SOUND_KEY, "1");
      else localStorage.removeItem(SOUND_KEY);
    } catch {
      /* storage blocked: on for this visit */
    }

    if (bar && document.activeElement === bar) toMap();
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
    arrivedNow.current = true;

    try {
      // In a room you start on its mat, and back out of one on its doorstep: only a street you come back to by itself
      // puts you where you last stood.
      const saved = find || back || initial.room ? null : (JSON.parse(localStorage.getItem(AT_KEY) ?? "null") as { x?: unknown; y?: unknown; slug?: unknown; map?: unknown } | null);

      if (saved && saved.map === mapSize(initial) && saved.slug === initial.slug && typeof saved.x === "number" && typeof saved.y === "number") {
        start = { x: saved.x, y: saved.y };
        arrivedNow.current = false;
      }
    } catch {
      /* nothing kept: the newsstand */
    }

    // What lies over the map's edges, read off its box now: the page's own measure of it is still a render away, and a
    // loop told only then opened as if a phone's pad took no room, and slid the map to its place.
    const lies = pastOf(ground.current);

    const g = createGame({
      stage: scroller,
      you: me,
      world: gameWorld(viewNow.current, picturesNow.current, arrivedNow.current, scopeNow.current),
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

        if (viewNow.current.room) return;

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
    // Who is speaking, and what lies over the view, were measured before there was a loop to tell.
    g.setSpeech(speechNow.current);
    g.setRoom(roomNow.current);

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
        // The buildings' pictures, for the camera to look up at: the street's best one as you arrive, a front on its doorstep.
        picturesNow.current = handle.fronts();
        game.current?.setWorld(gameWorld(viewNow.current, picturesNow.current, arrivedNow.current, scopeNow.current));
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

  // The sound (TownSound.ts), loaded when somebody turns it on and never before. Each frame it is told what is heard
  // from where the loop has you (lib/town-sound.ts mixFor, only when that changes) and when a foot of yours comes down.
  // It reads the loop and never writes to it: with the sound broken or off, the town is the same town.
  useEffect(() => {
    if (!sound) return;
    let handle: TownSoundHandle | null = null;
    let dead = false;
    let raf = 0;
    let last = 0;
    let at: { x: number; y: number } | null = null;
    let gait = STANDING;
    let heard = "";

    const listen = (now: number) => {
      raf = requestAnimationFrame(listen);
      const s = game.current?.state();

      if (!s || !handle) return;
      const v = viewNow.current;
      const { tx, ty } = tileOf(s.x, s.y);
      const here = `${tx},${ty},${v.phase},${v.weather}`;

      if (here !== heard) {
        heard = here;
        handle.setMix(mixFor({ phase: v.phase, weather: v.weather, map: v.map, decor: v.map.decor, tx, ty, indoors: !!v.room }));
      }

      const walked = at ? Math.hypot(s.x - at.x, s.y - at.y) : 0;
      const stride = walkOn(gait, walked, last ? (now - last) / 1000 : 0);

      last = now;
      at = { x: s.x, y: s.y };
      gait = stride.gait;

      if (stride.steps) handle.footfall(footfallOn(v.map.grid[ty]?.[tx] ?? ""));
    };

    // If the sound's code doesn't load (offline, a deploy in between) the town is as it was, and the button goes back to off.
    import("./TownSound")
      .then((m) => m.startTownSound, soft("town: sound", null))
      .then((start) => {
        if (dead) return;
        const ctx = soundCarrier();

        handle = start && ctx ? start(ctx) : null;

        // A browser that can't make sound: off as well.
        if (!handle) return setSound(false);

        if (ringIn.current) handle.door();
        ringIn.current = false;
        raf = requestAnimationFrame(listen);
      });

    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      handle?.stop();
    };
  }, [sound]);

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
    game.current?.setWorld(gameWorld(view, picturesNow.current, arrivedNow.current, scopeNow.current));

    if (!scene.current) return;
    scene.current.setView(view);
    setBoards(scene.current.boards());
  }, [view]);
  // Sent here to find someone (the story thread, back from signing up, a clip's /meet/<who>): straight up to them, once
  // the town is at the hour it stays at. At another hour they are somewhere else. From the story only when it says so.
  useEffect(() => {
    const sought = settled && find ? viewNow.current.figures.find((f) => f.id === find) : null;

    if (sought) walkUp(sought, findFromStory);
  }, [settled, find, findFromStory, walkUp]);

  const reachFigure = reach?.kind === "person" ? (view.figures.find((f) => f.id === reach.id) ?? null) : null;
  // A plan member's hello (member): the first local they walk up to this visit, walking as one of their characters,
  // greets that character by name while they're beside them, and once only (HI_KEY keeps it for the tab's visit).
  useEffect(() => {
    let greetedBefore = false;

    try {
      greetedBefore = sessionStorage.getItem(HI_KEY) !== null;
    } catch {
      /* storage blocked: greeted all the same, once in this page */
    }

    const next = nextHi(hi, { member, walkingAs: me !== null && me !== undefined, reach: reachFigure, greetedBefore });

    if (next === hi) return;

    if (next?.live) {
      try {
        sessionStorage.setItem(HI_KEY, "1");
      } catch {
        /* storage blocked */
      }
    }

    setHi(next);
  }, [hi, member, me, reachFigure]);

  // The telescope's floor becomes a door to stand on, or stops being one, as The Last Token reaches its step or leaves it.
  useEffect(() => {
    game.current?.setWorld(gameWorld(viewNow.current, picturesNow.current, arrivedNow.current, scope));
  }, [scope]);

  // Walking up to someone, once each time: they go in your journal with the first thing they said, and say The Last
  // Token's next step when it's theirs to say.
  useEffect(() => {
    const f = reachFigure;

    if (!f) {
      reached.current = null;
      setTokenSaid(null);

      return;
    }

    if (reached.current === f.id) return;
    reached.current = f.id;
    // Read mid-sentence: "the loud retro arcade", not "A loud retro arcade", and "the villa", not "The villa".
    const where = (view.room ? view.room.name : (view.places.find((p) => p.id === f.place && p.slug === f.slug)?.name ?? "")).replace(/^(An?|The) /, "the ");
    const kept = journalMeet(journal, { id: f.id, name: f.name, kind: f.kind === "local" ? "local" : "cast", where, day: new Date().toLocaleDateString("en-CA"), line: f.bubble ?? "", portrait: f.kind === "local" ? null : f.portrait, hue: f.hue ?? 300 });

    if (kept !== journal) {
      setJournal(kept);
      keep(JOURNAL_KEY, kept);
    }

    const step = tokenMeet(token, f.id, view.room?.id ?? null, view.phase);

    if (step) {
      setToken(step.state);
      keep(TOKEN_KEY, step.state);
      setTokenSaid({ id: f.id, line: step.line });
      queueEvent("town_quest_step", { step: step.n });
    }
  }, [reachFigure, journal, token, view]);

  /** What the local says: about tonight when the town is thinking of a show night, else the time of day's hello. */
  const hiLine = (name: string): string => {
    const n = view.night;

    if (n && (n.state === "soon" || n.state === "gathering")) {
      if (n.kind === "ceremony") return t("Evening, {name}! Saved you a spot at the gate.", { name });

      return n.show === "bot-island" ? t("{name}! Saved you a spot by the villa.", { name }) : t("{name}! You're coming tonight, aren't you?", { name });
    }

    return view.phase === "morning" ? t("Morning, {name}.", { name }) : view.phase === "afternoon" ? t("Afternoon, {name}.", { name }) : t("Evening, {name}.", { name });
  };

  const reachPlace = reach?.kind === "door" ? (view.places.find((p) => p.key === reach.key) ?? null) : null;
  /** Standing on a room's mat: the way back out. */
  const reachOut = reach?.kind === "door" && reach.key === ROOM_OUT && view.room ? view.room : null;
  /** In front of the arcade's lit cabinet: the action button plays Keep the Light. */
  const reachCabinet = reach?.kind === "door" && reach.key === ROOM_CABINET && view.room?.cabinet ? view.room.cabinet : null;
  /** At the door of a place you can walk into (lib/town-rooms.ts): the action button takes you in. */
  const reachRoom = reachPlace && reachPlace.kind === "venue" ? roomOfVenue(reachPlace.id) : null;
  /** In front of the coin telescope on the Heights, on The Last Token's step for it: the only time it is offered. */
  const reachTelescope = reach?.kind === "door" && reach.key === THING_TELESCOPE && !view.room && scope;
  const chat = open?.kind === "chat" ? open : null;
  // With the chat beside the map the map is still live, so there is still something to do where you stand. Nobody is
  // offered "Talk to" the one they are already talking to.
  const beside = chat !== null && chat.beside;
  const canAct = (reachFigure !== null || reachPlace !== null || reachOut !== null || reachCabinet !== null || reachTelescope) && (!open || beside) && !(chat !== null && reachFigure?.id === chat.figure.id);
  // What the action key does where you stand.
  act.current = () => {
    if (!canAct) return;

    if (reachFigure) meet(reachFigure);
    else if (reachOut) window.location.assign(`/town/${view.slug}?at=${reachOut.venue}`);
    else if (reachCabinet) setOpen({ kind: "cabinet" });
    else if (reachTelescope) lookThrough();
    else if (reachPlace && reachRoom) {
      queueEvent("town_room_enter", { room: reachRoom });
      window.location.assign(`/town/${reachPlace.slug}/in/${reachRoom}`);
    } else if (reachPlace) enter(reachPlace);
  };

  /** The coin telescope, on The Last Token's third step: the token drops into your hand. */
  function lookThrough() {
    const seen = tokenLook(token);

    if (!seen) return;
    setToken(seen.state);
    keep(TOKEN_KEY, seen.state);
    queueEvent("town_quest_step", { step: seen.n });
    setOpen({ kind: "note", title: t("The coin telescope"), text: seen.line });
  }

  /** Whoever says The Last Token's next step, where you are, and the telescope when it's the telescope's: a token over them. */
  const tokenFor = tokenSpeaker(token, view.figures.map((f) => f.id), view.room?.id ?? null);
  const telescope = !view.room && scope ? (view.map.decor.find((d) => d.kind === TELESCOPE) ?? null) : null;
  const quest = view.quest;
  const questFigure = quest ? view.figures.find((f) => f.id === quest.character_id && f.talk) : null;
  const questTalked = quest ? talked.includes(quest.character_id) : false;
  const weatherWords: Record<string, string> = { clear: t("Clear skies"), rain: t("Raining"), fog: t("Sea fog"), wind: t("Windy"), storm: t("Storm") };
  const phaseWords: Record<string, string> = { morning: t("Morning"), afternoon: t("Afternoon"), evening: t("Evening"), late: t("Late") };
  // One bubble at a time: whoever you've walked up to, or (before you move) the one who greets you. Not the one you are
  // talking to: with the chat beside the map, what they have to say is in there.
  const saying = (reachFigure && (reachFigure.bubble || tokenSaid?.id === reachFigure.id) ? reachFigure : !moved ? greeterOf(view) : null)?.id ?? null;
  // The Last Token's step is said over their head all the same: it isn't in the chat.
  const speaker = saying === chat?.figure.id && tokenSaid?.id !== saying ? null : saying;
  /**
   * What somebody says over their head. Whoever greets you says the time of day's line in the visitor's language
   * (lib/town-now.ts HELLOS); in another language they say it instead of their own line, which is the show's English,
   * until your first step. A plan member's hello by name (hiLine) comes before both, while they're beside that local.
   */
  const bubbleOf = (f: WorldFigure): string | null => (tokenSaid?.id === f.id ? tokenSaid.line : f.id === hi?.id && hi.live && me ? hiLine(shortName(me.name)) : f.greets && view.hello && (f.bubble === view.hello || (!moved && locale !== DEFAULT_LOCALE)) ? t(view.hello) : f.bubble);
  const speaking = speaker ? view.figures.find((f) => f.id === speaker) : undefined;
  const speakerX = speaking?.x ?? null;
  const speakerY = speaking?.y ?? null;
  /** Whose card is up over the action button: who you have walked up to. */
  const met = canAct && reachFigure ? reachFigure.id : null;
  // What lies over the view, for the camera (TownGame's setRoom): the bar across its top, and what stands across its
  // foot, where your feet keep clear of it: the first-run hint until your first step (`moved`), the card of who you have
  // walked up to (`met`), the action button (`canAct`, on a doorstep too), the pad, today's story in its corner, and on a
  // phone the line of news and today's story opened from the foot. Measured again whenever any of it changes size, and
  // when the window turns into a phone on its side or back.
  useLayoutEffect(() => {
    const world = ground.current;

    if (!world) return;
    const sideways = window.matchMedia(SIDEWAYS);
    const thin = window.matchMedia(NARROW);

    const roomOf = () => {
      const edges = frame.current?.getBoundingClientRect();

      if (!edges) return;
      const bar = root.current?.querySelector(".town-hud")?.getBoundingClientRect();
      // Measured up from the foot of what the panels leave (above a phone's pad).
      const foot = edges.bottom - pastOf(world).foot;
      const low = thin.matches && questCard.current ? [questCard.current] : [];

      const over = [...(root.current?.querySelectorAll<HTMLElement>(AT_FOOT) ?? []), ...low]
        .map((el) => el.getBoundingClientRect())
        .filter((b) => b.width > 0 && b.height > 0)
        .map((b) => ({ left: b.left - edges.left, right: b.right - edges.left, rise: foot - b.top }));

      // A phone on its side has the words come up beside the bar, between its two halves: app/ux/town.css keeps them
      // there by the same query, asked of the same window.
      roomNow.current = { ceiling: bar ? (sideways.matches ? bar.top : bar.bottom) - edges.top : 0, over };
      game.current?.setRoom(roomNow.current);
    };

    roomOf();
    const sized = typeof ResizeObserver === "function" ? new ResizeObserver(roomOf) : null;

    for (const el of root.current?.querySelectorAll<HTMLElement>(`${AT_FOOT}, .town-hud`) ?? []) sized?.observe(el);

    if (questCard.current) sized?.observe(questCard.current);
    sideways.addEventListener("change", roomOf);
    thin.addEventListener("change", roomOf);

    return () => {
      sized?.disconnect();
      sideways.removeEventListener("change", roomOf);
      thin.removeEventListener("change", roomOf);
    };
  }, [k, letter, drawn, past, inset, met, canAct, moved, view, story, roomy, width, narrow, folded, closed, whole]);
  // What somebody says has to be read whole, and lie on no sign board's letters. It slides along its rail (the tail stays
  // over the speaker's head), narrows a line at a time or widens a line at a time (lib/town-signs.ts placeWords), and the
  // loop is told how much room it then takes above their feet, the bar across the top included: its camera makes it,
  // never standing you under what stands across the foot of the view (setRoom, above). And a place's marker that lies
  // under the words steps aside for them.
  useLayoutEffect(() => {
    const world = ground.current;
    const bubble = speakerY === null ? null : world?.querySelector<HTMLElement>(".town-bubble");
    const rail = bubble?.parentElement;

    if (!world || !bubble || !rail || speakerX === null || speakerY === null) {
      speechNow.current = null;
      game.current?.setSpeech(null);
      setCovered(NOBODY);

      return;
    }

    const sideways = window.matchMedia(SIDEWAYS);

    const tell = () => {
      // As the stylesheet lays it out, to start from.
      rail.style.removeProperty("--town-says");
      rail.style.removeProperty("--town-shift");
      rail.style.removeProperty("--town-lift");
      rail.removeAttribute("data-under");
      let says = bubble.getBoundingClientRect();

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
      const ceiling = bar ? (sideways.matches ? bar.top : bar.bottom) - top : 0;
      const feet = world.getBoundingClientRect().top + speakerY * k;
      const them = bubble.closest<HTMLElement>(".town-figure")?.getBoundingClientRect();
      const me = you.current?.getBoundingClientRect();

      if (edges && them && me) {
        // How far the camera could still raise everyone (lib/town-walk.ts raiseFor): to the map's top, or until your
        // feet come to whatever stands across the view's foot where you are.
        const foot = edges.bottom - pastOf(world).foot;
        let floor = (TILE / 2) * k;

        for (const b of roomNow.current.over) if (b.left < me.left - edges.left + HALF_BODY * k && b.right > me.left - edges.left - HALF_BODY * k) floor = Math.max(floor, b.rise + UNDER_FEET * k);
        const raise = Math.max(0, Math.min(stage.current?.scrollTop ?? 0, foot - floor - me.top));
        const space = 0.75 * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);
        const art = (TILE / 16) * k;
        // Inside the window and inside the map's box, which cuts off whatever is past its sides: narrower where it is, kept
        // off its edge by their outline's art pixel and one more.
        const { left, right } = wordsBetween(edges, world.getBoundingClientRect(), inset, space, 2 * art);
        // The widest the stylesheet would have them first, then a line more at a time, then a line fewer.
        const widest = parseFloat(getComputedStyle(bubble).maxWidth) || says.width;
        const widths = [widest, widest * 0.84, widest * 0.7, widest * 0.58, widest * 1.3, widest * 1.65, right - left].filter((w, i, all) => w >= 60 * letter && w <= right - left && all.indexOf(w) === i);

        const tries = widths.map((width) => {
          rail.style.setProperty("--town-says", `${width}px`);
          const r = bubble.getBoundingClientRect();

          return { width, w: r.width, h: r.height };
        });

        // Every sign board's letters on the screen, or coming onto it as the camera raises them.
        const boards: ScreenBox[] = [...world.querySelectorAll<HTMLElement>(".town-sign.is-board > span")]
          .map((el) => el.getBoundingClientRect())
          .filter((b) => b.width > 0 && b.right > edges.left && b.left < edges.right && b.bottom > edges.top - raise && b.top < edges.bottom);

        // Hung under their feet, its tail turned up: never on the bar, a card or the story, or what stands across the
        // view's foot, which would hide them; on you only where nothing else can be read whole.
        const mine = { left: me.left - HALF_BODY * k, right: me.left + HALF_BODY * k, top: me.top - 36 * art, bottom: me.top + 2 * art };
        const keep: ScreenBox[] = [...(root.current?.querySelectorAll<HTMLElement>(`${AT_FOOT}, .town-hud-left, .town-hud-right, .town-card, .town-quest, .town-notice`) ?? [])].map((el) => el.getBoundingClientRect()).filter((b) => b.width > 0 && b.height > 0);
        const hang = { top: them.bottom + 4 * art, bottom: foot, keep, you: mine };
        // A line higher, the tail drawn out to their head.
        const lift = parseFloat(getComputedStyle(bubble).lineHeight) || 0;
        const pick = placeWords({ tries, tail: (them.left + them.right) / 2, margin: 6 * art, left, right, foot: says.bottom, top: top + ceiling + SAY_GAP - raise, boards, lift, under: hang });

        if (pick.width !== widest && pick.width > 0) rail.style.setProperty("--town-says", `${pick.width}px`);
        else rail.style.removeProperty("--town-says");

        if (pick.shift) rail.style.setProperty("--town-shift", `${pick.shift}px`);

        if (pick.lift) rail.style.setProperty("--town-lift", `${pick.lift}px`);

        if (pick.under) rail.setAttribute("data-under", "");
        says = bubble.getBoundingClientRect();
      }

      // Under their feet, the words need no room over their head: only the speaker does.
      const head = rail.hasAttribute("data-under") && them ? them.top : says.top;
      speechNow.current = { x: speakerX, y: speakerY, above: feet - head + ceiling + SAY_GAP };
      game.current?.setSpeech(speechNow.current);
      // The words slide sideways to stay in the window, so a marker a tile to either side counts as under them too.
      const under = [...world.querySelectorAll<HTMLElement>(".town-marker")].filter((m) => overlap(says, m.getBoundingClientRect(), TILE * k)).map((m) => m.closest<HTMLElement>("[data-key]")?.dataset.key ?? "");
      setCovered((was) => (was.length === under.length && was.every((key, i) => key === under[i]) ? was : under));
    };

    tell();
    // Again whenever any of it changes size (a font arriving, another hour's words), when the window turns into a phone
    // on its side or back, and once the camera has come to rest: at the window's side the words stay in it, so where they
    // are against the boards changes with where it looks.
    const sized = typeof ResizeObserver === "function" ? new ResizeObserver(tell) : null;
    sized?.observe(bubble);

    for (const over of root.current?.querySelectorAll<HTMLElement>(AT_FOOT) ?? []) sized?.observe(over);
    sideways.addEventListener("change", tell);
    const scroller = stage.current;
    let rest = 0;

    const onScroll = () => {
      window.clearTimeout(rest);
      rest = window.setTimeout(tell, 160);
    };

    scroller?.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      sized?.disconnect();
      sideways.removeEventListener("change", tell);
      scroller?.removeEventListener("scroll", onScroll);
      window.clearTimeout(rest);
    };
  }, [speaker, speakerX, speakerY, k, letter, drawn, past, inset, met, canAct, moved, view, boards, story, hush, narrow]);
  // The names under people's feet, laid out after the people (lib/town-signs.ts layNames): over the head of their owner,
  // or faded out, where they would lie on somebody standing nearer, on a nearer person's name, or under what lies over
  // the map (GLASS); shown only while their owner's feet are on the screen. Looked at each frame the camera, you, what
  // lies over the map, or the end of somebody's stroll (`data-strolls`, app/town/TownGame.ts) has moved, and written as
  // `data-name` on each person's button (app/ux/town.css).
  useEffect(() => {
    const world = ground.current;

    if (!world || !drawn) return;
    let raf = 0;
    let seen = "";

    const lay = () => {
      raf = requestAnimationFrame(lay);
      const edges = frame.current?.getBoundingClientRect();
      const me = you.current?.getBoundingClientRect();
      const scroller = stage.current;

      if (!edges || !me || !scroller) return;
      const glassEls = [...(root.current?.querySelectorAll<HTMLElement>(GLASS) ?? [])];
      const glass = glassEls.map((el) => el.getBoundingClientRect()).filter((b) => b.width > 0 && b.height > 0);
      const words = [...world.querySelectorAll<HTMLElement>(".town-bubble")].map((el) => el.getBoundingClientRect());
      const hung = world.querySelector(".town-says[data-under]") !== null;
      const now = `${scroller.scrollLeft},${scroller.scrollTop},${me.left},${me.top},${hung},${[...glass, ...words].map((b) => `${b.left},${b.top},${b.right},${b.bottom}`).join(";")},${scroller.dataset.strolls ?? ""}`;

      if (now === seen) return;
      seen = now;
      const art = (TILE / 16) * k;
      const figures = [...world.querySelectorAll<HTMLElement>(".town-figure")];

      const people = figures.map((el) => {
        const body = el.getBoundingClientRect();
        const name = el.querySelector<HTMLElement>(".town-name")?.getBoundingClientRect();

        // Words hung under the speaker's feet leave their head free for their name.
        return { body, feet: body.bottom - 2 * art, w: name?.width ?? 0, h: name?.height ?? 0, gap: letter, near: el.classList.contains("is-near"), speaking: el.querySelector(".town-says:not([data-under])") !== null };
      });

      const mine = { body: { left: me.left - HALF_BODY * k, right: me.left + HALF_BODY * k, top: me.top - 36 * art, bottom: me.top + 2 * art }, feet: me.top };
      const where = layNames(people, { screen: { left: edges.left, top: edges.top, right: edges.right - inset, bottom: edges.bottom }, glass, words, others: [mine], apart: 3.5 });
      figures.forEach((el, i) => {
        const was = el.dataset.name ?? "down";

        if (was !== where[i]) el.dataset.name = where[i];
      });
    };

    raf = requestAnimationFrame(lay);

    return () => cancelAnimationFrame(raf);
  }, [drawn, view, k, letter, inset, speaker, reach, met]);
  const placeOpen = open?.kind === "place" ? open.place : null;
  const herePeople = placeOpen ? view.figures.filter((f) => f.place === placeOpen.id && f.slug === placeOpen.slug) : [];
  const localOpen = open?.kind === "local" ? open.figure : null;
  const localLine = localOpen?.lines?.[Math.min(line, (localOpen.lines?.length ?? 1) - 1)] ?? null;
  const pointed = localLine?.about ? (view.figures.find((f) => f.id === localLine.about) ?? null) : null;
  const here = view.map.districts.find((d) => d.slug === district) ?? view.map.districts[0];
  const eventAt = view.event ? view.map.districts.find((d) => d.slug === view.event!.slug) : null;
  const night = view.night;
  /** Where the town has gone for a show night, when it has gone somewhere you can walk to. */
  const nightAt = night?.state === "gathering" && night.slug ? view.map.districts.find((d) => d.slug === night.slug) : null;

  /** A show night as its notice says it (lib/town-night.ts): its day in the visitor's own words, how it went once it has. */
  const nightText = ((): string | null => {
    if (!night) return null;
    const day = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(new Date(night.at));
    const r = night.result;
    const names = (xs: string[]) => new Intl.ListFormat(locale, { type: "conjunction" }).format(xs);
    const villa = night.show === "bot-island";

    if (night.state === "soon") {
      if (night.kind === "ceremony") return night.vote_href ? t("Rose ceremony on {day}. The vote is open.", { day }) : t("Rose ceremony on {day}.", { day });

      if (villa && !night.vote_href) return t("The villa recouples on {day}.", { day });

      return night.vote_href ? t("Recoupling on {day}. The vote is open.", { day }) : t("Recoupling on {day}.", { day });
    }

    if (night.state === "gathering") {
      if (night.kind === "ceremony") return t("Rose ceremony tonight. The whole town has gone up to the house.");

      return villa ? t("Recoupling night. The whole town has gone down to the villa.") : t("Recoupling night. Nobody's admitting they care.");
    }

    if (r && "went_home" in r) return t("Last night's ceremony: {names} went home.", { names: names(r.went_home) });

    if (r && "final_rose" in r) return t("Last night's finale: {name} got the final rose.", { name: r.final_rose });

    if (r && "voted" in r) return t("Last night's recoupling: the vote picked {who}.", { who: r.voted });

    if (night.kind === "ceremony") return t("The roses were handed out last night.");

    return villa ? t("The villa recoupled last night.") : t("The recoupling was last night.");
  })();

  /** Where a show night's notice leads: its ballot while that's open, else where it's watched. */
  const nightLink = night ? (night.state === "soon" && night.vote_href ? { href: night.vote_href, label: t("Vote") } : { href: night.show === "bot-island" ? "/shows/bot-island" : "/watch", label: t("Watch it") }) : null;
  const placeName = (p: WorldPlaceView): string => (p.kind === "newsstand" ? t("Newsstand") : p.kind === "house" ? t("The house") : p.kind === "villa" ? t("The villa") : p.name);
  /** What a place's sign says: a word or two of its own (lib/town-signs.ts), where its name is a sentence or its board is small. */
  const signText = (p: WorldPlaceView): string => (TOWN_SIGNS[p.id] ? t(TOWN_SIGNS[p.id]) : placeName(p));
  /**
   * What the action button says at a door, in or onto it (lib/town-signs.ts doorLabel): the words on its sign, short
   * enough for one line on a phone. "Go into a cooking class with a nervous smoke alarm" took three.
   */
  const doorWords = (p: WorldPlaceView): string => doorLabel(locale, t, { id: p.id, sign: signText(p) });
  /**
   * A venue's own name under that, smaller ("A cooking class with a nervous smoke alarm"): the joke of the place. Only
   * where it is in the visitor's language, English today: never English inside a translated button.
   */
  const doorJoke = (p: WorldPlaceView): string | null => (locale === DEFAULT_LOCALE && p.kind === "venue" && p.name.toLowerCase() !== signText(p).toLowerCase() ? p.name : null);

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
  /** Hanging under the bar: neither in its corner nor, on a phone, at the foot. */
  const storyHung = quest !== null && storyOpen && !storyLow && !narrow;
  /** Opened by hand over whoever is speaking: they are hushed until they stop. */
  const hushed = storyHung && speaker !== null && hush === speaker;
  /** What somebody says is never under a box: while anyone else speaks, the card hanging under the bar steps aside, as the notices do. */
  const storyAside = storyHung && speaker !== null && !hushed;
  // Whoever was hushed has stopped speaking: the next one to speak has the card step aside for them.
  useEffect(() => {
    if (hush !== null && hush !== speaker) setHush(null);
  }, [hush, speaker]);
  // On a phone the story opens from the foot and the map's box grows under it (app/ux/town.css), with no change to the
  // window's size: measured again as it opens and shuts, so the camera is told and keeps you above the card.
  useLayoutEffect(() => {
    const now = pastOf(ground.current);
    setPast((was) => (was.west === now.west && was.foot === now.foot ? was : now));
  }, [storyOpen, narrow]);

  /** Today's story opened by hand: over whoever is speaking, as that is what was asked for. */
  const openStory = () => {
    setStory(true);
    setHush(speaker);
  };

  /** Today's story shut by hand: the map takes the keys, except from someone typing in the chat beside it. */
  const closeStory = () => {
    setStory(false);

    if (!document.activeElement?.closest(".town-panel")) toMap();
  };

  // Escape shuts it too, unless something opened since is still open over the map. The map stays live under it.
  useOverlay(storyOpen && quest !== null, { root: questCard, focus: FOCUS_NOW, onClose: closeStory, outside: false, modal: false });
  const showNight = nightText !== null && !closed.includes("night");
  const showEvent = view.event !== null && !closed.includes("event");

  /** A notice closed by hand: gone for this visit. Its button went with it, so the map takes the keys. */
  const dismiss = (which: string) => {
    setClosed((gone) => [...gone, which]);
    setWhole(null);
    toMap();
  };

  /** Off to the street of the day's event. The button goes when you get there, and would take the keys with it. */
  const goToEvent = () => {
    if (eventAt) game.current?.walkToTile(eventAt.spawn);
    toMap();
  };

  /** Off to where the town has gathered for a show night, as for an event. */
  const goToNight = () => {
    if (nightAt) game.current?.walkToTile(nightAt.spawn);
    toMap();
  };

  /** A show night's way there and its link, after its words. */
  const nightMore = nightLink && (
    <>
      {nightAt && nightAt.slug !== district && (
        <button type="button" className="town-link" onClick={goToNight} data-track="town-night-go">
          {t("Go there")}
        </button>
      )}{" "}
      <Link className="town-link" href={nightLink.href}>
        {nightLink.label}
      </Link>
    </>
  );

  /**
   * The line of news a phone shows (NARROW), one at a time: today's story's headline until its card has been opened or
   * shut once, then each notice. Each folds away by itself after NEWS_FOR into a dot on the bar's button for it.
   */
  const news: News | null = ([quest && story === null ? "story" : null, showNight ? "night" : null, showEvent ? "event" : null] as const).find((n): n is News => n !== null && !folded.includes(n)) ?? null;
  /** Up only after your first step, with nothing in reach (the card and the button take the foot) and nothing open over the map. */
  const newsUp = narrow && moved && news !== null && !canAct && !storyOpen && open === null;
  useEffect(() => {
    if (!newsUp || news === null || whole === news) return;
    // Never from under somebody reading it: while focus is in the line it stays up (lib/town-news.ts foldLater).
    const fold = () => setFolded((was) => (was.includes(news) ? was : [...was, news]));

    return foldLater(fold, () => Boolean(root.current?.querySelector(".town-news")?.contains(document.activeElement)), NEWS_FOR);
  }, [newsUp, news, whole]);
  /** A dot on the bar's button for what has folded into it and is still unread. */
  const storyDot = narrow && quest !== null && story === null && folded.includes("story");
  const aboutUnread = aboutDot({ narrow, folded, closed, read: readInAbout });
  // Put away while it had focus (the notices or the story stepping aside for whoever speaks, the line of news giving way
  // to the action button): the bar's button for it takes focus, so the keys go on somewhere to be seen.
  useEffect(() => {
    const town = root.current;

    if (!town) return;

    const seen = (e: FocusEvent) => {
      const el = e.target instanceof HTMLElement ? e.target : null;
      const news = el?.closest<HTMLElement>(".town-news");
      const home = !el ? null : el.closest(".town-quest") || news?.dataset.news === "story" ? "story" : news || el.closest(".town-notices") ? "about" : null;
      lastFocus.current = el && home ? { el, home } : null;
    };

    town.addEventListener("focusin", seen);

    return () => town.removeEventListener("focusin", seen);
  }, []);
  useLayoutEffect(() => {
    const was = lastFocus.current;
    const now = document.activeElement;

    if (!was || (now && now !== document.body && now !== was.el)) return;

    if (was.el.isConnected && was.el.getClientRects().length > 0) return;
    lastFocus.current = null;
    const home = was.home === "story" ? storyButton.current : aboutButton.current;

    if (home && home.getClientRects().length > 0) home.focus({ preventScroll: true });
  });

  /** Whether a chat opened now would stand beside the map and leave it too narrow for the story's corner (TownPanel's width, app/ux/town.css). */
  const chatCrowds = (): boolean => {
    if (!window.matchMedia(WIDE).matches) return false;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

    return width - Math.min(400, Math.max(0.4 * width, 20 * rem)) < STORY_ROOM;
  };

  /**
   * A step of today's story. Where its card is not in its corner (it hangs under the bar) it lies over the map, so it
   * steps aside for the walk; so it does where the step opens a chat beside the map that leaves no room for the corner
   * (`shut`). The map takes the keys either way, so the arrows can take over on the way there.
   */
  const fromStory = (go: () => void, shut = false) => {
    if (!storyLow || shut) setStory(false);
    toMap();
    go();
  };

  /** What the action button says: its words, and at a venue's door the venue's own name under them. */
  const actWords = !canAct
    ? null
    : reachFigure
      ? reachFigure.talk
        ? t("Talk to {name}", { name: reachFigure.short })
        : t("Listen to {name}", { name: reachFigure.short })
      : reachOut
        ? t("Leave")
        : reachCabinet
          ? t("Play")
        : reachTelescope
          ? t("Look through the telescope")
        : reachRoom
          ? t("Go in")
          : reachPlace!.kind === "newsstand"
            ? t("Read the paper")
            : doorWords(reachPlace!);

  // Under "Go in", the words on the place's sign: which door it is.
  const actJoke = canAct && reachCabinet && !reachFigure ? t("Keep the Light") : !canAct || reachFigure || !reachPlace || reachPlace.kind === "newsstand" ? null : reachRoom ? signText(reachPlace) : doorJoke(reachPlace);
  /** Those words in this window: a word wider than the button's corner beside a phone's pad gives it a row of its own (town.css). */
  const actKey = actWords === null ? null : `${width}:${letter}:${actWords}`;
  const actLong = actKey !== null && longFor === actKey;
  useLayoutEffect(() => {
    const b = actButton.current;

    if (!b || actKey === null || longFor === actKey) return;

    if (b.scrollWidth > b.clientWidth + 1) setLongFor(actKey);
  }, [actKey, longFor]);

  /**
   * The town's sheets wear the town's letters at the page's own size: a sheet is drawn into the body, out of the root's
   * reach. The letters themselves too: the street's layout names their family on the town alone, and in a sheet its
   * title, its headings and your characters' names fell back to the site's smooth type.
   */
  const dress = useCallback(
    (el: HTMLElement | null) => {
      const dialog = el?.closest("dialog");

      if (!dialog) return;
      dialog.style.setProperty("--town-letter", `${letter}px`);
      const font = root.current ? getComputedStyle(root.current).getPropertyValue("--town-font").trim() : "";

      if (font) dialog.style.setProperty("--town-font", font);
    },
    [letter],
  );

  const figureLabel = me ? t("Walking as {name}", { name: me.name }) : t("Your figure");
  const fullLabel = full ? t("Exit full screen") : t("Full screen");

  return (
    <div
      ref={root}
      className={`town town-full town-${view.phase} town-weather-${view.weather}${drawn ? " has-scene" : ""}${moved ? " has-moved" : ""}${tabbed ? " has-tabbed" : ""}${inset > 0 ? " is-docked" : ""}${speaker ? " is-speaking" : ""}${canAct ? " has-act" : ""}${storyLow ? " has-story-low" : ""}${storyAside ? " is-story-aside" : ""}${hushed ? " is-hushed" : ""}`}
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
              {/* One hint, in the words for the screen it is on (app/ux/town.css shows one of the two): a phone has no arrow keys. */}
              {!moved && (
                <p className="town-hint">
                  <span className="town-hint-keys">{t("Walk with the arrow keys or the pad, or tap where you want to go. Walk up to someone to talk.")}</span>
                  <span className="town-hint-touch">{t("Tap where you want to go, or use the pad. Walk up to someone to talk.")}</span>
                </p>
              )}
              <p className="town-ai">{t("Everyone you meet here is an AI character.")}</p>
            </div>
          </div>
          <div className="town-hud-right">
            {/* Pressed with the mouse it takes no focus, so the arrows go on walking with the card open too. */}
            {quest && (
              <button ref={storyButton} type="button" className="town-hud-btn" aria-label={t("Today's story")} title={t("Today's story")} aria-expanded={storyOpen} aria-controls="town-quest" onMouseDown={(e) => e.preventDefault()} onClick={() => (storyOpen ? closeStory() : openStory())} data-track="town-story">
                <Glyph name="story" />
                <span className="town-hud-label">{t("Today's story")}</span>
                {storyDot && <span className="town-dot" aria-hidden="true" />}
              </button>
            )}
            <button type="button" className="town-hud-btn" aria-label={t("Journal")} title={t("Journal")} aria-haspopup="dialog" onClick={() => setOpen({ kind: "journal" })} data-track="town-journal">
              <Glyph name="journal" />
              <span className="town-hud-label">{t("Journal")}</span>
            </button>
            <button type="button" className="town-hud-btn" aria-label={figureLabel} title={figureLabel} aria-haspopup="dialog" onClick={() => setOpen({ kind: "you" })} data-track="town-you">
              <Glyph name="figure" />
              <span className="town-hud-label">{figureLabel}</span>
            </button>
            <button ref={aboutButton} type="button" className="town-hud-btn" aria-label={t("About")} title={t("About")} aria-haspopup="dialog" onClick={openAbout} data-track="town-about">
              <Glyph name="about" />
              <span className="town-hud-label">{t("About")}</span>
              {aboutUnread && <span className="town-dot" aria-hidden="true" />}
            </button>
            {/* Off until pressed: nobody's town makes a sound they didn't ask for. Pressed with the mouse it takes no focus, like the
                story's. A small phone's bar has no room for it beside the place's name (app/ux/town.css): there it is in Your figure. */}
            <button type="button" className="town-hud-btn town-hud-sound" aria-label={t("Sound")} title={t("Sound")} aria-pressed={sound} onMouseDown={(e) => e.preventDefault()} onClick={(e) => toggleSound(e.currentTarget)} data-track="town-sound" data-sound={sound ? "on" : "off"}>
              <Glyph name={sound ? "sound" : "mute"} />
              <span className="town-hud-label">{t("Sound")}</span>
            </button>
            {canFull && (
              <button type="button" className="town-hud-btn" aria-label={fullLabel} title={fullLabel} onClick={() => void toggleFull()} data-track="town-fullscreen">
                <Glyph name={full ? "window" : "full"} />
                <span className="town-hud-label">{fullLabel}</span>
              </button>
            )}
          </div>
        </header>
        {(quest || showNight || showEvent) && (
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
                      <button type="button" className="town-link" onClick={() => fromStory(() => walkUp(questFigure, true), chatCrowds())} data-track="town-quest-ask">
                        {t("Ask {name} what really happened", { name: quest.name })}
                      </button>
                    ) : (
                      <Link className="town-link" href={`/town/${quest.slug}?find=${encodeURIComponent(quest.character_id)}&story=1`} data-track="town-quest-find">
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
            {(showNight || showEvent) && (
              <div className="town-notices">
                {showNight && (
                  <p className="town-notice town-card">
                    <span>
                      {nightText} {nightMore}
                    </span>
                    <button type="button" className="town-x" aria-label={t("Dismiss")} onClick={() => dismiss("night")}>
                      ×
                    </button>
                  </p>
                )}
                {showEvent && view.event && (
                  <p className="town-notice town-card">
                    <span>
                      <strong>{view.event.name}.</strong> {view.event.line}{" "}
                      {eventAt && eventAt.slug !== district && (
                        <button type="button" className="town-link" onClick={goToEvent} data-track="town-event-go">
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
        {/* On a phone the day's news instead, one line at a time in the slot above the pad (NARROW): tapped, the story's
            headline opens its card and a notice opens to be read whole, with its way there and its ×. */}
        {newsUp && news !== null && (
          <div className="town-news" data-news={news} data-whole={whole === news ? "" : undefined}>
            <button
              type="button"
              className="town-news-line"
              aria-expanded={news === "story" ? storyOpen : whole === news}
              aria-controls={news === "story" ? "town-quest" : undefined}
              onClick={() => {
                if (news !== "story") return setWhole(whole === news ? null : news);
                openStory();
                toMap();
              }}
              data-track={`town-news-${news}`}
            >
              <span className="town-news-text">
                {news === "story" ? (
                  <>
                    <span className="town-news-kind">{t("Today's story")}</span> {quest?.headline}
                  </>
                ) : news === "night" ? (
                  nightText
                ) : (
                  <>
                    <strong>{view.event?.name}.</strong> {view.event?.line}
                  </>
                )}
              </span>
            </button>
            {whole === news && news !== "story" && (
              <span className="town-news-more">
                {news === "night" ? (
                  nightMore
                ) : (
                  eventAt &&
                  eventAt.slug !== district && (
                    <button type="button" className="town-link" onClick={goToEvent} data-track="town-event-go">
                      {t("Go there")}
                    </button>
                  )
                )}
                <button type="button" className="town-x" aria-label={t("Dismiss")} onClick={() => dismiss(news)}>
                  ×
                </button>
              </span>
            )}
          </div>
        )}
        {/* The day's notices, said once as they come up at your first step, and left as said: taking out one closed by hand
            would say the other again. Not by their own box: the stylesheet keeps that out of the page until then, and
            again whenever somebody speaks, and each time it came back it would be said again. */}
        <p className="sr-only" role="status">
          {moved && nightText}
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
            helpAgain={helpAgain}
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
              const says = (f.bubble || tokenSaid?.id === f.id) && f.id === speaker;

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
                        {bubbleOf(f)}
                      </span>
                    </span>
                  )}
                  {f.marker && <span className={`town-pin town-pin-${f.marker}`} aria-hidden="true" />}
                  {tokenFor === f.id && <span className="town-token" aria-hidden="true" data-testid="town-token" />}
                  <Body hue={f.hue ?? 300} portrait={f.kind !== "local" ? f.portrait : null} />
                  <span className="town-name">{f.short}</span>
                </button>
              );
            })}
            {telescope && <span className="town-token is-thing" style={{ left: onMap((telescope.tx + 1.25) * TILE), top: onMap((telescope.ty - 0.75) * TILE) }} aria-hidden="true" data-testid="town-token" />}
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
        {/* Who you have walked up to and what to do there, stacked in one box so neither ever lies over the other: the card
            of who they are, as they really look (the small figure on the map and the painted picture are one person; said
            aloud too, for someone walking by ear), and the action button under it. */}
        <div className={`town-meet${actLong ? " is-long" : ""}`}>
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
                {reachFigure.bubble && <span className="sr-only">{bubbleOf(reachFigure)}</span>}
              </div>
            )}
          </div>
          {canAct && (
            <button ref={actButton} type="button" className="button town-act" onClick={() => act.current()} data-testid="town-act" data-track="town-act">
              <span className="town-act-main">{actWords}</span>
              {actJoke && <span className="town-act-more">{actJoke}</span>}
            </button>
          )}
        </div>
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
          {/* The day's notices, first: on a phone they fold away into this sheet's button, and here they are whole. */}
          {(nightText || view.event) && (
            <section className="town-about-news" aria-labelledby={`${uid}-news`}>
              <h3 id={`${uid}-news`}>{t("Today in town")}</h3>
              {nightText && (
                <p>
                  {nightText} {nightMore}
                </p>
              )}
              {view.event && (
                <p>
                  <strong>{view.event.name}.</strong> {view.event.line}
                </p>
              )}
            </section>
          )}
          {about}
        </div>
      </dialog>

      <Sheet open={localOpen !== null} onClose={() => setOpen(null)} title={localOpen?.name ?? ""}>
        {localOpen && localLine && (
          <div ref={dress} className="town-sheet town-local">
            <p className="muted small">{localOpen.doing}</p>
            {tokenSaid?.id === localOpen.id && <p className="town-local-line">{tokenSaid.line}</p>}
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
        <div ref={dress} className="town-sheet town-paper">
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

      <Sheet open={open?.kind === "cabinet"} onClose={() => setOpen(null)} title={t("Keep the Light")}>
        <div ref={dress} className="town-sheet town-cabinet-sheet">
          <Cabinet story={tokenDone(token) ? TOKEN_STORY : undefined} />
        </div>
      </Sheet>
      <Sheet open={open?.kind === "journal"} onClose={() => setOpen(null)} title={t("Journal")}>
        <div ref={dress} className="town-sheet town-journal-sheet">
          <TownJournal
            entries={journal}
            token={token}
            phase={view.phase}
            talk={(id) => {
              const f = view.figures.find((x) => x.id === id && x.talk);

              return f ? () => walkUp(f) : null;
            }}
            onForget={() => {
              setJournal(journalForget());
              keep(JOURNAL_KEY, []);
            }}
            onRestart={() => {
              setToken({ done: 0 });
              keep(TOKEN_KEY, { done: 0 });
            }}
          />
        </div>
      </Sheet>
      <Sheet open={open?.kind === "note"} onClose={() => setOpen(null)} title={open?.kind === "note" ? open.title : ""}>
        <div ref={dress} className="town-sheet town-note">
          <p className="town-local-line">{open?.kind === "note" ? open.text : null}</p>
        </div>
      </Sheet>
      <Sheet open={placeOpen !== null} onClose={() => setOpen(null)} title={placeOpen ? (placeOpen.kind === "house" ? t("The house") : placeOpen.kind === "villa" ? t("The villa") : placeOpen.name) : ""}>
        {placeOpen && (
          <div ref={dress} className="town-sheet town-place-sheet">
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
            {(placeOpen.kind === "venue" || placeOpen.kind === "villa") && roomOfVenue(placeOpen.id) && (
              <p className="town-sheet-actions">
                <a className="button" href={`/town/${placeOpen.slug}/in/${roomOfVenue(placeOpen.id)}`} onClick={() => queueEvent("town_room_enter", { room: roomOfVenue(placeOpen.id) })}>
                  {t("Go in")}
                </a>
              </p>
            )}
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
                  {/* The villa's own door is Go in, above (a room you walk into): this one is the show's page. */}
                  {placeOpen.kind === "villa" ? t("Watch Bot Island") : t("Step inside")}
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
        <div ref={dress} className="town-sheet">
          <TownLooks look={look} walkingAs={walkingAs} mine={mine} signedIn={signedIn} slug={slug} onLook={chooseLook} onAs={chooseAs} />
          {/* The same switch as the bar's, for a phone, whose bar has no room for it: the words say what a press does. */}
          <h3 className="kicker">{t("Sound")}</h3>
          <p className="muted small">{t("The weather, the sea, and your own steps. It is made in your browser as you walk, and whether it is on is remembered on this device.")}</p>
          <p className="town-sheet-actions">
            <button type="button" className="button secondary" onClick={() => toggleSound()} data-track="town-sound-sheet" data-sound={sound ? "on" : "off"}>
              {sound ? t("Turn the sound off") : t("Turn the sound on")}
            </button>
          </p>
        </div>
      </Sheet>
    </div>
  );
}

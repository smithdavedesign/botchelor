"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import Link from "next/link";
import { useT } from "@/app/I18nProvider";
import Sheet from "@/app/Sheet";
import { queueEvent } from "@/app/engagement";
import { TOWN_LOOKS, townPhase } from "@/lib/town-shared";
import type { TownWorldView, WorldFigure, WorldPlaceView } from "@/lib/town-now";
import { okJson } from "@/lib/ok-json";
import { TILE, centreOf, districtAt, tileOf } from "@/lib/town-walk";
import { createGame, type GameHandle, type GameWorld, type Reach } from "./TownGame";
import type { WorldSceneHandle } from "./TownWorldScene";
import TownChat from "./TownChat";

export type TownMe = { id: string; name: string; portrait: string | null; hue: number | null };

const LOOK_KEY = "bz_town_look";
const AS_KEY = "bz_town_as";
/** Where you last stood, kept on this device only, so coming back to a neighbourhood puts you where you were. */
const AT_KEY = "bz_town_at";

type Open =
  | { kind: "chat"; figure: WorldFigure; story: boolean }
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

const gameWorld = (v: TownWorldView): GameWorld => ({
  map: v.map,
  people: v.figures.map((f) => ({ id: f.id, x: f.x, y: f.y, tx: f.tx, ty: f.ty, inside: f.inside })),
  doors: v.places.map((p) => ({ key: p.key, tx: p.door.tx, ty: p.door.ty })),
});

/**
 * The walkable town (docs/PRDs/walkable-heartsease.md): all of Heartsease-on-Sea as one map seen from above. Walk with
 * the arrow keys or W A S D, the pad on a phone, or tap where you want to go; walk up to someone and press Talk
 * (TownChat); stand on a doorstep to go in. The loop, input and camera are TownGame.ts; the picture is
 * TownWorldScene.ts (PixiJS), loaded after the page is up.
 *
 * Every person and place is also a real button laid over the map where they stand, so the town works with a keyboard
 * and a screen reader, the names and signs are text that translates, and if the picture can't start the buttons are
 * the town. Where you stand is kept in the page and on this device, and nowhere else.
 */
export default function TownStreet({ initial, pinned, mine, signedIn, find }: { initial: TownWorldView; pinned: boolean; mine: TownMe[]; signedIn: boolean; find: string | null }) {
  const t = useT();
  const [view, setView] = useState(initial);
  const [moved, setMoved] = useState(false);
  const [open, setOpen] = useState<Open>(null);
  const [look, setLook] = useState<string>(TOWN_LOOKS[0].id);
  const [walkingAs, setWalkingAs] = useState<string | null>(null);
  const [readPaper, setReadPaper] = useState(false);
  const [talked, setTalked] = useState<string[]>([]);
  const [line, setLine] = useState(0);
  const [reach, setReach] = useState<Reach>(null);
  const [district, setDistrict] = useState(initial.slug);
  const [drawn, setDrawn] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const you = useRef<HTMLDivElement>(null);
  const game = useRef<GameHandle | null>(null);
  const scene = useRef<WorldSceneHandle | null>(null);
  const lookNow = useRef<{ hue: number; portrait: string | null }>({ hue: TOWN_LOOKS[0].hue, portrait: null });
  const viewNow = useRef(initial);
  const act = useRef<() => void>(() => {});
  const slug = view.slug;

  // The town as the visitor's own clock has it, once; the choices they made last time.
  useEffect(() => {
    queueEvent("town_open", { street: slug, phase: initial.phase });
    try {
      const l = localStorage.getItem(LOOK_KEY);
      if (l && TOWN_LOOKS.some((o) => o.id === l)) setLook(l);
      const as = localStorage.getItem(AS_KEY);
      if (as && mine.some((c) => c.id === as)) setWalkingAs(as);
    } catch {
      /* storage blocked: the default look */
    }
    if (pinned) return;
    const local = townPhase(new Date().getHours());
    if (local === initial.phase) return;
    let gone = false;
    void (async () => {
      try {
        const v = (await okJson(await fetch(`/api/town/${slug}?phase=${local}`))) as TownWorldView | null;
        if (!gone && v && Array.isArray(v.figures)) setView(v);
      } catch {
        /* the evening town stays */
      }
    })();
    return () => {
      gone = true;
    };
    // Once, for the town this page was drawn with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const meet = useCallback(
    (f: WorldFigure, story = false) => {
      if (f.kind === "local") {
        setLine(0);
        setOpen({ kind: "local", figure: f });
      } else if (f.talk) {
        queueEvent("town_talk_open", { street: f.slug, character_id: f.id, from_story: story });
        if (story) queueEvent("world_text_from_story", { where: "town", character_id: f.id });
        setOpen({ kind: "chat", figure: f, story });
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
      setOpen(null);
      const g = game.current;
      if (!g) return meet(f, story);
      g.walkToTile({ tx: f.tx, ty: f.ty }, () => meet(f, story));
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
      const saved = find ? null : (JSON.parse(localStorage.getItem(AT_KEY) ?? "null") as { x?: unknown; y?: unknown; slug?: unknown } | null);
      if (saved && saved.slug === initial.slug && typeof saved.x === "number" && typeof saved.y === "number") start = { x: saved.x, y: saved.y };
    } catch {
      /* nothing kept: the newsstand */
    }
    const g = createGame({
      stage: scroller,
      you: me,
      world: gameWorld(viewNow.current),
      start,
      calm: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      onReach: setReach,
      onAction: () => act.current(),
      onStop: (x, y) => {
        const here = districtAt(viewNow.current.map.districts, tileOf(x, y)).slug;
        setDistrict(here);
        try {
          localStorage.setItem(AT_KEY, JSON.stringify({ x: Math.round(x), y: Math.round(y), slug: here }));
        } catch {
          /* storage blocked */
        }
      },
      onFirstMove: () => {
        setMoved(true);
        queueEvent("town_first_move", { street: initial.slug });
      },
    });
    game.current = g;
    // Sent here to find someone (the story thread, a local's pointer): walk straight up to them.
    const sought = find ? viewNow.current.figures.find((f) => f.id === find) : null;
    if (sought) g.walkToTile({ tx: sought.tx, ty: sought.ty }, () => meet(sought, true));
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
        const handle = await mountWorldScene({ frame: host, view: viewNow.current, look: lookNow.current, calm });
        if (gone) {
          handle.destroy();
          return;
        }
        scene.current = handle;
        handle.setLook(lookNow.current);
        game.current?.setDrawer(handle);
        setDrawn(true);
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
      setDrawn(false);
    };
    // Mounted once; a new view or look reaches it through its handle.
  }, []);

  function onGround(e: MouseEvent<HTMLDivElement>) {
    const world = e.currentTarget.getBoundingClientRect();
    game.current?.walkTo(e.clientX - world.left, e.clientY - world.top);
  }
  const pad = (dx: number, dy: number) => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      game.current?.setPad(dx, dy);
    },
    onPointerUp: () => game.current?.setPad(0, 0),
    onPointerLeave: () => game.current?.setPad(0, 0),
    onPointerCancel: () => game.current?.setPad(0, 0),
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
  const myHue = me?.hue ?? TOWN_LOOKS.find((o) => o.id === look)?.hue ?? TOWN_LOOKS[0].hue;
  // The picture follows what's chosen here: who you are, and the town as the time of day has it.
  lookNow.current = { hue: myHue, portrait: me?.portrait ?? null };
  viewNow.current = view;
  const myPortrait = me?.portrait ?? null;
  useEffect(() => {
    scene.current?.setLook({ hue: myHue, portrait: myPortrait });
  }, [myHue, myPortrait]);
  useEffect(() => {
    game.current?.setWorld(gameWorld(view));
    scene.current?.setView(view);
  }, [view]);

  const reachFigure = reach?.kind === "person" ? (view.figures.find((f) => f.id === reach.id) ?? null) : null;
  const reachPlace = reach?.kind === "door" ? (view.places.find((p) => p.key === reach.key) ?? null) : null;
  // What the action key does where you stand.
  act.current = () => {
    if (open) return;
    if (reachFigure) meet(reachFigure);
    else if (reachPlace) enter(reachPlace);
  };
  const quest = view.quest;
  const questFigure = quest ? view.figures.find((f) => f.id === quest.character_id && f.talk) : null;
  const questTalked = quest ? talked.includes(quest.character_id) : false;
  const weatherWords: Record<string, string> = { clear: t("Clear"), rain: t("Raining"), fog: t("Sea fog"), wind: t("Windy"), storm: t("Storm") };
  const phaseWords: Record<string, string> = { morning: t("Morning"), afternoon: t("Afternoon"), evening: t("Evening"), late: t("Late") };
  // One bubble at a time: whoever you've walked up to, or (before you move) the one who greets you.
  const speaker = (reachFigure?.bubble ? reachFigure : !moved ? view.figures.find((f) => f.bubble && f.greets) : null)?.id ?? null;
  const placeOpen = open?.kind === "place" ? open.place : null;
  const herePeople = placeOpen ? view.figures.filter((f) => f.place === placeOpen.id && f.slug === placeOpen.slug) : [];
  const localOpen = open?.kind === "local" ? open.figure : null;
  const localLine = localOpen?.lines?.[Math.min(line, (localOpen.lines?.length ?? 1) - 1)] ?? null;
  const pointed = localLine?.about ? (view.figures.find((f) => f.id === localLine.about) ?? null) : null;
  const here = view.map.districts.find((d) => d.slug === district) ?? view.map.districts[0];
  const eventAt = view.event ? view.map.districts.find((d) => d.slug === view.event!.slug) : null;
  const placeName = (p: WorldPlaceView): string => (p.kind === "newsstand" ? t("Newsstand") : p.kind === "house" ? t("The house") : p.kind === "villa" ? t("The villa") : p.name);
  /** The newsstand nearest to where you stand. */
  const nearestStand = (): WorldPlaceView | null => {
    const s = game.current?.state();
    const stands = view.places.filter((p) => p.kind === "newsstand");
    if (!s) return stands.find((p) => p.slug === slug) ?? stands[0] ?? null;
    const at = tileOf(s.x, s.y);
    return [...stands].sort((a, b) => Math.hypot(a.door.tx - at.tx, a.door.ty - at.ty) - Math.hypot(b.door.tx - at.tx, b.door.ty - at.ty))[0] ?? null;
  };

  return (
    <div className={`town town-${view.phase} town-weather-${view.weather}${drawn ? " has-scene" : ""}`} data-town={slug} data-phase={view.phase} data-scene={drawn ? "drawn" : "plain"} data-district={district}>
      <p className="town-bar small">
        <span className="town-where">{here.name}</span>
        <span>{phaseWords[view.phase]}</span>
        <span>{weatherWords[view.weather]}</span>
        <button type="button" className="button-ghost small" onClick={() => setOpen({ kind: "you" })} data-track="town-you">
          {me ? t("Walking as {name}", { name: me.name }) : t("Your figure")}
        </button>
      </p>
      <div ref={frame} className="town-frame">
        <div ref={stage} className="town-stage" tabIndex={0} role="application" aria-label={t("Heartsease-on-Sea, seen from above: walk with the arrow keys, press Enter to talk, or choose a person or place")}>
          <div className="town-world" style={{ width: view.map.cols * TILE, height: view.map.rows * TILE } as CSSProperties} onClick={onGround} data-testid="town-world">
            {view.places.map((p) => (
              <button
                key={p.key}
                type="button"
                className={`town-place town-place-${p.kind}`}
                style={{ left: p.tx * TILE, top: p.ty * TILE, width: p.w * TILE, height: p.h * TILE }}
                onClick={(e) => {
                  e.stopPropagation();
                  openPlace(p);
                }}
                data-place={p.id}
                data-key={p.key}
                data-street={p.slug}
                data-track={p.kind === "newsstand" ? "town-newsstand" : "town-place"}
              >
                <span className="town-sign">{placeName(p)}</span>
                {p.date && <span className="town-marker town-marker-date">{p.date.aired ? t("Tonight's date") : t("Airing soon")}</span>}
                {p.kind === "newsstand" && view.paper && <span className="town-marker town-marker-paper">{t("Today's paper")}</span>}
              </button>
            ))}
            {view.figures.map((f) => {
              const says = f.bubble && f.id === speaker;
              return (
                <button
                  key={f.id}
                  type="button"
                  className={`town-figure town-figure-${f.kind}${f.inside ? " is-inside" : ""}${reachFigure?.id === f.id ? " is-near" : ""}`}
                  style={{ left: f.x, top: f.y }}
                  onClick={(e) => {
                    e.stopPropagation();
                    walkUp(f);
                  }}
                  data-figure={f.id}
                  data-street={f.slug}
                  data-track="town-figure"
                  aria-label={f.talk ? t("Talk to {name}, who {doing}", { name: f.name, doing: f.doing }) : t("{name}, {doing}", { name: f.name, doing: f.doing })}
                >
                  {says && <span className="town-bubble">{f.bubble}</span>}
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
        {(reachFigure || reachPlace) && !open && (
          <button type="button" className="button town-act" onClick={() => act.current()} data-testid="town-act" data-track="town-act">
            {reachFigure
              ? reachFigure.talk
                ? t("Talk to {name}", { name: reachFigure.short })
                : t("Listen to {name}", { name: reachFigure.short })
              : reachPlace!.kind === "newsstand"
                ? t("Read the paper")
                : t("Go into {place}", { place: placeName(reachPlace!) })}
          </button>
        )}
      </div>
      {view.ceremony && (
        <p className="notice small">
          {t("Rose ceremony tonight. The town is watching the house.")} <Link href="/watch">{t("Watch it")}</Link>
        </p>
      )}
      {view.event && (
        <p className="notice small">
          <strong>{view.event.name}.</strong> {view.event.line}{" "}
          {eventAt && eventAt.slug !== district && (
            <button type="button" className="button-ghost small" onClick={() => game.current?.walkToTile(eventAt.spawn)} data-track="town-event-go">
              {t("Go there")}
            </button>
          )}
        </p>
      )}
      {!moved && <p className="town-hint small">{t("Walk with the arrow keys or the pad, or tap where you want to go. Walk up to someone to talk.")}</p>}
      {quest && (
        <section className="town-quest card" aria-labelledby="town-quest-title">
          <h2 id="town-quest-title" className="kicker">
            {t("Today's story")}
          </h2>
          <p>{quest.headline}</p>
          <ol>
            <li className={readPaper ? "is-done" : undefined}>
              <button type="button" className="button-ghost small" onClick={() => { const s = nearestStand(); if (s) openPlace(s); }} data-track="town-quest-paper">
                {t("Read the paper at the newsstand")}
              </button>
            </li>
            <li className={questTalked ? "is-done" : undefined}>
              {questFigure ? (
                <button type="button" className="button-ghost small" onClick={() => walkUp(questFigure, true)} data-track="town-quest-ask">
                  {t("Ask {name} what really happened", { name: quest.name })}
                </button>
              ) : (
                <Link href={`/town/${quest.slug}?find=${encodeURIComponent(quest.character_id)}`} data-track="town-quest-find">
                  {t("Find {name} and ask what really happened", { name: quest.name })}
                </Link>
              )}
            </li>
            <li>
              <Link href={quest.action.href} data-track="town-quest-end">
                {quest.action.kind === "watch" ? t("Watch the date it's about") : quest.action.kind === "vote" ? t("Cast your vote") : t("Keep texting {name}", { name: quest.name })}
              </Link>
            </li>
          </ol>
        </section>
      )}

      <Sheet open={open?.kind === "chat"} onClose={() => setOpen(null)} title={open?.kind === "chat" ? open.figure.name : ""}>
        {open?.kind === "chat" && (
          <TownChat
            key={open.figure.id}
            figure={open.figure}
            place={open.figure.place}
            phase={view.phase}
            slug={open.figure.slug}
            walkingAs={walkingAs}
            fromStory={open.story}
            onFirstReply={() => setTalked((ids) => (ids.includes(open.figure.id) ? ids : [...ids, open.figure.id]))}
          />
        )}
      </Sheet>

      <Sheet open={localOpen !== null} onClose={() => setOpen(null)} title={localOpen?.name ?? ""} fit>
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

      <Sheet open={open?.kind === "paper"} onClose={() => setOpen(null)} title={t("Pier Pressure")} fit>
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

      <Sheet open={placeOpen !== null} onClose={() => setOpen(null)} title={placeOpen ? (placeOpen.kind === "house" ? t("The house") : placeOpen.kind === "villa" ? t("The villa") : placeOpen.name) : ""} fit>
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
                          {t("Talk")}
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

      <Sheet open={open?.kind === "you"} onClose={() => setOpen(null)} title={t("Your figure")} fit>
        <div className="town-you-sheet">
          <p className="muted small">{t("Pick a colour. Nothing to buy, and where you walk isn't kept.")}</p>
          <div className="town-looks">
            {TOWN_LOOKS.map((o) => (
              <button key={o.id} type="button" className={`town-look${!walkingAs && look === o.id ? " is-on" : ""}`} onClick={() => chooseLook(o.id)} aria-pressed={!walkingAs && look === o.id} aria-label={t("Colour {n}", { n: TOWN_LOOKS.indexOf(o) + 1 })}>
                <Body hue={o.hue} />
              </button>
            ))}
          </div>
          {mine.length > 0 ? (
            <>
              <h3 className="kicker">{t("Or walk as one of your characters")}</h3>
              <ul className="town-here">
                {mine.map((c) => (
                  <li key={c.id}>
                    <button type="button" className={walkingAs === c.id ? "button small" : "button secondary small"} onClick={() => chooseAs(c.id)} aria-pressed={walkingAs === c.id}>
                      {c.name}
                    </button>
                  </li>
                ))}
              </ul>
              <p className="muted small">{t("The cast will know who you are, and say so if the two of you have dated on the show.")}</p>
            </>
          ) : (
            <p className="muted small">
              {signedIn ? t("Make a character and you can walk the town as them.") : t("With a free account you can walk the town as your own character.")}{" "}
              <Link href={signedIn ? "/create" : `/account?next=${encodeURIComponent(`/town/${slug}`)}`}>{signedIn ? t("Make a character") : t("Make a free account →")}</Link>
            </p>
          )}
        </div>
      </Sheet>
    </div>
  );
}

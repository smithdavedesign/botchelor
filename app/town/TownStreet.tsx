"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";
import Link from "next/link";
import { useT } from "@/app/I18nProvider";
import Sheet from "@/app/Sheet";
import { queueEvent } from "@/app/engagement";
import { TOWN_LOOKS, townPhase } from "@/lib/town-shared";
import type { TownFigure, TownPlaceView, TownView } from "@/lib/town-now";
import { okJson } from "@/lib/ok-json";
import { sceneScale } from "@/lib/town-scene-plan";
import type { SceneHandle } from "./TownScene";
import TownChat from "./TownChat";

export type TownMe = { id: string; name: string; portrait: string | null; hue: number | null };

/** How fast a figure walks, in the street's pixels a second, and how close it stops to whoever it walks up to. */
const WALK_SPEED = 260;
const STOP_SHORT = 64;
const STEP = 70;
/** Bubbles show for whoever is this close to you (and for the one who greets you). */
const NEAR = 250;
const LOOK_KEY = "bz_town_look";
const AS_KEY = "bz_town_as";

type Open =
  | { kind: "chat"; figure: TownFigure; story: boolean }
  | { kind: "local"; figure: TownFigure }
  | { kind: "place"; place: TownPlaceView }
  | { kind: "paper" }
  | { kind: "you" }
  | null;

/** A plain standing figure in one colour: you, the locals, and anyone without a cut-out of their own. Decorative. */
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

/**
 * A street of the walkable town (docs/PRDs/walkable-heartsease.md), drawn side-on in the show's own pictures: the
 * venues' backdrops as its fronts, the cast's cut-outs standing outside them. Tap the street to walk, tap someone to
 * walk up and talk (TownChat), tap a place to see what happened there. Plain elements, no canvas: every person and place
 * is a real button, so it works with a keyboard and a screen reader, and there is nothing that can fail to start.
 *
 * Where you stand is kept here, in the page, and nowhere else. The street itself is `initial` (lib/town-now.ts), swapped
 * once for the visitor's own time of day.
 */
export default function TownStreet({ initial, pinned, mine, signedIn, find }: { initial: TownView; pinned: boolean; mine: TownMe[]; signedIn: boolean; find: string | null }) {
  const t = useT();
  const [view, setView] = useState(initial);
  const [x, setX] = useState(initial.start);
  const [walkMs, setWalkMs] = useState(0);
  const [facing, setFacing] = useState<1 | -1>(1);
  const [moved, setMoved] = useState(false);
  const [open, setOpen] = useState<Open>(null);
  const [look, setLook] = useState<string>(TOWN_LOOKS[0].id);
  const [walkingAs, setWalkingAs] = useState<string | null>(null);
  const [readPaper, setReadPaper] = useState(false);
  const [talked, setTalked] = useState<string[]>([]);
  const [line, setLine] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const scene = useRef<SceneHandle | null>(null);
  // How much of the street the screen shows (a phone sees it smaller), and whether the drawn scene has taken over.
  const [scale, setScale] = useState(1);
  const [drawn, setDrawn] = useState(false);
  const zoom = useRef(1);
  const arrive = useRef<ReturnType<typeof setTimeout> | null>(null);
  const at = useRef(initial.start);
  const lookNow = useRef<{ hue: number; portrait: string | null }>({ hue: TOWN_LOOKS[0].hue, portrait: null });
  const viewNow = useRef(initial);
  const slug = view.slug;

  // The street as the visitor's own clock has it, once; the choices they made last time.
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
        const v = (await okJson(await fetch(`/api/town/${slug}?phase=${local}`))) as TownView | null;
        if (!gone && v && Array.isArray(v.figures)) setView(v);
      } catch {
        /* the evening street stays */
      }
    })();
    return () => {
      gone = true;
    };
    // Once, for the street this page was drawn with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The camera: the street scrolls to keep you in the middle. Once the scene is drawn it walks the camera itself, in
  // step with your figure (TownScene.ts).
  useEffect(() => {
    const el = stage.current;
    if (!el || drawn) return;
    el.scrollTo({ left: Math.max(0, x * scale - el.clientWidth / 2), behavior: walkMs ? "smooth" : "auto" });
  }, [x, walkMs, scale, drawn]);

  // The frame's width decides how much of the street shows.
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () => {
      const s = sceneScale(el.clientWidth);
      zoom.current = s;
      setScale(s);
      scene.current?.setScale(s);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // The drawn scene (TownScene.ts, PixiJS), loaded after the street is up: if it can't load or can't draw, the plain
  // street stays, and everything still works.
  useEffect(() => {
    const host = frame.current;
    const scroller = stage.current;
    if (!host || !scroller) return;
    let gone = false;
    void (async () => {
      try {
        const { mountTownScene } = await import("./TownScene");
        if (gone) return;
        const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const handle = await mountTownScene({ frame: host, stage: scroller, view, x: at.current, look: { hue: lookNow.current.hue, portrait: lookNow.current.portrait }, scale: zoom.current, speed: WALK_SPEED, calm });
        if (gone) {
          handle.destroy();
          return;
        }
        scene.current = handle;
        // Anything that changed while it loaded.
        if (viewNow.current !== view) handle.setView(viewNow.current);
        handle.setLook(lookNow.current);
        if (at.current !== handle.at()) handle.walkTo(at.current);
        setDrawn(true);
      } catch (e) {
        if (process.env.NODE_ENV !== "production") console.warn("[town] the scene didn't start", e);
        // No WebGL, a blocked script, a failed download: the plain street is the street.
      }
    })();
    return () => {
      gone = true;
      scene.current?.destroy();
      scene.current = null;
      setDrawn(false);
    };
    // Mounted once; a new view, look or size reaches it through its handle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(
    () => () => {
      if (arrive.current) clearTimeout(arrive.current);
    },
    [],
  );

  const walkTo = useCallback(
    (target: number, then?: () => void) => {
      const to = Math.max(30, Math.min(view.width - 30, target));
      const dist = Math.abs(to - at.current);
      const ms = Math.round((dist / WALK_SPEED) * 1000);
      if (arrive.current) clearTimeout(arrive.current);
      if (dist > 2) setFacing(to > at.current ? 1 : -1);
      setWalkMs(ms);
      setX(to);
      at.current = to;
      scene.current?.walkTo(to);
      if (!moved && dist > 2) {
        setMoved(true);
        queueEvent("town_first_move", { street: slug });
      }
      if (then) arrive.current = setTimeout(then, ms + 40);
    },
    [moved, slug, view.width],
  );

  /** Stop a step short of someone, on the side you came from. */
  const beside = (fx: number): number => (at.current <= fx ? fx - STOP_SHORT : fx + STOP_SHORT);

  const walkUp = useCallback(
    (f: TownFigure, story = false) => {
      walkTo(beside(f.x), () => {
        if (f.kind === "local") {
          setLine(0);
          setOpen({ kind: "local", figure: f });
        } else if (f.talk) {
          queueEvent("town_talk_open", { street: slug, character_id: f.id, from_story: story });
          if (story) queueEvent("world_text_from_story", { where: "town", character_id: f.id });
          setOpen({ kind: "chat", figure: f, story });
        } else setOpen({ kind: "place", place: view.places.find((p) => p.id === f.place)! });
      });
    },
    [slug, view.places, walkTo],
  );

  // Sent here to find someone (the story thread, a local's pointer): walk straight up to them.
  useEffect(() => {
    if (!find) return;
    const f = view.figures.find((g) => g.id === find);
    if (f) walkUp(f, true);
    // Once, when the street is first drawn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onGround(e: MouseEvent<HTMLDivElement>) {
    const world = e.currentTarget.getBoundingClientRect();
    walkTo((e.clientX - world.left) / zoom.current);
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      walkTo(at.current + (e.key === "ArrowRight" ? STEP : -STEP));
    }
  }

  function openPlace(p: TownPlaceView) {
    walkTo(p.x, () => {
      if (p.kind === "newsstand") {
        setReadPaper(true);
        queueEvent("world_tabloid_open", { where: "town" });
        setOpen({ kind: "paper" });
      } else {
        if (p.date) queueEvent("town_marker_open", { street: slug, marker: "date" });
        setOpen({ kind: "place", place: p });
      }
    });
  }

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
  // The scene follows what's chosen here: who you are, and the street as the time of day has it.
  lookNow.current = { hue: myHue, portrait: me?.portrait ?? null };
  viewNow.current = view;
  const myPortrait = me?.portrait ?? null;
  useEffect(() => {
    scene.current?.setLook({ hue: myHue, portrait: myPortrait });
  }, [myHue, myPortrait]);
  useEffect(() => {
    scene.current?.setView(view);
  }, [view]);
  const quest = view.quest;
  const questFigure = quest ? view.figures.find((f) => f.id === quest.character_id && f.talk) : null;
  const questTalked = quest ? talked.includes(quest.character_id) : false;
  const weatherWords: Record<string, string> = { clear: t("Clear"), rain: t("Raining"), fog: t("Sea fog"), wind: t("Windy"), storm: t("Storm") };
  const phaseWords: Record<string, string> = { morning: t("Morning"), afternoon: t("Afternoon"), evening: t("Evening"), late: t("Late") };
  const nearby = view.figures.filter((f) => f.bubble && Math.abs(f.x - x) <= NEAR).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
  const speaker = (nearby ?? view.figures.find((f) => f.bubble && f.greets))?.id ?? null;
  const placeOpen = open?.kind === "place" ? open.place : null;
  const herePeople = placeOpen ? view.figures.filter((f) => f.place === placeOpen.id) : [];
  const localOpen = open?.kind === "local" ? open.figure : null;
  const localLine = localOpen?.lines?.[Math.min(line, (localOpen.lines?.length ?? 1) - 1)] ?? null;

  return (
    <div className={`town town-${view.phase} town-weather-${view.weather}${drawn ? " has-scene" : ""}`} style={{ "--town-scale": scale } as CSSProperties} data-town={slug} data-phase={view.phase} data-scene={drawn ? "drawn" : "plain"}>
      <p className="town-bar small">
        <span>{phaseWords[view.phase]}</span>
        <span>{weatherWords[view.weather]}</span>
        <button type="button" className="button-ghost small" onClick={() => setOpen({ kind: "you" })} data-track="town-you">
          {me ? t("Walking as {name}", { name: me.name }) : t("Your figure")}
        </button>
      </p>
      {view.ceremony && (
        <p className="notice small">
          {t("Rose ceremony tonight. The town is watching the house.")} <Link href="/watch">{t("Watch it")}</Link>
        </p>
      )}
      {view.event && (
        <p className="notice small">
          <strong>{view.event.name}.</strong> {view.event.line}{" "}
          {!view.event.here && <Link href={`/town/${view.event.slug}`}>{t("Go there")}</Link>}
        </p>
      )}
      <div ref={frame} className="town-frame">
      <div ref={stage} className="town-stage" tabIndex={0} onKeyDown={onKey} role="application" aria-label={t("{street}: use the arrow keys to walk, or choose a person or place", { street: view.name })}>
        <div className="town-world" style={{ width: view.width } as CSSProperties} onClick={onGround} data-testid="town-world">
          <div className="town-sky" aria-hidden="true" />
          <div className="town-ground" aria-hidden="true" />
          {view.exits.map((ex) => (
            <Link key={ex.side} href={`/town/${ex.slug}`} className={`town-exit town-exit-${ex.side}`} style={{ left: ex.x }} onClick={(e) => e.stopPropagation()} data-track="town-exit">
              {ex.side === "left" ? "← " : ""}
              {ex.name}
              {ex.side === "right" ? " →" : ""}
            </Link>
          ))}
          {view.places.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`town-place town-place-${p.kind}`}
              style={{ left: p.x, backgroundImage: p.css ?? undefined }}
              onClick={(e) => {
                e.stopPropagation();
                openPlace(p);
              }}
              data-place={p.id}
              data-track={p.kind === "newsstand" ? "town-newsstand" : "town-place"}
            >
              {p.backdrop && (
                // eslint-disable-next-line @next/next/no-img-element -- a static public asset (the venue's reviewed backdrop)
                <img src={p.backdrop} alt="" loading="lazy" decoding="async" />
              )}
              <span className="town-sign">{p.kind === "newsstand" ? t("Newsstand") : p.kind === "house" ? t("The house") : p.kind === "villa" ? t("The villa") : p.name}</span>
              {p.date && <span className="town-marker town-marker-date">{p.date.aired ? t("Tonight's date") : t("Airing soon")}</span>}
              {p.kind === "newsstand" && view.paper && <span className="town-marker town-marker-paper">{t("Today's paper")}</span>}
            </button>
          ))}
          {view.figures.map((f) => {
            // One bubble at a time, so two never cover each other: the nearest person with something to say, or the greeter.
            const says = f.bubble && f.id === speaker;
            return (
              <button
                key={f.id}
                type="button"
                className={`town-figure town-figure-${f.kind}${f.inside ? " is-inside" : ""}`}
                style={{ left: f.x }}
                onClick={(e) => {
                  e.stopPropagation();
                  walkUp(f);
                }}
                data-figure={f.id}
                data-track="town-figure"
                aria-label={f.talk ? t("Talk to {name}, who {doing}", { name: f.name, doing: f.doing }) : t("{name}, {doing}", { name: f.name, doing: f.doing })}
              >
                {says && <span className="town-bubble">{f.bubble}</span>}
                {f.marker && <span className={`town-pin town-pin-${f.marker}`} aria-hidden="true" />}
                {f.figure ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a static public asset (the cast's cut-out stage picture)
                  <img className="town-cutout" src={f.figure} alt="" decoding="async" />
                ) : (
                  <Body hue={f.hue ?? 300} portrait={f.portrait} />
                )}
                <span className="town-name">{f.short}</span>
              </button>
            );
          })}
          <div className="town-you" style={{ left: x, transitionDuration: `${walkMs}ms`, transform: `translateX(-50%) scaleX(${facing})` }} data-testid="town-you" data-x={Math.round(x)}>
            <Body hue={myHue} portrait={me?.portrait ?? null} />
          </div>
        </div>
      </div>
      </div>
      {!moved && <p className="town-hint small">{t("Tap anywhere to walk. Tap someone to talk.")}</p>}
      {quest && (
        <section className="town-quest card" aria-labelledby="town-quest-title">
          <h2 id="town-quest-title" className="kicker">
            {t("Today's story")}
          </h2>
          <p>{quest.headline}</p>
          <ol>
            <li className={readPaper ? "is-done" : undefined}>
              <button type="button" className="button-ghost small" onClick={() => openPlace(view.places.find((p) => p.kind === "newsstand")!)} data-track="town-quest-paper">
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
            slug={slug}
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
              {localLine.about && localLine.about_slug && (
                <Link className="button" href={`/town/${localLine.about_slug}?find=${encodeURIComponent(localLine.about)}`} data-track="town-local-pointer">
                  {t("Go and find {name}", { name: localLine.about_name ?? "" })}
                </Link>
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

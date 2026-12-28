"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useT } from "@/app/I18nProvider";
import { queueEvent } from "@/app/engagement";
import { ROCKS_TO_END, newGame, step, type CabinetEvent, type CabinetGame, type Lane } from "@/lib/town-cabinet";

/** The best this browser has done, kept on it alone: no score leaves it. */
const BEST_KEY = "bz_town_cabinet_best";
/** The screen, in its own pixels: drawn crisp at whatever size the page gives it. */
const W = 160;
const H = 120;
/** Where each lane runs, across; where the fog ends and the rocks begin, down. */
const LANE_X = [36, 80, 124] as const;
const FOG = 18;
const ROCKS = 94;
/** The town's own colours (scripts/town-art/palette.mjs), for the cabinet's screen. */
const C = {
  ink: "#2a1a2b",
  navy: "#2a3350",
  sea1: "#2b7ba3",
  sea4: "#c6f3e5",
  white: "#fffaf0",
  yellow: "#f8d364",
  sand3: "#fdeec0",
  berry: "#a02c52",
  stone1: "#a18e9a",
  stone2: "#cfbab1",
  s2: "#7d5035",
  s4: "#c58f62",
  lilacP: "#d8cff4",
  plum2: "#6c3d68",
} as const;

/** A boat, eleven by seven: a hull and a sail. */
const BOAT = [".....w.....", ".....ww....", ".....www...", ".....wwww..", "hhhhhhhhhhh", ".hHHHHHHHh.", "..hhhhhhh.."];

function dots(g: CanvasRenderingContext2D, x: number, y: number, rows: readonly string[], ink: Record<string, string>, flip = false) {
  rows.forEach((row, j) =>
    [...row].forEach((c, i) => {
      if (!ink[c]) return;
      g.fillStyle = ink[c];
      g.fillRect(x + i, y + (flip ? rows.length - 1 - j : j), 1, 1);
    }),
  );
}

/** The screen as the game stands: the fog, the sea, the boats, the beam where it points (`beamX`), the rocks and the lighthouse. */
function draw(g: CanvasRenderingContext2D, game: CabinetGame, beamX: number) {
  g.fillStyle = C.navy;
  g.fillRect(0, 0, W, H);
  // The swell: a darker line every few rows, still, so nothing moves that isn't a boat or the beam.
  g.fillStyle = C.sea1;
  for (let y = FOG + 6; y < ROCKS; y += 9) for (let x = (y * 7) % 11; x < W; x += 13) g.fillRect(x, y, 4, 1);
  // The fog they come out of.
  g.fillStyle = C.lilacP;
  for (let y = 0; y < FOG; y++) for (let x = (y % 2) * 1; x < W; x += y < FOG - 6 ? 2 : 4 + (y % 3)) g.fillRect(x, y, 1, 1);
  // The beam: from the lamp up to its lane, pale, under the boats.
  g.fillStyle = "rgba(248, 211, 100, 0.38)";
  g.beginPath();
  g.moveTo(78, 74);
  g.lineTo(82, 74);
  g.lineTo(beamX + 13, FOG);
  g.lineTo(beamX - 13, FOG);
  g.closePath();
  g.fill();

  for (const b of game.boats) {
    const x = LANE_X[b.lane] - 5;
    const y = Math.round(FOG - 3 + b.y * (ROCKS - FOG - 4));
    if (b.fate === "rocks") {
      dots(g, x, ROCKS - 6, ["..w.....w..", "w...www...w", ".hhhh.hhhh.", "hHHh...hHHh"], { w: C.white, h: C.s2, H: C.s4 });
      continue;
    }
    const sail = b.fate === "home" ? C.sea4 : b.lit > 0 ? C.yellow : C.white;
    dots(g, x, y, BOAT, { w: sail, h: C.s2, H: C.s4 }, b.fate === "home");
  }

  // The rocks, and the lighthouse on them.
  g.fillStyle = C.stone1;
  g.fillRect(0, ROCKS, W, 10);
  for (let x = 0; x < W; x += 9) {
    // Each rock a lighter top and a dark foot, a little different in height.
    const up = (x * 5) % 3;
    g.fillStyle = C.stone2;
    g.fillRect(x + (x % 4), ROCKS - up, 6, 2);
    g.fillStyle = C.plum2;
    g.fillRect(x + (x % 4) + 1, ROCKS + 8, 6, 2);
  }
  // The sea this side of the rocks, with the surf along them.
  g.fillStyle = C.sea1;
  g.fillRect(0, ROCKS + 10, W, H - ROCKS - 10);
  g.fillStyle = C.sea4;
  for (let x = 2; x < W; x += 7) g.fillRect(x, ROCKS + 11, 3, 1);
  for (let y = 0; y < 26; y++) {
    g.fillStyle = Math.floor(y / 5) % 2 ? C.berry : C.white;
    g.fillRect(76 + (y < 4 ? 1 : 0), 76 + y, y < 4 ? 6 : 8, 1);
  }
  g.fillStyle = C.ink;
  g.fillRect(76, 70, 8, 6);
  g.fillStyle = C.yellow;
  g.fillRect(77, 71, 6, 4);
  g.fillStyle = C.plum2;
  g.fillRect(75, 68, 10, 2);
}

/**
 * Keep the Light, on the arcade's lit cabinet (lib/town-cabinet.ts has the rules). Space or a tap starts it; the arrows,
 * A and D, or a tap on either half swing the beam. It stops while the tab is hidden or the window has lost focus, goes
 * at the slow pace for a visitor who asked for less motion (and the beam slides there instead of jumping), and a polite
 * live region says each boat's lane and how it ended, so it can be played by keyboard and a screen reader.
 *
 * `story`: once The Last Token is in the slot (lib/town-last-token.ts), the cabinet's attract mode tells its story, a
 * screen at a time, before a game. Nothing is unlocked by it: the game was free before.
 */
export default function Cabinet({ story }: { story?: readonly string[] }) {
  const t = useT();
  // Only ever drawn in the browser, once the cabinet is opened.
  const [slow] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const canvas = useRef<HTMLCanvasElement>(null);
  const game = useRef<CabinetGame>(newGame(1, { slow }));
  const swing = useRef<-1 | 0 | 1>(0);
  const [phase, setPhase] = useState<"ready" | "playing" | "over">("ready");
  const [home, setHome] = useState(0);
  const [rocks, setRocks] = useState(0);
  const [best, setBest] = useState(0);
  const [said, setSaid] = useState("");
  const [page, setPage] = useState(0);
  const telling = phase === "ready" && story !== undefined && page < story.length;

  useEffect(() => {
    try {
      const kept = Number(localStorage.getItem(BEST_KEY));

      if (Number.isFinite(kept) && kept > 0) setBest(Math.floor(kept));
    } catch {
      /* storage blocked: no best to show */
    }
  }, []);

  const start = () => {
    game.current = newGame(Math.floor(Math.random() * 2 ** 31), { slow });
    swing.current = 0;
    setHome(0);
    setRocks(0);
    setSaid("");
    setPhase("playing");
    queueEvent("town_cabinet_play");
  };

  const lane = (l: Lane) => [t("Boat on the left"), t("Boat in the middle"), t("Boat on the right")][l];
  const words = (e: CabinetEvent) => (e.kind === "over" ? t("Boats home: {n}", { n: e.home }) : e.kind === "boat" ? lane(e.lane) : e.kind === "home" ? t("Home safe") : t("On the rocks"));

  // The screen, drawn every frame; the game stepped only while it is being played and can be seen.
  useEffect(() => {
    const g = canvas.current?.getContext("2d");

    if (!g) return;
    let frame = 0;
    let last = 0;
    let beamX: number = LANE_X[game.current.beam];

    const tick = (now: number) => {
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      const away = document.hidden || !document.hasFocus();

      if (phase === "playing" && !away) {
        const next = step(game.current, dt, swing.current);
        swing.current = 0;
        game.current = next;

        if (next.events.length) {
          setSaid(next.events.map(words).join(". "));
          setHome(next.home);
          setRocks(next.rocks);
        }

        if (next.over) {
          setPhase("over");
          setBest((was) => {
            const top = Math.max(was, next.home);

            try {
              localStorage.setItem(BEST_KEY, String(top));
            } catch {
              /* storage blocked: kept for this visit only */
            }

            return top;
          });
        }
      }

      const target = LANE_X[game.current.beam];
      // With less motion asked for the beam slides to its lane; otherwise it is there at once.
      beamX = slow ? beamX + Math.sign(target - beamX) * Math.min(Math.abs(target - beamX), 160 * dt) : target;
      draw(g, game.current, beamX);
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frame);
    // words and lane read t, which is stable for the page's language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, slow]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();

      if (key === " " || key === "enter") {
        if (phase !== "playing") start();
      } else if (key === "arrowleft" || key === "a") swing.current = -1;
      else if (key === "arrowright" || key === "d") swing.current = 1;
      else return;
      e.preventDefault();
    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
    // start reads only refs and setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const onTap = (e: PointerEvent<HTMLCanvasElement>) => {
    if (phase !== "playing") return start();
    const box = e.currentTarget.getBoundingClientRect();
    swing.current = e.clientX < box.left + box.width / 2 ? -1 : 1;
  };

  return (
    <div className="town-cabinet" data-testid="town-cabinet" data-phase={phase}>
      <p className="town-cabinet-score">
        <span data-testid="town-cabinet-home">{t("Boats home: {n}", { n: home })}</span>
        <span className="town-cabinet-rocks" aria-hidden="true">
          {Array.from({ length: ROCKS_TO_END }, (_, i) => (i < rocks ? "●" : "○")).join(" ")}
        </span>
      </p>
      <canvas ref={canvas} width={W} height={H} className="town-cabinet-screen" onPointerDown={onTap} aria-hidden="true" />
      {telling && (
        <div className="town-cabinet-story" data-testid="town-cabinet-story">
          <p>{story[page]}</p>
          <button type="button" className="town-link" onClick={() => setPage(page + 1)}>
            {page + 1 < story.length ? t("Go on") : t("Back to the game")}
          </button>
        </div>
      )}
      <p className="town-cabinet-say">{phase === "playing" ? t("Swing the beam with the arrow keys, or tap either side.") : t("Press Space to start, or tap the screen.")}</p>
      {best > 0 && <p className="muted small">{t("Best on this browser: {n}", { n: best })}</p>}
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
    </div>
  );
}

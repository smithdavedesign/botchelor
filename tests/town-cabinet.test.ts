import { describe, expect, it } from "vitest";
import { BEAM_FROM, ROCKS_TO_END, SLOW_PACE, SWING_GAP, TURN_AFTER, newGame, speedAt, step, type CabinetGame, type Lane } from "@/lib/town-cabinet";

/** A game played a frame at a time (60 a second) for `seconds`, swinging the beam as `play` says each frame. */
function run(game: CabinetGame, seconds: number, play: (g: CabinetGame) => -1 | 0 | 1 = () => 0): { game: CabinetGame; log: string[] } {
  let g = game;
  const log: string[] = [];

  for (let i = 0; i < seconds * 60 && !g.over; i++) {
    g = step(g, 1 / 60, play(g));
    for (const e of g.events) log.push(e.kind === "over" ? `over:${e.home}` : `${e.kind}:${e.lane}`);
  }

  return { game: g, log };
}

/** Swing towards the lowest boat still coming. */
const keeper = (g: CabinetGame): -1 | 0 | 1 => {
  const next = g.boats.filter((b) => b.fate === "coming").sort((a, b) => b.y - a.y)[0];

  return next ? (Math.sign(next.lane - g.beam) as -1 | 0 | 1) : 0;
};

describe("Keep the Light (lib/town-cabinet.ts)", () => {
  it("plays the same game for the same seed and the same hands", () => {
    const a = run(newGame(42), 60, keeper);
    const b = run(newGame(42), 60, keeper);
    expect(a.log).toEqual(b.log);
    expect(a.game).toEqual(b.game);
    expect(run(newGame(43), 60, keeper).log).not.toEqual(a.log);
  });

  it("turns a boat for home once it has been in the beam a moment, and not before it is out of the fog", () => {
    let g = newGame(7);
    // The first boat comes out at one second: put the beam on its lane, and wait.
    g = run(g, 1.01).game;
    const boat = g.boats[0];
    expect(boat).toMatchObject({ fate: "coming" });
    while (g.beam !== boat.lane) g = step(g, SWING_GAP, Math.sign(boat.lane - g.beam) as -1 | 1);
    const before = g.home;
    const reach = (BEAM_FROM + 0.01) / speedAt(g.t, false);
    g = run(g, reach + TURN_AFTER + 0.1).game;
    expect(g.home).toBe(before + 1);
    expect(g.boats.find((b) => b.id === boat.id)?.fate ?? "home").toBe("home");
  });

  it("ends when three are on the rocks, and a finished game stands still", () => {
    // The beam held on a lane nobody can always be in: the others reach the rocks.
    const { game, log } = run(newGame(3), 600);
    expect(game.over).toBe(true);
    expect(game.rocks).toBe(ROCKS_TO_END);
    expect(log.at(-1)).toBe(`over:${game.home}`);
    expect(step(game, 5, 1)).toMatchObject({ t: game.t, rocks: game.rocks, beam: game.beam, events: [] });
  });

  it("keeps a keeper going a good while, and the boats come faster as it goes on", () => {
    const { game } = run(newGame(11), 40, keeper);
    expect(game.home).toBeGreaterThan(8);
    expect(speedAt(60, false)).toBeGreaterThan(speedAt(0, false));
  });

  it("is slower for a visitor who asked for less motion", () => {
    expect(speedAt(30, true)).toBeCloseTo(speedAt(30, false) * SLOW_PACE);
    // The second boat comes later: the same dice, a longer wait.
    const second = (g: CabinetGame) => run(g, 1.01).game.next;
    expect(second(newGame(5, { slow: true })) - 1).toBeCloseTo((second(newGame(5)) - 1) / SLOW_PACE);
  });

  it("never swings the beam more than three times a second, however fast the keys", () => {
    let g = newGame(9);
    const swings: number[] = [];
    let was: Lane = g.beam;

    for (let i = 0; i < 600; i++) {
      g = step(g, 1 / 60, i % 2 ? 1 : -1);

      if (g.beam !== was) {
        swings.push(g.t);
        was = g.beam;
      }
    }

    expect(swings.length).toBeGreaterThan(5);
    for (let i = 1; i < swings.length; i++) expect(swings[i] - swings[i - 1]).toBeGreaterThanOrEqual(SWING_GAP - 1e-9);
  });

  it("doesn't jump ahead after a long pause: a step is taken in short ones", () => {
    const long = step(newGame(1), 3);
    const short = run(newGame(1), 3).game;
    expect(long.made).toBe(short.made);
    expect(long.rocks).toBe(0);
  });
});

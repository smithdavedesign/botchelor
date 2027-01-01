import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TOWN_WEATHERS } from "@/lib/town-map";
import { TOWN_PHASES } from "@/lib/town-shared";
import { HEAR, STANDING, STRIDE, birdGap, footfallOn, fountainNear, greenery, mixFor, nearness, thunderGap, walkOn, type Hearing, type SoundMix } from "@/lib/town-sound";
import { FIXED_STEP, TILE, WALKABLE, WALK_TILES_PER_SECOND, type WorldMap } from "@/lib/town-walk";
import { buildWorld } from "@/lib/town-world";

// What the town sounds like (lib/town-sound.ts): the numbers on their own, with no browser and no speakers. What makes
// the sound from them is app/town/TownSound.ts, checked in a real browser (scripts/town-sound-check.mjs).

/** A map from rows of letters (lib/town-walk.ts: a letter a tile). */
const mapOf = (...grid: string[]): WorldMap => ({ cols: grid[0].length, rows: grid.length, grid });

/** Paving as far as anything can be heard, with one thing in the middle of it. */
function plaza(middle: string, size = 31) {
  const mid = Math.floor(size / 2);
  const grid = Array.from({ length: size }, (_, y) => (y === mid ? "p".repeat(mid) + middle + "p".repeat(size - mid - 1) : "p".repeat(size)));

  return { map: mapOf(...grid), mid };
}

const at = (map: WorldMap, tx: number, ty: number, more: Partial<Hearing> = {}): SoundMix => mixFor({ phase: "afternoon", weather: "clear", map, tx, ty, ...more });

const LEVELS = ["wind", "rain", "sea", "fountain", "birds", "crickets"] as const;

describe("what is heard from where you stand", () => {
  it("every level is between 0 and 1, at every hour, under every sky, on every tile you can stand on", () => {
    const world = buildWorld();
    const seen: number[] = [];

    for (const phase of TOWN_PHASES) {
      for (const weather of TOWN_WEATHERS) {
        for (let ty = 0; ty < world.rows; ty += 3) {
          for (let tx = 0; tx < world.cols; tx += 3) {
            if (!WALKABLE.includes(world.grid[ty][tx])) continue;
            const mix = mixFor({ phase, weather, map: world, decor: world.decor, tx, ty });

            for (const k of LEVELS) seen.push(mix[k]);
          }
        }
      }
    }

    expect(seen.length).toBeGreaterThan(5000);
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...seen)).toBeLessThanOrEqual(1);
    expect(seen.every(Number.isFinite)).toBe(true);
  });

  it("the sea is loud beside it, fainter a few tiles off, and gone past where it carries", () => {
    const { map, mid } = plaza("~");
    const beside = at(map, mid + 1, mid).sea;
    const off = at(map, mid + 5, mid).sea;

    expect(beside).toBeGreaterThan(0.5);
    expect(off).toBeGreaterThan(0);
    expect(off).toBeLessThan(beside);
    expect(at(map, mid + HEAR.sea, mid).sea).toBe(0);
    expect(at(map, mid + HEAR.sea + 3, mid).sea).toBe(0);
  });

  it("a lake is quieter than the sea and carries less far", () => {
    const sea = plaza("~");
    const lake = plaza("l");

    expect(at(lake.map, lake.mid + 1, lake.mid).sea).toBeGreaterThan(0);
    expect(at(lake.map, lake.mid + 1, lake.mid).sea).toBeLessThan(at(sea.map, sea.mid + 1, sea.mid).sea);
    expect(at(lake.map, lake.mid + HEAR.lake, lake.mid).sea).toBe(0);
  });

  it("a storm's sea is louder than a still day's", () => {
    const { map, mid } = plaza("~");

    expect(at(map, mid + 2, mid, { weather: "storm" }).sea).toBeGreaterThan(at(map, mid + 2, mid).sea);
  });

  it("it rains only when it rains, thunder only in a storm, and the wind is strongest in one", () => {
    const { map, mid } = plaza("p");
    const by = Object.fromEntries(TOWN_WEATHERS.map((w) => [w, at(map, mid, mid, { weather: w })]));

    expect(TOWN_WEATHERS.filter((w) => by[w].rain > 0)).toEqual(["rain", "storm"]);
    expect(TOWN_WEATHERS.filter((w) => by[w].thunder)).toEqual(["storm"]);
    expect(by.storm.rain).toBeGreaterThan(by.rain.rain);
    expect(by.storm.wind).toBeGreaterThan(by.wind.wind);
    expect(by.wind.wind).toBeGreaterThan(by.clear.wind);
    expect(by.clear.wind).toBeGreaterThan(0);
  });

  it("birds by day, crickets by night, and neither in the rain", () => {
    const green = mapOf(...Array.from({ length: 15 }, () => "g".repeat(15)));
    const hour = Object.fromEntries(TOWN_PHASES.map((p) => [p, at(green, 7, 7, { phase: p })]));

    expect(hour.morning.birds).toBeGreaterThan(hour.afternoon.birds);
    expect(hour.afternoon.birds).toBeGreaterThan(hour.evening.birds);
    expect(hour.late.birds).toBe(0);
    expect(hour.morning.crickets).toBe(0);
    expect(hour.afternoon.crickets).toBe(0);
    expect(hour.late.crickets).toBeGreaterThan(hour.evening.crickets);
    expect(hour.evening.crickets).toBeGreaterThan(0);

    for (const weather of ["rain", "storm"] as const) {
      expect(at(green, 7, 7, { phase: "morning", weather }).birds).toBe(0);
      expect(at(green, 7, 7, { phase: "late", weather }).crickets).toBe(0);
    }
  });

  it("more of both where it is green than on a paved street", () => {
    const green = mapOf(...Array.from({ length: 15 }, () => "g".repeat(15)));
    const paved = mapOf(...Array.from({ length: 15 }, () => "p".repeat(15)));

    expect(at(green, 7, 7, { phase: "morning" }).birds).toBeGreaterThan(at(paved, 7, 7, { phase: "morning" }).birds);
    expect(at(paved, 7, 7, { phase: "morning" }).birds).toBeGreaterThan(0);
    expect(at(green, 7, 7, { phase: "late" }).crickets).toBeGreaterThan(at(paved, 7, 7, { phase: "late" }).crickets);
  });

  it("the fountain is heard beside it and not from across town", () => {
    const { map, mid } = plaza("p");
    const decor = [{ kind: "fountain", tx: mid - 2, ty: mid - 2, w: 5, h: 4 }];

    expect(at(map, mid + 3, mid, { decor }).fountain).toBeGreaterThan(0.5);
    expect(at(map, mid + 7, mid, { decor }).fountain).toBeGreaterThan(0);
    expect(at(map, mid + 7, mid, { decor }).fountain).toBeLessThan(at(map, mid + 3, mid, { decor }).fountain);
    expect(at(map, mid + 2 + HEAR.fountain + 2, mid, { decor }).fountain).toBe(0);
    expect(at(map, mid, mid, { decor: [{ kind: "carousel", tx: mid, ty: mid, w: 3, h: 3 }] }).fountain).toBe(0);
    expect(at(map, mid, mid).fountain).toBe(0);
  });

  it("the town as built: the fountain where the fountain is, the sea on the shore, neither in the middle of a street far from both", () => {
    const world = buildWorld();
    const fountain = world.decor.find((d) => d.kind.startsWith("fountain"));
    const spots: { tx: number; ty: number; mix: SoundMix }[] = [];

    for (let ty = 0; ty < world.rows; ty++) {
      for (let tx = 0; tx < world.cols; tx++) {
        if (WALKABLE.includes(world.grid[ty][tx])) spots.push({ tx, ty, mix: mixFor({ phase: "afternoon", weather: "clear", map: world, decor: world.decor, tx, ty }) });
      }
    }

    expect(fountain).toBeDefined();
    expect(spots.some((s) => s.mix.fountain > 0.5)).toBe(true);
    expect(spots.some((s) => s.mix.sea > 0.5)).toBe(true);
    // Most of the town hears neither: they are places you walk to.
    expect(spots.filter((s) => s.mix.fountain === 0).length).toBeGreaterThan(spots.length * 0.7);
    expect(spots.filter((s) => s.mix.sea === 0).length).toBeGreaterThan(spots.length * 0.3);
  });

  it("in a room the street is outside the walls: no sea, no fountain, the weather faintly, rain on the roof", () => {
    const { map, mid } = plaza("~");
    const decor = [{ kind: "fountain", tx: mid, ty: mid + 1, w: 2, h: 2 }];
    const out = at(map, mid + 1, mid, { weather: "storm", decor, phase: "morning" });
    const inside = at(map, mid + 1, mid, { weather: "storm", decor, phase: "morning", indoors: true });

    expect(inside.sea).toBe(0);
    expect(inside.fountain).toBe(0);
    expect(inside.wind).toBeGreaterThan(0);
    expect(inside.wind).toBeLessThan(out.wind / 3);
    expect(inside.rain).toBeGreaterThan(0);
    expect(inside.rain).toBeLessThan(out.rain);
    expect(inside.thunder).toBe(true);
    expect(at(map, mid + 1, mid, { phase: "morning", indoors: true }).birds).toBeLessThan(0.1);
  });

  it("nearness falls in a straight line from 1 on the thing to 0 at its reach, and the edge of the map is not an error", () => {
    const { map, mid } = plaza("~");

    expect(nearness(map, mid, mid, "~", 10)).toBe(1);
    expect(nearness(map, mid + 5, mid, "~", 10)).toBeCloseTo(0.5);
    expect(nearness(map, mid + 10, mid, "~", 10)).toBe(0);
    expect(nearness(map, 0, 0, "~", 4)).toBe(0);
    expect(nearness(map, map.cols - 1, map.rows - 1, "t", 6)).toBe(0);
    expect(greenery(map, 0, 0)).toBe(0);
    expect(fountainNear([], 3, 3)).toBe(0);
  });
});

describe("your feet", () => {
  it("each ground has its own step, and anything else is stone", () => {
    expect(Object.fromEntries([..."gfrcpswi"].map((g) => [g, footfallOn(g)]))).toEqual({ g: "grass", f: "grass", r: "stone", c: "stone", p: "stone", s: "sand", w: "wood", i: "floor" });
    expect(footfallOn("")).toBe("stone");
    // Every ground you can walk on is named above: a new one should choose its step on purpose.
    expect([...WALKABLE].sort().join("")).toBe([..."gfrcpswi"].sort().join(""));
  });

  it("a foot comes down once a tile at a walk: what the walking pictures show", () => {
    let gait = STANDING;
    let steps = 0;
    const perStep = WALK_TILES_PER_SECOND * TILE * FIXED_STEP;

    // Ten seconds of walking, a loop step at a time.
    for (let i = 0; i < 600; i++) {
      const w = walkOn(gait, perStep, FIXED_STEP);

      gait = w.gait;
      steps += w.steps;
    }

    expect(STRIDE).toBe(TILE);
    expect(steps).toBeGreaterThanOrEqual(Math.floor(WALK_TILES_PER_SECOND * 10));
    expect(steps).toBeLessThanOrEqual(Math.ceil(WALK_TILES_PER_SECOND * 10) + 1);
  });

  it("the first foot of a walk lands a quarter of a stride in, so a quick tap of a key is heard", () => {
    const tap = walkOn(STANDING, STRIDE / 4, FIXED_STEP);

    expect(tap.steps).toBe(1);
    expect(walkOn(STANDING, STRIDE / 4 - 1, FIXED_STEP).steps).toBe(0);
    // A tap of a fifteenth of a second, four of the loop's steps: shorter than a tenth of a second, and it still lands a foot.
    let gait = STANDING;
    let steps = 0;

    for (let i = 0; i < 4; i++) {
      const w = walkOn(gait, WALK_TILES_PER_SECOND * TILE * FIXED_STEP, FIXED_STEP);

      gait = w.gait;
      steps += w.steps;
    }

    expect(steps).toBe(1);
  });

  it("a frame that shows no movement is not a stop; standing for a moment is", () => {
    const mid = walkOn(STANDING, STRIDE * 0.5, FIXED_STEP).gait;
    const hiccup = walkOn(mid, 0, FIXED_STEP).gait;

    expect(hiccup.carry).toBe(mid.carry);
    let gait = mid;

    for (let i = 0; i < 12; i++) gait = walkOn(gait, 0, FIXED_STEP).gait;
    // The next walk starts on a fresh foot.
    expect(gait.carry).toBe(STANDING.carry);
    expect(mid.carry).not.toBe(STANDING.carry);
  });

  it("being put somewhere else is not a walk: no feet, and a fresh stride", () => {
    const leap = walkOn({ carry: STRIDE - 1, still: 0 }, TILE * 20, FIXED_STEP);

    expect(leap.steps).toBe(0);
    expect(leap.gait).toEqual(STANDING);
    expect(walkOn(STANDING, Number.NaN, FIXED_STEP).steps).toBe(0);
  });
});

describe("what comes and goes by itself", () => {
  it("birds call more often the more of them there are, and never all at once", () => {
    expect(birdGap(1, 0.5)).toBeLessThan(birdGap(0.1, 0.5));
    expect(birdGap(1, 0)).toBeGreaterThan(0.4);
    expect(birdGap(0.05, 1)).toBeLessThan(12);
    expect(birdGap(7, 0.5)).toBe(birdGap(1, 0.5));
  });

  it("thunder is at least a quarter of a minute apart", () => {
    expect(thunderGap(0)).toBeGreaterThanOrEqual(15);
    expect(thunderGap(1)).toBeLessThan(60);
  });
});

describe("how the page uses it", () => {
  const street = readFileSync(join(process.cwd(), "app/town/TownStreet.tsx"), "utf8");
  const engine = readFileSync(join(process.cwd(), "app/town/TownSound.ts"), "utf8");

  it("the sound is off until somebody asks, and what makes it is only loaded then", () => {
    expect(street).toContain("const [sound, setSound] = useState(false);");
    expect(street).toContain('import("./TownSound")');
    expect(street).toContain('import type { TownSoundHandle } from "./TownSound";');
    expect(street).not.toMatch(/import \{[^}]*\} from "\.\/TownSound"/);
  });

  it("there are no sound files: everything heard is made in the browser", () => {
    expect(engine).not.toMatch(/\.(mp3|ogg|wav|m4a|webm|flac)\b/);
    expect(engine).not.toMatch(/\bfetch\(|new Audio\(|decodeAudioData/);
  });

  it("a small phone's bar keeps the signs it had: the switch is in Your figure there, with words that say what a press does", () => {
    const css = readFileSync(join(process.cwd(), "app/ux/town.css"), "utf8");
    const small = css.slice(css.indexOf("@media (pointer: coarse) and (width < 480px)"));

    expect(small.slice(0, small.indexOf("\n}"))).toContain(".town-hud-sound { display: none; }");
    expect(street).toContain('className="town-hud-btn town-hud-sound"');
    expect(street).toContain('data-track="town-sound-sheet"');
    expect(street).toContain('{sound ? t("Turn the sound off") : t("Turn the sound on")}');
  });

  it("what carries the sound is opened inside the press, by the page; the sound's own code never makes one", () => {
    const toggle = street.slice(street.indexOf("function toggleSound("), street.indexOf("// When whatever was over the map closes"));

    expect(toggle).toContain("soundCarrier()?.resume()");
    expect(street.match(/new AudioContext\(/g)).toHaveLength(1);
    expect(engine).not.toContain("new AudioContext");
    expect(engine).toContain("export function startTownSound(ctx: AudioContext)");
  });

  it("any touch opens it again: a finger counts only when it comes up, and a phone call leaves it neither running nor suspended", () => {
    expect(engine).toContain('["pointerdown", "pointerup", "touchend", "click", "keydown"]');
    expect(engine).toContain('ctx.state !== "running"');
    expect(engine).not.toContain('ctx.state === "suspended"');
  });

  it("it never writes to the loop: the town walks the same with the sound on, off or broken", () => {
    const from = street.indexOf("// The sound (TownSound.ts)");
    const to = street.indexOf("function onGround(");
    const block = street.slice(from, to);

    expect(from).toBeGreaterThan(0);
    expect(block).toContain("game.current?.state()");
    expect(block).not.toMatch(/game\.current\??\.(walk|set|destroy)/);
  });
});

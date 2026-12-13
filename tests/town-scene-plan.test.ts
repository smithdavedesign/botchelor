// What a street's picture is made of (lib/town-scene-plan.ts; app/town/TownScene.ts draws it with PixiJS): decided by
// rule and seeded by the street, so it can be read here without a browser. The drawing itself is checked in a real
// browser by scripts/e2e-town.mjs.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TOWN_PHASES } from "@/lib/town-shared";
import {
  PARALLAX,
  SCENE_FEET,
  SCENE_FLOOR,
  SCENE_GROUND,
  SCENE_HEIGHT,
  STANDS,
  frontStyle,
  hslHex,
  sceneParticles,
  scenePalette,
  sceneScale,
  seeded,
  skyline,
  standOf,
  streetProps,
  type SceneWeather,
} from "@/lib/town-scene-plan";

const SLUGS = ["the-front", "old-town", "neon-mile", "the-docks", "gardenside", "the-heights"];
const WEATHERS: SceneWeather[] = ["clear", "rain", "fog", "wind", "storm"];
const ROOT = join(__dirname, "..");

describe("the street's picture, as a plan", () => {
  it("is the same street on every visit: everything is seeded by its name", () => {
    const a = seeded("neon-mile");
    const b = seeded("neon-mile");
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(seeded("old-town")()).not.toBe(seeded("neon-mile")());
    for (const slug of SLUGS) {
      expect(skyline(slug, 0, 3000)).toEqual(skyline(slug, 0, 3000));
      expect(frontStyle(slug, "dive_bar")).toEqual(frontStyle(slug, "dive_bar"));
      expect(streetProps(slug, [265, 515, 765], 1200)).toEqual(streetProps(slug, [265, 515, 765], 1200));
    }
    expect(standOf("house-wally")).toBe(standOf("house-wally"));
    expect(STANDS).toContain(standOf("house-orin"));
  });

  it("draws to the same numbers as the page's own layout, so a button sits on what it names", () => {
    const css = readFileSync(join(ROOT, "app/ux/town.css"), "utf8");
    expect(css).toContain(`--town-height: ${SCENE_HEIGHT}px`);
    expect(css).toMatch(new RegExp(`\\.town-ground \\{[^}]*height: ${SCENE_GROUND}px`));
    expect(css).toMatch(new RegExp(`\\.town-figure, \\.town-you \\{[^}]*bottom: ${SCENE_HEIGHT - SCENE_FEET}px`));
    expect(SCENE_FLOOR).toBe(SCENE_HEIGHT - SCENE_GROUND);
  });

  it("has a sky for every time of day in every weather: stars and a moon only on a clear night, a sun only on a clear day", () => {
    for (const phase of TOWN_PHASES) {
      for (const weather of WEATHERS) {
        const p = scenePalette(phase, weather);
        const night = phase === "evening" || phase === "late";
        expect(p.night, `${phase} ${weather}`).toBe(night);
        const open = weather === "clear" || weather === "wind";
        expect(p.disc?.kind ?? null, `${phase} ${weather}`).toBe(open ? (night ? "moon" : "sun") : null);
        expect(p.stars > 0, `${phase} ${weather}`).toBe(night && open);
        // Lamps and windows are lit after dark, and in a storm at any hour.
        expect(p.glow > 0, `${phase} ${weather}`).toBe(night || weather === "storm");
        for (const c of [...p.sky, p.far, p.near, p.horizon, p.pavement, p.kerb]) {
          expect(c[1]).toBeGreaterThanOrEqual(0);
          expect(c[2]).toBeGreaterThanOrEqual(0);
          expect(c[2]).toBeLessThanOrEqual(100);
          expect(hslHex(c)).toBeGreaterThanOrEqual(0);
          expect(hslHex(c)).toBeLessThanOrEqual(0xffffff);
        }
      }
    }
    // Night is darker than day, and the late sky darker than the evening's.
    expect(scenePalette("late", "clear").daylight).toBeLessThan(scenePalette("evening", "clear").daylight);
    expect(scenePalette("evening", "clear").daylight).toBeLessThan(scenePalette("afternoon", "clear").daylight);
    expect(hslHex([0, 0, 100])).toBe(0xffffff);
    expect(hslHex([0, 100, 50])).toBe(0xff0000);
    expect(hslHex([240, 100, 50])).toBe(0x0000ff);
  });

  it("puts two rows of roofs behind every street, covering its whole width, each with its own landmark", () => {
    const marks = new Set<string>();
    for (const slug of SLUGS) {
      for (const layer of [0, 1] as const) {
        const row = skyline(slug, layer, 2400);
        expect(row.blocks.length).toBeGreaterThan(8);
        expect(row.blocks[0].x).toBeLessThanOrEqual(0);
        const last = row.blocks.at(-1)!;
        // Up to the far end, give or take one of the gaps the sea shows through.
        expect(last.x + last.w).toBeGreaterThanOrEqual(2400 - 200);
        for (const b of row.blocks) {
          expect(b.w).toBeGreaterThan(20);
          expect(b.h).toBeGreaterThan(20);
          for (const w of b.windows) {
            expect(w.x).toBeLessThan(b.w);
            expect(w.y).toBeLessThan(b.h);
          }
        }
        expect(row.landmark.x).toBeGreaterThan(0);
        expect(row.landmark.x).toBeLessThan(2400);
      }
      marks.add(skyline(slug, 0, 2400).landmark.kind);
    }
    // The pier's wheel, the lighthouse, the cranes, a spire, the trees: not one skyline six times.
    expect(marks.size).toBeGreaterThanOrEqual(5);
    // The far row is lower than the near one.
    const tallest = (layer: 0 | 1) => Math.max(...skyline("old-town", layer, 2400).blocks.map((b) => b.h));
    expect(tallest(0)).toBeLessThan(tallest(1));
  });

  it("dresses each front in its own colours, and only Neon Mile in neon", () => {
    const seen = new Set<string>();
    for (const id of ["dive_bar", "retro_arcade", "karaoke_booth", "nightclub", "comedy_club", "late_night_diner"]) {
      const f = frontStyle("neon-mile", id);
      expect(f.neon).not.toBeNull();
      expect(f.upper).toBeGreaterThanOrEqual(2);
      expect(f.upper).toBeLessThanOrEqual(4);
      expect([-1, 1]).toContain(f.lamp);
      // The trim is darker than the wall it trims.
      expect(f.trim[2]).toBeLessThan(f.wall[2]);
      seen.add(f.wall.join());
    }
    expect(seen.size).toBeGreaterThan(2);
    expect(frontStyle("old-town", "late_bookshop").neon).toBeNull();
  });

  it("stands a lamp in every gap and at both ends, inside the street", () => {
    const xs = [265, 515, 765, 1015];
    const props = streetProps("gardenside", xs, 1300);
    const lamps = props.filter((p) => p.kind === "lamp").map((p) => p.x);
    expect(lamps).toEqual(expect.arrayContaining([390, 640, 890]));
    expect(lamps).toHaveLength(xs.length + 1);
    for (const p of props) {
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(1300);
    }
    expect(streetProps("the-front", [], 800)).toEqual([]);
    // The seafront has palms; the docks have none.
    const kinds = (slug: string) => new Set(streetProps(slug, Array.from({ length: 30 }, (_, i) => 265 + i * 250), 8000).map((p) => p.kind));
    expect(kinds("the-front").has("palm")).toBe(true);
    expect(kinds("the-docks").has("palm")).toBe(false);
  });

  it("throws rain in the rain, leaves in the wind, lightning only in a storm, and nothing at all when less motion is asked for", () => {
    expect(sceneParticles("clear", false)).toEqual({ kind: "none", count: 0, fog: 0, lightning: false });
    expect(sceneParticles("rain", false)).toMatchObject({ kind: "rain", lightning: false });
    expect(sceneParticles("storm", false)).toMatchObject({ kind: "rain", lightning: true });
    expect(sceneParticles("storm", false).count).toBeGreaterThan(sceneParticles("rain", false).count);
    expect(sceneParticles("wind", false)).toMatchObject({ kind: "leaves" });
    expect(sceneParticles("fog", false)).toMatchObject({ kind: "none", fog: 0.5 });
    for (const w of WEATHERS) expect(sceneParticles(w, true)).toMatchObject({ kind: "none", count: 0, lightning: false });
    // The fog itself stays: it's the weather, not motion.
    expect(sceneParticles("fog", true).fog).toBe(0.5);
  });

  it("shows a phone more of the street, and moves far things less than near ones", () => {
    expect(sceneScale(1280)).toBe(1);
    expect(sceneScale(600)).toBe(1);
    expect(sceneScale(390)).toBe(0.65);
    expect(sceneScale(320)).toBe(0.62);
    expect(sceneScale(0)).toBe(1);
    // A 390px phone sees 600 of the street's units: the newsstand and two fronts, where it saw one and a half.
    expect(390 / sceneScale(390)).toBeGreaterThanOrEqual(590);
    const order = [PARALLAX.sky, PARALLAX.stars, PARALLAX.clouds, PARALLAX.horizon, PARALLAX.far, PARALLAX.near, PARALLAX.street, PARALLAX.front];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(PARALLAX.street).toBe(1);
  });

  it("keeps the engine out of the first load: the scene is fetched after the street is up, and the plan carries no engine", () => {
    const street = readFileSync(join(ROOT, "app/town/TownStreet.tsx"), "utf8");
    expect(street).toContain('await import("./TownScene")');
    expect(street).not.toMatch(/from "pixi\.js"/);
    expect(street).not.toMatch(/import \{[^}]*mountTownScene[^}]*\} from/);
    expect(readFileSync(join(ROOT, "lib/town-scene-plan.ts"), "utf8")).not.toContain("pixi");
    // The site's policy forbids eval; Pixi needs this module first to draw without it (lib/security-headers.ts).
    const scene = readFileSync(join(ROOT, "app/town/TownScene.ts"), "utf8");
    expect(scene.indexOf('import "pixi.js/unsafe-eval"')).toBeGreaterThan(-1);
    expect(scene.indexOf('import "pixi.js/unsafe-eval"')).toBeLessThan(scene.indexOf('from "pixi.js"'));
  });
});

/**
 * How the town's picture is put together, in plain node: the one function behind every preview (scene.mjs, map.mjs),
 * and what the browser's scene (app/town/TownWorldScene.ts) has to match. Back to front:
 *
 *   the sea; the ground; the hour's light over both; rings and shadows on the ground; everything standing, sorted by the y of its foot, so a person
 *   walks behind a tree and in front of a wall; the names on the sign boards; marks over heads.
 *
 * At night the ground, the things and the people take the light of lib/town-light.ts, and each thing's own `lights` are
 * drawn straight after it at full strength, so a lamp post in front of a lit window still stands in front of it.
 */
import { Pix, hex, rgba, textWidth } from "./pix.mjs";
import { LAMP_LIGHT, PERSON_LIFT, WINDOW_LIGHT, isLamp, lightGround, poolsFor, tintAt, tintOf } from "../../lib/town-light.ts";

export const TILE = 16;
/** The hours as the game lights them (lib/town-scene-plan.ts worldLight, clear weather). */
export const HOURS = {
  morning: { tint: [249, 242, 231], glow: 0 },
  afternoon: { tint: [255, 255, 255], glow: 0 },
  evening: { tint: [186, 171, 227], glow: 0.8 },
  late: { tint: [105, 107, 181], glow: 1 },
};

/** Draw `src` onto `out` at dx, dy, each colour multiplied by `tint` (null: as it is). Straight onto the bytes: a whole town is a million pixels. */
export function lay(out, src, dx, dy, tint = null, { x: sx = 0, y: sy = 0, w = src.w, h = src.h, flip = false } = {}) {
  for (let y = 0; y < h; y++) {
    const oy = dy + y;
    if (oy < 0 || oy >= out.h) continue;
    for (let x = 0; x < w; x++) {
      const ox = dx + x;
      if (ox < 0 || ox >= out.w) continue;
      const s = ((sy + y) * src.w + sx + (flip ? w - 1 - x : x)) * 4;
      const a = src.data[s + 3];
      if (!a) continue;
      const o = (oy * out.w + ox) * 4;
      for (let c = 0; c < 3; c++) {
        const v = tint ? (src.data[s + c] * tint[c]) / 255 : src.data[s + c];
        out.data[o + c] = a === 255 ? v : (v * a + out.data[o + c] * (255 - a)) / 255;
      }
      out.data[o + 3] = 255;
    }
  }
}

/** Light added to what is there: `src`'s alpha says how much of `colour` reaches each pixel. */
function shine(out, src, cx, cy, colour, strength) {
  const x0 = Math.round(cx) - (src.w >> 1);
  const y0 = Math.round(cy) - (src.h >> 1);
  for (let y = 0; y < src.h; y++)
    for (let x = 0; x < src.w; x++) {
      const a = (src.data[(y * src.w + x) * 4 + 3] / 255) * strength;
      const ox = x0 + x;
      const oy = y0 + y;
      if (!a || ox < 0 || oy < 0 || ox >= out.w || oy >= out.h) continue;
      const o = (oy * out.w + ox) * 4;
      for (let c = 0; c < 3; c++) out.data[o + c] = Math.min(255, out.data[o + c] + colour[c] * a);
    }
}

/** A thing with no picture yet: its footprint as a plain box with the start of its name, so what is still to draw shows. */
function placeholder({ name, w, h }) {
  const out = new Pix(w, h, "#8d7fa3");
  out.box(0, 0, w, h, "#4a3d63");
  const label = name.replace(/^b\./, "").replace(/[^a-z0-9]/g, " ").toUpperCase();
  out.text(2, 2, label.slice(0, Math.max(1, Math.floor((w - 2) / 6))), "#ffffff");
  return out;
}

const rgb = (c) => rgba(c).slice(0, 3);

/**
 * One picture. All measures in art pixels.
 *
 * @param ground    the painted ground (a Pix), empty where the sea shows
 * @param sprites   Map of name -> { pix, anchor, lights?, sign?, spill? }
 * @param standing  [{ name, x, y, w, h }]: what stands where (its footprint)
 * @param people    [{ sheet, w, h, x, y, row, frame, flip, marks?, ring?, name? }]: x, y is the point between the feet
 * @param hour      one of HOURS
 * @param names     { "b.retro_arcade": "Arcade" }: what the game writes on each building's sign board
 * @param missing   a Set that collects the names there is no picture for
 */
export function compose({ ground, sprites, standing, people = [], hour = HOURS.afternoon, names = {}, frame = 0, missing = new Set() }) {
  const get = (name) => {
    const s = sprites.get(name);
    if (!s) missing.add(name);
    return s;
  };
  const night = hour.glow > 0;
  const still = hour.tint.every((c) => c === 255);
  const out = new Pix(ground.w, ground.h);
  const pools = night ? poolsFor(standing, (name) => (sprites.get(name)?.lights ? rgb(sprites.get(name).spill ?? hex(WINDOW_LIGHT)) : null)) : [];

  // The sea and the ground first, then the hour's light over both: a lamp on the quay shines on the water too.
  const water = get(`water.${frame % 4}`);
  if (water) for (let y = 0; y < out.h; y += water.pix.h) for (let x = 0; x < out.w; x += water.pix.w) lay(out, water.pix, x, y);
  lay(out, ground, 0, 0);
  if (!still) out.data.set(lightGround(out.data, out.w, out.h, hour, pools));

  for (const p of people) {
    const ring = p.ring ? get(`ui.ring.${frame % 2}`) : null;
    if (ring) lay(out, ring.pix, p.x - ring.anchor[0], p.y - ring.anchor[1]);
    const shadow = get("ui.shadow");
    if (shadow) lay(out, shadow.pix, p.x - shadow.anchor[0], p.y - shadow.anchor[1]);
  }

  const order = [...standing.map((s) => ({ thing: s, foot: s.y + s.h, x: s.x })), ...people.map((p) => ({ person: p, foot: p.y, x: p.x }))];
  order.sort((a, b) => a.foot - b.foot || a.x - b.x);
  const boards = [];
  for (const { thing, person } of order) {
    if (person) {
      const tint = still ? null : tintAt(hour, pools, person.x, person.y, PERSON_LIFT);
      lay(out, person.sheet, person.x - (person.w >> 1), person.y - person.h + 2, tint, { x: person.frame * person.w, y: person.row * person.h, w: person.w, h: person.h, flip: person.flip });
      continue;
    }
    const lit = night && isLamp(thing.name) ? sprites.get(`${thing.name}.lit`) : null;
    const s = lit ?? get(thing.name);
    const tint = still ? null : tintOf(hour, pools, thing);
    if (!s) {
      lay(out, placeholder(thing), thing.x, thing.y, tint);
      continue;
    }
    const x = thing.x - s.anchor[0];
    const y = thing.y - s.anchor[1];
    lay(out, s.pix, x, y, tint);
    if (night && s.lights) lay(out, s.lights, x, y);
    if (s.sign && names[thing.name]) boards.push({ x: x + s.sign.x + s.sign.w / 2, y: y + s.sign.y + s.sign.h / 2, text: names[thing.name], ink: s.sign.ink ?? "#fffaf0" });
  }
  const glow = night ? get("fx.glow") : null;
  if (glow) for (const t of standing) if (isLamp(t.name)) shine(out, glow.pix, t.x + t.w / 2, t.y - 22, LAMP_LIGHT, 0.3 * hour.glow);

  for (const b of boards) out.text(Math.round(b.x - textWidth(b.text) / 2), Math.round(b.y - 3.5), b.text, b.ink);
  for (const p of people)
    for (const name of p.marks ?? []) {
      const mark = get(name);
      if (mark) lay(out, mark.pix, p.x - mark.anchor[0], p.y - mark.anchor[1]);
    }
  // A name goes clear below the ring round somebody's feet, not across the near half of it.
  for (const p of people) if (p.name) out.text(Math.round(p.x - textWidth(p.name) / 2), p.y + 10, p.name, "#fffaf0", { outline: "#2a1a2b" });
  return out;
}

#!/usr/bin/env node
/**
 * node scripts/town-art/people.mjs <out dir>          (TOWN_PEOPLE=<folder> looks at another folder's people)
 *
 * The town's people on contact sheets, and a check of what the game relies on (lib/town-sprite.ts). Writes:
 *
 *   walk@6x.png    four people, all 18 cells each         cast@5x.png    the cast and the locals, three facings
 *   crowd@5x.png   48 seeded people on three grounds      hair@5x.png    every hair style in three facings
 *   faces@8x.png   every skin with every beard, glasses   skins@6x.png   every skin with every hair colour
 *   tops@5x.png    every top on two builds                extras@5x.png  every extra, front and back and side
 *   stance@6x.png  every build in every stance            visitors@6x.png the looks a visitor can pick
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { lay } from "./compose.mjs";
import { loadPeople } from "./load.mjs";
import { P } from "./palette.mjs";
import { Pix, textWidth } from "./pix.mjs";

const dir = process.argv[2];
if (!dir) {
  console.error("Usage: node scripts/town-art/people.mjs <out dir>");
  process.exit(1);
}
mkdirSync(dir, { recursive: true });
const p = await loadPeople();
if (p.old) console.log("  (no lib/town-sprite.ts yet: these are the look test's people)");
const { W, H } = p;
const m = p.module ?? {};
const list = (name) => m[name] ?? [];
const BASE = { build: "average", skin: "light", hair: { style: "crop", colour: "brown" }, top: { style: "tee", colour: "teal" }, bottom: { style: "trousers", colour: "navy" }, shoes: "brown" };

const save = (pix, n, file) => {
  pix.scale(n).save(join(dir, file));
  console.log(`  ${join(dir, file)}`);
};
const put = (out, look, x, y, row = 0, frame = 0, flip = false) => lay(out, p.sheet(look), x, y, null, { x: frame * W, y: row * H, w: W, h: H, flip });
const label = (out, text, x, y) => out.text(x, y, text, P.cream);

// Four people, every cell.
{
  const who = [["wally", p.cast["house-wally"]], ["imogen", p.cast["house-imogen"]], ["vesper", p.cast["house-vesper"]], ["you", p.visitors[0]?.look]].filter(([, l]) => l);
  const out = new Pix((W + 2) * 18 + 2, (H + 12) * who.length + 2, P.road1);
  who.forEach(([name, look], i) => {
    label(out, name, 3, i * (H + 12) + 3);
    for (let r = 0; r < 3; r++) for (let f = 0; f < 6; f++) put(out, look, 2 + (r * 6 + f) * (W + 2), i * (H + 12) + 11, r, f);
  });
  save(out, 6, "walk@6x.png");
}
// The cast and the locals: front, side, back.
{
  const all = [...Object.entries(p.cast), ...Object.entries(p.locals)];
  const cols = 5;
  const cw = W * 3 + 10;
  const ch = H + 14;
  const out = new Pix(cols * cw, Math.ceil(all.length / cols) * ch, P.road1);
  all.forEach(([id, look], i) => {
    const x = (i % cols) * cw + 4;
    const y = Math.floor(i / cols) * ch + 2;
    put(out, look, x, y, 0);
    put(out, look, x + W, y, 2);
    put(out, look, x + W * 2, y, 1);
    label(out, id.replace(/^(house|local)-/, ""), x, y + H + 2);
  });
  save(out, 5, "cast@5x.png");
}
// A crowd on grass, road and paving.
{
  const out = new Pix(16 * (W + 2), 3 * (H + 6), P.g3);
  out.rect(0, H + 6, out.w, H + 6, P.road1).rect(0, 2 * (H + 6), out.w, H + 6, P.stone3);
  for (let i = 0; i < 48; i++) put(out, p.seed(`crowd-${i}`, (i * 37) % 360), (i % 16) * (W + 2) + 1, Math.floor(i / 16) * (H + 6) + 4, i % 7 === 5 ? 2 : i % 7 === 6 ? 1 : 0, i % 7 === 5 ? 2 : 0);
  save(out, 5, "crowd@5x.png");
}
if (!p.old) {
  const grid = (items, cols, draw, cw, ch, n, file, bg = P.road1) => {
    const out = new Pix(cols * cw, Math.ceil(items.length / cols) * ch, bg);
    items.forEach((it, i) => draw(out, it, (i % cols) * cw, Math.floor(i / cols) * ch));
    save(out, n, file);
  };
  grid(list("HAIR_STYLES"), 5, (out, style, x, y) => {
    const look = { ...BASE, hair: { style, colour: ["chestnut", "copper", "black", "blonde", "violet"][(x / (W * 3 + 8)) | 0] ?? "brown" } };
    [0, 2, 1].forEach((r, i) => put(out, look, x + 4 + i * W, y + 2, r));
    label(out, style, x + 4, y + H + 3);
  }, W * 3 + 8, H + 13, 5, "hair@5x.png");
  const faces = [];
  for (const skin of list("SKIN_TONES")) for (const face of [null, ...list("BEARDS"), "glasses", "shades"]) faces.push({ skin, face });
  grid(faces, 3 + list("BEARDS").length, (out, { skin, face }, x, y) => {
    const worn = face === "glasses" || face === "shades";
    const look = { ...BASE, skin, hair: { style: "crop", colour: skin === "deep" || skin === "ebony" ? "black" : "brown" }, ...(face && !worn ? { face } : {}), ...(worn ? { extras: [{ kind: face }] } : {}) };
    lay(out, p.sheet(look), x + 2, y + 1, null, { x: 0, y: 2, w: W, h: 24 });
  }, W + 4, 26, 8, "faces@8x.png", P.g3);
  const pairs = [];
  for (const skin of list("SKIN_TONES")) for (const colour of list("HAIR_COLOURS")) pairs.push({ skin, colour });
  grid(pairs, list("HAIR_COLOURS").length || 1, (out, { skin, colour }, x, y) => lay(out, p.sheet({ ...BASE, skin, hair: { style: "sidepart", colour } }), x + 1, y + 1, null, { x: 0, y: 2, w: W, h: 22 }), W + 2, 24, 6, "skins@6x.png", P.stone3);
  grid(list("TOP_STYLES"), 4, (out, style, x, y) => {
    const a = { ...BASE, top: { style, colour: "mustard", under: "white", trim: "burgundy" }, bottom: { style: "jeans", colour: "denim" } };
    const b = { ...a, build: "curvy", skin: "brown", hair: { style: "coils", colour: "black" }, bottom: { style: "skirt", colour: "plum" } };
    [0, 2, 1].forEach((r, i) => put(out, a, x + 4 + i * W, y + 2, r));
    put(out, b, x + 4 + 3 * W, y + 2, 0);
    label(out, style, x + 4, y + H + 3);
  }, W * 4 + 8, H + 13, 5, "tops@5x.png");
  grid(list("EXTRAS"), 6, (out, kind, x, y) => {
    const look = { ...BASE, stance: "hold", hair: { style: "bob", colour: "auburn" }, extras: [{ kind }] };
    [0, 2, 1].forEach((r, i) => put(out, look, x + 3 + i * W, y + 2, r));
    label(out, kind, x + 3, y + H + 3);
  }, W * 3 + 6, H + 13, 5, "extras@5x.png");
  const poses = [];
  for (const build of list("BUILDS")) for (const stance of list("STANCES")) poses.push({ build, stance });
  grid(poses, list("STANCES").length || 1, (out, { build, stance }, x, y) => {
    const look = { ...BASE, build, stance, top: { style: "shirt", colour: "aqua" }, bottom: { style: "trousers", colour: "brown" }, extras: stance === "hold" ? [{ kind: "book", colour: "red" }] : [] };
    put(out, look, x + 8, y + 2, 0);
    label(out, stance === "easy" ? build : stance, x + 1, y + H + 3);
  }, W + 18, H + 13, 6, "stance@6x.png");
  grid([...p.visitors], 6, (out, v, x, y) => {
    put(out, v.look, x + 2, y + 2, 0);
    put(out, v.look, x + 2 + W, y + 2, 1);
    label(out, v.id, x + 2 + W - (textWidth(v.id) >> 1), y + H + 3);
  }, W * 2 + 4, H + 13, 6, "visitors@6x.png");

  // ---- What the game relies on ----
  const faults = [];
  const say = (ok, text) => ok || faults.push(text);
  const cell = (sheet, r, f) => {
    const c = new Pix(W, H);
    lay(c, sheet, 0, 0, null, { x: f * W, y: r * H, w: W, h: H });
    return c;
  };
  const everyone = [...Object.entries(p.cast), ...Object.entries(p.locals), ...p.visitors.map((v) => [v.id, v.look]), ...Array.from({ length: 60 }, (_, i) => [`seed-${i}`, p.seed(`seed-${i}`, (i * 31) % 360)])];
  const colours = new Set();
  let slow = 0;
  for (const [id, look] of everyone) {
    const t = process.hrtime.bigint();
    const sheet = p.sheet(look);
    slow = Math.max(slow, Number(process.hrtime.bigint() - t) / 1e6);
    say(sheet.w === 144 && sheet.h === 120, `${id}: the sheet is ${sheet.w}x${sheet.h}`);
    const seen = new Set();
    for (let r = 0; r < 3; r++)
      for (let f = 0; f < 6; f++) {
        const c = cell(sheet, r, f);
        const b = c.bounds();
        if (!b) {
          faults.push(`${id}: cell ${r},${f} is empty`);
          continue;
        }
        say(b.y + b.h >= 39, `${id}: cell ${r},${f} floats (lowest row ${b.y + b.h - 1})`);
        seen.add(Buffer.from(c.data).toString("base64"));
        for (const [col] of c.colours()) colours.add(col);
      }
    say(seen.size === 18, `${id}: only ${seen.size} of 18 cells differ`);
    const front = cell(sheet, 0, 0).bounds();
    if (front) say(front.h >= 29 && front.h <= 39, `${id}: ${front.h} px tall`);
    const again = p.sheet(look);
    say(Buffer.compare(Buffer.from(sheet.data), Buffer.from(again.data)) === 0, `${id}: two drawings differ`);
  }
  for (const [name, key] of [["BUILDS", (v) => ({ build: v })], ["STANCES", (v) => ({ stance: v })], ["SKIN_TONES", (v) => ({ skin: v })], ["HAIR_STYLES", (v) => ({ hair: { style: v, colour: "brown" } })], ["HAIR_COLOURS", (v) => ({ hair: { style: "crop", colour: v } })], ["BEARDS", (v) => ({ face: v })], ["TOP_STYLES", (v) => ({ top: { style: v, colour: "teal" } })], ["BOTTOM_STYLES", (v) => ({ bottom: { style: v, colour: "navy" } })], ["CLOTH_COLOURS", (v) => ({ shoes: v, top: { style: "tee", colour: v } })], ["EXTRAS", (v) => ({ extras: [{ kind: v }] })]]) {
    say(list(name).length > 0, `${name} is empty`);
    for (const v of list(name))
      try {
        p.sheet({ ...BASE, ...key(v) });
      } catch (err) {
        faults.push(`${name} "${v}" throws: ${String(err?.message ?? err).split("\n")[0]}`);
      }
  }
  try {
    p.sheet({ build: "?", skin: "?", hair: { style: "?", colour: "?" }, top: { style: "?", colour: "?" }, bottom: { style: "?", colour: "?" }, shoes: "?", extras: [{ kind: "?" }] });
  } catch (err) {
    faults.push(`names it does not know throw: ${err?.message ?? err}`);
  }
  say(["coral", "teal", "violet", "amber"].every((id, i) => p.visitors[i]?.id === id), "the first four visitor looks are not coral, teal, violet, amber");
  console.log(`  ${everyone.length} people, ${colours.size} colours, the slowest sheet took ${slow.toFixed(1)} ms`);
  console.log(faults.length ? `  ${faults.length} faults:\n    ${faults.slice(0, 40).join("\n    ")}` : "  the contract holds");
}

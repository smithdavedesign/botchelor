#!/usr/bin/env node
/**
 * Small copies of the house-look portraits (public/cast/house-<name>-v5.webp, 768×1024) for the faces drawn at 22-173 px
 * across the show: 128, 256 and 384 px wide, the same 3:4, WebP. lib/portraits.ts portraitAt picks the smallest one
 * at least twice the drawn size; anything bigger keeps the full file. Writes public/cast/house-<name>-v5-<width>.webp.
 * Run again after a house portrait is redrawn:
 *
 *   node scripts/portrait-thumbs.mjs && node scripts/stamp-ai-marks.mjs
 */
import { readdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const ROOT = join(import.meta.dirname, "..");
const CAST = join(ROOT, "public", "cast");
// Keep in step with PORTRAIT_WIDTHS in lib/portraits.ts.
const WIDTHS = [128, 256, 384];

for (const file of readdirSync(CAST).filter((f) => /^house-[a-z]+-v5\.webp$/.test(f)).sort()) {
  const sizes = [];
  for (const width of WIDTHS) {
    const out = file.replace(/\.webp$/, `-${width}.webp`);
    const info = await sharp(join(CAST, file)).resize(width, Math.round((width * 4) / 3), { fit: "cover" }).webp({ quality: 78 }).toFile(join(CAST, out));
    sizes.push(`${width}: ${(info.size / 1024).toFixed(1)} KB`);
  }
  console.log(`${file} → ${sizes.join(", ")}`);
}

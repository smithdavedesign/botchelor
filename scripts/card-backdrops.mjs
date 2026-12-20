#!/usr/bin/env node
/**
 * The venue backdrops and the stage set at the size a character's card draws them, blurred behind it (lib/portraits.ts
 * cardBackdrop): 768 wide, the same shape, WebP at quality 62. Writes public/cast/<name>-card.webp beside each
 * venue-*-v*.webp and set-stage-*.webp. Run again after a backdrop is redrawn:
 *
 *   node scripts/card-backdrops.mjs && node scripts/stamp-ai-marks.mjs
 */
import { readdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const CAST = join(import.meta.dirname, "..", "public", "cast");
// Keep in step with CARD_BACKDROP_SIZE in lib/portraits.ts.
const WIDTH = 768;

for (const file of readdirSync(CAST).filter((f) => /^(venue-[a-z_]+-v\d+|set-stage-v\d+)\.webp$/.test(f)).sort()) {
  const out = file.replace(/\.webp$/, "-card.webp");
  const info = await sharp(join(CAST, file)).resize({ width: WIDTH }).webp({ quality: 62 }).toFile(join(CAST, out));
  console.log(`${file} → ${out}: ${(info.size / 1024).toFixed(1)} KB`);
}

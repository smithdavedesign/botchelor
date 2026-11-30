// Draws the banner laid over every audition tape (lib/audition-tape.ts) and writes it into lib/audition-tape-banner.ts.
//
// The banner is a picture made once, here, because the servers have no fonts to draw words with (lib/media-tools/image.ts
// draws its "AI" badge as strokes for the same reason). Run it again only to change the words: `node scripts/make-tape-banner.mjs`.
import { writeFileSync } from "node:fs";
import sharp from "sharp";

const W = 880;
const H = 96;
const WORDS = "Vote at botchelor.com/casting";
const MARK = "AI-made";

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="${(H - 4) / 2}" fill="rgb(24,14,30)" fill-opacity="0.84" stroke="rgb(255,255,255)" stroke-opacity="0.22" stroke-width="2"/>
  <text x="44" y="62" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="40" font-weight="700" fill="#ffffff">${WORDS}</text>
  <rect x="${W - 222}" y="22" width="184" height="52" rx="26" fill="#ffffff" fill-opacity="0.16"/>
  <text x="${W - 130}" y="59" text-anchor="middle" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="30" font-weight="600" fill="#ffffff">${MARK}</text>
</svg>`;

const png = await sharp(Buffer.from(svg)).png({ compressionLevel: 9, palette: true, colours: 64 }).toBuffer();
const b64 = png.toString("base64");
const lines = b64.match(/.{1,120}/g).map((l) => `  "${l}",`).join("\n");
writeFileSync(
  new URL("../lib/audition-tape-banner.ts", import.meta.url),
  `/**
 * The banner laid over every audition tape (lib/audition-tape.ts brandTape): "${WORDS}" and "${MARK}", a ${W}×${H} PNG.
 * Made by scripts/make-tape-banner.mjs, as a picture because the servers have no fonts to draw words with. Don't edit
 * it by hand: change the script and run it again.
 */
export const TAPE_BANNER_WORDS = ${JSON.stringify(WORDS)};
const B64 = [
${lines}
].join("");

/** The banner's bytes. */
export const tapeBannerPng = (): Buffer => Buffer.from(B64, "base64");
`,
);
console.log(`banner ${png.length} bytes, ${b64.length} base64 characters`);

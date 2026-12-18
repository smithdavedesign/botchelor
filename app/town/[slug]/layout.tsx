import localFont from "next/font/local";

/**
 * The town's own letters, for the names, the signs and what people say over the pixel art: Pixelify Sans (SIL Open Font
 * License, app/town/fonts/OFL.txt), as `--font-town`. Loaded by the streets alone, from files of our own, so no other
 * page pays for it. Japanese and Korean, which it doesn't have, use the system's (app/ux/town.css).
 *
 * In a layout, not in the page or its components: the tests draw those without Next, where a font can't be loaded.
 */
const town = localFont({ src: "../fonts/pixelify-sans-latin-wght-normal.woff2", weight: "400 700", style: "normal", display: "swap", variable: "--font-town", adjustFontFallback: false });
/**
 * The letters that file lacks: Ł, Ş, Č, ğ and the rest of Polish, Czech, Turkish and their neighbours. A family of its
 * own, named after the first in `--town-font`, and not fetched ahead: a browser asks for it only when somebody's name
 * has such a letter. Without it that one letter was the site's smooth type, and pushed the rest of the name off the grid.
 * Its range is the blocks of the letters it has (and the caron and double acute on their own): without one it stood for
 * every letter, so a Japanese or Korean name, an emoji or an arrow, which neither file has, fetched it to find that out.
 */
const townExt = localFont({ src: "../fonts/pixelify-sans-latin-ext-wght-normal.woff2", weight: "400 700", style: "normal", display: "swap", variable: "--font-town-ext", adjustFontFallback: false, preload: false, declarations: [{ prop: "unicode-range", value: "U+0100-024F, U+02C7, U+02DD, U+1E00-1EFF, U+2020, U+20A0-20CF" }] });

export default function TownStreetLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${town.variable} ${townExt.variable}`}>{children}</div>;
}

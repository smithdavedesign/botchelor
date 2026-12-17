import localFont from "next/font/local";

/**
 * The town's own letters, for the names, the signs and what people say over the pixel art: Pixelify Sans (SIL Open Font
 * License, app/town/fonts/OFL.txt), as `--font-town`. Loaded by the streets alone, from a file of our own, so no other
 * page pays for it. Japanese and Korean, which it doesn't have, use the system's (app/ux/town.css).
 *
 * In a layout, not in the page or its components: the tests draw those without Next, where a font can't be loaded.
 */
const town = localFont({ src: "../fonts/pixelify-sans-latin-wght-normal.woff2", weight: "400 700", style: "normal", display: "swap", variable: "--font-town", adjustFontFallback: false });

export default function TownStreetLayout({ children }: { children: React.ReactNode }) {
  return <div className={town.variable}>{children}</div>;
}

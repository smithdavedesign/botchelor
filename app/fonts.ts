import { Fraunces, Inter } from "next/font/google";

/**
 * The site's two faces, self-hosted by next/font (2026-11-27): they used to come from a render-blocking Google Fonts
 * @import at the top of globals.css, so the first paint waited on a second host and the headings jumped when Fraunces
 * landed. Now they're served from our own origin with size-adjusted fallbacks, and stylesheets reach them as
 * var(--font-display) and var(--font-body) (defaults on :where(:root) in globals.css).
 *
 * Fraunces comes with its whole design space: optical size, the SOFT axis (rounder terminals) and WONK (its leaning,
 * show-title letterforms), and a real italic for the show's quoted titles, which were a slanted roman before.
 *
 * Only the Latin files are preloaded (subsets): the latin-ext faces are still declared, by unicode range, and load when
 * a page uses one of their letters. The italic is its own call, not preloaded: few pages show it, and preloading it cost
 * every page its download. A separate call is a separate font-family, so the italic display rules name it first:
 * `font-family: var(--font-display-italic), var(--font-display), Georgia, serif` (tests/fonts.test.ts).
 */
export const display = Fraunces({
  subsets: ["latin"],
  style: "normal",
  axes: ["SOFT", "WONK", "opsz"],
  display: "swap",
  variable: "--font-display",
  fallback: ["Georgia", "serif"],
});

export const displayItalic = Fraunces({
  subsets: ["latin"],
  style: "italic",
  axes: ["SOFT", "WONK", "opsz"],
  display: "swap",
  preload: false,
  variable: "--font-display-italic",
  fallback: ["Georgia", "serif"],
});

export const body = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-body",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "sans-serif"],
});

/** The class that puts the variables on <html>. */
export const fontVariables = `${display.variable} ${displayItalic.variable} ${body.variable}`;

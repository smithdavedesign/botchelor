#!/usr/bin/env node
/**
 * The relationship chart maker (app/tools/relationship-chart, docs/relationship-chart.md) in a real browser, in two ways:
 *
 *   node scripts/relationship-chart-live.mjs              # the live page, used as a person would: into docs/screenshots/
 *   node scripts/relationship-chart-live.mjs --examples   # one finished chart in each language: into public/charts/
 *
 * LIVE_BASE is the site (https://botchelor.com by default) and CHROMIUM_PATH the browser, if it isn't found. CHART_PAGE
 * is the page's address where it isn't the site's own, with {code} for the language.
 *
 * Our own check by its user agent (lib/our-traffic.ts); its browser sends none of the page's events, so it is never
 * counted as a visitor. Nothing is written anywhere but here: the chart never leaves the browser.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import sharp from "sharp";
import { chromiumPath } from "./clips/daily-clip.mjs";

const BASE = process.env.LIVE_BASE ?? "https://botchelor.com";
const PATH = "/tools/relationship-chart";
const LANGUAGES = (process.env.ONLY ?? "en,es,pt,fr,de,ja,ko,id").split(",");
const PHONE = {
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 botchelor-live-check/1.0 (Claude)",
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
};
const DESKTOP = {
  userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36 botchelor-live-check/1.0 (Claude)",
  viewport: { width: 1360, height: 860 },
  deviceScaleFactor: 1,
};
const QUIET = /\/api\/e(?:\?|$)|google-analytics\.com|googletagmanager\.com|\/_vercel\/(insights|speed-insights)\//;
/** The example's size in public/charts, as lib/relationship-chart/example.ts says it. */
const EXAMPLE = { width: 800, height: 1000 };

const addressIn = (code) => (process.env.CHART_PAGE ? process.env.CHART_PAGE.replace("{code}", code) : `${BASE}${code === "en" ? "" : `/${code}`}${PATH}`);

const problems = [];
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) problems.push(what);
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || chromiumPath() });

/** The page with its chart standing still, in one language. */
async function opened(code, as) {
  const context = await browser.newContext({ ...as, acceptDownloads: true });
  await context.route(QUIET, (route) => route.abort());
  const page = await context.newPage();
  page.on("pageerror", (error) => check(false, `${code}: ${error.message}`));
  await page.goto(addressIn(code), { waitUntil: "domcontentloaded" });
  await page.locator("[data-id]").first().waitFor({ timeout: 30_000 });
  await page.waitForTimeout(1500);

  return page;
}

/** The picture the page saves, as bytes. */
async function saved(page) {
  const [file] = await Promise.all([page.waitForEvent("download", { timeout: 30_000 }), page.locator("[data-chart-save]").click()]);

  return sharp(await file.path());
}

async function examples() {
  mkdirSync("public/charts", { recursive: true });

  for (const code of LANGUAGES) {
    const page = await opened(code, DESKTOP);
    await page.locator('[data-cast="family"]').click();
    await page.waitForTimeout(2500);
    const file = join("public/charts", `${code}.webp`);
    const { size } = await (await saved(page)).resize(EXAMPLE).webp({ quality: 82 }).toFile(file);
    check(size < 120_000, `${file}: ${Math.round(size / 1000)} KB`);
    await page.context().close();
  }
}

try {
  if (process.argv.includes("--examples")) await examples();
} finally {
  await browser.close();
}

if (problems.length) process.exit(1);

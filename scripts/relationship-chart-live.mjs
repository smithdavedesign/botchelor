#!/usr/bin/env node
/**
 * The relationship chart maker (app/tools/relationship-chart, docs/relationship-chart.md) in a real browser, in two ways:
 *
 *   node scripts/relationship-chart-live.mjs              # the live page, used as a person would: into docs/screenshots/
 *   node scripts/relationship-chart-live.mjs --examples   # one finished chart in each language: into public/charts/
 *
 * LIVE_BASE is the site (https://botchelor.com by default), OUT_DIR where the first one's pictures go, and CHROMIUM_PATH
 * the browser, if it isn't found. CHART_PAGE is the page's address where it isn't the site's own, with {code} for the
 * language.
 *
 * The first one names three characters, says what one feels about another, saves the picture and opens the link as
 * somebody else, on a phone and on a desktop, and holds the page to its promise: no name typed into it is in anything
 * the browser sends. Our own check by its user agent (lib/our-traffic.ts), its events never reach the site, so it is
 * never counted as a visitor.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import sharp from "sharp";
import { chromiumPath } from "./clips/daily-clip.mjs";

const BASE = process.env.LIVE_BASE ?? "https://botchelor.com";
const OUT = process.env.OUT_DIR ?? "docs/screenshots";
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

/** The page with its chart standing still, in one language. `hash`: a chart somebody sent. */
async function opened(code, as, hash = "") {
  const context = await browser.newContext({ ...as, acceptDownloads: true });
  await context.route(QUIET, (route) => route.abort());
  const page = await context.newPage();
  page.on("pageerror", (error) => check(false, `${code}: ${error.message}`));
  await page.goto(`${addressIn(code)}${hash}`, { waitUntil: "domcontentloaded" });
  await page.locator("[data-id]").first().waitFor({ timeout: 30_000 });
  await page.waitForTimeout(1500);

  return page;
}

/** The picture the page saves, as bytes. */
async function saved(page) {
  const [file] = await Promise.all([page.waitForEvent("download", { timeout: 30_000 }), page.locator("[data-chart-save]").click()]);

  return sharp(await file.path());
}

const NAMES = ["Juno", "Solenne", "Ash"];

/** The page as somebody would use it, a picture a step. */
async function used(size, as) {
  const page = await opened("en", as);
  const press = as.hasTouch ? (x, y) => page.touchscreen.tap(x, y) : (x, y) => page.mouse.click(x, y);
  const face = (name) => page.locator(`[data-id][aria-label^="${name}"]`);
  const shot = (what) => page.screenshot({ path: join(OUT, `relationship-chart-${what}-${size}.png`) });
  const told = [];

  page.on("request", (request) => {
    if (NAMES.some((name) => `${request.url()}${request.postData() ?? ""}`.includes(name))) told.push(request.url());
  });

  // A name is under its face: press it, type, Enter, and the next one is up.
  const { x, y, width, height } = await page.locator("[data-id]").first().boundingBox();
  await press(x + width / 2, y + height + 14);

  for (const name of NAMES) {
    await page.waitForTimeout(500);
    await page.keyboard.type(name, { delay: 40 });
    await page.keyboard.press("Enter");
  }

  await page.waitForTimeout(1200);

  for (const name of NAMES) check((await face(name).count()) === 1, `${size}: ${name} is on the chart`);
  await shot("named");

  const middle = await face("Juno").boundingBox();
  await press(middle.x + middle.width / 2, middle.y + middle.height / 2);
  await page.waitForTimeout(600);
  await page.locator("[data-chart-dock] button", { hasText: "Ash" }).first().click();
  await page.getByRole("button", { name: "Hate" }).click();
  await page.locator("[data-chart-dock] input[type=text]").fill("won't share a taxi");
  await page.waitForTimeout(1200);
  await shot("feeling");
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForTimeout(900);

  const { width: wide, height: tall } = await (await saved(page)).metadata();
  check(wide === 1600 && tall === 2000, `${size}: the saved picture is ${wide} × ${tall}`);
  await page.waitForTimeout(1200);
  await shot("saved");
  check(told.length === 0, `${size}: no name typed here was sent anywhere${told.length ? `, but for ${told.join(", ")}` : ""}`);
  await page.context().close();
}

/** A chart written by hand into a link, opened by somebody else, and the page in another language. */
async function visited() {
  const sent = await opened("en", PHONE, "#Mira->Rafe:_has_a_crush_on;Rafe->Mira:_only_trusts;Mira<->Dex:_rivals&t=My_cast");
  check((await sent.locator("[data-id]").count()) === 3, "a chart written into a link by hand opens");
  await sent.screenshot({ path: join(OUT, "relationship-chart-link-phone.png") });
  await sent.context().close();

  const japanese = await opened("ja", PHONE);
  check((await japanese.locator("html").getAttribute("lang")) === "ja", "the page is there in Japanese");
  await japanese.screenshot({ path: join(OUT, "relationship-chart-japanese-phone.png") });
  await japanese.context().close();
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
  if (process.argv.includes("--examples")) {
    await examples();
  } else {
    mkdirSync(OUT, { recursive: true });
    await used("phone", PHONE);
    await used("desktop", DESKTOP);
    await visited();
  }
} finally {
  await browser.close();
}

if (problems.length) process.exit(1);

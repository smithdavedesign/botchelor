#!/usr/bin/env node
/**
 * Live proof of the free tools' pages: robots.txt keeps crawlers off the framework's prefetch requests (`/*_rsc=`,
 * lib/bots.ts), /tools gathers the free OC tools (app/tools/page.tsx), linked from a ship page's end
 * (app/tools/MoreTools.tsx), and a phone's first screen shows every tool on /tools and, on each tool's own page, what
 * it makes or its form. Phone and desktop, against the live site, into docs/screenshots/; the browser suite runs it on
 * its own build (scripts/e2e.mjs).
 *
 *   node scripts/tools-hub-live.mjs            # LIVE_BASE=https://botchelor.com by default; CHROMIUM_PATH if needed
 *
 * It comes as a search visitor does, without the 18+ cookie (the tools are open to them). It is our own check by its
 * user agent (lib/our-traffic.ts), and its browser sends none of the page's events (/api/e) or third-party analytics,
 * so it is never counted as a visitor. It only reads.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { chromiumPath } from "./clips/daily-clip.mjs";

const BASE = process.env.LIVE_BASE ?? "https://botchelor.com";
const OUT = process.env.OUT_DIR ?? "docs/screenshots";
const PHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 botchelor-live-check/1.0 (Claude)";
const DESKTOP_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36 botchelor-live-check/1.0 (Claude)";
const QUIET = /\/api\/e(?:\?|$)|google-analytics\.com|googletagmanager\.com|\/api\/ideas\/signal|\/_vercel\/(insights|speed-insights)\//;
const TOOLS = ["/tools/random-oc-generator", "/tools/oc-name-generator", "/tools/oc-questions", "/tools/ship-name-generator", "/tools/random-ship-generator", "/tools/relationship-chart", "/tools/oc-chemistry-test"];
/** What a browser leaves of the screen, not the screen: Safari's bars take 180 of an iPhone's 844px. */
const PHONE = { width: 390, height: 664 };
/** The languages whose words run longest, and one written without spaces. */
const LANGUAGES = ["", "/es", "/de", "/ja"];
/** What somebody came for, on whichever tool's page: the first character, name or trope, the pair's ship name, the button to a question, the chart's first face, else the form's button. */
const MADE = [".random-oc-name", ".names-list li strong", ".rship-name strong", ".questions-ask .button", "main [data-id]", ".tool-top .ship-form button"];

const problems = [];
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) problems.push(what);
};

// robots.txt: the prefetch rule for everyone and for the AI crawlers by name.
const robots = await (await fetch(`${BASE}/robots.txt`, { headers: { "user-agent": DESKTOP_UA } })).text();
check((robots.match(/^Disallow: \/\*_rsc=$/gm) ?? []).length === 2, "robots.txt disallows /*_rsc= in both groups");
check(/^Allow: \/$/m.test(robots), "robots.txt still allows /");

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || chromiumPath() });
try {
  for (const [label, opts] of [
    ["phone", { userAgent: PHONE_UA, viewport: PHONE, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }],
    ["desktop", { userAgent: DESKTOP_UA, viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 }],
  ]) {
    const ctx = await browser.newContext(opts);
    await ctx.route(QUIET, (route) => route.abort());
    const page = await ctx.newPage();

    // 1. The hub, as a search visitor lands on it: no gate, every tool linked, its own canonical and structured data.
    const res = await page.goto(`${BASE}/tools`, { waitUntil: "domcontentloaded" });
    check(res?.status() === 200 && new URL(page.url()).pathname === "/tools", `${label}: /tools opens with no gate (${res?.status()} ${new URL(page.url()).pathname})`);
    await page.locator("h1", { hasText: "Free tools for original characters" }).waitFor({ timeout: 20_000 }).catch(() => {});
    for (const path of TOOLS) check((await page.locator(`main a[href="${path}"]`).count()) > 0, `${label}: /tools links ${path}`);
    // A build under test names its own address, so only the live site's whole address is held.
    const canonical = new URL(await page.locator('link[rel="canonical"]').getAttribute("href"));
    check(canonical.pathname === "/tools" && (!BASE.startsWith("https:") || canonical.origin === BASE), `${label}: canonical is /tools`);
    const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
    check(ld.some((s) => s.includes('"ItemList"') && TOOLS.every((p) => s.includes(p))), `${label}: ItemList names every tool`);
    await page.screenshot({ path: join(OUT, `tools-hub-${label}.png`) });

    // 2. A ship page's end: the other tools and the hub.
    await page.goto(`${BASE}/ship/juniper/dex`, { waitUntil: "domcontentloaded" });
    const more = page.locator(".more-tools");
    await more.waitFor({ timeout: 20_000 }).catch(() => {});
    check((await more.locator('a[href="/tools"]').count()) === 1, `${label}: a ship page links the hub`);
    await more.evaluate((el) => el.scrollIntoView({ block: "center" })).catch(() => {});
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(OUT, `ship-more-tools-${label}.png`) });
    console.log(`${label}: ${(await more.innerText().catch(() => "")).replace(/\s+/g, " ").trim()}`);
    await ctx.close();
  }

  // 3. A phone's first screen: every tool on the hub, then on each tool's page what it makes, or its form.
  const phone = await browser.newContext({ userAgent: PHONE_UA, viewport: PHONE, isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: "reduce" });
  await phone.route(QUIET, (route) => route.abort());
  const page = await phone.newPage();
  /** Where the first or the last of what the first matching selector finds ends, and where the first screen does: at the tab bar, or at the strip with the button that rolls again. */
  const seen = (selectors, which) =>
    page.evaluate(
      ([wanted, last]) => {
        const boxes = (selector) =>
          [...document.querySelectorAll(selector)].flatMap((el) => {
            const box = el.getBoundingClientRect();

            return box.height > 0 ? [box] : [];
          });
        const found = wanted.map(boxes).find((list) => list.length > 0) ?? [];

        return {
          ends: Math.round((last ? found.at(-1) : found[0])?.bottom ?? 0),
          foot: Math.round(Math.min(innerHeight, ...boxes(".tabbar-nav, .tool-again").map((box) => box.top))),
          sideways: document.documentElement.scrollWidth > innerWidth,
        };
      },
      [selectors, which === "last"],
    );

  for (const language of LANGUAGES) {
    await page.goto(`${BASE}${language}/tools`, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => document.fonts.ready);
    const hub = await seen([".tools-hub .chip"], "last");
    check(hub.ends > 0 && hub.ends <= hub.foot && !hub.sideways, `first screen: ${language}/tools shows every tool by name (the last ends at ${hub.ends} of ${hub.foot}px)`);
    const paths = await page.locator(".tools-hub .chip").evaluateAll((links) => links.map((link) => new URL(link.href).pathname));

    for (const path of paths) {
      await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
      await page.evaluate(() => document.fonts.ready);
      await page.locator(MADE.join(", ")).first().waitFor({ timeout: 20_000 }).catch(() => {});
      const tool = await seen(MADE, "first");
      check(tool.ends > 0 && tool.ends <= tool.foot && !tool.sideways, `first screen: ${path} shows what it makes (it ends at ${tool.ends} of ${tool.foot}px)`);
    }
  }
  await phone.close();
} finally {
  await browser.close();
}
if (problems.length) console.error(`\n${problems.length} problem(s)`);
process.exit(problems.length ? 1 : 0);

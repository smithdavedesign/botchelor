#!/usr/bin/env node
/**
 * Live proof of the walkable town (docs/PRDs/walkable-heartsease.md): the header's Town door, the town filling the
 * window, a walk with the keys and with the pad, and, after that walk, somebody strolling a tile from where they stand,
 * and walking up to someone, on a desktop and on a phone; then the pixel art at two more hours (the Front in the
 * morning on a desktop, Old Town late on a phone) and Your figure's picker, against the live site, into
 * docs/screenshots/.
 *
 *   node scripts/town-live.mjs [prefix]      # LIVE_BASE=https://botchelor.com, OUT_DIR=docs/screenshots by default
 *
 * It only reads: every request that isn't a GET is blocked, so nobody is spoken to and nothing is kept. Our own check by
 * its user agent (lib/our-traffic.ts); it sends none of the page's events.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { chromiumPath } from "./clips/daily-clip.mjs";

const BASE = process.env.LIVE_BASE ?? "https://botchelor.com";
const OUT = process.env.OUT_DIR ?? "docs/screenshots";
const PREFIX = process.argv[2] ?? "town-full-screen";
const PHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 botchelor-live-check/1.0 (Claude)";
const DESKTOP_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36 botchelor-live-check/1.0 (Claude)";
const QUIET = /\/api\/e(?:\?|$)|google-analytics\.com|googletagmanager\.com|\/api\/ideas\/signal|\/_vercel\/(insights|speed-insights)\//;
const VIEWS = {
  desktop: { userAgent: DESKTOP_UA, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  phone: { userAgent: PHONE_UA, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 },
};
const problems = [];
const check = (ok, line) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${line}`);
  if (!ok) problems.push(line);
};

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromiumPath(), args: ["--use-angle=metal", "--ignore-gpu-blocklist"] }).catch(() => chromium.launch());
/** Where you stand, in the map's own pixels, and what the page says about itself. */
const state = (page) =>
  page.evaluate(() => {
    const root = document.querySelector("[data-town]");
    const you = document.querySelector('[data-testid="town-you"]');
    const frame = document.querySelector(".town-frame")?.getBoundingClientRect();
    return {
      scene: root?.getAttribute("data-scene") ?? null,
      district: root?.getAttribute("data-district") ?? null,
      x: Number(you?.dataset.x), y: Number(you?.dataset.y),
      fills: !!frame && frame.x <= 0 && frame.y <= 0 && frame.right >= innerWidth && frame.bottom >= innerHeight,
      header: !!document.querySelector(".site-header") && getComputedStyle(document.querySelector(".site-header")).display !== "none",
      sideways: document.documentElement.scrollWidth > innerWidth + 1,
      people: document.querySelectorAll("[data-figure]").length,
    };
  });
for (const [name, view] of Object.entries(VIEWS)) {
  const ctx = await browser.newContext(view);
  await ctx.route("**/*", (route) => (QUIET.test(route.request().url()) || route.request().method() !== "GET" ? route.abort() : route.continue()));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  page.on("console", (m) => m.type() === "error" && !/ERR_FAILED|net::/.test(m.text()) && errors.push(m.text().slice(0, 200)));
  if (name === "desktop") {
    await page.goto(`${BASE}/`, { waitUntil: "load" });
    const door = page.locator('.site-header a[href="/town"]').first();
    check(await door.isVisible().catch(() => false), "the header has a Town door");
    await page.locator(".site-header").first().screenshot({ path: join(OUT, `${PREFIX}-door-${name}.png`) }).catch(() => {});
  }
  const res = await page.goto(`${BASE}/town/neon-mile`, { waitUntil: "load" });
  check(res?.status() === 200, `${name}: /town/neon-mile answers ${res?.status()}`);
  await page.waitForSelector('[data-town][data-scene="drawn"]', { timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const before = await state(page);
  check(before.scene === "drawn", `${name}: the picture is drawn (${before.scene})`);
  check(before.fills && !before.header && !before.sideways, `${name}: the town is the whole window, no site header, no sideways scroll`);
  check(before.people > 3, `${name}: ${before.people} people are out`);
  await page.screenshot({ path: join(OUT, `${PREFIX}-${name}.png`) });
  if (name === "desktop") {
    await page.locator(".town-stage").focus();
    await page.keyboard.down("ArrowRight");
    await page.waitForTimeout(700);
    await page.keyboard.up("ArrowRight");
  } else {
    const right = await page.locator(".town-pad-right").boundingBox();
    await page.touchscreen.tap(right.x + right.width / 2, right.y + right.height / 2);
    // A tap is one step at most: hold the button the way a thumb does.
    await page.locator(".town-pad-right").dispatchEvent("pointerdown", { pointerId: 7, pointerType: "touch", isPrimary: true, bubbles: true });
    await page.waitForTimeout(700);
    await page.locator(".town-pad-right").dispatchEvent("pointerup", { pointerId: 7, pointerType: "touch", isPrimary: true, bubbles: true });
  }
  await page.waitForTimeout(400);
  const after = await state(page);
  check(after.x !== before.x || after.y !== before.y, `${name}: walking moves you (${before.x},${before.y} to ${after.x},${after.y})`);
  // From that walk on, people further off stroll a tile from where they stand and back (lib/town-stroll.ts): somebody
  // standing a tile out in the window, taken.
  const strolled = await page
    .waitForFunction(
      () => {
        for (const el of document.querySelectorAll("button.town-figure")) {
          const dx = Number(el.style.getPropertyValue("--town-dx") || 0);
          const dy = Number(el.style.getPropertyValue("--town-dy") || 0);
          const r = el.getBoundingClientRect();
          if ((dx || dy) && !("walking" in el.dataset) && r.left > 0 && r.right < innerWidth && r.top > 0 && r.bottom < innerHeight) return { id: el.dataset.figure, dx, dy };
        }
        return null;
      },
      null,
      { timeout: 45_000 },
    )
    .then(
      (h) => h.jsonValue(),
      () => null,
    );
  check(strolled !== null && (strolled.dx === 0 || strolled.dy === 0) && Math.abs(strolled.dx + strolled.dy) === 48, `${name}: somebody strolls a tile from where they stand (${JSON.stringify(strolled)})`);
  if (strolled) await page.screenshot({ path: join(OUT, `${PREFIX}-stroll-${name}.png`) });
  // Press the ground a step from the nearest of the cast: you walk there, and the button offers to talk.
  await page.evaluate(() => {
    const me = document.querySelector('[data-testid="town-you"]');
    const k = Number(document.querySelector("[data-town]").style.getPropertyValue("--town-k")) || 1;
    const near = [...document.querySelectorAll('[data-figure^="house-"]')].sort((a, b) => Math.hypot(a.dataset.x - me.dataset.x, a.dataset.y - me.dataset.y) - Math.hypot(b.dataset.x - me.dataset.x, b.dataset.y - me.dataset.y))[0];
    const world = document.querySelector(".town-world");
    const r = world.getBoundingClientRect();
    world.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: r.left + (Number(near.dataset.x) - 50) * k, clientY: r.top + Number(near.dataset.y) * k }));
  });
  await page.waitForTimeout(4000);
  const act = page.locator('[data-testid="town-act"]');
  check(await act.isVisible().catch(() => false), `${name}: walking up to someone offers "${(await act.textContent().catch(() => ""))?.trim()}"`);
  await page.screenshot({ path: join(OUT, `${PREFIX}-meet-${name}.png`) });
  check(errors.length === 0, `${name}: no errors on the page${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  await ctx.close();
}
// The pixel art (docs/town-art.md) at two more hours on two more streets, and the figures Your figure offers.
for (const [name, slug, hour] of [["desktop", "the-front", "morning"], ["phone", "old-town", "late"]]) {
  const ctx = await browser.newContext(VIEWS[name]);
  await ctx.route("**/*", (route) => (QUIET.test(route.request().url()) || route.request().method() !== "GET" ? route.abort() : route.continue()));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  page.on("console", (m) => m.type() === "error" && !/ERR_FAILED|net::/.test(m.text()) && errors.push(m.text().slice(0, 200)));
  const res = await page.goto(`${BASE}/town/${slug}?t=${hour}`, { waitUntil: "load" });
  check(res?.status() === 200, `${name}: /town/${slug}?t=${hour} answers ${res?.status()}`);
  await page.waitForSelector('[data-town][data-scene="drawn"]', { timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const seen = await state(page);
  check(seen.scene === "drawn" && seen.district === slug, `${name}: ${slug} ${hour === "late" ? "late at night" : `in the ${hour}`} is drawn (${seen.scene}, ${seen.district})`);
  await page.screenshot({ path: join(OUT, `${PREFIX}-${hour}-${name}.png`) });
  if (name === "phone") {
    await page.locator('button[data-track="town-you"]').evaluate((el) => el.click());
    await page.locator("dialog[open] .town-looks:not(.is-waiting) .town-look").first().waitFor({ timeout: 20_000 }).catch(() => {});
    const looks = await page.locator("dialog[open] .town-look").count();
    check(looks > 3, `${name}: Your figure offers ${looks} figures to walk as`);
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(OUT, `${PREFIX}-figure-${name}.png`) });
  }
  check(errors.length === 0, `${name}: no errors on ${slug}${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  await ctx.close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : "\nall good");
process.exit(problems.length ? 1 : 0);

#!/usr/bin/env node
/**
 * Live proof of the town's play (T4): the arcade on Neon Mile as a room you walk into, its cabinet's Keep the Light,
 * The Last Token's first step with Tuck, the token over the coin telescope on the Heights, the Journal, and the story
 * the cabinet tells once the quest is done, on a desktop and on a phone, against the live site, into docs/screenshots/.
 *
 *   node scripts/town-play-live.mjs [prefix]      # LIVE_BASE=https://botchelor.com, OUT_DIR=docs/screenshots by default
 *
 * It only reads: every request that isn't a GET is blocked, so nobody is spoken to and nothing is kept on the server.
 * The quest and the Journal live in the browser (lib/town-last-token.ts, lib/town-journal.ts), so a later step is set
 * there directly. Our own check by its user agent (lib/our-traffic.ts); it sends none of the page's events.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { chromiumPath } from "./clips/daily-clip.mjs";

const BASE = process.env.LIVE_BASE ?? "https://botchelor.com";
const OUT = process.env.OUT_DIR ?? "docs/screenshots";
const PREFIX = process.argv[2] ?? "town-play";
const PHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 botchelor-live-check/1.0 (Claude)";
const DESKTOP_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36 botchelor-live-check/1.0 (Claude)";
const QUIET = /\/api\/e(?:\?|$)|google-analytics\.com|googletagmanager\.com|\/api\/ideas\/signal|\/_vercel\/(insights|speed-insights)\//;
const VIEWS = {
  desktop: { userAgent: DESKTOP_UA, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  phone: { userAgent: PHONE_UA, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 },
};
const ARCADE = `${BASE}/town/neon-mile/in/arcade?t=evening`;
const problems = [];
const check = (ok, line) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${line}`);
  if (!ok) problems.push(line);
};

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromiumPath(), args: ["--use-angle=metal", "--ignore-gpu-blocklist"] }).catch(() => chromium.launch());

const open = async (page, url) => {
  const res = await page.goto(url, { waitUntil: "load" });
  await page.waitForSelector('[data-town][data-scene="drawn"]', { timeout: 45_000 }).catch(() => {});
  await page.waitForTimeout(2000);
  return res?.status();
};
/** Up the arcade to its lit cabinet, until the action button offers to play it. */
const upToCabinet = async (page) => {
  await page.locator(".town-stage").focus();
  const act = page.locator('[data-testid="town-act"] .town-act-main');
  await page.keyboard.down("ArrowUp");
  for (let i = 0; i < 50 && (await act.allInnerTexts()).join() !== "Play"; i++) await page.waitForTimeout(100);
  await page.keyboard.up("ArrowUp");
  await page.waitForTimeout(400);
  return (await act.allInnerTexts()).join();
};

for (const [name, view] of Object.entries(VIEWS)) {
  const ctx = await browser.newContext(view);
  await ctx.route("**/*", (route) => (QUIET.test(route.request().url()) || route.request().method() !== "GET" ? route.abort() : route.continue()));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  page.on("console", (m) => m.type() === "error" && !/ERR_FAILED|net::/.test(m.text()) && errors.push(m.text().slice(0, 200)));

  // The arcade, a room of its own, with a token over whoever starts The Last Token.
  const status = await open(page, ARCADE);
  check(status === 200, `${name}: the arcade answers ${status}`);
  const room = await page.locator("[data-town]").getAttribute("data-scene");
  const marked = await page.locator('[data-testid="town-token"]').evaluateAll((els) => els.map((e) => e.closest("[data-figure]")?.getAttribute("data-figure")));
  check(room === "drawn" && marked.length === 1, `${name}: the room is drawn, with a token over ${marked.join(", ")}`);
  await page.screenshot({ path: join(OUT, `${PREFIX}-arcade-${name}.png`) });

  // Walking up to the one with the token: the quest's first line, over their head.
  const who = marked[0] ?? "local-tuck";
  await page.locator(`[data-figure="${who}"]`).click();
  const started = await page.waitForFunction(() => (localStorage.getItem("bz_town_quest") ?? "").includes('"done":1'), null, { timeout: 20_000 }).then(() => true, () => false);
  await page.waitForTimeout(800);
  const said = (await page.locator(".town-bubble").allInnerTexts()).join(" ");
  check(started && /last token/i.test(said), `${name}: ${who} starts The Last Token ("${said.slice(0, 90)}")`);
  await page.keyboard.press("Escape").catch(() => {});
  await page.screenshot({ path: join(OUT, `${PREFIX}-token-${name}.png`) });

  // The cabinet: Keep the Light, played for a few seconds.
  await open(page, ARCADE);
  check((await upToCabinet(page)) === "Play", `${name}: the lit cabinet offers Play`);
  await page.locator('[data-testid="town-act"]').click();
  await page.locator('[data-testid="town-cabinet"]').waitFor({ timeout: 10_000 }).catch(() => {});
  const screen = page.locator(".town-cabinet-screen");
  if (name === "phone") await screen.tap();
  else await page.keyboard.press("Space");
  for (let i = 0; i < 25; i++) {
    await page.waitForTimeout(200);
    if (name === "phone") await screen.tap({ position: { x: i % 3 ? 40 : 300, y: 100 } });
    else await page.keyboard.press(i % 3 ? "ArrowLeft" : "ArrowRight");
  }
  const phase = await page.locator('[data-testid="town-cabinet"]').getAttribute("data-phase").catch(() => null);
  check(phase === "playing" || phase === "over", `${name}: Keep the Light plays (${phase})`);
  await page.screenshot({ path: join(OUT, `${PREFIX}-cabinet-${name}.png`) });

  // Two steps in, standing in front of the coin telescope on the Heights: a token hangs over it.
  await page.evaluate(() => {
    localStorage.setItem("bz_town_quest", JSON.stringify({ done: 2 }));
    localStorage.setItem("bz_town_at", JSON.stringify({ x: 600, y: 1512, slug: "the-heights", map: "89x78" }));
  });
  await open(page, `${BASE}/town/the-heights?t=evening`);
  const act = (await page.locator('[data-testid="town-act"]').allInnerTexts()).join(" ");
  const scope = await page.locator('[data-testid="town-token"].is-thing').count();
  check(scope === 1 && /telescope/i.test(act), `${name}: the telescope has its token, and the button says "${act.trim()}"`);
  await page.screenshot({ path: join(OUT, `${PREFIX}-telescope-${name}.png`) });

  // The Journal: who you walked up to, and the quest's next step.
  await page.getByRole("button", { name: "Journal", exact: true }).click();
  await page.locator('[data-testid="town-journal"]').waitFor({ timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(500);
  const journal = (await page.locator('[data-testid="town-journal"]').innerText().catch(() => "")).replace(/\n+/g, " | ");
  check(/telescope/i.test(journal) && /Met at/.test(journal), `${name}: the Journal keeps who you met and says what's next ("${journal.slice(0, 120)}")`);
  await page.screenshot({ path: join(OUT, `${PREFIX}-journal-${name}.png`) });

  // Done: the cabinet tells the token's story before the game.
  await page.evaluate(() => localStorage.setItem("bz_town_quest", JSON.stringify({ done: 4 })));
  await open(page, ARCADE);
  await upToCabinet(page);
  await page.locator('[data-testid="town-act"]').click();
  const story = await page.locator('[data-testid="town-cabinet-story"]').waitFor({ timeout: 10_000 }).then(() => true, () => false);
  check(story, `${name}: with the quest done the cabinet tells its story`);
  await page.screenshot({ path: join(OUT, `${PREFIX}-story-${name}.png`) });

  check(errors.length === 0, `${name}: no errors on the page${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  await ctx.close();
}
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : "\nall good");
process.exit(problems.length ? 1 : 0);

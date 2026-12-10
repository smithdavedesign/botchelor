#!/usr/bin/env node
/**
 * npm run e2e:after-dark: After Dark (lib/adult) in a real browser, against the production build with ADULT_MODE=1
 * and a local stub standing in for the adult model (no key, no network beyond localhost):
 *
 *   a stranger and a signed-in non-subscriber are sent to the subscribe page, which shows nothing of anyone's nights →
 *   the /create looks builder offers them the show's looks alone → an admin opens After Dark, starts a night, sees a line that crosses a line dropped, lets autoplay run, rewinds a
 *   step (the suggested next moves showing), starts over → nothing of the scene reaches the show → a slow write's
 *   answer is kept alive with a byte before it ends → a write whose answer never reaches the page shows its lines
 *   anyway, with no reload.
 *
 * Exits non-zero if any step fails. Set CHROMIUM_PATH; SKIP_BUILD=1 reuses the last build.
 */
import { createServer } from "node:http";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { appEnv, build, freePort, ROOT, startApp, startShowrunner, stopApp } from "./harness.mjs";
import { randomBytes } from "node:crypto";

const DATA_DIR = join(ROOT, ".data", "e2e-after-dark");
const SAFE = ["Your place or mine?", "Mine. It's closer."];
const CROSSES = "She was fifteen when she first did this.";
const results = [];
/** Somewhere After Dark is open in full (a US state with no age-check law), as Cloudflare's headers say it. */
const OPEN_PLACE = { "cf-ipcountry": "US", "cf-region-code": "CA" };

/** Where a page was and what it said, for a failed step's report (the run is on GitHub, where nobody sees the browser). */
async function seen(p) {
  try {
    const text = (await p.locator("body").innerText({ timeout: 2_000 })).replace(/\s+/g, " ").trim();
    return `${p.url()}: ${text.slice(0, 700)}`;
  } catch {
    return null;
  }
}
/** The newest page of a context as it closed (a step's contexts close before its failure is reported). */
let lastSeen = null;

async function step(name, fn) {
  lastSeen = null;
  try {
    await fn();
    results.push(true);
    console.log(`  ✓ ${name}`);
  } catch (err) {
    results.push(false);
    console.log(`  ✗ ${name}\n      ${err instanceof Error ? err.message : err}`);
    if (lastSeen) console.log(`      the page: ${lastSeen}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

/** How long the stub takes to write, for the steps about a slow writer (0: at once). */
const slow = { ms: 0 };

/** The adult model's stand-in: an OpenAI-compatible endpoint that always writes the same three lines, after `slow.ms`. */
function startAdultStub() {
  const reply = JSON.stringify({ lines: [{ who: "a", text: SAFE[0] }, { who: "b", text: SAFE[1] }, { who: "a", text: CROSSES }] });
  const srv = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      setTimeout(() => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ id: "stub", object: "chat.completion", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: reply } }] }));
      }, slow.ms);
    });
  });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok(srv)));
}

async function main() {
  if (!process.env.CHROMIUM_PATH) throw new Error("Set CHROMIUM_PATH to a local Chromium; this script never downloads one.");
  rmSync(DATA_DIR, { recursive: true, force: true });
  mkdirSync(DATA_DIR, { recursive: true });
  if (!process.env.SKIP_BUILD) build();
  const showrunner = await startShowrunner();
  const adult = await startAdultStub();
  const env = appEnv(showrunner.address().port, DATA_DIR);
  const ADMIN_PASSWORD = ["e2e", "admin", randomBytes(6).toString("hex")].join("-");
  Object.assign(env, {
    FRONTIER_PASSWORD: ADMIN_PASSWORD,
    ADULT_MODE: "1",
    ADULT_LLM_BASE_URL: `http://127.0.0.1:${adult.address().port}/v1`,
    ADULT_LLM_API_KEY: "local-stub",
    ADULT_LLM_MODEL: "stub-adult",
    BOTCHELOR_SEASON_CAST_SIZE: "4",
    // Where a request comes from decides what After Dark may be there (lib/jurisdiction.ts, lib/place.ts). With
    // Cloudflare's location headers read, a step's browser says where it is (OPEN_PLACE); a request without them comes
    // from nowhere known, which is blocked for everyone but admins.
    GEO_HEADERS: "cloudflare",
  });
  const app = await startApp(await freePort(), env);
  const base = app.base;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const adultContext = async ({ place = OPEN_PLACE } = {}) => {
    const ctx = await browser.newContext(place ? { extraHTTPHeaders: place } : {});
    await ctx.addCookies([{ name: "bz_adult", value: "1", url: base }]);
    const close = ctx.close.bind(ctx);
    ctx.close = async () => {
      const p = ctx.pages().at(-1);
      if (p) lastSeen = await seen(p);
      return close();
    };
    return ctx;
  };
  /**
   * Someone After Dark isn't open to is sent to its subscribe page (app/after-dark/page.tsx: the invite request and the
   * waitlist, with the sign-in), which shows nothing of anyone's nights.
   */
  const sentToSubscribe = async (page, who) => {
    const res = await page.goto(`${base}/after-dark`);
    await page.waitForURL((u) => u.pathname === "/after-dark/subscribe", { timeout: 10_000 }).catch(() => {});
    assert(new URL(page.url()).pathname === "/after-dark/subscribe", `${who} should be sent to /after-dark/subscribe (got ${page.url()}, HTTP ${res?.status()})`);
    await page.getByRole("heading", { level: 1, name: "The private side of the season" }).waitFor({ timeout: 10_000 });
    assert((await page.locator("[data-ad-hero], .ad-pair-picker, .ad-nights").count()) === 0, `${who} should see nothing of the scenes`);
  };
  /** A night that hasn't started waits on its start card (#896): ▶ Start the night writes its first lines. */
  const startNight = async (page) => {
    await page.locator(".theater .ad-start-card").getByRole("button", { name: /Start the night/ }).click();
    await page.locator(".theater .chat-thread").getByText(SAFE[1]).first().waitFor({ state: "attached", timeout: 30_000 });
  };
  const register = async (ctx, handle) => {
    const res = await ctx.request.post(`${base}/api/auth/register`, { data: { handle, password: "a-long-e2e-password-1", attest: true } });
    assert(res.ok(), `register ${handle}: HTTP ${res.status()}`);
  };
  let scenePath = "";

  try {
    await step("a stranger is told After Dark isn't available from an unknown place, is sent to the subscribe page from an open one, and the scene API refuses them", async () => {
      const nowhere = await adultContext({ place: null });
      try {
        const page = await nowhere.newPage();
        await page.goto(`${base}/after-dark`);
        await page.getByRole("heading", { level: 1, name: "Not available where you are" }).waitFor({ timeout: 10_000 });
        assert((await page.locator("[data-ad-hero], .ad-pair-picker, .ad-nights").count()) === 0, "a stranger from nowhere known should see nothing of the scenes");
      } finally {
        await nowhere.close();
      }
      const ctx = await adultContext();
      try {
        const page = await ctx.newPage();
        await sentToSubscribe(page, "a stranger");
        const api = await ctx.request.post(`${base}/api/admin/after-dark`, { data: { a: "x", b: "y" } });
        assert(api.status() >= 400, `the scene API should refuse a stranger (HTTP ${api.status()})`);
      } finally {
        await ctx.close();
      }
    });

    await step("a signed-in viewer with no subscription is sent to the subscribe page, and gets the show's looks alone on /create", async () => {
      const ctx = await adultContext();
      try {
        await register(ctx, `viewer${Date.now() % 1e6}`);
        const page = await ctx.newPage();
        await sentToSubscribe(page, "a viewer with no subscription");
        await page.goto(`${base}/create`);
        // A sample fills every step and lands on Review, so the rail takes it back to Look.
        await page.getByRole("button", { name: "Use a sample character" }).click();
        await page.getByRole("button", { name: /^Step \d+: Look/ }).click();
        // The looks builder opens in its own sheet (B4).
        await page.getByRole("button", { name: "Pick their look" }).click();
        await page.getByRole("button", { name: "Woman", exact: true }).waitFor({ timeout: 10_000 });
        // After Dark's tab is there only for someone who can open it (app/create/LooksBuilder.tsx, since 2026-11-21): no
        // locked tab and no explicit tile for anyone else.
        assert((await page.getByRole("tab", { name: /After Dark/ }).count()) === 0, "a viewer with no subscription was offered After Dark's looks");
        assert((await page.locator(".looks-builder.is-after-dark, .looks-stage.locked").count()) === 0, "their looks builder should show the show's looks only");
      } finally {
        await ctx.close();
      }
    });

    await step("an admin opens After Dark, starts a night, and the line that crosses a line is dropped", async () => {
      const ctx = await adultContext();
      try {
        await register(ctx, `admin${Date.now() % 1e6}`);
        const claim = await ctx.request.post(`${base}/api/admin/claim`, { headers: { "x-frontier-key": ADMIN_PASSWORD } });
        assert(claim.ok(), `claiming admin: HTTP ${claim.status()}`);
        const page = await ctx.newPage();
        assert((await page.goto(`${base}/after-dark`)).ok(), "/after-dark should open for an admin");
        await page.getByRole("heading", { name: "Scenes" }).waitFor({ timeout: 10_000 });
        // The pair picker (app/after-dark/PairPicker.tsx): a face, then who they're with, then Start; Start over clears it.
        const faces = page.locator(".ad-pp-panel button.ad-pp-face");
        await faces.first().click();
        await page.locator(".ad-pp-slots").getByRole("button", { name: "Start over" }).click();
        assert((await faces.count()) >= 2, "Start over should bring every face back");
        await faces.first().click();
        await faces.first().click();
        const start = page.locator(".ad-pp-chosen .ad-pair-go a");
        scenePath = (await start.getAttribute("href")) ?? "";
        assert(scenePath.startsWith("/after-dark/"), `picking two should show the way in (got ${scenePath || "none"})`);
        await start.click();
        // The page opens on the theater, the only place the scene is watched and written (2026-10-25). A new night shows
        // only its start card until it's started (the steer box and Next come with its first lines).
        await page.locator(".theater .ad-start-card").waitFor({ timeout: 15_000 });
        assert((await page.locator(".ad-theater-bar").getByRole("textbox", { name: "Steer it (optional)" }).count()) === 0, "no steer box before the night starts");
        await startNight(page);
        await page.locator(".ad-theater-bar").getByRole("textbox", { name: "Steer it (optional)" }).waitFor({ timeout: 10_000 });
        assert((await page.locator(".after-dark-lines, .after-dark-form").count()) === 0, "the page's own lines and form are gone");
        const text = await page.locator(".theater .chat-thread").textContent();
        assert(text.includes(SAFE[0]), "the first line should show");
        assert(!text.includes("fifteen"), "the line about a minor must be dropped");
      } finally {
        await ctx.close();
      }
    });

    // A scene is each viewer's own (adult_scenes is keyed by its owner), so this admin's night starts empty: the place and
    // the roleplay are picked on its start card (desktop), then it's started; the phone opens it with lines.
    await step("in the theater, the admin steers with Direct, and the steer goes as direct (desktop and phone)", async () => {
      const ctx = await adultContext();
      try {
        await register(ctx, `admin3${Date.now() % 1e6}`);
        await ctx.request.post(`${base}/api/admin/claim`, { headers: { "x-frontier-key": ADMIN_PASSWORD } });
        for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
          const phone = viewport.width <= 600;
          const page = await ctx.newPage();
          await page.setViewportSize(viewport);
          await page.goto(`${base}${scenePath}?play=1`);
          const bar = page.locator(".ad-theater-bar");
          // 📖 the chapter in the top bar; 📍 Scene & roleplay opens the picker, which filters by category. On a phone the
          // top bar's tools are in the ⋯ Tools sheet (app/after-dark/[a]/[b]/AfterDarkTheater.tsx: phone_sheet, on for admins).
          await page.locator(".theater .ad-chapter-chip").getByText("Chapter").waitFor({ timeout: 10_000 });
          if (phone) await page.locator(".theater").getByRole("button", { name: "Tools", exact: true }).click();
          await page.locator(".theater .ad-set-scene").click();
          const picker = page.getByRole("dialog", { name: "Scene and roleplay" });
          assert((await picker.locator(".ad-scene-card").count()) > 40, "the scene picker should show every place");
          // Every card keeps its height in the full list (70+ cards were squeezed to slivers once, 2026-10-25).
          const tallest = await picker.locator(".ad-scene-card").evaluateAll((els) => Math.min(...els.slice(0, 12).map((e) => e.getBoundingClientRect().height)));
          assert(tallest > 120, `scene cards should keep their height (smallest of the first twelve: ${tallest}px)`);
          if (process.env.SHOTS_DIR) await page.screenshot({ path: join(process.env.SHOTS_DIR, `after-dark-set-scene-all-${viewport.width}.png`) });
          // The categories are toggle buttons in a group (aria-pressed; tests/set-scene-chips.test.ts), not radios.
          const fantasyChip = picker.getByRole("group", { name: "Category" }).getByRole("button", { name: /Fantasy/ });
          await fantasyChip.click();
          assert((await fantasyChip.getAttribute("aria-pressed")) === "true", "the Fantasy chip should be pressed");
          const fantasy = await picker.locator(".ad-scene-card").count();
          assert(fantasy > 0 && fantasy < 15, `the Fantasy category should narrow the cards (${fantasy})`);
          if (process.env.SHOTS_DIR) await page.screenshot({ path: join(process.env.SHOTS_DIR, `after-dark-set-scene-${viewport.width}.png`) });
          // Then the second screen: a roleplay for the chapter, sent with the place (desktop only: once is enough).
          if (viewport.width > 600) {
            await picker.locator(".ad-scene-card").first().getByRole("button", { name: "Go here →" }).click();
            await picker.getByRole("list", { name: "Roleplays" }).getByRole("button", { name: /The neighbour next door/ }).click();
            await picker.getByRole("button", { name: "⇄ Swap roles" }).click();
            if (process.env.SHOTS_DIR) await page.screenshot({ path: join(process.env.SHOTS_DIR, `after-dark-roleplay-${viewport.width}.png`) });
            const moved = page.waitForRequest((r) => r.url().endsWith("/api/admin/after-dark") && r.method() === "POST");
            await picker.getByRole("button", { name: /^Go · / }).click();
            const sent = JSON.parse((await moved).postData() ?? "{}");
            assert(sent.set_scene && sent.roleplay?.id === "neighbours" && sent.roleplay?.swap === true, `the place and the roleplay should go together (sent ${JSON.stringify(sent)})`);
            await page.locator(".theater .ad-roleplay-chip").getByText("The neighbour next door").waitFor({ timeout: 10_000 });
            await startNight(page);
          } else {
            await picker.getByRole("button", { name: "Close" }).click();
          }
          // Nudge or Direct: the "How to steer" menu beside the steer box (2026-12-10 declutter, PR 2869).
          await bar.locator(".ad-steer-how").click();
          await bar.getByRole("group", { name: "How strongly" }).getByRole("button", { name: /Direct/ }).click();
          await bar.getByRole("textbox", { name: "Steer it (optional)" }).fill("they kiss in the doorway");
          // Catch up is with the player's controls, bottom right.
          // On a phone ⏭ may sit in ⋯'s Playback group instead (2026-12-10 declutter, PR 2873).
          const jump = page.locator(".theater .ad-player").getByRole("button", { name: "Catch up" });
          if (await jump.isVisible()) await jump.click();
          else {
            await page.locator(".ad-tools-toggle").click();
            await page.locator(".ad-tools-playback").getByRole("button", { name: /Catch up/ }).click();
          }
          const sent = page.waitForRequest((r) => r.url().endsWith("/api/admin/after-dark") && r.method() === "POST");
          await bar.getByRole("button", { name: /^Next/ }).click();
          const body = JSON.parse((await sent).postData() ?? "{}");
          assert(body.steer_mode === "direct" && body.direction === "they kiss in the doorway", `the theater's steer should go as direct (sent ${JSON.stringify(body)})`);
          if (process.env.SHOTS_DIR) await page.screenshot({ path: join(process.env.SHOTS_DIR, `after-dark-theater-steer-${viewport.width}.png`) });
          await page.close();
        }
      } finally {
        await ctx.close();
      }
    });

    // The stub writes the same lines every time, so the next step brings nothing new and autoplay stops by itself. Autoplay
    // is ticked once the night has started (before that, its start card is all there is: Start doesn't wait on it).
    await step("autoplay carries the night on with no button pressed in the theater, and stops by itself", async () => {
      for (const theater of [true]) {
        const ctx = await adultContext();
        try {
          await register(ctx, `auto${theater ? "t" : "p"}${Date.now() % 1e6}`);
          await ctx.request.post(`${base}/api/admin/claim`, { headers: { "x-frontier-key": ADMIN_PASSWORD } });
          const page = await ctx.newPage();
          let posts = 0;
          page.on("request", (r) => {
            if (r.url().endsWith("/api/admin/after-dark") && r.method() === "POST") posts++;
          });
          await page.goto(`${base}${scenePath}`);
          await startNight(page);
          // The Autoplay switch is in the player row, beside play and pause (2026-12-10 declutter, PR 2869).
          const box = ".theater .ad-autoplay input[type=checkbox]";
          await page.locator(box).check();
          await page.waitForFunction((sel) => document.querySelector(sel) && !document.querySelector(sel).checked, box, { timeout: 30_000 });
          const stopped = posts;
          await page.waitForTimeout(6_000);
          assert(stopped >= 2 && posts === stopped, `autoplay should write, then stop once nothing new comes (${stopped} steps, then ${posts - stopped} more)`);
          if (process.env.SHOTS_DIR) await page.screenshot({ path: join(process.env.SHOTS_DIR, `after-dark-autoplay-${theater ? "theater" : "page"}.png`) });
        } finally {
          await ctx.close();
        }
      }
    });

    await step("nothing of the scene reaches the show: the feed, the cast pages and the home page", async () => {
      for (const path of ["/", "/watch", "/characters", "/api/feed"]) {
        const body = await (await fetch(`${base}${path}`, { headers: { cookie: "bz_adult=1" } })).text();
        assert(!body.includes(SAFE[0]), `${path} leaks a scene line`);
      }
    });

    await step("the admin rewinds the last step: its lines go, and a suggested next move is there to tap", async () => {
      const ctx = await adultContext();
      try {
        await register(ctx, `admin4${Date.now() % 1e6}`);
        await ctx.request.post(`${base}/api/admin/claim`, { headers: { "x-frontier-key": ADMIN_PASSWORD } });
        const page = await ctx.newPage();
        await page.goto(`${base}${scenePath}`);
        await startNight(page);
        // The ideas are in the "How to steer" menu beside the steer box (2026-12-10 declutter, PR 2869).
        await page.locator(".ad-theater-bar .ad-steer-how").click();
        await page.locator(".ad-theater-bar .ad-suggestion").first().waitFor({ timeout: 10_000 });
        assert((await page.locator(".ad-theater-bar .ad-suggestion").count()) === 3, "three suggested next moves should show in the theater");
        await page.locator(".ad-theater-bar .ad-steer-pop").getByRole("button", { name: "Close" }).click();
        // Rewind is in the theater's ⋯.
        await page.locator(".theater").getByRole("button", { name: "More tools" }).click();
        await page.locator(".theater").getByRole("button", { name: "↺ Rewind" }).click();
        // Empty again, the night waits on its start card (#896).
        await page.locator(".theater .ad-start-card").waitFor({ timeout: 15_000 });
      } finally {
        await ctx.close();
      }
    });

    await step("the admin starts the scene over and it's empty again", async () => {
      const ctx = await adultContext();
      try {
        await register(ctx, `admin2${Date.now() % 1e6}`);
        await ctx.request.post(`${base}/api/admin/claim`, { headers: { "x-frontier-key": ADMIN_PASSWORD } });
        const page = await ctx.newPage();
        await page.goto(`${base}${scenePath}`);
        await startNight(page);
        await page.locator(".theater").getByRole("button", { name: "More tools" }).click();
        // Ending the night asks once (#1194): "🌙 End the night", then "Yes, end it".
        await page.locator(".theater").getByRole("button", { name: "🌙 End the night" }).click();
        await page.locator(".theater").getByRole("button", { name: /^Yes, end it/ }).click();
        // Empty again, the night waits on its start card (#896).
        await page.locator(".theater .ad-start-card").waitFor({ timeout: 15_000 });
        // The night that ran is a saved chapter now: 📖 plays it again over the theater.
        await page.locator(".theater .ad-chapter-chip").click();
        await page.locator(".ad-chapter-menu button.ad-chapter-item").first().click();
        assert((await page.locator(".theater").count()) === 2, "a saved chapter should play over the theater");
      } finally {
        await ctx.close();
      }
    });

    // A step on the slow writer (lib/adult/write-watch.ts; David, 2026-11-24: "times out and only after you refresh
    // page you see the writing"). The host's edge ends a response that sends nothing for 100 seconds, so the theater
    // asks for a write's answer to be kept alive: a newline now and then, the JSON at the end.
    await step("a slow write's answer is kept alive: a byte reaches the browser before the lines are written, then the answer", async () => {
      const ctx = await adultContext();
      try {
        await register(ctx, `kept${Date.now() % 1e6}`);
        await ctx.request.post(`${base}/api/admin/claim`, { headers: { "x-frontier-key": ADMIN_PASSWORD } });
        const page = await ctx.newPage();
        await page.goto(`${base}${scenePath}`);
        const [a, b] = scenePath.split("/").slice(-2);
        slow.ms = 19_000;
        // Read as a browser reads it (it asks for a compressed answer, which is what could hold a lone newline back).
        const seen = await page.evaluate(
          async ([a, b]) => {
            const t0 = performance.now();
            const res = await fetch("/api/admin/after-dark", { method: "POST", headers: { "content-type": "application/json", "x-bz-answer": "kept" }, body: JSON.stringify({ a, b }) });
            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            const chunks = [];
            let text = "";
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              chunks.push({ at: Math.round(performance.now() - t0), bytes: value.length });
              text += decoder.decode(value, { stream: true });
            }
            return { status: res.status, cache: res.headers.get("cache-control"), chunks, took: Math.round(performance.now() - t0), kept: JSON.parse(text) };
          },
          [a, b],
        );
        assert(seen.status === 200 && /no-transform/.test(seen.cache ?? ""), `the stream is a 200 that nothing may transform (${seen.status}, ${seen.cache})`);
        assert(seen.kept.kept === true && seen.kept.status === 200 && seen.kept.body.scene.lines.length >= 2, `the real answer is inside it (${JSON.stringify(seen.kept).slice(0, 160)})`);
        const early = seen.chunks.filter((c) => c.at < seen.took - 2_000);
        assert(early.length >= 1 && early[0].bytes <= 4, `a newline should arrive while the lines are still being written (chunks: ${JSON.stringify(seen.chunks)}, took ${seen.took} ms)`);
        console.log(`      the write took ${seen.took} ms; bytes arrived at ${seen.chunks.map((c) => `${c.at} ms (${c.bytes})`).join(", ")}`);
      } finally {
        slow.ms = 0;
        await ctx.close();
      }
    });

    await step("a write whose answer never reaches the page shows its lines anyway: no reload, no error, one write", async () => {
      const ctx = await adultContext();
      try {
        await register(ctx, `lost${Date.now() % 1e6}`);
        await ctx.request.post(`${base}/api/admin/claim`, { headers: { "x-frontier-key": ADMIN_PASSWORD } });
        const page = await ctx.newPage();
        let loads = 0;
        page.on("load", () => loads++);
        await page.goto(`${base}${scenePath}`);
        slow.ms = 14_000;
        let writes = 0;
        // As the edge cuts a long request: the server gets it and goes on writing, the page gets a dropped connection.
        await page.route("**/api/admin/after-dark", async (route) => {
          const req = route.request();
          if (req.method() !== "POST") return route.fallback();
          writes++;
          void ctx.request.post(`${base}/api/admin/after-dark`, { data: req.postDataJSON(), headers: { "x-bz-answer": "kept" }, timeout: 60_000 }).catch(() => {});
          await new Promise((r) => setTimeout(r, 2_000));
          await route.abort("connectionreset");
        });
        const t0 = Date.now();
        await page.locator(".theater .ad-start-card").getByRole("button", { name: /Start the night/ }).click();
        // Well after the answer was lost, and before the lines exist: still writing, and nothing said about an error.
        await page.waitForTimeout(7_000);
        const waiting = (await page.locator(".theater").textContent()) ?? "";
        assert(!/Network error|lost the answer|didn't come|reload/i.test(waiting), `the page should still be waiting quietly (it says: ${waiting.match(/Network error[^.]*\.|[^.]*lost the answer[^.]*\.|[^.]*didn't come[^.]*\./i)?.[0] ?? "?"})`);
        assert((await page.locator(".theater .chat-thread").getByText(SAFE[1]).count()) === 0, "the lines aren't written yet");
        await page.locator(".theater .chat-thread").getByText(SAFE[1]).waitFor({ state: "attached", timeout: 45_000 });
        const shownAfter = Date.now() - t0;
        const after = (await page.locator(".theater").textContent()) ?? "";
        assert(after.includes(SAFE[0]) && !after.includes("fifteen"), "the lines that were kept show, and only those");
        assert(!/Network error|lost the answer|didn't come/i.test(after), "no error once the lines are there");
        assert(loads === 1, `the page was loaded once and never again (${loads})`);
        assert(writes === 1, `one write, never a second on top of it (${writes})`);
        // The theater is free again: Next is there to press.
        await page.waitForFunction(() => !document.querySelector(".theater .ad-stage-writing"), null, { timeout: 15_000 });
        console.log(`      answer lost at 2 s; the lines were on the page ${shownAfter} ms after the press, with no reload`);
        if (process.env.SHOTS_DIR) await page.screenshot({ path: join(process.env.SHOTS_DIR, "after-dark-theater-lost-answer.png") });
      } finally {
        slow.ms = 0;
        await ctx.close();
      }
    });
  } finally {
    await browser.close();
    await stopApp(app);
    showrunner.close();
    adult.close();
    rmSync(DATA_DIR, { recursive: true, force: true });
  }

  const passed = results.filter(Boolean).length;
  const failed = results.length - passed;
  console.log(`\n${passed}/${results.length} After Dark E2E steps passed${failed ? `, ${failed} FAILED` : ""}.`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(`e2e:after-dark failed: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});

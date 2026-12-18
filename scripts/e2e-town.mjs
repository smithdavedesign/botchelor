#!/usr/bin/env node
/**
 * npm run e2e:town: the walkable town (app/town, lib/town-now.ts; docs/PRDs/walkable-heartsease.md) in a real
 * browser, on a phone-sized screen and on a wide one, against the production build with a local stub for the model:
 *
 *   the town's front page lists six streets, with the site's header, footer and phone bar round it → a street draws
 *   from above with everyone on it and has the keys at once; held keys, a tap (by the open way round buildings) and
 *   the phone's pad walk, and the map's edge stops you → the map is a picture (PixiJS) behind its buttons, under the
 *   enforced Content-Security-Policy, and the camera follows → on a phone's dense screen, upright and on its side,
 *   and on a wide one a street is the whole window: nothing of the site is round it, its scale (--town-k) puts the
 *   picture's pixels whole on the screen's, every button stands where the picture has it, and whoever greets you is
 *   in it with all they say, on the narrowest phones too → the bar across the top opens your figure, and About, which
 *   names who is out and leads to the other streets → walking up to one of the cast opens the Companion chat, a sheet
 *   on a phone: the AI notice, their written hello (no model call), the free replies counted; the action button and
 *   Enter offer the same → a message gets their reply, the same thread the Companion page shows, kept when you come
 *   back → a guest's free replies run out into the sign-up wall, never a dead box → a local says written lines and
 *   walks you across town to someone → the newsstand and a place open, and a doorstep offers the way in → one walk
 *   reaches every neighbourhood, the house and the pier, and you come back where you left off → ?find= walks straight
 *   up to someone → /meet deals one of the two front doors and keeps it → a visitor who hasn't answered the 18+
 *   question can walk but is asked before talking → a wide screen works with the keyboard alone, and there the chat
 *   stands beside the map, which stays live with you and the one you're talking to in what is left of it, until
 *   Escape closes it → the way out leads home, and the header's Town door leads back, from the phone's menu and the
 *   wide screen's row → with a paper out, today's story is open on a wide screen and behind its button on a phone,
 *   and its steps walk you there and are ticked off → the town closed (TOWN=0) is not found, and the header has no
 *   door to it.
 *
 * One build, started three times: on a fresh database (no paper printed yet, so no story), again on the same one with
 * today's paper put in it, and with the town closed.
 *
 * Exits non-zero if any step fails. Set CHROMIUM_PATH; SKIP_BUILD=1 reuses the last build; SHOTS=1 writes the
 * screenshots to docs/screenshots/ (else .data/e2e-town/). Nothing paid: the model is a stub, and nothing leaves the
 * machine.
 */
import { createServer } from "node:http";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { chromium } from "playwright-core";
import { appEnv, build, freePort, ROOT, startApp, startShowrunner, stopApp } from "./harness.mjs";

const DATA_DIR = join(ROOT, ".data", "e2e-town");
/** The app's database, in a folder of its own: between two starts the run opens it to print the day's paper. */
const DB_DIR = join(DATA_DIR, "db");
const SHOTS_DIR = process.env.SHOTS ? join(ROOT, "docs", "screenshots") : DATA_DIR;
const GUEST_REPLIES = 2;
const REPLY = "Pull up a stool, then.";
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const PHONE_SIDEWAYS = { ...PHONE, viewport: { width: 844, height: 390 } };
/** The narrowest phones people still have, with the browser's own bars taken off: an Android and an iPhone SE. */
const SMALL_PHONES = [
  { ...PHONE, viewport: { width: 360, height: 664 }, deviceScaleFactor: 3 },
  { ...PHONE, viewport: { width: 375, height: 553 }, deviceScaleFactor: 2 },
];
/** Wide enough for the chat to stand beside the map: the town is laid out for it from 900 pixels (app/ux/town.css). */
const WIDE = { viewport: { width: 1280, height: 900 } };
const STREETS = ["the-front", "old-town", "neon-mile", "the-docks", "gardenside", "the-heights"];
/** A tile's side in the map's own pixels, the ones data-x and data-y are in. On screen it is --town-k times that. */
const TILE = 48;
/** The one story in the paper this run prints. Like a real one, it says nothing of how a date went (lib/tabloid.ts). */
const HEADLINE = "The change machine works again, and somebody left a note inside";
const results = [];
const openPages = new Set();
/** What the stub was asked: how many replies a model wrote, and the last prompt it was given. */
const model = { replies: 0, lastSystem: "" };

async function seen(p) {
  try {
    const text = (await p.locator("body").innerText({ timeout: 2_000 })).replace(/\s+/g, " ").trim();
    return `${p.url()}: ${text.slice(0, 700)}`;
  } catch {
    return null;
  }
}

async function step(name, fn) {
  try {
    await fn();
    results.push(true);
    console.log(`  ✓ ${name}`);
  } catch (err) {
    results.push(false);
    console.log(`  ✗ ${name}\n      ${err instanceof Error ? err.message : err}`);
    for (const p of [...openPages].filter((q) => !q.isClosed())) {
      const v = await seen(p);
      if (v) console.log(`      the page: ${v}`);
    }
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

/** The model's stand-in: the crisis check says no, a companion's reply is one JSON message. */
function startStub() {
  const srv = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      let content = "{}";
      try {
        const system = JSON.parse(body).messages[0]?.content ?? "";
        if (system.startsWith("You check one message")) content = JSON.stringify({ risk: false });
        else if (system.startsWith("You are ") && system.includes("Botchelor")) {
          model.replies += 1;
          model.lastSystem = system;
          content = JSON.stringify({ messages: [REPLY] });
        }
      } catch {
        // The empty object.
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ id: "stub", object: "chat.completion", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }] }));
    });
  });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok(srv)));
}

async function main() {
  if (!process.env.CHROMIUM_PATH) throw new Error("Set CHROMIUM_PATH to a local Chromium; this script never downloads one.");
  rmSync(DATA_DIR, { recursive: true, force: true });
  mkdirSync(DATA_DIR, { recursive: true });
  mkdirSync(SHOTS_DIR, { recursive: true });
  if (!process.env.SKIP_BUILD) build();
  const showrunner = await startShowrunner();
  const stub = await startStub();
  const env = appEnv(showrunner.address().port, DB_DIR);
  Object.assign(env, {
    LLM_BASE_URL: `http://127.0.0.1:${stub.address().port}/v1`,
    LLM_API_KEY: "local-stub-town",
    LLM_MODEL: "stub-town",
    COMPANION_OPEN: "1",
    COMPANION_GUEST_REPLIES: String(GUEST_REPLIES),
    // As production runs it (lib/security-headers.ts): the drawn scene has to work with no eval allowed.
    CSP_ENFORCE: "1",
  });
  let app = await startApp(await freePort(), env);
  let base = app.base;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  /** Every script error on any page of the run: a street that throws is a failed run, whatever the steps saw. */
  const pageErrors = [];
  /** Anything the browser refused under the site's Content-Security-Policy (enforced in this run, as in production). */
  const cspBlocked = [];
  const watched = (ctx) => {
    ctx.on("page", (p) => {
      openPages.add(p);
      p.on("close", () => openPages.delete(p));
      p.on("pageerror", (e) => pageErrors.push(`${p.url()}: ${e.message}`));
      p.on("console", (m) => {
        if (/Content Security Policy|unsafe-eval/i.test(m.text())) cspBlocked.push(m.text().slice(0, 200));
      });
    });
    return ctx;
  };
  const visitor = async ({ adult = true, screen = PHONE, ...opts } = {}) => {
    const ctx = watched(await browser.newContext({ ...screen, ...opts }));
    if (adult) await ctx.addCookies([{ name: "bz_adult", value: "1", url: base }]);
    return ctx;
  };
  const shot = async (page, name) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(SHOTS_DIR, `${name}.png`) });
  };
  const sideways = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  /** Whether anything a selector finds has a place in the page as it is laid out now. */
  const shown = (p, selector) => p.locator(selector).evaluateAll((els) => els.some((el) => el.checkVisibility()));
  const you = (p) => p.getByTestId("town-you");
  const youX = async (p) => Number(await you(p).getAttribute("data-x"));
  const youY = async (p) => Number(await you(p).getAttribute("data-y"));
  /** How much the map is enlarged on screen (lib/town-walk.ts viewScale): CSS pixels to one of the map's own. */
  const scale = (p) => p.locator("[data-town]").evaluate((el) => Number(el.style.getPropertyValue("--town-k")));
  /** A tap in the middle of a tile. The tap is in the screen's pixels, so it goes by the scale. */
  const tapTile = async (p, tx, ty) => {
    const side = TILE * (await scale(p));
    await p.locator(".town-world").click({ position: { x: (tx + 0.5) * side, y: (ty + 0.5) * side } });
  };
  /**
   * The map has the keys without being pressed first: someone at a keyboard walks at once. The wait is long because the
   * page answers nothing while the picture starts, which on a slow machine takes seconds.
   */
  const mapHasKeys = async (p, when) => {
    const has = await p.waitForFunction(() => document.activeElement?.classList.contains("town-stage"), null, { timeout: 20_000 }).then(
      () => true,
      () => false,
    );
    assert(has, `the map has the keys ${when}`);
  };
  /** Standing still: the walk (a tapped path or held keys) has ended. */
  const stopped = (p, timeout = 45_000) => p.waitForFunction(() => document.querySelector('[data-testid="town-you"]')?.getAttribute("data-moving") === "0", null, { timeout });
  /**
   * Hold a key for a while: walking is held keys, not presses. The while is counted in the page's own frames, as the walk
   * is (lib/town-walk.ts stepsFor: a longer frame than a quarter of a second counts as that much). With no graphics card
   * to draw on, the picture keeps the page busy for a second as it starts, and a key let go by the clock meanwhile had
   * hardly walked.
   */
  const hold = async (p, key, ms) => {
    await p.keyboard.down(key);
    await p.evaluate(
      (long) =>
        new Promise((enough) => {
          let held = 0;
          let last = performance.now();
          const frame = (now) => {
            held += Math.min(now - last, 250);
            last = now;
            if (held >= long) enough();
            else requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        }),
      ms,
    );
    await p.keyboard.up(key);
    await stopped(p, 5_000);
  };
  /** A few steps whichever way is open from where you stand: how far they took you, in the map's own pixels. */
  const strides = async (p) => {
    const from = [await youX(p), await youY(p)];
    for (const key of ["ArrowLeft", "ArrowDown", "ArrowRight", "ArrowUp"]) {
      await hold(p, key, 300);
      const gone = Math.hypot((await youX(p)) - from[0], (await youY(p)) - from[1]);
      if (gone > 20) return gone;
    }
    return 0;
  };
  /** Where you stand in the window once the camera has come to rest (it glides after you), in the screen's pixels. */
  const atRest = async (p) => {
    await p.waitForTimeout(300);
    // Counted in frames, not in time: on a slow machine two looks a moment apart can both fall in the same frame, and a
    // camera still on its way would pass for one at rest.
    return you(p).evaluate(async (el) => {
      const look = () => new Promise((seen) => requestAnimationFrame(() => seen([Math.round(el.getBoundingClientRect().left), Math.round(el.getBoundingClientRect().top)])));
      const until = performance.now() + 15_000;
      let at = await look();
      for (let still = 0; still < 10 && performance.now() < until; ) {
        const now = await look();
        still = now[0] === at[0] && now[1] === at[1] ? still + 1 : 0;
        at = now;
      }
      return at;
    });
  };
  /** Choose a person or place wherever on the map it is (as a keyboard or a screen reader would): you walk there. */
  const choose = (locator) => locator.evaluate((el) => el.click());
  /** The street, drawn for the evening so a run reads the same at any hour. */
  const street = async (p, slug, query = "t=evening") => {
    const res = await p.goto(`${base}/town/${slug}?${query}`);
    assert(res.status() === 200, `/town/${slug} should open (HTTP ${res.status()})`);
    await p.getByTestId("town-world").waitFor({ timeout: 15_000 });
    // The buttons answer and the keys walk once the page's script has started: where you stand is written by it.
    await p.locator('[data-testid="town-you"][data-x]').waitFor({ state: "attached", timeout: 15_000 });
    await p.waitForTimeout(300);
    return res;
  };
  const talkable = (p, slug = "neon-mile") => p.locator(`button.town-figure-cast[data-street="${slug}"][aria-label^="Talk to "]`);
  /** One of the buttons in the bar across the top of a street, by the name it is read out with. */
  const bar = (p, name) => p.locator(".town-hud-right").getByRole("button", { name, exact: true });
  const chat = (p) => p.locator(".town-chat");
  const box = (p) => chat(p).getByRole("textbox");
  const say = async (p, text) => {
    await box(p).fill(text);
    await box(p).press("Enter");
  };
  /** Whoever greets you as you arrive is in the window, and so is all they say, with nothing lying over it. */
  const greetsYou = async (p) => {
    const { width, height } = p.viewportSize();
    const seen = await p.evaluate(() => {
      const bubble = document.querySelector(".town-bubble");
      if (!bubble) return null;
      // Each line of the words, against each piece of glass over the map.
      const words = document.createRange();
      words.selectNodeContents(bubble);
      const lines = [...words.getClientRects()];
      const glass = [...document.querySelectorAll(".town-hud-left, .town-hud-right, .town-card, .town-tips, .town-hint, .town-pad button, .town-act")].filter((el) => el.checkVisibility() && el.getClientRects().length > 0);
      const covering = glass.filter((el) => {
        const g = el.getBoundingClientRect();
        return lines.some((r) => Math.min(r.right, g.right) - Math.max(r.left, g.left) > 1 && Math.min(r.bottom, g.bottom) - Math.max(r.top, g.top) > 1);
      });
      const edges = (el) => {
        const { left, top, right, bottom } = el.getBoundingClientRect();
        return [left, top, right, bottom].map(Math.round);
      };
      const them = bubble.closest(".town-figure");
      return { who: them.querySelector(".town-name").textContent, them: edges(them), says: edges(bubble), covering: covering.map((el) => `.${el.className.split(" ")[0]}`) };
    });
    assert(seen, "somebody greets you");
    const inWindow = ([left, top, right, bottom]) => left >= 0 && top >= 0 && right <= width && bottom <= height;
    assert(inWindow(seen.them), `${seen.who}, who greets you, is in the window (${seen.them} of ${width}x${height})`);
    assert(inWindow(seen.says), `what ${seen.who} says is in the window (${seen.says} of ${width}x${height})`);
    assert(seen.covering.length === 0, `nothing lies over what ${seen.who} says (${seen.covering.join(", ")} does)`);
  };
  /** A street is the whole window, with nothing of the site round it and nothing of its own cut off by it. */
  const fillsWindow = async (p, density) => {
    const { width, height } = p.viewportSize();
    const frame = await p.locator(".town-frame").boundingBox();
    assert(Math.abs(frame.x) <= 1 && Math.abs(frame.y) <= 1 && Math.abs(frame.width - width) <= 1 && Math.abs(frame.height - height) <= 1, `the map is the whole window (${JSON.stringify(frame)} in ${width}x${height})`);
    for (const part of [".site-header", ".site-footer", ".tabbar", ".feedback-fab"]) assert(!(await shown(p, part)), `the site's ${part} is out of the way on a street`);
    const seenNow = await p.evaluate((tile) => {
      const root = document.querySelector("[data-town]");
      const k = Number(root.style.getPropertyValue("--town-k"));
      const [w, h] = [window.innerWidth, window.innerHeight];
      const points = [[3, 3], [w - 3, 3], [3, h - 3], [w - 3, h - 3], [w / 2, h / 2]];
      const bar = [...document.querySelectorAll(".town-out, .town-hud-btn")];
      const inWindow = ({ left, top, right, bottom }) => left >= 0 && top >= 0 && right <= w && bottom <= h;
      // Where a button is, against where the map's data says what it stands for is. The whole-pixel rounding is the
      // browser's.
      const astray = [...document.querySelectorAll(".town-place, .town-figure")].filter((el) => {
        const x = el.dataset.x ? Number(el.dataset.x) : Number(el.dataset.tx) * tile;
        const y = el.dataset.y ? Number(el.dataset.y) : Number(el.dataset.ty) * tile;
        return !(Math.abs(el.offsetLeft - x * k) <= 1 && Math.abs(el.offsetTop - y * k) <= 1);
      });
      const world = document.querySelector(".town-world").getBoundingClientRect();
      const me = document.querySelector('[data-testid="town-you"]');
      const at = me.getBoundingClientRect();
      return {
        k,
        density: window.devicePixelRatio,
        others: points.filter(([x, y]) => !root.contains(document.elementFromPoint(x, y))),
        cut: bar.filter((el) => !inWindow(el.getBoundingClientRect())).map((el) => el.getAttribute("aria-label")),
        buttons: document.querySelectorAll(".town-place, .town-figure").length,
        astray: astray.map((el) => el.dataset.figure ?? el.dataset.key),
        you: Math.hypot(at.left - world.left - Number(me.dataset.x) * k, at.top - world.top - Number(me.dataset.y) * k),
      };
    }, TILE);
    assert(seenNow.others.length === 0, `nothing of the site lies over the map (something does at ${JSON.stringify(seenNow.others)})`);
    assert(seenNow.cut.length === 0, `the bar's buttons are all inside the window (cut off: ${seenNow.cut.join(", ")})`);
    // The scale is measured, not the 1 a page has before its script runs: that many tiles fit the window's shorter
    // side.
    const across = Math.min(width, height) / (TILE * seenNow.k);
    assert(seenNow.k > 0 && across > 10 && across < 15, `about 13 tiles fit across the shorter side (${across} at --town-k ${seenNow.k})`);
    // One pixel of the art is three of the map's: on the screen it has to be a whole number, or it blurs.
    const art = 3 * seenNow.k * seenNow.density;
    assert(seenNow.density === density && Math.abs(art - Math.round(art)) < 1e-6, `one pixel of the art covers a whole number of the screen's (${art} at --town-k ${seenNow.k}, ${seenNow.density} to a CSS pixel)`);
    assert(seenNow.buttons > 30 && seenNow.astray.length === 0, `each of the ${seenNow.buttons} buttons is where the map has its person or place (astray: ${seenNow.astray.slice(0, 5).join(", ")})`);
    assert(seenNow.you < 2, `and you are where the map has you (${seenNow.you}px off)`);
    await greetsYou(p);
    // The picture is drawn at the screen's own density, over the whole window: three million pixels for a phone, which
    // a machine with no graphics card to draw on takes a while over.
    await p.locator('[data-town][data-scene="drawn"]').waitFor({ timeout: 60_000 });
    const drawn = await p.locator("canvas.town-scene").evaluate((el) => [el.width, el.height]);
    assert(Math.abs(drawn[0] - width * density) <= 1 && Math.abs(drawn[1] - height * density) <= 1, `the picture has a pixel for each of the screen's (${drawn.join("x")} for ${width}x${height} at ${density})`);
  };

  let guest = null;
  let page = null;
  let who = "";
  let whoId = "";
  let threadHref = "";

  try {
    await step("the town's front page lists six streets, with the site round it, and puts you on the first one", async () => {
      guest = await visitor();
      page = await guest.newPage();
      const res = await page.goto(`${base}/town`);
      assert(res.status() === 200, `/town should open (HTTP ${res.status()})`);
      for (const slug of STREETS) {
        assert((await page.locator(`a[href="/town/${slug}"]`).count()) > 0, `a link to /town/${slug}`);
      }
      await page.getByText("Everyone you meet in town is an AI character.", { exact: false }).waitFor();
      assert((await sideways(page)) <= 1, `the front page scrolls sideways by ${await sideways(page)}px`);
      // It is a page of links, not the game: what a street hides (below) is here, so there is something to hide.
      for (const part of [".site-header", ".site-footer", ".tabbar"]) assert(await shown(page, part), `the front page keeps the site's ${part}`);
      await shot(page, "town-front-phone");
      await page.getByRole("link", { name: "Walk in at Neon Mile" }).click();
      await page.waitForURL(/\/town\/neon-mile/, { timeout: 15_000 });
      await page.getByTestId("town-world").waitFor({ timeout: 15_000 });
    });

    await step("the town draws from above with the cast, the locals, every place and you; keys, a tap and the pad walk, and walls stop you", async () => {
      await street(page, "neon-mile");
      assert((await talkable(page).count()) >= 2, `at least two of the cast to talk to on Neon Mile in the evening (${await talkable(page).count()})`);
      assert((await page.locator("button.town-figure-local").count()) >= 3, "the town's locals");
      assert((await page.locator('button[data-place="newsstand"]').count()) === 6, "a newsstand in each neighbourhood");
      assert((await page.locator("button.town-place-venue").count()) >= 30, "every date venue is a building");
      assert((await page.locator('button[data-place="the_house"]').count()) === 1, "the show's house");
      await page.getByText("Everyone you meet here is an AI character.").waitFor();
      await page.locator(".town-hint").waitFor();
      // The page itself never scrolls sideways: the map scrolls inside its own frame.
      assert((await sideways(page)) <= 1, `the town's page scrolls sideways by ${await sideways(page)}px`);
      // Held keys walk, and letting go stops. Nothing was pressed first: the map takes the keys as the street opens.
      await mapHasKeys(page, "as the street opens");
      const x0 = await youX(page);
      await hold(page, "ArrowRight", 400);
      const x1 = await youX(page);
      assert(x1 - x0 > 40 && x1 - x0 < 240, `holding right for 0.4s walks about two tiles (${x1 - x0}px)`);
      // The first step answers the hint, so it goes.
      await page.locator(".town-hint").waitFor({ state: "detached", timeout: 5_000 });
      await hold(page, "d", 200);
      assert((await youX(page)) > x1, "W A S D walk too");
      // A tap on the map walks there by the open way: up to the road that crosses town, round the buildings between.
      await tapTile(page, 5, 20);
      await page.waitForFunction((y) => Number(document.querySelector('[data-testid="town-you"]')?.getAttribute("data-y")) < y, 21 * TILE, { timeout: 20_000 });
      await stopped(page);
      assert(Math.abs((await youX(page)) - 5.5 * TILE) < 6 && Math.abs((await youY(page)) - 20.5 * TILE) < 6, `you stand where you tapped (${await youX(page)}, ${await youY(page)})`);
      // The trees at the map's edge stop you, however long the key is held. A tap leaves the keys with the map.
      await mapHasKeys(page, "after a tap on it");
      await hold(page, "ArrowLeft", 2_500);
      assert((await youX(page)) >= TILE + 10 && (await youX(page)) < 2 * TILE, `the edge of the map stops you (x ${await youX(page)})`);
      // The phone's pad walks while it is held.
      const pad = page.locator(".town-pad-right");
      assert(await pad.isVisible(), "a phone gets a pad to walk with");
      const beforePad = await youX(page);
      await pad.dispatchEvent("pointerdown");
      await page.waitForTimeout(400);
      await pad.dispatchEvent("pointerup");
      await stopped(page, 5_000);
      assert((await youX(page)) - beforePad > 40, `the pad walks (${(await youX(page)) - beforePad}px)`);
      await shot(page, "town-street-phone");
    });

    await step("the map is drawn as a picture behind its buttons, under the site's enforced policy, and the camera follows you", async () => {
      await street(page, "neon-mile");
      await page.locator('[data-town][data-scene="drawn"]').waitFor({ timeout: 30_000 });
      const canvas = page.locator(".town-frame canvas.town-scene");
      assert((await canvas.count()) === 1, "one canvas, behind the map");
      assert((await canvas.getAttribute("aria-hidden")) === "true", "the picture is hidden from a screen reader: the buttons are what's read");
      const size = await canvas.evaluate((el) => [el.width, el.height, getComputedStyle(el).pointerEvents]);
      assert(size[0] > 300 && size[1] > 250, `the canvas has a size (${size.join("x")})`);
      assert(size[2] === "none", "taps pass through the picture to the buttons");
      // A flat colour compresses to almost nothing (under 3,000 bytes at this size); a town with roofs, trees, lamps
      // and people doesn't (from 127,000 in an evening's fog to 190,000, measured 2026-12-13). What lies over the
      // picture (the signs, the bar, the pad) is made see-through for this one, so only the picture itself is
      // weighed.
      await page.waitForTimeout(600);
      const picture = await page.locator(".town-frame").screenshot({ style: ".town-top, .town-stage, .town-pad, .town-act { opacity: 0 !important; }" });
      assert(picture.length > 45_000, `the map is a picture, not a blank (${picture.length} bytes)`);
      // The page's own stand-in pictures step aside for it; the words and the buttons stay.
      const hidden = await page.locator(".town-figure svg").first().evaluate((el) => getComputedStyle(el).visibility);
      assert(hidden === "hidden", "the plain map's stand-in figures are hidden once the picture is drawn");
      assert((await talkable(page).count()) >= 2 && (await page.locator('[data-key="newsstand:neon-mile"] .town-sign').isVisible()), "the buttons and the signs are still there");
      // Walking moves the camera with you, both ways.
      const cam = () => page.locator(".town-stage").evaluate((el) => [el.scrollLeft, el.scrollTop]);
      await page.locator(".town-stage").focus();
      const before = await cam();
      await hold(page, "ArrowRight", 1_200);
      await tapTile(page, 12, 20);
      await page.waitForFunction((y) => Number(document.querySelector('[data-testid="town-you"]')?.getAttribute("data-y")) < y, 21 * TILE, { timeout: 20_000 });
      await stopped(page);
      await page.waitForTimeout(700);
      const after = await cam();
      assert(after[0] !== before[0] && after[1] !== before[1], `the camera followed (${before} to ${after})`);
      // You are in the middle of what's shown, unless the map's edge is in the way. The scroll position is in the
      // screen's pixels and you are in the map's, so the two are compared on the screen.
      const k = await scale(page);
      const mid = await page.locator(".town-stage").evaluate((el) => [el.scrollLeft + el.clientWidth / 2, el.scrollTop + el.clientHeight / 2]);
      const at = [(await youX(page)) * k, (await youY(page)) * k];
      assert(Math.abs(mid[0] - at[0]) < 8 && Math.abs(mid[1] - at[1]) < 8, `the camera centres on you (${mid} vs ${at})`);
      assert(cspBlocked.length === 0, `nothing the picture needs is refused by the policy: ${cspBlocked.slice(0, 2).join(" | ")}`);
      await shot(page, "town-scene-phone");
    });

    for (const [where, screen, density, name] of [
      ["on a phone's dense screen", { ...PHONE, deviceScaleFactor: 3 }, 3, "town-full-phone"],
      ["on a phone on its side", { ...PHONE_SIDEWAYS, deviceScaleFactor: 3 }, 3, "town-full-sideways"],
      ["on a wide screen", WIDE, 1, "town-full-desktop"],
    ]) {
      await step(`${where} a street is the whole window: no header, footer or bar of the site, its pixels whole, its buttons where the picture has them`, async () => {
        const fresh = await visitor({ screen });
        try {
          const p = await fresh.newPage();
          await street(p, "neon-mile");
          await fillsWindow(p, density);
          await shot(p, name);
        } finally {
          await fresh.close();
        }
      });
    }

    await step("on the narrowest phones too, whoever greets you is in the window with you, and all they say can be read", async () => {
      for (const screen of SMALL_PHONES) {
        const fresh = await visitor({ screen });
        try {
          const p = await fresh.newPage();
          await street(p, "the-front");
          await greetsYou(p);
          await shot(p, `town-small-${screen.viewport.width}`);
        } finally {
          await fresh.close();
        }
      }
    });

    await step("with less motion asked for, the map still draws and you still walk", async () => {
      const calm = await visitor({ reducedMotion: "reduce" });
      try {
        const p = await calm.newPage();
        await street(p, "old-town");
        await p.locator('[data-town][data-scene="drawn"]').waitFor({ timeout: 30_000 });
        const start = await youX(p);
        await p.locator(".town-stage").focus();
        await hold(p, "ArrowRight", 400);
        assert((await youX(p)) > start + 40, "you walk");
      } finally {
        await calm.close();
      }
    });

    await step("the bar across the top opens your figure and About, which names who is out and leads to the other streets", async () => {
      await street(page, "neon-mile");
      // A fresh database has no paper, so there is no story to offer: the second start, below, has one.
      assert((await bar(page, "Today's story").count()) === 0, "no story button on a day without a story");
      await bar(page, "Your figure").click();
      const looks = page.locator("dialog[open] .town-you-sheet .town-look");
      await looks.first().waitFor({ timeout: 5_000 });
      assert((await looks.count()) === 4, `four colours to pick from (${await looks.count()})`);
      const coat = () => you(page).locator("svg path").first().getAttribute("fill");
      const worn = await coat();
      assert((await looks.nth(1).getAttribute("aria-pressed")) === "false", "you aren't in the second one yet");
      await looks.nth(1).click();
      await page.locator('dialog[open] .town-look[aria-label="Colour 2"][aria-pressed="true"]').waitFor({ timeout: 5_000 });
      assert((await coat()) !== worn, `your figure wears the colour you picked (${worn} still)`);
      await page.locator("dialog[open] .sheet-x").click();
      await looks.first().waitFor({ state: "detached", timeout: 5_000 });
      await mapHasKeys(page, "once the sheet is closed");
      // What used to be read under the map: who is out on this street, each by name, and the way to the others.
      await bar(page, "About").click();
      const about = page.locator("dialog.town-about-sheet[open]");
      await about.getByRole("heading", { name: "Out on Neon Mile right now" }).waitFor({ timeout: 5_000 });
      const out = await page.locator('button.town-figure[data-street="neon-mile"]:not(.town-figure-local)').count();
      const named = await about.locator('.town-who a[href^="/characters/"]').count();
      assert(out > 0 && named === out, `everyone of the cast on the street is named, with a link to them (${named} of ${out})`);
      for (const slug of STREETS.filter((s) => s !== "neon-mile")) assert((await about.locator(`.town-other a[href="/town/${slug}"]`).count()) === 1, `About leads to ${slug}`);
      // The header is out of sight in here, so About holds the site's own doors too.
      for (const door of ["/watch", "/companion", "/characters", "/create"]) assert((await about.locator(`.town-doors a[href="${door}"]`).count()) === 1, `About leads to ${door}`);
      await shot(page, "town-about-phone");
      await page.keyboard.press("Escape");
      await about.waitFor({ state: "detached", timeout: 5_000 });
      await mapHasKeys(page, "once About is closed");
      assert((await strides(page)) > 20, "and the arrows walk at once");
      // One of its streets is a real way there, and About doesn't follow you.
      await bar(page, "About").click();
      await about.getByRole("link", { name: "The Docks", exact: true }).click();
      await page.waitForURL((u) => u.pathname === "/town/the-docks", { timeout: 15_000 });
      await page.locator('[data-town="the-docks"]').waitFor({ timeout: 15_000 });
      assert((await page.locator("dialog[open]").count()) === 0, "About is shut on the street it led to");
    });

    await step("walking up to one of the cast opens the chat: the AI notice, a written hello, no model call, free replies counted", async () => {
      await street(page, "neon-mile");
      const before = model.replies;
      const someone = talkable(page).first();
      whoId = await someone.getAttribute("data-figure");
      who = (await someone.locator(".town-name").innerText()).trim();
      await someone.click();
      await chat(page).waitFor({ timeout: 15_000 });
      // A phone has no room beside the map, so the chat is the sheet every other panel is, over it.
      assert(await page.evaluate(() => document.querySelector("dialog:modal .town-chat") !== null), "on a phone the chat is a sheet over the map");
      assert((await page.locator(".town-panel").count()) === 0, "and not the panel a wide screen gets");
      await chat(page).getByText(`${who} is an AI character, not a real person.`).waitFor({ timeout: 15_000 });
      const hello = chat(page).locator(".town-chat-line:not(.is-you)");
      await hello.first().waitFor({ timeout: 15_000 });
      assert((await hello.first().innerText()).trim().length > 10, "their hello is said");
      assert(model.replies === before, `their hello is written, not a model's (${model.replies - before} model replies)`);
      await chat(page).getByText(`${GUEST_REPLIES} free replies left today`).waitFor({ timeout: 10_000 });
      assert((await chat(page).locator(".town-chat-ideas .chip").count()) === 3, "three things to say, one tap each");
      // The cursor in the box would bring the phone's keyboard up over what they just said.
      assert(!(await box(page).evaluate((el) => el === document.activeElement)), "the box waits to be tapped");
      // You walked up to them: you're standing beside them now.
      const [fx, fy] = await someone.evaluate((el) => [Number(el.dataset.x), Number(el.dataset.y)]);
      const gap = Math.hypot((await youX(page)) - fx, (await youY(page)) - fy);
      assert(gap > 20 && gap < 1.6 * TILE, `you stand beside ${who}, not on them (${Math.round(gap)}px away)`);
      await shot(page, "town-chat-phone");
      // Standing there, the action button offers to talk, and Enter does the same.
      await page.locator("dialog[open] .sheet-x").click();
      await chat(page).waitFor({ state: "detached", timeout: 5_000 });
      const act = page.getByTestId("town-act");
      await act.waitFor({ timeout: 5_000 });
      assert((await act.innerText()).trim() === `Talk to ${who}`, `the button says who (${await act.innerText()})`);
      assert((await page.locator(`button[data-figure="${whoId}"].is-near`).count()) === 1, "and they are marked as the one in reach");
      await mapHasKeys(page, "once the chat is closed");
      await page.keyboard.press("Enter");
      await chat(page).waitFor({ timeout: 10_000 });
      await chat(page).getByText(`${GUEST_REPLIES} free replies left today`).waitFor({ timeout: 10_000 });
    });

    await step("a message gets their reply, said where the two of you stand, in the thread the Companion page shows", async () => {
      await say(page, "Hi! What's good here?");
      await chat(page).locator(".town-chat-line.is-you", { hasText: "What's good here?" }).waitFor({ timeout: 10_000 });
      await chat(page).locator(".town-chat-line:not(.is-you)", { hasText: REPLY }).waitFor({ timeout: 20_000 });
      assert(/walked up to you/.test(model.lastSystem), "the character is told the visitor walked up to them here");
      assert(!/"ending"|ended in a disaster/i.test(model.lastSystem.split("walked up to you")[1]?.slice(0, 600) ?? ""), "the town's lines say nothing of an ending");
      await chat(page).getByText(`${GUEST_REPLIES - 1} free replies left today`).waitFor({ timeout: 10_000 });
      const link = chat(page).getByRole("link", { name: "Open the whole conversation" });
      threadHref = await link.getAttribute("href");
      assert(/^\/companion\/[\w-]+$/.test(threadHref ?? ""), `a link to the whole thread (${threadHref})`);
      assert((await chat(page).getByRole("link", { name: `Ask ${who} out` }).getAttribute("href")) === `/step-in?with=${whoId}`, "a way to ask them out");
      // The same conversation on the Companion's own page.
      const other = await guest.newPage();
      await other.goto(`${base}${threadHref}`);
      await other.getByText("What's good here?").first().waitFor({ timeout: 15_000 });
      await other.getByText(REPLY).first().waitFor({ timeout: 10_000 });
      await other.close();
    });

    await step("coming back finds the same conversation, and the free replies end in the sign-up wall, never a dead box", async () => {
      await street(page, "neon-mile");
      await choose(page.locator(`button[data-figure="${whoId}"]`));
      // You are walked up to them first, so the wait is the one every walk to a chat gets here.
      await chat(page).waitFor({ timeout: 45_000 });
      await chat(page).locator(".town-chat-line.is-you", { hasText: "What's good here?" }).waitFor({ timeout: 15_000 });
      assert((await chat(page).getByRole("link", { name: "Open the whole conversation" }).getAttribute("href")) === threadHref, "the same thread");
      await say(page, "And what do you do for fun?");
      await chat(page).locator(".town-chat-line.is-you", { hasText: "for fun" }).waitFor({ timeout: 10_000 });
      await chat(page).locator(".town-chat-line:not(.is-you)", { hasText: REPLY }).nth(1).waitFor({ timeout: 20_000 });
      // The guest's replies are spent: the next message meets the wall, with the way on.
      if ((await box(page).count()) > 0) await say(page, "One more thing");
      const wall = chat(page).locator(".town-chat-wall");
      await wall.waitFor({ timeout: 15_000 });
      assert((await wall.getByRole("link").count()) === 1, "the wall has one way on");
      assert((await box(page).count()) === 0, "the box gives way to the wall");
      await shot(page, "town-wall-phone");
      await page.locator("dialog[open] .sheet-x").click();
      await chat(page).waitFor({ state: "detached", timeout: 5_000 });
    });

    await step("a local says written lines, a few of them, and sends you across town to someone", async () => {
      const before = model.replies;
      await street(page, "neon-mile");
      const locals = page.locator("button.town-figure-local");
      const n = Math.min(3, await locals.count());
      let sent = 0;
      for (let i = 0; i < n; i++) {
        await choose(locals.nth(i));
        const sheet = page.locator("dialog[open] .town-local");
        await sheet.waitFor({ timeout: 45_000 });
        assert((await sheet.locator(".town-local-line").innerText()).trim().length > 10, "a local's line");
        await sheet.getByText("a written character, not a chat", { exact: false }).waitFor();
        const more = sheet.getByRole("button", { name: "Keep listening" });
        const first = await sheet.locator(".town-local-line").innerText();
        if ((await more.count()) > 0) {
          await more.click();
          await page.waitForFunction((was) => document.querySelector("dialog[open] .town-local-line")?.textContent !== was, first, { timeout: 5_000 });
        }
        const pointer = sheet.getByRole("button", { name: /^Go and find / });
        if (!sent && (await pointer.count()) > 0) {
          // The pointer walks you to them, wherever in town they are, and you're talking.
          const name = (await pointer.innerText()).replace(/^Go and find /, "").trim();
          await pointer.click();
          await chat(page).waitFor({ timeout: 45_000 });
          assert((await page.locator("dialog[open]").innerText()).includes(name), `you were walked to ${name}`);
          sent += 1;
          await page.locator("dialog[open] .sheet-x").click();
          await chat(page).waitFor({ state: "detached", timeout: 5_000 });
        } else {
          await page.locator("dialog[open] .sheet-x").click();
          await sheet.waitFor({ state: "detached", timeout: 5_000 });
        }
      }
      assert(n >= 1, "a local to listen to");
      assert(model.replies === before, "a local never calls a model");
    });

    await step("the newsstand opens today's paper, a place says who's there, and a doorstep offers the way in", async () => {
      await street(page, "neon-mile");
      await choose(page.locator('button[data-key="newsstand:neon-mile"]'));
      const paper = page.locator("dialog[open] .town-paper");
      await paper.waitFor({ timeout: 20_000 });
      assert((await paper.getByRole("link", { name: "Read the whole paper" }).getAttribute("href")) === "/pier-pressure", "the paper links to Pier Pressure");
      await page.locator("dialog[open] .sheet-x").click();
      await paper.waitFor({ state: "detached", timeout: 5_000 });
      await choose(page.locator('button[data-key="karaoke_booth"]'));
      const sheet = page.locator("dialog[open] .town-place-sheet");
      await sheet.waitFor({ timeout: 20_000 });
      assert((await sheet.innerText()).trim().length > 10, "the place says something");
      await shot(page, "town-place-phone");
      await page.locator("dialog[open] .sheet-x").click();
      await sheet.waitFor({ state: "detached", timeout: 5_000 });
      // You're on its doorstep now: the action button is the way in.
      const act = page.getByTestId("town-act");
      await act.waitFor({ timeout: 5_000 });
      assert(/^Go into /.test((await act.innerText()).trim()), `the doorstep offers the way in (${await act.innerText()})`);
      await act.click();
      await sheet.waitFor({ timeout: 5_000 });
      await page.locator("dialog[open] .sheet-x").click();
      await sheet.waitFor({ state: "detached", timeout: 5_000 });
    });

    await step("the whole town is one walk: from Neon Mile to every neighbourhood, the page saying where you are, and back where you left off", async () => {
      await street(page, "neon-mile");
      const names = { "the-front": "The Front", "the-docks": "The Docks", "old-town": "Old Town", gardenside: "Gardenside", "the-heights": "The Heights" };
      for (const [slug, name] of Object.entries(names)) {
        await choose(page.locator(`button[data-key="newsstand:${slug}"]`));
        const paper = page.locator("dialog[open] .town-paper");
        await paper.waitFor({ timeout: 60_000 });
        await page.locator("dialog[open] .sheet-x").click();
        await paper.waitFor({ state: "detached", timeout: 5_000 });
        assert((await page.locator("[data-town]").getAttribute("data-district")) === slug, `you walked to ${name} (${await page.locator("[data-town]").getAttribute("data-district")})`);
        assert((await page.locator(".town-where").innerText()).trim() === name, `the page says you're in ${name}`);
        assert((await sideways(page)) <= 1, `the page scrolls sideways by ${await sideways(page)}px in ${name}`);
      }
      // Up the hill to the show's house: a season is on or not, its gate is where you stop.
      await choose(page.locator('button[data-place="the_house"]'));
      await page.locator("dialog[open] .town-place-sheet").waitFor({ timeout: 30_000 });
      await page.locator("dialog[open] .sheet-x").click();
      await shot(page, "town-heights-phone");
      const left = [await youX(page), await youY(page)];
      // Coming back to the neighbourhood puts you where you were (kept on this device only).
      await street(page, "the-heights");
      await page.waitForTimeout(300);
      assert(Math.abs((await youX(page)) - left[0]) < 4 && Math.abs((await youY(page)) - left[1]) < 4, `you are where you left off (${left} vs ${await youX(page)}, ${await youY(page)})`);
      // Out on the pier, over the sea.
      await choose(page.locator('button[data-key="pier_at_night"]'));
      await page.locator("dialog[open] .town-place-sheet").waitFor({ timeout: 60_000 });
      await page.locator("dialog[open] .sheet-x").click();
      assert((await youY(page)) > 44 * TILE, "you are out on the pier");
      await shot(page, "town-pier-phone");
    });

    await step("?find= walks straight up to someone and opens the chat with them", async () => {
      const fresh = await visitor();
      try {
        const p = await fresh.newPage();
        await street(p, "neon-mile");
        const id = await talkable(p).nth(1).getAttribute("data-figure");
        const name = (await talkable(p).nth(1).locator(".town-name").innerText()).trim();
        await street(p, "neon-mile", `t=evening&find=${id}`);
        await chat(p).waitFor({ timeout: 15_000 });
        await chat(p).getByText(`${name} is an AI character, not a real person.`).waitFor({ timeout: 15_000 });
        // Nobody has touched a key, so whatever the sheet gave the focus to wears no ring: on a phone its × did. From the
        // first Tab on, somebody is at the keys and has to see where they are.
        const ring = () => p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
        assert(await p.evaluate(() => Boolean(document.activeElement?.closest("dialog[open]"))), "the sheet has the focus");
        assert((await ring()) === "none", `nothing in a sheet that opened by itself is ringed (${await ring()})`);
        await p.keyboard.press("Tab");
        assert((await ring()) !== "none", "the first Tab brings the ring");
      } finally {
        await fresh.close();
      }
    });

    await step("/meet sends a new visitor to one of the two front doors, tagged, and to the same one next time", async () => {
      const fresh = await visitor();
      try {
        const first = await fresh.request.get(`${base}/meet`, { maxRedirects: 0 });
        assert(first.status() === 307, `/meet redirects (HTTP ${first.status()})`);
        const to = first.headers().location ?? "";
        const arm = /\/town\/neon-mile\?/.test(to) ? "town" : "text";
        assert(arm === "town" ? /utm_content=meet-town/.test(to) : /utm_content=meet-text/.test(to), `the door is tagged with its arm (${to})`);
        const cookies = await fresh.cookies(base);
        assert(cookies.some((c) => c.name === "bz_meet" && c.value === arm), `the arm is kept in a cookie (${JSON.stringify(cookies.map((c) => [c.name, c.value]))})`);
        for (let i = 0; i < 3; i++) {
          const again = await fresh.request.get(`${base}/meet`, { maxRedirects: 0 });
          assert((again.headers().location ?? "") === to, "the same door next time");
        }
        // The door opens.
        const p = await fresh.newPage();
        const res = await p.goto(`${base}/meet`);
        assert(res.status() === 200, `the door /meet leads to opens (HTTP ${res.status()}, ${p.url()})`);
      } finally {
        await fresh.close();
      }
    });

    await step("a visitor who hasn't answered the 18+ question walks the street, and is asked before talking", async () => {
      const fresh = await visitor({ adult: false });
      try {
        const p = await fresh.newPage();
        await street(p, "neon-mile");
        assert(!/\/gate/.test(p.url()), `the street opens without the gate (${p.url()})`);
        const before = model.replies;
        await choose(talkable(p).first());
        const wall = chat(p).locator(".town-chat-wall");
        await wall.waitFor({ timeout: 15_000 });
        assert(/18\+/.test(await wall.innerText()), "the wall asks for the 18+ answer");
        assert(/^\/gate\?from=/.test(await wall.getByRole("link").getAttribute("href")), "with the way to answer it");
        assert((await box(p).count()) === 0, "no box until then");
        assert(model.replies === before, "and nothing is said by a model");
      } finally {
        await fresh.close();
      }
    });

    await step("on a wide screen the town works the same, with the keyboard alone", async () => {
      const desk = await visitor({ screen: WIDE });
      try {
        const p = await desk.newPage();
        await street(p, "old-town");
        assert((await sideways(p)) <= 1, `the street's page scrolls sideways by ${await sideways(p)}px on a wide screen`);
        const start = await youX(p);
        await mapHasKeys(p, "as the street opens");
        await hold(p, "ArrowRight", 500);
        assert((await youX(p)) > start + 40, "the arrow keys walk");
        // On a phone the line that everyone here is an AI character goes with the hint; a wide bar has room to keep it.
        assert(await p.getByText("Everyone you meet here is an AI character.").isVisible(), "the bar still says everyone here is an AI character");
        // Tab reaches the people and places: each is a button with a name.
        const names = await p.locator(".town-world button").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label") || el.textContent?.trim() || ""));
        assert(names.length > 3 && names.every((n) => n.length > 0), "every person and place on the street has a name to read out");
        await shot(p, "town-street-desktop");
      } finally {
        await desk.close();
      }
    });

    await step("on a wide screen the chat stands beside the map, which stays live, with the two of you in what is left of it, until Escape closes it", async () => {
      const desk = await visitor({ screen: WIDE });
      try {
        const p = await desk.newPage();
        const { width, height } = WIDE.viewport;
        await street(p, "the-docks");
        // Whoever stands nearest the map's right-hand edge: with the panel there too, the camera has to go past that
        // edge to keep you in the middle of what is left.
        const people = talkable(p, "the-docks");
        const xs = await people.evaluateAll((els) => els.map((el) => Number(el.dataset.x)));
        assert(xs.length > 0, "someone of the cast to talk to on The Docks in the evening");
        const someone = people.nth(xs.indexOf(Math.max(...xs)));
        await someone.click();
        const panel = p.locator("dialog.town-panel[open]");
        await panel.waitFor({ timeout: 20_000 });
        await chat(p).getByText(`${GUEST_REPLIES} free replies left today`).waitFor({ timeout: 15_000 });
        const side = await panel.boundingBox();
        assert(Math.abs(side.x + side.width - width) <= 1 && Math.abs(side.y) <= 1 && Math.abs(side.height - height) <= 1 && side.width <= 0.4 * width + 1, `the chat stands down the right-hand side, in two fifths of the window at most (${JSON.stringify(side)})`);
        assert(await p.evaluate(() => document.querySelector("dialog:modal") === null), "and shuts nothing away behind it");
        // The box has the cursor, so you can type at once, and the letters that walk on the map are only letters in it.
        const typing = await p.waitForFunction(() => document.activeElement?.matches(".town-panel .town-chat-form input"), null, { timeout: 5_000 }).then(
          () => true,
          () => false,
        );
        assert(typing, "the box has the cursor");
        const stood = [await youX(p), await youY(p)];
        for (const key of ["w", "a", "s", "d"]) await hold(p, key, 200);
        assert((await box(p).inputValue()) === "wasd", `what you type goes in the box (${await box(p).inputValue()})`);
        assert((await youX(p)) === stood[0] && (await youY(p)) === stood[1], `and doesn't walk you off (${stood} to ${await youX(p)}, ${await youY(p)})`);
        // You are in the middle of the part of the map you can still see, and the one you're talking to is in it.
        const [x, y] = await atRest(p);
        assert(Math.abs(x - side.x / 2) < 8 && Math.abs(y - height / 2) < 8, `the camera keeps you in the middle of what is left (${x}, ${y} with the panel from ${side.x})`);
        const them = await someone.boundingBox();
        assert(them.x >= 0 && them.x + them.width <= side.x && them.y >= 0 && them.y + them.height <= height, `the one you're talking to is in view, left of the panel (${JSON.stringify(them)} with the panel from ${side.x})`);
        assert((await someone.locator(".town-bubble").count()) === 0, "and says the rest in the chat, not over the map as well");
        await shot(p, "town-chat-desktop");
        // The map beside it is live: with the keys back on it the arrows walk, and the conversation stays.
        await p.locator(".town-stage").focus();
        assert((await strides(p)) > 20, "the arrows walk while the chat is open");
        assert(await panel.isVisible(), "and the chat stays open as you go");
        // Escape closes it, from the box too, and the map has the keys and the whole window again.
        await box(p).focus();
        await p.keyboard.press("Escape");
        await chat(p).waitFor({ state: "detached", timeout: 5_000 });
        await mapHasKeys(p, "once the chat is closed");
        const [back] = await atRest(p);
        const edge = await p.locator(".town-stage").evaluate((el) => el.scrollWidth - el.clientWidth - el.scrollLeft);
        assert(edge > 1 ? Math.abs(back - width / 2) < 8 : back > width / 2 - 8, `you are in the middle of the whole window again, or as near as the map's edge lets you (${back} of ${width}, the edge ${edge}px away)`);
      } finally {
        await desk.close();
      }
    });

    await step("the way out leads home, and the header's Town door leads back, from a phone's menu and a wide screen's row", async () => {
      await street(page, "neon-mile");
      await page.locator("a.town-out").click();
      await page.waitForURL((u) => u.pathname === "/", { timeout: 15_000 });
      await page.locator(".site-header").waitFor({ timeout: 15_000 });
      assert((await page.locator(".town-full").count()) === 0, "the street is left behind and the site is back round the page");
      // On a phone the header's doors are behind its menu button.
      await page.locator(".nav-toggle").click();
      await page.locator('#nav-menu[data-open="true"]').getByRole("link", { name: "Town", exact: true }).click();
      await page.waitForURL((u) => u.pathname === "/town", { timeout: 15_000 });
      const desk = await visitor({ screen: WIDE });
      try {
        const p = await desk.newPage();
        await p.goto(`${base}/watch`);
        // What a street hides on a wide screen is on any other page: the feedback button too, which a phone never has.
        for (const part of [".site-header", ".site-footer", ".feedback-fab"]) assert(await shown(p, part), `/watch has the site's ${part}`);
        await p.locator("#nav-menu").getByRole("link", { name: "Town", exact: true }).click();
        await p.waitForURL((u) => u.pathname === "/town", { timeout: 15_000 });
        await p.locator('#nav-menu a[href="/town"][aria-current="page"]').waitFor({ timeout: 5_000 });
      } finally {
        await desk.close();
      }
      // The door is in the page as it is sent, which is how the closed town (below) is checked for having none.
      assert((await (await fetch(`${base}/watch`)).text()).includes('href="/town"'), "the door is in the page's own HTML");
    });

    // The same build started again on the same database, with today's paper in it: one story, about the first of the
    // cast we met. It is written with the app stopped, because only one process at a time can have this database
    // open.
    await guest?.close();
    await stopApp(app);
    app = null;
    const db = new PGlite(DB_DIR);
    const star = whoId || "house-wally";
    const story = { kind: "spotted", headline: HEADLINE, body: "It asks whoever finds it to come and say hello.", image: null, character_ids: [star], action: { kind: "text", href: `/characters/${star}?text=1` } };
    await db.query(
      `insert into tabloid_issues (day, stories, source, written_at) values ($1, $2::jsonb, 'template', now())
       on conflict (day) do update set stories = excluded.stories, source = excluded.source, written_at = excluded.written_at`,
      [new Date().toISOString().slice(0, 10), JSON.stringify([story])],
    );
    await db.close();
    app = await startApp(await freePort(), env);
    base = app.base;

    await step("with a paper out, today's story is open on a wide screen: its button shuts and opens it, and asking about it opens the chat with the question ready", async () => {
      const desk = await visitor({ screen: WIDE });
      try {
        const p = await desk.newPage();
        await street(p, "neon-mile");
        const card = p.locator("#town-quest");
        const button = bar(p, "Today's story");
        await card.getByText(HEADLINE).waitFor({ timeout: 5_000 });
        assert((await button.getAttribute("aria-expanded")) === "true", "its button says it is open");
        await button.click();
        await card.waitFor({ state: "hidden", timeout: 5_000 });
        assert((await button.getAttribute("aria-expanded")) === "false", "its button says it is shut");
        await button.click();
        await card.getByRole("button", { name: "Close", exact: true }).click();
        await card.waitFor({ state: "hidden", timeout: 5_000 });
        await mapHasKeys(p, "once the card is closed");
        await button.click();
        await card.getByRole("button", { name: /^Ask .+ what really happened$/ }).click();
        const panel = p.locator("dialog.town-panel[open]");
        await panel.waitFor({ timeout: 20_000 });
        // Opened from the story, the first thing to say is about the story.
        const ask = chat(p).locator(".town-chat-ideas .chip").first();
        await ask.waitFor({ timeout: 15_000 });
        assert((await ask.innerText()).trim() === "So what really happened? The paper left something out.", `the question is ready to send (${await ask.innerText()})`);
        const [left, right] = [await card.boundingBox(), await panel.boundingBox()];
        assert(left && left.x + left.width <= right.x, `the card and the chat don't cover each other (${JSON.stringify(left)}, ${JSON.stringify(right)})`);
        await shot(p, "town-story-desktop");
        await ask.click();
        await chat(p).locator(".town-chat-line:not(.is-you)", { hasText: REPLY }).waitFor({ timeout: 20_000 });
        const done = card.locator("li.is-done");
        await done.first().waitFor({ timeout: 5_000 });
        assert((await done.count()) === 1 && /what really happened/.test(await done.innerText()), `their answer ticks that step off, and only that one (${(await done.allInnerTexts()).join(" | ")})`);
      } finally {
        await desk.close();
      }
    });

    await step("on a phone today's story waits behind its button, steps aside for the walk to the newsstand, and the paper has it", async () => {
      const fresh = await visitor();
      try {
        const p = await fresh.newPage();
        await street(p, "neon-mile");
        const card = p.locator("#town-quest");
        const button = bar(p, "Today's story");
        // Open, it would lie over the map of someone who has just arrived.
        assert(!(await card.isVisible()) && (await button.getAttribute("aria-expanded")) === "false", "the card is shut until it is asked for");
        await button.click();
        await card.getByText(HEADLINE).waitFor({ timeout: 5_000 });
        await shot(p, "town-story-phone");
        await card.getByRole("button", { name: "Read the paper at the newsstand" }).click();
        const paper = p.locator("dialog[open] .town-paper");
        await paper.locator("li", { hasText: HEADLINE }).waitFor({ timeout: 20_000 });
        assert(!(await card.isVisible()), "the card stepped aside for the walk");
        await p.locator("dialog[open] .sheet-x").click();
        await paper.waitFor({ state: "detached", timeout: 5_000 });
        await button.click();
        const done = card.locator("li.is-done");
        await done.first().waitFor({ timeout: 5_000 });
        assert((await done.count()) === 1 && /Read the paper/.test(await done.innerText()), `reading it ticks that step off, and only that one (${(await done.allInnerTexts()).join(" | ")})`);
      } finally {
        await fresh.close();
      }
    });

    await step("no page of the run threw a script error", async () => {
      assert(pageErrors.length === 0, pageErrors.slice(0, 3).join(" | "));
    });
  } finally {
    await browser.close().catch(() => {});
    await stopApp(app);
  }

  // The town closed: its pages are not found, the header has no door to it and /meet deals only the plain page. A third
  // start of the same build, on the database with the paper in it, whose row on /watch has a way into the town as well.
  const closed = await startApp(await freePort(), { ...env, TOWN: "0" });
  try {
    await step("with TOWN=0 the town is not found, nothing on /watch leads to it, and /meet sends everyone to the plain page", async () => {
      for (const path of ["/town", "/town/neon-mile", "/api/town/neon-mile"]) {
        const res = await fetch(`${closed.base}${path}`, { redirect: "manual" });
        assert(res.status === 404, `${path} is not found while the town is closed (HTTP ${res.status})`);
      }
      const watch = await fetch(`${closed.base}/watch`);
      const html = await watch.text();
      assert(watch.status === 200 && html.includes('id="nav-menu"') && html.includes('href="/characters"'), `/watch still has its header and its other doors (HTTP ${watch.status})`);
      assert(!html.includes('href="/town'), "with no door to a town that isn't there");
      for (let i = 0; i < 4; i++) {
        const res = await fetch(`${closed.base}/meet`, { redirect: "manual" });
        assert(res.status === 307 && !/\/town\//.test(res.headers.get("location") ?? ""), `/meet leads away from the town (${res.headers.get("location")})`);
      }
    });
  } finally {
    await stopApp(closed);
    showrunner.close();
    stub.close();
  }

  const failed = results.filter((r) => !r).length;
  console.log(failed ? `\n${failed} of ${results.length} steps failed.` : `\nAll ${results.length} steps passed. Screenshots in ${SHOTS_DIR}`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

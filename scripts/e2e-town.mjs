#!/usr/bin/env node
/**
 * npm run e2e:town: the walkable town (app/town, lib/town-now.ts; docs/PRDs/walkable-heartsease.md) in a real browser on
 * a phone-sized screen, against the production build with a local stub for the model:
 *
 *   the town's front page lists six streets → the town draws from above with everyone on it; held keys, a tap (by the
 *   open way round buildings) and the phone's pad walk, and the map's edge stops you → the map is a picture (PixiJS)
 *   behind its buttons, under the enforced Content-Security-Policy, and the camera follows → walking up to one of the
 *   cast opens the Companion chat: the AI notice, their written hello (no model call), the free replies counted; the
 *   action button and Enter offer the same → a message gets their reply, the same thread the Companion page shows,
 *   kept when you come back → a guest's free replies run out into the sign-up wall, never a dead box → a local says
 *   written lines and walks you across town to someone → the newsstand and a place open, and a doorstep offers the
 *   way in → one walk reaches every neighbourhood, the house and the pier, and you come back where you left off →
 *   ?find= walks straight up to someone → /meet deals one of the two front doors and keeps it → a visitor who hasn't
 *   answered the 18+ question can walk but is asked before talking → the town closed (TOWN=0) is not found.
 *
 * Exits non-zero if any step fails. Set CHROMIUM_PATH; SKIP_BUILD=1 reuses the last build; SHOTS=1 writes the
 * screenshots to docs/screenshots/ (else .data/e2e-town/). Nothing paid: the model is a stub, and nothing leaves the machine.
 */
import { createServer } from "node:http";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { appEnv, build, freePort, ROOT, startApp, startShowrunner, stopApp } from "./harness.mjs";

const DATA_DIR = join(ROOT, ".data", "e2e-town");
const SHOTS_DIR = process.env.SHOTS ? join(ROOT, "docs", "screenshots") : DATA_DIR;
const GUEST_REPLIES = 2;
const REPLY = "Pull up a stool, then.";
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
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
  const env = appEnv(showrunner.address().port, DATA_DIR);
  Object.assign(env, {
    LLM_BASE_URL: `http://127.0.0.1:${stub.address().port}/v1`,
    LLM_API_KEY: "local-stub-town",
    LLM_MODEL: "stub-town",
    COMPANION_OPEN: "1",
    COMPANION_GUEST_REPLIES: String(GUEST_REPLIES),
    // As production runs it (lib/security-headers.ts): the drawn scene has to work with no eval allowed.
    CSP_ENFORCE: "1",
  });
  const app = await startApp(await freePort(), env);
  const base = app.base;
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
  const visitor = async ({ adult = true, ...opts } = {}) => {
    const ctx = watched(await browser.newContext({ ...PHONE, ...opts }));
    if (adult) await ctx.addCookies([{ name: "bz_adult", value: "1", url: base }]);
    return ctx;
  };
  const shot = async (page, name) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(SHOTS_DIR, `${name}.png`) });
  };
  const sideways = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const you = (p) => p.getByTestId("town-you");
  const youX = async (p) => Number(await you(p).getAttribute("data-x"));
  const youY = async (p) => Number(await you(p).getAttribute("data-y"));
  /** Standing still: the walk (a tapped path or held keys) has ended. */
  const stopped = (p, timeout = 45_000) => p.waitForFunction(() => document.querySelector('[data-testid="town-you"]')?.getAttribute("data-moving") === "0", null, { timeout });
  /** Hold a key for a while: walking is held keys, not presses. */
  const hold = async (p, key, ms) => {
    await p.keyboard.down(key);
    await p.waitForTimeout(ms);
    await p.keyboard.up(key);
    await stopped(p, 5_000);
  };
  /** Choose a person or place wherever on the map it is (as a keyboard or a screen reader would): you walk there. */
  const choose = (locator) => locator.evaluate((el) => el.click());
  const TILE = 48;
  /** The street, drawn for the evening so a run reads the same at any hour. */
  const street = async (p, slug, query = "t=evening") => {
    const res = await p.goto(`${base}/town/${slug}?${query}`);
    assert(res.status() === 200, `/town/${slug} should open (HTTP ${res.status()})`);
    await p.getByTestId("town-world").waitFor({ timeout: 15_000 });
    // The buttons answer once the page's script has started: the hint is drawn by it.
    await p.waitForFunction(() => document.querySelector("[data-town]") && window.__next_f !== undefined, null, { timeout: 15_000 }).catch(() => {});
    await p.waitForTimeout(300);
    return res;
  };
  const talkable = (p, slug = "neon-mile") => p.locator(`button.town-figure-cast[data-street="${slug}"][aria-label^="Talk to "]`);
  const chat = (p) => p.locator(".town-chat");
  const box = (p) => chat(p).getByRole("textbox");
  const say = async (p, text) => {
    await box(p).fill(text);
    await box(p).press("Enter");
  };

  let guest = null;
  let page = null;
  let who = "";
  let whoId = "";
  let threadHref = "";

  try {
    await step("the town's front page lists six streets and puts you on the first one", async () => {
      guest = await visitor();
      page = await guest.newPage();
      const res = await page.goto(`${base}/town`);
      assert(res.status() === 200, `/town should open (HTTP ${res.status()})`);
      for (const slug of ["the-front", "old-town", "neon-mile", "the-docks", "gardenside", "the-heights"]) {
        assert((await page.locator(`a[href="/town/${slug}"]`).count()) > 0, `a link to /town/${slug}`);
      }
      await page.getByText("Everyone you meet in town is an AI character.", { exact: false }).waitFor();
      assert((await sideways(page)) <= 1, `the front page scrolls sideways by ${await sideways(page)}px`);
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
      // The page itself never scrolls sideways: the map scrolls inside its own frame.
      assert((await sideways(page)) <= 1, `the town's page scrolls sideways by ${await sideways(page)}px`);
      const stage = page.locator(".town-stage");
      await stage.focus();
      // Held keys walk, and letting go stops.
      const x0 = await youX(page);
      await hold(page, "ArrowRight", 400);
      const x1 = await youX(page);
      assert(x1 - x0 > 40 && x1 - x0 < 160, `holding right for 0.4s walks about two tiles (${x1 - x0}px)`);
      await hold(page, "d", 200);
      assert((await youX(page)) > x1, "W A S D walk too");
      // A tap on the map walks there by the open way: up to the road that crosses town, round the buildings between.
      await page.locator(".town-world").click({ position: { x: 5.5 * TILE, y: 20.5 * TILE } });
      await page.waitForFunction((y) => Number(document.querySelector('[data-testid="town-you"]')?.getAttribute("data-y")) < y, 21 * TILE, { timeout: 20_000 });
      await stopped(page);
      assert(Math.abs((await youX(page)) - 5.5 * TILE) < 6 && Math.abs((await youY(page)) - 20.5 * TILE) < 6, `you stand where you tapped (${await youX(page)}, ${await youY(page)})`);
      // The trees at the map's edge stop you, however long the key is held.
      await stage.focus();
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
      // A flat colour compresses to almost nothing; a town with roofs, trees, lamps and people doesn't.
      await page.locator(".town-frame").scrollIntoViewIfNeeded();
      await page.waitForTimeout(600);
      const picture = await page.locator(".town-frame").screenshot();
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
      await page.locator(".town-world").click({ position: { x: 12.5 * TILE, y: 20.5 * TILE } });
      await page.waitForFunction((y) => Number(document.querySelector('[data-testid="town-you"]')?.getAttribute("data-y")) < y, 21 * TILE, { timeout: 20_000 });
      await stopped(page);
      await page.waitForTimeout(700);
      const after = await cam();
      assert(after[0] !== before[0] && after[1] !== before[1], `the camera followed (${before} to ${after})`);
      // You are in the middle of what's shown, unless the map's edge is in the way.
      const mid = await page.locator(".town-stage").evaluate((el) => [el.scrollLeft + el.clientWidth / 2, el.scrollTop + el.clientHeight / 2]);
      assert(Math.abs(mid[0] - (await youX(page))) < 8 && Math.abs(mid[1] - (await youY(page))) < 8, `the camera centres on you (${mid} vs ${await youX(page)}, ${await youY(page)})`);
      assert(cspBlocked.length === 0, `nothing the picture needs is refused by the policy: ${cspBlocked.slice(0, 2).join(" | ")}`);
      await shot(page, "town-scene-phone");
    });

    await step("with less motion asked for, the map still draws and you still walk", async () => {
      const calm = watched(await browser.newContext({ ...PHONE, reducedMotion: "reduce" }));
      await calm.addCookies([{ name: "bz_adult", value: "1", url: base }]);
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

    await step("walking up to one of the cast opens the chat: the AI notice, a written hello, no model call, free replies counted", async () => {
      await street(page, "neon-mile");
      const before = model.replies;
      const someone = talkable(page).first();
      whoId = await someone.getAttribute("data-figure");
      who = (await someone.locator(".town-name").innerText()).trim();
      await someone.click();
      await chat(page).waitFor({ timeout: 15_000 });
      await chat(page).getByText(`${who} is an AI character, not a real person.`).waitFor({ timeout: 15_000 });
      const hello = chat(page).locator(".town-chat-line:not(.is-you)");
      await hello.first().waitFor({ timeout: 15_000 });
      assert((await hello.first().innerText()).trim().length > 10, "their hello is said");
      assert(model.replies === before, `their hello is written, not a model's (${model.replies - before} model replies)`);
      await chat(page).getByText(`${GUEST_REPLIES} free replies left today`).waitFor({ timeout: 10_000 });
      assert((await chat(page).locator(".town-chat-ideas .chip").count()) === 3, "three things to say, one tap each");
      // You walked up to them: you're standing beside them now.
      const [fx, fy] = await someone.evaluate((el) => [parseFloat(el.style.left), parseFloat(el.style.top)]);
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
      await page.locator(".town-stage").focus();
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
      const desk = watched(await browser.newContext({ viewport: { width: 1280, height: 900 } }));
      await desk.addCookies([{ name: "bz_adult", value: "1", url: base }]);
      try {
        const p = await desk.newPage();
        await street(p, "old-town");
        assert((await sideways(p)) <= 1, `the street's page scrolls sideways by ${await sideways(p)}px on a wide screen`);
        const start = await youX(p);
        await p.locator(".town-stage").focus();
        await hold(p, "ArrowRight", 500);
        assert((await youX(p)) > start + 40, "the arrow keys walk");
        // Tab reaches the people and places: each is a button with a name.
        const names = await p.locator(".town-world button").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label") || el.textContent?.trim() || ""));
        assert(names.length > 3 && names.every((n) => n.length > 0), "every person and place on the street has a name to read out");
        await shot(p, "town-street-desktop");
      } finally {
        await desk.close();
      }
    });

    await step("no page of the town threw a script error", async () => {
      assert(pageErrors.length === 0, pageErrors.slice(0, 3).join(" | "));
    });
  } finally {
    await browser.close().catch(() => {});
    await stopApp(app);
  }

  // The town closed: its pages are not found and /meet deals only the plain page. A second start of the same build.
  const closed = await startApp(await freePort(), { ...env, TOWN: "0" });
  try {
    await step("with TOWN=0 the town is not found, and /meet sends everyone to the plain page", async () => {
      for (const path of ["/town", "/town/neon-mile", "/api/town/neon-mile"]) {
        const res = await fetch(`${closed.base}${path}`, { redirect: "manual" });
        assert(res.status === 404, `${path} is not found while the town is closed (HTTP ${res.status})`);
      }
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

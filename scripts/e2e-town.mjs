#!/usr/bin/env node
/**
 * npm run e2e:town: the walkable town (app/town, lib/town-now.ts; docs/PRDs/walkable-heartsease.md) in a real browser on
 * a phone-sized screen, against the production build with a local stub for the model:
 *
 *   the town's front page lists six streets → a street draws with everyone on it, and a tap or an arrow key walks →
 *   the street is drawn as a scene (PixiJS) behind its buttons, under the enforced Content-Security-Policy →
 *   walking up to one of the cast opens the Companion chat over the street: the AI notice, their written hello (no model
 *   call), the free replies counted → a message gets their reply, the same thread the Companion page shows, kept when
 *   you come back → a guest's free replies run out into the sign-up wall, never a dead box → a local says written lines
 *   and points at someone → the newsstand and a place open their sheets → the street's end leads to the next street →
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
  const talkable = (p) => p.locator('button.town-figure-cast[aria-label^="Talk to "]');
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

    await step("a street draws with the cast, the locals, the places and you; a tap and the arrow keys walk", async () => {
      await street(page, "neon-mile");
      assert((await talkable(page).count()) >= 2, `at least two of the cast to talk to on Neon Mile in the evening (${await talkable(page).count()})`);
      assert((await page.locator("button.town-figure-local").count()) >= 1, "a local on the street");
      assert((await page.locator('button[data-place="newsstand"]').count()) === 1, "the newsstand");
      assert((await page.locator("button.town-place-venue").count()) >= 5, "the street's venues");
      await page.getByText("Everyone you meet here is an AI character.").waitFor();
      // The page itself never scrolls sideways: the street scrolls inside its own frame.
      assert((await sideways(page)) <= 1, `the street's page scrolls sideways by ${await sideways(page)}px`);
      const start = await youX(page);
      // A tap on the ground, right of where you stand, walks there.
      const stage = page.locator(".town-stage");
      // The ground is as long as the street: a spot on it 200px further along than where you stand.
      await page.locator(".town-ground").click({ position: { x: start + 200, y: 8 }, force: true });
      await page.waitForFunction((x0) => Number(document.querySelector('[data-testid="town-you"]')?.getAttribute("data-x")) > x0, start, { timeout: 5_000 });
      const tapped = await youX(page);
      // The keyboard walks too.
      await stage.focus();
      await page.keyboard.press("ArrowRight");
      await page.waitForFunction((x0) => Number(document.querySelector('[data-testid="town-you"]')?.getAttribute("data-x")) > x0, tapped, { timeout: 5_000 });
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowLeft");
      await page.waitForFunction((x0) => Number(document.querySelector('[data-testid="town-you"]')?.getAttribute("data-x")) < x0, tapped, { timeout: 5_000 });
      await shot(page, "town-street-phone");
    });

    await step("the street is drawn as a scene behind its buttons, under the site's enforced policy, and walking moves the camera", async () => {
      await street(page, "neon-mile");
      await page.locator('[data-town][data-scene="drawn"]').waitFor({ timeout: 30_000 });
      const canvas = page.locator(".town-frame canvas.town-scene");
      assert((await canvas.count()) === 1, "one canvas, behind the street");
      assert((await canvas.getAttribute("aria-hidden")) === "true", "the picture is hidden from a screen reader: the buttons are what's read");
      const size = await canvas.evaluate((el) => [el.width, el.height, getComputedStyle(el).pointerEvents]);
      assert(size[0] > 300 && size[1] > 300, `the canvas has a size (${size.join("x")})`);
      assert(size[2] === "none", "taps pass through the picture to the buttons");
      // A flat colour compresses to almost nothing; a street with fronts, lamps and people doesn't.
      await page.locator(".town-frame").scrollIntoViewIfNeeded();
      await page.waitForTimeout(600);
      const picture = await page.locator(".town-frame").screenshot();
      assert(picture.length > 45_000, `the scene is a picture, not a blank (${picture.length} bytes)`);
      // The page's own pictures step aside for it; the words and the buttons stay.
      const hidden = await page.locator(".town-cutout").first().evaluate((el) => getComputedStyle(el).visibility);
      assert(hidden === "hidden", "the plain street's pictures are hidden once the scene is drawn");
      assert((await talkable(page).count()) >= 2 && (await page.locator(".town-sign").first().isVisible()), "the buttons and the signs are still there");
      // A phone sees more of the street than its own width.
      const scale = Number(await page.locator("[data-town]").evaluate((el) => getComputedStyle(el).getPropertyValue("--town-scale")));
      assert(scale > 0.6 && scale < 0.8, `a phone shows the street smaller (${scale})`);
      // Walking to the far end moves the camera with you.
      const before = await page.locator(".town-stage").evaluate((el) => el.scrollLeft);
      await page.locator(".town-stage").focus();
      for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowRight");
      await page.waitForFunction((was) => document.querySelector(".town-stage").scrollLeft !== was, before, { timeout: 8_000 });
      assert(cspBlocked.length === 0, `nothing the scene needs is refused by the policy: ${cspBlocked.slice(0, 2).join(" | ")}`);
      await shot(page, "town-scene-phone");
    });

    await step("with less motion asked for, the scene still draws and a walk is a step", async () => {
      const calm = watched(await browser.newContext({ ...PHONE, reducedMotion: "reduce" }));
      await calm.addCookies([{ name: "bz_adult", value: "1", url: base }]);
      try {
        const p = await calm.newPage();
        await street(p, "old-town");
        await p.locator('[data-town][data-scene="drawn"]').waitFor({ timeout: 30_000 });
        const start = await youX(p);
        await p.locator(".town-stage").focus();
        await p.keyboard.press("ArrowRight");
        await p.waitForFunction((x0) => Number(document.querySelector('[data-testid="town-you"]')?.getAttribute("data-x")) > x0, start, { timeout: 5_000 });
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
      const fx = parseFloat(await someone.evaluate((el) => el.style.left));
      assert(Math.abs((await youX(page)) - fx) < 120, `you stand beside ${who} (you ${await youX(page)}, them ${fx})`);
      await shot(page, "town-chat-phone");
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
      await page.locator(`button[data-figure="${whoId}"]`).click();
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

    await step("a local says written lines, a few of them, and points at someone to go and find", async () => {
      const before = model.replies;
      const seenPointers = [];
      for (const slug of ["neon-mile", "the-front"]) {
        await street(page, slug);
        const locals = page.locator("button.town-figure-local");
        const n = await locals.count();
        for (let i = 0; i < n; i++) {
          await locals.nth(i).click();
          const sheet = page.locator("dialog[open] .town-local");
          await sheet.waitFor({ timeout: 10_000 });
          assert((await sheet.locator(".town-local-line").innerText()).trim().length > 10, "a local's line");
          await sheet.getByText("a written character, not a chat", { exact: false }).waitFor();
          const more = sheet.getByRole("button", { name: "Keep listening" });
          const first = await sheet.locator(".town-local-line").innerText();
          if ((await more.count()) > 0) {
            await more.click();
            await page.waitForFunction((was) => document.querySelector("dialog[open] .town-local-line")?.textContent !== was, first, { timeout: 5_000 });
          }
          const pointer = sheet.getByRole("link", { name: /^Go and find / });
          if ((await pointer.count()) > 0) seenPointers.push(await pointer.getAttribute("href"));
          await page.locator("dialog[open] .sheet-x").click();
          await sheet.waitFor({ state: "detached", timeout: 5_000 });
        }
      }
      assert(model.replies === before, "a local never calls a model");
      for (const href of seenPointers) assert(/^\/town\/[a-z-]+\?find=house-[a-z]+$/.test(href), `a pointer leads to a street and a person (${href})`);
    });

    await step("the newsstand opens today's paper, and a place says who's there and what happened", async () => {
      await street(page, "neon-mile");
      await page.locator('button[data-place="newsstand"]').click();
      const paper = page.locator("dialog[open] .town-paper");
      await paper.waitFor({ timeout: 10_000 });
      assert((await paper.getByRole("link", { name: "Read the whole paper" }).getAttribute("href")) === "/pier-pressure", "the paper links to Pier Pressure");
      await page.locator("dialog[open] .sheet-x").click();
      await paper.waitFor({ state: "detached", timeout: 5_000 });
      const venue = page.locator("button.town-place-venue").first();
      // Its sign: someone may be standing in front of the door.
      await venue.click({ position: { x: 24, y: 20 } });
      const sheet = page.locator("dialog[open] .town-place-sheet");
      await sheet.waitFor({ timeout: 10_000 });
      assert((await sheet.innerText()).trim().length > 10, "the place says something");
      await shot(page, "town-place-phone");
      await page.locator("dialog[open] .sheet-x").click();
      await sheet.waitFor({ state: "detached", timeout: 5_000 });
    });

    await step("the end of the street leads to the next one, all the way round the town", async () => {
      await street(page, "neon-mile");
      const ring = ["the-docks", "gardenside", "the-heights", "the-front", "old-town", "neon-mile"];
      for (const next of ring) {
        // The scene sets the camera when it starts: wait for it, so the street isn't moved under the click.
        await page.locator('[data-town][data-scene="drawn"]').waitFor({ timeout: 15_000 }).catch(() => {});
        await page.waitForTimeout(200);
        await page.locator("a.town-exit-right").click({ force: true });
        await page.waitForURL(new RegExp(`/town/${next}(\\?|$)`), { timeout: 15_000 });
        await page.getByTestId("town-world").waitFor({ timeout: 15_000 });
        assert((await page.locator("h1").innerText()).trim().length > 0, `${next} has a name`);
        assert((await sideways(page)) <= 1, `${next} scrolls sideways by ${await sideways(page)}px`);
        if (next === "the-heights") {
          assert((await page.locator('button[data-place="the_house"]').count()) === 1, "the house stands at the end of the Heights");
          await shot(page, "town-heights-phone");
        }
      }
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
        await talkable(p).first().click();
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

    await step("on a wide screen the street works the same, with the keyboard alone", async () => {
      const desk = watched(await browser.newContext({ viewport: { width: 1280, height: 900 } }));
      await desk.addCookies([{ name: "bz_adult", value: "1", url: base }]);
      try {
        const p = await desk.newPage();
        await street(p, "old-town");
        assert((await sideways(p)) <= 1, `the street's page scrolls sideways by ${await sideways(p)}px on a wide screen`);
        const start = await youX(p);
        await p.locator(".town-stage").focus();
        for (let i = 0; i < 3; i++) await p.keyboard.press("ArrowRight");
        await p.waitForFunction((x0) => Number(document.querySelector('[data-testid="town-you"]')?.getAttribute("data-x")) > x0, start, { timeout: 5_000 });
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

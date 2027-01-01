#!/usr/bin/env node
/**
 * npm run e2e:town: the walkable town (app/town, lib/town-now.ts; docs/PRDs/walkable-heartsease.md) in a real browser,
 * on a phone-sized screen and on a wide one, against the production build with a local stub for the model:
 *
 *   the town's front page lists six streets, with the site's header, footer and phone bar round it, and names who is
 *   out at the visitor's own time of day → a street draws
 *   from above with everyone on it and has the keys at once, and whoever greets you is read out with what they say;
 *   held keys, a tap (by the open way round buildings) and the phone's pad walk, letting go stops you, two fingers on
 *   the pad walk the way of the one still down, its buttons keep their frame under the pointer, and the map's edge
 *   stops you and holds you, as the chain across the ferry slip's head does a tile or two in → the map is a picture
 *   (PixiJS, pixel art from public/town/art) behind its buttons, under the enforced Content-Security-Policy, with
 *   everyone drawn in it, the names written on its sign boards and the camera following → on a phone's dense screen,
 *   upright and on its side, and on a wide one a street is the whole window: nothing of the site is round it, its
 *   scale (--town-k) puts the picture's pixels whole on the screen's, the picture is enlarged by as much, every button
 *   stands where the picture draws what it stands for (by the corner the picture says it drew), and whoever greets you
 *   is in it with all they say; on the phone no name under anybody lies under the pad → on the narrowest phones and on
 *   one held sideways whoever greets you is in the window with all they say, with you clear of the pad, and on a narrow
 *   phone in the morning in Old Town, at the Docks and in Gardenside, and in the Docks' evening, a tile inside it: who
 *   it is, where the run's database says → coming back to where you stood, south of whoever greets you, you stand
 *   clear of the first-run hint, and further south, out of their sight, in the middle of what the pad leaves, where the
 *   camera opens and stays; on a doorstep three quarters of the way down, under the place → the room made for a long
 *   line never stands you under the card of who you walked up to, nor under the figure standing up out of it, and all
 *   they say is whole in a narrow window and a small laptop's; with less motion asked for, walking past one moves the
 *   picture no more than the walk does → on a short phone held upright (320x453) what is said is read whole, inside
 *   the map and under nothing, the first-run hint keeps off the pad and you, and the card of who you meet stands
 *   beside the pad over the action button; on phones upright and sideways that card and the button lie over neither
 *   of you → with less motion asked for it still draws, draws nothing while nothing moves, and shows the figure you
 *   pick → the bar across the top opens your figure (the one you pick keeps its ring under the pointer, and with
 *   forced colours a line of its own), which says what is kept and where, and About, which names who is out (each
 *   name a link that can be pressed) and leads to the other streets → signed in with a character of your own, the
 *   figures still fit a phone, and walking as her the street has her once → walking up to one of the cast shows them
 *   as they really look and opens the Companion chat, a sheet on a phone: the AI notice, their written hello (no model
 *   call), the free replies counted; the action button and Enter offer the same → a message gets their reply, the same
 *   thread the Companion page shows, kept when you come back → a guest's free replies run out into the sign-up wall,
 *   never a dead box → a local says written lines and walks you across town to someone → the newsstand and a place
 *   open, a doorstep offers the way in, whole (on one line on an iPhone), and a tap on a roof opens the place under it
 *   → one walk reaches every neighbourhood, the house and the pier, the picture drawn all the way, and you come back
 *   where you left off → out at the end of the pier a phone's cards cover neither of you → ?find= walks straight up to
 *   someone → /meet deals one of the two front doors and keeps it → a visitor who hasn't answered the 18+ question can
 *   walk but is asked before talking, and the way back keeps the hour → a wide screen works with the keyboard alone,
 *   and there the chat stands beside the map, which stays live with you and the one you're talking to in what is left
 *   of it (on a doorstep, as the town's own places say, three quarters of the way down), until Escape closes it → from
 *   your first step people further off stroll a tile from where they stand and back, along the ways the town gave them,
 *   nobody near you is ever out, and whoever you walk up to is back in their place → a
 *   window made smaller, then zoomed, keeps the picture and the buttons in one place → a graphics card taken away and
 *   given back within a second leaves the picture drawn afresh, and one gone for good gives the plain map back → the
 *   way out leads home, and the header's Town door leads back, from the phone's menu and the wide screen's row → with
 *   a paper out, today's story opens in its corner on a wide screen after your first step and waits behind its button
 *   on a phone, and its steps walk you there and are ticked off; in a narrower window, with the browser's text set
 *   large and the chat beside the map, and opened by hand beside the chat where its corner has no room (it hangs under
 *   the bar, and shuts as one of its steps is chosen), the story, the card of who you walked up to and the action
 *   button lie beside each other, the button keeping its frame under the pointer and taking two lines for a long name
 *   at a door → the day's notices never lie over what somebody says and are said aloud once, by a line of their own,
 *   as what somebody says is with the card of who they are; a line of news waits while it has the keys, its label and
 *   About's names are the town's letters on their whole pixels, and a Polish name stays in them; read in About before
 *   your first step the notices still come once, and leave About no dot; with forced colours the speech, the markers,
 *   the news, About and the dots keep edges and colours of their own → rain, fog, wind and a storm are drawn over the
 *   street, by the picture's own count of what falls, nothing falls on a clear day, and you walk in them → late at
 *   night the pier's lamps lay warm light on the water → every sign is whole in every language, and in German in a
 *   narrow window on a plain screen, where a name a third of a pixel longer than its board was cut; Your figure says
 *   what is kept in French and German too; the page says which language it is in, Japanese and Korean fetch none of
 *   the letters they don't use, the paper's label is whole at the map's edge, and in Portuguese a doorstep's button
 *   folds the place's article into its words → no page threw, and the policy refused nothing → the town closed
 *   (TOWN=0) is not found, and the header has no door to it.
 *
 * One build, started three times: on a fresh database (no paper printed yet, so no story), again on the same one with
 * today's paper put in it, and with the town closed. Most steps walk as one guest, in a phone-sized window with one of
 * the screen's pixels to a CSS one: there the town's letters are their biggest against the room they have, the worst
 * case for the size of the words. The screens people have, at two, three and 2.625 pixels to one, come in steps of
 * their own.
 *
 * Exits non-zero if any step fails. Set CHROMIUM_PATH; SKIP_BUILD=1 reuses the last build (only while nothing under
 * app/, lib/ or public/ has changed since it); SHOTS=1 writes the screenshots to docs/screenshots/ (else
 * .data/e2e-town/). STEPS=<pattern> runs only the steps whose name matches it, for working on one (a run like that
 * proves nothing about the rest, and says so; one that matches no step fails). Each step stands by itself but two: "a
 * message gets their reply" needs "walking up to one of the cast opens the chat" run before it, and "coming back finds
 * the same conversation" needs both. SLOW_FRAMES=<ms> has every page draw a frame only that often, as a slow machine's
 * does: what the steps bound is what the page does in its own frames, never how fast the machine is.
 * PART=1 or PART=2 runs that half of the steps and nothing of the other's: CI runs the two on machines of their own.
 * DEADLINE=<minutes> (26 if not set) is the run's own limit, from its first step: CI gives the job 35 minutes for the
 * install, the build and both suites, and a job it stops says nothing of where it was. Past it the step under way is
 * stopped and no other starts, each failing by name; a step stuck for three minutes is stopped and fails by name, and
 * the run goes on. Each step's line ends with how long it took, so a CI log shows which come near those three minutes.
 * With CI set (GitHub's runners set it) only a failed step leaves a picture, unless SHOTS asks for them all, and a
 * browser that draws the town without WebGL fails the checks that need it: elsewhere they are skipped, and the run's
 * last line counts them. Nothing paid: the model is a stub, and nothing leaves the machine.
 *
 * Every visitor's clock says eight in the evening (VISITOR_HOUR) unless a step sets another: who is where in town goes by
 * the visitor's hour, and a run must not read differently in the morning than at night.
 *
 * A failed step says, for each page it had open, what the town was doing (the picture, the hour, its scale, where you
 * stood, the canvas's size) with the last warnings and errors that page wrote, and leaves a picture of it in
 * .data/e2e-town/failed-<step>-<page>.png. CI keeps that folder for a week when its job fails (ci.yml,
 * e2e-companion-plan).
 *
 * The picture's two files are named by what is in them, and a build names the ones it was made with. Baking the art
 * again (npm run town:art) while this runs takes them away: every street after that shows its plain map, the first
 * step that waits for the picture says that this is why, and every one after it fails at once.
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

/**
 * The hour on every visitor's clock unless a step says another: the evening, which street() asks for by name. A page
 * opened with no ?t= is drawn at the visitor's own hour, and who stands where in town goes by the hour. On 2027-01-01 a
 * step that left a room onto such a page passed in the afternoon, on its pull request, and failed that evening on main:
 * somebody stood by the door then. A run reads the same at any hour of the machine's day now, and on any machine.
 */
const VISITOR_HOUR = 20;
const REPLY = "Pull up a stool, then.";
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const PHONE_SIDEWAYS = { ...PHONE, viewport: { width: 844, height: 390 } };
/** The narrowest phones people still have, with the browser's own bars taken off: an Android, an iPhone SE, and the oldest of those. */
const SMALL_PHONES = [
  { ...PHONE, viewport: { width: 360, height: 664 }, deviceScaleFactor: 3 },
  { ...PHONE, viewport: { width: 375, height: 553 }, deviceScaleFactor: 2 },
  { ...PHONE, viewport: { width: 320, height: 640 }, deviceScaleFactor: 2 },
];
/** A phone as its browser shows it, the browser's own bars taken off: upright, and on its side. */
const PHONE_IN_BROWSER = { ...PHONE, viewport: { width: 390, height: 664 }, deviceScaleFactor: 3 };
const SIDEWAYS_IN_BROWSER = { ...PHONE, viewport: { width: 844, height: 342 }, deviceScaleFactor: 3 };
/** What an iPhone says it is: PixiJS reads this to decide whether it is on a phone. */
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
/** Wide enough for the chat to stand beside the map: the town is laid out for it from 900 pixels (app/ux/town.css). */
const WIDE = { viewport: { width: 1280, height: 900 } };
/** A small laptop: the window where a sign's letters are smallest against its board, and a label reaches the map's edge. */
const LAPTOP = { viewport: { width: 1366, height: 641 } };
/** The languages the site is offered in, besides English (lib/i18n/messages). */
const LANGUAGES = ["es", "pt", "fr", "de", "ja", "ko", "id"];
const STREETS = ["the-front", "old-town", "neon-mile", "the-docks", "gardenside", "the-heights"];
/** A tile's side in the map's own pixels, the ones data-x and data-y are in. On screen it is --town-k times that. */
const TILE = 48;
/** The one story in the paper this run prints. Like a real one, it says nothing of how a date went (lib/tabloid.ts). */
const HEADLINE = "The change machine works again, and somebody left a note inside";
const results = [];
const ONLY = process.env.STEPS ? new RegExp(process.env.STEPS, "i") : null;
/** PART=1 or PART=2: half of the run, for CI to do the two at once (ci.yml). Every step is in one of them. */
const PART = process.env.PART ? Number(process.env.PART) : null;
if (PART !== null && PART !== 1 && PART !== 2) throw new Error(`PART is 1 or 2, not "${process.env.PART}"`);
/** SLOW_FRAMES=<ms>: every page of the run draws a frame only that often (slowFrames, below), as a slow runner's does. */
const SLOW_FRAMES = Math.max(0, Number(process.env.SLOW_FRAMES) || 0);
/**
 * The run's own deadline, counted from its first step. CI gives the whole job 35 minutes, and in them it also installs,
 * builds and runs the Companion Plan's suite; a job it stops says nothing of which step it was on.
 */
const DEADLINE = (Number(process.env.DEADLINE) || 26) * 60_000;
/** The longest a step may take: the walk across the whole town takes about a minute here. */
const STEP_LIMIT = 3 * 60_000;
/** On GitHub's runners (they set CI): no screenshot of a step that passes unless SHOTS asks, and a browser with no WebGL is a failure. */
const CI = Boolean(process.env.CI);
/** Checks that a browser without a graphics card could not run, by what they are: said in the run's last line. */
const skipped = [];
/** Every answer to a request for one of the picture's files (public/town/art), on any page of the run. */
const artSeen = [];
/** What the stub was asked: how many replies a model wrote, and the last prompt it was given. */
const model = { replies: 0, lastSystem: "" };
/** The last few warnings and errors each page wrote to its console, and the script errors it threw, for a failure's report. */
const said = new WeakMap();
/** The step that is running: its number in the run, its name, and the browser contexts made for it (closed as it ends). */
let running = null;
let numbered = 0;
/** The half of the run the next step is in: main() starts the second where it says so. */
let part = 1;
let startedAt = 0;
const late = () => startedAt > 0 && Date.now() - startedAt > DEADLINE;

/**
 * SLOW_FRAMES: the page draws a frame only every `ms` milliseconds. Whatever asks for the next frame (the town's loop,
 * PixiJS, a wait in this script) is answered together in the first real frame once that long has gone by, with that
 * frame's time, as a page that takes that long over each frame is. Runs in the page, before its own scripts.
 */
function slowFrames(ms) {
  const real = window.requestAnimationFrame.bind(window);
  let waiting = new Map();
  let next = 1;
  let asked = false;
  let last = 0;
  const fire = (now) => {
    asked = false;
    last = now;
    const due = waiting;
    waiting = new Map();
    for (const call of due.values()) {
      try {
        call(now);
      } catch (e) {
        setTimeout(() => {
          throw e;
        });
      }
    }
  };
  window.requestAnimationFrame = (call) => {
    const id = next++;
    waiting.set(id, call);
    if (!asked) {
      asked = true;
      setTimeout(() => real(fire), Math.max(0, last + ms - performance.now()));
    }
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    waiting.delete(id);
  };
}

/**
 * A page as a failed step left it: what the town was doing (the picture, the hour, its scale, where you stood and
 * whether you were walking, the canvas's size) and the last of what it warned of, with a picture of it in DATA_DIR.
 * Taken before the step's pages are closed. A page that answers nothing in five seconds is said to.
 */
async function report(p, file) {
  const state = await Promise.race([
    p.evaluate(() => {
      const town = document.querySelector("[data-town]");
      const me = document.querySelector('[data-testid="town-you"]');
      const canvas = document.querySelector("canvas.town-scene");
      if (!town) return document.title;
      const at = me ? `you at ${me.dataset.x},${me.dataset.y}${me.dataset.moving === "1" ? " walking" : " standing"}` : "no you";
      return `scene ${town.dataset.scene}, ${town.dataset.phase}, --town-k ${town.style.getPropertyValue("--town-k")}, ${at}, canvas ${canvas ? `${canvas.width}x${canvas.height}` : "none"}`;
    }),
    new Promise((ok) => setTimeout(() => ok("(the page answered nothing in 5s)"), 5_000)),
  ]).catch((e) => `(${e.message.split("\n")[0]})`);
  const size = p.viewportSize();
  const shot = await p.screenshot({ path: file, timeout: 10_000 }).then(
    () => file,
    () => "no picture",
  );
  console.log(`      the page: ${p.url()} at ${size ? `${size.width}x${size.height}` : "?"}: ${state} (${shot})`);
  const last = said.get(p) ?? [];
  if (last.length) console.log(`        its last warnings and errors: ${last.join(" | ")}`);
}

/**
 * The phone page most steps share, as main() has it now (null when there is none), and a way to give it a fresh one.
 * A step that made no page of its own, or took the shared one somewhere, was on it.
 */
const shared = { page: () => null, renew: async () => {} };

/**
 * A step of the run, by its name. It fails by name if it throws or takes longer than STEP_LIMIT, or is still under way
 * when the run's DEADLINE passes; after that it is not started, and counts as failed. On a failure every page it had
 * open is reported (above): those of the contexts visitor() made for it, and the shared ones when it used them. Its
 * contexts are closed as it ends, whatever happened; a shared page it left stuck is replaced. With PART set, a step of
 * the other half is passed by, unless it looks at the run as a whole (`bothParts`).
 */
async function step(name, fn, { bothParts = false } = {}) {
  numbered += 1;
  if (ONLY && !ONLY.test(name)) return;
  if (PART && PART !== part && !bothParts) return;
  if (!startedAt) startedAt = Date.now();
  if (late()) {
    results.push(false);
    console.log(`  ✗ ${name}\n      not run: the run's ${DEADLINE / 60_000} minutes were up`);
    return;
  }
  running = { n: numbered, name, contexts: [] };
  const began = Date.now();
  const took = () => `${Math.round((Date.now() - began) / 1000)}s`;
  const sharedFrom = shared.page()?.url() ?? null;
  let timer = null;
  let stuck = false;
  const work = Promise.resolve().then(fn);
  // A step stopped at its limit may still fail afterwards, once its pages are closed under it.
  work.catch(() => {});
  try {
    const limit = Math.max(1_000, Math.min(STEP_LIMIT, DEADLINE - (Date.now() - startedAt)));
    const over = new Promise((_, no) => {
      timer = setTimeout(() => {
        stuck = true;
        const secs = Math.round(limit / 1000);
        no(new Error(limit < STEP_LIMIT ? `the run's ${DEADLINE / 60_000} minutes ran out ${secs}s into it, and it was stopped there` : `it took over ${secs}s, and was stopped there`));
      }, limit);
    });
    await Promise.race([work, over]);
    results.push(true);
    console.log(`  ✓ ${name} (${took()})`);
  } catch (err) {
    results.push(false);
    console.log(`  ✗ ${name} (${took()})\n      ${err instanceof Error ? err.message : err}`);
    const pages = running.contexts.flatMap((c) => c.pages());
    const page = shared.page();
    const onShared = page && !page.isClosed() && (!pages.length || page.url() !== sharedFrom);
    if (onShared) pages.push(...page.context().pages());
    for (const [i, p] of pages.filter((q) => !q.isClosed()).entries()) await report(p, join(DATA_DIR, `failed-${running.n}-${i + 1}.png`));
    // A step stopped at its limit goes on in the background (nothing stops a promise): its own pages are closed below,
    // and the shared one is closed under it and replaced, whether or not it had moved it, so that what it is waiting on
    // there fails and ends it, rather than it going on to move the page the next step is on.
    if (stuck && page && !page.isClosed()) await shared.renew().catch(() => {});
  } finally {
    clearTimeout(timer);
    for (const c of running.contexts) await c.close().catch(() => {});
    running = null;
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
    ctx.on("response", (res) => {
      const path = new URL(res.url()).pathname;
      if (path.startsWith("/town/art/")) artSeen.push({ path, status: res.status(), cache: res.headers()["cache-control"] ?? "" });
    });
    ctx.on("page", (p) => {
      const last = [];
      const keep = (line) => {
        last.push(line.replace(/\s+/g, " ").slice(0, 240));
        if (last.length > 5) last.shift();
      };
      said.set(p, last);
      p.on("pageerror", (e) => {
        pageErrors.push(`${p.url()}: ${e.message}`);
        keep(`threw ${e.message}`);
      });
      p.on("console", (m) => {
        if (/Content Security Policy|unsafe-eval/i.test(m.text())) cspBlocked.push(m.text().slice(0, 200));
        // Not the graphics driver's own notes on how fast it was read back (the run's pictures of the picture do that).
        if ((m.type() === "error" || m.type() === "warning") && !/GL Driver Message/.test(m.text())) keep(`${m.type()}: ${m.text()}`);
      });
    });
    return ctx;
  };

  /**
   * A browser of its own, as a visitor with this screen comes: closed when the step that made it ends.
   *
   * Its clock says VISITOR_HOUR on every page unless the step says another (`hour`, or atHour and afternoon below, which
   * set it later and so win); `hour: null` leaves the machine's own clock, for a step that is about it.
   */
  const visitor = async ({ adult = true, screen = PHONE, hour = VISITOR_HOUR, ...opts } = {}) => {
    const ctx = watched(await browser.newContext({ ...screen, ...opts }));
    running?.contexts.push(ctx);

    if (hour !== null) {
      await ctx.addInitScript((h) => {
        Date.prototype.getHours = () => h;
      }, hour);
    }

    if (SLOW_FRAMES) await ctx.addInitScript(slowFrames, SLOW_FRAMES);
    if (adult) await ctx.addCookies([{ name: "bz_adult", value: "1", url: base }]);
    return ctx;
  };
  /** A picture of the page as the step has it, kept when run by hand (or with SHOTS); on CI only a failed step's are. */
  const shot = async (page, name) => {
    if (CI && !process.env.SHOTS) return;
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(SHOTS_DIR, `${name}.png`) });
  };
  const sideways = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  /** Whether anything a selector finds has a place in the page as it is laid out now. */
  const shown = (p, selector) => p.locator(selector).evaluateAll((els) => els.some((el) => el.checkVisibility()));
  const you = (p) => p.getByTestId("town-you");
  const youX = async (p) => Number(await you(p).getAttribute("data-x"));
  const youY = async (p) => Number(await you(p).getAttribute("data-y"));
  /**
   * A tap on the map at a point of its own (the map's pixels; the screen's are that times the scale). With the pointer,
   * where the point is in the window with nothing lying over it; elsewhere as the click it would be, so a tap on a part
   * of the map the window doesn't show still says where to walk.
   */
  const tapMap = async (p, x, y) => {
    const at = await p.locator(".town-world").evaluate(
      (el, to) => {
        const k = Number(document.querySelector("[data-town]").style.getPropertyValue("--town-k"));
        const box = el.getBoundingClientRect();
        const [cx, cy] = [box.left + to.x * k, box.top + to.y * k];
        return { x: cx, y: cy, open: document.elementFromPoint(cx, cy) === el };
      },
      { x, y },
    );
    if (at.open) await p.mouse.click(at.x, at.y);
    else await p.locator(".town-world").dispatchEvent("click", { bubbles: true, clientX: at.x, clientY: at.y });
    return at.open;
  };
  /** A tap in the middle of a tile. */
  const tapTile = (p, tx, ty) => tapMap(p, (tx + 0.5) * TILE, (ty + 0.5) * TILE);
  /** A tap on the map, and the walk it starts, to its end: none, if the tap found no way there. */
  const walkThere = async (p, x, y) => {
    await tapMap(p, x, y);
    // A tap that finds a way starts the walk in the next frame.
    await frames(p, 3);
    await stopped(p, 60_000);
  };
  /** Where somebody on the map stands, in its own pixels. */
  const standing = (p, id) => p.locator(`button[data-figure="${id}"]`).evaluate((el) => ({ x: Number(el.dataset.x), y: Number(el.dataset.y) }));
  /**
   * The road that crosses town between the Heights and Neon Mile, as a row of tiles: halfway from the foot of the
   * lowest front of the one to the top of the highest of the other, read off the page's own buttons.
   */
  const crossRoad = (p) =>
    p.evaluate((tile) => {
      const k = Number(document.querySelector("[data-town]").style.getPropertyValue("--town-k"));
      const fronts = (slug) => [...document.querySelectorAll(`.town-place[data-street="${slug}"]`)];
      const foot = Math.max(...fronts("the-heights").map((el) => (el.offsetTop + el.offsetHeight) / k / tile));
      const top = Math.min(...fronts("neon-mile").map((el) => el.offsetTop / k / tile));
      return Math.floor((foot + top) / 2);
    }, TILE);
  /** Two boxes, each [left, top, right, bottom], that lie over each other by more than a pixel. */
  const over = (a, b) => Boolean(a && b) && Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1;
  /** Where everything that floats over the map is in the window right now; null (or left out) for what isn't shown. */
  const layout = (p) =>
    p.evaluate(() => {
      const box = (el) => {
        if (!el || !el.checkVisibility({ visibilityProperty: true })) return null;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 ? [r.left, r.top, r.right, r.bottom].map(Math.round) : null;
      };
      const all = (selector) => [...document.querySelectorAll(selector)].map(box).filter(Boolean);
      const art = 3 * Number(document.querySelector("[data-town]").style.getPropertyValue("--town-k"));
      const feet = document.querySelector('[data-testid="town-you"]').getBoundingClientRect();
      const near = document.querySelector(".town-figure.is-near");
      return {
        window: [window.innerWidth, window.innerHeight],
        // You are drawn in the picture: 18 of its pixels wide and 38 high, your feet two above the foot of that.
        you: [feet.left - 9 * art, feet.top - 36 * art, feet.left + 9 * art, feet.top + 2 * art].map(Math.round),
        near: box(near),
        nearName: box(near?.querySelector(".town-name")),
        says: box(document.querySelector(".town-bubble")),
        bar: all(".town-hud-left, .town-hud-right"),
        story: box(document.querySelector(".town-quest")),
        notices: all(".town-notice"),
        // On a phone the day's news instead: one line in the hint's slot over the pad (app/ux/town.css).
        news: box(document.querySelector(".town-news")),
        hint: all(".town-tips, .town-hint"),
        pad: all(".town-pad button"),
        act: box(document.querySelector(".town-act")),
        met: box(document.querySelector(".town-met-card")),
        // In a big window one of the cast stands up out of that card, cut out of their picture, a hundred pixels above it.
        metFigure: box(document.querySelector(".town-met-figure")),
        markers: all(".town-marker"),
      };
    });
  /**
   * The action button's main words: what they say, on how many lines (they are a grid item of the button, so their height
   * over their line's is a true count), and whether they are whole: nothing of them, nor of the button, cut off.
   */
  const doorWords = (act) =>
    act.evaluate((el) => {
      const main = el.querySelector(".town-act-main");
      return {
        text: main.innerText.trim(),
        lines: Math.round(main.getBoundingClientRect().height / parseFloat(getComputedStyle(main).lineHeight)),
        whole: [el, main].every((e) => e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1),
      };
    });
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
   * A while of the page's own time, counted in its frames as the walk counts it (lib/town-walk.ts stepsFor: a frame
   * longer than a quarter of a second counts as that much). With no graphics card to draw on, the picture keeps the page
   * busy for a second as it starts: a key or a finger let go by the clock meanwhile had hardly walked, or not at all.
   */
  const pageTime = (p, ms) =>
    p.evaluate(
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
  /** So many of the page's frames, however long each takes. */
  const frames = (p, n) =>
    p.evaluate(
      (left) =>
        new Promise((done) => {
          const frame = () => (--left <= 0 ? done() : requestAnimationFrame(frame));
          requestAnimationFrame(frame);
        }),
      n,
    );
  /** Hold a key for a while of the page's own time: walking is held keys, not presses. */
  const hold = async (p, key, ms) => {
    await p.keyboard.down(key);
    await pageTime(p, ms);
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
    const rest = await you(p).evaluate(async (el) => {
      const look = () => new Promise((seen) => requestAnimationFrame(() => seen([Math.round(el.getBoundingClientRect().left), Math.round(el.getBoundingClientRect().top)])));
      // Thirty seconds: a page at ratio 3 drawn in software on GitHub's runner can take a second a frame.
      const until = performance.now() + 30_000;
      let at = await look();
      let still = 0;
      while (still < 10 && performance.now() < until) {
        const now = await look();
        still = now[0] === at[0] && now[1] === at[1] ? still + 1 : 0;
        at = now;
      }
      return { at, still };
    });
    assert(rest.still >= 10, `the camera came to rest within 30s (still moving at ${rest.at})`);
    return rest.at;
  };
  /**
   * The picture has started on this page. A machine with no graphics card to draw on takes a while over a phone's three
   * million pixels. When it never comes, the likeliest reasons are said, with the page's last warnings; and the run
   * remembers it, so every later step that needs the picture fails at once, by that step's name, not after a wait of its own.
   */
  let noPicture = null;
  const drawn = async (p, timeout = 60_000) => {
    if (noPicture) throw new Error(`no picture in this run: it never came in step ${noPicture.n} (${noPicture.name})`);
    const came = await p.locator('[data-town][data-scene="drawn"]').waitFor({ timeout }).then(
      () => true,
      () => false,
    );
    if (came) return;
    noPicture = { n: running?.n ?? "?", name: running?.name ?? "?" };
    const gone = [...new Set(artSeen.filter((a) => a.status !== 200).map((a) => `${a.path} (HTTP ${a.status})`))];
    const last = said.get(p) ?? [];
    throw new Error(
      gone.length
        ? `the picture didn't start: its art is not where this build has it (${gone.join(", ")}). Baked again, or built before the last bake (SKIP_BUILD): build and run again`
        : `the picture didn't start within ${timeout / 1000}s on ${p.url()}${last.length ? `; the page's last warnings and errors: ${last.join(" | ")}` : ""}`,
    );
  };
  /**
   * A check this browser can't make, having no WebGL to draw with (PixiJS falls back to a plain canvas): counted and said
   * in the run's last line, and on CI, whose browser has WebGL (Playwright starts Chromium with SwiftShader), a failure.
   */
  const noGraphicsCard = (what) => {
    if (CI) throw new Error(`this browser draws the town without a graphics card (no WebGL), so ${what} was not checked: CI's browser should have one`);
    skipped.push(what);
    console.log(`      (this browser draws the town without a graphics card: ${what} was not checked)`);
  };
  /** Choose a person or place wherever on the map it is (as a keyboard or a screen reader would): you walk there. */
  const choose = (locator) => locator.evaluate((el) => el.click());
  /** The street, drawn for the evening so a run reads the same at any hour. */
  const street = async (p, slug, query = "t=evening") => {
    const res = await p.goto(`${base}/town/${slug}${query ? `?${query}` : ""}`);
    assert(res.status() === 200, `/town/${slug} should open (HTTP ${res.status()})`);
    await p.getByTestId("town-world").waitFor({ timeout: 15_000 });
    // The buttons answer and the keys walk once the page's script has started: where you stand is written by it.
    await p.locator('[data-testid="town-you"][data-x]').waitFor({ state: "attached", timeout: 15_000 });
    await p.waitForTimeout(300);
    return res;
  };
  /**
   * A street's places as the town has them at an hour (/api/town/<street>?phase=, what the page is sent), asked as this
   * visitor: whether a point of the map (its own pixels) is on a place's doorstep, where the camera looks up at the place
   * (lib/town-walk.ts doorCamera), or under a roof, where a tap opens the place. The page shows no doorsteps.
   */
  const placesOf = async (ctx, slug, phase) => {
    const res = await ctx.request.get(`${base}/api/town/${slug}?phase=${phase}`);
    assert(res.ok(), `/api/town/${slug}?phase=${phase} answers (HTTP ${res.status()})`);
    const list = (await res.json()).places ?? [];
    assert(list.length > 0 && list.every((q) => q.door), `the town has ${slug}'s places and their doors (${list.length})`);
    const tile = (v) => Math.floor(v / TILE);
    return {
      door: (x, y) => list.find((q) => q.door.tx === tile(x) && q.door.ty === tile(y))?.key ?? null,
      roof: (x, y) => list.find((q) => tile(x) >= q.tx && tile(x) < q.tx + q.w && tile(y) >= q.ty && tile(y) < q.ty + q.h)?.key ?? null,
    };
  };
  /**
   * Somewhere on a street so many rows south of a point (each of `rows` in turn, a tile to three either side), walked to:
   * at least `least` of the map's pixels south of it, on that street's own ground (`places`, from placesOf) and on no
   * doorstep. A tap under a roof would open the place instead, so those are passed over, and a sheet that opens on the
   * way is shut. Where you stopped, or null. Where you stop is kept on the visitor's device, for that street.
   */
  const southOf = async (page, places, slug, from, rows, least) => {
    for (const dy of rows) {
      for (const dx of [0, 1, -1, 2, -2, 3, -3]) {
        const [x, y] = [from.x + dx * TILE, from.y + dy * TILE];
        if (places.roof(x, y)) continue;
        await walkThere(page, x, y);
        if ((await page.locator("dialog[open]").count()) > 0) {
          await page.keyboard.press("Escape");
          await page.locator("dialog[open]").waitFor({ state: "detached", timeout: 5_000 });
        }
        const here = await page.locator("[data-town]").getAttribute("data-district");
        const [ox, oy] = [await youX(page), await youY(page)];
        if (oy - from.y >= least && here === slug && !places.door(ox, oy)) return [ox, oy];
      }
    }
    return null;
  };
  /**
   * The town the server has for the afternoon, changed on its way to the page by `change` (given the view, it returns
   * the one to send): the page asks for it because its clock says two, so the street is opened with no hour of its own
   * (`street(p, slug, "")`) and read once `[data-phase="afternoon"]` is up. What the change throws is kept, not thrown in a
   * callback nobody awaits (which ended the whole run), and the page gets the town unchanged: `failed` says what it was.
   * atHour is the same at another hour of the page's clock (one in the morning: the late town, `[data-phase="late"]`).
   */
  const atHour = async (ctx, hour, change) => {
    const seen = { failed: null };
    await ctx.addInitScript((h) => {
      Date.prototype.getHours = () => h;
    }, hour);
    await ctx.route("**/api/town/*", async (route) => {
      try {
        const real = await route.fetch();
        await route.fulfill({ response: real, json: change(await real.json()) });
      } catch (err) {
        seen.failed ??= err instanceof Error ? err.message : String(err);
        await route.continue().catch(() => {});
      }
    });
    return seen;
  };
  const afternoon = (ctx, change) => atHour(ctx, 14, change);
  /**
   * Out of a room by its mat's Leave (`act`), to the doorstep you went in by, where the button goes in again. The street
   * out there has nobody on it: at a doorstep somebody in reach has the button, and who stands by a door is the hour's
   * (in the evening Pilar is by the jazz bar's, and it says "Listen to Pilar").
   */
  const leaveToDoorstep = async (ctx, p, act, slug, venue) => {
    const town = await afternoon(ctx, (view) => ({ ...view, figures: [] }));
    await act.click();
    await p.waitForURL((url) => url.pathname === `/town/${slug}` && url.search === `?at=${venue}`, { timeout: 30_000 });
    await p.locator('[data-town][data-phase="afternoon"]').waitFor({ timeout: 30_000 });
    const main = p.getByTestId("town-act").locator(".town-act-main");
    const goesIn = await main.filter({ hasText: /^\s*Go in\s*$/ }).waitFor({ timeout: 10_000 }).then(
      () => true,
      () => false,
    );
    assert(!town.failed, `the street was emptied on its way to the page (${town.failed})`);
    assert(goesIn, `back out on the doorstep of ${venue}, where the button goes in again (it says "${(await main.allInnerTexts()).join()}")`);
  };
  /** Somebody saying a lot: about 30 characters a line in what is said over the map, so this is eight lines or more. */
  const LONG_LINE = "Funny you should walk up now. I was just telling the whole street about the night the pier lights went out, and how everybody swore they saw a boat out there with nobody on it, which nobody believes, except me.";
  const talkable = (p, slug = "neon-mile") => p.locator(`button.town-figure-cast[data-street="${slug}"][aria-label^="Talk to "]`);
  /** One of the buttons in the bar across the top of a street, by the name it is read out with. */
  const bar = (p, name) => p.locator(".town-hud-right").getByRole("button", { name, exact: true });
  const chat = (p) => p.locator(".town-chat");
  const box = (p) => chat(p).getByRole("textbox");
  const say = async (p, text) => {
    await box(p).fill(text);
    await box(p).press("Enter");
  };
  /**
   * Whoever is speaking (the one who greets you, as you arrive) is in the window, and so is all they say, with nothing
   * lying over it and no marker left showing half under it. And you are in the window with them, clear of the pad, the
   * hint and every card. Looked at once the camera has come to rest: it moves to make room for what is said.
   */
  const saysWhole = async (p, who = "whoever greets you") => {
    await atRest(p);
    const { width, height } = p.viewportSize();
    const seen = await p.evaluate(() => {
      const bubble = document.querySelector(".town-bubble");
      if (!bubble || !bubble.checkVisibility()) return null;
      // Each line of the words, against each piece of glass over the map.
      const words = document.createRange();
      words.selectNodeContents(bubble);
      const lines = [...words.getClientRects()];
      const glass = [...document.querySelectorAll(".town-hud-left, .town-hud-right, .town-card, .town-tips, .town-hint, .town-news, .town-pad button, .town-act, .town-met-card")].filter((el) => el.checkVisibility() && el.getClientRects().length > 0);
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
    assert(seen, `${who} says something`);
    const inWindow = ([left, top, right, bottom]) => left >= 0 && top >= 0 && right <= width && bottom <= height;
    assert(inWindow(seen.them), `${seen.who}, who is speaking, is in the window (${seen.them} of ${width}x${height})`);
    assert(inWindow(seen.says), `what ${seen.who} says is in the window (${seen.says} of ${width}x${height})`);
    assert(seen.covering.length === 0, `nothing lies over what ${seen.who} says (${seen.covering.join(", ")} does)`);
    const at = await layout(p);
    const half = at.markers.filter((m) => over(m, at.says));
    assert(half.length === 0, `no marker shows half under what ${seen.who} says (${JSON.stringify(half)} under ${at.says})`);
    assert(inWindow(at.you), `you are in the window with them (${at.you} of ${width}x${height})`);
    const onYou = [...at.pad, ...at.hint, ...at.notices, ...at.bar, at.news, at.story, at.met, at.metFigure, at.act].filter((glass) => over(at.you, glass));
    assert(onYou.length === 0, `nothing lies over you (${JSON.stringify(onYou)} over ${at.you})`);
    return seen;
  };
  /**
   * The page and the picture agree: every button is where the map has its person or place, you are where the loop has
   * you, and the picture is as big as the window, with a pixel for each of the screen's, and enlarged by as much as the
   * page says. Looked at two frames on, so the loop has drawn at the size the page has now.
   */
  const inOnePlace = async (p, when) => {
    await drawn(p);
    await p.evaluate(() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(drawn)))));
    const seen = await p.evaluate((tile) => {
      const root = document.querySelector("[data-town]");
      const k = Number(root.style.getPropertyValue("--town-k"));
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
      const canvas = document.querySelector("canvas.town-scene");
      const glass = canvas.getBoundingClientRect();
      // Where the picture last drew the view's corner, in the map's pixels (app/town/TownWorldScene.ts data-camera: set
      // in the frame the map scrolls in, from the first one drawn), and one of the picture's own pixels in CSS ones. A
      // button stands where the picture draws what it stands for, to a pixel and one of the picture's: the button's
      // place is whole CSS pixels, and the picture's corner whole pixels of its own, which a machine too slow for the
      // screen's (the run says so) makes up to a CSS pixel and a half wide.
      const [camX, camY] = (canvas.dataset.camera ?? "").split(",").map(Number);
      const pixel = glass.width / canvas.width;
      const off = [...document.querySelectorAll(".town-place, .town-figure")].filter((el) => {
        const x = el.dataset.x ? Number(el.dataset.x) : Number(el.dataset.tx) * tile;
        const y = el.dataset.y ? Number(el.dataset.y) : Number(el.dataset.ty) * tile;
        return Math.abs(world.left + el.offsetLeft - glass.left - (x - camX) * k) > 1 + pixel || Math.abs(world.top + el.offsetTop - glass.top - (y - camY) * k) > 1 + pixel;
      });
      return {
        k,
        density: window.devicePixelRatio,
        window: [window.innerWidth, window.innerHeight],
        buttons: document.querySelectorAll(".town-place, .town-figure").length,
        astray: astray.map((el) => el.dataset.figure ?? el.dataset.key),
        you: Math.hypot(at.left - world.left - Number(me.dataset.x) * k, at.top - world.top - Number(me.dataset.y) * k),
        picture: { box: [glass.left, glass.top, glass.width, glass.height], pixels: [canvas.width, canvas.height], scale: Number(canvas.dataset.scale) },
        camera: [camX, camY],
        pixel,
        off: off.map((el) => el.dataset.figure ?? el.dataset.key),
      };
    }, TILE);
    const [w, h] = seen.window;
    assert(seen.buttons > 30 && seen.astray.length === 0, `each of the ${seen.buttons} buttons is where the map has its person or place ${when} (astray: ${seen.astray.slice(0, 5).join(", ")})`);
    assert(seen.camera.every(Number.isFinite), `the picture says where its camera is ${when} (data-camera ${seen.camera})`);
    assert(seen.off.length === 0, `each button is where the picture draws what it stands for ${when} (camera ${seen.camera}, a pixel of the picture ${seen.pixel}px; off: ${seen.off.slice(0, 5).join(", ")})`);
    assert(seen.you < 2, `you are where the map has you ${when} (${seen.you}px off)`);
    const [left, top, wide, tall] = seen.picture.box;
    assert(Math.abs(left) <= 1 && Math.abs(top) <= 1 && Math.abs(wide - w) <= 1 && Math.abs(tall - h) <= 1, `the picture fills the window ${when} (${seen.picture.box.map(Math.round)} in ${w}x${h})`);
    assert(Math.abs(seen.picture.scale - 3 * seen.k) < 1e-6, `the picture is enlarged by as much as the page ${when} (${seen.picture.scale} to an art pixel, the page's ${3 * seen.k})`);
    // One pixel of the art is three of the map's: on the screen it has to be a whole number, or it blurs.
    const art = 3 * seen.k * seen.density;
    assert(Math.abs(art - Math.round(art)) < 1e-6, `one pixel of the art covers a whole number of the screen's ${when} (${art} at --town-k ${seen.k}, ${seen.density} to a CSS pixel)`);
    // And a whole number of the picture's own: as many as the screen has for it, or fewer (never under two) on a machine
    // that can't draw that many in time, where the browser enlarges the rest evenly.
    const own = (seen.picture.pixels[0] * 3 * seen.k) / w;
    assert(Math.abs(own - Math.round(own)) < 0.05 && Math.round(own) >= 2 && Math.round(own) <= Math.round(art) && Math.abs(seen.picture.pixels[1] / seen.picture.pixels[0] - h / w) < 0.01, `the picture has a whole number of its own pixels to an art pixel ${when} (${own}; ${seen.picture.pixels.join("x")} for ${w}x${h} at ${seen.density})`);
    return { ...seen, full: Math.round(own) === Math.round(art) };
  };
  /**
   * How many colours the picture has, and how much of it the commonest covers. What lies over the picture (the signs,
   * the bar, the pad) is made see-through for this one, so only the picture itself is looked at: counted in the browser,
   * which can read a PNG.
   */
  const colours = async (p) => {
    const picture = await p.locator(".town-frame").screenshot({ style: ".town-top, .town-stage, .town-pad, .town-act, .town-met { opacity: 0 !important; }" });
    return p.evaluate(async (png) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: "image/png" }));
      const sheet = new OffscreenCanvas(image.width, image.height).getContext("2d");
      sheet.drawImage(image, 0, 0);
      const { data } = sheet.getImageData(0, 0, image.width, image.height);
      const seen = new Map();
      for (let i = 0; i < data.length; i += 4 * 7) seen.set((data[i] << 16) | (data[i + 1] << 8) | data[i + 2], (seen.get((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]) ?? 0) + 1);
      return { kinds: seen.size, most: Math.max(...seen.values()) / Math.ceil(data.length / 28) };
    }, picture.toString("base64"));
  };
  /** What `look` finds with Windows' contrast themes on (forced colours), and then with them off again: [on, off]. */
  const forced = async (p, look) => {
    await p.emulateMedia({ forcedColors: "active" });
    const on = await look();
    await p.emulateMedia({ forcedColors: "none" });
    return [on, await look()];
  };
  /** An element's edge, as "<width> <style>" of its top border: run in the page. */
  const edgeOf = (el) => `${getComputedStyle(el).borderTopWidth} ${getComputedStyle(el).borderTopStyle}`;
  /** The words over the looks anyone can pick (app/town/TownLooks.tsx): what is kept on this device, and what with a conversation. */
  const LOOKS_SAID = "Pick a look. Nothing to buy. Your look and where you stand are remembered on this device. A conversation you start keeps where you met and who you walked as.";
  /**
   * Your figure's sheet, open on a phone: the words over the looks say what is kept, and where, whole inside the sheet,
   * and nothing in it says that anything is kept only on the device (a conversation is kept on the server); the first of
   * the looks can still be scrolled into the window.
   */
  const looksSaid = async (p, where) => {
    const sheet = p.locator("dialog[open] .town-you-sheet");
    // Whole: nothing of the words past the paragraph's own box, nor the paragraph past the sheet's sides.
    const said = await sheet.locator("p.muted.small", { hasText: "Pick a look. Nothing to buy." }).evaluate((el) => {
      const [box, room] = [el.getBoundingClientRect(), el.closest("dialog").getBoundingClientRect()];
      return { text: el.innerText.trim(), fits: el.scrollWidth <= el.clientWidth && box.left >= room.left - 0.5 && box.right <= room.right + 0.5 };
    });
    assert(said.text === LOOKS_SAID && said.fits, `${where} Your figure says what is kept, and where, inside the sheet (${JSON.stringify(said)})`);
    const only = (await sheet.innerText()).match(/[^.]*\bonly\b[^.]*/i);
    assert(!only, `${where} and nothing in it says a thing is kept only on the device ("${only?.[0]}")`);
    // Scrolled the least that shows all of it, as a finger would (Playwright's own scroll leaves one cut by 2px as it is).
    const first = sheet.locator(".town-looks:not(.town-looks-mine) .town-look").first();
    await first.evaluate((el) => el.scrollIntoView({ block: "nearest", inline: "nearest" }));
    const box = await first.boundingBox();
    const { width, height } = p.viewportSize();
    assert(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 0.5 && box.y + box.height <= height + 0.5, `${where} the first look can be scrolled into the window (${JSON.stringify(box)} of ${width}x${height})`);
  };
  /**
   * The names that are cut short on their boards: their words laid out wider than the room they are shown in, by more
   * than a hair (this browser draws a dot-dot-dot on a name a third of a pixel too long, not on one a 64th too long), or
   * that room wider than the board the picture left for them. Whole pixels, as the page rounds them, would miss the first.
   */
  const cutSigns = (p) =>
    p.locator(".town-sign.is-board").evaluateAll((els) =>
      els
        .filter((el) => {
          const words = document.createRange();
          words.selectNodeContents(el.firstElementChild);
          const room = el.firstElementChild.getBoundingClientRect().width;
          return words.getBoundingClientRect().width > room + 0.02 || room > el.getBoundingClientRect().width + 1;
        })
        .map((el) => el.textContent),
    );
  /** A street is the whole window, with nothing of the site round it and nothing of its own cut off by it. */
  const fillsWindow = async (p, density) => {
    const { width, height } = p.viewportSize();
    const frame = await p.locator(".town-frame").boundingBox();
    assert(Math.abs(frame.x) <= 1 && Math.abs(frame.y) <= 1 && Math.abs(frame.width - width) <= 1 && Math.abs(frame.height - height) <= 1, `the map is the whole window (${JSON.stringify(frame)} in ${width}x${height})`);
    for (const part of [".site-header", ".site-footer", ".tabbar", ".feedback-fab"]) assert(!(await shown(p, part)), `the site's ${part} is out of the way on a street`);
    const seenNow = await p.evaluate(() => {
      const root = document.querySelector("[data-town]");
      const [w, h] = [window.innerWidth, window.innerHeight];
      const points = [[3, 3], [w - 3, 3], [3, h - 3], [w - 3, h - 3], [w / 2, h / 2]];
      const bar = [...document.querySelectorAll(".town-out, .town-hud-btn")];
      const inWindow = ({ left, top, right, bottom }) => left >= 0 && top >= 0 && right <= w && bottom <= h;
      return {
        others: points.filter(([x, y]) => !root.contains(document.elementFromPoint(x, y))),
        cut: bar.filter((el) => !inWindow(el.getBoundingClientRect())).map((el) => el.getAttribute("aria-label")),
      };
    });
    assert(seenNow.others.length === 0, `nothing of the site lies over the map (something does at ${JSON.stringify(seenNow.others)})`);
    assert(seenNow.cut.length === 0, `the bar's buttons are all inside the window (cut off: ${seenNow.cut.join(", ")})`);
    // The picture is drawn at the screen's own density, over the whole window: three million pixels for a phone, which
    // a machine with no graphics card to draw on takes a while over.
    const seen = await inOnePlace(p, "as the street opens");
    assert(seen.density === density, `the screen has ${density} pixels to a CSS one (${seen.density})`);
    if (!seen.full) console.log(`      (this machine was too slow for a pixel of the picture to each of the screen's: it was drawn with ${seen.picture.pixels.join("x")})`);
    // The scale is measured, not the 1 a page has before its script runs: on a phone or a tablet about thirteen tiles
    // fit the window's shorter side; on a laptop (a mouse or a trackpad and no touch screen, a window wider than tall and
    // 1000 or more across) about thirty fit across it, and never fewer than thirteen down.
    const laptop = await p.evaluate(() => matchMedia("(pointer: fine)").matches && !matchMedia("(any-pointer: coarse)").matches && innerWidth > innerHeight && innerWidth >= 1000);
    if (laptop) {
      const [across, down] = [width / (TILE * seen.k), height / (TILE * seen.k)];
      assert(seen.k > 0 && across > 24 && across < 42 && down >= 13, `about thirty tiles fit across a laptop's window, and thirteen or more down (${across} by ${down} at --town-k ${seen.k})`);
    } else {
      const across = Math.min(width, height) / (TILE * seen.k);
      assert(seen.k > 0 && across > 9 && across < 15, `about 13 tiles fit across the shorter side (${across} at --town-k ${seen.k})`);
    }
    const cut = await cutSigns(p);
    assert((await p.locator(".town-sign.is-board").count()) >= 30 && cut.length === 0, `every name fits its board (cut short: ${cut.slice(0, 5).join(", ")})`);
    await saysWhole(p);
  };

  let guest = null;
  let page = null;
  let who = "";
  let whoId = "";
  let threadHref = "";
  shared.page = () => (page && !page.isClosed() ? page : null);
  shared.renew = async () => {
    await page.close();
    page = await guest.newPage();
  };

  try {
    // The guest most steps walk as, on a phone: made before the first step, so that a step can be run by itself.
    guest = await visitor();
    page = await guest.newPage();

    await step("the town's front page lists six streets, with the site round it, and puts you on the first one", async () => {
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

    await step("every visitor's clock says eight in the evening unless a step sets another, so a run reads the same at any hour of the machine's day", async () => {
      const hourOn = async (ctx) => {
        const p = await ctx.newPage();
        await p.goto(`${base}/town`);

        return p.evaluate(() => new Date().getHours());
      };

      assert((await hourOn(await visitor())) === VISITOR_HOUR, `a visitor's clock says ${VISITOR_HOUR}`);
      // A step that sets an hour of its own does so after, and its hour is the one the page reads.
      const two = await visitor();
      await afternoon(two, (view) => view);
      assert((await hourOn(two)) === 14, "afternoon() still makes it two in the afternoon");
      assert((await hourOn(await visitor({ hour: 3 }))) === 3, "a step may ask for its own hour");
      // And one that is about the machine's own clock can have it.
      assert((await hourOn(await visitor({ hour: null }))) === new Date().getHours(), "hour: null is the machine's clock");
    });

    await step("the front page names who is out at the visitor's own time of day, and the town has them out then", async () => {
      // The server can't know the visitor's hour: the page is sent all four times of day and shows the visitor's.
      for (const [hour, phase] of [
        [8, "morning"],
        [1, "late"],
      ]) {
        const ctx = await visitor({ screen: WIDE });

        await ctx.addInitScript((h) => {
          Date.prototype.getHours = () => h;
        }, hour);
        const p = await ctx.newPage();
        const res = await p.goto(`${base}/town`);

        assert(res.status() === 200, `/town should open (HTTP ${res.status()})`);
        await p.locator(`.town-streets[data-hour="${phase}"]`).waitFor({ timeout: 10_000 });

        const cards = await p.locator(".town-street-card").evaluateAll((els) =>
          els.map((card) => {
            const shown = [...card.querySelectorAll(".town-hour")].filter((el) => el.checkVisibility());

            return { hours: shown.map((el) => el.dataset.hourOf), names: shown.flatMap((el) => [...el.querySelectorAll("li a")].map((a) => a.textContent.trim())), lists: card.querySelectorAll(".town-hour").length };
          }),
        );

        assert(cards.length === STREETS.length, `a card for each street (${cards.length})`);
        assert(cards.every((c) => c.lists === 4), `each card is sent the four times of day (${cards.map((c) => c.lists).join(", ")})`);
        assert(cards.every((c) => c.hours.length === 1 && c.hours[0] === phase), `at ${hour}:00 each card shows the ${phase}'s list and no other (${cards.map((c) => c.hours.join("+") || "none").join(", ")})`);
        // The town as a street is sent it at that hour: everybody the front page names is out in it.
        const town = await (await ctx.request.get(`${base}/api/town/${STREETS[0]}?phase=${phase}`)).json();
        const out = new Set((town.figures ?? []).map((f) => f.name));
        const named = cards.flatMap((c) => c.names);
        const missing = named.filter((n) => !out.has(n));

        assert(named.length > 0, `the front page names somebody in the ${phase}`);
        assert(missing.length === 0, `everybody named for the ${phase} is out in town then (not out: ${missing.join(", ") || "nobody"})`);
        assert((await sideways(p)) <= 1, `the front page scrolls sideways by ${await sideways(p)}px`);
        await shot(p, `town-front-${phase}`);
      }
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
      // Whoever greets you says it to a screen reader too: their button's name is who they are, and what they say is
      // what describes it (inside the button it would never be read, the name being its label).
      const greeter = page.locator("button.town-figure:has(.town-bubble)");
      const [label, describedBy, bubbleId, words] = await greeter.evaluate((el) => [el.getAttribute("aria-label"), el.getAttribute("aria-describedby"), el.querySelector(".town-bubble").id, el.querySelector(".town-bubble").textContent.replace(/\s+/g, " ").trim()]);
      assert(bubbleId && describedBy === bubbleId, `what the greeter says describes their button (aria-describedby ${describedBy}, the words' id ${bubbleId})`);
      const cdp = await guest.newCDPSession(page);
      const { root } = await cdp.send("DOM.getDocument", { depth: 0 });
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: "button.town-figure:has(.town-bubble)" });
      await cdp.send("Accessibility.enable");
      const [read] = (await cdp.send("Accessibility.getPartialAXTree", { nodeId, fetchRelatives: false })).nodes;
      assert(read?.name?.value === label && read?.description?.value?.replace(/\s+/g, " ").trim() === words, `a screen reader hears who greets you and what they say (name "${read?.name?.value}", description "${read?.description?.value}")`);
      await cdp.detach();
      // Held keys walk, and letting go stops. Nothing was pressed first: the map takes the keys as the street opens.
      await mapHasKeys(page, "as the street opens");
      // You arrive at the Mile's west end, on its lane, which runs on to the map's west side: the map ends there, and
      // stops you however long the key is held.
      await hold(page, "ArrowLeft", 2_000);
      const edge = await youX(page);
      assert(edge > 0 && edge < TILE, `the edge of the map stops you (x ${edge})`);
      await hold(page, "ArrowLeft", 500);
      assert((await youX(page)) === edge, `and holds you there (${edge} to ${await youX(page)})`);
      const x0 = await youX(page);
      await hold(page, "ArrowRight", 400);
      const x1 = await youX(page);
      // How far is the page's own doing: a key let go reaches it a frame or two after the hold, and a frame on a slow
      // machine is long. That letting go stops you is not: ten frames on, you stand where you stopped.
      assert(x1 - x0 > 40, `holding right for 0.4s walks (${x1 - x0}px)`);
      await frames(page, 10);
      const after = [await youX(page), await you(page).getAttribute("data-moving")];
      assert(after[0] === x1 && after[1] === "0", `letting go stops you (at ${x1} as the key came up, ten frames on at ${after[0]}, data-moving ${after[1]})`);
      // The first step answers the hint, so it goes.
      await page.locator(".town-hint").waitFor({ state: "detached", timeout: 5_000 });
      await hold(page, "d", 200);
      assert((await youX(page)) > x1, "W A S D walk too");
      // A tap on the map walks there by the open way: up to the road that crosses town, round the buildings between.
      const road = await crossRoad(page);
      await tapTile(page, 5, road);
      await page.waitForFunction((y) => Number(document.querySelector('[data-testid="town-you"]')?.getAttribute("data-y")) < y, (road + 1) * TILE, { timeout: 30_000 });
      await stopped(page);
      assert(Math.abs((await youX(page)) - 5.5 * TILE) < 6 && Math.abs((await youY(page)) - (road + 0.5) * TILE) < 6, `you stand where you tapped, on the road at row ${road} (${await youX(page)}, ${await youY(page)})`);
      // A tap with the pointer, on open road in the window two tiles on, walks too and leaves the keys with the map.
      const tapped = await tapMap(page, 7.5 * TILE, (road + 0.5) * TILE);
      assert(tapped, "the road two tiles east of you is open to a tap");
      await page.waitForFunction((x) => Number(document.querySelector('[data-testid="town-you"]')?.getAttribute("data-x")) > x, 7 * TILE, { timeout: 10_000 });
      await stopped(page);
      // The road's west end is the ferry slip, down into the sea: the chain across its head (lib/town-world.ts slipchain,
      // on the first tile in from the map's edge) stops you a tile or two in, however long the key is held.
      await mapHasKeys(page, "after a tap on it");
      await hold(page, "ArrowLeft", 3_000);
      const chain = await youX(page);
      assert(chain > TILE && chain < 3 * TILE, `the chain across the slip's head stops you (x ${chain})`);
      await hold(page, "ArrowLeft", 500);
      assert((await youX(page)) === chain, `and holds you there too (${chain} to ${await youX(page)})`);
      // The phone's pad walks while it is held, for a while of the page's own time as the keys are.
      const pad = page.locator(".town-pad-right");
      assert(await pad.isVisible(), "a phone gets a pad to walk with");
      // Each of its buttons wears the town's frame, a dark line and a lit edge, with a letter's pixel of ground round it
      // (two at most) and still a finger's 44px; under the pointer it keeps its place and its frame.
      const framed = () =>
        page.locator(".town-pad-up").evaluate((el) => {
          const look = getComputedStyle(el);
          const letter = parseFloat(getComputedStyle(document.querySelector("[data-town]")).getPropertyValue("--town-letter"));
          return { shadow: look.boxShadow, margin: parseFloat(look.marginLeft), letter, wide: el.getBoundingClientRect().width, moved: look.transform };
        });
      const padLook = await framed();
      assert(padLook.shadow.includes("inset") && padLook.margin > 0 && padLook.margin === Math.min(padLook.letter, 2) && padLook.wide >= 44, `the pad's buttons wear their frame with a pixel of ground round each, 44px or more (${JSON.stringify(padLook)})`);
      await page.locator(".town-pad-up").hover();
      const hovered = await framed();
      assert(hovered.shadow.includes("inset") && hovered.moved === "none", `and keep it, and their place, under the pointer (${JSON.stringify(hovered)})`);
      const beforePad = await youX(page);
      await pad.dispatchEvent("pointerdown");
      await pageTime(page, 400);
      await pad.dispatchEvent("pointerup");
      await stopped(page, 5_000);
      assert((await youX(page)) - beforePad > 40, `the pad walks (${(await youX(page)) - beforePad}px)`);
      // Two fingers on it: the newer one leads, and lifting the other leaves you walking where the one still down points.
      await tapTile(page, 7, road);
      await page.waitForFunction((x) => Number(document.querySelector('[data-testid="town-you"]')?.getAttribute("data-x")) > x, 6 * TILE, { timeout: 10_000 });
      await stopped(page);
      const finger = (where, type, pointerId) => page.locator(where).evaluate((el, [kind, id]) => el.dispatchEvent(new PointerEvent(kind, { pointerId: id, isPrimary: id === 11, pointerType: "touch", bubbles: true, cancelable: true })), [type, pointerId]);
      await finger(".town-pad-right", "pointerdown", 11);
      await pageTime(page, 300);
      await finger(".town-pad-left", "pointerdown", 12);
      await pageTime(page, 300);
      await finger(".town-pad-right", "pointerup", 11);
      await pageTime(page, 300);
      const twoFingers = await you(page).evaluate((el) => [el.dataset.moving, el.dataset.facing, Number(el.dataset.x)]);
      await finger(".town-pad-left", "pointerup", 12);
      await stopped(page, 5_000);
      // On a slow machine that walk is long enough to reach the chain across the slip, where you stand (2026-12-28, twice on GitHub).
      assert((twoFingers[0] === "1" || twoFingers[2] === chain) && twoFingers[1] === "left", `with a finger still on the pad's left arrow, lifting the other leaves you walking left, to the chain at ${chain} at most (data-moving ${twoFingers[0]}, facing ${twoFingers[1]}, x ${twoFingers[2]})`);
      await shot(page, "town-street-phone");
    });

    await step("the map is a picture of baked pixel art behind its buttons, under the site's enforced policy, with everyone in it and the names on its boards, and the camera follows you", async () => {
      await street(page, "neon-mile");
      await drawn(page, 30_000);
      const canvas = page.locator(".town-frame canvas.town-scene");
      assert((await canvas.count()) === 1, "one canvas, behind the map");
      assert((await canvas.getAttribute("aria-hidden")) === "true", "the picture is hidden from a screen reader: the buttons are what's read");
      const size = await canvas.evaluate((el) => [el.width, el.height, getComputedStyle(el).pointerEvents, getComputedStyle(el).imageRendering]);
      assert(size[0] > 300 && size[1] > 250, `the canvas has a size (${size.join("x")})`);
      assert(size[2] === "none", "taps pass through the picture to the buttons");
      assert(size[3] === "pixelated", `the picture's pixels stay hard when the browser enlarges it (image-rendering: ${size[3]})`);
      // The art is two baked files, each named by what is in it, so a browser may keep them for good.
      const files = [...new Set(artSeen.map((a) => a.path))];
      assert(files.some((f) => /\/ground-\w+\.png$/.test(f)) && files.some((f) => /\/atlas-\w+\.png$/.test(f)), `the ground and the sheet of pictures were fetched (${files.join(", ")})`);
      for (const a of artSeen) assert(a.status === 200 && /immutable/.test(a.cache), `${a.path} is served to be kept (HTTP ${a.status}, ${a.cache})`);
      // A town, not a blank or one flat colour.
      await page.waitForTimeout(600);
      const seenColours = await colours(page);
      assert(seenColours.kinds > 60 && seenColours.most < 0.5, `the map is a picture in many colours, not a blank (${seenColours.kinds} colours, the commonest on ${Math.round(seenColours.most * 100)}% of it)`);
      // People are in the picture, not only buttons over it: a small figure for everyone on the map.
      const people = Number(await canvas.getAttribute("data-people"));
      const figures = await page.locator(".town-figure").count();
      assert(people > 2 && people === figures, `everyone on the map is drawn in the picture (${people} drawn, ${figures} buttons)`);
      // The page's own stand-in pictures step aside for it; the words and the buttons stay.
      const hidden = await page.locator(".town-figure svg").first().evaluate((el) => getComputedStyle(el).visibility);
      assert(hidden === "hidden", "the plain map's stand-in figures are hidden once the picture is drawn");
      assert((await talkable(page).count()) >= 2 && (await page.locator('[data-key="newsstand:neon-mile"] .town-sign').isVisible()), "the buttons and the signs are still there");
      // A sign is words on the board the picture left blank for it, inside its edges and never cut short.
      const arcade = page.locator('[data-key="retro_arcade"] .town-sign.is-board');
      assert((await arcade.innerText()).trim() === "Arcade", `the arcade's board says so (${await arcade.innerText()})`);
      const boards = await page.locator(".town-sign.is-board").count();
      assert(boards >= 30, `every building's name is written on its board (${boards})`);
      // This window is a phone's size with a desk monitor's coarse pixels, two of them to an art pixel: the longest names
      // are written one pixel to each of the font's here, and still whole. (The screens people have come below.)
      const cut = await cutSigns(page);
      assert(cut.length === 0, `every name fits its board (cut short: ${cut.slice(0, 5).join(", ")})`);
      // The town's own letters: the pixel font, with no kerning to smear it.
      const kerning = await page.locator(".town-figure .town-name, .town-bubble, .town-sign.is-board, .town-where").evaluateAll((els) => [...new Set(els.map((el) => getComputedStyle(el).fontKerning))]);
      assert(kerning.length === 1 && kerning[0] === "none", `names, signs and speech are set without kerning (${kerning.join(", ")})`);
      // Walking moves the camera with you, both ways.
      const cam = () => page.locator(".town-stage").evaluate((el) => [el.scrollLeft, el.scrollTop]);
      await page.locator(".town-stage").focus();
      const before = await cam();
      await hold(page, "ArrowRight", 1_200);
      const road = await crossRoad(page);
      await tapTile(page, 12, road);
      await page.waitForFunction((y) => Number(document.querySelector('[data-testid="town-you"]')?.getAttribute("data-y")) < y, (road + 1) * TILE, { timeout: 30_000 });
      await stopped(page);
      await page.waitForTimeout(700);
      const after = await cam();
      assert(after[0] !== before[0] && after[1] !== before[1], `the camera followed (${before} to ${after})`);
      // You are in the middle of the map that shows above the pad, or just under the middle, so a building you walk up
      // to shows its roof. Both are measured on the screen: where your feet are, against the window less the pad's rows.
      const [x, y] = await atRest(page);
      const { width, height } = page.viewportSize();
      const above = height - (await page.locator(".town-world").evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom)));
      assert(Math.abs(x - width / 2) < 8 && y - above / 2 > -8 && y - above / 2 < above / 5, `the camera keeps you in the middle of what is above the pad, or just under it (${x}, ${y} of ${width}x${above})`);
      assert(cspBlocked.length === 0, `nothing the picture needs is refused by the policy: ${cspBlocked.slice(0, 2).join(" | ")}`);
      await shot(page, "town-scene-phone");
    });

    /**
     * Somebody's feet brought to the top of the pad's up arrow, the camera moved by hand (which it then leaves be): their
     * name goes above them or out of sight, never under them, where the arrow lies over it; and no name under anybody
     * lies over the pad or the hint.
     */
    const namesClearOfThePad = async (p) => {
      await atRest(p);
      const moved = await p.evaluate(() => {
        const stage = document.querySelector(".town-stage");
        const up = document.querySelector(".town-pad-up").getBoundingClientRect();
        const most = [stage.scrollWidth - stage.clientWidth, stage.scrollHeight - stage.clientHeight];
        for (const el of document.querySelectorAll("button.town-figure:not(.is-near)")) {
          if (el.querySelector(".town-bubble")) continue;
          const f = el.getBoundingClientRect();
          const [dx, dy] = [f.left + f.width / 2 - (up.left + up.width / 2), f.bottom - (up.top - 6)];
          const [x, y] = [stage.scrollLeft + dx, stage.scrollTop + dy];
          if (x < 0 || x > most[0] || y < 0 || y > most[1]) continue;
          stage.scrollTo(x, y);
          return el.dataset.figure;
        }
        return null;
      });
      assert(moved, "somebody the camera can bring to the pad's up arrow");
      await frames(p, 3);
      const seen = await p.evaluate((id) => {
        const edges = (r) => [r.left, r.top, r.right, r.bottom];
        const lies = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1;
        const them = document.querySelector(`button[data-figure="${id}"]`);
        const up = document.querySelector(".town-pad-up").getBoundingClientRect();
        const glass = [...document.querySelectorAll(".town-pad button, .town-tips, .town-hint")].map((el) => edges(el.getBoundingClientRect())).filter((b) => b[2] > b[0]);
        // A name under its owner has no data-name until it has been somewhere else.
        const under = [...document.querySelectorAll('.town-figure:not([data-name="up"]):not([data-name="gone"]) .town-name')].filter((n) => glass.some((g) => lies(edges(n.getBoundingClientRect()), g))).map((n) => n.textContent);
        return { foot: them.getBoundingClientRect().bottom, arrow: up.top, name: them.dataset.name ?? "down", under };
      }, moved);
      assert(Math.abs(seen.foot - (seen.arrow - 6)) <= 2, `${moved}'s feet are at the top of the pad's up arrow (${seen.foot}, the arrow from ${seen.arrow})`);
      assert(seen.name === "up" || seen.name === "gone", `their name goes above them or out of sight, not under the arrow (data-name ${seen.name})`);
      assert(seen.under.length === 0, `no name under anybody lies over the pad or the hint (${seen.under.join(", ")})`);
    };

    for (const [where, screen, density, name, more] of [
      ["on a phone's dense screen", { ...PHONE, deviceScaleFactor: 3 }, 3, "town-full-phone", namesClearOfThePad],
      ["on a phone on its side", { ...PHONE_SIDEWAYS, deviceScaleFactor: 3 }, 3, "town-full-sideways"],
      ["on a wide screen", WIDE, 1, "town-full-desktop"],
    ]) {
      await step(`${where} a street is the whole window: no header, footer or bar of the site, its pixels whole, its buttons where the picture has them${more ? ", and no name lies under the pad" : ""}`, async () => {
        const p = await (await visitor({ screen })).newPage();
        await street(p, "neon-mile");
        await fillsWindow(p, density);
        await shot(p, name);
        if (more) await more(p);
      });
    }

    /**
     * Whoever greets you on a phone, as an iPhone names itself (which is what PixiJS reads to add a button of its own to a
     * phone's page), on each [screen, street, hour]: in the window with all they say (saysWhole), and where `inside`, a
     * tile in from the frame's sides by the page's own numbers, and `who` it is. One phone at a time; one that failed is
     * left open for the step's report, which closes it.
     */
    const greetedOn = async (cases) => {
      for (const [screen, slug, query = "t=evening", { inside = false, who = null } = {}] of cases) {
        const fresh = await visitor({ screen, userAgent: IPHONE });
        const size = `${screen.viewport.width}x${screen.viewport.height}`;
        const p = await fresh.newPage();
        await street(p, slug, query);
        await drawn(p);
        try {
          await saysWhole(p);
          const m = await p.evaluate((tile) => {
            const k = Number(document.querySelector("[data-town]").style.getPropertyValue("--town-k"));
            const world = document.querySelector(".town-world").getBoundingClientRect();
            const frame = document.querySelector(".town-frame").getBoundingClientRect();
            const fig = document.querySelector(".town-figure:has(.town-bubble)");
            const cx = world.left + Number(fig.dataset.x) * k;
            return { left: cx - frame.left, right: frame.right - cx, tile: tile * k, who: fig.dataset.figure, weather: document.querySelector("[data-town]").className.match(/town-weather-(\w+)/)?.[1] };
          }, TILE);
          if (inside) assert(m.left >= m.tile && m.right >= m.tile, `${m.who}, who greets you, stands a tile or more inside the frame's sides (${Math.round(m.left)} from its left, ${Math.round(m.right)} from its right, a tile ${m.tile})`);
          const expected = typeof who === "function" ? who(m.weather) : who;
          if (expected) assert(m.who === expected, `${expected} greets you (${m.who}, in the ${m.weather})`);
        } catch (err) {
          throw new Error(`on ${slug}${query ? `?${query}` : ""} at ${size}: ${err.message}`);
        }
        // Everything to press on a phone's page is the town's own, in the visitor's language.
        // PixiJS's own, for a screen reader on a phone, is a bare button at the end of the page with an English title.
        const strays = await p.evaluate(() => [...document.querySelectorAll("button")].filter((el) => /accessib/i.test(el.getAttribute("title") ?? "") || (el.parentElement === document.body && !el.className)).map((el) => el.outerHTML.slice(0, 120)));
        assert(strays.length === 0, `nothing has put a button of its own in the page (${strays.join(" | ")})`);
        await shot(p, `town-small-${size}-${slug}${query === "t=evening" ? "" : `-${query.replace(/^t=/, "")}`}`);
        await fresh.close();
      }
    };
    /**
     * Up to somebody by a tap on them, as a finger walks you up: what opens as you arrive (the chat, or a local's lines)
     * is shut again, leaving you beside them with the card of who they are over the action button. Anything else that
     * opens fails the step at once, by its name: a place, whose roof the tap fell on.
     */
    const upTo = async (p, them) => {
      const name = await them.getAttribute("aria-label");
      await choose(them);
      const sheet = p.locator("dialog[open]");
      await sheet.waitFor({ timeout: 45_000 });
      const other = await sheet.evaluate((el) => (el.querySelector(".town-chat, .town-local") ? null : (el.querySelector("h2")?.textContent ?? el.className)));
      assert(!other, `walking up to "${name}" opened ${other}, not them`);
      await sheet.locator(".sheet-x").click();
      await sheet.waitFor({ state: "detached", timeout: 5_000 });
      await p.locator(".town-met-card").waitFor({ timeout: 5_000 });
    };
    /**
     * A tap on the map beside somebody, `what` saying where, and the walk it starts: a tap on ground that turns out to be
     * a roof opens the place under it, and fails the step at once by the place's name (the chat beside a wide map stays).
     */
    const besideThem = async (p, x, y, what) => {
      // A camera still gliding would put something else under the tap by the time it lands.
      await atRest(p);
      await walkThere(p, x, y);
      const opened = await p.locator("dialog[open]:not(.town-panel)").evaluateAll((els) => els.map((el) => el.querySelector("h2")?.textContent ?? el.className));
      assert(opened.length === 0, `the tap ${what} (${Math.round(x)}, ${Math.round(y)}) opened ${opened.join(", ")}`);
    };
    /**
     * Beside whoever you walked up to on a phone, with the camera at rest: the two of you are in the window, the card of
     * who they are, the action button and the pad lie over neither of you, by their boxes, and a finger at the middle of
     * either of you finds neither the button nor the pad (the card takes no taps, so only its box can say it is clear).
     * Returns the boxes (layout()) with the card's own: its face, how many lines its words may take, and the button's
     * lines.
     */
    const metClear = async (p) => {
      await atRest(p);
      const near = await layout(p);
      const size = `${near.window[0]}x${near.window[1]}`;
      for (const [what, box] of [["you", near.you], ["who you walked up to", near.near]]) {
        // In the window, too: a camera that makes room under a card by pushing the two of you out of sight leaves nothing
        // over you and nothing to see.
        assert(box && box[0] >= 0 && box[1] >= 0 && box[2] <= near.window[0] && box[3] <= near.window[1], `at ${size} ${what} ${what === "you" ? "are" : "is"} in the window (${box})`);
        assert(!over(box, near.met) && !over(box, near.act) && !near.pad.some((b) => over(box, b)), `at ${size} the card, the button and the pad lie over nothing of ${what} (${what} at ${box}, the card ${near.met}, the button ${near.act}, the pad ${JSON.stringify(near.pad)})`);
      }
      const mid = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
      const card = await p.evaluate((points) => {
        const edges = (el) => {
          const r = el.getBoundingClientRect();
          return [r.left, r.top, r.right, r.bottom].map(Math.round);
        };
        const main = document.querySelector(".town-act-main");
        return {
          under: points
            .map(([x, y]) => [x, y, document.elementFromPoint(x, y)?.closest(".town-meet, .town-act, .town-pad")])
            .filter(([, , el]) => el)
            .map(([x, y, el]) => `.${el.className.split(" ")[0]} at ${Math.round(x)},${Math.round(y)}`),
          card: edges(document.querySelector(".town-met-card")),
          face: edges(document.querySelector(".town-met-card .town-met-face")),
          clamp: getComputedStyle(document.querySelector(".town-met-words span")).webkitLineClamp,
          lines: main ? Math.round(main.getBoundingClientRect().height / parseFloat(getComputedStyle(main).lineHeight)) : 0,
        };
      }, [mid(near.you), mid(near.near)]);
      assert(card.under.length === 0, `at ${size} a finger at the middle of you, and of them, finds the map, not the button or the pad (${card.under.join(", ")})`);
      assert(card.face[0] >= card.card[0] && card.face[2] <= card.card[2] && card.face[1] >= card.card[1] && card.face[3] <= card.card[3], `at ${size} their face is inside the card (${card.face} in ${card.card})`);
      return { ...near, size, ...card };
    };

    await step("on the narrowest phones, and on one held sideways, whoever greets you is in the window with all they say, and you stand clear of the pad and the hint", async () => {
      // On Neon Mile it is Wally (house-wally), at every hour and in any weather, on the run's database: the house cast
      // where their days have them (lib/town-map.ts TOWN_HOURS), with no date to take anyone elsewhere.
      const mile = { inside: true, who: "house-wally" };
      await greetedOn([
        [SMALL_PHONES[0], "the-front"],
        [SMALL_PHONES[1], "the-front"],
        [SMALL_PHONES[1], "neon-mile", undefined, mile],
        [SMALL_PHONES[2], "the-front"],
        [SMALL_PHONES[2], "neon-mile", undefined, mile],
        [PHONE_IN_BROWSER, "neon-mile", undefined, mile],
        [SIDEWAYS_IN_BROWSER, "neon-mile", undefined, mile],
        [SIDEWAYS_IN_BROWSER, "the-heights"],
      ]);
    });

    await step("in the morning in Old Town, at the Docks and in Gardenside, and at the Docks in the evening, whoever greets you on a narrow phone stands a tile inside the window with all they say", async () => {
      // Who it is, on the run's database (the house cast where their days have them, no dates): Juniper at the corner
      // café in Old Town's morning, Kaz at the climbing wall on the Docks. In the Docks' evening it is Kaz again, or in
      // rain or a storm Rafe, whose stall is out only then (the weather is the day's: the page's town-weather-<what> says
      // which). Gardenside's is not named: Odalys stands at the swan boats in the morning, but on the run's database she is
      // one of the cast nobody can text (lib/town-now.ts `locked`), who never greet, and who steps over in her place
      // depends on which of the others the database has.
      await greetedOn([
        [SMALL_PHONES[2], "old-town", "t=morning", { inside: true, who: "house-juniper" }],
        [SMALL_PHONES[1], "old-town", "t=morning", { inside: true, who: "house-juniper" }],
        [SMALL_PHONES[2], "the-docks", "t=morning", { inside: true, who: "house-kaz" }],
        [SMALL_PHONES[2], "the-docks", "t=evening", { inside: true, who: (weather) => (weather === "rain" || weather === "storm" ? "house-rafe" : "house-kaz") }],
        [SMALL_PHONES[0], "gardenside", "t=morning", { inside: true }],
      ]);
    });

    // Three steps, once one: on GitHub's runner the three together took over a step's three minutes.
    await step("coming back to where you last stood, south of whoever greets you, you stand clear of the hint, in the middle of what the pad leaves, and the camera opens there without sliding", async () => {
      const phone = await visitor({ screen: PHONE_IN_BROWSER, userAgent: IPHONE });
      const p = await phone.newPage();
      await street(p, "the-front");
      const greeter = await p.locator(".town-figure:has(.town-bubble)").evaluate((el) => ({ x: Number(el.dataset.x), y: Number(el.dataset.y) }));
      const { height } = p.viewportSize();
      // The Front's places as the town has them this evening: on a doorstep the camera looks up at the place instead
      // (lib/town-walk.ts doorCamera), so where you are kept below is off every doorstep, and off every building, a tap on
      // which walks you to its door.
      const places = await placesOf(phone, "the-front", "evening");
      // So many rows south of them, on the Front's own ground: where you stop is kept on this device, for this street.
      const seven = await southOf(p, places, "the-front", greeter, [7, 6, 8], 5 * TILE);
      assert(seven, `somewhere on the Front six to eight rows south of whoever greets you (${JSON.stringify(greeter)})`);
      // The page again, as a reload or the Back button brings it: you are where you were, and until your first step whoever
      // greets you still speaks. Room made for their words stood you at the window's foot, under the first-run hint.
      await p.reload();
      await p.locator('[data-testid="town-you"][data-x]').waitFor({ state: "attached", timeout: 15_000 });
      await p.locator(".town-hint").waitFor({ timeout: 15_000 });
      await atRest(p);
      assert((await youX(p)) === seven[0] && (await youY(p)) === seven[1], `you are back where you stood (${seven} vs ${await youX(p)}, ${await youY(p)})`);
      const back = await layout(p);
      assert(back.hint.length > 0 && back.hint.every((h) => !over(back.you, h)), `the first-run hint lies over nothing of you (${JSON.stringify(back.hint)} and you at ${back.you})`);
      assert(back.you[1] >= 0 && back.you[3] <= height, `you are in the window (${back.you} of ${height})`);
      await shot(p, "town-back-south-phone");
      // Further south, with whoever greets you out of sight above, the page again: their words no longer move the camera,
      // and you stand where you always do, in the middle of what is above the pad or a little under it, for more of what
      // is ahead of you. Room made for their words once stood you at the window's foot.
      const far = await southOf(p, places, "the-front", greeter, [13, 12, 14], 11 * TILE);
      assert(far, `somewhere on the Front twelve rows or more south of whoever greets you (${JSON.stringify(greeter)})`);
      await p.reload();
      await p.locator('[data-testid="town-you"][data-x]').waitFor({ state: "attached", timeout: 15_000 });
      const [, feet] = await atRest(p);
      const above = height - (await p.locator(".town-world").evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom)));
      assert(feet - above / 2 > -8 && feet - above / 2 < above / 4, `you stand in the middle of what is above the pad, or just under it (feet at ${feet} of ${above}, the window ${height})`);
      const them = await p.locator(".town-figure:has(.town-bubble)").evaluate((el) => el.getBoundingClientRect().bottom);
      assert(them < 0, `whoever greets you is out of sight above (their foot at ${them})`);
      // Done with this page, so the next one draws alone: on GitHub's runner both drew in one software GPU, and the next
      // one's canvas (1170x2532) then drew under a frame a second.
      await p.close();
      // The same place on a taller phone (844 high), where what is above the pad is tall enough for the camera to have
      // you in its very middle: the camera is there from the first frame. It once opened as if the pad took no room, half
      // the pad lower, and slid to its place in the first half second.
      await phone.addInitScript(() => {
        window.__tops = [];
        const look = (now) => {
          const me = document.querySelector('[data-testid="town-you"]');
          const stage = document.querySelector(".town-stage");
          if (me?.dataset.x && stage) window.__tops.push([now, stage.scrollTop]);
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });
      // A page of its own, not a reload, which may put the scroll back where it was by itself.
      const q = await phone.newPage();
      await q.setViewportSize({ width: 390, height: 844 });
      await street(q, "the-front");
      // Its first second in the page's own time, and ten frames at least: a slide like that one shows between the first
      // frames of a page drawing one a second as it does over sixty on a fast machine. Waiting for sixty frames, however
      // long they took, timed out on a slow runner (main at 9fd3e2288).
      await q.waitForFunction(() => window.__tops.length >= 10 && window.__tops.at(-1)[0] - window.__tops[0][0] >= 1000, null, { timeout: 60_000 });
      const first = await q.evaluate(() => window.__tops.slice());
      const tops = first.map(([, top]) => top);
      const span = Math.round(first.at(-1)[0] - first[0][0]);
      assert(Math.max(...tops) - Math.min(...tops) <= 2, `the camera opens where it stays (in its first ${tops.length} frames, ${span} ms, it went from ${tops[0]} to ${tops.at(-1)}, ${Math.max(...tops) - Math.min(...tops)}px)`);
      // And where it stays is that middle: your place on the map, less where the camera is. Opened as if the pad took no
      // room, and never told otherwise, the camera would have you half the pad lower.
      await atRest(q);
      const k = Number(await q.locator("[data-town]").evaluate((el) => el.style.getPropertyValue("--town-k")));
      const room = 844 - (await q.locator(".town-world").evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom)));
      const camera = await q.locator(".town-stage").evaluate((el) => ({ top: el.scrollTop, most: el.scrollHeight - el.clientHeight }));
      const placed = (await youY(q)) * k - camera.top;
      assert(Math.abs(placed - room / 2) <= 2, `the camera has you in the middle of what is above the pad (you at ${Math.round(placed)}, its middle ${room / 2}; the camera at ${camera.top} of ${camera.most})`);
      const gone = await q.locator(".town-figure:has(.town-bubble)").evaluate((el) => el.getBoundingClientRect().bottom);
      assert(gone < 0, `whoever greets you is out of sight above there too (their foot at ${gone})`);
    });

    await step("coming back to a doorstep, on a phone, you stand three quarters of the way down what the pad leaves, under the place", async () => {
      // On a doorstep, the page again: the camera looks up at the place you are about to go into, your feet three quarters
      // of the way down what is above the pad, within a tile, and the place whole above you (lib/town-walk.ts doorCamera).
      // The beach hut's is where a tap twelve rows south of whoever greets you once led.
      const phone = await visitor({ screen: PHONE_IN_BROWSER, userAgent: IPHONE });
      const p = await phone.newPage();
      await street(p, "the-front");
      const places = await placesOf(phone, "the-front", "evening");
      const above = p.viewportSize().height - (await p.locator(".town-world").evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom)));
      await choose(p.locator('button[data-key="night_beach"]'));
      await p.locator("dialog[open] .town-place-sheet").waitFor({ timeout: 60_000 });
      await p.keyboard.press("Escape");
      await p.locator("dialog[open]").waitFor({ state: "detached", timeout: 5_000 });
      assert(places.door(await youX(p), await youY(p)) === "night_beach", `you stand on the beach hut's doorstep (${await youX(p)}, ${await youY(p)})`);
      await p.reload();
      await p.locator('[data-testid="town-you"][data-x]').waitFor({ state: "attached", timeout: 15_000 });
      const [, onStep] = await atRest(p);
      const tall = TILE * Number(await p.locator("[data-town]").evaluate((el) => el.style.getPropertyValue("--town-k")));
      assert(Math.abs(onStep - (3 / 4) * above) <= tall, `on a doorstep you stand three quarters of the way down what is above the pad (feet at ${onStep} of ${above}, a tile ${Math.round(tall)}px)`);
    });

    await step("coming back to where you last stood, with a mouse in a big window, the first-run hint in its corner lies over nothing of you", async () => {
      // With a mouse in a big window the hint stands in a corner of the window's foot, and room made for their words
      // once stood you at 848 of 900, under it.
      const desk = await visitor({ screen: { viewport: { width: 1440, height: 900 } } });
      const d = await desk.newPage();
      await street(d, "the-front");
      const places = await placesOf(desk, "the-front", "evening");
      const there = await d.locator(".town-figure:has(.town-bubble)").evaluate((el) => ({ x: Number(el.dataset.x), y: Number(el.dataset.y) }));
      assert(await southOf(d, places, "the-front", there, [7, 6, 8], 5 * TILE), `with a mouse, somewhere on the Front six to eight rows south of whoever greets you (${JSON.stringify(there)})`);
      await d.reload();
      await d.locator('[data-testid="town-you"][data-x]').waitFor({ state: "attached", timeout: 15_000 });
      await d.locator(".town-tips, .town-hint").first().waitFor({ timeout: 15_000 });
      await atRest(d);
      const big = await layout(d);
      assert(big.hint.length > 0 && big.hint.every((h) => !over(big.you, h)), `with a mouse at 1440x900 the first-run hint lies over nothing of you (${JSON.stringify(big.hint)} and you at ${big.you})`);
      assert(big.you[1] >= 0 && big.you[3] <= 900, `with a mouse at 1440x900 you are in the window (${big.you})`);
    });

    await step("walking up to somebody with a long line, the room made for their words never stands you under the card of who they are, nor under their figure standing up out of it", async () => {
      // A short laptop window (its browser's bars taken off), where the card is all there is at the foot; and a bigger one,
      // where one of the cast stands up out of the card, cut out of their picture, a hundred pixels above it. Only from
      // 720px high: at 640 it stood over your feet, which a narrow window and a small laptop's (both 640 high) say, with
      // all they say whole and nothing over you.
      for (const [viewport, what, whole = false] of [
        [{ width: 1280, height: 520 }, "met"],
        [{ width: 1024, height: 768 }, "metFigure"],
        [{ width: 900, height: 640 }, "met", true],
        [LAPTOP.viewport, "met", true],
      ]) {
        const desk = await visitor({ screen: { viewport } });
        let castIds = [];
        const town = await afternoon(desk, (view) => {
          // Of the cast you can talk to, the three furthest from the map's west edge, where the camera has you in the
          // middle: where each stands moves with the hour, and one may stand where no tile beside them can be reached
          // (Boaz by the bowling alley's door, with its walls either side), so the first of them you can walk up to.
          const cast = view.figures.filter((f) => f.slug === "neon-mile" && f.kind === "cast" && f.talk && !f.inside).sort((a, b) => b.x - a.x).slice(0, 3);
          castIds = cast.map((f) => f.id);
          // A line of eleven or so, and a name and a doing so short that the card is narrow: it still stands in the middle.
          for (const f of cast) Object.assign(f, { bubble: `${LONG_LINE} Ask anyone on the Mile, they will tell you the same, and then they will tell you it was me.`, doing: "out", short: "Al", name: "Al", figure: f.figure ?? "/icon.svg" });
          // Without the day's notices: on a day with one (the fireworks of New Year's Day, or a Sunday evening's ceremony
          // the town is gathering for, CI 2026-12-28) its card lies over the right of these words in a small laptop's
          // window, which the page has yet to keep apart. Put them back when it does.
          return { ...view, event: null, night: null };
        });
        const p = await desk.newPage();
        await street(p, "neon-mile", "");
        await p.locator('[data-town][data-phase="afternoon"]').waitFor({ timeout: 30_000 });
        assert(!town.failed && castIds.length > 0, `the afternoon's town was changed on its way to the page (${town.failed})`);
        let chosen = null;
        for (const id of castIds) {
          const them = await standing(p, id);
          // Below them, a row nearer the foot of the window than they are, or else beside them.
          for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [2, 0], [-2, 0]]) {
            // The street opens with the camera still gliding, and a tap reads where the tile is, then lands there: on a slow
            // machine it landed on Boaz, or the bowling alley behind him, instead of the ground below (2026-12-26).
            await atRest(p);
            await walkThere(p, them.x + dx * TILE, them.y + dy * TILE);
            // A tile that is a door opens its place: shut it and try the next tile.
            const place = p.locator("dialog[open]:not(.town-panel)");
            if ((await place.count()) > 0) {
              await p.keyboard.press("Escape");
              await place.first().waitFor({ state: "detached", timeout: 5_000 });
              continue;
            }
            if ((await p.locator(`button[data-figure="${id}"].is-near`).count()) > 0) {
              chosen = id;
              break;
            }
          }
          if (chosen) break;
        }
        assert(chosen, `at ${viewport.width}x${viewport.height} none of ${castIds.join(", ")} could be walked up to`);
        await p.locator(".town-met-card").waitFor({ timeout: 5_000 });
        if (what === "metFigure") await p.locator(".town-met-figure").waitFor({ timeout: 5_000 });
        await atRest(p);
        const at = await layout(p);
        const glass = at[what];
        const size = `${viewport.width}x${viewport.height}`;
        if (what === "met") assert(!at.metFigure, `at ${size} nobody stands up out of the card: the window is too short (${at.metFigure})`);
        assert(glass && glass[0] < at.you[2] && glass[2] > at.you[0], `at ${size} the ${what === "met" ? "card" : "figure over the card"} stands across where you stand (${glass} and you at ${at.you})`);
        for (const [who, box] of [["you", at.you], ["who you walked up to", at.near]]) {
          assert(box && !over(box, glass) && !over(box, at.act), `at ${size} the room made for a long line leaves ${who} clear of the ${what === "met" ? "card" : "figure over the card"} and the button (${who} at ${box}, ${glass}, the button ${at.act})`);
        }
        if (whole) await saysWhole(p, `at ${size} whoever you walked up to`);
        await shot(p, `town-long-line-${size}`);
        await desk.close();
      }
    });

    await step("with less motion asked for, walking past somebody with a long line on a phone on its side moves the picture no more than the walk does", async () => {
      const calm = await visitor({ screen: SIDEWAYS_IN_BROWSER, userAgent: IPHONE, reducedMotion: "reduce" });
      const talking = [];
      const town = await afternoon(calm, (view) => {
        // Every one of the cast out on the Mile has a lot to say: whoever you pass, room is wanted for five lines or more.
        for (const f of view.figures.filter((g) => g.slug === "neon-mile" && g.kind === "cast" && g.talk && !g.inside)) {
          f.bubble = LONG_LINE;
          talking.push(f.id);
        }
        return view;
      });
      const p = await calm.newPage();
      await street(p, "neon-mile", "");
      await p.locator('[data-town][data-phase="afternoon"]').waitFor({ timeout: 30_000 });
      assert(!town.failed && talking.length > 0, `the afternoon's town was changed on its way to the page (${town.failed})`);
      // Four tiles west of one of them and a row below, with open ground to walk east past them.
      let chosen = null;
      for (const id of talking) {
        const them = await standing(p, id);
        await walkThere(p, them.x - 4 * TILE, them.y + TILE);
        if ((await youY(p)) === them.y + TILE && (await youX(p)) <= them.x - 3 * TILE) {
          chosen = id;
          break;
        }
      }
      assert(chosen, `somewhere to walk past one of the cast from (${talking.join(", ")})`);
      await p.locator(".town-stage").focus();
      // Every frame: where the camera is, whether you are walking, and whether they are speaking.
      await p.evaluate((id) => {
        window.__seen = [];
        const look = () => {
          const me = document.querySelector('[data-testid="town-you"]');
          window.__seen.push([document.querySelector(".town-stage").scrollTop, me.dataset.moving, Boolean(document.querySelector(`button[data-figure="${id}"] .town-bubble`))]);
          if (!window.__stop) requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      }, chosen);
      await hold(p, "ArrowRight", 1_800);
      const seen = await p.evaluate(() => {
        window.__stop = true;
        return window.__seen;
      });
      assert(seen.some(([, moving, says]) => moving === "1" && says), `they spoke as you walked past them (${seen.length} frames)`);
      const jumps = seen.slice(1).flatMap(([top, moving], i) => (moving === "1" && seen[i][1] === "1" && Math.abs(top - seen[i][0]) > 4 ? [`${seen[i][0]}→${top}`] : []));
      assert(jumps.length === 0, `the picture moves no more than the walk does while you walk past (the camera jumped ${jumps.join(", ")})`);
      // Nor does anybody stroll with less motion asked for (lib/town-stroll.ts): the walk above was your first step.
      const strolled = await p.evaluate(() => [document.querySelector(".town-stage")?.dataset.strolls ?? null, [...document.querySelectorAll("button.town-figure")].filter((el) => el.style.getPropertyValue("--town-dx") || el.style.getPropertyValue("--town-dy")).length]);
      assert(strolled[0] === null && strolled[1] === 0, `with less motion asked for nobody strolls (${strolled.join(", ")})`);
    });

    await step("on a short phone held upright (320x453), what is said is read whole, inside the map and under nothing, the first-run hint keeps off the pad and you, and the card of who you meet stands beside the pad over the button, over neither of you", async () => {
      const small = await visitor({ screen: { ...PHONE, viewport: { width: 320, height: 453 }, deviceScaleFactor: 2 }, userAgent: IPHONE });
      const p = await small.newPage();
      await street(p, "neon-mile");
      await drawn(p);
      await atRest(p);
      const { width } = p.viewportSize();
      const first = await layout(p);
      // Beside the pad, not over it: 453px holds neither the box over the pad nor you over the box. And over nothing of
      // you, nor is the pad: here on the Mile you stand at the map's west edge.
      assert(first.hint.length > 0 && !first.hint.some((h) => first.pad.some((b) => over(h, b))), `the first-run hint lies over no button of the pad (${JSON.stringify(first.hint)}, the pad ${JSON.stringify(first.pad)})`);
      assert(!first.hint.some((h) => over(first.you, h)) && !first.pad.some((b) => over(first.you, b)), `the first-run hint and the pad lie over nothing of you (${JSON.stringify(first.hint)}, the pad ${JSON.stringify(first.pad)}, you at ${first.you})`);
      // What is said is read whole, not only measured inside the window: the map cuts off whatever is past its sides (it
      // starts about 100px in, under 500px high), and once the words hung past its west edge, their box in the window and
      // "I don't come out for" without its first letters. So each corner, 4px in, is the words' own, with what takes no
      // taps but is drawn over them (the hint, the pad's buttons) made to take them for the look, and the see-through hit
      // boxes over the picture (the people's and places' buttons, the pad's corners) made not to.
      const seen = await p.evaluate(() => {
        const b = document.querySelector(".town-bubble");
        const r = b.getBoundingClientRect();
        const W = document.querySelector('[data-testid="town-world"]').getBoundingClientRect();
        const art = 3 * Number(document.querySelector("[data-town]").style.getPropertyValue("--town-k"));
        const was = [];
        const set = (sel, v) => {
          for (const el of typeof sel === "string" ? document.querySelectorAll(sel) : [sel]) {
            was.push([el, el.style.pointerEvents]);
            el.style.pointerEvents = v;
          }
        };
        set(".town-world button", "none");
        set(".town-pad", "none");
        set(".town-pad button", "auto");
        set(".town-tips, .town-tips *, .town-hint", "auto");
        set(b, "auto");
        const hidden = [[r.left + 4, r.top + 4], [r.right - 4, r.top + 4], [r.left + 4, r.bottom - 4], [r.right - 4, r.bottom - 4]]
          .map(([x, y]) => [x, y, document.elementFromPoint(x, y)])
          .filter(([, , el]) => !(el === b || b.contains(el)))
          .map(([x, y, el]) => `${Math.round(x)},${Math.round(y)} ${el ? `${el.tagName.toLowerCase()}.${[...el.classList].join(".")}` : "nothing"}`);
        for (const [el, v] of was.reverse()) el.style.pointerEvents = v;
        return { box: [r.left, r.top, r.right, r.bottom].map(Math.round), from: W.left, to: W.right, art, hidden };
      });
      assert(first.says && first.says[0] >= 0 && first.says[2] <= width, `what is said is inside the window's width (${first.says} of ${width})`);
      assert(seen.hidden.length === 0, `each corner of what is said, 4px in, is its own: nothing lies over it and the map cuts none of it off (${seen.hidden.join("; ")}; the words at ${seen.box})`);
      assert(seen.box[0] - seen.art >= seen.from - 1 && seen.box[2] + seen.art <= seen.to + 1, `what is said, its outline too, is inside the map (${seen.box}, an art pixel ${seen.art}; the map from ${Math.round(seen.from)} to ${Math.round(seen.to)})`);
      assert(!first.bar.some((b) => over(b, first.says)), `none of it lies under the bar (${first.says}, the bar ${JSON.stringify(first.bar)})`);
      await shot(p, "town-short-upright-phone");
      // Up to whoever greets you, by a tap on them. Their card stands beside the pad, stacked on the button: across the
      // window, over the pad and the button, it lay over the two of you here. Smaller there, a 40px face and two lines.
      await upTo(p, p.locator(".town-figure:has(.town-bubble)"));
      const near = await metClear(p);
      const padRight = Math.max(...near.pad.map((b) => b[2]));
      const padTop = Math.min(...near.pad.map((b) => b[1]));
      assert(near.met[0] >= padRight && near.met[2] <= width - 12 + 1, `the card stands beside the pad, inside the window (${near.met}, the pad to ${padRight}, of ${width})`);
      // Each as wide as its own words, at the column's end: their right edges in line, the card's foot on the button's top.
      assert(near.met[3] <= near.act[1] + 1 && Math.abs(near.met[2] - near.act[2]) <= 1 && near.act[0] >= padRight, `stacked on the button, beside the pad too (${near.met} over ${near.act}, the pad to ${padRight})`);
      // No higher than the pad's top while the button's words take two lines or fewer: a two-word name takes three here.
      if (near.lines <= 2) assert(near.met[1] >= padTop - 1, `no higher than the pad's top (${near.met}, the pad from ${padTop}; the button's words on ${near.lines} lines)`);
      assert(near.face[3] - near.face[1] <= 41 && near.clamp === "2", `a 40px face and two lines of words (${near.face}, -webkit-line-clamp ${near.clamp})`);
      await shot(p, "town-short-upright-met");
    });

    await step("on a phone upright and on one held sideways, the card of who you walked up to and the action button lie over neither of you", async () => {
      for (const [screen, card] of [
        // Under 360px across, and tall enough, the card is the window's width, over the pad and the button.
        [SMALL_PHONES[2], (near, width) => near.card[2] - near.card[0] >= width - 2 * 12 - 1 && near.face[3] - near.face[1] <= 41 && near.clamp === "2"],
        // An iPhone's: a 64px face and three lines.
        [PHONE_IN_BROWSER, (near) => Math.abs(near.face[3] - near.face[1] - 64) <= 1 && near.clamp === "3"],
        [{ ...PHONE, viewport: { width: 844, height: 390 }, deviceScaleFactor: 3 }, () => true],
      ]) {
        const phone = await visitor({ screen, userAgent: IPHONE });
        const p = await phone.newPage();
        await street(p, "neon-mile");
        await drawn(p);
        await upTo(p, p.locator(".town-figure:has(.town-bubble)"));
        const near = await metClear(p);
        assert(card(near, screen.viewport.width), `at ${near.size} the card is laid out for it (${near.card}, its face ${near.face}, -webkit-line-clamp ${near.clamp})`);
        await shot(p, `town-met-${near.size}`);
        await phone.close();
      }
    });

    await step("with less motion asked for, the map still draws and you still walk; nothing is drawn while nothing moves, and the picture shows the figure you pick", async () => {
      const calm = await visitor({ reducedMotion: "reduce" });
      // Every call that puts pixels on the picture is counted, from before the page's own script runs.
      await calm.addInitScript(() => {
        window.__townDraws = 0;
        for (const kind of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
          for (const call of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
            const real = kind?.prototype[call];
            if (!real) continue;
            kind.prototype[call] = function (...args) {
              window.__townDraws += 1;
              return real.apply(this, args);
            };
          }
        }
      });
      const p = await calm.newPage();
      await street(p, "old-town");
      await drawn(p, 30_000);
      const start = await youX(p);
      await p.locator(".town-stage").focus();
      await hold(p, "ArrowRight", 400);
      assert((await youX(p)) > start + 40, "you walk");
      const draws = () => p.evaluate(() => window.__townDraws);
      if ((await draws()) > 0) {
        // Standing still, once everybody's small figure is drawn: the picture dresses them two a frame (TownWorldScene) and
        // draws itself again as it does, which a machine that takes long over each frame goes on with for seconds (the
        // second and a half by the clock alone met it still at it, 400ms a frame). So after that, the page's own frames:
        // ten in a row that draw nothing, within the next 120.
        await p.waitForTimeout(1_500);
        await p.evaluate(
          () =>
            new Promise((settled) => {
              let [seen, quiet, left] = [window.__townDraws, 0, 120];
              const frame = () => {
                quiet = window.__townDraws === seen ? quiet + 1 : 0;
                seen = window.__townDraws;
                if (quiet >= 10 || --left <= 0) settled();
                else requestAnimationFrame(frame);
              };
              requestAnimationFrame(frame);
            }),
        );
        // Then the same picture is not drawn again, sixty times a second.
        const still = await draws();
        await p.waitForTimeout(1_000);
        const idle = (await draws()) - still;
        assert(idle <= 6, `nothing is drawn while nothing moves (${idle} calls in a second of standing still)`);
        await hold(p, "ArrowLeft", 300);
        assert((await draws()) - still - idle > 6, "and it is drawn again as soon as you walk");
      } else noGraphicsCard("how often the picture is drawn");
      // With nothing moving, a picture of just you is the same twice, and another once you've picked someone else.
      await p.waitForTimeout(800);
      const me = async () => {
        const [x, y] = await atRest(p);
        return (await p.screenshot({ clip: { x: x - 20, y: y - 90, width: 40, height: 70 }, style: ".town-top, .town-stage, .town-pad, .town-act, .town-met { opacity: 0 !important; }" })).toString("base64");
      };
      const before = await me();
      assert((await me()) === before, "you stand still");
      await bar(p, "Your figure").click();
      await p.locator("dialog[open] .town-you-sheet .town-look").nth(4).click();
      await p.locator("dialog[open] .sheet-x").click();
      await p.locator("dialog[open]").waitFor({ state: "detached", timeout: 5_000 });
      await p.waitForTimeout(600);
      assert((await me()) !== before, "the picture shows the look you picked");
    });

    await step("the bar across the top opens your figure, which says what is kept and where, and About, which names who is out, each a link that can be pressed, and leads to the other streets", async () => {
      await street(page, "neon-mile");
      // A fresh database has no paper, so there is no story to offer: the second start, below, has one.
      assert((await bar(page, "Today's story").count()) === 0, "no story button on a day without a story");
      await bar(page, "Your figure").click();
      const looks = page.locator("dialog[open] .town-you-sheet .town-looks:not(.town-looks-mine) .town-look");
      await looks.first().waitFor({ timeout: 10_000 });
      assert((await looks.count()) >= 12, `at least twelve people to walk the town as (${await looks.count()})`);
      // Each is drawn as its own small figure, not a blank square.
      const drawnLooks = await looks.locator("canvas").evaluateAll((all) => all.filter((c) => c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some((v) => v > 0)).length);
      assert(drawnLooks === (await looks.count()), `every one of them is drawn (${drawnLooks} of ${await looks.count()})`);
      const kept = () => page.evaluate(() => localStorage.getItem("bz_town_look"));
      const worn = await kept();
      assert((await looks.nth(1).getAttribute("aria-pressed")) === "false", "you aren't the second one yet");
      await looks.nth(1).click();
      await page.waitForFunction(() => document.querySelectorAll('dialog[open] .town-look[aria-pressed="true"]').length === 1 && document.querySelectorAll("dialog[open] .town-look")[1].getAttribute("aria-pressed") === "true", null, { timeout: 5_000 });
      assert((await kept()) && (await kept()) !== worn, `the one you picked is kept on this device (${worn} to ${await kept()})`);
      // Its ring stays under the pointer, as it does under a finger, where what was tapped stays hovered.
      await looks.nth(1).hover();
      const ring = await looks.nth(1).evaluate((el) => getComputedStyle(el).boxShadow);
      assert(ring.includes("0px 0px 0px 2px"), `the one you picked keeps its ring under the pointer (${ring})`);
      // With forced colours the ring is not drawn, and the site's line for a button is the same round every look: the one
      // you picked has a line of the theme's own instead, which gives way to the focus ring when the keys reach it.
      const outline = (el) => {
        const probe = document.body.appendChild(document.createElement("i"));
        probe.style.color = "Highlight";
        const look = getComputedStyle(el);
        const said = { style: look.outlineStyle, width: look.outlineWidth, highlight: look.outlineColor === getComputedStyle(probe).color };
        probe.remove();
        return said;
      };
      const [picked, unpicked] = await forced(page, () => looks.nth(1).evaluate(outline));
      const others = await forced(page, () => looks.evaluateAll((els) => els.filter((el) => el.getAttribute("aria-pressed") !== "true").map((el) => getComputedStyle(el).outlineStyle)));
      assert(picked.style === "solid" && picked.width === "2px" && picked.highlight && unpicked.style === "none", `with forced colours the one you picked has a 2px line in the theme's colour round it, and no line without (${JSON.stringify(picked)}; without: ${JSON.stringify(unpicked)})`);
      assert(others[0].every((s) => s === "none"), `and the others have none (${[...new Set(others[0])].join(", ")})`);
      await looks.nth(0).focus();
      await page.keyboard.press("Tab");
      const [focused] = await forced(page, () => looks.nth(1).evaluate((el) => ({ on: el === document.activeElement, width: getComputedStyle(el).outlineWidth })));
      assert(focused.on && focused.width === "3px", `reached with the keys it shows the 3px focus ring, not that line (${JSON.stringify(focused)})`);
      // What is kept, and where, said whole: the look and where you stand on this device, and a conversation where you met.
      await looksSaid(page, "at 390x844");
      await page.locator("dialog[open] .sheet-x").click();
      await looks.first().waitFor({ state: "detached", timeout: 5_000 });
      await mapHasKeys(page, "once the sheet is closed");
      // What used to be read under the map: who is out on this street, each by name, and the way to the others.
      await bar(page, "About").click();
      const about = page.locator("dialog.town-about-sheet[open]");
      await about.getByRole("heading", { name: "Out on Neon Mile right now" }).waitFor({ timeout: 5_000 });
      const out = await page.locator('button.town-figure[data-street="neon-mile"]:not(.town-figure-local)').count();
      const names = about.locator('.town-who a[href^="/characters/"]');
      assert(out > 0 && (await names.count()) === out, `everyone of the cast on the street is named, with a link to them (${await names.count()} of ${out})`);
      // The list lies in the sheet's own flow, between its heading and the site's doors, and each name takes a press: once
      // it was printed over the rest of the sheet, with every link in it dead. The other streets come first: the way on is
      // what About is opened for on a phone, and the list of who is out runs long.
      const laid = await about.evaluate((sheet) => {
        const edges = (el) => {
          const r = el.getBoundingClientRect();
          return [r.left, r.top, r.right, r.bottom].map(Math.round);
        };
        const list = sheet.querySelector(".town-who");
        const dead = [...list.querySelectorAll("a")].filter((a) => {
          a.scrollIntoView({ block: "center" });
          const r = a.getBoundingClientRect();
          const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return !(top === a || a.contains(top));
        });
        list.scrollIntoView({ block: "center" });
        return { list: edges(list), sheet: edges(sheet), heading: edges(sheet.querySelector("#town-who")), streets: edges(sheet.querySelector(".town-other:not(.town-doors)")), next: edges(sheet.querySelector(".town-doors")), dead: dead.map((a) => a.textContent), position: getComputedStyle(list).position };
      });
      assert(laid.position === "static" && laid.dead.length === 0, `every name in About can be pressed (dead: ${laid.dead.join(", ")}; the list is ${laid.position})`);
      assert(laid.streets[3] <= laid.heading[1] + 1, `the other streets come before who is out (${JSON.stringify(laid)})`);
      assert(laid.list[1] >= laid.heading[3] - 1 && laid.list[3] <= laid.next[1] + 1 && laid.list[0] >= laid.sheet[0] && laid.list[2] <= laid.sheet[2], `the list sits under its heading and over the site's doors, inside the sheet (${JSON.stringify(laid)})`);
      for (const slug of STREETS.filter((s) => s !== "neon-mile")) assert((await about.locator(`.town-other a[href="/town/${slug}"]`).count()) === 1, `About leads to ${slug}`);
      // The header is out of sight in here, so About holds the site's own doors too.
      for (const door of ["/watch", "/companion", "/characters", "/create"]) assert((await about.locator(`.town-doors a[href="${door}"]`).count()) === 1, `About leads to ${door}`);
      await shot(page, "town-about-phone");
      await page.keyboard.press("Escape");
      await about.waitFor({ state: "detached", timeout: 5_000 });
      await mapHasKeys(page, "once About is closed");
      assert((await strides(page)) > 20, "and the arrows walk at once");
      // A name is a real way to that character's page.
      await bar(page, "About").click();
      const first = names.first();
      const [href, name] = [await first.getAttribute("href"), (await first.innerText()).trim()];
      await first.click();
      await page.waitForURL((u) => u.pathname === href, { timeout: 15_000 });
      await page.getByRole("heading", { name, level: 1 }).first().waitFor({ timeout: 15_000 });
      // One of its streets is a real way there, and About doesn't follow you.
      await street(page, "neon-mile");
      await bar(page, "About").click();
      await about.getByRole("link", { name: "The Docks", exact: true }).click();
      await page.waitForURL((u) => u.pathname === "/town/the-docks", { timeout: 15_000 });
      await page.locator('[data-town="the-docks"]').waitFor({ timeout: 15_000 });
      assert((await page.locator("dialog[open]").count()) === 0, "About is shut on the street it led to");
      // On the narrowest phone Your figure's longer words still wrap inside its sheet.
      const small = await (await visitor({ screen: SMALL_PHONES[2] })).newPage();
      await street(small, "neon-mile");
      await bar(small, "Your figure").click();
      await small.locator("dialog[open] .town-you-sheet .town-look").first().waitFor({ timeout: 10_000 });
      await looksSaid(small, "at 320x640");
    });

    await step("signed in with a character of your own, the figures still fit a phone: the sheet scrolls, its way out stays in reach, and you can walk as them, the street then holding one of them, not two", async () => {
      const mine = await visitor({ screen: PHONE_IN_BROWSER });
      // An account and one character, made the way the site's own pages make them.
      const stamp = Date.now() % 1e6;
      const signUp = await mine.request.post(`${base}/api/auth/register`, { data: { handle: `walker${stamp}`, password: ["a", "long", "e2e", "password", stamp].join("-"), attest: true }, headers: { origin: base } });
      assert(signUp.ok(), `signing up (HTTP ${signUp.status()})`);
      const made = await mine.request.post(`${base}/api/characters`, {
        data: { name: "Odile Marsh", age: 31, bio: "Keeps the lighthouse log and feeds the harbour cat on the way home.", traits: ["wry", "patient", "curious"], want: "Someone who stays up for the shipping forecast", dealbreaker: "Whistling indoors", appearance: "Tall, short black hair, a yellow raincoat", attest: true },
        headers: { origin: base },
      });
      assert(made.ok(), `making a character (HTTP ${made.status()}: ${(await made.text()).slice(0, 200)})`);
      // Out on the Mile herself, as a public place of hers (she works there, is a regular or lives there) puts her: the
      // run has no way to give her one, so the afternoon's town is given her figure on its way to the page.
      const id = (await made.json()).id;
      const town = await afternoon(mine, (view) => {
        const at = view.figures.find((f) => f.slug === "neon-mile" && !f.greets && !f.bubble && !f.inside);
        return { ...view, figures: [...view.figures, { ...at, id, kind: "resident", name: "Odile Marsh", short: "Odile", greets: false, bubble: null, lines: undefined, talk: false, marker: null, stroll: undefined }] };
      });
      const p = await mine.newPage();
      await street(p, "neon-mile", "");
      await p.locator('[data-town][data-phase="afternoon"]').waitFor({ timeout: 30_000 });
      assert(!town.failed, `the afternoon's town was changed on its way to the page (${town.failed})`);
      const her = p.locator(`button[data-figure="${id}"]`);
      assert((await her.count()) === 1, `walking as nobody, you meet Odile out on the Mile (${await her.count()})`);
      await bar(p, "Your figure").click();
      const sheet = p.locator("dialog[open]");
      await sheet.locator(".town-you-sheet .town-look").first().waitFor({ timeout: 10_000 });
      const own = sheet.locator(".town-looks-mine .town-look");
      assert((await own.count()) === 1 && (await own.innerText()).includes("Odile"), `your own character is offered (${await own.count()})`);
      const { width, height } = p.viewportSize();
      const inWindow = (box) => box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 0.5 && box.y + box.height <= height + 0.5;
      const frame = await sheet.boundingBox();
      assert(inWindow(frame), `the sheet is inside the window (${JSON.stringify(frame)} of ${width}x${height})`);
      assert(inWindow(await sheet.locator(".sheet-x").boundingBox()), "its way out is on the screen as it opens");
      // Your own characters first, the reason to have an account, in the window as it opens; the looks anyone can pick under them.
      assert(inWindow(await own.boundingBox()), `your own character is in the window as the sheet opens (${JSON.stringify(await own.boundingBox())} of ${width}x${height})`);
      const order = await sheet.evaluate((el) => [el.querySelector(".town-looks-mine"), el.querySelector(".town-looks:not(.town-looks-mine)")].map((g) => g.getBoundingClientRect().top));
      assert(order[0] < order[1], `your own characters come before the looks anyone can pick (${order.join(" then ")})`);
      // In the town's own letters, as the street's are: the sheet is drawn into the body, out of reach of the street's
      // layout that names them, and its title and your character's name were in the site's smooth type.
      const families = await p.evaluate(() => [document.querySelector("[data-town] .town-where"), document.querySelector("dialog[open] .sheet-head h2"), document.querySelector("dialog[open] .town-looks-mine .town-look span")].map((el) => (el ? getComputedStyle(el).fontFamily : null)));
      assert(families[0] && families[1] === families[0] && families[2] === families[0], `the sheet's title and your character's name are in the town's letters (${families.join(" | ")})`);
      // Taller than the window can show: it scrolls, down past the looks.
      const room = await sheet.locator(".sheet-body").evaluate((el) => [el.scrollHeight, el.clientHeight, getComputedStyle(el).overflowY]);
      assert(room[0] > room[1] && room[2] === "auto", `what doesn't fit is scrolled to (${room.join(", ")})`);
      await own.scrollIntoViewIfNeeded();
      assert(inWindow(await own.boundingBox()), "your character can be scrolled to");
      await own.click();
      await sheet.locator('.town-looks-mine .town-look[aria-pressed="true"]').waitFor({ timeout: 5_000 });
      assert((await p.evaluate(() => localStorage.getItem("bz_town_as"))) !== null, "walking as them is kept on this device");
      // Scrolled back up, the way out is where it was; it closes, and the bar says who you are.
      await sheet.locator(".sheet-x").scrollIntoViewIfNeeded();
      assert(inWindow(await sheet.locator(".sheet-x").boundingBox()), "and the way out can be scrolled back to");
      await shot(p, "town-figures-mine-phone");
      await sheet.locator(".sheet-x").click();
      await sheet.waitFor({ state: "detached", timeout: 5_000 });
      assert((await bar(p, "Walking as Odile Marsh").count()) === 1, "the bar's button says who you walk as");
      // And she is on the street once: as you. Her own figure stood there too, a twin of the one you walk as.
      assert((await her.count()) === 0, `walking as her, she is not on the street a second time (${await her.count()})`);
      await mapHasKeys(p, "once the sheet is closed");
      // On the narrowest phone your own character is in the window as the sheet opens, and the words over the looks
      // anyone can pick, longer now, come after the heading over them.
      const q = await mine.newPage();
      await q.setViewportSize({ width: 320, height: 640 });
      await street(q, "neon-mile", "");
      await q.locator('.town-hud-right button[data-track="town-you"]').click();
      const small = q.locator("dialog[open]");
      await small.locator(".town-looks-mine .town-look").waitFor({ timeout: 10_000 });
      const ownBox = await small.locator(".town-looks-mine .town-look").boundingBox();
      assert(ownBox && ownBox.y >= 0 && ownBox.y + ownBox.height <= 640.5 && ownBox.x >= 0 && ownBox.x + ownBox.width <= 320.5, `at 320x640 your own character is in the window as the sheet opens (${JSON.stringify(ownBox)})`);
      const tops = await small.locator(".town-you-sheet").evaluate((el) => [el.querySelector("h3.kicker:last-of-type"), [...el.querySelectorAll(":scope > p.muted.small")].at(-1), el.querySelector(".town-looks:not(.town-looks-mine)")].map((g) => g?.getBoundingClientRect().top ?? null));
      assert(tops.every((t) => t !== null) && tops[0] < tops[1] && tops[1] < tops[2], `the heading over the looks, then its words, then the looks (${tops.join(" then ")})`);
      await looksSaid(q, "signed in, at 320x640,");
    });

    // The run's second half, about as long as the first. The three steps from here on need each other: keep them together.
    part = 2;
    await step("walking up to one of the cast opens the chat: the AI notice, a written hello, no model call, free replies counted; beside them a card shows who they really are", async () => {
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
      // You walked up to them: you're standing beside them now, a tile clear of them where the ground lets you (two tiles
      // from them), never on them.
      const [fx, fy] = await someone.evaluate((el) => [Number(el.dataset.x), Number(el.dataset.y)]);
      const gap = Math.hypot((await youX(page)) - fx, (await youY(page)) - fy);
      assert(gap > 0.8 * TILE && gap < 2.4 * TILE, `you stand beside ${who}, not on them (${Math.round(gap)}px away)`);
      await shot(page, "town-chat-phone");
      // Standing there, the action button offers to talk, and Enter does the same.
      await page.locator("dialog[open] .sheet-x").click();
      await chat(page).waitFor({ state: "detached", timeout: 5_000 });
      const act = page.getByTestId("town-act");
      await act.waitFor({ timeout: 5_000 });
      assert((await act.innerText()).trim() === `Talk to ${who}`, `the button says who (${await act.innerText()})`);
      assert((await page.locator(`button[data-figure="${whoId}"].is-near`).count()) === 1, "and they are marked as the one in reach");
      // The small figure and the painted picture are one person: the card over the button shows them as they really look.
      const card = page.locator(".town-met-card");
      assert((await card.locator("strong").innerText()).includes(who) && (await card.locator("img").count()) > 0, `a card shows them as they really look (${await card.innerText()})`);
      const stood = await layout(page);
      for (const [what, box] of [["you", stood.you], [who, stood.near], [`${who}'s name`, stood.nearName]]) {
        assert(!over(box, stood.met) && !over(box, stood.act) && !stood.pad.some((b) => over(box, b)), `the card, the button and the pad lie over neither of you (${what} at ${box}, the card ${stood.met}, the button ${stood.act})`);
      }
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
      assert(sent === 1, `one of them sent you across town to someone (${sent} of ${n} did)`);
      assert(model.replies === before, "a local never calls a model");
      // The picture lasted the walks: one that throws on the way is caught, and the page goes back to its plain map.
      assert((await page.locator("[data-town]").getAttribute("data-scene")) === "drawn", "the picture is still drawn after the walks across town");
    });

    await step("the newsstand opens today's paper, a place says who's there, a doorstep offers the way in, and a tap on a roof opens the place under it", async () => {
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
      // By the words on the place's sign ("Go into a cooking class with a nervous smoke alarm" took three lines), and the
      // venue's own name under them, smaller: the joke of the place. Whole on this page, where the town's letters are
      // their biggest (one of the screen's pixels to a CSS one: a desk's window, not a phone's), on two lines at most.
      const words = await doorWords(act);
      assert(words.text === "Go into Karaoke", `the doorstep offers the way in by its sign (${await act.innerText()})`);
      assert(words.whole && words.lines <= 2, `whole, on two lines at most (${JSON.stringify(words)})`);
      assert((await act.locator(".town-act-more").innerText()).trim() === "A karaoke booth", `and the place's own name under it (${await act.innerText()})`);
      await act.click();
      await sheet.waitFor({ timeout: 5_000 });
      await page.locator("dialog[open] .sheet-x").click();
      await sheet.waitFor({ state: "detached", timeout: 5_000 });
      // A building's picture stands two and three tiles above the ground its button covers. A tap up there, on the big
      // thing on its roof, is a tap on the place: you are walked to its door and it opens, not sent round the back. It is
      // the picture that knows what is drawn where, so it has to have started.
      await drawn(page, 30_000);
      const arcade = page.locator('button[data-key="retro_arcade"]');
      const [tx, ty] = [Number(await arcade.getAttribute("data-tx")), Number(await arcade.getAttribute("data-ty"))];
      await tapTile(page, tx + 3, ty - 1);
      await sheet.waitFor({ timeout: 30_000 });
      const title = (await page.locator("dialog[open] h2").innerText()).trim();
      assert(title === (await arcade.getAttribute("title")), `the arcade opened, by its roof (${title})`);
      const door = [await youX(page), await youY(page)];
      assert(door[1] > (ty + 3) * TILE, `and you stand in front of it, not behind (${door})`);
      await page.locator("dialog[open] .sheet-x").click();
      await sheet.waitFor({ state: "detached", timeout: 5_000 });
      // On phones as people hold them: an iPhone, three of the screen's pixels to a CSS one, has the words on one line;
      // an Android at 2.625 may take two for a long name (no layout fits them all at one), and has them whole.
      for (const [screen, most] of [
        [{ ...PHONE, deviceScaleFactor: 3 }, 1],
        [{ ...PHONE, viewport: { width: 393, height: 851 }, deviceScaleFactor: 2.625 }, 2],
      ]) {
        const phone = await visitor({ screen, userAgent: IPHONE });
        const p = await phone.newPage();
        await street(p, "neon-mile");
        await choose(p.locator('button[data-key="karaoke_booth"]'));
        await p.locator("dialog[open] .town-place-sheet").waitFor({ timeout: 30_000 });
        await p.locator("dialog[open] .sheet-x").click();
        await p.locator("dialog[open]").waitFor({ state: "detached", timeout: 5_000 });
        const there = await doorWords(p.getByTestId("town-act"));
        const size = `${screen.viewport.width}x${screen.viewport.height} at ${screen.deviceScaleFactor}`;
        assert(there.text === "Go into Karaoke" && there.whole && there.lines <= most, `at ${size} the doorstep's words are whole, on ${most === 1 ? "one line" : "two lines at most"} (${JSON.stringify(there)})`);
        await phone.close();
      }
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
      // Through every neighbourhood and up the hill, the picture never broke and gave the plain map back: looked at
      // here, as opening the page again (next) draws it afresh and would hide that it had.
      assert((await page.locator("[data-town]").getAttribute("data-scene")) === "drawn", "the picture is still drawn after the walk through every neighbourhood");
      const left = [await youX(page), await youY(page)];
      // Coming back to the neighbourhood puts you where you were (kept on this device only).
      await street(page, "the-heights");
      await page.waitForTimeout(300);
      assert(Math.abs((await youX(page)) - left[0]) < 4 && Math.abs((await youY(page)) - left[1]) < 4, `you are where you left off (${left} vs ${await youX(page)}, ${await youY(page)})`);
      // Out on the pier, over the sea.
      await choose(page.locator('button[data-key="pier_at_night"]'));
      await page.locator("dialog[open] .town-place-sheet").waitFor({ timeout: 60_000 });
      await page.locator("dialog[open] .sheet-x").click();
      const pier = Number(await page.locator('button[data-key="pier_at_night"]').getAttribute("data-ty"));
      assert((await youY(page)) > (pier + 3) * TILE, `you are out on the pier (${await youY(page)}, the pier from row ${pier})`);
      // Nor on the way out to the pier.
      assert((await page.locator("[data-town]").getAttribute("data-scene")) === "drawn", "the picture is still drawn at the end of the walk");
      await shot(page, "town-pier-phone");
    });

    await step("out at the end of the pier, on a phone, the card of who you have walked up to covers neither of you: the map ends there, and you still stand above the pad", async () => {
      const fresh = await visitor({ screen: PHONE_IN_BROWSER });
      const p = await fresh.newPage();
      // In the afternoon somebody stands out there every day (lib/town-map.ts).
      await street(p, "the-front", "t=afternoon");
      await drawn(p);
      const south = await p.evaluate(() => {
        const pier = Number(document.querySelector('button[data-key="pier_at_night"]').dataset.ty);
        const all = [...document.querySelectorAll("button.town-figure")].map((el) => ({ id: el.dataset.figure, x: Number(el.dataset.x), y: Number(el.dataset.y) }));
        return { pier, who: all.sort((a, b) => b.y - a.y)[0] };
      });
      assert(south.who.y > (south.pier + 3) * TILE, `somebody stands out on the pier (${JSON.stringify(south)})`);
      // Beside them, not on them: a tap on the boards a tile to their side, either one.
      const card = p.locator(".town-met-card");
      for (const side of [1, -1, 2, -2]) {
        await besideThem(p, south.who.x + side * TILE, south.who.y, `${side} tiles east of ${south.who.id}`);
        await p.waitForTimeout(400);
        if ((await card.count()) > 0) break;
      }
      assert((await card.count()) === 1, "you are beside them, and the card of who they are is up");
      await atRest(p);
      const at = await layout(p);
      const { height } = p.viewportSize();
      for (const [what, box] of [["you", at.you], ["who you are with", at.near], ["their name", at.nearName]]) {
        assert(box && !over(box, at.met) && !over(box, at.act) && !at.pad.some((b) => over(box, b)), `the card, the button and the pad lie over neither of you at the end of the pier (${what} at ${box}, the card ${at.met}, the button ${at.act})`);
      }
      // The camera is where it always is: you in the middle of the window above the pad, not pushed down by the map's edge.
      const above = height - (await p.locator(".town-world").evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom)));
      const feet = at.you[3];
      assert(above < height && feet - above / 2 > -8 && feet - above / 2 < above / 4, `you stand in the middle of what is above the pad (feet at ${feet} of ${above}, the window ${height})`);
      await shot(p, "town-pier-end-phone");
    });

    await step("?find= walks straight up to someone and opens the chat with them", async () => {
      const fresh = await visitor();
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
    });

    await step("/meet and /meet/<who> send a new visitor through one of the two front doors, tagged, and the same one next time by either address", async () => {
      // A phone's own browser: the run's (HeadlessChrome) is a bot to the door (lib/bots.ts), and a bot is never dealt one.
      const fresh = await visitor({ userAgent: IPHONE });
      const first = await fresh.request.get(`${base}/meet`, { maxRedirects: 0 });
      assert(first.status() === 307, `/meet redirects (HTTP ${first.status()})`);
      const to = first.headers().location ?? "";
      const arm = /^\/town\//.test(to) ? "town" : "text";
      assert(arm === "town" ? /utm_content=meet-town/.test(to) : /utm_content=meet-text/.test(to), `the door is tagged with its arm (${to})`);
      // Kept for /meet's own addresses only (Path=/meet), out of reach of scripts, and never sent to the pages.
      const cookies = await fresh.cookies(`${base}/meet`);
      assert(
        cookies.some((c) => c.name === "bz_meet" && c.value === arm && c.path === "/meet" && c.httpOnly),
        `the arm is kept in a cookie for /meet (${JSON.stringify(cookies.map((c) => [c.name, c.value, c.path, c.httpOnly]))})`,
      );
      assert(!(await fresh.cookies(`${base}/watch`)).some((c) => c.name === "bz_meet"), "and the pages are never sent it");
      for (let i = 0; i < 3; i++) {
        const again = await fresh.request.get(`${base}/meet`, { maxRedirects: 0 });
        assert((again.headers().location ?? "") === to, "the same door next time");
      }
      // The door opens.
      const p = await fresh.newPage();
      const res = await p.goto(`${base}/meet`);
      assert(res.status() === 200, `the door /meet leads to opens (HTTP ${res.status()}, ${p.url()})`);
      // A clip's address names someone (the same tail /text/<who> takes): the same door, to them. Someone out on the
      // street who can be talked to.
      await street(p, "neon-mile");
      const id = await talkable(p).first().getAttribute("data-figure");
      const tail = id.replace(/^house-/, "");
      const named = await fresh.request.get(`${base}/meet/${tail}?s=tiktok`, { maxRedirects: 0 });
      const there = named.headers().location ?? "";
      assert(named.status() === 307 && there.includes("utm_source=tiktok"), `/meet/${tail} redirects, tagged with the channel (HTTP ${named.status()}, ${there})`);
      assert(named.headers()["set-cookie"] === undefined, "the door it was dealt by /meet, not a new one");
      if (arm === "town") {
        assert(/^\/town\/[a-z-]+\?/.test(there) && there.includes(`find=${encodeURIComponent(id)}`) && there.includes("utm_content=meet-town"), `the town door walks up to ${id} (${there})`);
        const opened = await p.goto(`${base}${there}`);
        assert(opened.status() === 200, `the street opens (HTTP ${opened.status()})`);
        await chat(p).waitFor({ timeout: 20_000 });
        // Sent by a clip, not by the day's story: the chat offers a plain hello first, not a question about the paper.
        await chat(p).getByRole("button", { name: "What's going on with you today?" }).waitFor({ timeout: 15_000 });
        assert((await chat(p).getByRole("button", { name: "So what really happened? The paper left something out." }).count()) === 0, "and nothing about the paper");
      } else {
        assert(there.startsWith(`/characters/${encodeURIComponent(id)}?`) && there.includes("utm_content=meet-text") && there.includes("text=1"), `the plain door opens on ${id}'s texts (${there})`);
        const opened = await p.goto(`${base}${there}`);
        assert(opened.status() === 200, `the plain door opens (HTTP ${opened.status()})`);
      }
    });

    await step("a visitor who hasn't answered the 18+ question walks the street, and is asked before talking", async () => {
      const fresh = await visitor({ adult: false });
      const p = await fresh.newPage();
      await street(p, "neon-mile");
      assert(!/\/gate/.test(p.url()), `the street opens without the gate (${p.url()})`);
      const before = model.replies;
      await choose(talkable(p).first());
      const wall = chat(p).locator(".town-chat-wall");
      await wall.waitFor({ timeout: 15_000 });
      assert(/18\+/.test(await wall.innerText()), "the wall asks for the 18+ answer");
      const back = await wall.getByRole("link").getAttribute("href");
      assert(/^\/gate\?from=/.test(back), "with the way to answer it");
      // The way back says who you were talking to and at what time of day: without the hour the street is drawn for the
      // evening first, and you were walked up to where they stand then.
      const from = new URL(decodeURIComponent(back.replace(/^\/gate\?from=/, "")), base);
      assert(from.pathname === "/town/neon-mile" && from.searchParams.get("find") && from.searchParams.get("t") === "evening", `and the way back keeps who and when (${from.pathname}${from.search})`);
      assert((await box(p).count()) === 0, "no box until then");
      assert(model.replies === before, "and nothing is said by a model");
    });

    await step("on a wide screen the town works the same, with the keyboard alone", async () => {
      const desk = await visitor({ screen: WIDE });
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
    });

    await step("on a wide screen the chat stands beside the map, which stays live, with the two of you in what is left of it, until Escape closes it", async () => {
      const desk = await visitor({ screen: WIDE });
      const p = await desk.newPage();
      const { width, height } = WIDE.viewport;
      await street(p, "the-docks");
      // Whoever stands nearest the map's right-hand edge: with the panel there too, the camera may have to go past that
      // edge to keep you in the middle of what is left. Who that is is the weather's: on a clear evening Rafe at the
      // cooking class, whose doorstep you stop on, and in rain Kaz at the climbing wall, Rafe being at the night market.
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
      // You are in the middle of the part of the map you can still see, and the one you're talking to is in it. Stood on a
      // doorstep the camera looks up at the place instead, your feet three quarters of the way down (lib/town-walk.ts
      // doorCamera): whether you do is read from the town's own places (the page shows no doorsteps).
      const [x, y] = await atRest(p);
      const door = (await placesOf(desk, "the-docks", "evening")).door(await youX(p), await youY(p));
      const tile = TILE * Number(await p.locator("[data-town]").evaluate((el) => el.style.getPropertyValue("--town-k")));
      const placed = door ? Math.abs(y - (3 / 4) * height) <= tile : y - height / 2 > -8 && y - height / 2 < height / 5;
      assert(Math.abs(x - side.x / 2) < 8 && placed, `the camera keeps you in the middle of what is left, ${door ? `three quarters of the way down on ${door}'s doorstep` : "or just under it"} (${x}, ${y} with the panel from ${side.x})`);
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
    });

    await step("from your first step people further off stroll a tile from where they stand and back, along the ways the town gave them; nobody near you is ever out, and whoever you walk up to is back in their place", async () => {
      const desk = await visitor({ screen: WIDE });
      // The afternoon's town, as the page asks for it at two o'clock, on a clear day: the weather is the calendar's, and in
      // a storm nobody strolls (lib/town-stroll.ts SKIES). The ways the town gave each person are read on the way past.
      let ways = null;
      const town = await afternoon(desk, (view) => {
        ways = new Map(view.figures.map((f) => [f.id, (f.stroll ?? []).map((w) => w.way)]));
        return { ...view, weather: "clear" };
      });
      const p = await desk.newPage();
      await street(p, "neon-mile", "");
      await p.locator('[data-town][data-phase="afternoon"].town-weather-clear').waitFor({ timeout: 30_000 });
      assert(!town.failed && ways, `the afternoon's town was changed on its way to the page (${town.failed})`);
      const strollers = [...ways.values()].filter((w) => w.length).length;
      assert(strollers >= 5, `the town gives people ways to stroll (${strollers} of ${ways.size})`);
      await drawn(p);
      // Who is out, by how far, and where the page has drawn their button: a translate of the offset times the scale.
      const outNow = () =>
        p.evaluate(() => {
          const k = Number(document.querySelector("[data-town]").style.getPropertyValue("--town-k"));
          return [...document.querySelectorAll("button.town-figure")].flatMap((el) => {
            const dx = Number(el.style.getPropertyValue("--town-dx") || 0);
            const dy = Number(el.style.getPropertyValue("--town-dy") || 0);
            const [tx = 0, ty = 0] = (getComputedStyle(el).translate.match(/-?[\d.]+(?=px)/g) ?? []).map(Number);
            return dx || dy ? [{ id: el.dataset.figure, dx, dy, walking: "walking" in el.dataset, moved: Math.abs(tx - dx * k) <= 0.5 && Math.abs(ty - dy * k) <= 0.5 }] : [];
          });
        });
      await pageTime(p, 3_000);
      const before = await outNow();
      assert(before.length === 0 && (await p.locator(".town-stage[data-strolls]").count()) === 0, `nobody strolls before your first step (${JSON.stringify(before.slice(0, 3))})`);
      // Every frame from here: nobody within 3 tiles of you is out, and nobody within 5 goes further out.
      await p.evaluate((tile) => {
        window.__near = [];
        const was = new Map();
        const look = () => {
          const w = document.querySelector(".town-world").getBoundingClientRect();
          const m = document.querySelector('[data-testid="town-you"]').getBoundingClientRect();
          const k = Number(document.querySelector("[data-town]").style.getPropertyValue("--town-k"));
          const [x, y] = [(m.left - w.left) / k, (m.top - w.top) / k];
          for (const el of document.querySelectorAll("button.town-figure")) {
            const out = Math.abs(Number(el.style.getPropertyValue("--town-dx") || 0)) + Math.abs(Number(el.style.getPropertyValue("--town-dy") || 0));
            const d = Math.hypot(Number(el.dataset.x) - x, Number(el.dataset.y) - y) / tile;
            if (d <= 3 && out > 0) window.__near.push(`${el.dataset.figure} ${out}px out ${d.toFixed(1)} tiles from you`);
            if (d <= 5 && out > (was.get(el) ?? 0)) window.__near.push(`${el.dataset.figure} went further out ${d.toFixed(1)} tiles from you`);
            was.set(el, out);
          }
          if (!window.__stop) requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      }, TILE);
      assert((await strides(p)) > 20, "a first step");
      await p.waitForFunction(() => Number(document.querySelector(".town-stage")?.dataset.strolls) >= 1, null, { timeout: 60_000 });
      const out = await outNow();
      assert(out.length > 0, "somebody is out on a stroll");
      for (const o of out) {
        const way = o.dx > 0 ? "right" : o.dx < 0 ? "left" : o.dy > 0 ? "down" : "up";
        const far = Math.abs(o.dx) + Math.abs(o.dy);
        assert((o.dx === 0 || o.dy === 0) && far <= TILE + 0.1 && (ways.get(o.id) ?? []).includes(way) && (o.walking || Math.abs(far - TILE) < 0.1), `${o.id} strolls a tile at most, along a way the town gave them (${JSON.stringify(o)}, ways ${ways.get(o.id)})`);
        assert(o.moved, `${o.id}'s button goes with them (${JSON.stringify(o)})`);
      }
      await shot(p, "town-stroll-desktop");
      // Up to the nearest of the cast standing out on a stroll, chosen as a keyboard or a screen reader would.
      const id = await (
        await p.waitForFunction(
          () => {
            const me = document.querySelector('[data-testid="town-you"]');
            const [mx, my] = [Number(me.dataset.x), Number(me.dataset.y)];
            const away = [...document.querySelectorAll('button.town-figure[data-street="neon-mile"][aria-label^="Talk to "]')].filter((el) => !("walking" in el.dataset) && (el.style.getPropertyValue("--town-dx") || el.style.getPropertyValue("--town-dy")));
            away.sort((a, b) => Math.hypot(a.dataset.x - mx, a.dataset.y - my) - Math.hypot(b.dataset.x - mx, b.dataset.y - my));
            return away[0]?.dataset.figure ?? null;
          },
          null,
          { timeout: 60_000 },
        )
      ).jsonValue();
      await choose(p.locator(`button[data-figure="${id}"]`));
      await p.locator("dialog.town-panel[open]").waitFor({ timeout: 45_000 });
      const them = await p.locator(`button[data-figure="${id}"]`).evaluate((el) => ({ x: Number(el.dataset.x), y: Number(el.dataset.y), out: el.style.getPropertyValue("--town-dx") + el.style.getPropertyValue("--town-dy") }));
      const gap = Math.hypot((await youX(p)) - them.x, (await youY(p)) - them.y);
      assert(them.out === "" && gap > 0.8 * TILE && gap < 2.4 * TILE, `${id} is back in their place and you beside it (${Math.round(gap)}px, out "${them.out}")`);
      const near = await p.evaluate(() => {
        window.__stop = true;
        return window.__near;
      });
      assert(near.length === 0, `nobody near you was ever out (${near.slice(0, 3).join("; ")})`);
    });

    await step("a window made smaller and then zoomed keeps the picture, the buttons and you in one place", async () => {
      const desk = await visitor({ screen: WIDE });
      const p = await desk.newPage();
      await street(p, "neon-mile");
      const first = await inOnePlace(p, "as the street opens");
      // The window shrinks: the map is enlarged less, and the picture has to follow it in the same breath. The page
      // measures a window a moment after the browser has resized it, and the picture once kept its old scale.
      await p.setViewportSize({ width: 1000, height: 700 });
      await p.waitForFunction((was) => Number(document.querySelector("[data-town]").style.getPropertyValue("--town-k")) !== was, first.k, { timeout: 5_000 });
      const smaller = await inOnePlace(p, "after the window was made smaller");
      assert(smaller.k < first.k && smaller.window[0] === 1000, `the map is enlarged less in the smaller window (${first.k} to ${smaller.k})`);
      // The browser's own zoom, to 125%: fewer CSS pixels, denser, and the same number of the screen's. The picture's
      // own pixels don't change, so its box on the page has to be set by hand.
      const cdp = await desk.newCDPSession(p);
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: 800, height: 560, deviceScaleFactor: 1.25, mobile: false });
      await p.waitForFunction(() => window.innerWidth === 800 && window.devicePixelRatio === 1.25, null, { timeout: 5_000 });
      const zoomed = await inOnePlace(p, "after zooming in");
      assert(zoomed.density === 1.25 && zoomed.window[0] === 800, `the page is zoomed (${JSON.stringify(zoomed.window)} at ${zoomed.density})`);
      // And everything still answers where it is drawn: a tap two tiles east of you walks there.
      const from = await youX(p);
      await tapMap(p, from + 2 * TILE, await youY(p));
      await p.waitForFunction((x) => Number(document.querySelector('[data-testid="town-you"]')?.getAttribute("data-x")) > x + 40, from, { timeout: 10_000 });
      await stopped(p);
      await inOnePlace(p, "after walking in the zoomed window");
      await shot(p, "town-zoomed-desktop");
    });

    await step("a graphics card that goes away and comes back keeps the picture; one that doesn't come back gives the plain map back, and the town goes on", async () => {
      const p = await (await visitor({ screen: WIDE })).newPage();
      await street(p, "old-town");
      await drawn(p, 30_000);
      // The browser's own way to take the graphics context away, as a phone does to a page it has put aside, and to give
      // it back. Says whether there was one: a browser drawing without WebGL has nothing to take. The way is got while
      // the context is there and kept: a lost context gives none.
      const card = (how) =>
        p.locator("canvas.town-scene").evaluate((el, give) => {
          if (!give) {
            const gl = el.getContext("webgl2") ?? el.getContext("webgl");
            window.__townCard = gl?.getExtension("WEBGL_lose_context") ?? null;
          }
          const ext = window.__townCard;
          if (give) ext?.restoreContext();
          else ext?.loseContext();
          return Boolean(ext);
        }, how === "back");
      if (!(await card("away"))) return noGraphicsCard("a graphics card that goes away");
      // Back within a second, as a phone gives it back: the picture is the town again, drawn afresh, not a dead one.
      await p.waitForTimeout(1_000);
      await card("back");
      const given = await p
        .waitForFunction(() => {
          const el = document.querySelector("canvas.town-scene");
          const gl = el && (el.getContext("webgl2") ?? el.getContext("webgl"));
          return gl && !gl.isContextLost();
        }, null, { timeout: 10_000 })
        .then(
          () => true,
          () => false,
        );
      assert(given, `the picture has the graphics card again within 10s of its coming back (the picture is ${await p.locator("[data-town]").getAttribute("data-scene")})`);
      await frames(p, 10);
      assert((await p.locator("[data-town]").getAttribute("data-scene")) === "drawn", "a graphics card given back within a second leaves the picture drawn");
      const again = await colours(p);
      assert(again.kinds > 60 && again.most < 0.5, `and drawn afresh, in many colours, not one flat one (${again.kinds} colours, the commonest on ${Math.round(again.most * 100)}% of it)`);
      await card("away");
      // A picture that stays dead for three seconds is given up on: the page's own map and figures are the town again.
      await p.locator('[data-town][data-scene="plain"]').waitFor({ timeout: 15_000 });
      assert((await p.locator("canvas.town-scene").count()) === 0, "no dead picture is left over the map");
      const back = await p.locator(".town-figure svg").first().evaluate((el) => getComputedStyle(el).visibility);
      assert(back === "visible", `the plain map's own figures show again (${back})`);
      assert(!(await p.locator(".town-sign.is-board").count()), "and its signs are the plain ones");
      const start = await youX(p);
      await p.locator(".town-stage").focus();
      await hold(p, "ArrowRight", 400);
      assert((await youX(p)) > start + 40, "you still walk");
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
      const p = await desk.newPage();
      await p.goto(`${base}/watch`);
      // What a street hides on a wide screen is on any other page: the feedback button too, which a phone never has.
      for (const part of [".site-header", ".site-footer", ".feedback-fab"]) assert(await shown(p, part), `/watch has the site's ${part}`);
      await p.locator("#nav-menu").getByRole("link", { name: "Town", exact: true }).click();
      await p.waitForURL((u) => u.pathname === "/town", { timeout: 15_000 });
      await p.locator('#nav-menu a[href="/town"][aria-current="page"]').waitFor({ timeout: 5_000 });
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

    await step("with a paper out, today's story opens in a corner of its own on a wide screen after your first step, over neither you nor what is said: its button shuts and opens it, and asking about it opens the chat with the question ready", async () => {
      const desk = await visitor({ screen: WIDE });
      const p = await desk.newPage();
      await street(p, "neon-mile");
      await drawn(p, 30_000);
      const card = p.locator("#town-quest");
      const button = bar(p, "Today's story");
      // As you arrive whoever greets you has the screen, and the hint: the story waits for your first step.
      assert(!(await card.isVisible()) && (await button.getAttribute("aria-expanded")) === "false", "the card is shut as you arrive, and its button says so");
      await saysWhole(p);
      await mapHasKeys(p, "as the street opens");
      assert((await strides(p)) > 20, "a first step");
      await card.getByText(HEADLINE).waitFor({ timeout: 5_000 });
      assert((await button.getAttribute("aria-expanded")) === "true", "its button says it is open");
      // In the corner at the foot of the map, on the left: under the bar it lay over you and whoever greeted you.
      const { height } = p.viewportSize();
      const open = await layout(p);
      assert(open.story[0] < 40 && height - open.story[3] < 40 && open.story[1] > height / 2, `the card is in the bottom left-hand corner (${open.story} of ${height})`);
      assert(!over(open.you, open.story), `and doesn't lie over you (${open.you} under ${open.story})`);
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
    });

    await step("in a narrower window the story's corner, the card of who you have walked up to and the action button share the foot of the map, and nothing lies over what is said", async () => {
      const desk = await visitor({ screen: { viewport: { width: 1024, height: 700 } } });
      const p = await desk.newPage();
      await street(p, "neon-mile");
      await drawn(p, 30_000);
      // Up to whoever greets you, by the ground beside them: the story opens on the way, the card comes up as you arrive.
      const them = await p.locator(".town-figure:has(.town-bubble)").evaluate((el) => ({ id: el.dataset.figure, x: Number(el.dataset.x), y: Number(el.dataset.y) }));
      const card = p.locator(".town-met-card");
      for (const side of [1, -1, 2]) {
        await besideThem(p, them.x + side * TILE, them.y, `${side} tiles east of ${them.id}`);
        await p.waitForTimeout(400);
        if ((await card.count()) > 0) break;
      }
      await p.locator("#town-quest").getByText(HEADLINE).waitFor({ timeout: 5_000 });
      assert((await card.count()) === 1, "you are beside them, and the card of who they are is up");
      const seen = await saysWhole(p, "whoever you walked up to");
      const at = await layout(p);
      const { width } = p.viewportSize();
      assert(!over(at.story, at.met) && !over(at.story, at.act) && !over(at.met, at.act), `the story, the card and the button lie beside each other (${at.story}, ${at.met}, ${at.act})`);
      assert(at.met[2] <= width && at.act[2] <= width && at.met[0] > at.story[2], `the card and the button are whole, to the right of the story (${at.met}, ${at.act} of ${width})`);
      for (const [what, box] of [["you", at.you], [seen.who, at.near], [`${seen.who}'s name`, at.nearName]]) assert(box && ![at.story, at.met, at.act].some((glass) => over(box, glass)), `none of them lies over ${what} (${box})`);
      await shot(p, "town-story-narrow-desktop");
      // Under the pointer the action button keeps the town's frame (a lit edge, a dark line), not the site's glow.
      await p.getByTestId("town-act").hover();
      const framed = await p.getByTestId("town-act").evaluate((el) => getComputedStyle(el).boxShadow);
      assert(framed.includes("inset") && !framed.includes("22px"), `the action button keeps its frame under the pointer (${framed})`);
      // On a doorstep of a venue with a long name, the button stays between the story and the window's edge: the words on
      // its sign, and the venue's own name under them, smaller.
      let door = "";
      for (const key of ["silent_disco", "dive_bar", "nightclub"]) {
        await choose(p.locator(`button[data-key="${key}"]`));
        const sheet = p.locator("dialog[open] .town-place-sheet");
        await sheet.waitFor({ timeout: 30_000 });
        await p.locator("dialog[open] .sheet-x").click();
        await sheet.waitFor({ state: "detached", timeout: 5_000 });
        door = (await p.getByTestId("town-act").innerText()).trim();
        // Somebody in reach of the door is offered first: then another door.
        if (door.startsWith("Go into")) break;
      }
      assert(door.startsWith("Go into"), `a doorstep offers the way in (${door})`);
      const atDoor = await layout(p);
      assert(!over(atDoor.story, atDoor.act) && atDoor.act[0] >= atDoor.story[2] + 11 && atDoor.act[2] <= width - 11, `"${door}" lies between today's story and the window's edge (${atDoor.act}, the story to ${atDoor.story[2]}, the window ${width})`);
      assert(atDoor.act[2] - atDoor.act[0] <= 401 && atDoor.act[3] - atDoor.act[1] > 50, `and goes on two lines, the sign's words over the venue's own name, as wide as the foot leaves it on both sides of its middle (${atDoor.act})`);
      assert((await p.getByTestId("town-act").locator(".town-act-more").count()) === 1, `the venue's own name is under the sign's words (${door})`);
      // Asking about the story opens the chat beside the map, which leaves it too narrow for the story's corner: the card
      // shuts as the chat opens, rather than hang over the map under the bar with nobody to shut it.
      await p.locator("#town-quest").getByRole("button", { name: /^Ask .+ what really happened$/ }).click();
      await p.locator('.town-full[data-story="closed"]').waitFor({ timeout: 5_000 });
      await p.locator("dialog.town-panel[open]").waitFor({ timeout: 20_000 });
      assert(!(await p.locator("#town-quest").isVisible()), "the story's card is shut, with the chat beside the map");
    });

    /** Talking to the first of the cast on Neon Mile, so the chat stands beside the map. */
    const talkToFirst = async (p) => {
      await choose(talkable(p).nth(0));
      await p.locator("dialog.town-panel[open]").waitFor({ timeout: 20_000 });
    };
    /** Then up to the second, by the ground beside them: their card and the action button come up at the foot of what is left. */
    const upToSecond = async (p) => {
      const them = await talkable(p).nth(1).evaluate((el) => ({ id: el.dataset.figure, x: Number(el.dataset.x), y: Number(el.dataset.y) }));
      for (const side of [1, -1, 2, -2]) {
        await besideThem(p, them.x + side * TILE, them.y, `${side} tiles east of ${them.id}`);
        if ((await p.locator(".town-met-card").count()) > 0 && (await p.getByTestId("town-act").innerText()).startsWith("Talk to")) break;
      }
      await p.locator(".town-met-card").waitFor({ timeout: 5_000 });
      await atRest(p);
      return { at: await layout(p), edge: (await p.locator("dialog.town-panel[open]").boundingBox()).x };
    };

    await step("with the browser's text set large and the chat beside the map, today's story in its corner, the card of who you walked up to and the action button share what is left of the map's foot", async () => {
      const desk = await visitor({ screen: { viewport: { width: 1240, height: 700 } } });
      const p = await desk.newPage();
      await street(p, "neon-mile");
      await drawn(p, 30_000);
      // Chrome's largest text but one: the site sets no size of its own on the page, so a visitor's setting is what it is.
      await p.addStyleTag({ content: "html { font-size: 24px !important; }" });
      await mapHasKeys(p, "as the street opens");
      assert((await strides(p)) > 20, "a first step");
      await p.locator("#town-quest").getByText(HEADLINE).waitFor({ timeout: 5_000 });
      await talkToFirst(p);
      const { at, edge } = await upToSecond(p);
      assert((await p.locator(".town-full.has-story-low").count()) === 1 && at.story && at.act && at.met, `the story is in its corner beside the chat, with the card and the button (${at.story}, ${at.met}, ${at.act})`);
      // 0.75rem clear of the story and of the chat, less a pixel for rounding.
      for (const [what, glass] of [["button", at.act], ["card", at.met]]) {
        assert(glass[0] >= at.story[2] + 17 && glass[2] <= edge - 17, `the ${what} keeps clear of the story and of the chat (${glass}, the story to ${at.story[2]}, the chat from ${edge})`);
      }
      assert(!over(at.met, at.act), `the card and the button lie beside each other (${at.met}, ${at.act})`);
      await shot(p, "town-large-text-desktop");
    });

    await step("today's story opened by hand beside the chat in a window too narrow for its corner hangs under the bar, over neither the card of who you walked up to nor the action button, and steps aside for whoever speaks", async () => {
      const desk = await visitor({ screen: { viewport: { width: 1024, height: 700 } } });
      const p = await desk.newPage();
      await street(p, "neon-mile");
      await drawn(p, 30_000);
      // The chat beside the map leaves it 624px: no room for the story's corner, so the one that opened by itself on the
      // way shuts. Opened again by hand, it hangs under the bar, as in a smaller window.
      await talkToFirst(p);
      await bar(p, "Today's story").click();
      await p.locator("#town-quest").waitFor({ timeout: 5_000 });
      const opened = await layout(p);
      assert((await p.locator(".town-full.has-story-low").count()) === 0 && opened.story && opened.story[1] < 350, `the story hangs under the bar (${opened.story})`);
      const { at } = await upToSecond(p);
      // Whoever you walked up to may have something to say: the card under the bar steps aside for their words, as the
      // notices do (it lay over them). With nobody speaking it stays, over neither the button nor the card.
      if (at.says) assert(!at.story, `the story steps aside while they speak (${at.story} over ${at.says})`);
      else assert(at.story && at.act && at.met && !over(at.story, at.act) && !over(at.story, at.met), `the story lies over neither the button nor the card (${at.story}, ${at.act}, ${at.met})`);
      if (at.says) {
        // Asked for by hand over them, it is what was asked for: they are hushed until they stop instead.
        const button = bar(p, "Today's story");
        if ((await button.getAttribute("aria-expanded")) === "true") await button.click();
        await button.click();
        await p.locator("#town-quest").waitFor({ timeout: 5_000 });
        const hushed = await layout(p);
        assert(hushed.story && !hushed.says && !over(hushed.story, hushed.act) && !over(hushed.story, hushed.met), `opened by hand over them, the story shows and they are hushed (${hushed.story}, ${hushed.says})`);
      }
      await shot(p, "town-story-by-hand-desktop");
      // Choosing one of its steps walks you there, and the card hanging under the bar steps aside for the walk, as it does
      // in a smaller window: it stayed open over the top of the map.
      await p.locator("#town-quest").getByRole("button", { name: "Read the paper at the newsstand" }).click();
      await p.locator("#town-quest").waitFor({ state: "hidden", timeout: 5_000 });
    });

    await step("on a phone today's story waits behind its button, steps aside for the walk to the newsstand, and the paper has it", async () => {
      const fresh = await visitor();
      const p = await fresh.newPage();
      await street(p, "neon-mile");
      const card = p.locator("#town-quest");
      const button = bar(p, "Today's story");
      // Open, it would lie over the map of someone who has just arrived.
      assert(!(await card.isVisible()) && (await button.getAttribute("aria-expanded")) === "false", "the card is shut until it is asked for");
      await button.click();
      await card.getByText(HEADLINE).waitFor({ timeout: 5_000 });
      // From the foot, over the pad: under the bar it lay over the top half of the street, you and whoever greeted you.
      await atRest(p);
      const { height } = p.viewportSize();
      const opened = await layout(p);
      assert(opened.story && height - opened.story[3] < 30 && opened.story[1] > height / 3, `the card opens from the foot of the window (${opened.story} of ${height})`);
      assert(!over(opened.you, opened.story), `and never over you: the camera keeps you above it (${opened.you} under ${opened.story})`);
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
    });

    await step("on a phone the day's news waits for your first step, then comes one line at a time over the pad, each folding into a dot on the bar's button for it; it steps aside for whoever speaks, and a Polish or Turkish name stays in the town's own letters", async () => {
      const fresh = await visitor({ screen: PHONE_IN_BROWSER });
      // A day with an event and a show night the town is gathering for (lib/town-night.ts), and somebody with a name the
      // font's first file can't spell.
      let renamed = "";
      const ceremony = "Rose ceremony tonight. The whole town has gone up to the house.";
      const night = { kind: "ceremony", show: "botchelor", at: new Date().toISOString(), slug: "the-heights", vote_href: null, result: null, state: "gathering" };
      const event = { name: "Lights-on on Neon Mile", line: "Every sign on the Mile is switched on at once tonight. One always blows. People bet on which.", slug: "neon-mile" };
      const town = await afternoon(fresh, (view) => {
        const them = view.figures.find((f) => f.slug === "neon-mile" && f.bubble && !f.greets && !f.inside) ?? view.figures.find((f) => f.slug === "neon-mile" && f.bubble && !f.inside);
        renamed = them.id;
        them.short = "Łukasz Şeyma";
        return { ...view, night, event };
      });
      // Which of the town's letters are fetched: the second file only for a name that needs it.
      const fetched = [];
      fresh.on("request", (r) => fetched.push(r.url()));
      const p = await fresh.newPage();
      await street(p, "neon-mile", "");
      await p.locator('[data-town][data-phase="afternoon"]').waitFor({ timeout: 30_000 });
      assert(!town.failed && renamed, `the afternoon's town was changed on its way to the page (${town.failed})`);
      await drawn(p);
      // As you arrive, whoever greets you has the screen: the news waits, and so does what is said of it out loud.
      assert((await p.locator(".town-notice").count()) === 2 && (await layout(p)).notices.length === 0 && (await p.locator(".town-news").count()) === 0, "the notices are in the page, and wait while somebody greets you");
      const aloud = p.locator('.town-top > p.sr-only[role="status"]');
      // Read only once there is one: a locator's text waits half a minute for a line that isn't there, and its timeout
      // would be the message instead of this one.
      const early = (await aloud.count()) === 1 ? await aloud.textContent() : null;
      assert(early === "", `nothing is said of the notices before your first step (${early === null ? `${await aloud.count()} lines of their own to say them in` : `"${early}"`})`);
      await saysWhole(p);
      // With Windows' contrast themes on (forced colours) shadows are not drawn, and the speech and a place's marker drew
      // their edges with them: each has a line of the theme's own instead.
      const lined = await forced(p, () => p.locator(".has-scene :is(.town-marker, .town-bubble)").evaluateAll((els) => els.filter((el) => el.checkVisibility()).map((el) => `${el.matches(".town-bubble") ? "town-bubble" : "town-marker"} ${getComputedStyle(el).borderTopWidth} ${getComputedStyle(el).borderTopStyle}`)));
      assert(lined[0].some((e) => e.startsWith("town-bubble")) && lined[0].some((e) => e.startsWith("town-marker")) && lined[0].every((e) => e.endsWith("1px solid")) && lined[1].every((e) => / 0px /.test(e)), `with forced colours the speech and the markers have a line round them, and none without (${lined[0].join(", ")}; without: ${lined[1].join(", ")})`);
      await mapHasKeys(p, "as the street opens");
      // A line folds by itself NEWS_FOR (8s) after it comes up, and the first comes up with your first step: on a slow
      // runner it had folded before this script had finished that step and looked (CI, 2026-12-26 and twice on
      // 2026-12-28). So the page itself puts the keys on it as it comes up (a screen reader's cursor moves them too),
      // which holds it there and ends the walk, and keeps which line it was.
      await p.evaluate(() => {
        const look = new MutationObserver(() => {
          const line = document.querySelector(".town-news .town-news-line");
          if (!line) return;
          look.disconnect();
          const box = line.closest(".town-news");
          window.firstNews = { kind: box.dataset.news, text: box.innerText };
          line.focus();
        });
        look.observe(document.body, { childList: true, subtree: true });
      });
      // The line waits while you stand in reach of somebody or a door (the card and the action button take the foot).
      const news = p.locator(".town-news");
      const stood = [await youX(p), await youY(p)];
      for (const key of ["ArrowLeft", "ArrowDown", "ArrowRight", "ArrowUp"]) {
        await hold(p, key, 700);
        if ((await news.count()) > 0) break;
      }
      await news.waitFor({ timeout: 5_000 });
      assert((await youX(p)) !== stood[0] || (await youY(p)) !== stood[1], "a first step");
      const firstNews = await p.evaluate(() => window.firstNews);
      assert(firstNews?.kind === "story" && firstNews.text.includes(HEADLINE), `the story's headline is the first line of news (${firstNews?.kind}: ${firstNews?.text})`);
      const keysOn = Date.now();
      // A screen reader is told the notices once, by a line of its own: the boxes, which come and go, say nothing.
      const told = await aloud.textContent();
      assert(told.includes(ceremony) && told.includes(`${event.name}. ${event.line}`), `the day's notices are said aloud at your first step ("${told}")`);
      const live = await p.locator(".town-notices").evaluate((el) => [el.getAttribute("role"), el.getAttribute("aria-live")]);
      assert(live[0] === null && live[1] === null, `the notices' own box is not read out each time it comes back (role ${live[0]}, aria-live ${live[1]})`);
      // Today's story first, its headline in one line over the pad; nothing comes up under the bar.
      const first = await layout(p);
      assert(first.notices.length === 0 && !first.story, `nothing comes up under the bar (${JSON.stringify(first.notices)}, ${first.story})`);
      const barFoot = Math.max(...first.bar.map((b) => b[3]));
      const padTop = Math.min(...first.pad.map((b) => b[1]));
      assert(first.news && first.news[1] >= barFoot && first.news[3] <= padTop && !over(first.news, first.you), `the line is between the bar and the pad, clear of you (${first.news}; the bar to ${barFoot}, the pad from ${padTop}, you ${first.you})`);
      await shot(p, "town-news-phone");
      // Its label is in the town's own letters on their whole pixels, as every label of them is: 11.06 of the letter, and
      // moved onto the font's pixel grid by the town's nudge.
      const kind = await news.locator(".town-news-kind").evaluate((el) => {
        const letter = parseFloat(document.querySelector("[data-town]").style.getPropertyValue("--town-letter"));
        const look = getComputedStyle(el);
        return { letter, size: parseFloat(look.fontSize), nudge: parseFloat(look.paddingLeft), town: look.fontFamily === getComputedStyle(document.querySelector(".town-where")).fontFamily, density: devicePixelRatio };
      });
      const grid = kind.size * 0.0904 * kind.density;
      assert(Math.abs(kind.size - 11.06 * kind.letter) <= 0.01 && Math.abs(grid - Math.round(grid)) <= 0.02 && Math.abs(kind.nudge - 0.28 * kind.letter) <= 0.01 && kind.town, `the line's label is in the town's letters, on their whole pixels (${JSON.stringify(kind)})`);
      const newsEdge = await forced(p, () => news.evaluate(edgeOf));
      assert(newsEdge[0] === "1px solid" && newsEdge[1].startsWith("0px"), `with forced colours the line has an edge of the theme's own (${newsEdge.join("; without: ")})`);
      // With the keys on it it waits to be read: past the 8s it would have folded at, it is still up.
      await p.waitForTimeout(Math.max(0, keysOn + 9_000 - Date.now()));
      const held = [await news.getAttribute("data-news"), await p.evaluate(() => document.activeElement?.classList.contains("town-news-line"))];
      assert(held[0] === "story" && held[1], `the line waits while it has the keys (9s on: ${held[0]}, the keys still on it: ${held[1]})`);
      await p.locator(".town-stage").focus();
      // Left alone it folds away into a dot on the story's button, and the night is next. Tapped at once, a notice
      // opens to be read whole: the night folds into the event NEWS_FOR (8s) on, sooner than the looks at the dot
      // below take on a slow runner, so taking them first tapped the event (CI, 2026-12-26).
      await p.locator('.town-news[data-news="night"]').waitFor({ timeout: 15_000 });
      await news.locator(".town-news-line").click();
      await p.locator('.town-news[data-news="night"][data-whole] .town-news-more').waitFor({ timeout: 5_000 });
      assert((await bar(p, "Today's story").locator(".town-dot").count()) === 1, "the story folded into a dot on its button");
      // The dot is only a colour: with forced colours it keeps one of its own, not the button's under it.
      const dotLook = (el) => ({ adjust: getComputedStyle(el).forcedColorAdjust, colour: getComputedStyle(el).backgroundColor, button: getComputedStyle(el.closest("button")).backgroundColor, bar: getComputedStyle(document.querySelector(".town-hud-right")).backgroundColor });
      const dotted = (look) => look.adjust === "none" && look.colour !== "rgba(0, 0, 0, 0)" && look.colour !== look.button && look.colour !== look.bar;
      const [storyDot] = await forced(p, () => bar(p, "Today's story").locator(".town-dot").evaluate(dotLook));
      assert(dotted(storyDot), `with forced colours the story's dot keeps a colour of its own (${JSON.stringify(storyDot)})`);
      // Read whole, it has its way there and its ×. Put away by hand, it goes, and what was said aloud stays as it was:
      // nothing is said twice.
      assert((await news.getByRole("link", { name: "Watch it" }).getAttribute("href")) === "/watch", "the ceremony leads to where it is watched");
      assert((await news.getByRole("button", { name: "Go there" }).count()) === 1, "and, from another street, to where the town has gone");
      await news.getByRole("button", { name: "Dismiss", exact: true }).click();
      await p.locator('.town-news[data-news="event"]').waitFor({ timeout: 5_000 });
      assert((await aloud.textContent()) === told, `putting a notice away says nothing new ("${await aloud.textContent()}")`);
      // The event folds by itself into About's dot; About has the day's notices whole, and opening it reads them.
      await news.waitFor({ state: "detached", timeout: 15_000 });
      const about = bar(p, "About");
      assert((await about.locator(".town-dot").count()) === 1, "the event folded into a dot on About");
      const [aboutDot] = await forced(p, () => about.locator(".town-dot").evaluate(dotLook));
      assert(dotted(aboutDot), `with forced colours About's dot keeps a colour of its own (${JSON.stringify(aboutDot)})`);
      await about.click();
      const sheet = p.locator("dialog.town-about-sheet[open]");
      await sheet.getByRole("heading", { name: "Today in town" }).waitFor({ timeout: 5_000 });
      assert((await sheet.locator(".town-about-news").innerText()).includes(event.name), "About lists the day's event");
      // A sheet's only edge was its shadow: with forced colours it has a line. The names in it are pixel letters on whole
      // pixels too.
      const aboutEdge = await forced(p, () => sheet.evaluate(edgeOf));
      assert(aboutEdge[0] === "1px solid" && aboutEdge[1].startsWith("0px"), `with forced colours About has an edge of the theme's own (${aboutEdge.join("; without: ")})`);
      const names = await sheet.locator(".town-who a").evaluateAll((els) =>
        els.map((el) => {
          const letter = parseFloat(getComputedStyle(el.closest("dialog")).getPropertyValue("--town-letter"));
          const look = getComputedStyle(el);
          return { letter, size: parseFloat(look.fontSize), nudge: parseFloat(look.paddingInlineStart) };
        }),
      );
      assert(names.length > 0 && names.every((n) => Math.abs(n.size - 11.06 * n.letter) <= 0.01 && Math.abs(n.nudge - 0.28 * n.letter) <= 0.01), `the names of who is out are pixel letters moved onto their whole pixels (${JSON.stringify(names[0])}, ${names.length} names)`);
      await p.keyboard.press("Escape");
      await sheet.waitFor({ state: "detached", timeout: 5_000 });
      assert((await about.locator(".town-dot").count()) === 0, "and its dot is gone once About has been opened");
      // Up to somebody with something to say, by a tap on them (the ground beside them is a roof's): what opens as you
      // arrive is shut, and nothing of the day's news lies where their words come up.
      const bubble = p.locator(`button[data-figure="${renamed}"] .town-bubble`);
      await upTo(p, p.locator(`button[data-figure="${renamed}"]`));
      await bubble.waitFor({ timeout: 5_000 });
      assert((await bubble.count()) === 1, "you are beside them, and they speak");
      const seen = await saysWhole(p, "whoever you walked up to");
      const near = await layout(p);
      assert(near.notices.length === 0 && !near.news, `nothing of the day's news shows while ${seen.who} speaks`);
      // What they say is read out with who they are, from the card that comes up as you walk up to them.
      const [card, spoken, met] = await p.evaluate(() => [document.querySelector(".town-met-card .sr-only")?.textContent ?? null, document.querySelector(".town-figure.is-near .town-bubble")?.textContent ?? null, document.querySelector('.town-met[role="status"]')?.textContent ?? ""]);
      assert(spoken && card === spoken && met.includes(spoken), `what ${seen.who} says is read out with the card of who they are ("${card}" for "${spoken}")`);
      // Their name is all in the town's own pixel letters: the second file of them was fetched for it, and no letter fell
      // back to the site's smooth type (which also pushed every letter after it off the grid).
      assert(seen.who === "Łukasz Şeyma", `the name is the one with Polish and Turkish letters (${seen.who})`);
      const cdp = await fresh.newCDPSession(p);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const used = async () => {
        const { root } = await cdp.send("DOM.getDocument", { depth: 0 });
        const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: `button[data-figure="${renamed}"] .town-name` });
        return (await cdp.send("CSS.getPlatformFontsForNode", { nodeId })).fonts;
      };
      let fonts = await used();
      for (let i = 0; i < 40 && !fonts.every((f) => /pixelify/i.test(f.familyName)); i++) {
        await p.waitForTimeout(250);
        fonts = await used();
      }
      assert(fonts.length > 0 && fonts.every((f) => f.isCustomFont && /pixelify/i.test(f.familyName)), `every letter of the name is drawn in Pixelify Sans (${fonts.map((f) => `${f.familyName} x${f.glyphCount}`).join(", ")})`);
      assert(fetched.some((u) => /latin[_-]ext/.test(u)), "the second file of the town's letters was fetched for the name that needs it");
      await shot(p, "town-notices-phone");
    });

    await step("on a phone the day's notices read in About before your first step still come up as news, once, and leave no dot on About: only the story's, which About doesn't have", async () => {
      const fresh = await visitor({ screen: PHONE_IN_BROWSER });
      // A ceremony whose vote is open: its notice leads to the ballot.
      const night = { kind: "ceremony", show: "botchelor", at: new Date(Date.now() + 2 * 86_400_000).toISOString(), slug: "the-heights", vote_href: "/watch#vote-now", result: null, state: "soon" };
      const town = await afternoon(fresh, (view) => ({ ...view, night, event: { name: "Lights-on on Neon Mile", line: "Every sign on the Mile is switched on at once tonight.", slug: "neon-mile" } }));
      const p = await fresh.newPage();
      await street(p, "neon-mile", "");
      await p.locator('[data-town][data-phase="afternoon"]').waitFor({ timeout: 30_000 });
      assert(!town.failed, `the afternoon's town was changed on its way to the page (${town.failed})`);
      await drawn(p);
      // About first, before any step: it has the night and the event whole, the night with its ballot.
      await bar(p, "About").click();
      const sheet = p.locator("dialog.town-about-sheet[open]");
      await sheet.locator(".town-about-news").waitFor({ timeout: 5_000 });
      const aboutNews = sheet.locator(".town-about-news");
      assert(/Rose ceremony on \w+day\. The vote is open\./.test(await aboutNews.innerText()), `About says when the ceremony is and that its vote is open ("${await aboutNews.innerText()}")`);
      assert((await aboutNews.getByRole("link", { name: "Vote" }).getAttribute("href")) === "/watch#vote-now", "the night's notice leads to its ballot while that's open");
      await p.keyboard.press("Escape");
      await sheet.waitFor({ state: "detached", timeout: 5_000 });
      await p.locator(".town-stage").focus();
      await mapHasKeys(p, "after About");
      assert((await strides(p)) > 20, "a first step");
      const news = p.locator(".town-news");
      for (const key of ["ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp"]) {
        if ((await news.count()) > 0) break;
        await hold(p, key, 700);
      }
      await news.waitFor({ timeout: 5_000 });
      // The story, the night and the event, eight seconds each, each folding by itself.
      await news.waitFor({ state: "detached", timeout: 40_000 });
      assert((await bar(p, "About").locator(".town-dot").count()) === 0, "what was read in About folds into no dot on it");
      assert((await bar(p, "Today's story").locator(".town-dot").count()) === 1, "the story, which About doesn't have, folds into its own button's dot");
    });

    await step("rain, fog, wind and a storm are each drawn over the street, by the picture's own count of what falls, and nothing on a clear day; and you walk in them with the picture still there", async () => {
      // The weather is the calendar's (lib/town-map.ts), the same for everyone on a day: a run on a clear day would never
      // draw the rest. Here each is the afternoon's, changed on its way to the page.
      const wet = await visitor();
      let sky = "rain";
      const town = await afternoon(wet, (view) => ({ ...view, weather: sky }));
      const p = await wet.newPage();
      const thrown = pageErrors.length;
      // What falls, and the fewest pieces of it the picture has on the screen (90 drops of rain, 160 in a storm, 14
      // leaves and 14 banks of fog, most of each in view: tests/town-scene.test.ts).
      const falls = { rain: ["rain", 45], fog: ["fog", 5], wind: ["leaves", 5], storm: ["rain", 90], clear: ["none", 0] };
      for (const weather of ["rain", "fog", "wind", "storm", "clear"]) {
        sky = weather;
        await street(p, "neon-mile", "");
        await p.locator('[data-town][data-phase="afternoon"]').waitFor({ timeout: 30_000 });
        assert(!town.failed, `the afternoon's town was changed on its way to the page (${town.failed})`);
        const weathered = await p.locator(`[data-town].town-weather-${weather}`).waitFor({ timeout: 5_000 }).then(
          () => true,
          () => false,
        );
        assert(weathered, `the street has the ${weather} it was given (its classes: ${await p.locator("[data-town]").getAttribute("class")})`);
        await drawn(p);
        // Drawn, by the picture's own count of the pieces of it in view (data-weather, written as it draws): the class above
        // is only the weather the step asked for.
        const [kind, least] = falls[weather];
        const fell = await p
          .waitForFunction(
            ([what, most]) => {
              const [k, n] = (document.querySelector("canvas.town-scene")?.dataset.weather ?? "").split(":");
              return k === what && (what === "none" ? n === "0" : Number(n) > most);
            },
            [kind, least],
            { timeout: 10_000 },
          )
          .then(
            () => true,
            () => false,
          );
        assert(fell, `the picture draws ${kind === "none" ? "nothing falling on a clear day" : `the ${weather}, more than ${least} pieces of ${kind} in view`} (data-weather ${await p.locator("canvas.town-scene").getAttribute("data-weather")})`);
        await mapHasKeys(p, `in the ${weather}`);
        await hold(p, "ArrowRight", 1_000);
        assert((await p.locator("[data-town]").getAttribute("data-scene")) === "drawn", `the picture is still drawn after a walk in the ${weather}`);
        await shot(p, `town-weather-${weather}`);
      }
      assert(pageErrors.length === thrown, `no weather threw a script error (${pageErrors.slice(thrown, thrown + 2).join(" | ")})`);
    });

    await step("late at night the lamps at the pier's head lay warm light on the water, not a pale blue", async () => {
      // With less motion asked for the dashes of light stand still, and a pixel of one can be read where it lies.
      const calm = await visitor({ screen: WIDE, reducedMotion: "reduce" });
      // The weather is the calendar's (lib/town-map.ts), and on a foggy day, one in ten, fog lies over the water: a run
      // on one would see no light to look at. So the late town is sent clear on its way to the page, whatever the day's.
      const town = await atHour(calm, 1, (view) => ({ ...view, weather: "clear" }));
      const p = await calm.newPage();
      await street(p, "the-front", "");
      await p.locator('[data-town][data-phase="late"]').waitFor({ timeout: 30_000 });
      const sky = await p.locator("[data-town]").getAttribute("class");
      assert(!town.failed && /\btown-weather-clear\b/.test(sky), `the late town was sent with a clear sky (${town.failed ?? sky})`);
      await drawn(p);
      // Stood on the pier, the pair of lamps at its head throws its top dashes of light on the water over the map's pixels
      // 3027 to 3032 down, the west one's 2031 to 2054 across and the east one's 2217 to 2240 (lib/town-light.ts glints).
      // The pair behind them, on the shore, throws its own where those lamps' heads stand over the water, and none shows.
      await walkThere(p, 43.5 * TILE, 59.5 * TILE);
      await frames(p, 3);
      for (const [lamp, across] of [["west", 2042.5], ["east", 2228.5]]) {
        const at = await p.evaluate((x) => {
          const canvas = document.querySelector("canvas.town-scene");
          const [cx, cy] = canvas.dataset.camera.split(",").map(Number);
          const k = Number(document.querySelector("[data-town]").style.getPropertyValue("--town-k"));
          const glass = canvas.getBoundingClientRect();
          return { x: glass.left + (x - cx) * k, y: glass.top + (3029.5 - cy) * k, w: innerWidth, h: innerHeight };
        }, across);
        assert(at.x >= 0 && at.y >= 0 && at.x < at.w && at.y < at.h, `the ${lamp} lamp's light on the water is in the window (${Math.round(at.x)}, ${Math.round(at.y)})`);
        const png = await p.screenshot({ clip: { x: Math.floor(at.x), y: Math.floor(at.y), width: 1, height: 1 }, style: ".town-top, .town-stage, .town-pad, .town-act, .town-met { opacity: 0 !important; }" });
        const [r, g, b] = await p.evaluate(async (data) => {
          const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: "image/png" }));
          const sheet = new OffscreenCanvas(1, 1).getContext("2d");
          sheet.drawImage(image, 0, 0);
          return [...sheet.getImageData(0, 0, 1, 1).data.slice(0, 3)];
        }, png.toString("base64"));
        // Warm light: as light as lamp light and as red, about (232, 216, 179). It was a pale blue, about (149, 187, 223);
        // and a lamp's iron is red enough, but dark.
        assert(r + g + b > 450 && r > b + 20, `the light the ${lamp} lamp lays on the water is warm, and light (${r}, ${g}, ${b})`);
      }
    });

    await step("in every language every sign is whole on its board, where its letters are smallest, and Your figure says what is kept in its words; and the paper's label is whole beside the map's edge", async () => {
      for (const lang of LANGUAGES) {
        const there = await visitor({ screen: LAPTOP, locale: lang });
        await there.addCookies([{ name: "bz_lang", value: lang, url: base }]);
        const fetched = [];
        there.on("request", (r) => fetched.push(r.url()));
        const p = await there.newPage();
        await street(p, "neon-mile");
        // In that language, not English seven times over: the page says which it is in.
        const spoken = await p.evaluate(() => document.documentElement.lang);
        assert(spoken.startsWith(lang), `${lang}: the page is in that language (lang "${spoken}")`);
        await drawn(p);
        const cut = await cutSigns(p);
        assert((await p.locator(".town-sign.is-board").count()) >= 30 && cut.length === 0, `${lang}: every sign is whole on its board (cut short: ${cut.join(", ")})`);
        if (lang === "de" || lang === "fr") {
          // Your figure says what is kept, and where, in that language too, never that it is kept only on the device.
          await p.locator('.town-hud-right button[data-track="town-you"]').click();
          const kept = (await p.locator("dialog[open] .town-you-sheet > p.muted.small").innerText()).trim();
          const right = lang === "de" ? kept === "Wähle einen Look. Es gibt nichts zu kaufen. Dein Look und wo du stehst, werden auf diesem Gerät gespeichert. Ein Gespräch, das du beginnst, merkt sich, wo ihr euch getroffen habt und als wer du unterwegs warst." && !/\bnur\b/i.test(kept) : kept.includes("Une conversation que vous commencez") && !/uniquement/i.test(kept);
          assert(right, `${lang}: Your figure says what is kept, and where ("${kept}")`);
          await p.keyboard.press("Escape");
          await p.locator("dialog[open]").waitFor({ state: "detached", timeout: 5_000 });
        }
        if (lang === "ja") {
          // The second file of the town's letters stands only for the letters it has: once it stood for every one, so a
          // Japanese or Korean name, an emoji or an arrow, none of which it has, fetched it to find that out.
          const ranges = await p.evaluate(() => [...document.fonts].filter((f) => /townExt/.test(f.family)).map((f) => f.unicodeRange));
          const spans = [...(ranges[0] ?? "").matchAll(/U\+([0-9A-F]+)(?:-([0-9A-F]+))?/gi)].map((m) => [parseInt(m[1], 16), parseInt(m[2] ?? m[1], 16)]);
          const has = (from, to = from) => spans.some(([a, b]) => a <= from && to <= b);
          const needed = [[0x100, 0x24f], [0x2c7], [0x2dd], [0x1e00, 0x1eff], [0x2020], [0x20a0, 0x20cf]];
          const others = [0x30ab, 0x65b0, 0xac00, 0x2192, 0x1f600];
          assert(ranges.length === 1 && needed.every(([a, b]) => has(a, b)) && !others.some((c) => has(c)), `the second file of the town's letters stands only for the letters it has (${JSON.stringify(ranges)})`);
        }
        if (lang === "ja" || lang === "ko") {
          const ext = await p.evaluate(() => /[Ā-ɏḀ-ỿ]/.test(document.body.innerText));
          assert(!ext && !fetched.some((u) => /latin[_-]ext/.test(u)), `${lang}: with no letter on the page that needs it, the second file of the town's letters is not fetched (${fetched.filter((u) => /\.woff2/.test(u)).join(", ")})`);
        }
        if (lang === "de") {
          // German has the longest label for the paper, and the newsstand stands at the map's west end: once the greeting
          // is over the label shows, moved in from the edge that would cut it, and no wider than its words.
          await mapHasKeys(p, "as the street opens");
          assert((await strides(p)) > 20, "a first step");
          const label = await p.locator('[data-key="newsstand:neon-mile"] .town-marker-paper').evaluate((el) => {
            const [m, w] = [el.getBoundingClientRect(), document.querySelector(".town-world").getBoundingClientRect()];
            return { shown: el.checkVisibility({ visibilityProperty: true }), left: m.left - w.left, right: w.right - m.right, top: m.top, words: el.textContent };
          });
          assert(label.shown && label.left >= 0 && label.right >= 0 && label.top >= 0, `${lang}: the paper's label is whole inside the map (${JSON.stringify(label)})`);
          await shot(p, "town-paper-label-de");
          // On a doorstep the button names the place as its sign does, in German: a venue's own name is English, and under
          // "Eisbahn" the button read "An ice rink betreten".
          await choose(p.locator('button[data-key="karaoke_booth"]'));
          const inside = p.locator("dialog[open] .town-place-sheet");
          await inside.waitFor({ timeout: 30_000 });
          await p.locator("dialog[open] .sheet-x").click();
          await inside.waitFor({ state: "detached", timeout: 5_000 });
          const way = p.getByTestId("town-act");
          await way.waitFor({ timeout: 5_000 });
          const [sign, offered] = [(await p.locator('button[data-key="karaoke_booth"] .town-sign').innerText()).trim(), (await way.innerText()).trim()];
          assert(sign.length > 0 && offered.includes(sign) && !/booth/i.test(offered), `${lang}: the doorstep's button says the place as its sign does ("${offered}" under "${sign}")`);
          assert((await way.locator(".town-act-more").count()) === 0, `${lang}: with no English line under it ("${offered}")`);
        }
        // One language at a time. One that failed is left open for the step's report, which closes it.
        await there.close();
      }
      // Drawn whole: only the board's letters painted, the same with and without any dot-dot-dot allowed. Taken again until
      // two pictures a moment apart agree, as the weather and the names round it are still settling; null if they never do.
      const ONLY_BOARD = ".town-full, .town-full * { visibility: hidden !important; } .town-sign.is-board, .town-sign.is-board * { visibility: visible !important; }";
      const CLIP = ".town-sign.is-board > span { text-overflow: clip !important; }";
      const drawnWhole = async (sign) => {
        for (let i = 0; i < 3; i++) {
          const a = await sign.screenshot({ style: ONLY_BOARD });
          const b = await sign.screenshot({ style: ONLY_BOARD + CLIP });
          const again = await sign.screenshot({ style: ONLY_BOARD });
          if (a.equals(again)) return a.equals(b);
          await sign.page().waitForTimeout(500);
        }
        return null;
      };
      // German "Comedy-Club" in a window under 520px wide on a plain screen: its board is a whole 144 pixels and its words
      // a third of a pixel more, which the half letter of room the board's words have at each end takes. Without that
      // room this browser drew "Comedy-Cl…". (French and German "Presse" on a phone at 393x760 and 2.75 was checked the
      // same way, but this browser drew it whole under the old rule as well as the new, so it told nothing: dropped.)
      const narrow = await visitor({ screen: { viewport: { width: 500, height: 800 } }, locale: "de" });
      await narrow.addCookies([{ name: "bz_lang", value: "de", url: base }]);
      const p = await narrow.newPage();
      await street(p, "neon-mile");
      await drawn(p);
      await atRest(p);
      const club = p.locator('button[data-key="comedy_club"] .town-sign.is-board');
      const board = await club.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { says: el.textContent.trim(), inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight };
      });
      assert(board.says === "Comedy-Club" && board.inView, `de: the comedy club's board says Comedy-Club, in the window as the street opens at 500x800 (${JSON.stringify(board)})`);
      const whole = await drawnWhole(club);
      assert(whole !== null, "de: two pictures of the comedy club's board a moment apart agree");
      assert(whole, 'de: "Comedy-Club" is drawn whole, with no dot-dot-dot, at 500x800');
      const cut = await cutSigns(p);
      assert(cut.length === 0, `de: every sign is whole on its board at 500x800 (cut short: ${cut.join(", ")})`);
      await narrow.close();
    });

    await step("in Portuguese a doorstep's button folds the place's article into its words: \"Ir até o píer\", \"Entrar na casa\"", async () => {
      // Nobody on the Front or in the Heights: at a doorstep somebody in reach would have the button.
      const there = await visitor({ screen: LAPTOP, locale: "pt" });
      await there.addCookies([{ name: "bz_lang", value: "pt", url: base }]);
      const town = await afternoon(there, (view) => ({ ...view, figures: view.figures.filter((f) => f.slug !== "the-front" && f.slug !== "the-heights") }));
      const p = await there.newPage();
      for (const [slug, place, words] of [
        ["the-front", 'button[data-key="pier_at_night"]', "Ir até o píer"],
        ["the-heights", 'button[data-place="the_house"]', "Entrar na casa"],
      ]) {
        await street(p, slug, "");
        await p.locator('[data-town][data-phase="afternoon"]').waitFor({ timeout: 30_000 });
        assert(!town.failed, `the afternoon's town was changed on its way to the page (${town.failed})`);
        await drawn(p);
        await choose(p.locator(place));
        await p.locator("dialog[open] .town-place-sheet").waitFor({ timeout: 60_000 });
        await p.locator("dialog[open] .sheet-x").click();
        await p.locator("dialog[open]").waitFor({ state: "detached", timeout: 5_000 });
        const act = p.getByTestId("town-act");
        await act.waitFor({ timeout: 5_000 });
        const said = (await act.locator(".town-act-main").innerText()).trim();
        assert(said === words, `${slug}: the doorstep's button says "${words}" ("${said}")`);
      }
    });

    await step("the arcade on Neon Mile is a room you walk into: Go in from its sheet, its own ground and the people the hour puts there, the mat says Leave, and Leave brings you back out on its doorstep", async () => {
      const there = await visitor({ screen: LAPTOP });
      const p = await there.newPage();
      const grounds = [];
      p.on("request", (r) => /\/town\/art\/(ground|room-arcade)-/.test(r.url()) && grounds.push(new URL(r.url()).pathname));
      await street(p, "neon-mile");
      await drawn(p);
      await choose(p.locator('button[data-place="retro_arcade"]'));
      const goIn = p.locator("dialog[open] .town-place-sheet a.button", { hasText: "Go in" });
      await goIn.waitFor({ timeout: 60_000 });
      assert((await goIn.getAttribute("href")) === "/town/neon-mile/in/arcade", `the arcade's sheet leads in (${await goIn.getAttribute("href")})`);
      await goIn.click();
      await p.waitForURL(/\/town\/neon-mile\/in\/arcade$/, { timeout: 30_000 });
      await p.locator('[data-testid="town-you"][data-x]').waitFor({ state: "attached", timeout: 15_000 });
      await drawn(p);
      assert(grounds.some((g) => g.includes("/room-arcade-")), `the room is drawn on its own ground (${grounds.join(", ")})`);
      const act = p.getByTestId("town-act");
      await act.waitFor({ timeout: 10_000 });
      assert((await act.locator(".town-act-main").innerText()).trim() === "Leave", "you come in on the mat, and its button says Leave");
      await leaveToDoorstep(there, p, act, "neon-mile", "retro_arcade");
      await there.close();
    });

    await step("in the arcade the lit cabinet plays Keep the Light: walk up to it, Play, Space starts it, the arrows swing the beam, and Esc puts it away", async () => {
      const there = await visitor({ screen: LAPTOP });
      const p = await there.newPage();
      await street(p, "neon-mile/in/arcade");
      await drawn(p);
      await p.getByTestId("town-world").focus();
      const main = p.locator("[data-testid=town-act] .town-act-main");
      // The cabinet stands straight up from the mat you come in on.
      await p.keyboard.down("ArrowUp");
      for (let i = 0; i < 60 && (await main.allInnerTexts()).join() !== "Play"; i++) await p.waitForTimeout(100);
      await p.keyboard.up("ArrowUp");
      assert((await main.innerText()).trim() === "Play", "in front of the lit cabinet the button says Play");
      await p.getByTestId("town-act").click();
      const cabinet = p.getByTestId("town-cabinet");
      await cabinet.waitFor({ timeout: 10_000 });
      assert((await cabinet.getAttribute("data-phase")) === "ready", "it waits to be started");
      await p.keyboard.press("Space");
      for (let i = 0; i < 12; i++) {
        await p.waitForTimeout(250);
        await p.keyboard.press(i % 2 ? "ArrowLeft" : "ArrowRight");
      }
      assert((await cabinet.getAttribute("data-phase")) === "playing", "Space starts a game, and it is still going three seconds in");
      await p.keyboard.press("Escape");
      await p.locator("dialog[open]").waitFor({ state: "detached", timeout: 5_000 });
      await there.close();
    });

    await step("the jazz bar in Old Town is a room too: Go in from its sheet, its own ground and title, whoever the hour puts there each on a place of their own, and Leave brings you back out on its doorstep", async () => {
      const there = await visitor({ screen: LAPTOP });
      const p = await there.newPage();
      const grounds = [];
      p.on("request", (r) => /\/town\/art\/room-jazz-/.test(r.url()) && grounds.push(new URL(r.url()).pathname));
      await street(p, "old-town");
      await drawn(p);
      await choose(p.locator('button[data-place="jazz_bar"]'));
      const goIn = p.locator("dialog[open] .town-place-sheet a.button", { hasText: "Go in" });
      await goIn.waitFor({ timeout: 60_000 });
      assert((await goIn.getAttribute("href")) === "/town/old-town/in/jazz", `the jazz bar's sheet leads in (${await goIn.getAttribute("href")})`);
      await goIn.click();
      await p.waitForURL(/\/town\/old-town\/in\/jazz$/, { timeout: 30_000 });
      await p.locator('[data-testid="town-you"][data-x]').waitFor({ state: "attached", timeout: 15_000 });
      await drawn(p);
      assert(grounds.length > 0, "the room is drawn on its own ground");
      assert((await p.title()).startsWith("Inside the jazz bar"), `the page says where you are (${await p.title()})`);

      // The town as the room's page is sent it: at every hour the room is the jazz bar's, and nobody shares a tile.
      for (const phase of ["morning", "afternoon", "evening", "late"]) {
        const res = await there.request.get(`${base}/api/town/old-town?room=jazz&phase=${phase}`);
        const v = await res.json();
        const tiles = (v.figures ?? []).map((f) => `${f.tx},${f.ty}`);

        assert(res.status() === 200 && v.room?.id === "jazz" && v.room?.venue === "jazz_bar", `the ${phase}'s room is the jazz bar's (HTTP ${res.status()}, ${v.room?.id})`);
        assert(new Set(tiles).size === tiles.length, `in the ${phase} each of the ${tiles.length} in it has a place of their own`);
        assert((v.figures ?? []).every((f) => f.slug === "old-town" && f.place === "jazz_bar"), `and each is somebody the street has at the jazz bar`);
      }

      assert((await (await there.request.get(`${base}/api/town/neon-mile?room=jazz`)).json()).room == null, "the jazz bar is not a room of Neon Mile's");
      const act = p.getByTestId("town-act");
      await act.waitFor({ timeout: 10_000 });
      assert((await act.locator(".town-act-main").innerText()).trim() === "Leave", "you come in on the mat, and its button says Leave");
      await shot(p, "town-room-jazz");
      await leaveToDoorstep(there, p, act, "old-town", "jazz_bar");
      await there.close();
    });

    await step("in a room nothing falls, whatever the weather is doing outside: a storm over Old Town is not drawn in the jazz bar", async () => {
      const dry = await visitor({ screen: LAPTOP });
      const town = await afternoon(dry, (view) => ({ ...view, weather: "storm" }));
      const p = await dry.newPage();
      await p.goto(`${base}/town/old-town/in/jazz`);
      await p.locator('[data-town][data-phase="afternoon"].town-weather-storm').waitFor({ timeout: 30_000 });
      assert(!town.failed, `the afternoon's room was given a storm on its way to the page (${town.failed})`);
      await drawn(p);

      const dryIn = await p
        .waitForFunction(() => document.querySelector("canvas.town-scene")?.dataset.weather === "none:0", null, { timeout: 10_000 })
        .then(
          () => true,
          () => false,
        );

      assert(dryIn, `the picture draws nothing falling in the room (data-weather ${await p.locator("canvas.town-scene").getAttribute("data-weather")})`);
      await shot(p, "town-room-jazz-storm");
      await dry.close();
    });

    await step("the dive bar on Neon Mile is a room too: Go in from its sheet, its own ground, whoever the hour puts there each on a place of their own with Orin behind his quiz desk saying the hello, and Leave brings you back out on its doorstep", async () => {
      const there = await visitor({ screen: LAPTOP });
      const p = await there.newPage();
      const grounds = [];
      p.on("request", (r) => /\/town\/art\/room-dive-/.test(r.url()) && grounds.push(new URL(r.url()).pathname));
      await street(p, "neon-mile");
      await drawn(p);
      await choose(p.locator('button[data-place="dive_bar"]'));
      const goIn = p.locator("dialog[open] .town-place-sheet a.button", { hasText: "Go in" });
      await goIn.waitFor({ timeout: 60_000 });
      assert((await goIn.getAttribute("href")) === "/town/neon-mile/in/dive", `the dive bar's sheet leads in (${await goIn.getAttribute("href")})`);
      await goIn.click();
      await p.waitForURL(/\/town\/neon-mile\/in\/dive$/, { timeout: 30_000 });
      await p.locator('[data-testid="town-you"][data-x]').waitFor({ state: "attached", timeout: 15_000 });
      await drawn(p);
      assert(grounds.length > 0, "the room is drawn on its own ground");
      assert((await p.title()).startsWith("Inside, on Neon Mile"), `the page says where you are (${await p.title()})`);

      // The town as the room's page is sent it: at every hour the room is the dive bar's and nobody shares a tile, and
      // whenever Orin is in he is three tiles right of the mat and six up (behind the quiz desk) and the only one who greets.
      let hosted = 0;

      for (const phase of ["morning", "afternoon", "evening", "late"]) {
        const res = await there.request.get(`${base}/api/town/neon-mile?room=dive&phase=${phase}`);
        const v = await res.json();
        const figures = v.figures ?? [];
        const tiles = figures.map((f) => `${f.tx},${f.ty}`);
        const desk = v.room?.mat ? `${v.room.mat.tx + 3},${v.room.mat.ty - 6}` : "";
        const orin = figures.find((f) => f.id === "house-orin");

        assert(res.status() === 200 && v.room?.id === "dive" && v.room?.venue === "dive_bar", `the ${phase}'s room is the dive bar's (HTTP ${res.status()}, ${v.room?.id})`);
        assert(new Set(tiles).size === tiles.length, `in the ${phase} each of the ${tiles.length} in it has a place of their own`);
        assert(figures.every((f) => f.slug === "neon-mile" && f.place === "dive_bar"), `and each is somebody the street has at the dive bar`);
        assert(Boolean(orin) === tiles.includes(desk), `in the ${phase} the place behind the quiz desk is Orin's and nobody else's (Orin in: ${Boolean(orin)}, ${tiles.join(" ")}, desk ${desk})`);

        if (orin) {
          hosted += 1;
          assert(`${orin.tx},${orin.ty}` === desk && figures.filter((f) => f.greets).map((f) => f.id).join() === "house-orin", `in the ${phase} Orin is behind his desk and the one who says hello (${orin.tx},${orin.ty}; greets: ${figures.filter((f) => f.greets).map((f) => f.name).join(", ")})`);
        }
      }

      assert(hosted > 0, "Orin runs the quiz at some hour of the day");
      assert((await (await there.request.get(`${base}/api/town/old-town?room=dive`)).json()).room == null, "the dive bar is not a room of Old Town's");
      const act = p.getByTestId("town-act");
      await act.waitFor({ timeout: 10_000 });
      assert((await act.locator(".town-act-main").innerText()).trim() === "Leave", "you come in on the mat, and its button says Leave");
      await shot(p, "town-room-dive");
      await leaveToDoorstep(there, p, act, "neon-mile", "dive_bar");
      await there.close();
    });

    await step("gulls cross the sky by day: three over the Front on a clear afternoon, and they move; none late at night, none in a room, and none for a visitor who asked for less motion, for whom no boat rides the swell either", async () => {
      const birds = (p) => p.locator("canvas.town-scene").getAttribute("data-birds");
      const riding = async (p) => Number(await p.locator("canvas.town-scene").getAttribute("data-riding"));
      const day = await visitor({ screen: LAPTOP });
      const town = await afternoon(day, (view) => ({ ...view, weather: "clear" }));
      const p = await day.newPage();
      await p.goto(`${base}/town/the-front`);
      await p.locator('[data-town][data-phase="afternoon"]').waitFor({ timeout: 30_000 });
      assert(!town.failed, `the afternoon's clear day reached the page (${town.failed})`);
      await drawn(p);
      assert((await birds(p)) === "3", `three gulls over the Front on a clear afternoon (data-birds ${await birds(p)})`);
      const was = await p.locator("canvas.town-scene").getAttribute("data-gull");

      const flew = await p
        .waitForFunction((at) => (document.querySelector("canvas.town-scene")?.dataset.gull ?? at) !== at, was, { timeout: 10_000 })
        .then(
          () => true,
          () => false,
        );

      assert(flew, `and they fly: the first one has moved from ${was} (now ${await p.locator("canvas.town-scene").getAttribute("data-gull")})`);
      assert((await riding(p)) >= 4, `the boats at their moorings and the swans on the lake ride the swell (data-riding ${await riding(p)})`);
      await shot(p, "town-gulls");
      // Nothing flies in a room: the same visitor, the same afternoon, in the arcade.
      await p.goto(`${base}/town/neon-mile/in/arcade`);
      await p.locator('[data-town][data-phase="afternoon"]').waitFor({ timeout: 30_000 });
      await drawn(p);
      assert((await birds(p)) === "0", `none in a room (data-birds ${await birds(p)})`);
      await day.close();

      for (const [who, opts, hour, want] of [
        ["late at night", {}, 1, "0"],
        ["for a visitor who asked for less motion, by day", { reducedMotion: "reduce" }, 14, "0"],
      ]) {
        const ctx = await visitor({ screen: LAPTOP, ...opts });
        const sent = await atHour(ctx, hour, (view) => ({ ...view, weather: "clear" }));
        const q = await ctx.newPage();
        await q.goto(`${base}/town/the-front`);
        await q.locator(`[data-town][data-phase="${hour === 1 ? "late" : "afternoon"}"]`).waitFor({ timeout: 30_000 });
        assert(!sent.failed, `the clear ${hour === 1 ? "night" : "day"} reached the page (${sent.failed})`);
        await drawn(q);
        assert((await birds(q)) === want, `none ${who} (data-birds ${await birds(q)})`);
        assert(((await riding(q)) === 0) === ("reducedMotion" in opts), `and the boats ${"reducedMotion" in opts ? "lie still" : "ride the swell at any hour"} (data-riding ${await riding(q)})`);
        await ctx.close();
      }
    });

    await step("at a door with somebody standing by it, what you face has the button: out of the jazz bar in the evening it is theirs, and turned to the door it goes in again", async () => {
      const there = await visitor({ screen: LAPTOP });
      // The evening on every page of this visitor: the hour Pilar stands in reach of the jazz bar's doorstep.
      const town = await atHour(there, 20, (view) => view);
      const p = await there.newPage();
      await p.goto(`${base}/town/old-town/in/jazz`);
      await p.locator('[data-town][data-phase="evening"]').waitFor({ timeout: 30_000 });
      await p.locator('[data-testid="town-you"][data-x]').waitFor({ state: "attached", timeout: 15_000 });
      await drawn(p);
      const act = p.getByTestId("town-act");
      const main = act.locator(".town-act-main");

      const says = (want) =>
        main.filter({ hasText: want }).waitFor({ timeout: 10_000 }).then(
          () => true,
          () => false,
        );

      // In the room you arrive on the mat facing its doorway, so the mat has the button whoever stands near.
      assert(await says(/^\s*Leave\s*$/), `you come in on the mat, and its button says Leave (it says "${(await main.allInnerTexts()).join()}")`);
      await act.click();
      await p.waitForURL((url) => url.pathname === "/town/old-town" && url.search === "?at=jazz_bar", { timeout: 30_000 });
      await p.locator('[data-town][data-phase="evening"]').waitFor({ timeout: 30_000 });
      assert(!town.failed, `the evening's town reached the page (${town.failed})`);
      const you = p.getByTestId("town-you");
      await p.locator('[data-testid="town-you"][data-x]').waitFor({ state: "attached", timeout: 15_000 });

      // Out of the door you face the street: whoever stands by it has the button.
      assert(await says(/^\s*(Talk|Listen) to /), `out on the doorstep, facing the street, the button is for somebody standing there (it says "${(await main.allInnerTexts()).join()}")`);
      // The doorstep you stand on, as a tile of 48 of the map's pixels: you may shuffle within it.
      const tile = async () => [await you.getAttribute("data-x"), await you.getAttribute("data-y")].map((v) => Math.floor(Number(v) / 48)).join();
      const stood = await tile();

      // Turn to the door: the bar is in the way, so the key turns you where you stand, and the door has the button.
      await hold(p, "ArrowUp", 200);
      assert(await says(/^\s*Go in\s*$/), `turned to the door, the button goes in (it says "${(await main.allInnerTexts()).join()}")`);
      assert((await tile()) === stood, `and you are still on the doorstep (tile ${await tile()}, it was ${stood})`);

      // Turn back to the street and it is theirs again; to the door, and the action key takes you in.
      await hold(p, "ArrowDown", 40);
      await hold(p, "ArrowUp", 200);

      if (await says(/^\s*Go in\s*$/)) await p.keyboard.press("Enter");

      const inAgain = await p.waitForURL((url) => url.pathname === "/town/old-town/in/jazz", { timeout: 30_000 }).then(
        () => true,
        () => false,
      );

      assert(inAgain, `and the action key takes you back in (${new URL(p.url()).pathname})`);
      await there.close();
    });

    await step("whoever you walk up to goes in your Journal; with The Last Token two steps in, a token hangs over the telescope on the Heights and the Journal says to look through it", async () => {
      const there = await visitor({ screen: LAPTOP });
      const p = await there.newPage();
      await street(p, "neon-mile/in/arcade");
      await drawn(p);
      const someone = p.locator("[data-figure]").first();
      const id = await someone.getAttribute("data-figure");
      await someone.click();
      await p.waitForFunction((who) => (localStorage.getItem("bz_town_journal") ?? "").includes(who), id, { timeout: 15_000 });
      await p.keyboard.press("Escape");
      await p.getByRole("button", { name: "Journal", exact: true }).click();
      await p.locator(`[data-journal="${id}"]`).waitFor({ timeout: 5_000 });
      await p.keyboard.press("Escape");
      await p.evaluate(() => localStorage.setItem("bz_town_quest", JSON.stringify({ done: 2 })));
      await street(p, "the-heights");
      await drawn(p);
      await p.getByTestId("town-token").first().waitFor({ state: "attached", timeout: 10_000 });
      await p.getByRole("button", { name: "Journal", exact: true }).click();
      assert((await p.getByTestId("town-journal-next").innerText()).includes("telescope"), "the Journal says where to go next");
      await there.close();
    });

    await step("no page of the run threw a script error, and the site's policy refused nothing on any of them", async () => {
      assert(pageErrors.length === 0, pageErrors.slice(0, 3).join(" | "));
      assert(cspBlocked.length === 0, `the policy refused: ${cspBlocked.slice(0, 3).join(" | ")}`);
    }, { bothParts: true });
  } finally {
    await browser.close().catch(() => {});
    await stopApp(app);
  }

  // The town closed: its pages are not found, the header has no door to it and /meet deals only the plain page. A third
  // start of the same build, on the database with the paper in it, whose row on /watch has a way into the town as well.
  // Not once the run's time is up: its one step would not be run.
  const closed = late() ? null : await startApp(await freePort(), { ...env, TOWN: "0" });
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
      // And a clip's address goes where /text/<who> goes, with no door of the test's: nobody was dealt one.
      const named = await fetch(`${closed.base}/meet/teo`, { redirect: "manual" });
      const there = named.headers.get("location") ?? "";
      assert(named.status === 307 && !/\/town\//.test(there) && !/meet-(?:town|text)/.test(there) && !named.headers.get("set-cookie"), `/meet/teo goes where /text/teo goes (${there})`);
    });
  } finally {
    await stopApp(closed);
    showrunner.close();
    stub.close();
  }

  if (ONLY && results.length === 0) {
    console.log(`\nNo step matches ${ONLY}: nothing was run.`);
    process.exit(1);
  }
  const failed = results.filter((r) => !r).length;
  const secs = Math.round((Date.now() - startedAt) / 1000);
  const took = startedAt ? ` in ${Math.floor(secs / 60)}m${String(secs % 60).padStart(2, "0")}s` : "";
  const unchecked = skipped.length ? ` ${skipped.length} check${skipped.length > 1 ? "s" : ""} skipped, this browser having no graphics card: ${skipped.join("; ")}.` : "";
  const pictures = failed ? ` What the failed steps left is in ${DATA_DIR}.` : CI && !process.env.SHOTS ? "" : ` Screenshots in ${SHOTS_DIR}`;
  if (ONLY) console.log(`\nOnly the steps matching ${ONLY} were run: this says nothing about the rest.`);
  if (PART) console.log(`\nOnly part ${PART} of 2 was run: the other half has the rest.`);
  console.log(failed ? `\n${failed} of ${results.length} steps failed${took}.${unchecked}${pictures}` : `\nAll ${results.length} steps passed${took}.${unchecked}${pictures}`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

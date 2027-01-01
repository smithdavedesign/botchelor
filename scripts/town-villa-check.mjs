#!/usr/bin/env node
/**
 * node scripts/town-villa-check.mjs: Bot Island's villa as a room you walk into (lib/town-rooms.ts, lib/town-room.ts),
 * in a real browser, against the production build:
 *
 *   with no show running the room is no page at all → with the show on, the town's data has the islanders in the room,
 *   each on a place of their own → on the Front, the villa's sheet has Go in → in, the room is drawn on its own ground
 *   with everybody in it, and you come in on the mat, which says Leave → walk up the room and somebody can be talked
 *   to → the show's own page leads into the room → Leave puts you back on the villa's doorstep → by day, late at night and on a phone it opens too, with no
 *   sideways scroll → nothing throws.
 *
 *   CHROMIUM_PATH=… node scripts/town-villa-check.mjs            # SKIP_BUILD=1 to reuse .next; SAMPLES=<folder> keeps pictures
 *   BASE=https://botchelor.com CHROMIUM_PATH=… node scripts/town-villa-check.mjs   # the live town, while the show runs: it only reads
 *
 * On a local build the script makes the season itself: eight of the harness's characters, cast as the show casts its
 * own (show_seasons, season_casts), and, on a day outside the show's run, the app's clock set inside it
 * (tests/setup-clock-ahead.ts). Against BASE nothing is built, started or written.
 */
import { mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { chromium } from "playwright-core";
import { appEnv, build, freePort, ROOT, seedDataset, startApp, startShowrunner, stopApp } from "./harness.mjs";

const DATA_DIR = join(ROOT, ".data", "town-villa");
const SAMPLES = process.env.SAMPLES ? resolve(process.env.SAMPLES) : null;
const BASE = process.env.BASE ? process.env.BASE.replace(/\/$/, "") : null;

/** The show's run (lib/bot-island-config.ts BOT_ISLAND): outside it a local app is told it is the third day. */
const RUN = { starts: Date.UTC(2027, 0, 3), ends: Date.UTC(2027, 0, 31), at: "2027-01-05T14:00:00Z" };
const ROOM = "/town/the-front/in/villa";
const WIDE = { viewport: { width: 1280, height: 800 } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 };

let failures = 0;

const assert = (ok, what) => {
  console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);

  if (!ok) failures += 1;
};

/** The season as the show opens and casts it (lib/show-run.ts), with the app stopped: one process at a time has this database. */
async function castVilla(dir) {
  const db = new PGlite(dir);

  await db.query(`insert into shows (id, title) values ('bot-island', 'Bot Island') on conflict (id) do nothing`);
  await db.query(
    `insert into show_seasons (id, show_id, number, starts_at, ends_at, format, format_source) values ('bot-island-s1', 'bot-island', 1, $1, $2, 'island', 'admin') on conflict (id) do nothing`,
    [new Date(RUN.starts).toISOString(), new Date(RUN.ends).toISOString()],
  );

  const { rows } = await db.query(
    `insert into season_casts (season_id, character_id, slot, source)
     select 'bot-island-s1', c.id, row_number() over (order by c.created_at, c.id) - 1, 'new'
       from (select id, created_at from characters where visibility = 'public' and not is_house order by created_at, id limit 8) c
     returning character_id`,
  );

  await db.close();

  return rows.length;
}

async function main() {
  if (!process.env.CHROMIUM_PATH) throw new Error("Set CHROMIUM_PATH to a local Chromium; this script never downloads one.");

  if (SAMPLES) mkdirSync(SAMPLES, { recursive: true });
  let app = { base: BASE };
  let showrunner = null;
  let expected = null;

  if (!BASE) {
    rmSync(DATA_DIR, { recursive: true, force: true });
    mkdirSync(DATA_DIR, { recursive: true });

    if (!process.env.SKIP_BUILD) build();
    showrunner = await startShowrunner();
    const env = appEnv(showrunner.address().port, join(DATA_DIR, "db"));

    console.log("\nWith no show running");
    app = await startApp(await freePort(), env);
    await seedDataset(app.base);
    assert((await fetch(`${app.base}${ROOM}`)).status === 404, "the villa's room is no page at all");
    await stopApp(app);
    expected = await castVilla(join(DATA_DIR, "db"));
    assert(expected === 8, `eight of the harness's characters are cast as islanders (${expected})`);
    const now = Date.now();
    const clock = now >= RUN.starts && now < RUN.ends ? {} : { CLOCK_AT: RUN.at, NODE_OPTIONS: `--import ${join(ROOT, "tests", "setup-clock-ahead.ts")}` };

    app = await startApp(await freePort(), { ...env, ...clock, BOT_ISLAND: "1", CSP_ENFORCE: "1" });
  }

  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--mute-audio"] });
  const thrown = [];

  const visitor = async (screen) => {
    const ctx = await browser.newContext(screen);
    const p = await ctx.newPage();

    p.on("pageerror", (e) => thrown.push(e.message));

    return p;
  };

  /** A page of the town, once its picture is drawn and you are standing in it. */
  const open = async (p, path) => {
    const res = await p.goto(`${app.base}${path}`);

    await p.locator('[data-testid="town-you"][data-x]').waitFor({ state: "attached", timeout: 30_000 });
    await p.locator('[data-town][data-scene="drawn"]').waitFor({ timeout: 60_000 });

    return res.status();
  };

  try {
    console.log("\nThe town's data");
    const data = await (await fetch(`${app.base}/api/town/the-front?room=villa&phase=afternoon`)).json();
    const people = data.figures ?? [];

    assert(data.room?.id === "villa" && data.room?.name === "The villa", `the room is the villa's (${data.room?.id}, ${data.room?.name})`);
    assert(expected === null ? people.length >= 1 && people.length <= 10 : people.length === expected, `the islanders who are in are in the room (${people.length})`);
    assert(new Set(people.map((f) => `${f.tx},${f.ty}`)).size === people.length, "each on a place of their own");
    assert(people.every((f) => f.inside === false), "and in the room with you, not behind a gate");

    console.log("\nFrom the Front");
    const p = await visitor(WIDE);
    const grounds = [];

    p.on("request", (r) => /\/town\/art\/room-villa-/.test(r.url()) && grounds.push(new URL(r.url()).pathname));
    assert((await open(p, "/town/the-front?t=afternoon")) === 200, "the Front opens");
    await p.locator('button[data-place="the_villa"]').evaluate((el) => el.click());
    const goIn = p.locator("dialog[open] .town-place-sheet a.button", { hasText: "Go in" });

    await goIn.waitFor({ timeout: 30_000 });
    assert((await goIn.getAttribute("href")) === ROOM, `the villa's sheet has Go in (${await goIn.getAttribute("href")})`);

    const show = p.locator('dialog[open] .town-place-sheet a[href="/shows/bot-island"]');

    assert((await show.count()) === 1 && (await show.innerText()).trim() === "Watch Bot Island", "and a link to the show's page, named for the show, not a second way in");

    if (SAMPLES) await p.screenshot({ path: join(SAMPLES, "villa-sheet-desktop.png") });
    await goIn.click();
    await p.waitForURL((u) => u.pathname === ROOM, { timeout: 30_000 });
    await p.locator('[data-testid="town-you"][data-x]').waitFor({ state: "attached", timeout: 30_000 });
    await p.locator('[data-town][data-scene="drawn"]').waitFor({ timeout: 60_000 });
    assert(grounds.length > 0, `the room is drawn on its own ground (${grounds[0] ?? "none asked for"})`);
    assert((await p.title()).startsWith("Inside the villa"), `its page is named for it (${await p.title()})`);
    const shown = await p.locator(".town-figure").count();

    assert(shown === people.length, `everybody in the data is standing in it (${shown} of ${people.length})`);
    assert((await p.locator(".town-figure.is-inside").count()) === 0, "nobody is drawn as behind a gate");
    const main = p.locator("[data-testid=town-act] .town-act-main");

    await main.waitFor({ timeout: 10_000 });
    assert((await main.innerText()).trim() === "Leave", "you come in on the mat, and its button says Leave");

    // Up the room from the mat, then along it: somebody is within reach before long.
    await p.getByTestId("town-world").focus();
    let met = "";

    for (const key of ["ArrowUp", "ArrowLeft", "ArrowRight", "ArrowUp"]) {
      await p.keyboard.down(key);

      for (let i = 0; i < 25 && !met; i++) {
        await p.waitForTimeout(100);
        const words = (await main.allInnerTexts()).join().trim();

        if (/^(Talk to|Listen to) /.test(words)) met = words;
      }

      await p.keyboard.up(key);

      if (met) break;
    }

    assert(met !== "", `walking up the room, somebody is within reach (${met || "nobody"})`);

    console.log("\nFrom the show's page");
    const s = await visitor(WIDE);
    const res = await s.goto(`${app.base}/shows/bot-island`);
    const walk = s.locator('a[data-track="show-villa-room"]');

    assert(res.status() === 200 && (await walk.count()) === 1 && (await walk.getAttribute("href")) === ROOM, `Bot Island's page, while it runs, has Walk into the villa (${(await walk.allInnerTexts()).join() || "no such link"})`);
    await walk.click();
    await s.waitForURL((u) => u.pathname === ROOM, { timeout: 30_000 });
    await s.locator('[data-town][data-scene="drawn"]').waitFor({ timeout: 60_000 });
    assert(true, "and it leads into the room");
    await s.context().close();

    console.log("\nBack out");
    const q = await visitor(WIDE);

    await open(q, ROOM);
    await q.getByTestId("town-act").click();
    await q.waitForURL((u) => u.pathname === "/town/the-front" && u.searchParams.get("at") === "the_villa", { timeout: 30_000 });
    assert(true, "Leave puts you back on the Front, at the villa");
    await q.context().close();

    console.log("\nBy day, late at night, and on a phone");
    const day = await visitor(WIDE);

    assert((await open(day, `${ROOM}?t=afternoon`)) === 200, "in the afternoon the room opens");
    await day.waitForTimeout(600);

    if (SAMPLES) await day.screenshot({ path: join(SAMPLES, "villa-desktop.png") });
    await day.context().close();
    const late = await visitor(WIDE);

    assert((await open(late, `${ROOM}?t=late`)) === 200, "late at night the room opens");
    await late.waitForTimeout(600);

    if (SAMPLES) await late.screenshot({ path: join(SAMPLES, "villa-late-desktop.png") });
    await late.context().close();
    const phone = await visitor(PHONE);

    assert((await open(phone, `${ROOM}?t=afternoon`)) === 200, "on a phone the room opens");
    await phone.waitForTimeout(600);
    const wide = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

    assert(wide <= 0, `with no sideways scroll (${wide}px over)`);
    assert((await phone.locator(".town-figure").count()) === people.length, "and the same people in it");

    if (SAMPLES) await phone.screenshot({ path: join(SAMPLES, "villa-phone.png") });
    await phone.context().close();
    await p.context().close();

    console.log("\nAll through");
    assert(thrown.length === 0, `nothing threw (${thrown.slice(0, 3).join(" | ") || "no errors"})`);
  } finally {
    await browser.close();

    if (!BASE) await stopApp(app);
    showrunner?.close();
  }

  console.log(failures ? `\n${failures} failed.` : "\nAll passed.");
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

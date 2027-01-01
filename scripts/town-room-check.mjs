#!/usr/bin/env node
/**
 * node scripts/town-room-check.mjs: the rooms you walk into (lib/town-rooms.ts), in a real browser, on a town that is
 * already running. It only reads: nothing is built, started or written.
 *
 *   for each room: on its street, the place's sheet has Go in → in, the room is drawn on its own ground, the page says
 *   you are inside, and you come in on the mat, which says Leave → Leave puts you back at its door, and turned to the
 *   door the button goes in again whoever stands by it → at each of the four times of day the town's data has whoever
 *   the street has at that place in the room, each on a tile of their own, and whoever keeps it (lib/town-rooms.ts
 *   `keeper`) on their own place and the one who says hello → nothing falls in it, on a desk and on a phone, whatever
 *   today's weather is → a storm given to the page falls on the street and not in the room → nothing throws.
 *
 *   BASE=https://botchelor.com CHROMIUM_PATH=… node scripts/town-room-check.mjs            # every room but the villa
 *   BASE=… ROOMS=dive,jazz SAMPLES=<folder> CHROMIUM_PATH=… node scripts/town-room-check.mjs   # these, keeping pictures
 *
 * The villa has a check of its own (scripts/town-villa-check.mjs): it is a room only while its show runs. The browser
 * suite (scripts/e2e-town.mjs) walks the same rooms on a local build with a handful of people in it; this is for the
 * live town, where every door has a crowd. Exits non-zero if a check fails.
 */
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { ROOM_IDS, buildRoom } from "../lib/town-rooms.ts";

const BASE = process.env.BASE ? process.env.BASE.replace(/\/$/, "") : null;
const SAMPLES = process.env.SAMPLES ? resolve(process.env.SAMPLES) : null;
const ROOMS = (process.env.ROOMS ? process.env.ROOMS.split(",") : ROOM_IDS.filter((id) => id !== "villa")).map((id) => id.trim());
const PHASES = ["morning", "afternoon", "evening", "late"];
const WIDE = { viewport: { width: 1280, height: 800 } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 };

if (!BASE) {
  console.error("Say which town: BASE=https://botchelor.com node scripts/town-room-check.mjs");
  process.exit(2);
}

const unknown = ROOMS.filter((id) => !ROOM_IDS.includes(id));

if (unknown.length) {
  console.error(`No such room: ${unknown.join(", ")} (there are: ${ROOM_IDS.join(", ")})`);
  process.exit(2);
}

let failures = 0;
let checks = 0;

const assert = (ok, what) => {
  console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
  checks += 1;

  if (!ok) failures += 1;
};

if (SAMPLES) mkdirSync(SAMPLES, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--mute-audio"] });
const thrown = [];

/** A visitor whose clock says `hour`; `change`, when given, rewrites what the town sends the page on its way there. */
async function visitor(screen, hour, change) {
  const ctx = await browser.newContext(screen);

  await ctx.addInitScript((h) => {
    Date.prototype.getHours = () => h;
  }, hour);

  if (change) {
    await ctx.route("**/api/town/*", async (route) => {
      const real = await route.fetch();

      await route.fulfill({ response: real, json: change(await real.json()) });
    });
  }

  return ctx;
}

async function open(ctx) {
  const p = await ctx.newPage();

  p.on("pageerror", (e) => thrown.push(`${p.url()}: ${e.message}`));

  return p;
}

/** The page's script has started (where you stand is written by it) and its picture is drawn. */
async function ready(p) {
  await p.locator('[data-testid="town-you"][data-x]').waitFor({ state: "attached", timeout: 30_000 });
  await p.locator('[data-town][data-scene="drawn"]').waitFor({ timeout: 60_000 });
}

/** What the picture says is falling: "rain:84", "none:0" (app/town/TownWorldScene.ts). */
const falling = (p) => p.locator("canvas.town-scene").getAttribute("data-weather");
const town = async (ctx, slug, query) => (await ctx.request.get(`${BASE}/api/town/${slug}?${query}`)).json();

async function check(id, first) {
  const room = buildRoom(id);
  const path = `/town/${room.slug}/in/${id}`;
  // Where the keeper stands, from the mat: the town's own tiles may be laid out from another corner than this checkout's.
  const fromMat = room.staff ? { dx: room.staff.tx - room.mat.tx, dy: room.staff.ty - room.mat.ty } : null;

  console.log(`\n${id} (${room.venue}, on ${room.slug})`);
  const there = await visitor(WIDE, 20);
  const p = await open(there);
  const grounds = [];

  p.on("request", (r) => r.url().includes(`/town/art/room-${id}-`) && grounds.push(new URL(r.url()).pathname));
  const res = await p.goto(`${BASE}/town/${room.slug}?t=evening`);

  assert(res.status() === 200, `/town/${room.slug} opens (HTTP ${res.status()})`);
  await ready(p);
  await p.locator(`button[data-place="${room.venue}"]`).evaluate((el) => el.click());
  const goIn = p.locator("dialog[open] .town-place-sheet a.button", { hasText: "Go in" });

  const offeredIn = await goIn.waitFor({ timeout: 30_000 }).then(
    () => true,
    () => false,
  );

  assert(offeredIn && (await goIn.getAttribute("href")) === path, `the place's sheet has Go in, to ${path}`);

  if (!offeredIn) {
    await there.close();

    return;
  }

  await goIn.click();
  await p.waitForURL((url) => url.pathname === path, { timeout: 30_000 });
  await ready(p);
  assert(grounds.length > 0, `the room is drawn on its own ground (${grounds[0] ?? "none asked for"})`);
  assert((await p.title()).startsWith("Inside"), `the page says you are inside ("${await p.title()}")`);
  const act = p.getByTestId("town-act");

  await act.waitFor({ timeout: 10_000 });
  assert((await act.locator(".town-act-main").innerText()).trim() === "Leave", "you come in on the mat, and its button says Leave");
  await act.click();
  await p.waitForURL((url) => url.pathname === `/town/${room.slug}` && url.search === `?at=${room.venue}`, { timeout: 30_000 });
  await p.locator('[data-testid="town-you"][data-x]').waitFor({ state: "attached", timeout: 15_000 });
  const back = p.getByTestId("town-act");

  await back.waitFor({ timeout: 10_000 });
  // At a door whoever is in reach has the button before the door does, and a place's people stand by its door: one
  // of the cast or a resident is talked to, a local is listened to.
  const offered = (await back.locator(".town-act-main").innerText()).trim();
  const atDoor = ((await town(there, room.slug, "phase=evening")).figures ?? []).filter((f) => f.place === room.venue).map((f) => f.short ?? f.name.split(" ")[0]);

  assert(
    offered === "Go in" || atDoor.some((name) => offered === `Talk to ${name}` || offered === `Listen to ${name}`),
    `Leave puts you back at its door: the button goes in again, or is for one of those standing there ("${offered}"; there: ${atDoor.join(", ") || "nobody"})`,
  );
  // What you face has the button (lib/town-walk.ts inReach): a press toward the door turns you to it where you stand.
  await p.keyboard.down("ArrowUp");
  await p.waitForTimeout(250);
  await p.keyboard.up("ArrowUp");

  const turned = await back
    .locator(".town-act-main")
    .filter({ hasText: /^\s*Go in\s*$/ })
    .waitFor({ timeout: 10_000 })
    .then(
      () => true,
      () => false,
    );

  assert(turned, `turned to the door, the button goes in, whoever stands by it ("${(await back.locator(".town-act-main").innerText()).trim()}")`);

  let outside = "";

  for (const phase of PHASES) {
    const v = await town(there, room.slug, `room=${id}&phase=${phase}`);
    const figures = v.figures ?? [];
    const tiles = figures.map((f) => `${f.tx},${f.ty}`);
    const greeters = figures.filter((f) => f.greets);

    outside = v.weather;
    assert(v.room?.id === id && v.room?.venue === room.venue, `${phase}: the room is this place's (${v.room?.id ?? "no room"})`);
    assert(new Set(tiles).size === tiles.length, `${phase}: each of the ${tiles.length} in it has a tile of their own`);
    assert(figures.every((f) => f.slug === room.slug && f.place === room.venue), `${phase}: each is somebody the street has at this place`);
    assert(greeters.length === (figures.length ? 1 : 0), `${phase}: one of them says hello (${greeters.map((f) => f.name).join(", ") || "nobody"})`);
    console.log(`       ${figures.map((f) => `${f.name} (${f.kind}) ${f.tx},${f.ty}`).join("; ") || "nobody"}`);

    if (!fromMat || !v.room?.mat) continue;
    const place = `${v.room.mat.tx + fromMat.dx},${v.room.mat.ty + fromMat.dy}`;
    const keeper = figures.find((f) => f.id === room.keeper);

    if (keeper) {
      assert(`${keeper.tx},${keeper.ty}` === place, `${phase}: ${keeper.name} keeps it, and stands where the room has its keeper (${keeper.tx},${keeper.ty}, the place is ${place})`);
      assert(greeters.length === 1 && greeters[0].id === keeper.id, `${phase}: and is the one who says hello`);
    } else {
      assert(!tiles.includes(place), `${phase}: its keeper is out, and nobody stands in their place (${place})`);
    }
  }

  assert((await town(there, room.slug === "old-town" ? "neon-mile" : "old-town", `room=${id}`)).room == null, "it is not a room of another street's");
  await there.close();

  console.log(`  nothing falls indoors (over the town today: ${outside})`);

  for (const [name, screen] of [
    ["desktop", WIDE],
    ["phone", PHONE],
  ]) {
    const ctx = await visitor(screen, 20);
    const q = await open(ctx);
    const opened = await q.goto(`${BASE}${path}?t=evening`);

    await ready(q);
    await q.waitForTimeout(1500);
    assert(opened.status() === 200 && (await falling(q)) === "none:0", `${name}: the room as the town sends it today (HTTP ${opened.status()}, falling: ${await falling(q)})`);
    const wide = await q.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

    assert(wide <= 0, `${name}: nothing to scroll sideways (${wide}px over)`);

    if (SAMPLES) await q.screenshot({ path: join(SAMPLES, `town-${id}-${name}.png`) });
    await ctx.close();
  }

  if (!first) return;
  // Once is enough: a storm given to the page falls on the street, so the count would show it, and not in the room.
  const storm = await visitor(WIDE, 14, (view) => ({ ...view, weather: "storm" }));
  const wet = await open(storm);

  await wet.goto(`${BASE}/town/${room.slug}`);
  await wet.locator('[data-town][data-phase="afternoon"].town-weather-storm').waitFor({ timeout: 30_000 });
  await ready(wet);

  const onStreet = await wet
    .waitForFunction(() => /^rain:[1-9]/.test(document.querySelector("canvas.town-scene")?.dataset.weather ?? ""), null, { timeout: 15_000 })
    .then(
      () => true,
      () => false,
    );

  assert(onStreet, `a storm given to the page falls on the street (${await falling(wet)})`);
  await wet.goto(`${BASE}${path}`);
  await wet.locator('[data-town][data-phase="afternoon"].town-weather-storm').waitFor({ timeout: 30_000 });
  await ready(wet);
  await wet.waitForTimeout(1500);
  assert((await falling(wet)) === "none:0", `and the same storm is not drawn in the room (${await falling(wet)})`);
  await storm.close();
}

try {
  for (const [n, id] of ROOMS.entries()) await check(id, n === 0);
  assert(thrown.length === 0, `no page threw (${thrown.join(" | ") || "none"})`);
} finally {
  await browser.close();
}

console.log(failures ? `\n${failures} of ${checks} FAILED` : `\nAll passed (${checks} checks on ${ROOMS.join(", ")}).`);

process.exit(failures ? 1 : 0);

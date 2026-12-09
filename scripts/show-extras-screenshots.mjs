#!/usr/bin/env node
/**
 * The show extras (lib/season-episode.ts, lib/tell-all.ts) in a real browser on a local build, desktop and phone: the
 * season page's links, the week's episode from its cover to its last beat, the Tell All's vote and its answers. The
 * season is made up (Rafe and suitors who don't exist), so no shot says how a real one ends.
 *
 * Shots to docs/screenshots/show-extras-*.png. Set CHROMIUM_PATH; SKIP_BUILD=1 reuses the last build.
 */
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { chromium } from "playwright-core";
import { appEnv, build, freePort, ROOT, startApp, startShowrunner, stopApp } from "./harness.mjs";

const OUT = join(ROOT, "docs", "screenshots");
const DATA_DIR = join(ROOT, ".data", "show-extras-db");
const SEASON = "2026-12-01";
const LEAD = "house-rafe";
const NAMES = ["Ansel Wick", "Bea Lund", "Cato Finch", "Elin Moss"];
const problems = [];

async function seed(db) {
  const q = (sql, p) => db.query(sql, p);
  await q(`insert into season_formats (season_id, slug) values ($1, 'botchelor') on conflict (season_id) do update set slug = excluded.slug`, [SEASON]);
  await q(`insert into season_leads (season_id, character_id) values ($1, $2) on conflict (season_id) do update set character_id = excluded.character_id`, [SEASON, LEAD]);
  await q(`delete from season_casts where season_id = $1`, [SEASON]);
  await q(`insert into season_casts (season_id, character_id, slot, source) values ($1, $2, 0, 'lead')`, [SEASON, LEAD]);
  for (const [i, name] of NAMES.entries()) {
    await q(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, open_to_dates, created_via)
       values ($1, 'shots', false, $2, 30, 'A suitor with a story.', '["bold","warm","odd"]'::jsonb, 'love', 'rudeness', 'public', true, 'web')`,
      [`s${i}`, name],
    );
    await q(`insert into season_casts (season_id, character_id, slot, source) values ($1, $2, $3, 'suitor')`, [SEASON, `s${i}`, i + 1]);
    await q(
      `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, seed, status, visibility, revealed_at, transcript, sides, setup)
       values ($1, 'shots', $2, $3, 'A back table at the jazz bar, two stools too close together', '[]'::jsonb, '[]'::jsonb, 't', 'f', 'friends', 1, 'ready', 'public', $4, '[]'::jsonb, '[]'::jsonb, '{"venue":"jazz_bar"}'::jsonb)`,
      [`e${i}`, LEAD, `s${i}`, `2026-12-0${i + 2}T20:00:00Z`],
    );
  }
  const choices = JSON.stringify(NAMES.map((name, i) => ({ id: `s${i}`, name })));
  const exit = (id, by) => ({ id, by, lines: ["I never got a date this week. That's the part that stings.", "Rafe made the call. For the record, I'd have kept me."] });
  await q(
    `insert into ceremonies (season_id, held_on, week, lead_id, choices, held_at, eliminated_by_vote, eliminated_by_lead, votes, total, remaining, lines, exits, vote_mode, saved)
     values ($1, '2026-12-06', 1, $2, $3::jsonb, '2026-12-06T23:20:00Z', null, 's3', 1, 1, '["s0","s1","s2"]'::jsonb, $4::jsonb, $5::jsonb, 'save', 's0')`,
    [SEASON, LEAD, choices, JSON.stringify(["The first rose ceremony.", "The audience saved Ansel.", "Elin went home.", "Next week on The Botchelor: three suitors, one two-on-one."]), JSON.stringify([exit("s3", "lead")])],
  );
  const pic = readFileSync(join(ROOT, "public/cast/house-rafe-v5.webp"));
  for (const [slot, who] of [["open", [LEAD]], ["limo:s3", ["s3"]], ["rose", [LEAD, "s2"]]])
    await q(`insert into ceremony_film (id, season_id, held_on, kind, slot, status, who, mime, data) values ($1, $2, '2026-12-06', 'scene', $3, 'ready', $4::jsonb, 'image/webp', $5)`, [`f-${slot.replace(":", "-")}`, SEASON, slot, JSON.stringify(who), pic]);
}
async function seedFinale(db) {
  await db.query(
    `insert into ceremonies (season_id, held_on, week, lead_id, choices, finale, held_at, final_rose, remaining, lines, exits, vote_mode)
     values ($1, '2026-12-27', 4, $2, '[{"id":"s0","name":"Ansel Wick"},{"id":"s1","name":"Bea Lund"}]'::jsonb, true, '2026-12-27T23:20:00Z', 's0', '["s0"]'::jsonb, '["The finale.","The final rose goes to Ansel."]'::jsonb, '[]'::jsonb, 'save')`,
    [SEASON, LEAD],
  );
  const q = [{ id: "saw_coming", kind: "saw_coming" }, { id: "take_back", kind: "take_back" }, { id: "differently", kind: "differently" }];
  const seats = [["s1", "Bea Lund", null], ["s3", "Elin Moss", 1]].map(([id, name, week]) => ({ id, name, lead: false, week, questions: q, facts: [] }));
  await db.query(`insert into tell_alls (season_id, opens_at, closes_at, seats) values ($1, now(), now() + interval '2 days', $2::jsonb)`, [SEASON, JSON.stringify(seats)]);
}
const withDb = async (fn) => {
  const db = new PGlite(DATA_DIR);
  try {
    await fn(db);
  } finally {
    await db.close();
  }
};

async function main() {
  if (!process.env.SKIP_BUILD) build();
  rmSync(DATA_DIR, { recursive: true, force: true });
  const showrunner = await startShowrunner();
  const env = appEnv(showrunner.address().port, DATA_DIR);
  const port = await freePort();
  let app = await startApp(port, env);
  await fetch(`${app.base}/api/health`).catch(() => null);
  await stopApp(app);
  await withDb(seed);
  app = await startApp(port, env);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const each = async (fn) => {
    for (const [size, viewport] of [["desktop", { width: 1280, height: 860 }], ["phone", { width: 390, height: 844 }]]) {
      const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
      await ctx.addCookies([{ name: "bz_adult", value: "1", url: app.base }]);
      const page = await ctx.newPage();
      page.on("pageerror", (e) => problems.push(`${size}: ${e.message}`));
      page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && problems.push(`${size}: ${m.text()}`));
      const open = async (path) => {
        const res = await page.goto(`${app.base}${path}`);
        if (!res?.ok()) problems.push(`${path}: HTTP ${res?.status()}`);
        await page.waitForTimeout(2500);
      };
      const shot = async (name) => {
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (wide > 0) problems.push(`${name} (${size}): scrolls ${wide}px sideways`);
        await page.evaluate(() => window.scrollTo(0, 0));
        const controls = await page.locator(".week-controls").boundingBox({ timeout: 300 }).catch(() => null);
        if (controls && controls.y + controls.height > viewport.height - 60) problems.push(`${name} (${size}): the controls are off the screen`);
        await page.screenshot({ path: join(OUT, `show-extras-${name}-${size}.png`) });
      };
      await fn(page, open, shot);
      await ctx.close();
    }
  };
  try {
    await each(async (page, open, shot) => {
      await open("/shows/botchelor/december-2026");
      await page.locator(".season-episodes").scrollIntoViewIfNeeded();
      await shot("season");
      await open("/shows/botchelor/december-2026/week/1");
      if (/Elin/.test(await page.locator("main").innerText())) problems.push("the cover says who went home");
      await shot("cover");
      await page.getByRole("button", { name: "Play the episode" }).click();
      await page.getByRole("button", { name: "Pause" }).click();
      await page.waitForTimeout(700);
      await shot("date");
      while (await page.getByRole("button", { name: "Next", exact: true }).count()) {
        const words = await page.locator(".week-words").innerText();
        if (/The rose ceremony/i.test(words) && !page.seen) {
          page.seen = true;
          await page.waitForTimeout(500);
          await shot("ceremony");
        }
        if (/in the limo/i.test(words)) await shot("limo");
        await page.getByRole("button", { name: "Next", exact: true }).click();
      }
      if (!(await page.getByRole("link", { name: "Back to the season" }).count())) problems.push("the episode doesn't end on a way on");
      // Left alone it plays itself.
      await open("/shows/botchelor/december-2026/week/1");
      await page.getByRole("button", { name: "Play the episode" }).click();
      await page.waitForTimeout(6500);
      if (/^1 \//.test(await page.locator(".week-controls .muted").innerText())) problems.push("the episode doesn't move on by itself");
    });
    await stopApp(app);
    await withDb(seedFinale);
    app = await startApp(port, env);
    await each(async (page, open, shot) => {
      await open("/shows/botchelor/december-2026/tell-all");
      if (/Bea|Ansel/.test(await page.locator("main").innerText())) problems.push("the Tell All's cover names someone");
      await page.getByRole("button", { name: "I've seen the finale" }).click();
      await page.getByRole("button", { name: "Would you take Rafe back?" }).first().click();
      await page.locator('button[aria-pressed="true"]').waitFor({ timeout: 8000 }).catch(() => problems.push("the vote didn't stick"));
      await shot("tell-all-vote");
    });
    await stopApp(app);
    await withDb((db) =>
      db.query(`update tell_alls set answered_at = now(), answers = $2::jsonb where season_id = $1`, [SEASON, JSON.stringify([{ seat: "s1", question: "take_back", text: "Ask me in front of Rafe and I'll say no. Ask me in the car park and it's a longer conversation.", comeback: null }, { seat: "s3", question: "saw_coming", text: "Week 1? No. I'd already planned what I was going to wear for the next one.", comeback: null }])]),
    );
    app = await startApp(port, env);
    await each(async (page, open, shot) => {
      await open("/shows/botchelor/december-2026/tell-all");
      await page.getByRole("button", { name: "I've seen the finale" }).click();
      await shot("tell-all-aired");
    });
  } finally {
    await browser.close();
    await stopApp(app);
    showrunner.close();
  }
  if (problems.length) {
    console.error([...new Set(problems)].join("\n"));
    process.exit(1);
  }
  console.log("show extras: all good");
}
await main();

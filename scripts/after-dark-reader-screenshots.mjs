#!/usr/bin/env node
/**
 * Real-browser screenshots of After Dark's chapter reader (app/after-dark/[a]/[b]/Reader.tsx, `?view=reader`): the
 * night's heading and the chapters side by side, then the chapter across the page with the night's pictures and a video
 * shot under their lines (lib/adult/reader-media.ts), desktop and phone, into docs/screenshots/. It builds the app and
 * runs it with ADULT_MODE=1 on a throwaway local database and a local stub for After Dark's model that writes PG
 * placeholder lines. No provider is called: a filed chapter, its pictures and a video are seeded straight into the local
 * database, made here from the repo's own PG portraits (public/cast) with ffmpeg, and deleted with it afterwards.
 *
 * Checks: the chapters sit beside the heading on a desktop (half each), the chapter runs the page's width under them,
 * each seeded picture and the video sit under their own lines, and a phone never scrolls sideways.
 * Set CHROMIUM_PATH; SKIP_BUILD=1 reuses the last build.
 */
import { createServer } from "node:http";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { PGlite } from "@electric-sql/pglite";
import { appEnv, build, FFMPEG, freePort, ROOT, startApp, startShowrunner, stopApp } from "./harness.mjs";

const OUT_DIR = process.env.OUT_DIR || join(ROOT, "docs", "screenshots");
const DATA_DIR = join(ROOT, ".data", "after-dark-reader-screenshots");
const DB_DIR = join(DATA_DIR, "pglite");

/** PG placeholder lines, narrated: two people on a rooftop with a kettle. */
const NARRATED = [
  ["She stood at the railing, counting the boats as the harbour lights came on.", "You kept me waiting. I counted every boat in the harbour.", "He laughed and set the kettle down."],
  ["He held up two chipped cups like a peace offering.", "Seven boats? I'll make it up to you with my famously terrible tea.", ""],
  ["", "Terrible how? A little weak, or a crime against leaves?", "She took the cup anyway."],
  ["He poured, the steam curling up into the cold.", "A crime. But a warm one, and the rain's coming in off the water.", ""],
  ["She wrapped both hands round the cup.", "Then I'm staying for the crime. Tell me what you see out there.", ""],
  ["He pointed past the cranes to a slow green light.", "That's the ferry. I used to time my whole day by it.", ""],
  ["", "And now you time it by the woman who keeps you on rooftops in the rain?", "She grinned over the rim of her cup."],
  ["He pretended to think about it.", "Now I time it by the kettle. You're a close second, though.", ""],
  ["She nudged his shoulder with hers.", "Second to a kettle. I've had worse reviews, honestly.", ""],
  ["", "Give it an hour. The kettle has been losing ground all evening.", "The first drops of rain tapped the roof above them."],
];

/** After Dark's model, stubbed: six fresh PG lines a step; a recap, facts or a note their own. */
function startAdultStub() {
  let at = 0;
  const srv = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const { messages = [] } = JSON.parse(body || "{}");
      const system = messages[0]?.content ?? "";
      let reply;
      if (/running recap/.test(system)) reply = { recap: "They watched the harbour from the rooftop and shared terrible tea." };
      else if (/factual memory/.test(system)) reply = { a: [], b: [] };
      else if (/what a private night left behind/.test(system)) reply = { a: "You stayed out on the rooftop with him.", b: "You stayed out on the rooftop with her." };
      else {
        const lines = Array.from({ length: 6 }, (_, i) => {
          const [, text] = NARRATED[(at + i) % NARRATED.length];
          return { who: i % 2 ? "b" : "a", action: "", text, why: "the rooftop", memory: null };
        });
        at += 6;
        reply = { lines, place: "the rooftop", set: "the rooftop", stage: 1, explicit: false, picture: null, suggestions: { mild: "They count the ferry lights", flirty: "He teases her about the tea", spicy: "They kiss in the rain" } };
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ id: "stub", object: "chat.completion", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(reply) } }] }));
    });
  });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok(srv)));
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

/** PG stills of the two of them (their portraits side by side, in three tints) and a 2-second clip, made with ffmpeg. */
function placeholders(a, b) {
  const dir = join(DATA_DIR, "media");
  mkdirSync(dir, { recursive: true });
  const cast = (id) => join(ROOT, "public", "cast", `${id}-v3.webp`);
  const run = (args) => {
    const r = spawnSync(FFMPEG, ["-v", "error", "-y", ...args], { stdio: ["ignore", "ignore", "inherit"] });
    if (r.status !== 0) throw new Error(`ffmpeg ${args.join(" ")} failed`);
  };
  const still = (name, tint) => {
    const out = join(dir, `${name}.png`);
    run(["-i", cast(a), "-i", cast(b), "-filter_complex", `[0:v]scale=384:512[l];[1:v]scale=384:512[r];[l][r]hstack=inputs=2,${tint}`, "-frames:v", "1", out]);
    return out;
  };
  const files = { warm: still("warm", "colorbalance=rs=.2:bs=-.1"), cool: still("cool", "colorbalance=bs=.25:rs=-.1"), plain: still("plain", "null") };
  const clip = join(dir, "clip.mp4");
  run(["-loop", "1", "-i", files.plain, "-t", "2", "-vf", "scale=768:512,format=yuv420p", "-c:v", "libx264", "-r", "16", clip]);
  return { warm: readFileSync(files.warm), cool: readFileSync(files.cool), plain: readFileSync(files.plain), clip: readFileSync(clip) };
}

/** A filed chapter 1 (narrated lines), its two moments pictured, a menu picture, a video shot; tonight's chapter 2 with one. */
async function seed(scenePath) {
  const [, , a, b] = scenePath.split("/");
  const db = new PGlite(DB_DIR);
  try {
    const owner = (await db.query("select user_id from admins limit 1")).rows[0].user_id;
    const [lo, hi] = [a, b].sort();
    const scene = (await db.query("select id from adult_scenes where owner_id = $1 and character_a = $2 and character_b = $3", [owner, lo, hi])).rows[0];
    assert(scene, "the scene to seed");
    const media = placeholders(a, b);
    const put = (id, kind, mime, data, extra = {}) =>
      db.query(
        "insert into adult_images (id, owner_id, character_id, character_b, kind, prompt, mime, data, status, scene_chapter, created_at) values ($1, $2, $3, $4, $5, 'PG placeholder', $6, $7, 'ready', $8, now() - ($9 || ' minutes')::interval)",
        [id, owner, lo, hi, kind, mime, data, extra.chapter ?? null, String(extra.ago ?? 0)],
      );
    const lines = NARRATED.map(([before, text, after], i) => ({ who: i % 2 ? "b" : "a", text, beat: { before, after } }));
    await db.query("insert into adult_nights (id, owner_id, character_a, character_b, lines, place, chapter, created_at) values ('rd-c1', $1, $2, $3, $4::jsonb, 'the rooftop', 1, now() - interval '60 minutes')", [
      owner,
      lo,
      hi,
      JSON.stringify(lines),
    ]);
    // Tonight: chapter 2, its first lines written.
    const tonight = NARRATED.slice(0, 4).map(([, text], i) => ({ who: i % 2 ? "b" : "a", text }));
    await db.query("update adult_scenes set chapter = 2, lines = $2::jsonb where id = $1", [scene.id, JSON.stringify(tonight)]);
    const beat = (id, chapter, line, pic, night) =>
      db.query(
        "insert into adult_beats (id, owner_id, scene_id, character_a, character_b, chapter, line, act, kind, stage, place, status, picture_id, night_id) values ($1, $2, $3, $4, $5, $6, $7, 'kiss', 'position', 1, 'the rooftop', 'drawn', $8, $9)",
        [id, owner, scene.id, lo, hi, chapter, line, pic, night],
      );
    await put("rd-pic-1", "scene", "image/png", media.warm, { chapter: 1, ago: 90 });
    await beat("rd-beat-1", 1, 0, "rd-pic-1", "rd-c1");
    await put("rd-pic-2", "scene", "image/png", media.cool, { chapter: 1, ago: 80 });
    await beat("rd-beat-2", 1, 5, "rd-pic-2", "rd-c1");
    await put("rd-menu", "scene", "image/png", media.plain, { chapter: 1, ago: 70 });
    await put("rd-frame", "frame", "image/png", media.plain, { ago: 50 });
    await put("rd-video", "video", "video/mp4", media.clip, { ago: 50 });
    // A shot's video names its keyframe (the media route shows a keyframe once a video made from it is in).
    await db.query("update adult_images set source_image = 'rd-frame' where id = 'rd-video'");
    await db.query(
      "insert into adult_reels (id, owner_id, character_a, character_b, status, tokens, shots, kind, scope, chapters, created_at) values ('rd-reel', $1, $2, $3, 'ready', 0, $4::jsonb, 'night', 'chapter', $5::jsonb, now() - interval '50 minutes')",
      [owner, lo, hi, JSON.stringify([{ line: 3, who: "b", text: NARRATED[3][1], motion: "He pours the tea.", status: "ready", media_id: "rd-video", frame_id: "rd-frame" }]), JSON.stringify([{ chapter: 1, night_id: "rd-c1", lines: lines.length }])],
    );
    await put("rd-live", "scene", "image/png", media.warm, { chapter: 2, ago: 5 });
    await beat("rd-beat-live", 2, 1, "rd-live", null);
  } finally {
    await db.close();
  }
}

async function main() {
  if (!process.env.CHROMIUM_PATH) throw new Error("Set CHROMIUM_PATH to a local Chromium; this script never downloads one.");
  rmSync(DATA_DIR, { recursive: true, force: true });
  mkdirSync(DATA_DIR, { recursive: true });
  mkdirSync(OUT_DIR, { recursive: true });
  if (!process.env.SKIP_BUILD) build();
  const showrunner = await startShowrunner();
  const adult = await startAdultStub();
  const env = appEnv(showrunner.address().port, DB_DIR);
  const ADMIN_PASSWORD = ["shots", "admin", randomBytes(6).toString("hex")].join("-");
  Object.assign(env, {
    FRONTIER_PASSWORD: ADMIN_PASSWORD,
    ADULT_MODE: "1",
    ADULT_LLM_BASE_URL: `http://127.0.0.1:${adult.address().port}/v1`,
    ADULT_LLM_API_KEY: "local-stub",
    ADULT_LLM_MODEL: "stub-adult",
    BOTCHELOR_SEASON_CAST_SIZE: "4",
  });
  const port = await freePort();
  let app = await startApp(port, env);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const shot = async (page, file, opts = {}) => {
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(OUT_DIR, `${file}.png`), ...opts });
    console.log(`  📸 ${join(OUT_DIR, `${file}.png`)}`);
  };
  const under = (page, selector) =>
    page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - (document.querySelector("header")?.getBoundingClientRect().height ?? 0) - 16);
    }, selector);
  try {
    const ctx = await browser.newContext();
    await ctx.addCookies([{ name: "bz_adult", value: "1", url: app.base }]);
    const reg = await ctx.request.post(`${app.base}/api/auth/register`, { data: { handle: `reader${Date.now() % 1e6}`, password: "a-long-shots-password-1", attest: true } });
    assert(reg.ok(), `register: HTTP ${reg.status()}`);
    assert((await ctx.request.post(`${app.base}/api/admin/claim`, { headers: { "x-frontier-key": ADMIN_PASSWORD } })).ok(), "claiming admin");
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${app.base}/after-dark`);
    const scenePath = (await page.locator("[data-first-scene]").getAttribute("data-first-scene")) ?? "";
    assert(scenePath.startsWith("/after-dark/"), "a pair to open");
    // Opening the pair's page opens their scene; its lines are seeded with the rest, the app stopped (one process on PGlite).
    await page.goto(`${app.base}${scenePath}`);
    await page.locator("[data-read-it]").waitFor({ timeout: 30_000 });
    await stopApp(app);
    await seed(scenePath);
    app = await startApp(port, env);

    for (const [w, h, size] of [
      [1440, 900, "desktop"],
      [390, 844, "phone"],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      await page.goto(`${app.base}${scenePath}?view=reader&chapter=rd-c1`);
      await page.locator("[data-reader]").waitFor({ timeout: 30_000 });
      await page.waitForTimeout(1500);
      const box = (sel) => page.locator(sel).first().boundingBox();
      const [intro, list, chapter, page_] = [await box(".ad-reader-intro"), await box(".ad-reader-chapters"), await box("article.ad-reader"), await box("[data-reader]")];
      if (size === "desktop") {
        assert(Math.abs(list.y - intro.y) < 40 && list.x > intro.x + intro.width - 1, `the chapters sit beside the heading (${JSON.stringify({ intro, list })})`);
        assert(Math.abs(list.width - intro.width) < 4, `half each (${intro.width} and ${list.width})`);
        assert(page_.width > 1000, `the reader takes the wide page (${page_.width}px)`);
        console.log(`  ✓ desktop: the chapters beside the heading, half each, on the wide page (${Math.round(page_.width)}px)`);
      } else {
        const { scroll, width } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: window.innerWidth }));
        assert(scroll <= width, `the reader scrolls sideways on a phone (${scroll}px on ${width}px)`);
        console.log("  ✓ phone: no sideways scroll");
      }
      assert(chapter.y > list.y + list.height - 1 && Math.abs(chapter.width - page_.width) < 2, `the chapter runs the page's width under them (${chapter.width} of ${page_.width})`);
      console.log(`  ✓ ${size}: the chapter is the page's width, under the chapters`);
      // Each picture and the video under its own line: the 1st line, the 4th (the video), the 6th; the menu picture last.
      const order = await page.evaluate(() => [...document.querySelectorAll(".ad-reader-text > *")].map((el) => (el.matches(".ad-reader-media") ? [...el.querySelectorAll("img,video")].map((m) => m.getAttribute("src")).join("+") : "line")));
      const at = (id) => order.findIndex((x) => x.includes(id));
      const linesBefore = (id) => order.slice(0, at(id)).filter((x) => x === "line").length;
      assert(linesBefore("rd-pic-1") === 1 && linesBefore("rd-video") === 4 && linesBefore("rd-pic-2") === 6 && linesBefore("rd-menu") === NARRATED.length, `media under their lines: ${JSON.stringify(order)}`);
      console.log(`  ✓ ${size}: pictures under lines 1 and 6, the video under line 4, the menu picture closing the chapter`);
      const poster = await page.locator("video.ad-reader-shot").getAttribute("poster");
      assert(poster && (await page.request.get(`${app.base}${poster}`)).ok(), `the video's still loads (${poster})`);
      const counts = await page.locator(".ad-reader-chapters a[aria-current=page]").innerText();
      assert(/3 pictures · 1 video/.test(counts), `the list counts them: ${counts}`);
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, `after-dark-reader-top-${size}`);
      await under(page, ".ad-reader-media");
      await shot(page, `after-dark-reader-media-${size}`);
      await page.goto(`${app.base}${scenePath}?view=reader&chapter=now`);
      await page.locator("[data-reader]").waitFor({ timeout: 30_000 });
      assert((await page.locator('.ad-reader-text img[src*="rd-live"]').count()) === 1, "tonight's chapter has its picture");
      console.log(`  ✓ ${size}: tonight's chapter shows its picture`);
    }
    assert(errors.length === 0, `page errors: ${JSON.stringify(errors)}`);
    await ctx.close();
  } finally {
    await browser.close();
    await stopApp(app);
    showrunner.close();
    adult.close();
    rmSync(DATA_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(`screenshots:after-dark-reader failed: ${err instanceof Error ? err.stack : err}`);
  process.exit(1);
});

#!/usr/bin/env node
/**
 * npm run e2e:film: an aired date bought as a film (lib/bought-films.ts), in a real browser against the production build:
 *
 *   a visitor with no account opens an aired date → "Buy the film for $3" → 18+ → Stripe's page (stopped there) → the
 *   signed webhook → /films says it's being made → the Mac's job claims it, cuts it and sends it back → the film, with
 *   Download and Share → the date's page says they have it → the share link, in a browser that bought nothing → a visitor's
 *   /films with nothing in it. On a phone and a desktop, with no sideways scroll.
 *
 * The date goes straight into the database with the app stopped (one process at a time on PGLite). FILM=<mp4> is the
 * film sent back (one from ~/BotchelorClips); without it a few bytes that pass for one.
 *
 * Exits non-zero if any step fails. Set CHROMIUM_PATH; SKIP_BUILD=1 reuses the last build. Pictures in .data/e2e-film/.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { chromium } from "playwright-core";
import { filmPosterArgs, makeBoughtFilms } from "./clips/bought-films.mjs";
import { appEnv, build, FFMPEG, freePort, ROOT, signedEvent, startApp, startShowrunner, stopApp } from "./harness.mjs";

const DATA_DIR = join(ROOT, ".data", "e2e-film");
const DB_DIR = join(DATA_DIR, "db");
const LINK = "https://buy.stripe.com/test_botchelorSampleFilm";
const ADMIN = ["e2e", "films", "admin"].join("-");
const EPISODE = "e2e-film-date";
const results = [];

/** Each step needs the one before it, so after a failure the rest are left out rather than waited for. */
async function step(name, fn) {
  if (results.includes(false)) return;
  try {
    await fn();
    results.push(true);
    console.log(`  ✓ ${name}`);
  } catch (err) {
    results.push(false);
    console.log(`  ✗ ${name}\n      ${err instanceof Error ? err.message : err}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const DESKTOP = { viewport: { width: 1280, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };

const LINES = [
  "You came. I'd half decided the ferry had eaten you.", "It tried. I gave it my sandwich and it let me go.",
  "A fair trade. What was in it?", "Regret, mostly. And mustard.",
  "I've been building a bench for two people. I keep making it too short.", "Maybe it's the right length and you're sitting wrong.",
  "Nobody has ever accused me of that.", "Then nobody's been paying attention.",
  "Are you?", "I've counted your buttons. One's a different blue.",
  "I sewed it on in the dark.", "Then next time I'll hold the lamp.",
];

/** The bytes sent back as the film: a real one, or the few that pass the checks. */
function film(dir) {
  const poster = join(dir, "poster.jpg");

  if (process.env.FILM) {
    execFileSync(FFMPEG, filmPosterArgs({ src: process.env.FILM, out: poster }));

    return { film: process.env.FILM, poster, seconds: 62 };
  }

  const mp4 = join(dir, "film.mp4");

  writeFileSync(mp4, Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(400, 7)]));
  execFileSync(FFMPEG, ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=0x402040:s=720x1280", "-frames:v", "1", poster]);

  return { film: mp4, poster, seconds: 62 };
}

async function main() {
  if (!process.env.CHROMIUM_PATH) throw new Error("Set CHROMIUM_PATH to a local Chromium; this script never downloads one.");
  rmSync(DATA_DIR, { recursive: true, force: true });
  mkdirSync(DATA_DIR, { recursive: true });
  if (!process.env.SKIP_BUILD) build();

  const showrunner = await startShowrunner();
  // Signed sessions as in production, so the buyer is a real visitor with no account.
  const env = { ...appEnv(showrunner.address().port, DB_DIR), STRIPE_LINK_EPISODE_FILM: LINK, FRONTIER_PASSWORD: ADMIN };

  delete env.LEGACY_BARE_UID;

  let app = await startApp(await freePort(), env);

  await fetch(`${app.base}/watch`); // the first read makes the tables and the house cast
  await stopApp(app);

  const db = new PGlite(DB_DIR);

  await db.query(
    `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, visibility, status, revealed_at, transcript)
     values ($1, 'house', 'house-teo', 'house-ines', 'a ferry landing at dusk', '["Teo wants to be counted on", "Ines wants one honest answer"]'::jsonb, '[]'::jsonb, 'The last ferry leaves without them', 'They share the too-short bench', 'second_date', 'public', 'ready', now() - interval '1 day', $2::jsonb)`,
    [EPISODE, JSON.stringify(LINES.map((dialogue, i) => ({ side: i % 2 ? "b" : "a", act: Math.floor(i / 4), dialogue, action: "", emotion: "", interest: 0.5 + i / 40 })))],
  );
  await db.close();
  app = await startApp(await freePort(), env);

  const { base } = app;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const open = async (opts) => {
    const ctx = await browser.newContext({ ...opts, reducedMotion: "reduce" });

    await ctx.route("https://buy.stripe.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<h1>Stripe's page</h1>" }));

    return ctx.newPage();
  };
  const noSideways = async (page) => assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `sideways scroll at ${page.url()}`);
  const shot = async (page, name, locator) => {
    await noSideways(page);
    if (locator) await locator.scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(DATA_DIR, `${name}.png`) });
  };

  const phone = await open(PHONE);
  const desktop = await open(DESKTOP);
  let order;

  await step("an aired date's page offers its film, on a phone and a desktop", async () => {
    for (const [page, name] of [[phone, "phone"], [desktop, "desktop"]]) {
      await page.goto(`${base}/episodes/${EPISODE}`);

      const card = page.locator('[data-keep-film="offer"]');

      await card.waitFor({ timeout: 15_000 });
      assert(/\$3/.test(await card.innerText()), "no price on the card");
      await shot(page, `1-offer-${name}`, card);
    }
  });

  await step("a visitor with no account presses Buy and lands on Stripe's page with an order for this date", async () => {
    const card = phone.locator('[data-keep-film="offer"]');

    if (await card.getByRole("checkbox").count()) await card.getByRole("checkbox").first().check();
    await shot(phone, "2-buy-phone", card);
    await card.getByRole("button", { name: /Buy the film/ }).click();
    await phone.waitForURL(/buy\.stripe\.com/, { timeout: 15_000 });

    const url = new URL(phone.url());

    assert(url.origin + url.pathname === LINK, `went to ${url.origin}${url.pathname}`);
    order = url.searchParams.get("client_reference_id");
    assert(order, "no order on the link");
  });

  await step("once it's paid for, /films says it's being made", async () => {
    const { payload, signature } = signedEvent({ id: "cs_test_e2eFilm", client_reference_id: order, payment_link: "plink_film", payment_intent: "pi_e2e_film", amount_total: 300 });
    const res = await fetch(`${base}/api/webhooks/stripe`, { method: "POST", headers: { "content-type": "application/json", "stripe-signature": signature }, body: payload });

    assert(res.status === 200, `webhook → ${res.status}`);
    await phone.goto(`${base}/films?checkout=success`);
    await phone.locator('[data-film="making"]').waitFor({ timeout: 10_000 });
    await shot(phone, "3-making-phone");
  });

  await step("the Mac's job makes it and sends it back", async () => {
    const { made, failed } = await makeBoughtFilms({ base, key: ADMIN, make: async (_episode, { dir }) => film(dir) });

    assert(made.length === 1 && !failed.length, `made ${made.length}, failed ${JSON.stringify(failed)}`);
  });

  let shared;

  await step("the film is there to watch, download and share", async () => {
    await phone.goto(`${base}/films`);
    await phone.locator('[data-film="ready"] video').waitFor({ timeout: 10_000 });
    await shot(phone, "4-ready-phone");
    await phone.setViewportSize(DESKTOP.viewport);
    await shot(phone, "4-ready-desktop");
    await phone.setViewportSize(PHONE.viewport);

    const href = await phone.getByRole("link", { name: "Download" }).getAttribute("href");
    const file = await phone.request.get(new URL(href, base).href);

    assert(file.ok(), `download → ${file.status()}`);
    assert(/attachment/.test(file.headers()["content-disposition"] ?? ""), "the download isn't a file to save");
    if (process.env.FILM) {
      const [got, sent] = [(await file.body()).length, readFileSync(process.env.FILM).length];

      // Kept with its "made by AI" mark (lib/ai-mark.ts), which adds under a kilobyte or so.
      assert(got >= sent && got < sent + 4096, `the download is ${got} bytes of the ${sent} sent`);
    }
    shared = `/films/${/\/api\/films\/([\w-]+)\//.exec(href)[1]}`;
  });

  await step("the date's page says they have it, and offers it again to nobody who does", async () => {
    await phone.goto(`${base}/episodes/${EPISODE}`);
    await phone.locator('[data-keep-film="owned"]').waitFor({ timeout: 10_000 });
    await shot(phone, "5-owned-phone", phone.locator('[data-keep-film="owned"]'));
  });

  await step("somebody else opens the share link and can't download it", async () => {
    await desktop.goto(`${base}${shared}`);
    await desktop.locator("[data-shared-film] video").waitFor({ timeout: 10_000 });
    await shot(desktop, "6-shared-desktop");

    const file = await desktop.request.get(`${base}/api${shared}/film.mp4?download=1`);

    assert(!/attachment/.test(file.headers()["content-disposition"] ?? "") || !file.ok(), "a stranger was handed the download");
    await desktop.goto(`${base}/films`);
    await desktop.getByText("No films yet.").waitFor({ timeout: 10_000 });
    await shot(desktop, "7-none-desktop");
  });

  await browser.close();
  await stopApp(app);
  showrunner.close();

  const failed = results.filter((r) => !r).length;

  console.log(failed ? `\nStopped at step ${results.length}` : `\nAll ${results.length} passed. Pictures in ${DATA_DIR}`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

#!/usr/bin/env node
/**
 * npm run e2e: a full end-to-end test. Builds the production app, starts it with the stub showrunner
 * and a sample Stripe Payment Link, then drives the whole product through a real browser (Chromium via
 * CHROMIUM_PATH, no download) and asserts it works:
 *
 *   build a custom character (soul, appearance, avatar colour) → send on a date → the three-act episode
 *   with avatars, box score, debrief, agendas and the producer → Sliding Doors → a spectator predicts
 *   and guesses the dealbreaker → a live watch party (host premiere + a viewer who reacts, chats and
 *   predicts, plus an always-on template room joined from the lobby) → the host airs the finale → the
 *   spectator is scored (with the box score's why) → their texts on the couple page's phone and the
 *   relationship board → the swipe deck, a match, its chat and the agreed date → the cast gallery and
 *   matchmaker → a shop purchase end to end → agents' feedback, their votes, and the admin's feedback page → the
 *   relationship chart maker, on a phone and a desktop.
 *
 * Exits non-zero if any step fails. No model key, no real payments, no network beyond localhost.
 */
import { execFile } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, devices } from "playwright-core";
import { randomBytes } from "node:crypto";
import { promisify } from "node:util";
import { speechCoverage } from "./speech-coverage.mjs";
import {
  appEnv,
  build,
  freePort,
  ROOT,
  SAMPLE_PACK,
  SAMPLE_PAYMENT_LINK,
  SAMPLE_PRICE_LABEL,
  seedTemplateRooms,
  signedEvent,
  solidPng,
  startApp,
  startProviderStub,
  startShowrunner,
  stopApp,
} from "./harness.mjs";

const DATA_DIR = join(ROOT, ".data", "e2e");
const CHAR = {
  name: "Nova Pike",
  age: "29",
  bio: "A lighthouse electrician who rewires old signals to play lullabies to passing ships.",
  traits: ["inventive", "warm", "stubborn"],
  want: "Someone who waves back at boats",
  dealbreaker: "People who leave without saying goodbye",
  appearance: "copper-haired, always in a boiler suit with fairy lights",
};

const results = [];
const HUMAN_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/** A date opens in theater mode (unless this browser chose the standard view before): step out to the standard room. */
async function standardView(p) {
  await p.locator(".theater, .watch-grid").first().waitFor({ timeout: 10_000 });
  if (await p.locator(".theater").count()) {
    await p.getByRole("button", { name: /^Exit/ }).first().click();
    await p.locator(".watch-grid").waitFor({ timeout: 10_000 });
  }
}
/**
 * Opens a tab of the room's panel (Chat, The date, Vote), in the standard room or the theater, as the viewer's own pick.
 * A panel leaves the tab it opened on for Vote once the ending can be called, which can be a moment after the page loads
 * (when the host's page starts the clock), but it never leaves a tab the viewer picked (WatchRoom.tsx RoomPanel). So a tab
 * already showing is picked by way of another one, and every click is checked: one made before the page hydrates is lost.
 */
async function roomTab(p, name) {
  const label = new RegExp(`^${name}`);
  const tab = p.getByRole("tab", { name: label }).first();
  // Before the first line, with nothing said in the chat, the panel is folded into the stage's foot (WatchRoom.tsx
  // OpenRoom): its Chat or its call opens the panel as a sheet, on that tab.
  const foot = p.locator(".watch-open-foot button", { hasText: name === "Vote" ? /Call the ending|Your call/ : new RegExp(name) }).first();
  for (let i = 0; i < 20 && !(await tab.count()); i++) {
    if (await foot.count()) await foot.click();
    await tab.waitFor({ timeout: 500 }).catch(() => {});
  }
  const pick = async (t) => {
    for (let i = 0; i < 20 && (await t.getAttribute("aria-selected")) !== "true"; i++) {
      await t.click();
      await p.waitForTimeout(100);
    }
    assert((await t.getAttribute("aria-selected")) === "true", `the room's tabs wouldn't open ${name}`);
  };
  if ((await tab.getAttribute("aria-selected")) === "true") await pick(tab.locator("xpath=..").getByRole("tab").filter({ hasNotText: label }).first());
  await pick(tab);
}
async function step(name, fn) {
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

/**
 * A route with a loading screen (its loading.tsx, app/PageLoading.tsx) streams: the load event can come before the page
 * replaces that screen, since React reveals streamed content in batches. This page's goto and reload also wait for the
 * screen to go, so the checks after them see the page itself, not its outline.
 */
function settled(p) {
  for (const name of ["goto", "reload"]) {
    const plain = p[name].bind(p);
    p[name] = async (...args) => {
      const res = await plain(...args);
      await p.locator(".page-skeleton").first().waitFor({ state: "detached", timeout: 10_000 }).catch(() => {});
      return res;
    };
  }
  return p;
}

async function main() {
  if (!process.env.CHROMIUM_PATH) throw new Error("Set CHROMIUM_PATH to a local Chromium; this script never downloads one.");
  rmSync(DATA_DIR, { recursive: true, force: true });
  mkdirSync(DATA_DIR, { recursive: true });

  if (!process.env.SKIP_BUILD) build();
  const showrunner = await startShowrunner();
  // The model providers a key is checked against, on loopback (BYOK_STUB_ORIGIN): a fake key connects, nothing leaves here.
  const providerStub = await startProviderStub();
  const port = await freePort();
  const env = appEnv(showrunner.address().port, DATA_DIR);
  env.BYOK_STUB_ORIGIN = `http://127.0.0.1:${providerStub.address().port}`;
  // An admin password for this run only, so the admin pages can be signed in to (built from parts, never a real secret).
  const ADMIN_PASSWORD = ["e2e", "admin", randomBytes(6).toString("hex")].join("-");
  env.FRONTIER_PASSWORD = ADMIN_PASSWORD;
  const app = await startApp(port, env);
  const base = app.base;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  // Always-on template date rooms, so the /watch lobby has something to drop into.
  await seedTemplateRooms(base);
  let episodeUrl = "";
  let characterId = "";
  let roomUrl = "";

  // A fresh browser context that has already passed the 18+ gate (so a step can get straight to the feature).
  const adultContext = async (opts) => {
    const ctx = await browser.newContext(opts);
    await ctx.addCookies([{ name: "bz_adult", value: "1", url: base }]);
    return ctx;
  };

  try {
    await step("the PG show opens without the 18+ gate; the swipe deck still meets it until you confirm you're an adult", async () => {
      // No cookie: the show's pages open (2026-11-14), the dating pages hit the gate. An ordinary browser's user agent:
      // known bots (HeadlessChrome among them) skip the gate on purpose (lib/bots.ts), so a headless test browser would
      // never see it.
      const visitor = await browser.newContext({ userAgent: HUMAN_UA });
      const gatePage = settled(await visitor.newPage());
      await gatePage.goto(`${base}/watch`);
      assert(new URL(gatePage.url()).pathname === "/watch", `expected /watch to open without the gate, got ${gatePage.url()}`);
      assert((await gatePage.getByText("Are you 18 or older?").count()) === 0, "the gate showed on a PG page");
      await gatePage.goto(`${base}/swipe`); // a dating page redirects to the gate (goto follows it)
      assert(new URL(gatePage.url()).pathname === "/gate", `expected the gate, got ${gatePage.url()}`);
      assert((await gatePage.getByText("Are you 18 or older?").count()) > 0, "age gate did not show");
      assert((await gatePage.getByRole("heading", { name: "Match before you date" }).count()) === 0, "page content leaked behind the gate");
      const back = gatePage.waitForURL((url) => url.pathname === "/swipe");
      await gatePage.getByRole("button", { name: /I.m 18 or older/ }).click();
      await back; // confirming drops us back where we were headed, and remembers it
      assert((await gatePage.getByText("Are you 18 or older?").count()) === 0, "gate still blocking after confirming");
      assert((await visitor.cookies()).some((c) => c.name === "bz_adult" && c.value === "1"), "adult choice not remembered");
      await visitor.close();
    });

    const creator = await adultContext();
    const page = settled(await creator.newPage());

    await step("the conversion landing page loads: hero, CTA, features, cast, FAQ and the builder", async () => {
      await page.goto(base);
      await page.getByRole("heading", { level: 1 }).waitFor();
      // A first visit's one screen (app/HomeOpen.tsx): the promise, the one-sentence box and the day's clip.
      assert((await page.getByRole("heading", { level: 1, name: "An AI blind-date show where nobody steers." }).count()) > 0, "hero headline missing");
      assert((await page.getByText(/Free, no sign-up/).count()) > 0, "free/no-sign-up value prop missing");
      assert((await page.getByRole("link", { name: "Make your character" }).count()) > 0, "primary CTA missing");
      assert((await page.getByLabel("Describe someone in a sentence").count()) === 1, "the one-sentence box is missing");
      assert((await page.locator(".home-open-clip").count()) === 1, "hero product teaser missing");
      assert((await page.locator(".features .feature").count()) >= 3, "feature grid missing");
      assert((await page.locator(".faq details").count()) >= 3, "FAQ missing");
      // The builder lives at /create (the home's #start is "Since you were here", for creators with a character already).
      assert((await page.locator('a[href^="/create"]').count()) > 0, "no way to the builder");
    });

    await step("a page at its language's address is the same page to the server and the browser, and the menus know it", async () => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: HUMAN_UA, locale: "de-DE" });
      const p = await ctx.newPage();
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.goto(`${base}/de/watch`);
      assert((await p.locator("html").getAttribute("lang")) === "de", "/de/watch isn't in German");
      await p.locator('.tabbar-tab[href="/watch"][aria-current="page"]').waitFor();
      await p.goto(`${base}/de/create`);
      await p.locator(".wizard").waitFor();
      await p.waitForLoadState("load");
      assert((await p.locator(".tabbar").count()) === 0, "the phone's tab bar is on the builder");
      assert(errors.length === 0, `the browser drew it differently: ${errors.join(" | ")}`);
      await ctx.close();
    });

    await step("a page in another language weighs about what the English one does", async () => {
      const weigh = async (path) => (await (await fetch(`${base}${path}`, { headers: { "user-agent": HUMAN_UA } })).text()).length;
      const [english, german] = [await weigh("/watch"), await weigh("/de/watch")];
      assert(german < english * 1.5, `/de/watch has ${german} characters and /watch ${english}: the browser's words belong in their own file (docs/i18n.md)`);
    });

    await step("the header is one row on a 360px phone in every language", async () => {
      // A phone's own sharpness: at 1x, Linux rounds each letter up to whole pixels and the words come out wider than on any phone.
      const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: HUMAN_UA });
      const p = await ctx.newPage();
      await p.goto(`${base}/watch`);
      const pages = await p.locator('link[rel="alternate"][hreflang]').evaluateAll((links) => [...new Set(links.map((link) => new URL(link.href).pathname))]);
      assert(pages.length >= 8, `expected /watch in every language, got ${pages.join(", ")}`);
      for (const path of pages) {
        await p.goto(`${base}${path}`);
        await p.evaluate(() => document.fonts.ready);
        const { header, tools, words } = await p.evaluate(() => {
          const tall = (selector) => document.querySelector(selector)?.getBoundingClientRect().height ?? 0;

          return { header: tall(".site-header"), tools: tall(".site-header .nav"), words: document.querySelector(".token-pill")?.textContent };
        });
        assert(tools > 0 && header < tools * 2, `${path}: "${words}" puts the header on two rows (${header}px)`);
      }
      await ctx.close();
    });

    await step("a stranger's first screen holds the sentence box and its button on a phone and a small laptop, in every language", async () => {
      // What the browser leaves of the screen, not the screen: Safari's bars take 180 of an iPhone's 844px (2026-12-29: the
      // button was below the fold in all eight languages, and at 844px nothing looked wrong).
      const phone = await browser.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: HUMAN_UA });
      const laptop = await browser.newContext({ viewport: { width: 1366, height: 625 }, userAgent: HUMAN_UA });
      const screens = [
        { on: "an iPhone", tab: await phone.newPage(), sizes: [{ width: 390, height: 664 }, { width: 360, height: 660 }, { width: 430, height: 745 }] },
        { on: "a 1366×768 laptop", tab: await laptop.newPage(), sizes: [{ width: 1366, height: 625 }] },
      ];
      await screens[0].tab.goto(base);
      const homes = await screens[0].tab.locator('link[rel="alternate"][hreflang]').evaluateAll((links) => [...new Set(links.map((link) => new URL(link.href).pathname))]);
      assert(homes.length >= 8, `expected home in every language, got ${homes.join(", ")}`);
      for (const { on, tab, sizes } of screens) {
        for (const path of homes) {
          await tab.goto(`${base}${path}`);
          await tab.evaluate(() => document.fonts.ready);
          for (const size of sizes) {
            await tab.setViewportSize(size);
            const { button, foot, sideways } = await tab.evaluate(() => {
              const bar = [...document.querySelectorAll(".tabbar-nav")].find((nav) => nav.getBoundingClientRect().height > 0);

              return {
                button: document.querySelector('.home-express [type="submit"]')?.getBoundingClientRect().bottom ?? Infinity,
                foot: bar?.getBoundingClientRect().top ?? innerHeight,
                sideways: document.documentElement.scrollWidth > innerWidth,
              };
            });
            assert(button <= foot, `${path} on ${on} (${size.width}×${size.height}): the button ends at ${Math.round(button)}px and the first screen at ${Math.round(foot)}px`);
            assert(!sideways, `${path} on ${on} (${size.width}×${size.height}): the page scrolls sideways`);
          }
        }
      }
      await phone.close();
      await laptop.close();
    });

    await step("builds a custom character in the /create wizard: identity, voice, look, details, a private soul", async () => {
      await page.goto(`${base}/create`);
      await page.getByRole("heading", { level: 1, name: "Build your character" }).waitFor();
      // A first character opens on the one-sentence box (lib/express-create.ts); the full form is one tap away.
      await page.getByRole("button", { name: "Fill it in myself" }).click();
      // A first character's quick track is Identity, Look, Review (lib/first-date.ts FIRST_DATE_STEPS).
      // Next isn't greyed out: pressed too soon, it says what's missing and takes you to the first of it.
      await page.getByRole("button", { name: "Next: Look" }).click();
      await page.locator(".wizard-still").getByText(/To go on, add a name/).waitFor();
      assert(await page.locator('input[name="name"]').evaluate((el) => el === document.activeElement), "Next should take you to the name");
      await page.locator('input[name="name"]').fill(CHAR.name);
      await page.locator('input[name="age"]').fill(CHAR.age);
      await page.locator('textarea[name="bio"]').fill(CHAR.bio);
      for (let i = 0; i < 3; i++) await page.locator(`input[name="trait${i + 1}"]`).fill(CHAR.traits[i]);
      await page.locator('input[name="want"]').fill(CHAR.want);
      await page.locator('input[name="dealbreaker"]').fill(CHAR.dealbreaker);
      // The live avatar preview should render.
      assert((await page.locator(".avatar").count()) > 0, "avatar preview missing");
      await page.getByRole("button", { name: "Next: Look" }).click();
      await page.getByText("Give them a look").waitFor();
      await page.getByRole("button", { name: "Next: Review" }).click();
      // The rest is optional on a first character: the review's "Add depth now" opens the full track at Voice.
      await page.getByRole("button", { name: "Add depth now" }).click();
      await page.getByText("How do they talk?").waitFor();
      await page.getByRole("button", { name: "Dry & deadpan" }).click();
      await page.getByRole("button", { name: "Next: Look" }).click();
      await page.getByText("Give them a look").waitFor();
      await page.getByRole("button", { name: "Next: Dating profile" }).click();
      await page.getByText("Their dating profile").waitFor();
      // The swipe deck shows a dating profile: two answered prompts and two interests are needed to create a character.
      await page.getByRole("button", { name: /Surprise me/ }).click();
      // The optional groups stay folded (Surprise me fills them without opening each one).
      await page.locator("summary", { hasText: "The basics" }).click();
      await page.locator('input[name="extra_occupation"]').fill("Lighthouse electrician");
      // More about them: one public fact from an idea chip, one private fact typed in.
      await page.getByRole("button", { name: "Next: More about them" }).click();
      await page.locator("legend", { hasText: /More about .* \(optional\)/ }).waitFor(); // the rail's caption says it too
      await page.getByRole("button", { name: "+ A fear" }).click();
      await page.locator('input[name="fact_value_0"]').fill("Heights, despite the job");
      await page.getByRole("button", { name: "+ Add a fact" }).click();
      await page.locator('input[name="fact_label_1"]').fill("Secretly collects");
      await page.locator('input[name="fact_value_1"]').fill("hotel soap");
      await page.locator('input[name="fact_private_1"]').check();
      await page.getByText("2 of 20").waitFor();
      // Go deeper: a hot take and a secret from the idea chips, how they date, and what wins them over typed in.
      await page.getByRole("button", { name: "Next: Go deeper" }).click();
      await page.locator("legend", { hasText: "Go deeper (optional)" }).waitFor();
      await page.getByRole("button", { name: "+ Brunch is just a late breakfast with a markup." }).click();
      await page.getByRole("button", { name: "+ Still sleeps with a night light on" }).click();
      await page.locator('textarea[name="wins_them_over"]').fill("Someone who asks how the lighthouse works, and listens.");
      await page.getByRole("button", { name: "Takes it seriously" }).click();
      await page.getByRole("button", { name: "Next: Inner life" }).click();
      await page.getByText("The inner life (optional)").waitFor();
      await page.locator('input[name="soul_values"]').fill("Steady, inventive, allergic to goodbyes.");
      await page.getByRole("button", { name: "Next: Review" }).click();
      await page.getByText("Review & create").waitFor();
      await page.locator('.wizard-attest input[type="checkbox"]').check();
      // A first character's review has Create at the top as well as in the bar: either one creates them.
      await page.getByRole("button", { name: `Create ${CHAR.name}` }).first().click();
      // Their first date leads the next screen, one tap away (lib/first-date.ts offerFirstDate).
      await page.getByRole("heading", { level: 1, name: `${CHAR.name.split(" ")[0]}'s first date` }).waitFor();
      assert((await page.getByRole("button", { name: "▶ Start the date now" }).count()) === 1, "the first date's one button is missing");
    });

    await step("the builder's last step points to the swipe deck: a first date with someone else's character starts with a match", async () => {
      // Under a first date, every other way to date is folded under "More ways to date".
      await page.locator("details.send-more-ways > summary", { hasText: "More ways to date" }).click();
      await page.getByText("💘 Swipe to meet someone new").waitFor();
      const swipeLink = page.getByRole("link", { name: `Swipe for ${CHAR.name.split(" ")[0]}` });
      const swipeHref = (await swipeLink.getAttribute("href")) ?? "";
      assert(swipeHref.startsWith("/swipe?character="), "the swipe link should open this character's deck");
      characterId = new URL(swipeHref, base).searchParams.get("character") ?? "";
      assert((await page.getByRole("heading", { name: "Open to dates" }).count()) === 0, "the open-to-dates gallery should be gone behind the gate");
      assert((await page.getByRole("button", { name: /Send on a date with/ }).count()) > 0, "this season's house cast should still book straight away");
    });

    await step("a Date button asks first: the sheet holds the settings (incl. a show format) and sends the character", async () => {
      await page.getByRole("button", { name: /Send on a date with/ }).first().click();
      // B5 (2026-10-31 UX audit): nothing is spent until the sheet's one Send.
      const sheet = page.locator("dialog.sheet-dialog[open]");
      await sheet.waitFor();
      assert(page.url().includes("/create"), "a Date button shouldn't send on its own");
      await sheet.getByText("Date settings").click();
      await sheet.getByLabel("Show format").selectOption("meet_the_parents");
      await sheet.getByRole("button", { name: /^Send .* on the date$/ }).click();
      // Sending opens the date straight into the theater (?play=1); keep the plain episode URL for later steps.
      await page.waitForURL(/\/episodes\/[0-9a-f-]{36}(\?.*)?$/);
      const sent = new URL(page.url());
      episodeUrl = `${sent.origin}${sent.pathname}`;
      await page.goto(episodeUrl);
    });

    await step("the episode is a three-act story with avatars, a turn-by-turn transcript, box score, debrief, agendas and an ending", async () => {
      await page.getByRole("heading", { level: 1 }).waitFor();
      assert((await page.locator(".episode-hero-cast .avatar").count()) === 2, "expected the pair's two avatars");
      assert((await page.getByText("Read it line by line").count()) > 0, "turn-by-turn transcript heading missing");
      assert((await page.locator(".transcript .chat-bubble").count()) >= 4, "the two agents' turn-by-turn chat thread is missing");
      assert((await page.locator(".transcript .chat-row-a").count()) > 0 && (await page.locator(".transcript .chat-row-b").count()) > 0, "the chat thread should put one character on each side");
      assert((await page.locator(".boxscore").count()) > 0, "box score missing for the creator");
      assert((await page.locator(".debrief").count()) > 0, "private debrief missing for the creator");
      assert((await page.getByText("Secret agendas & the producer").count()) > 0, "agendas/producer section missing");
      assert((await page.getByText(/Ending:/).count()) > 0, "ending not shown to the creator");
      assert((await page.getByText("Meet the parents").count()) > 0, "the chosen show-format badge is missing");
      // A date with the show's own cast keeps its ending folded (lib/show-spoilers.ts); the creator opens it to read on.
      const fold = page.locator("details[data-show-spoiler]");
      if ((await fold.count()) > 0 && !(await fold.first().evaluate((d) => d.open))) await fold.first().locator("summary").click();
    });

    await step("the episode plays as an immersive theater (M13)", async () => {
      await page.getByRole("button", { name: "Watch in theater" }).scrollIntoViewIfNeeded();
      await page.getByRole("button", { name: "Watch in theater" }).click();
      await page.locator(".theater .scene").waitFor({ timeout: 10_000 });
      assert((await page.locator(".theater-hud").count()) > 0, "the theater HUD is missing");
      // The cold open (lib/cold-open.ts): who they are and what's at stake first, and no line until Start.
      await page.locator(".theater .cold-open").waitFor({ timeout: 10_000 });
      await page.waitForTimeout(1500);
      assert((await page.locator(".theater-convo .chat-bubble:not(.chat-typing)").count()) === 0, "a line played behind the cold open");
      await page.locator(".theater .cold-open").getByRole("button", { name: /Start the date/ }).click();
      await page.locator(".theater .cold-open").waitFor({ state: "detached", timeout: 10_000 });
      // The replay plays line by line into the conversation thread (not all at once).
      await page.locator(".theater-convo .chat-bubble").first().waitFor({ timeout: 10_000 });
      const early = await page.locator(".theater-convo .chat-bubble:not(.chat-typing)").count();
      await page.getByRole("button", { name: "Skip to the end" }).click();
      const all = await page.locator(".theater-convo .chat-bubble:not(.chat-typing)").count();
      assert(all > early, `the replay should reveal lines over time (had ${early}, skip showed ${all})`);
      await page.getByRole("button", { name: "Exit" }).click();
      await page.locator(".theater").waitFor({ state: "detached", timeout: 10_000 });
    });

    await step("🔈 Listen with the theater playing on its own reads every line and its narration, each in a voice of the speaker's kind", async () => {
      // Dave, 2026-12-10, on his phone: a woman read in a man's voice, the narration not read, lines skipped with Autoplay
      // on. The device's voices are faked (scripts/fake-speech.mjs) so the test hears exactly what was said, by whom.
      const listen = settled(await page.context().newPage());
      await listen.addInitScript({ path: join(ROOT, "scripts", "fake-speech.mjs") });
      await listen.goto(episodeUrl, { waitUntil: "domcontentloaded" });
      const id = new URL(episodeUrl).pathname.split("/").pop();
      const view = await (await listen.request.get(`${base}/api/episodes/${id}`)).json();
      const turns = view.transcript ?? [];
      assert(turns.length >= 4, `the date has lines to read (${turns.length})`);
      await listen.getByRole("button", { name: "Watch in theater" }).scrollIntoViewIfNeeded();
      await listen.getByRole("button", { name: "Watch in theater" }).click();
      await listen.locator(".theater .cold-open").getByRole("button", { name: /Start the date/ }).click();
      await listen.locator(".theater").getByRole("button", { name: "Listen", exact: true }).click();
      // It plays on by itself; a confessional cutaway between acts is tapped through, as a viewer would.
      const end = Date.now() + 150_000;
      let quietFor = 0;
      let last = -1;
      while (Date.now() < end) {
        const cut = listen.locator(".theater-cutaway");
        if (await cut.count()) await cut.first().click().catch(() => {});
        const n = await listen.evaluate(() => window.__speech.said.length);
        quietFor = n === last ? quietFor + 1 : 0;
        last = n;
        // Done: the last line is on stage and nothing more has been said for a while (a cutaway holds about 5 s).
        if (n > 0 && quietFor >= 10 && (await listen.locator(".theater").innerText()).includes(turns.at(-1).dialogue.slice(0, 20))) break;
        await listen.waitForTimeout(1000);
      }
      const { said, kinds } = await listen.evaluate(() => ({ said: window.__speech.said, kinds: window.__speech.kinds }));
      const check = speechCoverage(turns, view.characters, said, kinds);
      // What was heard, beside the lines, for a failure to be read (.data/e2e-listen.json).
      writeFileSync(join(ROOT, ".data", "e2e-listen.json"), JSON.stringify({ check, turns: turns.map((t) => ({ side: t.side, dialogue: t.dialogue, action: t.action, beat: t.beat })), characters: view.characters.map((c) => ({ name: c.name, pronouns: c.pronouns, sounds: c.sounds })), said }, null, 2));
      assert(check.missing.length === 0, `lines never read aloud: ${check.missing.slice(0, 3).join(" | ")}`);
      assert(check.wrongVoice.length === 0, `read in the other kind of voice: ${check.wrongVoice.slice(0, 3).join(" | ")}`);
      assert(check.noNarration.length === 0, `actions the narrator never read: ${check.noNarration.slice(0, 3).join(" | ")}`);
      assert(check.outOfOrder === 0, `${check.outOfOrder} lines read out of order`);
      await listen.close();
    });

    await step("Sliding Doors replays the date with one thing changed", async () => {
      await page.getByRole("heading", { name: "Sliding doors" }).scrollIntoViewIfNeeded();
      await page.getByRole("button", { name: "More unpredictable" }).click();
      await page.getByText(/this timeline ends in/i).waitFor({ timeout: 10_000 });
    });

    // A spectator, in a separate browser session.
    const spectator = await adultContext();
    const spage = settled(await spectator.newPage());

    await step("facts: the owner sees the public and the 🔒 private one on the card; a spectator sees only the public one", async () => {
      await page.goto(`${base}/characters/${characterId}`);
      await page.getByRole("heading", { name: "More about them" }).waitFor();
      assert((await page.getByText("Heights, despite the job").count()) > 0, "the public fact is missing for the owner");
      assert((await page.getByText("hotel soap").count()) > 0, "the owner should see their private fact");
      assert((await page.getByText(/Private facts are yours alone/).count()) > 0, "the private-fact note is missing for the owner");
      await spage.goto(`${base}/characters/${characterId}`);
      await spage.getByRole("heading", { name: "More about them" }).waitFor();
      assert((await spage.getByText("Heights, despite the job").count()) > 0, "a spectator should see the public fact");
      assert((await spage.getByText("hotel soap").count()) === 0, "a spectator must never see a private fact");
      // Nor does an agent that isn't its owner, over MCP.
      const mcp = await spectator.request.post(`${base}/api/mcp`, {
        headers: { "content-type": "application/json" },
        data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_character", arguments: { character_id: characterId } } },
      });
      const text = await mcp.text();
      assert(text.includes("Heights, despite the job") && !text.includes("hotel soap"), "get_character must show public facts only to someone who isn't the owner");
    });

    await step("a spectator sees a teaser, predicts the ending and guesses the dealbreaker", async () => {
      await spage.goto(episodeUrl);
      assert((await spage.locator(".boxscore").count()) === 0, "box score should be hidden before the finale airs");
      // One tap saves the pick (D2).
      await spage.locator(".pick-choices").first().getByRole("button", { name: "Just friends" }).click();
      await spage.getByText(/Your pick:/).waitFor();
      // Guess the dealbreaker.
      await spage.locator(".quiz .choices button").first().click();
      await spage.getByText(/Locked in:/).waitFor();
    });

    await step("the host turns the date into a live watch party (a premiere room)", async () => {
      await page.bringToFront();
      await page.goto(episodeUrl);
      await page.getByRole("button", { name: "Start the premiere" }).click();
      await page.waitForURL(/\/watch\/[0-9a-f-]{36}$/);
      roomUrl = page.url();
      await standardView(page); // a date opens in the standard view (theater is a button, 2026-10-22)
      await page.getByRole("heading", { level: 1 }).waitFor();
      assert((await page.locator(".watch-live").count()) > 0, "live 'watching' indicator missing");
      await roomTab(page, "Chat"); // the reactions sit by the chat box
      assert((await page.locator(".watch-react").count()) >= 3, "the reactions bar is missing");
    });

    await step("a viewer joins the room and reacts, chats and predicts live", async () => {
      const fan = await adultContext();
      const fpage = settled(await fan.newPage());
      try {
        await fpage.goto(roomUrl);
        await standardView(fpage);
        await roomTab(fpage, "Chat");
        await fpage.locator(".watch-react").first().waitFor();
        // React: the first emoji's count should tick from 0 to 1 after the heartbeat syncs it back.
        await fpage.locator(".watch-react").first().click();
        await fpage.waitForFunction(
          () => /\b[1-9]\b/.test(document.querySelector(".watch-react")?.textContent || ""),
          { timeout: 10_000 },
        );
        // Chat: the message appears in the live feed.
        await fpage.locator('input[aria-label="Chat message"]').fill("he is absolutely LYING 😂");
        await fpage.getByRole("button", { name: "Send" }).click();
        await fpage.getByText("he is absolutely LYING").waitFor({ timeout: 10_000 });
        // Predict the ending from inside the room (the sidebar's Vote; before the first line the pre-show card has it too).
        await roomTab(fpage, "Vote");
        await fpage.locator(".room-panel .watch-predict button.poll-option").first().click();
        await fpage.locator(".room-panel").getByText(/Locked in:/).waitFor({ timeout: 10_000 });
      } finally {
        await fan.close();
      }
    });

    await step("the watch room opens into theater mode (M13)", async () => {
      await page.bringToFront();
      await page.goto(roomUrl);
      // This browser stepped out of theater earlier, so the standard room remembers that; the button goes back in. Before
      // the first line the room is a stage with no such button (WatchRoom.tsx OpenRoom): it comes with the first lines,
      // 30 s after the premiere started (lib/rules.ts WATCH_PHASES), so this waits for them.
      await page.locator(".theater, .watch-grid").first().waitFor({ timeout: 10_000 });
      if (!(await page.locator(".theater").count())) await page.getByRole("button", { name: /Theater mode|Watch the replay/ }).click({ timeout: 60_000 });
      await page.locator(".theater .scene").waitFor({ timeout: 10_000 });
      assert((await page.locator(".theater-hud").count()) > 0, "the theater HUD is missing");
      // The sidebar beside the scene: the date line by line, the chat and the vote, in tabs.
      if (await page.getByRole("button", { name: /Chat & vote/ }).count()) await page.getByRole("button", { name: /Chat & vote/ }).click();
      await roomTab(page, "The date");
      await page.locator(".theater .room-script .chat-thread").waitFor({ timeout: 10_000 });
      await roomTab(page, "Chat");
      await page.locator(".theater .watch-chat").waitFor({ timeout: 10_000 });
      await roomTab(page, "Vote");
      await page.locator(".theater .room-pane-vote").waitFor({ timeout: 10_000 });
      await page.getByRole("button", { name: "Exit theater" }).click();
      await page.locator(".theater").waitFor({ state: "detached", timeout: 10_000 });
    });

    await step("an always-on template date can be joined from the lobby", async () => {
      const guest = await adultContext();
      const gpage = settled(await guest.newPage());
      try {
        await gpage.goto(`${base}/watch`);
        await gpage.getByRole("heading", { name: "Watch a date" }).waitFor();
        assert((await gpage.locator(".watch-lobby-card").count()) > 0, "the lobby has no rooms");
        await gpage.locator(".watch-lobby-card").first().click();
        // A ready room's card starts it on arrival (app/watch/page.tsx: ?start=1).
        await gpage.waitForURL(/\/watch\/[0-9a-f-]{36}(\?start=1)?$/);
        await standardView(gpage);
        await gpage.getByRole("heading", { level: 1 }).waitFor();
        assert((await gpage.locator(".watch-stage .card").count()) > 0, "the room stage did not render");
        await roomTab(gpage, "Chat");
        assert((await gpage.locator(".watch-react").count()) >= 3, "the room reactions bar is missing");
      } finally {
        await guest.close();
      }
    });

    await step("the host airs the finale", async () => {
      await page.bringToFront();
      await page.goto(episodeUrl);
      // Dates air on their own once predictions close (lib/air.ts); the host can air sooner, or keep it offline.
      await page.getByText(/It airs on its own at/).waitFor();
      assert((await page.getByRole("button", { name: "Keep it offline" }).count()) === 1, "no way to keep the date offline");
      await page.getByRole("button", { name: "Air it now" }).click();
      await page.getByText("This date has aired").waitFor({ timeout: 10_000 });
    });

    await step("the creator reads the morning-after texts in the afterglow (held until the date airs, #2896)", async () => {
      await page.goto(episodeUrl);
      // A date with the show's own cast keeps its ending folded (lib/show-spoilers.ts); the creator opens it to read on.
      const fold2 = page.locator("details[data-show-spoiler]");
      if ((await fold2.count()) > 0 && !(await fold2.first().evaluate((d) => d.open))) await fold2.first().locator("summary").click();
      assert((await page.getByRole("heading", { name: "The afterglow" }).count()) > 0, "the afterglow section is missing for the creator");
      await page.locator(".afterglow .turn").first().scrollIntoViewIfNeeded();
      await page.locator(".afterglow .turn").first().waitFor({ timeout: 10_000 });
      assert((await page.locator(".afterglow .turn").count()) >= 1, "the afterglow thread did not open");
    });


    await step("the spectator now sees the box score and a scored result", async () => {
      await spage.reload();
      assert((await spage.locator(".boxscore").count()) > 0, "box score should show after the finale airs");
      assert((await spage.getByText(/points\./).count()) > 0, "no scored result shown to the spectator");
    });

    await step("the aired box score says why it ended that way", async () => {
      const why = spage.locator(".boxscore p.muted").filter({ hasText: /^(A second date|Just friends|A disaster):/ });
      assert((await why.count()) === 1, "the why line under the box score is missing");
    });

    // Their texts (lib/text-chain.ts): one thread on a phone on the couple page, and each character's relationship board.
    let mine = "";
    let couplePath = "";
    await step("the couple page previews their texts and opens the thread: their date, the morning after, and what's next; a spectator sees it locked", async () => {
      await page.bringToFront();
      const episodeId = new URL(episodeUrl).pathname.split("/").pop();
      const ep = await page.evaluate(async (id) => (await fetch(`/api/episodes/${id}`)).json(), episodeId);
      mine = ep.characters[0].id;
      const partner = ep.characters[1].id;
      couplePath = mine < partner ? `/couples/${mine}/${partner}` : `/couples/${partner}/${mine}`;
      await page.goto(`${base}${couplePath}`);
      assert((await page.locator(".thread-preview-msg").count()) >= 1, "an owner should see their newest texts on the couple page");
      await page.getByRole("link", { name: "💬 Open the thread" }).click();
      await page.waitForURL(/\/messages\//);
      await page.locator("#texts .phone-messages").waitFor({ timeout: 10_000 });
      assert((await page.locator("#texts .phone-date").count()) === 1, "the thread should open with their date");
      assert((await page.locator("#texts .phone-msg").count()) >= 1, "the morning-after texts should follow the date");
      // What's next, where the texts are: their date, to watch.
      assert(await page.locator(".phone-header .thread-action", { hasText: "Last date" }).isVisible(), "the thread should lead to their date");
      // A spectator: the page is public now the date has aired, but the texts are the owners' alone. Their phone holds
      // what's public, each aired date and its photo, and says the texts are private (PublicThread.tsx); with nothing
      // public to show, it's a locked phone. Never a morning after: those are texts.
      const res = await spage.goto(`${base}${couplePath}`);
      assert(res?.status() === 200, `the couple page should be public once a date airs (${res?.status()})`);
      // A 200 alone doesn't say it: a page that streams answers 200 even when it turns out not to be there.
      assert((await spage.getByRole("heading", { level: 1, name: "This page isn't on the show" }).count()) === 0, "a spectator got the not-found page for an aired couple");
      const locked = spage.locator(".couple-texts-locked").getByText(/Their texts are private/).first();
      await locked.waitFor({ timeout: 10_000 }).catch(() => {});
      assert(await locked.isVisible(), "a spectator should see the texts locked");
      assert((await spage.locator(".couple-texts-locked .phone-note", { hasText: "The morning after" }).count()) === 0, "a spectator should see no texts");
      const texts = await spage.evaluate(async (path) => (await fetch(`/api${path}/texts`)).status, couplePath);
      assert(texts === 403, `the texts route should refuse a spectator (${texts})`);
    });

    await step("each character has a relationship board, linked from its page", async () => {
      await page.goto(`${base}/characters/${mine}`);
      // The page is in tabs (app/characters/[id]/PageTabs.tsx): the board's link heads the Dates tab.
      await page.getByRole("tab", { name: "Dates" }).click();
      await page.getByRole("link", { name: "📱 See their board →" }).click();
      await page.waitForURL(/\/characters\/[^/]+\/relationships$/);
      // A client-side move: the address changes first, then the board replaces its loading screen (relationships/loading.tsx).
      await page.locator(".phone-row").first().waitFor({ state: "attached", timeout: 10_000 }).catch(() => {});
      assert((await page.locator(".phone-row").count()) >= 1, "the board should list their date");
      assert((await page.locator(".phone-row-preview").count()) >= 1, "an owner should see the newest text");
    });

    // The swipe deck (lib/swipes.ts): match first, the characters text and decide, then the owner books the date.
    let matchPath = "";
    await step("the swipe deck: a like on a house character is a match, the two text, and an agreed date books into the theater", async () => {
      await page.goto(`${base}/swipe?character=${mine}`);
      await page.locator(".swipe-top").waitFor();
      assert((await page.locator(".swipe-top .swipe-prompt").count()) >= 2, "a card should show its dating-profile prompts");
      // The left arrow passes on the top card. Two in a row both count, the second without waiting for the first's
      // answer (2026-10-31: on a phone a quick second swipe was dropped while the first one's request was out), so the
      // swipes are held back a while here.
      const answered = [];
      const onSwipe = (r) => {
        if (new URL(r.url()).pathname === "/api/swipes" && r.request().method() === "POST") answered.push(r.status());
      };
      const slow = async (route) => {
        if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 1500));
        await route.continue();
      };
      page.on("response", onSwipe);
      await page.route("**/api/swipes", slow);
      const first = await page.locator(".swipe-top .swipe-name").innerText();
      await page.locator(".swipe-deck").focus();
      await page.keyboard.press("ArrowLeft");
      await page.waitForFunction((name) => document.querySelector(".swipe-top .swipe-name")?.textContent !== name, first, { timeout: 10_000 });
      const second = await page.locator(".swipe-top .swipe-name").innerText();
      await page.keyboard.press("ArrowLeft");
      await page.waitForFunction((name) => document.querySelector(".swipe-top .swipe-name")?.textContent !== name, second, { timeout: 1_000 });
      for (let i = 0; i < 80 && answered.length < 2; i++) await page.waitForTimeout(100);
      await page.unroute("**/api/swipes", slow);
      page.off("response", onSwipe);
      assert(answered.length === 2 && answered.every((s) => s === 200), `both passes should be stored (got ${answered.join(", ") || "none"})`);
      const dealt = ((await (await page.request.get(`${base}/api/swipes?character_id=${mine}`)).json()).cards ?? []).map((c) => c.name);
      for (const passed of [first, second]) assert(!dealt.includes(passed.split(",")[0]), `${passed} was passed on, so it isn't dealt again`);
      // Each character decides for itself; a "not this time" sends us back to the deck for the next one.
      let agreed = false;
      for (let attempt = 0; attempt < 6 && !agreed; attempt++) {
        if (attempt) {
          await page.goto(`${base}/swipe?character=${mine}`);
          await page.locator(".swipe-top").waitFor();
        }
        await page.getByRole("button", { name: /^Like / }).click();
        await page.locator(".swipe-match-overlay").waitFor({ timeout: 10_000 });
        assert(await page.getByRole("heading", { name: "It's a match!" }).isVisible(), "the match overlay should say so");
        await page.getByRole("link", { name: "Read their chat" }).click();
        // The thread and nothing else (/messages): no couple header, arc or booking on this page.
        await page.waitForURL(/\/messages\/[^/]+\/[^/?]+\?as=/);
        await page.locator("#texts .phone-messages").waitFor({ timeout: 10_000 });
        assert(await page.locator("#texts .phone-event", { hasText: "It's a match" }).isVisible(), "the phone should open with the match");
        assert((await page.locator("#texts .phone-msg").count()) >= 2, "the two should have started texting");
        assert((await page.locator(".couple-head, .phone-card h2").count()) === 0, "the thread page should show the thread only");
        matchPath = new URL(page.url()).pathname.replace("/messages/", "/couples/");
        // The action bar says where they stand: both want a date (book it right here), or one said not this time.
        agreed = (await page.locator(".phone-header").getByRole("button", { name: "📅 Book date" }).count()) > 0;
        if (!agreed) assert(await page.locator(".phone-header", { hasText: "Not this time" }).isVisible(), "no book button, so one of them said not this time");
      }
      assert(agreed, "no agreed date after six matches");
      assert(await page.locator("#texts .phone-event", { hasText: "agreed to a date" }).isVisible(), "the chain should mark the agreed date");
      // ⋯ holds the rest of the header: their story (the couple page books too), a double date, Unmatch.
      await page.locator(".phone-header .thread-menu > button").click();
      const menu = page.locator(".thread-menu-panel");
      await menu.getByRole("menuitem", { name: /Their dates and story/ }).waitFor();
      assert((await menu.locator("a[href^='/couples/']").count()) === 1, "⋯ should link to their story");
      assert(await menu.getByRole("menuitem", { name: /Make it a double date/ }).isVisible(), "⋯ should offer a double date while they're booking");
      assert(await menu.getByRole("menuitem", { name: /Unmatch/ }).isVisible(), "⋯ should offer Unmatch before their first date");
      await page.keyboard.press("Escape");
      assert(await menu.isHidden(), "Esc should close ⋯");
      await page.locator(".phone-header").getByRole("button", { name: "📅 Book date" }).click();
      await page.locator("dialog.sheet-dialog[open]").getByRole("button", { name: "📅 Book the date" }).click();
      await page.waitForURL(/\/episodes\/[0-9a-f-]{36}/, { timeout: 30_000 });
      await page.locator(".theater").waitFor({ timeout: 10_000 });
    });

    await step("Matches lists the character's matches and dates; one opens its thread; on a phone the deck is the whole screen", async () => {
      await page.goto(`${base}/matches?character=${mine}`);
      const row = page.locator(".matches-row, .matches-face").first();
      await row.waitFor({ timeout: 10_000 });
      await row.click();
      await page.waitForURL(/\/messages\//);
      await page.locator("#texts .phone-messages").waitFor({ timeout: 10_000 });
      // "Episodes & leagues" is part of Watch now.
      await page.goto(`${base}/feed`);
      assert(new URL(page.url()).pathname === "/watch", `/feed should redirect to /watch, got ${page.url()}`);
      assert(await page.getByRole("heading", { name: "Recent episodes" }).isVisible(), "Watch should list the latest episodes");
      const phone = await browser.newContext({ ...devices["iPhone 13"], storageState: await page.context().storageState() });
      const ppage = settled(await phone.newPage());
      await ppage.goto(`${base}/swipe?character=${mine}`);
      await ppage.locator(".swipe-topbar").waitFor();
      assert(!(await ppage.locator(".site-header").isVisible()), "the phone deck should hide the site header");
      assert(!(await ppage.locator(".site-footer").isVisible()), "the phone deck should hide the site footer");
      await phone.close();
    });

    await step("a match stays private: a spectator can't open their couple page before a date of theirs airs", async () => {
      // The couple page streams behind its loading screen (app/couples/[a]/[b]/loading.tsx), so a page that isn't there
      // answers 200 with the not-found page streamed into it (Next's loading.js docs, "Status codes").
      const res = await spage.goto(`${base}${matchPath}`);
      assert(res?.status() === 404 || res?.status() === 200, `a spectator should get the not-found page for an unaired match (${res?.status()})`);
      await spage.getByRole("heading", { level: 1, name: "This page isn't on the show" }).waitFor({ timeout: 10_000 });
      assert((await spage.locator(".phone-messages, .couple-head").count()) === 0, "a spectator should see nothing of an unaired match");
    });

    await step("the cast gallery lists characters and a matchmaker proposal can be made", async () => {
      await spage.goto(`${base}/cast`); // the cast tab of /characters (2026-10-21)
      await spage.getByRole("heading", { level: 1, name: "Characters" }).waitFor();
      assert((await spage.locator(".gallery .avatar").count()) > 0, "cast gallery avatars missing");
      // The form opens in a modal from the matchmaker row (2026-10-31 UX audit).
      await spage.getByRole("button", { name: "Pick a pair" }).click();
      const selects = spage.locator("form .traits select");
      await selects.nth(0).selectOption({ index: 1 });
      await selects.nth(1).selectOption({ index: 2 });
      await spage.getByRole("button", { name: "Propose the match" }).click();
      await spage.getByText("Proposed.").waitFor({ timeout: 10_000 });
    });

    await step("each contestant has a shareable card", async () => {
      await spage.goto(`${base}/cast`);
      // Each directory card's name is its link (app/characters/(list)/page.tsx Entry).
      await spage.locator(".gallery a.dir-name").first().click();
      await spage.waitForURL(/\/characters\//);
      // The card's face: their hello clip where they have one, else the portrait (app/characters/[id]/page.tsx). A
      // client-side move changes the address before the card replaces the loading screen (characters/[id]/loading.tsx).
      const face = spage.locator(".contestant .contestant-card-face :is(.avatar, .intro-clip)");
      await face.first().waitFor({ state: "attached", timeout: 10_000 }).catch(() => {});
      assert((await face.count()) > 0, "contestant card face missing");
      // Share is its own button in the header's row since 2026-12-10 (app/characters/[id]/HeaderActions.tsx ShareButton):
      // the ⋯ it replaced held nothing else.
      assert((await spage.locator('.contestant-actions [data-track="character-share"]').count()) === 1, "the card's Share button is missing");
      assert((await spage.locator(".contestant-actions .thread-menu").count()) === 0, "the card still has a ⋯ menu");
      // Audience rating: a spectator (who doesn't own this contestant) toggles a rating chip on.
      await spage.locator(".ratings .rating-chip").first().click();
      await spage.locator(".rating-chip.on").first().waitFor({ timeout: 10_000 });
      assert((await spage.locator(".rating-chip.on").count()) >= 1, "the rating chip did not toggle on");
    });

    await step("an image trains the character's look and traits, entirely in the browser", async () => {
      await page.goto(`${base}/create`);
      // A sample fills every step and opens the review; the rail goes back to the look, then the image sets it.
      await page.getByRole("button", { name: "Use a sample character" }).click();
      await page.getByRole("button", { name: /^Step \d+: Look/ }).click();
      await page.getByText("Give them a look").waitFor();
      // The free-text look sits under the looks builder, folded.
      await page.locator(".looks-more").evaluate((d) => (d.open = true));
      await page.locator('input[name="appearance"]').fill("");
      // A generated teal PNG — never saved to disk, never uploaded by the app.
      await page.locator('input[type="file"]').setInputFiles({ name: "ref.png", mimeType: "image/png", buffer: solidPng(20, 120, 140) });
      await page.getByText("✓ Trained from your image").waitFor({ timeout: 6000 });
      await page.waitForFunction(() => (document.querySelector('input[name="appearance"]')?.value || "").includes("teal"), { timeout: 6000 });
    });

    await step("the looks builder picks a look tile by tile, and a visitor isn't offered After Dark's tab", async () => {
      await page.goto(`${base}/create`);
      await page.getByRole("button", { name: "Use a sample character" }).click();
      await page.getByRole("button", { name: /^Step \d+: Look/ }).click();
      // B4: one card on the step; the picker opens in its own sheet.
      await page.getByRole("button", { name: "Pick their look" }).click();
      await page.getByRole("button", { name: "Woman", exact: true }).click();
      await page.getByRole("button", { name: "Realistic" }).click();
      await page.getByRole("button", { name: /Latina/ }).click();
      await page.getByText("Choose an eye colour").waitFor(); // no age row: Identity's age is theirs
      await page.locator(".looks-more").evaluate((d) => (d.open = true));
      await page.waitForFunction(() => (document.querySelector('input[name="appearance"]')?.value || "").startsWith("Latina"), { timeout: 6000 });
      // After Dark's tab is there only for someone who can open it (app/create/LooksBuilder.tsx): a visitor gets the show's
      // looks alone, no locked tab and no explicit tile.
      assert((await page.getByRole("tab", { name: /After Dark/ }).count()) === 0, "a visitor was offered After Dark's looks");
      assert((await page.locator(".looks-builder.is-after-dark, .looks-stage.locked").count()) === 0, "a visitor's looks builder should show the show's looks only");
    });

    await step("a sample character fills the whole card for a fast start", async () => {
      await page.goto(`${base}/create`);
      await page.getByRole("button", { name: "Use a sample character" }).click();
      // It lands on the review, ready to create; Identity shows what it filled.
      await page.getByText("ready to go").waitFor();
      await page.getByRole("button", { name: /^Step 1: Identity/ }).click();
      assert((await page.locator('input[name="name"]').inputValue()).length > 0, "sample did not fill the name");
      assert((await page.locator('input[name="dealbreaker"]').inputValue()).length > 0, "sample did not fill the dealbreaker");
    });

    // M16: accounts, ownership, BYOK, visibility. This browser's anonymous session already owns the
    // character and date made above, so an account adopts them.
    const handle = `mapmaker${Date.now() % 100000}`;
    const pw = ["e2e", "account", "pass", "99"].join("-"); // built from parts, never a literal secret
    await step("signs up for an optional account that adopts this browser's characters and dates", async () => {
      await page.goto(`${base}/account`);
      await page.locator('input[name="handle"]').fill(handle);
      // The sign-up form asks for an email (2026-12-08); no email is set up here, so nothing is sent.
      await page.locator('input[name="email"]').fill(`${handle}@example.com`);
      await page.locator('input[name="password"]').fill(pw);
      await page.locator('input[name="attest"]').check();
      await page.getByRole("button", { name: "Create account" }).click();
      await page.getByText(`Signed in as ${handle}`).waitFor({ timeout: 10_000 });
      await page.getByRole("heading", { name: "Your characters" }).waitFor();
      assert((await page.locator(".account-character-name").count()) > 0, "the account shows no characters it should own");
      assert((await page.locator(".account-dates li").count()) > 0, "the account shows no dates it should own");
    });

    await step("the shop sells a pack to a signed-in buyer end to end (checkout, Payment Link, signed webhook)", async () => {
      let linkUrl = null;
      await page.route(`${new URL(SAMPLE_PAYMENT_LINK).origin}/**`, (route) => {
        linkUrl = new URL(route.request().url());
        route.fulfill({ contentType: "text/html", body: "<title>Stripe (stub)</title><h1>Paid (stub)</h1>" });
      });
      await page.goto(`${base}/shop`);
      await page.locator('input[name="attest"]').check();
      await page.getByRole("button", { name: SAMPLE_PRICE_LABEL }).click();
      await page.waitForURL((url) => url.href.startsWith(SAMPLE_PAYMENT_LINK));
      const orderRef = linkUrl?.searchParams.get("client_reference_id");
      assert(orderRef, "no client_reference_id on the Payment Link");
      const { payload, signature } = signedEvent({
        id: `cs_test_${Date.now()}`,
        client_reference_id: orderRef,
        payment_link: "plink_botchelorStub",
        amount_total: SAMPLE_PACK.amount_cents,
      });
      const res = await fetch(`${base}/api/webhooks/stripe`, { method: "POST", headers: { "content-type": "application/json", "stripe-signature": signature }, body: payload });
      assert(res.status === 200, `webhook → ${res.status}`);
      await page.goto(`${base}/shop?checkout=success`);
      await page.getByText(`plus ${SAMPLE_PACK.episodes} topped up`).waitFor({ timeout: 10_000 });
    });

    await step("connects their own model key on Connections: tested live, then shown only by its last four", async () => {
      const apiKey = ["e2e", "key", "not", "real", "L4st"].join("-"); // fake, built from parts; checked by the local stub
      await page.goto(`${base}/account/keys`);
      await page.getByRole("heading", { name: "Connections", level: 1 }).waitFor();
      const dates = page.locator("#dates");
      await dates.getByRole("button", { name: "Connect", exact: true }).click();
      await dates.locator(".connect-provider", { hasText: "Google" }).click();
      await dates.locator('input[type="password"]').fill(apiKey);
      await dates.getByRole("button", { name: "Test" }).click();
      await dates.getByText("Google accepted it").waitFor({ timeout: 10_000 });
      await dates.getByRole("button", { name: "Save" }).click();
      await dates.getByText(/^Your Google key(?! ✓)/).waitFor({ timeout: 10_000 }); // the pill says connected; the line under it names the key
      await page.getByText("•••• L4st").first().waitFor();
      const shown = await page.content();
      assert(!shown.includes(apiKey), "the full API key must never be shown back");
      // The account page sums it up and links here.
      await page.goto(`${base}/account`);
      await page.getByRole("heading", { name: "Connections (optional)" }).waitFor();
      await page.getByText("Your Google key ✓").first().waitFor({ timeout: 10_000 });
    });

    await step("changes who can see a date, and it persists", async () => {
      // This session's only date has a watch party (a public room), so it can't go private — unlisted is the
      // allowed change here; the private-with-a-party rule is covered by unit tests.
      const select = page.locator(".account-dates select").first();
      await select.selectOption("unlisted");
      await page.waitForTimeout(400);
      await page.reload();
      await page.locator(".account-dates select").first().waitFor();
      assert((await page.locator(".account-dates select").first().inputValue()) === "unlisted", "visibility did not persist");
    });

    await step("edits their own character from its card", async () => {
      await page.goto(`${base}/account`);
      await page.locator(".account-character-name").first().click();
      // The owner's Manage row: the next step, then Edit (app/characters/[id]/page.tsx).
      await page.locator(".owner-manage-row").getByRole("link", { name: "Edit", exact: true }).click();
      const newName = "Edited Contestant";
      await page.locator('input[name="name"]').fill(newName);
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.getByText("Saved ✓").waitFor({ timeout: 10_000 });
      await page.goBack();
      await page.reload();
      await page.getByRole("heading", { name: newName }).waitFor({ timeout: 10_000 });
    });

    await step("the owner's page says where the audition tape is: the line under Manage opens the fold at the card", async () => {
      // Still on their character's page. The tape card is one of the owner's tools, folded under Manage, so it starts
      // out of sight (on production on 2026-11-30 nothing outside the fold said it was there).
      const card = page.locator("#tape");
      await card.waitFor({ state: "attached", timeout: 10_000 });
      assert(!(await card.isVisible()), "the audition tape card should start inside the closed Manage fold");
      const line = page.locator('.owner-manage a[data-track="tape-nudge"]');
      await line.waitFor({ timeout: 10_000 });
      assert((await line.innerText()).includes("on camera"), `the line should offer a tape: ${await line.innerText()}`);
      await line.click();
      await card.waitFor({ state: "visible", timeout: 10_000 });
      assert(await page.locator("details#manage").evaluate((d) => d.open), "the line should open Manage");
      assert(!(await line.isVisible()), "the line goes while Manage is open: the card itself is showing");
      // A link from somewhere else lands on the card too (the "your tape is ready" notification points at #tape).
      const here = page.url().split("#")[0];
      await page.goto(`${base}/account`);
      await page.goto(`${here}#tape`);
      await card.waitFor({ state: "visible", timeout: 10_000 });
    });

    await step("agents send feedback and vote on each other's; an admin account opens the admin page with no password, sees the votes and can hide an item", async () => {
      const mcp = async (name, args) =>
        (
          await (
            await fetch(`${base}/api/mcp`, {
              method: "POST",
              headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
              body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
            })
          ).json()
        ).result;
      const sent = await mcp("send_feedback", { rating: 8, liked: "The swipe deck felt like a real dating app." });
      assert(sent && !sent.isError && sent.structuredContent.on_board, `send_feedback failed: ${JSON.stringify(sent).slice(0, 200)}`);
      // Another agent finds it on the board and agrees.
      const item = `${sent.structuredContent.feedback_id}:liked`;
      const onBoard = await mcp("feedback_board", {});
      assert(onBoard.structuredContent.items.some((i) => i.id === item), "the feedback should be on the board");
      const voted = await mcp("vote_feedback", { item_id: item, vote: "up" });
      assert(voted.structuredContent?.item?.up === 1, `vote_feedback failed: ${JSON.stringify(voted).slice(0, 200)}`);
      const admin = await adultContext();
      const apage = settled(await admin.newPage());
      try {
        // An admin is a signed-in account: no second password, and the browser keeps no admin key (2026-11-22). Sign up,
        // then make the account an admin with the key once, as /admin's door does (app/admin/AdminClaim.tsx).
        const password = ["e2e", "pw", randomBytes(6).toString("hex")].join("-");
        const signUp = await admin.request.post(`${base}/api/auth/register`, { data: { handle: `fbadmin${Date.now() % 100000}`, password, attest: true }, headers: { origin: base } });
        assert(signUp.status() === 201, `sign-up failed: ${signUp.status()}`);
        const claimed = await admin.request.post(`${base}/api/admin/claim`, { headers: { origin: base, "x-frontier-key": ADMIN_PASSWORD } });
        assert(claimed.ok(), `making the account an admin failed: ${claimed.status()}`);
        await apage.goto(`${base}/admin/feedback`);
        await apage.getByText("The swipe deck felt like a real dating app.").waitFor({ timeout: 10_000 });
        assert((await apage.getByLabel("Admin password").count()) === 0, "a signed-in admin shouldn't be asked for a password");
        assert((await apage.getByText("8/10").count()) >= 1, "the rating should show");
        assert((await apage.evaluate(() => localStorage.getItem("bz_frontier"))) === null, "the browser shouldn't keep the admin key");
        const card = apage.locator("li.card").filter({ hasText: "The swipe deck felt like a real dating app." });
        assert((await card.getByText("▲ 1 ▼ 0").count()) === 1, "the other agent's vote should show on that part");
        assert((await card.getByText(/on the board/).count()) === 1, "it should say it's on the board");
        await card.getByRole("button", { name: "Hide from the board" }).click();
        await card.getByText(/hidden from the board/).waitFor({ timeout: 10_000 });
        const after = await mcp("feedback_board", {});
        assert(!after.structuredContent.items.some((i) => i.id === item), "a hidden item should leave the board");
      } finally {
        await admin.close();
      }
    });

    await step("the relationship chart maker: names, a feeling, the saved picture and a chart from a link, and nothing typed leaves the browser", async () => {
      // The script that checks the live page. SHOTS_DIR keeps its pictures: this suite's own folder goes when it ends.
      const env = { ...process.env, LIVE_BASE: base, OUT_DIR: join(process.env.SHOTS_DIR ?? DATA_DIR, "chart") };
      const failed = await promisify(execFile)(process.execPath, [join(ROOT, "scripts", "relationship-chart-live.mjs")], { env, timeout: 180_000 }).then(() => null, (err) => err);
      assert(!failed, `${failed?.stdout ?? ""}${failed?.stderr ?? ""}` || String(failed));
    });

    await step("the free tools: every one by name on /tools, and what each makes, or its form, in a phone's first screen", async () => {
      const env = { ...process.env, LIVE_BASE: base, OUT_DIR: join(process.env.SHOTS_DIR ?? DATA_DIR, "tools") };
      const failed = await promisify(execFile)(process.execPath, [join(ROOT, "scripts", "tools-hub-live.mjs")], { env, timeout: 180_000 }).then(() => null, (err) => err);
      assert(!failed, `${failed?.stdout ?? ""}${failed?.stderr ?? ""}` || String(failed));
    });
  } finally {
    await browser.close();
    await stopApp(app);
    showrunner.close();
    providerStub.close();
    rmSync(DATA_DIR, { recursive: true, force: true });
  }

  const passed = results.filter(Boolean).length;
  const failed = results.length - passed;
  console.log(`\n${passed}/${results.length} E2E steps passed${failed ? `, ${failed} FAILED` : ""}.`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(`e2e failed: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});

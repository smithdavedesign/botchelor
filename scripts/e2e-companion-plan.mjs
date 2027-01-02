#!/usr/bin/env node
/**
 * npm run e2e:companion-plan: companions open to everyone with the Companion Plan (lib/companion-plan.ts,
 * lib/paid-plans.ts; docs/companions.md) in a real browser, against the production build with a local stub for the model:
 *
 *   a signed-out visitor sees the cast, the free counts and the price, and may try it before making an account, with the
 *   button for it in the first screen of a phone and of a laptop, there and on a character's page, in every language, and
 *   finds somebody by typing their name → a first visitor's tap on Text asks their age right there and opens the
 *   conversation → somebody from another app says who their character is and where the two left off, and the character
 *   texts first → a guest says yes to a text
 *   tomorrow evening, gives an address at the wall and talks on, and the link in the email opens the chat on another
 *   device, signed in, while the first one is told where it went and gets back in with "Email me a link" → a
 *   signed-in person opens a companion and talks; the free replies left show under the box → when they're gone the box gives way to the plan →
 *   the plan page says the price and the renewal, Subscribe waits for both boxes and goes to the Payment Link with a
 *   random checkout id → Stripe's signed webhook starts the plan: no limit, the plan page and the account page say so →
 *   a cancel keeps it to the period's end. The same on a phone, with no sideways scroll.
 *
 * Exits non-zero if any step fails. Set CHROMIUM_PATH; SKIP_BUILD=1 reuses the last build; SHOTS=1 writes the
 * screenshots to docs/screenshots/ (else .data/e2e-companion-plan/). Never calls Stripe: the link is caught in the browser.
 * Never sends an email: the sender's address is answered by the same stub (scripts/e2e-provider-redirect.mjs).
 */
import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { faintWords } from "./contrast.mjs";
import { BIG_PHONE, firstScreen, LAPTOP, PHONE, siteLanguages, SMALL_PHONE } from "./first-screen.mjs";
import { appEnv, build, CAST, client, freePort, persona, ROOT, startApp, startShowrunner, stopApp } from "./harness.mjs";

const DATA_DIR = join(ROOT, ".data", "e2e-companion-plan");
const SHOTS_DIR = process.env.SHOTS ? join(ROOT, "docs", "screenshots") : DATA_DIR;
const LINK = "https://buy.stripe.com/e2e_companion_plan";
const PORTAL = "https://billing.stripe.com/p/login/e2e";
const SECRET = ["whsec", "e2eplan".repeat(5)].join("_");
const FREE = 3;
/** A guest's replies before the wall: two, so one browser step reaches it. */
const GUEST_FREE = 2;
const PASSWORD = "a-long-e2e-password-1";
/** An ordinary phone's: known bots (a headless browser among them) skip the 18+ question on purpose (lib/bots.ts). */
const PHONE_AGENT = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
/** An ordinary laptop's, for the same reason: a link by email is never pressed for a bot (lib/email-links.ts LINK_PEOPLE_ONLY). */
const LAPTOP_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const results = [];

/** Where a page was and what it said, for a failed step's report (the run is on GitHub, where nobody sees the browser). */
async function seen(p) {
  try {
    const text = (await p.locator("body").innerText({ timeout: 2_000 })).replace(/\s+/g, " ").trim();
    return `${p.url()}: ${text.slice(0, 700)}`;
  } catch {
    return null;
  }
}
/** The newest page of a context as it closed (a step's own contexts close before its failure is reported). */
let lastSeen = null;
/** Pages still open when a step fails. */
const openPages = new Set();

async function step(name, fn) {
  lastSeen = null;
  try {
    await fn();
    results.push(true);
    console.log(`  ✓ ${name}`);
  } catch (err) {
    results.push(false);
    console.log(`  ✗ ${name}\n      ${err instanceof Error ? err.message : err}`);
    const pages = [...openPages].filter((p) => !p.isClosed());
    const views = pages.length ? await Promise.all(pages.map(seen)) : [lastSeen];
    for (const v of views.filter(Boolean)) console.log(`      the page: ${v}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

/** The emails the app sent, as the sender's stand-in got them. */
const emails = [];

/** The newest email to an address, once it has come: it's sent after the answer that asked for it. */
async function emailTo(address) {
  for (let i = 0; i < 100; i++) {
    const found = emails.findLast((m) => m.to?.[0] === address);
    if (found) return found;
    await new Promise((ok) => setTimeout(ok, 100));
  }
  throw new Error(`no email to ${address} (sent: ${JSON.stringify(emails.map((m) => [m.to, m.subject]))})`);
}

/** The show's own stand-in for the model (scripts/harness.mjs), which writes dates: it answers while one is filmed. */
let filming = null;

/** The model's stand-in: the crisis check says no, a reply is one JSON message. It's the email sender's stand-in too. */
function startStub() {
  const srv = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", async () => {
      if (filming) {
        const written = await fetch(`${filming}${req.url}`, { method: "POST", body });
        res.writeHead(written.status, { "content-type": "application/json" });
        return res.end(await written.text());
      }
      if (req.url?.startsWith("/emails")) {
        emails.push(JSON.parse(body));
        res.writeHead(200, { "content-type": "application/json" });
        return res.end(JSON.stringify({ id: `e2e-email-${emails.length}` }));
      }
      let content = "{}";
      try {
        const system = JSON.parse(body).messages[0]?.content ?? "";
        if (system.startsWith("You check one message")) content = JSON.stringify({ risk: false });
        else if (system.startsWith("You are ") && system.includes("Botchelor")) content = JSON.stringify({ messages: ["Tell me more, I'm listening."] });
      } catch {
        // The empty object.
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ id: "stub", object: "chat.completion", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }] }));
    });
  });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok(srv)));
}

/** A Stripe event as Stripe signs it (v1 = HMAC-SHA256 over `${t}.${body}`). */
function signed(event) {
  const body = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  return { body, signature: `t=${t},v1=${createHmac("sha256", SECRET).update(`${t}.${body}`).digest("hex")}` };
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
    LLM_API_KEY: "local-stub-companion",
    LLM_MODEL: "stub-companion",
    COMPANION_OPEN: "1",
    COMPANION_FREE_PER_DAY: String(FREE),
    COMPANION_GUEST_REPLIES: String(GUEST_FREE),
    COMPANION_PLAN_LINK: LINK,
    STRIPE_PLANS_WEBHOOK_SECRET: SECRET,
    STRIPE_PORTAL_LINK: PORTAL,
    // Email is set up, and what it sends goes to the stub (the way back's link is read from there).
    RESEND_API_KEY: ["re", "e2e", "stub"].join("_"),
    E2E_PROVIDER_STUB: `http://127.0.0.1:${stub.address().port}`,
    NODE_OPTIONS: `--import ${pathToFileURL(join(ROOT, "scripts/e2e-provider-redirect.mjs")).href}`,
  });
  const port = await freePort();
  // An email's links name the site's own address.
  env.SITE_URL = `http://localhost:${port}`;
  const app = await startApp(port, env);
  const base = app.base;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const watched = (ctx) => {
    ctx.on("page", (p) => {
      openPages.add(p);
      p.on("close", () => openPages.delete(p));
    });
    const close = ctx.close.bind(ctx);
    ctx.close = async () => {
      const p = ctx.pages().at(-1);
      if (p) lastSeen = await seen(p);
      return close();
    };
    return ctx;
  };
  const adultContext = async (opts = {}) => {
    const ctx = watched(await browser.newContext({ viewport: { width: 1280, height: 900 }, ...opts }));
    await ctx.addCookies([{ name: "bz_adult", value: "1", url: base }]);
    return ctx;
  };
  /** Something on the page answers: React has it. A tap or a key before that is lost. */
  const answers = (page, selector) => page.waitForFunction((s) => Object.keys(document.querySelector(s) ?? {}).some((key) => key.startsWith("__reactProps")), selector, { timeout: 15_000 });
  const shot = async (page, name) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(SHOTS_DIR, `${name}.png`) });
  };

  let me = null;
  let page = null;
  let threadPath = "";
  const handle = `planner${Date.now() % 1e6}`;
  let checkoutId = null;
  const composer = () => page.getByRole("textbox", { name: "Your message" });
  const send = async (text) => {
    await composer().fill(text);
    await composer().press("Enter");
  };
  const replies = () => page.locator(".companion-thread .chat-row-a .chat-bubble", { hasText: "Tell me more" });

  try {
    // One of the cast has a date to tell about, so somebody is texting at the top of /companion, as on the live site
    // (lib/companion-preview.ts). Before anybody asks for the page: it keeps who's there for ten minutes.
    filming = `http://127.0.0.1:${showrunner.address().port}`;
    const [call, maker] = [client(base), persona()];
    const { id: theirs } = await call("/api/characters", { ...CAST[0], attest: true, keep_name: true }, maker);
    const date = await call("/api/episodes", { character_id: theirs, partner_id: "house-nell" }, maker);
    await call(`/api/episodes/${date.id}/reveal`, {}, maker);
    filming = null;

    // A visitor tries it before making an account (app/companion/(list)/page.tsx, lib/companion-shared.ts: a few free
    // replies on a signed identity), so the page offers Talk at once and says what an account and the plan add.
    await step("a signed-out visitor sees the cast, the free counts and the price, and may try it without an account", async () => {
      const ctx = await adultContext();
      try {
        const p = await ctx.newPage();
        const res = await p.goto(`${base}/companion`);
        assert(res.status() === 200, `/companion should open for a visitor (HTTP ${res.status()})`);
        const note = p.locator("#companion-cta .companion-cta-note", { hasText: "Try it now, no account needed" });
        await note.waitFor({ timeout: 10_000 });
        assert(/\d+ free replies?\b/.test(await note.innerText()), `the guest's free replies are counted (${await note.innerText()})`);
        const line = p.locator(".companion-plan-line");
        const said = (await line.innerText()).replace(/\s+/g, " ");
        assert(said.includes(`${FREE} replies a day across every companion`), `a free account's ${FREE} a day is said (${said})`);
        assert(said.includes("The Companion Plan has no daily limit: a 1-day free trial, then $9.99 a month."), `the plan's trial and price are said (${said})`);
        assert((await line.getByRole("link", { name: "A free account" }).count()) === 1, "a link to make a free account");
        assert((await p.locator("#companion-cta").getByRole("button", { name: /^Talk to / }).count()) === 1, "a Talk to … button to try it now");
        await p.locator(".companion-plan-band").getByRole("link", { name: "See the plan" }).waitFor();
        assert((await p.locator(".companion-tile").count()) > 0, "the cast is shown");
        // Companions is the header's door (app/Nav.tsx, the 2026-12-08 site frame), current on its own page.
        assert((await p.locator('nav a[href="/companion"][aria-current="page"]').count()) > 0, "the Companions door is current on the companions' page");
        await shot(p, "companion-signed-out-desktop");
      } finally {
        await ctx.close();
      }
    });

    // The button either page is for, before anybody scrolls (2026-12-29: "Talk to Nell" sat two phone screens down here and
    // "Text" one and a half on a character's page, both below a laptop's first screen too).
    await step("the button that starts a conversation is in the first screen of /companion and of a character's page, in every language", async () => {
      for (const { on, options, sizes } of [
        { on: "a phone", options: { viewport: PHONE, isMobile: true, hasTouch: true, userAgent: PHONE_AGENT }, sizes: [PHONE, SMALL_PHONE, BIG_PHONE] },
        { on: "a laptop", options: { viewport: LAPTOP, userAgent: LAPTOP_AGENT }, sizes: [LAPTOP] },
      ]) {
        const ctx = await adultContext(options);
        try {
          const p = await ctx.newPage();
          const languages = await siteLanguages(p, base);
          assert(languages.length === 8, `expected home in eight languages, got ${languages.join(", ")}`);
          const pages = [
            { path: "/companion", button: ".companion-phone #companion-cta .button", around: ".companion-phone-screen" },
            { path: "/characters/house-nell", button: "#character-actions > .button", around: "#character-actions" },
          ];
          for (const language of languages) {
            await ctx.addCookies([{ name: "bz_lang", value: language, url: base }]);
            for (const { path, button } of pages) {
              await p.goto(`${base}${path}`);
              for (const size of sizes) {
                await p.setViewportSize(size);
                const { ends, foot, sideways, fits } = await firstScreen(p, [button]);
                assert(fits, `${path} in ${language} on ${on} (${size.width}×${size.height}): the button ends at ${ends}px and the first screen at ${foot}px${sideways ? ", and it scrolls sideways" : ""}`);
              }
              if (language === "en" || language === "fr") await shot(p, `first-screen${path.replaceAll("/", "-")}-${language}-${on.split(" ")[1]}`);
            }
          }

          // Somebody who hasn't said they're 18 is asked right under the button they pressed. That has to be on the screen (on
          // a character's page it opened behind the phone's tab bar) and readable (in the phone, a light card on a dark
          // set, words took the set's white twice). In German, the longest, on the smallest screen.
          await ctx.addCookies([{ name: "bz_lang", value: "de", url: base }]);
          await p.setViewportSize(sizes[1] ?? sizes[0]);

          for (const { path, button, around } of pages) {
            await ctx.addCookies([{ name: "bz_adult", value: "1", url: base }]);
            await p.goto(`${base}${path}`);
            await answers(p, button);
            await ctx.clearCookies({ name: "bz_adult" });
            await p.locator(button).click();
            const { ends, foot, fits } = await firstScreen(p, [`${around} .talk-note button`]);
            assert(fits, `${path} on ${on}: the answer to "are you 18?" ends at ${ends}px and the screen at ${foot}px`);

            for (const colorScheme of ["light", "dark"]) {
              await p.emulateMedia({ colorScheme });
              await shot(p, `asks-18${path.replaceAll("/", "-")}-${colorScheme}-${on.split(" ")[1]}`);
              const faint = await faintWords(p, around);
              assert(!faint.length, `hard to read on ${path} on ${on}, ${colorScheme}: ${faint.join(", ")}`);
            }
          }
        } finally {
          await ctx.close();
        }
      }
    });

    // What narrows the list lives in the address and the server answers it (app/companion/CompanionBrowser.tsx), so the
    // page has everybody to look through and the browser only who it shows.
    await step("the list answers a search as it's typed, keeps every pick in the address, and gives everybody back", async () => {
      const ctx = await adultContext({ viewport: LAPTOP, userAgent: LAPTOP_AGENT });

      try {
        const p = await ctx.newPage();
        const box = p.getByRole("searchbox", { name: "Search companions" });
        const tiles = p.locator(".companion-tile");
        const shows = (n) => p.waitForFunction((count) => document.querySelectorAll(".companion-tile").length === count, n, { timeout: 10_000 });
        await p.goto(`${base}/companion`);
        await tiles.nth(1).waitFor({ timeout: 10_000 });
        // Whoever is texting at the top has started to, so the page answers: a key before that is lost.
        await p.locator(".companion-phone .chat-typing").first().waitFor({ timeout: 15_000 });
        const everybody = await tiles.count();

        // The loading screen is for arriving, never for a pick: watched for from here on.
        await p.evaluate(() => {
          const look = () => {
            if (document.querySelector(".page-skeleton")) document.documentElement.dataset.blinked = "1";
          };

          new MutationObserver(look).observe(document.body, { childList: true, subtree: true });
        });

        await box.pressSequentially("juniper", { delay: 50 });
        await p.waitForURL(`${base}/companion?q=juniper`, { timeout: 10_000 });
        await shows(1);
        await shot(p, "companion-search");
        assert((await tiles.innerText()).includes("Juniper"), "the one found is the one named");
        assert(await box.evaluate((el) => el === document.activeElement && el.value === "juniper"), "the box keeps its words and the keyboard while the list answers");

        await box.pressSequentially(" on the moon", { delay: 50 });
        await p.getByText("Nobody matches that").waitFor({ timeout: 10_000 });
        await p.locator(".empty-state").getByRole("button", { name: "Clear filters" }).click();
        await p.waitForURL(`${base}/companion`, { timeout: 10_000 });
        await shows(everybody);
        assert((await box.inputValue()) === "", "Clear empties the box too");
        assert((await p.evaluate(() => document.activeElement?.id)) === "companion-cast", "Clear goes with the filters, and the keyboard goes on to the list");

        // Without a connection a pick says so and leaves the page as it is, never the browser's own error page.
        await ctx.setOffline(true);
        await p.getByRole("combobox", { name: "Sort" }).selectOption({ label: "Sort: A to Z" });
        await p.locator(".companion-filters").getByRole("alert").getByText("Check your connection").waitFor({ timeout: 5_000 });
        assert(p.url() === `${base}/companion` && (await tiles.count()) === everybody, "a pick that can't load changes nothing");
        assert((await p.getByRole("combobox", { name: "Sort" }).inputValue()) !== "az", "and its menu goes back");
        await ctx.setOffline(false);

        // Two picks, one on top of the other. (No "who" pills here: a new database has only the cast, all on the show.)
        const pronouns = p.getByRole("combobox", { name: "Pronouns" });
        const twoPicks = `${base}/companion?pronouns=she%2Fher&sort=az`;
        await pronouns.scrollIntoViewIfNeeded();
        const top = await p.evaluate(() => scrollY);
        await pronouns.selectOption({ label: "She/her" });
        await p.waitForFunction((n) => document.querySelectorAll(".companion-tile").length < n, everybody, { timeout: 10_000 });
        const women = await tiles.count();
        assert(top > 0 && (await p.evaluate((was) => scrollY === Math.min(was, document.documentElement.scrollHeight - innerHeight), top)), "a pick doesn't move the page");
        await p.getByRole("combobox", { name: "Sort" }).selectOption({ label: "Sort: A to Z" });
        await p.waitForURL(twoPicks, { timeout: 10_000 });
        await p.waitForFunction(() => {
          const names = [...document.querySelectorAll(".companion-tile-who strong")].map((el) => el.textContent);

          return names.every((name, i) => i === 0 || names[i - 1].localeCompare(name) <= 0);
        }, null, { timeout: 10_000 });
        assert((await tiles.count()) === women && (await pronouns.inputValue()) === "she/her", "the second pick keeps the first");
        assert(!(await p.evaluate(() => document.documentElement.dataset.blinked)), "no pick puts the loading screen up");
        // Whoever is texting at the top types it once: what a pick brings back doesn't start them over.
        await p.waitForFunction(() => document.querySelector(".companion-phone-msg") && !document.querySelector(".companion-phone-msg:not(.is-said)"), null, { timeout: 10_000 });

        // A reload and Back come back to the same people; the page's own link starts over, words just typed included.
        await p.reload();
        await shows(women);
        await p.locator('a[href="/companion/plan"]').first().click();
        await p.waitForURL(`${base}/companion/plan`, { timeout: 15_000 });
        await p.goBack();
        await p.waitForURL(twoPicks, { timeout: 10_000 });
        await shows(women);
        await box.fill("juniper");
        await p.locator('.segmented-tab[href="/companion"]').click();
        await p.waitForURL(`${base}/companion`, { timeout: 10_000 });
        await shows(everybody);
        await p.waitForFunction(() => document.querySelector('input[name="q"]').value === "", null, { timeout: 5_000 });
        assert((await pronouns.inputValue()) === "any", "the menus start over too");
      } finally {
        await ctx.close();
      }
    });

    // The cast's page opens without the 18+ question (proxy.ts), so a first visitor's tap on Text is where it's asked
    // (app/companion/TalkButton.tsx, 2026-12-27: it used to end there, in red, with nothing to press).
    await step("a first visitor taps Text, says they're 18 or older right there, and is in the conversation", async () => {
      const ctx = watched(await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: PHONE_AGENT }));
      try {
        const p = await ctx.newPage();
        await p.goto(`${base}/characters`);
        const text = p.getByRole("button", { name: /^Text / }).first();
        await text.click();
        const yes = p.getByRole("button", { name: "Yes, I'm 18 or older" });
        await yes.waitFor({ timeout: 10_000 });
        await p.getByText(/^Before you text .+: are you 18 or older\?$/).waitFor();
        assert(await yes.evaluate((el) => el === document.activeElement), "the answer should have the keyboard");
        assert((await p.locator(".error").count()) === 0, "the question isn't an error");
        assert(!(await ctx.cookies()).some((c) => c.name === "bz_adult"), "nobody has answered yet");
        const wide = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert(wide <= 1, `the question pushes the page sideways by ${wide}px`);
        await shot(p, "companion-text-age-phone");
        await yes.click();
        await p.waitForURL((u) => /^\/companion\/[^/]+$/.test(u.pathname), { timeout: 20_000 });
        await p.getByRole("textbox", { name: "Your message" }).waitFor({ timeout: 10_000 });
      } finally {
        await ctx.close();
      }
    });

    // The paste box /import leads with (app/import/PasteFirst.tsx, lib/import-paste.ts; 2027-01-02): read on the page,
    // into the short form's boxes.
    await step("somebody with a card in hand pastes it first and the boxes under it fill; a chat pasted after it says where they left off", async () => {
      const ctx = watched(await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: PHONE_AGENT }));

      try {
        const p = await ctx.newPage();
        const asked = [];
        p.on("request", (r) => r.method() !== "GET" && /\/api\/characters/.test(r.url()) && asked.push(r.url()));
        await p.goto(`${base}/import`);
        const paste = p.getByLabel("Paste a card, a description or a whole chat");
        const fill = p.getByRole("button", { name: "Fill in the boxes" });
        // It leads: above the form's first box, and whole on a phone's first screen with its button.
        const [top, button, first] = [await paste.boundingBox(), await fill.boundingBox(), await p.getByLabel("Their name").boundingBox()];
        assert(top && button && first && top.y < first.y && button.y < first.y && button.y + button.height <= 844, `the paste box isn't first on the first screen (box ${top?.y}, button ${button?.y}, name ${first?.y})`);
        // Pressed with nothing in it, it asks for nothing and stays put.
        await fill.click();
        assert((await p.getByText("From what you pasted.").count()) === 0, "an empty paste filled the boxes");
        await paste.fill(JSON.stringify({ spec: "chara_card_v2", data: { name: "Orsolya Quill", description: "Runs a night bakery. Pretends not to like anybody.", first_mes: "You're late." } }));
        await fill.click();
        await p.getByText("From what you pasted. Read it over, then press “Have them text me” at the end. Nothing has been sent yet.").waitFor({ timeout: 10_000 });
        assert((await p.getByLabel("Their name").inputValue()) === "Orsolya Quill", `the card's name isn't in its box: ${await p.getByLabel("Their name").inputValue()}`);
        assert((await p.getByLabel("Who are they?").inputValue()).includes("night bakery"), "the card's description isn't under Who are they?");
        assert((await p.getByLabel("Where did you two leave off?").inputValue()) === "", "a card said where they left off");
        // A chat after it: its end goes where they left off, and who they are stays.
        await paste.fill(["Orsolya: You're late.", "You: The bus.", "Orsolya: The bus has a clock on it.", "You: You burned the last tray.", "Orsolya: The oven did that.", "You: You owe me a croissant."].join("\n"));
        await fill.click();
        await p.waitForFunction(() => document.querySelector("#bring-left_off")?.value.endsWith("You: You owe me a croissant."), null, { timeout: 10_000 });
        assert((await p.getByLabel("Who are they?").inputValue()).includes("night bakery"), "a chat pasted after a card wiped who they are");
        assert((await p.getByLabel("Their name").inputValue()) === "Orsolya Quill", `the chat's short name took the card's place: ${await p.getByLabel("Their name").inputValue()}`);
        const wide = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert(wide <= 1, `the page is pushed sideways by ${wide}px`);
        // All of it on the page: nothing was sent.
        assert(asked.length === 0, `pasting sent something: ${asked.join(", ")}`);
        await shot(p, "import-paste-filled-phone");
        // As it opens, on a phone and on a computer: the box first, its button, then the form.
        await p.goto(`${base}/import`);
        await p.getByRole("button", { name: "Fill in the boxes" }).waitFor();
        await shot(p, "import-paste-first-phone");
        const desk = watched(await browser.newContext({ viewport: { width: 1280, height: 900 }, userAgent: LAPTOP_AGENT }));

        try {
          const d = await desk.newPage();
          await d.goto(`${base}/import?from=cai`);
          await d.getByRole("button", { name: "Fill in the boxes" }).waitFor();
          const [box, name] = [await d.getByLabel("Paste a card, a description or a whole chat").boundingBox(), await d.getByLabel("Their name").boundingBox()];
          assert(box && name && box.y < name.y && name.y < 900, `on a computer the form's first box isn't on the first screen under the paste box (box ${box?.y}, name ${name?.y})`);
          await shot(d, "import-paste-first-desktop");
        } finally {
          await desk.close();
        }
      } finally {
        await ctx.close();
      }
    });

    // /import's short form (app/import/BringForm.tsx, lib/bring.ts): from a stranger's phone to the character's first text.
    await step("somebody from another app says where they left off, and the character texts them first, theirs alone", async () => {
      const ctx = watched(await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: PHONE_AGENT }));
      try {
        const p = await ctx.newPage();
        await p.goto(`${base}/import?from=cai`);
        await p.getByRole("heading", { level: 1, name: "Pick up where you two left off" }).waitFor();
        const wide = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert(wide <= 1, `the form pushes the page sideways by ${wide}px`);
        await p.getByLabel("Their name").fill("Orsolya Quill");
        await p.getByLabel("Age", { exact: true }).fill("34");
        await p.getByText("She/her", { exact: true }).click();
        assert(await p.getByRole("radio", { name: "She/her" }).isChecked(), "a pressed pronoun isn't picked");
        await p.getByLabel("Who are they?").fill("Runs a night bakery. Pretends not to like anybody.");
        await p.getByLabel("Where did you two leave off?").fill("She burned the last tray and blamed the oven. I said she owed me a croissant.");
        await p.getByLabel("What they call you (optional)").fill("Wren");
        // The form's own box: with email set up, as on the live site, the footer's Sunday letter has one too.
        await p.locator(".bring-form").getByLabel(/^I'm 18 or older\./).check();
        await shot(p, "import-short-form-phone");
        await p.getByRole("button", { name: "Have them text me" }).click();
        await p.waitForURL((u) => /^\/companion\/[^/]+$/.test(u.pathname), { timeout: 30_000 });
        await p.locator(".companion-thread .chat-note", { hasText: "Orsolya is an AI character, not a real person." }).waitFor({ timeout: 10_000 });
        // The companions' writer has no key in this run, so the first text is the written one: their own last words.
        const texts = p.locator(".companion-thread .chat-row-a .chat-bubble");
        await texts.nth(1).waitFor({ timeout: 20_000 });
        const said = await texts.allInnerTexts();
        assert(said.length === 2 && said[0].includes("I said she owed me a croissant.") && said[1].includes("What happened next?"), `the first text: ${JSON.stringify(said)}`);
        await shot(p, "import-first-text-phone");
        const box = p.getByRole("textbox", { name: "Your message" });
        await box.fill("You still owe me that croissant.");
        await box.press("Enter");
        await texts.filter({ hasText: "Tell me more, I'm listening." }).waitFor({ timeout: 20_000 });
        // Nobody else's: no page, and on no list.
        const anybody = await adultContext();
        const list = await anybody.request.get(`${base}/characters?tab=people&q=Orsolya`);
        assert(!(await list.text()).includes("Orsolya Quill"), "a brought character is on the public list");
        await anybody.close();
      } finally {
        await ctx.close();
      }
    });

    // The way back (lib/text-me.ts, lib/way-back.ts; docs/companions.md): the question under a chat, the address at the
    // guest's wall, the link in its email on another device, and what the first one is told.
    await step("a guest says yes to a text tomorrow evening, gives an address at the wall, and the email's link opens the chat on another device", async () => {
      const phone = watched(await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: PHONE_AGENT }));
      const laptop = watched(await browser.newContext({ viewport: { width: 1280, height: 900 }, userAgent: LAPTOP_AGENT }));
      const ADDRESS = "wren@example.com";
      const MASKED = "w•••@example.com";
      try {
        const p = await phone.newPage();
        await p.goto(`${base}/characters`);
        await p.getByRole("button", { name: /^Text / }).first().click();
        await p.getByRole("button", { name: "Yes, I'm 18 or older" }).click();
        await p.waitForURL((u) => /^\/companion\/[^/]+$/.test(u.pathname), { timeout: 20_000 });
        const thread = new URL(p.url()).pathname;
        const box = p.getByRole("textbox", { name: "Your message" });
        const said = p.locator(".companion-thread .chat-row-a .chat-bubble", { hasText: "Tell me more" });
        const line = p.locator(".text-me");
        // Nothing is asked before they've written.
        await box.waitFor({ timeout: 10_000 });
        assert((await line.count()) === 0, "the question is there before they've said anything");
        await box.fill("It rained the whole way home");
        await box.press("Enter");
        await said.first().waitFor({ timeout: 20_000 });
        await line.getByText(/^Want \S+ to text you tomorrow evening\?$/).waitFor({ timeout: 10_000 });
        // One plain line: it leaves the box on the screen, takes no focus and pushes nothing sideways.
        assert(await box.isVisible(), "the box is off the screen");
        const fits = await p.evaluate(() => {
          const b = document.querySelector(".companion-composer").getBoundingClientRect();
          return { bottom: Math.round(b.bottom), tall: window.innerHeight, wide: document.documentElement.scrollWidth - window.innerWidth, focus: document.activeElement?.closest(".text-me") !== null };
        });
        assert(fits.bottom <= fits.tall + 1, `the message box ends at ${fits.bottom}px on a ${fits.tall}px screen`);
        assert(fits.wide <= 1, `the question pushes the page sideways by ${fits.wide}px`);
        assert(!fits.focus, "the question took the keyboard");
        await shot(p, "way-back-ask-phone");
        await line.getByRole("button", { name: "Yes" }).click();
        await line.getByText(/^\S+ will text you tomorrow evening\. It comes here, in this chat\.$/).waitFor({ timeout: 10_000 });
        await line.getByText("Where else should it reach you?").waitFor();
        assert(await line.locator(".text-me-set").evaluate((el) => el === document.activeElement), "after a Yes the keyboard is on the sentence that says what's true");
        await shot(p, "way-back-where-phone");

        // The second reply is a guest's last here: the wall asks for the address in the line's place, never both.
        await box.fill("And I forgot my umbrella");
        await box.press("Enter");
        await said.nth(1).waitFor({ timeout: 20_000 });
        const wall = p.locator(".companion-out");
        await wall.getByText(`That's your ${GUEST_FREE} free replies without an account.`).waitFor({ timeout: 10_000 });
        await wall.getByText(/^That's your 2 free replies without an account\. Where should \S+ text you\? You get 5 more replies now, and the link in the email keeps this chat\.$/).waitFor();
        assert((await line.count()) === 0, "the wall and the question are on the page at once");
        assert((await box.count()) === 0, "the box is still there with no replies left");
        assert((await p.locator(".companion-out button.primary").count()) === 1, "one loud button at the wall");
        assert((await wall.getByRole("link", { name: "Make an account with a handle" }).getAttribute("href")) === `/account?next=${encodeURIComponent(thread)}`, "the old way in is still there, quietly");
        const wide = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert(wide <= 1, `the wall pushes the page sideways by ${wide}px`);
        await shot(p, "way-back-wall-phone");
        await wall.getByPlaceholder("Your email").fill("wren@example");
        await wall.getByRole("button", { name: "Keep talking" }).click();
        await wall.getByRole("alert").getByText("That doesn't look like an email address.").waitFor({ timeout: 10_000 });
        await wall.getByPlaceholder("Your email").fill(ADDRESS);
        await wall.getByRole("button", { name: "Keep talking" }).click();
        // The evening isn't cut off: the box is back at once, and the line says where to look.
        await box.waitFor({ timeout: 10_000 });
        await line.getByText(new RegExp(`^Check ${ADDRESS.replace(".", "\\.")}: the link opens this chat on any device, and that's where \\S+ texts you\\.$`)).waitFor({ timeout: 10_000 });
        assert((await line.getByRole("button", { name: "Send it again" }).count()) === 0, "the page that just sent it offers to send it again");
        await shot(p, "way-back-sent-phone");
        assert((await (await phone.request.get(`${base}/api/companion/${thread.split("/").pop()}`)).json()).allowance.left === 5, "the address brings five more replies");

        // The email: what it promises, never a word of the chat, and one link.
        const email = await emailTo(ADDRESS);
        assert(/^Your chat with \S+$/.test(email.subject), `the email's subject: ${email.subject}`);
        assert(/asked for this on Botchelor: \S+ texts you tomorrow evening\./.test(email.text), `the email: ${email.text}`);
        assert(!/rained|umbrella/.test(email.text + email.html), "the email quotes the chat");
        const link = new RegExp(`${base.replaceAll(".", "\\.")}/email/open#t=[A-Za-z0-9_-]{43}`).exec(email.text)?.[0];
        assert(link, `no link in the email: ${email.text}`);

        // Another device: the page says what the button will do, and opening it changes nothing.
        const d = await laptop.newPage();
        await d.goto(link);
        await d.getByRole("heading", { level: 1, name: /^Open your chat with \S+\?$/ }).waitFor({ timeout: 15_000 });
        assert(!d.url().includes("#"), `the secret is still in the address bar: ${d.url()}`);
        await d.getByText(`This signs you in here with ${MASKED}.`).waitFor();
        await d.getByText("By opening it you say you're 18 or older and agree to the terms and the privacy notice.").waitFor();
        assert((await (await laptop.request.get(`${base}/api/me`)).json()).authenticated === false, "looking at the link signed somebody in");
        await shot(d, "way-back-open-desktop");
        await d.getByRole("button", { name: "Open the chat" }).click();
        await d.waitForURL((u) => u.pathname === thread, { timeout: 20_000 });
        await d.getByText("It rained the whole way home").waitFor({ timeout: 10_000 });
        const me = await (await laptop.request.get(`${base}/api/me`)).json();
        assert(me.authenticated === true && me.account?.name === MASKED && me.account.has_password === false, `the account the link made: ${JSON.stringify(me.account)}`);
        // An account's free replies now: its whole day. The two they drew as a guest today aren't counted in its ${FREE}
        // (companion_usage.as_guest), or an account made at the end of a guest's replies would start with none. The
        // line also says the text is coming and where it reaches them.
        await d.getByText(`${FREE} free replies left today`).waitFor({ timeout: 10_000 });
        await d.locator(".text-me").getByText(/^\S+ will text you tomorrow evening\. You'll get it in this chat and your email\.$/).waitFor({ timeout: 10_000 });
        await shot(d, "way-back-chat-desktop");
        // The link worked once.
        const again = await laptop.newPage();
        await again.goto(link);
        await again.getByText("This link doesn't work any more: each one works once.").waitFor({ timeout: 15_000 });
        await again.getByRole("link", { name: "Open your chats" }).waitFor();
        await again.close();

        // The first device: its chat says where it went, on a send and on a reload, and "Email me a link" gets it back in.
        await box.fill("Still there?");
        await box.press("Enter");
        const moved = p.locator("[data-opened-elsewhere]");
        await moved.getByText("This chat is open where you pressed the email's button. To carry on here, get a link on the account page.").waitFor({ timeout: 15_000 });
        assert((await box.count()) === 0, "the box is still there in a chat that moved");
        await shot(p, "way-back-moved-phone");
        await p.reload();
        await p.getByRole("heading", { level: 1, name: "This chat moved" }).waitFor({ timeout: 15_000 });
        await p.getByRole("link", { name: "Get a link" }).click();
        await p.waitForURL((u) => u.pathname === "/account", { timeout: 15_000 });
        await p.locator("#auth-panel").getByRole("button", { name: "Email me a link" }).click();
        await shot(p, "way-back-email-me-a-link-phone");
        await p.locator("[data-email-link]").getByLabel("Email").fill(ADDRESS);
        await p.locator("[data-email-link]").getByRole("button", { name: "Email me a link" }).click();
        await p.getByText("If an account has that address, a link to sign in is on its way. It works once, for an hour.").waitFor({ timeout: 10_000 });
        const signIn = await emailTo(ADDRESS);
        assert(signIn.subject === "Sign in to Botchelor", `the sign-in email's subject: ${signIn.subject}`);
        const back = new RegExp(`${base.replaceAll(".", "\\.")}/email/open#t=[A-Za-z0-9_-]{43}`).exec(signIn.text)?.[0];
        assert(back && back !== link, "a new link to sign in");
        await p.goto(back);
        await p.getByRole("heading", { level: 1, name: "Sign in to Botchelor?" }).waitFor({ timeout: 15_000 });
        await shot(p, "way-back-sign-in-link-phone");
        await p.getByRole("button", { name: "Sign in" }).click();
        await p.waitForURL((u) => u.pathname === thread, { timeout: 20_000 });
        await p.getByText("It rained the whole way home").waitFor({ timeout: 10_000 });

        // The page a link opens is in the reader's language (it's one of the few under /email/ that is): German here.
        const german = watched(await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: PHONE_AGENT, locale: "de-DE" }));
        try {
          await german.addCookies([{ name: "bz_lang", value: "de", url: base }]);
          const g = await german.newPage();
          await g.goto(`${base}/email/open`);
          await g.getByRole("heading", { level: 1, name: "Öffne das aus unserer E-Mail" }).waitFor({ timeout: 15_000 });
          await g.getByText("Diese Seite öffnet sich über den Button in einer E-Mail, die wir dir geschickt haben.").waitFor();
          await shot(g, "way-back-open-german-phone");
        } finally {
          await german.close();
        }
      } finally {
        await phone.close();
        await laptop.close();
      }
    });

    await step(`talks: ${FREE} free replies, counted under the box, then the plan instead of the box`, async () => {
      me = await adultContext();
      const reg = await me.request.post(`${base}/api/auth/register`, { data: { handle, password: PASSWORD, attest: true } });
      assert(reg.ok(), `register: HTTP ${reg.status()}`);
      page = await me.newPage();
      await page.goto(`${base}/companion`);
      await page.locator(".companion-plan-line", { hasText: `(${FREE} left today)` }).waitFor({ timeout: 10_000 });
      // The cast is a grid of tiles (app/companion/CompanionBrowser.tsx), each with its own Talk to … button.
      await page.locator(".companion-tile").first().getByRole("button", { name: /^Talk to / }).click();
      await page.waitForURL(/\/companion\/[^/]+$/, { timeout: 30_000 });
      threadPath = new URL(page.url()).pathname;
      // The opener is free.
      await page.getByText(`${FREE} free replies left today`).waitFor({ timeout: 15_000 });
      // A voice note without the plan or a bought date (lib/companion-shared.ts onlyThePlanPays): the button names the
      // plan, and pressing it offers the plan under that reply instead of sending them to the shop (2026-12-08).
      const voiceNote = page.getByRole("button", { name: /Voice note · with the Companion Plan/ });
      await voiceNote.waitFor({ timeout: 10_000 });
      await voiceNote.click();
      const offer = page.locator(".companion-plan-offer", { hasText: "come with the Companion Plan." });
      await offer.waitFor({ timeout: 5_000 });
      assert((await offer.innerText()).includes("$9.99 a month"), "the offer says the plan's price");
      assert((await offer.getByRole("link", { name: "See the Companion Plan" }).getAttribute("href")) === "/companion/plan?from=voice", "the offer links to the plan");
      await shot(page, "companion-voice-plan-offer-desktop");
      await offer.getByRole("button", { name: "Not now" }).click();
      assert((await offer.count()) === 0, "Not now puts the offer away");
      for (let i = 1; i <= FREE; i++) {
        await send(`message ${i}`);
        await replies().nth(i - 1).waitFor({ timeout: 15_000 });
      }
      await page.locator(".companion-out", { hasText: `That's today's ${FREE} free replies.` }).waitFor({ timeout: 10_000 });
      assert((await composer().count()) === 0, "the box gives way once they're gone");
      await shot(page, "companion-out-desktop");
    });

    await step("their conversation's link, opened in a browser that isn't signed in, goes to Sign in and straight back", async () => {
      const ctx = await adultContext({ viewport: { width: 390, height: 844 } });
      try {
        const p = await ctx.newPage();
        await p.goto(`${base}${threadPath}?utm_source=email&utm_medium=digest`);
        assert(new URL(p.url()).pathname === "/account", `expected the sign-in page, got ${p.url()}`);
        await p.getByText("Sign in to open that page. You'll go straight back to it.").waitFor({ timeout: 10_000 });
        assert((await p.getByRole("tab", { name: "Sign in" }).getAttribute("aria-selected")) === "true", "the card should open on Sign in");
        await shot(p, "companion-link-signed-out-phone");
        await p.getByLabel("Handle").fill(handle);
        await p.getByLabel("Password").fill(PASSWORD);
        await p.locator("#auth-panel").getByRole("button", { name: "Sign in" }).click();
        await p.waitForURL((u) => u.pathname === threadPath, { timeout: 20_000 });
        await p.getByText("Tell me more, I'm listening.").first().waitFor({ timeout: 10_000 });
      } finally {
        await ctx.close();
      }
    });

    await step("the plan page says the price and the renewal; Subscribe waits for both boxes and carries a random checkout id", async () => {
      // The out-of-replies card sells it as a status and names who they were texting (2026-12-09): ?with=<their id>.
      await page.getByRole("link", { name: /^Keep texting / }).click();
      await page.waitForURL(/\/companion\/plan\?with=/);
      await page.locator(".money-pitch", { hasText: /^Be the one \S+ texts back\.$/ }).waitFor();
      // Monthly is picked first; the year is beside it (lib/paid-plans.ts PlanSpec.year).
      assert(await page.getByLabel(/^Monthly:/).isChecked(), "monthly is the default");
      await page.getByLabel(/^Yearly: \$59\.99 a year/).waitFor();
      // The 1-day free trial (lib/companion-shared.ts COMPANION_TRIAL_DAYS), said under the price and in the renewal terms.
      await page.locator(".money-trial", { hasText: "Starts with a 1-day free trial" }).waitFor();
      await page.getByText("A 1-day free trial first: nothing is charged today, and cancelling before it ends costs nothing. Then $9.99 a month, charged every month until you cancel", { exact: false }).waitFor();
      const subscribe = page.getByRole("button", { name: /^Subscribe/ });
      assert(await subscribe.isDisabled(), "Subscribe waits for the boxes");
      await page.locator(".plan-checkout").getByLabel("I'm 18 or older.").check();
      assert(await subscribe.isDisabled(), "and for the renewal box");
      await page.getByLabel(/renews automatically at \$9\.99 a month until I cancel/).check();
      await shot(page, "companion-plan-desktop");
      let went = null;
      await page.route("https://buy.stripe.com/**", (route) => {
        went = route.request().url();
        return route.fulfill({ status: 200, contentType: "text/html", body: "<p>Stripe</p>" });
      });
      await subscribe.click();
      await page.waitForURL(/buy\.stripe\.com/, { timeout: 15_000 });
      const url = new URL(went);
      assert(url.origin + url.pathname === LINK, `went to ${url.origin + url.pathname}`);
      checkoutId = url.searchParams.get("client_reference_id");
      assert(/^[0-9a-f-]{36}$/.test(checkoutId ?? ""), `a random checkout id, got ${checkoutId}`);
    });

    await step("Stripe's signed webhook starts the plan: no limit, said on the plan page and the account page", async () => {
      const bad = await me.request.post(`${base}/api/webhooks/stripe-plans`, { headers: { "stripe-signature": "t=1,v1=00" }, data: "{}" });
      assert(bad.status() === 400, `a bad signature is refused (HTTP ${bad.status()})`);
      const { body, signature } = signed({
        id: `evt_e2e_${Date.now()}`,
        type: "checkout.session.completed",
        data: { object: { id: "cs_e2e", mode: "subscription", payment_status: "paid", amount_total: 999, currency: "usd", client_reference_id: checkoutId, subscription: "sub_e2e", customer_details: { email: "e2e@example.com" } } },
      });
      const hook = await me.request.post(`${base}/api/webhooks/stripe-plans`, { headers: { "stripe-signature": signature, "content-type": "application/json" }, data: body });
      assert(hook.ok(), `the webhook: HTTP ${hook.status()}`);
      await page.goto(`${base}/companion/plan?checkout=success`);
      await page.getByText(/^It's on, and renews on/).waitFor({ timeout: 10_000 });
      assert((await page.getByRole("link", { name: "Cancel or change your card" }).getAttribute("href")) === PORTAL, "the billing portal link");
      await shot(page, "companion-plan-on-desktop");
      await page.goto(`${base}${threadPath}`);
      await composer().waitFor({ timeout: 10_000 });
      assert((await page.getByText(/free repl(y|ies) left today/).count()) === 0, "no count with the plan");
      await send("and now?");
      await replies().nth(FREE).waitFor({ timeout: 15_000 });
      await page.goto(`${base}/account`);
      await page.locator("[data-companion-plan-card]", { hasText: "On: renews monthly" }).waitFor({ timeout: 10_000 });
    });

    await step("a cancel keeps it to the period's end", async () => {
      const end = Math.floor(Date.now() / 1000) + 20 * 24 * 3600;
      const { body, signature } = signed({
        id: `evt_e2e_cancel_${Date.now()}`,
        type: "customer.subscription.updated",
        data: { object: { id: "sub_e2e", status: "active", cancel_at_period_end: true, items: { data: [{ current_period_end: end }] } } },
      });
      const hook = await me.request.post(`${base}/api/webhooks/stripe-plans`, { headers: { "stripe-signature": signature, "content-type": "application/json" }, data: body });
      assert(hook.ok(), `the webhook: HTTP ${hook.status()}`);
      await page.goto(`${base}/companion/plan`);
      await page.getByText(/^Cancelled: it runs until/).waitFor({ timeout: 10_000 });
      assert((await page.getByRole("link", { name: "Keep it going, or change your card" }).getAttribute("href")) === PORTAL, "the portal link to keep it going");
      await page.goto(`${base}${threadPath}`);
      await composer().waitFor({ timeout: 10_000 });
    });

    await step("on a phone: the visitor page, somebody's own conversations first on theirs, and the plan page, with no sideways scroll", async () => {
      const phone = await adultContext({ viewport: PHONE, isMobile: true, hasTouch: true });
      try {
        const p = await phone.newPage();
        await p.goto(`${base}/companion`);
        await p.locator("#companion-cta").getByRole("button", { name: /^Talk to / }).waitFor({ timeout: 10_000 });
        const wide = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert(wide <= 1, `the visitor page scrolls sideways by ${wide}px`);
        const menu = await p.locator(".companion-selects select").first().evaluate((el) => el.getBoundingClientRect().height);
        assert(menu >= 44, `the list's first menu is ${menu}px tall, too low for a finger`);
        await shot(p, "companion-signed-out-phone");
      } finally {
        await phone.close();
      }
      const mine = watched(await browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true, storageState: await me.storageState() }));
      try {
        const p = await mine.newPage();
        await p.goto(`${base}/companion`);
        await p.getByRole("heading", { level: 1, name: "Your conversations" }).waitFor({ timeout: 10_000 });
        const first = await firstScreen(p, [".companion-thread-row"]);
        assert(first.fits, `somebody's first conversation ends at ${first.ends}px and the first screen at ${first.foot}px`);
        await shot(p, "companion-back-phone");
        await p.goto(`${base}/companion/plan`);
        await p.getByText(/^Cancelled: it runs until/).waitFor({ timeout: 10_000 });
        const wide = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert(wide <= 1, `the plan page scrolls sideways by ${wide}px`);
        await shot(p, "companion-plan-phone");
      } finally {
        await mine.close();
      }
    });
  } finally {
    await browser.close().catch(() => {});
    await stopApp(app);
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

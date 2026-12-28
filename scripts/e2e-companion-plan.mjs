#!/usr/bin/env node
/**
 * npm run e2e:companion-plan: companions open to everyone with the Companion Plan (lib/companion-plan.ts,
 * lib/paid-plans.ts; docs/companions.md) in a real browser, against the production build with a local stub for the model:
 *
 *   a signed-out visitor sees the cast, the free counts and the price, and may try it before making an account → a
 *   first visitor's tap on Text asks their age right there and opens the conversation → somebody from another app says
 *   who their character is and where the two left off, and the character texts first → a
 *   signed-in person opens a companion and talks; the free replies left show under the box → when they're gone the box gives way to the plan →
 *   the plan page says the price and the renewal, Subscribe waits for both boxes and goes to the Payment Link with a
 *   random checkout id → Stripe's signed webhook starts the plan: no limit, the plan page and the account page say so →
 *   a cancel keeps it to the period's end. The same on a phone, with no sideways scroll.
 *
 * Exits non-zero if any step fails. Set CHROMIUM_PATH; SKIP_BUILD=1 reuses the last build; SHOTS=1 writes the
 * screenshots to docs/screenshots/ (else .data/e2e-companion-plan/). Never calls Stripe: the link is caught in the browser.
 */
import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { appEnv, build, freePort, ROOT, startApp, startShowrunner, stopApp } from "./harness.mjs";

const DATA_DIR = join(ROOT, ".data", "e2e-companion-plan");
const SHOTS_DIR = process.env.SHOTS ? join(ROOT, "docs", "screenshots") : DATA_DIR;
const LINK = "https://buy.stripe.com/e2e_companion_plan";
const PORTAL = "https://billing.stripe.com/p/login/e2e";
const SECRET = ["whsec", "e2eplan".repeat(5)].join("_");
const FREE = 3;
const PASSWORD = "a-long-e2e-password-1";
/** An ordinary phone's: known bots (a headless browser among them) skip the 18+ question on purpose (lib/bots.ts). */
const PHONE_AGENT = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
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

/** The model's stand-in: the crisis check says no, a reply is one JSON message. */
function startStub() {
  const srv = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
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
    COMPANION_PLAN_LINK: LINK,
    STRIPE_PLANS_WEBHOOK_SECRET: SECRET,
    STRIPE_PORTAL_LINK: PORTAL,
  });
  const app = await startApp(await freePort(), env);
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
    // A visitor tries it before making an account (app/companion/(list)/page.tsx, lib/companion-shared.ts: a few free
    // replies on a signed identity), so the page offers Talk at once and says what an account and the plan add.
    await step("a signed-out visitor sees the cast, the free counts and the price, and may try it without an account", async () => {
      const ctx = await adultContext();
      try {
        const p = await ctx.newPage();
        const res = await p.goto(`${base}/companion`);
        assert(res.status() === 200, `/companion should open for a visitor (HTTP ${res.status()})`);
        const line = p.locator(".companion-plan-line", { hasText: "Try it now, no account needed" });
        await line.waitFor({ timeout: 10_000 });
        const said = (await line.innerText()).replace(/\s+/g, " ");
        assert(/\d+ free replies?\b/.test(said), `the guest's free replies are counted (${said})`);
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
        await p.getByLabel(/^I'm 18 or older\./).check();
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
      await page.getByLabel("I'm 18 or older.").check();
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

    await step("on a phone: the visitor page and the plan page, with no sideways scroll", async () => {
      const phone = await adultContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      try {
        const p = await phone.newPage();
        await p.goto(`${base}/companion`);
        await p.locator("#companion-cta").getByRole("button", { name: /^Talk to / }).waitFor({ timeout: 10_000 });
        const wide = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert(wide <= 1, `the visitor page scrolls sideways by ${wide}px`);
        await shot(p, "companion-signed-out-phone");
      } finally {
        await phone.close();
      }
      const mine = watched(await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, storageState: await me.storageState() }));
      try {
        const p = await mine.newPage();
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

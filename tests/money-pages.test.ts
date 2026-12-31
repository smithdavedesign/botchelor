// Where people pay, lifted to the design kit (2026-11-13): /shop as a grid of offer tiles with the price as each headline
// under a meter card, /companion/plan as a price hero with companions' faces and a Free-beside-the-plan table, and
// /agents/pricing as two plan cards under three stat chips (app/ux/money.css). Each page keeps every behaviour the lift
// re-arranged: the buttons, the notices, the notes, the links and the attributes other tests and the e2e scripts look for.
//
// One obvious upgrade (2026-11-21): the shop's tiles are the packs alone, the bigger one first with the page's one loud
// button; the Companion Plan is a line under them and Plus's demand test its small block. /agents/pricing shows the
// operator pass only while it is offered (OPERATOR_PASS_SALE=1 beside its link).
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ cookies: new Map<string, string>() }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (jar.cookies.has(name) ? { name, value: jar.cookies.get(name)! } : undefined), has: (name: string) => jar.cookies.has(name), getAll: () => [] }),
  headers: async () => new Headers(),
}));

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { companionFreePerDay } from "@/lib/companion-plan";
import { COMPANION_EXTRAS, COMPANION_FAIR_USE_PER_MONTH, extraTerms } from "@/lib/companion-shared";
import { agentDailyDateCap } from "@/lib/dating";
import { RESERVED_PER_MONTH } from "@/lib/operator-pass";
import { FREE_EPISODES_PER_SEASON } from "@/lib/rules";
import { startTestDb } from "./helpers";

/** The page as the server streams it, its text-node markers dropped so words can be matched across them. */
async function render(node: ReactNode): Promise<string> {
  const { prelude } = await prerender(node);

  return (await new Response(prelude).text()).replace(/<!-- -->/g, "");
}

/** A developer's machine, not a deploy: a test-mode Payment Link counts. */
function notDeployed() {
  for (const key of ["VERCEL", "VERCEL_ENV", "DEPLOY_ENV", "AFTER_DARK_ONLY", "STRIPE_PRICE_LABEL", "SESSION_SECRET", "COMPANION_PLAN_PRICE", "OPERATOR_PASS_PRICE_USD"]) vi.stubEnv(key, "");
}

afterEach(() => {
  vi.unstubAllEnvs();
  jar.cookies.clear();
});

describe("/shop: offer tiles under a meter card", () => {
  const openShop = () => {
    notDeployed();
    vi.stubEnv("STRIPE_PAYMENT_LINK", "https://example.com/pay");
    vi.stubEnv("COMPANION_OPEN", "1");
    vi.stubEnv("COMPANION_PLAN_LINK", "https://buy.stripe.com/plan_for_tests");
  };

  it("puts the balance in a meter card, then the pack in a tile with its price as the headline and one button", async () => {
    openShop();
    const { default: ShopPage } = await import("@/app/shop/page");
    const html = await render(await ShopPage({ searchParams: Promise.resolve({}) }));
    // The meter: a visitor with no account has this week's free dates and nothing topped up.
    expect(html).toContain('class="card money-meter token-balance"');
    expect(html).toContain(`<strong>${FREE_EPISODES_PER_SEASON}</strong><span>dates left</span>`);
    // As sent, in UTC; the browser puts it in the viewer's own clock (app/WeeklyTime.tsx; 2026-11-22 audit).
    expect(html).toContain(`${FREE_EPISODES_PER_SEASON} of ${FREE_EPISODES_PER_SEASON} free this week. Free dates come back Monday at 00:00 UTC.`);
    expect(html.indexOf("money-meter")).toBeLessThan(html.indexOf("money-tile"));
    // One tile: the pack, led by its price. The Companion Plan and Plus's demand test (not for sale) come after the
    // tiles, a line and a small block, so neither reads as an offer beside the pack.
    expect(html.match(/class="card money-tile shop-item[^"]*"/g)).toHaveLength(1);
    expect(html).toContain('<p class="money-price"><span class="money-price-amount">$4</span><span class="money-price-per">once</span></p>');
    expect(html.match(/class="money-price"/g)).toHaveLength(1);
    const after = html.slice(html.indexOf("</ul>", html.indexOf('class="money-tiles"')));
    expect(after).toMatch(
      /<p class="shop-also muted" data-shop-plan="companion">Talk with any companion as much as you like: <a[^>]*href="\/companion\/plan"[^>]*>the Companion Plan<\/a>, \$9\.99 a month\. Cancel any time\.<\/p>/,
    );
    // Plus's demand test isn't shown beside the Companion Plan (the 2026-11-28 simulation: two subscriptions confused).
    expect(after).not.toContain("data-shop-plus");
    expect(html).not.toContain("plan-face");
    // Buy as before: the attestation box and the labelled button, the small print folded, the points rule in the open.
    // The only pack on sale is the one the page leads with, so its button is the loud one.
    expect(html).toMatch(/<button type="submit">Buy 5 more dates for \$4<\/button>/);
    expect(html).toContain('name="attest"');
    expect(html).not.toContain("Purchases open soon");
    expect(html).not.toContain("data-ad-tokens-note");
    expect(html).toContain('class="ux-fold shop-small-print"');
    expect(html).toContain("Nothing here changes points, picks, badges or rank");
    expect(html).toContain('href="/terms"');
    expect(html).toContain("<h1>More dates</h1>");
  });

  it("leads with the bigger pack once it's on sale: first, with the one loud button, the other pack's outlined", async () => {
    openShop();
    vi.stubEnv("STRIPE_LINK_PACK_15", "https://example.com/pay-15");
    const { default: ShopPage } = await import("@/app/shop/page");
    const html = await render(await ShopPage({ searchParams: Promise.resolve({}) }));
    expect([...html.matchAll(/data-shop-sku="([a-z0-9_]+)"/g)].map((m) => m[1])).toEqual(["pack_15", "pack_5"]);
    expect(html.match(/class="card money-tile shop-item[^"]*"/g)).toHaveLength(2);
    expect(html.match(/<span class="badge">Best value<\/span>/g)).toHaveLength(1);
    expect(html.match(/<button[^>]*>Buy [^<]+<\/button>/g)).toEqual([
      '<button type="submit">Buy 15 more dates for $10</button>',
      '<button type="submit" class="secondary">Buy 5 more dates for $4</button>',
    ]);
    // Signed out, the very same buttons: a visitor buys with no account (lib/guest-checkout.ts).
    vi.stubEnv("SESSION_SECRET", ["money", "pages", "test", "secret", "0123456789abcdef"].join("-"));
    const signedOut = await render(await ShopPage({ searchParams: Promise.resolve({}) }));
    expect(signedOut.match(/<button[^>]*>Buy [^<]+<\/button>/g)).toEqual([
      '<button type="submit">Buy 15 more dates for $10</button>',
      '<button type="submit" class="secondary">Buy 5 more dates for $4</button>',
    ]);
    // With the account wall back (GUEST_CHECKOUT=0), the price is still each button, and only the bigger pack's is loud.
    vi.stubEnv("GUEST_CHECKOUT", "0");
    const walled = await render(await ShopPage({ searchParams: Promise.resolve({}) }));
    expect(walled.match(/<button[^>]*>Buy [^<]+<\/button>/g)).toEqual([
      '<button type="button">Buy 15 more dates · $10</button>',
      '<button type="button" class="secondary">Buy 5 more dates · $4</button>',
    ]);
  });

  it("keeps the notices: purchases open soon while no link is set (Buy shown but off), thanks back from checkout", async () => {
    openShop();
    vi.stubEnv("STRIPE_PAYMENT_LINK", "");
    vi.stubEnv("NEXT_PUBLIC_STRIPE_PAYMENT_LINK", "");
    const { default: ShopPage } = await import("@/app/shop/page");
    const html = await render(await ShopPage({ searchParams: Promise.resolve({ checkout: "success" }) }));
    expect(html).toContain("Purchases open soon. Everything else on Botchelor is free.");
    expect(html).toContain("Thanks! Your dates are added as soon as Stripe confirms the payment");
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled=""/);
  });

  it("lets a visitor without an account buy: the 18+ box and Buy, what it means said under the tiles, and the way to keep it after", async () => {
    openShop();
    vi.stubEnv("SESSION_SECRET", ["money", "pages", "test", "secret", "0123456789abcdef"].join("-"));
    const { default: ShopPage } = await import("@/app/shop/page");
    const html = await render(await ShopPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("Buy 5 more dates for $4");
    expect(html).toContain('name="attest"');
    expect(html).toContain("No account needed: what you buy works in this browser at once, and making an account afterwards keeps it on any device.");
    expect(html).toContain('href="/account?next=%2Fshop&amp;signin=1"');
    expect(html).not.toContain("Buying needs an account");
    // Nothing to keep until something is bought.
    expect(html).not.toContain("Keep what you bought");
  });

  it("asks a visitor to sign in to buy when GUEST_CHECKOUT=0, the price still the button", async () => {
    openShop();
    vi.stubEnv("SESSION_SECRET", ["money", "pages", "test", "secret", "0123456789abcdef"].join("-"));
    vi.stubEnv("GUEST_CHECKOUT", "0");
    const { default: ShopPage } = await import("@/app/shop/page");
    const html = await render(await ShopPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("Buy 5 more dates · $4");
    expect(html).toContain("Buying needs an account, so what you buy follows you to any device.");
    expect(html).not.toContain('name="attest"');
    expect(html).not.toContain("No account needed");
  });
});

describe("/companion/plan: the price over the faces, Free beside the plan", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  }, 60_000);
  afterAll(async () => {
    await t.close();
  });

  const openPlan = () => {
    notDeployed();
    vi.stubEnv("COMPANION_OPEN", "1");
    vi.stubEnv("COMPANION_PLAN_LINK", "https://buy.stripe.com/plan_for_tests");
    vi.stubEnv("DEEPGRAM_API_KEY", "");
  };

  it("leads with the price, shows up to eight companions' faces, and compares Free with the plan row by row", async () => {
    openPlan();
    const { default: PlanPage } = await import("@/app/companion/plan/page");
    const html = await render(await PlanPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain('<header class="money-hero">');
    expect(html).toContain('<p class="money-price"><span class="money-price-amount">$9.99</span><span class="money-price-per">a month</span></p>');
    // The house cast is in every test database: faces at 44px, eight at most, and the way to all of them.
    const faces = html.match(/<li class="money-face">/g) ?? [];
    expect(faces.length).toBeGreaterThan(0);
    expect(faces.length).toBeLessThanOrEqual(8);
    expect(html).toContain('width="44"');
    expect(html).toMatch(/\d+ companions to talk with\. <a href="\/companion">Meet them<\/a>\./);
    // The comparison: Free and the plan as columns, the numbers from the code. Its roles are spelled out, because a
    // phone lays it out as blocks (app/ux/money.css).
    expect(html).toContain('<table class="money-compare" role="table">');
    expect(html).toContain('<th scope="col" role="columnheader">Free</th><th scope="col" role="columnheader" class="is-plan">Companion Plan</th>');
    expect(html).toContain(`<th scope="row" role="rowheader">Replies a day</th><td role="cell">${companionFreePerDay()} a day across every companion</td>`);
    expect(html).toContain(`No daily limit<small>fair use: ${COMPANION_FAIR_USE_PER_MONTH.toLocaleString("en-US")} a month</small>`);
    expect(html).toContain(`<td role="cell">One date from a pack buys ${COMPANION_EXTRAS.voice.bundle}</td>`);
    expect(html).toContain(`${COMPANION_EXTRAS.voice.included} a month included<small>after that, one date from a pack buys ${COMPANION_EXTRAS.voice.bundle}</small>`);
    expect(html).not.toContain("Live calls");
    expect(html).toContain("Their memory of you");
    // The 2026-11-22 audit: two rows said Yes on both sides and nothing else. They're the line under the table now,
    // with what "a date from a pack" is, which the page never said.
    expect(html.match(/class="money-yes"/g)).toHaveLength(2);
    expect(html).not.toContain("Another reply whenever you like");
    expect(html).not.toContain("<th scope=\"row\" role=\"rowheader\">How much they say");
    expect(html).toContain("like asking for another reply or choosing how much they say");
    expect(html).toMatch(/A date from a pack is one of the show&#x27;s bought dates \(<a href="\/shop">More dates<\/a>\)/);
    expect(html).toContain('href="/terms#companion-extras"');
    // Subscribe: sign in first, the renewal sentence in full (the e2e looks for it), the plan's terms. In the price's
    // own card since the audit (it sat under the table, on a phone's third screen), ahead of the table.
    expect(html).toContain('id="plan-buy"');
    expect(html).toContain('href="/account?next=%2Fcompanion%2Fplan"');
    // The 1-day free trial (2026-12-08): said under the price and first in the renewal sentence.
    expect(html).toContain("Starts with a 1-day free trial");
    expect(html).toContain("nothing is charged today, and cancelling before it ends costs nothing. Then $9.99 a month, charged every month until you cancel");
    expect(html).toContain('href="/terms#companion-plan"');
    expect(html.indexOf("Sign in to subscribe")).toBeLessThan(html.indexOf("charged every month until you cancel"));
    expect(html.indexOf('id="plan-buy"')).toBeGreaterThan(html.indexOf('<header class="money-hero">'));
    expect(html.indexOf('id="plan-buy"')).toBeLessThan(html.indexOf("</header>"));
    expect(html.indexOf("charged every month until you cancel")).toBeLessThan(html.indexOf('<table class="money-compare"'));
    expect(html.match(/<a class="button"/g)).toHaveLength(1);
  });

  // On a phone the three columns were about 90px each, mostly a word a line (the 2026-11-22 audit): each row is a block
  // there, what it is across the top, then Free beside the plan in the two columns the heads name.
  it("lays the table out as blocks on a phone, Free beside the plan under each row's name", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync("app/ux/money.css", "utf8");
    const phone = css.slice(css.indexOf("@media (max-width: 640px) {", css.indexOf(".money-compare {")));
    expect(phone).toMatch(/^@media \(max-width: 640px\) \{\s*\.money-compare,\s*\.money-compare thead,\s*\.money-compare tbody \{\s*display: block;/);
    expect(phone).toMatch(/\.money-compare tr \{\s*display: grid;\s*grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\);/);
    expect(phone).toMatch(/\.money-compare tbody th \{\s*grid-column: 1 \/ -1;\s*width: auto;/);
    expect(css).toMatch(/\.money-hero-buy \{\s*margin-top: var\(--space-4\);/);
  });

  it("adds the live-calls row only when live calls are on", async () => {
    openPlan();
    vi.stubEnv("DEEPGRAM_API_KEY", "dg_test_key");
    vi.stubEnv("COMPANION_LIVE", "");
    const { default: PlanPage } = await import("@/app/companion/plan/page");
    const html = await render(await PlanPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("Live calls");
    expect(html).toContain(`${extraTerms("minute").included} minutes a month`);
    expect(html).toContain(`one date from a pack buys ${extraTerms("minute").bundle} minutes`);
    expect(html).toContain('<td role="cell">Calls that take turns are free</td>');
  });

  it("says it isn't open yet while companions are closed, rather than a 404 (mobile audit C21)", async () => {
    notDeployed();
    vi.stubEnv("COMPANION_OPEN", "");
    const { default: PlanPage } = await import("@/app/companion/plan/page");
    const html = await render(await PlanPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("data-not-open-yet");
    expect(html).toContain("<h1>The Companion Plan</h1>");
    expect(html).not.toContain("Subscribe");
  });

  it("lets a visitor subscribe with no account, and shows them their plan and how to keep it once they have (lib/guest-checkout.ts)", async () => {
    openPlan();
    const secret = ["money", "pages", "test", "secret", "0123456789abcdef"].join("-");
    vi.stubEnv("SESSION_SECRET", secret);
    const { default: PlanPage } = await import("@/app/companion/plan/page");
    const { signSession } = await import("@/lib/auth");
    const { grantPlan } = await import("@/lib/paid-plans");
    const visitor = crypto.randomUUID();
    jar.cookies.set("bz_sess", signSession({ uid: visitor, authenticated: false }, { SESSION_SECRET: secret })!);

    const before = await render(await PlanPage({ searchParams: Promise.resolve({}) }));
    expect(before).toContain("No account needed: your messages have no limit at once, in this browser");
    expect(before).toContain('href="/account?next=%2Fcompanion%2Fplan&amp;signin=1"');
    expect(before).not.toContain("Sign in to subscribe");
    expect(before).not.toContain("Keep what you bought");

    await grantPlan(t.db, visitor, "companion", "initial", { periodEnd: new Date(Date.now() + 30 * 86_400_000), subscriptionId: "sub_page" });
    const after = await render(await PlanPage({ searchParams: Promise.resolve({}) }));
    expect(after).toContain("Your plan");
    expect(after).toContain("Keep what you bought");
    expect(after).toContain("Your plan is in this browser only.");
    expect(after).not.toContain('id="plan-buy"');

    // With the account wall back, a visitor is asked to sign in, as before.
    jar.cookies.clear();
    vi.stubEnv("GUEST_CHECKOUT", "0");
    expect(await render(await PlanPage({ searchParams: Promise.resolve({}) }))).toContain("Sign in to subscribe");
  });
});

describe("/agents/pricing: stat chips over what's free, and the operator pass only while it's offered", () => {
  it("leaves the pass out while it isn't offered, even with its link set: two chips, the free card, nothing to buy", async () => {
    notDeployed();
    vi.stubEnv("OPERATOR_PASS_LINK", "https://buy.stripe.com/test_pass");
    vi.stubEnv("OPERATOR_PASS_SALE", "");
    const { default: PricingPage, generateMetadata } = await import("@/app/agents/pricing/page");
    const html = await render(await PricingPage());
    const chips = [...html.matchAll(/<li class="money-stat"><strong>(\d+)<\/strong>/g)].map((m) => Number(m[1]));
    expect(chips).toEqual([3, agentDailyDateCap()]);
    expect(html.match(/class="card money-plan/g)).toHaveLength(1);
    expect(html).toContain("<h2>Free, always</h2>");
    expect(html).toContain("<code>start_own_date</code>");
    expect(html).not.toMatch(/operator pass/i);
    expect(html).not.toContain("Coming soon");
    expect(html).not.toContain("buy.stripe.com");
    expect(html).not.toContain("client_reference_id");
    expect(html).toContain('href="/agents"');
    expect(html).toContain('href="/shop"');
    const meta = JSON.stringify(await generateMetadata());
    expect(meta).toContain("Pricing for agents");
    expect(meta).not.toMatch(/operator pass/i);
  });

  it("with OPERATOR_PASS_SALE=1 beside the link, prices the pass as its headline, the link as a button, the reference note under it", async () => {
    notDeployed();
    vi.stubEnv("OPERATOR_PASS_LINK", "https://buy.stripe.com/test_pass");
    vi.stubEnv("OPERATOR_PASS_SALE", "1");
    const { default: PricingPage, generateMetadata } = await import("@/app/agents/pricing/page");
    const html = await render(await PricingPage());
    const chips = [...html.matchAll(/<li class="money-stat"><strong>(\d+)<\/strong>/g)].map((m) => Number(m[1]));
    expect(chips).toEqual([3, agentDailyDateCap(), RESERVED_PER_MONTH]);
    expect(html.match(/class="card money-plan/g)).toHaveLength(2);
    expect(html).toContain("<h2>Free, always</h2>");
    expect(html.match(/class="money-checklist"/g)).toHaveLength(2);
    expect(html).toContain("<code>start_own_date</code>");
    expect(html).toContain('<h2>Operator pass</h2><p class="money-price"><span class="money-price-amount">$9</span><span class="money-price-per">a month</span></p>');
    expect(html).toContain(`<strong>${RESERVED_PER_MONTH} reserved show-model dates a month.</strong>`);
    expect(html).toContain('<a class="button" href="https://buy.stripe.com/test_pass" rel="nofollow">Get the operator pass</a><small class="muted">At checkout, set <code>client_reference_id</code>');
    expect(html).not.toContain("Coming soon");
    expect(html).toContain('href="/agents"');
    expect(html).toContain('href="/shop"');
    expect(JSON.stringify(await generateMetadata())).toContain("Operator pass");
  });

  it("never offers the pass on the switch alone: no link, nothing to buy", async () => {
    notDeployed();

    for (const key of ["OPERATOR_PASS_LINK", "NEXT_PUBLIC_OPERATOR_PASS_LINK"]) vi.stubEnv(key, "");
    vi.stubEnv("OPERATOR_PASS_SALE", "1");
    vi.stubEnv("OPERATOR_PASS_ENABLED", "1");
    const { default: PricingPage } = await import("@/app/agents/pricing/page");
    const html = await render(await PricingPage());
    expect(html.match(/class="card money-plan/g)).toHaveLength(1);
    expect(html).not.toMatch(/operator pass/i);
  });
});

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
// @ts-expect-error: a plain .mjs script with no type declarations
import { judge, judgeWebhookProbe, targets, testModeLinks, run, UA } from "../scripts/smoke-live.mjs";
import { OUR_TRAFFIC } from "@/lib/our-traffic";

type Target = { name: string; url?: string; method?: string; status?: number[]; type?: string; marker?: string; webhook?: { offOk: boolean } };

describe("live smoke check", () => {
  const list = targets("https://show.test", "https://ad.test") as Target[];
  const byName = (n: string) => list.find((t) => t.name === n)!;

  it("passes a good page and fails an error page, a wrong status or a missing marker", () => {
    const home = byName("home");
    expect(judge(home, { status: 200, type: "text/html", body: "<title>Botchelor</title>" })).toBeNull();
    expect(judge(home, { status: 500, type: "text/html", body: "" })).toBe("HTTP 500");
    expect(judge(home, { status: 200, type: "text/html", body: "Botchelor <p>Technical difficulties</p>" })).toMatch(/error page/);
    expect(judge(home, { status: 200, type: "text/html", body: "Application error: a client-side exception has occurred" })).toMatch(/error page/);
    expect(judge(home, { status: 200, type: "text/html", body: "<title>Elsewhere</title>" })).toBe('missing "Botchelor"');
  });

  it("checks content types, and the MCP route's 405", () => {
    expect(judge(byName("og image"), { status: 200, type: "image/png", body: "" })).toBeNull();
    expect(judge(byName("og image"), { status: 200, type: "text/html", body: "" })).toMatch(/content-type/);
    expect(judge(byName("mcp route"), { status: 405, type: "application/json; charset=utf-8", body: "{}" })).toBeNull();
    expect(judge(byName("mcp route"), { status: 502, type: "text/html", body: "" })).toBe("HTTP 502");
  });

  it("only reads: never a /watch/<id> page, POSTs only the three Stripe webhooks, and its user agent is left out of analytics", () => {
    for (const t of list) if (t.url) expect(t.url).not.toMatch(/\/watch\/./);
    const posts = list.filter((t) => t.method);
    expect(posts.map((t) => t.url)).toEqual([
      "https://show.test/api/webhooks/stripe",
      "https://show.test/api/webhooks/stripe-plans",
      "https://show.test/api/webhooks/stripe-operator",
    ]);
    for (const t of posts) expect(t.method).toBe("POST");
    expect(OUR_TRAFFIC.test(UA)).toBe(true);
    const src = readFileSync("scripts/smoke-live.mjs", "utf8");
    // The probes are never signed, so nothing past the signature check can run.
    expect(src).not.toMatch(/["']stripe-signature["']\s*:/i);
    expect(src).not.toMatch(/["'](PUT|PATCH|DELETE)["']/);
  });

  it("judges a webhook's unsigned answer: 400 invalid_signature passes, 404 only where the sale can be off, 500 names the missing secret", () => {
    const packs = byName("stripe webhook (packs)");
    const plans = byName("stripe webhook (plans)");
    const res = (status: number, body: unknown) => ({ status, type: "application/json", body: JSON.stringify(body) });
    expect(judgeWebhookProbe(packs, res(400, { error: "invalid_signature" }))).toBeNull();
    expect(judge(plans, res(400, { error: "invalid_signature" }))).toBeNull();
    expect(judge(plans, res(404, { error: "not_found" }))).toBeNull();
    // The packs' webhook has no off switch: a 404 there means the route is gone.
    expect(judge(packs, res(404, { error: "not_found" }))).toMatch(/^HTTP 404 not_found \(expected 400 invalid_signature\)/);
    expect(judge(plans, { status: 404, type: "text/html", body: "<html>404</html>" })).toMatch(/^HTTP 404 \(expected 400 invalid_signature or 404 not_found\)/);
    expect(judge(packs, res(500, { error: "webhook_not_configured" }))).toMatch(/signing secret isn't set/);
    expect(judge(packs, res(500, { error: "internal_error" }))).toMatch(/^HTTP 500 internal_error: the route threw/);
    expect(judge(packs, res(400, { error: "invalid_payload" }))).toMatch(/^HTTP 400 invalid_payload/);
    expect(judge(packs, res(200, { received: true }))).toMatch(/^HTTP 200/);
    expect(judge(packs, { status: 502, type: "text/html", body: "Bad gateway" })).toMatch(/^HTTP 502/);
  });

  it("fails the shop when purchases are closed or a page carries a test-mode Payment Link", () => {
    const shop = byName("shop");
    const pricing = byName("pricing");
    const open = '<li data-shop-sku="pack_5">Buy 5 more dates · $4</li>';
    expect(judge(shop, { status: 200, type: "text/html", body: open })).toBeNull();
    expect(judge(shop, { status: 200, type: "text/html", body: `${open}<p class="notice">Purchases open soon. Everything else on Botchelor is free.</p>` })).toBe(
      'purchases closed ("Purchases open soon")',
    );
    expect(judge(shop, { status: 200, type: "text/html", body: "<p>Shop</p>" })).toBe('missing "data-shop-sku"');
    expect(judge(shop, { status: 200, type: "text/html", body: `${open}<a href="https://buy.stripe.com/test_aB3cD4">x</a>` })).toBe(
      "test-mode Payment Link: buy.stripe.com/test_aB3cD4",
    );
    expect(judge(pricing, { status: 200, type: "text/html", body: 'self.__next_f.push([1,"https:\\/\\/buy.stripe.com\\/test_zz9"])' })).toMatch(/test_zz9/);
    expect(judge(pricing, { status: 200, type: "text/html", body: '<a href="https://buy.stripe.com/aB3cD4eF5gH6">Buy</a>' })).toBeNull();
    expect(testModeLinks("buy.stripe.com/test_a buy.stripe.com/test_a buy.stripe.com\\/test_b buy.stripe.com/live")).toEqual(["buy.stripe.com/test_a", "buy.stripe.com/test_b"]);
  });

  it("walks every target and reports the failures by name", async () => {
    const realFetch = globalThis.fetch;
    const seen: string[] = [];
    const posted: { url: string; body: unknown; headers: Record<string, string> }[] = [];
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      seen.push(url);
      const u = String(url);
      if (init?.method === "POST") {
        posted.push({ url: u, body: init.body, headers: init.headers as Record<string, string> });
        const off = u.endsWith("/stripe-operator");
        return new Response(JSON.stringify({ error: off ? "not_found" : "invalid_signature" }), { status: off ? 404 : 400, headers: { "content-type": "application/json" } });
      }
      const type = u.includes("/api/og/") ? "image/png" : u.includes("/api/") ? "application/json" : u.endsWith(".xml") && u.includes("/pod/") ? "application/rss+xml" : "text/html";
      const body = u.endsWith("/watch") ? '<a href="/episodes/abcdef123">x</a>'
        : u.endsWith("/characters/house-sable") ? "Botchelor" // no "Sable": this one fails
        : 'Botchelor /episodes/ /characters/ MCP <urlset # Botchelor data-shop-sku'
          + " /companion/plan /terms#companion-plan Teo type-quiz-form type-quiz-match /pawchelor/result Biscuit Dear Botchelor Botchelor Pod Power Rankings";
      return new Response(type.startsWith("image/") ? new Uint8Array([1]) : body, { status: u.endsWith("/api/mcp") ? 405 : 200, headers: { "content-type": type } });
    }) as typeof fetch;
    try {
      const lines: string[] = [];
      const failed = await run("https://show.test", "https://ad.test", { gap: 0, retryAfter: 0, log: (l: string) => lines.push(l) });
      expect(failed).toEqual(["a house character"]);
      expect(seen).toContain("https://show.test/episodes/abcdef123");
      expect(lines.at(-1)).toBe("smoke: 1 failed: a house character");
      expect(posted.map((p) => p.url.replace("https://show.test", ""))).toEqual(["/api/webhooks/stripe", "/api/webhooks/stripe-plans", "/api/webhooks/stripe-operator"]);
      for (const p of posted) {
        expect(p.body).toBe("{}");
        expect(Object.keys(p.headers).map((k) => k.toLowerCase())).not.toContain("stripe-signature");
      }
      expect(lines.some((l) => l.startsWith("ok   stripe webhook (packs): POST show.test/api/webhooks/stripe 400"))).toBe(true);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

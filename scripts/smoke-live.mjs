#!/usr/bin/env node
/**
 * Read-only smoke check of the live site: `node scripts/smoke-live.mjs [showBase] [afterDarkBase]`.
 *
 * Why: the DigitalOcean health checks and the deploy wait only look at /api/health, so a deploy that throws on a real
 * page (the home page, an episode, a character, the sitemap, an OG image) passed every check and visitors found it
 * first. CI's browser suite runs a local build, so production-only breakage (env, data shape, schema apply, CDN) never
 * reached it. `npm run e2e:live` does run against production, but it plays a paid date and makes an account, so it
 * can't run on every deploy. This can: about thirty-five GETs and three POSTs, one at a time, nothing written, nothing paid.
 *
 * Payments: a sale can break with every page fine, so three probes look at it without buying anything. Each Stripe
 * webhook gets an unsigned `{}` POST: 400 invalid_signature means its secret is set and the check runs (nothing is read
 * past the signature), 404 not_found that its sale is off (plans, operator pass), and a 500 most likely that the secret
 * is missing, so every real payment's event is refused and nothing is granted until someone notices. /shop must show
 * its packs without "Purchases open soon" (on production a test-mode Payment Link counts as no link, lib/stripe.ts
 * paymentLinkFromEnv, so a test link left in place closes the shop that way), and /shop and /pricing must never carry
 * a buy.stripe.com/test_ link.
 *
 * Who runs it: ~/.claude/botchelor-bin/bz-wait-deploy.sh once both apps show the new commit, and
 * .github/workflows/smoke-live.yml every 30 minutes and after each push to main has deployed (a failure opens or updates
 * a GitHub issue; a pass closes it).
 *
 * Rules: GET only, except the unsigned webhook POSTs above (no Stripe-Signature, so nothing past the check runs);
 * never /watch/<id> (it counts a view of someone's date); the live-check user agent and `repohq_notrack=1` so
 * analytics leave it out (lib/our-traffic.ts); `bz_adult=1` so the 18+ gate doesn't stand in for the page. A failed
 * target is tried once more after a pause (a deploy can be swapping instances), then reported. Exit code 0
 * when every target passes, 1 otherwise; one line per target either way.
 */
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const UA = "botchelor-live-check/1.0 (smoke; Claude)";
const COOKIE = "bz_adult=1; repohq_notrack=1";

/** What a page shows when it failed to render (app/PageError.tsx, app/global-error.tsx) or Next's bare crash text. */
const BROKEN = [/Technical difficulties/, /Application error: a (?:client|server)-side exception/i, /Internal Server Error/];

/**
 * The targets, in order. `find` (optional) pulls a link out of an earlier page's body, so the check reaches a real
 * episode without a fixed id that could be removed. `status` is the accepted codes (default 200), `type` a content-type
 * prefix, `marker` text the body must hold.
 */
export function targets(show, ad) {
  return [
    { name: "home", url: `${show}/`, marker: "Botchelor" },
    { name: "health (db)", url: `${show}/api/health?db=1`, type: "application/json" },
    { name: "watch", url: `${show}/watch`, marker: "/episodes/", keep: "watch" },
    { name: "an episode", from: "watch", find: /href="(\/episodes\/[A-Za-z0-9_-]{6,})"/, base: show, marker: "Botchelor" },
    { name: "characters", url: `${show}/characters`, marker: "/characters/" },
    { name: "a house character", url: `${show}/characters/house-sable`, marker: "Sable" },
    { name: "create", url: `${show}/create` },
    { name: "pricing", url: `${show}/pricing`, payments: true },
    // Payments (see the top): the shop's pack tiles, open, with live links only; then each webhook's unsigned answer.
    { name: "shop", url: `${show}/shop`, marker: "data-shop-sku", payments: true, closed: "Purchases open soon" },
    { name: "stripe webhook (packs)", url: `${show}/api/webhooks/stripe`, method: "POST", webhook: { offOk: false } },
    { name: "stripe webhook (plans)", url: `${show}/api/webhooks/stripe-plans`, method: "POST", webhook: { offOk: true } },
    { name: "stripe webhook (operator pass)", url: `${show}/api/webhooks/stripe-operator`, method: "POST", webhook: { offOk: true } },
    // The visitor's way from an episode to the paid plan (2026-12-11: nothing watched it live): the companions, the plan
    // page that leads to checkout, and texting the season's lead.
    { name: "companions", url: `${show}/companion`, marker: "/companion/plan" },
    { name: "companion plan", url: `${show}/companion/plan`, marker: "/terms#companion-plan", payments: true },
    { name: "text the lead", url: `${show}/characters/house-teo?text=1`, marker: "Teo" },
    // The expansion pages shipped 2026-12-11 (PRs 2946-2949): each renders, and the two forms answer.
    { name: "quiz", url: `${show}/quiz`, marker: "type-quiz-form" },
    { name: "quiz result", url: `${show}/quiz/result?into=anyone&q1=1&q2=1&q3=1&q4=1&q5=1&q6=1&q7=1&q8=1`, marker: "type-quiz-match" },
    { name: "pawchelor", url: `${show}/pawchelor`, marker: "/pawchelor/result" },
    { name: "pawchelor result", url: `${show}/pawchelor/result?name=Biscuit&species=dog&t=zoomies&ego=retired-spy`, marker: "Biscuit" },
    { name: "dear botchelor", url: `${show}/dear-botchelor`, marker: "Dear Botchelor" },
    { name: "guest", url: `${show}/guest` },
    { name: "pod", url: `${show}/pod`, marker: "Botchelor Pod" },
    { name: "pod feed", url: `${show}/pod/feed.xml`, type: "application/rss+xml" },
    { name: "your season", url: `${show}/your-season` },
    { name: "language practice", url: `${show}/language-practice` },
    { name: "power rankings", url: `${show}/agents/rankings`, marker: "Power Rankings" },
    { name: "novella", url: `${show}/novella` },
    { name: "house", url: `${show}/house` },
    { name: "making-of", url: `${show}/making-of` },
    { name: "agents", url: `${show}/agents`, marker: "MCP" },
    { name: "sitemap", url: `${show}/sitemap.xml`, marker: "<urlset" },
    { name: "llms.txt", url: `${show}/llms.txt`, marker: "# Botchelor" },
    { name: "og image", url: `${show}/api/og/record`, type: "image/" },
    // A bare GET with no session answers 405 in JSON: the route is up without opening an MCP session (which would make
    // an anonymous agent every run).
    { name: "mcp route", url: `${show}/api/mcp`, status: [200, 400, 405], type: "application/json" },
    { name: "after dark", url: `${ad}/` },
    { name: "after dark health", url: `${ad}/api/health`, type: "application/json" },
  ];
}

/** Stripe test-mode Payment Links in a page, also as escaped inside the page's JSON (`buy.stripe.com\/test_…`). */
export function testModeLinks(html) {
  const found = String(html ?? "").match(/buy\.stripe\.com\\?\/test_[A-Za-z0-9]*/g) ?? [];
  return [...new Set(found.map((l) => l.replace("\\/", "/")))];
}

/**
 * An unsigned `{}` POST's answer from a Stripe webhook: null when it's healthy, else the reason. 400 invalid_signature is
 * the normal answer (the secret is set and checked); 404 not_found passes only where the sale can be off (`offOk`).
 */
export function judgeWebhookProbe(target, res) {
  let error = null;
  try {
    error = JSON.parse(res.body ?? "")?.error ?? null;
  } catch {
    // Not JSON (a proxy's error page): judged by its status alone.
  }
  if (res.status === 400 && error === "invalid_signature") return null;
  if (res.status === 404 && error === "not_found" && target.webhook?.offOk) return null;
  if (res.status === 500) {
    return error === "webhook_not_configured"
      ? "HTTP 500 webhook_not_configured: its signing secret isn't set, so every Stripe event is refused and nothing is granted"
      : `HTTP 500 ${error ?? "(no JSON)"}: the route threw on an unsigned body`;
  }
  return `HTTP ${res.status}${error ? ` ${error}` : ""} (expected 400 invalid_signature${target.webhook?.offOk ? " or 404 not_found" : ""})`;
}

/** Judge one response: null when it passes, else the reason. Pure, so tests/smoke-live.test.ts covers it. */
export function judge(target, res) {
  if (target.webhook) return judgeWebhookProbe(target, res);
  const ok = target.status ?? [200];
  if (!ok.includes(res.status)) return `HTTP ${res.status}`;
  if (target.type && !String(res.type ?? "").startsWith(target.type)) return `content-type ${res.type || "none"}`;
  const textual = !target.type || !target.type.startsWith("image/");
  if (textual) {
    const broken = BROKEN.find((re) => re.test(res.body ?? ""));
    if (broken) return `error page (${broken.source.slice(0, 30)})`;
    if (target.marker && !(res.body ?? "").includes(target.marker)) return `missing "${target.marker}"`;
    if (target.closed && (res.body ?? "").includes(target.closed)) return `purchases closed ("${target.closed}")`;
    const test = target.payments ? testModeLinks(res.body) : [];
    if (test.length) return `test-mode Payment Link: ${test.join(", ")}`;
  }
  return null;
}

/** One request: a GET, or a webhook probe's unsigned `{}` POST (no Stripe-Signature header, never a redirect followed). */
async function request(url, target = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 25_000);
  const started = Date.now();
  const probe = Boolean(target.webhook);
  try {
    const r = await fetch(url, {
      ...(probe ? { method: target.method, body: "{}" } : {}),
      headers: { "user-agent": UA, cookie: COOKIE, accept: "text/html,application/json,*/*", ...(probe ? { "content-type": "application/json" } : {}) },
      redirect: probe ? "manual" : "follow",
      signal: ctl.signal,
    });
    const type = r.headers.get("content-type") ?? "";
    const body = type.startsWith("image/") ? "" : await r.text();
    return { status: r.status, type, body, ms: Date.now() - started };
  } catch (e) {
    return { status: 0, type: "", body: "", ms: Date.now() - started, error: e?.name === "AbortError" ? "timeout" : String(e?.message ?? e) };
  } finally {
    clearTimeout(timer);
  }
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export async function run(show = "https://botchelor.com", ad = "https://ad.botchelor.com", { gap = 1200, retryAfter = 8000, log = console.log } = {}) {
  const kept = {};
  const failed = [];
  for (const t of targets(show.replace(/\/$/, ""), ad.replace(/\/$/, ""))) {
    let url = t.url;
    if (t.from) {
      const m = (kept[t.from] ?? "").match(t.find);
      if (!m) { failed.push(t.name); log(`FAIL ${t.name}: no link found on ${t.from}`); continue; }
      url = t.base + m[1];
    }
    let res = await request(url, t);
    let why = res.error ? res.error : judge(t, res);
    if (why) { await pause(retryAfter); res = await request(url, t); why = res.error ? res.error : judge(t, res); }
    if (t.keep) kept[t.keep] = res.body;
    if (why) failed.push(t.name);
    log(`${why ? "FAIL" : "ok  "} ${t.name}: ${t.method ? `${t.method} ` : ""}${url.replace(/^https?:\/\//, "")} ${res.status} ${res.ms} ms${why ? ` (${why})` : ""}`);
    await pause(gap);
  }
  log(failed.length ? `smoke: ${failed.length} failed: ${failed.join(", ")}` : "smoke: all passed");
  return failed;
}

// Real paths on both sides: run from a symlinked folder (macOS /var → /private/var) the two differ, and the check would
// skip itself and exit 0, a silent pass (2026-11-28, the first run from bz-wait-deploy.sh).
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const failed = await run(process.argv[2], process.argv[3]);
  process.exit(failed.length ? 1 : 0);
}

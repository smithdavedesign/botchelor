# Pages kept at Cloudflare's edge

Since 2026-12-10 (the Dec 9 site audit's item 6). Before, Cloudflare kept only files (`/_next/`, cast pictures, share
pictures); every page was rendered by the show's one instance, for every visitor.

## What's kept, for whom

- **Pages:** the PG show's read-only landing pages (`lib/edge-cache.ts` `EDGE_PAGES`/`EDGE_PREFIXES`: home, Watch,
  dates, characters and each character, episodes, seasons, shows, couples, creators, the reunion, the house, hall of
  fame, calendar, FAQ, pricing, about, press, the AI dating show pages, guides, alternatives, the Sunday recaps), and
  their `/xx/` language versions.
- **Visitors:** only a first visit with no cookie of ours (`bz_…`): not signed in, no language or theme picked, the
  18+ gate not passed, no consent choice yet. No query string. Not a bot (`lib/bots.ts` in the app; the user agent at
  Cloudflare). Everyone else gets the page rendered for them, as before.
- **How long:** 5 minutes (`EDGE_SECONDS`). Browsers keep nothing (they still get `private, no-store`).
- **Copies:** one per page, language (the browser's Accept-Language narrowed to our eight) and place (country and
  region), so the consent banner (EEA/UK/CH) and After Dark's blocked places stay right.
- **Never:** After Dark, Companion, accounts, the shop, anything gated, `/api`, a non-200 answer.

The app marks a page it may keep (`x-bz-edge: public`, `Vary: Accept-Language, X-Bz-Place`) in `proxy.ts` (Next replaces
that Vary when it renders, so `lib/edge-vary.ts` adds it back); the three
rules below keep what's marked. Without the rules nothing is kept. A page without the place stamp is never marked, so a
missing transform rule caches nothing rather than the wrong thing.

**What it costs:** a cached hit never reaches the app, so the proxy's landing count (`lib/landing.ts`) can't see it. A
marked page counts its landing from the browser instead (`app/EdgeLanding.tsx` → `/api/landing`), on every load, hit
or not. Bots always reach the app, so `bot_visit` counts are unchanged. A kept page reuses its CSP nonce for those 5
minutes (the policy and the page are kept together, so they still match).

## The three Cloudflare rules (dashboard, any computer)

Open https://dash.cloudflare.com, sign in, click **botchelor.com**.

### 1. Stamp where the visitor is (Request Header Transform Rule)

1. Left menu: **Rules** → **Overview**. Click **Create rule** → **Request Header Transform Rule**.
2. Rule name: `Place stamp for the page cache`.
3. **If incoming requests match**: pick **All incoming requests**.
4. **Then**: **Set dynamic**. Header name: `x-bz-place`. Value: `concat(ip.src.country, "-", ip.src.region_code)`
5. Click **Deploy**.

### 2. Which requests may use the cache (Cache Rule)

1. Left menu: **Caching** → **Cache Rules**. Click **Create rule** (the **Cache Rules** tab, not Cache Response Rules).
2. Rule name: `Show pages for first-time visitors`.
3. **If incoming requests match**: **Custom filter expression**, then click **Edit expression** and paste
   `EDGE_RULE_EXPRESSION` from `lib/edge-cache.ts` (one line, below).
4. **Cache eligibility**: **Eligible for cache**.
5. **Edge TTL**: **Use cache-control header if present, bypass cache if not**.
6. **Browser TTL**: **Respect origin TTL**.
7. **Vary** → **Add setting**: keep **Normalize values**. **Add request header** `accept-language`, **Normalize
   values**, and under **Normalized languages** pick `en`, `es`, `pt`, `fr`, `de`, `ja`, `ko` from the list and type
   `id` (it offers **Create "id"**). Don't press Enter in that box: it deploys the form.
8. **Place at**: **First**, so the older rules for sitemaps and share pictures still win on their own paths. Click
   **Deploy**.

```
(http.host eq "botchelor.com" and http.request.method eq "GET" and http.request.uri.query eq "" and http.request.uri.path.extension eq "" and not starts_with(http.request.uri.path, "/api/") and not starts_with(http.request.uri.path, "/_next/") and not starts_with(http.request.uri.path, "/after-dark") and not http.cookie contains "bz_" and not http.cookie contains "repohq_notrack" and http.user_agent ne "" and not lower(http.user_agent) contains "bot" and not lower(http.user_agent) contains "crawl" and not lower(http.user_agent) contains "spider" and not lower(http.user_agent) contains "slurp" and not lower(http.user_agent) contains "preview" and not lower(http.user_agent) contains "facebookexternalhit" and not lower(http.user_agent) contains "externalagent" and not lower(http.user_agent) contains "whatsapp" and not lower(http.user_agent) contains "headless" and not lower(http.user_agent) contains "python" and not lower(http.user_agent) contains "curl" and not lower(http.user_agent) contains "wget" and not lower(http.user_agent) contains "http" and not lower(http.user_agent) contains "fetch" and not lower(http.user_agent) contains "gpt" and not lower(http.user_agent) contains "claude" and not lower(http.user_agent) contains "anthropic" and not lower(http.user_agent) contains "perplexity")
```

### 3. Keep what the app marked (two Cache Response Rules)

1. **Caching** → **Cache Rules** → the **Cache Response Rules** tab. Click **Create rule**.
2. Rule name: `Keep marked show pages`. **Custom filter expression** → **Edit expression**:
   `http.response.code eq 200 and any(http.response.headers["x-bz-edge"][*] eq "public")`
3. **Then**: **Modify cache-control directives**. Set `s-maxage` = `300`; remove `no-store`; remove `private`;
   remove `no-cache`. Turn **Cloudflare only** on for each one (browsers keep getting `no-store`). Click **Deploy**.
4. **Create rule** again. Name `Drop cookies from marked show pages`, the same expression, **Then**: **Strip headers**
   → **Set-Cookie**. Click **Deploy**.

### Check it (PowerShell on Windows, Terminal on a Mac)

```
curl.exe -s -o NUL -D - https://botchelor.com/watch -A "Mozilla/5.0 Chrome/131" | findstr /i "cf-cache-status x-bz-edge"
```

Run it twice: the second says `cf-cache-status: HIT`. The answer's `Vary` must list `Accept-Language, X-Bz-Place`;
if it doesn't, turn rule 3 off (Spanish visitors would get the English copy). With `-H "Cookie: bz_uid=x"` added it says `DYNAMIC` or
`BYPASS`, never `HIT`. With `-H "Accept-Language: es"` the first answer is a `MISS` again (Spanish is its own copy).

### Turn it off

Any one of: disable rule 2 (Caching → Cache Rules, the toggle), or **Caching → Configuration → Purge Everything** to
drop what's kept now. The app's mark does nothing on its own.

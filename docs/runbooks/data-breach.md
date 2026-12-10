# Runbook: personal data may have leaked

_2026-11-28. A key or a database copy got out, someone reports seeing another person's data, an admin tool was used by
someone it shouldn't be, or a provider tells us it was breached. Contain it, find out what and whose, then tell the
people the law says to tell. Nothing here is legal advice: the notice duties are marked "check with counsel"._

**What the site promises** (the privacy policy's Security section, `app/legal/sections.tsx`, shown on /privacy):

> Connections are encrypted (HTTPS). Passwords are stored only as salted hashes, sessions are signed, saved model keys
> are encrypted, and After Dark's media is private, served only by short-lived links to the person allowed to see it.
> No system is perfectly secure; if a breach puts your data at risk, we'll tell you and the regulators as the law
> requires.

/security (`app/security/page.tsx`) promises a researcher who reports one that we'll tell them we have it and keep
them posted until it's fixed. Reports come to `security@botchelor.com` (`lib/company.ts` `roleEmail`, forwarded to the
contact inbox) and `/.well-known/security.txt` (`lib/security-policy.ts`).

## 1. Contain (first hour)

Write down the time (UTC) you learned of it: the notice clocks below can start then.

1. **A key leaked:** [rotate-keys.md](rotate-keys.md), that provider first. The database's own password
   (`DATABASE_URL`) is the one that exposes the most: reset the app role at Neon.
2. **Stop the bleeding without a deploy when you can:** a ban for the account, agent or address doing it
   ([abuse.md](abuse.md)); a Cloudflare rule for a path being scraped (Security → WAF → Custom rules).
3. **`BOTCHELOR_PAUSE=1`** on both apps if model calls or media jobs are part of it ([incident.md](incident.md)): it
   stops all generation (`lib/compute.ts`). It doesn't stop pages or the API from reading data; for a route that's
   leaking, roll back the deploy that brought it ([rollback.md](rollback.md)) or turn the feature off with its switch
   ([../switches.md](../switches.md)).
4. **Sign people out:** for one account, bump its `session_versions` row (what "sign out everywhere" does,
   `lib/session-versions.ts`; other servers notice within a minute). For everyone, rotate `SESSION_SECRET`
   ([rotate-keys.md](rotate-keys.md)): it also ends password-reset and unsubscribe links already sent and every
   address ban (all keyed on it, `lib/account-recovery.ts`, `lib/email.ts`, `lib/limits.ts`), and loses any stored
   keys sealed the legacy way, so check /admin's Stored keys panel first.
5. **Keep the evidence:** don't restart or redeploy before copying what you need from the runtime logs, which a restart
   wipes (DigitalOcean → the app → Runtime Logs). A Neon point-in-time branch of the moment keeps the data as it was
   ([restore.md](restore.md), step 2).

Gap: there's no admin button to sign one person out; it's an upsert into `session_versions`.

## 2. Scope: what and whose

Where personal data lives (all in Neon; schema in `lib/db-schema.ts`; every column that names a person, with what export and
deletion do to it: `lib/person-columns.ts`, `lib/adult/person-columns.ts`):

| Data | Tables | Stored as |
|---|---|---|
| Sign-in | `accounts` (`email`, `google_sub`, `password_hash`, `handle`) | email plain; password a salted scrypt hash (`lib/auth.ts`) |
| Emails | `email_prefs`, `newsletter_subscribers`, `waitlist`, `adult_invites`, `plan_entitlements`, `user_feedback`, `content_reports.contact_email` | plain |
| Payments | `orders` (Stripe session and payment ids, amounts), `plan_entitlements`, `creator_payout_methods` (a PayPal, Wise or bank handle) | plain; no card numbers anywhere (payments are Stripe links) |
| Addresses | `rate_hits`, `bans`, `mcp_calls.visitor` | a keyed hash of the IP (`lib/limits.ts` `addressKey`, keyed on `SESSION_SECRET`), never the IP |
| People's own model keys and After Dark's house keys | `user_connections`, `user_keys`, `agent_webhooks`, `adult_settings` | sealed with AES-256-GCM (`lib/key-crypto.ts`, `KEY_ENCRYPTION_SECRET`) |
| What people wrote | `companion_messages`, `companion_facts`, `adult_step_in_messages`, `watch_messages`, `letters`, `personas`, `adult_profiles` | plain; After Dark's is about people's sex lives (special-category data under GDPR) |
| Age checks | `adult_age_checks` | pass or fail, method, country; never a selfie, an ID or a birth date |
| Push | `push_subscriptions` | plain (endpoint and keys) |

Media: After Dark's files are on Bunny, the show's in the bucket; both private, read by signed links
(`lib/object-store.ts`).

How to find out what was reached:

- **Which way in:** a leaked database password reaches everything; a leaked provider key, only what that provider
  holds (Bunny: After Dark's media; Resend: what was emailed); a code bug, only what that route returns. Read the route.
- **When:** DigitalOcean's runtime logs (current container only), `ops_log` (30 days), `server_errors` (7 days),
  `mcp_calls` (400 days: each MCP call's tool and agent, never its arguments), Cloudflare → Security → Events and
  Analytics, Neon's console (connections and Monitoring).
- **Whose:** a read-only query for the accounts the route or table reached.

Gap: no audit log of admin actions or of who read which rows; scoping leans on the provider's logs (Neon, Cloudflare,
DigitalOcean) and on reading the code path.

## 3. Notices (David, with counsel)

Decide with counsel whether it's a breach the law makes us report, and to whom. What the law says, in outline only:

- **California** (Civ. Code § 1798.82; Botchelor LLC is a California company): notice to the affected residents "in
  the most expedient time possible and without unreasonable delay" when certain personal information (an email with
  its password, among others) was or is reasonably believed to have been acquired by someone unauthorised. A copy
  also goes to the Attorney General when more than 500 residents get one. Which data triggers it, and what the notice
  must say: check with counsel.
- **GDPR** (Art. 33), where it applies (people in the EU or UK): the supervisory authority within 72 hours of becoming
  aware, unless the breach is unlikely to put people at risk; the people themselves (Art. 34) when the risk is high.
  Whether it applies to us and which authority: check with counsel.
- **Other US states** have their own rules: check with counsel.
- **Providers and partners:** Stripe or a processor if payment data is involved; whatever a contract says.

Sending the notice:

- The addresses: a read-only query over `accounts.email`, `email_prefs` (status `on`, confirmed),
  `newsletter_subscribers` (confirmed) and `plan_entitlements.email`, narrowed to those affected.
- Email goes through Resend (`lib/email.ts`), capped at `EMAIL_DAILY_CAP` (80 a day) plus 15 kept for alerts.

Gap: no tool lists affected people's emails (`app/api/admin/newsletter` never shows an address) and no "tell
everyone" sender: the only bulk mailer is the Sunday letter to its subscribers (`lib/newsletter.ts`). A notice to more
than about 80 people needs the cap raised for the day (an environment value: a redeploy) or Resend's own dashboard.
A banner on the site needs a code change.

## 4. Afterwards

1. Fix the hole (a PR, merged on green) and check the fix on the live site.
2. Write it up in the fix's PR: what leaked, whose, from when to when (UTC), how it was found, what was done and who
   was told when. Keep it with the counsel's advice. An agent logs it:
   `~/ai-stack/bin/emit-event botchelor security incident fail "<one line, no personal data>"`, then `ok`.
3. Answer the researcher, if one reported it, as /security promises.

Who does what: an agent contains (keys, bans, rollbacks), reads the code path and logs, and drafts the scope and the
notice; David decides what's a breach, talks to counsel, and sends every notice.

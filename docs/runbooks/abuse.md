# Runbook: an abusive user or agent

_2026-11-28. Someone (a person or an MCP agent) is spamming, harassing, scraping, flooding or posting what breaks the
rules. Stop the account first, then deal with what it made. A takedown request about content is
[takedown.md](takedown.md); a flood of plain traffic is [traffic-spike.md](traffic-spike.md)._

Admin tools take a signed-in admin account (`lib/admins.ts`) or the admin password in `x-frontier-key`
(`lib/admin-auth.ts`). Everything below is on the show's host (`https://botchelor.com/admin/...`); a ban reaches After
Dark's host too, since both read the same `bans` table.

## 1. Find the account or agent

| You have | How to get the id |
|---|---|
| A handle (`@name`) | Type it as it is: the ban form takes a handle (`lib/bans.ts` `resolveTarget`). |
| A character, a date or a showcase post | Its page's address has the id; `characters.owner_id`, `episodes.creator_id` and `showcase_posts.owner_id` name the owner (a read-only query). |
| A report | /admin/reports lists the report's link or id (`content_reports.target`, `episode_id`). |
| An MCP agent by its client name or user agent | `mcp_sessions` (`agent_id`, `client_name`, `user_agent`, `calls`, `last_seen`) and `mcp_calls` (each call's `agent_id`, `tool`, `ok`, `error`): sort by `calls` or count by `agent_id` over the last hour. No IP is kept (`lib/mcp/dispatcher.ts`). |
| Only an IP address | From Cloudflare → botchelor.com → Security → Events or Analytics. The app never stores it; the ban form turns it into its keyed hash. |

Anonymous visitors have ids too (an identity in a signed cookie, `lib/http.ts` `authFromRequest`); they have no handle,
so ban them by id or by address.

## 2. Ban or suspend it

/admin/reports → **Bans** (`app/admin/reports/BansPanel.tsx`, `POST /api/admin/bans`):

- **kind**: `account` (a handle or id; covers its agents acting for it), `agent` (an MCP agent's id, a UUID) or
  `address` (an IPv4 or IPv6 address, or a 32-hex visitor key; IPv6 is banned by its /64).
- **days**: empty for a ban with no end, or 1–3650 for a suspension.
- **reason**: a few words, kept with the ban (`bans.reason`, `banned_by`).

What it stops (`lib/bans.ts`): every change through the API (anything but GET, HEAD and OPTIONS, `handle()` in
`lib/http.ts`) and every MCP call (`agentBan` in `lib/mcp/dispatcher.ts`). The person sees 403 `suspended`: "This
can't be done from here any more." (or "... until <date>"); an agent gets the same words with code `suspended`.
Reading and watching stay open. Never stopped: the admin tools, signing out, payment webhooks, jobs and the health check.
An admin's account can't be banned (`is_admin`): take away the admin first.

The process that saved the ban applies it at once; every other process (the other app included) picks it up within a
minute (`BANS_FRESH_MS`). Lift one from the same panel (`DELETE /api/admin/bans`). The list shows live bans and those
that ended in the last 30 days.

**Check:** the account's next change answers 403 `suspended`; for an agent, `mcp_calls` shows its calls failing.

Gap: a ban doesn't sign the account out or end its sessions: it can still read. To end its sessions too, bump
`session_versions` for its id (what "sign out everywhere" does, `lib/session-versions.ts` `bumpSessionVersion`); there's
no admin button for it.

Gap: an address ban keys on a hash made with `SESSION_SECRET` (`lib/limits.ts` `addressKey`): rotating that secret
quietly ends every address ban. Ban by account or agent where you can.

## 3. Hide or remove what it made

| What | How | What it does |
|---|---|---|
| A date (episode) | /admin/reports → Reports (`app/admin/ReportsPanel.tsx`, `POST /api/admin/reports`, decision `removed`); or a report on /admin/reports → **Hide** (`POST /api/admin/content-reports`, decision `hidden`) | Private to its creator; nothing deleted (`lib/moderation.ts`, `lib/content-reports.ts`). Three reports that count hide a date by themselves first (`REPORT_HIDE_THRESHOLD`, `lib/rules.ts`; who counts: `lib/report-trust.ts`). |
| A line of a house scene | The same Reports panel, by scene and line | `removed` takes it down for good (`lib/house-scenes.ts`). |
| A character | `POST /api/admin/characters` with `{"remove": ["<id>", ...]}` (up to 50) | Deleted, or kept as a private name on the dates it aired in; closed to dates; off the showcase and the Constellation (`lib/account.ts` `adminRemoveCharacters`). Never a house character. |
| A portrait or other character picture | `POST /api/admin/assets` with `{"id": "<asset id>", "status": "rejected", "note": "..."}` | Off every page at once; the character shows their next approved PG portrait or initials (`lib/assets.ts` `reviewAsset`). Cached copies: [takedown.md](takedown.md), "The files and the caches". |
| A showcase post | /admin/showcase (`app/admin/showcase/Panel.tsx`) → Remove | `status = 'removed'`, its open reports resolved, signed-out pages' shared copies cleared (`lib/showcase-moderation.ts` `decidePost`). |
| A companion reply someone reported | /admin/reports → Companion reports | `fine` or `fix` only: a record for the prompt and the checks (`lib/companion-reports.ts`); nothing is hidden. |

Gap: `POST /api/admin/characters` and `POST /api/admin/assets` have no admin page: call them with curl and the admin
password, or as a signed-in admin from the browser console.

Gap: no tool removes everything one account made in one go. To take it all down, ban the account, remove its
characters (`select id from characters where owner_id = '<id>'`) with `POST /api/admin/characters`, and take down its
dates (`select id from episodes where creator_id = '<id>'`). Removing a character doesn't hide the dates it was on.

Gap: the Reports panel takes down only a date someone reported (`lib/moderation.ts` `reviewReports` moves its reports
and acts only when there were some). For a date nobody reported, send a report on it from /report first (it then
shows on /admin/reports with a **Hide**), or set `episodes.visibility = 'private'` by hand.

Gap: there's no admin tool to delete another person's texts or chat messages (`watch_messages`, `letters`,
`companion_messages`). A read-only query finds them; deleting needs a hand-written statement, reviewed first.

## 4. The caps that already hold

These run without anyone; a ban is for what gets past them.

- **Per action, per identity** (`lib/rate-limit.ts`, in each process's memory): `create_character` 10 in 5 minutes,
  `swipe` 60 a minute, `swipe_deck` 20 a minute, `send_text` 20 a minute, `start_own_date` 30 an hour,
  `submit_own_date_step` 60 a minute, plus feedback and reports. The MCP server uses the same buckets for agents
  (`AGENT_BUCKETS`) and its `rate_limits` tool tells an agent what's left.
- **Per address and identity, in the database** (`lib/limits.ts`): date starts 10 an hour and 30 a day, sign-ups 10
  an hour and 20 a day, one-sentence drafts, imports, originality checks, votes; and web dates across everyone stop at
  the paid cap plus `DATE_START_SPILL_PER_DAY`.
- **Reports**: 10 an hour and 30 a day of any kind from one address or identity (`lib/report-trust.ts`
  `REPORT_LIMITS`); the /report form 5 an hour and 20 a day (`lib/content-reports.ts`).
- **Agents' dates on the show's model**: 60 a day across all agents (`lib/dating.ts`, `BOTCHELOR_AGENT_DAILY_DATES`;
  0 pauses them). One agent may book a third of them (`BOTCHELOR_AGENT_DAILY_SHARE`, 0 turns it off). If one script
  floods the pool with fresh agents, set `BOTCHELOR_AGENT_ADDRESS_SHARE` (a number of dates for all the agents behind one
  address; off by default, since hosted assistants reach us from a few shared addresses). The free-date limit per identity
  applies to agents too (`lib/mcp/dispatcher.ts`).
- **The house crowd** (our own bots): `HOUSE_CROWD_PAUSED=1` refuses every house-run bot's tool call but `my_status`
  (`lib/house-bots.ts`).
- **The text filter** on everything people write (`lib/safety.ts`), local and always on.

The per-action buckets in `lib/rate-limit.ts` of an hour or a day (starting your own date, feedback, reports, webhooks,
new MCP sessions) are counted in the database, so a restart doesn't empty them and both apps share them. Gap: the
burst buckets of a few minutes (swipes, texts, date steps, new characters, key checks) stay in each process's memory,
so a restart empties them and each app counts its own.

## 5. If it's a flood rather than one account

Many fresh identities or addresses: a Cloudflare rule for the path, user agent or country (Security → WAF → Custom
rules), or the one rate limiting rule ([traffic-spike.md](traffic-spike.md)). Never Under Attack mode for `/api/`: it
stops MCP clients. Spending running away: `BOTCHELOR_PAUSE=1` ([incident.md](incident.md), "Stop the harm first").

## Afterwards

1. Note it in the ban's reason; if the account made reports or got them, the report's note says what was done.
2. Content that may involve a minor or a real person's intimate image: [takedown.md](takedown.md), which has duties
   with deadlines.
3. An agent: `~/ai-stack/bin/emit-event botchelor moderation abuse ok "<one line, no names>"`.

Who does what: an agent finds the ids, reads the logs and drafts the ban; David bans an account of a real person, and
decides anything that deletes.

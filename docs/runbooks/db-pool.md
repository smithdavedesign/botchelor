# The database pool is full (Neon is up)

Each app process talks to Neon through one connection pool (`lib/db.ts` `createPool`): `DB_POOL_SIZE` connections
(default 10), and a request waits at most 10 s for one before it fails. When something holds all of them, pages and
API calls fail or crawl while Neon itself is fine. This page is for that case; Neon down is
[incident.md](incident.md), step 4, and [provider-outage.md](provider-outage.md#the-database-neon).

## Full pool or Neon down?

| Sign | Full pool | Neon down |
|---|---|---|
| `/api/health?db=1` | `{"ok":true,"db":"ok"}`: the health check pings on a connection of its own (`lib/db.ts` `pingDb`), outside the pool | 503 `{"ok":false,"db":"unreachable"}` on both hosts |
| Errors | `timeout exceeded when trying to connect` in the run log and in `server_errors` (route failures, kept 7 days) | connection refused or terminated; Neon's status page or the project's Monitoring tab shows it |
| The run log's `[db]` lines (`lib/db-watch.ts`) | `[db] <route> waited … for a connection` and `[db] <route> gave up after … waiting for a connection`, each with the pool's state: how many busy and waiting, which routes hold connections and for how long, and the longest-held query | few or none: nothing gets a connection to hold |
| Hosts | often one app only (each has its own pool) | both |

The `[db]` lines name both sides: the routes that waited and the routes that held the connections. The holders are the
cause.

## The known cause: full-size pictures

`/api/assets/[id]` without `?w=` sends the stored picture at full size, read from the database. A page that lists many
of them at once takes every connection: on 2026-11-21 one page's 134 full-size portraits held all ten, and 30 to 84
requests a second gave up waiting (the pool watch, #1955, added the `[db]` lines after it). Pictures in lists go through a sized copy (`sized()` in
`app/Avatar.tsx`, `?w=`), which is small and usually cached. If the holders are `GET /api/assets/[id]`, find the page
that asks for them raw and give it sized copies; that's the fix, not a bigger pool.

## When a restart helps

A restart of that app from DigitalOcean (or a redeploy) empties that process's pool and drops whatever
held it. It helps when the holders were a one-off burst (a crawler, one heavy page load) or the pool is stuck on dead
connections. It doesn't help when the same page keeps being asked for: the pool fills again within minutes, so fix the
route (above) or stop its traffic ([traffic-spike.md](traffic-spike.md)). The show runs one instance, so a restart
is a short outage of its own.

## `DB_POOL_SIZE`

The default is 10 connections per process (`lib/db.ts` `POOL_SIZE`; unset, `0` or not a number means 10).
Raising it gives a burst more room but doesn't fix a route that holds connections. Every connection counts against the
Neon compute's limit (0.25 CU, about 100 connections, `lib/db.ts`), shared by the show, After Dark (each pool per
process, plus each health check's one), the hourly job and the Mac's jobs (the crowd, the nightly backup, scripts). Keep
the sum of all of them well under that limit. Setting it on an app redeploys that app.

## Statement and idle-in-transaction limits

Each pooled connection ends a statement that runs past 2 minutes and a transaction left idle as long
(`lib/db.ts` `poolLimitsSql`; `DB_STATEMENT_TIMEOUT_MS` changes both, `0` turns them off). A statement they end logs
`[db] <route> statement timeout after <time>: <the first 120 characters of its SQL>` (`lib/db-watch.ts`; string
literals hidden, parameters never logged), and a transaction left open logs `idle-in-transaction timeout` in its place
(`… closed a connection last used by <route>: <SQL>` when the connection was already back in the pool). The route is
the one to fix: a query that slow holds one of the ten connections the whole time. Idle connections stay in the pool a
minute (`IDLE_CLOSE_MS`), so a quiet spell doesn't make the next requests open new ones.

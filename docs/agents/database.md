# Database

> Load when: adding or changing a table, column, index or CHECK; writing SQL in `lib/`; adding a table that holds a
> person's id; touching account export/delete/claim; debugging pool timeouts, cold-start schema applies or PGlite vs
> Postgres differences; any read of production data. Skip for: feature work that only calls existing `lib/` functions,
> UI work, prompt work.

## What it is

One Postgres database for both apps (the show and After Dark). Neon in production; PGlite locally (a file under
`.data/pglite`) and in tests (in memory). There is no ORM and no migration tool: `lib/db-schema.ts` is one idempotent
SQL script (`create table if not exists`, `alter table … add column if not exists`) that `lib/db.ts` applies on server
start when its hash changes. There is no users table: a person is an id spread over ~40 column names, registered in
`lib/person-columns.ts`.

## Where the code is

| Path | Role |
| --- | --- |
| [`lib/db.ts`](../../lib/db.ts) | The only database surface: `Db { query, exec }`, `getDb()`, `ensureSchema`, `ensureSchemaCurrent`, `schemaVersion`, `prepareDb` (startup apply), `createPool`, `pingDb`, `setDbForTests`, `isDroppedConnection` (one retry) |
| [`lib/db-schema.ts`](../../lib/db-schema.ts) | `SCHEMA_SQL`: every table (~360 `create table`), index and column. Plain text, no `${}` interpolation. Starts with `select pg_advisory_xact_lock(7262011)` |
| [`lib/db-watch.ts`](../../lib/db-watch.ts) | Labels each query with its route (`withDbLabel`, `requestLabel`), slow-wait and long-hold log lines, timeout classification |
| [`instrumentation.ts`](../../instrumentation.ts) | Calls `prepareDb` at server start so the first visitors don't wait for the apply |
| [`lib/person-columns.ts`](../../lib/person-columns.ts) | `PERSON_COLUMNS`: every column holding a person's id, with its `export`, `delete` and `move` (claim) rule; `LOOK_ALIKES` for columns that only look like one |
| [`lib/adult/person-columns.ts`](../../lib/adult/person-columns.ts) | The same for After Dark's own tables |
| [`lib/account.ts`](../../lib/account.ts) | `exportAccount`, `deleteAccount`, `deleteCharacter` (hard delete or tombstone), `deleteAfterDarkData`, `adminRemoveCharacters`, export rate limits |
| [`lib/account-claim.ts`](../../lib/account-claim.ts) | `claimIdentity`: moves an anonymous id's rows into an account in one batch |
| [`lib/retention.ts`](../../lib/retention.ts) | `RETENTION_DAYS`: tables pruned by the daily job |
| [`lib/date-access.ts`](../../lib/date-access.ts) | `mayOpenDateSql`, `mayFindDateSql`, `theirDateSql`: the one rule for who may see a date by id |
| [`lib/date-number.ts`](../../lib/date-number.ts) | `publicDateSql`: "aired and public" in SQL |
| [`lib/profile/credits.ts`](../../lib/profile/credits.ts) | `characterCredits`: the model "one read per question, list of ids, viewer-aware" read |
| [`lib/show-seasons.ts`](../../lib/show-seasons.ts) | Season registry, `seasonAtSql`, `fileDates` (backfill pattern) |
| [`tests/helpers.ts`](../../tests/helpers.ts) | `startTestDb()`: fresh PGlite, `ensureSchema`, test switches; the reset list of tables |
| [`tests/schema-sql.ts`](../../tests/schema-sql.ts) | Reads `SCHEMA_SQL` as text and splits statements, for schema-wide tests |
| [`tests-pg/`](../../tests-pg/races.test.ts) | Race suite on a real multi-connection Postgres |

## How it works

**Opening a connection** (`lib/db.ts getDb`):

```
getDb()
  ├─ testDb set? → return it (tests)
  └─ openShared()  (cached on globalThis)
       ├─ DATABASE_URL → pg Pool (DB_POOL_SIZE, default 10; 10 s connect wait; 60 s idle close;
       │                 statement_timeout + idle_in_transaction timeout 120 s, DB_STATEMENT_TIMEOUT_MS)
       ├─ no URL and deployed (isDeployed() or afterDarkOnly()) → throw. Never a silent local file in prod
       ├─ no URL locally → PGlite at PGLITE_DIR or .data/pglite
       └─ waits for the startup apply, else ensureSchemaCurrent(db)
     then withSeasonCast → withSessionVersions → withBans → withLandings (in-memory caches, at most once a minute)
```

**Schema apply** (`ensureSchemaCurrent`): select `schema_meta.version`; if it equals `schemaVersion()` (sha256 of
`SCHEMA_SQL`, the made-in re-tag SQL and the house cast `HOUSE_CHARACTERS`/`PREMIUM_HOUSE_CHARACTERS`/`HOUSE_KITS`),
skip. Otherwise `ensureSchema`: one `exec` of `SCHEMA_LIMITS_SQL + SCHEMA_SQL + MADE_IN_SQL` (one simple-protocol
query = one implicit transaction, under `lock_timeout 5s` and `statement_timeout 120s`), then upsert each house
character into `characters` and its engine-only `souls` row (`local_only = true`, signals only). Logs one line:
`[db] schema apply ok|skipped|failed …`. `prepareDb` retries lock timeouts (55P03, 57014, dropped connection) for 15 s.

**Queries**: always parameterized, `db.query<T>(sql, [params])` returns `{ rows }`. `exec(sql)` is for multi-statement
text. There is no transaction helper: an all-or-nothing change is one `exec` of joined statements (see
`claimIdentity` in `lib/account-claim.ts`), or a single conditional statement (`insert … on conflict do update … where
used < $3 returning` in `lib/allowance.ts reserveEpisode`).

**The spine** ([data-model.md](../data-model.md)): rows about something carry `character_id` (+ `character_b`),
`episode_id`, `season_id` (stamped when a date airs, `lib/air.ts`), `show_id`, `made_for`, and a person column. Store
the link when the row is written; don't derive it on every read.

## Rules and invariants

- **Schema changes are idempotent DDL in `lib/db-schema.ts`, appended at the end.** New columns are nullable, with no
  foreign key (data-model.md "Adding to it"; the file header). The deploy runs it against the live database.
- **`SCHEMA_SQL` has no interpolation.** `tests/schema-sql.ts` throws if it finds `${`. Code-built SQL goes beside it in
  `lib/db.ts` (as `MADE_IN_SQL` does).
- **No backfills in the schema script.** It runs in one locked transaction at cold start. Old rows are filled by an
  idempotent batch function the hourly job calls (`app/api/jobs/lobby/route.ts`), like `fileDates` in `lib/show-seasons.ts`.
- **CHECK lists mirror `lib/rules.ts`** (endings, drama answers, report reasons, order statuses): `tests/db.test.ts`
  catches drift. `characters.age` has `check (age >= 18)` as a database backstop.
- **A new column holding a person's id** must be registered in `lib/person-columns.ts`, handled in `exportAccount` and
  `deleteAccount` (`lib/account.ts`), added to `RETENTION_DAYS` if it expires, and to the reset list in
  `tests/helpers.ts`. `tests/person-columns.test.ts` reads the schema text, fails on an unregistered person-named column
  (`personNamed`), then inserts a row per column and checks the export and delete do what the entry says. After Dark
  tables go in `lib/adult/person-columns.ts`.
- **Claim rules**: what a person made moves (`reassign`); one-per-person rows (votes, predictions, allowances,
  balances, consents) `merge` or `skip`; money and After Dark never move (`lib/person-columns.ts` header).
- **Privacy lives inside the read**: a read takes the viewer and applies `publicDateSql`, `mayOpenDateSql` and the
  private-character rule itself (data-model.md "What a read may show"). Private dates: `tests/private-dates-closed.test.ts`.
- **No N+1**: reads take a list of ids (`characterCredits(db, ids, { viewerId })`). `tests/perf-pages.test.ts` holds
  round-trip budgets for heavy pages.
- **The show does not read After Dark tables** except the imports pinned in `tests/adult-imports-baseline.json`
  (`tests/adult-imports.test.ts`).
- **Production data**: change it only when asked; read it with a read-only session (AGENTS.md). Scripts that touch prod
  default to a dry run inside `begin read only` / `set default_transaction_read_only = on` and write only with
  `--apply` (`scripts/release-originals-pending-posts.mjs`, `scripts/intros-to-bunny.mjs`). Never print
  `DATABASE_URL`; `dbFailure` strips connection strings from log lines.

## Tests and checks

```
npx vitest run --maxWorkers=1 tests/db.test.ts tests/person-columns.test.ts tests/account-delete.test.ts \
  tests/account-claim.test.ts tests/db-pool-limits.test.ts tests/db-watch.test.ts tests/retention-money.test.ts
npm run test:pg        # tests-pg/; needs PG_RACE_URL (a real Postgres). CI: .github/workflows/pg-races.yml
```

- `tests/db.test.ts`: idempotence, house cast seeding, CHECK lists, cold-start skip, apply limits, `prepareDb`
  retries, in-place upgrade of an old database.
- `tests-pg/races.test.ts`: caps that a count-then-insert would let slip (allowance tokens, plan replies, payouts,
  tips, season cast) under 16 parallel connections. PGlite has one connection, so it cannot show a race: any new
  cap goes here too.
- `tests-pg/email-links.test.ts`: a link by email pressed twice, replaced or overtaken while it's pressed. Its `queuedAt`
  holds a row until both sides wait on it, so the bad moment comes every time and not by luck.
- `tests-pg/chat.test.ts`: a chat's message and its reply through the driver prod uses. Each goes in with one statement of
  several rows, whose types Postgres works out by itself; two messages at once are both kept and both counted.
- `tests/media-deletions.test.ts` also reads the schema text.
- `GET /api/admin/model-health` (`app/api/admin/model-health`) reports how whole the spine keys are after a deploy.

## Gotchas

- **PGlite hides concurrency bugs.** Unit tests pass whether or not a cap is atomic. Use a single conditional
  statement, and add a race test.
- **Editing the house cast re-runs the whole schema apply** on the next start, because the cast is part of
  `schemaVersion()`.
- **Lock waits fail the apply after 5 s** (another instance applying, or a long query holding a table). It rolls back
  and is retried; a slow `alter` on a hot table can stall the site, so avoid table-rewriting DDL.
- **Pool exhaustion**: 10 connections per process; a page that fires many parallel queries can starve the site
  (2026-11-01 incident). Runbook: [db-pool.md](../runbooks/db-pool.md). `pingDb` uses its own connection so the
  health check isn't stuck behind the pool.
- **Neon drops idle connections** (57P01/57P02/57P03, ECONNRESET): `pgPoolDb` retries a query once; the pool's
  `error` listener logs instead of crashing.
- **A `.catch` that carries on** must use `soft("<where>", fallback)` (`lib/soft.ts`), not `.catch(() => null)`
  (`tests/silent-catch-budget.test.ts`).
- **Stale docs**: data-model.md says new columns go "at the END of the SQL in `lib/db.ts`"; since 2026-12-10 the SQL
  lives in `lib/db-schema.ts`. The free-date allowance table is `free_episode_usage` keyed by `season_id`, but the
  value is a week id (`weekAt(now).id` in `lib/allowance.ts`).
- **Tables count**: docs say ~330; `grep -c "create table if not exists" lib/db-schema.ts` gave 361 on 2026-12-28.

## Related docs

- [architecture.md](architecture.md), [testing.md](testing.md), [accounts-and-auth.md](accounts-and-auth.md) (export,
  delete, claim UX), [hosting-and-ops.md](hosting-and-ops.md) (Neon, `ops_log`, deploys), [payments-and-money.md](payments-and-money.md)
  (atomic money caps), [after-dark.md](after-dark.md).
- Human docs: [../data-model.md](../data-model.md), [../data-plan.md](../data-plan.md), [../architecture.md](../architecture.md),
  [../runbooks/db-pool.md](../runbooks/db-pool.md), [../runbooks/restore.md](../runbooks/restore.md), [../../BUILD.md](../../BUILD.md).

import { createHash } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { afterDarkOnly } from "./after-dark-host";
import { lastQueryOf, poolTimeoutKind, watchedQueries, withDbLabel, type PoolWatchOptions } from "./db-watch";
import { HOUSE_CHARACTERS, PREMIUM_HOUSE_CHARACTERS } from "./house";
import { HOUSE_KITS } from "./house-kits";
import { isDeployed } from "./deploy";
import { flushLandingsIfDue } from "./landing-counts";
import { madeInSql } from "./made-in";
import { SCHEMA_SQL } from "./db-schema";

/** The only database surface the app uses: parameterized queries, plus multi-statement DDL. */
export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  exec(sql: string): Promise<void>;
}

/**
 * A query that died because Neon closed its connection (compute scaled down or restarted: 57P01/57P02/57P03, or
 * the socket dropped) rather than because of the query. The server rolls such a statement back, so one retry on a
 * fresh connection is safe; on prod these surfaced as 500s on /, /feed and /characters (2026-10-14/15).
 */
export function isDroppedConnection(err: unknown): boolean {
  const e = err as { code?: unknown; message?: unknown } | null;
  if (!e || typeof e !== "object") return false;
  if (typeof e.code === "string" && /^57P0[123]$/.test(e.code)) return true;
  if (e.code === "ECONNRESET" || e.code === "EPIPE") return true;
  return typeof e.message === "string" && /Connection terminated|terminating connection/i.test(e.message);
}

/** Whether a statement stopped on a unique key: somebody else's row with the same value got there first. */
export const isUniqueViolation = (err: Error): boolean => "code" in err && err.code === "23505";

/**
 * The app's database on a pg Pool. Each query takes a connection of its own, timed and labelled with the route it
 * serves, so a long wait for a connection names who held them (lib/db-watch.ts, #1948).
 */
export function pgPoolDb(pool: Pool, watch?: PoolWatchOptions): Db {
  const run = watchedQueries(pool, watch);
  return {
    async query<T>(sql: string, params: unknown[] = []) {
      let result;
      try {
        result = await run(sql, params);
      } catch (err) {
        if (!isDroppedConnection(err)) throw err;
        // The dead client was dropped with its failed query, so this runs on a fresh connection.
        result = await run(sql, params);
      }
      return { rows: result.rows as T[] };
    },
    async exec(sql: string) {
      await run(sql);
    },
  };
}

export function pgliteDb(pg: PGlite): Db {
  return {
    async query<T>(sql: string, params: unknown[] = []) {
      const result = await pg.query<T>(sql, params);
      return { rows: result.rows };
    },
    async exec(sql: string) {
      await pg.exec(sql);
    },
  };
}

/**
 * Where each After Dark post was made, a date (a night) or the Studio, by the one rule every gallery tags with
 * (lib/made-in.ts; 2026-11-18, David: "go through all assets and tag accordingly"). lib/showcase.ts FROM_DATE decides it
 * for new posts; this puts it on the ones kept before (a living portrait was "from a date" on some posts and not others).
 * Apart from SCHEMA_SQL because it's built from the rule, and SCHEMA_SQL stays plain text (tests/schema-sql.ts reads it).
 */
const MADE_IN_SQL = `
update showcase_posts p set from_date = (${madeInSql("i")} = 'night')
  from adult_images i
 where p.source = 'after_dark' and i.id = p.media_id and p.from_date is distinct from (${madeInSql("i")} = 'night');
`;

/**
 * Limits for the apply's one transaction (2026-11-21 audit). Each ALTER in it waits for its table's lock, and while it
 * waits every other query on that table queues behind it, so one slow read could hold the site. Now any lock wait over
 * 5 s (the advisory lock included: another instance is applying) fails the apply, which rolls back and is tried again,
 * and one statement running over two minutes is a runaway and fails too (on a copy of production on 2026-11-22 the
 * slowest of its 929 statements took 0.1 s, and the whole apply 2.5 s). SET LOCAL ends with the transaction: the pooled
 * connection goes back with its usual settings. Not hashed in schemaVersion, since it writes nothing.
 */
const SCHEMA_LIMITS_SQL = `
set local lock_timeout = '5s';
set local statement_timeout = '120s';
`;

/** Idempotent: creates the tables and upserts the house characters, free and premium. */
export async function ensureSchema(db: Db): Promise<void> {
  // One round trip: the made-in re-tag goes after the tables it reads, in the same exec.
  await db.exec(SCHEMA_LIMITS_SQL + SCHEMA_SQL + MADE_IN_SQL);
  const cast = [
    ...HOUSE_CHARACTERS.map((c) => ({ ...c, sku: null })),
    ...PREMIUM_HOUSE_CHARACTERS.map((c) => ({ ...c, sku: c.sku })),
  ];
  for (const c of cast) {
    await db.query(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, premium_sku,
                               appearance, avatar_hue, pronouns, voice, extras)
       values ($1, null, true, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11, $12, $13::jsonb)
       on conflict (id) do update set
         owner_id = null, is_house = true, name = excluded.name, age = excluded.age, bio = excluded.bio,
         traits = excluded.traits, want = excluded.want, dealbreaker = excluded.dealbreaker,
         premium_sku = excluded.premium_sku, appearance = excluded.appearance, avatar_hue = excluded.avatar_hue,
         pronouns = excluded.pronouns, voice = excluded.voice, extras = excluded.extras`,
      // Their voice kit (lib/house-kits.ts): sample lines, never-says and tells, written in each one's voice.
      [c.id, c.name, c.age, c.bio, JSON.stringify(c.traits), c.want, c.dealbreaker, c.sku, c.appearance, c.hue, c.pronouns, c.voice, JSON.stringify(HOUSE_KITS[c.id] ?? {})],
    );
    // A house character's temperament, as engine-only signals. The text fields stay empty and
    // local_only is true, so there is no private prose to leak — only the numbers the engine decides
    // with, which is what stops a house date running on half the signal of a creator's OC.
    await db.query(
      `insert into souls (character_id, local_only, signals, updated_at)
       values ($1, true, $2::jsonb, now())
       on conflict (character_id) do update set local_only = true, signals = excluded.signals, updated_at = now()`,
      [c.id, JSON.stringify(c.signals)],
    );
  }
}

/** Everything ensureSchema writes, hashed: the DDL above, the made-in re-tag and the house cast it upserts. */
export function schemaVersion(): string {
  return createHash("sha256")
    .update(SCHEMA_SQL)
    .update(MADE_IN_SQL)
    .update(JSON.stringify([HOUSE_CHARACTERS, PREMIUM_HOUSE_CHARACTERS, HOUSE_KITS]))
    .digest("hex")
    .slice(0, 16);
}

/** Where the apply's line goes: a failure to the error log, the rest to the usual one. Tests pass their own. */
export type SchemaLog = (line: string, failed: boolean) => void;
const consoleSchemaLog: SchemaLog = (line, failed) => (failed ? console.error(line) : console.log(line));

/** A database error for a log line: its message on one line, cut short, with its SQLSTATE; never a connection string. */
export function dbFailure(err: unknown): string {
  const e = err as { code?: unknown; message?: unknown } | null;
  const message = typeof e?.message === "string" && e.message ? e.message : String(err);
  const code = typeof e?.code === "string" ? ` (${e.code})` : "";
  const flat = message.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgres://…").replace(/\s+/g, " ").trim();
  return `${flat.length > 200 ? `${flat.slice(0, 199)}…` : flat}${code}`;
}

/**
 * ensureSchema, skipped when this exact schema and house cast are already applied. Every serverless cold start used to
 * re-run ~150 DDL statements (two of them table-locking constraint rebuilds) and two upserts per house character, one
 * round trip each, before its first query: /feed took 3.9s on a cold start against 0.7s warm (2026-10-16). Now a cold
 * start costs one select; the first instance after a schema or cast change applies it and records the new version.
 * Either way it logs one line with how it went and how long it took ("[db] schema apply ok 8123 ms (version …)",
 * "skipped (unchanged)", "failed after … ms: …"): nothing said how long a deploy's apply held the site (2026-11-21 audit).
 */
export async function ensureSchemaCurrent(db: Db, log: SchemaLog = consoleSchemaLog): Promise<void> {
  const started = Date.now();
  const version = schemaVersion();
  // Its queries are named in the pool's slow-query lines (lib/db-watch.ts), not "outside a request".
  await withDbLabel("schema apply", async () => {
    try {
      const { rows } = await db.query<{ version: string }>("select version from schema_meta where id = 1");
      if (rows[0]?.version === version) {
        log(`[db] schema apply skipped (unchanged) ${Date.now() - started} ms`, false);
        return;
      }
    } catch {
      // No schema_meta yet (a fresh database, or one from before it existed): apply everything below.
    }
    try {
      await ensureSchema(db);
      await db.query(
        `insert into schema_meta (id, version, applied_at) values (1, $1, now())
           on conflict (id) do update set version = excluded.version, applied_at = now()`,
        [version],
      );
    } catch (err) {
      log(`[db] schema apply failed after ${Date.now() - started} ms: ${dbFailure(err)}`, true);
      throw err;
    }
    log(`[db] schema apply ok ${Date.now() - started} ms (version ${version})`, false);
  });
}

// PGLITE_DIR lets a throwaway run (scripts/screenshots.mjs) keep its sample data apart from yours.
const DEFAULT_LOCAL_DATA_DIR = ".data/pglite";
/**
 * Connections per process. Three suited a Vercel function; on one long-lived server every request shares them, and on
 * 2026-11-01 a page asking for 140 pictures queued the whole site (and its health check) behind them until
 * DigitalOcean gave up on the replica (audit R1). Ten each for the show and After Dark is well inside even the smallest
 * Neon compute's ~100 connections. DB_POOL_SIZE overrides it.
 */
const POOL_SIZE = Math.max(1, Number(process.env.DB_POOL_SIZE) || 10);
/** How long a request waits for a free connection before failing, rather than queueing forever (pg's default). */
const CONNECT_WAIT_MS = 10_000;
/**
 * How long one statement may run, and how long a connection may sit idle inside a transaction, before Postgres ends it.
 * Neither had a limit: a runaway or lock-blocked query held one of the pool's ten connections for good, and ten of them
 * stall the site. Two minutes, as the schema apply allows itself (a page's reads take well under a second, the daily
 * job's biggest a few); DB_STATEMENT_TIMEOUT_MS overrides it, 0 turns it off.
 */
export function poolLimitsSql(env: Record<string, string | undefined> = process.env): string | null {
  const raw = env.DB_STATEMENT_TIMEOUT_MS?.trim();
  const n = raw === undefined || raw === "" ? NaN : Number(raw);
  const ms = Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 120_000;
  // Set by SQL on each new connection, not as startup parameters, which a pooler in between may refuse.
  return ms > 0 ? `set statement_timeout = ${ms}; set idle_in_transaction_session_timeout = ${Math.max(ms, 60_000)}` : null;
}

/**
 * node-postgres already treats sslmode=require/prefer/verify-ca as verify-full (certificate and hostname checked),
 * but warns on every cold start that pg v9 will weaken them to libpq's meaning (316 warnings a week on prod, burying
 * real errors). Saying verify-full explicitly keeps today's behaviour and silences it.
 */
export function withVerifyFullSsl(url: string): string {
  return url.replace(/([?&]sslmode=)(require|prefer|verify-ca)(?=&|$)/, "$1verify-full");
}

/**
 * The Postgres pool for a DATABASE_URL. Neon closes idle connections when its compute scales down or
 * restarts ("terminating connection due to administrator command", 57P01); node-postgres reports that as an
 * "error" event on the pool, and an unhandled "error" event crashes the whole function instance (seen on prod,
 * 2026-10-15). The pool has already discarded the dead client, so logging it is all that's needed.
 */
export async function createPool(url: string) {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: withVerifyFullSsl(url), max: POOL_SIZE, connectionTimeoutMillis: CONNECT_WAIT_MS, idleTimeoutMillis: IDLE_CLOSE_MS });
  installPoolListeners(pool);
  return pool;
}

/**
 * A connection idle in the pool this long is closed. pg's default is 10 s, so after any lull the next request paid a new
 * TLS handshake to Oregon and the limits' SET before its own query; a minute keeps the warm ones through a quiet spell.
 */
export const IDLE_CLOSE_MS = 60_000;

/**
 * The pool's "error" listener (an idle connection Postgres or Neon closed: logged, never thrown) and, unless they're off,
 * the "connect" listener that sets the statement limits on each new connection (poolLimitsSql).
 */
function installPoolListeners(pool: Pool): void {
  pool.on("error", (err, client) => {
    // A connection left idle inside a transaction, ended by the limit: name the route and query that left it open.
    const kind = poolTimeoutKind(err);
    const last = kind ? lastQueryOf(client) : null;
    console.error(kind ? `[db] ${kind} closed a connection${last ? ` last used by ${last}` : ""}: ${err.message}` : `[db] idle connection closed: ${err.message}`);
  });
  const limits = poolLimitsSql();
  if (limits) pool.on("connect", (client) => void client.query(limits).catch((err: Error) => console.error(`[db] couldn't set the statement limits: ${err.message}`)));
}

const healthCache = globalThis as typeof globalThis & { __botchelorHealthPool?: Promise<import("pg").Pool> };

/**
 * The health check's `select 1`, on a connection of its own: through the shared pool it waited behind every busy
 * request, so a slow page made DigitalOcean take the only replica out of service (2026-11-01 audit, R1). This says
 * whether the database can be reached, not whether the pool is free. Tests and local runs use the usual database.
 */
export async function pingDb(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (testDb || !url) {
    await (await getDb()).query("select 1");
    return;
  }
  if (!healthCache.__botchelorHealthPool) {
    healthCache.__botchelorHealthPool = import("pg").then(({ Pool }) => {
      const pool = new Pool({ connectionString: withVerifyFullSsl(url), max: 1, connectionTimeoutMillis: 2_500 });
      pool.on("error", (err) => console.error(`[db] health connection closed: ${err.message}`));
      return pool;
    });
  }
  await (await healthCache.__botchelorHealthPool).query("select 1");
}

async function openDb(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) return pgPoolDb(await createPool(url));
  // A deployment never falls back to a local file: on After Dark's own host (lib/after-dark-host.ts) that would be an
  // empty database of its own, silently, instead of the show's.
  if (isDeployed() || afterDarkOnly()) throw new Error("DATABASE_URL is not configured for this deployment");
  // Local runs without a database: a file-backed Postgres (PGlite) under .data/.
  const [{ PGlite }, { mkdirSync }] = await Promise.all([import("@electric-sql/pglite"), import("node:fs")]);
  const dir = process.env.PGLITE_DIR || DEFAULT_LOCAL_DATA_DIR;
  mkdirSync(dir, { recursive: true });
  return pgliteDb(new PGlite(dir));
}

let testDb: Db | null = null;

export function setDbForTests(db: Db | null): void {
  testDb = db;
}

// Cached on globalThis so dev-server hot reloads reuse one pool / one PGlite instance.
const cache = globalThis as typeof globalThis & { __botchelorDb?: Promise<Db>; __botchelorStartupApply?: Promise<boolean> };

/**
 * This season's stored cast (lib/season-cast.ts), loaded into memory at most once a minute so its many synchronous
 * readers see it; on the season's first read it picks the cast. A failure keeps the stand-in, never the request.
 */
async function withSeasonCast(db: Db): Promise<Db> {
  try {
    const { refreshSeasonCast } = await import("./season-cast");
    await refreshSeasonCast(db);
  } catch (err) {
    console.error("[season-cast] could not load:", err instanceof Error ? err.message : "unknown");
  }
  return db;
}

/** The process's database, opened once with its schema brought up to date. */
function openShared(): Promise<Db> {
  if (!cache.__botchelorDb) {
    const opening = openDb().then(async (db) => {
      // The apply this server started with (prepareDb) may still be running: wait for it rather than race it. Once it
      // has brought the schema up to date there is nothing to check again (and no second log line).
      if (!(await cache.__botchelorStartupApply)) await ensureSchemaCurrent(db);
      return db;
    });
    // A failed open (e.g. the database is briefly unreachable) must not poison every later request.
    opening.catch(() => {
      if (cache.__botchelorDb === opening) cache.__botchelorDb = undefined;
    });
    cache.__botchelorDb = opening;
  }
  return cache.__botchelorDb;
}

export function getDb(): Promise<Db> {
  if (testDb) return Promise.resolve(testDb);
  return openShared().then(withSeasonCast).then(withSessionVersions).then(withBans).then(withLandings);
}

/** The proxy's landing counts (lib/landing-counts.ts) written behind the request, once a minute at most. */
function withLandings(db: Db): Db {
  flushLandingsIfDue(db);
  return db;
}

/** The live bans every change is checked against (lib/bans.ts), loaded as the session versions are. */
async function withBans(db: Db): Promise<Db> {
  try {
    const { refreshBans, bansLoaded } = await import("./bans");
    const loading = refreshBans(db).catch((err) => console.error("[bans] could not load:", err instanceof Error ? err.message : "unknown"));
    if (!bansLoaded()) await loading;
  } catch (err) {
    console.error("[bans] could not load:", err instanceof Error ? err.message : "unknown");
  }
  return db;
}

/**
 * The session versions every session check reads (lib/session-versions.ts), loaded at most once a minute: a process's
 * first load is waited for, later ones run behind the request.
 */
async function withSessionVersions(db: Db): Promise<Db> {
  try {
    const { refreshSessionVersions, sessionVersionsLoaded } = await import("./session-versions");
    const loading = refreshSessionVersions(db).catch((err) => console.error("[session-versions] could not load:", err instanceof Error ? err.message : "unknown"));
    if (!sessionVersionsLoaded()) await loading;
  } catch (err) {
    console.error("[session-versions] could not load:", err instanceof Error ? err.message : "unknown");
  }
  return db;
}

/** How long a server's start waits for its schema: DigitalOcean's first health check comes 20 s in (.do/*.yaml). */
const STARTUP_WAIT_MS = 15_000;
/** The pause before a blocked apply is tried again at startup. */
const STARTUP_RETRY_MS = 1_000;

/** Worth another try: a lock wait or a statement over its limit (55P03, 57014), or Neon dropping the connection. */
function worthRetrying(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  return code === "55P03" || code === "57014" || isDroppedConnection(err);
}

/** A database to apply the schema on, and how to let it go. */
type Connection = { db: Db; close: () => Promise<void> };

/**
 * At a server's start (instrumentation.ts register, which Next awaits before it serves a request): bring the schema up
 * to date, so a deploy's first visitors don't wait for the apply (2026-11-21 audit). It runs on a pool of its own, closed
 * after: instrumentation is a separate bundle, and the shared pool's slow-query lines read the app's own request labels
 * (lib/db-watch.ts). An apply that timed out (the other host is applying, or a table stayed locked) is tried again for
 * up to 15 s. Never throws: if the database still isn't ready the server starts anyway and the first request tries
 * again, as it always did; if the apply is still running, requests wait for it (openShared). Local runs without a
 * DATABASE_URL open their file database on first use, as before (a second PGlite on the same files would clash).
 * `onReady` runs on the same connection once the schema is current (instrumentation.ts writes the server's start row,
 * lib/ops-log.ts); its own failure is its own and never fails the start.
 */
export async function prepareDb(
  options: { waitMs?: number; connect?: () => Promise<Connection>; onReady?: (db: Db) => Promise<void> } = {},
): Promise<void> {
  const url = process.env.DATABASE_URL;
  const connect =
    options.connect ??
    (url && !testDb
      ? async (): Promise<Connection> => {
          const pool = await createPool(url);
          return { db: pgPoolDb(pool), close: () => pool.end() };
        }
      : null);
  if (!connect) return;
  const waitMs = options.waitMs ?? STARTUP_WAIT_MS;
  const deadline = Date.now() + waitMs;
  const applying = (async () => {
    const { db, close } = await connect();
    try {
      for (;;) {
        try {
          await ensureSchemaCurrent(db);
          break;
        } catch (err) {
          if (!worthRetrying(err) || Date.now() + STARTUP_RETRY_MS >= deadline) throw err;
        }
        await new Promise((resolve) => setTimeout(resolve, STARTUP_RETRY_MS));
      }
      await options.onReady?.(db).catch(() => undefined);
    } finally {
      await close().catch(() => undefined);
    }
  })();
  // Never rejects: a failed apply at startup is the first request's to try again.
  const settled = applying.then(
    () => true,
    (err: unknown) => {
      console.error(`[db] database not ready at startup (${dbFailure(err)}); the first request tries again`);
      return false;
    },
  );
  cache.__botchelorStartupApply = settled;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const done = await Promise.race([settled, new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), waitMs)))]);
  clearTimeout(timer);
  if (done === null) console.warn(`[db] schema apply still running after ${Math.round(waitMs / 1000)} s at startup; requests wait for it`);
}

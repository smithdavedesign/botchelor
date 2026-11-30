#!/usr/bin/env node
// Does this tree's schema apply on top of a database that already has rows in it? CI otherwise only ever applies the
// schema (lib/db.ts) to an empty database, so a new unique index, NOT NULL or CHECK that existing rows break would
// fail first at production's boot, where ensureSchemaCurrent throws and the app doesn't start.
//
//   PG_RACE_URL=postgres://postgres@localhost:5432/postgres node scripts/schema-upgrade-check.mjs [base-ref]
//
// 1. a fresh database next to the one in PG_RACE_URL (dropped again at the end);
// 2. the base commit's schema (default HEAD^1: on a pull request's merge commit that's the target branch, on a push to
//    main the commit before), from a checkout of it in .schema-base/;
// 3. a few rows in every table it can fill: one with every nullable column NULL, and near-duplicate text ("Ava Stone",
//    "ava stone", "Ava Stone ") in the rest, foreign keys pointing at rows seeded before them;
// 4. this tree's schema on top. Any error in 2 or 4 fails the run. (.github/workflows/pg-races.yml)
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BASE_DIR = join(ROOT, ".schema-base");
const DB_NAME = "schema_upgrade_check";
const ROWS = 3;

const serverUrl = process.env.PG_RACE_URL;
if (!serverUrl) {
  console.error("schema-upgrade-check: PG_RACE_URL is unset (a Postgres server this may create a database on)");
  process.exit(2);
}
const baseRef = process.argv[2] || "HEAD^1";
const checkUrl = (() => {
  const u = new URL(serverUrl);
  u.pathname = `/${DB_NAME}`;
  return u.toString();
})();

const git = (...args) => execFileSync("git", args, { cwd: ROOT, stdio: ["ignore", "pipe", "inherit"] }).toString().trim();

async function admin(sql) {
  const c = new pg.Client({ connectionString: serverUrl });
  await c.connect();
  try {
    await c.query(sql);
  } finally {
    await c.end();
  }
}

/** One schema apply of the tree at `schemaRoot`, in a vitest run of its own (so `@/` resolves inside that tree). */
function apply(schemaRoot, label) {
  console.log(`\n== ${label}: schema from ${schemaRoot === ROOT ? "this tree" : baseRef}`);
  const r = spawnSync(
    "npx",
    ["vitest", "run", "--config", "scripts/schema-upgrade.config.mts", "--maxWorkers=1", "--reporter=dot"],
    { cwd: ROOT, stdio: "inherit", env: { ...process.env, SCHEMA_ROOT: schemaRoot, SCHEMA_CHECK_URL: checkUrl } },
  );
  if (r.status !== 0) throw new Error(`${label}: the schema apply failed (above)`);
}

/** Literals a column's own CHECK allows (`kind in ('a','b')` reads back as `= ANY (ARRAY['a'::text, ...])`). */
function allowedFrom(defs) {
  for (const d of defs) {
    const m = d.match(/ARRAY\[(.+?)\]/) || d.match(/=\s*('(?:[^']|'')*'::\w+)/);
    if (!m) continue;
    let vals = [...m[1].matchAll(/'((?:[^']|'')*)'/g)].map((x) => x[1].replace(/''/g, "'"));
    if (!vals.length) vals = m[1].split(",").map((x) => x.trim()).filter((x) => /^-?\d+(\.\d+)?$/.test(x)).map(Number);
    if (vals.length) return vals;
  }
  return null;
}

/** Text for column `i` of row `n`: near-duplicate names first; then a slug and a date, for a CHECK on its shape. */
const TEXT = {
  near: (n) => ["Ava Stone", "ava stone", "Ava Stone "][n % 3],
  slug: (n, i) => `ava-stone-${n}-${i}`,
  date: (n) => `2026-01-0${n + 1}`,
};

/**
 * A value for column `i` of row `n`, or undefined to leave it to its default. `o.num` is where numbers start (1, or 20
 * for a CHECK such as age >= 18); each later column's timestamp is an hour on, so `ends_at > starts_at` holds.
 */
function valueFor(col, i, n, o) {
  if (col.allowed) return col.allowed[n % col.allowed.length];
  const t = col.udt;
  if (col.isArray) return "{}";
  if (["text", "varchar", "bpchar", "citext", "name"].includes(t)) {
    const v = TEXT[o.text](n, i);
    return col.maxLen ? v.slice(0, col.maxLen) : v;
  }
  if (["int2", "int4", "int8", "numeric"].includes(t)) return o.num + n;
  if (["float4", "float8"].includes(t)) return o.num === 1 ? 0.5 : o.num + n;
  if (t === "bool") return n % 2 === 1;
  if (["timestamptz", "timestamp"].includes(t)) return new Date(Date.UTC(2026, 0, 1 + n, i)).toISOString();
  if (t === "date") return `2026-01-${String(1 + n + i).padStart(2, "0")}`;
  if (["jsonb", "json"].includes(t)) return o.full ? JSON.stringify({ name: TEXT.near(n) }) : "{}";
  if (t === "uuid") return `00000000-0000-4000-8000-00000000000${n}`;
  if (t === "bytea") return Buffer.from([n]);
  if (t === "interval") return `${n + 1} hours`;
  if (t === "inet") return `127.0.0.${n + 1}`;
  return undefined;
}

async function seed() {
  const c = new pg.Client({ connectionString: checkUrl });
  await c.connect();
  try {
    const { rows: cols } = await c.query(`
      select c.table_name as table, c.column_name as name, c.is_nullable = 'YES' as nullable,
             c.column_default is not null or c.is_identity = 'YES' as has_default, c.is_generated = 'ALWAYS' as generated,
             c.data_type = 'ARRAY' as "isArray", c.udt_name as udt, c.character_maximum_length as "maxLen"
        from information_schema.columns c
        join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
       where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
       order by c.table_name, c.ordinal_position`);
    const { rows: checks } = await c.query(`
      select cl.relname as table, a.attname as col, pg_get_constraintdef(co.oid) as def
        from pg_constraint co
        join pg_class cl on cl.oid = co.conrelid
        join pg_namespace ns on ns.oid = cl.relnamespace and ns.nspname = 'public'
        join pg_attribute a on a.attrelid = co.conrelid and a.attnum = co.conkey[1]
       where co.contype = 'c' and array_length(co.conkey, 1) = 1`);
    const { rows: fks } = await c.query(`
      select cl.relname as table, a.attname as col, rcl.relname as ref_table, ra.attname as ref_col
        from pg_constraint co
        join pg_class cl on cl.oid = co.conrelid
        join pg_namespace ns on ns.oid = cl.relnamespace and ns.nspname = 'public'
        join pg_class rcl on rcl.oid = co.confrelid
        join pg_attribute a on a.attrelid = co.conrelid and a.attnum = co.conkey[1]
        join pg_attribute ra on ra.attrelid = co.confrelid and ra.attnum = co.confkey[1]
       where co.contype = 'f' and array_length(co.conkey, 1) = 1`);

    const tables = new Map();
    for (const col of cols) {
      if (col.generated || col.table === "schema_meta") continue;
      const key = `${col.table}.${col.name}`;
      col.allowed = allowedFrom(checks.filter((k) => `${k.table}.${k.col}` === key).map((k) => k.def));
      col.fk = fks.find((f) => `${f.table}.${f.col}` === key);
      if (!tables.has(col.table)) tables.set(col.table, []);
      tables.get(col.table).push(col);
    }

    const filled = new Map();
    const q = (id) => `"${id.replace(/"/g, '""')}"`;
    async function fkValues(fk) {
      // The newest first (the rows seeded here, before any the schema itself inserts), a few to choose from.
      const { rows } = await c.query(`select ${q(fk.ref_col)} as v from ${q(fk.ref_table)} order by ctid desc limit 12`);
      return rows.map((r) => r.v);
    }
    const lastError = new Map();
    async function insertRow(table, columns, n, o) {
      const names = [];
      const values = [];
      for (const [i, col] of columns.entries()) {
        if (!o.full && (col.nullable || col.has_default)) continue;
        let v;
        if (col.fk) {
          // Two foreign keys to one table (a pair) point at different rows, in either order.
          const refs = await fkValues(col.fk);
          if (refs.length) v = refs[(n + o.shift + i * (o.shift + 1)) % refs.length];
          else if (col.nullable) continue;
          else return false;
        } else v = valueFor(col, i, n, o);
        if (v === undefined) {
          if (col.nullable || col.has_default) continue;
          return false;
        }
        names.push(q(col.name));
        values.push(v);
      }
      const sql = names.length
        ? `insert into ${q(table)} (${names.join(", ")}) values (${values.map((_, i) => `$${i + 1}`).join(", ")})`
        : `insert into ${q(table)} default values`;
      try {
        await c.query(sql, values);
        return true;
      } catch (err) {
        lastError.set(table, err instanceof Error ? err.message : String(err));
        return false;
      }
    }
    // Row 0 leaves every nullable column NULL where the table allows it; the others fill every column. The first try
    // that fits is kept, so near-duplicate text wherever the table takes it.
    async function seedRow(table, columns, n) {
      for (const full of n === 0 ? [false, true] : [true, false])
        for (const text of Object.keys(TEXT))
          for (const num of [1, 20])
            for (const shift of [0, 1]) if (await insertRow(table, columns, n, { full, text, num, shift })) return true;
      return false;
    }

    // A few passes, so a table whose foreign key points at one seeded later gets its rows too.
    for (let pass = 0; pass < 4; pass++) {
      let progress = false;
      for (const [table, columns] of tables) {
        for (let n = filled.get(table) ?? 0; n < ROWS; n++) {
          if (!(await seedRow(table, columns, n))) break;
          filled.set(table, n + 1);
          progress = true;
        }
      }
      if (!progress) break;
    }
    const empty = [...tables.keys()].filter((t) => !filled.get(t));
    const rows = [...filled.values()].reduce((a, b) => a + b, 0);
    console.log(`\n== seeded ${rows} rows in ${filled.size} of ${tables.size} tables`);
    for (const t of empty) console.log(`   none in ${t}: ${lastError.get(t) ?? "no column it can fill"}`);
    // The upgrade below applies everything, as a boot after a schema change does, even when nothing changed.
    await c.query("delete from schema_meta");
  } finally {
    await c.end();
  }
}

const started = Date.now();
let failed = false;
try {
  await admin(`drop database if exists ${DB_NAME}`);
  await admin(`create database ${DB_NAME}`);
  if (existsSync(BASE_DIR)) git("worktree", "remove", "--force", BASE_DIR);
  git("worktree", "add", "--detach", "--quiet", BASE_DIR, baseRef);
  console.log(`base ${baseRef} = ${git("rev-parse", "--short", baseRef)}, this tree = ${git("rev-parse", "--short", "HEAD")}`);
  apply(BASE_DIR, "base");
  await seed();
  apply(ROOT, "upgrade");
  console.log(`\nschema-upgrade-check: ok in ${Math.round((Date.now() - started) / 1000)} s`);
} catch (err) {
  failed = true;
  console.error(`\nschema-upgrade-check: FAILED: ${err instanceof Error ? err.message : err}`);
} finally {
  try {
    if (existsSync(BASE_DIR)) git("worktree", "remove", "--force", BASE_DIR);
    await admin(`drop database if exists ${DB_NAME}`);
  } catch (err) {
    // The run's verdict stands; a leftover checkout or database is only worth a line.
    console.error(`schema-upgrade-check: cleanup: ${err instanceof Error ? err.message : err}`);
  }
}
process.exit(failed ? 1 : 0);

// One schema apply on a real Postgres, the way an app boot does it (lib/db.ts ensureSchemaCurrent), for
// scripts/schema-upgrade-check.mjs. Which lib/db.ts it applies is the config's SCHEMA_ROOT (scripts/schema-upgrade.config.mts).
import { expect, it } from "vitest";
import * as dbModule from "@/lib/db";

it(`applies the schema in ${process.env.SCHEMA_ROOT || "this tree"}`, async () => {
  const url = process.env.SCHEMA_CHECK_URL;
  expect(url, "SCHEMA_CHECK_URL is unset").toBeTruthy();
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: url, max: 2 });
  try {
    const db = dbModule.pgPoolDb(pool, { log: () => {} });
    // An older tree may predate ensureSchemaCurrent: then its plain ensureSchema.
    const mod = dbModule as Partial<typeof dbModule>;
    if (mod.ensureSchemaCurrent) await mod.ensureSchemaCurrent(db, (line) => console.log(line));
    else await dbModule.ensureSchema(db);
  } finally {
    await pool.end();
  }
});

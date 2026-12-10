// The 13-month expiry never deletes an identity that money passed through (lib/retention.ts MONEY_COLUMNS). That list
// is kept by hand, so this reads the schema (lib/db.ts): every table named like money (an order, a payment, a payout, an
// entitlement, a credit, a token, a tip, a purchase, billing) with a column naming a person must be on the list, or on
// MONEY_EXEMPT with the reason it isn't money. A new payment table left off would let the daily job delete a payer.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MONEY_COLUMNS, MONEY_EXEMPT } from "@/lib/retention";

const SCHEMA = readFileSync(join(__dirname, "..", "lib", "db-schema.ts"), "utf8");
const MONEY_TABLE = /order|payment|payout|entitle|credit|token|tip|purchase|billing/;
/** A column that names a person: user_id, owner_id, buyer_user, from_user and the like. */
const PERSON_COLUMN = /^(?:[a-z]+_)?(?:user|user_id|owner|owner_id|buyer|seller|creator_id|account_id)$|^(?:buyer|seller|from|to)_user$/;

/** "table.column" for every person column of a money-named table, from its create table and any later add column. */
function moneyPersonColumns(schema: string): string[] {
  const out = new Set<string>();
  for (const m of schema.matchAll(/create table if not exists ([a-z_0-9]+)\s*\(([\s\S]*?)\n\);/g)) {
    const [, table, body] = m;
    if (!MONEY_TABLE.test(table)) continue;
    for (const line of body.split("\n")) {
      const col = line.trim().match(/^([a-z_0-9]+)\s+text\b/)?.[1];
      if (col && PERSON_COLUMN.test(col)) out.add(`${table}.${col}`);
    }
  }
  for (const m of schema.matchAll(/alter table ([a-z_0-9]+) add column if not exists ([a-z_0-9]+) text\b/g)) {
    if (MONEY_TABLE.test(m[1]) && PERSON_COLUMN.test(m[2])) out.add(`${m[1]}.${m[2]}`);
  }
  return [...out].sort();
}

describe("the money tables that keep an identity from the 13-month expiry", () => {
  it("lists every person column of a money table, or says why it's exempt", () => {
    const listed = new Set(MONEY_COLUMNS.map(([table, column]) => `${table}.${column}`));
    const missing = moneyPersonColumns(SCHEMA).filter((c) => !listed.has(c) && !(c in MONEY_EXEMPT));
    expect(missing, "Add each to MONEY_COLUMNS in lib/retention.ts, or to MONEY_EXEMPT with why it isn't money").toEqual([]);
  });

  it("names only tables and columns that exist", () => {
    for (const [table, column] of MONEY_COLUMNS) {
      expect(SCHEMA, `${table}.${column}`).toMatch(new RegExp(`create table if not exists ${table} \\(([^;]*?)\\n\\s+${column}\\s+text`));
    }
    for (const key of Object.keys(MONEY_EXEMPT)) expect(moneyPersonColumns(SCHEMA), key).toContain(key);
  });

  it("would catch a new payment table left off the list", () => {
    const added = `${SCHEMA}\ncreate table if not exists gift_card_purchases (\n  id text primary key,\n  buyer_user text not null\n);\n`;
    expect(moneyPersonColumns(added)).toContain("gift_card_purchases.buyer_user");
  });
});

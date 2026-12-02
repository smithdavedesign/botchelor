#!/usr/bin/env node
/**
 * Finds the showcase posts still waiting for an OK that nobody has to give any more, and (with --apply) puts them up.
 *
 * Until 2026-11-30 (#2407) a post with a character made over MCP (Botchelor's originals, agents' characters) waited for
 * that character's account to say yes, and nobody is there to. Since then such a post goes up at once (lib/showcase.ts
 * noOkNeededSql: the publisher's own, the house cast and every MCP character need nobody's OK), but the ones published
 * before were left `pending` with an `asked` consent row, and the creator's 📣 offers only "cancel" on them. On
 * 2026-12-01 that was 8 posts, all one creator's (7 with Lorca Marlowe, 1 with Captain Lux Sideris).
 *
 *   node scripts/release-originals-pending-posts.mjs            # lists them; writes nothing
 *   node scripts/release-originals-pending-posts.mjs --apply    # puts them up, in one transaction
 *
 * --apply does what publishing one again does (lib/showcase.ts publish): status 'live', published now, the `asked`
 * consents removed. A post with another person's own character in it (made on the site, not the house's) is left
 * waiting, as it should. Nothing else changes: its rating, a report's hold and the showcase's own check
 * (lib/showcase-check.ts, which looks at live posts) apply as to any post.
 *
 * Reads DATABASE_URL from the environment and prints no secrets.
 */
import pg from "pg";

/** Mirrors lib/showcase.ts noOkNeededSql. */
const noOkNeeded = (alias, owner) => `(${alias}.is_house or ${alias}.owner_id is not distinct from ${owner} or coalesce(${alias}.created_via = 'mcp', false))`;

const FIND = `
  select p.id, p.owner_id, p.source, p.medium, p.created_at, c.name as a_name, cb.name as b_name
    from showcase_posts p
    join characters c on c.id = p.character_id
    left join characters cb on cb.id = p.character_b
   where p.status = 'pending'
     and ${noOkNeeded("c", "p.owner_id")}
     and (cb.id is null or ${noOkNeeded("cb", "p.owner_id")})
   order by p.created_at`;

async function main() {
  const apply = process.argv.includes("--apply");
  const unknown = process.argv.slice(2).filter((a) => a !== "--apply");
  if (unknown.length) throw new Error(`unknown argument: ${unknown.join(" ")}`);
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(apply ? "begin" : "begin read only");
    const { rows } = await client.query(FIND);
    for (const r of rows) {
      console.log(`${r.id}  ${r.source}/${r.medium}  ${new Date(r.created_at).toISOString().slice(0, 10)}  ${r.a_name}${r.b_name ? ` × ${r.b_name}` : ""}  by ${String(r.owner_id).slice(0, 6)}…`);
    }
    console.log(`${rows.length} pending post${rows.length === 1 ? "" : "s"} that need nobody's OK.`);
    if (!apply || !rows.length) {
      await client.query("rollback");
      if (rows.length) console.log("Nothing written: run again with --apply to put them up.");
      return;
    }
    const ids = rows.map((r) => r.id);
    const up = await client.query(`update showcase_posts set status = 'live', published_at = coalesce(published_at, now()) where id = any($1::text[]) and status = 'pending'`, [ids]);
    const asked = await client.query(`delete from showcase_consents where post_id = any($1::text[]) and status = 'asked'`, [ids]);
    await client.query("commit");
    console.log(`Put up ${up.rowCount}; removed ${asked.rowCount} consent request${asked.rowCount === 1 ? "" : "s"} nobody had to answer.`);
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

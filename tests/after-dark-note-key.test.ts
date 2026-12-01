import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureSchema } from "@/lib/db";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

describe("one After Dark note per viewer (2026-12-01)", () => {
  it("widens an existing database's key once, and takes out of shared memory the notes no maker's night wrote", async () => {
    const [A, B, C] = HOUSE_CHARACTERS.slice(0, 3).map((c) => c.id);
    // A database from before: the key was the pair alone.
    await t.db.query(`alter table adult_memories drop constraint adult_memories_pkey`);
    await t.db.query(`alter table adult_memories add primary key (character_id, other_id)`);
    await t.db.query(`update characters set owner_id = 'maker-1' where id = $1`, [A]);
    await t.db.query(`insert into adult_memories (character_id, other_id, owner_id, note) values ($1, $2, 'maker-1', 'You and Bo laughed all night.'), ($1, $3, 'stranger-1', 'You and Cy missed the last bus.')`, [A, B, C]);
    await t.db.query(
      `insert into character_episodes (id, character_id, room, source, source_ref, visibility, text) values
         ('n-maker', $1, 'sfw', 'after_dark_note', $2, 'self', 'With Bo: You and Bo laughed all night.'),
         ('n-stranger', $1, 'sfw', 'after_dark_note', $3, 'self', 'With Cy: You and Cy missed the last bus.')`,
      [A, B, C],
    );
    await ensureSchema(t.db);
    const key = await t.db.query<{ n: number }>(`select array_length(conkey, 1) as n from pg_constraint where conname = 'adult_memories_pkey'`);
    expect(key.rows[0].n).toBe(3);
    const left = (await t.db.query<{ id: string }>(`select id from character_episodes where source = 'after_dark_note' order by id`)).rows.map((r) => r.id);
    expect(left).toEqual(["n-maker"]);
    // Both notes are still there for their own viewers, and a second viewer can now keep one beside the first.
    await t.db.query(`insert into adult_memories (character_id, other_id, owner_id, note) values ($1, $2, 'stranger-2', 'You and Bo talked till dawn.')`, [A, B]);
    expect((await t.db.query(`select 1 from adult_memories where character_id = $1`, [A])).rows).toHaveLength(3);
    // Applied again, nothing changes.
    await ensureSchema(t.db);
    expect((await t.db.query(`select 1 from character_episodes where source = 'after_dark_note'`)).rows).toHaveLength(1);
  });
});

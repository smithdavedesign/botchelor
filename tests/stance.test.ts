// #2667 (part 1): the stance a follow-up date carries, read from the last date between the pair (lib/stance.ts).
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { lastStance } from "@/lib/stance";
import { HOUSE_PARTNER_ID, setupEpisode, startTestDb, TEST_SESSION_SECRET } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
});

describe("lastStance", () => {
  it("reads the last date this creator may bring in: its ending, this side's see_again and reason, and both last lines", async () => {
    const { character, episode } = await setupEpisode("second_date");
    const { rows } = await t.db.query<{ creator_id: string; is_a: boolean }>(`select creator_id::text, character_a = $2 as is_a from episodes where id = $1`, [episode.id, character.id]);
    const me = rows[0].is_a ? "a" : "b";
    const them = me === "a" ? "b" : "a";
    await t.db.query(
      `update episodes set transcript = $2::jsonb, inner_life = $3::jsonb where id = $1`,
      [
        episode.id,
        JSON.stringify([
          { side: me, act: 0, dialogue: "I've stopped rating things.", action: "", emotion: "warm", interest: 0.7 },
          { side: them, act: 0, dialogue: "Then I'll stop keeping score.", action: "", emotion: "warm", interest: 0.7 },
        ]),
        JSON.stringify({ lines: [], choices: { [me]: { see_again: "yes", reason: "I like who I am with them." }, [them]: { see_again: "maybe", reason: "Too soon to say." } } }),
      ],
    );
    const stance = await lastStance(t.db, character.id, HOUSE_PARTNER_ID, rows[0].creator_id, randomUUID());
    expect(stance).toMatchObject({
      your_see_again: "yes, you wanted to see them again: “I like who I am with them.”",
      your_last_line: "I've stopped rating things.",
      their_last_line: "Then I'll stop keeping score.",
    });
    expect(JSON.stringify(stance)).not.toMatch(/Too soon/);
    // A date isn't its own last date, and another creator without it public brings in nothing.
    expect(await lastStance(t.db, character.id, HOUSE_PARTNER_ID, rows[0].creator_id, episode.id)).toBeNull();
    const { rows: shown } = await t.db.query<{ revealed_at: string | null; visibility: string }>(`select revealed_at, visibility from episodes where id = $1`, [episode.id]);
    if (!(shown[0].revealed_at && shown[0].visibility === "public")) expect(await lastStance(t.db, character.id, HOUSE_PARTNER_ID, randomUUID(), randomUUID())).toBeNull();
  });
});

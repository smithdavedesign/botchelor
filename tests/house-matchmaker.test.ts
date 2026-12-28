import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { dailyMatchmakerPicks } from "@/lib/house-matchmaker";
import { api, HOUSE_PARTNER_ID, newUserCookie, setupEpisode, startTestDb, userIdOf, validCharacter } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
});

/** A character that's in the dating pool: created through the real route, then opened to dates. */
async function open(name: string, cookie: string): Promise<string> {
  const c = await (await api.createCharacter(validCharacter({ name }), cookie)).json();
  await t.db.query(`update characters set open_to_dates = true where id = $1`, [c.id]);
  return c.id as string;
}

/** Agents' characters, newer than anybody's here and like them in every trait. */
async function agentsMade(howMany: number): Promise<void> {
  await t.db.query(
    `insert into characters (id, owner_id, name, age, bio, traits, want, dealbreaker, created_via, open_to_dates, created_at)
     select 'agents-' || n, 'agent-' || n, 'Bot' || n || ' Row' || n, 30, 'Keeps bees.', $2::jsonb, 'Someone who can read a map upside down', 'x', 'mcp', true, now() + n * interval '1 second'
       from generate_series(1, $1::int) n`,
    [howMany, JSON.stringify(["curious", "stubborn", "warm"])],
  );
}

type Pick = { character_lo: string; character_hi: string; mutual: number };
const picks = async (): Promise<Pick[]> => (await t.db.query<Pick>(`select * from matchmaker_picks`)).rows;

describe("the house matchmaker (lib/house-matchmaker)", () => {
  it("proposes a mutual pair once, tells both owners why, and never repeats it", async () => {
    const [ann, bob] = [newUserCookie(), newUserCookie()];
    const ada = await open("Ada Lumen", ann);
    const bo = await open("Bo Quill", bob); // validCharacter shares traits, so the pair scores both ways

    const now = new Date("2026-10-25T18:00:00Z");
    expect(await dailyMatchmakerPicks(t.db, now)).toBe(1);
    const pick = (await t.db.query<{ character_lo: string; character_hi: string; mutual: number }>(`select * from matchmaker_picks`)).rows;
    expect(pick).toHaveLength(1);
    expect([pick[0].character_lo, pick[0].character_hi].sort()).toEqual([ada, bo].sort());
    expect(pick[0].mutual).toBeGreaterThanOrEqual(4);

    // Both owners hear why, with the other character linked.
    const notes = (
      await t.db.query<{ user_id: string; title: string; body: string; link: string }>(`select user_id, title, body, link from notifications where kind = 'matchmaker_pick' and user_id = any($1) order by user_id`, [[userIdOf(ann), userIdOf(bob)]])
    ).rows;
    expect(notes).toHaveLength(2);
    expect(new Set(notes.map((n) => n.user_id))).toEqual(new Set([userIdOf(ann), userIdOf(bob)]));
    for (const n of notes) {
      expect(n.title).toContain("matchmaker");
      expect(n.body).toMatch(/^Why: you're both .+ either side books the date\.$/);
      expect(n.link).toMatch(/^\/characters\//);
    }

    // The same day: the job already ran. A later day: this pair is never proposed again.
    expect(await dailyMatchmakerPicks(t.db, now)).toBe(0);
    expect(await dailyMatchmakerPicks(t.db, new Date("2026-10-26T18:00:00Z"))).toBe(0);
    expect((await t.db.query(`select 1 from matchmaker_picks`)).rows).toHaveLength(1);
  });

  it("never proposes across a block, and never pairs one owner's own characters", async () => {
    const [ann, bob] = [newUserCookie(), newUserCookie()];
    await open("Ada Lumen", ann);
    await open("Avery Moss", ann); // same owner as Ada: never paired together
    await open("Bo Quill", bob);
    // A block hangs off the episode it was made from; any episode serves as the anchor.
    const { episode } = await setupEpisode();
    await t.db.query(`insert into blocks (blocker_id, via_episode_id, blocked_id) values ($1, $2, $3)`, [userIdOf(ann), episode.id, userIdOf(bob)]);
    expect(await dailyMatchmakerPicks(t.db, new Date("2026-10-25T18:00:00Z"))).toBe(0);
    expect((await t.db.query(`select 1 from notifications where kind = 'matchmaker_pick' and user_id = any($1)`, [[userIdOf(ann), userIdOf(bob)]])).rows).toHaveLength(0);
  });

  it("skips a pair the deck already matched", async () => {
    const [ann, bob] = [newUserCookie(), newUserCookie()];
    const ada = await open("Ada Lumen", ann);
    const bo = await open("Bo Quill", bob);
    const [lo, hi] = ada < bo ? [ada, bo] : [bo, ada];
    await t.db.query(`insert into matches (character_lo, character_hi) values ($1, $2)`, [lo, hi]);
    expect(await dailyMatchmakerPicks(t.db, new Date("2026-10-25T18:00:00Z"))).toBe(0);
  });

  // It made no pick from 2 November to 28 December: the newest forty were all agents', each had to be in the other's top
  // five of three hundred, and none of that was an error.
  it("still has a pick for somebody once agents have made many more characters than people", async () => {
    const ada = await open("Ada Lumen", newUserCookie());
    const bo = await open("Bo Quill", newUserCookie());
    await agentsMade(60);

    expect(await dailyMatchmakerPicks(t.db, new Date("2026-12-29T09:00:00Z"))).toBeGreaterThan(0);

    for (const p of await picks()) expect([p.character_lo, p.character_hi].some((id) => id === ada || id === bo)).toBe(true);
  });

  it("proposes nothing between agents' characters alone: nobody would come back for it", async () => {
    await agentsMade(6);
    expect(await dailyMatchmakerPicks(t.db, new Date("2026-12-29T09:00:00Z"))).toBe(0);
  });

  it("skips two with one surname, and two who share nothing it could tell them", async () => {
    await open("Ada Lumen", newUserCookie());
    await open("Bo Lumen", newUserCookie());
    expect(await dailyMatchmakerPicks(t.db, new Date("2026-12-29T09:00:00Z"))).toBe(0);

    await t.reset();
    await open("Ada Lumen", newUserCookie());
    const other = await (await api.createCharacter(validCharacter({ name: "Bo Quill", traits: ["loud", "early", "neat"], bio: "Reads maps upside down for a living." }), newUserCookie())).json();
    await t.db.query(`update characters set open_to_dates = true where id = $1`, [other.id]);
    expect(await dailyMatchmakerPicks(t.db, new Date("2026-12-29T09:00:00Z"))).toBe(0);
  });

  it("keeps a score with decimals, which one who already dates somebody has", async () => {
    const ada = await open("Ada Lumen", newUserCookie());
    await open("Bo Quill", newUserCookie());
    const [lo, hi] = [ada, HOUSE_PARTNER_ID].sort();
    await t.db.query(`insert into relationships (character_a, character_b, dates, public_dates) values ($1, $2, 2, 2)`, [lo, hi]);

    expect(await dailyMatchmakerPicks(t.db, new Date("2026-12-29T09:00:00Z"))).toBe(1);
    expect(Number.isInteger((await picks())[0].mutual)).toBe(true);
  });

  it("tells a person what to do in words, and an agent with its character's id", async () => {
    const ann = newUserCookie();
    await open("Ada Lumen", ann);
    await agentsMade(1);
    expect(await dailyMatchmakerPicks(t.db, new Date("2026-12-29T09:00:00Z"))).toBe(1);

    const body = async (user: string) => (await t.db.query<{ body: string }>(`select body from notifications where kind = 'matchmaker_pick' and user_id = $1`, [user])).rows[0].body;
    expect(await body(userIdOf(ann))).not.toContain("character_id");
    expect(await body("agent-1")).toContain("(swipe with character_id agents-1)");
  });
});

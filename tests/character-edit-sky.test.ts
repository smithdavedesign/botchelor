import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// 2026-11-29: an edit to a character dropped the Constellation and every signed-out page's shared copy, whatever it
// changed. Now only an edit to what those show (name, hue, kind, privacy, the listing switches) does.
const invalidated = vi.hoisted(() => ({ calls: 0 }));
vi.mock("@/lib/graph-cache", async (original) => ({
  ...(await original<typeof import("@/lib/graph-cache")>()),
  invalidateGraph: () => {
    invalidated.calls++;
  },
}));
import { api, newUserCookie, startTestDb, validCharacter } from "./helpers";

describe("PATCH /api/characters/[id] and the public caches", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  let id: string;
  const cookie = newUserCookie();
  const edit = async (body: Record<string, unknown>) => {
    invalidated.calls = 0;
    const res = await api.editCharacter(id, body, cookie);
    expect(res.status).toBe(200);
    return invalidated.calls;
  };
  beforeAll(async () => {
    t = await startTestDb();
    const res = await api.createCharacter(validCharacter({ name: "Juno Marlowe" }), cookie);
    id = String(((await res.json()) as { id: string }).id);
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(() => {
    invalidated.calls = 0;
  });

  it("leaves them be for a bio, want or age edit", async () => {
    expect(await edit({ bio: "A cartographer who maps rivers that only run on Sundays." })).toBe(0);
    expect(await edit({ want: "Someone who can read the tide", age: 31 })).toBe(0);
    // The same name sent again changes nothing the sky shows.
    expect(await edit({ name: "Juno Marlowe", bio: "A cartographer who maps rivers that only run on Mondays." })).toBe(0);
    expect((await t.db.query<{ bio: string }>(`select bio from characters where id = $1`, [id])).rows[0].bio).toMatch(/Mondays/);
  });

  it("drops them for a new name, privacy or hue", async () => {
    expect(await edit({ name: "Juno Marlow" })).toBe(1);
    expect((await t.db.query<{ name: string }>(`select name from characters where id = $1`, [id])).rows[0].name).toBe("Juno Marlow");
    expect(await edit({ visibility: "private" })).toBe(1);
    expect(await edit({ visibility: "private" })).toBe(0);
    expect(await edit({ avatar_hue: 200 })).toBe(1);
  });
});

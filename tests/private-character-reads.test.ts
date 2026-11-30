// A private character's own record stays its owner's: its life (goals, days, diary) and its call face answer 404 to
// anyone else, as its photos already did (2026-11-29).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as lifeGet } from "@/app/api/characters/[id]/life/route";
import { GET as kitGet } from "@/app/api/face-kit/route";
import { hiddenCharacter } from "@/lib/souls";
import { randomUUID } from "node:crypto";
import { api, BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: () => {} }));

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
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const life = (id: string, cookie?: string) =>
  lifeGet(new Request(`${BASE_URL}/api/characters/${id}/life`, { headers: cookie ? { cookie } : {} }), { params: Promise.resolve({ id }) });
const kit = (id: string, cookie?: string) => kitGet(new Request(`${BASE_URL}/api/face-kit?character=${id}`, { headers: cookie ? { cookie } : {} }));

describe("a private character's own record", () => {
  it("answers 404 to everyone but its owner, and opens again when it's public", async () => {
    const owner = signedInCookie(randomUUID());
    const id = (await (await api.createCharacter(validCharacter({ name: "Wren Halloway" }), owner)).json()).id as string;
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [id]);

    expect(await hiddenCharacter(t.db, id, null)).toBe(true);
    for (const viewer of [undefined, signedInCookie(randomUUID())]) {
      expect((await life(id, viewer)).status).toBe(404);
      expect((await kit(id, viewer)).status).toBe(404);
    }
    expect((await life(id, owner)).status).toBe(200);
    expect((await kit(id, owner)).status).toBe(200);

    await t.db.query(`update characters set visibility = 'public' where id = $1`, [id]);
    expect(await hiddenCharacter(t.db, id, null)).toBe(false);
    expect((await life(id)).status).toBe(200);
    expect((await kit(id)).status).toBe(200);
  });
});

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/characters/name/route";
import { BASE_URL, api, newUserCookie, startTestDb, validCharacter } from "./helpers";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const check = async (name: string, except?: string) => {
  const q = new URLSearchParams({ name, ...(except ? { except } : {}) });
  const res = await GET(new Request(`${BASE_URL}/api/characters/name?${q}`));
  return { status: res.status, body: (await res.json()) as Any };
};

describe("GET /api/characters/name (the /create name check)", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  let id: string;
  beforeAll(async () => {
    t = await startTestDb();
    const res = await api.createCharacter(validCharacter({ name: "Juno Marlowe" }), newUserCookie());
    id = String(((await res.json()) as Any).id);
  });
  afterAll(async () => {
    await t.close();
  });

  it("flags a name already on the show, case-blind and trimmed, with free names like it", async () => {
    const { status, body } = await check("  juno MARLOWE ");
    expect(status).toBe(200);
    expect(body.taken).toBe(true);
    expect(body.free_names.length).toBeGreaterThan(0);
    for (const n of body.free_names) {
      expect(n).toMatch(/ Marlowe$/);
      expect(n.toLowerCase()).not.toBe("juno marlowe");
    }
    expect(JSON.stringify(body)).not.toContain(id);
  });

  it("passes a free name, and the edited character's own name", async () => {
    expect((await check("Wren Okafor")).body).toMatchObject({ taken: false, free_names: [] });
    expect((await check("Juno Marlowe", id)).body.taken).toBe(false);
  });

  it("refuses an empty name", async () => {
    expect((await check("  ")).status).toBe(400);
  });
});

describe("POST /api/characters refuses a name already on the show", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => {
    await t.close();
  });

  it("409 with free names; keep_name: true saves it anyway", async () => {
    const cookie = newUserCookie();
    expect((await api.createCharacter(validCharacter({ name: "Ira Fenn" }), cookie)).status).toBe(201);
    const refused = await api.createCharacter({ ...validCharacter({ name: "ira fenn" }), keep_name: false }, cookie);
    expect(refused.status).toBe(409);
    const body = (await refused.json()) as Any;
    expect(body.error).toBe("name_taken");
    expect(body.free_names.length).toBeGreaterThan(0);
    expect(body.message).toMatch(/already a Ira Fenn/);
    expect((await api.createCharacter(validCharacter({ name: "Ira Fenn" }), cookie)).status).toBe(201);
  });
});

// 2026-11-29: the name check looks a name up by the characters_name_lower_idx index, and the free names read only the
// names holding a spare first name, not every character's.
describe("nameCheck reads only the names it needs", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => {
    await t.close();
  });

  it("finds a twin case-blind and trimmed, and offers the same free names as over every name", async () => {
    const { nameCheck, takenNamesWith } = await import("@/lib/name-check");
    const { SPARE_FIRST_NAMES, suggestFreeNames } = await import("@/lib/names");
    const cookie = newUserCookie();
    // A spare first name already on the show (and one as a whole name) is never offered; an unrelated name changes nothing.
    for (const name of ["Odalys Brandt", "Thaddeus", "Wren Quill", "Pip Hartley"]) expect((await api.createCharacter(validCharacter({ name }), cookie)).status).toBe(201);
    const { twin, freeNames } = await nameCheck(t.db, "  wREN quill ");
    expect(twin?.name).toBe("Wren Quill");
    expect((await nameCheck(t.db, "\tWREN QUILL  ")).twin?.name).toBe("Wren Quill");
    const every = new Set((await t.db.query<{ name: string }>(`select lower(trim(name)) as name from characters`)).rows.map((r) => r.name));
    const free = await freeNames();
    expect(free).toEqual(suggestFreeNames("Wren Quill", every));
    expect(free.join(" ")).not.toMatch(/Odalys|Thaddeus/);
    const read = await takenNamesWith(t.db, SPARE_FIRST_NAMES, { personas: true });
    expect(read).toContain("odalys brandt");
    expect(read).toContain("thaddeus");
    expect(read.has("wren quill") || read.has("pip hartley")).toBe(false);
    // Whole names only where they hold a spare; first words come along for the near-miss check (#2909).
    expect([...read].filter((n) => n.includes(" ")).length).toBeLessThan(every.size);
  });
});

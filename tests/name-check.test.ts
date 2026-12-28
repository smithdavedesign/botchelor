import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/characters/name/route";
import { suggestFreeNames } from "@/lib/free-names";
import { firstNameKind, listedFirstNames } from "@/lib/oc-name-pools";
import { checkFields } from "@/lib/safety";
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
    // The first name they chose comes first, with another surname; then their surname with another first name.
    expect(body.free_names).toHaveLength(3);
    expect(body.free_names[0]).toMatch(/^Juno (?!Marlowe)\S+$/);
    expect(body.free_names[1]).toMatch(/^Juno (?!Marlowe)\S+$/);
    expect(body.free_names[2]).toMatch(/^(?!Juno)\S+ Marlowe$/);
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

describe("nameCheck", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => {
    await t.close();
  });

  it("finds a twin case-blind and trimmed, and never offers a first name somebody has, unless it's the one they chose", async () => {
    const { nameCheck, namesInUse } = await import("@/lib/name-check");
    const cookie = newUserCookie();
    for (const name of ["Ambrose Brandt", "Hazel", "Wren Quill", "Wren Ashcombe"]) expect((await api.createCharacter(validCharacter({ name }), cookie)).status).toBe(201);
    const { twin, freeNames } = await nameCheck(t.db, "  wREN quill ");
    expect(twin?.name).toBe("Wren Quill");
    expect((await nameCheck(t.db, "\tWREN QUILL  ")).twin?.name).toBe("Wren Quill");
    const read = await namesInUse(t.db, "Wren Quill");
    expect([...read.firsts]).toEqual(expect.arrayContaining(["ambrose", "hazel", "wren"]));
    expect([...read.sharing].sort()).toEqual(["wren ashcombe", "wren quill"]);
    // An agent's: another first name each time.
    const agents = await freeNames({ count: 20 });
    expect(agents).toHaveLength(20);
    for (const n of agents) expect(n).toMatch(/^(?!Ambrose|Hazel|Wren)\S+ Quill$/);
    // A person's: the one they chose, never with a surname it already goes by.
    const persons = await freeNames({ count: 20, keepFirst: true });
    expect(persons.filter((n) => n.startsWith("Wren "))).toHaveLength(19);
    expect(persons).not.toContain("Wren Ashcombe");
    expect(new Set(persons).size).toBe(20);
  });

  it("one somebody brought here and keeps off the show takes no name from anybody, themselves included", async () => {
    const { nameCheck, namesInUse } = await import("@/lib/name-check");
    const cookie = newUserCookie();
    const build = () => api.createCharacter(validCharacter({ name: "Sunniva Crale" }), cookie);
    const { id } = await (await build()).json();
    expect((await nameCheck(t.db, "Sunniva Crale")).twin?.id).toBe(id);

    await t.db.query(`update characters set brought_at = now(), visibility = 'private' where id = $1`, [id]);
    expect((await nameCheck(t.db, "Sunniva Crale")).twin).toBeNull();
    expect([...(await namesInUse(t.db, "Sunniva Crale")).firsts]).not.toContain("sunniva");
    expect((await GET(new Request(`${BASE_URL}/api/characters/name?name=Sunniva+Crale`, { headers: { cookie } })).then((res) => res.json()))).toMatchObject({ taken: false });
    expect((await build()).status).toBe(201);
  });
});

// 2026-12-27: the show had thirty first names to offer and by 2026-11-13 all of them were on it, so "free right now" was
// empty for six weeks.
describe("free names don't run out", () => {
  const none = { firsts: new Set<string>(), sharing: new Set<string>() };

  it("with every listed first name on the show, three more come, and they lean the way the character does", () => {
    const listed = (["feminine", "masculine", "neutral"] as const).flatMap((k) => listedFirstNames(k));
    const firsts = new Set(listed.map((n) => n.toLowerCase()));
    for (const pronouns of ["she/her", "he/him", "they/them", null]) {
      const out = suggestFreeNames("Silas Thorne", { firsts, sharing: new Set(["silas thorne"]) }, { pronouns });
      expect(out).toHaveLength(3);
      for (const n of out) expect(firsts.has(n.split(" ")[0].toLowerCase())).toBe(false);
    }
  });

  it("asked again and again, each answer taken, there's always another", () => {
    const firsts = new Set<string>();
    for (let i = 0; i < 700; i++) {
      const [name] = suggestFreeNames("", { firsts, sharing: new Set() }, { count: 1, pronouns: ["she/her", "he/him", "they/them"][i % 3], seed: `draft ${i}` });
      expect(name, `after ${i}`).toMatch(/^\S+ \S+/);
      firsts.add(name.split(" ")[0].toLowerCase());
    }
  });

  it("leans by the pronouns, else by the wanted first name", () => {
    const kinds = (names: string[]) => [...new Set(names.map((n) => firstNameKind(n.split(" ")[0])))];
    expect(kinds(suggestFreeNames("Elara Vance", none, { count: 10, pronouns: "she/her" }))).toEqual(["feminine"]);
    expect(kinds(suggestFreeNames("Elara Vance", none, { count: 10, pronouns: "he/him" }))).toEqual(["masculine"]);
    expect(kinds(suggestFreeNames("Silas Thorne", none, { count: 10 }))).toEqual(["masculine"]);
  });

  it("a name that isn't a person's gets whole new ones, and none is a real person's", () => {
    for (const wanted of ["Duke of Brine", "Unit 9", ""]) {
      const out = suggestFreeNames(wanted, none, { seed: "a seed" });
      expect(out).toHaveLength(3);
      for (const n of out) expect(n).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    }
    const swifts = suggestFreeNames("Elias Swift", none, { count: 80, pronouns: "they/them" });
    expect(swifts).toHaveLength(80);
    expect(swifts).not.toContain("Taylor Swift");
    for (const n of swifts) expect(checkFields({ name: n }).ok, n).toBe(true);
  });
});

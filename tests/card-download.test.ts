/**
 * "Download as character card" on an owner's own character page (app/api/characters/[id]/card): the PG sheet as a
 * SillyTavern chara_card_v2 file, owner only (a stranger gets 404, as on the other owner routes), creator_notes
 * linking back to the public page with utm tags, and nothing After Dark or private in it (publicExtras).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { GET as cardRoute } from "@/app/api/characters/[id]/card/route";
import { cardDisposition, cardLink } from "@/lib/chara-card";
import { setDbForTests } from "@/lib/db";
import { api, BASE_URL, newUserCookie, startTestDb, validCharacter } from "./helpers";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }) }));
const { default: OwnerControls } = await import("@/app/characters/[id]/OwnerControls");

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const get = (id: string, cookie?: string) =>
  cardRoute(new Request(`${BASE_URL}/api/characters/${id}/card`, { headers: cookie ? { cookie } : {} }), params(id));

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
  setDbForTests(null);
});
beforeEach(async () => {
  await t.reset();
  setDbForTests(t.db);
  vi.stubEnv("SITE_URL", "https://botchelor.example");
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
});
afterEach(() => vi.unstubAllEnvs());

async function made(cookie: string): Promise<string> {
  const res = await api.createCharacter(validCharacter(), cookie);
  expect(res.status).toBe(201);
  return ((await res.json()) as Any).id;
}

describe("character card download", () => {
  it("gives the owner a chara_card_v2 attachment whose creator_notes link back to the page", async () => {
    const owner = newUserCookie();
    const id = await made(owner);
    const res = await get(id, owner);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(res.headers.get("content-disposition")).toBe(`attachment; filename="Mira Quell.json"; filename*=UTF-8''Mira%20Quell.json`);
    const card = (await res.json()) as Any;
    expect(card.spec).toBe("chara_card_v2");
    expect(card.data.name).toBe("Mira Quell");
    // charaCardV2's own text stays; the link it carries is the tagged public URL.
    expect(card.data.creator_notes).toBe(`Made on Botchelor: https://botchelor.example/characters/${id}?utm_source=card&utm_medium=export`);
  });

  it("answers 404 to a stranger and to no session, and to an unknown id", async () => {
    const owner = newUserCookie();
    const id = await made(owner);
    expect((await get(id, newUserCookie())).status).toBe(404);
    expect((await get(id)).status).toBe(404);
    expect((await get("no-such-character", owner)).status).toBe(404);
  });

  it("serves a private character to its owner only", async () => {
    const owner = newUserCookie();
    const id = await made(owner);
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [id]);
    expect((await get(id, owner)).status).toBe(200);
    expect((await get(id, newUserCookie())).status).toBe(404);
  });

  it("leaves After Dark looks, private facts and Go deeper's private two out", async () => {
    const owner = newUserCookie();
    const id = await made(owner);
    const extras = {
      hobbies: ["kayaking"],
      looks: { gender: "woman", hair: "auburn", after_dark: { body: "AD-ONLY-BODY" } },
      facts: [
        { label: "Allergic to", value: "coriander" },
        { label: "Secret", value: "PRIVATE-FACT", private: true },
      ],
      baggage: "PRIVATE-BAGGAGE",
      wins_them_over: "PRIVATE-WINS",
    };
    await t.db.query(`update characters set extras = $2::jsonb where id = $1`, [id, JSON.stringify(extras)]);
    const text = await (await get(id, owner)).text();
    expect(text).toContain("kayaking");
    expect(text).toContain("coriander");
    for (const hidden of ["AD-ONLY-BODY", "after_dark", "PRIVATE-FACT", "PRIVATE-BAGGAGE", "PRIVATE-WINS"]) expect(text).not.toContain(hidden);
  });

  it("keeps the file name safe and ASCII in the plain filename", () => {
    expect(cardDisposition('Zoë "Z" Ångström/../x')).toBe(`attachment; filename="Zoe Z Angstrom..x.json"; filename*=UTF-8''${encodeURIComponent("Zoë Z Ångström..x.json")}`);
    expect(cardDisposition("东京")).toBe(`attachment; filename="character.json"; filename*=UTF-8''${encodeURIComponent("东京.json")}`);
    expect(cardLink("c1", "https://x.example")).toBe("https://x.example/characters/c1?utm_source=card&utm_medium=export");
  });

  it("puts the download link in the owner's controls", () => {
    const html = renderToStaticMarkup(createElement(OwnerControls, { id: "c1", name: "Mira Quell", openToDates: false }));
    expect(html).toContain('href="/api/characters/c1/card"');
    expect(html).toContain("Download as character card");
  });
});

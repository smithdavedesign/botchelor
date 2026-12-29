/** Who Create offers to date (app/create/page.tsx) in the reader's language: the cast's own words, and the show's word for a guest. */
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "bz_lang" ? { name, value: "es" } : undefined) }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
}));

const offered = vi.hoisted((): { partners: Partner[] } => ({ partners: [] }));
vi.mock("@/app/create/CreateWizard", () => ({
  default: ({ partners }: { partners: Partner[] }) => {
    offered.partners = partners;

    return null;
  },
}));

import type { Partner } from "@/app/create/CreateWizard";
import CreatePage from "@/app/create/page";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { tFor } from "@/lib/i18n/server";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { api, newUserCookie, startTestDb, validCharacter } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterEach(() => setSeasonCastForTests(null));
afterAll(async () => {
  await t.close();
});

it("says who the cast are in Spanish, and leaves a guest's own words as they were written", async () => {
  const nell = HOUSE_CHARACTERS.find((c) => c.id === "house-nell")!;
  const guest = validCharacter({ name: "Lexi Marsh" });
  const { id } = (await (await api.createCharacter(guest, newUserCookie())).json()) as { id: string };
  setSeasonCastForTests([nell.id], [id]);

  renderToStaticMarkup(await CreatePage({ searchParams: Promise.resolve({}) }));
  const es = tFor("es");

  expect(offered.partners).toMatchObject([
    { id: nell.id, bio: es(nell.bio), archetype: es(nell.archetype) },
    { id, bio: guest.bio, traits: guest.traits, archetype: "Elegido por los fans" },
  ]);
  expect(es(nell.archetype)).not.toBe(nell.archetype);
});

// Where somebody can talk with a character, the way to do it is in the first screen (2026-12-29). On a phone "Talk to
// Nell" sat two screens down on /companion and "Text" one and a half down on a character's page; somebody with
// conversations found them under the page's introduction and an advert for the plan. The browser suite measures it
// (scripts/e2e-companion-plan.mjs); here is the order it rests on.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ cookies: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (jar.cookies.has(name) ? { name, value: jar.cookies.get(name)! } : undefined) }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/app/AfterDarkTeaser", () => ({ default: () => null }));
import { renderToStaticMarkup } from "react-dom/server";
import CharacterPage from "@/app/characters/[id]/page";
import CompanionsPage from "@/app/companion/(list)/page";
import { COMPANION_GUEST_REPLIES } from "@/lib/companion-shared";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { shortName } from "@/lib/names";
import { setupEpisode, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

// One of the few with a moving face, whom the phone may show (lib/face-loops.ts).
const NELL = HOUSE_CHARACTERS.find((c) => c.id === "house-nell")!;
const first = shortName(NELL.name);

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.reset();
  jar.cookies.clear();
  vi.stubEnv("COMPANION_OPEN", "1");
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
});
afterEach(() => vi.unstubAllEnvs());

const as = (cookie: string | null) => {
  jar.cookies.clear();
  if (cookie) jar.cookies.set(cookie.split("=")[0], cookie.split("=")[1]);
};
const companions = async (cookie: string | null) => {
  as(cookie);

  return renderToStaticMarkup(await CompanionsPage({ searchParams: Promise.resolve({}) }));
};
/** Where each of these stands in the page, in the order given: every one is there, once, after the one before. */
const inOrder = (html: string, ...parts: string[]) => {
  const at = parts.map((part) => html.indexOf(part));
  expect(at, parts.filter((_, n) => at[n] < 0).join(" · ")).not.toContain(-1);
  expect(at).toEqual([...at].sort((a, b) => a - b));
};
/** Nell has an aired date to tell about, so she's the one texting at the top. */
const onTheAir = async () => {
  const { episode } = await setupEpisode("friends");
  await t.db.query(`update episodes set character_b = $2, revealed_at = now(), visibility = 'public' where id = $1`, [episode.id, NELL.id]);
};

describe("/companion for somebody new", () => {
  it("puts the way to answer in the phone, between who's texting and what they say", async () => {
    await onTheAir();
    const html = await companions(null);

    inOrder(html, 'class="companion-phone-who"', `<div id="companion-cta"><button type="button" class="button" data-track="companion-hero">Talk to ${first}</button>`, 'class="companion-phone-thread"');
    inOrder(html, 'id="companion-cta"', `<p class="companion-cta-note small">Try it now, no account needed: <strong>${COMPANION_GUEST_REPLIES} free replies</strong>.</p>`, 'class="companion-phone-thread"');
    expect(html.match(/id="companion-cta"/g)).toHaveLength(1);
    // The rest of the cast comes before the plan and the search.
    inOrder(html, 'id="companion-cta"', 'id="companion-featured"', 'class="companion-filters"');
  });

  it("has it with an account too, and still with nobody on the air", async () => {
    await onTheAir();
    const signedIn = await companions(signedInCookie(crypto.randomUUID()));
    inOrder(signedIn, 'class="companion-phone-who"', `>Talk to ${first}</button>`, 'class="companion-phone-thread"');
    expect(signedIn).not.toContain("Try it now");

    await t.reset();
    const quiet = await companions(null);
    expect(quiet).not.toContain("companion-phone-who");
    inOrder(quiet, "<h1", 'id="companion-cta"', "Talk to ");
  });
});

describe("/companion for somebody with conversations", () => {
  it("opens on them, before the plan, the cast and what a companion is", async () => {
    await onTheAir();
    const me = crypto.randomUUID();
    await t.db.query(`insert into companion_threads (id, user_id, character_id) values ('th-1', $1, $2)`, [me, NELL.id]);
    const html = await companions(signedInCookie(me));

    inOrder(html, '<h1 id="companion-threads">Your conversations</h1>', 'href="/companion/th-1"', 'class="companion-filters"', "Every companion is an AI character");
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).not.toContain("companion-cta");
    expect(html).not.toContain("companion-phone-who");
    expect(html).toContain("Someone new");
  });
});

describe("a character's page", () => {
  it("has Text right under the name, before their age, their job and their numbers", async () => {
    as(null);
    const html = renderToStaticMarkup(await CharacterPage({ params: Promise.resolve({ id: NELL.id }), searchParams: Promise.resolve({}) }));

    inOrder(html, `<h1>${NELL.name}</h1>`, 'id="character-actions"', `>Text ${first}</button>`, `Age ${NELL.age}`, 'class="contestant-stats"');
    expect(html.match(/id="character-actions"/g)).toHaveLength(1);
  });
});

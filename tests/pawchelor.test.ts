// Pawchelor (lib/pawchelor.ts, app/pawchelor, 2026-12-11): the playdate's rules (every host can come up, every ending
// can happen, the same answers always tell the same story), the name check, its links both ways with alterpaw, the two
// pages and the result's card.
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, has: () => false, getAll: () => [] }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));

import { GET as cardRoute } from "@/app/api/og/pawchelor/route";
import PawchelorPage from "@/app/pawchelor/page";
import PawchelorResultPage, { generateMetadata as resultMetadata } from "@/app/pawchelor/result/page";
import { HOUSE_CHARACTERS } from "@/lib/house";
import {
  alterpawHref,
  cleanPawName,
  HOUSE_PETS,
  PAW_EGOS,
  PAW_SPECIES,
  PAW_TRAITS,
  PAWCHELOR_PATH,
  pawOwnerTextHref,
  pawPrefill,
  pawQuery,
  pawResultHref,
  playdate,
  readPaw,
  type Paw,
  type PawOutcome,
} from "@/lib/pawchelor";
import { PUBLIC_PATHS } from "@/lib/site";
import { BASE_URL } from "./helpers";

const biscuit: Paw = { name: "Biscuit", species: "dog", ego: "retired-spy", traits: ["food", "thief"], with: null };
const params = (p: Paw, withId: string | null = p.with) => {
  const out: Record<string, string[]> = {};
  for (const [k, v] of new URLSearchParams(pawQuery(p, withId))) (out[k] ??= []).push(v);
  return out;
};
const text = (html: string) => html.replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');

describe("the playdate's rules", () => {
  it("has four hosts, each owned by one of the house cast, with nothing loved and hated at once", () => {
    expect(HOUSE_PETS).toHaveLength(4);
    expect(new Set(HOUSE_PETS.map((p) => p.owner)).size).toBe(4);
    for (const p of HOUSE_PETS) {
      expect(HOUSE_CHARACTERS.some((c) => c.id === p.owner), p.id).toBe(true);
      expect(p.loves.filter((x) => p.hates.includes(x)), p.id).toEqual([]);
      expect(p.fallsFor).not.toBe(p.cantStand);
    }
    // Every trait matters to somebody, so no pick is a dead one.
    for (const x of PAW_TRAITS) expect(HOUSE_PETS.some((p) => p.loves.includes(x) || p.hates.includes(x)), x).toBe(true);
  });

  it("can end every way with every host, and the show's own pick reaches all four", () => {
    const seen = new Map<string, Set<PawOutcome>>();
    const picked = new Set<string>();
    for (const ego of PAW_EGOS)
      for (let a = 0; a < PAW_TRAITS.length; a++)
        for (let b = a + 1; b < PAW_TRAITS.length; b++)
          for (const host of HOUSE_PETS) {
            const d = playdate({ name: "Biscuit", species: "dog", ego, traits: [PAW_TRAITS[a], PAW_TRAITS[b]], with: host.id });
            expect(d.pet.id).toBe(host.id);
            expect(d.score).toBeGreaterThanOrEqual(4);
            expect(d.score).toBeLessThanOrEqual(99);
            (seen.get(host.id) ?? seen.set(host.id, new Set()).get(host.id)!).add(d.outcome);
          }
    for (const host of HOUSE_PETS) expect([...seen.get(host.id)!].sort(), host.id).toEqual(["disaster", "friends", "second"]);
    for (const name of ["Biscuit", "Mochi", "Rex", "Luna", "Pickle", "Bean", "Olive", "Ziggy", "Noodle", "Duke", "Pepper", "Waffles"])
      for (const species of PAW_SPECIES) for (const ego of PAW_EGOS) picked.add(playdate({ name, species, ego, traits: [], with: null }).pet.id);
    expect([...picked].sort()).toEqual(HOUSE_PETS.map((p) => p.id).sort());
  });

  it("tells the same answers the same story: the entrance, the host, a line per habit, the ending", () => {
    const d = playdate(biscuit);
    expect(playdate(biscuit)).toEqual(d);
    expect(d.beats).toHaveLength(2 + biscuit.traits.length + 1);
    expect(d.beats[0]).toContain("already inside");
    expect(d.beats[1]).toBe(d.pet.opening);
    expect(d.says).toBe(d.pet.says[d.outcome]);
    expect(d.takes.map((x) => x.trait)).toEqual(biscuit.traits);
    expect(d.others.map((p) => p.id)).not.toContain(d.pet.id);
    expect(d.owner.id).toBe(d.pet.owner);
    // What the host loves helps, and what it can't stand hurts.
    const mayhem = (traits: Paw["traits"]) => playdate({ ...biscuit, traits, with: "mayhem" }).score;
    expect(mayhem(["zoomies", "thief", "escape"])).toBeGreaterThan(mayhem([]));
    expect(mayhem(["stubborn", "snob", "lazy"])).toBeLessThan(mayhem([]));
  });

  it("reads answers from a link or the form, keeps three habits at most, and turns a bad name away", () => {
    expect(pawQuery(biscuit)).toBe("name=Biscuit&species=dog&ego=retired-spy&t=food&t=thief");
    expect(readPaw(params(biscuit))).toEqual({ ok: true, paw: biscuit });
    expect(readPaw(params(biscuit, "footnote"))).toEqual({ ok: true, paw: { ...biscuit, with: "footnote" } });
    expect(pawResultHref(biscuit, "mayhem")).toBe("/pawchelor/result?name=Biscuit&species=dog&ego=retired-spy&t=food&t=thief&with=mayhem");
    const five = readPaw({ name: "Biscuit", species: "cat", ego: "crime-boss", t: ["zoomies", "food", "food", "nonsense", "lazy", "loud"] });
    expect(five.ok && five.paw.traits).toEqual(["zoomies", "food", "lazy"]);
    const packed = readPaw({ name: "Biscuit", species: "cat", ego: "crime-boss", traits: "snob, scared" });
    expect(packed.ok && packed.paw.traits).toEqual(["snob", "scared"]);
    for (const bad of [{}, { name: "Biscuit" }, { name: "Biscuit", species: "dragon", ego: "crime-boss" }, { name: "Biscuit", species: "dog", ego: "wizard" }, { name: "  ", species: "dog", ego: "crime-boss" }])
      expect(readPaw(bad)).toEqual({ ok: false, reason: "missing" });
    expect(readPaw({ name: "Biscuit", species: "dog", ego: "crime-boss", with: "nobody" })).toMatchObject({ ok: true, paw: { with: null } });
    // Markup never survives the name, and a slur is refused whole.
    expect(cleanPawName('<b>Sir  Barks-a-lot</b> "the 2nd"')).toBe("b Sir Barks-a-lot b the 2nd");
    expect(cleanPawName("x".repeat(80))).toHaveLength(30);
    expect(readPaw({ name: "faggot", species: "dog", ego: "crime-boss" })).toEqual({ ok: false, reason: "name" });
    expect(pawPrefill({ name: "Mochi", species: "cat", ego: "nope", t: "lazy" })).toEqual({ name: "Mochi", species: "cat", ego: null, traits: ["lazy"] });
    expect(pawOwnerTextHref("house-rafe")).toBe("/characters/house-rafe?utm_source=pawchelor&utm_medium=tool&text=1");
  });

  it("links to alterpaw only when its address is set, with the same answers in the link", () => {
    expect(alterpawHref(biscuit, {})).toBeNull();
    expect(alterpawHref(biscuit, { ALTERPAW_URL: "not a url" })).toBeNull();
    expect(alterpawHref(biscuit, { ALTERPAW_URL: "http://alterpaw.example" })).toBeNull();
    const href = alterpawHref(biscuit, { ALTERPAW_URL: "https://alterpaw.example/some/path" })!;
    const u = new URL(href);
    expect(u.origin + u.pathname).toBe("https://alterpaw.example/");
    expect(Object.fromEntries(u.searchParams)).toEqual({
      name: "Biscuit",
      species: "dog",
      ego: "retired-spy",
      traits: "Would do anything for food|Steals socks",
      utm_source: "botchelor",
      utm_medium: "pawchelor",
    });
  });
});

describe("Pawchelor's pages", () => {
  it("is a plain form sent to the result's address, and opens filled in from a link", async () => {
    const html = text(renderToStaticMarkup((await PawchelorPage({ searchParams: Promise.resolve({}) })) as ReactElement));
    expect(html).toMatch(/<form [^>]*action="\/pawchelor\/result"[^>]*method="get"/);
    expect(html.match(/type="radio"/g)).toHaveLength(PAW_SPECIES.length + PAW_EGOS.length);
    expect(html.match(/type="checkbox"/g)).toHaveLength(PAW_TRAITS.length);
    for (const p of HOUSE_PETS) expect(html).toContain(p.name);
    expect(html).not.toContain('role="alert"');
    expect(PUBLIC_PATHS).toContain(PAWCHELOR_PATH);

    const filled = text(renderToStaticMarkup((await PawchelorPage({ searchParams: Promise.resolve({ name: "Mochi", species: "cat", ego: "celebrity-chef", e: "name" }) })) as ReactElement));
    expect(filled).toContain('value="Mochi"');
    expect(filled).toMatch(/<input[^>]*value="cat"[^>]*checked=""|<input[^>]*checked=""[^>]*value="cat"/);
    expect(filled).toMatch(/<input[^>]*value="celebrity-chef"[^>]*checked=""|<input[^>]*checked=""[^>]*value="celebrity-chef"/);
    expect(filled).toContain('role="alert"');
  });

  it("tells the playdate, quotes the owner, and offers the ways on; never a dealbreaker", async () => {
    const d = playdate(biscuit);
    const searchParams = Promise.resolve(params(biscuit));
    vi.stubEnv("ALTERPAW_URL", "");
    const html = text(renderToStaticMarkup((await PawchelorResultPage({ searchParams })) as ReactElement));
    expect(html).toContain("Biscuit is already inside.");
    expect(html).toContain(d.pet.name);
    expect(html).toContain(d.says);
    expect(html).toContain(`href="/characters/${d.owner.id}"`);
    expect(html).toContain(`href="${pawOwnerTextHref(d.owner.id)}"`);
    for (const other of d.others) expect(html).toContain(`with=${other.id}`);
    for (const c of HOUSE_CHARACTERS) expect(html).not.toContain(c.dealbreaker);
    expect(html).not.toContain("alterpaw");
    expect(html).not.toMatch(/\{(name|pet|ego|owner|kind)\}/);

    const meta = await resultMetadata({ searchParams });
    expect(meta.robots).toEqual({ index: false, follow: true });
    expect(JSON.stringify(meta.openGraph)).toContain("/api/og/pawchelor?name=Biscuit");

    vi.stubEnv("ALTERPAW_URL", "https://alterpaw.example");
    const withPoster = text(renderToStaticMarkup((await PawchelorResultPage({ searchParams })) as ReactElement));
    expect(withPoster).toContain('href="https://alterpaw.example/?name=Biscuit&species=dog&ego=retired-spy');
    expect(withPoster).toContain("Get Biscuit's wanted poster");
    vi.unstubAllEnvs();
  });

  it("sends a link with no answers back to the form, and a refused name back with a note", async () => {
    await expect(PawchelorResultPage({ searchParams: Promise.resolve({ name: "Biscuit" }) })).rejects.toThrow("redirect:/pawchelor");
    await expect(PawchelorResultPage({ searchParams: Promise.resolve({ name: "faggot", species: "dog", ego: "crime-boss" }) })).rejects.toThrow("redirect:/pawchelor?e=name");
    expect((await resultMetadata({ searchParams: Promise.resolve({}) })).robots).toEqual({ index: false, follow: true });
  });

  it("draws a card for a playdate, and nothing for missing answers or a refused name", async () => {
    const card = (q: string) => cardRoute(new Request(`${BASE_URL}/api/og/pawchelor?${q}`));
    const res = await card(pawQuery(biscuit, "dowager"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect((await card("name=Biscuit")).status).toBe(404);
    expect((await card("name=faggot&species=dog&ego=crime-boss")).status).toBe(404);
  }, 60_000);
});

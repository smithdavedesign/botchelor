import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { hubLinks } from "@/app/characters/[id]/CharacterHub";

// The 2026-12-08 site frame: the character is the hub, one door per product about them, shown only where it leads.
describe("the character hub", () => {
  const base = { id: "c1", shows: true, text: null, studio: false, swipe: false, date: false, gallery: false, map: false };

  it("an owner's dating character with friends gets every door, in order", () => {
    const links = hubLinks({ ...base, text: "#character-actions", studio: true, swipe: true, gallery: true, map: true });
    expect(links.map((l) => l.key)).toEqual(["shows", "text", "looks", "dates", "gallery", "map"]);
    expect(links.find((l) => l.key === "looks")?.href).toBe("/studio?character=c1");
    expect(links.find((l) => l.key === "dates")?.href).toBe("/swipe?character=c1");
    expect(links.find((l) => l.key === "gallery")?.href).toBe("/showcase?character=c1");
    expect(links.find((l) => l.key === "map")?.href).toBe("/graph?focus=c1");
  });

  it("a visitor on someone else's character: no Studio, Dates is the page's own date card", () => {
    const links = hubLinks({ ...base, text: "/account?next=x", date: true, gallery: true });
    expect(links.map((l) => l.key)).toEqual(["shows", "text", "dates", "gallery"]);
    expect(links.find((l) => l.key === "dates")?.href).toBe("#date");
  });

  it("a private character shows no Gallery", () => {
    expect(hubLinks({ ...base, gallery: false }).map((l) => l.key)).toEqual(["shows"]);
  });

  it("sits on the character page, and the episode's call leads to texting them, then the plan", () => {
    expect(readFileSync("app/characters/[id]/page.tsx", "utf8")).toContain("<CharacterHub");
    const episode = readFileSync("app/episodes/[id]/page.tsx", "utf8");
    expect(episode).toContain('href="#episode-talk-head" data-track="episode-call-to-text"');
    expect(episode).toContain('href="/companion/plan" data-track="episode-plan-offer"');
  });
});

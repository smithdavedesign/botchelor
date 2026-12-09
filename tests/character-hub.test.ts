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

describe("the Companions door's tabs", () => {
  it("are Companions · Chats · Matches, on each of the three pages", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const { default: CompanionsTabs } = await import("@/app/companion/CompanionsTabs");
    const html = renderToStaticMarkup(createElement(CompanionsTabs, { current: "chats" }));
    expect([...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1])).toEqual(["/companion", "/chat", "/matches"]);
    expect(html).toMatch(/aria-current="page" href="\/chat"|href="\/chat"[^>]*aria-current="page"/);
    expect(readFileSync("app/companion/(list)/page.tsx", "utf8")).toContain('<CompanionsTabs current="companions"');
    expect(readFileSync("app/chat/page.tsx", "utf8")).toContain('<CompanionsTabs current="chats"');
    expect(readFileSync("app/matches/page.tsx", "utf8")).toContain('<CompanionsTabs current="matches"');
  });

  it("the guest wall is a notice, and its account link comes back to Text them", () => {
    const talk = readFileSync("app/companion/TalkButton.tsx", "utf8");
    expect(talk).toContain('signIn ? "notice small" : "error small"');
    expect(talk).toContain("?text=1");
    expect(readFileSync("app/account/AccountPanel.tsx", "utf8")).toContain("\\?text=1$");
  });
});
describe("Play and paying, one place each", () => {
  it("calls and records share the Play strip; the shop points to every price", () => {
    expect(readFileSync("app/calls/page.tsx", "utf8")).toContain('<PlayTabs current="calls"');
    expect(readFileSync("app/hall-of-fame/page.tsx", "utf8")).toContain('<PlayTabs current="records"');
    const play = readFileSync("app/calls/PlayTabs.tsx", "utf8");
    for (const href of ['"/calls"', '"/watch#situation"', '"/calls#leagues"', '"/hall-of-fame"']) expect(play).toContain(href);
    expect(readFileSync("app/shop/page.tsx", "utf8")).toContain('href="/pricing" data-track="shop-to-pricing"');
  });
});

describe("the first folded rooms", () => {
  it("send /tournaments to Calls and /clubs to Characters, and leave the sitemap", async () => {
    const { SHOW_WORD_REDIRECTS } = await import("@/lib/site-redirects");
    expect(SHOW_WORD_REDIRECTS).toContainEqual({ source: "/tournaments", destination: "/calls", permanent: false });
    expect(SHOW_WORD_REDIRECTS).toContainEqual({ source: "/clubs", destination: "/characters", permanent: false });
    const { staticSitemap } = await import("@/lib/seo");
    const paths = staticSitemap("https://x.test").map((e) => new URL(e.url).pathname);
    expect(paths).not.toContain("/tournaments");
    expect(paths).not.toContain("/clubs");
  });
});

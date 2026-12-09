import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { FOLDED_PATHS, SHOW_WORD_REDIRECTS } from "@/lib/site-redirects";
import { staticSitemap } from "@/lib/seo";

// David chose "fold them, keep the features" (2026-12-09): the brackets open to votes are on Calls, clubs and founding
// one are on Characters, and the two old index pages redirect there. Each bracket and club keeps its own page.
describe("Tournaments and Clubs, folded with their features", () => {
  it("redirect the index pages to where the features now live, and leave the sitemap", () => {
    expect(SHOW_WORD_REDIRECTS).toContainEqual({ source: "/tournaments", destination: "/calls#brackets", permanent: false });
    expect(SHOW_WORD_REDIRECTS).toContainEqual({ source: "/clubs", destination: "/characters?tab=people#clubs", permanent: false });
    expect([...FOLDED_PATHS]).toEqual(["/tournaments", "/clubs"]);
    const paths = staticSitemap("https://x.test").map((e) => new URL(e.url).pathname);
    expect(paths).not.toContain("/tournaments");
    expect(paths).not.toContain("/clubs");
  });

  it("Calls shows the open brackets and Characters has the clubs and Found a club", () => {
    expect(readFileSync("app/calls/page.tsx", "utf8")).toContain("<Brackets open=");
    expect(readFileSync("app/calls/Brackets.tsx", "utf8")).toContain('id="brackets"');
    expect(readFileSync("app/characters/(list)/page.tsx", "utf8")).toContain("<ClubsBand");
    const band = readFileSync("app/clubs/ClubsBand.tsx", "utf8");
    expect(band).toContain('id="clubs"');
    expect(band).toContain("<FoundClub");
  });
});

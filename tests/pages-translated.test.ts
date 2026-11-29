// /making-of, /about and /week in the page's language (docs/i18n.md): their own words go through t(), the data's words
// (episode titles and blurbs, screenshot captions) are marked in lib/making-of-words.ts, and days are written the
// language's way. Pull request titles and product names stay as written.
import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";

const lang = vi.hoisted(() => ({ accept: null as string | null }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers(lang.accept ? { "accept-language": lang.accept } : {}),
}));

import AboutPage from "@/app/about/page";
import MakingOfPage from "@/app/making-of/page";
import { CATALOGS } from "@/lib/i18n/catalogs";
import { dayRange, longDay, MAKING_OF, shortDay } from "@/lib/making-of";
import { MAKING_OF_WORDS } from "@/lib/making-of-words";
import { weekLabel } from "@/lib/week-recap";

async function html(node: Promise<ReactNode>): Promise<string> {
  const { prelude } = await prerender(await node);
  return (await new Response(prelude).text()).replace(/<!-- -->/g, "");
}

describe("the making-of's data words", () => {
  it("marks every episode's title and blurb and every caption, so each catalog has them", () => {
    const words = new Set(MAKING_OF_WORDS);
    const inData = [...MAKING_OF.chapters.flatMap((c) => [c.title, c.blurb]), ...MAKING_OF.frames.map((f) => f.caption)];
    expect(inData.filter((w) => !words.has(w))).toEqual([]);
    for (const [code, catalog] of Object.entries(CATALOGS)) {
      expect(inData.filter((w) => !(w in catalog.server) && !(w in catalog.client)), code).toEqual([]);
    }
  });
});

describe("days in the page's language", () => {
  it("stay as they were in English, and are the language's own elsewhere", () => {
    expect(shortDay("2026-10-21", "en")).toBe("Oct 21");
    expect(longDay("2026-10-13", null)).toBe("Tue, Oct 13");
    expect(shortDay("2026-10-21", "de")).toBe("21. Okt.");
    expect(longDay("2026-10-13", "fr")).toMatch(/^mar\. 13 oct\.$/);
    expect(dayRange("2026-10-13", "2026-10-19", "de")).toBe("13.–19. Okt.");
    expect(longDay("2026-10-13", "ja")).toContain("10月13日");
    const week = { from: new Date("2026-11-16T00:00:00Z"), to: new Date("2026-11-23T00:00:00Z") };
    expect(weekLabel(week)).toBe("Nov 16 to 22");
    expect(weekLabel(week, "de")).toBe("16.–22. Nov.");
  });
});

describe("the pages, in German", () => {
  it("/making-of: its words, the episodes and captions translated; PR titles as written", async () => {
    lang.accept = "de-DE,de;q=0.9";
    const de = CATALOGS.de;
    const page = await html(MakingOfPage());
    lang.accept = null;
    const all = { ...de.server, ...de.client };
    expect(page).toContain(all["The making of Botchelor"]);
    expect(page).toContain(all["The production line."]);
    expect(page).not.toContain("The production line.");
    const ep = MAKING_OF.chapters[0];
    expect(page).toContain(all[ep.title]);
    expect(page).toContain(all[MAKING_OF.frames[0].caption]);
    // A day-one pull request's own title is shown as git has it.
    const pr = MAKING_OF.dayOne.find((c) => c.pr);
    if (pr) expect(page).toContain(pr.title.replace(/&/g, "&amp;").replace(/'/g, "&#x27;").replace(/"/g, "&quot;"));
  });

  it("/about: headings and what each does translated, product names kept", async () => {
    lang.accept = "de";
    const all = { ...CATALOGS.de.server, ...CATALOGS.de.client };
    const page = await html(AboutPage());
    lang.accept = null;
    expect(page).toContain(all["How Botchelor is built"]);
    expect(page).toContain(`<h2>${all["Safety checks"]}</h2>`);
    expect(page).not.toContain("<h2>Safety checks</h2>");
    expect(page).toContain(">Next.js 16<");
    expect(page).toContain(">Claude Code<");
  });

  it("English is as it was", async () => {
    const page = await html(AboutPage());
    expect(page).toContain("<h2>Safety checks</h2>");
    expect(await html(MakingOfPage())).toContain("The production line.");
  });
});

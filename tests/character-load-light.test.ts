// The character page and the casting cards, loading light (2026-11-30): the on-air week chip finds room in the header
// instead of sitting on the page, the backdrop that is the page's largest paint isn't held back, the loading outline
// is as wide as the page, only the fonts most pages use are preloaded, and audition tapes show a small poster and what
// they say.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { tapePoster } from "@/app/Avatar";
import CastingBoard from "@/app/casting/CastingBoard";
import { chipFit } from "@/app/motion/OnAirBar";
import PageLoading from "@/app/PageLoading";
import CharacterLoading from "@/app/characters/[id]/loading";
import type { CastingBoard as AuditionBoard } from "@/lib/auditions";

vi.mock("next/navigation", async (original) => ({ ...((await original()) as object), useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const ROOT = join(__dirname, "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const cssFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? cssFiles(p) : p.endsWith(".css") ? [p] : [];
  });

describe("the on-air week chip", () => {
  it("sits in the header's middle whole, then without its name, then not at all", () => {
    // 32px of margin in all (16 each side).
    expect(chipFit(400, 300, 150)).toBe("full");
    expect(chipFit(332, 300, 150)).toBe("full");
    expect(chipFit(331, 300, 150)).toBe("short");
    expect(chipFit(182, 300, 150)).toBe("short");
    expect(chipFit(181, 300, 150)).toBe("none");
    expect(chipFit(0, 300, 150)).toBe("none");
  });

  it("is placed in the header, not hung over the page under it", () => {
    const css = read("app/ux/broadcast.css");
    const week = css.match(/\.on-air-bar\.is-week \{([^}]*)\}/)![1];
    expect(week).toMatch(/top:\s*50%/);
    expect(week).toMatch(/left:\s*var\(--on-air-x/);
    expect(week).not.toMatch(/margin-top/);
    // Until it's measured, and where there's no room, it's invisible and can't be clicked.
    expect(css).toMatch(/\.on-air-bar\.is-week\[data-fit="none"\][^{]*\{[^}]*visibility:\s*hidden/);
  });
});

describe("the character page", () => {
  it("doesn't hold back the backdrop behind the card", () => {
    const page = read("app/characters/[id]/page.tsx");
    const img = page.match(/<img src=\{backdrop\}[^>]*>/)![0];
    expect(img).not.toContain('fetchPriority="low"');
  });

  it("loads in an outline as wide as the page, so main doesn't widen when the page arrives", () => {
    const html = renderToStaticMarkup(createElement(CharacterLoading));
    expect(html).toContain('class="page-skeleton page-skeleton-profile page-split"');
    // Other profile pages keep the reading column.
    expect(renderToStaticMarkup(createElement(PageLoading, { shape: "profile", label: "x" }))).toContain('class="page-skeleton page-skeleton-profile"');
    const wide = read("app/ux/design-pass.css").match(/@media \(min-width: 1100px\) \{\s*(?:\/\*[\s\S]*?\*\/\s*)?([^{]*)\{\s*max-width: var\(--page-wide\)/)![1];
    expect(wide).toContain("main:has(> .character-page)");
    expect(wide).toContain("main:has(> .page-skeleton.page-split)");
  });
});

describe("fonts", () => {
  const src = read("app/fonts.ts");
  it("preloads the Latin files only, and never the italic", () => {
    const subsets = [...src.matchAll(/subsets:\s*(\[[^\]]*\])/g)].map((m) => m[1]);
    expect(subsets).toEqual(['["latin"]', '["latin"]', '["latin"]']);
    const italic = src.match(/export const displayItalic = Fraunces\(\{([^}]*)\}\)/)![1];
    expect(italic).toMatch(/style:\s*"italic"/);
    expect(italic).toMatch(/preload:\s*false/);
    const display = src.match(/export const display = Fraunces\(\{([^}]*)\}\)/)![1];
    expect(display).toMatch(/style:\s*"normal"/);
    expect(src).toMatch(/fontVariables = `[^`]*displayItalic\.variable/);
  });

  it("names the italic face first wherever the display face is set in italic", () => {
    const wrong: string[] = [];
    for (const file of cssFiles(join(ROOT, "app"))) {
      const css = readFileSync(file, "utf8");
      for (const m of css.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
        const body = m[2];
        if (!/font-style:\s*italic/.test(body)) continue;
        const family = body.match(/font-family:\s*([^;]*)/)?.[1];
        if (family?.includes("--font-display") && !family.trim().startsWith("var(--font-display-italic")) wrong.push(`${file}: ${m[1].trim().slice(-60)}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe("an audition tape on its casting card", () => {
  const board = (portrait: string | null): AuditionBoard => ({
    season_id: "2026-12",
    label: "December 2026",
    closes_at: new Date(Date.now() + 86_400_000).toISOString(),
    auditions: [
      { character_id: "a", name: "Ambrose Fenn", bio: "Runs a library.", hue: 10, portrait, status: "open", votes: 0, aired: 6, creator_handle: null, creator_name: null, tape_url: "/api/audition-tape/t1/tape.mp4", tape_line: "Shh. I'm here for love.", posted: false },
    ],
    my_vote: null,
    prize: null,
  });

  it("has a small, edge-cached copy of the portrait as its poster", () => {
    expect(tapePoster("/api/assets/abc123")).toBe("/api/assets/abc123.webp?w=768&cut=none");
    expect(tapePoster(null)).toBeUndefined();
    const html = renderToStaticMarkup(createElement(CastingBoard, { board: board("/api/assets/abc123"), viewer: null }));
    const poster = html.match(/<video[^>]*poster="([^"]+)"/)![1];
    expect(poster).toMatch(/\.webp\?w=\d+&amp;cut=none$/);
  });

  it("shows what they say under it", () => {
    const html = renderToStaticMarkup(createElement(CastingBoard, { board: board(null), viewer: null }));
    expect(html).toContain("“Shh. I&#x27;m here for love.”");
  });
});

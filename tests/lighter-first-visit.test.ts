// What a first visit downloads: area stylesheets load with their own pages, small faces load small copies of the house
// portraits, the character page's owner tools and roleplay list load on demand, and /agents' tabs render settled.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import Avatar from "@/app/Avatar";
import ConnectTabs from "@/app/agents/ConnectTabs";
import { choiceReady, roleplayFields } from "@/app/roleplay-choice";
import { PORTRAIT_WIDTHS, portraitAt, sized } from "@/lib/portraits";

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const rootLayout = read("app/layout.tsx");

describe("area stylesheets load with the pages that use them", () => {
  // Each sheet, and the layouts that load it instead of app/layout.tsx.
  const AREAS: Record<string, string[]> = {
    "after-dark": ["app/after-dark/layout.tsx", "app/admin/layout.tsx"],
    companion: ["app/companion/layout.tsx", "app/after-dark/layout.tsx"],
    "step-in": ["app/step-in/layout.tsx"],
    "studio-media": ["app/studio/layout.tsx", "app/after-dark/layout.tsx"],
    showcase: ["app/showcase/layout.tsx", "app/creators/layout.tsx", "app/studio/layout.tsx", "app/after-dark/layout.tsx", "app/admin/layout.tsx"],
    thin: ["app/agents/layout.tsx", "app/calls/layout.tsx"],
    prompts: ["app/prompts/layout.tsx"],
    "theater-stage": ["app/episodes/layout.tsx", "app/watch/layout.tsx", "app/after-dark/layout.tsx"],
    "theater-show": ["app/episodes/layout.tsx", "app/watch/layout.tsx", "app/after-dark/layout.tsx"],
  };

  it("the root layout no longer loads them on every page", () => {
    for (const sheet of Object.keys(AREAS)) expect(rootLayout, sheet).not.toContain(`import "./ux/${sheet}.css";`);
  });

  it("each area's layout loads its sheets", () => {
    for (const [sheet, layouts] of Object.entries(AREAS)) {
      for (const l of layouts) expect(read(l), `${l} → ${sheet}`).toContain(`import "@/app/ux/${sheet}.css";`);
    }
  });

  it("After Dark's layout loads them in the old order, before discreet mode's own sheet", () => {
    const ad = read("app/after-dark/layout.tsx");
    const at = (s: string) => ad.indexOf(s);
    const order = ["after-dark", "studio-media", "showcase", "companion", "theater-stage", "theater-show"].map((s) => at(`import "@/app/ux/${s}.css";`));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(order.at(-1)).toBeLessThan(at('import "./discreet.css";'));
  });

  it("the pieces other pages use stay global: the Threshold, the theater tool row, the companion phone, the Step in card", () => {
    const shared: Record<string, string[]> = {
      "after-dark-shared": [".threshold {", ".theater-tools {", ".chat-divider {", ".verdict-after-dark {", "body.ad-host .avatar-portrait"],
      "companion-shared": [".companion-phone {", ".character-figure {"],
      "step-in-shared": [".stepin-entry {", ".stepin-entry-faces {"],
    };
    for (const [file, rules] of Object.entries(shared)) {
      expect(rootLayout).toContain(`import "./ux/${file}.css";`);
      const css = read(`app/ux/${file}.css`);
      const area = read(`app/ux/${file.replace("-shared", "")}.css`);
      for (const r of rules) {
        expect(css, `${file}: ${r}`).toContain(r);
        expect(area, `${r} only once`).not.toContain(`\n${r}`);
      }
    }
  });
});

describe("small faces load small copies of the house portraits", () => {
  it("picks the smallest copy at least twice the drawn size, and the full file past 192 px", () => {
    expect(PORTRAIT_WIDTHS).toEqual([128, 256, 384]);
    expect(portraitAt("/cast/house-nell-v5.webp", 22)).toBe("/cast/house-nell-v5-128.webp");
    expect(portraitAt("/cast/house-nell-v5.webp", 64)).toBe("/cast/house-nell-v5-128.webp");
    expect(portraitAt("/cast/house-nell-v5.webp", 96)).toBe("/cast/house-nell-v5-256.webp");
    expect(portraitAt("/cast/house-nell-v5.webp", 173)).toBe("/cast/house-nell-v5-384.webp");
    expect(portraitAt("/cast/house-nell-v5.webp", 320)).toBe("/cast/house-nell-v5.webp");
    // Anything else is left alone: the stage cut-outs, older looks, the ledger's pictures, nothing.
    expect(portraitAt("/cast/house-nell-v5-stage.webp", 40)).toBe("/cast/house-nell-v5-stage.webp");
    expect(portraitAt("/cast/house-nell-v4.webp", 40)).toBe("/cast/house-nell-v4.webp");
    expect(portraitAt("/api/assets/abc", 40)).toBe("/api/assets/abc");
    expect(portraitAt(null, 40)).toBeNull();
  });

  it("every house-look portrait has its copies on disk, 3:4 like the original", async () => {
    const cast = join(ROOT, "public", "cast");
    const portraits = readdirSync(cast).filter((f) => /^house-[a-z]+-v5\.webp$/.test(f));
    expect(portraits.length).toBeGreaterThan(10);
    for (const f of portraits) {
      for (const w of PORTRAIT_WIDTHS) {
        const copy = join(cast, f.replace(".webp", `-${w}.webp`));
        expect(existsSync(copy), copy).toBe(true);
        const meta = await sharp(readFileSync(copy)).metadata();
        expect([meta.width, meta.height], copy).toEqual([w, Math.round((w * 4) / 3)]);
      }
    }
  });

  it("the avatar and sized() use them; a big face keeps the full file", () => {
    const small = renderToStaticMarkup(createElement(Avatar, { seed: "house-nell", name: "Nell", size: 36 }));
    expect(small).toContain('src="/cast/house-nell-v5-128.webp"');
    const big = renderToStaticMarkup(createElement(Avatar, { seed: "house-nell", name: "Nell", size: 240 }));
    expect(big).toContain('src="/cast/house-nell-v5.webp"');
    // A newcomer's house look arrives as their portrait path (Barnaby's): the same copies.
    const barnaby = renderToStaticMarkup(createElement(Avatar, { seed: "house-barnaby", name: "Barnaby", size: 64, portraitSrc: "/cast/house-barnaby-v5.webp" }));
    expect(barnaby).toContain('src="/cast/house-barnaby-v5-128.webp"');
    expect(sized("/cast/house-sable-v5.webp", 80)).toBe("/cast/house-sable-v5-256.webp");
    expect(sized("/api/assets/abc", 80)).toBe("/api/assets/abc.webp?w=256&cut=head");
  });
});

describe("the character page loads the owner's tools and the roleplay list on demand", () => {
  const page = read("app/characters/[id]/page.tsx");

  it("imports the owner's controls through a lazy wrapper, not the controls themselves", () => {
    expect(page).toContain('import OwnerControls from "./OwnerControlsLazy";');
    expect(page).not.toMatch(/from "\.\/OwnerControls"/);
    const lazy = read("app/characters/[id]/OwnerControlsLazy.tsx");
    expect(lazy.startsWith('"use client";')).toBe(true);
    expect(lazy).toContain('lazy(() => import("./OwnerControls"))');
  });

  it("books with the light choice helpers and loads the picker (and lib/roleplays.ts) only when it opens", () => {
    const date = read("app/characters/[id]/DateThisCharacter.tsx");
    expect(date).not.toMatch(/^import [^\n]*from "@\/app\/RoleplayPicker";/m);
    expect(date).toContain('dynamic(() => import("@/app/RoleplayPicker"))');
    expect(read("app/roleplay-choice.ts")).not.toMatch(/^import /m);
    expect(roleplayFields({ roleplay_id: "r1", my_role: 1 })).toEqual({ roleplay: "r1", my_role: 1 });
    expect(choiceReady({ custom: { title: "T", premise: "short" }, my_role: 0 })).toBe(false);
    expect(choiceReady({ roleplay_id: "r1", my_role: 0 })).toBe(true);
  });
});

describe("/agents' connect tabs render settled, so nothing moves when they hydrate", () => {
  const tabs = [
    { key: "a", tab: "Claude", label: "Claude Code", code: "claude mcp add a" },
    { key: "b", tab: "Cursor", label: "Cursor", code: "cursor b" },
    { key: "c", tab: "Other", label: "Anything else", code: "other c" },
  ];
  const html = renderToStaticMarkup(createElement(ConnectTabs, { tabs }));

  it("server-renders the tab row with the first tab picked, and one panel showing", () => {
    expect(html).toContain('class="connect-tabs is-ready"');
    expect(html).toContain('role="tablist"');
    expect(html.match(/role="tab"/g)).toHaveLength(3);
    expect(html).toMatch(/id="connect-tab-a"[^>]*aria-selected="true"|aria-selected="true"[^>]*id="connect-tab-a"/);
    expect(html).toMatch(/<div id="connect-panel-a" class="connect-panel" role="tabpanel" aria-labelledby="connect-tab-a">/);
    expect(html).toMatch(/<div id="connect-panel-b"[^>]* hidden="">/);
    expect(html).toMatch(/<div id="connect-panel-c"[^>]* hidden="">/);
    expect(html.match(/class="secondary connect-copy"/g)).toHaveLength(3);
  });

  it("keeps every panel's code in the page, and shows them all without JS", () => {
    for (const t of tabs) expect(html).toContain(t.code);
    expect(html).toMatch(/<noscript>.*connect-panel\[hidden\].*<\/noscript>/s);
  });
});

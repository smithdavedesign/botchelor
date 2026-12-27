// A page at its language's address (/de/watch, lib/i18n/paths.ts) is the page it is: whatever goes by address reads it
// without the language (app/usePagePath.ts). Before 2026-12-27 the menus marked no page as current there, and the season's
// strip was missing.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Nav from "@/app/Nav";
import PhoneTabBar from "@/app/PhoneTabBar";
import SeasonStrip from "@/app/SeasonStrip";

const at = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => at.path, unstable_rethrow: () => {} }));

const drawn = (path: string, element: Parameters<typeof renderToStaticMarkup>[0]): string => {
  at.path = path;

  return renderToStaticMarkup(element);
};
const current = (html: string): string[] => [...html.matchAll(/<a[^>]*aria-current="page"[^>]*>/g)].map((m) => /href="([^"]*)"/.exec(m[0])?.[1] ?? "");

describe("a page at its language's address", () => {
  it("is the current one in the menus, as at the plain address", () => {
    for (const path of ["/watch", "/characters"]) {
      for (const draw of [createElement(PhoneTabBar, {}), createElement(Nav, { tokens: 2 })]) {
        const plain = current(drawn(path, draw));
        expect(plain, path).toContain(path);
        expect(current(drawn(`/de${path}`, draw)), `/de${path}`).toEqual(plain);
      }
    }
  });

  it("has the season's strip where the show's pages have it", () => {
    const strip = createElement(SeasonStrip, { tabs: [{ href: "/watch", label: "Watch" }], children: "the arc" });
    for (const path of ["/ja", "/ja/watch", "/ja/characters"]) expect(drawn(path, strip), path).toContain("the arc");
    expect(drawn("/ja/watch", strip)).toBe(drawn("/watch", strip));
    expect(drawn("/ja/create", strip)).toBe("");
  });

  it("has no tab bar where the page needs the foot of the screen for itself", () => {
    expect(drawn("/es/create", createElement(PhoneTabBar, {}))).toBe("");
    expect(drawn("/es/watch", createElement(PhoneTabBar, {}))).not.toBe("");
  });

  // Next's own hook gives the address, language and all. Anything here that needs that is listed, with why.
  it("is read through usePagePath by every component that decides by address", () => {
    const whole: Record<string, string> = {
      "app/usePagePath.ts": "is the hook",
      "app/CharacterPicker.tsx": "closes when the address changes",
      "app/EngagementBeacon.tsx": "counts a new address as a new page",
      "app/FeedbackDock.tsx": "says which address the feedback is about",
      "app/NavProgress.tsx": "ends when the address changes",
      "app/episodes/[id]/EpisodeTheater.tsx": "goes back to the address it's on",
    };
    const files = readdirSync("app", { recursive: true, encoding: "utf8" })
      .map((f) => join("app", f))
      // After Dark is English only, at one address.
      .filter((f) => /\.tsx?$/.test(f) && !f.startsWith("app/after-dark/"));
    const reads = files.filter((f) => /\busePathname\b/.test(readFileSync(f, "utf8").replace(/^\s*(?:\/\/|\*).*$/gm, "")));
    expect(reads.sort()).toEqual(Object.keys(whole).sort());
  });
});

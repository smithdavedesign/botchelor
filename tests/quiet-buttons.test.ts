/**
 * One loud button a screen: the brand gradient is for a page's one job. Three pages had a second
 * gradient control in their first screen: /week (a "Watch the date" per date under the week's video), /companion on
 * wide screens (the Companion Plan band's "See the plan" beside "Talk to …"), and /making-of (the time-lapse's player).
 * Each is now an outline. And the episode title's "×" between the two names reads as a joiner, not a close button.
 * Renders where a component stands alone, source reads of the stylesheets otherwise, as the other layout tests do;
 * the live check is scripts/one-job-live.mjs's.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PlanBand from "@/app/companion/PlanBand";
import { english } from "@/lib/i18n/translate";

const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");

/** Every block written for exactly this selector in a stylesheet, as text. */
function blocks(css: string, selector: string): string[] {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [...css.matchAll(new RegExp(`(?:^|\\n)\\s*${escaped} \\{([^}]*)\\}`, "g"))].map((m) => m[1]);
}

describe("one loud button a screen", () => {
  it("/companion: the plan band's link is an outline in the band's own ink, not a second gradient button", () => {
    const html = renderToStaticMarkup(PlanBand({ t: english, lang: "en" }));
    expect(html).toMatch(/<a class="button-ghost"[^>]* href="\/companion\/plan">See the plan<\/a>/);
    expect(html).not.toContain('class="button"');
    // On the dark band the site's ghost (accent text, a light hover) would be hard to read: the band's ink instead.
    const css = read("app/ux/design-pass.css");
    expect(blocks(css, ".companion-plan-band .button-ghost")).toEqual([expect.stringMatching(/color: var\(--pass-ink\);/)]);
    expect(blocks(css, ".companion-plan-band .button-ghost:hover")).toEqual([expect.stringMatching(/background: var\(--pass-glass-edge\);/)]);
  });

  it("/week: each date's link is a quiet outline under the week's video", () => {
    const view = read("app/week/WeekRecapView.tsx");
    expect(view).toContain('<Link className="button-ghost small" href={`/episodes/${encodeURIComponent(date.id)}?play=1`}>');
    expect(view).not.toMatch(/className="button"/);
    expect(blocks(read("app/ux/seasons.css"), ".week-date-links .button-ghost")).toHaveLength(1);
  });

  it("/making-of: the time-lapse's player is an outline like its step buttons, not the gradient", () => {
    const css = read("app/making-of/making-of.module.css");
    const [play] = blocks(css, ".play");
    expect(play).toBeDefined();
    expect(play).not.toMatch(/linear-gradient/);
    expect(play).toMatch(/border: 1px solid var\(--mo-pink-soft\);/);
    expect(play).toMatch(/background: var\(--mo-glass\);/);
    // globals.css gives every <button> a lift and a glow on hover; the player drops them with its neighbours.
    expect(css).toMatch(/\.page button\.play:hover:not\(:disabled\),\n\.page button\.step:hover:not\(:disabled\),\n\.page button\.close:hover:not\(:disabled\),\n\.page button\.card:hover:not\(:disabled\) \{\s*box-shadow: none;\s*transform: none;/);
    expect(css).toMatch(/\.page button\.play:hover:not\(:disabled\),\n\.page button\.step:hover:not\(:disabled\),\n\.page button\.close:hover:not\(:disabled\) \{\s*background:/);
  });
});

describe("the episode title's ×", () => {
  it("is in the names' weight and the show's pink, not thin and pale like a close button", () => {
    const [x] = blocks(read("app/globals.css"), ".episode-hero-x");
    expect(x).toMatch(/font-weight: 700;/);
    expect(x).toMatch(/color: var\(--constellation-accent\);/);
    expect(x).not.toMatch(/rgba\(255, 255, 255/);
  });
});

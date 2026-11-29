// The theater's Set the scene sheet (app/after-dark/[a]/[b]/SetSceneModal.tsx): its chips and roleplay cards were
// role="radio" buttons in a radiogroup with no arrow keys, which a screen reader announces as radios that don't work
// like radios. They are toggle buttons now (aria-pressed), each its own tab stop, the chips in a role="group", as the
// Step in sheets' (app/after-dark/step-in/PickSheet.tsx). The openings stay native radios, which do take arrow keys.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import SetSceneModal from "@/app/after-dark/[a]/[b]/SetSceneModal";
import { sceneCatalog } from "@/lib/adult/scene-catalog";

const render = (openAt: "where" | "who") =>
  renderToStaticMarkup(
    createElement(SetSceneModal, { scenes: sceneCatalog(), names: { a: "Dex", b: "Ivy" }, openAt, onGo: async () => {}, onClose: () => {} }),
  );

describe("Set the scene: toggle buttons, not radios", () => {
  it("the places' category chips", () => {
    const html = render("where");
    expect(html).toMatch(/<div class="ad-scenes-cats scroll-row" role="group" aria-label="Category"><button type="button" aria-pressed="true" class="on">✨ All/);
    expect(html).toMatch(/<button type="button" aria-pressed="false" class=""[^>]*>/);
    expect(html).not.toContain('role="radio"');
    expect(html).not.toContain('role="radiogroup"');
    expect(html).not.toContain("aria-checked");
  });

  it("the roleplays' shelves and cards", () => {
    const html = render("who");
    expect(html).toMatch(/<div class="ad-scenes-cats ad-rp-shelves scroll-row" role="group" aria-label="Who they are to each other"><button type="button" aria-pressed="true" class="on">✨ All/);
    expect(html).toMatch(/<ul class="ad-scenes-grid ad-rp-grid" aria-label="Roleplays"><li class="ad-rp-card on"><button type="button" aria-pressed="true" class="ad-rp-pick">/);
    expect(html.match(/<button type="button" aria-pressed="false" class="ad-rp-pick">/g)?.length ?? 0).toBeGreaterThan(5);
    expect(html).not.toContain('role="radio"');
    expect(html).not.toContain("aria-checked");
  });
});

import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import SafetyPage from "@/app/safety/page";
import { CRISIS_RESOURCES } from "@/lib/crisis";
import { tFor } from "@/lib/i18n/server";

/** The visitor's language, as the page finds it in the request. */
const visitor = vi.hoisted(() => ({ locale: "en" }));

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers({ "x-bz-locale": visitor.locale }) }));

/** /safety (2026-11-13 live review): where to get help comes before the protocol, as a card. */
describe("the safety page", () => {
  let html = "";
  beforeAll(async () => {
    html = renderToStaticMarkup(await SafetyPage());
  });

  it("puts the help card right under the title, before the protocol, with every number and site a link", () => {
    const help = html.indexOf('id="help"');
    const ai = html.indexOf('id="ai"');
    const protocol = html.indexOf('id="self-harm"');
    expect(help).toBeGreaterThan(-1);
    expect(help).toBeLessThan(ai);
    expect(ai).toBeLessThan(protocol);
    // The next card is somebody else's (tests/help-lines.test.ts).
    const card = html.slice(help, html.indexOf('id="under-18"'));

    for (const line of CRISIS_RESOURCES.lines) {
      expect(card).toContain(`href="${line.href}"`);
      expect(card).toContain(line.region.replace("&", "&amp;"));
    }

    for (const part of [card, html.slice(protocol)]) for (const number of ["988", "116123"]) expect(part).toContain(`href="tel:${number}"`);

    // One help section, not the old list at the foot as well.
    expect(html.match(/Where to get help/g)?.length).toBe(2); // the card's title and the foot's jump link
    expect(html).toContain('href="#help"');
  });

  it("keeps every press on it out of the click log: it says nothing about them is recorded", () => {
    expect(html).toMatch(/^<article class="legal-page" data-private="true">/);
    expect(html).toMatch(/We record nothing about you/);
  });

  it("says who to call in the visitor's language, their own country first", async () => {
    visitor.locale = "de";
    const page = renderToStaticMarkup(await SafetyPage());
    visitor.locale = "en";
    const german = page.replace(/<a [^>]*>([^<]+)<\/a>/g, "$1");

    for (const { region, how } of CRISIS_RESOURCES.lines) {
      expect(german).toContain(tFor("de")(how).replace("&", "&amp;"));
      expect(german).not.toContain(`<strong>${region.replace("&", "&amp;")}</strong>`);
    }

    const card = page.slice(page.indexOf('id="help"'), page.indexOf('id="under-18"'));
    expect([...card.matchAll(/<strong>([^<]+)<\/strong>/g)].map((m) => m[1])).toEqual(["Deutschland und andere Länder", "USA", "Vereinigtes Königreich und Irland"]);
    // A number in groups is one link, and stays on one line: "0800 111 0 111", in the card and in the protocol.
    expect(page.match(/<a class="nowrap" href="tel:08001110111">0800 111 0 111<\/a>/g)).toHaveLength(2);
  });

  it("keeps the disclosure and the protocol", () => {
    expect(html).toContain("You&#x27;re talking with AI");
    expect(html).toContain("Self-harm protocol");
    expect(html).toContain("call your local emergency number");
  });
});

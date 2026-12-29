// What a phone shows of the free tools before anybody scrolls (2026-12-29): under a two-line title and five lines of
// introduction, /tools had not one tool in sight and a generator's page neither a result nor its button. The browser
// suite measures it (scripts/tools-hub-live.mjs); here is what that rests on.
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ToolsPage from "@/app/tools/page";
import NamesPage from "@/app/tools/oc-name-generator/page";
import PlacesPage from "@/app/tools/place-name-generator/page";
import RandomOcPage from "@/app/tools/random-oc-generator/page";
import RandomShipPage from "@/app/tools/random-ship-generator/page";
import TropesPage from "@/app/tools/relationship-trope-generator/page";
import { FREE_TOOLS } from "@/lib/tools";

const asked = { searchParams: Promise.resolve({}) };
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

describe("the free tools' first screen", () => {
  it("names every tool under the hub's title, before any card and with nothing to read on the way", async () => {
    const html = renderToStaticMarkup(await ToolsPage());
    const intro = html.slice(html.indexOf("</h1>"), html.indexOf("tools-item"));

    expect([...intro.matchAll(/<a class="chip" href="([^"]+)">([^<]+)<\/a>/g)].map(([, href, name]) => [href, name])).toEqual(FREE_TOOLS.map((tool) => [tool.path, tool.short]));
    expect(intro).not.toContain("<p");
  });

  it("keeps the button that rolls again in reach, on its own strip inside the tool", async () => {
    const pages = [await RandomOcPage(asked), await NamesPage(asked), await PlacesPage(asked), await TropesPage(asked), await RandomShipPage(asked)];

    for (const html of pages.map((page) => renderToStaticMarkup(page))) {
      const tool = html.slice(html.indexOf("tool-top"), html.indexOf("</section>"));

      expect(tool).toMatch(/<p class="tool-again"><a [^>]*class="button/);
      expect(html.match(/tool-again/g)).toHaveLength(1);
    }

    const strip = /\.tool-again \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(strip).toMatch(/position: sticky;\s*bottom: 0;/);
    // Over the tab bar, which would cover it on a phone.
    expect(css).toMatch(/@media \(max-width: 720px\) \{\s*\.tool-again \{\s*bottom: calc\(var\(--tabbar-h\)/);
  });

  it("puts a random pair's ship name before the pair", async () => {
    const html = renderToStaticMarkup(await RandomShipPage(asked));

    expect(html.indexOf("data-ship-name")).toBeGreaterThan(0);
    expect(html.indexOf("data-ship-name")).toBeLessThan(html.indexOf("rship-pair"));
  });
});

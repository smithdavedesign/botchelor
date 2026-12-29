import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { breakable } from "@/app/breakable";
import { tFor } from "@/lib/i18n/server";
import { LOCALES } from "@/lib/i18n/locales";
import { FREE_TOOLS } from "@/lib/tools";

const heading = (words: string) => renderToStaticMarkup(createElement("h1", null, breakable(words)));

describe("a tool's name in a heading", () => {
  it("may break before the word for generator in Japanese, which has no space there", () => {
    expect(heading("ランダムオリキャラジェネレーター")).toBe("<h1>ランダムオリキャラ<wbr/>ジェネレーター</h1>");
    expect(heading("オリキャラの名前ジェネレーター（SF編）")).toBe("<h1>オリキャラの名前<wbr/>ジェネレーター（SF編）</h1>");
  });

  it("says the same words in every language, with nothing added where there are spaces", () => {
    for (const locale of LOCALES) {
      const t = tFor(locale);

      for (const tool of FREE_TOOLS) {
        const name = t(tool.name);
        const html = heading(name);

        expect(html.replaceAll("<wbr/>", "")).toBe(renderToStaticMarkup(createElement("h1", null, name)));
        if (locale !== "ja") expect(html).not.toContain("<wbr/>");
      }
    }
  });
});

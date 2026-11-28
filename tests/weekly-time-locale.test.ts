// 2026-11-28 audit, UX-3: the show's weekly times (free dates back Monday, Sunday's roses) were English-only, so the German
// money pages read "Sonntag at 16:00" and the first paint "Sunday at 00:00 UTC"; they followed the browser's language, not
// the one picked in the nav. Now app/weekly-time.ts says them in the site's language (I18nProvider's locale).
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import I18nProvider from "@/app/I18nProvider";
import WeeklyTime from "@/app/WeeklyTime";
import { localWeeklyWords, utcWeeklyWords, wordsLocale } from "@/app/weekly-time";

const words = (s: string) => s.replace(/\s/g, " ");
const now = new Date("2026-11-22T10:00:00Z");

describe("weekly times in the site's language", () => {
  it("English is as it was", () => {
    expect(utcWeeklyWords(1, 0, 0)).toBe("Monday at 00:00 UTC");
    expect(utcWeeklyWords(1, 0, 0, "en")).toBe("Monday at 00:00 UTC");
    expect(words(localWeeklyWords(0, 23, 20, { now, locale: "en-US", timeZone: "America/Los_Angeles" }))).toBe("Sunday at 3:20 PM");
    // English keeps the browser's own clock style (12- or 24-hour), so it passes no locale.
    expect(wordsLocale("en")).toBeUndefined();
    expect(wordsLocale("de")).toBe("de");
  });

  it("another language has its own weekday and no English 'at', in the first paint and in the viewer's clock", () => {
    expect(utcWeeklyWords(0, 16, 0, "de")).toBe("Sonntag 16:00 UTC");
    expect(utcWeeklyWords(1, 0, 0, "es")).toBe("lunes 00:00 UTC");
    const de = words(localWeeklyWords(0, 16, 0, { now, locale: "de", timeZone: "UTC" }));
    expect(de).not.toContain(" at ");
    expect(de).toContain("Sonntag");
    expect(de).toContain("16:00");
    // The day still moves with the viewer's zone.
    expect(words(localWeeklyWords(0, 23, 20, { now, locale: "de", timeZone: "Asia/Tokyo" }))).toContain("Montag");
    for (const locale of ["es", "pt", "fr", "ja", "ko", "id"]) {
      expect(localWeeklyWords(0, 16, 0, { now, locale, timeZone: "UTC" }), locale).not.toContain(" at ");
      expect(utcWeeklyWords(0, 16, 0, locale), locale).not.toContain(" at ");
    }
  });

  it("a page in German paints the German words first", () => {
    const html = renderToStaticMarkup(createElement(I18nProvider, { locale: "de", messages: {}, children: createElement(WeeklyTime, { weekday: 1, hour: 0, minute: 0 }) }));
    expect(html).toBe("Montag 00:00 UTC");
    const en = renderToStaticMarkup(createElement(WeeklyTime, { weekday: 1, hour: 0, minute: 0 }));
    expect(en).toBe("Monday at 00:00 UTC");
  });
});

// UX-1 and UX-2: two layout fixes the browser shows; these pin the rules that made them.
describe("nothing sits on the page it's meant to sit beside", () => {
  it("home: the text card flows under the clip on every screen, and its answer is a quiet button", () => {
    const css = readFileSync("app/ux/design-pass.css", "utf8");
    const rule = (sel: string) => [...css.matchAll(new RegExp(`${sel.replace(/[.*]/g, "\\$&")}\\s*\\{([^}]*)\\}`, "g"))].map((m) => m[1]).join("");
    expect(rule(".home-open-clip .incoming-text.is-home")).not.toContain("absolute");
    expect(css).not.toContain(".home-open--one .home-open-clip.has-text");
    expect(readFileSync("app/page.tsx", "utf8")).toContain('label={t("Text back")} className="button-ghost small" track="home-text-back"');
  });

  it("the week chip hangs below the season strip, out of the nav's row, and its close button is at least 24 by 24", () => {
    // David 2026-11-28: in the header's row it shifted the nav items; hung right under the header it sat on the strip.
    const css = readFileSync("app/ux/broadcast.css", "utf8");
    const week = css.match(/\.on-air-bar\.is-week \{([^}]*)\}/)?.[1] ?? "";
    expect(week).not.toContain("position: static");
    expect(week).not.toContain("margin-left: auto");
    const bar = css.match(/\.on-air-bar \{([^}]*)\}/)?.[1] ?? "";
    expect(bar).toContain("position: absolute");
    expect(bar).toContain("top: calc(100% + var(--on-air-drop, 0px))");
    expect(readFileSync("app/motion/OnAirBar.tsx", "utf8")).toContain(".season-strip");
    const close = css.match(/\.on-air-close \{([^}]*)\}/)?.[1] ?? "";
    expect(close).toContain("min-width: 24px");
    expect(close).toContain("min-height: 24px");
  });
});

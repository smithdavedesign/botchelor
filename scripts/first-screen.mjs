/**
 * What somebody sees of a page before they scroll, measured in a real browser: for the browser suites and the live
 * checks. The sizes are what a browser leaves of the screen, not the screen: Safari's bars take 180 of an iPhone's
 * 844px, and the browser and the taskbar 143 of a laptop's 768. Looked at at their full height, home, the free tools,
 * /companion and every character's page each seemed fine with the button they're for out of sight (2026-12-29).
 */
export const PHONE = { width: 390, height: 664 };
export const SMALL_PHONE = { width: 360, height: 660 };
export const BIG_PHONE = { width: 430, height: 745 };
export const LAPTOP = { width: 1366, height: 625 };

/** The site's languages ("en", "es" …), from the addresses home has in each. */
export async function siteLanguages(page, base) {
  await page.goto(base);

  return page.locator('link[rel="alternate"][hreflang]').evaluateAll((links) => [...new Set(links.map((link) => new URL(link.href).pathname.slice(1) || "en"))]);
}

/**
 * Whether what a page is for is in its first screen. `ends`: where the first thing found by one of the selectors ends
 * (`last`: the last thing, for a list), 0 when there's none. `foot`: where the screen does, at the phone's tab bar or at
 * the strip a tool keeps at its own foot. It waits for the thing first: a page with a loading.tsx is "loaded" while it
 * still says so.
 */
export async function firstScreen(page, selectors, { last = false } = {}) {
  await page
    .locator(selectors.join(", "))
    .filter({ visible: true })
    .first()
    .waitFor({ timeout: 10_000 })
    .catch(() => {}); // never there: measured as 0 below, and the caller says what was missing
  await page.evaluate(() => document.fonts.ready);

  return page.evaluate(
    ([wanted, theLast]) => {
      const boxes = (selector) =>
        [...document.querySelectorAll(selector)].flatMap((el) => {
          const box = el.getBoundingClientRect();

          return box.height > 0 ? [box] : [];
        });
      const found = wanted.map(boxes).find((list) => list.length > 0) ?? [];
      const ends = Math.round((theLast ? found.at(-1) : found[0])?.bottom ?? 0);
      const foot = Math.round(Math.min(innerHeight, ...boxes(".tabbar-nav, .tool-again").map((box) => box.top)));
      const sideways = document.documentElement.scrollWidth > innerWidth;

      return { ends, foot, sideways, fits: ends > 0 && ends <= foot && !sideways };
    },
    [selectors, last],
  );
}

/** Before a picture of the page: the images in view have loaded, and what moves has settled. */
export async function picturesIn(page) {
  await page
    .waitForFunction(
      () =>
        [...document.images].every((img) => {
          const box = img.getBoundingClientRect();
          const outOfView = box.bottom < 0 || box.top > innerHeight || box.width === 0;

          return outOfView || (img.complete && img.naturalWidth > 0);
        }),
      null,
      { timeout: 10_000 },
    )
    .catch(() => {}); // one that never comes: the picture shows it
  await page.waitForTimeout(1200);
}

/**
 * The words under `root` that are hard to read where they stand, as somebody would see them: each text's colour against
 * the first solid ground behind it, under 4.5 to 1 (WCAG's line for small text). Words on a gradient or a photo are left
 * out: no single colour is behind them. For the browser suites and the live checks.
 */
export async function faintWords(page, root) {
  return page.locator(root).evaluateAll((roots) => {
    const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });

    // Any way a stylesheet can write a colour, painted: red, green, blue and how solid it is.
    const paint = (color) => {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);

      return [...canvas.getImageData(0, 0, 1, 1).data];
    };

    const over = ([r, g, b, a], ground) => [r, g, b].map((c, i) => (c * a + ground[i] * (255 - a)) / 255);

    const light = (rgb) => {
      const [r, g, b] = rgb.map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));

      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };

    /** What's behind an element: its own ground, over whatever is behind that. Null once a picture is. */
    const groundOf = (el) => {
      if (!el) return [255, 255, 255];

      const { backgroundColor, backgroundImage } = getComputedStyle(el);

      if (backgroundImage !== "none") return null;

      const own = paint(backgroundColor);

      if (own[3] === 255) return own.slice(0, 3);

      const behind = groundOf(el.parentElement);

      return behind && over(own, behind);
    };

    const texts = roots.flatMap((el) => [...el.querySelectorAll("*")].filter((x) => [...x.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.data.trim())));

    return texts.flatMap((el) => {
      const ground = groundOf(el);

      if (!ground || !el.getClientRects().length) return [];

      const [hi, lo] = [light(over(paint(getComputedStyle(el).color), ground)), light(ground)].sort((x, y) => y - x);
      const ratio = (hi + 0.05) / (lo + 0.05);

      return ratio < 4.5 ? [`"${el.textContent.trim().slice(0, 40)}" (${ratio.toFixed(1)} to 1)`] : [];
    });
  });
}

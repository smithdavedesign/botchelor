/**
 * The layout rules every page is held to (docs/brand.md "Forms", and what a phone needs), run inside the page with
 * page.evaluate(auditPage, { phone, dark, width, root }). Shared by scripts/visual.mjs (every page) and the browser
 * suites that check a screen in its live states (scripts/e2e-after-dark-theater.mjs: the theater while it writes, plays
 * and reads aloud, on a phone). Self-contained: Playwright sends the function's source to the page.
 *
 * Besides visual.mjs's own list, since 2026-12-10 (Dave found these by hand on his phone, and the audit passed them):
 *   clipped-control  a control cut off by a box that hides what overflows it (a crowded row of buttons)
 *   overlap          two controls on top of each other
 *   ellipsis-cut     a heading, a title or a button's label cut with "…" (an error; elsewhere, a list's names, a warning)
 *   icon-only        a button that's only a symbol with no word (a warning: 📖 said nothing to him)
 *   slider-squeezed  a slider with hardly any bar to drag (2026-12-29: another field's columns left the feelings sliders a dot)
 * `root`: audit only the controls and text inside it (the page's overflow is still the page's).
 */
/** Runs inside the page: returns every finding as { rule, level, el, detail }. */
export function auditPage({ phone, dark, width, root }) {
  const findings = [];
  // Only what's inside `root` (a CSS selector) when it's given: a browser test auditing one part of a page.
  const scope = (root && document.querySelector(root)) || document.body;
  const inScope = (el) => scope === document.body || scope.contains(el);
  // The device width, not innerWidth: on a phone, content that overflows widens the layout viewport itself.
  const vw = width;
  const add = (rule, level, el, detail) => findings.push({ rule, level, el: el ? describe(el) : "", detail });
  function describe(el) {
    let s = el.tagName.toLowerCase();
    if (el.id) s += `#${el.id}`;
    const cls = [...el.classList].slice(0, 3).join(".");
    if (cls) s += `.${cls}`;
    const name = el.getAttribute("name") || el.getAttribute("aria-label") || el.getAttribute("type");
    if (name) s += `[${name}]`;
    const text = (el.innerText || el.value || el.placeholder || "").trim().replace(/\s+/g, " ").slice(0, 32);
    return text ? `${s} "${text}"` : s;
  }
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const cs = getComputedStyle(el);
    // A control that's inert for people isn't one to size or style: aria-hidden, or screen-reader-only (the password
    // manager's username field in PasswordSettings is a pixel by design, #1436).
    if (el.getAttribute("aria-hidden") === "true" || el.classList.contains("sr-only")) return false;
    if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) <= 0.01) return false;
    // A see-through box around it (opacity isn't inherited), or a closed <details> it's inside (not its summary): a menu
    // that's shut, laid out but not seen.
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (Number(getComputedStyle(p).opacity) <= 0.01) return false;
      if (p.tagName === "DETAILS" && !p.open && !el.closest("summary")) return false;
    }
    return true;
  };
  const px = (v) => parseFloat(v) || 0;
  const luminance = (rgb) => {
    const m = rgb.match(/[\d.]+/g);
    if (!m) return 0;
    const [r, g, b] = m.slice(0, 3).map((c) => {
      const v = Number(c) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };

  const NON_TEXT = ["checkbox", "radio", "range", "file", "color", "hidden", "submit", "button", "reset", "image"];
  const textInputs = [...document.querySelectorAll("input")].filter((i) => !NON_TEXT.includes(i.type) && visible(i));
  const selects = [...document.querySelectorAll("select")].filter(visible);
  const areas = [...document.querySelectorAll("textarea")].filter(visible);
  const fields = [...textInputs, ...selects, ...areas];

  const signatures = new Map();
  for (const el of fields) {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const isArea = el.tagName === "TEXTAREA";
    if (["inset", "outset", "groove", "ridge"].includes(cs.borderTopStyle) || px(cs.borderTopLeftRadius) < 4 || px(cs.paddingLeft) < 8) {
      add("control-unstyled", "error", el, `border ${cs.borderTopStyle} ${cs.borderTopWidth}, radius ${cs.borderTopLeftRadius}, padding-left ${cs.paddingLeft}`);
    }
    if (isArea ? r.height < 64 : r.height < 40) add("control-short", "error", el, `${Math.round(r.height)}px tall`);
    if (dark && luminance(cs.backgroundColor) > 0.6) add("control-light-dark", "error", el, `background ${cs.backgroundColor} on the dark theme`);
    if (phone && px(cs.fontSize) < 16) add("control-ios-zoom", "error", el, `font-size ${cs.fontSize}`);
    if (!isArea) {
      const sig = `${Math.round(r.height / 2) * 2}px tall / radius ${cs.borderTopLeftRadius} / border ${cs.borderTopWidth}`;
      signatures.set(sig, [...(signatures.get(sig) || []), el]);
    }
    // A stacked field (a block label wrapping its control) whose control sits beside the label text.
    const label = el.closest("label");
    if (label && !label.classList.contains("check") && getComputedStyle(label).display === "block") {
      const lr = label.getBoundingClientRect();
      if (r.left - lr.left > 12 && r.width < lr.width * 0.75) {
        add("label-inline", el.tagName === "SELECT" ? "warn" : "error", el, `control starts ${Math.round(r.left - lr.left)}px into its label, ${Math.round(r.width)}px of ${Math.round(lr.width)}px wide`);
      }
    }
  }
  if (signatures.size > 2) {
    const sizes = [...signatures.entries()].map(([sig, els]) => `${sig} (${els.length}×)`).join("; ");
    add("control-inconsistent", "warn", null, sizes);
  }

  const controls = [];
  const UNIVERSAL = /^(?:[⏮⏭⏯⏪⏩▶⏸⏹✕×⋯…☰←→↑↓‹›«»+−\-🔈🔉🔊🔇]|[⏮⏭⏯⏪⏩▶⏸⏹]\ufe0f?)$/u;
  for (const el of document.querySelectorAll('button, a.button, [role="button"], input, select, summary, [role="tab"]')) {
    if (el.type === "hidden" || !visible(el)) continue;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (el.type === "checkbox" || el.type === "radio") {
      // A visually hidden input inside a styled chip is fine: the chip is the target.
      if (r.width <= 2 && r.height <= 2) continue;
      if (r.width < 16 || r.height < 16) add("check-unstyled", "warn", el, `${Math.round(r.width)}×${Math.round(r.height)}px`);
      else if (cs.accentColor === "auto") add("check-unstyled", "warn", el, "browser-default accent colour");
      continue;
    }
    if (r.width < 24 || r.height < 24) add("tap-target", "error", el, `${Math.round(r.width)}×${Math.round(r.height)}px`);
    // Hanging past the viewport, unless inside a container that scrolls sideways on purpose. A box that hides what
    // overflows it (overflow hidden or clip) isn't one: a control cut off by it can't be reached (clipped-control).
    let scroller = false;
    let clipper = null;
    for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      if (ox === "auto" || ox === "scroll") {
        scroller = true;
        break;
      }
      if (!clipper && (ox === "hidden" || ox === "clip")) clipper = p;
    }
    if (!scroller && clipper) {
      const c = clipper.getBoundingClientRect();
      const cut = Math.max(0, c.left - r.left) + Math.max(0, r.right - c.right);
      if (cut > Math.min(8, r.width / 3)) add("clipped-control", "error", el, `${Math.round(cut)}px of it cut off by ${describe(clipper)}`);
    } else if (!scroller && (r.right > vw + 1 || r.left < -1)) add("offscreen", "error", el, `spans ${Math.round(r.left)}–${Math.round(r.right)}px of a ${vw}px viewport`);
    if (inScope(el)) controls.push({ el, r });
    // A button that's only a symbol (📖, ⚙) says nothing on a phone, where its title never shows. The player's own
    // symbols (⏮ ⏯ ⏭), close and more (✕ ⋯) and sound (🔈) are read by everyone; any other wants a word beside it.
    // Letters or digits: a word (an emoji's keycap digits aside, rare on a button).
    const words = (el.innerText || el.value || "").replace(/[^\p{L}\p{N}]/gu, "");
    const glyph = (el.innerText || "").trim();
    if (el.tagName === "BUTTON" && !words && glyph && !UNIVERSAL.test(glyph)) add("icon-only", "warn", el, `"${glyph}" with no word${el.getAttribute("aria-label") ? ` (labelled "${el.getAttribute("aria-label")}" for screen readers only)` : ""}`);
  }

  // Its label says whether it's on show: a bar squeezed to 0px counts as invisible above, while its dot is still drawn.
  for (const el of document.querySelectorAll('input[type="range"]')) {
    const long = Math.round(el.getBoundingClientRect().width);
    if (long < 120 && inScope(el) && visible(el.closest("label") ?? el.parentElement)) add("slider-squeezed", "error", el, `${long}px long`);
  }

  const layerOf = (el) => {
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (/fixed|sticky/.test(cs.position)) return p;
      // A card laid over the page on purpose (the episode's ending card over its lines): absolute and raised.
      if (cs.position === "absolute" && Number(cs.zIndex) > 0) return p;
      if (p.matches("dialog[open], [role=dialog], [role=menu], [role=listbox], [popover]")) return p;
    }
    return null;
  };
  // Two controls on top of each other: a crowded row that spilt over its neighbours. One inside the other is fine.
  for (let i = 0; i < controls.length; i++) {
    for (let j = i + 1; j < controls.length; j++) {
      const a = controls[i];
      const b = controls[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      // Two layers by design: a fixed or sticky bar the page scrolls under, an open menu or dialog over the page, its
      // backdrop, or what an open one makes inert. One covers the other on purpose; two crowded in one row is a finding.
      if (layerOf(a.el) !== layerOf(b.el) || b.el.closest("[inert], .nav-backdrop") || a.el.closest("[inert], .nav-backdrop")) continue;
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (w <= 0 || h <= 0) continue;
      const small = Math.min(a.r.width * a.r.height, b.r.width * b.r.height);
      // A button set inside a field's edge (🎲 at the end of a text box): an adornment, made to sit there.
      const field = (x) => /^(INPUT|TEXTAREA|SELECT)$/.test(x.el.tagName);
      const inside = (x, y) => x.r.left >= y.r.left - 1 && x.r.right <= y.r.right + 1 && x.r.top >= y.r.top - 1 && x.r.bottom <= y.r.bottom + 1;
      if ((field(b) && inside(a, b)) || (field(a) && inside(b, a))) continue;
      if (!(small > 0 && (w * h) / small > 0.3)) continue;
      // Only what's really on top: the middle of the shared box, hit-tested, is one of them and keeps the other from a
      // tap. Two boxes in the same place where one is a layer that takes no taps (a menu's closed items) aren't a finding.
      const hit = document.elementFromPoint(Math.max(a.r.left, b.r.left) + w / 2, Math.max(a.r.top, b.r.top) + h / 2);
      if (!hit) continue;
      const [top, under] = a.el.contains(hit) ? [a, b] : b.el.contains(hit) ? [b, a] : [null, null];
      if (top) add("overlap", "error", top.el, `covers ${Math.round(((w * h) / small) * 100)}% of ${describe(under.el)}`);
    }
  }

  const sw = document.documentElement.scrollWidth;
  if (sw > vw + 1) {
    const culprits = [...document.body.querySelectorAll("*")]
      .filter((e) => visible(e) && e.getBoundingClientRect().right > vw + 1)
      .filter((e) => ![...e.children].some((c) => c.getBoundingClientRect().right > vw + 1))
      .slice(0, 3)
      .map(describe);
    add("h-overflow", "error", null, `page is ${sw}px wide in a ${vw}px viewport; widest: ${culprits.join(", ")}`);
  }

  for (const el of document.body.querySelectorAll("*")) {
    if (!visible(el) || el.childElementCount > 2) continue;
    // Visually hidden text (.sr-only and the like: a 1px box that clips on purpose) is for screen readers, not clipped.
    if (el.clientWidth <= 1 || el.clientHeight <= 1) continue;
    const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!ownText) continue;
    const cs = getComputedStyle(el);
    if (!["hidden", "clip"].includes(cs.overflowX)) continue;
    if (el.scrollWidth <= el.clientWidth + 2) continue;
    // Cut with "…": fine in a list of many (a card grid's names), not in a heading, a title or a control's own label,
    // where the person can't read what it is (Dave, 2026-12-10: the theater's title and roleplay cut on his phone).
    const key = el.closest("h1, h2, h3, h4, button, [role=tab], summary, a.button, .theater-id, [data-title]");
    if (cs.textOverflow === "ellipsis") add("ellipsis-cut", key && inScope(el) ? "error" : "warn", el, `"${el.innerText.trim().slice(0, 40)}" cut to ${el.clientWidth}px of ${el.scrollWidth}px`);
    else add("clipped-text", "warn", el, `${el.scrollWidth}px of text in a ${el.clientWidth}px box`);
  }

  for (const img of document.images) {
    if (img.complete && img.naturalWidth === 0 && visible(img)) add("broken-image", "error", img, img.currentSrc || img.src);
  }
  return findings;
}

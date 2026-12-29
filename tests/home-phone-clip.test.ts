/**
 * The clip on the stage (HOME_PHONE_CLIP, 2026-11-23): on a phone the day's clip plays in the first screen, beside the
 * headline (2026-12-29), so the field and its button are in it too. Pure parts: the switch, the headline's long words,
 * the screen as rendered, the play counter the engagement report reads (lib/clip-count.ts, the short version's cut_*
 * events with where: "home_phone"), what the server keeps of those events, how the clip is wired to them (events never
 * send from dev or a headless browser, so the plumbing is tested here), and the stylesheet (phones only; from 861px the
 * screen is as it was). That the button really stands in the first screen is measured in a browser (scripts/e2e.mjs).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import HomeClip from "@/app/HomeClip";
import HomeOpen, { holdHyphens } from "@/app/HomeOpen";
import { clipCounter, clipWhere, PHONE_MEDIA, type ClipEvent } from "@/lib/clip-count";
import { cleanBeacon } from "@/lib/engagement";
import { homePhoneClipOn, type OpenFace } from "@/lib/home-open";

const root = join(__dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const face = (id: string): OpenFace => ({ id, name: id, hue: null, portrait: null });
const slot = (id: string, lead = false) => ({ face: face(id), lead });

describe("the switch", () => {
  it("is on unless HOME_PHONE_CLIP=0", () => {
    expect(homePhoneClipOn({})).toBe(true);
    expect(homePhoneClipOn({ HOME_PHONE_CLIP: "1" })).toBe(true);
    expect(homePhoneClipOn({ HOME_PHONE_CLIP: " 0 " })).toBe(false);
  });
});

describe("the headline beside the clip", () => {
  const drawn = (text: string) => renderToStaticMarkup(createElement("h1", null, holdHyphens(text)));

  it("keeps a hyphenated word whole, and lets one too long for the column break at a hyphen", () => {
    expect(drawn("An AI blind-date show where nobody steers.")).toBe('<h1>An AI <span class="nowrap">blind-date</span> show where nobody steers.</h1>');
    expect(drawn("Une émission de rendez-vous à l'aveugle")).toContain('<span class="nowrap">rendez-vous</span>');
    // Held whole, it ran under the clip on every phone (2026-12-29).
    expect(drawn("Eine KI-Blind-Date-Show, die niemand lenkt.")).toBe("<h1>Eine KI-Blind-Date-Show, die niemand lenkt.</h1>");
  });
});

describe("the screen", () => {
  const clip = createElement(HomeClip, { loopSrc: "/loop.mp4", posterSrc: "/poster.jpg", width: 480, height: 854, watchHref: "/episodes/e1?play=1", caption: "Juno × Pell", home: { stage: true } });
  const line = [slot("a"), slot("x", true), slot("y", true), slot("b")];
  const render = (onStage: boolean, withClip = true) => renderToStaticMarkup(createElement(HomeOpen, { arc: false, line, lede: "Describe a character in a sentence.", box: null, clip: withClip ? clip : null, onStage }));

  it("stands the clip on the stage beside the words", () => {
    const html = render(true);
    expect(html).toContain('class="home-open home-open--one home-open--on-stage"');
    expect(html).toContain('<ul class="home-open-cast" aria-hidden="true"><li class="home-open-back">');
    expect(html.match(/class="home-open-lead"/g)?.length).toBe(2);
    // The clip is the screen's, poster first: muted, looping, inline, nothing fetched before it plays, no autoplay
    // attribute (the script starts it on screen, so reduced motion and Save-Data keep the poster).
    const video = /<video[^>]*>/.exec(html)![0];
    for (const attr of ["muted", "loop", "playsInline", 'preload="none"', 'poster="/poster.jpg"']) expect(video.toLowerCase(), attr).toContain(attr.toLowerCase());
    expect(video).not.toContain("autoplay");
    // Before it plays there is no tap target over it: the caption's button is the one way to watch, as before.
    expect(html).not.toContain("home-clip-tap");
    expect(html.match(/<a\b/g)?.length).toBe(2); // the plain "Make your character" (no box here) and the clip's watch button
  });

  it("is the screen of 2026-11-21 with the switch off, or with no clip to stand there", () => {
    for (const html of [render(false), render(true, false)]) {
      expect(html).not.toContain("home-open--on-stage");
      expect(html).toContain('<ul class="home-open-cast" aria-hidden="true"><li class="home-open-back">');
    }
  });
});

describe("counting the clip's plays", () => {
  const run = (where: Parameters<typeof clipCounter>[0]) => {
    const sent: ClipEvent[] = [];
    return { sent, c: clipCounter(where, (e) => sent.push(e)) };
  };

  it("knows a phone's stage from under the box and from a wide screen", () => {
    expect(clipWhere(true, true)).toBe("home_phone");
    expect(clipWhere(true, false)).toBe("home_below");
    expect(clipWhere(false, true)).toBe("home_wide");
    expect(PHONE_MEDIA).toBe("(max-width: 860px)");
  });

  it("counts a play once, then a whole pass when it loops round, and nothing after", () => {
    const { sent, c } = run("home_phone");
    c.at(1); // before it started: nothing
    c.play(true, 12.4);
    c.play(true, 12.4); // resumed after resting off screen: not a new play
    for (const t of [0.3, 4, 8, 11.9]) c.at(t);
    c.at(0.2);
    c.at(5);
    expect(c.leave("hidden", 6)).toBe(false);
    expect(sent).toEqual([
      { name: "cut_play", props: { place: "home", where: "home_phone", auto: true, of: 12 } },
      { name: "cut_ended", props: { place: "home", where: "home_phone", of: 12 } },
    ]);
  });

  it("counts leaving before a whole pass once, with how far it got: a tap, the page hidden, or left", () => {
    const tap = run("home_phone");
    tap.c.play(false, 12);
    tap.c.at(3);
    tap.c.at(4.6);
    expect(tap.c.leave("tap", 4.6)).toBe(true);
    expect(tap.c.leave("away", 5)).toBe(false);
    tap.c.at(0.1);
    expect(tap.sent).toEqual([
      { name: "cut_play", props: { place: "home", where: "home_phone", auto: false, of: 12 } },
      { name: "cut_left", props: { place: "home", where: "home_phone", via: "tap", at: 5, of: 12, pct: 42 } },
    ]);
    // Never played (the poster stayed: less motion, or no autoplay and no tap): nothing at all.
    const still = run("home_wide");
    expect(still.c.leave("hidden", 0)).toBe(false);
    expect(still.sent).toEqual([]);
    // A length the browser never said: 0, and so no share.
    const unknown = run("home_below");
    unknown.c.play(true, Number.NaN);
    unknown.c.leave("away", 3);
    expect(unknown.sent[1]).toEqual({ name: "cut_left", props: { place: "home", where: "home_below", via: "away", at: 3, of: 0, pct: 0 } });
  });

  it("sends names and props the server keeps as they are", () => {
    const { sent, c } = run("home_phone");
    c.play(true, 12);
    c.leave("hidden", 6);
    const beacon = cleanBeacon({ v: "visitor-0001", s: "session-0001", events: sent.map((e) => ({ e: e.name, path: "/", props: e.props, t: Date.now() })) });
    expect(beacon?.events.map((e) => [e.event, e.props])).toEqual([
      ["cut_play", { place: "home", where: "home_phone", auto: true, of: 12 }],
      ["cut_left", { place: "home", where: "home_phone", via: "hidden", at: 6, of: 12, pct: 50 }],
    ]);
  });
});

describe("the clip's wiring (app/HomeClip.tsx)", () => {
  const src = read("app/HomeClip.tsx");

  it("counts into the site's own events, sends at once when the page goes, and only on home", () => {
    expect(src).toContain("clipCounter(clipWhere(window.matchMedia?.(PHONE_MEDIA).matches ?? false, stage), (e) => queueEvent(e.name, e.props))");
    expect(src).toContain('if (document.visibilityState === "hidden" && count?.leave("hidden", v.currentTime)) flush();');
    expect(src).toContain('count?.leave("away", v.currentTime);');
    expect(src).toContain("counter.current?.play(auto.current, v.duration);");
    expect(src).toContain("const count = counting ? ");
  });

  it("plays only on screen, after the page is live, and never by itself for less motion or Save-Data", () => {
    expect(src).toContain("new IntersectionObserver(");
    expect(src).toContain("if (wanted.current && v.paused) play();");
    expect(src).toContain("} else if (!v.paused) v.pause();");
    expect(src).toContain('window.matchMedia?.("(prefers-reduced-motion: reduce)").matches');
    expect(src).toContain("connection?.saveData === true");
    expect(src).toContain("wanted.current = !(calm || saving);");
  });

  it("on the stage, a tap on the playing clip opens the date as its watch button does, for a finger only", () => {
    expect(src).toContain('{stage && state === "playing" && (');
    expect(src).toContain('<IntentLink className="home-clip-tap" href={watchHref} prefetch={false} tabIndex={-1} aria-hidden="true" data-track={`${track}-watch`} data-track-where="home_phone" onClick={leaving}>');
    expect(src).toContain('const leaving = () => counter.current?.leave("tap", video.current?.currentTime ?? 0);');
  });
});

describe("the stylesheet", () => {
  const front = read("app/ux/front.css");
  const start = front.indexOf("/* ── The clip on the stage");
  const block = front.slice(start, front.indexOf("/* Dust in the stage's two spotlight beams"));

  it("stands the clip on the stage on phones only: every stage rule is inside the phone query", () => {
    expect(start).toBeGreaterThan(0);
    const media = block.indexOf("@media (max-width: 860px) {");
    expect(media).toBeGreaterThan(0);
    // Before the query: the tap target and its cue, hidden or inert anywhere else.
    expect(block.slice(0, media)).not.toContain("home-open--on-stage");
    expect(block.slice(0, media)).toMatch(/\.home-clip-tap \{\s*display: none;/);
    expect(block.slice(media).match(/@media/g)?.length).toBe(block.slice(media).match(/@media \(max-width: (?:560|860)px\)/g)?.length);
    // The words' column first, the phone as tall as all of its rows beside them.
    expect(block).toContain("grid-template-columns: minmax(0, 1fr) auto;");
    expect(block).toContain(".home-open--on-stage .home-clip .phone {\n    grid-area: 1 / 2 / span 4;");
    // The wide screen's own rules never name the stage.
    const wide = front.slice(front.indexOf("@media (min-width: 861px) {"), start);
    expect(wide).not.toContain("on-stage");
  });
});

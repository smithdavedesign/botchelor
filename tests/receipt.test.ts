// Receipts (lib/receipt.ts, app/api/og/receipt/[id], 2026-12-11): a few lines of an aired date as a phone's text
// thread, a picture to post. Which lines it picks (around the best line, never the date's last ones), who can get the
// picture (anyone, once the date is public and has aired), and what's on it.
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The real renderer, with the element it was given recorded: Satori draws words as shapes, so a test reads them here.
const og = vi.hoisted(() => ({ elements: [] as unknown[] }));
vi.mock("next/og", async (importOriginal) => {
  const real = await importOriginal<typeof import("next/og")>();
  class RecordingImageResponse extends real.ImageResponse {
    constructor(...args: ConstructorParameters<typeof real.ImageResponse>) {
      og.elements.push(args[0]);
      super(...args);
    }
  }
  return { ...real, ImageResponse: RecordingImageResponse };
});

import { GET as receiptRoute } from "@/app/api/og/receipt/[id]/route";
import EpisodeShare from "@/app/episodes/[id]/EpisodeShare";
import type { Turn } from "@/lib/conversation";
import { RECEIPT_KEEP_OFF_END, RECEIPT_LINES, RECEIPT_MAX_CHARS, receiptOf, receiptPath, receiptText } from "@/lib/receipt";
import { BASE_URL, setupEpisode, startTestDb, TEST_SESSION_SECRET } from "./helpers";

const turn = (side: "a" | "b", dialogue: string): Turn => ({ side, act: 1, dialogue, action: "", emotion: "", interest: 5 }) as Turn;
/** A ten-line date: a, b, a, b… each line its own words. */
const date = (lines: string[]): Turn[] => lines.map((d, i) => turn(i % 2 ? "b" : "a", d));
const TEN = ["Hi.", "You're late.", "I brought a fern as an apology.", "Is the fern single?", "It's seeing a cactus.", "Then why are you here?", "Honestly? The breadsticks.", "Same.", "So this is goodbye, forever.", "I'm walking out."];

describe("which lines a receipt shows", () => {
  it("puts the best line third of four, with its lead-in and the answer", () => {
    const r = receiptOf(date(TEN), { bestLine: "It's seeing a cactus." })!;
    expect(r.from).toBe(2);
    expect(r.lines.map((l) => l.text)).toEqual(TEN.slice(2, 6));
    expect(r.lines.map((l) => l.side)).toEqual(["a", "b", "a", "b"]);
  });

  it("never shows the date's last lines, even when the best line is one of them", () => {
    const last = TEN.length - RECEIPT_KEEP_OFF_END;
    for (const bestLine of [TEN[9], TEN[8], null]) {
      const r = receiptOf(date(TEN), { bestLine })!;
      expect(r.from + RECEIPT_LINES).toBeLessThanOrEqual(last);
      expect(r.lines.map((l) => l.text)).not.toContain(TEN[8]);
      expect(r.lines.map((l) => l.text)).not.toContain(TEN[9]);
    }
    // A chosen start past the cut is ignored, not honoured.
    expect(receiptOf(date(TEN), { from: 6 })!.from).not.toBe(6);
    expect(receiptOf(date(TEN), { from: 1 })!.from).toBe(1);
  });

  it("has no receipt for a date too short for one, and skips lines nobody said", () => {
    expect(receiptOf(date(TEN.slice(0, RECEIPT_LINES + RECEIPT_KEEP_OFF_END - 1)))).toBeNull();
    expect(receiptOf([])).toBeNull();
    const quiet = date(TEN);
    quiet[1] = turn("b", "  ");
    const r = receiptOf(quiet)!;
    expect(r.from).toBeGreaterThanOrEqual(2);
    expect(r.lines.every((l) => l.text.length > 0)).toBe(true);
  });

  it("cuts a long line at a word and names its picture", () => {
    const long = "word ".repeat(80);
    const cut = receiptText(long);
    expect(cut.length).toBeLessThanOrEqual(RECEIPT_MAX_CHARS + 1);
    expect(cut.endsWith("…")).toBe(true);
    expect(receiptText("  two   spaces ")).toBe("two spaces");
    expect(receiptPath("ep 1")).toBe("/api/og/receipt/ep%201");
    expect(receiptPath("ep1", 3)).toBe("/api/og/receipt/ep1?from=3");
  });
});

describe("the receipt picture", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(() => {
    vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const get = (id: string, query = "") => receiptRoute(new Request(`${BASE_URL}/api/og/receipt/${id}${query}`), { params: Promise.resolve({ id }) });
  const words = () => renderToStaticMarkup(og.elements[0] as ReactElement).replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

  it("is a 4:5 PNG of four lines for anyone, once the date is public and has aired, and never its last lines", async () => {
    const { episode } = await setupEpisode("disaster");
    await t.db.query(`update episodes set transcript = $2::jsonb, best_line = $3, visibility = 'public' where id = $1`, [episode.id, JSON.stringify(date(TEN)), TEN[4]]);

    // Before it airs there's nothing to post.
    await t.db.query(`update episodes set revealed_at = null where id = $1`, [episode.id]);
    expect((await get(episode.id)).status).toBe(404);

    await t.db.query(`update episodes set revealed_at = now() where id = $1`, [episode.id]);
    og.elements.length = 0;
    const res = await get(episode.id);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toContain("s-maxage=3600");
    const bytes = Buffer.from(await res.arrayBuffer());
    // PNG: the size sits at bytes 16..24 of the header.
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1080, 1350]);
    const drawn = words();
    for (const line of TEN.slice(2, 6)) expect(drawn).toContain(line);
    expect(drawn).not.toContain(TEN[8]);
    expect(drawn).not.toContain(TEN[9]);
    expect(drawn.toLowerCase()).not.toContain("disaster");
    expect(drawn).toContain("How does it end?");

    // A chosen start.
    og.elements.length = 0;
    expect((await get(episode.id, "?from=0")).status).toBe(200);
    expect(words()).toContain(TEN[0]);

    // Taken off the air, the picture goes with it.
    await t.db.query(`update episodes set visibility = 'private' where id = $1`, [episode.id]);
    expect((await get(episode.id)).status).toBe(404);
    expect((await get("no-such-date")).status).toBe(404);
  }, 60_000);
});

describe("the episode's share row", () => {
  it("offers the receipts only when the date has one", () => {
    const row = (receipt: string | null) => renderToStaticMarkup(EpisodeShare({ path: "/episodes/e1", base: BASE_URL, names: ["Ada", "Bo"], receipt }));
    expect(row(receiptPath("e1"))).toContain('href="/api/og/receipt/e1"');
    expect(row(receiptPath("e1"))).toContain("Get the receipts");
    expect(row(null)).not.toContain("receipt");
  });
});

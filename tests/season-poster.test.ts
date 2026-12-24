// The season's poster (app/seasons/season-poster.tsx): the December page's link preview and the launch's files. The
// stage behind, the lead holding a rose (else their portrait), the suitors, or before the 1st casting's top; three sizes.
import { mkdirSync, writeFileSync } from "node:fs";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The real renderer, recording the element it was given so a test can read the poster's words (Satori draws text as shapes).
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
import { GET as getCast } from "@/app/api/seasons/[slug]/cast/route";
import Image, { contentType as ogContentType } from "@/app/shows/botchelor/[slug]/opengraph-image";
import { GET as getPoster } from "@/app/shows/botchelor/[slug]/poster.png/route";
import { POSTER_FORMATS, seasonPoster, suitorRow } from "@/app/seasons/season-poster";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { setLeadOverride } from "@/lib/season-cast";
import { setSeasonFormat } from "@/lib/season-format-store";
import { loadSeasonPoster } from "@/lib/season-page";
import { seasonFormat } from "@/lib/season-format";
import { startTestDb } from "./helpers";


let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
});
afterEach(() => {
  vi.useRealTimers();
});

const SEASON = "2026-12-01";
const LEAD = HOUSE_CHARACTERS[0].id;
const NOV28 = new Date(Date.UTC(2026, 10, 28, 12));
const DEC5 = new Date(Date.UTC(2026, 11, 5, 12));
const DEC20 = new Date(Date.UTC(2026, 11, 20, 23, 30));
const DEC24 = new Date(Date.UTC(2026, 11, 24, 12));

async function person(id: string, name: string) {
  await t.db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, open_to_dates, pronouns)
     values ($1, $2, false, $3, 30, 'A suitor with a story.', '["bold","warm","odd"]'::jsonb, 'love', 'rudeness', 'public', true, 'she/her')`,
    [id, `owner-${id}`, name],
  );
}

/** December as The Botchelor with the house lead, and three people auditioning (Cy with the most votes). */
async function december() {
  await setSeasonFormat(t.db, SEASON, "botchelor");
  await setLeadOverride(t.db, SEASON, LEAD);
  for (const [id, name] of [
    ["p-ana", "Ana Vale"],
    ["p-bo", "Bo Reyes"],
    ["p-cy", "Cy Moss"],
  ] as const) {
    await person(id, name);
    await t.db.query(`insert into cast_auditions (season_id, character_id, owner_id, status) values ($1, $2, $3, 'open')`, [SEASON, id, `owner-${id}`]);
  }
  for (const voter of [crypto.randomUUID(), crypto.randomUUID()]) await t.db.query(`insert into audition_votes (season_id, voter_id, character_id) values ($1, $2, 'p-cy')`, [SEASON, voter]);
}

/** Where a poster goes when POSTER_OUT is set, to look at by eye. */
function keep(name: string, bytes: Buffer) {
  const dir = process.env.POSTER_OUT;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/${name}.png`, bytes);
}

describe("the season's poster", () => {
  it("in preseason shows the lead and casting's top, most votes first", async () => {
    await december();
    const d = await loadSeasonPoster(t.db, SEASON, "preseason", seasonFormat("botchelor"), NOV28);
    expect(d.lead?.id).toBe(LEAD);
    expect(d.facesAre).toBe("auditions");
    expect(d.faces.map((f) => f.id)).toEqual(["p-cy", "p-ana", "p-bo"]);
  });

  it("in season shows the stored suitors, and leaves out one who left", async () => {
    await december();
    for (const [i, id] of ["p-ana", "p-bo", "p-cy"].entries())
      await t.db.query(`insert into season_casts (season_id, character_id, slot, source, withdrawn_at) values ($1, $2, $3, 'suitor', $4)`, [SEASON, id, i + 1, id === "p-bo" ? new Date() : null]);
    const d = await loadSeasonPoster(t.db, SEASON, "season", seasonFormat("botchelor"), DEC5);
    expect(d.facesAre).toBe("suitors");
    expect(d.faces.map((f) => f.id)).toEqual(["p-ana", "p-cy"]);
    expect(d.arc?.night).toBe(5);
  });

  it("down to the final two before the final rose, sells the finale with those two; once it's given, back to the row", async () => {
    await december();
    for (const [i, id] of ["p-ana", "p-bo", "p-cy"].entries())
      await t.db.query(`insert into season_casts (season_id, character_id, slot, source, withdrawn_at) values ($1, $2, $3, 'suitor', $4)`, [SEASON, id, i + 1, id === "p-cy" ? DEC20 : null]);
    await t.db.query(`insert into ceremonies (season_id, held_on, week, lead_id, choices, held_at, eliminated_by_lead) values ($1, '2026-12-20', 3, $2, '[]'::jsonb, $3, 'p-cy')`, [SEASON, LEAD, DEC20]);
    const d = await loadSeasonPoster(t.db, SEASON, "season", seasonFormat("botchelor"), DEC24);
    expect(d.final_two?.map((f) => f.id)).toEqual(["p-ana", "p-bo"]);
    vi.useFakeTimers({ now: DEC24, toFake: ["Date"] });
    og.elements.length = 0;
    const res = await seasonPoster(t.db, SEASON, "og", DEC24);
    keep("december-final-two", Buffer.from(await res.arrayBuffer()));
    const words = renderToStaticMarkup(og.elements[0] as ReactElement);
    expect(words).toContain("THE FINAL TWO");
    expect(words).toContain("One rose left. Ana or Bo?");
    expect(words).not.toContain(">Cy<");
    // The final rose given: no final two (the poster never says who it went to).
    await t.db.query(`insert into suitor_badges (season_id, character_id, badge, week) values ($1, 'p-ana', 'final_rose', 4), ($1, 'p-bo', 'runner_up', 4)`, [SEASON]);
    expect((await loadSeasonPoster(t.db, SEASON, "season", seasonFormat("botchelor"), DEC24)).final_two).toBeNull();
  });

  it("draws a PNG in each of its three sizes", async () => {
    await december();
    vi.useFakeTimers({ now: NOV28, toFake: ["Date"] });
    for (const format of ["og", "ph", "story"] as const) {
      const res = await seasonPoster(t.db, SEASON, format, NOV28);
      expect(res.headers.get("content-type")).toBe("image/png");
      const bytes = Buffer.from(await res.arrayBuffer());
      const meta = await sharp(bytes).metadata();
      expect({ width: meta.width, height: meta.height }).toEqual(POSTER_FORMATS[format]);
      keep(`december-${format}`, bytes);
    }
  });

  it("shows every suitor, or as many as fit and a +N chip for the rest", () => {
    expect(suitorRow([1, 2, 3, 4, 5, 6], 6)).toEqual({ shown: [1, 2, 3, 4, 5, 6], more: 0 });
    expect(suitorRow([1, 2, 3, 4, 5, 6, 7], 6)).toEqual({ shown: [1, 2, 3, 4, 5], more: 2 });
    expect(suitorRow([1, 2, 3], 1)).toEqual({ shown: [1], more: 2 });
  });

  it("sends the link preview as a light JPEG that counts all seven suitors", async () => {
    await december();
    const ids = ["p-ana", "p-bo", "p-cy"];
    for (const [id, name] of [["p-dee", "Dee Park"], ["p-eli", "Eli Stone"], ["p-fay", "Fay Lin"], ["p-gus", "Gus Hale"]] as const) {
      await person(id, name);
      ids.push(id);
    }
    for (const [i, id] of ids.entries()) await t.db.query(`insert into season_casts (season_id, character_id, slot, source) values ($1, $2, $3, 'suitor')`, [SEASON, id, i + 1]);
    vi.useFakeTimers({ now: DEC5, toFake: ["Date"] });
    expect(ogContentType).toBe("image/jpeg");
    og.elements.length = 0;
    const res = await Image({ params: Promise.resolve({ slug: "december-2026" }) });
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    const bytes = Buffer.from(await res.arrayBuffer());
    const meta = await sharp(bytes).metadata();
    expect({ format: meta.format, width: meta.width, height: meta.height }).toEqual({ format: "jpeg", ...POSTER_FORMATS.og });
    expect(bytes.length).toBeLessThan(250_000);
    keep("december-og-jpeg", bytes);
    const words = renderToStaticMarkup(og.elements[0] as ReactElement);
    expect(words).toContain("Seven suitors");
    expect(words).toContain(">+2<");
    expect(words).not.toContain("Gus");
  });

  it("is served at /seasons/<slug>/poster.png, and turns away a slug that isn't a season", async () => {
    await december();
    const ok = await getPoster(new Request("https://botchelor.test/shows/botchelor/december-2026/poster.png?format=ph"), { params: Promise.resolve({ slug: "december-2026" }) });
    expect(ok.status).toBe(200);
    expect((await sharp(Buffer.from(await ok.arrayBuffer())).metadata()).width).toBe(POSTER_FORMATS.ph.width);
    const no = await getPoster(new Request("https://botchelor.test/seasons/nope/poster.png"), { params: Promise.resolve({ slug: "nope" }) });
    expect(no.status).toBe(404);
  });

  it("gives the promo video the cast as JSON, each with their bio's first sentence, and turns away a month with no lead", async () => {
    await december();
    vi.useFakeTimers({ now: NOV28, toFake: ["Date"] });
    const res = await getCast(new Request("https://botchelor.test/api/seasons/december-2026/cast"), { params: Promise.resolve({ slug: "december-2026" }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.season).toMatchObject({ month: "December", title: "The Botchelor", phase: "preseason", places: 7 });
    expect(body.lead).toMatchObject({ id: LEAD, rose: null });
    expect(body.lead.line.length).toBeGreaterThan(0);
    expect(body.faces.map((f: { id: string; line: string }) => [f.id, f.line])).toEqual([
      ["p-cy", "A suitor with a story."],
      ["p-ana", "A suitor with a story."],
      ["p-bo", "A suitor with a story."],
    ]);
    expect(body.faces_are).toBe("auditions");
    const none = await getCast(new Request("https://botchelor.test/api/seasons/january-2027/cast"), { params: Promise.resolve({ slug: "january-2027" }) });
    expect(none.status).toBe(404);
  });
});

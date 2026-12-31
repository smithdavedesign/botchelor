// The Heartsease Awards night (lib/awards-night.ts; docs/PRDs/heartsease-world.md, phase 3): once a year the live board's
// leaders are kept as the year's winners, each with a few words, held once, caught up when a pass was missed, and never
// saying how a date ended. Every time here is passed in, so nothing leans on the real clock.
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

const visitor = vi.hoisted(() => ({ locale: "en" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "bz_lang" ? { name, value: visitor.locale } : undefined), has: () => false, getAll: () => [] }),
  headers: async () => new Headers(),
}));

import { GET as cardGet } from "@/app/api/og/awards/[year]/route";
import AwardsNightPage from "@/app/awards/[year]/page";
import AwardsPage from "@/app/awards/page";
import { awardsNight, awardsNightAt, awardsYearDue, latestAwardsYear, runDueAwardsNight, templateSpeech } from "@/lib/awards-night";
import type { Model } from "@/lib/model";
import { awardsHost } from "@/lib/network-host";
import { POD_HOSTS } from "@/lib/pod";
import { RATING_CATEGORY_IDS, type RatingCategory } from "@/lib/rules";
import { checkSheetText, checkShowText } from "@/lib/safety";
import { ENDING_WORDS } from "@/lib/tabloid";
import { api, newUserCookie, startTestDb, validCharacter } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  visitor.locale = "en";
});

const NIGHT = awardsNightAt(2026);
const at = (iso: string) => new Date(iso);

let fans = 0;
async function character(name: string): Promise<string> {
  const res = await api.createCharacter({ ...validCharacter(), name }, newUserCookie());
  expect(res.status, name).toBeLessThan(300);
  const body: { id: string } = await res.json();
  return body.id;
}
/** `n` votes for a title, each from somebody new, given at `when`. */
async function votes(characterId: string, category: RatingCategory, n: number, when = "2026-12-20T12:00:00Z") {
  for (let i = 0; i < n; i += 1) await t.db.query(`insert into character_ratings (rater_id, character_id, category, created_at) values ($1, $2, $3, $4)`, [`fan-${++fans}`, characterId, category, when]);
}
const nights = async () => (await t.db.query<{ n: number }>(`select count(*)::int as n from awards_nights`)).rows[0].n;
const stored = async (year = 2026) => (await t.db.query<{ winners: { category: string; id: string; speech: string; by: string; runners_up: { id: string }[] }[] }>(`select winners from awards_nights where year = $1`, [year])).rows[0]?.winners;

describe("when the night is", () => {
  it("starts at 23:00 UTC on 31 December, from 2026 on, and the latest started year is the one due", () => {
    expect(NIGHT.toISOString()).toBe("2026-12-31T23:00:00.000Z");
    expect(awardsYearDue(at("2026-12-31T22:59:59Z"))).toBeNull();
    expect(awardsYearDue(at("2026-12-31T23:00:00Z"))).toBe(2026);
    expect(awardsYearDue(at("2027-06-10T09:00:00Z"))).toBe(2026);
    expect(awardsYearDue(at("2027-12-31T23:20:00Z"))).toBe(2027);
  });
});

describe("the template speeches", () => {
  it("every title has two, each passes the show's checks and says nothing of how a date ended", () => {
    for (const category of RATING_CATEGORY_IDS) {
      const said = new Set(["a", "b", "c", "d", "e", "f", "g", "h"].map((id) => templateSpeech(category, id)));
      expect(said.size, category).toBe(2);
      for (const line of said) {
        expect(line, category).not.toMatch(ENDING_WORDS);
        expect(line.length, category).toBeLessThanOrEqual(280);
        expect(checkShowText({ line }).ok && checkSheetText({ line }).ok, line).toBe(true);
      }
    }
  });
});

describe("holding the night", () => {
  it("keeps each title's leader once, with who was close behind, and only titles somebody voted for", async () => {
    const [ada, bo, cy] = [await character("Ada Quill"), await character("Bo Marsh"), await character("Cy Vale")];
    await votes(ada, "flirt", 3);
    await votes(bo, "flirt", 2);
    await votes(cy, "flirt", 1);
    await votes(bo, "villain", 1);

    expect(await runDueAwardsNight(t.db, at("2026-12-31T22:20:00Z"))).toBeNull();
    expect(await nights()).toBe(0);

    expect(await runDueAwardsNight(t.db, at("2026-12-31T23:20:00Z"))).toEqual({ year: 2026, titles: 2, by: "template" });
    expect(await runDueAwardsNight(t.db, at("2027-01-01T00:20:00Z"))).toBeNull();
    expect(await nights()).toBe(1);

    const night = (await awardsNight(t.db, 2026))!;
    expect(night.titles.map((w) => [w.category, w.winner.id, w.count])).toEqual([
      ["flirt", ada, 3],
      ["villain", bo, 1],
    ]);
    expect(night.titles[0].runners_up.map((r) => [r.id, r.count])).toEqual([
      [bo, 2],
      [cy, 1],
    ]);
    expect(night.titles[0].speech).toBe(templateSpeech("flirt", ada));
    expect(await latestAwardsYear(t.db)).toBe(2026);
  });

  it("a pass that catches the night up later counts only the votes given before its hour", async () => {
    const [ada, bo] = [await character("Ada Quill"), await character("Bo Marsh")];
    await votes(ada, "hottest", 2);
    await votes(bo, "hottest", 1);
    await votes(bo, "hottest", 5, "2027-01-02T10:00:00Z");

    expect(await runDueAwardsNight(t.db, at("2027-01-03T09:20:00Z"))).toMatchObject({ year: 2026, titles: 1 });
    expect((await awardsNight(t.db, 2026))!.titles[0]).toMatchObject({ winner: { id: ada }, count: 2 });
  });

  it("a year nobody voted in is kept empty, shows nothing and is never held again", async () => {
    expect(await runDueAwardsNight(t.db, at("2026-12-31T23:20:00Z"))).toEqual({ year: 2026, titles: 0, by: "template" });
    expect(await stored()).toEqual([]);
    expect(await awardsNight(t.db, 2026)).toBeNull();
    expect(await latestAwardsYear(t.db)).toBeNull();
    await votes(await character("Ada Quill"), "chaos", 1, "2027-01-01T09:00:00Z");
    expect(await runDueAwardsNight(t.db, at("2027-01-01T10:20:00Z"))).toBeNull();
  });

  it("AWARDS_NIGHT=0 holds nothing", async () => {
    await votes(await character("Ada Quill"), "chaos", 1);
    expect(await runDueAwardsNight(t.db, at("2026-12-31T23:20:00Z"), { env: { AWARDS_NIGHT: "0" } })).toBeNull();
    expect(await nights()).toBe(0);
  });

  it("a character gone private before the night takes no title, and one removed after it isn't shown", async () => {
    const [ada, bo] = [await character("Ada Quill"), await character("Bo Marsh")];
    await votes(ada, "romantic", 3);
    await votes(bo, "romantic", 1);
    await votes(bo, "texter", 2);
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [ada]);

    await runDueAwardsNight(t.db, at("2026-12-31T23:20:00Z"));
    expect((await stored())!.map((w) => [w.category, w.id])).toEqual([
      ["romantic", bo],
      ["texter", bo],
    ]);

    await t.db.query(`update characters set visibility = 'private' where id = $1`, [bo]);
    expect(await awardsNight(t.db, 2026)).toBeNull();
  });
});

describe("the speeches a model writes", () => {
  const model = (speeches: { key: string; text: string }[]): Model => ({ complete: async () => JSON.stringify({ speeches }) });

  it("replace the templates when they pass the checks; one that tells an ending or fails is left as the template", async () => {
    const [ada, bo, cy] = [await character("Ada Quill"), await character("Bo Marsh"), await character("Cy Vale")];
    await votes(ada, "flirt", 2);
    await votes(bo, "villain", 2);
    await votes(cy, "chaos", 2);
    const held = await runDueAwardsNight(t.db, at("2026-12-31T23:20:00Z"), {
      model: model([
        { key: "flirt", text: "“I'd like to thank the pier, the karaoke machine, and whoever keeps leaving me their number.”" },
        { key: "villain", text: "I got a second date out of every one of them and I'd do it again." },
        { key: "chaos", text: "Ta." },
      ]),
    });
    expect(held).toEqual({ year: 2026, titles: 3, by: "model" });
    const by = new Map((await stored())!.map((w) => [w.category, w]));
    expect(by.get("flirt")).toMatchObject({ by: "model", speech: "I'd like to thank the pier, the karaoke machine, and whoever keeps leaving me their number." });
    expect(by.get("villain")).toMatchObject({ by: "template", speech: templateSpeech("villain", bo) });
    expect(by.get("chaos")).toMatchObject({ by: "template", speech: templateSpeech("chaos", cy) });
  });

  it("a model that dies still leaves a night, on templates", async () => {
    const ada = await character("Ada Quill");
    await votes(ada, "likable", 1);
    const dead: Model = { complete: async () => Promise.reject(new Error("model down")) };
    expect(await runDueAwardsNight(t.db, at("2026-12-31T23:20:00Z"), { model: dead })).toEqual({ year: 2026, titles: 1, by: "template" });
    expect((await awardsNight(t.db, 2026))!.titles[0].speech).toBe(templateSpeech("likable", ada));
  });
});

describe("the night's page and its share card", () => {
  const page = async (year: string) => renderToStaticMarkup(await AwardsNightPage({ params: Promise.resolve({ year }) }));
  const card = (year: string) => cardGet(new Request(`http://localhost/api/og/awards/${year}`), { params: Promise.resolve({ year }) });

  it("shows each title, its winner, what they said and one action: a text to them", async () => {
    const [ada, bo] = [await character("Ada Quill"), await character("Bo Marsh")];
    await votes(ada, "messiest", 2);
    await votes(bo, "messiest", 1);
    await runDueAwardsNight(t.db, at("2026-12-31T23:20:00Z"));

    const html = await page("2026");
    expect(html).toContain("The Heartsease Awards 2026");
    expect(html).toContain("Messiest");
    expect(html).toContain("Ada Quill");
    expect(html).toContain("Close behind: Bo Marsh");
    expect(html).toContain(`href="/characters/${ada}?text=1"`);
    expect(html.match(/world-text-from-awards/g)).toHaveLength(1);
    expect(html).not.toMatch(ENDING_WORDS);

    const res = await card("2026");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("image/png");
  });

  it("opens with the night's host, one of the house cast, her line and a text to her", async () => {
    const ada = await character("Ada Quill");
    await votes(ada, "messiest", 1);
    await runDueAwardsNight(t.db, at("2026-12-31T23:20:00Z"));
    const night = (await awardsNight(t.db, 2026))!;
    expect(night.host).toMatchObject({ id: POD_HOSTS.gossip[0], house: true, line: awardsHost(2026, new Set([ada]))!.line });

    const html = await page("2026");
    expect(html).toContain("Your host for the night");
    expect(html).toContain(night.host!.name);
    expect(html).toContain(night.host!.line.replace(/'/g, "&#x27;"));
    expect(html).toContain(`href="/characters/${POD_HOSTS.gossip[0]}?text=1"`);
    expect(html.match(/world-text-from-host/g)).toHaveLength(1);
    // The host comes before the first winner.
    expect(html.indexOf("Your host for the night")).toBeLessThan(html.indexOf("Ada Quill"));
    expect(html).not.toMatch(ENDING_WORDS);
  });

  it("a host who is up for a title that night sits it out: the next in the chair hosts", async () => {
    await votes(POD_HOSTS.gossip[0], "messiest", 2);
    await runDueAwardsNight(t.db, at("2026-12-31T23:20:00Z"));
    const night = (await awardsNight(t.db, 2026))!;
    expect(night.titles[0].winner.id).toBe(POD_HOSTS.gossip[0]);
    expect(night.host?.id).toBe(POD_HOSTS.gossip[1]);
  });

  it("reads in the visitor's language, the speeches aside", async () => {
    const [ada, bo] = [await character("Ada Quill"), await character("Bo Marsh")];
    await votes(ada, "messiest", 2);
    await votes(bo, "messiest", 1);
    await runDueAwardsNight(t.db, at("2026-12-31T23:20:00Z"));
    visitor.locale = "es";
    const html = await page("2026");
    expect(html).toContain("Los Premios Heartsease 2026");
    expect(html).toContain("Muy cerca: Bo Marsh");
    expect(html).toContain("Quien presenta esta noche");
    expect(html).toContain(templateSpeech("messiest", ada).replace(/'/g, "&#x27;"));
  });

  it("the live board says tonight is the night on 31 December, then links the winners once it's held", async () => {
    vi.useFakeTimers({ now: at("2026-12-31T12:00:00Z"), toFake: ["Date"] });
    onTestFinished(() => void vi.useRealTimers());
    await votes(await character("Ada Quill"), "surprising", 1);
    const board = async () => renderToStaticMarkup(await AwardsPage());

    const before = await board();
    expect(before).toContain("Tonight is the awards night");
    expect(before).not.toContain("/awards/2026");

    await runDueAwardsNight(t.db, at("2026-12-31T23:20:00Z"));
    const after = await board();
    expect(after).toContain(`href="/awards/2026"`);
    expect(after).toContain("See who won in 2026");
    expect(after).not.toContain("Tonight is the awards night");
    expect(after).toContain("Voting never closes");
  });

  it("a year with no night, or an address that isn't a year, is not found", async () => {
    await expect(page("2026")).rejects.toThrow();
    await expect(page("soon")).rejects.toThrow();
    expect((await card("2026")).status).toBe(404);
    expect((await card("soon")).status).toBe(404);
  });
});

// The shared reunion (lib/shared-reunion.ts; docs/PRDs/heartsease-world.md, phase 3): Botchelor's cast across from a
// villa show's, a vote on what each pair is asked, then what the two of them said. The clock is pinned in January
// 2027, the month Bot Island's first season ends, so nothing here compares a fixed date with the real clock.
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, has: () => false, getAll: () => [] }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) }));

import { POST as votePost } from "@/app/api/shared-reunion/route";
import ReunionLine from "@/app/shows/ReunionLine";
import SharedReunionPage from "@/app/shows/reunion/page";
import SharedReunion from "@/app/shows/reunion/SharedReunion";
import { exportAccount } from "@/lib/account";
import { english } from "@/lib/i18n/translate";
import {
  askedOf,
  REUNION_LINES,
  REUNION_LINK_DAYS,
  REUNION_PAIRS,
  REUNION_PATH,
  REUNION_SPOILERS,
  reunionPairs,
  reunionWindow,
  runDueSharedReunion,
  sharedReunionBoard,
  sharedReunionLink,
  templateReunionAnswer,
  voteSharedReunion,
} from "@/lib/shared-reunion";
import { REUNION_QUESTIONS, sharedReunionOn } from "@/lib/shared-reunion-shared";
import { jsonRequest, newUserCookie, startTestDb, userIdOf } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

const JAN = (day: number, hour = 12, min = 0) => new Date(Date.UTC(2027, 0, day, hour, min));
const ISLAND = "bot-island-s1";
const MONTH = "2027-01-01";

beforeEach(async () => {
  vi.useFakeTimers({ now: JAN(28), toFake: ["Date"], shouldAdvanceTime: true });
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const HOME = ["Ansel", "Bea", "Cato"];
const VILLA = ["Dex", "Elin", "Fenn"];

async function person(id: string, name: string) {
  await t.db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, open_to_dates, created_via)
     values ($1, $2, false, $3, 30, 'Someone with a story and a very good coat.', '["bold","warm","odd"]'::jsonb, 'love', 'rudeness', 'public', true, 'web')`,
    [id, `owner-${id}`, name],
  );
}
const cast = (season: string, id: string, slot: number) => t.db.query(`insert into season_casts (season_id, character_id, slot, source) values ($1, $2, $3, 'dealt')`, [season, id, slot]);

/** Bot Island's season (3 to 30 January, ends the morning of the 31st) with three islanders, and Botchelor's January with three. */
async function twoCasts(format = "island") {
  await t.db.query(`insert into shows (id, title) values ('bot-island', 'Bot Island') on conflict (id) do nothing`);
  await t.db.query(`insert into show_seasons (id, show_id, number, starts_at, ends_at, format, format_source) values ($1, 'bot-island', 1, '2027-01-03T00:00:00Z', '2027-01-31T00:00:00Z', $2, 'admin')`, [ISLAND, format]);
  for (const [i, name] of HOME.entries()) {
    await person(`home-${i + 1}`, `${name} Home`);
    await cast(MONTH, `home-${i + 1}`, i + 1);
  }
  for (const [i, name] of VILLA.entries()) {
    await person(`villa-${i + 1}`, `${name} Villa`);
    await cast(ISLAND, `villa-${i + 1}`, i + 1);
  }
}

describe("the night's shape", () => {
  it("opens three days before the other show's season ends and airs when it does", () => {
    const w = reunionWindow(new Date("2027-01-31T00:00:00Z"));
    expect(w.opens.toISOString()).toBe("2027-01-28T00:00:00.000Z");
    expect(w.airs.toISOString()).toBe("2027-01-31T00:00:00.000Z");
  });

  it("pairs the two casts in billing order, seats a crossover with the villa, and stops at the shorter side", () => {
    const home = [{ id: "a", name: "A" }, { id: "x", name: "Crossover" }, { id: "b", name: "B" }, { id: "c", name: "C" }];
    const villa = [{ id: "d", name: "D" }, { id: "x", name: "Crossover" }];
    expect(reunionPairs(home, villa)).toEqual([
      { key: "1", botchelor: { id: "a", name: "A" }, island: { id: "d", name: "D" } },
      { key: "2", botchelor: { id: "b", name: "B" }, island: { id: "x", name: "Crossover" } },
    ]);
    const many = Array.from({ length: 12 }, (_, i) => ({ id: `h${i}`, name: `H${i}` }));
    expect(reunionPairs(many, many.map((m) => ({ id: `v${m.id}`, name: m.name })))).toHaveLength(REUNION_PAIRS);
    expect(reunionPairs([], villa)).toEqual([]);
  });

  it("asks what the most viewers picked, the ballot's order on a tie, its first with no votes", () => {
    expect(askedOf(new Map())).toBe(REUNION_QUESTIONS[0]);
    expect(askedOf(new Map([["advice", 2], ["swap", 1]]))).toBe("advice");
    expect(askedOf(new Map([["advice", 2], ["harder", 2]]))).toBe("harder");
    expect(askedOf(new Map([["nonsense", 9]]))).toBe(REUNION_QUESTIONS[0]);
  });

  it("has a written line for each side of every question, and none says how anything ended", () => {
    const pair = { key: "1", botchelor: { id: "a", name: "A" }, island: { id: "d", name: "D" } };
    for (const q of REUNION_QUESTIONS) {
      const a = templateReunionAnswer(q, pair);
      expect(a).toEqual(templateReunionAnswer(q, pair));
      expect(REUNION_LINES).toContain(a.botchelor);
      expect(REUNION_LINES).toContain(a.island);
      expect(a.botchelor).not.toBe(a.island);
    }
    expect(REUNION_LINES).toHaveLength(REUNION_QUESTIONS.length * 4);
    for (const line of REUNION_LINES) expect(line, line).not.toMatch(REUNION_SPOILERS);
    for (const said of ["Honestly, I won.", "She got sent home in week two.", "We went on a second date.", "He was the runner-up."]) expect(said).toMatch(REUNION_SPOILERS);
  });
});

describe("the hourly pass", () => {
  it("opens once inside the last three days, with every listed cast member across from an islander", async () => {
    await twoCasts();
    expect(await runDueSharedReunion(t.db, JAN(27, 23, 20))).toBeNull();
    expect(await runDueSharedReunion(t.db, JAN(28, 0, 20), { env: { SHARED_REUNION: "0" } })).toBeNull();
    expect(await runDueSharedReunion(t.db, JAN(28, 0, 20))).toEqual({ opened: ISLAND, pairs: 3 });
    expect(await runDueSharedReunion(t.db, JAN(28, 1, 20))).toBeNull();
    const board = (await sharedReunionBoard(t.db, "fan"))!;
    expect(board).toMatchObject({ id: ISLAND, state: "open", airs_at: "2027-01-31T00:00:00.000Z", show: { title: "Bot Island", path: "/shows/bot-island" } });
    expect(board.pairs.map((p) => [p.key, p.botchelor.id, p.island.id])).toEqual([
      ["1", "home-1", "villa-1"],
      ["2", "home-2", "villa-2"],
      ["3", "home-3", "villa-3"],
    ]);
    expect(board.pairs.every((p) => p.answer === null && p.my_pick === null)).toBe(true);
    expect(sharedReunionOn({})).toBe(true);
  });

  it("still seats someone a rose ceremony sent home, and not someone taken off the cast", async () => {
    await twoCasts();
    // Bea went home at a ceremony: off the cast in the show's books, with that night's badge. Cato's creator withdrew him.
    await t.db.query(`update season_casts set withdrawn_at = '2027-01-10T23:00:00Z' where season_id = $1 and character_id in ('home-2', 'home-3')`, [MONTH]);
    await t.db.query(`insert into suitor_badges (season_id, character_id, badge, week) values ($1, 'home-2', 'suitor', 1)`, [MONTH]);
    expect(await runDueSharedReunion(t.db, JAN(28, 0, 20))).toEqual({ opened: ISLAND, pairs: 2 });
    expect((await sharedReunionBoard(t.db, null))!.pairs.map((p) => p.botchelor.id)).toEqual(["home-1", "home-2"]);
  });

  it("opens nothing for a show without a villa, for one a person runs, or with an empty side", async () => {
    await twoCasts("classic");
    expect(await runDueSharedReunion(t.db, JAN(28, 0, 20))).toBeNull();
    await t.db.query(`update show_seasons set format = 'island' where id = $1`, [ISLAND]);
    await t.db.query(`update shows set producer_id = 'someone' where id = 'bot-island'`);
    expect(await runDueSharedReunion(t.db, JAN(28, 0, 20))).toBeNull();
    await t.db.query(`update shows set producer_id = null where id = 'bot-island'`);
    await t.db.query(`delete from season_casts where season_id = $1`, [MONTH]);
    expect(await runDueSharedReunion(t.db, JAN(28, 0, 20))).toBeNull();
    expect(await sharedReunionBoard(t.db, null)).toBeNull();
  });

  it("takes a changeable vote a pair, airs what the most viewers picked, and stays", async () => {
    await twoCasts();
    await runDueSharedReunion(t.db, JAN(28, 0, 20));
    const vote = (pick: string, user = "fan", pair = "1") => voteSharedReunion(t.db, user, { reunion: ISLAND, pair, pick }, JAN(29));
    expect(await vote("swap")).toEqual({ ok: true });
    expect(await vote("advice")).toEqual({ ok: true });
    expect(await vote("advice", "fan-2")).toEqual({ ok: true });
    expect(await vote("harder", "fan-3")).toEqual({ ok: true });
    expect(await vote("nonsense")).toMatchObject({ ok: false, status: 400 });
    expect(await vote("swap", "fan", "9")).toMatchObject({ ok: false, status: 400 });
    expect(await voteSharedReunion(t.db, "fan", { reunion: "nothing", pair: "1", pick: "swap" }, JAN(29))).toMatchObject({ ok: false, status: 404 });
    expect((await sharedReunionBoard(t.db, "fan"))!.pairs[0].my_pick).toBe("advice");
    expect((await t.db.query(`select count(*)::int as n from shared_reunion_votes`)).rows[0]).toEqual({ n: 3 });

    expect(await runDueSharedReunion(t.db, JAN(30, 23, 20))).toBeNull();
    expect(await runDueSharedReunion(t.db, JAN(31, 0, 20))).toEqual({ aired: ISLAND, by: "template" });
    expect(await runDueSharedReunion(t.db, JAN(31, 1, 20))).toBeNull();
    const aired = (await sharedReunionBoard(t.db, null))!;
    expect(aired.state).toBe("aired");
    expect(aired.pairs.map((p) => p.answer!.question)).toEqual(["advice", "swap", "swap"]);
    for (const p of aired.pairs) {
      expect(REUNION_LINES).toContain(p.answer!.botchelor);
      expect(REUNION_LINES).toContain(p.answer!.island);
    }
    expect(await vote("swap")).toMatchObject({ ok: false, status: 404 });
  });

  it("uses the model's lines for a pair when both pass the checks, and the written ones when either doesn't", async () => {
    await twoCasts();
    await runDueSharedReunion(t.db, JAN(28, 0, 20));
    const complete = vi.fn(async () =>
      JSON.stringify({
        answers: [
          { pair: "1", botchelor: "A week of sun loungers? I would alphabetise the towels by Wednesday.", island: "I'd bring one good jacket and no idea what a canapé is." },
          { pair: "2", botchelor: "I'd be fine. For the record, I won the last one.", island: "Fine by me, as long as somebody explains the roses." },
          { pair: "3", botchelor: "no", island: "Absolutely, if the villa lends me its sunglasses." },
        ],
      }),
    );
    expect(await runDueSharedReunion(t.db, JAN(31, 0, 20), { model: { complete } as never })).toEqual({ aired: ISLAND, by: "model" });
    expect(complete).toHaveBeenCalledTimes(1);
    const [one, two, three] = (await sharedReunionBoard(t.db, null))!.pairs;
    expect(one.answer).toMatchObject({ botchelor: "A week of sun loungers? I would alphabetise the towels by Wednesday.", island: "I'd bring one good jacket and no idea what a canapé is." });
    // A line that says how a show went, or one too short to be a line, sends the whole pair back to the written lines.
    for (const p of [two, three]) {
      expect(REUNION_LINES).toContain(p.answer!.botchelor);
      expect(REUNION_LINES).toContain(p.answer!.island);
    }
    // The model is told who sits and what they're asked, and nothing about how either show went.
    const prompt = JSON.stringify((complete.mock.calls as unknown as [unknown][])[0][0]);
    expect(prompt).toContain("Ansel");
    expect(prompt).toContain("Would you last a week on each other's show?");
    expect(prompt).toMatch(/never say who won/);
  });

  it("keeps the written lines when the model fails, and drops a pair when one of the two goes private", async () => {
    await twoCasts();
    await runDueSharedReunion(t.db, JAN(28, 0, 20));
    const complete = vi.fn(async () => {
      throw new Error("model down");
    });
    expect(await runDueSharedReunion(t.db, JAN(31, 0, 20), { model: { complete } as never })).toEqual({ aired: ISLAND, by: "template" });
    await t.db.query(`update characters set visibility = 'private' where id = 'villa-2'`);
    expect((await sharedReunionBoard(t.db, null))!.pairs.map((p) => p.key)).toEqual(["1", "3"]);
    await t.db.query(`update characters set visibility = 'private' where id like 'home-%'`);
    expect(await sharedReunionBoard(t.db, null)).toBeNull();
  });
});

const render = async (el: Promise<ReactElement>) => renderToStaticMarkup(await el);
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&[#\w]+;/g, " ").replace(/\s+/g, " ");

describe("the page, the vote over the API and the way in", () => {
  it("votes over the API, 404s with none open, and puts the vote in the account's export", async () => {
    const me = newUserCookie();
    const post = (body: unknown) => votePost(jsonRequest("/api/shared-reunion", body, { cookie: me }));
    expect((await post({ reunion: ISLAND, pair: "1", pick: "swap" })).status).toBe(404);
    expect((await post({ reunion: ISLAND })).status).toBe(422);
    await twoCasts();
    await runDueSharedReunion(t.db, JAN(28, 0, 20));
    expect((await post({ reunion: ISLAND, pair: "1", pick: "harder" })).status).toBe(201);
    expect((await post({ reunion: ISLAND, pair: "1", pick: "nonsense" })).status).toBe(400);
    expect((await sharedReunionBoard(t.db, userIdOf(me)))!.pairs[0].my_pick).toBe("harder");
    const mine = await exportAccount(t.db, userIdOf(me));
    expect(mine.shared_reunion_votes).toMatchObject([{ season_id: ISLAND, pair: "1", pick: "harder" }]);
  });

  it("shows the ballot while it's open and both answers once it has aired", async () => {
    await expect(render(SharedReunionPage())).rejects.toThrow("NOT_FOUND");
    await twoCasts();
    await runDueSharedReunion(t.db, JAN(28, 0, 20));
    const open = text(await render(SharedReunionPage()));
    expect(open).toContain("The Reunion");
    expect(open).toContain("Bot Island");
    const board = (await sharedReunionBoard(t.db, null))!;
    const ballot = renderToStaticMarkup(createElement(SharedReunion, { board }));
    expect(text(ballot)).toContain("Ansel Home");
    expect(text(ballot)).toContain("Dex Villa");
    expect(text(ballot)).toContain("Which is harder: a rose ceremony or a recoupling?");
    expect(ballot.match(/data-track="shared-reunion-vote"/g)).toHaveLength(9);
    expect(ballot).toContain(`href="/characters/home-1"`);

    await runDueSharedReunion(t.db, JAN(31, 0, 20));
    const aired = (await sharedReunionBoard(t.db, null))!;
    const said = renderToStaticMarkup(createElement(SharedReunion, { board: aired }));
    expect(said).not.toContain("shared-reunion-vote");
    expect(text(said)).toContain("The audience asked. They answered.");
    expect(text(said)).toContain(`Ansel: “${aired.pairs[0].answer!.botchelor}”`);
    expect(text(said)).toContain(`Dex: “${aired.pairs[0].answer!.island}”`);
    vi.stubEnv("SHARED_REUNION", "0");
    await expect(render(SharedReunionPage())).rejects.toThrow("NOT_FOUND");
  });

  it("is pointed at from the shows while the vote is open and for two weeks after it airs", async () => {
    expect(await sharedReunionLink(t.db, JAN(28, 1))).toBeNull();
    await twoCasts();
    await runDueSharedReunion(t.db, JAN(28, 0, 20));
    const open = await sharedReunionLink(t.db, JAN(28, 1));
    expect(open).toEqual({ state: "open", path: REUNION_PATH, airs_at: "2027-01-31T00:00:00.000Z", show_id: "bot-island" });
    const line = renderToStaticMarkup(createElement(ReunionLine, { link: open, t: english }));
    expect(line).toContain(`href="${REUNION_PATH}"`);
    expect(text(line)).toContain("Pick the questions");
    expect(renderToStaticMarkup(createElement(ReunionLine, { link: null, t: english }))).toBe("");

    await runDueSharedReunion(t.db, JAN(31, 0, 20));
    const aired = await sharedReunionLink(t.db, JAN(31, 1));
    expect(aired?.state).toBe("aired");
    expect(text(renderToStaticMarkup(createElement(ReunionLine, { link: aired, t: english })))).toContain("Read what they said");
    const later = new Date(JAN(31).getTime() + (REUNION_LINK_DAYS + 1) * 86_400_000);
    expect(await sharedReunionLink(t.db, later)).toBeNull();
    // Its own page stays up.
    expect(await sharedReunionBoard(t.db, null)).not.toBeNull();
    expect(await sharedReunionLink(t.db, JAN(31, 1), { SHARED_REUNION: "0" })).toBeNull();
  });
});

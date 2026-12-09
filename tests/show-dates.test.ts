import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { pairDue, runDueShowDates } from "@/lib/show-dates";
import { castShowSeason, openShowSeason, showRun } from "@/lib/show-run";
import { fileDates } from "@/lib/show-seasons";
import { showStory } from "@/lib/show-story";
import { listLobby, templateRoomsOn } from "@/lib/watch";
import { episodeJson, scriptedModel, startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
const DAY = 24 * 60 * 60 * 1000;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  // Bot Island runs only with its switch on (lib/bot-island-config.ts).
  vi.stubEnv("BOT_ISLAND", "1");
  // No day of its own until a test sets one (SHOW_DAY_USD=0 overrides the island's approved $0.25).
  vi.stubEnv("SHOW_DAY_USD", "0");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it("makes a second show one date a day, its own, off Botchelor's lobby and its money", async () => {
  const now = new Date();
  expect(await runDueShowDates(t.db, now)).toEqual([]);
  await openShowSeason(t.db, { show: "bot-island", title: "Bot Island", format: "island", starts: new Date(now.getTime() - DAY), ends: new Date(now.getTime() + 20 * DAY) }, now);
  expect(await runDueShowDates(t.db, now)).toEqual([{ show: "bot-island", room: null, reason: "too_few" }]);
  const ids = HOUSE_CHARACTERS.slice(4, 7).map((c) => c.id);
  await t.db.query(`update characters set visibility = 'public' where id = any($1)`, [ids]);
  expect(await castShowSeason(t.db, "bot-island-s1", ids.map((id) => ({ id, part: "new" as const })))).toEqual({ ok: true });
  expect(await runDueShowDates(t.db, now)).toEqual([{ show: "bot-island", room: null, reason: "budget" }]);

  vi.stubEnv("SHOW_DAY_USD", "0.35");
  scriptedModel([episodeJson(), episodeJson()]);
  const [made] = await runDueShowDates(t.db, now);
  expect(made).toMatchObject({ show: "bot-island", room: expect.any(String) });
  const e = (await t.db.query<{ id: string; made_for: string; a: string; b: string }>(`select id, made_for, character_a as a, character_b as b from episodes`)).rows;
  expect(e).toHaveLength(1);
  expect(e[0].made_for).toBe("bot-island");
  expect(ids).toEqual(expect.arrayContaining([e[0].a, e[0].b]));
  expect(await runDueShowDates(t.db, now)).toEqual([{ show: "bot-island", room: null, reason: "already_today" }]);

  // Not one of Botchelor's rooms, even with lines to play.
  await t.db.query(`update episodes set transcript = '[{"speaker":"a","line":"Hello."}]'::jsonb where id = $1`, [e[0].id]);
  expect((await listLobby(t.db, now)).map((r) => r.id)).not.toContain(made.room);
  expect(await templateRoomsOn(t.db, now.toISOString().slice(0, 10))).toBe(0);
  await t.db.query(`update episodes set revealed_at = now(), season_id = 'x' where id = $1`, [e[0].id]);
  await fileDates(t.db);
  expect((await t.db.query<{ made_for: string }>(`select made_for from episodes`)).rows[0].made_for).toBe("bot-island");

  // Its story is its own: the date that aired, never how it ended.
  const run = (await showRun(t.db, "bot-island", now))!;
  const first = HOUSE_CHARACTERS.find((c) => c.id === e[0].a)!.name.split(" ")[0];
  const told = await showStory(t.db, run, new Date(Date.now() + 5000));
  expect(told.previously).toContain(first);
  expect(told.tonight).toBe("Tonight: another pair, another date.");
  const lastNight = new Date(Date.parse(run.season.ends_at) - DAY);
  expect((await showStory(t.db, run, lastNight)).tonight).toContain("Recoupling");

  // The next pair is one that hasn't dated.
  const next = (await pairDue(t.db, (await showRun(t.db, "bot-island", now))!, now))!;
  expect([...next].sort()).not.toEqual([e[0].a, e[0].b].sort());
});

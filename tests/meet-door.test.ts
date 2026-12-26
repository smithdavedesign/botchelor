// The /meet front door (lib/meet-door.ts, app/meet/[who]/route.ts, docs/PRDs/walkable-heartsease.md "How we'll know"):
// /meet/<who> deals a new visitor one of two doors for good, counts every arrival by door with no consent needed, and
// keeps link previews, people nobody can find and a closed town out of the test. The readout is lib/front-door.ts.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as frontDoorGet } from "@/app/api/admin/front-door/route";
import { arrivalOf, evenSplitP, loadFrontDoor } from "@/lib/front-door";
import { flushLandings, MEET_ARRIVAL_PATTERN, meetArrivalPath, resetLandingCountsForTests } from "@/lib/landing-counts";
import { meetDoor, type MeetDeps } from "@/lib/meet-door";
import { TOWN_SPOTS } from "@/lib/town";
import type { TownFacts } from "@/lib/town-now";
import { meetStop } from "@/lib/town-meet-split";
import { BASE_URL, startTestDb, TEST_SESSION_SECRET } from "./helpers";

const NOW = new Date("2026-11-10T19:30:00Z");
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const PW = ["admin", "key", "for", "tests"].join("-");

let t: Awaited<ReturnType<typeof startTestDb>>;

beforeAll(async () => {
  t = await startTestDb();
});

afterAll(async () => {
  await t.close();
});

beforeEach(async () => {
  await t.reset();
  resetLandingCountsForTests(NOW.getTime());
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("FRONTIER_PASSWORD", PW);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

/** A quiet day in town: every house character at their hours. */
const facts = (): TownFacts => ({
  now: NOW.toISOString(),
  cast: Object.keys(TOWN_SPOTS).map((id) => ({ id, name: `${id.slice(6)} Test`, portrait: `/cast/${id}-v5.webp`, hue: 200 })),
  onSeason: [],
  lead: null,
  villa: null,
  dates: [],
  history: {},
  stories: [],
  paper_day: null,
  apart: [],
  race: [],
  ceremony_on: null,
  residents: [],
  overheard: null,
  weather: "clear",
  event: null,
});

const OPEN = { COMPANION_OPEN: "1" };
const deps = (over: Partial<MeetDeps> = {}): MeetDeps => ({ db: async () => t.db, facts: async () => facts(), roll: () => 0.1, env: OPEN, now: NOW, ...over });
const visit = (path: string, headers: Record<string, string> = {}) => new Request(`${BASE_URL}${path}`, { headers: { "user-agent": PHONE, ...headers } });

type Row = { source: string; path: string; n: number };

/** What the door counted, once written. */
async function counted(): Promise<Row[]> {
  await flushLandings(t.db, NOW.getTime() + 1000);

  return (await t.db.query<Row>(`select source, path, n from landing_counts order by source, path`)).rows;
}

const at = (res: Response) => new URL(res.headers.get("location")!, BASE_URL);

describe("/meet/<who>", () => {
  it("deals a new visitor the town door on the street the person is on, walking up to them, and keeps it for good", async () => {
    const stop = meetStop(facts(), "house-nell");

    expect(stop).not.toBeNull();
    const res = await meetDoor(visit("/meet/nell?s=reddit"), "nell", deps());

    expect(res.status).toBe(307);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const to = at(res);

    expect(to.pathname).toBe(`/town/${stop!.slug}`);
    expect(to.searchParams.get("find")).toBe("house-nell");
    expect(to.searchParams.get("t")).toBe(stop!.phase);
    expect(to.searchParams.get("utm_source")).toBe("reddit");
    expect(to.searchParams.get("utm_content")).toBe("meet-town");
    expect(res.headers.get("set-cookie")).toMatch(/^bz_meet=town; Path=\/meet;/);
    expect(await counted()).toEqual([{ source: "reddit", path: "/meet/town/new/nell", n: 1 }]);
  });

  it("sends a visitor back with the plain door to the person's texts, tagged meet-text, with no new cookie", async () => {
    const res = await meetDoor(visit("/meet/nell", { cookie: "bz_meet=text" }), "nell", deps({ roll: () => 0.9 }));
    const to = at(res);

    expect(to.pathname).toBe("/characters/house-nell");
    expect(to.searchParams.get("utm_content")).toBe("meet-text");
    expect(to.searchParams.get("text")).toBe("1");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await counted()).toEqual([{ source: "clip", path: "/meet/text/again/nell", n: 1 }]);
  });

  it("never deals, counts or cookies a link preview: it gets the person's page as /text/<who> lands", async () => {
    const res = await meetDoor(visit("/meet/nell", { "user-agent": "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)" }), "nell", deps());
    const to = at(res);

    expect(to.pathname).toBe("/characters/house-nell");
    expect(to.searchParams.get("utm_content")).toBe("nell");
    expect(res.headers.get("set-cookie")).toBeNull();
    const prefetch = await meetDoor(visit("/meet/nell", { "next-router-prefetch": "1" }), "nell", deps());

    expect(prefetch.headers.get("set-cookie")).toBeNull();
    expect(await counted()).toEqual([]);
  });

  it("keeps out of the test a name that is nobody, someone nobody may text, a failed read, and every visit while the town is closed", async () => {
    const nobody = await meetDoor(visit("/meet/zzq-nobody"), "zzq-nobody", deps());

    expect(at(nobody).pathname).toBe("/characters");
    expect(nobody.headers.get("set-cookie")).toBeNull();
    const shut = await meetDoor(visit("/meet/nell"), "nell", deps({ env: {} }));

    expect(at(shut).pathname).toBe("/characters/house-nell");

    const failed = await meetDoor(
      visit("/meet/nell"),
      "nell",
      deps({
        db: async () => {
          throw new Error("pool exhausted");
        },
      }),
    );

    expect(failed.status).toBe(307);
    const closed = await meetDoor(visit("/meet/nell"), "nell", deps({ env: { ...OPEN, TOWN: "0" } }));

    expect(at(closed).searchParams.get("utm_content")).toBe("nell");
    expect(closed.headers.get("set-cookie")).toBeNull();
    expect(await counted()).toEqual([
      { source: "clip", path: "/meet/off/nell", n: 1 },
      { source: "clip", path: "/meet/out", n: 2 },
      { source: "clip", path: "/meet/out/nell", n: 1 },
    ]);
  });
});

describe("the arrival pages", () => {
  it("are a fixed few, read back the way they were written", () => {
    expect(meetArrivalPath({ door: "town", state: "new" }, "teo")).toBe("/meet/town/new/teo");
    expect(meetArrivalPath({ door: "out" }, null)).toBe("/meet/out");
    expect(arrivalOf("tiktok", "/meet/text/again/teo", 3)).toEqual({ source: "tiktok", door: "text", state: "again", who: "teo", n: 3 });
    expect(arrivalOf("tiktok", "/meet/off", 1)).toEqual({ source: "tiktok", door: "off", state: null, who: null, n: 1 });
    expect(arrivalOf("tiktok", "/meet/:slug", 1)).toBeNull();
    expect(new RegExp(MEET_ARRIVAL_PATTERN).test("/meet/:slug")).toBe(false);
  });

  it("test the dealt split against half and half", () => {
    expect(evenSplitP(0, 0)).toBeNull();
    expect(evenSplitP(5, 5)).toBe(1);
    expect(evenSplitP(10, 0)).toBeCloseTo(2 / 1024, 6);
    expect(evenSplitP(600, 400)!).toBeLessThan(0.001);
  });
});

describe("the readout", () => {
  it("adds up each door's arrivals for the range", async () => {
    await t.db.query(
      `insert into landing_counts (day, source, path, n) values
         ('2026-11-09', 'tiktok', '/meet/town/new/teo', 4), ('2026-11-10', 'reddit', '/meet/town/new', 2),
         ('2026-11-10', 'tiktok', '/meet/text/new/teo', 5), ('2026-11-10', 'tiktok', '/meet/text/again/teo', 2),
         ('2026-11-10', 'tiktok', '/meet/out', 1), ('2026-11-10', 'tiktok', '/', 9), ('2026-10-01', 'tiktok', '/meet/town/new', 50)`,
    );
    const r = await loadFrontDoor(t.db, { from: "2026-11-01", to: "2026-11-10", includeOurs: true }, NOW);

    expect(r.doors.map((d) => [d.door, d.dealt, d.again, d.visitors])).toEqual([
      ["town", 6, 0, 0],
      ["text", 5, 2, 0],
    ]);
    expect(r.out).toBe(1);
    expect(r.split_p).toBe(1);
    expect(r.arrivals).toHaveLength(5);
  });

  it("is the owner's only, and takes any range it's given as a sane one", async () => {
    const ask = (q: string, key?: string) => frontDoorGet(new Request(`${BASE_URL}/api/admin/front-door${q}`, { headers: key ? { "x-frontier-key": key } : {} }));

    expect((await ask("")).status).toBe(403);
    expect((await ask("", "wrong")).status).toBe(403);
    const ok = await ask("?from=2026-11-01&to=2026-11-10", PW);

    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ from: "2026-11-01", to: "2026-11-10", doors: [{ door: "town" }, { door: "text" }] });
    const flipped = await (await ask("?from=2026-11-10&to=2026-11-01", PW)).json();

    expect([flipped.from, flipped.to]).toEqual(["2026-11-01", "2026-11-10"]);
    const junk = await ask("?from=yesterday&to=%27%3Bdrop", PW);

    expect(junk.status).toBe(200);
    const body = await junk.json();

    expect(body.from <= body.to).toBe(true);
  });
});

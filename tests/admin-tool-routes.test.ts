import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as companionsPost } from "@/app/api/admin/companions/route";
import { GET as featuresGet, POST as featuresPost } from "@/app/api/admin/feature-requests/route";
import { GET as looksGet, POST as looksPost } from "@/app/api/admin/looks/route";
import { GET as startersGet, POST as startersPost } from "@/app/api/admin/season-starters/route";
import { POST as worldWordsPost } from "@/app/api/jobs/world-words/route";
import { POST as templatePost } from "@/app/api/watch-parties/templates/route";
import { claimAdmin } from "@/lib/admins";
import { setDbForTests } from "@/lib/db";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { loadHouseIds } from "@/lib/our-traffic";
import { BASE_URL, episodeJson, jsonRequest, scriptedModel, scriptOutcome, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

// The admin and internal tools' own behaviour, past the door tests/admin-job-routes-guard.test.ts already checks: each
// refuses an outsider, does what it says for an admin, and turns bad input away (a schema miss is a 422, lib/http.ts).
let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
  setDbForTests(null);
});
beforeEach(async () => {
  await t.reset();
  setDbForTests(t.db);
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const get = (path: string, cookie?: string) => new Request(BASE_URL + path, { headers: cookie ? { cookie } : {} });
const outsider = () => signedInCookie(randomUUID());
async function admin(): Promise<string> {
  const id = randomUUID();
  await claimAdmin(t.db, id);
  return signedInCookie(id);
}

describe("/api/admin/companions", () => {
  async function agentCharacter(id: string, owner: string, opts: { visibility?: string } = {}) {
    await t.db.query(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, open_to_dates, created_via)
       values ($1, $2, false, $3, 30, 'b', '["a","b","c"]'::jsonb, 'w', 'd', $4, true, 'mcp')`,
      [id, owner, `Char ${id}`, opts.visibility ?? "public"],
    );
  }

  it("refuses an outsider and changes nothing", async () => {
    const res = await companionsPost(jsonRequest("/api/admin/companions", { action: "open_ours" }, { cookie: outsider() }));
    expect(res.status).toBe(403);
  });

  it("counts on a dry run, then opens only the show's own agent cast", async () => {
    // The show's own identities are its admins (lib/our-traffic.ts loadHouseIds): this admin's agent made "ours-1".
    const cookie = await admin();
    const [ours] = await loadHouseIds(t.db);
    await agentCharacter("ours-1", ours);
    await agentCharacter("ours-private", ours, { visibility: "private" });
    await agentCharacter("theirs", "someone-else");
    const post = (body: unknown) => companionsPost(jsonRequest("/api/admin/companions", body, { cookie }));

    expect(await (await post({ action: "open_ours", dry_run: true })).json()).toEqual({ would_open: 1 });
    expect((await t.db.query(`select id from characters where companion_open`)).rows).toEqual([]);
    expect(await (await post({ action: "open_ours" })).json()).toEqual({ opened: 1 });
    expect((await t.db.query(`select id from characters where companion_open order by id`)).rows).toEqual([{ id: "ours-1" }]);
    expect(await (await post({ action: "open_ours" })).json()).toEqual({ opened: 0 });
  });

  it("turns away an unknown action", async () => {
    const res = await companionsPost(jsonRequest("/api/admin/companions", { action: "open_all" }, { cookie: await admin() }));
    expect(res.status).toBe(422);
  });
});

describe("/api/admin/feature-requests", () => {
  // t.reset() leaves this table alone.
  beforeEach(async () => {
    await t.db.query(`delete from feature_requests`);
  });
  async function approved(id: string, backers = 2) {
    await t.db.query(
      `insert into feature_requests (id, owner_id, title, ask, status, slug, build_title, spec, backers) values ($1, 'asker', 'A bucket list', 'Let me keep one', 'approved', $2, 'Bucket list', 'spec', $3)`,
      [id, `slug_${id}`, backers],
    );
  }

  it("refuses an outsider", async () => {
    await approved("fr1");
    expect((await featuresGet(get("/api/admin/feature-requests", outsider()))).status).toBe(403);
    const res = await featuresPost(jsonRequest("/api/admin/feature-requests", { id: "fr1", issue_number: 1, issue_url: "https://example.test/1" }, { cookie: outsider() }));
    expect(res.status).toBe(403);
    expect((await t.db.query(`select status from feature_requests where id = 'fr1'`)).rows[0].status).toBe("approved");
  });

  it("lists what's ready without who asked, files one, then declines it", async () => {
    await approved("fr1");
    const cookie = await admin();
    const ready = await (await featuresGet(get("/api/admin/feature-requests", cookie))).json();
    expect(ready.ready.map((r: { id: string }) => r.id)).toEqual(["fr1"]);
    expect(JSON.stringify(ready)).not.toContain("asker");

    const post = (body: unknown) => featuresPost(jsonRequest("/api/admin/feature-requests", body, { cookie }));
    expect(await (await post({ id: "fr1", issue_number: 77, issue_url: "https://example.test/issues/77" })).json()).toEqual({ updated: true });
    expect(await (await post({ id: "fr1", issue_number: 78, issue_url: "https://example.test/issues/78" })).json()).toEqual({ updated: false });
    expect((await t.db.query(`select status, issue_number from feature_requests where id = 'fr1'`)).rows[0]).toEqual({ status: "filed", issue_number: 77 });

    expect(await (await post({ issue_number: 77, declined: true, verdict: "Needs a new table." })).json()).toEqual({ updated: true });
    expect((await t.db.query(`select status, verdict from feature_requests where id = 'fr1'`)).rows[0]).toEqual({ status: "declined", verdict: "Needs a new table." });
  });

  it("turns away a filing without a real link or number", async () => {
    const cookie = await admin();
    const post = (body: unknown) => featuresPost(jsonRequest("/api/admin/feature-requests", body, { cookie }));
    expect((await post({ id: "fr1", issue_number: 77, issue_url: "not a url" })).status).toBe(422);
    expect((await post({ id: "fr1", issue_number: -1, issue_url: "https://example.test/1" })).status).toBe(422);
    expect((await post({ issue_number: "77", declined: true })).status).toBe(422);
  });
});

describe("/api/admin/season-starters", () => {
  it("refuses an outsider and a wrong admin password", async () => {
    vi.stubEnv("FRONTIER_PASSWORD", "right-password");
    expect((await startersGet(get("/api/admin/season-starters", outsider()))).status).toBe(403);
    const wrong = new Request(`${BASE_URL}/api/admin/season-starters`, { headers: { "x-frontier-key": "wrong-password" } });
    expect((await startersGet(wrong)).status).toBe(403);
    const res = await startersPost(jsonRequest("/api/admin/season-starters", { season_id: "2027-01", episode_ids: [] }, { cookie: outsider() }));
    expect(res.status).toBe(403);
  });

  it("shows the box, and refuses pins for a season that isn't running a lead format", async () => {
    const cookie = await admin();
    const view = await startersGet(get("/api/admin/season-starters", cookie));
    expect(view.status).toBe(200);
    expect(await view.json()).toMatchObject({ pins: [], showing: [] });
    const res = await startersPost(jsonRequest("/api/admin/season-starters", { season_id: "1999-01", episode_ids: ["ep1"] }, { cookie }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("not_a_lead_season");
    expect((await t.db.query(`select 1 from season_starters`)).rows).toHaveLength(0);
  });

  it("turns away a malformed pin list", async () => {
    const cookie = await admin();
    const post = (body: unknown) => startersPost(jsonRequest("/api/admin/season-starters", body, { cookie }));
    expect((await post({ season_id: "2027-01" })).status).toBe(422);
    expect((await post({ season_id: "2027-01", episode_ids: ["a", "b", "c", "d"] })).status).toBe(422);
    expect((await post({ season_id: "x", episode_ids: [] })).status).toBe(422);
  });
});

describe("/api/admin/looks", () => {
  it("refuses an outsider before drawing anything", async () => {
    expect((await looksGet(get("/api/admin/looks", outsider()))).status).toBe(403);
    const res = await looksPost(jsonRequest("/api/admin/looks", { limit: 40 }, { cookie: outsider() }));
    expect(res.status).toBe(403);
    expect((await t.db.query(`select 1 from look_tiles`)).rows).toHaveLength(0);
  });

  it("shows an admin how far the tiles are drawn, for either set", async () => {
    const cookie = await admin();
    for (const set of ["", "?set=studio"]) {
      const res = await looksGet(get(`/api/admin/looks${set}`, cookie));
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ total: expect.any(Object), states: {}, refused: [] });
    }
  });
});

describe("/api/watch-parties/templates", () => {
  const A = HOUSE_CHARACTERS[0].id;
  const B = HOUSE_CHARACTERS[1].id;
  const post = (body: unknown, token?: string) =>
    templatePost(new Request(`${BASE_URL}/api/watch-parties/templates`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { "x-watch-admin": token } : {}) }, body: JSON.stringify(body) }));

  it("doesn't exist without its token, or with the wrong one", async () => {
    expect((await post({ character_a: A, character_b: B }, "anything")).status).toBe(404); // unset: off
    vi.stubEnv("WATCH_ADMIN_TOKEN", "the-token");
    expect((await post({ character_a: A, character_b: B })).status).toBe(404);
    expect((await post({ character_a: A, character_b: B }, "not-the-token")).status).toBe(404);
    expect((await t.db.query(`select 1 from watch_parties`)).rows).toHaveLength(0);
  });

  it("builds a house-vs-house room with the token, and checks its input", async () => {
    vi.stubEnv("WATCH_ADMIN_TOKEN", "the-token");
    vi.spyOn(console, "log").mockImplementation(() => {});
    expect((await post({ character_a: A }, "the-token")).status).toBe(422);
    const missing = await post({ character_a: A, character_b: "nobody" }, "the-token");
    expect(missing.status).toBe(404);
    expect((await missing.json()).error).toBe("character_not_found");

    scriptOutcome({ ending: "second_date" });
    scriptedModel([episodeJson()]);
    const res = await post({ character_a: A, character_b: B }, "the-token");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.room_path).toContain(body.id);
    expect((await t.db.query(`select id from watch_parties`)).rows).toEqual([{ id: body.id }]);
  });
});

describe("/api/jobs/world-words", () => {
  const post = (query = "", headers: Record<string, string> = {}) => worldWordsPost(new Request(`${BASE_URL}/api/jobs/world-words${query}`, { method: "POST", headers }));

  it("doesn't exist without the jobs' own check", async () => {
    vi.stubEnv("CRON_SECRET", "cron-secret");
    expect((await post()).status).toBe(404);
    expect((await post("", { authorization: "Bearer wrong" })).status).toBe(404);
  });

  it("with no writer model, spends nothing and says how many sheets are left", async () => {
    vi.stubEnv("CRON_SECRET", "cron-secret");
    await t.db.query(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, open_to_dates)
       values ('ada', 'alice', false, 'Ada', 30, 'A clockmaker.', '["a","b","c"]'::jsonb, 'w', 'd', 'public', true)`,
    );
    const res = await post("?max=999&cap=50", { authorization: "Bearer cron-secret" });
    expect(res.status).toBe(200);
    const body = JSON.parse((await res.text()).trim());
    expect(body).toMatchObject({ ok: true, model: false, made: 0, cost: 0 });
    expect(body.left).toBeGreaterThanOrEqual(1);
  });
});

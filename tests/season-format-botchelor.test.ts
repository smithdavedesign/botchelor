import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as adminSeasonGet, POST as adminSeasonPost } from "@/app/api/admin/season/route";
import { auditionWords } from "@/lib/audition-words";
import { HOUSE_CHARACTERS } from "@/lib/house";
import {
  CLAIM_LAPSE_MS,
  ensureSeasonCast,
  leadAndSuitors,
  refreshSeasonCast,
  resetStoredSeasonCastForTests,
  seasonCastIds,
  seasonFanCastIds,
  setLeadOverride,
  setSeasonCastForTests,
  setSuitorPicks,
  showCastIds,
  suitorInTurn,
} from "@/lib/season-cast";
import { seasonFormat } from "@/lib/season-format";
import { setSeasonFormat, setSeasonFormatForTests } from "@/lib/season-format-store";
import { BASE_URL, startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  resetStoredSeasonCastForTests();
  setSeasonCastForTests(null);
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  setSeasonCastForTests(null);
  setSeasonFormatForTests(null);
  resetStoredSeasonCastForTests();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const NOV = "2026-11-01";
const DEC = "2026-12-01";
const DEC_1 = new Date(Date.UTC(2026, 11, 1, 6));
const ROSTER = HOUSE_CHARACTERS.map((c) => c.id);

/** November's house cast, stored, with reviews so one of them is the most loved. */
async function november(loved: string) {
  for (const [slot, id] of ROSTER.slice(0, 4).entries()) {
    await t.db.query(`insert into season_casts (season_id, character_id, slot, source) values ($1, $2, $3, $4)`, [NOV, id, slot, slot < 2 ? "survivor" : "new"]);
  }
  for (let i = 0; i < 6; i++) await t.db.query(`insert into character_reviews (reviewer_id, character_id, stars, updated_at) values ($1, $2, 5, '2026-11-20T00:00:00Z')`, [`fan-${i}`, loved]);
  for (let i = 0; i < 6; i++) await t.db.query(`insert into character_reviews (reviewer_id, character_id, stars, updated_at) values ($1, $2, 4, '2026-11-20T00:00:00Z')`, [`fan-${i}`, ROSTER[1]]);
}

let n = 0;
/** A person's character, with an account, that applied for December and was approved, with `votes` votes. */
async function applicant(votes: number, opts: { via?: "web" | "mcp"; owner?: string } = {}) {
  const owner = opts.owner ?? randomUUID();
  const id = `app-${++n}`;
  await t.db.query(`insert into accounts (user_id, google_sub, email) values ($1, $2, $3) on conflict do nothing`, [owner, `g-${owner}`, `${owner}@example.test`]);
  await t.db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, open_to_dates, created_via, pronouns)
     values ($1, $2, false, $3, 30, 'b', '["a","b","c"]'::jsonb, 'w', 'd', 'public', true, $4, 'she/her')`,
    [id, owner, `Applicant ${n}`, opts.via ?? "web"],
  );
  if (opts.via !== "mcp") {
    await t.db.query(`insert into cast_auditions (season_id, character_id, owner_id, status, decided_at) values ($1, $2, $3, 'approved', now())`, [DEC, id, owner]);
    for (let i = 0; i < votes; i++) await t.db.query(`insert into audition_votes (season_id, voter_id, character_id) values ($1, $2, $3)`, [DEC, `voter-${id}-${i}`, id]);
  }
  return id;
}

/** One of our own agents' characters (made over MCP by an admin-linked agent), with `dates` public dates aired. */
async function ours(dates: number) {
  await t.db.query(`insert into admins (user_id) values ('our-agent') on conflict do nothing`);
  const id = await applicant(0, { via: "mcp", owner: "our-agent" });
  for (let i = 0; i < dates; i++) {
    await t.db.query(
      `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, seed, status, visibility, revealed_at, transcript)
       values ($1, 'our-agent', $2, $3, 's', '[]'::jsonb, '[]'::jsonb, 't', 'f', 'friends', 1, 'ready', 'public', '2026-11-10T00:00:00Z', '[]'::jsonb)`,
      [`ep-${id}-${i}`, id, ROSTER[i % ROSTER.length]],
    );
  }
  return id;
}

describe("a Botchelor season's cast (lib/season-cast.ts pickLeadCast)", () => {
  it("casts the most reviewed house survivor as the lead and the approved applicants as suitors, by votes, then our agent-made characters by dates", async () => {
    await november(ROSTER[2]);
    await setSeasonFormat(t.db, DEC, "botchelor");
    const [a3, a1, a5] = [await applicant(3), await applicant(1), await applicant(5)];
    const [o2, o7, o0] = [await ours(2), await ours(7), await ours(0)];
    const cast = await ensureSeasonCast(t.db, DEC_1, {});
    expect(cast.map((c) => [c.character_id, c.source])).toEqual([
      [ROSTER[2], "lead"],
      [a5, "suitor"],
      [a3, "suitor"],
      [a1, "suitor"],
      [o7, "suitor"],
      [o2, "suitor"],
      [o0, "suitor"],
    ]);
    // Seven suitors' places (David 2026-11-29: four Sundays, 7 → 5 → 3 → 2 → the final rose); six could fill them here.
    expect(seasonFormat("botchelor").lead!.places).toBe(8);
    // Decided once.
    expect(await ensureSeasonCast(t.db, DEC_1, {})).toEqual(cast);

    // Loaded, the house side is the lead alone, the suitors are the fan side, and the show is both.
    await refreshSeasonCast(t.db, DEC_1);
    expect(seasonCastIds(DEC_1, {})).toEqual([ROSTER[2]]);
    expect(seasonFanCastIds(DEC_1)).toEqual([a5, a3, a1, o7, o2, o0]);
    expect(showCastIds(DEC_1)).toHaveLength(7);
    expect(leadAndSuitors(DEC_1)).toEqual({ lead: ROSTER[2], suitors: [a5, a3, a1, o7, o2, o0] });
  });

  it("the admin's pick of a lead wins over the reviews", async () => {
    await november(ROSTER[2]);
    await setSeasonFormat(t.db, DEC, "botchelor");
    await setLeadOverride(t.db, DEC, ROSTER[3]);
    // ROSTER[3] is a she/her lead: her suitors are he/him (LeadRule.suitors "opposite").
    await t.db.query(`update characters set pronouns = 'he/him' where id = $1`, [await applicant(1)]);
    const cast = await ensureSeasonCast(t.db, DEC_1, {});
    expect(cast[0]).toEqual({ character_id: ROSTER[3], slot: 0, source: "lead" });
    expect(cast.filter((c) => c.source === "suitor")).toHaveLength(1);
  });

  it("a classic December is cast exactly as before: survivors, fan picks, newcomers, no lead", async () => {
    await november(ROSTER[2]);
    await applicant(1);
    const cast = await ensureSeasonCast(t.db, DEC_1, {});
    expect(cast.map((c) => c.source)).toEqual(["survivor", "survivor", "fan", "new"]);
    expect(cast[0].character_id).toBe(ROSTER[2]);
    await refreshSeasonCast(t.db, DEC_1);
    expect(leadAndSuitors(DEC_1)).toBeNull();
    expect(seasonCastIds(DEC_1, {})).toHaveLength(3);
  });
});

describe("a Botchelor season's suitors from the house (lib/season-cast.ts castKinds, leadAndSuitors)", () => {
  const day = (d: number) => new Date(Date.UTC(2026, 11, 1 + d, 6));

  it("deals every suitor in turn, house characters not open to dates included, and drops one sent home", async () => {
    await november(ROSTER[2]);
    await setSeasonFormat(t.db, DEC, "botchelor");
    const lead = HOUSE_CHARACTERS.find((c) => c.pronouns === "he/him")!.id;
    const women = HOUSE_CHARACTERS.filter((c) => c.pronouns === "she/her")
      .slice(0, 3)
      .map((c) => c.id);
    await setLeadOverride(t.db, DEC, lead);
    // The producers' picks from the house: house characters aren't open to dates.
    await t.db.query(`update characters set open_to_dates = false where id = any($1::text[])`, [women]);
    await setSuitorPicks(t.db, DEC, women);
    const fan = await applicant(1);
    const cast = await ensureSeasonCast(t.db, DEC_1, {});
    expect(cast.map((c) => [c.character_id, c.source])).toEqual([[lead, "lead"], [fan, "suitor"], ...women.map((id) => [id, "suitor"])]);

    await refreshSeasonCast(t.db, DEC_1);
    const suitors = [fan, ...women];
    expect(leadAndSuitors(DEC_1)).toEqual({ lead, suitors });
    // Each day's first house date is the lead with the next suitor: all four date him, not just the one fan.
    expect([0, 1, 2, 3].map((d) => suitorInTurn(day(d)))).toEqual(suitors.map((s) => [lead, s]));
    expect(showCastIds(DEC_1).sort()).toEqual([lead, ...suitors].sort());

    // Sent home (lib/ceremony.ts): out of the rotation and off the house side.
    await t.db.query(`update season_casts set withdrawn_at = now() where season_id = $1 and character_id = $2`, [DEC, women[1]]);
    resetStoredSeasonCastForTests();
    await refreshSeasonCast(t.db, DEC_1);
    const left = [fan, women[0], women[2]];
    expect(leadAndSuitors(DEC_1)).toEqual({ lead, suitors: left });
    const dealt = [0, 1, 2, 3, 4, 5].map((d) => suitorInTurn(day(d))?.[1]);
    expect(new Set(dealt)).toEqual(new Set(left));
    expect(seasonCastIds(DEC_1, {})).not.toContain(women[1]);
  });
});

describe("picking the season's cast when something fails (lib/season-cast.ts ensureSeasonCast)", () => {
  const count = async () => (await t.db.query<{ n: number }>(`select count(*)::int as n from season_casts where season_id = $1`, [DEC])).rows[0].n;
  /** Fails every query matching `re` while `on()` holds. */
  function failing(re: RegExp, on: () => boolean) {
    const query = t.db.query.bind(t.db);
    vi.spyOn(t.db, "query").mockImplementation(((sql: string, params?: unknown[]) =>
      on() && re.test(sql) ? Promise.reject(new Error("db blip")) : query(sql, params)) as typeof t.db.query);
  }

  it("a failed format read fails the pick instead of casting a classic month, and the next read picks the Botchelor cast", async () => {
    await november(ROSTER[2]);
    await setSeasonFormat(t.db, DEC, "botchelor");
    await applicant(1);
    let fail = true;
    failing(/from season_formats/, () => fail);
    await expect(ensureSeasonCast(t.db, DEC_1, {})).rejects.toThrow("db blip");
    expect(await count()).toBe(0);
    fail = false;
    const cast = await ensureSeasonCast(t.db, DEC_1, {});
    expect(cast[0].source).toBe("lead");
    expect(cast.filter((c) => c.source === "suitor")).toHaveLength(1);
  });

  it("a cast that fails to land after the claim is picked again on the next read", async () => {
    await november(ROSTER[2]);
    await setSeasonFormat(t.db, DEC, "botchelor");
    await applicant(1);
    let fail = true;
    failing(/insert into season_casts/, () => fail);
    await expect(ensureSeasonCast(t.db, DEC_1, {})).rejects.toThrow("db blip");
    expect(await count()).toBe(0);
    fail = false;
    const cast = await ensureSeasonCast(t.db, DEC_1, {});
    expect(cast.map((c) => c.source)).toEqual(["lead", "suitor"]);
    expect(await count()).toBe(2);
  });

  it("a claim that never stored a cast lapses after a couple of minutes; a fresh one still holds", async () => {
    await november(ROSTER[2]);
    await t.db.query(`insert into season_cast_rotations (season_id) values ($1)`, [DEC]);
    // Another instance holds a fresh claim: this read waits for its cast.
    expect(await ensureSeasonCast(t.db, DEC_1, {})).toEqual([]);
    // It went away mid-pick: once the claim is old enough, the next read picks.
    await t.db.query(`update season_cast_rotations set rotated_at = now() - $2::int * interval '1 millisecond' where season_id = $1`, [DEC, CLAIM_LAPSE_MS + 1000]);
    const cast = await ensureSeasonCast(t.db, DEC_1, {});
    expect(cast.length).toBeGreaterThan(0);
    expect(await count()).toBe(cast.length);
  });
});

describe("the words (lib/audition-words.ts)", () => {
  it("call an audition an application to be a suitor under the format, and an audition everywhere else", () => {
    expect(auditionWords(seasonFormat("botchelor").lead)).toMatchObject({ verb: "Apply to be a suitor", noun: "suitor" });
    expect(auditionWords(seasonFormat("classic").lead)).toMatchObject({ verb: "Audition" });
  });
});

describe("/api/admin/season: the lead", () => {
  const PW = ["pw", "for", "lead", "tests"].join("-");
  const headers = { "content-type": "application/json", "x-frontier-key": PW };
  const post = (body: Record<string, unknown>) => adminSeasonPost(new Request(`${BASE_URL}/api/admin/season`, { method: "POST", headers, body: JSON.stringify(body) }));

  it("lists the formats with the lead flag, picks next season's lead, and refuses a stranger as lead", async () => {
    vi.stubEnv("FRONTIER_PASSWORD", PW);
    const view = await (await adminSeasonGet(new Request(`${BASE_URL}/api/admin/season`, { headers }))).json();
    expect(view.formats.find((f: { slug: string }) => f.slug === "botchelor")).toMatchObject({ title: "The Botchelor", lead: true });
    expect(view.formats.find((f: { slug: string }) => f.slug === "classic").lead).toBe(false);
    expect(view.botchelor.leads.length).toBe(ROSTER.length);
    const set = await post({ action: "lead", season_id: view.next_season.id, character_id: ROSTER[1] });
    expect(set.status).toBe(200);
    const after = await set.json();
    expect(after.botchelor.next_season.override).toBe(ROSTER[1]);
    expect(after.note).toContain(HOUSE_CHARACTERS[1].name);
    expect((await post({ action: "lead", season_id: view.next_season.id, character_id: "not-a-house-character" })).status).toBe(400);
    expect((await post({ action: "lead", season_id: "2026-10-19", character_id: ROSTER[1] })).status).toBe(400);
    const cleared = await (await post({ action: "lead", season_id: view.next_season.id, character_id: null })).json();
    expect(cleared.botchelor.next_season.override).toBeNull();
  });
});

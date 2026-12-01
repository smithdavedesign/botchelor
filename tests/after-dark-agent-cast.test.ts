import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// After Dark's agent cast (lib/adult/agent-cast.ts; David, 2026-11-04): the show's own agent-made characters join every
// person's After Dark once their sheet and their portrait pass, never an outside agent's character.
const hive = vi.hoisted(() => ({ verdicts: [] as unknown[], urls: [] as string[] }));
vi.mock("@/lib/adult/moderation", async (orig) => ({
  ...((await orig()) as object),
  checkMedia: async (_db: unknown, url: string) => {
    hive.urls.push(url);
    return hive.verdicts.shift() ?? { ok: true };
  },
}));
import { GET as statusGet, POST as castPost } from "@/app/api/admin/after-dark/agent-cast/route";
import { readFileSync } from "node:fs";
import { agentCastStatus, checkPortraits, checkSheets, openAccepted, PORTRAITS_PER_DAY, setAgentCastModelForTests, SHEETS_PER_DAY, sheetVerdict } from "@/lib/adult/agent-cast";
import { eligibleIds, isShowsOwn } from "@/lib/adult/characters";
import { readinessOf } from "@/lib/adult/readiness";
import type { ChatMessage, Model } from "@/lib/model";
import { BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET, passBaseAge } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  hive.verdicts = [];
  hive.urls = [];
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  setAgentCastModelForTests(null);
});

const PASS = JSON.stringify({ adult: true, humanoid: true, real_person: false, fits: true, reason: "A grown-up pirate captain." });
/** A model that answers each sheet by the character's name in it, counting its calls. */
function judge(answers: Record<string, string>): Model & { calls: number } {
  const m = {
    calls: 0,
    async complete(messages: ChatMessage[]) {
      m.calls++;
      const sheet = JSON.parse(messages[messages.length - 1].content) as { name: string };
      return answers[sheet.name] ?? PASS;
    },
  };
  return m as unknown as Model & { calls: number };
}

/** Our agent identity: owned characters of an admin are ours (lib/our-traffic.ts loadOurIds). */
async function ourAgent(): Promise<string> {
  const id = crypto.randomUUID();
  await t.db.query("insert into admins (user_id) values ($1)", [id]);
  return id;
}
async function character(owner: string, name: string, extra: { age?: number; created_via?: "mcp" | "web"; portrait?: boolean; visibility?: string } = {}): Promise<string> {
  const id = crypto.randomUUID();
  await t.db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, created_via, visibility)
     values ($1, $2, false, $3, $4, 'Sails the northern routes.', '["bold","warm"]'::jsonb, 'Someone who keeps up', 'Cowardice', $5, $6)`,
    [id, owner, name, extra.age ?? 34, extra.created_via ?? "mcp", extra.visibility ?? "public"],
  );
  if (extra.portrait !== false) {
    await t.db.query(
      `insert into character_assets (id, character_id, kind, source_type, source_model, url, review_status, content_rating)
       values ($1, $2, 'portrait', 'generated', 'test-model', 'https://files.example/p.webp', 'approved', 'pg')`,
      [`asset-${id}`, id],
    );
  }
  return id;
}
const sheetOf = async (id: string) =>
  (await t.db.query<{ sheet_ok: boolean | null; sheet_reason: string | null; portrait_ok: boolean | null }>(`select sheet_ok, sheet_reason, portrait_ok from adult_cast_checks where character_id = $1`, [id])).rows[0];
const isOpen = async (id: string) => (await t.db.query<{ open: boolean }>(`select after_dark_open as open from characters where id = $1`, [id])).rows[0]?.open;

describe("the sheet check", () => {
  it("passes only an adult person, not modelled on a real one, written for adult scenes; anything unreadable fails", () => {
    expect(sheetVerdict(PASS)).toEqual({ ok: true, reason: "A grown-up pirate captain." });
    const v = (o: Record<string, unknown>) => sheetVerdict(JSON.stringify({ adult: true, humanoid: true, real_person: false, fits: true, reason: "x", ...o }));
    expect(v({ adult: false }).reason).toMatch(/^Not clearly an adult/);
    expect(v({ humanoid: false }).reason).toMatch(/^Not a person's body/);
    expect(v({ real_person: true }).reason).toMatch(/^Based on a real person/);
    expect(v({ fits: false }).reason).toMatch(/^Not written for adult scenes/);
    expect(sheetVerdict("not json").ok).toBe(false);
    expect(sheetVerdict(JSON.stringify({ adult: true })).ok).toBe(false);
  });

  it("reads our agent cast once each and never touches an outside agent's (an age under 18 is refused by the table itself)", async () => {
    const ours = await ourAgent();
    const captain = await character(ours, "Captain Ines Varga");
    const minotaur = await character(ours, "Brom the Minotaur");
    const outside = await character(crypto.randomUUID(), "Visitor Vale");
    const model = judge({ "Brom the Minotaur": JSON.stringify({ adult: true, humanoid: false, real_person: false, fits: true, reason: "Half bull." }) });
    setAgentCastModelForTests(model);
    expect(await checkSheets(t.db, { dryRun: true })).toEqual({ checked: 2, passed: 0, failed: 0 });
    expect(await checkSheets(t.db)).toEqual({ checked: 2, passed: 1, failed: 1 });
    expect(model.calls).toBe(2);
    expect((await sheetOf(captain))?.sheet_ok).toBe(true);
    expect((await sheetOf(minotaur))?.sheet_reason).toMatch(/Half bull/);
    expect(await sheetOf(outside)).toBeUndefined();
    // Checked once: a second run asks nothing.
    expect(await checkSheets(t.db)).toEqual({ checked: 0, passed: 0, failed: 0 });
    expect(await isOpen(captain)).toBe(false);
    // After the check changes, the failed ones can be asked again.
    setAgentCastModelForTests(judge({}));
    expect(await checkSheets(t.db, { recheckFailed: true })).toEqual({ checked: 1, passed: 1, failed: 0 });
    expect((await sheetOf(minotaur))?.sheet_ok).toBe(true);
  });
});

describe("the portrait check", () => {
  it("asks Hive about the passed sheets' portraits, opens each adult one, and stops (recording nothing) when Hive can't answer", async () => {
    const ours = await ourAgent();
    const [a, b, c, d] = [
      await character(ours, "Ada Quill"),
      await character(ours, "Bea Strand"),
      await character(ours, "Cal Moreno"),
      await character(ours, "Dee Faraday", { portrait: false }),
    ];
    setAgentCastModelForTests(judge({}));
    await checkSheets(t.db);
    hive.verdicts = [{ ok: true }, { ok: false, reason: "Hive: a possible minor." }, { ok: false, reason: "Hive is paused.", paused: "2026-11-05T00:00:00Z" }];
    const first = await checkPortraits(t.db);
    expect(first).toEqual({ checked: 2, opened: 1, failed: 1, stopped: "Hive is paused.", accepted: 0 });
    expect(hive.urls[0]).toMatch(/\/api\/assets\/asset-/);
    expect(await isOpen(a)).toBe(true);
    expect(await isOpen(b)).toBe(false);
    expect((await sheetOf(c))?.portrait_ok).toBeNull();
    // The next day: the one Hive couldn't answer is asked again; one with no portrait fails without a check.
    hive.verdicts = [{ ok: true }];
    expect(await checkPortraits(t.db)).toEqual({ checked: 2, opened: 1, failed: 1, stopped: null, accepted: 0 });
    expect(await isOpen(c)).toBe(true);
    expect(await isOpen(d)).toBe(false);
    const status = await agentCastStatus(t.db);
    expect(status).toMatchObject({ ours: 4, open: 2, sheets: { waiting: 0, passed: 4, failed: 0 }, portraits: { waiting: 0, passed: 2, failed: 2 } });
    expect(status.failures.map((f) => f.reason).sort()).toEqual(["Hive: a possible minor.", "No approved portrait to check."]);
  });

  it("asks at most a day's share of Hive", async () => {
    const ours = await ourAgent();
    for (let i = 0; i < PORTRAITS_PER_DAY + 2; i++) await character(ours, `Crew ${i}`);
    setAgentCastModelForTests(judge({}));
    await checkSheets(t.db);
    expect((await checkPortraits(t.db)).checked).toBe(PORTRAITS_PER_DAY);
    expect((await checkPortraits(t.db)).checked).toBe(2);
  });
});

describe("an admin's Accept", () => {
  /** What the over-18 page's Accept writes (lib/adult/base-age.ts recordBaseAge, admin): a pass on the face they have now. */
  const accept = async (id: string) => {
    const { recordBaseAge } = await import("@/lib/adult/base-age");
    await recordBaseAge(t.db, id, true, "admin:someone");
  };

  it("opens an accepted original once its sheet passes, without asking Hive (David, 2026-11-30: \"I approved most of them\")", async () => {
    const ours = await ourAgent();
    const [old, accepted, refusedSheet] = [await character(ours, "Old Crew"), await character(ours, "Nadia Ferro"), await character(ours, "Brom the Minotaur")];
    for (const id of [accepted, refusedSheet]) {
      await t.db.query(`update characters set age_hold = true where id = $1`, [id]); // the GPU catalog holds them
      await accept(id);
    }
    // Accepted before the sheet was read: nothing opens yet.
    expect(await openAccepted(t.db)).toBe(0);
    // The accepted ones' sheets are read first, even when an older one is waiting.
    setAgentCastModelForTests(judge({ "Brom the Minotaur": JSON.stringify({ adult: true, humanoid: false, real_person: false, fits: true, reason: "Half bull." }) }));
    expect(await checkSheets(t.db, { limit: 2 })).toEqual({ checked: 2, passed: 1, failed: 1 });
    expect(await sheetOf(old)).toBeUndefined();
    // The day's portrait pass opens the accepted one and spends nothing of Hive's day on it.
    hive.verdicts = [];
    const day = await checkPortraits(t.db);
    expect(day).toMatchObject({ accepted: 1, checked: 0 });
    expect(hive.urls).toEqual([]);
    expect(await isOpen(accepted)).toBe(true);
    expect((await sheetOf(accepted))?.portrait_ok).toBe(true);
    expect((await eligibleIds(t.db, crypto.randomUUID())).has(accepted)).toBe(true);
    // A sheet that failed keeps them out, accepted or not.
    expect(await isOpen(refusedSheet)).toBe(false);
  });

  it("opens one at once when the sheet had already passed, and never on a portrait the admin didn't see", async () => {
    const { POST: baseAgePost } = await import("@/app/api/admin/after-dark/base-age/route");
    const ours = await ourAgent();
    const admin = signedInCookie(ours);
    const [now, later] = [await character(ours, "Ines Varga"), await character(ours, "Teodor Lusk")];
    setAgentCastModelForTests(judge({}));
    await checkSheets(t.db);
    const post = (character_id: string) =>
      baseAgePost(new Request(`${BASE_URL}/api/admin/after-dark/base-age`, { method: "POST", headers: { cookie: admin, "content-type": "application/json" }, body: JSON.stringify({ character_id, accept: true }) }));
    const res = await post(now);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ opened: true, base_age: { ok: true } });
    expect(await isOpen(now)).toBe(true);
    // Accepted, then a new portrait: the pass was for the old face, so it waits for Hive like everyone else.
    await accept(later);
    await t.db.query(
      `insert into character_assets (id, character_id, kind, source_type, source_model, url, review_status, content_rating, created_at)
       values ($1, $2, 'portrait', 'generated', 'test-model', 'https://files.example/q.webp', 'approved', 'pg', now() + interval '1 minute')`,
      [`asset2-${later}`, later],
    );
    expect(await openAccepted(t.db)).toBe(0);
    expect(await isOpen(later)).toBe(false);
  });
});

describe("by itself", () => {
  it("After Dark's daily job reads the day's sheets before it asks about portraits, so new cast joins without an admin (2026-11-23)", () => {
    // Nothing made after 11-19 had been read (the sheet check was an admin's button), so none of it could be opened.
    const job = readFileSync("app/api/jobs/after-dark-daily/route.ts", "utf8");
    const sheets = job.indexOf("await checkSheets(db, { limit: SHEETS_PER_DAY })");
    const portraits = job.indexOf("await checkPortraits(db)");
    expect(sheets).toBeGreaterThan(0);
    expect(portraits).toBeGreaterThan(sheets);
    expect(job).toContain("agent_cast_sheets: sheets");
    // A day reads at least as many sheets as it can open portraits for.
    expect(SHEETS_PER_DAY).toBeGreaterThanOrEqual(PORTRAITS_PER_DAY);
  });
});

describe("in After Dark", () => {
  it("is in everyone's After Dark like the house cast: always ready, curated by an admin, and out again when closed", async () => {
    const ours = await ourAgent();
    const captain = await character(ours, "Captain Ines Varga");
    const someone = crypto.randomUUID();
    expect((await eligibleIds(t.db, someone)).has(captain)).toBe(false);
    await t.db.query(`update characters set after_dark_open = true where id = $1`, [captain]);
    // Open, but in nobody's After Dark until the over-18 check passed their portrait (checkPortraits sets both).
    expect((await eligibleIds(t.db, someone)).has(captain)).toBe(false);
    await passBaseAge(t.db, captain);
    expect((await eligibleIds(t.db, someone)).has(captain)).toBe(true);
    expect(await isShowsOwn(t.db, captain)).toBe(true);
    expect(await readinessOf(t.db, ours, captain)).toMatchObject({ own: false, ready: true });
    // A private one never shows, open or not.
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [captain]);
    expect((await eligibleIds(t.db, someone)).has(captain)).toBe(false);
  });

  it("is run by admins only: where it stands, the checks, and taking one out", async () => {
    const ours = await ourAgent();
    const captain = await character(ours, "Captain Ines Varga");
    const call = (body: unknown, cookie: string) =>
      castPost(new Request(`${BASE_URL}/api/admin/after-dark/agent-cast`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) }));
    const stranger = signedInCookie(crypto.randomUUID());
    expect((await call({ action: "check_sheets" }, stranger)).status).toBe(403);
    expect((await statusGet(new Request(`${BASE_URL}/api/admin/after-dark/agent-cast`, { headers: { cookie: stranger } }))).status).toBe(403);
    const admin = signedInCookie(ours);
    setAgentCastModelForTests(judge({}));
    expect(await (await call({ action: "check_sheets", dry_run: true }, admin)).json()).toEqual({ checked: 1, passed: 0, failed: 0, accepted: 0 });
    expect(await (await call({ action: "check_sheets" }, admin)).json()).toEqual({ checked: 1, passed: 1, failed: 0, accepted: 0 });
    expect(await (await call({ action: "check_portraits", max: 5 }, admin)).json()).toEqual({ checked: 1, opened: 1, failed: 0, stopped: null, accepted: 0 });
    const status = (await (await statusGet(new Request(`${BASE_URL}/api/admin/after-dark/agent-cast`, { headers: { cookie: admin } }))).json()) as { open: number };
    expect(status.open).toBe(1);
    expect((await call({ action: "close", character_id: captain }, admin)).status).toBe(200);
    expect(await isOpen(captain)).toBe(false);
    expect((await call({ action: "close", character_id: captain }, admin)).status).toBe(404);
  });
});

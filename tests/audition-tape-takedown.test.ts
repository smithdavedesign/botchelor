import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as removePost } from "@/app/api/admin/audition-tapes/route";
import { GET as tapeFileGet } from "@/app/api/audition-tape/[id]/[file]/route";
import { claimAdmin } from "@/lib/admins";
import { freeTapeUsed, removeTape, tapeState } from "@/lib/audition-tape-read";
import { decideContentReport, listContentReports, saveContentReport } from "@/lib/content-reports";
import { setDbForTests } from "@/lib/db";
import { BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

// Who may watch an audition tape (app/api/audition-tape/[id]/[file]), and taking one down (lib/audition-tape-read.ts
// removeTape): by an admin's POST or by deciding a report that names it.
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
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const MP4 = Buffer.from("not really an mp4, just bytes to serve");

/** A character of someone's, public or private, with a ready tape whose bytes Postgres keeps. */
async function taped(visibility: "public" | "private" = "public", opts: { key?: string } = {}) {
  const owner = randomUUID();
  const id = `tk-${randomUUID().slice(0, 8)}`;
  await t.db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, open_to_dates, created_via)
     values ($1, $2, false, 'Ona Vale', 30, 'A lighthouse keeper who collects storms.', '["bold","warm","odd"]'::jsonb, 'love', 'rudeness', $3, true, 'web')`,
    [id, owner, visibility],
  );
  const tapeId = randomUUID();
  await t.db.query(
    `insert into audition_tapes (id, character_id, owner_id, status, seconds, line, model, prompt, mime, data, object_key, free, ready_at)
     values ($1, $2, $3, 'ready', 10, 'Hi.', 'm', 'p', 'video/mp4', $4, $5, true, now())`,
    [tapeId, id, owner, MP4, opts.key ?? null],
  );
  return { owner, id, tapeId };
}

const file = (id: string, cookie?: string) =>
  tapeFileGet(new Request(`${BASE_URL}/api/audition-tape/${id}/tape.mp4`, { headers: cookie ? { cookie } : {} }), { params: Promise.resolve({ id, file: "tape.mp4" }) });

describe("who can watch a tape", () => {
  it("a public character's: anyone, cached an hour at most", async () => {
    const c = await taped("public");
    const res = await file(c.tapeId);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=3600");
    expect(Buffer.from(await res.arrayBuffer()).length).toBeGreaterThan(0);
  });

  it("a private character's: 404 to strangers and guests, served uncached to its owner and an admin", async () => {
    const c = await taped("private");
    expect((await file(c.tapeId)).status).toBe(404);
    expect((await file(c.tapeId, signedInCookie(randomUUID()))).status).toBe(404);
    const mine = await file(c.tapeId, signedInCookie(c.owner));
    expect(mine.status).toBe(200);
    expect(mine.headers.get("cache-control")).toBe("private, no-store");
    const admin = randomUUID();
    await claimAdmin(t.db, admin);
    expect((await file(c.tapeId, signedInCookie(admin))).status).toBe(200);
  });

  it("a character made private after its tape: the link stops working for everyone else", async () => {
    const c = await taped("public");
    expect((await file(c.tapeId)).status).toBe(200);
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [c.id]);
    expect((await file(c.tapeId)).status).toBe(404);
  });
});

describe("taking a tape down", () => {
  it("an admin's POST removes it: it stops playing, its bytes go, its stored file is queued to go now, and the owner sees why", async () => {
    const c = await taped("public", { key: `tapes/${randomUUID()}.mp4` });
    const post = (body: unknown, cookie: string) =>
      removePost(new Request(`${BASE_URL}/api/admin/audition-tapes`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) }));
    expect((await post({ id: c.tapeId, action: "remove" }, signedInCookie(c.owner))).status).toBe(401);
    const admin = randomUUID();
    await claimAdmin(t.db, admin);
    const res = await post({ id: c.tapeId, action: "remove" }, signedInCookie(admin));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: c.tapeId, status: "removed" });
    expect((await post({ id: c.tapeId, action: "remove" }, signedInCookie(admin))).status).toBe(404);

    expect((await file(c.tapeId)).status).toBe(404);
    expect((await file(c.tapeId, signedInCookie(c.owner))).status).toBe(404);
    const row = (await t.db.query<{ status: string; data: Buffer | null; object_key: string | null }>(`select status, data, object_key from audition_tapes where id = $1`, [c.tapeId])).rows[0];
    expect(row).toEqual({ status: "removed", data: null, object_key: null });
    const gone = (await t.db.query<{ due_at: Date }>(`select due_at from media_deletions where key like 'tapes/%'`)).rows;
    expect(gone).toHaveLength(1);
    expect(new Date(gone[0].due_at).getTime()).toBeLessThanOrEqual(Date.now() + 1000);
    // A free tape taken down still used the free one.
    expect(await freeTapeUsed(t.db, c.owner)).toBe(true);
    const state = await tapeState(t.db, c.owner, c.id);
    expect(state?.tapes[0]).toMatchObject({ id: c.tapeId, status: "removed", url: null, problem: "The show took this tape down." });
  });

  it("a report that names a tape's link is tied to it, and deciding it 'hidden' takes the tape down", async () => {
    const c = await taped("public");
    const saved = await saveContentReport(
      t.db,
      { category: "other", target: `https://botchelor.com/api/audition-tape/${c.tapeId}/tape.mp4`, details: "Hateful words in this tape.", email: null },
      { userId: randomUUID(), account: false, userAgent: "vitest" },
    );
    const listed = (await listContentReports(t.db)).find((r) => r.id === saved.id);
    expect(listed?.tape_id).toBe(c.tapeId);
    expect(listed?.episode_id).toBeNull();
    expect(await decideContentReport(t.db, saved.id, "hidden", "admin", null)).toEqual({ ok: true, status: "hidden" });
    expect((await file(c.tapeId)).status).toBe(404);
    expect((await t.db.query<{ status: string }>(`select status from audition_tapes where id = $1`, [c.tapeId])).rows[0].status).toBe("removed");
  });

  it("a report naming no date and no tape still can't be 'hidden'", async () => {
    const saved = await saveContentReport(t.db, { category: "other", target: "https://example.com/elsewhere", details: "x", email: null }, { userId: null, account: false, userAgent: "vitest" });
    expect(await decideContentReport(t.db, saved.id, "hidden", "admin", null)).toEqual({ ok: false, error: "no_episode" });
    expect(await removeTape(t.db, "no-such-tape")).toBe(false);
  });
});

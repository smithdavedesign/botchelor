// The Venice key's monthly spend (lib/venice-meter.ts): 2026-11-29 the key hit its $50 monthly limit with nothing said
// beforehand, and every Venice call answered 402 until the 1st. Each hourly pass reads the balance (the free status
// call), adds up its drops (a rise is a top-up), and #team-agents hears once a month at 80% of the cap.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { saveAdultSettings } from "@/lib/adult/settings";
import { ALERT_SHARE, DEFAULT_VENICE_CAP_USD, meterVenice, setVeniceCap, VENICE_STATUS, veniceMonth } from "@/lib/venice-meter";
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
  vi.stubEnv("SESSION_SECRET", "a-test-session-secret-that-is-long-enough-0123456789");
});

const HOOK = "https://hooks.example.test/alerts";
/** The process's env (the key is unsealed with its SESSION_SECRET) with the alert webhook set, or without one. */
const env = (hook: string | null = HOOK): Record<string, string | undefined> => ({ ...process.env, REPORT_ALERT_WEBHOOK: hook ?? undefined });

/** Venice's status call answering with this balance (or refusing the key), and the alert webhook taking posts. */
function venice(state: { usd: number; refused?: boolean }) {
  const posts: string[] = [];
  const fake = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === VENICE_STATUS) {
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer placeholder-venice");
      return Response.json({ data: { accessPermitted: !state.refused, balances: { USD: state.refused ? 0 : state.usd, DIEM: 0 } } });
    }
    if (url === HOOK) {
      posts.push(String(JSON.parse(String(init?.body)).content));
      return new Response("ok");
    }
    throw new Error(`unexpected fetch ${url}`);
  }) as typeof fetch;
  return { fake, posts };
}

const at = (iso: string) => new Date(iso);

describe("meterVenice", () => {
  it("does nothing without a house Venice key", async () => {
    const { fake } = venice({ usd: 80 });
    expect(await meterVenice(t.db, env(), fake, at("2026-12-01T01:20:00Z"))).toBeNull();
  });

  it("adds up the balance's drops, skips top-ups and a refused key's zeros, and tells #team-agents once at 80% of the cap", async () => {
    await saveAdultSettings(t.db, { venice_key: "placeholder-venice" });
    const state = { usd: 80, refused: false };
    const { fake, posts } = venice(state);
    const read = async (iso: string, usd: number, refused = false) => {
      state.usd = usd;
      state.refused = refused;
      return meterVenice(t.db, env(), fake, at(iso));
    };
    // The month's first reading is where it counts from.
    expect(await read("2026-12-01T01:20:00Z", 80)).toMatchObject({ month: "2026-12", spent_usd: 0, cap_usd: DEFAULT_VENICE_CAP_USD, alerted: false });
    expect(await read("2026-12-01T02:20:00Z", 68)).toMatchObject({ spent_usd: 12 });
    // Auto-pay topped it up: a rise adds nothing, and the next drop counts from the new balance.
    expect(await read("2026-12-01T03:20:00Z", 93)).toMatchObject({ spent_usd: 12 });
    // A refused key reads 0 everywhere: not a reading of the balance.
    expect(await read("2026-12-01T04:20:00Z", 0, true)).toMatchObject({ spent_usd: 12, refused: true, alerted: true });
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatch(/Venice is refusing the house key/);
    expect(await read("2026-12-01T05:20:00Z", 70)).toMatchObject({ spent_usd: 35, alerted: false });
    // Once a month: past 80% it isn't sent again.
    expect(await read("2026-12-02T05:20:00Z", 20)).toMatchObject({ spent_usd: 85, alerted: false });
    expect(posts).toHaveLength(1);
    expect(await veniceMonth(t.db, "2026-12")).toMatchObject({ month: "2026-12", spent_usd: 85, cap_usd: 50, alerted_at: "2026-12-01T04:20:00.000Z" });
  });

  it("sends the heads-up at 80% of the cap set on /admin/spend, and a new month starts again", async () => {
    await saveAdultSettings(t.db, { venice_key: "placeholder-venice" });
    await setVeniceCap(t.db, 100);
    const state = { usd: 200 };
    const { fake, posts } = venice(state);
    const read = async (iso: string, usd: number) => {
      state.usd = usd;
      return meterVenice(t.db, env(), fake, at(iso));
    };
    await read("2026-12-01T01:20:00Z", 200);
    expect(await read("2026-12-10T01:20:00Z", 200 - 100 * ALERT_SHARE + 1)).toMatchObject({ spent_usd: 79, alerted: false });
    expect(posts).toEqual([]);
    expect(await read("2026-12-11T01:20:00Z", 120)).toMatchObject({ spent_usd: 80, cap_usd: 100, alerted: true });
    expect(posts).toHaveLength(1);
    expect(posts[0]).toContain("about $80.00 of the house key's $100.00 monthly limit is spent (80%, 2026-12)");
    expect(posts[0]).toContain("/admin/spend");
    // January: counted from its own first reading, and it may warn again.
    expect(await read("2027-01-01T00:20:00Z", 300)).toMatchObject({ month: "2027-01", spent_usd: 0 });
    expect(await read("2027-01-20T00:20:00Z", 210)).toMatchObject({ spent_usd: 90, alerted: true });
    expect(posts).toHaveLength(2);
  });

  it("with no webhook to post to, it says so where the health check counts it", async () => {
    await saveAdultSettings(t.db, { venice_key: "placeholder-venice" });
    const state = { usd: 100 };
    const { fake } = venice(state);
    await meterVenice(t.db, env(null), fake, at("2026-12-01T01:20:00Z"));
    state.usd = 50;
    expect(await meterVenice(t.db, env(null), fake, at("2026-12-01T02:20:00Z"))).toMatchObject({ alerted: true });
    const rows = (await t.db.query<{ kind: string; message: string }>(`select kind, message from server_errors`)).rows;
    expect(rows).toEqual([expect.objectContaining({ kind: "venice_alert" })]);
  });
});

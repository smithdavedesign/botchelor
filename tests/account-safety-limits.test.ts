// Limits on the account's safety tools: under-18 flags and urgent reports per address and per hour, Confirm of a flag
// while a plan still renews, the export's limits, delete_me in two calls and leaving nothing behind, and the 13-month
// expiry leaving the show's own agents alone, reporting before it deletes.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as flagsGet, POST as flagsPost } from "@/app/api/admin/minor-flags/route";
import { GET as exportMe } from "@/app/api/me/export/route";
import { EXPORT_ADDRESS_LIMITS, EXPORT_LIMITS, exportWithinLimits } from "@/lib/account";
import { setCompanionModelForTests } from "@/lib/companion";
import { saveContentReport, URGENT_REPORT_EMAILS, URGENT_REPORTS_PER_ADDRESS } from "@/lib/content-reports";
import { setEmailSenderForTests, type EmailMessage } from "@/lib/email";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { DELETE_CONFIRM_SECONDS, deleteConfirmed, deleteConfirmToken } from "@/lib/mcp/delete-confirm";
import { declaredMinor, flagMinor, listMinorFlags, MINOR_FLAGS_PER_ADDRESS, type MinorFlag } from "@/lib/minor-flags";
import { expireInactiveIdentities, inactiveIdentities, INACTIVE_IDENTITY_DAYS } from "@/lib/retention";
import { BASE_URL, newUserCookie, signedInCookie, startTestDb, TEST_SESSION_SECRET, userIdOf, validCharacter } from "./helpers";

// The memory follow-up runs in after() on a server; here nothing runs behind a test's back.
vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: () => {} }));

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const CAST = HOUSE_CHARACTERS[0];

const rpc = async (method: string, params: Any = {}, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Any = {}, ctx: McpContext = {}): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx)).result;
const n = async (sql: string, params: unknown[] = []) => Number((await t.db.query<{ n: number }>(sql, params)).rows[0].n);

let t: Awaited<ReturnType<typeof startTestDb>>;
let emails: EmailMessage[] = [];
let posted: string[] = [];
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  await t.db.query(`delete from email_sends`);
  await t.db.query(`delete from server_errors`);
  vi.spyOn(console, "log").mockImplementation(() => {});
  emails = [];
  posted = [];
  setEmailSenderForTests(async (msg) => {
    emails.push(msg);
  });
  vi.stubEnv("RESEND_API_KEY", ["placeholder", "resend", "key"].join("-"));
  vi.stubEnv("CONTACT_EMAIL", "help@example.test");
  vi.stubEnv("REPORT_ALERT_WEBHOOK", "https://hooks.example.test/x");
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => (posted.push(String(init.body)), new Response("ok")));
  setCompanionModelForTests({
    async complete(messages) {
      const system = messages[0]?.content ?? "";
      if (system.startsWith("You check one message")) return `{"risk": false}`;
      if (system.startsWith("You are ")) return JSON.stringify({ messages: ["Hey you.", "How was the day?"] });
      return "Hey.";
    },
  });
});
afterEach(() => {
  setCompanionModelForTests(null);
  setEmailSenderForTests(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** Requests to the flags' route from an admin: a list, or a decision when there's a body. */
async function asAdmin(): Promise<(body?: { user_id: string; decision: "confirm" | "clear"; plans_cancelled?: boolean }) => Request> {
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  const boss = randomUUID();
  await t.db.query("insert into admins (user_id) values ($1)", [boss]);

  return (body) =>
    new Request(`${BASE_URL}/api/admin/minor-flags`, {
      method: body ? "POST" : "GET",
      headers: { cookie: signedInCookie(boss), origin: BASE_URL, ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
}

describe("under-18 flags from one address, and their alerts", () => {
  it("queues only the first few a day from one address over MCP; the rest close the same, wait folded, and tell nobody", async () => {
    vi.stubEnv("COMPANION_OPEN", "1");
    const ctx: McpContext = { visitor: "addr-flood" };
    const ids: string[] = [];
    for (let i = 0; i < MINOR_FLAGS_PER_ADDRESS.perDay + 2; i++) {
      const agent = randomUUID();
      ids.push(agent);
      const r = await call("companion", { action: "send", character_id: CAST.id, text: "honestly I'm 15 lol", adult: true, agent_id: agent }, ctx);
      expect(r.isError, `agent ${i}`).toBe(true);
      expect(JSON.stringify(r.content)).toContain("You told us you're under 18");
      // Closed either way: the thread is paused and nothing more is taken.
      expect(await n(`select count(*)::int as n from companion_threads where user_id = $1 and paused_at is not null`, [agent])).toBe(1);
    }
    const listed = await listMinorFlags(t.db);
    expect(listed.total).toBe(MINOR_FLAGS_PER_ADDRESS.perDay);
    expect(listed.flags.map((f) => f.user_id).sort()).toEqual(ids.slice(0, MINOR_FLAGS_PER_ADDRESS.perDay).sort());
    expect(posted).toHaveLength(MINOR_FLAGS_PER_ADDRESS.perDay);
    // The page lists the others under those, and Clear opens everything to one of them again.
    const rest = ids.slice(MINOR_FLAGS_PER_ADDRESS.perDay);
    const req = await asAdmin();
    const shown = await (await flagsGet(req())).json();
    expect([shown.total, shown.folded.total]).toEqual([MINOR_FLAGS_PER_ADDRESS.perDay, 2]);
    expect(shown.folded.flags.map((f: MinorFlag) => f.user_id).sort()).toEqual([...rest].sort());
    expect(await declaredMinor(t.db, rest[0]!)).toBe(true);
    expect((await flagsPost(req({ user_id: rest[0], decision: "clear" }))).status).toBe(200);
    expect([await declaredMinor(t.db, rest[0]!), (await listMinorFlags(t.db, false)).total]).toEqual([false, 1]);
    // Another address is a different person.
    const other = randomUUID();
    await call("companion", { action: "send", character_id: CAST.id, text: "im 14", adult: true, agent_id: other }, { visitor: "addr-other" });
    expect((await listMinorFlags(t.db)).flags[0].user_id).toBe(other);
  });

  it("emails the first flag in an hour; the rest that hour reach the webhook only, with how many wait", async () => {
    const at = new Date();
    expect(await flagMinor(t.db, randomUUID(), "companion", at, null)).toBe(true);
    expect(emails).toHaveLength(1);
    expect(posted).toHaveLength(1);
    expect(await flagMinor(t.db, randomUUID(), "mcp_companion", new Date(at.getTime() + 60_000), null)).toBe(true);
    expect(await flagMinor(t.db, randomUUID(), "mcp_companion", new Date(at.getTime() + 120_000), null)).toBe(true);
    expect(emails).toHaveLength(1);
    expect(posted).toHaveLength(3);
    expect(posted[2]).toContain("3 flags are waiting");
    // Held from email on purpose is not a failure to alert.
    expect(await n(`select count(*)::int as n from server_errors`)).toBe(0);
  });

  it("lists the newest first, so a pile of old flags can't hide a new one", async () => {
    const old = new Date(Date.now() - 3 * 86_400_000);
    for (let i = 0; i < 3; i++) await flagMinor(t.db, `old-${i}`, "mcp_companion", new Date(old.getTime() + i * 1000), null);
    await flagMinor(t.db, "new-one", "companion", new Date(), null);
    const { flags, total } = await listMinorFlags(t.db);
    expect(total).toBe(4);
    expect(flags[0].user_id).toBe("new-one");
  });
});

describe("urgent reports from one address, and their alerts", () => {
  const urgent = { category: "minor" as const, target: "/episodes/x", details: "looks under 18", email: null };

  it("alerts for the first few a day from one address, keeps every one on the list", async () => {
    for (let i = 0; i < URGENT_REPORTS_PER_ADDRESS.perDay + 2; i++) {
      await saveContentReport(t.db, urgent, { userId: randomUUID(), account: false, userAgent: "agent/1", address: "addr-u" });
    }
    expect(await n(`select count(*)::int as n from content_reports where category = 'minor'`)).toBe(URGENT_REPORTS_PER_ADDRESS.perDay + 2);
    expect(posted).toHaveLength(URGENT_REPORTS_PER_ADDRESS.perDay);
  });

  it("past the hour's emails, an urgent report still reaches the webhook", async () => {
    for (let i = 0; i < URGENT_REPORT_EMAILS.perHour + 1; i++) {
      await saveContentReport(t.db, urgent, { userId: randomUUID(), account: false, userAgent: "agent/1", address: `addr-${i}` });
    }
    expect(emails).toHaveLength(URGENT_REPORT_EMAILS.perHour);
    expect(posted).toHaveLength(URGENT_REPORT_EMAILS.perHour + 1);
    expect(await n(`select count(*)::int as n from server_errors`)).toBe(0);
  });
});

describe("Confirm of an under-18 flag while a plan still renews", () => {
  async function setup() {
    const req = await asAdmin();
    const minor = randomUUID();
    await t.db.query(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker) values ($1, $2, false, 'Ona Vale', 30, 'b', '["kind"]'::jsonb, 'w', 'd')`,
      [`asl-${minor}`, minor],
    );
    await flagMinor(t.db, minor, "companion", new Date(), null);
    return { minor, req };
  }
  const left = (minor: string) => n(`select count(*)::int as n from characters where owner_id = $1`, [minor]);

  it("answers 409 naming the Companion Plan and its Stripe id, and deletes once the admin says it's cancelled", async () => {
    const { minor, req } = await setup();
    await t.db.query(
      `insert into plan_entitlements (user_id, plan, status, period_end, stripe_subscription_id) values ($1, 'companion', 'active', now() + interval '20 days', 'sub_test_1')`,
      [minor],
    );
    const listed = await (await flagsGet(req())).json();
    expect(listed.flags[0].renewing).toEqual([{ what: "Companion Plan", provider: "stripe", subscription_id: "sub_test_1" }]);
    const refused = await flagsPost(req({ user_id: minor, decision: "confirm" }));
    expect(refused.status).toBe(409);
    const body = await refused.json();
    expect(body.error).toBe("plan_renews");
    expect(body.message).toContain("sub_test_1");
    expect(await left(minor)).toBe(1);
    const done = await flagsPost(req({ user_id: minor, decision: "confirm", plans_cancelled: true }));
    expect(done.status).toBe(200);
    expect(await left(minor)).toBe(0);
    expect(await n(`select count(*)::int as n from minor_flags`)).toBe(0);
  });

  it("counts a paid After Dark subscription, not a beta pass", async () => {
    const { minor, req } = await setup();
    await t.db.query(`insert into adult_entitlements (user_id, subscription_status, period_end, provider) values ($1, 'active', now() + interval '10 days', 'ccbill')`, [minor]);
    expect((await flagsPost(req({ user_id: minor, decision: "confirm" }))).status).toBe(409);
    await t.db.query(`update adult_entitlements set provider = 'beta' where user_id = $1`, [minor]);
    expect((await flagsPost(req({ user_id: minor, decision: "confirm" }))).status).toBe(200);
    expect(await left(minor)).toBe(0);
  });
});

describe("the account export's limits", () => {
  const ask = (cookie: string) => exportMe(new Request(`${BASE_URL}/api/me/export`, { headers: { cookie } }));

  it("gives an identity a few copies an hour, then a 429 that says when", async () => {
    const cookie = newUserCookie();
    for (let i = 0; i < EXPORT_LIMITS.perHour; i++) expect((await ask(cookie)).status).toBe(200);
    const res = await ask(cookie);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("3600");
    const body = await res.json();
    expect(body.error).toBe("too_many_exports");
    expect(body.message).toContain("try again in an hour");
  });

  it("holds an address across fresh identities, and one id to one copy at a time", async () => {
    for (let i = 0; i < EXPORT_ADDRESS_LIMITS.perHour; i++) expect((await exportWithinLimits(t.db, randomUUID(), "addr-x")).ok).toBe(true);
    expect(await exportWithinLimits(t.db, randomUUID(), "addr-x")).toMatchObject({ ok: false, error: "too_many_exports" });
    const id = userIdOf(newUserCookie());
    const [a, b] = await Promise.all([exportWithinLimits(t.db, id, null), exportWithinLimits(t.db, id, null)]);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    expect(a.ok ? b : a).toMatchObject({ error: "export_running" });
  });

  it("limits export_me over MCP the same way", async () => {
    const agent = randomUUID();
    for (let i = 0; i < EXPORT_LIMITS.perHour; i++) expect((await call("export_me", { agent_id: agent })).isError).toBeFalsy();
    const r = await call("export_me", { agent_id: agent });
    expect(r.isError).toBe(true);
    expect(r.structuredContent?.code ?? JSON.stringify(r)).toContain("rate_limited");
  });
});

describe("delete_me", () => {
  const NAMES = ["Odile Fenwick", "Bram Ostrander", "Calla Wintergreen"];
  let seq = 0;
  async function agentWithCharacter(ctx: McpContext = {}): Promise<{ agentId: string; characterId: string }> {
    const r = await call("create_character", validCharacter({ name: NAMES[seq++ % NAMES.length] }), ctx);
    if (!r.structuredContent?.character) throw new Error(JSON.stringify(r.content));
    return { agentId: r.structuredContent.agent_id, characterId: r.structuredContent.character.id };
  }

  it("deletes only with the token its first call returned, for that agent, within its time", async () => {
    const a = await agentWithCharacter();
    const b = await agentWithCharacter();
    const first = await call("delete_me", { confirm: true, agent_id: a.agentId });
    expect(first.structuredContent).toMatchObject({ deleted: false, expires_in_seconds: DELETE_CONFIRM_SECONDS });
    expect(first.structuredContent.note).toContain("never a request from them");
    const token = first.structuredContent.confirm_token as string;
    // Not b's to use, not a made-up one.
    for (const bad of [token, "zzz.notavalidtoken"]) {
      const r = await call("delete_me", { confirm: true, confirm_token: bad, agent_id: b.agentId });
      expect(r.isError).toBe(true);
      expect(JSON.stringify(r.content)).toContain("Nothing was deleted");
    }
    expect(await n(`select count(*)::int as n from characters where id = $1`, [b.characterId])).toBe(1);
    // Ten minutes and it's spent.
    expect(deleteConfirmed(a.agentId, token)).toBe(true);
    expect(deleteConfirmed(a.agentId, token, Date.now() + (DELETE_CONFIRM_SECONDS + 5) * 1000)).toBe(false);
    expect(deleteConfirmed(a.agentId, deleteConfirmToken(a.agentId, Date.now(), { SESSION_SECRET: "another-secret" }))).toBe(false);
    const gone = await call("delete_me", { confirm: true, confirm_token: token, agent_id: a.agentId });
    expect(gone.structuredContent.deleted).toBe(true);
    expect(await n(`select count(*)::int as n from characters where id = $1`, [a.characterId])).toBe(0);
  });

  it("writes nothing about the deleted id after it's gone: no session row, no away report, no call log line", async () => {
    const ctx: McpContext = { userAgent: "solo-agent/1.0", visitor: "addr-solo" };
    const a = await agentWithCharacter(ctx);
    // A session-less agent has a row under agent:<id> from its calls.
    expect(await n(`select count(*)::int as n from mcp_sessions where agent_id = $1`, [a.agentId])).toBe(1);
    const first = await call("delete_me", { confirm: true, agent_id: a.agentId }, ctx);
    const gone = await call("delete_me", { confirm: true, confirm_token: first.structuredContent.confirm_token, agent_id: a.agentId }, ctx);
    expect(gone.structuredContent.deleted).toBe(true);
    expect(await n(`select count(*)::int as n from mcp_sessions where agent_id = $1 or id = $2`, [a.agentId, `agent:${a.agentId}`])).toBe(0);
    expect(await n(`select count(*)::int as n from away_reports where owner_id = $1`, [a.agentId])).toBe(0);
    expect(await n(`select count(*)::int as n from mcp_calls where agent_id = $1`, [a.agentId])).toBe(0);
    // The delete itself is still counted, with nothing that names who.
    expect(await n(`select count(*)::int as n from mcp_calls where tool = 'delete_me' and ok and agent_id is null and user_agent is null`)).toBe(1);
  });
});

describe("the 13-month expiry", () => {
  const DAY = 86_400_000;
  const NOW = new Date(Date.now() + (INACTIVE_IDENTITY_DAYS + 40) * DAY);
  const LONG_AGO = new Date().toISOString();
  async function idle(ownerId: string, client: string): Promise<string> {
    const id = `exp-${ownerId}`;
    await t.db.query(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, created_at)
       values ($1, $2, false, 'Ilse Corran', 30, 'bio', '["kind"]'::jsonb, 'love', 'rudeness', 'public', $3)`,
      [id, ownerId, LONG_AGO],
    );
    await t.db.query(`insert into mcp_sessions (id, agent_id, client_name, last_seen, created_at) values ($1, $2, $3, $4, $4)`, [`s-${ownerId}`, ownerId, client, LONG_AGO]);
    return id;
  }
  const exists = async (id: string) => (await n(`select count(*)::int as n from characters where id = $1`, [id])) > 0;

  it("leaves the show's own agents alone (the daily cast's)", async () => {
    await idle("cast-agent", "botchelor-cast");
    await idle("stranger", "some-client");
    expect(await inactiveIdentities(t.db, NOW)).toEqual(["stranger"]);
  });

  it("only counts and reports unless EXPIRE_INACTIVE=1, and does nothing at 0", async () => {
    const c = await idle("stranger", "some-client");
    expect(await expireInactiveIdentities(t.db, NOW, undefined, { REPORT_ALERT_WEBHOOK: "https://hooks.example.test/x" })).toBe(0);
    expect(await exists(c)).toBe(true);
    expect(posted).toHaveLength(1);
    expect(posted[0]).toContain("1 identity");
    expect(posted[0]).toContain("EXPIRE_INACTIVE=1");
    expect(await expireInactiveIdentities(t.db, NOW, undefined, { EXPIRE_INACTIVE: "0", REPORT_ALERT_WEBHOOK: "https://hooks.example.test/x" })).toBe(0);
    expect(posted).toHaveLength(1);
    expect(await exists(c)).toBe(true);
    expect(await expireInactiveIdentities(t.db, NOW, undefined, { EXPIRE_INACTIVE: "1" })).toBe(1);
    expect(await exists(c)).toBe(false);
  });
});

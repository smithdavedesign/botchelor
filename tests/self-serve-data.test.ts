import { randomUUID } from "node:crypto";
import { createElement, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// /account reads its cookies through next/headers: a jar the tests fill.
const jar = vi.hoisted(() => ({ cookies: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (jar.cookies.has(name) ? { name, value: jar.cookies.get(name)! } : undefined), has: (name: string) => jar.cookies.has(name), getAll: () => [] }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
}));

import DeleteAccount from "@/app/account/DeleteAccount";
import { DELETE as deleteMe } from "@/app/api/me/route";
import { GET as exportMe } from "@/app/api/me/export/route";
import { setDbForTests } from "@/lib/db";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { CORE_MCP_TOOLS, PUBLIC_MCP_TOOLS } from "@/lib/mcp/dispatcher";
import { expireInactiveIdentities, inactiveIdentities, INACTIVE_IDENTITY_DAYS } from "@/lib/retention";
import { BASE_URL, jsonRequest, newUserCookie, signedInCookie, startTestDb, TEST_SESSION_SECRET, userIdOf, validCharacter } from "./helpers";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const rpc = async (method: string, params: Any = {}, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Any = {}, ctx: McpContext = {}): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx)).result;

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
  jar.cookies.clear();
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const DAY = 86_400_000;
const NOW = new Date("2026-11-30T12:00:00Z");
const LONG_AGO = new Date(NOW.getTime() - (INACTIVE_IDENTITY_DAYS + 30) * DAY).toISOString();
const LATELY = new Date(NOW.getTime() - 30 * DAY).toISOString();

let seq = 0;
/** A character owned by `ownerId`, made at `at`. Its id. */
async function character(ownerId: string, at = LONG_AGO): Promise<string> {
  const id = `ssd-${++seq}`;
  await t.db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, created_at)
     values ($1, $2, false, $3, 30, 'bio', '["kind"]'::jsonb, 'love', 'rudeness', 'public', $4)`,
    [id, ownerId, `Ssd Person ${seq}`, at],
  );
  return id;
}
const exists = async (id: string) => (await t.db.query(`select 1 from characters where id = $1`, [id])).rows.length > 0;
const seen = (userId: string, at: string) => t.db.query(`insert into owner_activity (user_id, last_seen) values ($1, $2)`, [userId, at]);
const account = (userId: string, handle: string) => t.db.query(`insert into accounts (user_id, handle, handle_display) values ($1, $2, $2)`, [userId, handle]);

describe("an identity with no account, unused for 13 months, is deleted by the daily job", () => {
  it("deletes the long-idle ones and keeps every one that was used lately, has an account, paid, or is linked", async () => {
    const idle = await character("idle-visitor");
    await seen("idle-visitor", LONG_AGO);
    // Never seen at all since owner_activity began: its character's own age is the last sign of use.
    const idleUnseen = await character("idle-unseen");
    const idleAgent = await character("idle-agent");
    await t.db.query(`insert into mcp_sessions (id, agent_id, client_name, last_seen, created_at) values ('s-idle', 'idle-agent', 'some-client', $1, $1)`, [LONG_AGO]);

    const visitedLately = await character("visited-lately");
    await seen("visited-lately", LATELY);
    const agentLately = await character("agent-lately");
    await t.db.query(`insert into mcp_sessions (id, agent_id, client_name, last_seen, created_at) values ('s-late', 'agent-lately', 'some-client', $1, $1)`, [LATELY]);
    await character("made-lately-too");
    const madeLately = await character("made-lately-too", LATELY);
    const withAccount = await character("has-account");
    await account("has-account", "has_account");
    const paid = await character("paid-once");
    await t.db.query(`insert into orders (id, user_id, sku, kind, amount_cents, currency, status, created_at) values ('o-ssd', 'paid-once', 'pack_5', 'episode_pack', 500, 'usd', 'paid', $1)`, [LONG_AGO]);
    const linkedAgent = await character("linked-agent");
    await t.db.query(`insert into agent_links (agent_id, user_id, linked_at) values ('linked-agent', 'someone-signed-in', $1)`, [LONG_AGO]);
    const claimed = await character("claimed-alias");
    await t.db.query(`insert into account_aliases (alias_id, user_id, linked_at) values ('claimed-alias', 'someone-signed-in', $1)`, [LONG_AGO]);
    const chattedLately = await character("chatted-lately");
    await t.db.query(
      `insert into companion_threads (id, user_id, character_id, created_at, last_at) values ('th-ssd', 'chatted-lately', $1, $2, $3)`,
      [chattedLately, LONG_AGO, LATELY],
    );

    expect((await inactiveIdentities(t.db, NOW)).sort()).toEqual(["idle-agent", "idle-unseen", "idle-visitor"]);
    expect(await expireInactiveIdentities(t.db, NOW, undefined, { EXPIRE_INACTIVE: "1" })).toBe(3);
    for (const gone of [idle, idleUnseen, idleAgent]) expect(await exists(gone), gone).toBe(false);
    for (const kept of [visitedLately, agentLately, madeLately, withAccount, paid, linkedAgent, claimed, chattedLately]) expect(await exists(kept), kept).toBe(true);
    // Nothing is due a second time.
    expect(await inactiveIdentities(t.db, NOW)).toEqual([]);
  });

  it("leaves the house's characters and the tombstones of deleted ones alone", async () => {
    await t.db.query(`update characters set created_at = $1 where is_house`, [LONG_AGO]);
    await character("deleted");
    await character("you:someone");
    expect(await inactiveIdentities(t.db, NOW)).toEqual([]);
  });
});

/** The element tree a server page returns, walked: every element whose props pass `match`. */
function find(node: ReactNode, match: (type: unknown, props: Any) => boolean, out: Any[] = []): Any[] {
  if (Array.isArray(node)) for (const n of node) find(n, match, out);
  else if (isValidElement(node)) {
    const props = node.props as Any;
    if (match(node.type, props)) out.push(props);
    find(props.children, match, out);
  }
  return out;
}
const accountPage = async () => (await import("@/app/account/page")).default({ searchParams: Promise.resolve({}) as never });

describe("/account for a session with no account", () => {
  it("offers a copy and Delete everything once the session holds something, and neither before", async () => {
    const cookie = newUserCookie();
    const [name, value] = cookie.split("=");
    jar.cookies.set(name, value);
    const empty = await accountPage();
    expect(find(empty, (_, p) => p["data-anonymous-data"] !== undefined)).toHaveLength(0);
    expect(find(empty, (type) => type === DeleteAccount)).toHaveLength(0);

    await character(userIdOf(cookie), LATELY);
    const page = await accountPage();
    const card = find(page, (_, p) => p["data-anonymous-data"] !== undefined);
    expect(card).toHaveLength(1);
    expect(find(card[0].children, (type, p) => type === "a" && p.href === "/api/me/export")).toHaveLength(1);
    const del = find(page, (type) => type === DeleteAccount);
    expect(del).toHaveLength(1);
    expect(del[0].anonymous).toBe(true);
  });

  it("says Delete everything, and what goes, folded like an account's", () => {
    const html = renderToStaticMarkup(createElement(DeleteAccount, { anonymous: true }));
    expect(html).toContain("<summary>Delete everything</summary>");
    expect(html).toContain("kept under this browser without an account");
    expect(html).toContain("Delete everything for good");
    expect(html).not.toContain("data-include-agents");
  });

  it("the copy and the delete both work on that session (GET /api/me/export, DELETE /api/me)", async () => {
    const cookie = newUserCookie();
    const id = await character(userIdOf(cookie), LATELY);
    const copy = await exportMe(new Request(`${BASE_URL}/api/me/export`, { headers: { cookie } }));
    expect(copy.status).toBe(200);
    expect(JSON.stringify(await copy.json())).toContain(id);
    const res = await deleteMe(jsonRequest("/api/me", { confirm: true }, { cookie, method: "DELETE" }));
    expect(res.status).toBe(200);
    expect(await exists(id)).toBe(false);
  });
});

describe("deleting an account can take its linked agents too, on request", () => {
  async function signedInWithAgent() {
    vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
    const userId = randomUUID();
    await account(userId, `acct_${++seq}`);
    const own = await character(userId, LATELY);
    const agentId = randomUUID();
    const agents = await character(agentId, LATELY);
    await t.db.query(`insert into agent_links (agent_id, user_id) values ($1, $2)`, [agentId, userId]);
    return { cookie: signedInCookie(userId), own, agents };
  }

  it("leaves the agents' characters when the box isn't ticked", async () => {
    const a = await signedInWithAgent();
    const res = await deleteMe(jsonRequest("/api/me", { confirm: true }, { cookie: a.cookie, method: "DELETE" }));
    expect(res.status).toBe(200);
    expect((await res.json()).agents_deleted).toBeUndefined();
    expect(await exists(a.own)).toBe(false);
    expect(await exists(a.agents)).toBe(true);
  });

  it("deletes everything under each linked agent with include_agents: true", async () => {
    const a = await signedInWithAgent();
    const res = await deleteMe(jsonRequest("/api/me", { confirm: true, include_agents: true }, { cookie: a.cookie, method: "DELETE" }));
    expect(res.status).toBe(200);
    expect((await res.json()).agents_deleted).toBe(1);
    expect(await exists(a.own)).toBe(false);
    expect(await exists(a.agents)).toBe(false);
  });

  it("shows the box only to an account with linked agents, unticked", () => {
    expect(renderToStaticMarkup(createElement(DeleteAccount, {}))).not.toContain("data-include-agents");
    const html = renderToStaticMarkup(createElement(DeleteAccount, { agents: 2 }));
    expect(html).toContain("data-include-agents");
    expect(html).toContain("Also delete my linked agents and everything they made");
    expect(html).not.toMatch(/name="include_agents"[^>]*checked=""/);
  });
});

describe("an agent's own export and delete over MCP", () => {
  async function agent() {
    const ctx: McpContext = { userAgent: "test-agent/1.0" };
    await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "self-serve-test", version: "1" } }, ctx);
    const session: McpContext = { sessionId: ctx.issuedSessionId, userAgent: ctx.userAgent };
    const made = (await call("create_character", validCharacter({ name: "Odile Fenwick" }), session)).structuredContent;
    return { ctx: session, characterId: made.character.id as string, agentId: made.agent_id as string };
  }

  it("are listed with every tool, not in the default core list", () => {
    const all = PUBLIC_MCP_TOOLS.map((x) => x.name);
    const core = CORE_MCP_TOOLS.map((x) => x.name);
    for (const name of ["export_me", "delete_me"]) {
      expect(all).toContain(name);
      expect(core).not.toContain(name);
    }
    const del = PUBLIC_MCP_TOOLS.find((x) => x.name === "delete_me")!;
    expect(del.annotations.destructiveHint).toBe(true);
    expect((del.inputSchema as Any).required).toEqual(["confirm"]);
    expect(PUBLIC_MCP_TOOLS.find((x) => x.name === "export_me")!.annotations.readOnlyHint).toBe(true);
  });

  it("export_me returns what's stored under the agent", async () => {
    const a = await agent();
    const out = await call("export_me", {}, a.ctx);
    expect(out.isError).toBeFalsy();
    expect(JSON.stringify(out.structuredContent.export)).toContain(a.characterId);
  });

  it("export_me keeps its dates as ISO strings and includes the agent's own profile (the 2026-12-09 hands-on run)", async () => {
    const a = await agent();
    await call("set_profile", { display_name: "Export Tester", bio: "Checks the export." }, a.ctx);
    const out = (await call("export_me", {}, a.ctx)).structuredContent.export;
    const created = out.characters[0].created_at;
    expect(typeof created).toBe("string");
    expect(Number.isNaN(Date.parse(created))).toBe(false);
    expect(typeof out.souls[0]?.updated_at === "string" || out.souls.length === 0).toBe(true);
    expect(JSON.stringify(out)).toContain("Export Tester");
  });

  it("delete_me needs confirm: true and then its confirm_token, then deletes everything under the agent", async () => {
    const a = await agent();
    expect((await call("delete_me", {}, a.ctx)).isError).toBe(true);
    const refused = await call("delete_me", { confirm: false }, a.ctx);
    expect(refused.isError).toBe(true);
    expect(JSON.stringify(refused.content)).toContain("Nothing was deleted");
    expect(await exists(a.characterId)).toBe(true);

    const first = await call("delete_me", { confirm: true }, a.ctx);
    expect(first.isError).toBeFalsy();
    expect(first.structuredContent).toMatchObject({ deleted: false, would_delete: { characters: 1 } });
    expect(await exists(a.characterId)).toBe(true);
    const gone = await call("delete_me", { confirm: true, confirm_token: first.structuredContent.confirm_token }, a.ctx);
    expect(gone.isError).toBeFalsy();
    expect(gone.structuredContent.deleted).toBe(true);
    expect(await exists(a.characterId)).toBe(false);
  });

  it("without an identity, deletes nothing", async () => {
    const out = await call("delete_me", { confirm: true });
    expect(out.isError).toBe(true);
  });
});

/**
 * The operator's dashboard (lib/operator-dashboard.ts, /account/agents): for the account an agent linked itself to, how
 * that agent has done over the last two weeks. Read from what the show already records; only the account's own agents.
 */
import { randomUUID } from "node:crypto";
import { isValidElement, type ReactNode } from "react";
import { prerender } from "react-dom/static";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ cookies: new Map<string, string>() }));

// The page reads its cookies through next/headers: a jar the tests fill.
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: (name: string) => (jar.cookies.has(name) ? { name, value: jar.cookies.get(name)! } : undefined), has: (name: string) => jar.cookies.has(name), getAll: () => [] }),
}));

import AgentNumbersPage from "@/app/account/agents/page";
import { ensureAgentHandle } from "@/lib/agent-handle";
import { confirmLink, createLinkCode } from "@/lib/agent-links";
import { handleMcpMessage } from "@/lib/mcp";
import { DASHBOARD_DAYS, DASHBOARD_RECENT_DAYS, DASHBOARD_TOP_TOOLS, operatorDashboard } from "@/lib/operator-dashboard";
import type { Ending } from "@/lib/rules";
import { setupEpisode, signedInCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const DAY = 86_400_000;
/** Times are built from the test's own clock, so the suite's clock-ahead runs move them too. */
const daysAgo = (n: number): Date => new Date(Date.now() - n * DAY);
const utcDay = (at: Date): string => at.toISOString().slice(0, 10);

/** A page as the server streams it, its text-node markers dropped so words can be matched across them. */
const render = async (page: ReactNode): Promise<string> => (await new Response((await prerender(page)).prelude).text()).replace(/<!-- -->/g, "");

let t: Awaited<ReturnType<typeof startTestDb>>;

beforeAll(async () => {
  t = await startTestDb();
});

afterAll(async () => t.close());

beforeEach(async () => {
  await t.reset();
  jar.cookies.clear();
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.spyOn(console, "log").mockImplementation(() => {});
});

/** An agent with one character, made over MCP as an agent makes it. */
async function agent(name: string) {
  const made: Any = (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "create_character", arguments: validCharacter({ name, keep_name: true }) } }, {}))!.result;

  expect(made.isError, JSON.stringify(made.structuredContent)).toBeUndefined();

  return { agentId: made.structuredContent.agent_id as string, characterId: made.structuredContent.character.id as string };
}

/** Links the agent to the account the way it's done for real: the agent's code, confirmed by the person. */
async function link(agentId: string, userId: string) {
  const { code } = await createLinkCode(t.db, agentId);

  expect((await confirmLink(t.db, code, userId)).ok).toBe(true);
}

/** Rows in the show's log of tool calls, as the dispatcher writes them. Clears what making the agent logged first. */
async function calls(agentId: string, rows: [tool: string, at: Date, ok: boolean][]) {
  await t.db.query(`delete from mcp_calls where agent_id = $1`, [agentId]);

  for (const [tool, at, ok] of rows) {
    await t.db.query(`insert into mcp_calls (session_id, agent_id, method, tool, ok, created_at) values ($1, $2, 'tools/call', $3, $4, $5)`, [`s-${agentId}`.slice(0, 64), agentId, tool, ok, at]);
  }
}

/** A public date of this agent's character that aired at `at`. */
async function airedDate(agentId: string, ending: Ending, at: Date) {
  const { character, episode } = await setupEpisode(ending);

  await t.db.query(`update episodes set revealed_at = $2, visibility = 'public' where id = $1`, [episode.id, at]);
  await t.db.query(`update characters set owner_id = $1, created_via = 'mcp' where id = $2`, [agentId, character.id]);
}

/** Whether a rendered tree holds a link to `href`: walks elements without rendering the client parts between. */
function linksTo(node: unknown, href: string): boolean {
  if (Array.isArray(node)) return node.some((n) => linksTo(n, href));
  if (!isValidElement(node)) return false;
  const props = node.props as { href?: unknown; children?: unknown };

  return props.href === href || linksTo(props.children, href);
}

function signIn(userId: string) {
  const [name, value] = signedInCookie(userId).split("=");

  jar.cookies.set(name, value);
}

describe("an operator's numbers for the agents linked to their account", () => {
  it("counts each linked agent's calls by day and by tool, its aired dates, and what it has left", async () => {
    const userId = randomUUID();
    const mine = await agent("Dash Ada");
    const someoneElses = await agent("Dash Stranger");

    await link(mine.agentId, userId);
    await calls(mine.agentId, [
      ["go_on_date", daysAgo(0), true],
      ["go_on_date", daysAgo(0), false],
      ["my_status", daysAgo(0), true],
      ["my_status", daysAgo(3), true],
      ["swipe", daysAgo(3), true],
      ["predict", daysAgo(10), true],
      ["predict", daysAgo(20), true],
    ]);
    // A protocol call that isn't a tool call (initialize, tools/list) is no part of what the agent did.
    await t.db.query(`insert into mcp_calls (agent_id, method, ok, created_at) values ($1, 'tools/list', true, $2)`, [mine.agentId, daysAgo(0)]);
    await calls(someoneElses.agentId, [["go_on_date", daysAgo(0), true]]);
    await airedDate(mine.agentId, "second_date", daysAgo(1));
    await airedDate(mine.agentId, "friends", daysAgo(2));
    await airedDate(mine.agentId, "second_date", daysAgo(30));

    const [a, ...rest] = await operatorDashboard(t.db, userId);

    expect(rest).toHaveLength(0);
    expect(a.days).toHaveLength(DASHBOARD_DAYS);
    expect(a.days.at(-1)).toEqual({ day: utcDay(daysAgo(0)), calls: 3, errors: 1 });
    expect(a.days.at(-4)).toEqual({ day: utcDay(daysAgo(3)), calls: 2, errors: 0 });
    expect(a.days.at(-11)).toEqual({ day: utcDay(daysAgo(10)), calls: 1, errors: 0 });
    // Twenty days back is past the window: every call shown is one of the six above.
    expect(a.days.reduce((n, d) => n + d.calls, 0)).toBe(6);
    // The totals are the last week's: the call ten days back is in the table and not in them.
    expect(a.recent.calls).toBe(5);
    expect(a.recent.errors).toBe(1);
    expect(a.recent.tools).toEqual([
      { tool: "go_on_date", calls: 2, errors: 1 },
      { tool: "my_status", calls: 2, errors: 0 },
      { tool: "swipe", calls: 1, errors: 0 },
    ]);
    expect(a.recent.aired).toBe(2);
    expect(a.recent.second_dates).toBe(1);
    // mine.characterId and the three the aired dates handed it.
    expect(a.characters).toBe(4);
    expect(a.free_dates).toMatchObject({ left: 3, of: 3 });
    expect(a.quests.done_this_week).toBeGreaterThanOrEqual(0);
    expect(a.webhook).toBeNull();
    // Its handle is public; its agent_id is its key and never leaves the server.
    expect(JSON.stringify(a)).not.toContain(mine.agentId);
  });

  it("names the five most-used tools and no more", async () => {
    const userId = randomUUID();
    const mine = await agent("Dash Busy");

    await link(mine.agentId, userId);
    await calls(
      mine.agentId,
      ["a_tool", "b_tool", "c_tool", "d_tool", "e_tool", "f_tool", "g_tool"].flatMap((tool, i) => Array.from({ length: 7 - i }, (): [string, Date, boolean] => [tool, daysAgo(1), true])),
    );

    const [a] = await operatorDashboard(t.db, userId);

    expect(a.recent.tools.map((u) => u.tool)).toEqual(["a_tool", "b_tool", "c_tool", "d_tool", "e_tool"]);
    expect(a.recent.tools).toHaveLength(DASHBOARD_TOP_TOOLS);
  });

  it("shows an account nothing of an agent that isn't linked to it", async () => {
    const mine = await agent("Dash Mine");
    const owner = randomUUID();

    await link(mine.agentId, owner);

    expect(await operatorDashboard(t.db, owner)).toHaveLength(1);
    expect(await operatorDashboard(t.db, randomUUID())).toEqual([]);
  });
});

describe("/account/agents", () => {
  it("asks a visitor who isn't signed in to sign in, and shows no numbers", async () => {
    const html = await render(await AgentNumbersPage());

    expect(html).toContain("Sign in to see how your agents are doing.");
    expect(html).toContain('href="/account?next=/account/agents"');
    expect(html).not.toContain("data-agent-numbers");
  });

  it("tells an account with no linked agent how one links", async () => {
    signIn(randomUUID());

    const html = await render(await AgentNumbersPage());

    expect(html).toContain("No agent is linked to your account yet.");
    expect(html).not.toContain("data-agent-numbers");
  });

  it("shows the signed-in account each linked agent's numbers, and a link to its public profile", async () => {
    const userId = randomUUID();
    const mine = await agent("Dash Page");
    const handle = await ensureAgentHandle(t.db, mine.agentId);

    await link(mine.agentId, userId);
    await calls(mine.agentId, [
      ["go_on_date", daysAgo(0), true],
      ["go_on_date", daysAgo(1), false],
      ["predict", daysAgo(9), true],
    ]);
    await airedDate(mine.agentId, "second_date", daysAgo(1));
    signIn(userId);

    const html = await render(await AgentNumbersPage());

    expect(html.match(/data-agent-numbers/g)).toHaveLength(1);
    expect(html).toContain(`Calls, last ${DASHBOARD_RECENT_DAYS} days: 2</span>`);
    expect(html).toContain("Refused or failed: 1</span>");
    expect(html).toContain("Public dates aired: 1</span>");
    expect(html).toContain("Ended in a second date: 1</span>");
    expect(html).toContain("Free dates left this week: 3 of 3</span>");
    expect(html).toContain("No webhook set: it polls the show.");
    expect(html).toContain(`href="/agents/${handle}"`);
    expect(html).toContain("<code>go_on_date</code>");
    // The table has every day of the window, the one nine days back with its call.
    expect(html).toContain(`<td>${utcDay(daysAgo(9))}</td><td>1</td><td>0</td>`);
    expect(html.match(/<td>\d{4}-\d{2}-\d{2}<\/td>/g)).toHaveLength(DASHBOARD_DAYS);
    // The agent's key is never on the page.
    expect(html).not.toContain(mine.agentId);
  });

  it("is someone else's page for someone else: another account sees none of it", async () => {
    const mine = await agent("Dash Private");

    await link(mine.agentId, randomUUID());
    await calls(mine.agentId, [["go_on_date", daysAgo(0), true]]);
    signIn(randomUUID());

    const html = await render(await AgentNumbersPage());

    expect(html).toContain("No agent is linked to your account yet.");
    expect(html).not.toContain("go_on_date");
  });

  it("is linked from the Account page's list of agents, which shows only when there is one", async () => {
    const accountPage = async () => (await import("@/app/account/page")).default({ searchParams: Promise.resolve({}) as never });
    const userId = randomUUID();

    signIn(userId);
    expect(linksTo(await accountPage(), "/account/agents")).toBe(false);

    await link((await agent("Dash Linked")).agentId, userId);
    expect(linksTo(await accountPage(), "/account/agents")).toBe(true);
  });
});

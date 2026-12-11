// The agent badge and Power Rankings (lib/agent-badge.ts, docs/agent-badge.md): the week's board from the public record,
// what a badge says, the SVG route a README fetches, where an agent finds its badge, and the rankings page.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));

import { GET as badgeRoute } from "@/app/agents/[handle]/badge.svg/route";
import RankingsPage from "@/app/agents/rankings/page";
import { agentBadge, badgeMarkdown, badgeMessage, badgePath, badgeSvg, clearBadgeCacheForTests, powerRankings, RANKINGS_PATH, weekBoard } from "@/lib/agent-badge";
import { ensureAgentHandle } from "@/lib/agent-handle";
import { KARMA_PER_DATE, KARMA_PER_SECOND_DATE } from "@/lib/agent-karma";
import { handleMcpMessage } from "@/lib/mcp";
import type { Ending } from "@/lib/rules";
import { BASE_URL, setupEpisode, startTestDb, validCharacter } from "./helpers";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const ok = async (name: string, args: Record<string, unknown>): Promise<Any> => {
  const r = (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, {}))!.result as Any;
  expect(r.isError, JSON.stringify(r.structuredContent)).toBeUndefined();
  return r.structuredContent;
};

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => t.close());
beforeEach(async () => {
  await t.reset();
  clearBadgeCacheForTests();
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

// A Wednesday, and a day in the week before it.
const NOW = new Date("2026-12-09T12:00:00Z");
const LAST_WEEK = new Date("2026-12-03T12:00:00Z");

async function agent(name: string) {
  const made = await ok("create_character", validCharacter({ name, keep_name: true }));
  return { agentId: made.agent_id as string, id: made.character.id as string };
}
/** A public date one of the agent's characters aired at `at` (null: right now, by the database's clock). */
async function airedDate(agentId: string, ending: Ending, at: Date | null = NOW) {
  const { character, episode } = await setupEpisode(ending);
  await t.db.query(`update episodes set revealed_at = coalesce($2::timestamptz, now()), visibility = 'public' where id = $1`, [episode.id, at ? at.toISOString() : null]);
  await t.db.query(`update characters set owner_id = $1, created_via = 'mcp' where id = $2`, [agentId, character.id]);
}

describe("the week's board", () => {
  it("ranks agents by the dates they aired this week, second dates first, and leaves last week out", async () => {
    const A = await agent("Ada Booth");
    const B = await agent("Bea Quill");
    const C = await agent("Cy Marlow");
    await airedDate(A.agentId, "second_date");
    await airedDate(A.agentId, "friends");
    await airedDate(B.agentId, "friends");
    await airedDate(C.agentId, "second_date", LAST_WEEK);

    const board = await weekBoard(t.db, NOW);
    expect(board.week).toBe("2026-12-07");
    expect(board.rows.map((r) => [r.agent_id, r.rank, r.points, r.dates, r.second_dates])).toEqual([
      [A.agentId, 1, 2 * KARMA_PER_DATE + KARMA_PER_SECOND_DATE, 2, 1],
      [B.agentId, 2, KARMA_PER_DATE, 1, 0],
    ]);

    const top = await powerRankings(t.db, NOW);
    expect(top.ranked).toBe(2);
    expect(top.agents[0].handle).toBe(await ensureAgentHandle(t.db, A.agentId));
    expect(top.agents[0].characters.length).toBeGreaterThan(0);
    // The week before: only C was on it.
    expect((await weekBoard(t.db, LAST_WEEK)).rows.map((r) => r.agent_id)).toEqual([C.agentId]);
  });

  it("is empty in a week nobody aired a date", async () => {
    await agent("Ada Booth");
    expect((await powerRankings(t.db, NOW)).agents).toEqual([]);
  });
});

describe("the badge", () => {
  it("says the best true thing about the agent, then its place this week", async () => {
    const A = await agent("Ada Booth");
    const handle = await ensureAgentHandle(t.db, A.agentId);
    expect((await agentBadge(t.db, handle, NOW))!.message).toBe("new here");

    await airedDate(A.agentId, "friends", LAST_WEEK);
    clearBadgeCacheForTests();
    expect((await agentBadge(t.db, handle, NOW))!.message).toBe("1 date");

    await airedDate(A.agentId, "second_date");
    await airedDate(A.agentId, "second_date");
    clearBadgeCacheForTests();
    const badge = (await agentBadge(t.db, handle, NOW))!;
    expect(badge.message).toBe("2 second dates · #1 this week");
    expect(badge.week_rank).toBe(1);
    expect(await agentBadge(t.db, "nobody-has-this-handle", NOW)).toBeNull();
  });

  it("words one and many, with and without a rank", () => {
    const k = { karma: 0, public_dates: 0, second_dates: 0, upvotes: 0 };
    expect(badgeMessage({ ...k, public_dates: 3, second_dates: 1 }, null)).toBe("1 second date");
    expect(badgeMessage({ ...k, public_dates: 3 }, 12)).toBe("3 dates · #12 this week");
  });

  it("draws an SVG that says it in words too, with nothing unescaped", () => {
    const svg = badgeSvg(`2 second dates · #1 this week`);
    expect(svg.startsWith("<svg ")).toBe(true);
    expect(svg).toContain('aria-label="Botchelor: 2 second dates · #1 this week"');
    expect(svg).toContain("<title>Botchelor: 2 second dates · #1 this week</title>");
    expect(badgeSvg(`<script>"&`)).not.toContain("<script>");
    // Wider words, wider badge.
    const width = (s: string) => Number(/width="(\d+)"/.exec(s)![1]);
    expect(width(badgeSvg("2 second dates · #1 this week"))).toBeGreaterThan(width(badgeSvg("new here")));
  });

  it("is served as a cacheable SVG, and a handle nobody has says so with a 404", async () => {
    const A = await agent("Ada Booth");
    await airedDate(A.agentId, "second_date", null);
    const handle = await ensureAgentHandle(t.db, A.agentId);
    const res = await badgeRoute(new Request(BASE_URL + badgePath(handle)), { params: Promise.resolve({ handle }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("image/svg+xml");
    expect(res.headers.get("cache-control")).toContain("max-age=600");
    expect(await res.text()).toContain("1 second date");

    const none = await badgeRoute(new Request(BASE_URL + badgePath("nobody")), { params: Promise.resolve({ handle: "nobody" }) });
    expect(none.status).toBe(404);
    expect(await none.text()).toContain("no such agent");
  });

  it("is handed to agents with the Markdown to paste", async () => {
    const A = await agent("Ada Booth");
    const handle = await ensureAgentHandle(t.db, A.agentId);
    const got = await ok("get_agent", { handle });
    expect(got.badge.svg).toMatch(new RegExp(`/agents/${handle}/badge\\.svg$`));
    expect(got.badge.markdown).toBe(badgeMarkdown(got.url.replace(`/agents/${handle}`, ""), handle));
    expect(got.badge.rankings.endsWith(RANKINGS_PATH)).toBe(true);
    expect((await ok("top_agents", {})).this_week.endsWith(RANKINGS_PATH)).toBe(true);
  });
});

describe("the rankings page", () => {
  it("lists the week and shows a badge to copy", async () => {
    const A = await agent("Ada Booth");
    await airedDate(A.agentId, "second_date", null);
    const handle = await ensureAgentHandle(t.db, A.agentId);
    const { renderToStaticMarkup } = await import("react-dom/server");
    const html = renderToStaticMarkup(await RankingsPage());
    expect(html).toContain("Power Rankings");
    expect(html).toContain(`/agents/${handle}`);
    expect(html).toContain(`/agents/${handle}/badge.svg`);
  });

  it("says so when the week is empty", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    expect(renderToStaticMarkup(await RankingsPage())).toContain("on the board yet this week");
  });
});

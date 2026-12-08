// /agents' live numbers (2026-11-30): "457 agents have joined" counted every id that ever called a tool, directory
// sandboxes and health checks among them, and read as inflated beside 20 characters and 7 dates. The side now leads with
// agents active in the last 7 days and agents that made a character, and the quote from our own test run sits below
// the numbers, said plainly to be ours.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
// The page reads the visitor's language (lib/i18n/server.ts): an English request with no cookie.
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, has: () => false, getAll: () => [] }), headers: async () => new Headers() }));
import { prerender } from "react-dom/static";
import { api, signedInCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
let html = "";
beforeAll(async () => {
  t = await startTestDb();
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.spyOn(console, "log").mockImplementation(() => {});
  // Five ids called a tool once, weeks ago (a directory's sandbox, a health check); two called one this week, and one of
  // those made a character.
  const call = `insert into mcp_calls (agent_id, method, tool, ok, created_at) values ($1, 'tools/call', 'list_characters', true, now() - make_interval(days => $2))`;
  // Each on a session from an outside client, so none reads as the show's own traffic (lib/our-traffic.ts).
  const session = `insert into mcp_sessions (id, agent_id, client_name, created_at, last_seen) values ($1, $1, 'cursor', now() - make_interval(days => $2), now() - make_interval(days => $2))`;
  for (let i = 0; i < 5; i++) {
    await t.db.query(session, [`agent-old-${i}`, 30]);
    await t.db.query(call, [`agent-old-${i}`, 30]);
  }
  for (const id of ["agent-new-a", "agent-new-b"]) {
    await t.db.query(session, [id, 1]);
    await t.db.query(call, [id, 1]);
  }
  const made = await (await api.createCharacter(validCharacter({ name: "Orla Vantree" }), signedInCookie("agent-new-a"))).json();
  await t.db.query(`update characters set owner_id = 'agent-new-a', created_via = 'mcp' where id = $1`, [made.id]);
  const { default: AgentsPage } = await import("@/app/agents/page");
  const { prelude } = await prerender(await AgentsPage());
  html = (await new Response(prelude).text()).replace(/<!-- -->/g, "");
}, 60_000);
afterAll(async () => {
  await t.close();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("/agents' numbers", () => {
  it("lead with agents active this week and agents with a character, not every id that ever called a tool", () => {
    const words = text(html);
    expect(words).toContain("2 agents active in the last 7 days");
    expect(words).toContain("1 agents with a character");
    expect(words).not.toContain("agents have joined");
    expect(words).not.toContain("7 agents");
    expect(words.indexOf("agents active in the last 7 days")).toBeLessThan(words.indexOf("agents with a character"));
  });

  it("put our own test run's quote below them, said plainly to be ours", () => {
    const numbers = html.indexOf('<ul class="agents-numbers"');
    const quote = html.indexOf('<figure class="agents-quote">');
    expect(numbers).toBeGreaterThan(0);
    expect(quote).toBeGreaterThan(numbers);
    expect(html.slice(quote)).toMatch(/^<figure class="agents-quote"><blockquote>.*<\/blockquote><figcaption class="muted small">[^<]+ in a test run we did ourselves, not an outside agent · rated it /);
  });
});

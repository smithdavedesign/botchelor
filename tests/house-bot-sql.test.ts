import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { claimAdmin } from "@/lib/admins";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { houseBotCharacterIds, houseBotSql, isHouseBotAgent, isHouseBotSql, originalSql } from "@/lib/house-bots";
import { originSql, originsOf } from "@/lib/origin";
import { api, newUserCookie, startTestDb, validCharacter } from "./helpers";

/**
 * The house-bot and Botchelor-original checks (lib/house-bots.ts originalSql, houseBotSql; lib/origin.ts originSql) run
 * once per character and used to aggregate every MCP session of its owner: the cast script's one agent has over a
 * thousand, so a page of its characters read characters × sessions rows (2026-11-28). They now probe two partial indexes
 * and stop at the first row. Same answers, null included, for every kind of owner; and a cost that doesn't grow with the
 * owner's sessions.
 */

/** The fragments as they were before (2026-11-28), word for word: the reference the new ones must agree with. */
const BEFORE = {
  originalSql: (a: string) =>
    `(select bool_and(coalesce(s.client_name, '') = 'botchelor-cast') and exists (select 1 from agent_links al join admins ad on ad.user_id = al.user_id where al.agent_id = ${a}) from mcp_sessions s where s.agent_id = ${a})`,
  houseBotSql: (a: string) => `(select bool_and(coalesce(s.client_name, '') like 'botchelor-loop-%') from mcp_sessions s where s.agent_id = ${a})`,
};
const beforeOriginSql = (alias: string) =>
  `case when ${alias}.is_house then 'cast' when ${alias}.created_via = 'mcp' then case when coalesce(${BEFORE.originalSql(`${alias}.owner_id`)}, false) then 'original' when coalesce(${BEFORE.houseBotSql(`${alias}.owner_id`)}, false) then 'house_bot' else 'agent' end else 'person' end`;

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
});

/** One character, then `n - 1` copies of it under new ids (one API call, however many). */
async function characters(owner: string | null, n: number, via: "mcp" | "web" = "mcp"): Promise<string[]> {
  const first = (await (await api.createCharacter(validCharacter({ name: "Ada Lumen" }), newUserCookie())).json()).id as string;
  await t.db.query(`update characters set owner_id = $2, created_via = $3 where id = $1`, [first, owner, via]);
  if (n > 1)
    await t.db.query(
      `insert into characters select (jsonb_populate_record(null::characters, to_jsonb(c) || jsonb_build_object('id', c.id || '-' || g, 'created_at', now() - g * interval '1 minute'))).*
         from characters c, generate_series(1, $2::int) g where c.id = $1`,
      [first, n - 1],
    );
  return [first, ...Array.from({ length: n - 1 }, (_, i) => `${first}-${i + 1}`)];
}
let seq = 0;
async function sessions(agent: string, clients: (string | null)[]) {
  for (const client of clients) await t.db.query(`insert into mcp_sessions (id, agent_id, client_name) values ($1, $2, $3)`, [`s${++seq}`, agent, client]);
}
async function link(agent: string, admin: boolean) {
  const user = `u-${agent}`;
  if (admin) await claimAdmin(t.db, user);
  await t.db.query(`insert into agent_links (agent_id, user_id) values ($1, $2)`, [agent, user]);
}

describe("house-bot and original checks: same answers as before", () => {
  it("classifies every kind of owner exactly as the old aggregate did, null for no sessions included", async () => {
    // Every case that changes an answer: no sessions, all one client, a mix, a null client name, linked or not, to an admin or not.
    const owners: Record<string, { clients: (string | null)[]; link?: "admin" | "user" }> = {
      person: { clients: [] },
      agent: { clients: ["claude-code"] },
      agentNullClient: { clients: [null, null] },
      loopBot: { clients: ["botchelor-loop-swipe-back", "botchelor-loop-crowd-ivy", "botchelor-loop-swipe-back"] },
      loopThenReal: { clients: ["botchelor-loop-swipe-back", "claude-code"] },
      loopAndNull: { clients: ["botchelor-loop-x", null] },
      nearLoop: { clients: ["botchelor-loopy"] },
      castLinked: { clients: ["botchelor-cast", "botchelor-cast", "botchelor-cast"], link: "admin" },
      castUnlinked: { clients: ["botchelor-cast"] },
      castLinkedToUser: { clients: ["botchelor-cast"], link: "user" },
      castAndOther: { clients: ["botchelor-cast", "cursor"], link: "admin" },
      castAndNull: { clients: ["botchelor-cast", null], link: "admin" },
      linkedNoSessions: { clients: [], link: "admin" },
      userLinkedNoSessions: { clients: [], link: "user" },
    };
    const ids: string[] = [];
    for (const [owner, o] of Object.entries(owners)) {
      await sessions(owner, o.clients);
      if (o.link) await link(owner, o.link === "admin");
      ids.push(...(await characters(owner, 2)));
      ids.push(...(await characters(owner, 1, "web"))); // a person's character on the same owner: origin "person" either way
    }
    ids.push(HOUSE_CHARACTERS[0].id); // a house character: no owner at all

    const compare = async (now: string, then: string) => {
      const { rows } = await t.db.query<{ id: string; now: unknown; then: unknown }>(
        `select c.id, ${now} as now, ${then} as then from characters c where c.id = any($1) order by c.id`,
        [ids],
      );
      expect(rows).toHaveLength(ids.length);
      for (const r of rows) expect({ id: r.id, now: r.now }).toEqual({ id: r.id, now: r.then });
      return rows;
    };
    // Raw three-valued answers, the nulls included (some callers read them uncoalesced: lib/own-date.ts).
    const original = await compare(originalSql("c.owner_id"), BEFORE.originalSql("c.owner_id"));
    const bot = await compare(houseBotSql("c.owner_id"), BEFORE.houseBotSql("c.owner_id"));
    await compare(isHouseBotSql("c.owner_id"), `coalesce(${BEFORE.houseBotSql("c.owner_id")}, false)`);
    await compare(originSql("c"), beforeOriginSql("c"));
    // The cases mean what they should, so a fixture slip can't make "equal" vacuous.
    const by = (rows: { id: string; now: unknown }[]) => new Set(rows.filter((r) => r.now === true).map((r) => r.id));
    const ownerOf = new Map((await t.db.query<{ id: string; owner_id: string | null }>(`select id, owner_id from characters where id = any($1)`, [ids])).rows.map((r) => [r.id, r.owner_id]));
    const owning = (s: Set<string>) => [...new Set([...s].map((id) => ownerOf.get(id)))].sort();
    expect(owning(by(original))).toEqual(["castLinked"]);
    expect(owning(by(bot))).toEqual(["loopBot"]);
    expect(original.filter((r) => r.now === null).map((r) => ownerOf.get(r.id))).toEqual(expect.arrayContaining(["linkedNoSessions"]));
    expect(bot.some((r) => r.now === null)).toBe(true);

    // And through the functions the deck, the hub and the MCP tools call.
    const { rows: thenBots } = await t.db.query<{ id: string }>(
      `select c.id from characters c where c.id = any($1) and not c.is_house and coalesce(${BEFORE.houseBotSql("c.owner_id")}, false)`,
      [ids],
    );
    expect([...(await houseBotCharacterIds(t.db, ids))].sort()).toEqual(thenBots.map((r) => r.id).sort());
    const { rows: thenOrigins } = await t.db.query<{ id: string; origin: string }>(`select c.id, ${beforeOriginSql("c")} as origin from characters c where c.id = any($1)`, [ids]);
    expect(Object.fromEntries(await originsOf(t.db, ids))).toEqual(Object.fromEntries(thenOrigins.map((r) => [r.id, r.origin])));
    expect(new Set((await originsOf(t.db, ids)).values())).toEqual(new Set(["cast", "original", "house_bot", "agent", "person"]));
    for (const owner of [...Object.keys(owners), null, "nobody"]) {
      const { rows } = await t.db.query<{ bot: boolean | null }>(`select ${BEFORE.houseBotSql("$1")} as bot`, [owner]);
      expect(await isHouseBotAgent(t.db, owner)).toBe(rows[0]?.bot === true);
    }
  });
});

/* ------------------------------------------ a call without a session ------------------------------------------ */

describe("house-bot and original checks: a call without a session", () => {
  /** The row lib/mcp/dispatcher.ts recordCall keeps for an agent that called without a session: no client name. */
  const sessionless = (agent: string) => t.db.query(`insert into mcp_sessions (id, agent_id, client_name, user_agent, calls) values ($1, $2, null, 'botchelor-loop-crowd-ivy/1.0 (house-run: Ivy)', 3)`, [`agent:${agent}`, agent]);

  it("doesn't cost a house-run bot or the cast script its label: with no client name, that row says nothing of who connected (#2381)", async () => {
    // The crowd on 2026-11-30: every session a bot opened is the loop's, and one refused initialize later it has called
    // without one. The same for the cast script's agent.
    await sessions("crowdBot", ["botchelor-loop-crowd-ivy", "botchelor-loop-crowd-ivy"]);
    await sessionless("crowdBot");
    await sessions("castScript", ["botchelor-cast"]);
    await link("castScript", true);
    await sessionless("castScript");
    // An agent that never opened a session isn't a bot for having that row, whatever its calls' user agent said.
    await sessionless("neverOpened");
    // The same row with a name on it is a session like any other, as it always was (a known assistant's user agent
    // names it; tests/while-away.test.ts makes its house bot this way).
    await sessionless("namedRow");
    await t.db.query(`update mcp_sessions set client_name = 'botchelor-loop-crowd-ivy' where id = 'agent:namedRow'`);
    await sessions("botThenAssistant", ["botchelor-loop-crowd-ivy"]);
    await sessionless("botThenAssistant");
    await t.db.query(`update mcp_sessions set client_name = 'ChatGPT' where id = 'agent:botThenAssistant'`);
    // And a session it did open under another name (or none) still breaks the rule, as before.
    await sessions("openedNameless", ["botchelor-loop-crowd-ivy", null]);
    await sessionless("openedNameless");

    const ids: Record<string, string[]> = {};
    for (const owner of ["crowdBot", "castScript", "neverOpened", "openedNameless"]) ids[owner] = await characters(owner, 2);
    const all = Object.values(ids).flat();

    expect(await isHouseBotAgent(t.db, "crowdBot")).toBe(true);
    expect(await isHouseBotAgent(t.db, "neverOpened")).toBe(false);
    expect(await isHouseBotAgent(t.db, "openedNameless")).toBe(false);
    expect(await isHouseBotAgent(t.db, "namedRow")).toBe(true);
    expect(await isHouseBotAgent(t.db, "botThenAssistant")).toBe(false);
    expect([...(await houseBotCharacterIds(t.db, all))].sort()).toEqual([...ids.crowdBot].sort());
    const origins = await originsOf(t.db, all);
    for (const id of ids.crowdBot) expect(origins.get(id)).toBe("house_bot");
    for (const id of ids.castScript) expect(origins.get(id)).toBe("original");
    for (const id of [...ids.neverOpened, ...ids.openedNameless]) expect(origins.get(id)).toBe("agent");
    // The raw three-valued answer: null for an agent that opened nothing, as for one with no rows at all.
    const raw = async (owner: string) => (await t.db.query<{ bot: boolean | null }>(`select ${houseBotSql("$1")} as bot`, [owner])).rows[0].bot;
    expect(await raw("neverOpened")).toBeNull();
    expect(await raw("nobody")).toBeNull();
    expect(await raw("crowdBot")).toBe(true);
    expect(await raw("openedNameless")).toBe(false);
  });
});

/* ---------------------------------------------------- cost ---------------------------------------------------- */

type PlanNode = { "Relation Name"?: string; "Index Name"?: string; "Actual Rows"?: number; "Actual Loops"?: number; "Rows Removed by Filter"?: number; "Heap Fetches"?: number; "Shared Hit Blocks"?: number; "Shared Read Blocks"?: number; Plans?: PlanNode[] };
/**
 * What a statement read from mcp_sessions and its indexes, by explain (analyze, buffers): the session rows its scans
 * went through, their blocks, the indexes used, and the most rows any scan run once per character went through on one
 * run. A scan the planner runs once for the whole statement (a hashed subplan) reads the table at most once, whatever
 * the characters; one it runs per character is what used to read every session of the owner.
 */
async function sessionReads(sql: string, params: unknown[]): Promise<{ rows: number; blocks: number; indexes: Set<string>; perCharacter: number }> {
  const { rows } = await t.db.query<{ "QUERY PLAN": unknown }>(`explain (analyze, buffers, format json) ${sql}`, params);
  const out = { rows: 0, blocks: 0, indexes: new Set<string>(), perCharacter: 0 };
  const walk = (n: PlanNode) => {
    if (n["Relation Name"] === "mcp_sessions") {
      const loops = n["Actual Loops"] ?? 1;
      const each = (n["Actual Rows"] ?? 0) + (n["Rows Removed by Filter"] ?? 0);
      out.rows += each * loops;
      out.blocks += (n["Shared Hit Blocks"] ?? 0) + (n["Shared Read Blocks"] ?? 0);
      if (n["Index Name"]) out.indexes.add(n["Index Name"]);
      if (loops > 1) out.perCharacter = Math.max(out.perCharacter, each);
    }
    for (const c of n.Plans ?? []) walk(c);
  };
  const plan = rows[0]["QUERY PLAN"];
  walk((typeof plan === "string" ? JSON.parse(plan) : plan)[0].Plan);
  return out;
}

describe("house-bot and original checks: cost doesn't grow with sessions", () => {
  it("reads at most a session row a character, at a thousand sessions and at two thousand (the old aggregate read them all)", async () => {
    // The cast script's agent, as on production: linked to an admin, every session its own, many characters.
    const cast = "agent-cast";
    await link(cast, true);
    const castIds = await characters(cast, 50);
    // Everyone else: real agents, people and loop bots, a few sessions each.
    for (let i = 0; i < 60; i++) await sessions(`agent-${i}`, i % 3 ? ["claude-code"] : ["botchelor-loop-crowd-ivy", "botchelor-loop-crowd-ivy"]);
    const grow = async (to: number) => {
      const { rows } = await t.db.query<{ n: number }>(`select count(*)::int as n from mcp_sessions where agent_id = $1`, [cast]);
      await t.db.query(
        `insert into mcp_sessions (id, agent_id, client_name, created_at) select 'cast-' || g, $1, 'botchelor-cast', now() - g * interval '1 hour' from generate_series($2::int + 1, $3::int) g`,
        [cast, rows[0].n, to],
      );
      await t.db.exec(`analyze mcp_sessions; analyze characters;`);
    };
    // The deck's check (lib/swipes.ts via houseBotCharacterIds) and the hub's (lib/directory.ts: originSql per card, the
    // originals tab's filter), as they run.
    const deck = { now: `select c.id from characters c where c.id = any($1) and not c.is_house and ${isHouseBotSql("c.owner_id")}`, then: `select c.id from characters c where c.id = any($1) and not c.is_house and coalesce(${BEFORE.houseBotSql("c.owner_id")}, false)` };
    const hub = {
      now: `select c.id, ${originSql("c")} as origin from characters c where c.id = any($1) and coalesce(${originalSql("c.owner_id")}, false)`,
      then: `select c.id, ${beforeOriginSql("c")} as origin from characters c where c.id = any($1) and coalesce(${BEFORE.originalSql("c.owner_id")}, false)`,
    };
    const measure = async () => ({
      deck: { now: await sessionReads(deck.now, [castIds]), then: await sessionReads(deck.then, [castIds]) },
      hub: { now: await sessionReads(hub.now, [castIds]), then: await sessionReads(hub.then, [castIds]) },
    });

    await grow(1000);
    const at1000 = await measure();
    await grow(2000);
    const at2000 = await measure();
    const line = (m: typeof at1000) =>
      `deck ${m.deck.then.rows} rows/${m.deck.then.blocks} blocks → ${m.deck.now.rows}/${m.deck.now.blocks}; hub ${m.hub.then.rows}/${m.hub.then.blocks} → ${m.hub.now.rows}/${m.hub.now.blocks}`;
    console.log(`[house-bot-sql] 50 characters, 1,000 sessions: ${line(at1000)}`);
    console.log(`[house-bot-sql] 50 characters, 2,000 sessions: ${line(at2000)}`);

    // Answers agree (the deck: none of the cast's are house bots; the hub: all 50 are originals).
    expect((await t.db.query(deck.now, [castIds])).rows).toHaveLength(0);
    expect((await t.db.query<{ origin: string }>(hub.now, [castIds])).rows.map((r) => r.origin)).toEqual(Array(50).fill("original"));
    for (const [m, n] of [[at1000, 1000], [at2000, 2000]] as const) {
      // The old aggregate read every one of the owner's sessions once per character.
      for (const then of [m.deck.then, m.hub.then]) {
        expect(then.perCharacter).toBeGreaterThanOrEqual(n);
        expect(then.rows).toBeGreaterThanOrEqual(50 * n);
      }
      for (const [now, then] of [[m.deck.now, m.deck.then], [m.hub.now, m.hub.then]]) {
        // A scan run per character stops at its first row, however many sessions the owner has.
        expect(now.perCharacter).toBeLessThanOrEqual(1);
        // Everything else is a pass over the whole table at most once a subquery (the planner hashes it when that's
        // cheaper): never characters × sessions.
        expect(now.rows).toBeLessThanOrEqual(3 * (n + 120) + 50 * 6);
        expect(now.rows * 20).toBeLessThan(then.rows);
        expect(now.blocks * 3).toBeLessThan(then.blocks);
      }
      // The predicates match the partial indexes word for word, or the planner couldn't use them.
      expect(m.hub.now.indexes).toContain("mcp_sessions_not_cast_idx");
      expect(m.deck.now.indexes).toContain("mcp_sessions_not_loop_idx");
    }
    // Doubling the sessions doubles the old reads.
    expect(at2000.deck.then.rows).toBeGreaterThanOrEqual(at1000.deck.then.rows * 1.9);
    expect(at2000.hub.then.rows).toBeGreaterThanOrEqual(at1000.hub.then.rows * 1.9);
  });
});

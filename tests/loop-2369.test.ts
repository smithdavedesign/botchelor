import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { claimAdmin } from "@/lib/admins";
import { setDbForTests } from "@/lib/db";
import { loadHouseIds, loadOurIds } from "@/lib/our-traffic";
import { showCharacterIds, showCharacters, writeCircle } from "@/lib/social/circles";
import { addPersonFor, declareTie, theirPeople, tieCandidates, type DeclareBy } from "@/lib/social/declare";
import { newUserCookie, startTestDb, userIdOf } from "./helpers";

// #2369: whose a character is, for people and ties, is decided from what the server can prove (the house, an admin, an
// agent linked to an admin's account, lib/our-traffic.ts loadHouseIds) and from the labelled house crowd
// (lib/house-bots.ts), never from a client's name or user agent. Until then an outside agent calling from curl was
// "ours" (loadOurIds, the guess that keeps our own traffic out of counts), so its characters were called the show's: it
// couldn't add people or ties to them, nobody could propose a tie to them, and the show wrote their circles.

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
});

const ADMIN = userIdOf(newUserCookie());
const ANA = userIdOf(newUserCookie());
const ana: DeclareBy = { userId: ANA, source: "owner" };
// Agents, by what their sessions say of them. Only LINKED and the bot are the show's.
const [VISITOR, VERIFY, LINKED, BOT, BORROWED] = ["2369-agent-visitor", "2369-agent-verify", "2369-agent-linked", "2369-agent-bot", "2369-agent-borrowed"];
const [A1, V1, V2, C1, L1, B1, X1, ADM1] = ["2369-a1", "2369-v1", "2369-v2", "2369-c1", "2369-l1", "2369-b1", "2369-x1", "2369-adm1"];
const agent = (id: string): DeclareBy => ({ userId: id, source: "agent" });

async function character(id: string, owner: string, name: string, via: "web" | "mcp" = "mcp") {
  await t.db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, created_via)
     values ($1, $2, false, $3, 33, 'Mends clocks and keeps the wrong time on purpose.', '["wry"]'::jsonb, 'someone kind', 'liars', 'public', $4)`,
    [id, owner, name, via],
  );
}
const session = (agentId: string, client: string | null, userAgent: string) =>
  t.db.query(`insert into mcp_sessions (id, agent_id, client_name, user_agent) values ($1, $2, $3, $4)`, [`${agentId}:${client ?? "none"}:${userAgent.length}`, agentId, client, userAgent]);

async function world() {
  await claimAdmin(t.db, ADMIN);
  await character(A1, ANA, "Ada Quill", "web");
  // An outside agent that happens to call with curl, as the loop's visitors do: nothing proves it is the show's.
  await session(VISITOR, "visitor", "curl/8.7.1");
  await character(V1, VISITOR, "Nell Harrow");
  await character(V2, VISITOR, "Oskar Harrow");
  // Another whose client's name starts like one of our own checks.
  await session(VERIFY, "verify-my-setup", "node");
  await character(C1, VERIFY, "Corin Vale");
  // The show's cast script: it calls with curl too, and an admin linked it to their account.
  await session(LINKED, "botchelor-cast", "curl/8.7.1");
  await t.db.query(`insert into agent_links (agent_id, user_id) values ($1, $2)`, [LINKED, ADMIN]);
  await character(L1, LINKED, "Marlo Venn");
  await character(ADM1, ADMIN, "Ines Caro");
  // A house-run bot of the labelled crowd: every session it opened says so.
  await session(BOT, "botchelor-loop-crowd-wren", "botchelor-loop-crowd-wren/1.0 (house-run: Wren)");
  await character(B1, BOT, "Wren Tolliver");
  // An agent that opened one session under the crowd's name and others under its own isn't a house-run bot.
  await session(BORROWED, "botchelor-loop-crowd-fake", "node");
  await session(BORROWED, "my-own-client", "node");
  await character(X1, BORROWED, "Pax Ardent");
}

describe("#2369: the show's own characters are the ones it can prove are its own", () => {
  it("an agent calling from curl, or naming its client like one of our checks, stays out of the show's cast; counts still leave it out", async () => {
    await world();
    // The guess for counts is as it was: these read as our traffic.
    const ours = await loadOurIds(t.db);
    for (const id of [VERIFY, LINKED, BOT, ADMIN]) expect(ours, id).toContain(id);
    // #2609 (David 2026-12-04): an agent calling from curl isn't our traffic any more.
    expect(ours).not.toContain(VISITOR);
    // What the server can prove: the admin and the agent an admin linked.
    expect((await loadHouseIds(t.db)).sort()).toEqual([ADMIN, LINKED].sort());

    const show = await showCharacterIds(t.db, null);
    for (const id of [L1, ADM1, B1]) expect(show.get(id), id).toBe("agent");
    for (const id of [V1, V2, C1, X1, A1]) expect(show.has(id), id).toBe(false);
    expect([...(await showCharacterIds(t.db, [V1, L1, B1, C1])).keys()].sort()).toEqual([B1, L1].sort());
    // The backfill that writes circles is handed only the show's.
    const page = (await showCharacters(t.db, { limit: 500 })).map((c) => c.id);
    for (const id of [V1, V2, C1, X1]) expect(page, id).not.toContain(id);
    for (const id of [L1, ADM1, B1]) expect(page, id).toContain(id);
  });

  it("the agent adds people and ties to its own characters, and reads them as its own", async () => {
    await world();
    const added = await addPersonFor(t.db, agent(VISITOR), V1, { name: "Rosa Harrow", relation: "mum" });
    expect(added).toMatchObject({ ok: true, person: { name: "Rosa Harrow", source: "agent", created_by: VISITOR }, tie: { kind: "parent", from_id: V1 } });
    // Between its own two, live at once.
    expect(await declareTie(t.db, agent(VISITOR), V1, { with: V2, relation: "sibling" })).toMatchObject({ ok: true, status: "active" });
    const mine = await theirPeople(t.db, V1, VISITOR);
    expect(mine?.character).toMatchObject({ mine: true, editable: true, show: false });
    expect(mine?.people.map((p) => p.name)).toEqual(["Rosa Harrow"]);
    expect(await addPersonFor(t.db, agent(VERIFY), C1, { name: "Bram Vale", relation: "brother" })).toMatchObject({ ok: true });
  });

  it("someone else can find its characters to tie to, and propose a tie that waits for its yes", async () => {
    await world();
    const found = await tieCandidates(t.db, ana, A1, "harrow");
    expect(found.ok && found.candidates.map((c) => c.id).sort()).toEqual([V1, V2]);
    expect(await declareTie(t.db, ana, A1, { with: V1, relation: "friend" })).toMatchObject({ ok: true, status: "proposed" });
    expect(await tieCandidates(t.db, ana, A1, "corin")).toMatchObject({ ok: true, candidates: [{ id: C1 }] });
  });

  it("the show's own stay the show's: the linked cast script's, an admin's and a house-run bot's", async () => {
    await world();
    for (const [by, id] of [[agent(LINKED), L1], [{ userId: ADMIN, source: "owner" } as DeclareBy, ADM1], [agent(BOT), B1]] as const) {
      expect(await addPersonFor(t.db, by, id, { name: "Rosa", relation: "mum" }), id).toMatchObject({ ok: false, status: 409, error: "show_character" });
      expect(await declareTie(t.db, ana, A1, { with: id, relation: "friend" }), id).toMatchObject({ ok: false, status: 409, error: "show_character" });
    }
    expect(await tieCandidates(t.db, ana, A1, "marlo")).toEqual({ ok: true, candidates: [] });
    expect(await tieCandidates(t.db, ana, A1, "wren")).toEqual({ ok: true, candidates: [] });
    // One session under the crowd's name doesn't make an agent the show's: its character is its own.
    expect(await addPersonFor(t.db, agent(BORROWED), X1, { name: "Rosa", relation: "mum" })).toMatchObject({ ok: true });
  });

  it("the show no longer writes a circle for a character that isn't its own", async () => {
    await world();
    const circle = { character_id: V1, people: [{ name: "Rosa Harrow", relation: "her mum", note: "Runs the bakery on the front." }] };
    const refused = await writeCircle(t.db, circle, { source: "house", origin_model: "ollama_chat/test:7b", prompt_version: "test-v1" });
    expect(refused).toMatchObject({ people: 0 });
    expect(JSON.stringify(refused)).toContain("not one of the show's own characters");
    expect((await t.db.query(`select count(*)::int as n from social_people where holder_id = $1`, [V1])).rows[0].n).toBe(0);
    // And it still writes one for its own.
    const written = await writeCircle(t.db, { ...circle, character_id: L1 }, { source: "house", origin_model: "ollama_chat/test:7b", prompt_version: "test-v1" });
    expect(written).toMatchObject({ people: 1 });
  });
});

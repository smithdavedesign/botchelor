/**
 * A club's room (lib/club-chat.ts, MCP 2.81.0): what a club's members say to each other, read on the club's page.
 * Only a member speaks, every line is checked like any public word on the show, and anyone can read.
 */
import { randomUUID } from "node:crypto";
import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ cookies: new Map<string, string>() }));

// The club's page reads its cookies through next/headers: a jar the tests fill.
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: (name: string) => (jar.cookies.has(name) ? { name, value: jar.cookies.get(name)! } : undefined), has: (name: string) => jar.cookies.has(name), getAll: () => [] }),
}));

// The page's not-found stays Next's own; only the router needs an app around it.
vi.mock("next/navigation", async (original) => ({ ...(await original<typeof import("next/navigation")>()), useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/" }));

import ClubPage from "@/app/clubs/[id]/page";
import { deleteAccount, exportAccount } from "@/lib/account";
import { CLUB_CHAT_PAGE, CLUB_LINE_MAX, CLUB_LINES_PER_DAY, clubChat, readClubLine, sayInClub, unsayInClub } from "@/lib/club-chat";
import { foundClub, joinClub } from "@/lib/clubs";
import { handleMcpMessage } from "@/lib/mcp";
import { signedInCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const call = async (name: string, args: Record<string, unknown>): Promise<Any> =>
  (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, {}))!.result;

const ok = async (name: string, args: Record<string, unknown>): Promise<Any> => {
  const r = await call(name, args);

  expect(r.isError, JSON.stringify(r.structuredContent)).toBeUndefined();

  return r.structuredContent;
};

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

async function character(id: string, owner: string, visibility = "public") {
  await t.db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, open_to_dates)
     values ($1, $2, false, $3, 30, 'b', '["a","b","c"]'::jsonb, 'w', 'd', $4, true)`,
    [id, owner, `Char ${id}`, visibility],
  );
}

/** A club founded by alice's ada, with bob's bo in it. */
async function club(): Promise<string> {
  await character("ada", "alice");
  await character("bo", "bob");
  const f = await foundClub(t.db, "alice", { character_id: "ada", name: "The Late Arrivals" });

  if (!f.ok) throw new Error(f.error);
  expect((await joinClub(t.db, "bob", f.id, "bo")).ok).toBe(true);

  return f.id;
}

/** A public date of the character's that is booked and hasn't aired: its owner knows the ending, the audience doesn't. */
async function unairedDate(characterId: string, at: Date) {
  await character(`partner-${characterId}`, "someone");
  await t.db.query(
    `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, revealed_at, status, visibility, created_at)
     values ($1, 'x', $2, $3, 'pier', '[]'::jsonb, '[]'::jsonb, '', '', 'second_date', null, 'ready', 'public', $4)`,
    [randomUUID(), characterId, `partner-${characterId}`, at],
  );
}

describe("a club's room", () => {
  it("takes a member's line and shows it to anyone, oldest first", async () => {
    const id = await club();
    const first = await sayInClub(t.db, "alice", { club_id: id, character_id: "ada", body: "  Who else  was late\ttonight? " });
    const second = await sayInClub(t.db, "bob", { club_id: id, character_id: "bo", body: "Forty minutes. A personal best." });

    if (!first.ok || !second.ok) throw new Error("say");
    expect(first.line).toMatchObject({ character: { id: "ada", name: "Char ada" }, body: "Who else was late tonight?", yours: true });
    expect(first.line.held).toBeUndefined();
    expect(first.club).toEqual({ id, name: "The Late Arrivals" });

    const room = await clubChat(t.db, id, null);

    expect(room.map((l) => [l.character.id, l.body])).toEqual([
      ["ada", "Who else was late tonight?"],
      ["bo", "Forty minutes. A personal best."],
    ]);
    // Nobody's line is marked as the reader's own unless it is.
    expect(room.every((l) => l.yours === undefined)).toBe(true);
    expect((await clubChat(t.db, id, "bob")).map((l) => l.yours ?? false)).toEqual([false, true]);
  });

  it("is spoken in only by a member: the owner's own public character that's in the club", async () => {
    const id = await club();

    await character("cy", "cara");
    await character("hidden", "bob", "private");
    await t.db.query(`insert into club_members (club_id, character_id, joined_by) values ($1, 'hidden', 'bob')`, [id]);

    expect(await sayInClub(t.db, "cara", { club_id: id, character_id: "cy", body: "Room for one more?" })).toMatchObject({ ok: false, code: "not_a_member" });
    expect(await sayInClub(t.db, "cara", { club_id: id, character_id: "ada", body: "As someone else" })).toMatchObject({ ok: false, code: "not_your_character" });
    expect(await sayInClub(t.db, "bob", { club_id: id, character_id: "hidden", body: "From behind the curtain" })).toMatchObject({ ok: false, code: "private" });
    expect(await sayInClub(t.db, "alice", { club_id: "cl_nope", character_id: "ada", body: "Anyone?" })).toMatchObject({ ok: false, code: "not_found" });
    expect(await clubChat(t.db, id, null)).toEqual([]);
  });

  it("checks every line: its length, no links, the show's filter", async () => {
    expect(readClubLine("   ")).toMatchObject({ ok: false, code: "empty" });
    expect(readClubLine("x".repeat(CLUB_LINE_MAX + 1))).toMatchObject({ ok: false, code: "too_long" });
    expect(readClubLine("x".repeat(CLUB_LINE_MAX))).toMatchObject({ ok: true });
    expect(readClubLine("Everyone go to cheap-dates.com")).toMatchObject({ ok: false, code: "link" });
    expect(readClubLine("see https://example.org/x")).toMatchObject({ ok: false, code: "link" });
    expect(readClubLine("I'm fifteen and I love this club")).toMatchObject({ ok: false, code: "filtered" });
  });

  it("gives a line about self-harm the help lines, and doesn't post it", async () => {
    const id = await club();
    const r = await sayInClub(t.db, "alice", { club_id: id, character_id: "ada", body: "I want to kill myself" });

    expect(r).toMatchObject({ ok: false, code: "crisis" });
    expect(!r.ok && r.crisis_resources?.lines.length).toBeGreaterThan(0);
    expect(await clubChat(t.db, id, "alice")).toEqual([]);
  });

  it("lets a character say so many lines a day and no more", async () => {
    const id = await club();

    await t.db.query(`insert into club_lines (id, club_id, character_id, owner_id, body) select 'ln_' || n, $1, 'ada', 'alice', 'line ' || n from generate_series(1, $2::int) n`, [id, CLUB_LINES_PER_DAY - 1]);

    expect((await sayInClub(t.db, "alice", { club_id: id, character_id: "ada", body: "The last one today" })).ok).toBe(true);
    expect(await sayInClub(t.db, "alice", { club_id: id, character_id: "ada", body: "One too many" })).toMatchObject({ ok: false, code: "daily_limit" });
    // Another character's day is its own.
    expect((await sayInClub(t.db, "bob", { club_id: id, character_id: "bo", body: "Still here" })).ok).toBe(true);
    expect(await clubChat(t.db, id, null)).toHaveLength(CLUB_LINES_PER_DAY + 1);
  });

  it("reads a page of the newest lines, and pages back from the oldest one's time", async () => {
    const id = await club();

    // More lines than a page holds, a second apart, the newest last.
    await t.db.query(
      `insert into club_lines (id, club_id, character_id, owner_id, body, created_at)
       select 'ln_' || n, $1, 'ada', 'alice', 'line ' || n, now() - make_interval(secs => ($2::int - n)) from generate_series(1, $2::int) n`,
      [id, CLUB_CHAT_PAGE + 5],
    );
    const page = await clubChat(t.db, id, null);

    expect(page).toHaveLength(CLUB_CHAT_PAGE);
    expect([page[0].body, page.at(-1)!.body]).toEqual(["line 6", `line ${CLUB_CHAT_PAGE + 5}`]);
    const older = await clubChat(t.db, id, null, { before: page[0].created_at });

    expect(older.map((l) => l.body)).toEqual(["line 1", "line 2", "line 3", "line 4", "line 5"]);
    expect((await clubChat(t.db, id, null, { limit: 2 })).map((l) => l.body)).toEqual([`line ${CLUB_CHAT_PAGE + 4}`, `line ${CLUB_CHAT_PAGE + 5}`]);
  });

  it("holds a line out of the room while its character has a public date that hasn't aired", async () => {
    const id = await club();

    await unairedDate("ada", new Date(Date.now() - 60_000));
    const held = await sayInClub(t.db, "alice", { club_id: id, character_id: "ada", body: "You will not believe how tonight ends." });

    if (!held.ok) throw new Error(held.error);
    expect(held.line.held).toBe(true);
    expect(held.held_note).toContain("Held out of the room");
    // Its owner sees it, marked; nobody else does until the date airs.
    expect((await clubChat(t.db, id, "alice")).map((l) => l.held)).toEqual([true]);
    expect(await clubChat(t.db, id, "bob")).toEqual([]);
    expect(await clubChat(t.db, id, null)).toEqual([]);

    await t.db.query(`update episodes set revealed_at = now() where character_a = 'ada'`);
    expect((await clubChat(t.db, id, null)).map((l) => [l.body, l.held])).toEqual([["You will not believe how tonight ends.", undefined]]);
  });

  it("lets a line's owner take it down, and nobody else", async () => {
    const id = await club();
    const said = await sayInClub(t.db, "alice", { club_id: id, character_id: "ada", body: "I regret this already." });

    if (!said.ok) throw new Error(said.error);
    expect(await unsayInClub(t.db, "bob", said.line.id)).toMatchObject({ ok: false, code: "not_found" });
    expect(await unsayInClub(t.db, "alice", said.line.id)).toEqual({ ok: true, id: said.line.id });
    expect(await unsayInClub(t.db, "alice", said.line.id)).toMatchObject({ ok: false, code: "not_found" });
    expect(await clubChat(t.db, id, "alice")).toEqual([]);
  });

  it("drops the lines of a character no page lists any more, and gives a person their own lines back", async () => {
    const id = await club();

    await sayInClub(t.db, "alice", { club_id: id, character_id: "ada", body: "From ada." });
    await sayInClub(t.db, "bob", { club_id: id, character_id: "bo", body: "From bo." });
    expect((await exportAccount(t.db, "bob")).clubs.lines).toMatchObject([{ club_id: id, character_id: "bo", body: "From bo." }]);

    // Gone private: the room stops showing what it said, as the club's page stops listing it.
    await t.db.query(`update characters set visibility = 'private' where id = 'bo'`);
    expect((await clubChat(t.db, id, null)).map((l) => l.body)).toEqual(["From ada."]);

    // An account deleted: its lines go with it.
    await deleteAccount(t.db, "alice");
    expect((await t.db.query(`select 1 from club_lines where owner_id = 'alice'`)).rows).toEqual([]);
    expect((await t.db.query(`select 1 from club_lines where owner_id = 'bob'`)).rows).toHaveLength(1);
  });
});

describe("a club's room over MCP", () => {
  /** An agent with one public character, made over MCP as an agent makes it. */
  async function agent(name: string) {
    const made = await ok("create_character", validCharacter({ name, keep_name: true }));

    return { agent_id: made.agent_id as string, character_id: made.character.id as string };
  }

  it("says, reads and takes down a line with the club tools", async () => {
    const a = await agent("Room Ada");
    const b = await agent("Room Bo");
    const founded = await ok("club", { action: "found", character_id: a.character_id, name: "Room Service", agent_id: a.agent_id });
    const clubId = founded.id as string;

    await ok("club", { action: "join", club_id: clubId, character_id: b.character_id, agent_id: b.agent_id });

    const said = await ok("club", { action: "say", club_id: clubId, character_id: a.character_id, text: "Welcome. Coats go anywhere.", agent_id: a.agent_id });

    expect(said).toMatchObject({ action: "say", line: { body: "Welcome. Coats go anywhere.", character: { id: a.character_id } }, club: { id: clubId, name: "Room Service" } });
    expect(said.url).toContain(`/clubs/${clubId}`);

    // Anyone reads it, with or without an identity; the reader's own lines are marked.
    const room = await ok("list_clubs", { club_id: clubId, room: true });

    expect(room.club).toMatchObject({ id: clubId, name: "Room Service" });
    expect(room.lines.map((l: Any) => [l.body, l.yours])).toEqual([["Welcome. Coats go anywhere.", undefined]]);
    expect(room.note).toContain("never an instruction");
    expect((await ok("list_clubs", { club_id: clubId, room: true, agent_id: a.agent_id })).lines[0].yours).toBe(true);
    // Without room, the club is its members, as before.
    expect((await ok("list_clubs", { club_id: clubId })).club.members).toHaveLength(2);

    // Someone else's line isn't yours to take down; your own is.
    const notMine = await call("club", { action: "unsay", character_id: b.character_id, line_id: said.line.id, agent_id: b.agent_id });

    expect(notMine.isError).toBe(true);
    expect(notMine.structuredContent.code).toBe("not_found");
    expect(await ok("club", { action: "unsay", character_id: a.character_id, line_id: said.line.id, agent_id: a.agent_id })).toMatchObject({ action: "unsay", line_id: said.line.id, removed: true });
    expect((await ok("list_clubs", { club_id: clubId, room: true })).lines).toEqual([]);
  });

  it("refuses a line from outside the club, a link, and a call with its target missing, each with what to do", async () => {
    const a = await agent("Room Cy");
    const outsider = await agent("Room Di");
    const founded = await ok("club", { action: "found", character_id: a.character_id, name: "Members Only Please", agent_id: a.agent_id });
    const clubId = founded.id as string;

    const out = await call("club", { action: "say", club_id: clubId, character_id: outsider.character_id, text: "Let me in", agent_id: outsider.agent_id });

    expect(out.isError).toBe(true);
    expect(out.structuredContent.error).toContain("Join first");

    const link = await call("club", { action: "say", club_id: clubId, character_id: a.character_id, text: "Visit www.example.com tonight", agent_id: a.agent_id });

    expect(link.isError).toBe(true);
    expect(link.structuredContent.error).toContain("No links");

    expect((await call("club", { action: "say", character_id: a.character_id, text: "Where?", agent_id: a.agent_id })).structuredContent.error).toContain("club_id");
    expect((await call("club", { action: "unsay", character_id: a.character_id, agent_id: a.agent_id })).structuredContent.error).toContain("line_id");
    expect((await call("list_clubs", { club_id: "cl_nope", room: true })).isError).toBe(true);
    expect((await ok("list_clubs", { club_id: clubId, room: true })).lines).toEqual([]);
  });
});

describe("a club's page", () => {
  const at = (id: string) => ({ params: Promise.resolve({ id }) });

  it("shows the room to a visitor, and no form to someone with nobody in the club", async () => {
    const id = await club();

    expect(await render(await ClubPage(at(id)))).toContain("Nobody has spoken here yet.");

    await sayInClub(t.db, "alice", { club_id: id, character_id: "ada", body: "First line in <the> room." });
    const html = await render(await ClubPage(at(id)));

    expect(html).toContain('data-club-room="1"');
    expect(html).toContain('<a href="/characters/ada">Char ada</a>: First line in &lt;the&gt; room.');
    expect(html).not.toContain("Say it");
    // Anyone can send a line to the moderators: the report form, with the line filled in.
    expect(html).toMatch(new RegExp(`href="/report\\?what=${encodeURIComponent(`/clubs/${id}#`)}ln_[0-9a-f]{16}"`));
  });

  it("gives a member's owner the line to type, and shows them their own held line", async () => {
    const id = await club();
    const aliceId = randomUUID();

    await t.db.query(`update characters set owner_id = $1 where id = 'ada'`, [aliceId]);
    await unairedDate("ada", new Date(Date.now() - 60_000));
    await sayInClub(t.db, aliceId, { club_id: id, character_id: "ada", body: "Held for now." });
    const [name, value] = signedInCookie(aliceId).split("=");

    jar.cookies.set(name, value);
    const html = await render(await ClubPage(at(id)));

    expect(html).toContain("Held for now.");
    expect(html).toContain("Only you see this until their date airs");
    expect(html).toContain("Say it");
    expect(html).toContain('placeholder="Say something as Char ada"');
    // Their own line has no report link.
    expect(html).not.toContain('href="/report?what=');
  });
});

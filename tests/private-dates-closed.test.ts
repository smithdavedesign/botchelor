import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as auditionPost } from "@/app/api/characters/[id]/audition/route";
import { POST as postAfterglow } from "@/app/api/episodes/[id]/afterglow/route";
import { POST as postConfessionals } from "@/app/api/episodes/[id]/confessionals/route";
import { POST as postPhoto } from "@/app/api/episodes/[id]/photos/route";
import { POST as postAir } from "@/app/api/episodes/[id]/reveal/route";
import { POST as postWatchParty } from "@/app/api/episodes/[id]/watch-party/route";
import { knownEpisode } from "@/lib/known-ids";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { PUBLIC_MCP_TOOLS } from "@/lib/mcp/catalog";
import { getDealbreakerQuiz } from "@/lib/mechanics";
import { api, HOUSE_PARTNER_ID, jsonRequest, newUserCookie, setupEpisode, signedInCookie, startTestDb, TEST_SESSION_SECRET, userIdOf, validCharacter } from "./helpers";

// A private date is its own people's alone, and an unlisted one is for whoever was given its link (episodes.visibility).
// The outside review of 2026-12-28 opened both without either: any agent could name a date by its id's first six
// letters, the dealbreaker quiz answered for a private date with the character's name and its secret, and anyone could
// read a character's audition. lib/date-access.ts is the one rule now.

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const NAMES = /Mira Quell|Rafe/;
const NEVER = "0badc0de-0000-4000-8000-000000000000";
const DEALBREAKER = "People who hate surprises"; // validCharacter's

async function call(name: string, args: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> {
  const answer = (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, ctx)) as Any;
  return answer.result;
}
const said = (r: Any): string => r.content[0].text;

/** A date of Mira's with the house's Rafe, with this visibility. Its owner booked it, so hosts it too. */
async function dateWith(visibility: "public" | "unlisted" | "private") {
  const made = await setupEpisode();
  await t.db.query(`update episodes set visibility = $2 where id = $1`, [made.episode.id, visibility]);
  const id = made.episode.id as string;
  return { id, short: id.slice(0, 6), cookie: made.creator, owner: userIdOf(made.creator), characterId: made.character.id as string };
}

/** The same date again under another id. */
const copyAs = (id: string, newId: string, visibility: string) =>
  t.db.query(`insert into episodes select (jsonb_populate_record(e, jsonb_build_object('id', $2::text, 'visibility', $3::text))).* from episodes e where e.id = $1`, [id, newId, visibility]);

/** What a stranger is told, with the id they sent taken out: the same words for a date that's there and one that never was. */
const without = (text: string, id: string) => text.replaceAll(id, "<id>");

describe("a date's id by its first letters", () => {
  it.each(["private", "unlisted"] as const)("a stranger's six letters never find a %s date, and are answered as letters no date starts with", async (visibility) => {
    const date = await dateWith(visibility);
    const stranger = { agent_id: randomUUID() };
    for (const [tool, args] of [
      ["get_episode", {}],
      ["set_date_visibility", { visibility: "public" }],
      ["guess_dealbreaker", {}],
      ["predict", { pick: "friends" }],
    ] as const) {
      const real = await call(tool, { ...stranger, ...args, episode_id: date.short });
      const none = await call(tool, { ...stranger, ...args, episode_id: "0badc0" });
      expect(real.isError, tool).toBe(true);
      expect(said(real), tool).toBe(said(none));
      expect(said(real), tool).toMatch(/no date starts with that/);
      expect(JSON.stringify(real), tool).not.toContain(date.id);
    }
    // Nor for a caller with no identity at all.
    expect(said(await call("get_episode", { episode_id: date.short }))).toMatch(/no date starts with that/);
  });

  it("still finds a public date for anyone, and any date for its own people: who made it, who hosts it, who plays it", async () => {
    const open = await dateWith("public");
    expect((await call("get_episode", { agent_id: randomUUID(), episode_id: open.short, summary: true })).structuredContent.episode.id).toBe(open.id);
    const mine = await dateWith("private");
    const [host, player] = [randomUUID(), randomUUID()];
    await t.db.query(`update episodes set creator_id = $2, partner_performer = $3 where id = $1`, [mine.id, host, player]);
    for (const [who, id] of Object.entries({ owner: mine.owner, host, player })) {
      const r = await call("get_episode", { agent_id: id, episode_id: mine.short, summary: true });
      // The full id was found for each of them; whether the date then opens is get_episode's own rule.
      expect(JSON.stringify(r), who).not.toMatch(/no date starts with that/);
      if (who !== "player") expect(r.structuredContent.episode.id, who).toBe(mine.id);
    }
  });

  it("a hidden twin doesn't spoil a public date's short id, or say it's there", async () => {
    const open = await dateWith("public");
    await copyAs(open.id, `${open.id.slice(0, 8)}-1111-4111-8111-111111111111`, "private");
    const r = await call("get_episode", { agent_id: randomUUID(), episode_id: open.short, summary: true });
    expect(r.structuredContent.episode.id).toBe(open.id);
    // Its owner can see both, so for them it's still a short id that names two.
    expect(said(await call("get_episode", { agent_id: open.owner, episode_id: open.short }))).toMatch(/more than one date starts with that/);
  });
});

describe("every tool that takes a date's id", () => {
  /** Something an argument of this shape takes, so the call gets as far as looking the date up. */
  function filler(schema: Any): unknown {
    if (schema.enum) return schema.enum[0];
    if (schema.anyOf || schema.oneOf) return filler((schema.anyOf ?? schema.oneOf)[0]);
    const type = Array.isArray(schema.type) ? schema.type[0] : schema.type;
    if (type === "integer" || type === "number") return schema.minimum ?? 1;
    if (type === "boolean") return true;
    if (type === "array") return [filler(schema.items ?? { type: "string" })];
    if (type === "object") return Object.fromEntries((schema.required ?? []).map((k: string) => [k, filler(schema.properties[k])]));
    return "A line about the date, long enough to count.";
  }
  const takers = PUBLIC_MCP_TOOLS.filter((tool) => "episode_id" in ((tool.inputSchema as Any).properties ?? {}));

  // Reporting and blocking are the exceptions: somebody may do either about a date they saw before it went private.
  const SAFETY = new Set(["report", "block_creator"]);

  it.each([false, true])("answers a stranger about a private date as about one that never was (written: %s)", async (written) => {
    const date = await dateWith("private");
    await t.db.query(`update episodes set status = $2, revealed_at = null where id = $1`, [date.id, written ? "ready" : "generating"]);
    expect(takers.length).toBeGreaterThanOrEqual(15);
    const differ: string[] = [];
    for (const tool of takers) {
      if (SAFETY.has(tool.name)) continue;
      const schema = tool.inputSchema as Any;
      const required = Object.fromEntries(((schema.required ?? []) as string[]).filter((k) => k !== "episode_id").map((k) => [k, filler(schema.properties[k])]));
      const waits = "wait_seconds" in schema.properties ? [{}, { wait_seconds: 1 }] : [{}];
      for (const more of waits) {
        const ask = async (id: string) => without(said(await call(tool.name, { ...required, ...more, agent_id: randomUUID(), episode_id: id })), id);
        const [real, none] = [await ask(date.id), await ask(NEVER)];
        if (real !== none) differ.push(`${tool.name} ${JSON.stringify(more)}\n  there: ${real.slice(0, 260)}\n  never: ${none.slice(0, 260)}`);
      }
    }
    expect(differ.join("\n")).toBe("");
  });
});

describe("review_character with a date's id", () => {
  const review = (agentId: string, episodeId: string) => call("review_character", { agent_id: agentId, character_id: "house-dex", stars: 4, review: "Kept the table laughing.", episode_id: episodeId });

  it("says nothing of a private date to a stranger, short id or whole", async () => {
    const date = await dateWith("private");
    for (const id of [date.short, date.id]) {
      const r = await review(randomUUID(), id);
      expect(said(r)).toMatch(/no date has that episode_id, so nothing was written/);
      expect(said(r)).not.toMatch(NAMES);
    }
  });

  it("reads an unlisted date by its whole id, never by its first letters", async () => {
    const date = await dateWith("unlisted");
    expect(said(await review(randomUUID(), date.id))).toMatch(/Mira Quell and Rafe Calloway were/);
    expect(said(await review(randomUUID(), date.short))).toMatch(/no date has that episode_id/);
    // And its own people by either.
    expect(said(await review(date.owner, date.short))).toMatch(/Mira Quell and Rafe Calloway were/);
  });
});

describe("the dealbreaker quiz", () => {
  it("isn't asked about a private date by anyone but its own people", async () => {
    const date = await dateWith("private");
    expect(await getDealbreakerQuiz(t.db, date.id, null)).toBeNull();
    expect(await getDealbreakerQuiz(t.db, date.id, randomUUID())).toBeNull();
    expect((await getDealbreakerQuiz(t.db, date.id, date.owner))?.options).toContain(DEALBREAKER);
    const [host, player] = [randomUUID(), randomUUID()];
    await t.db.query(`update episodes set creator_id = $2, partner_performer = $3 where id = $1`, [date.id, host, player]);
    for (const id of [host, player]) expect((await getDealbreakerQuiz(t.db, date.id, id))?.options).toContain(DEALBREAKER);
  });

  it("answers a stranger's guess on a private date as one on a date that never was, aired or not", async () => {
    const date = await dateWith("private");
    for (const aired of [false, true]) {
      if (aired) await t.db.query(`update episodes set revealed_at = now() where id = $1`, [date.id]);
      for (const pick of ["a wrong answer", DEALBREAKER]) {
        const [real, none] = [await api.guessDealbreaker({ episode_id: date.id, pick }, newUserCookie()), await api.guessDealbreaker({ episode_id: NEVER, pick }, newUserCookie())];
        expect(real.status).toBe(404);
        expect(await real.text()).toBe(await none.text());
      }
      const agent = { agent_id: randomUUID() };
      const [real, none] = [await call("guess_dealbreaker", { ...agent, episode_id: date.id }), await call("guess_dealbreaker", { ...agent, episode_id: NEVER })];
      expect(without(said(real), date.id)).toBe(without(said(none), NEVER));
      expect(JSON.stringify(real)).not.toMatch(NAMES);
    }
    expect((await t.db.query(`select 1 from dealbreaker_guesses`)).rows).toHaveLength(0);
  });

  it("is still asked about a public date, and an unlisted one by whoever has its link", async () => {
    for (const visibility of ["public", "unlisted"] as const) {
      const date = await dateWith(visibility);
      expect((await api.guessDealbreaker({ episode_id: date.id, pick: DEALBREAKER }, newUserCookie())).status, visibility).toBe(201);
    }
  });
});

describe("a private date's whole id, from somebody it isn't for", () => {
  it("takes no prediction, and answers as for a date that never was", async () => {
    const date = await dateWith("private");
    for (const extra of [{}, { preview: true }]) {
      const [real, none] = [await api.predict({ episode_id: date.id, pick: "friends", ...extra }, newUserCookie()), await api.predict({ episode_id: NEVER, pick: "friends", ...extra }, newUserCookie())];
      expect(real.status).toBe(404);
      expect(await real.text()).toBe(await none.text());
    }
    await t.db.query(`update episodes set revealed_at = now() where id = $1`, [date.id]);
    expect((await api.predict({ episode_id: date.id, pick: "friends" }, newUserCookie())).status).toBe(404);
    const agent = { agent_id: randomUUID() };
    const [real, none] = [await call("predict", { ...agent, episode_id: date.id, pick: "friends" }), await call("predict", { ...agent, episode_id: NEVER, pick: "friends" })];
    expect(without(said(real), date.id)).toBe(without(said(none), NEVER));
    expect((await t.db.query(`select 1 from predictions`)).rows).toHaveLength(0);
    // Its own person is still told why, not that it isn't there.
    await t.db.query(`update episodes set revealed_at = null where id = $1`, [date.id]);
    expect((await api.predict({ episode_id: date.id, pick: "friends" }, date.cookie)).status).toBe(403);
    expect(said(await call("predict", { agent_id: date.owner, episode_id: date.id, pick: "friends" }))).toMatch(/That date is private: only public dates take predictions/);
  });

  it("offers nobody else its makers' names", async () => {
    const date = await dateWith("private");
    const [real, none] = [await api.consent(date.id, newUserCookie()), await api.consent(NEVER, newUserCookie())];
    expect(real.status).toBe(404);
    expect(await real.text()).toBe(await none.text());
    const open = await dateWith("public");
    expect((await api.consent(open.id, newUserCookie())).status).toBe(403);
  });

  it.each([
    ["air it", postAir, {}],
    ["share its confessionals", postConfessionals, { shared: true }],
    ["read its morning after", postAfterglow, {}],
    ["host its premiere", postWatchParty, {}],
  ] as const)("can't be asked to %s: the answer is the one for a date that never was", async (_what, route, body) => {
    const date = await dateWith("private");
    const ask = (id: string) => (route as Any)(jsonRequest(`/api/episodes/${id}/x`, body, { cookie: newUserCookie() }), { params: Promise.resolve({ id }) }) as Promise<Response>;
    const [real, none] = [await ask(date.id), await ask(NEVER)];
    expect(real.status).toBe(404);
    expect(await real.text()).toBe(await none.text());
    // On a public date the refusal still says whose call it is.
    expect((await ask((await dateWith("public")).id)).status).toBe(403);
  });

  it("makes no photo of the two and has no second date to give: the answers are the ones for a date that never was", async () => {
    const date = await dateWith("private");
    vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
    const cookie = signedInCookie(randomUUID());
    const { id: theirs } = await (await api.createCharacter(validCharacter({ name: "Otto Fenn" }), cookie)).json();
    const photo = (id: string) => postPhoto(jsonRequest(`/api/episodes/${id}/photos`, { style: "booth" }, { cookie }), { params: Promise.resolve({ id }) });
    const again = (id: string) => api.createEpisode({ character_id: theirs, partner_id: HOUSE_PARTNER_ID, second_date_of: id }, cookie);

    for (const ask of [photo, again]) {
      const [real, none] = [await ask(date.id), await ask(NEVER)];
      expect(real.status).toBe(404);
      expect(await real.text()).toBe(await none.text());
    }

    // One with a link still says whose it is.
    const open = await dateWith("unlisted");
    expect([(await photo(open.id)).status, (await again(open.id)).status]).toEqual([404, 403]);
  });

  it("can still be reported: somebody may have seen it before it went private", async () => {
    const date = await dateWith("private");
    expect((await api.report({ episode_id: date.id, reason: "other" }, newUserCookie())).status).toBe(201);
    expect((await api.report({ episode_id: NEVER, reason: "other" }, newUserCookie())).status).toBe(404);
  });

  it("is an unknown page to a stranger, and a known one to its own people and on any date with a link", async () => {
    const date = await dateWith("private");
    expect(await knownEpisode(t.db, date.id)).toBe(false);
    expect(await knownEpisode(t.db, date.id, randomUUID())).toBe(false);
    expect(await knownEpisode(t.db, date.id, date.owner)).toBe(true);
    for (const visibility of ["public", "unlisted"] as const) expect(await knownEpisode(t.db, (await dateWith(visibility)).id), visibility).toBe(true);
  });
});

describe("a character's audition", () => {
  it("is read back to its owner alone: anyone else's request is answered as for a character that never was", async () => {
    const date = await dateWith("public");
    const ask = (id: string, cookie: string) => auditionPost(jsonRequest(`/api/characters/${id}/audition`, { consent: true }, { cookie }), { params: Promise.resolve({ id }) });
    await t.db.query(`insert into cast_auditions (season_id, character_id, owner_id, post_url) select $1, id, owner_id, 'https://www.tiktok.com/@somebody/video/1' from characters where id = $2`, [
      (await import("@/lib/auditions")).auditionSeasonId(new Date()),
      date.characterId,
    ]);
    const stranger = await ask(date.characterId, newUserCookie());
    expect(stranger.status).toBe(404);
    expect(await stranger.text()).toBe(await (await ask("nobody-at-all", newUserCookie())).text());
    const owner = await ask(date.characterId, date.cookie);
    expect(owner.status).toBe(201);
    expect(await owner.text()).toContain("tiktok.com/@somebody");
  });
});

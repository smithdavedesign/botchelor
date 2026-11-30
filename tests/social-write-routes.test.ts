import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as clubsPost, GET as clubsGet } from "@/app/api/clubs/route";
import { GET as arcGet, POST as arcPost } from "@/app/api/couples/[a]/[b]/arc/route";
import { DELETE as unfollowDelete, POST as followPost } from "@/app/api/couples/[a]/[b]/follow/route";
import { GET as storyGet, POST as storyPost } from "@/app/api/episodes/[id]/story/route";
import { GET as lettersGet, PATCH as lettersPatch, POST as lettersPost } from "@/app/api/letters/route";
import { setDbForTests } from "@/lib/db";
import { BASE_URL, jsonRequest, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

// The routes that write a person's data through one of their characters, or on a couple they watch: letters, clubs,
// following and calling a couple's arc, a date's story. Each refuses someone acting for a character that isn't theirs,
// does its job for the owner, and turns bad input away (a schema miss is a 422, lib/http.ts parseBody).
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
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const get = (path: string, cookie?: string) => new Request(BASE_URL + path, { headers: cookie ? { cookie } : {} });
function person() {
  const id = randomUUID();
  return { id, cookie: signedInCookie(id) };
}
async function character(id: string, owner: string, visibility = "public") {
  await t.db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, open_to_dates)
     values ($1, $2, false, $3, 30, 'b', '["a","b","c"]'::jsonb, 'w', 'd', $4, true)`,
    [id, owner, `Char ${id}`, visibility],
  );
}
/** They've dated, `publicDates` of them aired publicly. */
async function met(a: string, b: string, publicDates = 0) {
  const [x, y] = a < b ? [a, b] : [b, a];
  await t.db.query(`insert into relationships (character_a, character_b, dates, public_dates) values ($1, $2, 1, $3)`, [x, y, publicDates]);
}
const pair = (a: string, b: string) => ({ params: Promise.resolve({ a, b }) });

describe("/api/letters", () => {
  const BODY = "Dear Bo,\n\nI keep thinking about the pier. Write back when the tide lets you.";

  it("won't send from a character that isn't yours", async () => {
    const alice = person();
    const bob = person();
    await character("ada", alice.id);
    await character("bo", bob.id);
    await met("ada", "bo");
    const res = await lettersPost(jsonRequest("/api/letters", { from_character: "ada", to_character: "bo", body: BODY }, { cookie: bob.cookie }));
    expect(res.status).toBe(403);
    expect((await t.db.query(`select 1 from letters`)).rows).toHaveLength(0);
  });

  it("sends one from yours, shows it in your outbox only, and marks read", async () => {
    const alice = person();
    const bob = person();
    await character("ada", alice.id);
    await character("bo", bob.id);
    await met("ada", "bo");
    expect(await (await lettersGet(get("/api/letters?pals=ada", alice.cookie))).json()).toMatchObject({ pals: [{ id: "bo" }] });
    expect(await (await lettersGet(get("/api/letters?pals=ada", bob.cookie))).json()).toEqual({ pals: [] });

    const sent = await lettersPost(jsonRequest("/api/letters", { from_character: "ada", to_character: "bo", body: BODY }, { cookie: alice.cookie }));
    expect(sent.status).toBe(201);
    const letter = await sent.json();
    const out = JSON.stringify(await (await lettersGet(get("/api/letters?box=out", alice.cookie))).json());
    expect(out).toContain(letter.id);
    // A stranger sees none of it.
    expect(JSON.stringify(await (await lettersGet(get("/api/letters", person().cookie))).json())).not.toContain(letter.id);

    const marked = await lettersPatch(jsonRequest("/api/letters", { ids: null }, { cookie: bob.cookie, method: "PATCH" }));
    expect(marked.status).toBe(200);
    expect(await marked.json()).toEqual({ marked: expect.any(Number) });
  });

  it("turns away a letter that's malformed, or one the letter check refuses", async () => {
    const alice = person();
    await character("ada", alice.id);
    await character("bo", person().id);
    await met("ada", "bo");
    const post = (body: unknown) => lettersPost(jsonRequest("/api/letters", body, { cookie: alice.cookie }));
    expect((await post({ from_character: "ada", body: BODY })).status).toBe(422);
    const short = await post({ from_character: "ada", to_character: "bo", body: "hi" });
    expect(short.status).toBe(400);
    expect((await short.json()).error).toBe("too_short");
    expect((await lettersPatch(jsonRequest("/api/letters", { ids: "all" }, { cookie: alice.cookie, method: "PATCH" }))).status).toBe(422);
  });
});

describe("/api/clubs", () => {
  it("won't found or join with a character that isn't yours", async () => {
    const alice = person();
    const bob = person();
    await character("ada", alice.id);
    await character("bo", bob.id);
    const found = await clubsPost(jsonRequest("/api/clubs", { action: "found", character_id: "ada", name: "The Late Arrivals" }, { cookie: bob.cookie }));
    expect(found.status).toBe(400);
    expect((await found.json()).error).toBe("not_your_character");
    expect((await t.db.query(`select 1 from clubs`)).rows).toHaveLength(0);
  });

  it("founds one, lets another owner bring theirs in and take it out", async () => {
    const alice = person();
    const bob = person();
    await character("ada", alice.id);
    await character("bo", bob.id);
    const founded = await clubsPost(jsonRequest("/api/clubs", { action: "found", character_id: "ada", name: "The Late Arrivals", motto: "Fashionably late." }, { cookie: alice.cookie }));
    expect(founded.status).toBe(201);
    const { id } = await founded.json();
    // Alice can't bring Bob's character in for him.
    expect((await clubsPost(jsonRequest("/api/clubs", { action: "join", club_id: id, character_id: "bo" }, { cookie: alice.cookie }))).status).toBe(400);
    const joined = await clubsPost(jsonRequest("/api/clubs", { action: "join", club_id: id, character_id: "bo" }, { cookie: bob.cookie }));
    expect(joined.status).toBe(200);
    const view = await (await clubsGet(get(`/api/clubs?id=${id}`, bob.cookie))).json();
    expect(view.members.map((m: { id: string }) => m.id).sort()).toEqual(["ada", "bo"]);
    expect((await clubsPost(jsonRequest("/api/clubs", { action: "leave", club_id: id, character_id: "bo" }, { cookie: bob.cookie }))).status).toBe(200);
    expect((await clubsGet(get("/api/clubs?id=nope"))).status).toBe(404);
  });

  it("turns away an unknown action or a missing character", async () => {
    const cookie = person().cookie;
    expect((await clubsPost(jsonRequest("/api/clubs", { action: "dissolve", club_id: "c1" }, { cookie }))).status).toBe(422);
    expect((await clubsPost(jsonRequest("/api/clubs", { action: "found", name: "No One" }, { cookie }))).status).toBe(422);
  });
});

describe("/api/couples/[a]/[b]/follow and /arc", () => {
  it("can't follow or call a couple before one of their dates has aired", async () => {
    await character("ada", person().id);
    await character("bo", person().id);
    await met("ada", "bo", 0);
    const fan = person();
    expect((await followPost(jsonRequest("/api/couples/ada/bo/follow", {}, { cookie: fan.cookie }), pair("ada", "bo"))).status).toBe(404);
    expect((await arcGet(get("/api/couples/ada/bo/arc", fan.cookie), pair("ada", "bo"))).status).toBe(404);
    expect((await arcPost(jsonRequest("/api/couples/ada/bo/arc", { pick: "yes" }, { cookie: fan.cookie }), pair("ada", "bo"))).status).toBe(404);
    expect((await t.db.query(`select 1 from couple_follows`)).rows).toHaveLength(0);
  });

  it("follows and unfollows an aired couple, either way round", async () => {
    await character("ada", person().id);
    await character("bo", person().id);
    await met("ada", "bo", 1);
    const fan = person();
    const on = await followPost(jsonRequest("/api/couples/bo/ada/follow", {}, { cookie: fan.cookie }), pair("bo", "ada"));
    expect(on.status).toBe(200);
    expect(await on.json()).toEqual({ following: true, followers: 1 });
    const off = await unfollowDelete(jsonRequest("/api/couples/ada/bo/follow", {}, { cookie: fan.cookie, method: "DELETE" }), pair("ada", "bo"));
    expect(await off.json()).toEqual({ following: false, followers: 0 });
  });

  it("takes one call per viewer, and none from either character's owner", async () => {
    const owner = person();
    await character("ada", owner.id);
    await character("bo", person().id);
    await met("ada", "bo", 1);
    const call = (cookie: string, pick: unknown) => arcPost(jsonRequest("/api/couples/ada/bo/arc", { pick }, { cookie }), pair("ada", "bo"));

    const own = await call(owner.cookie, "yes");
    expect(own.status).toBe(422);
    expect((await own.json()).error).toBe("owner");

    const fan = person();
    expect((await call(fan.cookie, "maybe")).status).toBe(422);
    const made = await call(fan.cookie, "no");
    expect(made.status).toBe(201);
    expect(await made.json()).toMatchObject({ my_pick: false, no: 1, yes: 0, can_predict: false, reason: "predicted" });
    expect((await call(fan.cookie, "yes")).status).toBe(409);
    expect((await t.db.query(`select pick from arc_predictions where user_id = $1`, [fan.id])).rows).toEqual([{ pick: false }]);
  });
});

describe("/api/episodes/[id]/story", () => {
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  /** An aired public date between two people's characters, with its lines out. */
  async function airedDate() {
    const creator = person();
    await character("ada", creator.id);
    await character("bo", person().id);
    const transcript = [{ speaker: "a", dialogue: "You came." }, { speaker: "b", dialogue: "I said I would." }];
    const side = { wants_another: false, agenda_met: true, satisfied: true, dealbreaker_hit: null, want_met: null, note_followed: null };
    await t.db.query(
      `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, status, sides, transcript, visibility, revealed_at)
       values ('ep1', $1, 'ada', 'bo', 'the pier', '[]'::jsonb, '[]'::jsonb, 't', 'f', 'friends', 'ready', $3::jsonb, $2::jsonb, 'public', now())`,
      [creator.id, JSON.stringify(transcript), JSON.stringify([side, side])],
    );
    return creator;
  }

  it("is not found for a date that isn't there", async () => {
    const cookie = person().cookie;
    expect((await storyGet(get("/api/episodes/nope/story", cookie), ctx("nope"))).status).toBe(404);
    expect((await storyPost(jsonRequest("/api/episodes/nope/story", {}, { cookie }), ctx("nope"))).status).toBe(404);
  });

  it("won't make one for a viewer who isn't one of the date's people, and won't spend for an owner with no dates to pay", async () => {
    const creator = await airedDate();
    const stranger = await storyPost(jsonRequest("/api/episodes/ep1/story", {}, { cookie: person().cookie }), ctx("ep1"));
    expect(stranger.status).toBe(403);
    expect((await stranger.json()).error).toBe("not_yours");
    const unpaid = await storyPost(jsonRequest("/api/episodes/ep1/story", {}, { cookie: creator.cookie }), ctx("ep1"));
    expect(unpaid.status).toBe(402);
    expect((await t.db.query(`select 1 from stories`)).rows).toHaveLength(0);
  });

  it("reads a kept story to anyone who can see the date, without making another", async () => {
    await airedDate();
    expect((await storyGet(get("/api/episodes/ep1/story", person().cookie), ctx("ep1"))).status).toBe(404);
    await t.db.query(`insert into stories (id, kind, ref_id, owner_id, title, paragraphs) values ('s1', 'episode', 'ep1', null, 'The Pier', '["They met at the pier."]'::jsonb)`);
    const res = await storyGet(get("/api/episodes/ep1/story", person().cookie), ctx("ep1"));
    expect(res.status).toBe(200);
    expect((await res.json()).story).toMatchObject({ title: "The Pier", paragraphs: ["They met at the pier."] });
    const again = await storyPost(jsonRequest("/api/episodes/ep1/story", {}, { cookie: person().cookie }), ctx("ep1"));
    expect(await again.json()).toMatchObject({ made: false, story: { title: "The Pier" } });
  });
});

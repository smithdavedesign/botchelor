import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as prizeAdminGet, POST as prizeAdminPost } from "@/app/api/admin/casting-prize/route";
import { GET as castingGet, POST as castingPost } from "@/app/api/casting/route";
import { GET as auditionGet, PATCH as auditionPatch } from "@/app/api/characters/[id]/audition/route";
import CastingRulesPage from "@/app/casting/rules/page";
import { audition, auditionBlocks, auditionSeasonId, castingBoard, listAuditions, myAudition, reviewAudition, setAuditionPost, voteAudition } from "@/lib/auditions";
import { castingPrize, confirmCastingPrize, markPrizePaid, postUrlOf, prizeResult, prizeStandings, settleCastingPrize } from "@/lib/casting-prize";
import { claimAdmin } from "@/lib/admins";
import { setDbForTests } from "@/lib/db";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { resetStoredSeasonCastForTests, setSeasonCastForTests } from "@/lib/season-cast";
import { renderToStaticMarkup } from "react-dom/server";
import { BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

// Open casting (lib/casting-prize.ts; David 2026-11-29): an audition tape stands in for the public dates, the board
// plays it, the owner says where they posted it, and a season's prize goes to the most-voted audition that did all three.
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
  setSeasonCastForTests(null);
  resetStoredSeasonCastForTests();
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

/** December 2026: the auditions open are January 2027's, the first season with a prize. */
const DEC = new Date("2026-12-10T12:00:00Z");
const JAN = "2027-01-01";

let n = 0;
/** A person with an account and their public, open character with a portrait: `dates` aired dates, a tape or not. */
async function person(name: string, opts: { dates?: number; tape?: boolean } = {}) {
  const owner = randomUUID();
  const id = `prize-${++n}`;
  await t.db.query(`insert into accounts (user_id, google_sub, email) values ($1, $2, $3)`, [owner, `g-${owner}`, `${owner}@example.test`]);
  await t.db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, open_to_dates, created_via)
     values ($1, $2, false, $3, 30, 'A lighthouse keeper who collects storms.', '["bold","warm","odd"]'::jsonb, 'love', 'rudeness', 'public', true, 'web')`,
    [id, owner, name],
  );
  await t.db.query(
    `insert into character_assets (id, character_id, kind, source_type, source_model, url, review_status, content_rating) values ($1, $2, 'portrait', 'generated', 'm', 'data:image/png;base64,AA==', 'approved', 'pg')`,
    [`asset-${id}`, id],
  );
  for (let i = 0; i < (opts.dates ?? 0); i++) {
    await t.db.query(
      `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, status, sides, transcript, visibility, revealed_at)
       values ($1, $2, $3, $4, 's', '[]'::jsonb, '[]'::jsonb, 't', 'f', 'friends', 'ready', '[]'::jsonb, '[]'::jsonb, 'public', '2026-10-10T00:00:00Z')`,
      [`ep-${id}-${i}`, owner, id, HOUSE_CHARACTERS[i % HOUSE_CHARACTERS.length].id],
    );
  }
  if (opts.tape) await tape(id, owner);
  return { owner, id, cookie: signedInCookie(owner), auth: { userId: owner, authenticated: true } };
}

/** An audition tape of theirs that came through. */
async function tape(characterId: string, owner: string): Promise<string> {
  const id = randomUUID();
  await t.db.query(
    `insert into audition_tapes (id, character_id, owner_id, status, seconds, line, model, prompt, ready_at) values ($1, $2, $3, 'ready', 10, 'Hi.', 'm', 'p', now())`,
    [id, characterId, owner],
  );
  return id;
}

/** Votes from signed-in accounts, each from its own address: the kind that count for the prize. */
const votes = async (characterId: string, count: number) => {
  for (let i = 0; i < count; i++) expect((await voteAudition(t.db, randomUUID(), characterId, DEC, { account: true, visitorKey: `addr-${randomUUID()}` })).ok).toBe(true);
};
/** Guests' votes (a fresh cookie each), or accounts' all from one address. */
const guestVotes = async (characterId: string, count: number, visitorKey: string | null = null) => {
  for (let i = 0; i < count; i++) expect((await voteAudition(t.db, randomUUID(), characterId, DEC, { account: false, visitorKey })).ok).toBe(true);
};
const sameAddressVotes = async (characterId: string, count: number, visitorKey: string) => {
  for (let i = 0; i < count; i++) expect((await voteAudition(t.db, randomUUID(), characterId, DEC, { account: true, visitorKey })).ok).toBe(true);
};

describe("a post's link", () => {
  it("is a link to a post on a public place, tidied", () => {
    expect(postUrlOf(" https://www.tiktok.com/@pia/video/7399?lang=en#top ")).toEqual({ ok: true, url: "https://www.tiktok.com/@pia/video/7399?lang=en" });
    expect(postUrlOf("youtube.com/shorts/abc123")).toEqual({ ok: true, url: "https://youtube.com/shorts/abc123" });
    expect(postUrlOf("https://old.reddit.com/r/aivideo/comments/1abc/my_tape/").ok).toBe(true);
    expect(postUrlOf("https://bsky.app/profile/pia.bsky.social/post/3k").ok).toBe(true);
  });

  it("is refused anywhere else, on a front page, or when it isn't a link", () => {
    expect(postUrlOf("https://example.com/my-tape").ok).toBe(false);
    expect(postUrlOf("https://nottiktok.com/@pia/video/1").ok).toBe(false);
    expect(postUrlOf("http://www.tiktok.com/@pia/video/1").ok).toBe(false);
    expect(postUrlOf("https://www.instagram.com/").ok).toBe(false);
    expect(postUrlOf("see my profile").ok).toBe(false);
    expect(postUrlOf(`https://x.com/${"a".repeat(600)}`).ok).toBe(false);
  });
});

describe("an audition tape", () => {
  it("stands in for the public dates an audition needs", async () => {
    const fresh = await person("Fresh Face");
    expect(await auditionBlocks(t.db, fresh.auth, fresh.id, DEC)).toEqual(["dates"]);
    await tape(fresh.id, fresh.owner);
    expect(await auditionBlocks(t.db, fresh.auth, fresh.id, DEC)).toEqual([]);
    expect(await audition(t.db, fresh.auth, fresh.id, DEC)).toEqual({ ok: true, season_id: JAN });
  });

  it("plays on the casting board, with the season's prize", async () => {
    const withTape = await person("Taped", { tape: true });
    const without = await person("Dated", { dates: 3 });
    await audition(t.db, withTape.auth, withTape.id, DEC);
    await audition(t.db, without.auth, without.id, DEC);
    const board = await castingBoard(t.db, null, DEC);
    expect(board.prize).toEqual({ usd: 10 });
    const card = (id: string) => board.auditions.find((a) => a.character_id === id)!;
    expect(card(withTape.id).tape_url).toMatch(/^\/api\/audition-tape\/[0-9a-f-]+\/tape\.mp4$/);
    expect(card(withTape.id).posted).toBe(false);
    // What they say on it shows under it (the tape has no captions).
    expect(card(withTape.id).tape_line).toBe("Hi.");
    expect(card(without.id).tape_url).toBeNull();
    expect(card(without.id).tape_line).toBeNull();
    // A month with no prize says so.
    expect((await castingBoard(t.db, null, new Date("2027-02-10T12:00:00Z"))).prize).toBeNull();
    expect(castingPrize("2026-12-01")).toBeNull();
  });
});

describe("saying where it was posted", () => {
  it("is the owner's to say, on an audition in play, and shows as posted without showing the link", async () => {
    const me = await person("Posted", { tape: true });
    expect(await setAuditionPost(t.db, me.owner, me.id, "https://www.tiktok.com/@pia/video/1", DEC)).toMatchObject({ ok: false, status: 404 });
    await audition(t.db, me.auth, me.id, DEC);
    expect(await setAuditionPost(t.db, me.owner, me.id, "https://example.com/x", DEC)).toMatchObject({ ok: false, status: 422, error: "post_refused" });
    expect(await setAuditionPost(t.db, randomUUID(), me.id, "https://www.tiktok.com/@pia/video/1", DEC)).toMatchObject({ ok: false, status: 404 });
    expect(await setAuditionPost(t.db, me.owner, me.id, "https://www.tiktok.com/@pia/video/1", DEC)).toEqual({ ok: true });
    expect(await myAudition(t.db, me.auth, me.id, DEC)).toMatchObject({ status: "open", post_url: "https://www.tiktok.com/@pia/video/1", has_tape: true, prize: { usd: 10 } });
    const board = await castingBoard(t.db, null, DEC);
    expect(board.auditions[0]).toMatchObject({ posted: true });
    expect(JSON.stringify(board)).not.toContain("tiktok.com");
    // The admin's queue has the link and the tape, to check them.
    expect((await listAuditions(t.db, JAN))[0]).toMatchObject({ post_url: "https://www.tiktok.com/@pia/video/1" });
    expect((await listAuditions(t.db, JAN))[0].tape_url).toContain("/api/audition-tape/");
    // Taking it back.
    expect(await setAuditionPost(t.db, me.owner, me.id, null, DEC)).toEqual({ ok: true });
    expect((await myAudition(t.db, me.auth, me.id, DEC)).post_url).toBeNull();
  });

  it("goes through the character's audition route", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(DEC);
    try {
      const me = await person("Routed", { tape: true });
      await audition(t.db, me.auth, me.id, DEC);
      const params = { params: Promise.resolve({ id: me.id }) };
      const patch = (body: unknown, cookie: string) =>
        auditionPatch(new Request(`http://localhost:3000/api/characters/${me.id}/audition`, { method: "PATCH", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) }), params);
      expect((await patch({ post_url: "https://youtu.be/abc123" }, signedInCookie(randomUUID()))).status).toBe(404);
      expect((await patch({ post_url: "nowhere" }, me.cookie)).status).toBe(422);
      const ok = await patch({ post_url: "https://youtu.be/abc123" }, me.cookie);
      expect(ok.status).toBe(200);
      expect(await ok.json()).toMatchObject({ post_url: "https://youtu.be/abc123" });
      const panel = await (await auditionGet(new Request(`http://localhost:3000/api/characters/${me.id}/audition`, { headers: { cookie: me.cookie } }), params)).json();
      expect(panel).toMatchObject({ post_url: "https://youtu.be/abc123", has_tape: true });
      const board = await (await castingGet(new Request("http://localhost:3000/api/casting", { headers: { cookie: me.cookie } }))).json();
      expect(board.prize).toEqual({ usd: 10 });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the prize", () => {
  /** Three auditions: the most-voted has no post, the next did everything, the third did everything with fewer votes. */
  async function field() {
    const loud = await person("Most Votes No Post", { tape: true });
    const winner = await person("Did Everything", { tape: true });
    const third = await person("Also Did Everything", { tape: true });
    const untaped = await person("Dated Not Taped", { dates: 3 });
    for (const p of [loud, winner, third, untaped]) expect((await audition(t.db, p.auth, p.id, DEC)).ok).toBe(true);
    for (const p of [winner, third, untaped]) expect(await setAuditionPost(t.db, p.owner, p.id, `https://www.tiktok.com/@x/video/${p.id}`, DEC)).toEqual({ ok: true });
    for (const p of [loud, winner, third, untaped]) expect(await reviewAudition(t.db, p.id, "approved", DEC)).toBe(true);
    await votes(loud.id, 5);
    await votes(winner.id, 3);
    await votes(third.id, 3);
    await votes(untaped.id, 4);
    return { loud, winner, third, untaped };
  }

  it("goes to the most-voted audition that is shortlisted, taped and posted; the first entered on a tie", async () => {
    const f = await field();
    const standings = await prizeStandings(t.db, JAN);
    expect(standings.map((s) => [s.name, s.votes, s.eligible])).toEqual([
      ["Did Everything", 3, true],
      ["Also Did Everything", 3, true],
      ["Most Votes No Post", 5, false],
      ["Dated Not Taped", 4, false],
    ]);
    const result = await settleCastingPrize(t.db, JAN, { CONTACT_EMAIL: "support@botchelor.test" });
    expect(result).toMatchObject({ season_id: JAN, usd: 10, character_id: f.winner.id, name: "Did Everything", votes: 3, confirmed_at: null, paid_at: null });
    // Held for an admin's look: nobody is told, and it can't be marked paid yet.
    expect((await t.db.query(`select 1 from notifications where title like '🏆%'`)).rows).toHaveLength(0);
    expect(await markPrizePaid(t.db, JAN)).toBe(false);
    const confirmed = await confirmCastingPrize(t.db, JAN, null, { CONTACT_EMAIL: "support@botchelor.test" });
    expect(confirmed).toMatchObject({ ok: true, result: { character_id: f.winner.id } });
    expect(await confirmCastingPrize(t.db, JAN)).toEqual({ ok: false, error: "already_confirmed" });
    // The winner's owner hears how to claim it, once; nobody else does.
    const told = (await t.db.query<{ user_id: string; title: string; body: string }>(`select user_id, title, body from notifications where title like '🏆%'`)).rows;
    expect(told).toHaveLength(1);
    expect(told[0].user_id).toBe(f.winner.owner);
    expect(told[0].title).toBe("🏆 Did Everything won the January 2027 casting prize");
    expect(told[0].body).toContain("$10");
    expect(told[0].body).toContain("support@botchelor.test");
    // Decided once: more votes afterwards change nothing.
    await votes(f.third.id, 9);
    expect((await settleCastingPrize(t.db, JAN))?.character_id).toBe(f.winner.id);
    expect((await t.db.query(`select 1 from notifications where title like '🏆%'`)).rows).toHaveLength(1);
    expect(await markPrizePaid(t.db, JAN)).toBe(true);
    expect(await markPrizePaid(t.db, JAN)).toBe(false);
    expect((await prizeResult(t.db, JAN))?.paid_at).not.toBeNull();
  });

  it("is nobody's when no audition did all three, and a month without one settles nothing", async () => {
    const only = await person("Not Shortlisted", { tape: true });
    await audition(t.db, only.auth, only.id, DEC);
    await setAuditionPost(t.db, only.owner, only.id, "https://www.tiktok.com/@x/video/1", DEC);
    await votes(only.id, 2);
    expect(await settleCastingPrize(t.db, JAN)).toMatchObject({ character_id: null, votes: 0, usd: 10 });
    expect((await confirmCastingPrize(t.db, JAN)).ok).toBe(true);
    expect(await markPrizePaid(t.db, JAN)).toBe(false);
    expect(await settleCastingPrize(t.db, "2027-02-01")).toBeNull();
    expect(await prizeResult(t.db, "2027-02-01")).toBeNull();
    expect(auditionSeasonId(DEC)).toBe(JAN);
  });

  it("counts only signed-in accounts' votes, one an address: guests' and a crowd of accounts on one connection don't decide it", async () => {
    const real = await person("Real Fans", { tape: true });
    const stuffed = await person("Stuffed Ballot", { tape: true });
    for (const p of [real, stuffed]) {
      expect((await audition(t.db, p.auth, p.id, DEC)).ok).toBe(true);
      expect(await setAuditionPost(t.db, p.owner, p.id, `https://www.tiktok.com/@x/video/${p.id}`, DEC)).toEqual({ ok: true });
      expect(await reviewAudition(t.db, p.id, "approved", DEC)).toBe(true);
    }
    await votes(real.id, 3);
    // Forty fresh cookies, and twelve accounts all voting from one home connection.
    await guestVotes(stuffed.id, 40, "addr-home");
    await sameAddressVotes(stuffed.id, 12, "addr-home");
    const standings = await prizeStandings(t.db, JAN);
    expect(standings.map((s) => [s.name, s.votes, s.all_votes, s.guest_votes])).toEqual([
      ["Real Fans", 3, 3, 0],
      ["Stuffed Ballot", 1, 52, 40],
    ]);
    // The board still shows every vote: guests' votes help pick the cast.
    const board = await castingBoard(t.db, null, DEC);
    expect(board.auditions.find((a) => a.character_id === stuffed.id)?.votes).toBe(52);
    expect((await settleCastingPrize(t.db, JAN))?.character_id).toBe(real.id);
  });

  it("an admin can give a held prize to another audition in the running, but not to one that can't win", async () => {
    const leader = await person("Leader", { tape: true });
    const next = await person("Next", { tape: true });
    const unposted = await person("Unposted", { tape: true });
    for (const p of [leader, next, unposted]) expect((await audition(t.db, p.auth, p.id, DEC)).ok).toBe(true);
    for (const p of [leader, next]) expect(await setAuditionPost(t.db, p.owner, p.id, `https://www.tiktok.com/@x/video/${p.id}`, DEC)).toEqual({ ok: true });
    for (const p of [leader, next, unposted]) expect(await reviewAudition(t.db, p.id, "approved", DEC)).toBe(true);
    await votes(leader.id, 4);
    await votes(next.id, 2);
    await settleCastingPrize(t.db, JAN);
    expect(await confirmCastingPrize(t.db, JAN, unposted.id)).toEqual({ ok: false, error: "not_eligible" });
    expect(await confirmCastingPrize(t.db, JAN, next.id)).toMatchObject({ ok: true, result: { character_id: next.id, votes: 2 } });
    const told = (await t.db.query<{ user_id: string }>(`select user_id from notifications where title like '🏆%' and user_id = any($1)`, [[leader.owner, next.owner, unposted.owner]])).rows;
    expect(told.map((r) => r.user_id)).toEqual([next.owner]);
  });

  it("the admin route shows the held result and confirms it; others can't", async () => {
    const one = await person("Only One", { tape: true });
    expect((await audition(t.db, one.auth, one.id, DEC)).ok).toBe(true);
    expect(await setAuditionPost(t.db, one.owner, one.id, "https://www.tiktok.com/@x/video/9", DEC)).toEqual({ ok: true });
    expect(await reviewAudition(t.db, one.id, "approved", DEC)).toBe(true);
    await votes(one.id, 2);
    await settleCastingPrize(t.db, JAN);
    const admin = randomUUID();
    await claimAdmin(t.db, admin);
    const post = (body: unknown, cookie: string) =>
      prizeAdminPost(new Request(`${BASE_URL}/api/admin/casting-prize`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) }));
    expect((await post({ season: JAN, action: "confirm" }, one.cookie)).status).toBe(401);
    expect((await post({ season: JAN, action: "paid" }, signedInCookie(admin))).status).toBe(409);
    const got = await (await prizeAdminGet(new Request(`${BASE_URL}/api/admin/casting-prize?season=${JAN}`, { headers: { cookie: signedInCookie(admin) } }))).json();
    expect(got.result).toMatchObject({ character_id: one.id, confirmed_at: null });
    expect(got.standings[0]).toMatchObject({ votes: 2, all_votes: 2, guest_votes: 0 });
    const ok = await post({ season: JAN, action: "confirm" }, signedInCookie(admin));
    expect(ok.status).toBe(200);
    expect((await ok.json()).result.confirmed_at).not.toBeNull();
    expect((await post({ season: JAN, action: "confirm" }, signedInCookie(admin))).status).toBe(409);
    expect((await post({ season: JAN, action: "paid" }, signedInCookie(admin))).status).toBe(200);
  });

  it("the vote route marks a signed-in vote as the prize's, with the address it came from, and a guest's as not, with none", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(DEC);
    try {
      const p = await person("Voted For", { tape: true });
      expect((await audition(t.db, p.auth, p.id, DEC)).ok).toBe(true);
      const vote = (cookie: string | null, ip: string) =>
        castingPost(
          new Request(`${BASE_URL}/api/casting`, {
            method: "POST",
            headers: { "content-type": "application/json", "x-forwarded-for": ip, ...(cookie ? { cookie } : {}) },
            body: JSON.stringify({ character_id: p.id }),
          }),
        );
      const fan = randomUUID();
      const signed = await vote(signedInCookie(fan), "198.51.100.7");
      expect(signed.status).toBe(201);
      expect((await signed.json()).prize_vote).toBe(true);
      const guest = await vote(null, "198.51.100.8");
      expect(guest.status).toBe(201);
      expect((await guest.json()).prize_vote).toBe(false);
      const rows = (await t.db.query<{ voter_id: string; account: boolean; visitor_key: string | null }>(`select voter_id, account, visitor_key from audition_votes where character_id = $1 order by account desc`, [p.id])).rows;
      expect(rows.map((r) => r.account)).toEqual([true, false]);
      expect(rows[0].voter_id).toBe(fan);
      // Only the account's vote keeps the address hash: a guest's never counts for the prize, so it isn't kept.
      expect(typeof rows[0].visitor_key === "string" && rows[0].visitor_key.length === 32).toBe(true);
      expect(rows[1].visitor_key).toBeNull();
      // Even handed one, a guest's vote stores no address hash.
      const other = randomUUID();
      expect((await voteAudition(t.db, other, p.id, DEC, { account: false, visitorKey: "addr-guest" })).ok).toBe(true);
      expect((await t.db.query(`select visitor_key from audition_votes where voter_id = $1`, [other])).rows).toEqual([{ visitor_key: null }]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("has its rules written out: free, how to enter, the dates and how it's paid", () => {
    const html = renderToStaticMarkup(CastingRulesPage());
    expect(html).toContain("January 2027");
    expect(html).toContain("one prize of $10");
    expect(html).toContain("December 1, 2026, 00:00 UTC");
    expect(html).toContain("January 1, 2027, 00:00 UTC");
    expect(html).toContain("No purchase is needed");
    expect(html).toContain("#BotchelorCasting #contest");
    expect(html).toContain("not sponsored, endorsed or administered by");
    expect(html).toContain("Void where prohibited");
    expect(html).toContain("only votes from people signed in to a Botchelor account count");
  });
});

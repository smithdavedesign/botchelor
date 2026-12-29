import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getCharacterHistory, getEpisodeView, getPoints } from "@/lib/game";
import { closestInLength, getDealbreakerQuiz, getSurprise, getSurpriseScore } from "@/lib/mechanics";
import { POINTS_PER_DEALBREAKER_PICK, POINTS_PER_MATCHMAKER } from "@/lib/rules";
import {
  api,
  episodeJson,
  HOUSE_PARTNER_ID,
  newUserCookie,
  scriptedModel,
  scriptOutcome,
  setupEpisode,
  startTestDb,
  userIdOf,
  validCharacter,
} from "./helpers";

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

const MIRA_DEALBREAKER = "People who hate surprises"; // validCharacter's dealbreaker = character_a's real one

describe("guess the dealbreaker", () => {
  // #2780 (the 2026-12-08-1923 run): a long, specific real one beside short, generic decoys gave itself away.
  it("picks the decoys closest to the real one in length, keeping the pool's order on ties", () => {
    const real = "Anyone who asks me to take the mascot head off at the rink";
    const pool = ["Liars", "People who chew loudly", "Anyone who says the lighthouse keeper is just a hobby job", "Rudeness", "Someone who laughs at my knitting and then asks for a scarf", "Bad tippers", "A person who never once asks about my day at the fish market"];
    const picked = closestInLength(real, pool).slice(0, 3);
    expect([...picked].sort()).toEqual(["A person who never once asks about my day at the fish market", "Anyone who says the lighthouse keeper is just a hobby job", "Someone who laughs at my knitting and then asks for a scarf"]);
    expect(closestInLength(real, pool)).toEqual(closestInLength(real, pool)); // deterministic
    expect(closestInLength("x", ["a b", "c d"])).toEqual(["a b", "c d"]); // ties keep the seeded order
  });

  it("offers four stable options including the real dealbreaker", async () => {
    const { episode } = await setupEpisode();
    const quiz = await getDealbreakerQuiz(t.db, episode.id, userIdOf(newUserCookie()));
    expect(quiz?.options).toHaveLength(4);
    expect(quiz?.options).toContain(MIRA_DEALBREAKER);
    expect(new Set(quiz?.options).size).toBe(4); // distinct
    const again = await getDealbreakerQuiz(t.db, episode.id, null);
    expect(again?.options).toEqual(quiz?.options); // deterministic order
  });

  it("stores a spectator's pick, refuses a creator's, and 422s an off-menu pick", async () => {
    const { creator, episode } = await setupEpisode();
    const spectator = newUserCookie();
    expect((await api.guessDealbreaker({ episode_id: episode.id, pick: MIRA_DEALBREAKER }, spectator)).status).toBe(201);
    expect((await api.guessDealbreaker({ episode_id: episode.id, pick: MIRA_DEALBREAKER }, creator)).status).toBe(403);
    expect((await api.guessDealbreaker({ episode_id: episode.id, pick: "a wrong free-text answer" }, newUserCookie())).status).toBe(422);
  });

  it("scores a correct guess at reveal and nothing for a wrong one", async () => {
    const right = newUserCookie();
    const wrong = newUserCookie();
    const { creator, episode } = await setupEpisode();
    const quiz = await getDealbreakerQuiz(t.db, episode.id, userIdOf(right));
    const decoy = quiz!.options.find((o) => o !== MIRA_DEALBREAKER)!;
    await api.guessDealbreaker({ episode_id: episode.id, pick: MIRA_DEALBREAKER }, right);
    await api.guessDealbreaker({ episode_id: episode.id, pick: decoy }, wrong);
    expect(await getPoints(t.db, userIdOf(right))).toBe(0); // nothing before the finale airs
    await api.reveal(episode.id, creator);
    expect(await getPoints(t.db, userIdOf(right))).toBe(POINTS_PER_DEALBREAKER_PICK);
    expect(await getPoints(t.db, userIdOf(wrong))).toBe(0);
  });

  it("says whether its answer is the one the date was played with, once it's told", async () => {
    const { creator, character, episode } = await setupEpisode();
    const quiz = () => getDealbreakerQuiz(t.db, episode.id, userIdOf(newUserCookie()));
    expect(await quiz()).not.toHaveProperty("as_played");
    await api.reveal(episode.id, creator);
    expect(await quiz()).toMatchObject({ answer: MIRA_DEALBREAKER, as_played: true });
    // Rewritten since: today's answer, and nobody did that on this date.
    expect((await api.editCharacter(character.id, { dealbreaker: "Chewing with their mouth open" }, creator)).status).toBe(200);
    expect(await quiz()).toMatchObject({ answer: "Chewing with their mouth open", as_played: false });
  });

  it("closes to new guesses once the finale airs", async () => {
    const { creator, episode } = await setupEpisode();
    await api.reveal(episode.id, creator);
    expect((await api.guessDealbreaker({ episode_id: episode.id, pick: MIRA_DEALBREAKER }, newUserCookie())).status).toBe(409);
  });
});

describe("know your own AI: the surprise score", () => {
  async function dateWithSelfPick(selfPick: string, ending: "second_date" | "friends" | "disaster") {
    const creator = newUserCookie();
    const ch = await (await api.createCharacter(validCharacter(), creator)).json();
    scriptOutcome({ ending });
    scriptedModel([episodeJson()]);
    const ep = await (
      await api.createEpisode({ character_id: ch.id, partner_id: HOUSE_PARTNER_ID, self_pick: selfPick }, creator)
    ).json();
    return { creator, ep };
  }

  it("flags a surprise when the AI defies the owner's guess, and not when it matches", async () => {
    const miss = await dateWithSelfPick("second_date", "disaster");
    expect(await getSurprise(t.db, miss.ep.id, userIdOf(miss.creator))).toMatchObject({ surprised: true });
    // Only the owner sees their own surprise.
    expect(await getSurprise(t.db, miss.ep.id, userIdOf(newUserCookie()))).toBeNull();

    const hit = await dateWithSelfPick("friends", "friends");
    expect(await getSurprise(t.db, hit.ep.id, userIdOf(hit.creator))).toMatchObject({ surprised: false });
  });

  it("tallies how often an owner's AI surprised them", async () => {
    const creator = newUserCookie();
    const ch = await (await api.createCharacter(validCharacter(), creator)).json();
    for (const [self, ending] of [["second_date", "disaster"], ["friends", "friends"]] as const) {
      scriptOutcome({ ending });
      scriptedModel([episodeJson()]);
      await api.createEpisode({ character_id: ch.id, partner_id: HOUSE_PARTNER_ID, self_pick: self }, creator);
    }
    expect(await getSurpriseScore(t.db, userIdOf(creator))).toEqual({ dates: 2, surprises: 1 });
  });
});

describe("matchmakers", () => {
  it("earns points when a proposed pair ends in a second date after the proposal", async () => {
    const host = newUserCookie();
    const partner = newUserCookie();
    const pc = await (await api.createCharacter(validCharacter({ name: "Otto Fenn" }), partner)).json();
    const hc = await (await api.createCharacter(validCharacter(), host)).json();

    const matchmaker = newUserCookie();
    expect((await api.proposeMatch({ character_a: hc.id, character_b: pc.id }, matchmaker)).status).toBe(201);
    expect((await api.proposeMatch({ character_a: pc.id, character_b: hc.id }, matchmaker)).status).toBe(200); // same unordered pair
    // Back-date the proposal so the date clearly comes after it.
    await t.db.query("update matchmaker_proposals set created_at = now() - interval '1 hour' where proposer_id = $1", [userIdOf(matchmaker)]);

    let proposals = (await (await api.myProposals(matchmaker)).json()).proposals;
    expect(proposals).toHaveLength(1);
    expect(proposals[0].paid_off).toBe(false);

    scriptOutcome({ ending: "second_date" });
    scriptedModel([episodeJson()]);
    const ep = await (await api.createEpisode({ character_id: hc.id, blind: true }, host)).json();
    expect(await getPoints(t.db, userIdOf(matchmaker))).toBe(0); // not until the finale airs
    await api.reveal(ep.id, host);

    proposals = (await (await api.myProposals(matchmaker)).json()).proposals;
    expect(proposals[0].paid_off).toBe(true);
    expect(await getPoints(t.db, userIdOf(matchmaker))).toBe(POINTS_PER_MATCHMAKER);
  });

  it("rejects a proposal of a character with itself and an unknown character", async () => {
    const u = newUserCookie();
    const ch = await (await api.createCharacter(validCharacter(), u)).json();
    expect((await api.proposeMatch({ character_a: ch.id, character_b: ch.id }, u)).status).toBe(422);
    expect((await api.proposeMatch({ character_a: ch.id, character_b: "nope" }, u)).status).toBe(404);
  });
});

describe("character date record (reusable-asset history)", () => {
  it("lists a character's aired dates and tallies its record", async () => {
    const { creator, character, episode } = await setupEpisode("second_date");
    expect((await getCharacterHistory(t.db, character.id)).record.dates).toBe(0); // nothing aired yet
    await api.reveal(episode.id, creator);
    const h = await getCharacterHistory(t.db, character.id);
    expect(h.record).toMatchObject({ dates: 1, second_dates: 1, friends: 0, disasters: 0 });
    expect(h.episodes[0]).toMatchObject({ episode_id: episode.id, ending: "second_date" });
    expect(h.episodes[0].partner.length).toBeGreaterThan(0);
  });
});

describe("the AI producer and three acts", () => {
  it("deals a producer situation and narrates the date in three acts", async () => {
    const { episode } = await setupEpisode("friends");
    expect(episode.scenes).toHaveLength(3); // first impressions, the challenge, the decision
    expect(typeof episode.producer).toBe("string"); // the creator sees the producer's situation
    expect(episode.producer.length).toBeGreaterThan(0);
  });

  it("hides the producer situation and agendas from a spectator until the finale airs", async () => {
    const { creator, episode } = await setupEpisode("friends");
    const spectator = newUserCookie();
    const before = await getEpisodeView(t.db, episode.id, userIdOf(spectator));
    expect(before?.producer).toBeUndefined();
    expect(before?.agendas).toBeUndefined();
    await api.reveal(episode.id, creator);
    const after = await getEpisodeView(t.db, episode.id, userIdOf(spectator));
    expect(typeof after?.producer).toBe("string");
    expect(after?.agendas).toHaveLength(2);
  });
});

describe("sliding doors", () => {
  it("replays the owner's date with one input changed, deterministically and owner-only", async () => {
    const creator = newUserCookie();
    const ch = await (await api.createCharacter(validCharacter(), creator)).json();
    // Real engine (no scriptOutcome) so there is a genuine seed-based outcome to replay.
    scriptedModel([episodeJson()]);
    const ep = await (
      await api.createEpisode({ character_id: ch.id, partner_id: HOUSE_PARTNER_ID, autonomy: "guided" }, creator)
    ).json();

    const res = await api.slidingDoors(ep.id, "bolder", creator);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.base.box_score.chemistry.final).toBe(ep.box_score.chemistry.final);
    expect(body.alternate.box_score.chemistry).toBeDefined();
    // Deterministic: the same change replayed gives the same alternate timeline.
    const again = await (await api.slidingDoors(ep.id, "bolder", creator)).json();
    expect(again.alternate).toEqual(body.alternate);
    // For the characters' owners: anyone else is told why (#2635), not that the date doesn't exist.
    const stranger = await api.slidingDoors(ep.id, "bolder", newUserCookie());
    expect(stranger.status).toBe(403);
    expect((await stranger.json()).error).toBe("not_yours");
  });

  it("explains a tipped ending and a tripped dealbreaker as the episode does, and says the alternate is the engine alone (#2420)", async () => {
    const creator = newUserCookie();
    const ch = await (await api.createCharacter(validCharacter(), creator)).json();
    scriptedModel([episodeJson()]);
    const ep = await (await api.createEpisode({ character_id: ch.id, partner_id: HOUSE_PARTNER_ID, autonomy: "guided" }, creator)).json();
    // As aired: the engine said disaster, both wanted another and it tipped to friends; Mira's dealbreaker tripped.
    const sides = (await t.db.query<{ sides: { dealbreaker_hit: string | null }[] }>(`select sides from episodes where id = $1`, [ep.id])).rows[0].sides;
    sides[0].dealbreaker_hit = "surprise party";
    await t.db.query(`update episodes set ending = 'friends', sides = $2::jsonb, wishes = $3::jsonb where id = $1`, [
      ep.id,
      JSON.stringify(sides),
      JSON.stringify({ a: true, b: true, engine: "disaster" }),
    ]);
    const body = await (await api.slidingDoors(ep.id, "bolder", creator)).json();
    expect(body.base.ending).toBe("friends");
    expect(body.base.why).toMatch(/Mira's dealbreaker tripped/);
    expect(body.base.why).toMatch(/tipped it one step better than the numbers alone/);
    expect(body.base.why).not.toMatch(/surprise party/);
    expect(body.alternate.why).toMatch(/engine's own result, without the two sides' wishes/);
    // A date the wishes didn't tip says nothing of them.
    await t.db.query(`update episodes set wishes = $2::jsonb where id = $1`, [ep.id, JSON.stringify({ a: true, b: true, engine: "friends" })]);
    const plain = await (await api.slidingDoors(ep.id, "bolder", creator)).json();
    expect(plain.base.why).not.toMatch(/tipped/);
    expect(plain.alternate.why ?? "").not.toMatch(/without the two sides' wishes/);
  });
});

describe("the box score and confessionals on an episode", () => {
  it("shows the box score to the creator and hides the confessionals until the host shares them", async () => {
    const { creator, episode } = await setupEpisode("friends");
    const spectator = newUserCookie();
    await api.predict({ episode_id: episode.id, pick: "friends" }, spectator);
    await api.reveal(episode.id, creator);

    const creatorView = await getEpisodeView(t.db, episode.id, userIdOf(creator));
    expect(creatorView?.box_score?.chemistry).toBeDefined();
    expect(creatorView?.confessionals).toHaveLength(2); // creators always see their own
    expect(creatorView?.debrief).toBeDefined();

    let view = await getEpisodeView(t.db, episode.id, userIdOf(spectator));
    expect(view?.confessionals).toBeUndefined(); // not shared yet
    expect(view?.box_score?.chemistry).toBeDefined(); // the box score is public once aired

    expect((await api.shareConfessionals(episode.id, true, spectator)).status).toBe(403); // not the host
    expect((await api.shareConfessionals(episode.id, true, creator)).status).toBe(200);

    view = await getEpisodeView(t.db, episode.id, userIdOf(spectator));
    expect(view?.confessionals).toHaveLength(2);
  });
});

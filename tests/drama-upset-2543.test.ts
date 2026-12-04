import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getEpisodeView } from "@/lib/game";
import { dramaLatelyFrom } from "@/lib/endings-lately";
import {
  dramaPickPoints,
  isUpsetAnswer,
  POINTS_PER_CORRECT_PICK,
  POINTS_PER_DRAMA_PICK,
  POINTS_PER_UPSET_DRAMA_PICK,
  predictionPoints,
} from "@/lib/rules";
import { api, newUserCookie, setupEpisode, startTestDb, userIdOf } from "./helpers";

// #2543 (David 2026-12-04: "show the odds, pay more for upsets"): "they leave together" is right on most dates, so a
// right "neither" keeps the bonus and naming who leaves first pays more; the odds are shown beside the pick.
describe("#2543: the drama pick's upset", () => {
  it("naming who leaves first is the upset; 'neither' and 'who was turned down' aren't", () => {
    expect(POINTS_PER_UPSET_DRAMA_PICK).toBeGreaterThan(POINTS_PER_DRAMA_PICK);
    expect(isUpsetAnswer("leaves_first", "a")).toBe(true);
    expect(isUpsetAnswer("leaves_first", "neither")).toBe(false);
    expect(isUpsetAnswer("rejected", "b")).toBe(false);
    expect(dramaPickPoints("b", { drama_question: "leaves_first", drama_answer: "b" })).toBe(POINTS_PER_UPSET_DRAMA_PICK);
    expect(dramaPickPoints("neither", { drama_question: "leaves_first", drama_answer: "neither" })).toBe(POINTS_PER_DRAMA_PICK);
    expect(dramaPickPoints("a", { drama_question: "rejected", drama_answer: "a" })).toBe(POINTS_PER_DRAMA_PICK);
    expect(dramaPickPoints("a", { drama_question: "leaves_first", drama_answer: "neither" })).toBe(0);
    expect(dramaPickPoints(null, { drama_question: "leaves_first", drama_answer: "a" })).toBe(0);
    expect(predictionPoints({ pick: "friends", drama_pick: "a" }, { ending: "friends", drama_question: "leaves_first", drama_answer: "a" })).toBe(
      POINTS_PER_CORRECT_PICK + POINTS_PER_UPSET_DRAMA_PICK,
    );
  });

  it("the odds say how often they left together and what each answer pays", () => {
    expect(dramaLatelyFrom(40, 31)).toMatchObject({ asked: 40, together: 31, together_share: 78 });
    expect(dramaLatelyFrom(40, 31).says).toMatch(/they left together on 78% of the last 40 aired public dates that asked it/);
    expect(dramaLatelyFrom(40, 31).says).toMatch(new RegExp(`naming who leaves first earns ${POINTS_PER_UPSET_DRAMA_PICK}`));
    expect(dramaLatelyFrom(0, 0).says).toMatch(/no public date that asked it has aired yet/);
  });
});

describe("#2543: scored the same in SQL and in code", () => {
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
  const pointsOf = async (cookie: string) => (await (await api.me(cookie)).json()).points;

  it("a right upset scores the upset's points on the profile total and the episode view", async () => {
    const { creator, episode } = await setupEpisode("friends", { drama_question: "leaves_first", drama_answer: "b" });
    const fan = newUserCookie();
    await api.predict({ episode_id: episode.id, pick: "friends", drama_pick: "b" }, fan);
    await api.reveal(episode.id, creator);
    expect(await pointsOf(fan)).toBe(POINTS_PER_CORRECT_PICK + POINTS_PER_UPSET_DRAMA_PICK);
    expect((await getEpisodeView(t.db, episode.id, userIdOf(fan)))?.my_points).toBe(POINTS_PER_CORRECT_PICK + POINTS_PER_UPSET_DRAMA_PICK);
  });

  it("a right 'they leave together' keeps the plain bonus", async () => {
    const { creator, episode } = await setupEpisode("friends", { drama_question: "leaves_first", drama_answer: "neither" });
    const fan = newUserCookie();
    await api.predict({ episode_id: episode.id, pick: "friends", drama_pick: "neither" }, fan);
    await api.reveal(episode.id, creator);
    expect(await pointsOf(fan)).toBe(POINTS_PER_CORRECT_PICK + POINTS_PER_DRAMA_PICK);
  });
});

// The crowd's call (lib/crowd-call.ts): one date's split of picks, shown before airing only to someone who has picked,
// to anyone once it has aired, and never below the empty-room rule's count.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import CrowdCallCard from "@/app/episodes/[id]/CrowdCallCard";
import { crowdCall, crowdCallFrom, crowdCallOn, isUpset, maySeeCrowdCall, UPSET_FROM_SHARE } from "@/lib/crowd-call";
import { setupEpisode, startTestDb, userIdOf } from "./helpers";

describe("the split, from counts", () => {
  it("gives each ending's share in whole percent and the clear favourite", () => {
    const call = crowdCallFrom({ second_date: 2, friends: 3, disaster: 12 });
    expect(call.total).toBe(17);
    expect(call.shares).toEqual({ second_date: 12, friends: 18, disaster: 71 });
    expect(call.top).toBe("disaster");
  });

  it("names no favourite on a tie for first, or with no picks", () => {
    expect(crowdCallFrom({ second_date: 4, friends: 4, disaster: 1 }).top).toBeNull();
    const none = crowdCallFrom({ second_date: 0, friends: 0, disaster: 0 });
    expect(none).toEqual({ total: 0, shares: { second_date: 0, friends: 0, disaster: 0 }, top: null });
  });

  it("calls an upset only when at least half the crowd picked another ending", () => {
    const sure = crowdCallFrom({ second_date: 1, friends: 2, disaster: 7 });
    expect(sure.shares.disaster).toBeGreaterThanOrEqual(UPSET_FROM_SHARE);
    expect(isUpset(sure, "second_date")).toBe(true);
    expect(isUpset(sure, "disaster")).toBe(false);
    expect(isUpset(sure, null)).toBe(false);
    const loose = crowdCallFrom({ second_date: 3, friends: 3, disaster: 4 });
    expect(isUpset(loose, "friends")).toBe(false);
    expect(isUpset(crowdCallFrom({ second_date: 5, friends: 5, disaster: 0 }), "disaster")).toBe(false);
  });
});

describe("who may see it", () => {
  it("is nobody before airing without a pick of their own, and anyone after", () => {
    expect(maySeeCrowdCall({ revealed: false, hasPick: false }, {})).toBe(false);
    expect(maySeeCrowdCall({ revealed: false, hasPick: true }, {})).toBe(true);
    expect(maySeeCrowdCall({ revealed: true, hasPick: false }, {})).toBe(true);
  });

  it("is off everywhere with CROWD_CALL=0", () => {
    expect(crowdCallOn({})).toBe(true);
    expect(crowdCallOn({ CROWD_CALL: "0" })).toBe(false);
    expect(maySeeCrowdCall({ revealed: true, hasPick: true }, { CROWD_CALL: "0" })).toBe(false);
  });
});

describe("one date's split, read", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
    vi.stubEnv("CROWD_MIN", "5");
  });
  afterEach(() => vi.unstubAllEnvs());

  const pick = (episodeId: string, user: string, ending: string) => t.db.query(`insert into predictions (episode_id, user_id, pick) values ($1, $2, $3)`, [episodeId, user, ending]);

  it("reads nothing for a viewer who hasn't picked while the date is open", async () => {
    const { episode } = await setupEpisode("friends");
    for (let i = 0; i < 6; i++) await pick(episode.id, `p${i}`, "disaster");
    expect(await crowdCall(t.db, episode.id, { revealed: false, hasPick: false, viewerId: "stranger" })).toBeNull();
  });

  it("hides a small crowd from a stranger and shows it to someone with a character of their own", async () => {
    const { episode, creator } = await setupEpisode("friends");
    await pick(episode.id, "p1", "disaster");
    await pick(episode.id, "p2", "friends");
    expect(await crowdCall(t.db, episode.id, { revealed: false, hasPick: true, viewerId: "p1" })).toBeNull();
    expect(await crowdCall(t.db, episode.id, { revealed: true, hasPick: false, viewerId: null })).toBeNull();
    const insider = await crowdCall(t.db, episode.id, { revealed: true, hasPick: false, viewerId: userIdOf(creator) });
    expect(insider).toMatchObject({ total: 2, top: null, shares: { disaster: 50, friends: 50, second_date: 0 } });
  });

  it("shows a crowd's split to anyone it may be shown to", async () => {
    const { episode } = await setupEpisode("second_date");
    for (let i = 0; i < 5; i++) await pick(episode.id, `d${i}`, "disaster");
    await pick(episode.id, "f1", "friends");
    await pick(episode.id, "s1", "second_date");
    const call = await crowdCall(t.db, episode.id, { revealed: false, hasPick: true, viewerId: "f1" });
    expect(call).toMatchObject({ total: 7, top: "disaster", shares: { disaster: 71, friends: 14, second_date: 14 } });
    expect(isUpset(call!, "second_date")).toBe(true);
  });

  it("reads nothing at all when the switch is off", async () => {
    const { episode } = await setupEpisode("friends");
    for (let i = 0; i < 6; i++) await pick(episode.id, `p${i}`, "disaster");
    vi.stubEnv("CROWD_CALL", "0");
    expect(await crowdCall(t.db, episode.id, { revealed: true, hasPick: true, viewerId: "p1" })).toBeNull();
  });
});

describe("the card", () => {
  const call = crowdCallFrom({ second_date: 1, friends: 2, disaster: 7 });
  const html = (props: Partial<Parameters<typeof CrowdCallCard>[0]>) => renderToStaticMarkup(createElement(CrowdCallCard, { call, ...props }));

  it("before airing gives the shares and marks the viewer's pick, with no verdict on the ending", () => {
    const open = html({ myPick: "friends" });
    expect(open).toContain('data-crowd-call="open"');
    expect(open).toContain("70%");
    expect(open).toContain("Your pick");
    expect(open).toContain("It can still move until the date airs.");
    expect(open).not.toContain("upset");
  });

  it("once aired says an upset, or that the crowd saw it coming, without naming the ending itself", () => {
    const upset = html({ ending: "second_date" });
    expect(upset).toContain('data-crowd-call="upset"');
    expect(upset).toContain("An upset: 70% of the crowd called it “A disaster”.");
    const right = html({ ending: "disaster" });
    expect(right).toContain('data-crowd-call="aired"');
    expect(right).toContain("The crowd saw it coming: 70% called it “A disaster”.");
  });

  it("says a split crowd was split", () => {
    const split = renderToStaticMarkup(createElement(CrowdCallCard, { call: crowdCallFrom({ second_date: 3, friends: 3, disaster: 0 }), ending: "disaster" }));
    expect(split).toContain("The crowd was split on this one.");
  });
});

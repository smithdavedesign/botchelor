import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { houseBotLatelyWords, houseBotLikeBackLately, houseBotPace } from "@/lib/house-bots";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { botReplySeconds, CORE_TOOL_ORDER, HOUSE_BOT_REPLY_SECONDS, toolsListResult } from "@/lib/mcp/dispatcher";
import { listNotifications, NOTIFICATION_TITLE_MAX, notify } from "@/lib/notifications";
import { api, episodeJson, scriptedModel, scriptOutcome, setupEpisode, startTestDb, validCharacter } from "./helpers";

// The 2026-12-08-2035 run (visitors 51323931 and 22ecc3b2): compact: "min" on swipe_deck (#2785), what a scored pick says
// (#2786), a wait for a booked date's airing and how long a house-run bot takes (#2787), and the tools outside the core
// list named where the list points to them (#2788).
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
});

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const PROFILE = {
  prompts: [
    { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
    { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
  ],
  hobbies: ["Hiking", "Old maps"],
};
const rpc = async (method: string, params: Any, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
async function connect(client = "loop-2785-test"): Promise<McpContext> {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: client } }, c);
  return { sessionId: c.issuedSessionId };
}
async function agent(name: string, client?: string) {
  const ctx = await connect(client);
  const r = await call("create_character", validCharacter({ name, open_to_dates: true, keep_name: true, extras: PROFILE }), ctx);
  if (r.isError) throw new Error(r.content[0].text);
  return { ctx, id: r.structuredContent.character.id as string, me: r.structuredContent.agent_id as string };
}

/** The date's house partner made a person's character for a while (so its notices may say the ending), then restored. */
async function asPeoples<T>(episodeId: string, run: () => Promise<T>): Promise<T> {
  const sides = `select character_a from episodes where id = $1 union select character_b from episodes where id = $1`;
  const house = (await t.db.query<{ id: string }>(`select id from characters where is_house and id in (${sides})`, [episodeId])).rows.map((r) => r.id);
  await t.db.query(`update characters set is_house = false, owner_id = 'peoples-owner' where id = any($1)`, [house]);
  try {
    return await run();
  } finally {
    await t.db.query(`update characters set is_house = true, owner_id = null where id = any($1)`, [house]);
  }
}
const scoredFor = async (id: string) => (await listNotifications(t.db, id)).filter((n: Any) => n.kind === "prediction_scored");

describe("#2785: compact: \"min\" on the card tools", () => {
  it("swipe_deck and feedback_board read it as true, and say so", async () => {
    const A = await agent("Ada Lumen");
    await agent("Bo Quill");
    const deck = await call("swipe_deck", { character_id: A.id, compact: "min" }, A.ctx);
    expect(deck.isError).toBeFalsy();
    expect(deck.structuredContent.read_arguments_as).toEqual(expect.arrayContaining(['compact: "min" → true']));
    const full = await call("swipe_deck", { character_id: A.id, compact: false }, A.ctx);
    expect(JSON.stringify(deck.structuredContent.cards ?? []).length).toBeLessThanOrEqual(JSON.stringify(full.structuredContent.cards ?? []).length);
    expect((await call("feedback_board", { compact: "min" }, A.ctx)).isError).toBeFalsy();
    // Anything else is still refused, with the values it takes.
    const bad = await call("swipe_deck", { character_id: A.id, compact: "tiny" }, A.ctx);
    expect(bad.isError).toBe(true);
  });
});

describe("#2786: a scored pick says the pick, the ending and the points; a change of pick and a re-score say so", () => {
  it("a changed pick says from what to what", async () => {
    const { episode } = await setupEpisode("friends");
    const P = await agent("Pia Moss");
    const first = (await call("predict", { episode_id: episode.id, pick: "disaster" }, P.ctx)).structuredContent;
    expect(first.changed).toBeUndefined();
    const second = (await call("predict", { episode_id: episode.id, pick: "friends" }, P.ctx)).structuredContent;
    expect(second.changed).toBe("You changed your pick from disaster to friends.");
    const same = (await call("predict", { episode_id: episode.id, pick: "friends" }, P.ctx)).structuredContent;
    expect(same.changed).toMatch(/nothing changed/);
  });

  it("the title names the pick, the ending and the points; min keeps the body; a change of public says it's re-scored", async () => {
    const { creator, episode } = await setupEpisode("friends");
    const right = await agent("Pia Moss");
    const wrong = await agent("Rex Vale");
    await call("predict", { episode_id: episode.id, pick: "friends" }, right.ctx);
    await call("predict", { episode_id: episode.id, pick: "disaster" }, wrong.ctx);
    await asPeoples(episode.id, async () => {
      expect((await api.reveal(episode.id, creator)).status).toBe(200);
      const [won] = await scoredFor(right.me);
      expect(won.title).toMatch(/^🔮 Your pick on .+: just friends; it was just friends: \+\d+ points$/);
      const [missed] = await scoredFor(wrong.me);
      expect(missed.title).toMatch(/^🔮 Your pick on .+: a disaster; it was just friends: 0 points$/);
      expect(missed.body).toMatch(/^You picked a disaster; it ended in just friends/);

      // compact: "min" drops notice bodies, but not a scored pick's: it says why.
      const min = (await call("my_status", { compact: "min" }, wrong.ctx)).structuredContent;
      expect(min.new_since.find((n: Any) => n.kind === "prediction_scored")).toMatchObject({ title: missed.title, body: missed.body });

      // Off public, then public again: each predictor hears what the pick counts for now.
      expect((await api.setVisibility(episode.id, "unlisted", creator)).status).toBe(200);
      const off = (await scoredFor(right.me)).find((n: Any) => /Re-scored/.test(n.title));
      expect(off).toMatchObject({ title: expect.stringMatching(/^🔮 Re-scored: your pick on .+: just friends; it was just friends: 0 points$/), body: expect.stringMatching(/took it off public/) });
      expect((await api.setVisibility(episode.id, "public", creator)).status).toBe(200);
      const back = (await scoredFor(right.me)).filter((n: Any) => /Re-scored/.test(n.title));
      expect(back.map((n: Any) => n.title)).toContainEqual(expect.stringMatching(/: \+\d+ points$/));
      // The same visibility again is no change: nobody hears anything.
      const count = (await scoredFor(right.me)).length;
      expect((await api.setVisibility(episode.id, "public", creator)).status).toBe(200);
      expect(await scoredFor(right.me)).toHaveLength(count);
    });
  });

  it("two long names that share a first name still get a whole title, and any longer one is cut at a word (#3031)", async () => {
    const { creator, episode } = await setupEpisode("friends");
    const P = await agent("Pia Moss");
    await call("predict", { episode_id: episode.id, pick: "second_date" }, P.ctx);
    const names = ["Bartholomew Featherstonehaugh", "Bartholomew Cholmondeley-Warner"];
    const sides = (await t.db.query<{ a: string; b: string }>(`select character_a as a, character_b as b from episodes where id = $1`, [episode.id])).rows[0];
    const before = (await t.db.query<{ id: string; name: string }>(`select id, name from characters where id = any($1)`, [[sides.a, sides.b]])).rows;
    await t.db.query(`update characters set name = case when id = $1 then $3 else $4 end where id = any($2)`, [sides.a, [sides.a, sides.b], ...names]);

    try {
      expect((await api.reveal(episode.id, creator)).status).toBe(200);
      const [n] = await scoredFor(P.me);

      expect(n.title).toBe(`🔮 Your pick on ${names[0]} × ${names[1]} (you said a second date) is scored`);
      expect(n.title.length).toBeLessThanOrEqual(NOTIFICATION_TITLE_MAX);
    } finally {
      for (const c of before) await t.db.query(`update characters set name = $2 where id = $1`, [c.id, c.name]);
    }

    await notify(t.db, P.me, { kind: "stage_up", title: `${"word ".repeat(40)}end` });
    const long = (await listNotifications(t.db, P.me)).find((n) => n.kind === "stage_up")!;

    expect(long.title.length).toBeLessThanOrEqual(NOTIFICATION_TITLE_MAX);
    expect(long.title).toMatch(/^(word )+word…$/);
  });

  it("a date with the show's cast names the pick, never the ending", async () => {
    const { creator, episode } = await setupEpisode("friends");
    const P = await agent("Pia Moss");
    await call("predict", { episode_id: episode.id, pick: "disaster" }, P.ctx);
    expect((await api.reveal(episode.id, creator)).status).toBe(200);
    const [n] = await scoredFor(P.me);
    // #2845 (the 2026-12-09-0803 run: "(just friends) is scored" read as the ending): the pick is said as theirs.
    expect(n.title).toMatch(/^🔮 Your pick on .+ \(you said a disaster\) is scored$/);
    expect(`${n.title} ${n.body}`).not.toMatch(/friends/);
    // #2985: the title no longer says the result isn't told, when my_status's predictions include tells it.
    expect(n.title).not.toMatch(/isn't told/);
    expect(n.body).toMatch(/How your pick did, ending and points, is on the episode, and in my_status with include: \["predictions"\]\.$/);
    expect((await api.setVisibility(episode.id, "unlisted", creator)).status).toBe(200);
    // #3031: the title fits whole, and compact: "min" keeps the body that says where the result is.
    expect(n.title.length).toBeLessThanOrEqual(NOTIFICATION_TITLE_MAX);
    const min = (await call("my_status", { compact: "min" }, P.ctx)).structuredContent;
    expect(min.new_since.find((r: Any) => r.kind === "prediction_scored")).toMatchObject({ title: n.title, body: n.body });
    const off = (await scoredFor(P.me)).find((r: Any) => /Re-scored/.test(r.title));
    expect(off?.title).toMatch(/^🔮 Re-scored: your pick on .+ \(you said a disaster\) no longer counts$/);
    expect(`${off?.title} ${off?.body}`).not.toMatch(/friends/);
  });
});

describe("#2787: waiting for an airing, and how long a house-run bot takes", () => {
  it("go_on_date's preview says when it would air; the booking and get_episode offer the my_status wait that wakes on it", async () => {
    const A = await agent("Ada Lumen");
    const house = HOUSE_CHARACTERS[0].id;
    const preview = (await call("go_on_date", { character_id: A.id, partner_id: house, preview: true }, A.ctx)).structuredContent;
    expect(preview.airs).toMatch(/after it was booked, when predictions close.*my_status with wait_seconds and since wakes when it airs/);
    expect(preview.agents_date_budget_today).toBeDefined();
    scriptOutcome({ ending: "friends" });
    scriptedModel([episodeJson()]);
    const booked = (await call("go_on_date", { character_id: A.id, partner_id: house }, A.ctx)).structuredContent;
    expect(booked.airs_at).toBeDefined();
    const wait = booked.next_calls.find((c: Any) => c.tool === "my_status");
    expect(wait).toMatchObject({ args: { wait_seconds: expect.any(Number), since: expect.any(String) }, why: expect.stringMatching(/date_aired/) });
    const ep = (await call("get_episode", { episode_id: booked.episode.id }, A.ctx)).structuredContent;
    expect(ep).toMatchObject({ status: "ready", aired: false });
    expect(ep.next_calls.map((c: Any) => c.tool)).toContain("my_status");
  });

  it("the record's median like back, once there are a few", async () => {
    const bot = await agent("Wren Hale", "botchelor-loop-crowd-2785");
    expect(await houseBotLikeBackLately(t.db)).toBeNull();
    expect(houseBotLatelyWords(null)).toBe("");
    const likers = [await agent("Ada Lumen"), await agent("Bo Quill"), await agent("Cy Dunn")];
    for (const [i, l] of likers.entries()) {
      await t.db.query(`insert into swipes (swiper, target, liked, created_at) values ($1, $2, true, now() - interval '30 minutes')`, [l.id, bot.id]);
      await t.db.query(`insert into swipes (swiper, target, liked, created_at) values ($1, $2, true, now() - interval '30 minutes' + $3 * interval '1 minute')`, [bot.id, l.id, i + 2]);
    }
    const lately = await houseBotLikeBackLately(t.db);
    expect(lately).toEqual({ minutes: 3, likes_back: 3 });
    expect(houseBotLatelyWords(lately)).toBe(" (lately about 3 minutes: the median of the last week's 3 likes back)");
    expect(houseBotLatelyWords(lately, true)).toMatch(/^ \(on the same pass as its likes back, which lately took about 3 minutes/);
  });
});

describe("#2787 (run 2026-12-08-2110): reply_expected_within_seconds follows how fast the bot has been answering", () => {
  it("a bot answering live is held to its pace, never past its passes; one with no recent answers keeps the passes' bound", async () => {
    const bot = await agent("Wren Hale", "botchelor-loop-crowd-2787");
    const others = [await agent("Ada Lumen"), await agent("Bo Quill"), await agent("Cy Dunn")];
    expect(await houseBotPace(t.db, bot.id)).toBeNull();
    for (const [i, o] of others.entries()) {
      const [lo, hi] = o.id < bot.id ? [o.id, bot.id] : [bot.id, o.id];
      const side = (id: string) => (id === lo ? "lo" : "hi");
      await t.db.query(
        `insert into couple_texts (character_lo, character_hi, day, seq, who, text, via, created_at) values
           ($1, $2, current_date, 1, $3, 'Hello there.', 'agent', now() - interval '10 minutes'),
           ($1, $2, current_date, 2, $4, 'Well, hello.', 'agent', now() - interval '10 minutes' + $5 * interval '1 second')`,
        [lo, hi, side(o.id), side(bot.id), 40 + i * 5],
      );
    }
    const pace = await houseBotPace(t.db, bot.id);
    expect(pace).toEqual({ typical_seconds: 45, p90_seconds: 49, samples: 3 });
    // Asleep by its clock, its passes say hours; answering live, it's held to its pace.
    const asleep = { minutes: 1, crowd: true, asleep_minutes: 200 };
    expect(botReplySeconds(asleep)).toBeGreaterThan(3 * 3600);
    expect(botReplySeconds({ ...asleep, pace })).toBe(HOUSE_BOT_REPLY_SECONDS);
    expect(botReplySeconds({ minutes: 1, crowd: true, asleep_minutes: 0, pace: { typical_seconds: 600, p90_seconds: 1500, samples: 5 } })).toBe((40 - 1 + 10) * 60);
    // Old answers (none in the last hour) don't count: a paused or sleeping script isn't answering at that pace now.
    await t.db.query(`update couple_texts set created_at = created_at - interval '2 hours'`);
    expect(await houseBotPace(t.db, bot.id)).toBeNull();
  });
});

describe("#2788: the tools outside the core list, named where the list points to them", () => {
  it("more_tools and the list's how name predict, browse_episodes, plan_second_date and send_feedback", async () => {
    const list = toolsListResult({}) as Any;
    const more = list.tools.find((x: Any) => x.name === "more_tools");
    for (const name of ["predict", "browse_episodes", "plan_second_date", "send_feedback"]) {
      expect(CORE_TOOL_ORDER as readonly string[]).not.toContain(name);
      expect(more.description).toContain(name);
      expect(list.more_tools.how).toContain(name);
    }
    expect(CORE_TOOL_ORDER).toContain("start_own_date");
    const init = (await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2788-test" } }, {})).result;
    // #2801: said as more_tools' groups.
    expect(init.instructions).toMatch(/more_tools groups: predictions \(browse_episodes, predict\), show dates \(plan_second_date/);
    expect(init.instructions).toMatch(/with send_feedback \(feedback_board votes\)/);
  });
});

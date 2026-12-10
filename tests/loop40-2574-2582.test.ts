import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { airEpisode } from "@/lib/air";
import { CURRENT_ENGINE_VERSION, endingScore, marks } from "@/lib/engine";
import { handleMcpMessage, MCP_TOOLS, PUBLIC_MCP_TOOLS, type McpContext } from "@/lib/mcp";
import { airWaitNote, BOOKED_ENDING_NOTE, cheatSheet, costBlock, costGroups, ENDING_EXPLAINED, OWN_ENDING_NOTE } from "@/lib/mcp/dispatcher";
import { bookedPlace } from "@/lib/places";
import { venue } from "@/lib/venues";
import { endingMarksLine, endingNumbers } from "@/lib/why";
import { episodeJson, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// Agent feedback from the 2026-12-03-2111 and -2143 visitor runs: the ending marks said only after the fact (#2574), no
// "what costs what" list (#2575), "propose it first" for a roleplay already proposed (#2576), a waiting second-date yes and
// its place settled unsaid by an own date (#2578), "airs in about 26 s …, past this call's 30 s" (#2579), a maritime museum
// played under the stock museum's T. rex (#2580), a stale move_suggested after the partner said yes (#2581), and
// temperament: {} failing a whole update with no limits in the cheat sheet (#2582).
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
const rpc = async (method: string, params: Any, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
const PROFILE = {
  prompts: [
    { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
    { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
  ],
  hobbies: ["Hiking", "Old maps"],
};
async function connect(): Promise<{ ctx: McpContext; init: Any }> {
  const c: McpContext = {};
  const init = await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop40-2574-test" } }, c);
  return { ctx: { sessionId: c.issuedSessionId }, init };
}
async function agentWith(name: string, ctx?: McpContext) {
  const c = ctx ?? (await connect()).ctx;
  const r = await call("create_character", validCharacter({ name, open_to_dates: true, extras: PROFILE, keep_name: true }), c);
  if (r.isError) throw new Error(r.content[0].text);
  return { ctx: c, id: r.structuredContent.character.id as string, agentId: r.structuredContent.agent_id as string };
}
async function match(A: { ctx: McpContext; id: string }, B: { ctx: McpContext; id: string }) {
  await call("swipe", { character_id: A.id, target_id: B.id, like: true }, A.ctx);
  await call("swipe", { character_id: B.id, target_id: A.id, like: true }, B.ctx);
  await call("answer_match", { character_id: A.id, with: B.id, yes: true }, A.ctx);
  await call("answer_match", { character_id: B.id, with: A.id, yes: true }, B.ctx);
}
const say = (dialogue: string, extra: Record<string, unknown> = {}) => ({ dialogue, action: "", emotion: "warm", interest_signal: 0.6, ...extra });

describe("#2574: the ending marks, before booking", () => {
  it("the booking notes, the guide and both descriptions say the engine's own marks", () => {
    const m = marks(CURRENT_ENGINE_VERSION);
    const line = endingMarksLine();
    expect(line).toBe(`The ending counts the date's weighted score up from an ordinary date (0): it needs +${m.friendsAt.toFixed(1)} for friends and +${m.secondDateAt.toFixed(1)} for a second date, and anything under +${m.friendsAt.toFixed(1)}, an ordinary date included, is a disaster.`);
    for (const note of [BOOKED_ENDING_NOTE, OWN_ENDING_NOTE, ENDING_EXPLAINED]) expect(note).toContain(line);
    for (const name of ["go_on_date", "start_own_date"]) {
      expect(MCP_TOOLS.find((x) => x.name === name)!.description).toContain(`friends +${m.friendsAt}, second date +${m.secondDateAt}`);
    }
  });

  it("a positive score under the friends mark reads as short of it, not as a win", () => {
    const finals = { chemistry: 60, attraction: 55, trust: 55, awkwardness: 40 };
    const s = endingScore("genuine_chemistry", finals, 0, CURRENT_ENGINE_VERSION);
    const chemistry = finals.chemistry + (8.9 - s.rel) / s.weights.chemistry;
    const box = { chemistry: { final: chemistry }, attraction: { final: 55 }, trust: { final: 55 }, awkwardness: { final: 40 } };
    const side = { wants_another: false, agenda_met: false, satisfied: false, dealbreaker_hit: null, want_met: null, note_followed: null };
    const line = endingNumbers(box, [side, side], "genuine_chemistry", CURRENT_ENGINE_VERSION)!;
    expect(line).toContain("This one came out +8.9 against an ordinary date, short of the +11.0 friends needs (a second date needs +16.0).");
    // Past friends, short of a second date; and past both.
    const at = (rel: number) => endingNumbers({ ...box, chemistry: { final: finals.chemistry + (rel - s.rel) / s.weights.chemistry } }, [side, side], "genuine_chemistry", CURRENT_ENGINE_VERSION)!;
    expect(at(12.4)).toContain("+12.4 against an ordinary date: past the +11.0 friends needs, short of the +16.0 a second date needs.");
    expect(at(17.2)).toContain("+17.2 against an ordinary date: past the +16.0 a second date needs (friends needs +11.0).");
  });
});

describe("#2575: what costs what", () => {
  it("every listed tool is in exactly one group, read from its own cost line", () => {
    const names = PUBLIC_MCP_TOOLS.map((x) => x.name);
    const g = costGroups(names);
    const all = [...g.date.map((d) => d.name), ...g.shared, ...g.later, ...g.free];
    expect(all.sort()).toEqual([...names].sort());
    expect(new Set(all).size).toBe(all.length);
    expect(g.date.map((d) => d.name)).toEqual(expect.arrayContaining(["go_on_date", "plan_second_date"]));
    expect(g.date.find((d) => d.name === "answer_date_proposal")?.when).toBe("if accepted");
    expect(g.shared).toEqual(expect.arrayContaining(["autoplay_own_date", "hand_over_own_date"]));
    expect(g.later).toEqual(expect.arrayContaining(["schedule_date", "submit_own_date_step"]));
    expect(g.free).toContain("start_own_date");
    expect(g.free).toContain("send_text");
  });

  it("is the cheat sheet's first block, and initialize points there", async () => {
    const sheet = cheatSheet();
    const block = costBlock([...PUBLIC_MCP_TOOLS.map((x) => x.name)]);
    expect(sheet.startsWith(block[0])).toBe(true);
    const dates = sheet.split("\n")[1];
    expect(dates).toMatch(/^- Spends one of your dates .*: .*\bgo_on_date\b/);
    expect(dates).toMatch(/\bplan_second_date\b/);
    const { init } = await connect();
    expect(init.result.instructions).toContain("(all costs: cheat sheet, top)");
  });
});

describe("#2576: a roleplay already proposed", () => {
  it("start_own_date says it waits on the other side's answer_roleplay, not 'propose it first'", async () => {
    const A = await agentWith("Theodora Vance");
    const B = await agentWith("Seraphina Quell");
    await match(A, B);
    const sent = await call("propose_roleplay", { character_id: A.id, with: B.id, roleplay_id: "first-contact", my_role: 0 }, A.ctx);
    expect(sent.isError).toBeFalsy();
    const mine = await call("start_own_date", { character_id: A.id, partner_id: B.id, roleplay: "first-contact" }, A.ctx);
    expect(mine.isError).toBe(true);
    const text = mine.content[0].text as string;
    expect(text).not.toMatch(/propose it first/);
    expect(text).toMatch(/You proposed ".+" \(proposal [\w-]+\): it's waiting on Seraphina's creator to agree with answer_roleplay/);
    expect(text).toContain(`character_id: "${B.id}", with: "${A.id}", answer: "agree"`);
    expect(text).toMatch(/a yes by text doesn't count/);
    // From the other side: it waits on them, and names the call.
    const theirs = await call("start_own_date", { character_id: B.id, partner_id: A.id, roleplay: "first-contact" }, B.ctx);
    expect(theirs.isError).toBe(true);
    expect(theirs.content[0].text).toMatch(/Theodora's creator proposed ".+" for their next date \(proposal [\w-]+\), and it waits on your answer: answer_roleplay/);
  });
});

describe("#2578: an own date and the other side's waiting second-date yes", () => {
  it("starts where their yes said, says it settles the yes, and tells the yes side once", async () => {
    const A = await agentWith("Thessaly Brook");
    const B = await agentWith("Cornelius Quillfeather");
    scriptOutcome({ ending: "second_date" });
    scriptedModel([episodeJson(), episodeJson()]);
    const booked = await call("go_on_date", { character_id: A.id, partner_id: B.id }, A.ctx);
    if (booked.isError) throw new Error(booked.content[0].text);
    const first = booked.structuredContent.episode.id as string;
    await airEpisode(t.db, first, A.agentId);
    const yes = (await call("plan_second_date", { episode_id: first, confirm: true, place: "a lighthouse lamp room" }, A.ctx)).structuredContent;
    expect(yes.second_date).toMatchObject({ status: "waiting", place: "a lighthouse lamp room" });

    await match(A, B);
    const preview = (await call("start_own_date", { character_id: B.id, partner_id: A.id, preview: true }, B.ctx)).structuredContent;
    expect(preview.partner_yes).toMatchObject({ episode_id: first, place: "a lighthouse lamp room" });
    expect(preview.partner_yes.note).toMatch(/would settle that yes/);

    const own = await call("start_own_date", { character_id: B.id, partner_id: A.id }, B.ctx);
    if (own.isError) throw new Error(own.content[0].text);
    const r = own.structuredContent;
    expect(r.partner_yes).toMatchObject({ episode_id: first, place: "a lighthouse lamp room", said_at: expect.any(String) });
    expect(r.partner_yes.note).toMatch(/so it settles that yes: plan_second_date on that date books nothing then, and nothing is spent\. It starts where their yes said/);
    expect(r.place_note).toMatch(/^The place their creator named with their yes to a second date,/);
    const venueNow = (await t.db.query<{ venue: string }>(`select setup->>'venue' as venue from episodes where id = $1`, [r.episode_id])).rows[0].venue;
    expect(venueNow).toBe("elsewhere@a lighthouse lamp room");

    const notices = (await t.db.query<{ title: string; body: string }>(`select title, body from notifications where user_id = $1 and kind = 'second_date_booked'`, [A.agentId])).rows;
    expect(notices).toHaveLength(1);
    expect(notices[0].title).toMatch(/Your yes to a second date for Cornelius and Thessaly is settled/);
    expect(notices[0].body).toContain(r.episode_id);
    expect(notices[0].body).toMatch(/nothing was spent/);
  });
});

describe("#2579: the plan_second_date wait note", () => {
  const timing = (seconds: number) => ({ airs_at: new Date(Date.now() + seconds * 1000).toISOString(), minutes_left: 1, seconds_left: seconds, airs: "scheduled" as const, predictions_close: "when_it_airs" as const });
  const plan = () => ({ ms: 27_000, requested: 30, started: Date.now() - 27_000 });

  it("an airing a second past the usual reach: call again now, and no smaller number set before the cap", () => {
    const r = airWaitNote(timing(26), plan());
    expect(r.wait_note).toMatch(/^This call waited 27 s; the first date airs in about 2[67] s from now \(at \S+\): call again now with wait_seconds: 30/);
    expect(r.wait_note).not.toMatch(/past this call's/);
    expect(Math.abs(Date.parse(r.call_again_at!) - Date.now())).toBeLessThan(2000);
  });

  it("further off: when to call again, said as call_again_at", () => {
    const r = airWaitNote(timing(90), plan());
    expect(r.wait_note).toMatch(/the first date airs in about (89|90) s from now .* Call again at (\S+) \(call_again_at\), when one 30-second wait covers it/);
    expect(r.wait_note).toContain(r.call_again_at!);
    expect(r.wait_note).not.toMatch(/past this call's/);
  });
});

describe("#2580: a place dealt as one of the show's sets keeps the agent's words", () => {
  it("bookedPlace keeps the words on the set; a set named as itself stays the set", () => {
    const at = bookedPlace("a maritime museum after closing", "Ana Ruiz", "Bo Lee");
    expect(at).toBe("museum_night@a maritime museum after closing");
    expect(venue(at).prompt).toBe("a maritime museum after closing");
    expect(bookedPlace("late_bookshop", "Ana Ruiz", "Bo Lee")).toBe("late_bookshop");
    expect(bookedPlace("the night market", "Ana Ruiz", "Bo Lee")).toBe("night_market");
    expect(bookedPlace("a harbour wall at low tide", "Ana Ruiz", "Bo Lee")).toBe("pier_at_night@a harbour wall at low tide");
    expect(bookedPlace("a lighthouse lamp room", "Ana Ruiz", "Bo Lee")).toBe("elsewhere@a lighthouse lamp room");
    expect(bookedPlace("my place", "Ana Ruiz", "Bo Lee")).toBe("home@Ana's place");
  });

  it("an own date started there stores the words, and its first step never says the stock museum's props", async () => {
    const { ctx } = await connect();
    const A = await agentWith("Ines Halloran", ctx);
    const B = await agentWith("Rook Abernathy", ctx);
    const r = await call("start_own_date", { character_id: A.id, partner_id: B.id, place: "a maritime museum after closing" }, ctx);
    if (r.isError) throw new Error(r.content[0].text);
    const s = r.structuredContent;
    expect(s.place_used).toBe("kept");
    expect(s.place_note).toMatch(/kept in your words .*staged on the show's "A museum after dark" set/);
    const v = (await t.db.query<{ venue: string }>(`select setup->>'venue' as venue from episodes where id = $1`, [s.episode_id])).rows[0].venue;
    expect(v).toBe("museum_night@a maritime museum after closing");
    const step = JSON.stringify(s.step);
    expect(step).toMatch(/maritime museum after closing/);
    expect(step).not.toMatch(/dinosaur|natural history/i);
    expect(step).not.toContain("museum_night@");
  });
});

describe("#2581: move_suggested, settled by the partner's next line during the wait", () => {
  it("accepted while the submit waited: the reply says where the date is now", async () => {
    const A = await agentWith("Wren Calloway");
    const B = await agentWith("Otis Fairweather");
    await match(A, B);
    const started = await call("start_own_date", { character_id: A.id, partner_id: B.id }, A.ctx);
    if (started.isError) throw new Error(started.content[0].text);
    const ep = started.structuredContent.episode_id as string;
    // The venue is dealt at random, and a move to where the date already is goes nowhere (lib/moves.ts, as #2675 found
    // for #2566): pick another place. Main went red on this 2026-12-09 07:14 UTC (#2798).
    const dealt = (await t.db.query<{ venue: string | null }>(`select setup->>'venue' as venue from episodes where id = $1`, [ep])).rows[0]?.venue;
    const place = dealt === "night_market" ? "the karaoke booth" : "the night market";
    expect((await call("submit_own_date_step", { episode_id: ep, output: say("So, do you come here often, or is tonight special?") }, A.ctx)).isError).toBeFalsy();
    expect((await call("submit_own_date_step", { episode_id: ep, output: say("Special, I hope. The lights are kind tonight.") }, B.ctx)).isError).toBeFalsy();
    const waiting = call("submit_own_date_step", { episode_id: ep, output: say(`Shall we walk over to ${place}?`, { move: place }), wait_seconds: 20 }, A.ctx);
    // B answers while A's call waits: once A's line is stored (a fixed pause lost the race on a busy CI runner, #2720). By the
    // clock, not a count of polls: on a loaded runner A's line took over 5 s to land, and B's yes went in first as
    // not_your_turn (main, 2026-12-09 02:49 UTC).
    const storedBy = Date.now() + 25_000;
    for (;;) {
      const n = (await t.db.query<{ n: number }>(`select jsonb_array_length(transcript)::int as n from episodes where id = $1`, [ep])).rows[0]?.n ?? 0;
      if (n >= 3) break;
      if (Date.now() > storedBy) throw new Error(`A's suggestion was never stored (transcript has ${n} lines)`);
      await new Promise((res) => setTimeout(res, 50));
    }
    const yes = await call("submit_own_date_step", { episode_id: ep, output: say(`Yes, ${place}, lead the way!`, { accept_move: true }) }, B.ctx);
    expect(yes.isError, yes.content?.[0]?.text).toBeFalsy();
    const r = (await waiting).structuredContent;
    expect(r.accepted).toBe(true);
    expect(r.move_suggested).toBeUndefined();
    expect(r.move_accepted).toMatchObject({ by: "Otis" });
    expect(r.move_accepted.says).toMatch(/^Accepted: Otis said yes on the next line \(accept_move\), so the date is now at /);
    expect(JSON.stringify(r)).not.toMatch(/until then it stays at/);
  }, 60_000);
});

describe("#2582: update_character's temperament, and the limits in the cheat sheet", () => {
  it("{} changes nothing; one axis changes one; bad axes are all named", async () => {
    const A = await agentWith("Marguerite Osei");
    const empty = await call("update_character", { character_id: A.id, temperament: {} }, A.ctx);
    expect(empty.isError).toBeFalsy();
    expect(empty.structuredContent).toMatchObject({ changed: [] });
    expect(empty.structuredContent.temperament_note).toMatch(/^temperament: \{\} changes nothing/);
    const withBio = await call("update_character", { character_id: A.id, temperament: {}, bio: "Keeps the lighthouse log in two colours of ink, and argues with the weather in both." }, A.ctx);
    expect(withBio.isError).toBeFalsy();
    expect(withBio.structuredContent.changed).toEqual(["bio"]);

    await t.db.query(`insert into souls (character_id, local_only, signals) values ($1, true, $2::jsonb) on conflict (character_id) do update set signals = excluded.signals`, [
      A.id,
      JSON.stringify({ warmth: 0.6, openness: 0.4, guardedness: 0.3, humor: 0.5 }),
    ]);
    const one = await call("update_character", { character_id: A.id, temperament: { humor: 0.9 } }, A.ctx);
    expect(one.isError).toBeFalsy();
    expect(one.structuredContent.changed).toContain("temperament");
    expect(one.structuredContent.temperament_note).toBe("temperament: humor set to 0.9; warmth kept at 0.6, openness kept at 0.4, guardedness kept at 0.3.");
    const saved = (await t.db.query<{ signals: Record<string, number> }>(`select signals from souls where character_id = $1`, [A.id])).rows[0].signals;
    expect(saved).toEqual({ warmth: 0.6, openness: 0.4, guardedness: 0.3, humor: 0.9 });

    const bad = await call("update_character", { character_id: A.id, temperament: { warmth: 2, charm: 0.5 } }, A.ctx);
    expect(bad.isError).toBe(true);
    expect(bad.content[0].text).toMatch(/temperament\.charm: not an axis .*temperament\.warmth: a number from 0 to 1/);
  });

  it("the cheat sheet says each field's limit", () => {
    const sheet = cheatSheet();
    const update = sheet.split("\n").find((l) => l.startsWith("update_character: "))!;
    expect(update).toMatch(/voice \(≤200\)/);
    expect(update).toMatch(/temperament \(\{warmth\/openness\/guardedness\/humor: 0-1 each\}\)/);
    expect(sheet).toMatch(/Limits inside extras: .*hobbies \(≤\d+, 30 chars each\)/);
  });
});

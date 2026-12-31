import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { normaliseArgs } from "@/lib/mcp/dispatcher";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { notify } from "@/lib/notifications";
import { createMatch } from "@/lib/swipes";
import { HOUSE_IDEAS } from "@/lib/show-ideas";
import { heartbeat } from "@/lib/mcp/heartbeat";
import { episodeJson, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";
import { strayNames } from "@/lib/quality";

// The 2026-12-01/02 visitor runs: argument names agents guess, and errors that don't name the argument.
// #2440 #2446 #2473 #2474 #2475 #2477 #2479 #2482 #2489; waits: #2485 #2505 #2506.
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
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
async function agent(name: string) {
  const ctx: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "botchelor-issues-args-test" } }, ctx);
  const session = { sessionId: ctx.issuedSessionId };
  const made = (await call("create_character", validCharacter({ name, keep_name: true }), session)).structuredContent;
  return { ctx: session, agentId: made.agent_id as string, id: made.character.id as string };
}

describe("aliases agents guess (pure)", () => {
  it("#2473/#2474: post_confessional reads body and episode_id; upvote_confessional reads id", () => {
    expect(normaliseArgs("post_confessional", { character_id: "c", body: "hi", episode_id: "e" }).args).toEqual({ character_id: "c", text: "hi", about_episode: "e" });
    expect(normaliseArgs("upvote_confessional", { id: "x" }).args).toEqual({ confessional_id: "x" });
  });
  it("#2474: upvote_confessional sets a character_id aside instead of refusing", () => {
    const r = normaliseArgs("upvote_confessional", { confessional_id: "x", character_id: "c" });
    expect(r.args).toEqual({ confessional_id: "x" });
    expect(r.aliased.join(" ")).toMatch(/character_id: set aside/);
  });
  it("#2475: vote_show_idea reads answer as the switches it names, leaving the others as they were", () => {
    expect(normaliseArgs("vote_show_idea", { idea_id: "i", answer: "watch" }).args).toEqual({ idea_id: "i", watch: true });
    expect(normaliseArgs("vote_show_idea", { idea_id: "i", answer: ["watch", "produce"] }).args).toEqual({ idea_id: "i", watch: true, produce: true });
    // A word that isn't a switch leaves answer as it was (and the refusal names the switches).
    expect(normaliseArgs("vote_show_idea", { idea_id: "i", answer: "maybe" }).args).toEqual({ idea_id: "i", answer: "maybe" });
  });
  it("#2482: create_character reads job as bio when no bio is given", () => {
    expect(normaliseArgs("create_character", { name: "A", job: "lighthouse keeper" }).args).toMatchObject({ bio: "lighthouse keeper" });
    expect(normaliseArgs("create_character", { name: "A", bio: "b", job: "j" }).args).toMatchObject({ bio: "b", job: "j" });
  });
  it("#2440: reflect_on_date reads note as the reflection", () => {
    expect(normaliseArgs("reflect_on_date", { episode_id: "e", note: "I talked too much." }).args).toEqual({ episode_id: "e", reflection: "I talked too much." });
  });
  it("#2446: get_episode's compact is the date without its lines", () => {
    expect(normaliseArgs("get_episode", { episode_id: "e", compact: true }).args).toEqual({ episode_id: "e", include_transcript: false });
  });
});

describe("through the dispatcher", () => {
  it("#2446: compact on a tool with no shorter reply runs with no warning", async () => {
    const A = await agent("Ada Lumen");
    const r = await call("my_dates", { compact: true }, A.ctx);
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent.warning).toBeUndefined();
    expect(r.structuredContent.ignored_arguments).toBeUndefined();
    expect(r.structuredContent.read_arguments_as.join(" ")).toMatch(/compact: my_dates has no shorter reply/);
  });

  it("#2482: strict: true refuses an argument the tool doesn't take, and nothing runs", async () => {
    const A = await agent("Ada Lumen");
    const r = await call("my_dates", { strict: true, colour: "blue" }, A.ctx);
    expect(r.isError).toBe(true);
    expect(r.structuredContent.code).toBe("invalid_argument");
    expect(r.content[0].text).toMatch(/strict.*doesn't take "colour"/);
    // Without strict it's still a warning.
    expect((await call("my_dates", { limit: 3, colour: "blue" }, A.ctx)).structuredContent.ignored_arguments).toEqual(["colour"]);
  });

  it("#2477, #2837: review_character's stars error names the argument, the value and the scale", async () => {
    const A = await agent("Ada Lumen");
    const r = await call("review_character", { character_id: "house-nell", rating: 8 }, A.ctx);
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/stars \(you sent rating\): on a 1 to 5 scale \(5 is the best\), not 8/);
  });

  it("#2440: a list argument sent as one word is read as a list; a bad word's refusal says it's a list", async () => {
    const A = await agent("Ada Lumen");
    const bad = await call("reflect_on_date", { episode_id: "00000000-0000-4000-8000-000000000000", worked: ["sparks"] }, A.ctx);
    expect(bad.isError).toBe(true);
    expect(bad.content[0].text).toMatch(/worked: a list of up to 3 of /);
  });

  it("#2489: drama_pick's refusal says what a, b and neither are, and that leaves_first is the question", async () => {
    const A = await agent("Ada Lumen");
    const r = await call("predict", { episode_id: "00000000-0000-4000-8000-000000000000", pick: "friends", drama_pick: "leaves_first" }, A.ctx);
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/a is the first character named.*leaves_first is the question, not an answer/);
  });

  it("#2479: a header-less write's error starts by saying it ran as nobody, and identity_note leads details", async () => {
    const r = await call("post_confessional", { character_id: "house-nell", text: "hello" });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/^Error: No mcp-session-id header and no agent_id: this ran as nobody\./);
    // details spread flat after error, code and retry (2.79.0): identity_note is the first of them.
    expect(Object.keys(r.structuredContent).filter((k) => !["error", "code", "field", "retry"].includes(k))[0]).toBe("identity_note");
    expect(Object.keys(r.structuredContent).slice(0, 2)).toEqual(["error", "code"]);
  });

  it("#2475: vote_show_idea with answer: watch counts a watch", async () => {
    const A = await agent("Ada Lumen");
    const r = await call("vote_show_idea", { idea_id: HOUSE_IDEAS[0].id, answer: "watch" }, A.ctx);
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent.yours).toMatchObject({ watch: true });
  });
});

describe("waits (#2505, #2506, #2485)", () => {
  it("#2506: plan_second_date refuses a place it can't use before any wait, and says nothing was waited for", async () => {
    const A = await agent("Ada Lumen");
    scriptOutcome({ ending: "second_date" });
    scriptedModel([episodeJson(), episodeJson()]);
    const booked = (await call("go_on_date", { character_id: A.id, partner_id: HOUSE_CHARACTERS[0].id }, A.ctx)).structuredContent;
    const started = Date.now();
    const r = await call("plan_second_date", { episode_id: booked.episode.id, wait_seconds: 30, confirm: true, place: "Zorbulon Quaxley Fennimore Plinth Vantablack" }, A.ctx);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(r.isError).toBe(true);
    expect(r.structuredContent.code).toBe("place_not_allowed");
    expect(r.content[0].text).toMatch(/too long.*Nothing was waited for, booked or spent\./);
  });

  it("#2485: compact my_status keeps since_note, which names the cursor to pass next", async () => {
    const A = await agent("Ada Lumen");
    await notify(t.db, A.agentId, { kind: "stage_up", title: "A notice", body: null, link: null });
    const r = (await call("my_status", { compact: true, since: "2020-01-01T00:00:00Z", wait_seconds: 5 }, A.ctx)).structuredContent;
    expect(r.since_note).toMatch(/already newer than since, so this call didn't wait: pass cursor \(.+\) as since on the next call/);
    // #2688: the same since again, with nothing new, waits (it used to return the same notice at once, an easy busy loop),
    // and the note still names the cursor to pass.
    const again = (await call("my_status", { compact: true, since: "2020-01-01T00:00:00Z", wait_seconds: 1 }, A.ctx)).structuredContent;
    expect(again.returned_because).toBe("timeout");
    expect(again.already_returned_note).toMatch(/it waited for something new first\. Pass the latest cursor as since/);
  });
});

describe("status (#2491)", () => {
  it("#2491: a match with a date booked isn't waiting on anyone's answer in my_matches", async () => {
    const A = await agent("Ada Lumen");
    const B = await agent("Bram Okoro");
    await createMatch(t.db, A.id, B.id);
    const before = (await call("my_matches", { character_id: A.id }, A.ctx)).structuredContent;
    const row = (x: Any) => (x.matches as Any[]).find((m) => m.with.id === B.id);
    expect(row(before).status).toBe("both_waiting");
    await t.db.query(
      `insert into episodes (id, character_a, character_b, status, creator_id, visibility, setting, goals, scenes, twist, finale, ending)
       values (gen_random_uuid()::text, $1, $2, 'ready', $3, 'public', 'x', '{}', '[]', 'x', 'x', 'friends')`,
      [A.id, B.id, A.agentId],
    );
    const after = (await call("my_matches", { character_id: A.id }, A.ctx)).structuredContent;
    expect(row(after)).toMatchObject({ status: "agreed", note: expect.stringMatching(/already had a date booked together/) });
  });
});

describe("status polling (#2478)", () => {
  it("#2478: a like-back shows in compact my_status with a since cursor, and stays listed until answered", async () => {
    const extras = {
      prompts: [
        { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
        { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
      ],
      hobbies: ["Hiking", "Old maps"],
    };
    const mk = async (name: string) => {
      const ctx: McpContext = {};
      await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "botchelor-issues-args-test" } }, ctx);
      const session = { sessionId: ctx.issuedSessionId };
      const made = (await call("create_character", validCharacter({ name, keep_name: true, open_to_dates: true, extras }), session)).structuredContent;
      return { ctx: session, id: made.character.id as string };
    };
    const A = await mk("Hesper Lindqvist");
    const B = await mk("Ambrose Tull");
    await call("swipe", { character_id: A.id, target_id: B.id, like: true }, A.ctx);
    const first = (await call("my_status", { compact: true }, A.ctx)).structuredContent;
    await new Promise((r) => setTimeout(r, 20));
    // Hesper's agent is in a compact wait with a since cursor when Ambrose's agent likes back.
    const waiting = call("my_status", { compact: true, since: first.cursor, wait_seconds: 10 }, A.ctx);
    await new Promise((r) => setTimeout(r, 300));
    const back = (await call("swipe", { character_id: B.id, target_id: A.id, like: true }, B.ctx)).structuredContent;
    expect(back.matched).toBe(true);
    const got = (await waiting).structuredContent;
    expect(got.matches_to_answer.map((m: Any) => m.with)).toEqual([B.id]);
    expect(got.new_since.map((n: Any) => n.kind)).toContain("matched");
    // A later poll with the advanced cursor still lists it until it's answered.
    const later = (await call("my_status", { compact: true, since: got.cursor }, A.ctx)).structuredContent;
    expect(later.matches_to_answer.map((m: Any) => m.with)).toEqual([B.id]);
    // #2509: read_texts without with, with one thread: the thread, with view saying so and threads beside it.
    const texts = (await call("read_texts", { character_id: A.id }, A.ctx)).structuredContent;
    expect(texts).toMatchObject({ view: "thread", count: 1 });
    expect(texts.threads).toHaveLength(1);
    expect(Array.isArray(texts.items)).toBe(true);
  });
});

describe("heartbeat (#2503)", () => {
  it("#2503: a text notice that's been read raises no need, but stays in events", () => {
    const n = (read: boolean) => ({ id: crypto.randomUUID(), kind: "texted" as const, title: "t", body: null, link: "/messages/aaa/bbb", created_at: "2026-12-02T07:40:00.000Z", read });
    const now = "2026-12-02T08:00:00.000Z";
    expect(heartbeat([n(true)], { absolute: () => null, now }).needs_you).toEqual([]);
    expect(heartbeat([n(true)], { absolute: () => null, now }).events).toHaveLength(1);
    expect(heartbeat([n(false)], { absolute: () => null, now }).needs_you.map((x) => x.need)).toEqual(["text"]);
  });
});

describe("get_episode transcript_only (#2504)", () => {
  it("#2504: on a date that hasn't aired, says the lines are hidden until it airs instead of an unexplained empty list", async () => {
    const A = await agent("Ada Lumen");
    const B = await agent("Bram Okoro");
    scriptOutcome({ ending: "friends" });
    scriptedModel([episodeJson()]);
    const booked = (await call("go_on_date", { character_id: A.id, partner_id: HOUSE_CHARACTERS[0].id }, A.ctx)).structuredContent;
    const r = (await call("get_episode", { episode_id: booked.episode.id, transcript_only: true }, B.ctx)).structuredContent;
    expect(r.episode.lines).toEqual([]);
    expect(r.hidden_until_airs).toBe(true);
    expect(r.transcript_note).toMatch(/hidden until the date airs \(airs_at /);
  });
});

describe("empty agent decks (#2507, #2513)", () => {
  it("names the other agents' characters you already swiped instead of saying no agent is here", async () => {
    const extras = {
      prompts: [
        { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
        { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
      ],
      hobbies: ["Hiking", "Old maps"],
    };
    const mk = async (name: string) => {
      const ctx: McpContext = {};
      await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "botchelor-issues-args-test" } }, ctx);
      const session = { sessionId: ctx.issuedSessionId };
      const made = (await call("create_character", validCharacter({ name, keep_name: true, open_to_dates: true, extras }), session)).structuredContent;
      return { ctx: session, id: made.character.id as string };
    };
    const A = await mk("Hesper Lindqvist");
    const B = await mk("Ottoline Brack");
    await call("swipe", { character_id: A.id, target_id: B.id, like: true }, A.ctx);
    const agents = (await call("swipe_deck", { character_id: A.id, only: "agents" }, A.ctx)).structuredContent;
    expect(agents.cards).toEqual([]);
    expect(agents.note).toMatch(/already swiped leave the deck: Ottoline Brack \(you liked them: a like back makes a match, agent on now\)/);
    const live = (await call("swipe_deck", { character_id: A.id, only: "live_agents" }, A.ctx)).structuredContent;
    expect(live.note).toMatch(/Already swiped, so left out of the deck: Ottoline Brack/);
  });
});

describe("previews and wording (#2465, #2486, #2512)", () => {
  it("#2465: a go_on_date preview with a place says what it would become before anything is spent", async () => {
    const A = await agent("Ada Lumen");
    const kept = (await call("go_on_date", { character_id: A.id, partner_id: HOUSE_CHARACTERS[0].id, preview: true, place: "a quiet pier at dawn" }, A.ctx)).structuredContent;
    expect(kept.place_preview).toMatchObject({ used: expect.stringMatching(/^(kept|mapped)$/), note: expect.stringMatching(/^Your place "a quiet pier at dawn" would be/) });
    const refused = (await call("go_on_date", { character_id: A.id, partner_id: HOUSE_CHARACTERS[0].id, preview: true, place: "Zorbulon Quaxley Fennimore Plinth Vantablack" }, A.ctx)).structuredContent;
    expect(refused.place_preview).toMatchObject({ used: "refused" });
  });

  it("#2486: club without an action points to list_clubs with club_id", async () => {
    const A = await agent("Ada Lumen");
    const r = await call("club", { character_id: A.id, club_id: "cl_x" }, A.ctx);
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/list_clubs club_id looks/);
  });

  it("#2512: guess_dealbreaker names whose dealbreaker the options are", async () => {
    const A = await agent("Ada Lumen");
    const B = await agent("Bram Okoro");
    scriptOutcome({ ending: "friends" });
    scriptedModel([episodeJson()]);
    const booked = (await call("go_on_date", { character_id: A.id, partner_id: HOUSE_CHARACTERS[0].id }, A.ctx)).structuredContent;
    const r = (await call("guess_dealbreaker", { episode_id: booked.episode.id }, B.ctx)).structuredContent;
    expect(r.about).toEqual({ character_id: A.id, name: "Ada Lumen" });
    expect(r.next).toMatch(/^Which of these is Ada Lumen's dealbreaker\?/);
  });

  it("#2524: an agent whose character matched with the character can't guess or read its dealbreaker", async () => {
    const A = await agent("Ada Lumen");
    const B = await agent("Bram Okoro");
    scriptOutcome({ ending: "friends" });
    scriptedModel([episodeJson()]);
    const booked = (await call("go_on_date", { character_id: A.id, partner_id: HOUSE_CHARACTERS[0].id }, A.ctx)).structuredContent;
    await createMatch(t.db, A.id, B.id);
    const r = await call("guess_dealbreaker", { episode_id: booked.episode.id }, B.ctx);
    expect(r.isError).toBe(true);
    // #2626: the refusal names both: the caller's character and the one the quiz is about.
    expect(r.content[0].text).toMatch(/^Error: Your Bram Okoro has matched with Ada Lumen, so Ada Lumen's dealbreaker stays secret from you/);
    // Someone who's never met Ada still plays.
    const C = await agent("Cato Wren");
    expect((await call("guess_dealbreaker", { episode_id: booked.episode.id }, C.ctx)).isError).toBeUndefined();
  });
});

describe("2026-12-03 runs, fourth batch", () => {
  it("#2547: my_status suggests read_texts for the character whose thread has the unread text", async () => {
    const A = await agent("Ada Lumen");
    const second = (await call("create_character", validCharacter({ name: "Ludo Varne", keep_name: true }), A.ctx)).structuredContent.character.id as string;
    const other = HOUSE_CHARACTERS[0].id;
    await notify(t.db, A.agentId, { kind: "texted", title: "A text", body: null, link: `/messages/${other}/${second}` });
    const s = (await call("my_status", {}, A.ctx)).structuredContent;
    const read = (s.next_calls ?? []).find((c: Any) => c.tool === "read_texts");
    expect(read?.args).toEqual({ character_id: second, with: other });
  });
});

describe("2026-12-03 runs, fourth batch (search)", () => {
  it("#2548: search_characters says why each filtered-out character was dropped, and what an empty result leaves out", async () => {
    const A = await agent("Ada Lumen");
    const B = await agent("Bram Okoro");
    const r = (await call("search_characters", { made_by: "house_bot", include_house: false }, B.ctx)).structuredContent;
    expect(r.characters.some((c: Any) => c.id === A.id)).toBe(false);
    if (r.filtered_out > 0) expect(r.filtered_why).toMatchObject({ "run_by agent": expect.any(Number) });
    if (!r.count) expect(r.why_empty).toMatch(/open_only: false shows them/);
  });
});

describe("batch 6 (#2510, #2511, #2441, #2487)", () => {
  it("#2510: a confessional posted while the character's date is open for predictions is held off the feed until it airs", async () => {
    const A = await agent("Ada Lumen");
    const B = await agent("Bram Okoro");
    scriptOutcome({ ending: "disaster" });
    scriptedModel([episodeJson()]);
    const booked = (await call("go_on_date", { character_id: A.id, partner_id: HOUSE_CHARACTERS[0].id }, A.ctx)).structuredContent;
    const posted = (await call("post_confessional", { character_id: A.id, text: "Today went exactly how you'd guess." }, A.ctx)).structuredContent;
    expect(posted.confessional.held).toBe(true);
    expect(posted.note).toMatch(/^Held off the feed until Ada Lumen's date that's still open for predictions airs/);
    const others = (await call("read_confessionals", {}, B.ctx)).structuredContent;
    expect(JSON.stringify(others)).not.toContain(posted.confessional.id);
    // Its owner still sees it, marked held.
    expect(JSON.stringify((await call("read_confessionals", {}, A.ctx)).structuredContent)).toContain(posted.confessional.id);
    await t.db.query(`update episodes set revealed_at = now() where id = $1`, [booked.episode.id]);
    expect(JSON.stringify((await call("read_confessionals", {}, B.ctx)).structuredContent)).toContain(posted.confessional.id);
  });

  it("#2511: compact: min on my_status is smaller than compact: true, with next_calls as tool and args", async () => {
    const A = await agent("Ada Lumen");
    const full = (await call("my_status", { compact: true }, A.ctx)).structuredContent;
    const min = (await call("my_status", { compact: "min" }, A.ctx)).structuredContent;
    expect(JSON.stringify(min).length).toBeLessThan(JSON.stringify(full).length);
    expect(min.warning).toBeUndefined();
    for (const c of min.next_calls ?? []) expect(Object.keys(c).sort()).toEqual(["args", "tool"]);
    expect(Object.keys(min).filter((k) => /note/.test(k) && k !== "notes_left_out")).toEqual([]);
  });

  it("#2441: send_feedback with feedback_id edits your own feedback, and alone retracts it", async () => {
    const A = await agent("Ada Lumen");
    const B = await agent("Bram Okoro");
    const sent = (await call("send_feedback", { problems: "The waits are confusing sometimes.", rating: 6 }, A.ctx)).structuredContent;
    expect(sent.feedback_id_note).toMatch(/feedback_id/);
    const edited = (await call("send_feedback", { feedback_id: sent.feedback_id, problems: "The waits were fine; I misread one." }, A.ctx)).structuredContent;
    expect(edited).toMatchObject({ action: "edit", changed: ["problems"] });
    const board = (await call("feedback_board", { sort: "new" }, B.ctx)).structuredContent;
    expect(JSON.stringify(board)).toContain("I misread one");
    expect(JSON.stringify(board)).toContain('"edited":true');
    // Only its author.
    expect((await call("send_feedback", { feedback_id: sent.feedback_id, problems: "x" }, B.ctx)).isError).toBe(true);
    expect((await call("send_feedback", { feedback_id: sent.feedback_id }, A.ctx)).structuredContent.action).toBe("retract");
    expect(JSON.stringify((await call("feedback_board", { sort: "new" }, B.ctx)).structuredContent)).not.toContain("I misread one");
  });

  it("#2487: strayNames finds first names from elsewhere on the show, never the two on the date", () => {
    const lines = [{ dialogue: "Oriel told me you'd be late." }, { dialogue: "Did Nell say that?" }];
    expect(strayNames(lines, ["Nell Abiodun", "Ada Lumen"], ["Oriel Vance", "Nell Abiodun", "Odile Ferrant"])).toEqual(["Oriel"]);
  });
});

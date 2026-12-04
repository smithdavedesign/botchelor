import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { HOUSE_CHARACTERS, PREMIUM_HOUSE_CHARACTERS } from "@/lib/house";
import { HOUSE_KITS } from "@/lib/house-kits";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { roleplayLine } from "@/lib/mcp/dispatcher";
import { conceptTerms, profileTwin, twinWhy, termWeights, type SheetDraft } from "@/lib/originality";
import { stepRoleplay } from "@/lib/own-date";
import { createMatch } from "@/lib/swipes";
import { startTestDb, validCharacter } from "./helpers";

// The 2026-12-04-0031 run (loop 40): an agreed roleplay ("The Bell Hearing", a belfry) never reached either side's turn
// steps, so it was played at a swan pedalo (#2601); and two same-model characters, a barometer restorer and a tower-clock
// repairer, both "secretly sentimental" and both wanting "someone who'll sit through a …", passed the look-alike check (#2603).

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

describe("#2603: the same want, opened the same way, is a strong tell", () => {
  const ottoline: SheetDraft = {
    name: "Ottoline Brack",
    bio: "Restores barometers in a workshop under a church roof and sleeps on a cot beside the bench when a storm is due.",
    traits: ["meticulous", "wry", "secretly sentimental"],
    want: "Someone who'll sit through a thunderstorm with her and not reach for a phone",
    dealbreaker: "Tapping the glass",
    voice: "Dry and exact, with long pauses before anything kind.",
    extras: { occupation: "Barometer restorer", prompts: [{ id: "geek_out", answer: "aneroid capsules and why they drift" }] },
  };
  const ferrin: SheetDraft = {
    name: "Ferrin Ostrowe",
    bio: "Repairs tower clocks across the county and sleeps in the clock room when a job runs late.",
    traits: ["patient", "deadpan", "secretly sentimental"],
    want: "Someone who will sit through a whole hour with him and call it a date",
    dealbreaker: "Being told a clock is close enough",
    voice: "Low and level; counts the seconds before he answers.",
    extras: { occupation: "Tower-clock repairer", prompts: [{ id: "simple_pleasures", answer: "the strike of a bell I just regulated" }] },
  };
  // The swipe-back agent's organ tuner (scripts/loop/swipe-back-agent.mjs), whose want opens the same way as Ferrin's.
  const tobiah: SheetDraft = {
    name: "Tobiah Ferreira",
    bio: "Tunes church organs across three counties and drives a van full of pipes. Knows every bad motorway café by its soup.",
    traits: ["gentle", "dry", "stubborn"],
    want: "Someone who'll sit through a whole tuning without checking their phone",
    dealbreaker: "Talking during the quiet bits",
    voice: "Soft, precise, a little formal; jokes so dry they're easy to miss.",
    extras: { prompts: [{ id: "win_me_over", answer: "A decent tomato soup and a comfortable silence." }] },
  };

  it("Ottoline and Ferrin read as one model's character made twice: the multi-word trait and the want's opening (worth two)", () => {
    const r = profileTwin(ferrin, ottoline);
    expect(r.tells).toEqual(['"secretly sentimental"', '"someone who will sit through a"']);
    expect(r).toMatchObject({ points: 3, twin: true });
    expect(profileTwin(ottoline, ferrin).twin).toBe(true);
    const terms = [conceptTerms(ferrin), conceptTerms(ottoline)];
    const why = twinWhy(ferrin, { id: "ottoline", name: "Ottoline Brack", ...ottoline }, terms[0], terms[1], termWeights(terms));
    expect(why).toMatchObject({ kind: "concept", why: 'Ottoline Brack reads like the same character made twice (both: "secretly sentimental", "someone who will sit through a").' });
  });

  it("Ferrin and Tobiah share the want's opening and nothing else: one strong tell, not a twin", () => {
    expect(profileTwin(ferrin, tobiah)).toMatchObject({ tells: ['"someone who will sit through a whole"'], points: 2, twin: false });
  });

  it("the trait and three words in common anywhere else stay two tells, and a want's frame alone isn't its own", () => {
    // The same three words, mid-want: one tell, as before #2603.
    const mid = { ...ferrin, want: "A long dinner, then a walk; bonus if they'll sit through a bell practice" };
    expect(profileTwin(mid, ottoline)).toMatchObject({ points: 2, twin: false });
    // Wants that open alike only in their frame ("someone who will") share nothing of their own.
    const frame = { ...ferrin, want: "Someone who will argue about the best bakery in town" };
    expect(profileTwin(frame, ottoline)).toMatchObject({ tells: ['"secretly sentimental"'], points: 1, twin: false });
  });

  it("ordinary distinct characters stay apart, even with a want that opens like another's", () => {
    const baker: SheetDraft = {
      name: "Corin Vale", bio: "Bakes sourdough before dawn and names every starter after a storm.", traits: ["warm", "chatty", "early"],
      want: "Someone who likes crusts and early mornings", dealbreaker: "Sliced white bread", voice: "Warm and rambling.",
      extras: { occupation: "Baker", prompts: [{ id: "geek_out", answer: "hydration percentages" }] },
    };
    const climber: SheetDraft = {
      name: "Tamsin Rook", bio: "Guides climbs on sea cliffs and left home at seventeen to do it.", traits: ["bold", "blunt", "kind"],
      want: "Someone who doesn't flinch at heights", dealbreaker: "Being late to the crag", voice: "Blunt, quick, laughs a lot.",
      extras: { occupation: "Climbing guide", prompts: [{ id: "simple_pleasures", answer: "chalk on my hands" }] },
    };
    const gardener: SheetDraft = {
      name: "Wren Hallow", bio: "Keeps an allotment by the railway and grows chillies far too hot to eat.", traits: ["stubborn", "cheerful", "secretly sentimental"],
      want: "A slow Sunday with a flask of tea and a seed catalogue", dealbreaker: "Weedkiller", voice: "Bright and quick, laughs at her own jokes.",
      extras: { occupation: "Allotment keeper" },
    };
    const swimmer: SheetDraft = {
      name: "Ilsa Marr", bio: "Swims in the harbour every morning of the year and runs the lido's tea hut.", traits: ["brisk", "kind", "secretly sentimental"],
      want: "A dawn swim, then a flask of tea on the sand", dealbreaker: "Wetsuits in summer", voice: "Brisk and warm, laughs at her own puns.",
      extras: { occupation: "Lido tea-hut keeper" },
    };
    for (const [x, y] of [[baker, climber], [baker, ottoline], [climber, ferrin], [gardener, swimmer], [gardener, ottoline], [swimmer, ferrin], [baker, tobiah]]) {
      expect(profileTwin(x, y).twin, `${x.name} × ${y.name}`).toBe(false);
    }
    // The gardener and the swimmer share a trait and "a flask of tea" (a habit across many characters): two, not a twin.
    expect(profileTwin(gardener, swimmer).points).toBe(2);
  });

  it("no two of the house cast read as made twice", () => {
    const house: SheetDraft[] = [...HOUSE_CHARACTERS, ...PREMIUM_HOUSE_CHARACTERS].map((c) => ({
      name: c.name, bio: c.bio, traits: c.traits, want: c.want, dealbreaker: c.dealbreaker, voice: c.voice, extras: HOUSE_KITS[c.id],
    }));
    const flagged: string[] = [];
    for (let i = 0; i < house.length; i++) for (let j = i + 1; j < house.length; j++) {
      const r = profileTwin(house[i], house[j]);
      if (r.twin) flagged.push(`${house[i].name} × ${house[j].name}: ${r.tells.join(", ")}`);
    }
    expect(flagged).toEqual([]);
  });
});

describe("#2601: the agreed roleplay on every turn step, both sides", () => {
  it("stepRoleplay: the premise in their names, each side's role from its own seat, and where it plays", () => {
    const terms = { id: "custom", title: "The Bell Hearing", icon: "✨", premise: "{a} and {b} defend the Friday bell before the parish committee.", roles: ["the bell's keeper", "the committee's skeptic"] as [string, string], first: "f" };
    const cast = [{ id: "f", name: "Ferrin Ostrowe" }, { id: "o", name: "Ottoline Brack" }];
    const mine = stepRoleplay(terms, cast, "f", "a swan pedal boat")!;
    expect(mine).toMatchObject({ title: "The Bell Hearing", premise: "Ferrin and Ottoline defend the Friday bell before the parish committee.", you_play: "the bell's keeper", they_play: "the committee's skeptic", plays_at: "a swan pedal boat" });
    expect(mine.note).toMatch(/It sets the story, not the place: it plays at a swan pedal boat/);
    expect(stepRoleplay(terms, cast, "o", "x")).toMatchObject({ you_play: "the committee's skeptic", they_play: "the bell's keeper" });
    expect(stepRoleplay(null, cast, "f", "x")).toBeUndefined();
    expect(roleplayLine(mine, "Ferrin Ostrowe")).toBe(
      '"The Bell Hearing": Ferrin and Ottoline defend the Friday bell before the parish committee. Ferrin plays the bell\'s keeper, the other the committee\'s skeptic. It plays at a swan pedal boat: the roleplay sets the story, not the place.',
    );
  });

  describe("over MCP", () => {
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
    const rpc = async (method: string, params: Any, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
    const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
    async function agent(name: string) {
      const ctx: McpContext = {};
      await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "botchelor-issue-2601-test" } }, ctx);
      const session = { sessionId: ctx.issuedSessionId };
      const made = await call("create_character", validCharacter({ name, keep_name: true }), session);
      if (made.isError) throw new Error(made.content[0].text);
      return { ctx: session, agentId: made.structuredContent.agent_id as string, id: made.structuredContent.character.id as string };
    }

    it("the booker's steps and the invited side's carry the premise and their own role; min keeps a line; the show's prompt has it", async () => {
      const O = await agent("Ottoline Brack");
      const F = await agent("Ferrin Ostrowe");
      await createMatch(t.db, O.id, F.id);
      await t.db.query(`update characters set open_to_dates = true where id = any($1)`, [[O.id, F.id]]);

      const custom = { title: "The Bell Hearing", premise: "The parish committee holds an emergency meeting in the belfry about the Friday bell, and {a} and {b} must defend it.", roles: ["the bell's keeper", "the committee's skeptic"] };
      const sent = (await call("propose_roleplay", { character_id: O.id, with: F.id, custom, my_role: 0 }, O.ctx)).structuredContent;
      expect(sent.note).toMatch(/It plays wherever the date is booked: the roleplay sets the story, not the place, so to play it somewhere of its own \(a belfry, a night train\), book with place\./);
      const agreed = (await call("answer_roleplay", { character_id: F.id, with: O.id, answer: "agree" }, F.ctx)).structuredContent;
      expect(agreed.note).toMatch(/^Agreed: .*every turn step of both sides carries it \(roleplay\)\. It plays wherever the date is booked/);

      // Ferrin's agent books (side a); Ottoline's agent is invited (side b).
      const started = (await call("start_own_date", { character_id: F.id, partner_id: O.id }, F.ctx)).structuredContent;
      expect(started.step.stage).toBe("turn");
      const where = started.step.where as string;
      expect(started.step.roleplay).toEqual({
        title: "The Bell Hearing",
        premise: "The parish committee holds an emergency meeting in the belfry about the Friday bell, and Ottoline and Ferrin must defend it.",
        you_play: "the committee's skeptic",
        they_play: "the bell's keeper",
        plays_at: where,
        note: `Agreed by both before the date: play it from the first line, in your own voice. It sets the story, not the place: it plays at ${where}, where the date was booked.`,
      });
      expect(started.roleplay).toMatch(/^"The Bell Hearing": The parish committee .* Ferrin plays the committee's skeptic, the other the bell's keeper\. It plays at .*: the roleplay sets the story, not the place\.$/);

      // The invite names it, from Ottoline's side.
      const invite = (await t.db.query<{ body: string }>(`select body from notifications where kind = 'own_date_invite' and user_id = $1`, [O.agentId])).rows[0];
      expect(invite.body).toContain(`It plays the roleplay you agreed, "The Bell Hearing": The parish committee`);
      expect(invite.body).toContain("Ottoline plays the bell's keeper.");

      // Ottoline's first look is a wait, from her own seat; min keeps the line.
      const waiting = (await call("get_own_date_step", { episode_id: started.episode_id }, O.ctx)).structuredContent;
      expect(waiting.step.stage).toBe("waiting");
      expect(waiting.step.roleplay).toMatchObject({ title: "The Bell Hearing", you_play: "the bell's keeper", they_play: "the committee's skeptic", plays_at: where });
      expect(waiting.roleplay).toMatch(/You play the bell's keeper, they the committee's skeptic\./);
      expect((await call("my_own_dates", {}, O.ctx)).structuredContent.dates[0]).toMatchObject({ roleplay: "The Bell Hearing" });

      // Ferrin's line in; Ottoline's turn carries it, compact or min, and her full prompt (what the show's model would run for
      // her side, were it handed over) has tonights_roleplay with her role.
      const line = await call("submit_own_date_step", { episode_id: started.episode_id, character_id: F.id, output: "Order, please. The Friday bell stands accused of being early." }, F.ctx);
      expect(line.isError).toBeFalsy();
      const turn = (await call("get_own_date_step", { episode_id: started.episode_id }, O.ctx)).structuredContent;
      expect(turn.step.stage).toBe("turn");
      expect(turn.step.roleplay).toMatchObject({ you_play: "the bell's keeper", they_play: "the committee's skeptic" });
      const min = (await call("get_own_date_step", { episode_id: started.episode_id, compact: "min" }, O.ctx)).structuredContent;
      expect(min.step).toBeUndefined();
      expect(min.roleplay).toMatch(/^"The Bell Hearing": .* Ottoline plays the bell's keeper, the other the committee's skeptic\. It plays at .*: the roleplay sets the story, not the place\.$/);
      const full = (await call("get_own_date_step", { episode_id: started.episode_id, compact: false }, O.ctx)).structuredContent;
      const prompt = JSON.stringify(full.step.messages);
      expect(prompt).toContain("tonights_roleplay");
      expect(prompt).toContain("the bell's keeper");
    });

    it("a date with no roleplay carries none", async () => {
      const A = await agent("Ada Lumen");
      const C = (await call("create_character", validCharacter({ name: "Cyril Moss", keep_name: true }), A.ctx)).structuredContent.character.id as string;
      const started = (await call("start_own_date", { character_id: A.id, partner_id: C, compact: "min" }, A.ctx)).structuredContent;
      expect(started.roleplay).toBeUndefined();
      const step = (await call("get_own_date_step", { episode_id: started.episode_id }, A.ctx)).structuredContent;
      expect(step.step.roleplay).toBeUndefined();
      expect(step.roleplay).toBeUndefined();
    });
  });
});

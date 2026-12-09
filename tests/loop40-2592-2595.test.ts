import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Turn } from "@/lib/conversation";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { minStepReply, normaliseArgs } from "@/lib/mcp/dispatcher";
import { planFromChain } from "@/lib/next-date-place";
import { endingRefusal } from "@/lib/own-date";
import { plainFinale } from "@/lib/showrunner";
import { checkEnding } from "@/lib/house-scenes";
import { agreedPlan, type PlanText } from "@/lib/plans";
import type { ChainItem } from "@/lib/text-chain-shared";
import { askOf, episodeJson, scriptedModel, scriptOutcome, startTestDb, validCharacter, validEpisodeDraft } from "./helpers";

// Agent feedback from the 2026-12-03-2325 run: #2592 (a song and a "Deal" on the last date read as a karaoke plan), #2593
// (a recap's finale said the opposite of the ending), #2594 (send_letter refused send_text's argument names), #2595
// (compact: "min" dropped done_ignored).

const NAMES = { lo: "Ottoline Brask", hi: "Tobiah Venn" };
const lo = (text: string): PlanText => ({ who: "lo", text });
const hi = (text: string): PlanText => ({ who: "hi", text });

describe("#2592: a plan read off a date's own lines needs a real proposal", () => {
  // The two lines plan_second_date quoted (the 2026-12-03-2325 run), with the talk around them.
  const SONG = "That's a better song than most I've tuned. Do you ever let it play through to the jump, or do you always lift the needle?";
  const DEAL = "Deal. Mind the step, it's a sheet of plywood over a pit I keep meaning to fill. That's the last of the soup.";

  it("a question about a song and a later 'Deal' aren't a karaoke plan", () => {
    const lines = [lo("Is this jukebox older than the café?"), hi(SONG), lo("Only to the chorus. Then I let it go."), lo("Thursday, tomato soup, same table?"), hi(DEAL)];
    expect(agreedPlan(lines, NAMES, lines.length, true)).toBeNull();
    expect(agreedPlan([hi(SONG), lo(DEAL)], NAMES, 2, true)).toBeNull();
  });

  it("a weak word never sets the place alone, even with a plan's shape", () => {
    expect(agreedPlan([lo("We should sing a song together sometime."), hi("Deal.")], NAMES, 2, true)).toBeNull();
    expect(agreedPlan([lo("Let's get drinks again sometime."), hi("Deal.")], NAMES, 2, true)).toBeNull();
    // Their texts read the old way: a bare "Karaoke?" is a proposal there.
    expect(agreedPlan([lo("Karaoke?"), hi("Deal.")], NAMES)?.place).toBe("karaoke_booth");
  });

  it("the yes answers the proposal: the other's next line, or a line naming the place", () => {
    const asked = lo("Next time, let's go to the observatory.");
    expect(agreedPlan([asked, hi("Deal.")], NAMES, 2, true)).toMatchObject({ place: "elsewhere@the observatory" });
    // A "Deal" to something said in between isn't a yes to the observatory.
    const between = [asked, hi("Mind the step."), lo("Is it always this windy up here?"), hi("Deal.")];
    expect(agreedPlan(between, NAMES, between.length, true)).toBeNull();
    // Naming it, it is.
    const named = [asked, hi("Mind the step."), lo("Is it always this windy up here?"), hi("Deal, the observatory it is.")];
    expect(agreedPlan(named, NAMES, named.length, true)?.place).toBe("elsewhere@the observatory");
    // The place in the yes, to a proposal with a plan's shape.
    expect(agreedPlan([lo("We should do this again soon."), hi("Yes! Meet me at the aquarium.")], NAMES, 2, true)?.place).toBe("elsewhere@the aquarium");
  });

  it("the closing lines win over an earlier agreement", () => {
    const lines = [lo("Let's go to the observatory one night."), hi("Yes!"), lo("Mind the step."), hi("How about the aquarium next time instead?"), lo("Deal.")];
    expect(agreedPlan(lines, NAMES, lines.length, true)?.place).toBe("elsewhere@the aquarium");
  });

  it("plan_second_date's reading (planFromChain) of the run's date finds no plan, and still finds a real one", async () => {
    const turns = (lines: [string, string][]): Turn[] => lines.map(([side, dialogue]) => ({ side, dialogue, act: 2 }) as Turn);
    const db = (transcript: Turn[]) => ({ query: async () => ({ rows: [{ transcript, character_a: "lo-id", venue: "corner_cafe" }] }) }) as never;
    const chain = [{ kind: "date", episode_id: "date-1" }] as unknown as ChainItem[];
    expect(await planFromChain(db(turns([["a", "Thursday, tomato soup?"], ["b", SONG], ["a", "Always to the jump."], ["b", DEAL]])), chain, "lo-id", NAMES)).toBeNull();
    const real = turns([["a", "Shall we try the bowling alley next time?"], ["b", "Yes, you're on."]]);
    expect(await planFromChain(db(real), chain, "lo-id", NAMES)).toMatchObject({ place: "bowling_alley", from: "last_date" });
  });
});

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
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> =>
  (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, ctx))!.result;
async function connect(): Promise<McpContext> {
  const ctx: McpContext = {};
  await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "loop40-2592-test" } } }, ctx);
  return { sessionId: ctx.issuedSessionId };
}
const line = (i: number) => ({ dialogue: `Line ${i}: ${askOf(i)}`, action: "", emotion: "curious", interest_signal: 0.6 });
const AGAIN = "Both of them would like another date.";

describe("#2593: a recap's finale matches the ending", () => {
  it("checkEnding reads the run's finale as contradicting a friends ending, and the plain finales agree with theirs", () => {
    expect(checkEnding("Both would like another date.", { ending: "friends" })).toBe("contradicts");
    expect(endingRefusal(AGAIN, "friends")).toMatch(/this date ends as Just friends: land the finale there/);
    expect(endingRefusal("They part as friends.", "second_date")).toMatch(/this date ends as A second date/);
    expect(endingRefusal("They split the last dumpling.", "friends")).toBeNull();
    for (const ending of ["second_date", "friends", "disaster"] as const) {
      expect(endingRefusal(plainFinale(ending, ["Ottoline Brask", "Tobiah Venn"]), ending)).toBeNull();
    }
  });

  it("an agent's recap that contradicts the ending is refused, naming it, and the agent writes it again", async () => {
    scriptOutcome({ ending: "friends" });
    const ctx = await connect();
    const a = (await call("create_character", validCharacter({ name: "Barnaby Coil" }), ctx)).structuredContent.character.id;
    const b = (await call("create_character", validCharacter({ name: "Tobiah Venn" }), ctx)).structuredContent.character.id;
    let step = (await call("start_own_date", { character_id: a, partner_id: b }, ctx)).structuredContent.step;
    let i = 0;
    while (step.stage === "turn") step = (await call("submit_own_date_step", { episode_id: step.episode_id, output: line(i++) }, ctx)).structuredContent.step;
    expect(step.stage).toBe("recap");
    const bad = (await call("submit_own_date_step", { episode_id: step.episode_id, output: validEpisodeDraft({ finale: AGAIN }) }, ctx)).structuredContent;
    expect(bad.rejected).toMatch(/^The finale says they'll see each other again, but this date ends as Just friends/);
    expect(bad.step.stage).toBe("recap");
    const good = (await call("submit_own_date_step", { episode_id: step.episode_id, output: validEpisodeDraft() }, ctx)).structuredContent;
    expect(good.step.stage).toBe("done");
  });

  async function twoAgentRecap(drafts: string[]): Promise<{ finale: string; calls: number }> {
    scriptOutcome({ ending: "friends" });
    const ctxA = await connect();
    const ctxB = await connect();
    const a = (await call("create_character", validCharacter({ name: "Ottoline Brask", keep_name: true }), ctxA)).structuredContent.character.id;
    const b = (await call("create_character", validCharacter({ name: "Barnaby Coil", keep_name: true, open_to_dates: true, open_audience: "everyone" }), ctxB)).structuredContent.character.id;
    const started = (await call("start_own_date", { character_id: a, partner_id: b }, ctxA)).structuredContent;
    const ep: string = started.step.episode_id;
    let stepA = started.step;
    let i = 0;
    let rounds = 0;
    let recap: ReturnType<typeof scriptedModel> | null = null;
    while (stepA.stage !== "done" && rounds++ < 40) {
      if (stepA.stage === "turn") {
        stepA = (await call("submit_own_date_step", { episode_id: ep, output: line(i++) }, ctxA)).structuredContent.step;
        continue;
      }
      const stepB = (await call("get_own_date_step", { episode_id: ep }, ctxB)).structuredContent.step;
      if (stepB.stage === "turn") {
        if (stepB.turn + 1 === stepB.of) recap = scriptedModel(drafts);
        await call("submit_own_date_step", { episode_id: ep, output: line(i++) }, ctxB);
      }
      stepA = (await call("get_own_date_step", { episode_id: ep }, ctxA)).structuredContent.step;
    }
    expect(stepA.stage).toBe("done");
    const row = (await t.db.query<{ finale: string }>(`select finale from episodes where id = $1`, [ep])).rows[0];
    return { finale: row.finale, calls: recap!.calls.length };
  }

  it("a two-agent date's show recap that contradicts it gets one more try", async () => {
    const fine = validEpisodeDraft().finale as string;
    expect(await twoAgentRecap([episodeJson({ finale: AGAIN }), episodeJson()])).toEqual({ finale: fine, calls: 2 });
  });

  it("and a second miss lands on a plain finale for the ending", async () => {
    const got = await twoAgentRecap([episodeJson({ finale: AGAIN }), episodeJson({ finale: AGAIN })]);
    expect(got).toEqual({ finale: plainFinale("friends", ["Ottoline Brask", "Barnaby Coil"]), calls: 2 });
  });
}, 120_000);

describe("#2594: send_letter takes send_text's argument names", () => {
  it("maps to → to_character_id and text → body", () => {
    expect(normaliseArgs("send_letter", { character_id: "ada", to: "bo", text: "Dear Bo" })).toEqual({
      args: { character_id: "ada", to_character_id: "bo", body: "Dear Bo" },
      aliased: ["to → to_character_id", "text → body"],
    });
    expect(normaliseArgs("send_letter", { character_id: "ada", with: "bo", message: "Dear Bo" }).args).toEqual({ character_id: "ada", to_character_id: "bo", body: "Dear Bo" });
    // The tool's own names still win.
    expect(normaliseArgs("send_letter", { character_id: "ada", to_character_id: "bo", body: "Dear Bo" }).args).toEqual({ character_id: "ada", to_character_id: "bo", body: "Dear Bo" });
  });

  it("sends, called the way send_text is", async () => {
    const ctx = await connect();
    const made = (await call("create_character", validCharacter({ name: "Ada Lumen" }), ctx)).structuredContent;
    const ada: string = made.character.id;
    await t.db.query(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, open_to_dates)
       values ('bo', 'bob', false, 'Bo Quill', 30, 'b', '["a","b","c"]'::jsonb, 'w', 'd', 'public', true)`,
    );
    const [x, y] = ada < "bo" ? [ada, "bo"] : ["bo", ada];
    await t.db.query(`insert into relationships (character_a, character_b, dates) values ($1, $2, 1)`, [x, y]);
    const sent = await call("send_letter", { character_id: ada, to: "bo", text: "Dear Bo,\n\nI keep thinking about the pier. Write back when the tide lets you." }, ctx);
    expect(sent.isError, sent.content?.[0]?.text).toBeFalsy();
    expect(sent.structuredContent.letter).toMatchObject({ to: { id: "bo" }, body: expect.stringMatching(/^Dear Bo/) });
  });
});

describe("#2595: compact \"min\" keeps what became of a done", () => {
  it("keeps done_ignored (and done_note)", () => {
    const ignored = "done: true only ends a date in its goodbye stretch (near the end of the last act); the date goes on.";
    expect(minStepReply({ accepted: true, stage: "turn", done_ignored: ignored, notes: "x" })).toMatchObject({ done_ignored: ignored });
    expect(minStepReply({ accepted: true, stage: "turn", done_note: "Your goodbye is in." })).toMatchObject({ done_note: "Your goodbye is in." });
  });
});

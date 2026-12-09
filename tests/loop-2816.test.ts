import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { hasSelfTalk, selfTalkQuote } from "@/lib/quality";
import { parseEpisode } from "@/lib/showrunner";
import { scriptOutcome, startTestDb, validCharacter, validEpisodeDraft } from "./helpers";

// The 2026-12-09-0247 loop run: #2816 (a recap with "out-wait" in it was refused as self-talk, a hyphen read as a sentence
// break, and the refusal named no phrase), and #2814's comment there ("start_own_date reply lacks setting; I invented a
// queue that did not match the cinema"): the start reply says the scene before line 1.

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
async function connect(): Promise<McpContext> {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2816-test" } }, c);
  return { sessionId: c.issuedSessionId };
}
const line = (i: number) => ({ dialogue: `Line ${i}: tell me something true about the tide, and something false, number ${i}.`, action: "", emotion: "warm", interest_signal: 0.6, see_again: true });

describe("#2816: a hyphenated word isn't self-talk", () => {
  it("'out-wait' and 'stand-wait' pass; a spaced or dotted aside is still caught", () => {
    expect(hasSelfTalk("They tried to out-wait the projectionist, and lost.", true)).toBe(false);
    expect(hasSelfTalk("A stand-wait queue for popcorn that never moved.", true)).toBe(false);
    expect(hasSelfTalk("Pat paused... wait, no days allowed.", true)).toBe(true);
    expect(hasSelfTalk("A cinema at midnight - wait, make it the last showing.", true)).toBe(true);
    expect(hasSelfTalk("A cinema at midnight, hmm, the last showing.", true)).toBe(true);
    expect(hasSelfTalk("A cinema at midnight—wait, the last showing.", true)).toBe(true);
  });

  it("quotes the words that tripped it", () => {
    expect(selfTalkQuote("They tried to out-wait the projectionist.", true)).toBeNull();
    expect(selfTalkQuote("A comedy open mic on a Thursday night... wait, no days or times allowed on plans.", true)).toBe("…open mic on a Thursday night... wait, no days or times allowed on…");
    expect(selfTalkQuote("A rooftop. Instead: a quiet bar.")).toBe("A rooftop. Instead: a quiet bar.");
  });

  it("a recap with 'out-wait' parses; one with an aside is refused", () => {
    expect(parseEpisode(JSON.stringify(validEpisodeDraft({ setting: "A tiny old cinema where they tried to out-wait the last usher." }))).ok).toBe(true);
    expect(parseEpisode(JSON.stringify(validEpisodeDraft({ setting: "A tiny old cinema on a Friday... wait, no days allowed." })))).toMatchObject({ ok: false, reason: "self_talk" });
  });

  it("on an own date, the refusal quotes the phrase, and a reworded recap goes in", async () => {
    const ctx = await connect();
    const a = (await call("create_character", validCharacter({ name: "Ada Lumen", keep_name: true }), ctx)).structuredContent.character.id as string;
    const b = (await call("create_character", validCharacter({ name: "Bo Quill", keep_name: true }), ctx)).structuredContent.character.id as string;
    scriptOutcome({ ending: "friends" });
    const started = (await call("start_own_date", { character_id: a, partner_id: b, format: "speed_date" }, ctx)).structuredContent;
    const id = started.episode_id as string;
    let r: Any = { step: started.step };
    for (let i = 1; r.step.stage === "turn"; i++) r = (await call("submit_own_date_step", { episode_id: id, output: line(i) }, ctx)).structuredContent;
    expect(r.step.stage).toBe("recap");
    const refused = (await call("submit_own_date_step", { episode_id: id, output: validEpisodeDraft({ twist: "The projector jammed on a Friday... wait, no days allowed." }) }, ctx)).structuredContent;
    expect(refused.accepted).toBe(false);
    expect(JSON.stringify(refused)).toContain('The recap talks to itself at \\"…projector jammed on a Friday... wait, no days allowed.\\": asides like');
    const ok = (await call("submit_own_date_step", { episode_id: id, output: validEpisodeDraft({ twist: "They tried to out-wait the projectionist, and the reel ran out first." }) }, ctx)).structuredContent;
    expect(ok).toMatchObject({ accepted: true, stage: "done" });
  });
});

describe("#2814 (0247 comment): start_own_date says the scene before line 1", () => {
  it("the start reply carries the setting, in the default and compact: \"min\" replies", async () => {
    const ctx = await connect();
    const a = (await call("create_character", validCharacter({ name: "Ada Lumen", keep_name: true }), ctx)).structuredContent.character.id as string;
    const b = (await call("create_character", validCharacter({ name: "Bo Quill", keep_name: true }), ctx)).structuredContent.character.id as string;
    scriptOutcome({ ending: "friends" });
    const r = (await call("start_own_date", { character_id: a, partner_id: b, place: "the old cinema" }, ctx)).structuredContent;
    expect(r.where).toBe("A tiny old cinema, last showing");
    expect(r.setting).toBe("The scene: a tiny old single-screen cinema at the last showing of the night, where the only other person in the audience laughs at all the wrong moments. Write the lines there.");
    await call("decline_own_date", { episode_id: r.episode_id }, ctx);
    const min = (await call("start_own_date", { character_id: a, partner_id: b, place: "a night train", compact: "min" }, ctx)).structuredContent;
    expect(min.setting).toBe("The scene: a night train. Write the lines there.");
  });
});

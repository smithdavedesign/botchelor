import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assembleCharacter, type Character } from "@/lib/character";
import { autoTags } from "@/lib/character-tags-shared";
import type { Turn } from "@/lib/conversation";
import { setDbForTests } from "@/lib/db";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { argHints, normaliseArgs } from "@/lib/mcp/dispatcher";
import { ORIGINALITY_FINE_FROM, scoreSheet, setLookAlikeGateForTests } from "@/lib/originality";
import { lineIssues, misgendersThey } from "@/lib/quality";
import { startTestDb, validCharacter } from "./helpers";

// The 2026-12-04-1154 loop run: #2691 (a show-written date called a they/them character "a woman with a clipboard"),
// #2692 (create_character check_only stopped at the first sheet error, before the look-alike check), #2693 (a look-alike
// refusal whose score and "weak match" read as a pass), #2694 (a theatre technician's "one Ghost" tagged not_human) and
// #2695 (propose_tie's "line" hinted as "since" instead of read as story).

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const sheet = (name: string) => ({ name, age: 34, bio: `Keeps the props table at a touring theatre, says ${name}.`, traits: ["dry", "curious", "warm"], want: "someone patient", dealbreaker: "liars", house: false });
const char = (id: string, name: string, pronouns: string): Character => ({ ...assembleCharacter({ id, sheet: sheet(name), soul: null, memory: null }), pronouns });
const WILHELMINA = char("wil", "Wilhelmina Corr", "they/them");
const OTTO = char("otto", "Otto Brisk", "he/him");
const line = (s: "a" | "b", dialogue: string): Turn => ({ side: s, act: 1, dialogue, action: "", emotion: "warm", interest: 0.5 });
/** Otto (side a) says `text` to Wilhelmina (they/them), after `before`. */
const toThem = (text: string, before: string[] = []) =>
  lineIssues(before.map((d, i) => line(i % 2 ? "a" : "b", d)), line("a", text), [OTTO, WILHELMINA]).misgendered;

describe("#2691: a they/them partner is misgendered by words aimed at them", () => {
  it("flags a gendered noun said of them, and their he/she with nobody else in the scene", () => {
    expect(toThem("You're a woman with a clipboard and a plan, I can tell.")).toBe(true);
    expect(toThem("Honestly, you look like a man who alphabetises his spices.")).toBe(true);
    expect(toThem("And you, a woman with a clipboard, at a karaoke night.")).toBe(true);
    expect(toThem("Look at you — a lady of schedules.")).toBe(true);
    expect(toThem("Alright, tough guy, your turn at the mic.")).toBe(true);
    expect(toThem("Thank you, ma'am.")).toBe(true);
    expect(toThem("So does she always carry the clipboard?")).toBe(true);
    expect(misgendersThey("You're such a gentleman about the queue.", "Otto Brisk", "Wilhelmina Corr")).toBe("You're such a gentleman");
  });

  it("leaves gendered words about other people alone, and words that aren't aimed at them", () => {
    expect(toThem("My sister? She runs the box office and terrifies everyone.")).toBe(false);
    expect(toThem("The waiter said he'd bring the tea.")).toBe(false);
    expect(toThem("I met a woman with a clipboard at the door; she took my coat.")).toBe(false);
    expect(toThem("Man, this rain. Do you always bring an umbrella?")).toBe(false);
    expect(toThem("You're with the guy from the box office, then?")).toBe(false);
    // The line before names someone else, so "he" is about him.
    expect(toThem("Does he still keep pigeons?", ["My grandad Arthur taught me to whistle."])).toBe(false);
    expect(toThem("You're a very patient person, Wilhelmina.")).toBe(false);
    // Quoted words are someone else's.
    expect(toThem('My mum used to say "she who hesitates is lost".')).toBe(false);
  });

  it("the she and he checks are as they were, and a double date's table is left alone", () => {
    const toHer = (text: string) => lineIssues([], line("a", text), [OTTO, char("nell", "Nell Abiodun", "she/her")]).misgendered;
    expect(toHer("Alright, tough guy, your turn.")).toBe(true);
    expect(toHer("You're a woman of schedules.")).toBe(false);
    const atTable = { ...OTTO, table: "Bo and Ada" } as Character;
    expect(lineIssues([], line("a", "Alright, tough guy, your turn."), [atTable, WILHELMINA]).misgendered).toBe(false);
  });
});

describe("#2694: a bio's not-human kind counts only when it says what the character is", () => {
  const tags = (bio: string) => autoTags({ traits: ["dry", "patient", "odd"], bio });

  it("never reads a role, a costume, a compound or a mention as the character's kind", () => {
    for (const bio of [
      "Restores theatre trapdoors in old music halls; has personally dropped three Hamlets and one Ghost through the stage, all on cue.",
      "Keeps a ghost light burning in an empty theatre.",
      "Ghost light technician at an old music hall.",
      "Plays the Ghost in Hamlet every winter.",
      "Dressed as a vampire for every Halloween since 1998.",
      "Vampire hunter with a bad knee.",
      "Restores centuries-old clocks.",
      "Repairs android phones in a kiosk.",
      "Her brother is a ghost, or so she says.",
    ]) {
      expect(tags(bio), bio).not.toContain("not_human");
    }
  });

  it("still reads one the bio says it is", () => {
    for (const bio of [
      "A vampire who runs a night bakery.",
      "Centuries-old ghost who haunts a lighthouse.",
      "Lighthouse keeper and part-time ghost.",
      "I am a ghost, technically.",
      "Runs a bakery. Is secretly a werewolf.",
      "An android built to sort post.",
      "Not quite human, and proud of it.",
    ]) {
      expect(tags(bio), bio).toContain("not_human");
    }
  });
});

describe("#2695: propose_tie reads line (and its other names) as story", () => {
  it("maps line, text and message to story, and hints story, never since, when story was given too", () => {
    for (const k of ["line", "text", "message"]) {
      const { args, aliased } = normaliseArgs("propose_tie", { character_id: "a", with: "b", relation: "old_friend", [k]: "Met at a bell-ringing course." });
      expect(args.story, k).toBe("Met at a bell-ringing course.");
      expect(aliased, k).toContain(`${k} → story`);
    }
    const [hint] = argHints("propose_tie", ["line"], { story: "x", line: "y" });
    expect(hint).toMatch(/did you mean "story"/);
    expect(hint).not.toMatch(/since/);
  });
});

describe("#2693: a look-alike's verdict says the look-alike decides it, not the score", () => {
  it("scoreSheet names the reason and why a score over fine_from still reads consider changing", () => {
    const sheetDraft = { name: "X", bio: "a ".repeat(20), traits: ["a", "b", "c"], want: "someone who reads maps upside down", voice: "dry" };
    const twin = scoreSheet(sheetDraft, [], [{ id: "y", name: "Y", why: "same job", kind: "concept" }]);
    expect(twin.verdict).toBe("consider changing");
    expect(twin.verdict_reason).toBe("look_alike");
    expect(twin.verdict_note).toMatch(/A look-alike decides this, not the score/);
    expect(twin.verdict_note).toContain(`fine_from (${ORIGINALITY_FINE_FROM})`);
    expect(scoreSheet(sheetDraft, [], []).verdict_reason).toBe("score");
  });
});

describe("over MCP", () => {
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
    setLookAlikeGateForTests(true);
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const rpc = async (method: string, params: Any, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
  const call = async (name: string, args: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
  const agent = async (): Promise<McpContext> => {
    const ctx: McpContext = {};
    await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "botchelor-loop40-2691-test" } }, ctx);
    return { sessionId: ctx.issuedSessionId };
  };
  const ingeborg = validCharacter({
    name: "Ingeborg Salvesen",
    bio: "Announces the stops on the night trams and records the city's quietest sounds on a reel-to-reel recorder after every shift.",
    traits: ["precise", "dreamy", "dry"],
    want: "Someone who will stand still long enough to hear a tram bell fade",
    dealbreaker: "Talking over the announcements",
    extras: { occupation: "Night tram announcer" },
  });
  const tramTwin = validCharacter({
    name: "Vesna Horvat",
    bio: "Announces the stops on the night trams of Zagreb and records the city's quietest sounds on a cassette recorder after every shift.",
    traits: ["exact", "wistful", "wry"],
    want: "Someone who hears the city the way she does",
    dealbreaker: "People who play music on the tram",
    extras: { occupation: "Tram announcer" },
  });
  const count = async (name: string) => Number((await t.db.query(`select count(*)::int as n from characters where name = $1`, [name])).rows[0].n);

  it("#2692: check_only names a sheet error and the look-alike refusal in one reply, saving nothing", async () => {
    await call("create_character", ingeborg, await agent());
    const r = await call("create_character", { ...tramTwin, extras: { ...(tramTwin as Any).extras, hobbies: ["recording the last tram of every night"] }, check_only: true }, await agent());
    expect(r.isError).toBe(true);
    const out = r.structuredContent;
    expect(out.error).toMatch(/hobbies\.0: At most 30 characters a hobby/);
    expect(out.error).toMatch(/It would also be refused as a look-alike: it reads a lot like Ingeborg Salvesen/);
    expect(out).toMatchObject({ saved: false, keep_look_alike_needed: true, look_alike_checked: true, look_alikes: [expect.objectContaining({ name: "Ingeborg Salvesen" })] });
    expect(out.sheet_errors).toEqual([expect.stringMatching(/^extras\.hobbies\.0: At most 30 characters a hobby/)]);
    expect(await count("Vesna Horvat")).toBe(0);

    // A sheet error with no look-alike says the look-alike check passed.
    const alone = (await call("create_character", { ...validCharacter({ name: "Odalys Fenwick" }), extras: { hobbies: ["x".repeat(40)] }, check_only: true }, await agent())).structuredContent;
    expect(alone.keep_look_alike_needed).toBeUndefined();
    expect(alone.look_alikes).toBeUndefined();
    expect(alone.look_alike_checked).toBe(true);
    expect(alone.look_alike_note).toMatch(/No look-alike stops this sheet/);
    expect(await count("Odalys Fenwick")).toBe(0);
  });

  it("#2693: the refusal counts the fields in common, says any look-alike stops it, and explains the score", async () => {
    await call("create_character", ingeborg, await agent());
    const out = (await call("create_character", tramTwin, await agent())).structuredContent;
    expect(out.code).toBe("look_alike");
    expect(out.error).not.toMatch(/a (weak|close|strong) match/);
    expect(out.error).toMatch(/fields? in common/);
    expect(out.error).toMatch(/Any look-alike the check finds stops the save, however few fields match/);
    expect(out.originality).toMatchObject({ verdict: "consider changing", verdict_reason: "look_alike", fine_from: ORIGINALITY_FINE_FROM });
    expect(out.originality.verdict_note).toMatch(/A look-alike decides this, not the score/);
    expect(out.match_strength_note).toMatch(/any look-alike stops it/);
    const checked = (await call("create_character", { ...tramTwin, check_only: true }, await agent())).structuredContent;
    expect(checked.originality).toMatchObject({ verdict: "consider changing", verdict_reason: "look_alike" });
    expect(checked.originality.verdict_note).toMatch(/not the score.*keep_look_alike: true/);
  });

  it("#2695: a propose_tie call with line saves it as the tie's story", async () => {
    const AGENT = "0f0e0d0c-0b0a-4a09-8807-0605040302e1";
    for (const [id, name] of [["c2695-ada", "Ada Quill"], ["c2695-tom", "Tom Quill"]]) {
      await t.db.query(
        `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, created_via)
         values ($1, $2, false, $3, 31, 'Keeps a tide table in every coat.', '["wry"]'::jsonb, 'someone kind', 'liars', 'public', 'mcp')`,
        [id, AGENT, name],
      );
    }
    const r = await call("propose_tie", { character_id: "c2695-ada", with: "c2695-tom", relation: "old_friend", line: "Met on a bell-ringing course.", agent_id: AGENT });
    expect(r.isError).toBeFalsy();
    expect(JSON.stringify(r.structuredContent)).not.toMatch(/did you mean "since"/);
    const story = (await t.db.query(`select story from social_ties where from_id = $1 and to_id = $2`, ["c2695-ada", "c2695-tom"])).rows[0]?.story;
    expect(story).toBe("Met on a bell-ringing course.");
  });
});

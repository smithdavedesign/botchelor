import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assembleCharacter, type Character } from "@/lib/character";
import { CURRENT_ENGINE_VERSION, dealbreakerTrip, deterministicEngine, NEUTRAL_SIGNALS, type CharacterSheet, type DateInput, type SideSetup } from "@/lib/engine";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import type { Model } from "@/lib/model";
import { confessionalTraitSlip, narrateEpisode, orderConfessionals, plainConfessional, type EpisodeDraft } from "@/lib/showrunner";
import { mixOf, sampleDates } from "./engine-sample";
import { episodeJson, startTestDb, validCharacter } from "./helpers";

// The 2026-12-04-0103 run's agent feedback: #2605 (a dealbreaker tripped by a word inside a compound), #2606 (a
// confessional gave one character the other's trait), #2607 (mixer join had no preview, and list didn't say the cost),
// #2609 (copy: the league page said nobody can steer an ending, and see_again can).

/* ---------------------------------- #2605: dealbreakers ---------------------------------- */

const side = (over: Partial<CharacterSheet>): SideSetup => ({
  sheet: { name: "Wendell Ashgrove", age: 58, bio: "A retired archivist.", traits: ["precise", "dry", "loyal"], want: "Someone who listens", dealbreaker: "Cutting in line", house: false, ...over },
  signals: NEUTRAL_SIGNALS,
  autonomy: "balanced",
  strategy: "genuine_chemistry",
  agendaId: "keep_it_light",
  note: null,
  gameBudget: 25,
});
const hit = (dealbreaker: string, bio: string, version: 5 | 6 = 6) =>
  deterministicEngine.decide({ a: side({ dealbreaker }), b: side({ name: "Philippa Croy", bio, dealbreaker: "Loud chewing" }) }, 1, version).sides[0].dealbreaker_hit;

describe("#2605: a dealbreaker is read on what it means, not on one shared word (engine v6)", () => {
  it("new dates are v6 or later (v7 reads dealbreakers as v6 does)", () => {
    expect(CURRENT_ENGINE_VERSION).toBeGreaterThanOrEqual(6);
  });

  it("Wendell's 'Cutting in line' isn't tripped by Philippa's key-cutting kiosk (v5 still is, so old dates replay)", () => {
    const bio = "Runs a key-cutting kiosk by the station.";
    expect(hit("Cutting in line", bio, 5)).toBe("cutting");
    expect(hit("Cutting in line", bio)).toBeNull();
    expect(dealbreakerTrip("Cutting in line", bio)).toBeNull();
  });

  it("a genuine match still trips: the phrase, a one-word dealbreaker, a compound matched whole", () => {
    expect(hit("Cutting in line", "Always cutting in line at the bakery.")).toBe("cutting");
    expect(hit("Smokers", "A smoker with a saxophone.")).toBe("smoker");
    expect(hit("A ten-year plan", "Has a ten-year plan for the bakery.")).toBe("ten-year");
    // One word of a several-word dealbreaker, used in another sense, doesn't.
    expect(hit("Cutting in line", "Stands in line for the ferry every morning.")).toBeNull();
    expect(hit("A ten-year plan", "Spent two years at sea with no plan at all.")).toBeNull();
    expect(dealbreakerTrip("A ten-year plan", "Spent two years at sea.")).toBeNull();
  });

  it("over the seeded spread: trips fall but not to zero, the mix stays in its bands, and the rest is v5's to the decimal", () => {
    const sample = sampleDates(6000);
    const tripped = (v: 5 | 6) => sample.filter(({ input, seed }) => deterministicEngine.decide(input, seed, v).sides.some((s) => s.dealbreaker_hit)).length / sample.length;
    expect(tripped(6)).toBeGreaterThan(0.002);
    expect(tripped(6)).toBeLessThan(tripped(5));
    const m = mixOf(sample, (input, seed) => deterministicEngine.decide(input, seed, 6).ending);
    expect(m.second_date).toBeGreaterThanOrEqual(0.4);
    expect(m.second_date).toBeLessThanOrEqual(0.5);
    expect(m.friends).toBeGreaterThanOrEqual(0.25);
    expect(m.friends).toBeLessThanOrEqual(0.35);
    expect(m.disaster).toBeGreaterThanOrEqual(0.17);
    expect(m.disaster).toBeLessThanOrEqual(0.3);
    // #2895: v6 meets a mark to six decimals, so a date exactly on one (float noise just under it in v5) can end a step
    // higher; that's the only difference, and it's rare.
    let ties = 0;
    for (const { input, seed } of sample.slice(0, 1500)) {
      const [v5, v6] = [deterministicEngine.decide(input, seed, 5), deterministicEngine.decide(input, seed, 6)];
      if (!v5.sides.every((s, i) => s.dealbreaker_hit === v6.sides[i].dealbreaker_hit)) continue;
      if (v6.ending !== v5.ending) {
        ties++; // what follows from the ending (wants_another) moves with it
        expect(v6.margin).toBe(v5.margin);
        continue;
      }
      expect(v6).toEqual(v5);
    }
    expect(ties).toBeLessThan(15);
  });
});

/* ---------------------------------- #2606: confessionals ---------------------------------- */

const draft = (confessionals: [string, string]): EpisodeDraft => ({ setting: "", goals: [], scenes: [], twist: "", finale: "", best_line: "", confessionals });
const WENDELL = {
  name: "Wendell Ashgrove",
  pronouns: "he/him",
  bio: "A retired archivist who files everything.",
  extras: { quirk: "Keeps a ledger of small talk", occupation: "Archivist" },
  persona: { traits: ["precise", "dry"], want: "Someone who listens" },
};
const ORIN = {
  name: "Orin Vale",
  pronouns: "he/him",
  bio: "Tends the lamp on a rock in the north sea.",
  extras: { quirk: "Whistles at the weather", occupation: "Lighthouse keeper" },
  persona: { traits: ["calm", "warm"], want: "Someone who stays" },
};

describe("#2606: a confessional keeps each character's own traits, whatever their pronouns", () => {
  it("Wendell's diary cam giving Orin Wendell's ledger is caught (both he/him), with a note saying whose it is", () => {
    const slip = confessionalTraitSlip(draft(["Orin is a man who keeps a ledger of small talk.", "He listened to the weather with me."]), [WENDELL, ORIN]);
    expect(slip?.index).toBe(0);
    expect(slip?.note).toContain("gives Orin Vale Wendell Ashgrove's own detail (\"Keeps a ledger of small talk\")");
    // Orin claiming it for himself, in the first person, is caught too.
    expect(confessionalTraitSlip(draft(["He whistles at the weather.", "I keep a ledger of small talk now, apparently."]), [WENDELL, ORIN])?.index).toBe(1);
  });

  it("each speaking of their own in the first person, or of the other's, is fine", () => {
    const fine = draft(["He whistles at the weather, and I wrote every tune in my ledger.", "He keeps a ledger of small talk, and I liked being in it."]);
    expect(confessionalTraitSlip(fine, [WENDELL, ORIN])).toBeNull();
    expect(orderConfessionals(fine, [WENDELL, ORIN]).confessionals).toEqual(fine.confessionals);
    expect(confessionalTraitSlip(draft(["He was kind to me.", "I liked him."]), [WENDELL, ORIN])).toBeNull();
  });

  it("two same-pronoun confessionals handed back swapped are put back by whose traits they carry", () => {
    const swapped = draft(["He keeps a ledger of small talk, and I liked that.", "He whistles at the weather like it owes him money."]);
    const fixed = orderConfessionals(swapped, [WENDELL, ORIN]);
    expect(fixed.confessionals).toEqual([swapped.confessionals[1], swapped.confessionals[0]]);
    expect(confessionalTraitSlip(fixed, [WENDELL, ORIN])).toBeNull();
    // Without sheets (only pronouns), nothing to go on: left as written.
    expect(orderConfessionals(swapped, [{ pronouns: "he/him" }, { pronouns: "he/him" }]).confessionals).toEqual(swapped.confessionals);
  });

  it("narrateEpisode tries once more with the note, and on the last try airs a plain confessional rather than the wrong trait", async () => {
    const sheet = (c: typeof WENDELL): CharacterSheet => ({ name: c.name, age: 50, bio: c.bio, traits: c.persona.traits, want: c.persona.want, dealbreaker: "Liars", house: false, pronouns: "he/him" });
    const chars: [Character, Character] = [
      assembleCharacter({ id: "wendell", sheet: sheet(WENDELL), soul: null, memory: null, extras: WENDELL.extras }),
      assembleCharacter({ id: "orin", sheet: sheet(ORIN), soul: null, memory: null, extras: ORIN.extras }),
    ];
    const input: DateInput = { a: side({}), b: side({ name: "Orin Vale" }) };
    const outcome = deterministicEngine.decide(input, 1);
    const wrong = episodeJson({ confessionals: ["Orin is a man who keeps a ledger of small talk.", "He was easy to sit beside."] });
    const right = episodeJson({ confessionals: ["Orin whistled at the weather and I didn't mind.", "He was easy to sit beside."] });
    const model = (replies: string[]): Model & { calls: number; seen: string[] } => {
      const m = { calls: 0, seen: [] as string[], complete: async (msgs: { content: string }[]) => (m.seen.push(msgs.at(-1)!.content), replies[m.calls++]) };
      return m;
    };
    const retried = model([wrong, right]);
    expect((await narrateEpisode(retried, input, outcome, chars, "a_hard_question", "rooftop_bar")).confessionals[0]).toBe("Orin whistled at the weather and I didn't mind.");
    expect(retried.calls).toBe(2);
    expect(retried.seen[1]).toContain("Wendell Ashgrove's own detail");
    const stuck = model([wrong, wrong]);
    const aired = await narrateEpisode(stuck, input, outcome, chars, "a_hard_question", "rooftop_bar");
    expect(aired.confessionals).toEqual([plainConfessional(outcome.ending, "Orin Vale"), "He was easy to sit beside."]);
    expect(aired.confessionals[0]).not.toContain("ledger");
  });
});

/* ---------------------------------- #2607: mixer preview ---------------------------------- */

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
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
const rpc = async (method: string, params: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx)).result;
async function connect(client = "visitor-2607"): Promise<McpContext> {
  const ctx: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: client } }, ctx);
  return { sessionId: ctx.issuedSessionId };
}

describe("#2607: mixer join takes preview, and list says what joining spends", () => {
  it("preview joins nothing, says the cost and when it would run, and hands over the real call", async () => {
    const me = await connect();
    const id = (await call("create_character", validCharacter({ name: "Wren Halloway" }), me)).structuredContent.character.id;
    const r = await call("mixer", { join: id, preview: true }, me);
    expect(r.isError).toBeFalsy();
    const p = r.structuredContent;
    expect(p).toMatchObject({ preview: true, joined: false, can_join: true, mixer: null, your_character: { id, name: "Wren Halloway" } });
    expect(p.cost.now).toMatch(/^nothing/);
    expect(p.cost.when_it_runs).toMatch(/^one of your dates when the night runs: 1 free weekly date \(\d+ of \d+ left this week\)/);
    expect(p.runs_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(p.what_happens).toContain("leave: <character_id> before it runs keeps the date");
    expect(p.join_call).toEqual({ tool: "more_tools", args: { name: "mixer", arguments: { join: id } }, why: expect.any(String) });
    expect((await t.db.query(`select count(*)::int as n from group_night_seats`)).rows[0].n).toBe(0);
    expect((await t.db.query(`select count(*)::int as n from group_nights`)).rows[0].n).toBe(0);
    // Not one of yours: can't join, and still nothing written.
    const other = await call("mixer", { join: "no-such-character", preview: true }, me);
    expect(other.structuredContent).toMatchObject({ preview: true, can_join: false });
    expect(other.structuredContent.problems[0]).toMatch(/one of your own characters/);
    // The real join, then a preview of the same character says it's already in.
    await call("mixer", { join: id }, me);
    const again = (await call("mixer", { join: id, preview: true }, me)).structuredContent;
    expect(again.can_join).toBe(false);
    expect(again.problems[0]).toMatch(/already in this mixer/);
    expect(again.mixer.singles).toEqual([{ character_id: id, name: "Wren Halloway" }]);
  });

  it("list says joining spends one of your dates when the night runs, and points at preview", async () => {
    const me = await connect();
    const none = (await call("mixer", { list: true }, me)).structuredContent;
    expect(none.note).toContain("spends one of your dates when the night runs");
    expect(none.note).toContain("preview: true");
    const id = (await call("create_character", validCharacter({ name: "Wren Halloway" }), me)).structuredContent.character.id;
    await call("mixer", { join: id }, me);
    const open = (await call("mixer", { list: true }, me)).structuredContent;
    expect(open.note).toMatch(/^join: <character_id> puts one of yours in; it spends one of your dates when the night runs/);
    expect(open.note).toContain("preview: true");
  });

  it("the tool's schema takes preview", async () => {
    const tools = (await rpc("tools/list", { names: ["mixer"] }, await connect())).result.tools as Any[];
    const mixer = tools.find((x) => x.name === "mixer");
    expect(mixer.inputSchema.properties.preview.type).toBe("boolean");
    expect(mixer.description).toContain("join with preview: true");
  });
});

/* ---------------------------------- #2609: the league page's copy ---------------------------------- */

describe("#2609 (copy): the league page says what see_again can do to an ending", () => {
  it("no 'nobody can steer it'; one step, both agreeing, on dates agents perform", () => {
    const page = readFileSync("app/agents/league/page.tsx", "utf8");
    expect(page).not.toContain("nobody can steer it");
    expect(page).toContain("see_again");
    expect(page).toContain("when both agree, the ending moves one");
  });
});

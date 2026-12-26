/**
 * The errand (lib/date-errand.ts, DATE_ERRANDS): one small thing each side is privately out to get from the other
 * tonight, dealt from the date's seed, on the date and never the sheet. Off by default; on, each side's prompt carries
 * its own errand and never the other's, no call is added, and the ending stays exactly as the engine decided.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Character } from "@/lib/character";
import { dateErrandsOn, errandNote, errandOf, ERRANDS, errandsFor, withErrands } from "@/lib/date-errand";
import { rulesPlan } from "@/lib/beats";
import { fixedEngine, type Outcome, type SideOutcome } from "@/lib/engine";
import { buildEvalDate, EVAL_CASES } from "@/lib/eval";
import type { ChatMessage } from "@/lib/model";
import { generateDate, type GenerateOptions } from "@/lib/pipeline";
import { AGENDAS } from "@/lib/rules";
import { checkSheetText, checkShowText } from "@/lib/safety";
import { promptModel } from "./prompt-model";

const classic = EVAL_CASES.find((x) => x.id === "rafe-juniper")!;
const side = (over: Partial<SideOutcome> = {}): SideOutcome => ({ wants_another: true, agenda_met: true, satisfied: true, dealbreaker_hit: null, want_met: null, note_followed: null, ...over });

const dataOf = (messages: ChatMessage[]): Record<string, unknown> => {
  const user = messages.find((m) => m.role === "user")!.content;

  return JSON.parse(user.slice(user.indexOf("\n") + 1));
};

afterEach(() => vi.unstubAllEnvs());

describe("the switch", () => {
  it("is off unless DATE_ERRANDS is 1", () => {
    expect(dateErrandsOn({})).toBe(false);
    expect(dateErrandsOn({ DATE_ERRANDS: "0" })).toBe(false);
    expect(dateErrandsOn({ DATE_ERRANDS: "1" })).toBe(true);
  });
});

describe("the library", () => {
  it("is PG, with ids of its own, and none is one of the engine's agendas", () => {
    expect(new Set(ERRANDS.map((e) => e.id)).size).toBe(ERRANDS.length);
    const agendaIds = new Set<string>(AGENDAS.map((a) => a.id));
    for (const e of ERRANDS) {
      expect(agendaIds.has(e.id), e.id).toBe(false);
      for (const text of [e.goal, e.label]) {
        expect(checkShowText({ text }).ok, text).toBe(true);
        expect(checkSheetText({ text }).ok, text).toBe(true);
      }
      expect(errandOf(e.id)).toBe(e);
    }
    expect(errandOf("gone")).toBeNull();
  });

  it("asks for nothing that would say how the night ends", () => {
    for (const e of ERRANDS) expect(`${e.goal} ${e.label}`, e.id).not.toMatch(/\b(?:second date|see (?:you|them) again|next time|friends|disaster|kiss|phone number|goodbye)\b/i);
  });
});

describe("which errands a date deals", () => {
  it("deals each side one, never the same one, and the same two for the same seed", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const dealt = errandsFor(seed)!;
      expect(dealt.a && dealt.b).toBeTruthy();
      expect(dealt.a!.id).not.toBe(dealt.b!.id);
      expect(errandsFor(seed)).toEqual(dealt);
    }
  });

  it("uses the whole library over many dates", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 600; seed++) {
      const dealt = errandsFor(seed)!;
      seen.add(dealt.a!.id);
      seen.add(dealt.b!.id);
    }
    expect(seen.size).toBe(ERRANDS.length);
  });

  it("deals none off the classic format, and none to a side playing a roleplay", () => {
    expect(errandsFor(7, "speed_date")).toBeNull();
    expect(errandsFor(7, "ex_returns")).toBeNull();
    expect(errandsFor(7, "meet_the_parents")).toBeNull();
    expect(errandsFor(7, "classic", { roleplay: [true, false] })).toMatchObject({ a: null, b: expect.any(Object) });
    expect(errandsFor(7, "classic", { roleplay: [true, true] })).toBeNull();
  });

  it("gives a side's prompt its own goal only", () => {
    const plan = withErrands({ source: "rules", spine: "", acts: [{ scene: "", a: "", b: "" }, { scene: "", a: "", b: "" }, { scene: "", a: "", b: "" }] }, 7);
    expect(errandNote(plan, "a")).toEqual({ tonight_youre_after: plan.errands!.a!.goal });
    expect(errandNote(plan, "b")).toEqual({ tonight_youre_after: plan.errands!.b!.goal });
    expect(errandNote({}, "a")).toEqual({});
  });
});

describe("generateDate: both switch states", () => {
  const options = (over: Partial<GenerateOptions> = {}): GenerateOptions => ({ formatId: classic.format, formatCtx: {}, conversation: true, afterglow: false, reflection: false, plan: "rules", ...over });

  function date(ending: Outcome["ending"] = "second_date") {
    const built = buildEvalDate(classic);
    const decided = fixedEngine({ ending, sides: [side(), side()] }).decide(built.input, built.seed);

    return { built, decided, characters: built.characters as [Character, Character] };
  }
  const lineCalls = (model: ReturnType<typeof promptModel>) => model.seen.filter((x) => x.kind === "line");
  const sideOf = (messages: ChatMessage[]): "a" | "b" => ((dataOf(messages).conversation_so_far as unknown[]).length % 2 === 0 ? "a" : "b");

  it("off (the default): the plan and every prompt are what they were", async () => {
    const { built, decided } = date();
    const model = promptModel();
    const gen = await generateDate({ actor: model, director: model }, built, decided, options());
    expect(gen.plan).toEqual(rulesPlan(built.input, decided, built.characters, built.setup.producer, built.setup.venue));
    expect(lineCalls(model).some((x) => "tonight_youre_after" in dataOf(x.messages))).toBe(false);
    expect(model.seen.some((x) => x.messages[0].content.includes("WHAT YOU'RE AFTER TONIGHT"))).toBe(false);
  });

  it("on: every line carries its own side's errand and never the other's, with no call added and the ending untouched", async () => {
    const { built, decided } = date("disaster");
    const before = structuredClone(decided);
    const plain = promptModel();
    await generateDate({ actor: plain, director: plain }, built, decided, options());

    vi.stubEnv("DATE_ERRANDS", "1");
    const model = promptModel();
    const gen = await generateDate({ actor: model, director: model }, built, decided, options());
    const dealt = errandsFor(decided.seed)!;
    expect(gen.plan?.errands).toEqual(dealt);
    expect(model.seen.length).toBe(plain.seen.length);
    const calls = lineCalls(model);
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) {
      const mine = sideOf(call.messages);
      const theirs = mine === "a" ? "b" : "a";
      const data = dataOf(call.messages);
      expect(data.tonight_youre_after).toBe(dealt[mine]!.goal);
      expect(JSON.stringify(data)).not.toContain(dealt[theirs]!.goal);
      expect(call.messages[0].content).toContain("WHAT YOU'RE AFTER TONIGHT");
    }
    expect(decided).toEqual(before);
    expect(gen.outcome).toEqual(before);
    expect(gen.outcome.ending).toBe("disaster");
  });

  it("the same lines and the same ending with the switch on or off (the model answers from the lines so far)", async () => {
    const run = async (v: "0" | "1") => {
      vi.stubEnv("DATE_ERRANDS", v);
      const { built, decided } = date();

      return generateDate({ actor: promptModel(), director: promptModel() }, built, decided, options());
    };
    const off = await run("0");
    const on = await run("1");
    expect(on.transcript.map((l) => l.dialogue)).toEqual(off.transcript.map((l) => l.dialogue));
    expect(on.outcome).toEqual(off.outcome);
  });
});

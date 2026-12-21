/**
 * The interruption (lib/date-interruption.ts, DATE_INTERRUPTIONS): one thing the place does late in a classic date,
 * told to both sides on two lines, dealt from the date's seed. Off by default; on, it adds no call, reads nothing of
 * the outcome and leaves the ending exactly as the engine decided. No paid calls: a model that answers from the prompt.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { rulesPlan, type DatePlan } from "@/lib/beats";
import type { Character } from "@/lib/character";
import {
  ANYWHERE_EVENTS,
  dateInterruptionsOn,
  interruptionFor,
  interruptionNote,
  interruptionStart,
  VENUE_EVENTS,
  withInterruption,
} from "@/lib/date-interruption";
import { withTurn } from "@/lib/date-turn";
import { fixedEngine, type Outcome, type SideOutcome } from "@/lib/engine";
import { buildEvalDate, EVAL_CASES } from "@/lib/eval";
import type { ChatMessage } from "@/lib/model";
import { generateDate, type GenerateOptions } from "@/lib/pipeline";
import { checkSheetText, checkShowText } from "@/lib/safety";
import { promptModel } from "./prompt-model";

const classic = EVAL_CASES.find((x) => x.id === "rafe-juniper")!;
const side = (over: Partial<SideOutcome> = {}): SideOutcome => ({ wants_another: false, agenda_met: true, satisfied: false, dealbreaker_hit: null, want_met: null, note_followed: null, ...over });

/** The first seed from `from` up that does (or doesn't) draw an interruption at this venue. */
const seedThat = (draws: boolean, venue: string, kind?: "venue" | "anywhere"): number => {
  for (let seed = 1; seed < 5000; seed++) {
    const got = interruptionFor(seed, venue);
    if (draws ? got !== null && (!kind || got.kind === kind) : got === null) return seed;
  }
  throw new Error("no such seed");
};

const dataOf = (messages: ChatMessage[]): Record<string, unknown> => {
  const user = messages.find((m) => m.role === "user")!.content;

  return JSON.parse(user.slice(user.indexOf("\n") + 1));
};

afterEach(() => vi.unstubAllEnvs());

describe("the switch", () => {
  it("is off unless DATE_INTERRUPTIONS is 1", () => {
    expect(dateInterruptionsOn({})).toBe(false);
    expect(dateInterruptionsOn({ DATE_INTERRUPTIONS: "0" })).toBe(false);
    expect(dateInterruptionsOn({ DATE_INTERRUPTIONS: " 1 " })).toBe(true);
  });
});

describe("the events", () => {
  const all = [...Object.values(VENUE_EVENTS).flat(), ...ANYWHERE_EVENTS];

  it("are PG and short", () => {
    for (const event of all) {
      expect(checkShowText({ text: event }).ok, event).toBe(true);
      expect(checkSheetText({ text: event }).ok, event).toBe(true);
      expect(event.length, event).toBeLessThanOrEqual(200);
    }
  });

  it("are about the place or a stranger: none gives either of them a past, and none names how the night ends", () => {
    for (const event of all) {
      expect(event, event).not.toMatch(/\b(?:your|you|ex|former|used to|second date|friends|disaster|goodbye)\b/i);
    }
  });
});

describe("which interruption a date draws", () => {
  it("is the same for the same seed, and about every second date draws one", () => {
    const seeds = Array.from({ length: 400 }, (_, i) => i + 1);
    const drawn = seeds.filter((s) => interruptionFor(s, "karaoke_booth") !== null).length;
    expect(drawn).toBeGreaterThan(140);
    expect(drawn).toBeLessThan(260);
    for (const s of seeds.slice(0, 40)) expect(interruptionFor(s, "karaoke_booth")).toEqual(interruptionFor(s, "karaoke_booth"));
  });

  it("is usually the venue's own trouble where it has one, and one that fits anywhere where it has none", () => {
    const seeds = Array.from({ length: 600 }, (_, i) => i + 1);
    const karaoke = seeds.map((s) => interruptionFor(s, "karaoke_booth")).filter((x) => x !== null);
    const own = karaoke.filter((x) => x.kind === "venue");
    expect(own.length).toBeGreaterThan(karaoke.length / 2);
    expect(own.every((x) => VENUE_EVENTS.karaoke_booth.includes(x.event))).toBe(true);
    const plane = seeds.map((s) => interruptionFor(s, "skydive")).filter((x) => x !== null);
    expect(plane.length).toBeGreaterThan(0);
    expect(plane.every((x) => x.kind === "anywhere" && ANYWHERE_EVENTS.includes(x.event))).toBe(true);
  });

  it("is none on a speed date or a format with a visitor of its own, and none at a place they chose themselves", () => {
    const seed = seedThat(true, "karaoke_booth");
    expect(interruptionFor(seed, "karaoke_booth", "speed_date")).toBeNull();
    expect(interruptionFor(seed, "karaoke_booth", "ex_returns")).toBeNull();
    expect(interruptionFor(seed, "karaoke_booth", "meet_the_parents")).toBeNull();
    for (let s = 1; s < 60; s++) {
      expect(interruptionFor(s, "home@Chud's place")).toBeNull();
      expect(interruptionFor(s, "elsewhere@the observatory")).toBeNull();
    }
  });
});

describe("where it lands", () => {
  const plan = (over: Partial<DatePlan> = {}): Pick<DatePlan, "interruption" | "turn"> => ({ interruption: { kind: "anywhere", event: "The lights go out." }, ...over });
  const where = { place: "karaoke_booth", venueId: "karaoke_booth", wrapping: false };

  it("is line 8 of 12, with the other's answer on line 9, and nothing on any other line", () => {
    expect(interruptionStart(plan(), 12)).toBe(7);
    const notes = Array.from({ length: 12 }, (_, i) => interruptionNote(plan(), i, 12, where));
    expect(notes.flatMap((n, i) => (n.just_now ? [i] : []))).toEqual([7, 8]);
    expect(notes[7].just_now).toContain("The lights go out. It is happening right now");
    expect(notes[8].just_now).toContain("The lights go out. That was a moment ago");
  });

  it("comes after the turn's last line, and not at all when the date is too short to hold it", () => {
    const turn = { kind: "takes" as const, on: "a" as const, steps: [{ side: "b" as const, note: "x" }, { side: "a" as const, note: "y" }, { side: "b" as const, note: "z" }], after: { a: "", b: "" } };
    expect(interruptionStart(plan({ turn }), 12)).toBe(8);
    expect(interruptionStart(plan(), 6)).toBeNull();
    expect(interruptionStart({}, 12)).toBeNull();
  });

  it("drops a venue's own trouble once they've moved on, and anything at all while a date is being wrapped up", () => {
    const own = plan({ interruption: { kind: "venue", event: VENUE_EVENTS.karaoke_booth[0] } });
    expect(interruptionNote(own, 7, 12, where).just_now).toBeDefined();
    expect(interruptionNote(own, 7, 12, { ...where, place: "late_night_diner" })).toEqual({});
    expect(interruptionNote(plan(), 7, 12, { ...where, place: "late_night_diner" }).just_now).toBeDefined();
    expect(interruptionNote(plan(), 7, 12, { ...where, wrapping: true })).toEqual({});
  });
});

describe("generateDate: both switch states", () => {
  const options = (over: Partial<GenerateOptions> = {}): GenerateOptions => ({ formatId: classic.format, formatCtx: {}, conversation: true, afterglow: false, reflection: false, plan: "rules", ...over });

  function date(seed: number, ending: Outcome["ending"] = "second_date") {
    const built = buildEvalDate(classic);
    const decided = fixedEngine({ ending, sides: [side({ wants_another: true }), side({ wants_another: true })] }).decide(built.input, seed);

    return { built, decided, characters: built.characters as [Character, Character] };
  }
  const lineData = (model: ReturnType<typeof promptModel>) => {
    const byLine = new Map<number, Record<string, unknown>>();
    for (const x of model.seen.filter((y) => y.kind === "line")) {
      const d = dataOf(x.messages);
      const n = (d.conversation_so_far as unknown[]).length;
      if (!byLine.has(n)) byLine.set(n, d);
    }

    return [...byLine.entries()].sort((p, q) => p[0] - q[0]).map(([, d]) => d);
  };

  it("off (the default): the plan and every prompt are what they were", async () => {
    const built0 = buildEvalDate(classic);
    const { built, decided } = date(seedThat(true, built0.setup.venue));
    const model = promptModel();
    const gen = await generateDate({ actor: model, director: model }, built, decided, options());
    expect(gen.plan?.interruption).toBeUndefined();
    expect(lineData(model).some((d) => "just_now" in d)).toBe(false);
    expect(model.seen.some((x) => x.messages[0].content.includes("SOMETHING HAPPENS"))).toBe(false);
  });

  it("on: a date that draws one tells both sides on two late lines, adds no call, and ends as the engine decided", async () => {
    const built0 = buildEvalDate(classic);
    const seed = seedThat(true, built0.setup.venue);
    const { built, decided } = date(seed);
    const before = structuredClone(decided);
    const plain = promptModel();
    await generateDate({ actor: plain, director: plain }, built, decided, options());

    vi.stubEnv("DATE_INTERRUPTIONS", "1");
    const model = promptModel();
    const gen = await generateDate({ actor: model, director: model }, built, decided, options());
    const event = interruptionFor(seed, built.setup.venue)!.event;
    expect(gen.plan?.interruption?.event).toBe(event);
    expect(model.seen.length).toBe(plain.seen.length);
    const lines = lineData(model);
    const at = lines.flatMap((d, i) => ("just_now" in d ? [i] : []));
    expect(at).toHaveLength(2);
    expect(at[1]).toBe(at[0] + 1);
    expect(at[0]).toBeGreaterThanOrEqual(7);
    expect(at[1]).toBeLessThanOrEqual(lines.length - 3);
    expect(String(lines[at[0]].just_now)).toContain(event);
    expect(String(lines[at[1]].just_now)).toContain(event);
    expect(model.seen.filter((x) => x.kind === "line").every((x) => x.messages[0].content.includes("SOMETHING HAPPENS"))).toBe(true);
    expect(decided).toEqual(before);
    expect(gen.outcome).toEqual(before);
  });

  it("on: a date that draws none is left exactly as it was", async () => {
    vi.stubEnv("DATE_INTERRUPTIONS", "1");
    const built0 = buildEvalDate(classic);
    const { built, decided } = date(seedThat(false, built0.setup.venue));
    const model = promptModel();
    const gen = await generateDate({ actor: model, director: model }, built, decided, options());
    expect(gen.plan?.interruption).toBeUndefined();
    expect(lineData(model).some((d) => "just_now" in d)).toBe(false);
  });

  it("sits after the turn on a date that has both", () => {
    const { built, decided, characters } = date(seedThat(true, buildEvalDate(classic).setup.venue), "disaster");
    const turned = withTurn(rulesPlan(built.input, decided, characters, built.setup.producer, built.setup.venue), built.input, decided, characters);
    const both = withInterruption(turned, decided.seed, built.setup.venue);
    expect(both.turn).toBeDefined();
    const start = interruptionStart(both, 12)!;
    expect(start).toBeGreaterThanOrEqual(7);
    expect(start + 2 + 2).toBeLessThanOrEqual(12);
  });
});

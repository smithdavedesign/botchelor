import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assembleCharacter, type Character } from "@/lib/character";
import { critiqueTurn, type Turn } from "@/lib/conversation";
import { NEUTRAL_SIGNALS, type CharacterSheet, type DateInput, type SideOutcome, type SideSetup } from "@/lib/engine";
import { dateHeading, pulls } from "@/lib/heading";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { dealtEvent, HOUSE_LIFE_IDS, LIFE_EVENTS } from "@/lib/life";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { deckCardWhat } from "@/lib/mcp/dispatcher";
import { movePlace, placeRefusedWhy } from "@/lib/places";
import { lineIssues, nearName, stalledBeat, transcriptQuality } from "@/lib/quality";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import { startTestDb, validCharacter } from "./helpers";

// The 2026-12-04-0314 and -0345 visitor runs: #2624 #2625 #2628 #2629 #2630 #2632 (#2626 is in issues-args-2026-12-03,
// #2631 in loop-1362).

const sheet = (name: string, pronouns: string): CharacterSheet => ({
  name, age: 30, bio: "keeps a karaoke bar's books", traits: ["dry", "warm"], want: "someone who sings badly", dealbreaker: "smugness", house: false,
  appearance: "a green coat", pronouns,
});
const THAD = assembleCharacter({ id: "c-thad", sheet: sheet("Thaddeus Moon", "he/him"), soul: null, memory: null });
const SUNNIVA = assembleCharacter({ id: "c-sunniva", sheet: { ...sheet("Sunniva Holt", "she/her"), bio: "a goat keeper whose best friend Ottilie runs the choir" }, soul: null, memory: null });
const PAIR: [Character, Character] = [THAD, SUNNIVA];
const setup = (s: CharacterSheet): SideSetup => ({ sheet: s, signals: NEUTRAL_SIGNALS, autonomy: "balanced", strategy: "genuine_chemistry", agendaId: "find_funny", note: null, gameBudget: 25 });
const INPUT: DateInput = { a: setup(sheet("Thaddeus Moon", "he/him")), b: setup(sheet("Sunniva Holt", "she/her")) };
const line = (side: "a" | "b", dialogue: string, action = ""): Turn => ({ side, act: 2, dialogue, action, emotion: "", interest: 0.5 });

describe("#2624: a beat asked for and never delivered", () => {
  const stall = [
    line("a", "Karaoke on a Tuesday. Bold of us. What's your song?"),
    line("b", "Something with a key change. You'll see."),
    line("a", "Go on then, sing the first line."),
    line("b", "First line, then. Give me a second, the screen's lagging."),
    line("a", "I'm waiting. Sing it, Sunniva."),
    line("b", "You first: sing the harmony and I'll come in."),
  ];

  it("flags the third ask in a row that names the same beat, and counts it in date_quality", () => {
    expect(stalledBeat(stall.slice(0, 3), stall[3])).toBeNull(); // asked once, put off once: not yet a stall
    expect(stalledBeat(stall.slice(0, 4), stall[4], [THAD.name, SUNNIVA.name])).toBe("sing");
    expect(stalledBeat(stall.slice(0, 5), stall[5], [THAD.name, SUNNIVA.name])).toBe("sing");
    expect(transcriptQuality(stall, PAIR).stalled_beats).toBe(2);
    expect(transcriptQuality(stall, PAIR).index).toBeLessThan(transcriptQuality(stall.slice(0, 4), PAIR).index + 10);
  });

  it("a beat that happens (in the action, or a sung line) or talk that moves on is no stall", () => {
    const sung = [...stall.slice(0, 4), line("a", "I'm waiting. Sing it.", "sings the first line, badly, on purpose")];
    expect(stalledBeat(sung.slice(0, 4), sung[4])).toBeNull();
    expect(stalledBeat(stall.slice(0, 4), line("a", "I'm waiting. ♪ Sing it ♪, there, it's sung."))).toBeNull();
    // Three questions about one topic is a conversation.
    const talk = [line("a", "Do you sail?"), line("b", "Sail? Never. Do you sail often?"), line("a", "I sail every summer. Want to come sailing?")];
    expect(stalledBeat(talk.slice(0, 2), talk[2])).toBeNull();
  });

  it("the critic sends the stalled line back with what to do", () => {
    const note = critiqueTurn(stall.slice(0, 4), stall[4], INPUT, PAIR, "corner_cafe");
    expect(note).toMatch(/"sing" has been asked for twice already: either it happens on this line .* or the conversation moves on/);
  });

  it("a near miss of a known name is caught (Ottoline for Ottilie); the right name, a stranger's or a word isn't", () => {
    const known = new Set(["Ottilie", "Sunniva", "Thaddeus"]);
    expect(nearName("Ottoline would have loved this.", known)).toEqual({ said: "Ottoline", meant: "Ottilie" });
    expect(nearName("Ottilie would have loved this.", known)).toBeNull();
    expect(nearName("Margaret would have loved this.", known)).toBeNull();
    expect(nearName("Maybe. Honestly, Thursday works.", known)).toBeNull();
    // A nickname that's the start of the name is fine.
    expect(nearName("Thadd, honestly.", known)).toBeNull();
    // From the line's own characters: the friend in Sunniva's sheet is a known name.
    const issues = lineIssues([], line("a", "Is Ottoline coming to watch?"), PAIR);
    expect(issues.near_name).toEqual({ said: "Ottoline", meant: "Ottilie" });
    expect(transcriptQuality([line("a", "Is Ottoline coming to watch?")], PAIR).near_names).toBe(1);
    expect(lineIssues([], line("a", "Is Ottilie coming to watch?"), PAIR).near_name).toBeNull();
    // A sentence's first word in a sheet isn't a name: "Loves old maps." doesn't make "Lovely" a near miss.
    const MAPS = assembleCharacter({ id: "c-maps", sheet: { ...sheet("Ines Wild", "she/her"), bio: "Loves old maps. Hates rain." }, soul: null, memory: null });
    expect(lineIssues([], line("a", "Lovely. Hated the rain too."), [THAD, MAPS]).near_name).toBeNull();
    const note = critiqueTurn([], line("a", "Is Ottoline coming to watch?"), INPUT, PAIR, "corner_cafe");
    expect(note).toMatch(/"Ottoline" isn't anyone's name here — you mean Ottilie/);
  });
});

describe("#2625: a deck card says what the character is as what, not kind", () => {
  it("renames kind to what, and keeps the rest", () => {
    expect(deckCardWhat({ id: "x", kind: "🧑 Human", made_by: "house" })).toEqual({ id: "x", what: "🧑 human character", made_by: "house" });
    expect(deckCardWhat({ id: "x", kind: null })).toEqual({ id: "x", what: null });
  });
});

describe("#2628: two characters don't share a dealt week", () => {
  const SEASONS = ["2026-11-30", "2026-12-07", "2026-12-14", "2027-01-04"];

  it("the house list here is the house cast's", () => {
    expect([...HOUSE_LIFE_IDS]).toEqual(HOUSE_CHARACTERS.map((c) => c.id));
    expect(new Set(LIFE_EVENTS).size).toBe(LIFE_EVENTS.length);
    expect(LIFE_EVENTS.length).toBeGreaterThan(HOUSE_LIFE_IDS.length * 3);
  });

  it("no two of the house cast share one, and no one else shares one with the house cast; each stays its own all week", () => {
    const others = Array.from({ length: 200 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    for (const season of SEASONS) {
      const house = HOUSE_LIFE_IDS.map((id) => dealtEvent(id, season));
      expect(new Set(house).size, season).toBe(house.length);
      const taken = new Set(house);
      for (const id of others) expect(taken.has(dealtEvent(id, season)), `${id} ${season}`).toBe(false);
      // Stable: the same character and season, the same event.
      expect(dealtEvent("house-kaz", season)).toBe(dealtEvent("house-kaz", season));
      expect(dealtEvent(others[0], season)).toBe(dealtEvent(others[0], season));
    }
  });

  it("two characters on a date with the house cast never share one", () => {
    for (const season of SEASONS) for (const h of HOUSE_LIFE_IDS) expect(dealtEvent(h, season)).not.toBe(dealtEvent("c-thessaly", season));
  });
});

describe("#2629: the friends heading reads awkwardness the right way round", () => {
  const flat = (final: number) => ({ start: final, delta: 0, final });
  const side: SideOutcome = { wants_another: false, agenda_met: false, satisfied: false, dealbreaker_hit: null, want_met: null, note_followed: null } as SideOutcome;
  const names = ["Ada Lumen", "Bo Quill"] as const;

  it("high awkwardness as the worst pull: it never lifts", () => {
    const variables = { chemistry: flat(64), attraction: flat(52), trust: flat(52), awkwardness: flat(75) };
    expect(pulls(variables, "genuine_chemistry").at(-1)!.v).toBe("awkwardness");
    const h = dateHeading({ ending: "friends", variables, sides: [side, side] }, names, "genuine_chemistry", null);
    expect(h.says).toMatch(/chemistry is there, but the awkwardness never lifts$/);
    expect(h.says).not.toMatch(/awkwardness never gets going/);
  });

  it("low awkwardness as the best pull: it flows easily", () => {
    const variables = { chemistry: flat(50), attraction: flat(36), trust: flat(48), awkwardness: flat(10) };
    expect(pulls(variables, "genuine_chemistry")[0].v).toBe("awkwardness");
    const h = dateHeading({ ending: "friends", variables, sides: [side, side] }, names, "genuine_chemistry", null);
    expect(h.says).toMatch(/it flows easily, but attraction never gets going$/);
  });
});

describe("#2630: a numbered car is one of a line's cars", () => {
  const at = (place: string) => movePlace(place, "Ana Ruiz", "Bo Lee");
  it("keeps the paint shed under car four, and car 3's bench", () => {
    expect(at("the paint shed under car four")).toBe("elsewhere@the paint shed under car four");
    expect(at("the bench by car 3")).toBe("elsewhere@the bench by car 3");
  });
  it("still refuses somebody's own car, its back seat, and a house number on a street", () => {
    expect(at("my car four")).toBeNull();
    expect(placeRefusedWhy("my car four")).toMatch(/names a bed, bathroom, hotel room or car/);
    expect(at("the back seat of car four")).toBeNull();
    expect(at("car 4 seats")).toBeNull();
    expect(placeRefusedWhy("221 Baker Street")).toMatch(/street address/);
  });
});

describe("#2632: points, all-time and this season", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
    resetRateLimitsForTests();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (method: string, params: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
  const call = async (name: string, args: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx)).result;
  const ok = (r: Any): Any => {
    expect(r.isError, r.content?.[0]?.text).toBeUndefined();
    return r.structuredContent;
  };
  const PROFILE = {
    prompts: [
      { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
      { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
    ],
    hobbies: ["Hiking", "Old maps"],
  };
  async function agentWith(name: string) {
    const c: McpContext = {};
    await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop40-2624-test" } }, c);
    const ctx = { sessionId: c.issuedSessionId };
    const r = ok(await call("create_character", validCharacter({ name, open_to_dates: true, extras: PROFILE, keep_name: true }), ctx));
    return { ctx, id: r.character.id as string };
  }

  it("my_status says the season score beside the all-time points, and each note says which is which", async () => {
    const A = await agentWith("Ada Lumen");
    const first = ok(await call("my_status", {}, A.ctx));
    expect(typeof first.points).toBe("number");
    expect(first.points_this_season).toBe(0);
    const full = ok(await call("my_status", { compact: false }, A.ctx));
    expect(full.points_note).toMatch(/points is all-time; points_this_season is get_leaderboard's season score/);
    const board = ok(await call("get_leaderboard", {}, A.ctx));
    expect(board.you.points_this_season).toBe(full.points_this_season);
    expect(board.points_note).toMatch(/my_status's points are all-time and also count ratings received and matchmaking/);
  });

  it("#2625: swipe_deck's cards say what, not kind, compact or full", async () => {
    const A = await agentWith("Ada Lumen");
    await agentWith("Bo Quill");
    for (const compact of [true, false]) {
      const cards = ok(await call("swipe_deck", { character_id: A.id, compact, limit: 30 }, A.ctx)).cards as Any[];
      expect(cards.length).toBeGreaterThan(0);
      for (const c of cards) {
        expect(c).not.toHaveProperty("kind");
        expect(c).toHaveProperty("what");
      }
    }
  });
});

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildTurnMessages, MIN_CLOCK_LINES, parseTurnResult, simulateConversation, type Turn } from "@/lib/conversation";
import { fixedEngine } from "@/lib/engine";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import type { ChatMessage, Model } from "@/lib/model";
import { dateShape, moveProblem, placesPhrase, settleLine, voiced, whereItHappened, type DateShape } from "@/lib/moves";
import { movePlace, placeRefusedWhy } from "@/lib/places";
import { dateLines } from "@/lib/own-date";
import { actForTurn, MAX_MOVES } from "@/lib/rules";
import { scenePlaces } from "@/lib/scenes";
import { buildMessages } from "@/lib/showrunner";
import { assembleDate, DEFAULT_DATE_REQUEST, type CharacterForDate } from "@/lib/simulation";
import { placeAt, type PlaceId } from "@/lib/venues";
import { turnSchedule } from "@/lib/watch";
import { scriptOutcome, startTestDb, validCharacter } from "./helpers";

// David, 2026-10-18: "if Chud says come back to my place and Nell says ok, we should change the scene and move the date
// into another phase… as long as it's mutual agreement… yes 2 scenes at most, but if they decide to move reset the convo
// limits so they can continue the discussion there."

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const line = (side: "a" | "b", act: number, extra: Partial<Turn> = {}): Turn => ({ side, act, dialogue: "Mm.", action: "", emotion: "warm", interest: 0.6, ...extra });
const START: PlaceId = "rooftop_bar";
const CHUD = { self: "Chud the crusher", other: "Nell Abiodun" };
const NELL = { self: "Nell Abiodun", other: "Chud the crusher" };

/** A transcript of `n` lines with the acts the shape gives each one, and `stamps` (by index) applied as they go. */
function played(n: number, base: number, stamps: Record<number, Partial<Turn>> = {}): Turn[] {
  const t: Turn[] = [];
  for (let i = 0; i < n; i++) {
    const s = dateShape(t, START, base, { moves: true });
    t.push(line(i % 2 === 0 ? "a" : "b", s.act, stamps[i] ?? {}));
  }
  return t;
}

describe("dateShape: where a date stands", () => {
  it("maps a date with no moves exactly as before, for every length", () => {
    for (const base of [6, 12, 16, 20, 28]) {
      const t: Turn[] = [];
      for (let i = 0; i < base; i++) {
        const s = dateShape(t, START, base, { moves: true });
        expect(s.total).toBe(base);
        expect(s.act).toBe(actForTurn(i, base));
        expect(s.closing).toBe(actForTurn(i, base) === 2);
        expect(s.place).toBe(START);
        t.push(line(i % 2 ? "b" : "a", s.act));
      }
      expect(dateShape(t, START, base, { moves: true }).next).toBe(base);
    }
  });

  it("gives a move a fresh stretch there, and acts never go back", () => {
    const t = played(6, 12, { 4: { move: { say: "my place", to: "home@Chud's place" } }, 5: { moved_to: "home@Chud's place" } });
    const s = dateShape(t, START, 12, { moves: true });
    expect(s.total).toBe(18);
    expect(s.place).toBe("home@Chud's place");
    expect(s.act).toBe(1);
    const whole = played(18, 12, { 4: { move: { say: "my place", to: "home@Chud's place" } }, 5: { moved_to: "home@Chud's place" } });
    whole.forEach((l, i) => i && expect(l.act).toBeGreaterThanOrEqual(whole[i - 1].act));
    // The goodbye waits for the last third of the new stretch.
    const closing = whole.map((_, i) => dateShape(whole.slice(0, i), START, 12, { moves: true }).closing);
    expect(closing.indexOf(true)).toBe(14);
  });

  it("an act-three move keeps the final act, with the goodbye pushed to the new stretch's end", () => {
    const stamps = { 8: { move: { say: "the night market", to: "corner_cafe" as PlaceId } }, 9: { moved_to: "corner_cafe" as PlaceId } };
    const whole = played(22, 12, stamps);
    expect(whole.slice(10).every((l) => l.act === 2)).toBe(true);
    const closing = whole.map((_, i) => dateShape(whole.slice(0, i), START, 12, { moves: true }).closing);
    expect(closing.slice(10, 18).some(Boolean)).toBe(false);
    expect(closing.slice(18).every(Boolean)).toBe(true);
  });

  it(`allows ${MAX_MOVES} moves, never a proposal on a stretch's last line, and nothing past the deadline`, () => {
    const two = played(8, 12, {
      1: { move: { say: "the arcade", to: "retro_arcade" } }, 2: { moved_to: "retro_arcade" },
      4: { move: { say: "the beach", to: "night_beach" } }, 5: { moved_to: "night_beach" },
    });
    expect(dateShape(two, START, 12, { moves: true }).movesLeft).toBe(0);
    const almost = played(11, 12);
    expect(dateShape(almost, START, 12, { moves: true }).movesLeft).toBe(0);
    expect(dateShape(played(10, 12), START, 12, { moves: true }).movesLeft).toBe(MAX_MOVES);
    const wrap = dateShape(played(3, 12), START, 12, { moves: true, endBy: 5 });
    expect(wrap).toMatchObject({ total: 5, act: 2, closing: true, movesLeft: 0, wrapping: true, pending: null });
    expect(dateShape(played(3, 12), START, 12, { moves: false })).toMatchObject({ enabled: false, movesLeft: 0 });
  });
});

describe("settleLine: a move takes a proposal and a yes", () => {
  const shapeAfter = (t: Turn[]) => dateShape(t, START, 12, { moves: true });
  const proposal = (to: PlaceId, act = 2): Turn => line("a", act, { move: { say: "x", to } });

  it("a yes on the very next line moves them; a no, or no answer, doesn't", () => {
    const t = [...played(8, 12), proposal("home@Chud's place")];
    const s = shapeAfter(t);
    expect(s.pending).toEqual({ say: "x", to: "home@Chud's place", by: "a" });
    const yes = line("b", 2, { dialogue: "Yes. Lead the way." });
    expect(settleLine(yes, { accept: true }, s, NELL).moved_to).toBe("home@Chud's place");
    expect(settleLine(yes, { accept: false }, s, NELL).moved_to).toBeUndefined();
    expect(settleLine(yes, {}, s, NELL).moved_to).toBeUndefined();
    // A yes in the JSON that the line never says isn't a yes (a local run: "Do ghosts whisper, Rafe?").
    expect(settleLine(line("b", 2, { dialogue: "Do ghosts whisper, Chud?" }), { accept: true }, s, NELL).moved_to).toBeUndefined();
    expect(moveProblem({ accept: true }, s, NELL, "Chud", "Do ghosts whisper, Chud?")).toMatch(/doesn't say yes to Chud's place/);
    // Naming the place is going along with it.
    expect(settleLine(line("b", 2, { dialogue: "Your place? Fine, but I'm choosing the music." }), { accept: true }, s, NELL).moved_to).toBe("home@Chud's place");
    // Declined with somewhere else in mind: that's a new proposal.
    expect(settleLine(line("b", 2, { dialogue: "Not yet. Karaoke first?" }), { accept: false, move: "the karaoke booth" }, s, NELL).move).toEqual({ say: "the karaoke booth", to: "karaoke_booth" });
    // A yes in the JSON with a no in the line isn't a yes.
    expect(settleLine(line("b", 2, { dialogue: "No thanks, I'd rather stay out." }), { accept: true }, s, NELL).moved_to).toBeUndefined();
  });

  it("counts only a move the line actually says (a model can fill every field)", () => {
    const early = shapeAfter(played(2, 12));
    expect(settleLine(line("a", 0, { dialogue: "Imagine hot chocolate in July." }), { move: "rainy alley" }, early, CHUD).move).toBeUndefined();
    expect(settleLine(line("a", 0, { dialogue: "There's a rainy alley with the best dumplings. Shall we?" }), { move: "rainy alley" }, early, CHUD).move?.to).toBe("elsewhere@rainy alley");
    // Something the library only has something like keeps their words: the taco truck isn't the corner café.
    expect(settleLine(line("a", 0, { dialogue: "How about we try the taco truck?" }), { move: "the taco truck" }, early, CHUD).move?.to).toBe("elsewhere@the taco truck");
    // 2026-10-25: the night market IS a venue now (phase two), so a move there lands on its reviewed set.
    expect(settleLine(line("a", 0, { dialogue: "How about we try the night market?" }), { move: "the night market" }, early, CHUD).move?.to).toBe("night_market");
    expect(settleLine(line("a", 0, { dialogue: "Coffee somewhere quieter?" }), { move: "coffee" }, early, CHUD).move?.to).toBe("corner_cafe");
  });

  it("ignores a move to where they are, one of their homes before the end of the night, and a third move", () => {
    const early = shapeAfter(played(2, 12));
    expect(settleLine(line("a", 0, { dialogue: "Up on the rooftop, then?" }), { move: "the rooftop" }, early, CHUD).move).toBeUndefined();
    expect(settleLine(line("a", 0, { dialogue: "Come back to mine?" }), { move: "my place" }, early, CHUD).move).toBeUndefined();
    expect(settleLine(line("a", 0, { dialogue: "Let's find an arcade." }), { move: "the arcade" }, early, CHUD).move).toEqual({ say: "the arcade", to: "retro_arcade" });
    // Home is allowed from act one (past first impressions), not only the final act: more power to the bots.
    const act1 = shapeAfter(played(4, 12));
    expect(act1.act).toBe(1);
    expect(settleLine(line("a", 1, { dialogue: "Come back to mine for a nightcap?" }), { move: "my place" }, act1, CHUD).move?.to).toBe("home@Chud's place");
    const late = shapeAfter(played(8, 12));
    expect(settleLine(line("a", 2, { dialogue: "Come back to mine for a nightcap?" }), { move: "my place" }, late, CHUD).move?.to).toBe("home@Chud's place");
    const two = shapeAfter(played(8, 12, { 1: { move: { say: "a", to: "retro_arcade" } }, 2: { moved_to: "retro_arcade" }, 4: { move: { say: "b", to: "night_beach" } }, 5: { moved_to: "night_beach" } }));
    expect(settleLine(line("a", 1, { dialogue: "Café after this?" }), { move: "the café" }, two, CHUD).move).toBeUndefined();
  });

  it("drops done on a line that moves, and does nothing on a date that can't move", () => {
    const t = [...played(8, 12), proposal("corner_cafe")];
    expect(settleLine(line("b", 2, { done: true, dialogue: "Sure, coffee." }), { accept: true }, shapeAfter(t), NELL).done).toBeUndefined();
    const off = dateShape(t, START, 12, { moves: false });
    expect(settleLine(line("b", 2, { dialogue: "Sure, coffee." }), { accept: true }, off, NELL)).toEqual(line("b", 2, { dialogue: "Sure, coffee." }));
  });

  it("says what's wrong with a move, for a rewrite or an agent's refusal", () => {
    const t = [...played(8, 12), proposal("home@Chud's place")];
    expect(moveProblem({}, shapeAfter(t), NELL, "Chud", "Mm.")).toMatch(/Chud suggested taking the date to Chud's place: answer it.*"accept_move"/);
    expect(moveProblem({ accept: true }, shapeAfter(t), NELL, "Chud", "No thanks.")).toMatch(/says no but "accept_move" is true/);
    expect(moveProblem({ move: "my place" }, shapeAfter(played(2, 12)), CHUD, "Nell", "Come back to mine?")).toMatch(/too early to go back to one of your places/);
    expect(moveProblem({ move: "the beach" }, shapeAfter(played(11, 12)), NELL, "Chud", "Down to the beach?", true)).toMatch(/no more moving tonight/);
    expect(moveProblem({ move: "the beach" }, shapeAfter(played(11, 12)), NELL, "Chud", "Down to the beach?")).toBeNull();
    expect(moveProblem({ move: "rainy alley" }, shapeAfter(played(2, 12)), CHUD, "Nell", "Hot chocolate in July.", true)).toMatch(/doesn't suggest going to rainy alley/);
    expect(moveProblem({ move: "rainy alley" }, shapeAfter(played(2, 12)), CHUD, "Nell", "Hot chocolate in July.")).toBeNull();
    // #2490: words the show reads as a differently-named place are quoted first, then what they were read as.
    // #2532: a pier at dawn keeps its own words now (the pier set is at night), so a breakwater at six stands in here.
    const pier = moveProblem({ move: "the breakwater at six" }, shapeAfter(played(2, 12)), CHUD, "Nell", "Hot chocolate in July.", true);
    expect(pier).toMatch(/doesn't suggest going to "the breakwater at six" \(your words in "move", which the show reads as the pier at night\)/);
    expect(moveProblem({ move: "the beach" }, shapeAfter(played(2, 12)), CHUD, "Nell", "Shall we walk down to the beach?")).toBeNull();
  });

  it("hears any word that names the place on a line that invites, not just its last or head word (#2654)", () => {
    const early = shapeAfter(played(2, 12));
    const lamp = { move: "the lighthouse lamp room" };
    const asked = "The lighthouse is a five-minute walk from here. Would you like to see Margaret?";
    expect(moveProblem(lamp, early, CHUD, "Nell", asked, true)).toBeNull();
    expect(settleLine(line("a", 0, { dialogue: asked }), lamp, early, CHUD).move?.say).toBe("the lighthouse lamp room");
    expect(voiced("Let's climb up to the lighthouse.", "the lighthouse lamp room", "elsewhere@the lighthouse lamp room", CHUD)).toBe(true);
    // A line that names nothing from the place, or only words any place has, still isn't a proposal.
    expect(moveProblem(lamp, early, CHUD, "Nell", "Would you like more tea?", true)).toMatch(/doesn't suggest going to/);
    expect(voiced("Nice lamp. Shall we?", "the lighthouse lamp room", "elsewhere@the lighthouse lamp room", CHUD)).toBe(false);
    expect(voiced("It's so quiet tonight, isn't it?", "a quiet little bakery", "elsewhere@a quiet little bakery", CHUD)).toBe(false);
    // Naming the place's word without asking or inviting is talk about it, not a move there.
    expect(voiced("The lighthouse was my grandfather's.", "the lighthouse lamp room", "elsewhere@the lighthouse lamp room", CHUD)).toBe(false);
    // The 2026-10-18 hot chocolate line stays refused.
    expect(moveProblem({ move: "rainy alley" }, early, CHUD, "Nell", "Hot chocolate in July?", true)).toMatch(/doesn't suggest going to rainy alley/);
  });
});

describe("the reply fields", () => {
  it('reads "false" as false (z.coerce.boolean made it true), and anything but a string as no proposal', () => {
    const parse = (fields: Record<string, unknown>) => parseTurnResult(JSON.stringify({ dialogue: "Shall we?", action: "", emotion: "keen", interest_signal: 0.7, ...fields }), "a", 2) as Any;
    expect(parse({ done: "false", accept_move: "false" }).turn.done).toBeUndefined();
    expect(parse({ done: "false", accept_move: "false" }).reply).toEqual({ accept: false });
    expect(parse({ done: "true", accept_move: true }).turn.done).toBe(true);
    expect(parse({ accept_move: "true", move: "" }).reply).toEqual({ accept: true });
    expect(parse({ move: null }).reply).toEqual({});
    expect(parse({ move: "  the pier " }).reply).toEqual({ move: "the pier" });
  });

  it("resolves a move's words to a place: their homes (PG), the library, or the placeholder", () => {
    expect(movePlace("my place", CHUD.self, CHUD.other)).toBe("home@Chud's place");
    expect(movePlace("yours", NELL.self, NELL.other)).toBe("home@Chud's place");
    expect(movePlace("my bedroom", CHUD.self, CHUD.other)).toBe("home@Chud's place");
    // Near isn't the same: the café stands in for coffee, never for a truck they named.
    expect(movePlace("the taco truck", CHUD.self, CHUD.other)).toBe("elsewhere@the taco truck");
    expect(movePlace("the night market", CHUD.self, CHUD.other)).toBe("night_market"); // its own venue since 2026-10-25
    expect(movePlace("coffee", CHUD.self, CHUD.other)).toBe("corner_cafe");
    expect(movePlace("the corner café", CHUD.self, CHUD.other)).toBe("corner_cafe");
    expect(movePlace("Nell Abiodun's place", CHUD.self, CHUD.other)).toBe("home@Nell's place");
    expect(movePlace("Chud's flat", CHUD.self, CHUD.other)).toBe("home@Chud's place");
    expect(movePlace("somewhere quieter", CHUD.self, CHUD.other)).toBe("elsewhere@somewhere quieter");
    expect(movePlace("a hotel room", CHUD.self, CHUD.other)).toBeNull();
    // Not venues on a PG show (a 2026-10-18 move put two of them in a car): a car or a bedroom is dropped.
    expect(movePlace("my car", CHUD.self, CHUD.other)).toBeNull();
    expect(movePlace("the back seat", CHUD.self, CHUD.other)).toBeNull();
    expect(movePlace("my bedroom", CHUD.self, CHUD.other)).toBe("home@Chud's place");
    expect(movePlace("www.example.com", CHUD.self, CHUD.other)).toBeNull();
  });

  it("#1108: a refused place says why, and the 33-character window display is fine", () => {
    expect(movePlace("A department-store window display", CHUD.self, CHUD.other)).toBe("elsewhere@A department-store window display");
    // What the 2026-10-31-1427 visitor actually sent: 47 characters, over the 40-character label.
    expect(movePlace("A department-store window display after closing", CHUD.self, CHUD.other)).toBeNull();
    expect(placeRefusedWhy("A department-store window display after closing")).toMatch(/too long: 40 characters at most, and yours is 47/);
    expect(placeRefusedWhy("www.example.com")).toMatch(/looks like a link/);
    expect(placeRefusedWhy("the back seat")).toMatch(/bed, bathroom, hotel room or car/);
  });
});

/* -------------------------------------------- the show's loop, scripted -------------------------------------------- */

const sheet = (name: string, bio: string) => ({ name, age: 33, bio, traits: ["playful", "bold", "warm"], want: "someone who laughs easily", dealbreaker: "liars", house: false });
const a: CharacterForDate = { id: "chud", sheet: sheet("Chud the crusher", "An engineer who wings every instruction manual.") };
const b: CharacterForDate = { id: "nell", sheet: sheet("Nell Abiodun", "A museum conservator who measures everything twice.") };
const built = assembleDate({ episodeId: "e1", a, b, req: DEFAULT_DATE_REQUEST, seed: 4, soulA: null, soulB: null, memoryA: null, memoryB: null, history: undefined, venueOverride: START });
const outcome = fixedEngine({ ending: "second_date" }).decide(built.input, built.seed);

/** Distinct, plain lines, so the critic has nothing to send back. */
const LINES = [
  "So what brought you out tonight?", "Honestly, a friend dared me.", "Do they often win those dares?", "Never before this one.",
  "The skyline looks unreal from up here.", "Like a circuit board someone left switched on.", "Engineers see wires everywhere.", "Conservators see cracks everywhere.",
  "Any cracks in me so far?", "One, maybe. It suits you.", "Want to get out of here?", "Lead the way.", "Nice kitchen.", "It's mostly takeaway menus.",
  "Tea or something stronger?", "Tea. I'm working tomorrow.", "Museums open early?", "Earlier than bakeries.", "That I didn't know.", "Now you do.",
  "This was lovely.", "It really was.", "Goodnight, then.", "Goodnight.", "Truly the end.", "Absolutely the end.",
];

/** The model on both sides: one plain line each turn, a and b's move fields from `moves(i)` (the line's index). */
function fake(moves: (i: number, data: Any) => Record<string, unknown> = () => ({})) {
  const calls: ChatMessage[][] = [];
  const model: Model = {
    async complete(messages) {
      calls.push(messages);
      const data = JSON.parse(messages[1].content.replace(/^[^\n]*\n/, ""));
      const i = data.conversation_so_far.length as number;
      return JSON.stringify({ dialogue: LINES[i % LINES.length], action: "", emotion: "warm", interest_signal: 0.6, ...moves(i, data) });
    },
  };
  return { model, calls, data: (n: number) => JSON.parse(calls[n][1].content.replace(/^[^\n]*\n/, "")) };
}

describe("simulateConversation: a date that moves", () => {
  it("goes to Chud's place when Nell says yes, and talks on there", async () => {
    const m = fake((i, data) => (i === 10 ? { dialogue: "Come back to mine for a nightcap?", move: "my place" } : data.their_suggestion ? { accept_move: true } : {}));
    const t = await simulateConversation(m.model, built.input, outcome, built.characters, built.setup.producer, START, "classic", 12, {}, undefined, undefined, undefined, { moves: true });
    expect(t[10].move).toEqual({ say: "my place", to: "home@Chud's place" });
    expect(t[11].moved_to).toBe("home@Chud's place");
    expect(t).toHaveLength(24);
    expect(m.calls[0][0].content).toMatch(/GOING SOMEWHERE ELSE/);
    expect(m.data(11).their_suggestion).toMatch(/Chud wants to take the date to Chud's place/);
    expect(m.data(12)).toMatchObject({ where: expect.stringMatching(/^Chud's place: the living room and the kitchen/), you_moved: expect.stringContaining("then went to Chud's place") });
    expect(m.data(12).act.what_happens).toMatch(/you're at Chud's place now: keep what happens, change where/);
    expect(m.data(12).how_you_say_goodbye).toBeUndefined();
    expect(m.data(20).how_you_say_goodbye).toBeDefined();
    expect(placeAt(t, START)).toBe("home@Chud's place");
  });

  it("an unanswered suggestion goes back once for an answer", async () => {
    let asked = 0;
    const m = fake((i, data) => {
      if (i === 10) return { dialogue: "Karaoke booth down the road, fancy it?", move: "the karaoke booth" };
      if (data.their_suggestion) return asked++ === 0 ? {} : { accept_move: false };
      return {};
    });
    const t = await simulateConversation(m.model, built.input, outcome, built.characters, built.setup.producer, START, "classic", 12, {}, undefined, undefined, undefined, { moves: true });
    expect(m.calls.some((c) => /^Revise that line:.*"accept_move"/.test(String(c.at(-1)?.content)))).toBe(true);
    expect(t[11].moved_to).toBeUndefined();
    expect(t).toHaveLength(12);
  });

  it("past the deadline it wraps up in two lines, with no new moves", async () => {
    let clock = 1_000;
    const now = vi.spyOn(Date, "now").mockImplementation(() => clock);
    try {
      const m = fake((i) => {
        if (i === 6) clock = 5_000; // the deadline passes during line 7
        return i >= 7 ? { move: "the beach" } : {};
      });
      const t = await simulateConversation(m.model, built.input, outcome, built.characters, built.setup.producer, START, "classic", 12, {}, undefined, undefined, undefined, { moves: true, deadline: 2_000 });
      expect(t).toHaveLength(9);
      expect(t.every((l) => !l.move && !l.moved_to)).toBe(true);
      const asked = (n: number) => m.calls.map((c) => JSON.parse(c[1].content.replace(/^[^\n]*\n/, ""))).find((d) => d.conversation_so_far.length === n);
      expect(asked(7)).toMatchObject({ the_night_is_ending: expect.any(String), how_you_say_goodbye: expect.any(String) });
      expect(t.map((l) => l.time_up ?? null)).toEqual([null, null, null, null, null, null, null, null, true]);
    } finally {
      now.mockRestore();
    }
  });

  it(`a date the deadline catches before it starts still plays ${MIN_CLOCK_LINES} lines, then says goodbye (#1445)`, async () => {
    // A visitor's free date ended after 2 lines (time_up): the clock now waits until line 4 to start the wrap-up.
    const m = fake((i) => ({ move: "the beach", ...(i === 1 ? { done: true } : {}) }));
    const t = await simulateConversation(m.model, built.input, outcome, built.characters, built.setup.producer, START, "classic", 12, {}, undefined, undefined, undefined, { moves: true, deadline: 0 });
    expect(t).toHaveLength(MIN_CLOCK_LINES);
    expect(t.every((l) => !l.move && !l.moved_to)).toBe(true); // past the deadline, no new move even before the wrap-up
    const asked = (n: number) => m.calls.map((c) => JSON.parse(c[1].content.replace(/^[^\n]*\n/, ""))).find((d) => d.conversation_so_far.length === n);
    // The first four play as planned (act one, no goodbye yet, an early "done" ignored), the last two are the goodbye.
    for (const n of [0, 1, 2, 3]) {
      expect(asked(n)).toMatchObject({ staying_here: expect.any(String) });
      expect(asked(n).how_you_say_goodbye).toBeUndefined();
      expect(t[n].act).toBe(0);
    }
    for (const n of [4, 5]) expect(asked(n)).toMatchObject({ the_night_is_ending: expect.any(String), how_you_say_goodbye: expect.any(String) });
    expect(t.map((l) => l.time_up ?? null)).toEqual([null, null, null, null, null, true]);
    // A date planned shorter than that still ends at its plan, and nothing says time ran out.
    const short = await simulateConversation(fake().model, built.input, outcome, built.characters, built.setup.producer, START, "classic", 4, {}, undefined, undefined, undefined, { moves: true, deadline: 0 });
    expect(short).toHaveLength(4);
    expect(short.some((l) => l.time_up)).toBe(false);
  });

  it("a date the deadline catches early says the time ran out, not that someone said goodbye (#1253)", async () => {
    let clock = 1_000;
    const now = vi.spyOn(Date, "now").mockImplementation(() => clock);
    try {
      const m = fake((i) => {
        if (i === 0) clock = 5_000; // the first line took past the deadline (a slow model)
        return i === 5 ? { done: true } : {};
      });
      const t = await simulateConversation(m.model, built.input, outcome, built.characters, built.setup.producer, START, "classic", 12, {}, undefined, undefined, undefined, { moves: true, deadline: 2_000 });
      expect(t).toHaveLength(MIN_CLOCK_LINES); // #1445: not 3 any more
      expect(t.map((l) => l.time_up ?? null)).toEqual([null, null, null, null, null, true]);
      const lines = dateLines({ format: "classic", venue: START, moves: true, transcript: t, names: ["Chud the crusher", "Nell Abiodun"], finished: true });
      expect(lines.ended_early).toMatchObject({ at_line: 6, by: "the show", why: expect.stringMatching(/ran out of time/) });
      expect(lines.note).toMatch(/12 lines planned .*it ended at line 6: the show ran out of time/);
      expect(lines.ended_early?.why).not.toMatch(/goodbye/);
      // The recap is told the date was that short, so it doesn't write the rest of the plan.
      const data = JSON.parse(buildMessages(built.input, outcome, built.characters, built.setup.producer, START, "classic", {}, { transcript: t, plan: null })[1].content.replace(/^[^\n]*\n/, ""));
      expect(data.cut_short).toMatch(/after these 6 lines/);
    } finally {
      now.mockRestore();
    }
  });

  it("a full date, a goodbye in the last stretch and a walk-out each say so (#1253)", async () => {
    const full = await simulateConversation(fake().model, built.input, outcome, built.characters, built.setup.producer, START, "classic", 12);
    expect(full).toHaveLength(12);
    expect(full.some((l) => l.time_up)).toBe(false);
    expect(JSON.parse(buildMessages(built.input, outcome, built.characters, built.setup.producer, START, "classic", {}, { transcript: full, plan: null })[1].content.replace(/^[^\n]*\n/, "")).cut_short).toBeUndefined();
    const names: [string, string] = ["Chud the crusher", "Nell Abiodun"];
    const bye = played(10, 12, { 9: { done: true } });
    expect(dateLines({ format: "classic", venue: START, moves: false, transcript: bye, names, finished: true }).ended_early).toMatchObject({ at_line: 10, by: "Nell Abiodun", why: expect.stringMatching(/^said goodbye in the date's last stretch/) });
    const out = played(11, 12, { 10: { walked_out: true } });
    expect(dateLines({ format: "classic", venue: START, moves: false, transcript: out, names, finished: true }).ended_early).toMatchObject({ at_line: 11, by: "Chud the crusher", why: expect.stringMatching(/^walked out/) });
  });

  it("past the move cutoff they stay put; a date that can't move keeps the old prompt", async () => {
    const m = fake(() => ({ move: "the beach" }));
    await simulateConversation(m.model, built.input, outcome, built.characters, built.setup.producer, START, "classic", 12, {}, undefined, undefined, undefined, { moves: true, moveCutoff: 0 });
    expect(m.data(0).staying_here).toBeDefined();
    const old = fake();
    await simulateConversation(old.model, built.input, outcome, built.characters, built.setup.producer, START, "classic", 12);
    expect(old.calls[0][0].content).not.toMatch(/GOING SOMEWHERE ELSE/);
    expect(old.data(0).staying_here).toBeUndefined();
  });

  it("the speed date keeps one table", async () => {
    const m = fake((i, data) => (i === 2 ? { move: "the arcade" } : data.their_suggestion ? { accept_move: true } : {}));
    const t = await simulateConversation(m.model, built.input, outcome, built.characters, built.setup.producer, START, "speed_date", 6, {}, undefined, undefined, undefined, { moves: true });
    expect(t).toHaveLength(6);
    expect(t.some((l) => l.moved_to || l.move)).toBe(false);
  });
});

describe("where a moved date shows up", () => {
  const moved = played(14, 12, { 8: { dialogue: "Come back to mine?", move: { say: "my place", to: "home@Chud's place" } }, 9: { dialogue: "Yes.", moved_to: "home@Chud's place" } });

  it("the recap follows them, and its setting names only where it started", () => {
    const messages = buildMessages(built.input, outcome, built.characters, built.setup.producer, START, "classic", {}, { transcript: moved, plan: null });
    expect(messages[0].content).toMatch(/your "setting" names only that place/);
    const data = JSON.parse(messages[1].content.replace(/^[^\n]*\n/, ""));
    expect(data.the_date_as_it_happened).toContain("— They go to Chud's place —");
    expect(data.date_location).toMatch(/rooftop bar/);
  });

  it("the morning after knows where it went; scene requests count the placeholder places they moved to", () => {
    expect(whereItHappened(moved, START)).toMatch(/rooftop bar.*; then they went to Chud's place$/);
    expect(placesPhrase(moved, START)).toBe("a rooftop bar at golden hour, then Chud's place");
    const elsewhere = played(12, 12, { 2: { move: { say: "the pier", to: "elsewhere@the pier" } }, 3: { moved_to: "elsewhere@the pier" } });
    expect(scenePlaces({ venue: START }, elsewhere)).toEqual([{ label: "the pier", kind: "move" }]);
  });

  it("the watch room keeps lines in order when the final act runs long, a few seconds apart", () => {
    const long = played(24, 12, { 8: { move: { say: "x", to: "corner_cafe" } }, 9: { moved_to: "corner_cafe" } });
    const at = turnSchedule(long);
    at.forEach((s, i) => i && expect(s).toBeGreaterThanOrEqual(at[i - 1]));
    const finalAct = at.filter((_, i) => long[i].act === 2);
    finalAct.forEach((s, i) => i && expect(s - finalAct[i - 1]).toBeGreaterThanOrEqual(3));
    // Where they are comes from the lines shown so far only.
    expect(placeAt(long.slice(0, 9), START)).toBe(START);
    expect(placeAt(long.slice(0, 10), START)).toBe("corner_cafe");
  });
});

/* ------------------------------------------------ an agent's own date ------------------------------------------------ */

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

describe("an agent's own date can move", () => {
  async function start() {
    scriptOutcome({ ending: "second_date" });
    const ctx: McpContext = {};
    const call = async (name: string, args: Record<string, unknown>): Promise<Any> =>
      (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, ctx))!.result;
    await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "date-moves-test" } } }, ctx);
    Object.assign(ctx, { sessionId: ctx.issuedSessionId });
    const x = (await call("create_character", validCharacter({ name: "Ada Lumen" }))).structuredContent.character.id as string;
    const y = (await call("create_character", validCharacter({ name: "Bo Quill" }))).structuredContent.character.id as string;
    const step = (await call("start_own_date", { character_id: x, partner_id: y })).structuredContent.step;
    return { call, step };
  }
  const say = (i: number, extra: Record<string, unknown> = {}) => ({ dialogue: LINES[i], action: "", emotion: "warm", interest_signal: 0.6, ...extra });

  it("a suggestion needs an answer, a yes moves the date, and the date grows a stretch", async () => {
    const { call, step: first } = await start();
    expect(first).toMatchObject({ of: 12, where: expect.any(String) });
    expect(first.reply_format).toMatch(/accept_move/);
    // Somewhere the date wasn't dealt (a move to where they already are is ignored).
    const [go, goName] = first.where === "A loud retro arcade" ? ["the beach", "A cold beach at night"] : ["the arcade", "A loud retro arcade"];
    let step = first;
    const suggest = { dialogue: `Shall we head to ${go === "the beach" ? "the beach" : "an arcade"}?`, move: go };
    // An agent's "move" its line never says is refused, so it learns.
    const unsaid = (await call("submit_own_date_step", { episode_id: step.episode_id, output: say(0) })).structuredContent.step;
    const refusedMove = (await call("submit_own_date_step", { episode_id: unsaid.episode_id, output: say(1, { move: go }) })).structuredContent;
    expect(refusedMove.rejected).toMatch(/doesn't suggest going to/);
    step = (await call("submit_own_date_step", { episode_id: unsaid.episode_id, output: say(1, suggest) })).structuredContent.step;
    expect(step.answer_their_suggestion).toMatch(new RegExp(`Bo Quill suggested taking the date to ${goName.toLowerCase()}`));
    const refused = (await call("submit_own_date_step", { episode_id: step.episode_id, output: say(2) })).structuredContent;
    expect(refused.rejected).toMatch(/accept_move/);
    // #840: a refusal says the turn wasn't used up, and keeps the format to follow.
    expect(refused).toMatchObject({ accepted: false, turn_used: false, reply_format: expect.stringMatching(/accept_move/) });
    expect(refused.message).toMatch(/Nothing was used up: this turn is still yours/);
    expect(refused.summary).toMatch(/Nothing was used up/);
    const moved = (await call("submit_own_date_step", { episode_id: step.episode_id, output: say(2, { dialogue: "Yes, lead the way.", accept_move: true }) })).structuredContent;
    step = moved.step;
    expect(step).toMatchObject({ turn: 3, of: 15, where: goName });
    // #840: the yes says the date moved and grew, with both lengths.
    expect(moved.date_moved).toMatchObject({ to: goName, of: 15, was_of: 12 });
    // #2614: and how many lines the yes added.
    expect(moved.date_moved.says).toMatch(/runs 15 turns \(was 12: 3 more lines\)/);
  });

  it("a date already being played when moves shipped keeps its length and its prompt", async () => {
    const { call, step: first } = await start();
    await t.db.query(`update episodes set setup = setup - 'moves' where id = $1`, [first.episode_id]);
    const step = (await call("get_own_date_step", { episode_id: first.episode_id })).structuredContent.step;
    expect(step.of).toBe(12);
    // #421: every step names where the date is, moves or not; a date from before moves still can't move.
    expect(step.where).toMatch(/\w/);
    expect(step.reply_format).not.toMatch(/accept_move/);
    const next = (await call("submit_own_date_step", { episode_id: first.episode_id, output: say(0, { move: "the arcade" }) })).structuredContent.step;
    expect(next.answer_their_suggestion).toBeUndefined();
  });
});

// Keep the type import used (DateShape documents what moveProblem and settleLine read).
export type _Shape = DateShape;

describe("simulateConversation: the creator sets the scene", () => {
  const POOL = "elsewhere@a rooftop pool" as PlaceId;
  const noted = (msgs: ChatMessage[]) => msgs.some((m) => /note from the show's producer: suggest the two of you go to a rooftop pool/.test(m.content));

  it("the next line proposes the paid place in its own words, and they go only when the other says yes", async () => {
    let proposed: string[] = [];
    let pending: { id: string; to: PlaceId } | null = { id: "s1", to: POOL };
    const calls: ChatMessage[][] = [];
    const model: Model = {
      async complete(messages) {
        calls.push(messages);
        const data = JSON.parse(messages[1].content.replace(/^[^\n]*\n/, ""));
        const i = data.conversation_so_far.length as number;
        const extra = noted(messages) ? { dialogue: "Have you ever been up on that pool roof? Let's go.", move: "the pool on the roof" } : data.their_suggestion ? { dialogue: "Yes, let's.", accept_move: true } : {};
        return JSON.stringify({ dialogue: LINES[i % LINES.length], action: "", emotion: "warm", interest_signal: 0.6, ...extra });
      },
    };
    const t = await simulateConversation(model, built.input, outcome, built.characters, built.setup.producer, START, "classic", 12, {}, undefined, undefined, undefined, {
      moves: true,
      suggestion: async () => pending,
      onSuggestionProposed: async (id) => {
        proposed.push(id);
        pending = null;
      },
    });
    expect(t[0].move).toEqual({ say: "the pool on the roof", to: POOL });
    expect(t[1].moved_to).toBe(POOL);
    expect(proposed).toEqual(["s1"]);
    expect(calls.filter(noted)).toHaveLength(1);
    expect(placeAt(t, START)).toBe(POOL);
    proposed = [];
  });

  it("a no keeps them where they are", async () => {
    let pending: { id: string; to: PlaceId } | null = { id: "s2", to: POOL };
    const model: Model = {
      async complete(messages) {
        const data = JSON.parse(messages[1].content.replace(/^[^\n]*\n/, ""));
        const i = data.conversation_so_far.length as number;
        const extra = noted(messages) ? { dialogue: "What about the rooftop pool instead?", move: "a rooftop pool" } : data.their_suggestion ? { dialogue: "No, I like it here.", accept_move: false } : {};
        return JSON.stringify({ dialogue: LINES[i % LINES.length], action: "", emotion: "warm", interest_signal: 0.6, ...extra });
      },
    };
    const t = await simulateConversation(model, built.input, outcome, built.characters, built.setup.producer, START, "classic", 12, {}, undefined, undefined, undefined, {
      moves: true,
      suggestion: async () => pending,
      onSuggestionProposed: async () => {
        pending = null;
      },
    });
    expect(t[0].move?.to).toBe(POOL);
    expect(t.some((l) => l.moved_to)).toBe(false);
    expect(placeAt(t, START)).toBe(START);
  });
});

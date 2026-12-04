import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { airEpisode } from "@/lib/air";
import type { Turn } from "@/lib/conversation";
import { nextDateNumber } from "@/lib/date-number";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { dateShape, moveProblem, settleLine } from "@/lib/moves";
import { nextDatePlace, planFromChain, plannedFromPlans } from "@/lib/next-date-place";
import { movePlace, placeFor, placeRefusedWhy, planPlace, stockPlace } from "@/lib/places";
import type { ChainItem } from "@/lib/text-chain-shared";
import type { PlaceId } from "@/lib/venues";
import { episodeJson, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// Agent feedback from the 2026-12-03 runs: place keywords fired inside other names (#2532), a funicular's last car was
// refused as a car with a wrong reason (#2537), a second date was booked at date 1's venue while its preview promised a
// café (#2538), and a second date started before date 1 aired was numbered a first date (#2542).
const at = (place: string) => movePlace(place, "Ana Ruiz", "Bo Lee");

describe("#2532: a place keyword counts only when it's the place itself", () => {
  it("keeps the agent's own words when the keyword is part of another place's name", () => {
    for (const place of [
      "Cable Street ghost sign",
      "the mobile library van",
      "back of a mobile library van",
      "Breakwater at dawn",
      "a foggy breakwater at dawn",
      "a rooftop pigeon loft",
      "the rink café",
      "funicular summit-station café",
      "the museum café",
    ]) {
      expect(at(place), place).toBe(`elsewhere@${place}`);
    }
  });

  it("still deals the show's set when the words are that place", () => {
    const cases: [string, string][] = [
      ["coffee", "corner_cafe"],
      ["the corner café", "corner_cafe"],
      ["the cafe", "corner_cafe"],
      ["the jazz bar", "jazz_bar"],
      ["a rooftop bar", "rooftop_bar"],
      ["the rooftop", "rooftop_bar"],
      ["the haunted house", "haunted_house"],
      ["a ghost tour", "haunted_house"],
      ["the museum", "museum_night"],
      ["the museum's east wing", "museum_night"],
      ["the pier", "pier_at_night"],
      ["the end of the pier", "pier_at_night"],
      ["the breakwater at six", "pier_at_night"],
      ["a harbour wall at low tide", "pier_at_night"],
      ["the night market", "night_market"],
      ["the bookshop", "late_bookshop"],
      ["a little bookshop", "late_bookshop"],
      ["the library", "late_bookshop"],
      ["the botanic garden", "botanic_park"],
      ["the park", "botanic_park"],
      ["the ice rink", "ice_rink"],
      ["goat yoga", "goat_yoga"],
      ["the pub quiz", "dive_bar"],
      ["movie theater", "old_cinema"],
      ["the beach", "night_beach"],
      ["late_bookshop", "late_bookshop"],
    ];
    for (const [place, venue] of cases) expect(at(place), place).toBe(venue);
    expect(at("the top floor of a car park")).toBe("elsewhere@the top floor of a car park");
    expect(at("my place")).toBe("home@Ana's place");
  });

  it("reads texts the same way: a ghost sign, a library van and a pigeon loft aren't the stock venues", () => {
    expect(placeFor("Let's go see the Cable Street ghost sign tomorrow?", "Ana", "Bo")).not.toBe("haunted_house");
    expect(placeFor("Meet me at the mobile library van", "Ana", "Bo")).not.toBe("late_bookshop");
    expect(planPlace([{ text: "Fancy the rooftop pigeon loft on Sunday?", from: "Ana", to: "Bo" }])).not.toBe("rooftop_bar");
    expect(placeFor("The haunted house on Friday?", "Ana", "Bo")).toBe("haunted_house");
    expect(placeFor("Let's go to the library", "Ana", "Bo")).toBe("late_bookshop");
    expect(stockPlace("a ghost sign")).toBeNull();
  });

  it("a public van is a place; somebody's own van is still refused", () => {
    expect(at("the ice-cream van")).toBe("elsewhere@the ice-cream van");
    expect(at("my ice-cream van")).toBeNull();
    expect(at("the van")).toBeNull();
  });
});

const NAMES = { self: "Ana Ruiz", other: "Bo Lee" };
const line = (i: number, extra: Partial<Turn> = {}): Turn => ({ side: i % 2 ? "b" : "a", dialogue: `Line ${i}.`, act: 0, ...extra }) as Turn;
const shapeAt = (place: PlaceId) => dateShape([line(0), line(1), line(2), line(3)], place, 12, { moves: true });

describe("#2532: a move in the agent's own words", () => {
  it("the mobile library van isn't 'already at' the bookshop, and goes there under its own name", () => {
    const shape = shapeAt("late_bookshop");
    const dialogue = "Shall we hop in the back of the mobile library van?";
    expect(moveProblem({ move: "the mobile library van" }, shape, NAMES, "Bo", dialogue, true)).toBeNull();
    expect(settleLine(line(4, { dialogue }), { move: "the mobile library van" }, shape, NAMES).move?.to).toBe("elsewhere@the mobile library van");
  });

  it("the breakwater from the pier set keeps its own words; the pier itself is where they are", () => {
    const shape = shapeAt("pier_at_night");
    const dialogue = "Walk me out to the breakwater?";
    expect(moveProblem({ move: "the breakwater" }, shape, NAMES, "Bo", dialogue, true)).toBeNull();
    expect(settleLine(line(4, { dialogue }), { move: "the breakwater" }, shape, NAMES).move?.to).toBe("elsewhere@the breakwater");
    expect(moveProblem({ move: "the pier" }, shape, NAMES, "Bo", "Back along the pier?", true)).toMatch(/already at the pier at night/);
  });

  it("at a place of their own, the same words are where they are", () => {
    const shape = shapeAt("elsewhere@Breakwater at dawn");
    expect(moveProblem({ move: "the breakwater" }, shape, NAMES, "Bo", "Further along the breakwater?", true)).toMatch(/already at breakwater at dawn/i);
  });

  it("an 'already there' that came from a mapping says what the words were read as", () => {
    const shape = shapeAt("corner_cafe");
    expect(moveProblem({ move: "coffee" }, shape, NAMES, "Bo", "Another coffee?", true)).toMatch(/already at a corner café.*\(the show reads "coffee" as that set\)/);
  });
});

describe("#2537: the funicular's last car", () => {
  it("is a place on rails, kept in the agent's words", () => {
    expect(at("the funicular, last car up")).toBe("elsewhere@the funicular, last car up");
    expect(at("the funicular, last car down")).toBe("elsewhere@the funicular, last car down");
    expect(at("my car, last one")).toBeNull();
    expect(at("my last car by the tram stop")).toBeNull();
  });

  it("a refused move names its real reason, not the length", () => {
    const shape = shapeAt("corner_cafe");
    const why = moveProblem({ move: "the back seat of my car" }, shape, NAMES, "Bo", "The back seat of my car?", true);
    expect(why).toMatch(/names a bed, bathroom, hotel room or car/);
    expect(why).not.toMatch(/40 characters/);
    expect(why).toBe(`"move" can't take "the back seat of my car": ${placeRefusedWhy("the back seat of my car")}`);
    const long = "the little place down by the river with the lanterns and the old boats";
    expect(moveProblem({ move: long }, shape, NAMES, "Bo", `Let's go to ${long}?`, true)).toMatch(/^say where in a few words, 40 characters at most \(yours is 70\)/);
    expect(moveProblem({ move: "the funicular, last car up" }, shape, NAMES, "Bo", "The funicular, last car up?", true)).toBeNull();
  });
});

describe("#2538: one rule for the second date's place", () => {
  const names = { lo: "Ana Ruiz", hi: "Bo Lee" };
  const balloonDate: Turn[] = [
    { side: "a", dialogue: "Shall we do the hot air balloon again some time?", act: 0 } as Turn,
    { side: "b", dialogue: "Yes! The hot air balloon, absolutely.", act: 0 } as Turn,
  ];
  const fakeDb = (transcript: Turn[], venue: string) => ({ query: async () => ({ rows: [{ transcript, character_a: "lo-id", venue }] }) }) as never;
  const chain = (texts: { who: "lo" | "hi"; text: string }[]): ChainItem[] =>
    [{ kind: "date", episode_id: "date-1" }, ...texts.map((t) => ({ kind: "text", ...t }))] as unknown as ChainItem[];

  it("talk on date 1 about where they are isn't a plan to go back there", async () => {
    expect(await planFromChain(fakeDb(balloonDate, "hot_air_balloon"), chain([]), "lo-id", names)).toBeNull();
    // Somewhere else, agreed on the date, still counts.
    const elsewhere = await planFromChain(fakeDb(balloonDate, "corner_cafe"), chain([]), "lo-id", names);
    expect(elsewhere).toMatchObject({ place: "hot_air_balloon", from: "last_date" });
  });

  it("agreed in the texts since, it's their plan, even back to the balloon", async () => {
    const plan = await planFromChain(
      fakeDb(balloonDate, "hot_air_balloon"),
      chain([
        { who: "hi", text: "How about the hot air balloon again on Saturday?" },
        { who: "lo", text: "Yes, I'm in." },
      ]),
      "lo-id",
      names,
    );
    expect(plan).toMatchObject({ place: "hot_air_balloon", from: "their_texts" });
  });

  it("the plans since the date win over a plan read off the date's own lines, and never repeat the last venue", () => {
    const fromDate = { texts: [], place: "hot_air_balloon" as PlaceId, from: "last_date" as const };
    const planned = plannedFromPlans(
      [
        { text: "That was lovely. Let's do it again!", by: "lo", episode_id: "date-1", from: "closing_lines" },
        { text: "Tea at the Marlowe Tea Rooms on Sunday?", by: "hi", episode_id: "date-1", from: "texts" },
      ],
      "date-1",
      names,
    );
    expect(planned).toBe("corner_cafe");
    expect(nextDatePlace({ agreed: fromDate, planned, lastVenue: "hot_air_balloon" })).toMatchObject({ place: "corner_cafe", from: "plans", agreed: null });
    const byText = { ...fromDate, from: "their_texts" as const };
    expect(nextDatePlace({ agreed: byText, planned, lastVenue: "hot_air_balloon" })).toMatchObject({ place: "hot_air_balloon", from: "agreed" });
    expect(nextDatePlace({ agreed: null, planned: "hot_air_balloon", lastVenue: "hot_air_balloon" })).toMatchObject({ place: null, repeat: "hot_air_balloon" });
  });
});

// The MCP flows: a mapped place said in a compact reply (#2532), the second date's preview and booking agreeing (#2538),
// and a second date numbered before date 1 airs (#2542).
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
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop40-places-test" } }, c);
  return { sessionId: c.issuedSessionId };
}
async function character(ctx: McpContext, name: string): Promise<string> {
  const r = await call("create_character", validCharacter({ name, open_to_dates: true, keep_name: true }), ctx);
  if (r.isError) throw new Error(r.content[0].text);
  return r.structuredContent.character.id as string;
}
async function agent(name: string) {
  const ctx = await connect();
  const r = await call("create_character", validCharacter({ name, open_to_dates: true, keep_name: true }), ctx);
  if (r.isError) throw new Error(r.content[0].text);
  return { ctx, id: r.structuredContent.character.id as string, agentId: r.structuredContent.agent_id as string };
}

describe("#2532: compact replies say what became of a named place", () => {
  it("start_own_date with compact: min names a mapped place and a kept one", async () => {
    const ctx = await connect();
    const a = await character(ctx, "Isadora Quell");
    const b = await character(ctx, "Ottoline Brack");
    const mapped = (await call("start_own_date", { character_id: a, partner_id: b, format: "speed_date", place: "the breakwater at six", compact: "min" }, ctx)).structuredContent;
    // #2580: kept in its words, on the pier's set.
    expect(mapped.place_used).toBe("kept");
    expect(mapped.place_note).toMatch(/"the breakwater at six" is kept in your words \(The breakwater at six\), staged on the show's "The pier at night" set/);
    await call("decline_own_date", { episode_id: mapped.episode_id }, ctx);

    const preview = (await call("start_own_date", { character_id: a, partner_id: b, format: "speed_date", place: "a rooftop pigeon loft", compact: "min", preview: true }, ctx)).structuredContent;
    expect(preview.place_preview).toMatchObject({ used: "kept", as: "A rooftop pigeon loft" });
  });
});

describe("#2532: a move dealt as a stock set says so, in a compact reply too", () => {
  it("move_suggested.mapped names what the words were read as; the agent's own words carry no mapping", async () => {
    const ctx = await connect();
    const a = await character(ctx, "Isadora Quell");
    const b = await character(ctx, "Ottoline Brack");
    const start = (await call("start_own_date", { character_id: a, partner_id: b, place: "the corner café" }, ctx)).structuredContent;
    const say = (dialogue: string, extra: Record<string, unknown> = {}) => ({ dialogue, action: "", emotion: "warm", interest_signal: 0.6, ...extra });
    await call("submit_own_date_step", { episode_id: start.episode_id, output: say("This café closes soon, you know.") }, ctx);
    const mapped = (await call("submit_own_date_step", { episode_id: start.episode_id, output: say("Walk me out to the breakwater?", { move: "the breakwater at six" }), compact: "min" }, ctx)).structuredContent;
    expect(mapped.move_suggested).toMatchObject({ to: "The pier at night" });
    expect(mapped.move_suggested.mapped).toMatch(/"the breakwater at six" read as The pier at night/);
    await call("submit_own_date_step", { episode_id: start.episode_id, output: say("No, let's stay.", { accept_move: false }) }, ctx);
    const kept = (await call("submit_own_date_step", { episode_id: start.episode_id, output: say("Then the rink café, by the ice?", { move: "the rink café" }), compact: "min" }, ctx)).structuredContent;
    expect(kept.move_suggested).toMatchObject({ to: "The rink café" });
    expect(kept.move_suggested.mapped).toBeUndefined();
  });
});

describe("#2538: the second date goes where its preview said", () => {
  it("date 1's lines about the balloon don't book date 2 there when the texts since plan a café", async () => {
    const A = await agent("Isadora Ferreira-Kwan");
    const B = await agent("Perpetua Lindqvist");
    scriptOutcome({ ending: "second_date" });
    scriptedModel([episodeJson(), episodeJson()]);
    const booked = await call("go_on_date", { character_id: A.id, partner_id: B.id }, A.ctx);
    if (booked.isError) throw new Error(booked.content[0].text);
    const first = booked.structuredContent.episode.id as string;
    // Date 1 was at the balloon, and its own lines agreed on it ("let's do this again").
    const transcript: Turn[] = [
      { side: "a", dialogue: "Shall we do the hot air balloon again some time?", act: 0 } as Turn,
      { side: "b", dialogue: "Yes! The hot air balloon, absolutely.", act: 0 } as Turn,
    ];
    await t.db.query(`update episodes set setup = jsonb_set(setup, '{venue}', '"hot_air_balloon"'), transcript = $2 where id = $1`, [first, JSON.stringify(transcript)]);
    await airEpisode(t.db, first, A.agentId);
    const sent = await call("send_text", { character_id: B.id, to: A.id, text: "Tea at the Marlowe Tea Rooms on Sunday? Best scones in town." }, B.ctx);
    if (sent.isError) throw new Error(sent.content[0].text);

    const preview = (await call("plan_second_date", { episode_id: first, preview: true }, A.ctx)).structuredContent;
    // #2615: whose words, where they were said, and that they read as one of the show's sets.
    expect(preview.second_date.plan_place_note).toBe(
      'Perpetua\'s plan in their texts after the date ("Tea at the Marlowe Tea Rooms on Sunday? Best scones in town.") reads as the show\'s set A corner café that closes in an hour, so that\'s where it\'s booked (unless you pass place to choose somewhere else).',
    );

    await call("plan_second_date", { episode_id: first, confirm: true }, A.ctx);
    scriptedModel([episodeJson(), episodeJson()]);
    const second = (await call("plan_second_date", { episode_id: first, confirm: true }, B.ctx)).structuredContent;
    expect(second.booked).toBe(true);
    const venue = (await t.db.query<{ venue: string }>(`select setup->>'venue' as venue from episodes where id = $1`, [second.episode_id])).rows[0].venue;
    expect(venue).toBe("corner_cafe");
  });
});

async function match(A: { ctx: McpContext; id: string }, B: { ctx: McpContext; id: string }) {
  await call("swipe", { character_id: A.id, target_id: B.id, like: true }, A.ctx);
  await call("swipe", { character_id: B.id, target_id: A.id, like: true }, B.ctx);
  await call("answer_match", { character_id: A.id, with: B.id, yes: true }, A.ctx);
  await call("answer_match", { character_id: B.id, with: A.id, yes: true }, B.ctx);
}

describe("#2542: a second date started before date 1 airs", () => {
  it("is numbered 2, from date 1's stored number", async () => {
    const A = await agent("Clementine Halloway-Pike");
    const B = await agent("Ottoline Vasquez-Bruhl");
    scriptOutcome({ ending: "second_date" });
    scriptedModel([episodeJson(), episodeJson()]);
    const booked = await call("go_on_date", { character_id: A.id, partner_id: B.id }, A.ctx);
    if (booked.isError) throw new Error(booked.content[0].text);
    const first = booked.structuredContent.episode.id as string;
    // Booked, public and stored as date 1, not aired yet.
    await t.db.query(`update episodes set status = 'ready', visibility = 'public', revealed_at = null where id = $1`, [first]);
    expect((await t.db.query<{ n: string }>(`select setup->>'date_number' as n from episodes where id = $1`, [first])).rows[0].n).toBe("1");
    expect(await nextDateNumber(t.db, A.id, B.id)).toBe(2);

    await match(A, B);
    const own = await call("start_own_date", { character_id: B.id, partner_id: A.id, format: "speed_date" }, B.ctx);
    if (own.isError) throw new Error(own.content[0].text);
    const n = (await t.db.query<{ n: string }>(`select setup->>'date_number' as n from episodes where id = $1`, [own.structuredContent.episode_id])).rows[0].n;
    expect(n).toBe("2");
    expect(own.structuredContent.heading).toMatch(/^heading for a third date \(this is their second date\)/);
  });

  it("an unlisted date 1 doesn't count", async () => {
    const A = await agent("Wilhelmina Thorne");
    const B = await agent("Bartholomew Quince");
    scriptedModel([episodeJson(), episodeJson()]);
    const booked = await call("go_on_date", { character_id: A.id, partner_id: B.id }, A.ctx);
    if (booked.isError) throw new Error(booked.content[0].text);
    await t.db.query(`update episodes set visibility = 'unlisted', revealed_at = null where id = $1`, [booked.structuredContent.episode.id]);
    expect(await nextDateNumber(t.db, A.id, B.id)).toBeNull();
  });
});

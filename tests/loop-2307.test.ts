import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { movePlace, namedPlace, placeRefusedWhy } from "@/lib/places";
import { startTestDb, validCharacter } from "./helpers";

// #2307, the 2026-11-29-0610 run: start_own_date refused the place "the tram depot after the last car" as "a bed,
// bathroom, hotel room or car" (a tram car), while "the tram depot at night" was accepted. A car on rails or on a cable
// is public transport; a private car, a sleeper and a hotel room by the tracks are refused as they were.
const at = (place: string) => movePlace(place, "Ana Ruiz", "Bo Lee");
const WHY = "It names a bed, bathroom, hotel room or car: dates are filmed in public places or at one of their homes.";
/** Kept in their own words, as a place the show has no set for. */
const kept = (places: string[]) => {
  for (const place of places) expect(at(place), place).toBe(`elsewhere@${place}`);
};
/** Refused, and for the reason it always was. */
const refused = (places: string[]) => {
  for (const place of places) {
    expect(at(place), place).toBeNull();
    expect(placeRefusedWhy(place), place).toBe(WHY);
  }
};

describe("#2307: a car on rails or on a cable isn't the car the place rule refuses", () => {
  it("keeps the agent's tram depot, as it kept the one at night", () => {
    kept(["the tram depot after the last car", "the tram depot at night"]);
  });

  it("keeps a tram, train or cable car that is named as one", () => {
    kept([
      "the tram car",
      "a tram-car at the end of the line",
      "the streetcar",
      "a street car on Canal Street",
      "the cable car",
      "a cable-car over the bay",
      "the dining car",
      "the dining car of the night train",
      "a train car",
      "the rail car",
      "an old railcar",
      "the railway car",
      "an empty subway car at 3am",
      "the metro car",
      "the trolley car",
      "the funicular car",
      "the buffet car",
      "the observation car",
      "the bar car",
      "the lounge car",
    ]);
  });

  it("reads the last car and the first car as the tram's or the train's where the place names one", () => {
    kept([
      "the last car of the night train",
      "the very last car of the night train",
      "the first car of the metro",
      "the front car of the funicular",
      "the rear car of the trolley",
      "the subway platform by the first car",
      "the railway yard after the last car",
      "The Last Car, tram 28",
      "the cable car station after the last car",
    ]);
    // With no tram or train in the place, the last car is anybody's car.
    refused(["the last car", "the first car", "the last car in the lot", "the bus depot after the last car"]);
  });

  it("still refuses a private car in any wording, tram or no tram", () => {
    refused([
      "my car",
      "her car",
      "the car",
      "a parked car",
      "in the back of the car",
      "the back seat",
      "the backseat of my car",
      "my car by the tram stop",
      "the car outside the train station",
      "a parked car by the tram depot",
      "in the back of the car by the tram",
      "my first car by the railway",
      "my street car",
      "the back of his street car",
      "the rear car seat by the train station",
      "her car outside the dining car",
      "the back seat of the tram car",
      "a van by the tram depot",
    ]);
  });

  it("still refuses a sleeper, a couchette or a compartment (a bedroom on rails), and a private car on rails", () => {
    refused([
      "the sleeper car",
      "a sleeper car on the night train",
      "the sleeping car",
      "the sleeping car of the night train",
      "a sleeper train car",
      "the last car of the sleeper train",
      "the couchette car",
      "a couchette in the last car of the train",
      "a private compartment in the train car",
      "a compartment in the dining car",
      "a berth in the train car",
      "a private rail car",
      "a private dining car",
    ]);
  });

  it("a tram or a train doesn't rescue a bed, a bathroom or a hotel room", () => {
    refused([
      "the hotel room above the tram depot",
      "a hotel room by the cable car",
      "the bed in the dining car",
      "the bathroom of the train car",
      "the shower by the tram car",
      "a motel by the railway",
    ]);
  });

  it("leaves a car park as it was (#1119), by the tram too", () => {
    kept(["the top floor of a car park", "the tram car park", "the first car park by the train station"]);
  });

  it("a texted plan can name the cable car station, and still not a car by the station", () => {
    expect(namedPlace("Meet me at the cable car station at noon?")).toBe("the cable car station");
    expect(namedPlace("Come and sit in the car by the train station")).toBeNull();
    expect(namedPlace("See you at the sleeper car bar")).toBeNull();
  });
});

describe("#2307: start_own_date takes the tram depot", () => {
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

  it("previews the agent's own date at the place it named, and refuses a car at the same depot with the reason", async () => {
    const first: McpContext = {};
    await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2307-test" } }, first);
    const ctx: McpContext = { sessionId: first.issuedSessionId };
    const a = (await call("create_character", validCharacter({ name: "Ada Lumen", keep_name: true }), ctx)).structuredContent.character.id as string;
    const b = (await call("create_character", validCharacter({ name: "Cyril Moss", keep_name: true }), ctx)).structuredContent.character.id as string;

    const depot = await call("start_own_date", { character_id: a, partner_id: b, place: "the tram depot after the last car", preview: true }, ctx);
    expect(depot.isError).toBeFalsy();
    expect(depot.structuredContent.venue).toMatch(/the tram depot after the last car/i);

    const car = await call("start_own_date", { character_id: a, partner_id: b, place: "my car at the tram depot", preview: true }, ctx);
    expect(car.isError).toBe(true);
    expect(JSON.stringify(car.structuredContent)).toContain(`That place can't host a date on the show. ${WHY}`);
  });
});

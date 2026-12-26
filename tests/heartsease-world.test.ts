import { describe, expect, it } from "vitest";
import { HOUSE_BIBLES, offCameraLines } from "@/lib/character-bible";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { CORE_RATING_IDS, RATING_CATEGORIES } from "@/lib/rules";
import { neighbourhoodOfVenue } from "@/lib/social/world";
import { inTownNow, TOWN_SPOTS, townSelfLine, townSpotOf } from "@/lib/town";

// The Heartsease world PRD, phase 1 (2026-12-12).
describe("families that look like real life (David: not everyone has a father or a typical family)", () => {
  const families = Object.values(HOUSE_BIBLES).map((b) => b.family);
  it("every house character has one, and it reaches their texts", () => {
    for (const c of HOUSE_CHARACTERS) expect(HOUSE_BIBLES[c.id]?.family.length, c.id).toBeGreaterThan(40);
    expect(offCameraLines(HOUSE_BIBLES["house-teo"])[0]).toContain("two mums");
  });
  it("no one shape is the default", () => {
    const has = (re: RegExp) => families.filter((f) => re.test(f)).length;
    expect(has(/raised (?:him|her|them)? ?alone|single dad|raised by her mum alone|mother meera raised/i)).toBeGreaterThanOrEqual(3);
    expect(has(/grand(?:mother|father)|nonna|uncle/i)).toBeGreaterThanOrEqual(2);
    expect(has(/two mums|husband/i)).toBeGreaterThanOrEqual(2);
    expect(has(/died|didn't come back/i)).toBeGreaterThanOrEqual(3);
    expect(has(/no children|never had children|only child/i)).toBeGreaterThanOrEqual(3);
  });
});

describe("alumni stay in town", () => {
  it("every house character has a spot at a venue that's in one of the town's neighbourhoods", () => {
    for (const c of HOUSE_CHARACTERS) {
      const spot = TOWN_SPOTS[c.id];
      expect(spot, c.id).toBeTruthy();
      expect(neighbourhoodOfVenue(spot.venue), `${c.id} at ${spot.venue}`).not.toBeNull();
    }
    expect(townSpotOf("house-imogen")?.neighbourhood).toBe("Neon Mile");
    expect(townSpotOf("someone-else")).toBeNull();
  });
  it("is in town only between shows", () => {
    expect(inTownNow("house-teo", true)).toBe(false);
    expect(inTownNow("house-teo", false)).toBe(true);
    expect(inTownNow("house-marisol", false, new Date(Date.UTC(2027, 0, 20)), { BOT_ISLAND: "1" })).toBe(false);
    expect(inTownNow("house-marisol", false, new Date(Date.UTC(2027, 1, 2)), { BOT_ISLAND: "1" })).toBe(true);
    // With Bot Island off she never leaves.
    expect(inTownNow("house-marisol", false, new Date(Date.UTC(2027, 0, 20)), {})).toBe(true);
  });
  it("says it to the character in the second person", () => {
    expect(townSelfLine(townSpotOf("house-juniper")!)).toContain("records your ghost podcast");
  });
});

describe("vote on any character, any time", () => {
  it("has the two ratings and the titles", () => {
    expect(CORE_RATING_IDS).toEqual(["likable", "surprising"]);
    expect(RATING_CATEGORIES.map((c) => c.id)).toEqual(expect.arrayContaining(["hottest", "flirt", "villain", "messiest", "romantic", "texter", "chaos"]));
  });
});

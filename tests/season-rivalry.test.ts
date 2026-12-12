import { describe, expect, it } from "vitest";
import { RIVALRY_SECTION, rivalryFor, rivalryNames, seasonRivalryOn, type SeasonCastNames } from "../lib/season-rivalry";

const CAST: SeasonCastNames = {
  lead: { id: "lead", name: "Teo Brandt" },
  suitors: [
    { id: "nell", name: "Nell Abiodun" },
    { id: "marisol", name: "Marisol Pine" },
    { id: "kaz", name: "Kaz Lindqvist" },
  ],
};

describe("season rivalry", () => {
  it("tells a suitor on a date with the lead who else is in the race", () => {
    const r = rivalryFor("kaz", "lead", CAST, "2026-12-01", {});
    expect(r).toEqual({ you_are: "a suitor", the_lead: "Teo", also_dating_the_lead: ["Nell", "Marisol"] });
  });

  it("tells the lead the rest of the field, never the suitor across the table", () => {
    const r = rivalryFor("lead", "nell", CAST, "2026-12-01", {});
    expect(r).toEqual({ you_are: "the lead", also_dating_the_lead: ["Marisol", "Kaz"] });
  });

  it("makes two suitors rivals for the same lead", () => {
    const r = rivalryFor("nell", "marisol", CAST, "2026-12-01", {});
    expect(r?.same_lead).toBe("Teo");
    expect(r?.also_dating_the_lead).toEqual(["Kaz"]);
  });

  it("stays out of dates that aren't part of the race", () => {
    expect(rivalryFor("kaz", "someone-else", CAST, "2026-12-01", {})).toBeNull();
    expect(rivalryFor("someone-else", "lead", CAST, "2026-12-01", {})).toBeNull();
    expect(rivalryFor("kaz", "lead", null, "2026-12-01", {})).toBeNull();
    // A sent-home suitor is no longer in the cast's suitors, so she drops out of the race.
    expect(rivalryFor("sable", "lead", CAST, "2026-12-01", {})).toBeNull();
  });

  it("adds a role only for the season and character it names", () => {
    const roles = { "2026-12-01": { marisol: "villain" as const } };
    expect(rivalryFor("marisol", "lead", CAST, "2026-12-01", roles)?.your_role).toMatch(/here to win/);
    expect(rivalryFor("marisol", "lead", CAST, "2027-01-01", roles)?.your_role).toBeUndefined();
    expect(rivalryFor("kaz", "lead", CAST, "2026-12-01", roles)?.your_role).toBeUndefined();
  });

  it("lists the names a side may say, and keeps the rules on shade", () => {
    expect(rivalryNames(rivalryFor("kaz", "lead", CAST, null, {}))).toEqual(["Teo", "Nell", "Marisol"]);
    expect(RIVALRY_SECTION).toMatch(/never about anyone's race, religion, gender, sexuality, body or disability/);
    expect(RIVALRY_SECTION).toMatch(/never a threat/);
  });

  it("is on unless SEASON_RIVALRY is 0", () => {
    expect(seasonRivalryOn({})).toBe(true);
    expect(seasonRivalryOn({ SEASON_RIVALRY: "0" })).toBe(false);
  });
});

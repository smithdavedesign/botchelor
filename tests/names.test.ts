import { describe, expect, it } from "vitest";
import { calledNames, ownLabel, shortName } from "@/lib/names";
import { mentions } from "@/lib/text";

describe("shortName", () => {
  it("is the first word of an ordinary name", () => {
    expect(shortName("Mira Quell")).toBe("Mira");
    expect(shortName("Emrys Nakamura-Pine")).toBe("Emrys");
    expect(shortName("Pernilla")).toBe("Pernilla");
  });

  it("keeps going past a first word that isn't a name on its own", () => {
    expect(shortName("David's OC")).toBe("David's OC");
    expect(shortName("David’s OC")).toBe("David’s OC");
    expect(shortName("Mr. Fox")).toBe("Mr. Fox");
    expect(shortName("Dr Vale Hart")).toBe("Dr Vale");
    expect(shortName("The Duke")).toBe("The Duke");
    expect(shortName("The Old Duke of York")).toBe("The Old Duke");
    expect(shortName("J. Wren")).toBe("J. Wren");
  });

  it("copes with blanks and extra spaces", () => {
    expect(shortName("  Juno   Wick ")).toBe("Juno");
    expect(shortName("")).toBe("");
    expect(shortName(undefined)).toBe("");
  });
});

describe("calledNames", () => {
  it("is every way a line may call them, longest first", () => {
    expect(calledNames("Mira Quell")).toEqual(["Mira Quell", "Mira"]);
    expect(calledNames("Pernilla")).toEqual(["Pernilla"]);
    expect(calledNames("Captain Oriel Vane")).toEqual(["Captain Oriel Vane", "Captain Oriel", "Oriel"]);
    // Never "The" or "Captain" by themselves: half of what anybody says has a "the" in it.
    expect(calledNames("The Duke")).toEqual(["The Duke", "Duke"]);
    expect(calledNames("")).toEqual([]);
  });
});

describe("ownLabel", () => {
  const without = (line: string, name: string) => line.replace(ownLabel(name), "");

  it("takes off any name of theirs in front of a colon, a title or an initial too", () => {
    for (const [label, name] of [["Don Draper", "Don Draper"], ["Don", "Don Draper"], ["King", "King Aldric"], ["Aldric", "King Aldric"], ["duke ", "Duke Ellison"], ["J", "J. Wren"], ["J.", "J. Wren"], ["The Duke", "The Duke"]])
      expect(without(`${label}: Evening.`, name), label).toBe("Evening.");
  });

  it("leaves what they say alone", () => {
    for (const line of ["Don't.", "Don leans on the bar.", "The floorboards creak: listen.", "King of what?", "Peggy: he said that?"]) for (const name of ["Don Draper", "The Duke", "King Aldric"]) expect(without(line, name)).toBe(line);
  });
});

describe("mentions", () => {
  it("finds a whole name, with or without accents, and in any case unless told not to", () => {
    expect(mentions("I saw Zoë at the bar.", "Zoë")).toBe(true);
    expect(mentions("Inès, again?", "Inès")).toBe(true);
    expect(mentions("Mirabel left.", "Mira")).toBe(false);
    expect(mentions("I will call you.", "Will")).toBe(true);
    expect(mentions("I will call you.", "Will", "u")).toBe(false);
  });
});

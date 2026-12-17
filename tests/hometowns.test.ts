import { describe, expect, it } from "vitest";
import { HOUSE_BIBLES } from "@/lib/character-bible";
import { HOUSE_HOME_GUESTS, homeGuestLine, homeVisitOf, hometownChaperone } from "@/lib/hometowns";
import { formatContextOf, formatNote } from "@/lib/formats";

describe("hometowns (format move 5)", () => {
  it("every house guest is named in that character's public family line: nothing invented", () => {
    for (const [id, guest] of Object.entries(HOUSE_HOME_GUESTS)) {
      const family = HOUSE_BIBLES[id]?.family ?? "";
      for (const part of guest.name.replace(/^(Aunt|Nonna) /, "").split(" and ")) expect(family, `${id}: ${part}`).toContain(part);
    }
  });

  it("the lead's date with a suitor brings the suitor's family; anyone else's date keeps the house regular", () => {
    const teo = { id: "house-teo", name: "Teo Brandt" };
    const ines = { id: "house-ines", name: "Inés Castellano" };
    expect(hometownChaperone("house-teo", teo, ines)).toBe("Paco, Inés's grandfather, from Seville");
    expect(hometownChaperone("house-teo", ines, teo)).toBe("Paco, Inés's grandfather, from Seville");
    expect(hometownChaperone(null, teo, ines)).toBeNull();
    expect(hometownChaperone("house-teo", ines, { id: "house-kaz", name: "Kaz Lindqvist" })).toBeNull();
    // A person's character: their own "Who they'd bring home", as written.
    const ana = { id: "p-ana", name: "Ana Vale", extras: { family: "A grandmother who has opinions about everyone's shoes", hometown: "A town with one bakery" } };
    expect(hometownChaperone("house-teo", teo, ana)).toBe("Ana's people (A grandmother who has opinions about everyone's shoes), from a town with one bakery");
    // Nobody on file: skipped, never invented.
    expect(hometownChaperone("house-teo", teo, { id: "p-bo", name: "Bo Reyes", extras: {} })).toBeNull();
    expect(homeVisitOf("house-orin", null)).toBeNull();
  });

  it("the date's note names the family instead of a house regular", () => {
    const visit = homeVisitOf("house-kaz", null)!;
    const line = homeGuestLine("Kaz Lindqvist", visit);
    expect(line).toBe("Lars and Pete, Kaz's dads, from Gothenburg");
    const ctx = formatContextOf({ setup: { home_guest: line }, characters: [] });
    const note = formatNote("meet_the_parents", ctx);
    expect(note).toContain("HOMETOWNS: Lars and Pete, Kaz's dads, from Gothenburg came along");
    expect(note).not.toContain("house regular");
    // Without one, the note is as before.
    expect(formatNote("meet_the_parents", { chaperone: "Orin" })).toContain("A protective house regular, Orin,");
  });
});

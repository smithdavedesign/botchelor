import { createElement, useState } from "react";
import { describe, expect, it } from "vitest";
import I18nProvider from "@/app/I18nProvider";
import TemperamentField from "@/app/create/TemperamentField";
import { feelOf, replyBubbles, sceneReply } from "@/lib/companion-prompt";
import type { CharacterExtras } from "@/lib/extras";
import { faceFor, feelingsCue, feelingsSystemLines, normaliseTemperament, parseFeelings, settleFeelings, stepFor, TEMPERAMENT_MID, temperamentFromDials, temperamentOf } from "@/lib/feelings";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { inUse } from "./in-use";

// Feelings and temperament (lib/feelings.ts; David, 2026-12-28: "emotional tags and scales ... similar to temperatures").
describe("feelings", () => {
  it("reads a model's feel in any of the shapes it writes, keeping our words and at most three", () => {
    expect(parseFeelings({ fond: 6, nervous: 3 })).toEqual({ fond: 6, nervous: 3 });
    expect(parseFeelings("amused 7, Anxious: 4")).toEqual({ playful: 7, nervous: 4 });
    expect(parseFeelings(["happy 9", "sad 2"])).toEqual({ happy: 9, sad: 2 });
    expect(Object.keys(parseFeelings({ happy: 2, fond: 9, shy: 4, proud: 7 }) ?? {})).toEqual(["fond", "proud", "shy"]);
    expect(parseFeelings({ furious: 99, horny: 8 })).toEqual({ annoyed: 10 });
    expect(parseFeelings({ gobbledygook: 5 })).toBeNull();
    expect(parseFeelings(null)).toBeNull();
  });

  it("finds the feel in a reply beside the words, and never takes it for a message", () => {
    const raw = '{"feel":{"playful":7,"shy":3},"messages":["ha, you wish","fine. maybe."]}';
    expect(feelOf(raw)).toEqual({ playful: 7, shy: 3 });
    expect(replyBubbles(raw, "Teo")).toEqual(["ha, you wish", "fine. maybe."]);
    expect(sceneReply('{"feel":{"fond":5},"say":"Sit with me.","do":"pats the bench"}', "Teo")).toEqual({ say: "Sit with me.", action: "pats the bench" });
    // Cut off at the token limit after the list: the feel's words are no bubbles.
    expect(replyBubbles('{"messages":["hey you"],"feel":{"fond":6', "Teo")).toEqual(["hey you"]);
    expect(feelOf('{"feel":{"fond":6},"messages":["hey')).toEqual({ fond: 6 });
    expect(feelOf("just words")).toBeNull();
  });

  it("moves by no more than the temperament allows: steady characters drift, changeable ones flip", () => {
    const steady = { ...TEMPERAMENT_MID, swings: 0 };
    const changeable = { ...TEMPERAMENT_MID, swings: 10 };
    expect(stepFor(steady)).toBe(2);
    expect(stepFor(changeable)).toBe(8);
    const before = { annoyed: 8 };
    expect(settleFeelings(before, { happy: 8 }, steady)).toEqual({ annoyed: 6, happy: 2 });
    expect(settleFeelings(before, { happy: 8 }, changeable)).toEqual({ happy: 8 });
    // A quick temper lets the sharp feelings rise faster.
    const hot = settleFeelings({ calm: 6 }, { annoyed: 9 }, { ...steady, temper: 10 });
    const cool = settleFeelings({ calm: 6 }, { annoyed: 9 }, { ...steady, temper: 0 });
    expect(hot?.annoyed).toBeGreaterThan(cool?.annoyed ?? 0);
    // The first feelings are taken as said; nothing said lets the last ones fade.
    expect(settleFeelings(null, { flirty: 9 }, steady)).toEqual({ flirty: 9 });
    expect(settleFeelings({ fond: 5, shy: 1 }, null, steady)).toEqual({ fond: 4 });
    expect(settleFeelings(null, null, steady)).toBeNull();
  });

  it("guesses a temperament from the dials, lets the creator's scales win, and never stores junk", () => {
    expect(temperamentFromDials(null)).toEqual(TEMPERAMENT_MID);
    const hothead = temperamentFromDials({ directness: "blunt", honesty: "truthful", hides: "", unlock: "", conflict: "fights", attachment: "fast", when_hurt: "lashes_out" });
    expect(hothead.temper).toBe(9);
    expect(hothead.shows_it).toBe(9);
    const house = HOUSE_CHARACTERS[0];
    expect(temperamentOf({ id: house.id, extras: { temperament: { warmth: 1 } } }).warmth).toBe(1);
    expect(normaliseTemperament({ warmth: 12, temper: -3, swings: 4.6 })).toEqual({ warmth: 10, temper: 0, swings: 5 });
    expect(normaliseTemperament({})).toBeUndefined();
  });

  it("tells the writer its temperament once, and how it felt beside the turn", () => {
    const lines = feelingsSystemLines({ ...TEMPERAMENT_MID, swings: 10 }).join("\n");
    expect(lines).toContain("mood swings 10/10 (changeable");
    expect(lines).toContain('"feel"');
    expect(lines).toContain("by about 8 points at most");
    expect(feelingsCue({ fond: 6 })).toBe("(How you felt after your last message: fond 6/10.)");
    expect(feelingsCue(null)).toBeNull();
  });

  it("puts the strongest feeling on the face, stronger on a face that shows it", () => {
    expect(faceFor({ playful: 8 })).toContain("mischievous grin");
    expect(faceFor({ playful: 8 }, { ...TEMPERAMENT_MID, shows_it: 0 })).toContain("teasing half-smile");
    expect(faceFor({ hurt: 6, fond: 5 })).toContain("with a hint of");
    expect(faceFor(null)).toBe("");
  });
});

describe("the temperament sliders", () => {
  // 2026-12-29, on the live site: the first drag of any of them stopped after one step.
  it("adds nothing right under their fieldset while one moves: Chrome lets go of a slider being dragged when something is", () => {
    const Held = () => {
      const [extras, setExtras] = useState<CharacterExtras>({});

      return createElement(TemperamentField, { extras, setExtras, who: "Wren" });
    };

    const page = inUse(createElement(I18nProvider, { locale: "en", words: null, children: createElement(Held) }));
    const field = page.find((el) => el.tag === "fieldset")!;
    const before = field.kids.length;
    const temper = page.named("temperament_temper");
    temper.value = "6";
    page.fire(temper, "onChange");
    expect(field.text).toContain("Temper 6");
    expect(page.find((el) => el.tag === "button")?.text).toBe("Back to the picks above");
    expect(field.kids).toHaveLength(before);
  });
});

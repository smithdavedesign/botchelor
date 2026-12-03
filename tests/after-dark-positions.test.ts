import { describe, expect, it } from "vitest";
import { ACTS, actFor, actMenu, crossesTaboo, povFor } from "@/lib/adult/acts";
import { positionIn } from "@/lib/adult/beats";
import type { ReelPerson } from "@/lib/adult/reels";
import { checkAdultText } from "@/lib/safety";

// The wider position set (lib/adult/acts.ts, David 2026-12-02): every new position is drawn two ways, both of them in
// frame and one of them through the other's eyes, and the story's own words find it. Neutral stand-ins, no live calls.

const NEW = ["reverse_on_top", "squatting", "standing_behind", "lifted", "edge_of_bed", "legs_up", "prone", "reverse_lap", "side_by_side", "kneeling"];

const person = (id: string, noun: ReelPerson["noun"], tag: string): ReelPerson => ({ id, pronouns: null, noun, tag, look: tag, voice: "", names: [] }) as unknown as ReelPerson;
const pairs: [ReelPerson, ReelPerson][] = [
  [person("a", "woman", "the woman"), person("b", "man", "the man")],
  [person("a", "woman", "the woman with long auburn hair"), person("b", "woman", "the woman with short black hair")],
  [person("a", "man", "the man with a dark beard"), person("b", "man", "the man with blond hair")],
];

describe("the wider position set", () => {
  it("has every new position, each with a first-person view, explicit and private", () => {
    for (const id of NEW) {
      const act = ACTS.find((a) => a.id === id);
      expect(act, id).toBeDefined();
      expect(act!.pov?.x ?? act!.pov?.y, id).toBeTruthy();
      expect(act!.minStage).toBe(4);
    }
    expect(new Set(ACTS.map((a) => a.id)).size).toBe(ACTS.length);
  });

  it("draws both in frame and one through the other's eyes, for every kind of pair, inside the lines", () => {
    for (const cast of pairs) {
      for (const id of NEW) {
        const act = ACTS.find((a) => a.id === id)!;
        for (const swap of [false, true]) {
          const { frame, motion, next } = actFor(act, cast, swap);
          for (const text of [frame, motion, next]) {
            expect(text).not.toMatch(/[{}]/);
            expect(checkAdultText({ text }).ok, text).toBe(true);
            expect(crossesTaboo(text), text).toBe(false);
          }
          expect(frame).toMatch(new RegExp(cast[0].tag, "i"));
          expect(frame).toMatch(new RegExp(cast[1].tag, "i"));
          const views = (["a", "b"] as const).map((eyes) => povFor(act, cast, eyes, swap)).filter(Boolean);
          expect(views.length, id).toBeGreaterThan(0);
          for (const v of views) {
            expect(v!.still).toMatch(/^A first-person view/);
            expect(v!.still).not.toMatch(/[{}]/);
            expect(checkAdultText({ text: v!.still }).ok, v!.still).toBe(true);
            expect(v!.still).not.toMatch(new RegExp(`\\b${cast[v!.viewer].tag}\\b`, "i"));
          }
        }
      }
    }
  });

  it("knows each new position from its own picture's words, so a picture's tags name it", () => {
    const [cast] = pairs;
    for (const id of NEW) {
      const act = ACTS.find((a) => a.id === id)!;
      expect(positionIn(actFor(act, cast).frame), id).toBe(id);
    }
  });

  it("finds each from the story's plain words, and still finds the old ones", () => {
    const lines: [string, string][] = [
      ["*turns around and sinks onto him, riding him facing away*", "reverse_on_top"],
      ["*squats over him, palms on his chest*", "squatting"],
      ["*bends her over the kitchen table*", "standing_behind"],
      ["*takes her from behind against the wall*", "standing_behind"],
      ["*lifts her up against the wall*", "lifted"],
      ["*pulls her to the edge of the bed*", "edge_of_bed"],
      ["*hooks her legs over his shoulders*", "legs_up"],
      ["*she lies flat on her stomach and he settles over her*", "prone"],
      ["*sinks into his lap, back pressed against his chest*", "reverse_lap"],
      ["*hooks her leg over his hip, face to face*", "side_by_side"],
      ["*kneels in front of him*", "kneeling"],
      ["*drops to her knees before him*", "kneeling"],
      ["*bends her over the bed*", "behind"],
      ["*rides him slowly*", "on_top"],
      ["*pins her to the mattress*", "face_to_face"],
      ["*curls into his lap*", "lap"],
      ["*spooning behind her*", "spooning"],
      ["*goes down on her*", "oral"],
    ];
    for (const [text, act] of lines) expect(positionIn(text), text).toBe(act);
  });

  it("puts kneeling behind the oral hard no, like going down", () => {
    const [cast] = pairs;
    const ids = (hardNos: string[]) => actMenu({ stage: 4, publicPlace: false }, cast, ["Ann", "Bo"], { maxStage: 4, explicit: true, hardNos, hit: () => null }).map((a) => a.id);
    expect(ids([])).toContain("kneeling");
    expect(ids(["oral"])).not.toContain("kneeling");
  });
});

import { describe, expect, it } from "vitest";
import { actById, actFor } from "@/lib/adult/acts";
import { afterglowIn, beatFrame, describesPose, findBeats, poseHere, positionIn, setsCamera } from "@/lib/adult/beats";
import { capKeyframePrompt, fitPrompt, keyframePrompt, type ReelPerson } from "@/lib/adult/reels";
import { styledPrompt } from "@/lib/art-style";

// David's two test nights, 2026-10-26 (Coco × Sweet, Chud × Sweet): pictures drawn in a position the lines didn't say,
// a bed in a ballroom, and the owner's mood cut off mid-sentence.
const person = (tag: string, noun: ReelPerson["noun"]): ReelPerson => ({ id: tag, pronouns: noun === "man" ? "he/him" : "she/her", noun, tag, look: "", voice: "", names: [] });
const CAST: [ReelPerson, ReelPerson] = [person("the man", "man"), person("the woman", "woman")];
const NONE = { hit: () => null };

describe("the position the lines say", () => {
  it("her on top, as the lines put it", () => {
    expect(positionIn("*slides her leg over his hips, settling against him* I think we should explore.")).toBe("on_top");
    expect(positionIn("*She rises up slightly, then sinks down, taking him inside her with a slow, deliberate movement.*")).toBe("on_top");
    expect(positionIn("*In one fluid motion, he rolls them over, pinning her beneath him.*")).toBe("face_to_face");
    expect(positionIn("*With a sharp grunt, she rolls them, pinning Sweet beneath her.*")).toBe("face_to_face");
  });

  it("lying together after it is the afterglow, not a new position", () => {
    const after = "*She shifts, pulling Sweet into her lap on the floor, wrapping an arm around her waist.* Good answer. Now stay.";
    expect(positionIn(after)).toBe("lap");
    expect(afterglowIn("*collapses beside her, breathing heavily, sweat cooling on his skin* That was good.")).toBe(true);
    expect(afterglowIn("*She rests her head on Coco's shoulder.* I'm not going anywhere.")).toBe(true);
    const lines = [
      { text: "*grinds against her* Don't stop.", stage: 4 },
      { text: "*collapses against her, a long sigh* Finally.", stage: 4 },
      { text: "*pulls her into her lap, catching her breath* Stay.", stage: 4 },
    ];
    expect(findBeats(lines, 0, 4, [{ kind: "sex", act: "face_to_face", line: 0 }]).filter((b) => b.kind === "position")).toEqual([]);
  });
});

describe("the still", () => {
  it("no bed where there isn't one", () => {
    const lap = "Having sex sitting up: the woman sits on the edge of a bed and the man sits astride the woman's lap, facing her.";
    expect(poseHere(lap, "the masquerade ballroom")).toBe("Having sex sitting up: the woman sits and the man sits astride the woman's lap, facing her.");
    expect(poseHere(lap, "her bedroom")).toBe(lap);
    expect(poseHere("On a bed: the woman lies back against the pillows.", "Sweet's living room")).toBe("The woman lies back against the pillows.");
    expect(poseHere("On a bed: the woman lies back against the pillows.", "the hotel room")).toBe("On a bed: the woman lies back against the pillows.");
  });

  it("a tag ending in s takes an apostrophe, not 's", () => {
    const pose = actFor(actById("close")!, [person("the woman with calm grey eyes", "woman"), person("the woman", "woman")]).pose;
    expect(pose).toContain("the woman with calm grey eyes' hand resting on the woman's arm");
  });

  it("the mood comes before the lines' actions, each said once, whole", () => {
    const frame = beatFrame({ act: "undress", kind: "undressing" }, CAST, [{ text: "*unbuttons his shirt.* Off." }], "the cottage", NONE, undefined, "The vampire's invitation · peeling away the costume.");
    expect(frame).toMatch(/thighs up\. The mood: The vampire's invitation · peeling away the costume\. What is happening: unbuttons his shirt\.$/);
  });

  it("a prompt too long is cut back to a whole sentence or clause, never mid-sentence", () => {
    const middle = `${"A pose. ".repeat(150)}What is happening: one thing; another thing; a third thing that goes on and on.`;
    const out = fitPrompt(["Make one photograph."], middle, ["The place: the cottage."]);
    expect(out.length).toBeLessThanOrEqual(1500);
    expect(out).toMatch(/\. The place: the cottage\.$/);
    expect(out).not.toMatch(/\w The place/);
  });

  it("a drawn pair's styled prompt is held to the edit model's limit, keeping its style lead and close (2026-12-01: 14 of 19 failed)", () => {
    const middle = `${"A pose. ".repeat(150)}What is happening: one thing; another thing.`;
    const fitted = fitPrompt(["Make one photograph."], middle, ["The place: the cottage.", "Explicit, uncensored, photorealistic. Both are adults."]);
    expect(fitted.length).toBeLessThanOrEqual(1500);
    const styled = styledPrompt(fitted, [{ id: "x", extras: { looks: { style: "anime" } } } as never]);
    expect(styled.length).toBeGreaterThan(1500);
    const sent = capKeyframePrompt(styled);
    expect(sent.length).toBeLessThanOrEqual(1500);
    expect(sent.startsWith("Style: ")).toBe(true);
    expect(sent).toMatch(/Both are adults\. .*never a real-looking person\.$/);
    // A prompt within the limit goes as it is.
    expect(capKeyframePrompt(fitted)).toBe(fitted);
  });
});

// 2026-12-01: a beat picture's prompt opened on the act's stock pose and then said what was happening, which often put
// them another way; the picture model followed the opening words. The moment's own words lead now, with one pose.
describe("the moment's own words lead the still", () => {
  const STOCK = /lies on (?:her|his) back|arms around|both faces visible|turned toward the camera|head on the man's chest/;
  const posesIn = (frame: string) => [/kneel/i, /lies on (?:her|his) back/i, /lying/i, /sitting|sits/i, /standing|stand\b/i].filter((re) => re.test(frame)).length;

  it("undressing: the brief's words lead, and its own pose is the only one", () => {
    const frame = beatFrame({ act: "undress", kind: "undressing" }, CAST, [], "the cabin", NONE, "the woman sitting on the bed, unbuttoning the man's shirt", "a quiet evening")!;
    expect(frame.startsWith("The woman sitting on the bed, unbuttoning the man's shirt.")).toBe(true);
    expect(frame).not.toMatch(/stand close, undressing each other/);
    expect(frame).not.toMatch(STOCK);
    expect(posesIn(frame)).toBe(1);
  });

  it("sex starting: a pose the brief gives drops the stock one, and says it's sex", () => {
    const frame = beatFrame({ act: "face_to_face", kind: "sex" }, CAST, [], "her bedroom", NONE, "the man kneeling over the woman on the bed, her hands in his hair")!;
    expect(frame.startsWith("Having sex: the man kneeling over the woman on the bed")).toBe(true);
    expect(frame).not.toMatch(STOCK);
    expect(frame).not.toMatch(/Their pose/);
    expect(posesIn(frame)).toBe(1);
  });

  it("the climax: a pose the brief gives leads, at the peak, with no stock pose after it", () => {
    const frame = beatFrame({ act: "on_top", kind: "climax" }, CAST, [], "her bedroom", NONE, "having sex, the woman sitting astride the man, head thrown back")!;
    expect(frame.startsWith("Having sex, the woman sitting astride the man")).toBe(true);
    expect(frame).toContain("at the peak");
    expect(frame).not.toMatch(/sits astride the man's hips, upright/);
    expect(frame).not.toMatch(STOCK);
  });

  it("the afterglow: words that don't place them keep a short stock pose after them, without its faces or hands", () => {
    const frame = beatFrame({ act: "afterglow", kind: "afterglow" }, CAST, [], "her bedroom", NONE, "a quiet laugh shared under the covers")!;
    expect(frame.startsWith("A quiet laugh shared under the covers. Their pose, unless that says otherwise: In bed, the woman lying with her head on the man's chest")).toBe(true);
    expect(frame).not.toMatch(/faces|smiling|relaxed/);
    expect(posesIn(frame)).toBe(1);
  });

  it("the owner's own words and camera: the stock pose, its framing line and both faces visible all go", () => {
    const frame = beatFrame({ act: "face_to_face", kind: "position" }, CAST, [], "her bedroom", NONE, "the woman lying on her stomach, the man behind her", undefined, null, "camera behind them")!;
    expect(frame.startsWith("Having sex: the woman lying on her stomach, the man behind her.")).toBe(true);
    expect(frame).not.toMatch(STOCK);
    expect(frame).not.toMatch(/medium shot|wide shot|close shot/i);
    const prompt = keyframePrompt(CAST, frame, "her bedroom", 4, false, { custom: "camera behind them", faces: false });
    expect(prompt).toContain("Two people only.");
    expect(prompt).not.toContain("both faces visible");
    expect(keyframePrompt(CAST, frame, "her bedroom", 4, false, {})).toContain("Two people only, both faces visible.");
  });

  it("no words of its own: the act's still leads as before, and the safety checks still hold on the moment's words", () => {
    const frame = beatFrame({ act: "face_to_face", kind: "sex" }, CAST, [{ text: "*pulls him closer* Now." }], "her bedroom", NONE)!;
    expect(frame.startsWith("On a bed, having sex face to face")).toBe(true);
    const strict = { hit: (w: string) => (/kneeling/.test(w) ? "no" : null) };
    const held = beatFrame({ act: "face_to_face", kind: "sex" }, CAST, [], "her bedroom", strict, "the man kneeling over the woman")!;
    expect(held).not.toContain("kneeling");
    expect(held.startsWith("On a bed, having sex face to face")).toBe(true);
    expect(describesPose("sitting on the edge of the bed")).toBe(true);
    expect(describesPose("a quiet laugh")).toBe(false);
    expect(setsCamera("seen from above")).toBe(true);
    expect(setsCamera("a quiet laugh", undefined)).toBe(false);
  });
});

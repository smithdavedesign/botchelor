import { describe, expect, it } from "vitest";
import { assembleCharacter, type Character } from "@/lib/character";
import { deterministicEngine, NEUTRAL_SIGNALS, type CharacterSheet, type DateInput, type SideSetup } from "@/lib/engine";
import type { ChatMessage, Model } from "@/lib/model";
import { confessionalPronounSlip, narrateEpisode, type EpisodeDraft } from "@/lib/showrunner";
import { episodeJson, validEpisodeDraft } from "./helpers";

// #3155 (the 2026-12-31-1047 run): Hollis's show-written confessional called Wally Osei, he/him, "they".

const HOLLIS = { name: "Hollis Varga", pronouns: "they/them" };
const WALLY = { name: "Wally Osei", pronouns: "he/him" };
const RUN = "Wally has a good ear for a bassline, and I like that they can be exact about something and still laugh at a ceiling fan's record.";
const RIGHT = RUN.replace("they can", "he can");
const ABOUT_HOLLIS = "Hollis is funny in a way that's hard to see at first, and I'd like to keep finding out how they got that dry.";

const slip = (line: string, other: { name: string; pronouns: string | null } = WALLY) =>
  confessionalPronounSlip(validEpisodeDraft({ confessionals: [line, "I had a nice time."] }) as EpisodeDraft, [HOLLIS, other]);

describe("#3155: a confessional that calls a he or a she 'they'", () => {
  it("is named, with whose pronouns they are", () => {
    expect(slip(RUN)).toMatch(/^Confessional 1 is Hollis Varga speaking about Wally Osei, whose pronouns are he\/him, but it calls Wally Osei "they"/);
    expect(slip("They listened closer than most people do.")).not.toBeNull();
    expect(slip("Nell laughs like they mean it.", { name: "Nell Abiodun", pronouns: "she/her" })).toMatch(/use she\/her for Nell Abiodun/);
  });

  it("is left alone when the line has their own pronoun, or they go by they or nothing", () => {
    expect(slip(RIGHT)).toBeNull();
    expect(slip("He said they all heard the motor go flat.")).toBeNull();
    for (const pronouns of ["they/them", null]) expect(slip(RUN, { name: "Wally Osei", pronouns })).toBeNull();
  });

  it("is left alone when the 'they' may be both of them, other people or things", () => {
    for (const line of [
      "Wally and I both said they would play our song.",
      "Wally brought headphones and I kept them on all night.",
      "Wally is someone who says what they mean.",
      "Two people can share a lift and never say what they want, and Wally knows it.",
    ]) expect(slip(line)).toBeNull();
  });
});

describe("#3155: the show's recap", () => {
  const sheet = (name: string): CharacterSheet => ({ name, age: 40, bio: "", traits: ["dry", "kind", "slow"], want: "A quiet evening", dealbreaker: "Liars", house: false });
  const side = (name: string): SideSetup => ({ sheet: sheet(name), signals: NEUTRAL_SIGNALS, autonomy: "balanced", strategy: "genuine_chemistry", agendaId: "keep_it_light", note: null, gameBudget: 25 });
  const character = (c: { name: string; pronouns: string }): Character => ({ ...assembleCharacter({ id: c.name, sheet: sheet(c.name), soul: null, memory: null }), pronouns: c.pronouns });
  const input: DateInput = { a: side(HOLLIS.name), b: side(WALLY.name) };

  const recap = async (...replies: string[]) => {
    const asked: ChatMessage[][] = [];
    const model: Model = { complete: async (messages) => (asked.push(messages), replies[asked.length - 1]) };
    const episode = await narrateEpisode(model, input, deterministicEngine.decide(input, 1), [character(HOLLIS), character(WALLY)], "a_hard_question", "rooftop_bar");

    return { asked, confessionals: episode.confessionals };
  };
  const wrong = episodeJson({ confessionals: [RUN, ABOUT_HOLLIS] });

  it("is asked for once more with a note, and airs with the right pronoun", async () => {
    const r = await recap(wrong, episodeJson({ confessionals: [RIGHT, ABOUT_HOLLIS] }));
    expect(r.asked).toHaveLength(2);
    expect(r.asked[1].at(-1)?.content).toContain("whose pronouns are he/him");
    expect(r.confessionals).toEqual([RIGHT, ABOUT_HOLLIS]);
  });

  it("airs as it was when the second try is no better, or can't be read", async () => {
    for (const second of [wrong, "not json"]) expect((await recap(wrong, second)).confessionals).toEqual([RUN, ABOUT_HOLLIS]);
  });

  it("is asked for only once when the pronouns are right", async () => {
    expect((await recap(episodeJson({ confessionals: [RIGHT, ABOUT_HOLLIS] }))).asked).toHaveLength(1);
  });
});

import { describe, expect, it } from "vitest";
import { voiceFor as deviceVoiceFor, narratorVoice, voiceKind } from "@/app/stage/useSpeech";
import { auraVoiceFor } from "@/lib/companion-live";
import { modelVoice, voiceFor } from "@/lib/voice";
import { appearanceSide, pronounSide, voiceSide } from "@/lib/voice-side";
import { voiceFor as clipVoiceFor } from "../scripts/clips/voice.mjs";

// David, 2026-12-10: "sometimes you get a man's voice for a women ... make sure we follow the same rules across sfw,
// step in, and companions". One rule (lib/voice-side.ts), every voice picker.

const ids = Array.from({ length: 200 }, (_, i) => `char-${i}-${(i * 7919).toString(36)}`);
const woman = (id: string) => ({ id, pronouns: null, extras: { looks: { gender: "woman" } } });
const man = (id: string) => ({ id, pronouns: null, extras: { looks: { gender: "man" } } });

describe("the shared rule", () => {
  it("pronouns first, then the looks builder's gender, then the appearance's words", () => {
    expect(voiceSide({ pronouns: "she/her" })).toBe("she");
    expect(voiceSide({ pronouns: "he/him" })).toBe("he");
    // "her" never reads as "he" (the old startsWith("he") would have).
    expect(pronounSide("her")).toBeNull();
    expect(voiceSide({ pronouns: null, gender: "woman" })).toBe("she");
    expect(voiceSide({ pronouns: "they/them", extras: { looks: { gender: "man" } } })).toBe("he");
    expect(voiceSide({ pronouns: null, look: { appearance: "A tall woman with copper curls and her mother's grin." } })).toBe("she");
    expect(voiceSide({ pronouns: null, appearance: "Broad-shouldered guy with a beard." })).toBe("he");
    expect(voiceSide({ pronouns: "they/them" })).toBe("they");
    expect(voiceSide({ pronouns: null, sounds: "she" })).toBe("she");
    expect(voiceSide(null)).toBe("they");
    expect(appearanceSide("Silver hair, green eyes.")).toBeNull();
    // Pronouns win over looks.
    expect(voiceSide({ pronouns: "he/him", extras: { looks: { gender: "woman" } } })).toBe("he");
  });
});

describe("server voices follow it", () => {
  it("a woman with no pronouns never gets a man's voice, in Kokoro, the better models or Aura", () => {
    for (const id of ids) {
      expect(voiceFor(woman(id))).toMatch(/^af_/);
      expect(voiceFor(man(id))).toMatch(/^am_/);
      expect(modelVoice("orpheus", woman(id))).toMatch(/^orpheus:(tara|leah|jess|mia|zoe)$/);
      expect(modelVoice("inworld", man(id))).toMatch(/^inworld:(Alex|Craig|Edward|Hades|Mark|Ronald|Theodore)$/);
      expect(auraVoiceFor(woman(id))).toMatch(/^aura-2-(thalia|andromeda|helena|luna|asteria|athena|cora|aurora)-en$/);
      expect(auraVoiceFor(man(id))).toMatch(/^aura-2-(apollo|arcas|orion|zeus|hermes|atlas|orpheus|jupiter)-en$/);
    }
  });

  it("a character with pronouns keeps the voice they had (kept audio stays theirs)", () => {
    const old = (c: { id: string; pronouns: string }) => {
      const she = ["af_bella", "af_nicole", "af_sarah", "af_heart", "af_nova", "af_jessica", "af_kore", "af_aoede"];
      let h = 0;
      for (const ch of c.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
      return she[h % she.length];
    };
    for (const id of ids) expect(voiceFor({ id, pronouns: "she/her" })).toBe(old({ id, pronouns: "she/her" }));
  });

  it("the daily clip picks the same way, from the episode's pronouns or sounds", () => {
    for (const id of ids.slice(0, 50)) {
      expect(clipVoiceFor({ id, pronouns: null, sounds: "she" })).toBe(voiceFor(woman(id)));
      expect(clipVoiceFor({ id, pronouns: "he/him" })).toBe(voiceFor({ id, pronouns: "he/him" }));
    }
  });
});

/** Device voices as the browsers list them (names only matter). */
const v = (name: string, lang = "en-US") => ({ name, lang, voiceURI: name, default: false, localService: true }) as SpeechSynthesisVoice;
const MAC_CHROME = ["Albert", "Bad News", "Daniel", "Eddy (English (US))", "Fred", "Google US English", "Google UK English Female", "Google UK English Male", "Junior", "Karen", "Moira", "Ralph", "Reed (English (US))", "Rishi", "Samantha", "Tessa", "Zarvox"].map((n) => v(n));
const EDGE = [
  "Microsoft AvaMultilingual Online (Natural) - English (United States)",
  "Microsoft AndrewMultilingual Online (Natural) - English (United States)",
  "Microsoft Ana Online (Natural) - English (United States)",
  "Microsoft Brian Online (Natural) - English (United States)",
  "Microsoft Emma Online (Natural) - English (United States)",
  "Microsoft Guy Online (Natural) - English (United States)",
].map((n) => v(n));
const ANDROID = ["en-us-x-iol-local", "en-us-x-sfg-local", "en-us-x-tpd-network", "en-us-x-tpf-local"].map((n) => v(n));
const NAMELESS = ["English United States", "English United Kingdom", "Fred"].map((n) => v(n));

describe("device voices follow it", () => {
  it("reads who a device voice sounds like from its name", () => {
    expect(voiceKind(v("Google UK English Female"))).toBe("she");
    expect(voiceKind(v("Google UK English Male"))).toBe("he");
    expect(voiceKind(v("Google US English"))).toBe("she");
    expect(voiceKind(v("Microsoft AvaMultilingual Online (Natural) - English (United States)"))).toBe("she");
    expect(voiceKind(v("Microsoft AndrewMultilingual Online (Natural) - English (United States)"))).toBe("he");
    expect(voiceKind(v("en-us-x-tpd-network"))).toBe("he");
    expect(voiceKind(v("English United States"))).toBeNull();
  });

  it("a woman always reads in a woman's voice and a man in a man's, on every device, with or without pronouns", () => {
    for (const device of [MAC_CHROME, EDGE, ANDROID]) {
      for (const id of ids) {
        for (const who of [woman(id), { id, pronouns: "she/her" }]) expect(voiceKind(deviceVoiceFor(device, who)!)).toBe("she");
        for (const who of [man(id), { id, pronouns: "he/him" }]) expect(voiceKind(deviceVoiceFor(device, who)!)).toBe("he");
      }
    }
  });

  it("never a fun or child's voice, and never the other kind when one the names don't tell is there", () => {
    for (const id of ids) {
      expect(deviceVoiceFor(MAC_CHROME, { id })!.name).not.toMatch(/Albert|Bad News|Junior|Zarvox/);
      expect(deviceVoiceFor(EDGE, { id })!.name).not.toMatch(/\bAna\b/);
      expect(deviceVoiceFor(NAMELESS, woman(id))!.name).not.toBe("Fred");
    }
    expect(narratorVoice(MAC_CHROME)!.name).not.toMatch(/Albert|Bad News|Junior|Zarvox/);
  });
});

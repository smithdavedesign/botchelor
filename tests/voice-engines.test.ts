import { afterEach, describe, expect, it, vi } from "vitest";
import { curatedModels, defaultModelFor, jobShown, JOBS } from "@/lib/connections-shared";
import { geminiVoiceMode, pickedEngine, voiceEngines } from "@/lib/voice";
import { caramelConfig, caramelStyle, caramelVoice, geminiVoice, pcmRate, setVoiceEnginesForTests } from "@/lib/voice-engines";
import { VOICE_PICK_IDS, VOICE_PICKS } from "@/lib/voice-picks";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

// The Caramel-2 and Gemini engines (lib/voice-engines.ts, docs/companions.md "Caramel-2 and Gemini voices", 2026-12-21).
afterEach(() => {
  setVoiceEnginesForTests({ fetch: null, socket: null });
  vi.unstubAllEnvs();
});

describe("the picks", () => {
  it("has unique ids, stock voices only, and no childlike one", () => {
    expect(new Set(VOICE_PICK_IDS).size).toBe(VOICE_PICKS.length);
    expect(VOICE_PICKS.filter((p) => p.engine === "caramel").map((p) => p.name)).toEqual(["caramel-2-female", "caramel-2-male"]);
    expect(VOICE_PICKS.filter((p) => p.engine === "gemini")).toHaveLength(10);
    expect(VOICE_PICKS.map((p) => p.label.toLowerCase())).not.toContain("youthful");
  });

  it("opens engines by their switches: none without VOICE_PICKER", () => {
    const env = { VOICE_CARAMEL_URL: "https://caramel.example.test", VOICE_GEMINI: "own" };
    expect(voiceEngines(env)).toEqual([]);
    expect(voiceEngines({ ...env, VOICE_PICKER: "1" })).toEqual(["inworld", "caramel", "gemini"]);
    expect(voiceEngines({ VOICE_PICKER: "1", VOICE_CARAMEL_URL: "http://caramel.example.test" })).toEqual(["inworld"]);
    expect(["", "0", "own", "1", "house", "yes"].map((v) => geminiVoiceMode({ VOICE_GEMINI: v }))).toEqual(["off", "off", "own", "house", "house", "off"]);
    expect([pickedEngine("caramel:caramel-2-male"), pickedEngine("gemini:Kore"), pickedEngine("inworld:Ashley"), pickedEngine(null)]).toEqual(["caramel", "gemini", null, null]);
  });

  it("adds a Voices job on a Google key, unseen while Gemini voices are off", () => {
    expect(JOBS).toContain("voice");
    expect(defaultModelFor("google", "voice")).toBe("gemini-live-1");
    expect(curatedModels("openai", "voice")).toEqual([]);
    expect(jobShown("voice", false)).toBe(false);
    expect(jobShown("voice", true)).toBe(true);
    expect(jobShown("text", false)).toBe(true);
  });
});

describe("Caramel-2", () => {
  it("takes its tone from the line's action", () => {
    expect(caramelStyle("Oh no *laughs* really?")).toBe("happy");
    expect(caramelStyle("*shouts across the bar* Over here!")).toBe("shout");
    expect(caramelStyle("*thinks for a second* Maybe.")).toBe("thinking");
    expect(caramelStyle("*stern* No.")).toBe("serious");
    expect(caramelStyle("Hi there.")).toBe("normal");
  });

  it("is off without an https address, and says nothing when the Mac's answer isn't audio", async () => {
    expect(caramelConfig({})).toBeNull();
    expect(caramelConfig({ VOICE_CARAMEL_URL: "http://caramel.example.test" })).toBeNull();
    expect(caramelConfig({ VOICE_CARAMEL_URL: "https://caramel.example.test/" })).toEqual({ url: "https://caramel.example.test", token: null });
    await expect(caramelVoice("Hi.", "caramel-2-female", "normal", {})).rejects.toThrow(/isn't set up/);
    setVoiceEnginesForTests({ fetch: async () => new Response("<html>tunnel error</html>", { headers: { "content-type": "text/html" } }) });
    await expect(caramelVoice("Hi.", "caramel-2-female", "normal", { VOICE_CARAMEL_URL: "https://caramel.example.test" })).rejects.toThrow(/no usable audio/);
  });
});

describe("Gemini Live", () => {
  it("reads the rate off the audio's type", () => {
    expect(pcmRate("audio/pcm;rate=16000")).toBe(16_000);
    expect(pcmRate("audio/pcm")).toBe(24_000);
  });

  it("fails with Google's reason and never the key when the socket is refused", async () => {
    class Refused {
      binaryType = "blob";
      onopen: Any = null;
      onmessage: Any = null;
      onerror: Any = null;
      onclose: Any = null;
      constructor() {
        setTimeout(() => this.onclose?.({ code: 1008, reason: "API key not valid" }), 0);
      }
      send() {}
      close() {}
    }

    setVoiceEnginesForTests({ socket: Refused as Any });
    const err = await geminiVoice("AIza-secret-key", "Hi.", "Kore", {}).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toBe("Gemini voice: closed 1008 (API key not valid)");
    expect((err as Error).message).not.toContain("AIza-secret-key");
  });

  it("gathers the turn's PCM into one WAV, on the model asked for", async () => {
    const sent: Any[] = [];

    class Live {
      binaryType = "blob";
      onopen: Any = null;
      onmessage: Any = null;
      onerror: Any = null;
      onclose: Any = null;
      constructor() {
        setTimeout(() => this.onopen?.({}), 0);
      }
      send(data: string) {
        const m = JSON.parse(data);
        sent.push(m);
        const say = (x: object) => setTimeout(() => this.onmessage?.({ data: JSON.stringify(x) }), 0);

        if (m.setup) say({ setupComplete: {} });
        else {
          const part = { inlineData: { mimeType: "audio/pcm;rate=24000", data: Buffer.alloc(100).toString("base64") } };
          say({ serverContent: { modelTurn: { parts: [part, part] }, turnComplete: true } });
        }
      }
      close() {}
    }

    setVoiceEnginesForTests({ socket: Live as Any });
    const audio = await geminiVoice("AIza-key", "Hi there.", "Charon", { VOICE_GEMINI_MODEL: "gemini-live-2" });
    expect(audio.mime).toBe("audio/wav");
    expect(audio.bytes.toString("latin1", 0, 4)).toBe("RIFF");
    expect(audio.bytes.readUInt32LE(24)).toBe(24_000);
    expect(audio.bytes.length).toBe(44 + 200);
    expect(sent[0].setup.model).toBe("models/gemini-live-2");
    expect(sent[0].setup.systemInstruction.parts[0].text).toMatch(/exactly as written/);
  });
});

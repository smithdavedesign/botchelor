// 2026-11-28 audit, SEC-5: BOTCHELOR_PAUSE was read in ten places, so during a spend incident Step in, companions,
// pictures, video, voice, drafts and After Dark kept spending through it. Now every chat model stops in
// lib/model.ts openAICompatibleModel, and each media provider's job start in lib/compute.ts assertGenerating; a route
// answers a plain 503. Nothing is sent to a provider while paused.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { assertGenerating, PAUSED_MESSAGE, PausedError } from "@/lib/compute";
import { handle } from "@/lib/http";
import { ModelError, openAICompatibleModel } from "@/lib/model";
import { startVeoClip } from "@/lib/video";

afterEach(() => vi.unstubAllEnvs());

/** A provider that answers like an OpenAI-compatible one, counting its calls. */
function provider() {
  const calls = { n: 0 };
  const fetchImpl = (async () => {
    calls.n++;
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), { status: 200, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

describe("BOTCHELOR_PAUSE stops every generation", () => {
  it("every chat model refuses before it sends anything, with no status (nothing cools off), and runs again once it's off", async () => {
    const { fetchImpl, calls } = provider();
    const model = openAICompatibleModel({ baseUrl: "https://llm.example/v1", apiKey: "k", model: "m", fetchImpl, retryDelaysMs: [] });
    vi.stubEnv("BOTCHELOR_PAUSE", "1");
    const refused = await model.complete([{ role: "user", content: "hi" }]).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(ModelError);
    expect((refused as ModelError).message).toBe(PAUSED_MESSAGE);
    expect((refused as ModelError).status).toBeUndefined();
    // A live call's stream too.
    const streamed = await (async () => {
      for await (const piece of model.stream!([{ role: "user", content: "hi" }])) void piece;
    })().catch((e: unknown) => e);
    expect((streamed as Error).message).toBe(PAUSED_MESSAGE);
    expect(calls.n).toBe(0);
    vi.stubEnv("BOTCHELOR_PAUSE", "");
    expect(await model.complete([{ role: "user", content: "hi" }])).toBe('{"ok":true}');
    expect(calls.n).toBe(1);
  });

  it("a video job never starts while paused", async () => {
    const { fetchImpl, calls } = provider();
    vi.stubEnv("BOTCHELOR_PAUSE", "on");
    const refused = await startVeoClip("k", { name: "Ada", age: 30, appearance: null, pronouns: null } as never, null, fetchImpl).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(PausedError);
    expect(calls.n).toBe(0);
  });

  it("a paused request answers a plain 503, not a server error", async () => {
    const route = handle(async () => {
      assertGenerating();
      return new Response("drawn");
    });
    vi.stubEnv("BOTCHELOR_PAUSE", "1");
    const res = await route(new Request("https://botchelor.com/api/x", { method: "GET" }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "generation_paused", message: PAUSED_MESSAGE });
    vi.stubEnv("BOTCHELOR_PAUSE", "");
    expect(await (await route(new Request("https://botchelor.com/api/x", { method: "GET" }))).text()).toBe("drawn");
  });

  it("guards each picture, video, voice and live-face provider's job start, and never a poll", () => {
    const starts: [string, number][] = [
      ["lib/adult/media.ts", 3],
      ["lib/adult/replicate.ts", 1],
      ["lib/adult/reels.ts", 1],
      ["lib/adult/place-sounds.ts", 1],
      ["lib/image.ts", 1],
      ["lib/video.ts", 1],
      ["lib/voice.ts", 1],
      ["lib/looks-draw.ts", 2],
      ["lib/sets.ts", 1],
      ["lib/studio/pg.ts", 1],
      ["lib/workers-ai.ts", 1],
      ["lib/live-face/musetalk.ts", 1],
      // Two job starts: falRun (waits for the job) and falSubmit (queues it for a later collect, lib/audition-tape.ts).
      ["lib/live-face/renderers.ts", 2],
      ["lib/live-face/simli.ts", 1],
    ];
    for (const [path, n] of starts) expect(readFileSync(path, "utf8").match(/^\s*(if \(.*\) )?assertGenerating\(\);/gm)?.length ?? 0, path).toBe(n);
    expect(readFileSync("lib/adult/reels.ts", "utf8")).toContain('if (path !== "/video/retrieve" && path !== "/video/complete") assertGenerating();');
    expect(readFileSync("lib/live-face/musetalk.ts", "utf8")).toContain('if (path.startsWith("run")) assertGenerating();');
  });
});

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/admin/after-dark/route";
import { setAdultModelForTests } from "@/lib/adult/mode";
import { setWriter } from "@/lib/adult/writer";
import { FALLBACK_WRITER } from "@/lib/adult/writer-config";
import { claimAdmin } from "@/lib/admins";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { sessionCookies } from "@/lib/http";
import { ModelError, openAICompatibleModel, type ChatMessage } from "@/lib/model";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { setSetsFetchForTests } from "@/lib/sets";
import { BASE_URL, newUserCookie, startTestDb, userIdOf } from "./helpers";

// 2026-10-25: GLM-4.6 sent back no text on 5 of 18 steps in six hours, each one an error the owner had to retry.
let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", "a-test-session-secret-that-is-long-enough-0123456789");
  vi.stubEnv("ADULT_MODE", "1");
  setSeasonCastForTests([HOUSE_CHARACTERS[0].id, HOUSE_CHARACTERS[1].id]);
  setSetsFetchForTests(async () => new Response("no", { status: 500 }));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  setAdultModelForTests(null);
  setSeasonCastForTests(null);
  setSetsFetchForTests(null);
});

const [CAST_A, CAST_B] = [HOUSE_CHARACTERS[0].id, HOUSE_CHARACTERS[1].id].sort();
const LINES = JSON.stringify({ lines: [{ who: "a", text: "*leans on the rail* The tide's turning." }, { who: "b", text: "*grins* So are you." }] });
/** A writer that sends back nothing `empties` times (saying why, when `why` is given), then lines. */
function writer(empties: number, why = "") {
  let n = 0;
  setAdultModelForTests({
    complete: async (m: ChatMessage[]) => {
      if (/running recap|factual memory|what a private night left behind/.test(m[0].content)) return "{}";
      if (n++ < empties) throw new ModelError(`model returned no text${why}`);
      return LINES;
    },
  } as never);
}
async function step() {
  const id = userIdOf(newUserCookie());
  await claimAdmin(t.db, id);
  // GLM-4.6 picked, so even the night's first lines are its (a writer left to the default opens on the fast one).
  await setWriter(t.db, id, "z-ai/glm-4.6");
  const cookie = sessionCookies({ userId: id, authenticated: true })[0].split(";")[0];
  return POST(new Request(`${BASE_URL}/api/admin/after-dark`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ a: CAST_A, b: CAST_B }) }));
}
const lastFlags = async () => (await t.db.query<{ flags: Record<string, unknown> }>(`select flags from adult_steps where kind = 'write' order by created_at desc limit 1`)).rows[0].flags;

describe("a writer that sends back nothing", () => {
  it("is asked once more", async () => {
    writer(1);
    const res = await step();
    expect(res.status).toBe(200);
    expect(await lastFlags()).toMatchObject({ empty_text_retry: true });
    expect((await lastFlags()).fell_back_to).toBeUndefined();
    // Their own writer wrote it: nothing to say (#1053).
    expect((await res.json()).writer_note).toBeUndefined();
  });

  it("twice: the fallback writes the step instead of it failing", async () => {
    writer(2);
    const res = await step();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.scene.lines).toHaveLength(2);
    expect(await lastFlags()).toMatchObject({ empty_text_retry: true, fell_back_to: FALLBACK_WRITER });
    // #1053: and the theater says so, rather than leaving the viewer to guess who wrote it.
    expect(body.writer_note).toBe("✍️ GLM-4.6 sent nothing back: DeepSeek V3.1 wrote this one.");
  });

  it("three times: the step fails, saying why", async () => {
    writer(3);
    const res = await step();
    expect(res.status).toBe(409);
    expect((await res.json()).message).toMatch(/no text/);
  });

  // 2026-12-01: GLM-4.6's steps ran out of room ("finish_reason: length"), were asked again, ran out again, and failed 502.
  it("one that ran out of room goes straight to the fallback, not asked again", async () => {
    writer(1, " (finish_reason: length)");
    const res = await step();
    expect(res.status).toBe(200);
    expect((await res.json()).scene.lines).toHaveLength(2);
    const flags = await lastFlags();
    expect(flags).toMatchObject({ ran_out: true, fell_back_to: FALLBACK_WRITER, calls: 2 });
    expect(flags.empty_text_retry).toBeUndefined();
  });

  it("cut off mid-reply, with text but no lines: the fallback writes it", async () => {
    let n = 0;
    setAdultModelForTests({
      complete: async (m: ChatMessage[], o?: { onFinish?: (r: string | null) => void }) => {
        if (/running recap|factual memory|what a private night left behind/.test(m[0].content)) return "{}";
        if (n++ === 0) {
          o?.onFinish?.("length");
          return '{"lines": [{"who": "a", "text": "*leans on';
        }
        o?.onFinish?.("stop");
        return LINES;
      },
    } as never);
    const res = await step();
    expect(res.status).toBe(200);
    expect(await lastFlags()).toMatchObject({ ran_out: true, fell_back_to: FALLBACK_WRITER });
  });

  it("an empty reply asked again that runs out of room: the fallback writes it, not a 502", async () => {
    let n = 0;
    setAdultModelForTests({
      complete: async (m: ChatMessage[]) => {
        if (/running recap|factual memory|what a private night left behind/.test(m[0].content)) return "{}";
        n++;
        if (n === 1) return JSON.stringify({ lines: [] });
        if (n === 2) throw new ModelError("model returned no text (finish_reason: length)");
        return LINES;
      },
    } as never);
    const res = await step();
    expect(res.status).toBe(200);
    expect(await lastFlags()).toMatchObject({ empty_retry: true, ran_out: true, fell_back_to: FALLBACK_WRITER });
  });

  it("the model client says when a reply with text ran out of room", async () => {
    const fetchImpl = (async () => Response.json({ choices: [{ message: { content: "{\"lines\": [" }, finish_reason: "length" }] })) as typeof fetch;
    const m = openAICompatibleModel({ baseUrl: "https://llm.example/v1", apiKey: "placeholder", model: "z-ai/glm-4.6", fetchImpl });
    let finish: string | null = "unset";
    await m.complete([{ role: "user", content: "hi" }], { onFinish: (r) => void (finish = r) });
    expect(finish).toBe("length");
  });

  it("the error says why there was no text", async () => {
    const fetchImpl = (async () => Response.json({ choices: [{ message: { content: "" }, finish_reason: "length" }] })) as typeof fetch;
    const m = openAICompatibleModel({ baseUrl: "https://llm.example/v1", apiKey: "placeholder", model: "z-ai/glm-4.6", fetchImpl });
    await expect(m.complete([{ role: "user", content: "hi" }])).rejects.toThrow("model returned no text (finish_reason: length)");
  });
});

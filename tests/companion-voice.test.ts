import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as openRoute } from "@/app/api/companion/route";
import { DELETE as deleteRoute, GET as viewRoute, POST as actRoute } from "@/app/api/companion/[id]/route";
import { GET as voiceRoute } from "@/app/api/companion/[id]/voice/[messageId]/route";
import { saveAdultSettings } from "@/lib/adult/settings";
import { setCompanionModelForTests } from "@/lib/companion";
import { COMPANION_EXTRAS, extraPrice } from "@/lib/companion-shared";
import { extraState, takeExtra } from "@/lib/companion-extras";
import { forgetUnusedVoices, signedVoiceUrl, voiceLinkValid } from "@/lib/companion-voice";
import { GET as voicePicksRoute } from "@/app/api/voice/route";
import { GET as voiceSampleRoute } from "@/app/api/voice/sample/[id]/route";
import { ExtrasInput, normaliseExtras } from "@/lib/extras";
import { assignJob, saveConnection } from "@/lib/connections";
import { pickedVoice } from "@/lib/voice";
import { setVoiceEnginesForTests } from "@/lib/voice-engines";
import { wavOf } from "@/lib/date-film-wav";
import { VOICE_PICKS, VOICE_SAMPLE_LINE } from "@/lib/voice-picks";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { grantPlan } from "@/lib/paid-plans";
import { sayable, setVoiceFetchForTests, voiceFor } from "@/lib/voice";
import { BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: () => {} }));

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

// Companions P3, voice notes (lib/companion-voice.ts): no live calls here.
let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

const CAST = HOUSE_CHARACTERS[0];
const MP3 = new Uint8Array([73, 68, 51, 4, 0, 0, 1, 2]);
let asked: Any[] = [];
let voiceDown = false;
let replies: string[] = [];

beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("COMPANION_OPEN", "1");
  vi.stubEnv("REPLICATE_API_TOKEN", "");
  asked = [];
  voiceDown = false;
  replies = [];
  setCompanionModelForTests({
    async complete(messages) {
      const system = messages[0]?.content ?? "";
      if (system.startsWith("You check one message")) return `{"risk": false}`;
      if (system.startsWith("You are ")) return JSON.stringify({ messages: [replies.shift() ?? "Tell me *grins* more about it."] });
      return "{}";
    },
  });
  setVoiceFetchForTests(async (input, init) => {
    expect(String(input)).toBe("https://api.venice.ai/api/v1/audio/speech");
    asked.push(JSON.parse(String(init?.body)));
    return voiceDown ? new Response("upstream down", { status: 400 }) : new Response(MP3, { headers: { "content-type": "audio/mpeg" } });
  });
  await saveAdultSettings(t.db, { venice_key: "placeholder-venice" });
});
afterEach(() => {
  vi.useRealTimers();
  setCompanionModelForTests(null);
  setVoiceFetchForTests(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const person = async (opts: { admin?: boolean } = {}) => {
  const id = crypto.randomUUID();
  if (opts.admin) await t.db.query("insert into admins (user_id) values ($1)", [id]);
  return { id, cookie: `${signedInCookie(id)}; bz_adult=1` };
};
const tokens = (userId: string, n: number) =>
  t.db.query(`insert into token_grants (id, user_id, episodes, granted_by) values ($1, $2, $3, 'test')`, [crypto.randomUUID(), userId, n]);
const req = (path: string, body: unknown, cookie?: string, method = "POST") =>
  new Request(BASE_URL + path, { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, ...(method === "GET" || method === "DELETE" ? {} : { body: JSON.stringify(body) }) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
async function thread(cookie: string): Promise<{ id: string; reply: string }> {
  const res = await openRoute(req("/api/companion", { character_id: CAST.id }, cookie));
  const id = ((await res.json()) as Any).thread_id as string;
  const view = ((await (await viewRoute(req(`/api/companion/${id}`, null, cookie, "GET"), ctx(id))).json()) as Any).view;
  return { id, reply: view.messages.findLast((m: Any) => m.role === "character").id };
}
async function voice(cookie: string, id: string, messageId: string, buy?: boolean) {
  const res = await actRoute(req(`/api/companion/${id}`, { action: "voice", message_id: messageId, ...(buy === undefined ? {} : { buy }) }, cookie), ctx(id));
  return { status: res.status, body: (await res.json()) as Any };
}
const spent = async (userId: string) => (await t.db.query<{ used: number }>(`select used from pack_episode_usage where user_id = $1`, [userId])).rows[0]?.used ?? 0;
const credits = async (userId: string) => (await t.db.query<{ credits: number }>(`select credits from companion_credits where user_id = $1 and kind = 'voice'`, [userId])).rows[0]?.credits ?? 0;

describe("voice notes", () => {
  it("shares one voice kit: the character's own Kokoro voice, actions left out", () => {
    expect(sayable("Tell me *grins* more about it.")).toBe("Tell me more about it.");
    expect(voiceFor(CAST)).toMatch(/^a[fm]_/);
  });

  it("shows the price before anything's made, and takes a token for a bundle only when asked to", async () => {
    const me = await person();
    const { id, reply } = await thread(me.cookie);
    // The page's state: no plan, no credits, so the button says the price.
    const s = await extraState(t.db, me.id, "voice");
    expect(extraPrice("voice", s)).toBe(`${COMPANION_EXTRAS.voice.bundle} voice notes for 1 bought date`);
    // Without buy: refused with the price, nothing made.
    const priced = await voice(me.cookie, id, reply);
    expect(priced.status).toBe(402);
    expect(priced.body).toMatchObject({ error: "price", price: { tokens: 1, bundle: COMPANION_EXTRAS.voice.bundle } });
    expect(asked).toHaveLength(0);
    // With buy but no tokens: refused, nothing spent.
    const broke = await voice(me.cookie, id, reply, true);
    expect(broke.status).toBe(402);
    expect(broke.body.error).toBe("needs_tokens");
    expect(asked).toHaveLength(0);
    // With a token: the bundle is bought, this one taken from it.
    await tokens(me.id, 1);
    const made = await voice(me.cookie, id, reply, true);
    expect(made.status).toBe(200);
    expect(made.body.voice.url).toBe(`/api/companion/${id}/voice/${reply}`);
    expect(asked).toEqual([{ model: "tts-kokoro", input: "Tell me more about it.", voice: voiceFor(CAST), response_format: "mp3" }]);
    expect(await spent(me.id)).toBe(1);
    expect(await credits(me.id)).toBe(COMPANION_EXTRAS.voice.bundle - 1);
    expect(made.body.view.messages.find((m: Any) => m.id === reply).voice).toBe(made.body.voice.url);
    expect(made.body.extras.voice.credits).toBe(COMPANION_EXTRAS.voice.bundle - 1);
    // Asking again is free: it's kept.
    const again = await voice(me.cookie, id, reply, true);
    expect(again.body.voice.cached).toBe(true);
    expect(asked).toHaveLength(1);
    expect(await credits(me.id)).toBe(COMPANION_EXTRAS.voice.bundle - 1);
  });

  it("never pays twice for the same words: another reply that says them points at the same file", async () => {
    const me = await person();
    await tokens(me.id, 1);
    replies = ["Same words.", "Same words."];
    const { id } = await thread(me.cookie);
    await actRoute(req(`/api/companion/${id}`, { action: "send", text: "hi" }, me.cookie), ctx(id));
    const view = ((await (await viewRoute(req(`/api/companion/${id}`, null, me.cookie, "GET"), ctx(id))).json()) as Any).view;
    const mine = view.messages.filter((m: Any) => m.role === "character" && m.text === "Same words.");
    expect(mine.length).toBeGreaterThanOrEqual(1);
    const first = await voice(me.cookie, id, mine[0].id, true);
    expect(first.status).toBe(200);
    const other = (await t.db.query<{ id: string }>(`insert into companion_messages (id, thread_id, role, text) values ($1, $2, 'character', 'Same words.') returning id`, [crypto.randomUUID(), id])).rows[0].id;
    const second = await voice(me.cookie, id, other, true);
    expect(second.body.voice.cached).toBe(true);
    expect(asked).toHaveLength(1);
    expect(await credits(me.id)).toBe(COMPANION_EXTRAS.voice.bundle - 1);
  });

  it("never says a stage direction: the voice skips it, the message on screen keeps it", async () => {
    const me = await person();
    await tokens(me.id, 1);
    const { id } = await thread(me.cookie);
    const line = "(slides his phone across the bar) Watch this. [grins] You can ask it anything.";
    const msg = (await t.db.query<{ id: string }>(`insert into companion_messages (id, thread_id, role, text) values ($1, $2, 'character', $3) returning id`, [crypto.randomUUID(), id, line])).rows[0].id;
    const made = await voice(me.cookie, id, msg, true);
    expect(made.status).toBe(200);
    expect(asked.at(-1).input).toBe("Watch this. You can ask it anything.");
    expect(made.body.view.messages.find((m: Any) => m.id === msg).text).toBe(line);
  });

  it("the plan includes 30 a month, counted per person; then the price", async () => {
    vi.useFakeTimers({ now: new Date(), toFake: ["Date"] }); // one day (and month) throughout, even across 00:00 UTC
    const me = await person();
    await grantPlan(t.db, me.id, "companion", "initial", { subscriptionId: "sub_v" });
    const { id, reply } = await thread(me.cookie);
    expect(extraPrice("voice", await extraState(t.db, me.id, "voice"))).toBe("");
    const made = await voice(me.cookie, id, reply);
    expect(made.status).toBe(200);
    expect(made.body.extras.voice.included_left).toBe(COMPANION_EXTRAS.voice.included - 1);
    expect(await spent(me.id)).toBe(0);
    // The month's included ones used up: the price again, never a silent charge.
    const month = `${new Date().toISOString().slice(0, 7)}-01`;
    await t.db.query(`update companion_extras_usage set used = $3 where user_id = $1 and month = $2`, [me.id, month, COMPANION_EXTRAS.voice.included]);
    const ticket = await takeExtra(t.db, me.id, "voice");
    expect(ticket).toMatchObject({ ok: false, error: "price" });
  });

  it("gives everything back when the voice fails, the token for a bundle bought for it too", async () => {
    const me = await person();
    await tokens(me.id, 1);
    const { id, reply } = await thread(me.cookie);
    voiceDown = true;
    const r = await voice(me.cookie, id, reply, true);
    expect(r.status).toBe(409);
    expect(r.body.message).toMatch(/Nothing was taken/);
    expect(await spent(me.id)).toBe(0);
    expect(await credits(me.id)).toBe(0);
    // With credits already: the one taken comes back.
    voiceDown = false;
    await voice(me.cookie, id, reply, true);
    const other = (await t.db.query<{ id: string }>(`insert into companion_messages (id, thread_id, role, text) values ($1, $2, 'character', 'Something new to say.') returning id`, [crypto.randomUUID(), id])).rows[0].id;
    voiceDown = true;
    await voice(me.cookie, id, other, true);
    expect(await credits(me.id)).toBe(COMPANION_EXTRAS.voice.bundle - 1);
    expect(await spent(me.id)).toBe(1);
  });

  it("says a reply to somebody who was hurt as it was written, what it names included, and no other reply that names it", async () => {
    const me = await person();
    await tokens(me.id, 1);
    const { id } = await thread(me.cookie);
    replies = ["He raped you. None of it is your fault."];
    setCompanionModelForTests({
      async complete(messages) {
        return String(messages[0]?.content ?? "").startsWith("You are ") ? JSON.stringify({ hurt: "them", messages: [replies[0]] }) : `{"risk": false}`;
      },
    });
    const res = await actRoute(req(`/api/companion/${id}`, { action: "send", text: "my ex raped me last year" }, me.cookie), ctx(id));
    const reply = ((await res.json()) as Any).view.messages.at(-1);
    expect(reply.text).toBe(replies[0]);
    expect((await voice(me.cookie, id, reply.id, true)).status).toBe(200);
    expect(asked[0].input).toBe(replies[0]);
    await t.db.query(`update companion_messages set painful = false, voice_key = null where id = $1`, [reply.id]);
    expect((await voice(me.cookie, id, reply.id, true)).body.error).toBe("refused");
  });

  it("guests get none (sign in first); a paused thread and the person's own lines are refused", async () => {
    const me = await person();
    const { id, reply } = await thread(me.cookie);
    // No account: asked to sign in, nothing made.
    const anon = await actRoute(req(`/api/companion/${id}`, { action: "voice", message_id: reply }, "bz_adult=1"), ctx(id));
    expect(anon.status).toBe(401);
    expect(((await anon.json()) as Any).error).toBe("sign_in");
    const mineLine = (await t.db.query<{ id: string }>(`select id from companion_messages where thread_id = $1 and role = 'user' limit 1`, [id])).rows[0];
    if (mineLine) expect((await voice(me.cookie, id, mineLine.id, true)).status).toBe(404);
    await t.db.query(`update companion_threads set paused_at = now() where id = $1`, [id]);
    await tokens(me.id, 1);
    expect((await voice(me.cookie, id, reply, true)).status).toBe(409);
    expect(asked).toHaveLength(0);
    expect(await spent(me.id)).toBe(0);
  });

  it("plays only to the thread's owner, or by a signed link; deleting the thread takes the file", async () => {
    const me = await person({ admin: true });
    const { id, reply } = await thread(me.cookie);
    const made = await voice(me.cookie, id, reply);
    expect(made.status).toBe(200);
    expect(await spent(me.id)).toBe(0);
    const play = (cookie?: string, q = "") => voiceRoute(req(`/api/companion/${id}/voice/${reply}${q}`, null, cookie, "GET"), { params: Promise.resolve({ id, messageId: reply }) });
    const mine = await play(me.cookie);
    expect(mine.status).toBe(200);
    expect(mine.headers.get("content-type")).toBe("audio/mpeg");
    expect(mine.headers.get("x-ai-generated")).toBe("true");
    expect(new Uint8Array(await mine.arrayBuffer())).toEqual(MP3);
    const stranger = await person();
    expect((await play(stranger.cookie)).status).toBe(404);
    expect((await play()).status).toBe(404);
    const link = signedVoiceUrl(id, reply, BASE_URL)!;
    const q = link.slice(link.indexOf("?"));
    expect((await play(undefined, q)).status).toBe(200);
    const u = new URL(link);
    expect(voiceLinkValid(id, "someone-else", u.searchParams.get("until"), u.searchParams.get("sig"))).toBe(false);
    expect((await t.db.query(`select 1 from companion_voice`)).rows).toHaveLength(1);
    const del = await deleteRoute(req(`/api/companion/${id}`, null, me.cookie, "DELETE"), ctx(id));
    expect(del.status).toBe(200);
    expect((await t.db.query(`select 1 from companion_voice`)).rows).toHaveLength(0);
  });

  it("over MCP: an agent's voice note is free, a signed link, and read carries it", async () => {
    const ADMIN_KEY = ["voice", "mcp", "admin", "key"].join("-");
    vi.stubEnv("FRONTIER_PASSWORD", ADMIN_KEY);
    const rpc = async (method: string, params: Any = {}, c: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, c);
    const c0: McpContext = { adminKey: ADMIN_KEY };
    await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "voice-test" } }, c0);
    const c: McpContext = { sessionId: c0.issuedSessionId, adminKey: ADMIN_KEY };
    const call = async (args: Any) => (await rpc("tools/call", { name: "companion", arguments: { adult: true, ...args } }, c)).result;
    const opened = (await call({ action: "open", character_id: CAST.id })).structuredContent;
    const said = opened.reply.at(-1);
    const v = await call({ action: "voice", thread_id: opened.thread_id, message_id: said.id });
    expect(v.isError).toBeUndefined();
    expect(v.structuredContent.voice).toMatch(new RegExp(`/api/companion/${opened.thread_id}/voice/${said.id}\\?until=\\d+&sig=`));
    const read = (await call({ action: "read", thread_id: opened.thread_id })).structuredContent;
    expect(read.messages.find((m: Any) => m.id === said.id).voice).toMatch(/sig=/);
    expect((await call({ action: "voice", thread_id: opened.thread_id })).isError).toBe(true);
  });
});

// The voice picker (lib/voice-picks.ts, 2026-11-28): an owner picks one of the stock Inworld voices; off unless VOICE_PICKER=1.
describe("picked voices", () => {
  const pick = (id: string) => t.db.query(`update characters set extras = coalesce(extras, '{}'::jsonb) || jsonb_build_object('voice', $2::text) where id = $1`, [CAST.id, id]);

  it("takes only a listed voice, and leaves out the childlike and theatrical ones", () => {
    expect(normaliseExtras(ExtrasInput.parse({ voice: "ashley" })).voice).toBe("ashley");
    expect(ExtrasInput.safeParse({ voice: "pixie" }).success).toBe(false);
    expect(ExtrasInput.safeParse({ voice: "someone-real" }).success).toBe(false);
    expect(VOICE_PICKS.map((p) => p.name)).not.toContain("Pixie");
    expect(VOICE_PICKS.map((p) => p.name)).not.toContain("Hades");
  });

  it("does nothing while VOICE_PICKER is off: the default voice, no picker, no samples", async () => {
    expect(pickedVoice({ extras: { voice: "ashley" } })).toBeNull();
    expect(await (await voicePicksRoute()).json()).toEqual({ on: false, picks: [] });
    expect((await voiceSampleRoute(new Request(`${BASE_URL}/api/voice/sample/ashley`), { params: Promise.resolve({ id: "ashley" }) })).status).toBe(404);
    await pick("ashley");
    const me = await person({ admin: true });
    const { id, reply } = await thread(me.cookie);
    expect((await voice(me.cookie, id, reply)).status).toBe(200);
    expect(asked.at(-1)).toMatchObject({ model: "tts-kokoro", voice: voiceFor(CAST) });
  });

  it("with it on, a voice note is said in the picked voice, kept apart from the default one", async () => {
    vi.stubEnv("VOICE_PICKER", "1");
    expect(pickedVoice({ extras: { voice: "ashley" } })).toBe("inworld:Ashley");
    expect(pickedVoice({ extras: { voice: "pixie" } })).toBeNull();
    await pick("theodore");
    const me = await person({ admin: true });
    const { id, reply } = await thread(me.cookie);
    expect((await voice(me.cookie, id, reply)).status).toBe(200);
    expect(asked.at(-1)).toEqual({ model: "tts-inworld-1-5-max", input: "Tell me more about it.", voice: "Theodore", response_format: "wav" });
    expect((await t.db.query<{ voice: string }>(`select voice from companion_voice`)).rows.map((r) => r.voice)).toEqual(["inworld:Theodore"]);
  });

  it("lists the picks and plays each sample, made once on Venice and never swept away", async () => {
    vi.stubEnv("VOICE_PICKER", "1");
    const listed = (await (await voicePicksRoute()).json()) as Any;
    expect(listed.on).toBe(true);
    expect(listed.picks).toHaveLength(VOICE_PICKS.filter((p) => p.engine === "inworld").length);
    const play = (id: string) => voiceSampleRoute(new Request(`${BASE_URL}/api/voice/sample/${id}`), { params: Promise.resolve({ id }) });
    const first = await play("olivia");
    expect(first.status).toBe(200);
    expect(first.headers.get("x-ai-generated")).toBe("true");
    expect(asked).toEqual([{ model: "tts-inworld-1-5-max", input: VOICE_SAMPLE_LINE, voice: "Olivia", response_format: "wav" }]);
    expect((await play("olivia")).status).toBe(200);
    expect(asked).toHaveLength(1);
    expect((await play("pixie")).status).toBe(404);
    await forgetUnusedVoices(t.db);
    expect((await t.db.query(`select 1 from companion_voice where key like 'sample:%'`)).rows).toHaveLength(1);
  });
});

// Caramel-2 and Gemini voices (lib/voice-engines.ts, 2026-12-21): two more engines in the same picker, each off until
// switched on, a note said in the default voice when its engine can't say it, and Gemini on the owner's own Google key.
describe("Caramel-2 and Gemini voices", () => {
  const WAV = wavOf(new Uint8Array(480), 48_000);
  const pick = (id: string) => t.db.query(`update characters set extras = coalesce(extras, '{}'::jsonb) || jsonb_build_object('voice', $2::text) where id = $1`, [CAST.id, id]);
  let caramel: { url: string; auth: string | null; body: Any }[] = [];
  let caramelDown = false;
  let sockets: { url: string; key: string | undefined; sent: Any[] }[] = [];
  /** A stand-in for Gemini's live socket: answers setup, then one turn of 24 kHz PCM. */
  class FakeSocket {
    binaryType = "blob";
    onopen: ((ev: unknown) => void) | null = null;
    onmessage: ((ev: { data: unknown }) => void) | null = null;
    onerror: ((ev: unknown) => void) | null = null;
    onclose: ((ev: { code?: number; reason?: string }) => void) | null = null;
    seen: { url: string; key: string | undefined; sent: Any[] };
    constructor(url: string, init?: { headers?: Record<string, string> }) {
      this.seen = { url, key: init?.headers?.["x-goog-api-key"], sent: [] };
      sockets.push(this.seen);
      setTimeout(() => this.onopen?.({}), 0);
    }
    send(data: string) {
      const m = JSON.parse(data);
      this.seen.sent.push(m);
      const say = (x: unknown) => setTimeout(() => this.onmessage?.({ data: new TextEncoder().encode(JSON.stringify(x)).buffer }), 0);
      if (m.setup) say({ setupComplete: {} });
      if (m.clientContent) {
        say({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: "audio/pcm;rate=24000", data: Buffer.alloc(960).toString("base64") } }] } } });
        say({ serverContent: { turnComplete: true } });
      }
    }
    close() {}
  }

  beforeEach(() => {
    caramel = [];
    caramelDown = false;
    sockets = [];
    vi.stubEnv("VOICE_PICKER", "1");
    vi.stubEnv("KEY_ENCRYPTION_SECRET", "k".repeat(48));
    setVoiceEnginesForTests({
      fetch: async (input, init) => {
        caramel.push({ url: String(input), auth: new Headers(init?.headers).get("authorization"), body: JSON.parse(String(init?.body)) });
        return caramelDown ? new Response("asleep", { status: 503 }) : new Response(new Uint8Array(WAV), { headers: { "content-type": "audio/wav" } });
      },
      socket: FakeSocket as Any,
    });
  });
  afterEach(() => setVoiceEnginesForTests({ fetch: null, socket: null }));

  it("offers each engine only while it's on, and keeps a pick of one that's off unused", async () => {
    expect(pickedVoice({ extras: { voice: "caramel_female" } })).toBeNull();
    expect(pickedVoice({ extras: { voice: "gemini_kore" } })).toBeNull();
    let listed = (await (await voicePicksRoute()).json()) as Any;
    expect(new Set(listed.picks.map((p: Any) => p.engine))).toEqual(new Set(["inworld"]));
    vi.stubEnv("VOICE_CARAMEL_URL", "https://caramel.example.test/");
    vi.stubEnv("VOICE_GEMINI", "own");
    expect(pickedVoice({ extras: { voice: "caramel_female" } })).toBe("caramel:caramel-2-female");
    expect(pickedVoice({ extras: { voice: "gemini_kore" } })).toBe("gemini:Kore");
    // After Dark's voiced lines take Venice's picks only (Google's terms bar sexual content; Caramel is on the Mac).
    expect(pickedVoice({ extras: { voice: "gemini_kore" } }, process.env, ["inworld"])).toBeNull();
    expect(pickedVoice({ extras: { voice: "ashley" } }, process.env, ["inworld"])).toBe("inworld:Ashley");
    listed = (await (await voicePicksRoute()).json()) as Any;
    expect(listed.picks).toHaveLength(VOICE_PICKS.length);
    expect(listed.own_key).toEqual(["gemini"]);
    expect(normaliseExtras(ExtrasInput.parse({ voice: "gemini_kore" })).voice).toBe("gemini_kore");
  });

  it("says a Caramel voice note on the Mac's server", async () => {
    vi.stubEnv("VOICE_CARAMEL_URL", "https://caramel.example.test");
    vi.stubEnv("VOICE_CARAMEL_TOKEN", "caramel-token");
    await pick("caramel_female");
    const me = await person({ admin: true });
    const { id, reply } = await thread(me.cookie);
    const res = await voice(me.cookie, id, reply);
    expect(res.status).toBe(200);
    expect(caramel).toEqual([
      { url: "https://caramel.example.test/speak", auth: "Bearer caramel-token", body: { text: "Tell me more about it.", voice: "caramel-2-female", style: "normal" } },
    ]);
    expect(asked).toHaveLength(0);
    expect((await t.db.query(`select voice, provider, mime from companion_voice`)).rows).toEqual([{ voice: "caramel:caramel-2-female", provider: "caramel", mime: "audio/wav" }]);
  });

  it("says it in the default voice when the Mac doesn't answer, and kept as that", async () => {
    vi.stubEnv("VOICE_CARAMEL_URL", "https://caramel.example.test");
    caramelDown = true;
    await pick("caramel_male");
    const me = await person({ admin: true });
    const { id, reply } = await thread(me.cookie);
    expect((await voice(me.cookie, id, reply)).status).toBe(200);
    expect(caramel).toHaveLength(1);
    expect(asked.at(-1)).toMatchObject({ model: "tts-kokoro", voice: voiceFor(CAST) });
    expect((await t.db.query<{ voice: string }>(`select voice from companion_voice`)).rows.map((r) => r.voice)).toEqual([voiceFor(CAST)]);
  });

  it("says a Gemini voice note on the owner's own Google key, taking none of their voice notes", async () => {
    vi.stubEnv("VOICE_GEMINI", "own");
    await pick("gemini_kore");
    const me = await person();
    await t.db.query(`insert into accounts (user_id, google_sub, email) values ($1, $2, $3)`, [me.id, `g-${me.id}`, `${me.id}@example.com`]);
    await saveConnection(t.db, me.id, "google", "AIza-own-key-1234");
    await assignJob(t.db, me.id, "voice", "google", null);
    const { id, reply } = await thread(me.cookie);
    const res = await voice(me.cookie, id, reply);
    // No plan, no credits and no tokens: a note on the show's voices would be refused with its price (402).
    expect(res.status).toBe(200);
    expect(await credits(me.id)).toBe(0);
    expect(sockets).toHaveLength(1);
    expect(sockets[0].url).toBe("wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent");
    expect(sockets[0].key).toBe("AIza-own-key-1234");
    expect(sockets[0].sent[0].setup).toMatchObject({
      model: "models/gemini-live-1",
      generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } } },
    });
    expect(sockets[0].sent[1]).toEqual({ clientContent: { turns: [{ role: "user", parts: [{ text: "Tell me more about it." }] }], turnComplete: true } });
    expect(asked).toHaveLength(0);
    const kept = (await t.db.query<{ voice: string; provider: string; mime: string }>(`select voice, provider, mime from companion_voice`)).rows;
    expect(kept).toEqual([{ voice: "gemini:Kore", provider: "gemini", mime: "audio/wav" }]);
  });

  it("without a key of their own (VOICE_GEMINI=own), a Gemini pick is said in the default voice; with 1, on the house key", async () => {
    vi.stubEnv("VOICE_GEMINI", "own");
    vi.stubEnv("GOOGLE_API_KEY", "AIza-house-key");
    await pick("gemini_puck");
    const me = await person({ admin: true });
    const { id, reply } = await thread(me.cookie);
    expect((await voice(me.cookie, id, reply)).status).toBe(200);
    expect(sockets).toHaveLength(0);
    expect(asked.at(-1)).toMatchObject({ model: "tts-kokoro", voice: voiceFor(CAST) });
    vi.stubEnv("VOICE_GEMINI", "1");
    const other = await person({ admin: true });
    const second = await thread(other.cookie);
    await t.db.query(`update companion_messages set voice_key = null where id = $1`, [second.reply]);
    await t.db.query(`delete from companion_voice`);
    expect((await voice(other.cookie, second.id, second.reply)).status).toBe(200);
    expect(sockets.at(-1)?.key).toBe("AIza-house-key");
    expect(sockets.at(-1)?.sent[0].setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe("Puck");
  });

  it("plays each engine's samples on that engine, the Gemini ones on the house key", async () => {
    vi.stubEnv("VOICE_CARAMEL_URL", "https://caramel.example.test");
    vi.stubEnv("VOICE_GEMINI", "own");
    vi.stubEnv("GOOGLE_API_KEY", "AIza-house-key");
    const play = (id: string) => voiceSampleRoute(new Request(`${BASE_URL}/api/voice/sample/${id}`), { params: Promise.resolve({ id }) });
    expect((await play("caramel_male")).status).toBe(200);
    expect(caramel.at(-1)?.body).toEqual({ text: VOICE_SAMPLE_LINE, voice: "caramel-2-male", style: "normal" });
    expect((await play("gemini_sulafat")).status).toBe(200);
    expect(sockets.at(-1)?.sent[1].clientContent.turns[0].parts[0].text).toBe(VOICE_SAMPLE_LINE);
    expect(asked).toHaveLength(0);
    expect((await t.db.query(`select provider from companion_voice where key like 'sample:%' order by provider`)).rows.map((r: Any) => r.provider)).toEqual(["caramel", "gemini"]);
  });
});

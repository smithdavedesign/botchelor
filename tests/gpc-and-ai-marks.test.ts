// Global Privacy Control as a no to the research-partner licence (lib/gpc.ts, lib/ml-consent.ts honourGpc), and the
// "AI-generated" mark on sound files and on the text the site hands over (lib/ai-mark.ts markAiAudio, AI_TEXT_MARK).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as meRoute from "@/app/api/me/route";
import * as consentRoute from "@/app/api/me/ml-consent/route";
import * as partnerRoute from "@/app/api/me/partner-consent/route";
import { exportAccount } from "@/lib/account";
import { exportAdultProfile } from "@/lib/adult/profile-data";
import { AI_CREDIT, AI_TEXT_MARK, audioKind, DIGITAL_SOURCE_TYPE, hasAiMark, markAiAudio } from "@/lib/ai-mark";
import { registerAccount } from "@/lib/auth";
import { gpcOn } from "@/lib/gpc";
import { getMlConsent, setPartnerConsent } from "@/lib/ml-consent";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { AI_GENERATED_META } from "@/lib/mcp/dispatcher";
import { BASE_URL, newUserCookie, signedInCookie, startTestDb, TEST_SESSION_SECRET, userIdOf } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

let n = 0;
async function account(): Promise<string> {
  const userId = userIdOf(newUserCookie());
  await registerAccount(t.db, userId, `gpc${++n}${Math.floor(Math.random() * 1e6)}`, ["a", "good", "password"].join("-"));
  return userId;
}
const GPC = { "sec-gpc": "1" };
const req = (path: string, method: string, cookie: string, headers: Record<string, string> = {}) =>
  new Request(`${BASE_URL}${path}`, { method, headers: { cookie, ...headers } });

describe("Global Privacy Control", () => {
  it("is read from Sec-GPC: 1 only", () => {
    expect(gpcOn(new Headers(GPC))).toBe(true);
    expect(gpcOn(new Headers({ "sec-gpc": "0" }))).toBe(false);
    expect(gpcOn(new Headers())).toBe(false);
  });

  it("turns an account's research-partner opt-in off, says so, and leaves training as chosen", async () => {
    const user = await account();
    await setPartnerConsent(t.db, user, true);
    const cookie = signedInCookie(user);
    // Without the signal, nothing changes.
    expect((await (await consentRoute.GET(req("/api/me/ml-consent", "GET", cookie))).json()).partners.granted).toBe(true);
    const seen = await (await consentRoute.GET(req("/api/me/ml-consent", "GET", cookie, GPC))).json();
    expect(seen.gpc).toBe(true);
    expect(seen.partners.granted).toBe(false);
    expect((await getMlConsent(t.db, user)).partners.granted).toBe(false);
    const history = await t.db.query<{ value: { via?: string; scope?: string; granted?: boolean } }>(`select value from choice_history where user_id = $1 and kind = 'ml_consent' order by id`, [user]);
    expect(history.rows.at(-1)?.value).toMatchObject({ scope: "partners", granted: false, via: "gpc" });
  });

  it("refuses a new opt-in while the browser sends it, and takes one without it", async () => {
    const user = await account();
    const cookie = signedInCookie(user);
    const refused = await partnerRoute.POST(req("/api/me/partner-consent", "POST", cookie, GPC));
    expect(refused.status).toBe(409);
    expect((await refused.json()).error).toBe("gpc_on");
    expect((await getMlConsent(t.db, user)).partners.granted).toBe(false);
    expect((await partnerRoute.POST(req("/api/me/partner-consent", "POST", cookie))).status).toBe(200);
    expect((await getMlConsent(t.db, user)).partners.granted).toBe(true);
  });

  it("is honoured on /api/me too, which signed-in pages call", async () => {
    const user = await account();
    await setPartnerConsent(t.db, user, true);
    expect((await meRoute.GET(req("/api/me", "GET", signedInCookie(user), GPC))).status).toBe(200);
    expect((await getMlConsent(t.db, user)).partners.granted).toBe(false);
  });
});

/** A canonical 44-byte-header PCM WAV with `samples` 16-bit mono samples; `size` overrides the data chunk's size. */
function wav(samples: number, size?: number): Buffer {
  const data = Buffer.alloc(samples * 2, 7);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0, "latin1");
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVEfmt ", 8, "latin1");
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(24000, 24);
  h.writeUInt32LE(48000, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36, "latin1");
  h.writeUInt32LE(size ?? data.length, 40);
  return Buffer.concat([h, data]);
}
const chunks = (b: Buffer) => {
  const out: { id: string; size: number; at: number }[] = [];
  for (let at = 12; at + 8 <= b.length; ) {
    const size = b.readUInt32LE(at + 4);
    out.push({ id: b.toString("latin1", at, at + 4), size, at });
    at += 8 + size + (size % 2);
  }
  return out;
};

describe("the AI-generated mark in sound files", () => {
  it("writes an INFO comment and the XMP packet into a WAV, after its sound, with the sizes right", () => {
    const before = wav(1000);
    const after = markAiAudio(before);
    expect(audioKind(after)).toBe("wav");
    expect(after.readUInt32LE(4)).toBe(after.length - 8);
    const c = chunks(after);
    expect(c.map((x) => x.id)).toEqual(["fmt ", "data", "LIST", "_PMX"]);
    // The sound itself is byte for byte what it was.
    expect(after.subarray(0, before.length).equals(before.subarray(0, before.length)) || after.subarray(44, 2044).equals(before.subarray(44))).toBe(true);
    expect(after.toString("latin1")).toContain(AI_CREDIT);
    expect(after.toString("utf8")).toContain(DIGITAL_SOURCE_TYPE);
    expect(c.at(-1)!.at + 8 + c.at(-1)!.size + (c.at(-1)!.size % 2)).toBe(after.length);
    // Twice is once.
    expect(markAiAudio(after)).toBe(after);
  });

  it("gives a streamed WAV (data size 0 or 0xFFFFFFFF) its real size first, so the mark isn't heard as sound", () => {
    for (const size of [0, 0xffffffff]) {
      const after = markAiAudio(wav(500, size));
      const data = chunks(after).find((x) => x.id === "data")!;
      expect(data.size).toBe(1000);
      expect(hasAiMark(after)).toBe(true);
    }
  });

  it("puts ID3 frames in front of an MP3, or into its own ID3 tag", () => {
    const frame = Buffer.from([0xff, 0xfb, 0x90, 0x64, ...Array(200).fill(0)]);
    const marked = markAiAudio(frame);
    expect(marked.toString("latin1", 0, 3)).toBe("ID3");
    expect(marked.toString("latin1")).toContain("AI_GENERATED");
    expect(marked.toString("latin1")).toContain(DIGITAL_SOURCE_TYPE);
    expect(marked.subarray(marked.length - frame.length).equals(frame)).toBe(true);
    const size = (b: Buffer) => (b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9];
    expect(10 + size(marked) + frame.length).toBe(marked.length);
    // An MP3 with its own ID3v2.4 tag: our frames join it, its size grows by theirs, the old frames stay.
    const own = Buffer.concat([Buffer.from("ID3", "latin1"), Buffer.from([4, 0, 0, 0, 0, 0, 11]), Buffer.from("TIT2", "latin1"), Buffer.from([0, 0, 0, 1, 0, 0, 0x41]), frame]);
    const joined = markAiAudio(own);
    expect(joined.toString("latin1", 0, 4)).toBe("ID3\u0004");
    expect(joined.toString("latin1")).toContain("TIT2");
    expect(10 + size(joined) + frame.length).toBe(joined.length);
    expect(markAiAudio(joined)).toBe(joined);
  });

  it("leaves anything else as it was", () => {
    const other = Buffer.from("OggS not a wav");
    expect(markAiAudio(other)).toBe(other);
    expect(markAiAudio(Buffer.from("RIFF\u0000\u0000\u0000\u0000WAVEjunk"))).toEqual(Buffer.from("RIFF\u0000\u0000\u0000\u0000WAVEjunk"));
  });
});

describe("the AI-generated mark on text handed over", () => {
  it("is in the account export and After Dark's download", async () => {
    const user = await account();
    expect(await exportAccount(t.db, user)).toMatchObject(AI_TEXT_MARK);
    expect(await exportAdultProfile(t.db, user)).toMatchObject({ ai_generated: true });
  });

  it("is in the _meta of an MCP reply that worked, and not on a refusal", async () => {
    const ctx: McpContext = {};
    await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "ai-mark-test" } } }, ctx);
    const session: McpContext = { sessionId: ctx.issuedSessionId };
    const call = async (name: string, args: Record<string, unknown>) =>
      ((await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, session)) as { result: Record<string, unknown> }).result;
    const ok = await call("my_status", {});
    expect(ok.isError).toBeUndefined();
    expect((ok._meta as Record<string, unknown>)[AI_GENERATED_META]).toBe(true);
    expect(AI_GENERATED_META).toBe("botchelor/ai_generated");
    const refused = await call("get_character", { character_id: "no-such-character" });
    expect(refused.isError).toBe(true);
    expect(((refused._meta ?? {}) as Record<string, unknown>)[AI_GENERATED_META]).toBeUndefined();
  });
});

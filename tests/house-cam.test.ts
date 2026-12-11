// The house cam (lib/house-cam.ts, scripts/house-cam/stream.mjs, 2026-12-11): what the show hands the stream (aired
// house-cast dates, lines only, never an ending), where the house page links it, and the Mac script's pure parts.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, has: () => false, getAll: () => [] }),
  headers: async () => new Headers(),
}));

import { GET as feedRoute } from "@/app/api/house-cam/route";
import { HOUSE_CAM_DATES, houseCamDates, houseCamFeed, houseCamUrl } from "@/lib/house-cam";
import { seasonWindow } from "@/lib/season-window";
import { CAM_RATE, camVoices, ffmpegArgs, ingestUrl, lineSeconds, redact, SAMPLE_FEED, stageState, wavPcm } from "../scripts/house-cam/stream.mjs";
import { startTestDb } from "./helpers";

const [RAFE, JUNIPER, DEX, MARISOL] = ["house-rafe", "house-juniper", "house-dex", "house-marisol"];
const LINES = ["So you review fountains?", "Only the ones that deserve it.", "And this one?", "A four. It's trying too hard.", "Harsh.", "Fair."].map((dialogue, i) => ({ side: i % 2 ? "b" : "a", act: 0, dialogue, action: i === 0 ? "leans on the railing" : "", emotion: "curious", interest: 0.6 }));

describe("what the show hands the stream", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
  });

  // Ten days into the running season, so a date a few days back is still this season's.
  const start = seasonWindow(new Date()).start;
  const now = new Date(start.getTime() + 10 * 86_400_000);
  type Extra = { visibility?: string; revealed?: boolean; lines?: unknown[]; ending?: string };
  async function date(a: string, b: string, day: number, extra: Extra = {}) {
    const id = crypto.randomUUID();
    const at = new Date(start.getTime() + day * 86_400_000 + 60_000).toISOString();
    await t.db.query(
      `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, status, ending, visibility, created_at, revealed_at, transcript, setup)
       values ($1, 'test-booker', $2, $3, 'A fountain', '[]', '[]', 'It rains.', 'They share an umbrella.', 'ready', $4, $5, $6, $7, $8::jsonb, $9::jsonb)`,
      [id, a, b, extra.ending ?? "disaster", extra.visibility ?? "public", at, extra.revealed === false ? null : at, JSON.stringify(extra.lines ?? LINES), JSON.stringify({ venue: "the fountain" })],
    );
    return id;
  }

  it("gives the latest aired house-cast dates, newest first, with their lines and never how they ended", async () => {
    const older = await date(RAFE, JUNIPER, 2);
    const newer = await date(MARISOL, DEX, 5, { ending: "second_date" });
    await date(RAFE, DEX, 6, { revealed: false });
    await date(JUNIPER, DEX, 7, { visibility: "private" });
    await date(RAFE, MARISOL, 8, { lines: LINES.slice(0, 2) });
    await date(JUNIPER, MARISOL, 12);
    const feed = await houseCamFeed(t.db, now);
    expect(feed.dates.map((d) => d.id)).toEqual([newer, older]);
    const [first] = feed.dates;
    expect(first.a.name).toBe("Marisol");
    expect(first.b).toMatchObject({ id: DEX, name: "Dex", pronouns: "he/him" });
    expect(first.place).toBe("the fountain");
    expect(first.url).toMatch(new RegExp(`/episodes/${newer}$`));
    expect(first.lines[0]).toEqual({ side: "a", text: "So you review fountains?", action: "leans on the railing" });
    expect(first.lines).toHaveLength(LINES.length);
    expect(feed.notice).toContain("fictional adult");
    const all = JSON.stringify(feed);
    for (const word of ["ending", "second_date", "disaster", "dealbreaker", "interest", "emotion"]) expect(all, word).not.toContain(word);
  });

  it("plays a handful at most, and the route serves the same thing to everyone for a few minutes", async () => {
    for (let i = 0; i < HOUSE_CAM_DATES + 3; i++) await date(RAFE, JUNIPER, 1 + i * 0.5);
    expect(await houseCamDates(t.db, now)).toHaveLength(HOUSE_CAM_DATES);
    const res = await feedRoute(new Request("http://localhost/api/house-cam"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("s-maxage=300");
    const body = await res.json();
    expect(Array.isArray(body.dates)).toBe(true);
    expect(body.site).toBeTruthy();
  });
});

describe("where the house page links the stream", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  it("links it only when an https address is set", () => {
    expect(houseCamUrl({})).toBeNull();
    expect(houseCamUrl({ HOUSE_CAM_URL: "http://example.com/live" })).toBeNull();
    expect(houseCamUrl({ HOUSE_CAM_URL: "not a link" })).toBeNull();
    expect(houseCamUrl({ HOUSE_CAM_URL: " https://www.youtube.com/@botchelor/live " })).toBe("https://www.youtube.com/@botchelor/live");
  });
});

describe("the Mac script's pure parts", () => {
  const [date] = SAMPLE_FEED.dates;

  it("gives a date's two different voices by their pronouns, from the ones the Mac has", () => {
    const installed = ["Samantha", "Daniel", "Karen", "Fred"];
    const v = camVoices(date.a, date.b, installed);
    expect(v).toEqual({ a: "Daniel", b: expect.stringMatching(/^(Samantha|Karen)$/) });
    const same = camVoices(date.b, { ...date.b, id: "house-other" }, ["Samantha", "Karen"]);
    expect(same.a).not.toBe(same.b);
    expect(camVoices(date.a, date.b, [])).toEqual({ a: null, b: null });
  });

  it("types a line out over the time it takes to say, and shows what they do once it's said", () => {
    const step = { kind: "line" as const, date, i: 0, seconds: 4 };
    const half = stageState(SAMPLE_FEED, step, 2);
    expect(half).toMatchObject({ mode: "date", side: "a", where: "Rafe and Juniper · A bar with one working lamp", action: "" });
    expect(half.shown).toBe(date.lines[0].text.slice(0, Math.ceil(date.lines[0].text.length / 2)));
    const done = stageState(SAMPLE_FEED, step, 9);
    expect(done.shown).toBe(date.lines[0].text);
    expect(done.action).toBe(date.lines[0].action);
    expect(stageState(SAMPLE_FEED, { kind: "intro", date })).toMatchObject({ mode: "date", side: null, shown: "" });
    expect(lineSeconds("Hi.")).toBe(2.5);
    expect(lineSeconds("x".repeat(150))).toBe(10);
    expect(lineSeconds("x".repeat(900))).toBe(14);
  });

  it("ends a date on a question, never its ending, and shows a vote only while it's open", () => {
    const outro = stageState(SAMPLE_FEED, { kind: "outro", date });
    expect(outro).toMatchObject({ mode: "card", head: "How did it end?" });
    expect(outro.text).toContain("botchelor.com");
    expect(outro.vote).toBe("New dates every day. Watch free at botchelor.com");
    const now = Date.now();
    const voting = { ...SAMPLE_FEED, vote: { question: "Who goes home on Sunday?", url: "https://botchelor.com/vote", closes_at: new Date(now + 2 * 86_400_000).toISOString() } };
    expect(stageState(voting, { kind: "quiet" }, 0, now).vote).toBe("Vote now: Who goes home on Sunday? botchelor.com/vote");
    expect(stageState(voting, { kind: "quiet" }, 0, now + 3 * 86_400_000).vote).toContain("New dates every day");
    expect(stageState(voting, { kind: "quiet" }, 0, now)).toMatchObject({ mode: "card", head: "The house is quiet" });
  });

  it("reads the sound out of a WAV file and nothing out of anything else", () => {
    const pcm = Buffer.from([1, 0, 2, 0, 3, 0, 4, 0]);
    const head = Buffer.alloc(44);
    head.write("RIFF", 0, "latin1");
    head.writeUInt32LE(36 + pcm.length, 4);
    head.write("WAVEfmt ", 8, "latin1");
    head.writeUInt32LE(16, 16);
    head.write("data", 36, "latin1");
    head.writeUInt32LE(pcm.length, 40);
    expect(wavPcm(Buffer.concat([head, pcm]))).toEqual(pcm);
    expect(wavPcm(Buffer.from("not a wav file at all, only words that run on for a while"))).toBeNull();
  });

  it("sends the stream where it's told, and never shows the key", () => {
    expect(ingestUrl(undefined, "abc-123")).toBe("rtmp://a.rtmp.youtube.com/live2/abc-123");
    expect(ingestUrl("twitch", "abc-123")).toBe("rtmp://live.twitch.tv/app/abc-123");
    expect(ingestUrl("rtmps://example.test/live/", "abc-123")).toBe("rtmps://example.test/live/abc-123");
    expect(ingestUrl("youtube", null)).toBeNull();
    expect(ingestUrl("somewhere", "abc-123")).toBeNull();
    const live = ffmpegArgs({ fps: 6, out: "rtmp://a.rtmp.youtube.com/live2/abc-123", live: true });
    expect(live.slice(-3)).toEqual(["-f", "flv", "rtmp://a.rtmp.youtube.com/live2/abc-123"]);
    expect(live).toContain("h264_videotoolbox");
    expect(live.join(" ")).toContain(`-ar ${CAM_RATE} -ac 1 -i pipe:3`);
    expect(ffmpegArgs({ fps: 6, out: "/tmp/test.mp4", live: false, mac: false })).toContain("libx264");
    expect(redact("Failed to open rtmp://a.rtmp.youtube.com/live2/abc-123", "abc-123")).toBe("Failed to open rtmp://a.rtmp.youtube.com/live2/<key>");
  });
});

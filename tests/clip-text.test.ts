import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { GET as storyGet } from "@/app/api/story/route";
import { GET as textGet } from "@/app/text/[who]/route";
import { clipLead, clipSource, cleanWho, textLanding, textPath, textSlug, whoCandidates } from "@/lib/clip-text";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { cliffCaption, cliffhangerEdl } from "../scripts/clips/cliffhanger.mjs";
import { LEAD_SCORE, pickClip } from "../scripts/clips/daily-clip.mjs";
import { autoEdl, dailyCaption } from "../scripts/clips/daily-episode.mjs";
import { textCardUrl, textLine, textTarget, textSlug as scriptSlug } from "../scripts/clips/text-link.mjs";
import { BASE_URL, startTestDb } from "./helpers";

// 2026-12-08 (Dave: use the show as bait for the Companion): the daily short prefers the season lead's dates and ends
// on someone you can text, at a short address (botchelor.com/text/teo) that lands on their page, tagged.

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
afterEach(() => {
  setSeasonCastForTests(null);
  delete process.env.COMPANION_OPEN;
});

const teo = { id: "house-teo", name: "Teo Brandt", house: true };
const ines = { id: "u-ines", name: "Ines Marlow", house: false };
const lines = (n: number) => Array.from({ length: n }, (_, i) => ({ side: i % 2 ? "b" : "a", dialogue: `Line number ${i + 1}, said out loud.` }));
const date = (id: string, characters: { id: string; name: string; house: boolean }[], extra: Record<string, unknown> = {}) => ({
  id,
  revealed: true,
  ending: "friends",
  best_line: null,
  transcript: lines(10),
  characters,
  ...extra,
});

describe("the short address", () => {
  it("drops a house character's prefix and keeps any other id", () => {
    expect(textSlug("house-teo")).toBe("teo");
    expect(scriptSlug("house-teo")).toBe("teo");
    expect(textSlug("9f1c-abc")).toBe("9f1c-abc");
    expect(textPath("house-teo")).toBe("/text/teo");
    expect(whoCandidates("teo")).toEqual(["house-teo", "teo"]);
    expect(whoCandidates("house-teo")).toEqual(["house-teo"]);
  });

  it("takes only a plain tail and a known channel", () => {
    expect(cleanWho("Teo")).toBe("teo");
    expect(cleanWho("../admin")).toBeNull();
    expect(cleanWho("%E0%A4%A")).toBeNull();
    expect(clipSource("YouTube")).toBe("youtube");
    expect(clipSource("evil.com")).toBe("clip");
    expect(textLanding("house-teo", { who: "teo", source: "clip", season: "2026-12-01" })).toBe(
      "/characters/house-teo?utm_source=clip&utm_medium=video&utm_campaign=season-2026-12-01&utm_content=teo&text=1",
    );
    expect(textLanding(null, { who: null, source: "tiktok", season: "2026-12-01" })).toBe("/characters?utm_source=tiktok&utm_medium=video&utm_campaign=season-2026-12-01");
  });

  it("goes to the house character's page, tagged, and to the cast for a name nobody has", async () => {
    const res = await textGet(new Request(`${BASE_URL}/text/teo?s=youtube`), { params: Promise.resolve({ who: "teo" }) });
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toMatch(/^\/characters\/house-teo\?utm_source=youtube&utm_medium=video&utm_campaign=season-\d{4}-\d{2}-\d{2}&utm_content=teo&text=1$/);
    const none = await textGet(new Request(`${BASE_URL}/text/nobody-here`), { params: Promise.resolve({ who: "nobody-here" }) });
    expect(none.headers.get("location")).toMatch(/^\/characters\?utm_source=clip/);
  });

  it("never resolves a private character", async () => {
    await t.db.query(`update characters set visibility = 'private' where id = 'house-teo'`);
    try {
      const res = await textGet(new Request(`${BASE_URL}/text/teo`), { params: Promise.resolve({ who: "teo" }) });
      expect(res.headers.get("location")).toMatch(/^\/characters\?/);
    } finally {
      await t.db.query(`update characters set visibility = 'public' where id = 'house-teo'`);
    }
  });
});

describe("the season's lead for the clips", () => {
  it("is null without a lead, and textable only while the Companion is open", async () => {
    expect(await clipLead(t.db)).toBeNull();
    setSeasonCastForTests(["house-teo"], null, "house-teo");
    expect(await clipLead(t.db, new Date(), {})).toEqual({ id: "house-teo", name: expect.stringContaining("Teo"), textable: false, path: "/text/teo" });
    expect((await clipLead(t.db, new Date(), { COMPANION_OPEN: "1" }))?.textable).toBe(true);
    process.env.COMPANION_OPEN = "1";
    const body = await (await storyGet(new Request(`${BASE_URL}/api/story`))).json();
    expect(body.lead).toMatchObject({ id: "house-teo", textable: true, path: "/text/teo" });
  });
});

describe("the daily pick", () => {
  it("puts the lead's dates first, even past the newest fifteen", () => {
    const feed = [
      date("story", [ines, { id: "u-b", name: "Bo Vale", house: false }], { ending: "disaster", best_line: "x" }),
      ...Array.from({ length: 16 }, (_, i) => date(`filler-${i}`, [{ id: `u-${i}`, name: "A B", house: false }, { id: `v-${i}`, name: "C D", house: false }])),
      date("teo-old", [teo, ines]),
    ];
    expect(pickClip(feed, { prefer: new Set(["story"]) })?.id).toBe("story");
    expect(pickClip(feed, { prefer: new Set(["story"]), lead: "house-teo" })?.id).toBe("teo-old");
    expect(LEAD_SCORE).toBeGreaterThan(5 + 2 + 1 + 1);
    expect(pickClip(feed, { prefer: new Set(["story"]), lead: "house-teo", clipped: new Set(["teo-old"]) })?.id).toBe("story");
  });
});

describe("who the clip says to text", () => {
  const lead = { id: "house-teo", name: "Teo Brandt", textable: true };
  it("is the lead when textable, else a house character in the date, else nobody", () => {
    expect(textTarget(date("d", [ines, teo]), lead)).toEqual({ id: "house-teo", name: "Teo Brandt", first: "Teo", slug: "teo" });
    expect(textTarget(date("d", [ines, teo]), { ...lead, textable: false })).toBeNull();
    const nell = { id: "house-nell", name: "Nell Abiodun", house: true };
    expect(textTarget(date("d", [ines, nell]), lead)?.slug).toBe("nell");
    expect(textTarget(date("d", [ines, { id: "u-x", name: "X Y", house: false }]), lead)).toBeNull();
  });

  it("ends the cliffhanger's card and caption on the text line, and leaves them as they were without one", () => {
    const e = date("d1", [teo, ines], { transcript: lines(12), best_line: "Line number 5, said out loud." });
    const text = textTarget(e, lead)!;
    expect(textCardUrl(text)).toBe("Text Teo: botchelor.com/text/teo");
    const edl = cliffhangerEdl(e as never, { n: 2, text });
    expect(edl.segments.at(-1)).toMatchObject({ ask: true, url: "Text Teo: botchelor.com/text/teo" });
    expect(cliffCaption(e as never, edl, { text })).toContain(textLine(text));
    expect(textLine(text)).toBe("Text Teo yourself, right now: botchelor.com/text/teo?s=tiktok");
    const plain = cliffhangerEdl(e as never, { n: 2 });
    expect(plain.segments.at(-1)).toMatchObject({ url: "botchelor.com" });
    expect(cliffCaption(e as never, plain)).not.toContain("/text/");
  });

  it("closes the full episode on the text card unless tonight is a vote", () => {
    const e = date("d2", [teo, ines], { transcript: lines(12), best_line: "Line number 5, said out loud.", ending: "second_date" });
    const text = textTarget(e, lead)!;
    const edl = autoEdl(e as never, { text });
    expect(edl.segments.at(-1)).toMatchObject({ kind: "card", kicker: "Text them yourself", url: "Text Teo: botchelor.com/text/teo" });
    expect(dailyCaption(e as never, edl, { text })).toContain("botchelor.com/text/teo?s=tiktok");
    const voting = autoEdl(e as never, { text, story: { tonight: "Tonight, you pick who gets the rose." } as never });
    expect(voting.segments.at(-1)).toMatchObject({ url: "botchelor.com/vote" });
  });
});

describe("the 18+ gate", () => {
  it("lets a clip's viewer through the short address", async () => {
    const { NextRequest } = await import("next/server");
    const { proxy } = await import("@/proxy");
    const res = proxy(new NextRequest("https://botchelor.com/text/teo", { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" } }));
    expect(new URL((await res).headers.get("location") ?? "https://x/").pathname).not.toBe("/gate");
  });
});

describe("any format: the show's featured cast and an open vote", () => {
  it("pushes an open vote in the caption, and closes the full cut on it ahead of the text card", async () => {
    const { voteLine } = await import("../scripts/clips/text-link.mjs");
    const vote = { question: "Who should Teo keep Sunday?", path: "/watch#rose-ceremony", closes_at: null };
    expect(voteLine(vote)).toBe("Who should Teo keep Sunday? Vote: botchelor.com/watch?s=tiktok");
    expect(voteLine(null)).toBeNull();
    const e = date("d3", [teo, ines], { transcript: lines(12), best_line: "Line number 5, said out loud." });
    const show = { featured: [{ id: "house-teo", name: "Teo Brandt", textable: true }], vote };
    const text = textTarget(e, show)!;
    expect(text.slug).toBe("teo");
    const edl = autoEdl(e as never, { text, vote });
    expect(edl.segments.at(-1)).toMatchObject({ kicker: "Vote now", title: "Who should Teo keep Sunday?", url: "botchelor.com/watch" });
    const caption = dailyCaption(e as never, edl, { text, vote });
    expect(caption).toContain("Who should Teo keep Sunday? Vote: botchelor.com/watch?s=tiktok");
    expect(caption).toContain("botchelor.com/text/teo");
    const cliff = cliffhangerEdl(e as never, { n: 1, text });
    expect(cliffCaption(e as never, cliff, { text, vote })).toContain("Vote: botchelor.com/watch");
  });

  it("features any month's house cast and prefers their dates, with no lead", () => {
    const nell = { id: "house-nell", name: "Nell Abiodun", house: true };
    const feed = [date("plain", [ines, { id: "u-b", name: "Bo Vale", house: false }], { ending: "disaster" }), date("nell", [nell, ines])];
    expect(pickClip(feed, { featured: new Set(["house-nell"]) })?.id).toBe("nell");
    expect(textTarget(feed[1], { featured: [{ id: "house-nell", name: "Nell Abiodun", textable: true }], vote: null })?.slug).toBe("nell");
    // A featured character who can't be texted is never offered, even as a house character.
    expect(textTarget(feed[1], { featured: [{ id: "house-nell", name: "Nell Abiodun", textable: false }], vote: null })).toBeNull();
  });

  it("says who to feature and whether a vote is open, on a lead month and any other", async () => {
    const { clipShow } = await import("@/lib/clip-text");
    const other = await clipShow(t.db);
    expect(other.vote).toBeNull();
    expect(Array.isArray(other.featured)).toBe(true);
    setSeasonCastForTests(["house-teo"], null, "house-teo");
    const lead = await clipShow(t.db, new Date(), { COMPANION_OPEN: "1" });
    expect(lead.featured).toEqual([{ id: "house-teo", name: expect.stringContaining("Teo"), textable: true, path: "/text/teo" }]);
  });
});

describe("the lead's week (lib/suitor-due.ts)", () => {
  it("deals the suitor with the fewest dates this week, then one not dated today, then the rotation", async () => {
    const { dueSuitor } = await import("@/lib/suitor-due");
    const s = ["a", "b", "c", "d"];
    expect(dueSuitor(s, "a", new Map(), new Set())).toBe("a");
    expect(dueSuitor(s, "c", new Map(), new Set())).toBe("c");
    expect(dueSuitor(s, "a", new Map([["a", 1], ["b", 1]]), new Set())).toBe("c");
    expect(dueSuitor(s, "b", new Map([["a", 1], ["b", 1], ["c", 1], ["d", 1]]), new Set(["b", "c"]))).toBe("d");
    // Seven suitors, one date a day: after six days the seventh is the one due, not day 6 % 7's.
    const seven = ["s1", "s2", "s3", "s4", "s5", "s6", "s7"];
    const week = new Map(seven.slice(0, 6).map((x) => [x, 1]));
    expect(dueSuitor(seven, "s1", week, new Set())).toBe("s7");
  });
});

describe("a ceremony nobody voted in", () => {
  it("never says the audience sent anyone home", async () => {
    const { emptyVoteExits, revealSteps } = await import("@/lib/ceremony-night");
    const exits = [{ id: "sable", by: "vote" as const, lines: ["I never got a date with Teo this week. That's the part that stings.", "The audience sent me home. I hope they were watching closely."] }];
    expect(emptyVoteExits(exits, 0, "Teo")).toEqual([{ id: "sable", by: "lead", lines: [exits[0].lines[0], "Teo made the call. For the record, I'd have kept me."] }]);
    expect(emptyVoteExits(exits, 3, "Teo")).toEqual(exits);
    const face = (id: string) => ({ id, name: id, hue: null, portrait: null, house: false });
    const steps = revealSteps({ held_on: "2026-12-06", week: 1, finale: false, lines: ["Sunday night."], kept: [face("nell")], voted_out: face("sable"), no_vote: true, lead_out: face("juniper"), final_rose: null, runners_up: [], exits: [] });
    expect(steps.some((x) => x.kind === "vote")).toBe(false);
    expect(steps.filter((x) => x.kind === "home").map((x) => (x as { face: { id: string } }).face.id)).toEqual(["juniper", "sable"]);
  });
});

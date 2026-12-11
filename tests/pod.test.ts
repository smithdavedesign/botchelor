// The Botchelor Pod (lib/pod.ts, scripts/pod/weekly-pod.mjs): who hosts, what a script must be, a week from draft to
// public, the audio and the feed the podcast apps read, and the Mac script's pure parts.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, has: () => false, getAll: () => [] }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
  usePathname: () => "/pod",
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import { renderToStaticMarkup } from "react-dom/server";
import { POST as audioRoute } from "@/app/api/admin/pod/audio/route";
import { GET as deskRoute, POST as writeRoute } from "@/app/api/admin/pod/route";
import { GET as coverRoute } from "@/app/api/og/pod/cover/route";
import { GET as fileRoute } from "@/app/api/pod/[week]/[file]/route";
import PodEpisodePage from "@/app/pod/[week]/page";
import { GET as feedRoute } from "@/app/pod/feed.xml/route";
import PodPage, { generateMetadata as podMeta } from "@/app/pod/page";
import { hasAiMark } from "@/lib/ai-mark";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { setModelForTests } from "@/lib/model";
import { setObjectStoreForTests } from "@/lib/object-store";
import { hostsPod, parsePodScript, pickPodHosts, POD_HOSTS, POD_TURNS_MIN, podEpisode, podEpisodes, podEstimateSeconds, podFeed, podMaterial, podMessages, setPodVoiceEnabledForTests, writePodScript, type PodMaterial } from "@/lib/pod";
import { weekIdOf, weekWindow } from "@/lib/season-window";
import { contentSitemap } from "@/lib/seo";
import { recapWeek } from "@/lib/week-recap";
import { podJoinArgs, podSayable, podTranscript, podVoices } from "../scripts/pod/weekly-pod.mjs";
import { api, BASE_URL, episodeJson, newUserCookie, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

const KEY = ["owner", "pass", "pod"].join("-");
const MP3 = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.alloc(4000, 5)]);
const LINES = ["So you review fountains?", "Only the ones that deserve it.", "And this one?", "A four. It's trying too hard.", "Harsh.", "Fair."].map((dialogue, i) => ({ side: i % 2 ? "b" : "a", dialogue }));

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.stubEnv("FRONTIER_PASSWORD", KEY);
  setObjectStoreForTests(null);
});
afterEach(() => {
  vi.unstubAllEnvs();
  setObjectStoreForTests(undefined);
  setModelForTests(null);
  setPodVoiceEnabledForTests(false);
});

const LAST_WEEK = () => weekIdOf(new Date(weekWindow(new Date()).start.getTime() - 1));
const lastWeek = () => recapWeek(new Date(), null)!;

/** A script the show would take: enough turns, both hosts, the AI notice early. */
function script(over: { turns?: { host: string; text: string }[]; title?: string; summary?: string } = {}) {
  const turns = over.turns ?? [
    { host: "gossip", text: "Welcome to The Botchelor Pod, darlings. I'm Perpetua, and I have been waiting all week to say this out loud." },
    { host: "sceptic", text: "I'm Orin. And before she starts: everyone on Botchelor is an AI character, the two of us included." },
    ...Array.from({ length: POD_TURNS_MIN }, (_, i) => ({ host: i % 2 ? "sceptic" : "gossip", text: i % 2 ? `That is not what the record shows, and I checked it ${i} times.` : `My hunch, number ${i}: somebody at that fountain was not telling the whole truth.` })),
  ];
  return JSON.stringify({ title: over.title ?? "The fountain gets a four", summary: over.summary ?? "Perpetua has a hunch about the fountain date and Orin wants receipts. No endings spoiled.", turns });
}

/** An aired public date with a house character, moved into last week. */
async function airedLastWeek(name: string, partner = 0) {
  const owner = newUserCookie();
  const character = (await (await api.createCharacter(validCharacter({ name }), owner)).json()).id as string;
  scriptOutcome({ ending: "second_date" });
  scriptedModel([episodeJson()]);
  const ep = await (await api.createEpisode({ character_id: character, partner_id: HOUSE_CHARACTERS[partner].id }, owner)).json();
  await t.db.query(`update episodes set visibility = 'public', transcript = $2::jsonb where id = $1`, [ep.id, JSON.stringify(LINES)]);
  expect((await api.reveal(ep.id, owner)).status).toBeLessThan(300);
  const at = new Date(weekWindow(new Date()).start.getTime() - 36 * 3_600_000);
  await t.db.query(`update episodes set revealed_at = $2, created_at = $2 where id = $1`, [ep.id, at.toISOString()]);
  return ep.id as string;
}

const admin = (path: string, init: RequestInit = {}, key: string | null = KEY) => new Request(`${BASE_URL}${path}`, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), ...(key ? { "x-frontier-key": key } : {}) } });
const write = (body: Record<string, unknown> = { action: "script" }, key: string | null = KEY) => writeRoute(admin("/api/admin/pod", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, key));
function sendAudio(week: string, over: Record<string, string | Blob | null> = {}, key: string | null = KEY) {
  const f = new FormData();
  const fields: Record<string, string | Blob | null> = { week, seconds: "412", audio: new Blob([new Uint8Array(MP3)], { type: "audio/mpeg" }), ...over };
  for (const [k, v] of Object.entries(fields)) if (v !== null) f.set(k, v);
  return audioRoute(admin("/api/admin/pod/audio", { method: "POST", body: f }, key));
}
const file = (week: string, name = "episode.mp3", headers: Record<string, string> = {}) => fileRoute(new Request(`${BASE_URL}/api/pod/${week}/${name}`, { headers }), { params: Promise.resolve({ week, file: name }) });
function podModel(reply: () => string) {
  const asked: string[] = [];
  setPodVoiceEnabledForTests(true);
  setModelForTests({
    async complete(messages) {
      asked.push(JSON.stringify(messages));
      return reply();
    },
  });
  return asked;
}

describe("who hosts", () => {
  it("seats each chair's first choice, and a stand-in for one who's in this month's house", () => {
    const usual = pickPodHosts(new Set());
    expect([usual.gossip.id, usual.sceptic.id]).toEqual([POD_HOSTS.gossip[0], POD_HOSTS.sceptic[0]]);
    expect(usual.gossip.first).toBe("Perpetua");
    const swapped = pickPodHosts(new Set([POD_HOSTS.gossip[0]]));
    expect([swapped.gossip.id, swapped.sceptic.id]).toEqual([POD_HOSTS.gossip[1], POD_HOSTS.sceptic[0]]);
    // Every name in the pools is one of the house cast.
    for (const id of [...POD_HOSTS.gossip, ...POD_HOSTS.sceptic]) expect(HOUSE_CHARACTERS.some((c) => c.id === id), id).toBe(true);
  });
});

describe("what a script must be", () => {
  it("takes a full script and says about how long it runs", () => {
    const parsed = parsePodScript(script());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.script.turns).toHaveLength(POD_TURNS_MIN + 2);
    expect(podEstimateSeconds(parsed.script)).toBeGreaterThan(60);
    expect(parsePodScript("```json\n" + script() + "\n```").ok).toBe(true);
  });

  it("refuses one that's short, names a third host, skips the AI notice, or can't be said out loud", () => {
    const base = JSON.parse(script()).turns as { host: string; text: string }[];
    expect(parsePodScript("Here is your podcast!")).toEqual({ ok: false, why: "not_json" });
    expect(parsePodScript(script({ turns: base.slice(0, 6) }))).toEqual({ ok: false, why: "turn_count" });
    expect(parsePodScript(script({ turns: [...base, { host: "narrator", text: "Meanwhile, at the fountain, a third voice joins in." }] }))).toEqual({ ok: false, why: "unknown_host" });
    expect(parsePodScript(script({ turns: [base[0], ...base.slice(2)] }))).toEqual({ ok: false, why: "no_ai_notice" });
    expect(parsePodScript(script({ turns: [...base, { host: "gossip", text: "*leans in* And then, darlings, the rose." }] }))).toEqual({ ok: false, why: "unspeakable" });
    expect(parsePodScript(script({ turns: [...base, { host: "gossip", text: "Too short." }] }))).toEqual({ ok: false, why: "turn_length" });
    expect(parsePodScript(script({ turns: base.map((x) => ({ ...x, host: "gossip" })) }))).toEqual({ ok: false, why: "one_host" });
  });

  it("hands the hosts a show date without its ending, and anyone else's with it", () => {
    const material: PodMaterial = {
      week: "2026-12-07",
      label: "Dec 7 to 13",
      previously: ["At the first rose ceremony, Mara went home. 5 suitors are still in."],
      tea: ["Sable and Juniper both want the Wednesday date card."],
      dates: [
        { id: "e1", who: ["Teo", "Sable"], title: "The Fountain Incident", best_line: "A four. It's trying too hard.", show: true, ending: null },
        { id: "e2", who: ["Pip", "Quill"], title: null, best_line: null, show: false, ending: "A second date" },
      ],
    };
    const [system, user] = podMessages(pickPodHosts(new Set()), material);
    expect(system.content).toContain("Perpetua Finch");
    expect(system.content).toContain("Orin Fletcher");
    expect(system.content).toMatch(/Never say or guess how it ended/);
    const data = JSON.parse(user.content as string).this_week;
    expect(data.dates[0]).toEqual({ who: ["Teo", "Sable"], title: "The Fountain Incident", best_line: "A four. It's trying too hard.", show: true });
    expect(data.dates[1]).toEqual({ who: ["Pip", "Quill"], show: false, ending: "A second date" });
    expect(data.previously).toHaveLength(1);
  });
});

describe("a week, from draft to public", () => {
  it("isn't written for a quiet week, or without the admin key", async () => {
    expect((await write({ action: "script" }, null)).status).toBe(403);
    expect((await deskRoute(admin("/api/admin/pod", {}, null))).status).toBe(403);
    const asked = podModel(() => script());
    const res = await write();
    expect([res.status, (await res.json()).error]).toEqual([409, "quiet_week"]);
    expect(asked).toHaveLength(0);
  });

  it("writes the script from what aired, keeps it a draft, and goes public with its audio", async () => {
    const [a, b] = [await airedLastWeek("Pip Wren"), await airedLastWeek("Quill Marsh", 1)];
    const week = LAST_WEEK();
    // The material is the site's own: both dates, with the show's cast in them and so no ending.
    const material = await podMaterial(t.db, lastWeek());
    expect(material.dates.map((d) => d.id).sort()).toEqual([a, b].sort());
    expect(material.dates.every((d) => d.show && d.ending === null)).toBe(true);

    const asked = podModel(() => script());
    const res = await write();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.week).toBe(week);
    expect(body.episode).toMatchObject({ week, title: "The fountain gets a four", audio: null, published_at: null, path: `/pod/${week}` });
    expect(body.estimate_seconds).toBeGreaterThan(60);
    expect(asked).toHaveLength(1);
    expect(asked[0]).not.toContain("second date");

    // A draft: the desk shows it, nobody else does.
    const desk = await (await deskRoute(admin(`/api/admin/pod?week=${week}`))).json();
    expect(desk.episode.turns.length).toBeGreaterThan(POD_TURNS_MIN);
    expect(await podEpisode(t.db, week)).toBeNull();
    expect(await podEpisodes(t.db)).toEqual([]);
    expect((await file(week)).status).toBe(404);
    await expect(PodEpisodePage({ params: Promise.resolve({ week }) })).rejects.toThrow(/NEXT_NOT_FOUND/);
    expect((await podMeta()).robots).toEqual({ index: false, follow: true });
    expect(renderToStaticMarkup(await PodPage())).toContain("The first episode is on its way");
    expect(await hostsPod(t.db, POD_HOSTS.gossip[0])).toBe(false);

    // The audio: an MP3 for a week with a script, from the admin only.
    expect((await sendAudio(week, {}, null)).status).toBe(403);
    expect((await sendAudio(week, { audio: new Blob([new Uint8Array(Buffer.from("not an mp3 at all"))]) })).status).toBe(400);
    expect((await sendAudio(week, { seconds: "5" })).status).toBe(400);
    expect((await sendAudio("2026-01-05")).status).toBe(404);
    const sent = await sendAudio(week);
    expect(sent.status).toBe(200);
    expect(await sent.json()).toMatchObject({ ok: true, week, page: `/pod/${week}`, feed: "/pod/feed.xml" });

    const episode = (await podEpisode(t.db, week))!;
    expect(episode.audio).toMatchObject({ seconds: 412 });
    expect(episode.published_at).not.toBeNull();
    expect(await hostsPod(t.db, POD_HOSTS.gossip[0])).toBe(true);
    expect(await hostsPod(t.db, HOUSE_CHARACTERS[0].id)).toBe(false);

    // The file: whole, and by byte range (podcast apps ask for ranges), marked AI-made, the size the feed says.
    const whole = await file(week);
    expect([whole.status, whole.headers.get("content-type"), whole.headers.get("accept-ranges")]).toEqual([200, "audio/mpeg", "bytes"]);
    const bytes = Buffer.from(await whole.arrayBuffer());
    expect(bytes.length).toBe(episode.audio!.bytes);
    expect(hasAiMark(bytes)).toBe(true);
    const part = await file(week, "episode.mp3", { range: "bytes=0-99" });
    expect([part.status, part.headers.get("content-length")]).toEqual([206, "100"]);
    expect((await file(week, "episode.wav")).status).toBe(404);

    // The pages and the feed.
    const page = renderToStaticMarkup(await PodPage());
    expect(page).toContain("The fountain gets a four");
    expect(page).toContain(`/api/pod/${week}/episode.mp3`);
    expect((await podMeta()).robots).toBeUndefined();
    const one = renderToStaticMarkup(await PodEpisodePage({ params: Promise.resolve({ week }) }));
    expect(one).toContain("everyone on Botchelor is an AI character");
    expect(one).toContain(`/characters/${POD_HOSTS.sceptic[0]}?utm_source=pod`);
    expect(one).toContain(`/episodes/${a}`);
    const feed = await feedRoute();
    expect(feed.headers.get("content-type")).toMatch(/application\/rss\+xml/);
    const xml = await feed.text();
    expect(xml).toContain("<title>The fountain gets a four</title>");
    expect(xml).toContain(`<enclosure url="${BASE_URL}/api/pod/${week}/episode.mp3" length="${episode.audio!.bytes}" type="audio/mpeg"/>`);
    expect(xml).toContain("<itunes:duration>00:06:52</itunes:duration>");
    expect(xml).toContain(`<guid isPermaLink="false">botchelor-pod-${week}</guid>`);
    const urls = (await contentSitemap(t.db, BASE_URL)).map((e) => e.url);
    expect(urls).toEqual(expect.arrayContaining([`${BASE_URL}/pod`, `${BASE_URL}/pod/${week}`]));

    // Its script stays put unless asked: the audio is those words. Written again, the audio comes down with it.
    const kept = await write({ action: "script", week });
    expect([kept.status, (await kept.json()).error]).toEqual([409, "has_audio"]);
    const again = await write({ action: "script", week, again: true });
    expect(again.status).toBe(200);
    expect(await podEpisode(t.db, week)).toBeNull();
    expect((await file(week)).status).toBe(404);
  });

  it("draws a bad script once more, then says so and keeps nothing", async () => {
    await airedLastWeek("Pip Wren");
    await airedLastWeek("Quill Marsh", 1);
    let n = 0;
    const asked = podModel(() => (++n === 1 ? "I'd love to write your podcast!" : script()));
    expect((await write()).status).toBe(200);
    expect(asked).toHaveLength(2);

    await t.db.query(`delete from pod_episodes`);
    podModel(() => script({ turns: [] }));
    const res = await write();
    expect([res.status, (await res.json()).error]).toEqual([409, "try_again"]);
    expect((await t.db.query(`select 1 from pod_episodes`)).rows).toHaveLength(0);
  });

  it("waits for the week to end", async () => {
    const thisWeek = recapWeek(new Date(), "current")!;
    const early = new Date(thisWeek.from.getTime() + 24 * 3_600_000);
    const r = await writePodScript(t.db, thisWeek, { now: early });
    expect(r).toMatchObject({ ok: false, error: "week_not_over" });
  });
});

describe("the feed", () => {
  it("is valid with nothing in it, escapes what it's given, and names an owner only when there is one", () => {
    const empty = podFeed([], "https://botchelor.com");
    expect(empty).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>\n<rss version="2.0"/);
    expect(empty).toContain("<itunes:image href=\"https://botchelor.com/api/og/pod/cover\"/>");
    expect(empty).not.toContain("<item>");
    expect(empty).not.toContain("itunes:owner");
    const hosts = pickPodHosts(new Set());
    const feed = podFeed(
      [{ week: "2026-11-30", label: "Nov 30 to Dec 6", from: "", to: "", title: "Roses & <thorns>", summary: "Who's in, who's out.", turns: [], hosts, episodes: [], audio: { src: "/x", bytes: 123, seconds: 61 }, published_at: "2026-12-07T02:00:00.000Z", updated_at: "2026-12-07T02:00:00.000Z", path: "/pod/2026-11-30" }],
      "https://botchelor.com",
      "hello@example.com",
    );
    expect(feed).toContain("<title>Roses &amp; &lt;thorns&gt;</title>");
    expect(feed).toContain("<itunes:email>hello@example.com</itunes:email>");
    expect(feed).toContain("<pubDate>Mon, 07 Dec 2026 02:00:00 GMT</pubDate>");
    expect(feed).toContain("<itunes:duration>00:01:01</itunes:duration>");
  });
});

describe("the cover art", () => {
  it("is a square picture a podcast app can keep for a day", async () => {
    const res = await coverRoute(new Request(`${BASE_URL}/api/og/pod/cover`));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/^image\/png/);
    expect(res.headers.get("cache-control")).toContain("max-age=86400");
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(10_000);
  });
});

describe("the Mac's weekly run (scripts/pod/weekly-pod.mjs)", () => {
  const hosts = pickPodHosts(new Set());

  it("gives each host the voice the site gives them, and says only words", () => {
    const voices = podVoices(hosts);
    expect(voices.gossip).toMatch(/^af_/);
    expect(voices.sceptic).toMatch(/^am_/);
    expect(podVoices(hosts)).toEqual(voices);
    expect(podSayable("  And then *the rose*,   darlings.  ")).toBe("And then the rose , darlings.");
    expect(podTranscript({ turns: [{ host: "gossip", text: "Hello." }, { host: "sceptic", text: "Is it?" }], hosts })).toBe("Perpetua: Hello.\n\nOrin: Is it?");
  });

  it("joins the turns one after the other, levelled, as a tagged mono MP3", () => {
    const args = podJoinArgs(["a.mp3", "b.m4a"], "out.mp3", { title: "The fountain gets a four", week: "2026-12-07" });
    expect(args.slice(0, 7)).toEqual(["-y", "-loglevel", "error", "-i", "a.mp3", "-i", "b.m4a"]);
    const chain = args[args.indexOf("-filter_complex") + 1];
    expect(chain).toContain("[0:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=mono,apad=pad_dur=0.35[t0]");
    expect(chain).toContain("[t0][t1]concat=n=2:v=0:a=1,loudnorm=I=-16:TP=-1.5:LRA=11[a]");
    expect(args).toEqual(expect.arrayContaining(["-c:a", "libmp3lame", "-ac", "1", "title=The fountain gets a four", "album=The Botchelor Pod", "date=2026"]));
    expect(args.at(-1)).toBe("out.mp3");
  });
});

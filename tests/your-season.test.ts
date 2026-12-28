// Your Season (lib/your-season.ts, docs/your-season.md): six suitors dealt, three rounds of two step-in dates and a
// rose ceremony, the texts and what a suitor's thread knows, the last rose, and who may play.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const jar = vi.hoisted(() => ({ cookies: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (jar.cookies.has(name) ? { value: jar.cookies.get(name)! } : undefined), has: (name: string) => jar.cookies.has(name), getAll: () => [] }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
  usePathname: () => "/your-season",
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: () => {} }));

import { renderToStaticMarkup } from "react-dom/server";
import { GET as stepInView, POST as stepInAct } from "@/app/api/step-in/[id]/route";
import { GET as seasonGet, POST as seasonPost } from "@/app/api/your-season/route";
import YourSeasonPage from "@/app/your-season/page";
import { exportAccount } from "@/lib/account";
import { setCompanionModelForTests } from "@/lib/companion";
import { HOUSE_CHARACTERS, PREMIUM_HOUSE_CHARACTERS } from "@/lib/house";
import { setModelForTests } from "@/lib/model";
import { grantPlan } from "@/lib/paid-plans";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { CRISIS_READ_LIMITS } from "@/lib/step-in";
import { dealSuitors, SEASON_AFTERGLOW_DAYS, SEASON_ROUNDS, SEASON_SUITORS, seasonChatter, seasonNext, seasonPromptLines } from "@/lib/your-season";
import { BASE_URL, episodeJson, scriptOutcome, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

beforeEach(async () => {
  await t.reset();
  jar.cookies = new Map();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("COMPANION_OPEN", "1");
  // The show's own cast this month is two people: a season's suitors are dealt from the whole house all the same.
  setSeasonCastForTests([HOUSE_CHARACTERS[0].id, HOUSE_CHARACTERS[1].id]);
  scriptOutcome({ ending: "friends" });
  let n = 0;
  const model = {
    async complete(messages: { content: string }[]) {
      const system = messages[0]?.content ?? "";
      if (system.startsWith("You check one message")) return `{"risk": false}`;
      if (system.startsWith("You have just finished a date")) return JSON.stringify({ see_again: "maybe", won_over: "partly", reason: "Nice enough.", why: "It never quite caught." });
      if (system.startsWith("You are the showrunner")) return episodeJson();
      if (system.startsWith("You are one fictional adult")) {
        return JSON.stringify({ dialogue: `A line from the suitor, number ${++n}, about the wobbly table.`, action: "", emotion: "warm", interest_signal: 0.6, feeling: "curious", thought: `thought ${n}` });
      }
      return "{}";
    },
  };
  setModelForTests(model as Any);
  setCompanionModelForTests(model as Any);
});
afterEach(() => {
  setSeasonCastForTests(null);
  setModelForTests(null);
  setCompanionModelForTests(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

async function person(opts: { admin?: boolean } = {}) {
  const id = crypto.randomUUID();
  if (opts.admin) await t.db.query("insert into admins (user_id) values ($1)", [id]);
  return { id, cookie: `${signedInCookie(id)}; bz_adult=1` };
}
const req = (path: string, body: unknown, cookie: string, method = "POST") =>
  new Request(BASE_URL + path, { method, headers: { "content-type": "application/json", cookie }, ...(method === "GET" ? {} : { body: JSON.stringify(body) }) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const persona = { name: "Sam Rivers", pronouns: "they/them", age: 31, about: "Bakes too much bread and laughs at their own jokes." };

async function season(cookie: string, body: Record<string, unknown>) {
  const res = await seasonPost(req("/api/your-season", body, cookie));
  return { status: res.status, body: (await res.json()) as Any };
}
const hub = async (cookie: string) => ((await (await seasonGet(req("/api/your-season", null, cookie, "GET"))).json()) as Any).season;
async function act(cookie: string, id: string, body: Record<string, unknown>) {
  const res = await stepInAct(req(`/api/step-in/${id}`, body, cookie), ctx(id));
  return { status: res.status, body: (await res.json()) as Any };
}
/** A season date with this suitor, played to its end. */
async function date(cookie: string, suitorId: string): Promise<string> {
  const started = await season(cookie, { action: "date", with: suitorId });
  expect(started.status, JSON.stringify(started.body)).toBe(200);
  const id = started.body.episode_id as string;
  expect(started.body.path).toBe(`/step-in/${id}`);
  let r = await act(cookie, id, { action: "advance" });
  let i = 0;
  while (r.body.view?.state === "your_line" && i < 30) r = await act(cookie, id, { action: "line", dialogue: `My line ${i++}: I collect old maps of cities that never existed.` });
  if (r.body.view?.state === "finishing") r = await act(cookie, id, { action: "advance" });
  expect(r.body.view.state).toBe("done");
  return id;
}
const texts = async (userId: string, kind: string) =>
  (
    await t.db.query<{ character_id: string; text: string }>(
      `select th.character_id, m.text from companion_messages m join companion_threads th on th.id = m.thread_id where th.user_id = $1 and m.action like $2 order by m.created_at, m.id`,
      [userId, `your_season:%.${kind}.%`],
    )
  ).rows;

describe("the deal", () => {
  it("is six of the house anyone can date, the ones they're into, the same for the same seed", () => {
    const pronouns = new Map(HOUSE_CHARACTERS.map((c) => [c.id, c.pronouns]));
    const premium = new Set(PREMIUM_HOUSE_CHARACTERS.map((c) => c.id));
    for (const into of ["women", "men", "everyone"] as const) {
      const six = dealSuitors(into, "u1:0");
      expect(six).toHaveLength(SEASON_SUITORS);
      expect(new Set(six).size).toBe(SEASON_SUITORS);
      expect(six.some((id) => premium.has(id))).toBe(false);
      expect(dealSuitors(into, "u1:0")).toEqual(six);
      if (into === "women") expect(six.every((id) => pronouns.get(id) === "she/her")).toBe(true);
      if (into === "men") expect(six.every((id) => pronouns.get(id) === "he/him")).toBe(true);
      if (into === "everyone") expect(six.filter((id) => pronouns.get(id) === "she/her")).toHaveLength(3);
    }
    expect(dealSuitors("women", "u1:1")).not.toEqual(dealSuitors("women", "u1:0"));
  });
});

describe("what comes next", () => {
  const suitors = (out: (number | null)[]) => out.map((o, i) => ({ id: `s${i}`, out: o }));
  it("is the round's dates, then its roses, and the finalist who hasn't had a date comes first", () => {
    const open = { status: "open" as const, round: 1, suitors: suitors([null, null, null, null, null, null]), winner_id: null };
    expect(seasonNext(open, [])).toMatchObject({ kind: "date", left: 2 });
    const one = [{ episode_id: "e1", with: "s2", round: 1, status: "ready" as const }];
    expect(seasonNext(open, one)).toMatchObject({ kind: "date", left: 1 });
    expect((seasonNext(open, one) as Any).choices.at(-1)).toBe("s2");
    expect(seasonNext(open, [...one, { episode_id: "e2", with: "s3", round: 1, status: "generating" as const }])).toEqual({ kind: "resume", episode_id: "e2", with: "s3" });
    expect(seasonNext(open, [...one, { episode_id: "e2", with: "s3", round: 1, status: "ready" as const }])).toMatchObject({ kind: "ceremony", roses: 4, final: false });
    const last = { status: "open" as const, round: 3, suitors: suitors([null, 1, 1, 2, null, 2]), winner_id: null };
    const d5 = [{ episode_id: "e5", with: "s4", round: 3, status: "ready" as const }];
    expect(seasonNext(last, d5)).toEqual({ kind: "date", left: 1, choices: ["s0", "s4"] });
    expect(seasonNext(last, [...d5, { episode_id: "e6", with: "s0", round: 3, status: "ready" as const }])).toEqual({ kind: "ceremony", roses: 1, among: ["s0", "s4"], final: true });
    expect(seasonNext({ ...last, status: "done", round: 4, winner_id: "s0" }, [])).toEqual({ kind: "over", winner: "s0" });
    expect(SEASON_ROUNDS.map((r) => r.roses)).toEqual([4, 2, 1]);
  });

  it("has the house talking about what happened, and nothing else", () => {
    const [a, b] = HOUSE_CHARACTERS;
    const s = { id: "x", status: "open" as const, round: 1, winner_id: null, suitors: [{ id: a.id, out: null }, { id: b.id, out: null }] };
    expect(seasonChatter(s, [], "Sam")[0]).toContain("Nobody has unpacked");
    const after = seasonChatter(s, [{ with: a.id, round: 1, status: "ready", ending: "second_date" }], "Sam");
    expect(after[0]).toBe(`${a.name.split(" ")[0]} came back from the date with Sam humming. ${b.name.split(" ")[0]} left the room.`);
    expect(seasonChatter(s, [{ with: a.id, round: 1, status: "generating", ending: null }], "Sam")).toEqual([]);
  });
});

describe("who may play", () => {
  it("is an account past the 18+ gate, and nobody while it's closed", async () => {
    const me = await person();
    const start = { action: "start", into: "everyone", persona };
    expect((await season("bz_adult=1", start)).status).toBe(401);
    expect((await season(me.cookie.replace("; bz_adult=1", ""), start)).status).toBe(403);
    expect((await season(me.cookie, { ...start, persona: { ...persona, age: 17 } })).status).toBe(422);
    expect((await season(me.cookie, { ...start, into: "robots" })).status).toBe(422);
    vi.stubEnv("YOUR_SEASON", "0");
    expect((await season(me.cookie, start)).status).toBe(404);
    await expect(YourSeasonPage()).rejects.toThrow(/NEXT_NOT_FOUND/);
    expect(await hub(me.cookie)).toBeUndefined();
  });

  it("stops before any season when what they wrote about themselves reads as a crisis", async () => {
    const me = await person();
    const r = await season(me.cookie, { action: "start", into: "everyone", persona: { ...persona, about: "honestly I want to kill myself" } });
    expect(r.body.crisis_resources?.lines?.length).toBeGreaterThan(0);
    expect(await hub(me.cookie)).toBeNull();
  });

  it("…or says they're under 18, and stays closed to them", async () => {
    const me = await person();
    const start = (about: string) => season(me.cookie, { action: "start", into: "everyone", persona: { ...persona, about } });
    const said = await start("I'm 15 and I love frogs.");
    expect([said.status, said.body.error]).toEqual([403, "adults_only"]);
    expect((await t.db.query(`select surface from minor_flags where user_id = $1`, [me.id])).rows).toEqual([{ surface: "step_in" }]);
    expect((await start("Someone who loves frogs.")).body.error).toBe("adults_only");
    const read = await seasonGet(req("/api/your-season", null, me.cookie, "GET"));
    expect([read.status, (await read.json()).error]).toEqual([403, "adults_only"]);
  });

  it("has only so many of one person's starts read, so they can't use up what everybody shares", async () => {
    let asked = 0;
    setModelForTests({ complete: async () => (asked++, '{"risk": true}') } as Any);
    const start = { action: "start", into: "everyone", persona: { ...persona, about: "I can't go on anymore." } };
    const theirs = CRISIS_READ_LIMITS.perHour / 10;
    const me = await person();

    for (let i = 0; i < theirs + 5; i++) expect((await season(me.cookie, start)).body.error).toBe("paused");
    expect(asked).toBe(theirs);
    expect((await t.db.query(`select 1 from rate_hits where bucket = 'crisis_read' and key = 'all'`)).rows).toHaveLength(theirs);
    await season((await person()).cookie, start);
    expect(asked).toBe(theirs + 1);
  });

  it("gives everyone a first season, and another one with the Companion Plan", async () => {
    const me = await person();
    const first = await season(me.cookie, { action: "start", into: "women", persona });
    expect(first.status).toBe(201);
    // Left in round 1 (the wrong six): it doesn't count, and the next deal is a new one.
    expect((await season(me.cookie, { action: "leave" })).body).toMatchObject({ ok: true, season: null, allowance: { played: 0, may_start: true } });
    const second = await season(me.cookie, { action: "start", into: "women", persona });
    expect(second.status).toBe(201);
    expect(second.body.season.suitors.map((s: Any) => s.id)).not.toEqual(first.body.season.suitors.map((s: Any) => s.id));
    // Finished: the next one is the plan's.
    await t.db.query(`update your_seasons set status = 'done', round = 4, winner_id = suitors->0->>'id', ended_at = now() where user_id = $1 and status = 'open'`, [me.id]);
    const third = await season(me.cookie, { action: "start", into: "women", persona });
    expect([third.status, third.body.error, third.body.next?.[0]?.href]).toEqual([402, "needs_plan", "/pricing"]);
    await grantPlan(t.db, me.id, "companion", "initial", { subscriptionId: "sub_season" });
    expect((await season(me.cookie, { action: "start", into: "women", persona })).status).toBe(201);
    expect(((await exportAccount(t.db, me.id)) as Any).your_seasons).toHaveLength(3);
  });
});

describe("a season, start to last rose", () => {
  it("plays three rounds of two dates and a ceremony, in private, and the winner's thread keeps it", async () => {
    const me = await person({ admin: true });
    const started = await season(me.cookie, { action: "start", into: "everyone", persona });
    expect(started.status).toBe(201);
    const s0 = started.body.season;
    expect(s0).toMatchObject({ status: "open", you: "Sam", round: 1, rounds: 3, next: { kind: "date", left: 2 } });
    expect(s0.suitors).toHaveLength(6);
    expect(s0.chatter[0]).toContain("Nobody has unpacked");
    const ids: string[] = s0.suitors.map((s: Any) => s.id);
    // Two of the six text first; starting again hands the same season back.
    expect((await texts(me.id, "hello")).map((m) => m.character_id).sort()).toEqual([ids[0], ids[0], ids[1], ids[1]].sort());
    expect((await season(me.cookie, { action: "start", into: "men", persona })).body.season.id).toBe(s0.id);

    // The roses come after the dates, and a date is with a suitor of theirs.
    expect((await season(me.cookie, { action: "ceremony", roses: ids.slice(0, 4) })).status).toBe(409);
    const stranger = HOUSE_CHARACTERS.find((c) => !ids.includes(c.id))!;
    expect((await season(me.cookie, { action: "date", with: stranger.id })).status).toBe(404);

    // Round 1. A season date never airs, and its page knows the way back.
    const first = await date(me.cookie, ids[0]);
    const view = ((await (await stepInView(req(`/api/step-in/${first}`, null, me.cookie, "GET"), ctx(first))).json()) as Any).view;
    expect(view.season).toBe(true);
    const aired = await act(me.cookie, first, { action: "air" });
    expect([aired.status, aired.body.error]).toEqual([409, "season_date"]);
    expect((await t.db.query<{ visibility: string }>(`select visibility from episodes where id = $1`, [first])).rows[0].visibility).toBe("private");
    let now = await hub(me.cookie);
    expect(now.next).toMatchObject({ kind: "date", left: 1 });
    expect(now.suitors.find((s: Any) => s.id === ids[0]).dates).toBe(1);
    expect(now.dates).toEqual([expect.objectContaining({ episode_id: first, with: ids[0], round: 1, done: true })]);
    expect(now.chatter[0]).toContain(HOUSE_CHARACTERS.find((c) => c.id === ids[0])!.name.split(" ")[0]);
    await date(me.cookie, ids[1]);
    expect((await season(me.cookie, { action: "date", with: ids[2] })).body.error).toBe("ceremony_first");
    // Exactly four roses, to suitors of theirs.
    expect((await season(me.cookie, { action: "ceremony", roses: ids.slice(0, 3) })).status).toBe(422);
    expect((await season(me.cookie, { action: "ceremony", roses: [...ids.slice(0, 3), stranger.id] })).status).toBe(422);
    const r1 = await season(me.cookie, { action: "ceremony", roses: ids.slice(0, 4) });
    expect(r1.body.season).toMatchObject({ round: 2, next: { kind: "date", left: 2 } });
    expect(r1.body.season.suitors.filter((s: Any) => s.out === 1).map((s: Any) => s.id).sort()).toEqual([ids[4], ids[5]].sort());
    expect(new Set((await texts(me.id, "home")).map((m) => m.character_id))).toEqual(new Set([ids[4], ids[5]]));
    expect(new Set((await texts(me.id, "kept")).map((m) => m.character_id))).toEqual(new Set([ids[0]]));
    // The same ceremony pressed twice is held once.
    expect((await season(me.cookie, { action: "ceremony", roses: ids.slice(0, 4) })).status).toBe(409);

    // What each thread knows.
    const stillIn = (await seasonPromptLines(t.db, me.id, ids[0])).join("\n");
    expect(stillIn).toContain("You're still in it");
    expect(stillIn).toContain("had a date in round 1");
    expect(stillIn).toContain("it never airs");
    expect((await seasonPromptLines(t.db, me.id, ids[4])).join("\n")).toContain("sent you home at the round 1 roses");
    expect((await seasonPromptLines(t.db, me.id, ids[2])).join("\n")).toContain("You haven't had a date with Sam yet");
    expect(await seasonPromptLines(t.db, me.id, stranger.id)).toEqual([]);
    expect(await seasonPromptLines(t.db, (await person()).id, ids[0])).toEqual([]);

    // Round 2: sent-home suitors can't be dated.
    expect((await season(me.cookie, { action: "date", with: ids[4] })).status).toBe(404);
    await date(me.cookie, ids[2]);
    await date(me.cookie, ids[3]);
    const r2 = await season(me.cookie, { action: "ceremony", roses: [ids[0], ids[2]] });
    expect(r2.body.season).toMatchObject({ round: 3, next: { kind: "date", left: 2, choices: [ids[0], ids[2]] } });

    // Round 3, then the last rose.
    await date(me.cookie, ids[2]);
    expect((await hub(me.cookie)).next).toEqual({ kind: "date", left: 1, choices: [ids[0], ids[2]] });
    await date(me.cookie, ids[0]);
    now = await hub(me.cookie);
    expect(now.next).toEqual({ kind: "ceremony", roses: 1, among: [ids[0], ids[2]], final: true });
    expect((await season(me.cookie, { action: "ceremony", roses: [ids[0], ids[2]] })).status).toBe(422);
    const end = await season(me.cookie, { action: "ceremony", roses: [ids[2]] });
    expect(end.body.season).toMatchObject({ status: "done", next: { kind: "over", winner: ids[2] } });
    expect((await texts(me.id, "won")).every((m) => m.character_id === ids[2])).toBe(true);
    expect((await texts(me.id, "won")).length).toBeGreaterThan(0);
    expect((await season(me.cookie, { action: "date", with: ids[2] })).status).toBe(404);
    expect((await season(me.cookie, { action: "leave" })).status).toBe(404);

    // The winner's thread keeps the season; a sent-home suitor's lets it go after a week.
    const later = new Date(Date.now() + (SEASON_AFTERGLOW_DAYS + 1) * 86_400_000);
    expect((await seasonPromptLines(t.db, me.id, ids[2], later)).join("\n")).toContain("You won it");
    expect((await seasonPromptLines(t.db, me.id, ids[0])).join("\n")).toContain("sent you home at the round 3 roses");
    expect(await seasonPromptLines(t.db, me.id, ids[0], later)).toEqual([]);

    // The page: the winner, and the way to a new season.
    jar.cookies = new Map(me.cookie.split("; ").map((c) => c.split("=") as [string, string]));
    const page = renderToStaticMarkup(await YourSeasonPage());
    expect(page).toContain("You chose");
    expect(page).toContain("Start a new season");
    expect(page).toContain("Everyone on Botchelor is an AI character");
  }, 120_000);
});

describe("the page for someone without an account", () => {
  it("says what a season is and asks for a free account", async () => {
    const page = renderToStaticMarkup(await YourSeasonPage());
    expect(page).toContain("You&#x27;re the lead this time");
    expect(page).toContain("/account?next=%2Fyour-season");
    expect(page).not.toContain("Meet your six");
  });
});

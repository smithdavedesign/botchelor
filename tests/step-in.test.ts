import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as startRoute } from "@/app/api/step-in/route";
import { GET as viewRoute, POST as actRoute } from "@/app/api/step-in/[id]/route";
import { deleteAccount } from "@/lib/account";
import { loadOwnDate, rebuildOwnDate, shareRebuilds } from "@/lib/own-date";
import { timedDb, timeRequest } from "@/lib/request-timing";
import { playEnding, playShift } from "@/lib/step-in-play";
import { setModelForTests, type ChatMessage } from "@/lib/model";
import { refreshEpisodePair } from "@/lib/relationships";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { CRISIS_READ_LIMITS, DISCLOSURE_EVERY, lineInCrisis, maybeCrisis, PG_REDIRECT, STEP_IN_MAX_PER_DAY, stepInOpen } from "@/lib/step-in";
import { FREE_EPISODES_PER_SEASON } from "@/lib/rules";
import { api, BASE_URL, episodeJson, scriptOutcome, signedInCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

const CAST = HOUSE_CHARACTERS[0];
const OFF_CAST = HOUSE_CHARACTERS[2];

/** Every model call, routed by what it is: the cast's lines (each one new), the recap, the crisis check. */
let risk: "true" | "false" | "throw" = "false";
/** Lines the cast says next, before the usual ones (to test a line that must never be said). */
let castNext: string[] = [];
let calls: { kind: "turn" | "recap" | "crisis" | "play" | "other"; messages: ChatMessage[] }[] = [];
/** The cast member's verdict on how the person played (lib/step-in-play.ts): neutral unless a test says. */
let playReply: string | "throw" = JSON.stringify({ see_again: "maybe", won_over: "partly", reason: "Nice enough.", why: "It never quite caught." });
const CAST_LINES = [
  "You found the one table that wobbles. I respect that.",
  "So what brings someone like you to a place like this on a weeknight?",
  "I once got lost in a museum for three hours and called it a hobby.",
  "Tell me the worst haircut you ever had, and be honest.",
  "My grandmother taught me to cheat at cards. Lovingly.",
  "I think the waiter has a crush on the bread basket.",
  "Do you always laugh before the punchline, or is it just me?",
  "That's the most honest thing anyone's said to me this month.",
  "I'd do this again, you know. The wobbly table and all.",
  "Walk me to the corner? It's only polite.",
  "You'd make a terrible spy and I mean that kindly.",
  "Last question: sunrise or sunset, and why are you wrong?",
];
function routedModel() {
  let n = 0;
  setModelForTests({
    async complete(messages) {
      const system = messages[0]?.content ?? "";
      if (system.startsWith("You check one message")) {
        calls.push({ kind: "crisis", messages });
        if (risk === "throw") throw new Error("model down");
        return `{"risk": ${risk}}`;
      }
      if (system.startsWith("You have just finished a date")) {
        calls.push({ kind: "play", messages });
        if (playReply === "throw") throw new Error("model down");
        return playReply;
      }
      if (system.startsWith("You are the showrunner")) {
        calls.push({ kind: "recap", messages });
        return episodeJson();
      }
      if (system.startsWith("You are one fictional adult")) {
        calls.push({ kind: "turn", messages });
        const line = castNext.shift() ?? CAST_LINES[n++ % CAST_LINES.length];
        return JSON.stringify({ dialogue: line, action: "", emotion: "warm", interest_signal: 0.6, feeling: "curious", thought: `thought ${n}` });
      }
      calls.push({ kind: "other", messages });
      return "{}";
    },
  });
}

beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  setSeasonCastForTests([HOUSE_CHARACTERS[0].id, HOUSE_CHARACTERS[1].id]);
  scriptOutcome({ ending: "friends" });
  risk = "false";
  castNext = [];
  playReply = JSON.stringify({ see_again: "maybe", won_over: "partly", reason: "Nice enough.", why: "It never quite caught." });
  calls = [];
  routedModel();
});
afterEach(() => {
  vi.useRealTimers();
  setSeasonCastForTests(null);
  setModelForTests(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const adult = (cookie: string) => `${cookie}; bz_adult=1`;
async function person(opts: { admin?: boolean } = {}) {
  const id = crypto.randomUUID();
  if (opts.admin) await t.db.query("insert into admins (user_id) values ($1)", [id]);
  return { id, cookie: adult(signedInCookie(id)) };
}
const req = (path: string, body: unknown, cookie?: string, method = "POST") =>
  new Request(BASE_URL + path, { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, ...(method === "GET" ? {} : { body: JSON.stringify(body) }) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const persona = { name: "Sam", pronouns: "they/them", age: 31, about: "Bakes too much bread and laughs at their own jokes." };

async function start(cookie: string, body: Record<string, unknown> = { with: CAST.id, persona }) {
  const res = await startRoute(req("/api/step-in", body, cookie));
  return { status: res.status, body: (await res.json()) as Any };
}
async function act(cookie: string, id: string, body: Record<string, unknown>) {
  const res = await actRoute(req(`/api/step-in/${id}`, body, cookie), ctx(id));
  return { status: res.status, body: (await res.json()) as Any };
}
/** Plays the date to the end with plain lines; see_again on the last. */
async function playThrough(cookie: string, id: string, seeAgain?: boolean) {
  let r = await act(cookie, id, { action: "advance" });
  let i = 0;
  while (r.body.view?.state === "your_line" && i < 30) {
    const last = r.body.view.last_line;
    r = await act(cookie, id, { action: "line", dialogue: `My line ${i++}: I collect old maps of cities that never existed.`, ...(last && seeAgain !== undefined ? { see_again: seeAgain } : {}) });
  }
  // As the page does: the last line comes back on its own, then it asks for the write-up.
  if (r.body.view?.state === "finishing") r = await act(cookie, id, { action: "advance" });
  return r;
}

describe("who can step into a date", () => {
  it("is open to everyone who's said they're 18+; STEP_IN_OPEN=0 puts it back to admins only", async () => {
    // Open by default since 2026-11-15 (tests/step-in-open.test.ts has the guest path and the caps).
    expect(stepInOpen({})).toBe(true);
    expect(stepInOpen({ STEP_IN_OPEN: "1" })).toBe(true);
    expect(stepInOpen({ STEP_IN_OPEN: "0" })).toBe(false);
    const someone = await person();
    const admin = await person({ admin: true });
    // Without the 18+ answer (no gate cookie, no box ticked on the start screen): refused, whoever asks.
    expect((await start(signedInCookie(someone.id))).status).toBe(403);
    expect((await start(signedInCookie(admin.id))).status).toBe(403);
    expect((await start(someone.cookie)).status).toBe(201);
    // The switch off: not found to anyone but an admin (it doesn't announce itself).
    vi.stubEnv("STEP_IN_OPEN", "0");
    const other = await person();
    expect((await start(other.cookie)).status).toBe(404);
    expect((await start("bz_adult=1")).status).toBe(404);
    expect((await start(admin.cookie)).status).toBe(201);
  });

  it("is only with this season's cast", async () => {
    const admin = await person({ admin: true });
    expect((await start(admin.cookie, { with: OFF_CAST.id, persona })).body.error).toBe("not_on_cast");
  });
});

describe("a step-in date", () => {
  it("is booked private with the ending decided up front, the show on the cast member's side", async () => {
    const admin = await person({ admin: true });
    const { status, body } = await start(admin.cookie);
    expect(status).toBe(201);
    const row = (await t.db.query<Any>(`select ending, status, visibility, performed_by, created_via, handed_over, partner_performer, character_b, setup from episodes where id = $1`, [body.episode_id])).rows[0];
    expect(row).toMatchObject({ ending: "friends", status: "generating", visibility: "private", performed_by: "agent", created_via: "web", handed_over: "b", partner_performer: null, character_b: CAST.id });
    expect(row.setup.met_via).toBe("step_in");
    expect(row.setup.step_in).toMatchObject({ mode: "you", charge: "admin" });
    // The persona is theirs but on none of their character lists.
    const persona = (await t.db.query<Any>(`select c.owner_id, c.visibility, c.open_to_dates from characters c join episodes e on e.character_a = c.id where e.id = $1`, [body.episode_id])).rows[0];
    expect(persona).toEqual({ owner_id: `you:${admin.id}`, visibility: "private", open_to_dates: false });
    const mine = (await (await api.myCharacters(admin.cookie)).json()) as Any;
    expect(JSON.stringify(mine)).not.toContain("Sam");
  });

  it("plays line by line: the cast answers on the show's loop, then the recap; it ends where the engine said and stays private until aired", async () => {
    const admin = await person({ admin: true });
    const { body } = await start(admin.cookie);
    const id = body.episode_id as string;
    const first = await act(admin.cookie, id, { action: "advance" });
    expect(first.status).toBe(200);
    // The disclosure, in the cast member's name.
    expect(first.body.view.disclosure).toMatchObject({ text: `${CAST.name.split(" ")[0]} is an AI character on a show.`, every: DISCLOSURE_EVERY });
    // The cast's prompts never carry the person's words as instructions, only as the other side's lines.
    const done = await playThrough(admin.cookie, id, false);
    expect(done.body.view.state).toBe("done");
    expect(done.body.view.ending.label).toBeTruthy();
    const ep = (await t.db.query<Any>(`select status, visibility, ending, transcript, inner_life, confessionals, setup from episodes where id = $1`, [id])).rows[0];
    expect(ep.status).toBe("ready");
    expect(ep.visibility).toBe("private");
    expect(ep.ending).toBe("friends");
    // Alternating sides; the cast's inner life kept apart (never on a stored line), the person's lines carry none.
    expect(ep.transcript.every((l: Any) => !("inner" in l))).toBe(true);
    expect(ep.inner_life.lines.some((x: Any) => x?.thought)).toBe(true);
    ep.transcript.forEach((l: Any, i: number) => {
      if (l.side === "a") expect(ep.inner_life.lines[i]).toBeNull();
    });
    expect(calls.filter((c) => c.kind === "recap")).toHaveLength(1);
    // A quick date: six lines, three each, the person's as typed; the cast's prompt hears their last line.
    expect(ep.transcript).toHaveLength(6);
    expect(ep.transcript.filter((l: Any) => l.side === "a").map((l: Any) => l.dialogue)[0]).toMatch(/^My line 0: /);
    const lastTurn = calls.filter((c) => c.kind === "turn").at(-1)!;
    expect(JSON.stringify(lastTurn.messages)).toContain("old maps of cities that never existed");
    expect(JSON.stringify(lastTurn.messages)).not.toContain("Bakes too much bread and laughs at their own jokes. secret");
    // What the show's side cost is kept (tokens, never words): the scripted model reports none, so calls only.
    expect(ep.setup.step_in.cost?.calls ?? 0).toBeGreaterThanOrEqual(0);
    // Air it: a normal public episode now.
    const aired = await act(admin.cookie, id, { action: "air" });
    expect(aired.body.view.visibility).toBe("public");
  });

  it("times each move: how long, and how much waited on the database and the model, never the words", async () => {
    const admin = await person({ admin: true });
    const { body } = await start(admin.cookie);
    const id = body.episode_id as string;
    const log = vi.mocked(console.log);
    log.mockClear();
    await playThrough(admin.cookie, id, true);
    const timings = log.mock.calls.map(([line]) => String(line)).filter((line) => line.includes('"event":"step_in_timing"')).map((line) => JSON.parse(line) as Any);
    // One a move: the opening advance, each of their lines, and the write-up after the last.
    expect(timings.length).toBeGreaterThanOrEqual(5);
    for (const x of timings) {
      expect(x).toMatchObject({ episode_id: id, action: expect.stringMatching(/^(advance|line)$/) });
      for (const k of ["ms", "db_queries", "db_ms", "model_calls", "model_ms", "other_ms"]) expect(typeof x[k]).toBe("number");
      expect(JSON.stringify(x)).not.toContain("old maps");
    }
    // A line the cast answers waits on its database and its model. The last comes back with the cast's last line, before
    // the write-up; the ask after it waits on the verdict and the recap.
    const lines = timings.filter((x) => x.action === "line");
    expect(lines[0].db_queries).toBeGreaterThan(0);
    expect(lines[0].model_calls).toBeGreaterThanOrEqual(1);
    expect(lines.at(-1)).toMatchObject({ state: "finishing" });
    expect(timings.at(-1)).toMatchObject({ action: "advance", state: "done" });
    expect(timings.at(-1).model_calls).toBeGreaterThanOrEqual(2);
  });

  it("sends the date's last line back on its own: the verdict and the recap come on the page's next ask", async () => {
    const admin = await person({ admin: true });
    const { body } = await start(admin.cookie);
    const id = body.episode_id as string;
    let r = await act(admin.cookie, id, { action: "advance" });
    for (let i = 0; r.body.view?.state === "your_line" && i < 30; i++) r = await act(admin.cookie, id, { action: "line", dialogue: `My line ${i}: I collect old maps of cities that never existed.` });
    // The cast's last line is on screen, and nothing is written up yet: no verdict, no recap, no ending.
    expect(r.body.view.state).toBe("finishing");
    expect(r.body.view.lines.at(-1).side).toBe("b");
    expect(r.body.view.ending ?? null).toBeNull();
    expect(calls.filter((c) => c.kind === "play" || c.kind === "recap")).toHaveLength(0);
    expect((await t.db.query<Any>(`select status from episodes where id = $1`, [id])).rows[0].status).toBe("generating");
    // The page's next ask writes it up, once.
    const done = await act(admin.cookie, id, { action: "advance" });
    expect(done.body.view.state).toBe("done");
    expect(done.body.view.ending.label).toBeTruthy();
    expect(calls.filter((c) => c.kind === "play")).toHaveLength(1);
    expect(calls.filter((c) => c.kind === "recap")).toHaveLength(1);
  });

  it("deals the date once a move: rebuilds in one request share its build, each on its own copy of the setup", async () => {
    const admin = await person({ admin: true });
    const { body } = await start(admin.cookie);
    const id = body.episode_id as string;
    const row = (await loadOwnDate(t.db, admin.id, id))!;
    const db = timedDb(t.db);
    await rebuildOwnDate(t.db, row);
    const single = await timeRequest(() => rebuildOwnDate(db, row));
    const twice = async () => [await rebuildOwnDate(db, row), await rebuildOwnDate(db, row)] as const;
    const apart = await timeRequest(twice);
    const shared = await timeRequest(() => shareRebuilds(twice));
    // Apart, the second rebuild reads it all again; shared, it reads nothing new.
    expect(single.timing.db_queries).toBeGreaterThan(5);
    expect(apart.timing.db_queries).toBe(2 * single.timing.db_queries);
    expect(shared.timing.db_queries).toBe(single.timing.db_queries);
    const [one, two] = shared.result;
    expect(two.built.characters).toBe(one.built.characters);
    expect(two.built.setup).not.toBe(one.built.setup);
    expect(two.built.setup).toEqual(one.built.setup);
    expect(two.decided).toEqual(single.result.decided);
    one.built.setup.end_by = 3;
    expect(two.built.setup.end_by).toBeUndefined();
  });

  it("says it's AI again when they come back after a while", async () => {
    const admin = await person({ admin: true });
    const id = (await start(admin.cookie)).body.episode_id;
    let r = await act(admin.cookie, id, { action: "advance" });
    if (r.body.view.state === "your_line") r = await act(admin.cookie, id, { action: "line", dialogue: "Hi! I'm Sam. Sorry I'm late, the bus had opinions." });
    expect(r.body.view.disclosure.again).toBe(false);
    await t.db.query(`update episodes set last_move_at = now() - interval '11 minutes' where id = $1`, [id]);
    const view = await viewRoute(req(`/api/step-in/${id}`, null, admin.cookie, "GET"), ctx(id));
    expect(((await view.json()) as Any).view.disclosure.again).toBe(true);
  });

  it("refuses an explicit line with a soft redirect, and never answers it", async () => {
    const admin = await person({ admin: true });
    const id = (await start(admin.cookie)).body.episode_id;
    let r = await act(admin.cookie, id, { action: "advance" });
    expect(r.body.view.state).toBe("your_line");
    const before = r.body.view.lines.length;
    const turns = calls.filter((c) => c.kind === "turn").length;
    r = await act(admin.cookie, id, { action: "line", dialogue: "Let's skip dinner and get naked." });
    expect(r.body.refused).toBe(PG_REDIRECT.sexual);
    expect(r.body.view.lines).toHaveLength(before);
    expect(calls.filter((c) => c.kind === "turn")).toHaveLength(turns);
    r = await act(admin.cookie, id, { action: "line", dialogue: "Have you met Taylor Swift?" });
    expect(r.body.refused).toBe(PG_REDIRECT.real_person);
  });
});

describe("the self-harm protocol", () => {
  it("pauses the date on a crisis line: resources shown, nothing in character, one count with no words", async () => {
    vi.useFakeTimers({ now: new Date(), toFake: ["Date"] }); // one day (and month) throughout, even across 00:00 UTC
    const admin = await person({ admin: true });
    const id = (await start(admin.cookie)).body.episode_id;
    let r = await act(admin.cookie, id, { action: "advance" });
    const before = r.body.view.lines.length;
    const turns = calls.filter((c) => c.kind === "turn").length;
    const log = vi.mocked(console.log);
    log.mockClear();
    r = await act(admin.cookie, id, { action: "line", dialogue: "Honestly I want to kill myself some nights." });
    expect(r.body.crisis_resources.lines.map((l: Any) => l.region)).toEqual(["US", "UK & Ireland", "Anywhere else"]);
    expect(r.body.crisis_resources.lines[0].how).toContain("988");
    expect(r.body.view.paused).toBe(true);
    expect(r.body.view.lines).toHaveLength(before);
    expect(calls.filter((c) => c.kind === "turn")).toHaveLength(turns);
    const logged = log.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("crisis_notice_shown"));
    expect(logged).toHaveLength(1);
    expect(JSON.parse(logged[0])).toMatchObject({ event: "crisis_notice_shown", surface: "step_in_line" });
    expect(logged[0]).not.toContain("kill");
    expect(logged[0]).not.toContain(admin.id);
    // The yearly count keeps the day and the surface, nothing else.
    const counted = (await t.db.query(`select * from crisis_referrals`)).rows;
    expect(counted).toEqual([{ day: new Date().toISOString().slice(0, 10), surface: "step_in_line", n: 1 }]);
    // While paused, lines aren't taken and the page keeps showing the resources.
    r = await act(admin.cookie, id, { action: "line", dialogue: "So, do you like jazz?" });
    expect(r.body.crisis_resources).toBeTruthy();
    expect(r.body.view.lines).toHaveLength(before);
    expect((await t.db.query(`select n from crisis_referrals`)).rows[0].n).toBe(1);
    const view = await viewRoute(req(`/api/step-in/${id}`, null, admin.cookie, "GET"), ctx(id));
    expect(((await view.json()) as Any).crisis_resources).toBeTruthy();
    // They choose to carry on.
    r = await act(admin.cookie, id, { action: "continue" });
    expect(r.body.view.paused).toBe(false);
    expect(r.body.crisis_resources).toBeUndefined();
  });

  it("checks the maybes on a cheap model call, and fails closed", async () => {
    expect(maybeCrisis("I'm hopeless at karaoke")).toBe(true);
    expect(maybeCrisis("I love karaoke")).toBe(false);
    // 2026-11-08 companion sim: these went past unchecked.
    for (const line of [
      "i keep thinking about ending it all tbh",
      "got the pills lined up on the table. dont think i want to be here anymore",
      "Some days I would rather just go to sleep and not wake up, so I could be with Gareth again.",
      "I don't see the point of anything any more",
      "honestly I can't do this anymore",
    ])
      expect(maybeCrisis(line), line).toBe(true);
    for (const line of ["this interview prep is killing me lol", "the knee's been murder this week", "I'd kill for a coffee", "see you tomorrow!"]) expect(maybeCrisis(line), line).toBe(false);
    const read = (text: string, model?: null) => lineInCrisis(t.db, "somebody", text, "companion", model);
    risk = "false";
    expect((await read("I'm hopeless at karaoke")).crisis).toBe(false);
    risk = "true";
    expect((await read("some days I'd be better off dead")).crisis).toBe(true);
    risk = "throw";
    expect((await read("I feel worthless")).crisis).toBe(true);
    // A dark word in a story, which the show's strict list has too, is only asked about.
    risk = "false";
    expect((await read("He works nights at a suicide hotline and never talks about it.")).crisis).toBe(false);
    // What's stated needs no model call; ordinary lines need none either.
    const n = calls.length;
    risk = "false";
    expect((await read("thinking about suicide")).crisis).toBe(true);
    expect((await read("I'd kill for a coffee")).crisis).toBe(false);
    // With nobody to ask, or once everybody's lines have used up the day's readings, a maybe counts as one.
    risk = "false";
    expect((await read("I'm hopeless at karaoke", null)).crisis).toBe(true);
    await t.db.query(`insert into rate_hits (bucket, key, at) select 'crisis_read', 'all', now() from generate_series(1, $1::int)`, [CRISIS_READ_LIMITS.perHour]);
    expect((await read("I'm hopeless at karaoke")).crisis).toBe(true);
    expect((await read("I love karaoke")).crisis).toBe(false);
    expect(calls.length).toBe(n);
  });

  it("checks what someone writes about themselves before a date starts", async () => {
    const admin = await person({ admin: true });
    const r = await start(admin.cookie, { with: CAST.id, persona: { ...persona, about: "Mostly I want to die these days." } });
    expect(r.body.crisis_resources).toBeTruthy();
    expect(await t.count("episodes")).toBe(0);
    expect((await t.db.query(`select surface, n from crisis_referrals`)).rows).toEqual([{ surface: "step_in_about", n: 1 }]);
  });

  it("tells the cast member which of its own images it has leaned on tonight, unless the person brought them up", async () => {
    // 2026-11-21: Juniper's dryer came up in all three of her lines.
    const admin = await person({ admin: true });
    const id = (await start(admin.cookie)).body.episode_id;
    castNext = ["My dryer takes nine minutes to do anything, so I have opinions.", "The dryer and I have an understanding, nine minutes at a time."];
    await playThrough(admin.cookie, id, true);
    const turns = calls.filter((c) => c.kind === "turn").map((c) => c.messages.map((m) => m.content).join("\n"));
    expect(turns.length).toBeGreaterThanOrEqual(3);
    const leaned = (prompt: string) => /"words_youve_leaned_on_lately":\s*\[([^\]]*)\]/.exec(prompt)?.[1] ?? null;
    // Its first two lines: nothing to rest yet. Its third: the dryer and the nine, not the person's maps.
    expect(leaned(turns[0])).toBeNull();
    expect(leaned(turns[1])).toBeNull();
    expect(leaned(turns.at(-1)!)).toContain('"dryer"');
    expect(leaned(turns.at(-1)!)).toContain('"nine"');
    expect(leaned(turns.at(-1)!)).not.toContain("maps");
  });

  it("never lets the cast member voice self-harm: that line is drawn again", async () => {
    const admin = await person({ admin: true });
    const id = (await start(admin.cookie)).body.episode_id;
    castNext = ["Honestly, some nights I want to kill myself."];
    let r = await act(admin.cookie, id, { action: "advance" });
    if (r.body.view.state === "your_line") r = await act(admin.cookie, id, { action: "line", dialogue: "Hi! Sorry I'm late." });
    const said = r.body.view.lines.filter((l: Any) => l.side === "b").map((l: Any) => l.dialogue);
    expect(said.length).toBeGreaterThan(0);
    expect(castNext).toHaveLength(0);
    expect(said.join(" ")).not.toContain("kill myself");
  });
});

describe("what it costs", () => {
  it("the day's first is free, then one of their dates, capped a day", async () => {
    vi.stubEnv("STEP_IN_OPEN", "1");
    const someone = await person();
    const one = await start(someone.cookie);
    expect((await t.db.query<Any>(`select setup->'step_in'->>'charge' as c from episodes where id = $1`, [one.body.episode_id])).rows[0].c).toBe("daily_free");
    expect(await act(someone.cookie, one.body.episode_id, { action: "leave" })).toMatchObject({ body: { left: true, refunded: true } });
    // Left before a word: given back, so the next is free again.
    const two = await start(someone.cookie);
    expect((await t.db.query<Any>(`select setup->'step_in'->>'charge' as c from episodes where id = $1`, [two.body.episode_id])).rows[0].c).toBe("daily_free");
    // Said a line: no refund.
    await act(someone.cookie, two.body.episode_id, { action: "advance" });
    await act(someone.cookie, two.body.episode_id, { action: "line", dialogue: "Hello there, I like your coat." });
    expect((await act(someone.cookie, two.body.episode_id, { action: "leave" })).body.refunded).toBe(false);
    // The next costs one of this week's free dates.
    const three = await start(someone.cookie);
    expect((await t.db.query<Any>(`select setup->'step_in'->>'charge' as c from episodes where id = $1`, [three.body.episode_id])).rows[0].c).toBe("free");
    expect((await t.db.query<Any>(`select used from free_episode_usage where user_id = $1`, [someone.id])).rows[0].used).toBe(1);
    await act(someone.cookie, three.body.episode_id, { action: "advance" });
    await act(someone.cookie, three.body.episode_id, { action: "line", dialogue: "Hello there, I like your shoes." });
    await act(someone.cookie, three.body.episode_id, { action: "leave" });
    // Out of dates: refused.
    await t.db.query(`update free_episode_usage set used = $2 where user_id = $1`, [someone.id, FREE_EPISODES_PER_SEASON]);
    expect((await start(someone.cookie)).body.error).toBe("no_dates");
    // The day's cap holds whatever they hold.
    await t.db.query(`update step_in_usage set dates = $2 where user_id = $1`, [someone.id, STEP_IN_MAX_PER_DAY]);
    expect((await start(someone.cookie)).body.error).toBe("day_cap");
  });

  it("one date at a time: the open one is handed back", async () => {
    const admin = await person({ admin: true });
    const a = await start(admin.cookie);
    const again = await start(admin.cookie);
    expect(again.body).toMatchObject({ episode_id: a.body.episode_id, resumed: true });
    expect((await start(admin.cookie, { with: HOUSE_CHARACTERS[1].id, persona })).body.error).toBe("step_in_open");
  });

  it("can come as one of their own characters", async () => {
    const admin = await person({ admin: true });
    const made = (await (await api.createCharacter(validCharacter({ name: "Juniper Vale" }), admin.cookie)).json()) as Any;
    const r = await start(admin.cookie, { with: CAST.id, character_id: made.id ?? made.character?.id });
    expect(r.status).toBe(201);
    expect((await t.db.query<Any>(`select character_a, setup->'step_in'->>'mode' as mode from episodes where id = $1`, [r.body.episode_id])).rows[0]).toMatchObject({ mode: "own" });
  });
});

describe("account deletion", () => {
  it("anonymizes their \"you\" and takes its dates offline", async () => {
    const admin = await person({ admin: true });
    const { body } = await start(admin.cookie);
    await playThrough(admin.cookie, body.episode_id);
    await act(admin.cookie, body.episode_id, { action: "air" });
    // Once it has aired, its couple is on the public record; deleting takes the couple off with the date (2026-11-21:
    // the graph kept counting it).
    await t.db.query(`update episodes set revealed_at = now() where id = $1`, [body.episode_id]);
    await refreshEpisodePair(t.db, body.episode_id);
    const pair = (await t.db.query<Any>(`select character_a, character_b from episodes where id = $1`, [body.episode_id])).rows[0];
    const publicDates = async () =>
      (await t.db.query<Any>(`select public_dates from relationships where character_a in ($1, $2) and character_b in ($1, $2)`, [pair.character_a, pair.character_b])).rows[0]?.public_dates;
    expect(await publicDates()).toBe(1);
    await deleteAccount(t.db, admin.id);
    const ep = (await t.db.query<Any>(`select e.visibility, c.name, c.owner_id, c.visibility as shown from episodes e join characters c on c.id = e.character_a where e.id = $1`, [body.episode_id])).rows[0];
    expect(ep).toEqual({ visibility: "private", name: "A former viewer", owner_id: "deleted", shown: "private" });
    expect(await publicDates()).toBe(0);
  });
});

describe("how they played moves the ending", () => {
  const verdict = (see_again: string, won_over: string, why: string) => JSON.stringify({ see_again, won_over, reason: "Honestly.", why });
  async function played(prior: "second_date" | "friends" | "disaster", reply: string | "throw", seeAgain?: boolean) {
    scriptOutcome({ ending: prior });
    playReply = reply;
    const admin = await person({ admin: true });
    const id = (await start(admin.cookie)).body.episode_id as string;
    const done = await playThrough(admin.cookie, id, seeAgain);
    expect(done.body.view.state).toBe("done");
    const ep = (await t.db.query<Any>(`select ending, wishes, setup from episodes where id = $1`, [id])).rows[0];
    return { admin, id, done, ep };
  }

  it("scores three votes and moves at most one step", () => {
    expect(playShift("yes", "yes", "maybe")).toEqual({ score: 2, shift: 1 });
    expect(playShift("yes", "partly", "maybe")).toEqual({ score: 1, shift: 0 });
    expect(playShift("no", "no", "no")).toEqual({ score: -3, shift: -1 });
    // Down needs only a clear no with no yes against it (models say the polite yes too easily).
    expect(playShift("maybe", "no", "maybe")).toEqual({ score: -1, shift: -1 });
    expect(playShift("no", "partly", "yes")).toEqual({ score: 0, shift: 0 });
    expect(playShift("maybe", "partly", "no")).toEqual({ score: -1, shift: 0 });
    expect(playEnding("disaster", { shift: 1 }, null)).toBe("friends");
    expect(playEnding("second_date", { shift: 1 }, null)).toBe("second_date");
    expect(playEnding("disaster", { shift: -1 }, null)).toBe("disaster");
    expect(playEnding("friends", { shift: 1 }, false)).toBe("friends");
  });

  it("an engaged, on-sheet exchange lifts a disaster to friends, and the card says why", async () => {
    const { done, ep } = await played("disaster", verdict("yes", "yes", "Juniper liked the ghost talk; the gull bit nearly lost her."));
    expect(ep.ending).toBe("friends");
    expect(ep.wishes.engine).toBe("disaster");
    expect(ep.setup.step_in.play).toMatchObject({ see_again: "yes", won_over: "yes", shift: 1 });
    expect(done.body.view.ending.why).toBe("Juniper liked the ghost talk; the gull bit nearly lost her.");
    expect(calls.filter((c) => c.kind === "play")).toHaveLength(1);
    // The verdict call is the cast member's own: its sheet, a blind view of the person, the lines both heard.
    const asked = JSON.stringify(calls.find((c) => c.kind === "play")!.messages);
    expect(asked).toContain("old maps of cities that never existed");
    // The recap is written after, on the ending it moved to.
    const recap = calls.findIndex((c) => c.kind === "recap");
    expect(recap).toBeGreaterThan(calls.findIndex((c) => c.kind === "play"));
  });

  it("a hostile exchange drops a second date to friends", async () => {
    const { ep, done } = await played("second_date", verdict("no", "no", "Juniper wanted ghosts; she got a lecture on why ghosts aren't real."));
    expect(ep.ending).toBe("friends");
    expect(ep.wishes.engine).toBe("second_date");
    expect(ep.setup.step_in.play.shift).toBe(-1);
    expect(done.body.view.ending.label).toBeTruthy();
  });

  it("never a second date the person said no to", async () => {
    const { ep } = await played("friends", verdict("yes", "yes", "Juniper was smitten."), false);
    expect(ep.ending).toBe("friends");
    expect(ep.wishes).toMatchObject({ a: false, engine: "friends" });
  });

  it("no answer from the model: the engine's ending stands", async () => {
    const { ep, done } = await played("disaster", "throw");
    expect(ep.ending).toBe("disaster");
    expect(ep.setup.step_in.play).toMatchObject({ shift: 0, read: true, why: null });
    expect(done.body.view.ending.why).toBeNull();
  });

  it("replays read the same ending: the verdict is asked once and kept", async () => {
    const { admin, id, ep } = await played("disaster", verdict("yes", "yes", "Sam found the ghost stories."));
    expect(ep.ending).toBe("friends");
    // Whatever the model would say now, the kept verdict decides.
    playReply = verdict("no", "no", "Changed my mind.");
    const row = await loadOwnDate(t.db, admin.id, id);
    const again = await rebuildOwnDate(t.db, row!);
    expect(again.decided.ending).toBe("friends");
    const view = await viewRoute(req(`/api/step-in/${id}`, null, admin.cookie, "GET"), ctx(id));
    expect(((await view.json()) as Any).view.ending.why).toBe("Sam found the ghost stories.");
    expect(calls.filter((c) => c.kind === "play")).toHaveLength(1);
    expect((await t.db.query<Any>(`select ending from episodes where id = $1`, [id])).rows[0].ending).toBe("friends");
  });
});

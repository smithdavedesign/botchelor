import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as startRoute } from "@/app/api/step-in/route";
import { GET as viewRoute, POST as actRoute } from "@/app/api/step-in/[id]/route";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { setModelForTests, type ChatMessage } from "@/lib/model";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { COACH_LINE_MAX, coachMessages, parseCoach, STEP_IN_COACH_TRIES } from "@/lib/step-in-coach";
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

const CAST = HOUSE_CHARACTERS[0];
const PLAN_LINK = "https://buy.stripe.com/test_coach";
const NOTES = {
  landed: "Your line about maps of cities that never existed got a real question back. Curiosity worked.",
  flat: "You answered three questions in a row without asking one. It started to sound like an interview.",
  try_next: "Next time, ask what the wobbly table reminds them of, then stay on their answer for two lines.",
};
let coachReply: string | "throw" = JSON.stringify(NOTES);
let coachCalls: ChatMessage[][] = [];

beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  setSeasonCastForTests([HOUSE_CHARACTERS[0].id, HOUSE_CHARACTERS[1].id]);
  scriptOutcome({ ending: "friends" });
  coachReply = JSON.stringify(NOTES);
  coachCalls = [];
  let n = 0;
  setModelForTests({
    async complete(messages) {
      const system = messages[0]?.content ?? "";
      if (system.startsWith("You are the date coach")) {
        coachCalls.push(messages);
        if (coachReply === "throw") throw new Error("model down");
        return coachReply;
      }
      if (system.startsWith("You check one message")) return `{"risk": false}`;
      if (system.startsWith("You have just finished a date")) return JSON.stringify({ see_again: "maybe", won_over: "partly", reason: "Nice enough.", why: "It never quite caught." });
      if (system.startsWith("You are the showrunner")) return episodeJson();
      if (system.startsWith("You are one fictional adult")) {
        return JSON.stringify({ dialogue: `A line from the cast, number ${++n}, about the wobbly table.`, action: "", emotion: "warm", interest_signal: 0.6, feeling: "curious", thought: `thought ${n}` });
      }
      return "{}";
    },
  });
});
afterEach(() => {
  setSeasonCastForTests(null);
  setModelForTests(null);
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
const persona = { name: "Sam", pronouns: "they/them", age: 31, about: "Bakes too much bread and laughs at their own jokes." };

async function start(cookie: string) {
  const res = await startRoute(req("/api/step-in", { with: CAST.id, persona, format: "speed_date" }, cookie));
  return { status: res.status, body: (await res.json()) as Any };
}
async function act(cookie: string, id: string, body: Record<string, unknown>) {
  const res = await actRoute(req(`/api/step-in/${id}`, body, cookie), ctx(id));
  return { status: res.status, body: (await res.json()) as Any };
}
async function playThrough(cookie: string, id: string) {
  let r = await act(cookie, id, { action: "advance" });
  let i = 0;
  while (r.body.view?.state === "your_line" && i < 30) r = await act(cookie, id, { action: "line", dialogue: `My line ${i++}: I collect old maps of cities that never existed.` });
  if (r.body.view?.state === "finishing") r = await act(cookie, id, { action: "advance" });
  expect(r.body.view.state).toBe("done");
  return r;
}
/** A finished date of theirs. */
async function finished(who: { cookie: string }) {
  const started = await start(who.cookie);
  expect(started.status, JSON.stringify(started.body)).toBe(201);
  const id = started.body.episode_id as string;
  return { id, done: await playThrough(who.cookie, id) };
}

describe("the coach's notes, read from the model", () => {
  it("takes three notes, cut to length, and nothing less", () => {
    expect(parseCoach(JSON.stringify(NOTES))).toEqual(NOTES);
    expect(parseCoach("```json\n" + JSON.stringify(NOTES) + "\n```")).toEqual(NOTES);
    const long = parseCoach(JSON.stringify({ ...NOTES, flat: `You kept ${"going on and on ".repeat(30)}` }));
    expect(long!.flat.length).toBeLessThanOrEqual(COACH_LINE_MAX);
    expect(long!.flat.endsWith("…")).toBe(true);
    expect(parseCoach(JSON.stringify({ landed: NOTES.landed, flat: NOTES.flat }))).toBeNull();
    expect(parseCoach(JSON.stringify({ ...NOTES, try_next: "Smile." }))).toBeNull();
    expect(parseCoach("The date went fine.")).toBeNull();
  });

  it("reads the lines and the verdict, and nothing from anyone's sheet", () => {
    const messages = coachMessages({
      player: "Sam",
      cast: "Juniper",
      transcript: [
        { side: "b", dialogue: "You found the one table that wobbles.", action: "" },
        { side: "a", dialogue: "I chose it on purpose.", action: "steadies the table" },
      ],
      ending: "friends",
      play: { see_again: "maybe", won_over: "partly", why: "It never quite caught." },
    });
    const data = JSON.parse(messages[1].content as string);
    expect(Object.keys(data).sort()).toEqual(["how_it_ended", "the_cast_member", "the_date", "the_player"]);
    expect(data.the_date).toEqual([
      { who: "the_cast_member", said: "You found the one table that wobbles." },
      { who: "the_player", said: "I chose it on purpose.", did: "steadies the table" },
    ]);
    expect(data.how_it_ended).toEqual({ ending: "just friends", would_see_you_again: "maybe", won_over: "partly", producer_note: "It never quite caught." });
    // A verdict the show never got (`read`) isn't passed off as the cast member's answer.
    const blind = JSON.parse(coachMessages({ player: "Sam", cast: "Juniper", transcript: [], ending: "disaster", play: { see_again: "no", won_over: "partly", why: null, read: true } })[1].content as string);
    expect(blind.how_it_ended).toEqual({ ending: "a disaster" });
  });
});

describe("asking the coach", () => {
  it("waits for the date to end, then writes the notes once and keeps them", async () => {
    const admin = await person({ admin: true });
    const started = await start(admin.cookie);
    const id = started.body.episode_id as string;
    const early = await act(admin.cookie, id, { action: "coach" });
    expect([early.status, early.body.error]).toEqual([409, "not_over"]);
    expect(coachCalls).toHaveLength(0);

    const done = await playThrough(admin.cookie, id);
    // The scorecard's two answers are the cast member's own, from the verdict: no call for those.
    expect(done.body.view.ending.card).toEqual({ see_again: "maybe", won_over: "partly", coach: null, ask: "free" });

    const asked = await act(admin.cookie, id, { action: "coach" });
    expect(asked.status).toBe(200);
    expect(asked.body.view.ending.card.coach).toEqual(NOTES);
    expect(coachCalls).toHaveLength(1);
    // The coach heard the person's lines, and never the cast member's hidden sheet.
    const heard = JSON.stringify(coachCalls[0]);
    expect(heard).toContain("old maps of cities that never existed");
    expect(heard).not.toContain(CAST.dealbreaker);

    coachReply = JSON.stringify({ ...NOTES, landed: "Something else entirely happened this time around." });
    const again = await act(admin.cookie, id, { action: "coach" });
    expect(again.body.view.ending.card.coach).toEqual(NOTES);
    const view = (await (await viewRoute(req(`/api/step-in/${id}`, null, admin.cookie, "GET"), ctx(id))).json()) as Any;
    expect(view.view.ending.card.coach).toEqual(NOTES);
    expect(coachCalls).toHaveLength(1);
  });

  it("says so when the model has nothing usable, and stops asking for that date after a few tries", async () => {
    const admin = await person({ admin: true });
    const { id } = await finished(admin);
    coachReply = "throw";
    for (let i = 0; i < STEP_IN_COACH_TRIES; i++) {
      const r = await act(admin.cookie, id, { action: "coach" });
      expect([r.status, r.body.error]).toEqual([409, "coach_busy"]);
    }
    coachReply = JSON.stringify(NOTES);
    const out = await act(admin.cookie, id, { action: "coach" });
    expect([out.status, out.body.error]).toEqual([409, "coach_out"]);
    const view = (await (await viewRoute(req(`/api/step-in/${id}`, null, admin.cookie, "GET"), ctx(id))).json()) as Any;
    expect(view.view.ending.card).toMatchObject({ coach: null, ask: "out" });
  });

  it("is someone else's date: not found", async () => {
    const admin = await person({ admin: true });
    const { id } = await finished(admin);
    const other = await person({ admin: true });
    expect((await act(other.cookie, id, { action: "coach" })).status).toBe(404);
    expect(coachCalls).toHaveLength(0);
  });
});

describe("free once, then with the Companion Plan", () => {
  /** A second finished date for the same person: their day's free date is used, so the first one's row is cleared. */
  async function another(who: { id: string; cookie: string }) {
    await t.db.query(`delete from step_in_usage where user_id = $1`, [who.id]);
    return finished(who);
  }

  it("the first notes are free; the next ask is sent to the plan, and a member gets them", async () => {
    vi.stubEnv("COMPANION_PLAN_LINK", PLAN_LINK);
    const sam = await person();
    const first = await finished(sam);
    expect(first.done.body.view.ending.card.ask).toBe("free");
    expect((await act(sam.cookie, first.id, { action: "coach" })).body.view.ending.card.coach).toEqual(NOTES);

    const second = await another(sam);
    expect(second.done.body.view.ending.card).toMatchObject({ coach: null, ask: "plan" });
    const refused = await act(sam.cookie, second.id, { action: "coach" });
    expect([refused.status, refused.body.error]).toEqual([402, "needs_plan"]);
    expect(refused.body.next).toEqual([{ href: "/pricing", label: "See the Companion Plan", track: "step-in-coach-plan" }]);
    expect(coachCalls).toHaveLength(1);
    // The date they already have notes on still reads them.
    expect((await act(sam.cookie, first.id, { action: "coach" })).body.view.ending.card.coach).toEqual(NOTES);

    await t.db.query(`insert into plan_entitlements (user_id, plan, status, subscribed_at) values ($1, 'companion', 'active', now())`, [sam.id]);
    const member = await act(sam.cookie, second.id, { action: "coach" });
    expect(member.status).toBe(200);
    expect(member.body.view.ending.card.coach).toEqual(NOTES);
    expect(coachCalls).toHaveLength(2);
  });

  it("while the plan isn't on sale, nobody is sent to it", async () => {
    const sam = await person();
    const first = await finished(sam);
    await act(sam.cookie, first.id, { action: "coach" });
    const second = await another(sam);
    expect(second.done.body.view.ending.card.ask).toBe("free");
    expect((await act(sam.cookie, second.id, { action: "coach" })).status).toBe(200);
  });
});

describe("playing it again", () => {
  it("the next date with the same cast member opens with what the coach said to try", async () => {
    const admin = await person({ admin: true });
    const first = await finished(admin);
    // No notes yet: no tip.
    const plain = await start(admin.cookie);
    const before = await act(admin.cookie, plain.body.episode_id, { action: "advance" });
    expect(before.body.view.tip).toBeNull();
    await act(admin.cookie, plain.body.episode_id, { action: "leave" });

    await act(admin.cookie, first.id, { action: "coach" });
    const redo = await start(admin.cookie);
    const live = await act(admin.cookie, redo.body.episode_id, { action: "advance" });
    expect(live.body.view.tip).toBe(NOTES.try_next);
    // A finished date has its own card; the tip is for the one being played.
    const done = await playThrough(admin.cookie, redo.body.episode_id);
    expect(done.body.view.tip).toBeUndefined();
  });
});

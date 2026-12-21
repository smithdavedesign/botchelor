// A companion asks how a plan went, on the evening of its day (lib/follow-up-texts.ts, lib/follow-up-texts-pass.ts;
// docs/companions.md "Asking how it went"): the switch under the switch, the quiet hours, when and how often, what the
// notification shows, and that a plan told in the last thing someone said is read without their coming back first.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as actRoute } from "@/app/api/companion/[id]/route";
import { exportAccount } from "@/lib/account";
import { signSession } from "@/lib/auth";
import { getThread, openThread, sendMessage, setCompanionModelForTests, setFollowUps, setTexts } from "@/lib/companion";
import { ledgerForPrompt, openLoops } from "@/lib/companion-ledger";
import { followUpCue, followUpDecision, FOLLOW_UPS_UNANSWERED, PRIVATE_NOTICE, quietHoursOf, type FollowUpAround } from "@/lib/follow-up-texts";
import { sendFollowUpTexts } from "@/lib/follow-up-texts-pass";
import { HOUSE_CHARACTERS } from "@/lib/house";
import type { ChatMessage } from "@/lib/model";
import { saveSubscription, setPushSenderForTests } from "@/lib/push";
import { localDay } from "@/lib/quiet-hours";
import { BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

// The memory draw after a reply runs in the background; here only the pass reads a sitting.
vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: () => {} }));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let t: Awaited<ReturnType<typeof startTestDb>>;

beforeAll(async () => {
  t = await startTestDb();
});

afterAll(async () => {
  await t.close();
});

const [CAST, OTHER] = HOUSE_CHARACTERS;
const LA = "America/Los_Angeles";
const QUIET = { quiet_from: 22, quiet_to: 8, time_zone: LA };
const HOUR = 3_600_000;

/** Pacific time is eight hours behind UTC in December: "2026-12-11 18:20" there. */
const la = (s: string) => new Date(`${s.replace(" ", "T")}:00-08:00`);
const WEDNESDAY = la("2026-12-09 20:00");
const FRIDAY = "2026-12-11";
const FRIDAY_EVENING = la("2026-12-11 18:20");

/** What the next sitting's read finds, and the drafts the writer gives in turn (the last one again after that). */
let digest: Record<string, unknown> = {};
let drafts: (string | (() => Promise<string>))[] = [];
let asked: ChatMessage[][] = [];
const words = (text: string, isPrivate: unknown = false) => JSON.stringify({ messages: [text], private: isPrivate });

beforeEach(async () => {
  await t.reset();
  await t.db.query(`delete from notifications`);
  await t.db.query(`delete from notification_mutes`);
  await t.db.query(`delete from companion_prefs`);
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  digest = {};
  drafts = [words("So, how did the interview go?")];
  asked = [];
  setCompanionModelForTests({
    async complete(messages) {
      const system = messages[0]?.content ?? "";

      if (system.startsWith("You check one message")) return `{"risk": false}`;

      if (system.startsWith("You keep ")) return JSON.stringify(digest);

      if (!system.startsWith("You are ")) return "{}";

      if (!messages.at(-1)!.content.includes("You're texting them first")) return JSON.stringify({ messages: ["Good luck. Tell me everything after."] });
      asked.push(messages);
      const next = drafts.length > 1 ? drafts.shift()! : drafts[0];

      return typeof next === "string" ? next : next();
    },
  });
});

afterEach(() => {
  setCompanionModelForTests(null);
  setPushSenderForTests(null);
  vi.unstubAllEnvs();
});

/** Someone's thread with a character, last talked in at `at`, everything said read, and asking on unless `off`. */
async function thread(o: { user?: string; character?: string; at?: Date; off?: boolean; quiet?: Partial<typeof QUIET> } = {}) {
  const user = o.user ?? crypto.randomUUID();
  const at = o.at ?? WEDNESDAY;
  const opened = await openThread(t.db, user, o.character ?? CAST.id, at, { opener: false });

  if (!opened.ok) throw new Error("no thread");
  const id = opened.thread_id;
  await t.db.query(`update companion_threads set last_at = $2, recaps_upto = $2 where id = $1`, [id, at.toISOString()]);

  if (!o.off) {
    await setTexts(t.db, user, id, true);
    await setFollowUps(t.db, user, id, { on: true, ...QUIET, ...o.quiet });
  }

  return { user, id };
}

const followUp = async (threadId: string, text = "Ask how their interview at the bank went", due: string | null = FRIDAY, at: Date = WEDNESDAY) => {
  const id = crypto.randomUUID();
  await t.db.query(`insert into companion_loops (id, thread_id, text, due_on, from_at, to_at, created_at) values ($1, $2, $3, $4, $5, $5, $5)`, [id, threadId, text, due, at.toISOString()]);

  return id;
};

const texts = async (threadId: string) =>
  (await t.db.query<{ text: string; action: string }>(`select text, action from companion_messages where thread_id = $1 and role = 'character' and action like 'follow_up:%' order by created_at, id`, [threadId])).rows;

const notices = async (user: string) => (await t.db.query<Any>(`select title, body, link from notifications where user_id = $1 order by created_at, id`, [user])).rows;

describe("when a follow-up is asked", () => {
  const f = { text: "Ask how the interview went", due_on: FRIDAY, told_at: WEDNESDAY };
  const quietly: FollowUpAround = { last_asked: null, unanswered: 0 };
  const at = (when: string, o: Partial<FollowUpAround> = {}, quiet = QUIET) => followUpDecision(quiet, f, { ...quietly, ...o }, la(when));

  it("is from six in the evening on its day where they are, then up to two days after, outside their quiet hours", () => {
    expect(at("2026-12-10 19:00")).toEqual({ ask: false, why: "too_soon" });
    expect(at("2026-12-11 17:59")).toEqual({ ask: false, why: "too_soon" });
    expect(at("2026-12-11 18:00")).toEqual({ ask: true, days: 0 });
    expect(at("2026-12-11 22:10")).toEqual({ ask: false, why: "quiet_hours" });
    expect(at("2026-12-12 07:20")).toEqual({ ask: false, why: "quiet_hours" });
    expect(at("2026-12-12 08:20")).toEqual({ ask: true, days: 1 });
    expect(at("2026-12-13 12:20")).toEqual({ ask: true, days: 2 });
    expect(at("2026-12-14 12:20")).toEqual({ ask: false, why: "too_late" });
    // The same moment is already Saturday in Tokyo, and still Friday afternoon in Honolulu.
    expect(followUpDecision({ ...QUIET, time_zone: "Asia/Tokyo" }, f, quietly, la("2026-12-11 18:00"))).toEqual({ ask: true, days: 1 });
    expect(followUpDecision({ ...QUIET, time_zone: "Pacific/Honolulu" }, f, quietly, la("2026-12-11 18:00"))).toEqual({ ask: false, why: "too_soon" });
    expect(localDay(la("2026-12-11 18:00"), "Asia/Tokyo")).toBe("2026-12-12");
  });

  it("is once a day at most, stops after two with no answer, and never for a day already gone when they told it", () => {
    expect(at("2026-12-11 19:20", { last_asked: la("2026-12-11 18:20") })).toEqual({ ask: false, why: "day_pace" });
    expect(at("2026-12-11 19:20", { last_asked: la("2026-12-10 18:20") })).toEqual({ ask: true, days: 0 });
    expect(at("2026-12-11 19:20", { unanswered: FOLLOW_UPS_UNANSWERED })).toEqual({ ask: false, why: "unanswered" });
    expect(followUpDecision(QUIET, { ...f, told_at: la("2026-12-12 10:00") }, quietly, la("2026-12-12 18:20"))).toEqual({ ask: false, why: "already_over" });
    // Told that same day is fine, and no quiet hours at all is a choice.
    expect(followUpDecision(QUIET, { ...f, told_at: la("2026-12-11 09:00") }, quietly, FRIDAY_EVENING)).toEqual({ ask: true, days: 0 });
    expect(at("2026-12-12 03:00", {}, { ...QUIET, quiet_from: 0, quiet_to: 0 })).toEqual({ ask: true, days: 1 });
  });

  it("asks the writer for one thing, on the right day, without guilt", () => {
    const today = followUpCue(f, 0, FRIDAY_EVENING, LA);
    expect(today).toContain('"Ask how the interview went"');
    expect(today).toContain("Its day was today, and it's evening where they are.");
    expect(today).toContain("still to come tonight");
    const later = followUpCue(f, 1, la("2026-12-12 08:20"), LA);
    expect(later).toContain("Its day was yesterday, and it's morning where they are.");
    expect(later).not.toContain("still to come tonight");
    expect(later).toContain("Never say you missed them");
  });
});

describe("the text", () => {
  it("comes on the evening of a day they mentioned and left, once, in the character's words, on their phone too", async () => {
    const { user, id } = await thread();
    vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
    vi.stubEnv("VAPID_PRIVATE_KEY", ["pri", "vate"].join(""));
    await saveSubscription(t.db, user, { endpoint: "https://fcm.googleapis.com/fcm/send/abc123", keys: { p256dh: "BKey", auth: "auth" } });
    const pushed: Any[] = [];
    setPushSenderForTests(async (_sub, payload) => {
      pushed.push(JSON.parse(payload));

      return { statusCode: 201 };
    });
    // One line and its answer on Wednesday night, and they close the app.
    const said = await sendMessage(t.db, user, id, "My interview at the bank is on Friday, wish me luck!", WEDNESDAY);
    expect(said.ok).toBe(true);
    digest = { recap: "They have an interview at the bank on Friday and asked for luck.", follow_ups: [{ text: "Ask how their interview at the bank went", due: FRIDAY }] };

    // Mid-conversation nothing is read; four quiet hours on, the sitting is, and its day hasn't come.
    expect(await sendFollowUpTexts(t.db, new Date(WEDNESDAY.getTime() + HOUR))).toMatchObject({ read: 0, looked: 0, sent: 0 });
    expect(await sendFollowUpTexts(t.db, new Date(WEDNESDAY.getTime() + 5 * HOUR))).toMatchObject({ read: 1, sent: 0 });
    expect((await openLoops(t.db, id)).map((l) => [l.text, l.due_on])).toEqual([["Ask how their interview at the bank went", FRIDAY]]);
    expect(await sendFollowUpTexts(t.db, la("2026-12-11 17:20"))).toMatchObject({ read: 0, looked: 1, sent: 0, skipped: { too_soon: 1 } });

    expect(await sendFollowUpTexts(t.db, FRIDAY_EVENING)).toMatchObject({ looked: 1, sent: 1, failed: 0, stopped: "done" });
    const [loop] = await openLoops(t.db, id);
    expect(await texts(id)).toEqual([{ text: "So, how did the interview go?", action: `follow_up:${loop.id}` }]);
    expect(await notices(user)).toEqual([{ title: `💬 ${CAST.name.split(" ")[0]} texted you`, body: "So, how did the interview go?", link: `/companion/${id}` }]);
    expect(pushed).toEqual([{ title: `💬 ${CAST.name.split(" ")[0]} texted you`, body: "So, how did the interview go?", url: `/companion/${id}` }]);
    // The AI notice went in first: they'd been away two days.
    const view = await getThread(t.db, user, id);

    if (!view.ok) throw new Error("no view");
    expect(view.view.messages.slice(-2).map((m) => m.role)).toEqual(["system", "character"]);
    expect(view.view.messages.at(-1)!.action).toBeNull();
    // The writer was told their day, not UTC's (already Saturday there), and what they'd said.
    expect(asked[0][0].content).toContain("Today is Friday, December 11.");
    expect(asked[0].map((m) => m.content).join("\n")).toContain("wish me luck!");

    // Once: the next hours send nothing, and the chat's own prompt no longer carries it, though it's open until answered.
    expect(await sendFollowUpTexts(t.db, la("2026-12-11 19:20"))).toMatchObject({ looked: 0, sent: 0 });
    expect(await sendFollowUpTexts(t.db, la("2026-12-12 18:20"))).toMatchObject({ looked: 0, sent: 0 });
    expect((await ledgerForPrompt(t.db, id, "", FRIDAY_EVENING)).loops).toEqual([]);
    expect(await openLoops(t.db, id)).toHaveLength(1);
  });

  it("keeps a private subject off the notification, and one the writer didn't mark", async () => {
    for (const mark of [true, null, "no"]) {
      const { user, id } = await thread();
      await followUp(id, "Ask how their scan went");
      drafts = [words("How was the scan?", mark)];
      expect(await sendFollowUpTexts(t.db, FRIDAY_EVENING)).toMatchObject({ sent: 1 });
      expect((await texts(id))[0].text).toBe("How was the scan?");
      expect((await notices(user))[0].body).toBe(PRIVATE_NOTICE);
    }
  });

  it("waits for morning when that evening is quiet hours, and says it was yesterday", async () => {
    const { id } = await thread({ quiet: { quiet_from: 17, quiet_to: 9 } });
    await followUp(id);
    expect(await sendFollowUpTexts(t.db, FRIDAY_EVENING)).toMatchObject({ sent: 0, skipped: { quiet_hours: 1 } });
    expect(await sendFollowUpTexts(t.db, la("2026-12-12 08:20"))).toMatchObject({ sent: 0, skipped: { quiet_hours: 1 } });
    expect(await sendFollowUpTexts(t.db, la("2026-12-12 09:20"))).toMatchObject({ sent: 1 });
    expect(asked[0].at(-1)!.content).toContain("Its day was yesterday");
  });

  it("is one a day from all their companions together, and stops after two unanswered until they write", async () => {
    const { user, id } = await thread();
    const other = await thread({ user, character: OTHER.id, at: la("2026-12-08 12:00") });
    await followUp(id);
    await followUp(id, "Ask how dinner with their sister was", "2026-12-12");
    await followUp(id, "Ask how the move went", "2026-12-13");
    await followUp(other.id, "Ask how the interview went");
    expect(await sendFollowUpTexts(t.db, FRIDAY_EVENING)).toMatchObject({ sent: 1, skipped: { day_pace: 1 } });
    expect(await texts(id)).toHaveLength(1);
    expect(await sendFollowUpTexts(t.db, la("2026-12-12 18:20"))).toMatchObject({ sent: 1 });
    expect(await texts(id)).toHaveLength(2);
    // Two with no word back: this one asks no more, and the other companion's turn comes.
    expect(await sendFollowUpTexts(t.db, la("2026-12-13 18:20"))).toMatchObject({ sent: 1, skipped: { unanswered: 1 } });
    expect(await texts(other.id)).toHaveLength(1);
    // They write, and it may again.
    await sendMessage(t.db, user, id, "Sorry, busy week! It went fine.", la("2026-12-14 09:00"));
    expect(await sendFollowUpTexts(t.db, la("2026-12-14 18:20"))).toMatchObject({ read: 1, sent: 1 });
    expect(await texts(id)).toHaveLength(3);
  });

  it("never asks what they've already told it, nor in the middle of a conversation", async () => {
    const { user, id } = await thread();
    await followUp(id);
    await sendMessage(t.db, user, id, "The interview went great, I got it!", la("2026-12-11 15:00"));
    // Still talking: the chat itself can bring it up.
    expect(await sendFollowUpTexts(t.db, FRIDAY_EVENING)).toMatchObject({ read: 0, looked: 0, sent: 0 });
    // Once it's over the sitting is read first, and that closes it.
    digest = { recap: "The interview went great and they got the job.", follow_ups: [], done: [1] };
    expect(await sendFollowUpTexts(t.db, la("2026-12-11 19:20"))).toMatchObject({ read: 1, looked: 0, sent: 0 });
    expect(await texts(id)).toEqual([]);
  });

  it("holds the words to the show's line and to no guilt: drawn once more, then nothing, and tried again six hours on", async () => {
    const { user, id } = await thread();
    await followUp(id);
    drafts = [words("Where have you been? I've been waiting to hear."), words("How did it go at the bank?")];
    expect(await sendFollowUpTexts(t.db, FRIDAY_EVENING)).toMatchObject({ sent: 1 });
    expect((await texts(id))[0].text).toBe("How did it go at the bank?");
    expect(asked[1][0].content).toContain("just ask, lightly");

    const second = await thread();
    await followUp(second.id);
    drafts = [words("You promised to tell me. Let's have sex tonight.")];
    expect(await sendFollowUpTexts(t.db, FRIDAY_EVENING)).toMatchObject({ sent: 0, failed: 1 });
    expect(await texts(second.id)).toEqual([]);
    expect(await notices(second.user)).toEqual([]);
    drafts = [words("How did it go?")];
    expect(await sendFollowUpTexts(t.db, la("2026-12-11 21:20"))).toMatchObject({ looked: 0, sent: 0 });
    expect(await sendFollowUpTexts(t.db, la("2026-12-12 08:20"))).toMatchObject({ sent: 1 });
    expect(await notices(user)).toHaveLength(1);
  });

  it("goes to nobody who can't answer, muted texts, paused, closed it or has no day; and two passes at once send one", async () => {
    const out = await thread();
    await followUp(out.id);
    await t.db.query(`insert into companion_usage (user_id, day, replies) values ($1, '2026-12-12', 500)`, [out.user]);
    expect(await sendFollowUpTexts(t.db, FRIDAY_EVENING)).toMatchObject({ sent: 0, skipped: { out_of_replies: 1 } });
    await t.db.query(`delete from companion_usage`);

    const muted = await thread();
    await followUp(muted.id);
    await t.db.query(`insert into notification_mutes (user_id, type) values ($1, 'texts')`, [muted.user]);
    const paused = await thread();
    await followUp(paused.id);
    await t.db.query(`update companion_threads set paused_at = $2 where id = $1`, [paused.id, WEDNESDAY.toISOString()]);
    const closed = await thread();
    await t.db.query(`update companion_loops set status = 'done' where id = $1`, [await followUp(closed.id)]);
    const undated = await thread();
    await followUp(undated.id, "Tell them the rest of the lighthouse story", null);

    const both = await Promise.all([sendFollowUpTexts(t.db, FRIDAY_EVENING), sendFollowUpTexts(t.db, FRIDAY_EVENING)]);
    expect(both.reduce((n, r) => n + r.sent, 0)).toBe(1);
    expect(await texts(out.id)).toHaveLength(1);

    for (const x of [muted, paused, closed, undated]) expect(await texts(x.id)).toEqual([]);
  });

  it("isn't sent when they write, or turn it off, while it's being written", async () => {
    const wrote = await thread();
    await followUp(wrote.id);
    drafts = [
      async () => {
        await t.db.query(`update companion_threads set last_at = $2 where id = $1`, [wrote.id, FRIDAY_EVENING.toISOString()]);

        return words("How did it go?");
      },
    ];
    expect(await sendFollowUpTexts(t.db, FRIDAY_EVENING)).toMatchObject({ sent: 0, skipped: { changed: 1 } });
    const off = await thread();
    await followUp(off.id);
    drafts = [
      async () => {
        await setFollowUps(t.db, off.user, off.id, { on: false });

        return words("How did it go?");
      },
    ];
    expect(await sendFollowUpTexts(t.db, FRIDAY_EVENING)).toMatchObject({ sent: 0, skipped: { changed: 1 } });
    expect([...(await texts(wrote.id)), ...(await texts(off.id))]).toEqual([]);
  });

  it("stops at its count and its time, says nothing when the writer is down, and FOLLOW_UP_TEXTS=0 stops it", async () => {
    for (let i = 0; i < 3; i++) await followUp((await thread()).id);
    expect(await sendFollowUpTexts(t.db, FRIDAY_EVENING, { max: 1 })).toMatchObject({ sent: 1, stopped: "max" });
    let tick = 0;
    expect(await sendFollowUpTexts(t.db, FRIDAY_EVENING, { budgetMs: 5, clock: () => (tick += 10) })).toMatchObject({ sent: 0, stopped: "time" });
    vi.stubEnv("FOLLOW_UP_TEXTS", "0");
    expect(await sendFollowUpTexts(t.db, FRIDAY_EVENING)).toMatchObject({ sent: 0, stopped: "off" });
    vi.unstubAllEnvs();
    drafts = [() => Promise.reject(new Error("down"))];
    expect(await sendFollowUpTexts(t.db, FRIDAY_EVENING)).toMatchObject({ sent: 0, failed: 2 });
  });
});

describe("the switch", () => {
  beforeEach(() => {
    vi.stubEnv("COMPANION_OPEN", "1");
  });

  const act = async (id: string, cookie: string, body: Record<string, unknown>) => {
    const res = await actRoute(new Request(`${BASE_URL}/api/companion/${id}`, { method: "POST", headers: { "content-type": "application/json", cookie: `${cookie}; bz_adult=1` }, body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });

    return { status: res.status, body: (await res.json()) as Any };
  };

  it("is off to start with, under the texts switch, with hours all their companions share", async () => {
    const { user, id } = await thread({ off: true });
    const cookie = signedInCookie(user);
    // Letting it text first is not letting it ask: that switch promised show news only.
    const first = await act(id, cookie, { action: "texts", on: true });
    expect(first.body.view).toMatchObject({ texts: true, follow_ups: { on: false } });
    await followUp(id);
    expect(await sendFollowUpTexts(t.db, FRIDAY_EVENING)).toMatchObject({ looked: 0, sent: 0 });

    const on = await act(id, cookie, { action: "follow_ups", on: true, time_zone: LA });
    expect(on.status).toBe(200);
    expect(on.body.view.follow_ups).toEqual({ on: true, quiet_from: 22, quiet_to: 8, time_zone: LA });
    expect((await act(id, cookie, { action: "follow_ups", on: true, quiet_from: 21, time_zone: "Mars/Base" })).body.view.follow_ups).toEqual({ on: true, quiet_from: 21, quiet_to: 8, time_zone: "UTC" });
    expect((await act(id, cookie, { action: "follow_ups", on: true, quiet_from: 24 })).status).toBe(422);

    // Another companion starts with the hours they picked.
    const other = await thread({ user, character: OTHER.id, off: true });
    expect((await act(other.id, cookie, { action: "follow_ups", on: true, time_zone: LA })).body.error).toBe("texts_off");
    await act(other.id, cookie, { action: "texts", on: true });
    expect((await act(other.id, cookie, { action: "follow_ups", on: true, time_zone: LA })).body.view.follow_ups).toMatchObject({ quiet_from: 21, time_zone: LA });

    // Turning texts off takes it with it, and turning them on again doesn't bring it back.
    expect((await act(id, cookie, { action: "texts", on: false })).body.view).toMatchObject({ texts: false, follow_ups: { on: false } });
    expect((await act(id, cookie, { action: "texts", on: true })).body.view).toMatchObject({ texts: true, follow_ups: { on: false } });

    const out = await exportAccount(t.db, user);
    expect(out.companion_settings[0]).toMatchObject({ quiet_from: 21, quiet_to: 8, time_zone: LA });
    expect(out.companion_conversations.map((c) => c.asks_about_plans).sort()).toEqual([false, true]);
  });

  it("is an account's: a guest is asked to sign in, and FOLLOW_UP_TEXTS=0 answers not found", async () => {
    const { user, id } = await thread({ off: true });
    await setTexts(t.db, user, id, true);
    const guest = await act(id, `bz_sess=${signSession({ uid: user, authenticated: false })}`, { action: "follow_ups", on: true });
    expect([guest.status, guest.body.message]).toEqual([401, "This comes with a free account. Sign in to turn it on."]);
    vi.stubEnv("FOLLOW_UP_TEXTS", "0");
    expect((await act(id, signedInCookie(user), { action: "follow_ups", on: true })).status).toBe(404);
    expect(await quietHoursOf(t.db, user)).toEqual({ quiet_from: 22, quiet_to: 8, time_zone: "UTC" });
  });
});

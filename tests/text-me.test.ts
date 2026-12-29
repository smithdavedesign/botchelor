// "Want {name} to text you tomorrow evening?" (lib/text-me.ts, lib/follow-up-texts-pass.ts; docs/companions.md "The way
// back"): when the line under a chat asks, what a yes sets and what "not now" ends, which evening is meant where they
// are, that the text comes then (a guest's too) and is the day's one text, what the writer is asked for, and what its
// email reads like.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { exportAccount } from "@/lib/account";
import { getThread, sendMessage, setCompanionModelForTests, setTexts, textMe } from "@/lib/companion";
import { listLedger, openLoops } from "@/lib/companion-ledger";
import { COMPANION_GUEST_REPLIES, textMeShown, type TextMeView } from "@/lib/companion-shared";
import { ASKED_FOR_NOTICE, askedForCue } from "@/lib/follow-up-texts";
import { sendFollowUpTexts } from "@/lib/follow-up-texts-pass";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { tFor } from "@/lib/i18n/t-for";
import type { ChatMessage } from "@/lib/model";
import { shortName } from "@/lib/names";
import { textEmail } from "@/lib/text-email";
import { comesOn, tomorrowEvening } from "@/lib/text-me";
import { askWayBack, TEXT_IS_THERE_EMAIL } from "@/lib/way-back";
import { Browser, closeSite, guestWithLink, member, noAccounts, openSite, chatWith, secretIn, type Site } from "./email-link-kit";
import { startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
let mail: Site["mail"];
let counted: Site["counted"];

beforeAll(async () => {
  t = await startTestDb();
});

afterAll(async () => {
  await t.close();
});

const [CAST, OTHER] = HOUSE_CHARACTERS;
const NAME = shortName(CAST.name);
const LA = "America/Los_Angeles";
const QUIET = { quiet_from: 22, quiet_to: 8, time_zone: LA };
const MINUTE = 60_000;

/** Pacific time is eight hours behind UTC in December: "2026-12-09 20:00" there. */
const la = (s: string) => new Date(`${s.replace(" ", "T")}:00-08:00`);
const WEDNESDAY = la("2026-12-09 20:00");
const THURSDAY = "2026-12-10";
const FRIDAY = "2026-12-11";

/** The text the writer gives when it's asked for the one somebody said yes to, and what it was asked with. */
let draft = "";
let asked: ChatMessage[][] = [];
const words = (text: string, isPrivate = false) => JSON.stringify({ messages: [text], private: isPrivate });

beforeEach(async () => {
  await t.reset();
  await noAccounts(t.db);
  await t.db.query(`delete from companion_prefs`);
  await t.db.query(`delete from notification_mutes`);
  ({ mail, counted } = openSite());
  draft = words("Did the rain ever stop over there?");
  asked = [];
  setCompanionModelForTests({
    async complete(messages) {
      const system = messages[0]?.content ?? "";

      if (system.startsWith("You check one message")) return `{"risk": false}`;

      if (!system.startsWith("You are ")) return "{}";

      if (!/You're texting them first|They said yes to you texting them/.test(messages.at(-1)!.content)) return JSON.stringify({ messages: ["Tell me more about that."] });
      asked.push(messages);

      return draft;
    },
  });
});

afterEach(() => {
  setCompanionModelForTests(null);
  closeSite();
});

/** The clock for everything that reads it itself (a thread's view does). */
const at = (now: Date) => vi.useFakeTimers({ now, toFake: ["Date"] });

/** Somebody's chat with a character: one line of theirs and its answer, a minute apart, the answer at `when`. */
async function chat(o: { user?: string; character?: string; when?: Date } = {}) {
  const user = o.user ?? randomUUID();
  const when = o.when ?? WEDNESDAY;
  const id = randomUUID();
  await t.db.query(`insert into companion_threads (id, user_id, character_id, created_at, last_at, recaps_upto) values ($1, $2, $3, $4, $4, $4)`, [id, user, o.character ?? CAST.id, when.toISOString()]);

  await t.db.query(`insert into companion_messages (id, thread_id, role, text, created_at) values ($1, $3, 'user', 'It rained the whole way home', $4), ($2, $3, 'character', 'Then you earned something warm', $5)`, [
    randomUUID(),
    randomUUID(),
    id,
    new Date(when.getTime() - MINUTE).toISOString(),
    when.toISOString(),
  ]);

  return { user, id };
}

/** The line under a chat as its page gets it, at `now`. */
async function lineOf(user: string, id: string, now: Date): Promise<TextMeView | null> {
  at(now);
  const r = await getThread(t.db, user, id);

  if (!r.ok) throw new Error(`no thread: ${r.error}`);

  return r.view.text_me ?? null;
}

const yes = (user: string, id: string, now: Date, guest = true, time_zone: string | undefined = LA) => {
  at(now);

  return textMe(t.db, user, id, { answer: "yes", guest, time_zone, locale: "en" }, now);
};

const notNow = (user: string, id: string, now: Date) => {
  at(now);

  return textMe(t.db, user, id, { answer: "not_now", guest: true, locale: "en" }, now);
};

const coming = async (id: string) => (await t.db.query<{ id: string; due_on: string; status: string; asked_for: boolean; asked_at: Date | null }>(`select id, due_on::text as due_on, status, asked_for, asked_at from companion_loops where thread_id = $1 order by due_on, id`, [id])).rows;
const switches = async (id: string) => (await t.db.query<{ muted_proactive: boolean; follow_up_texts: boolean; declined: boolean }>(`select muted_proactive, follow_up_texts, text_ask_declined_at is not null as declined from companion_threads where id = $1`, [id])).rows[0];
const texted = async (id: string) => (await t.db.query<{ text: string; action: string }>(`select text, action from companion_messages where thread_id = $1 and role = 'character' and action like 'asked_for:%' order by created_at, id`, [id])).rows;
const pass = (now: Date) => sendFollowUpTexts(t.db, now);

describe("the evening that's meant", () => {
  it("is tomorrow's in their own clock, and before five in the morning the evening of the day that has just begun", () => {
    expect(tomorrowEvening(WEDNESDAY, LA)).toBe(THURSDAY);
    // Half past one on Wednesday night: "tomorrow evening" is still Thursday's.
    expect(tomorrowEvening(la("2026-12-10 01:30"), LA)).toBe(THURSDAY);
    expect(tomorrowEvening(la("2026-12-10 04:59"), LA)).toBe(THURSDAY);
    expect(tomorrowEvening(la("2026-12-10 05:00"), LA)).toBe(FRIDAY);
    // The same moment is Thursday lunchtime in Tokyo, and Wednesday evening in Honolulu.
    expect(tomorrowEvening(WEDNESDAY, "Asia/Tokyo")).toBe(FRIDAY);
    expect(tomorrowEvening(WEDNESDAY, "Pacific/Honolulu")).toBe(THURSDAY);
  });

  it("comes on its own evening, or the next when that one went by, and never after", () => {
    expect(comesOn(THURSDAY, QUIET, la("2026-12-10 09:00"))).toBe(THURSDAY);
    expect(comesOn(THURSDAY, QUIET, la("2026-12-10 21:30"))).toBe(THURSDAY);
    // From ten their quiet hours have the rest of Thursday: it's Friday's.
    expect(comesOn(THURSDAY, QUIET, la("2026-12-10 22:10"))).toBe(FRIDAY);
    expect(comesOn(THURSDAY, QUIET, la("2026-12-11 19:00"))).toBe(FRIDAY);
    expect(comesOn(THURSDAY, QUIET, la("2026-12-11 22:10"))).toBeNull();
    expect(comesOn(THURSDAY, QUIET, la("2026-12-12 12:00"))).toBeNull();
  });
});

describe("the question under a chat", () => {
  it("waits for a line of theirs and its answer, then asks a guest and an account alike", async () => {
    const empty = randomUUID();
    const unanswered = randomUUID();
    await t.db.query(`insert into companion_threads (id, user_id, character_id) values ($1, $2, $4), ($3, $2, $5)`, [empty, randomUUID(), unanswered, CAST.id, OTHER.id]);
    const owner = (await t.db.query<{ user_id: string }>(`select user_id from companion_threads where id = $1`, [empty])).rows[0].user_id;
    await t.db.query(`insert into companion_messages (id, thread_id, role, text) values ($1, $2, 'user', 'Anyone there?')`, [randomUUID(), unanswered]);
    expect(await lineOf(owner, empty, WEDNESDAY)).toBeNull();
    expect(await lineOf(owner, unanswered, WEDNESDAY)).toBeNull();

    const guest = await chat();
    expect(await lineOf(guest.user, guest.id, WEDNESDAY)).toEqual({ state: "ask", evening: "tomorrow", reaches: [], can_email: true, own_email: null, sent_to: null, extra_given: false });

    const account = await member(t.db, "reads_maps", "dana@example.com");
    const theirs = await chat({ user: account.id });
    expect(await lineOf(account.id, theirs.id, WEDNESDAY)).toMatchObject({ state: "ask", can_email: true, own_email: "d•••@example.com" });
  });

  it("a yes sets one text for tomorrow evening, turns both switches on and keeps their clock; twice is once", async () => {
    const { user, id } = await chat();
    expect(await switches(id)).toEqual({ muted_proactive: true, follow_up_texts: false, declined: false });
    const said = await yes(user, id, WEDNESDAY);

    if (!said.ok) throw new Error(said.message);
    expect(said.view.text_me).toMatchObject({ state: "set", evening: "tomorrow", reaches: [] });
    expect(await coming(id)).toEqual([{ id: `${id}:${THURSDAY}`, due_on: THURSDAY, status: "open", asked_for: true, asked_at: null }]);
    expect(await switches(id)).toEqual({ muted_proactive: false, follow_up_texts: true, declined: false });
    expect((await t.db.query(`select time_zone, locale from companion_prefs where user_id = $1`, [user])).rows).toEqual([{ time_zone: LA, locale: "en" }]);
    expect(counted("companion_text_asked")).toEqual([{ answer: "yes", who: "guest" }]);

    // Pressed again an hour later, and again on a page that never heard: the same one text.
    expect((await yes(user, id, la("2026-12-09 21:00"))).ok).toBe(true);
    expect(await coming(id)).toHaveLength(1);
    expect(counted("companion_text_asked")).toHaveLength(1);
    // The day of it, the line says this evening.
    expect(await lineOf(user, id, la("2026-12-10 12:00"))).toMatchObject({ state: "set", evening: "this" });
  });

  it("\"not now\" is for good in that chat, and leaves its switches alone", async () => {
    const { user, id } = await chat();
    const said = await notNow(user, id, WEDNESDAY);

    if (!said.ok) throw new Error(said.message);
    expect(said.view.text_me).toBeNull();
    expect(await switches(id)).toEqual({ muted_proactive: true, follow_up_texts: false, declined: true });
    expect(counted("companion_text_asked")).toEqual([{ answer: "not_now", who: "guest" }]);
    // Said twice, counted once; and a week of talking later it still isn't asked.
    await notNow(user, id, WEDNESDAY);
    expect(counted("companion_text_asked")).toHaveLength(1);
    at(la("2026-12-16 20:00"));
    expect((await sendMessage(t.db, user, id, "Still raining", la("2026-12-16 20:00"))).ok).toBe(true);
    expect(await lineOf(user, id, la("2026-12-16 20:05"))).toBeNull();
    // Another character's chat is asked on its own.
    const other = await chat({ user, character: OTHER.id });
    expect(await lineOf(user, other.id, WEDNESDAY)).toMatchObject({ state: "ask" });
  });

  it("turning its texts off calls the text off, and the chat doesn't ask again", async () => {
    const { user, id } = await chat();
    await yes(user, id, WEDNESDAY);
    at(WEDNESDAY);
    await setTexts(t.db, user, id, false);
    expect(await coming(id)).toMatchObject([{ status: "dropped" }]);
    expect(await switches(id)).toEqual({ muted_proactive: true, follow_up_texts: false, declined: true });
    expect(await lineOf(user, id, WEDNESDAY)).toBeNull();
    expect(await pass(la("2026-12-10 18:20"))).toMatchObject({ looked: 0, sent: 0 });
  });

  it("isn't asked in a paused chat, in a scene, of an agent, or with the switch off, whoever calls", async () => {
    const paused = await chat();
    await t.db.query(`update companion_threads set paused_at = now() where id = $1`, [paused.id]);
    expect(await lineOf(paused.user, paused.id, WEDNESDAY)).toBeNull();
    expect(await yes(paused.user, paused.id, WEDNESDAY)).toMatchObject({ ok: false, status: 409, error: "paused" });

    const scene = await chat();
    await t.db.query(`update companion_threads set scene = 'rooftop' where id = $1`, [scene.id]);
    expect(await lineOf(scene.user, scene.id, WEDNESDAY)).toBeNull();

    const agent = await chat();
    await t.db.query(`insert into mcp_sessions (id, agent_id, client_name) values ($1, $2, 'some-agent')`, [randomUUID(), agent.user]);
    expect(await lineOf(agent.user, agent.id, WEDNESDAY)).toBeNull();
    expect(await yes(agent.user, agent.id, WEDNESDAY)).toMatchObject({ ok: false, status: 403, error: "people_only" });
    expect(await coming(agent.id)).toEqual([]);

    for (const off of ["WAY_BACK", "FOLLOW_UP_TEXTS"]) {
      vi.stubEnv(off, "0");
      const { user, id } = await chat();
      expect(await lineOf(user, id, WEDNESDAY)).toBeNull();
      expect(await yes(user, id, WEDNESDAY)).toMatchObject({ ok: false, status: 404 });
      expect(await coming(id)).toEqual([]);
      vi.stubEnv(off, "1");
    }
  });

  it("promises nothing it can't keep: not when their quiet hours take the evening, nor when another character has it", async () => {
    const quiet = await chat();
    await t.db.query(`insert into companion_prefs (user_id, quiet_from, quiet_to, time_zone) values ($1, 17, 9, $2)`, [quiet.user, LA]);
    expect(await lineOf(quiet.user, quiet.id, WEDNESDAY)).toBeNull();
    expect(await yes(quiet.user, quiet.id, WEDNESDAY)).toMatchObject({ ok: false, status: 409, error: "quiet_evening", message: "Your quiet hours take up the whole evening. You can change them in Settings." });

    const { user, id } = await chat();
    await yes(user, id, WEDNESDAY);
    const second = await chat({ user, character: OTHER.id });
    expect(await lineOf(user, second.id, WEDNESDAY)).toBeNull();
    expect(await yes(user, second.id, WEDNESDAY)).toMatchObject({ ok: false, status: 409, error: "evening_taken" });
    expect(await coming(second.id)).toEqual([]);
    // The first chat still says so.
    expect(await lineOf(user, id, WEDNESDAY)).toMatchObject({ state: "set" });
  });

  it("stands aside for the wall: out of replies nobody is asked, and a guest's wall says where the text goes instead", () => {
    const ask: TextMeView = { state: "ask", evening: "tomorrow", reaches: [], can_email: true, own_email: null, sent_to: null, extra_given: false };
    const set: TextMeView = { ...ask, state: "set" };
    expect(textMeShown(ask, { left: 3, guest: true })).toBe(ask);
    expect(textMeShown(ask, { left: null })).toBe(ask);
    expect(textMeShown(ask, { left: 0, guest: true })).toBeNull();
    expect(textMeShown(ask, { left: 0 })).toBeNull();
    expect(textMeShown(set, { left: 0, guest: true })).toBeNull();
    expect(textMeShown(set, { left: 0 })).toBe(set);
    expect(textMeShown(null, { left: 3 })).toBeNull();
  });
});

describe("the text they asked for", () => {
  it("comes that evening in the chat, a guest's too, in the character's words, and then it's done", async () => {
    const { user, id } = await chat();
    await yes(user, id, WEDNESDAY);
    expect(await pass(la("2026-12-10 17:20"))).toMatchObject({ looked: 1, sent: 0, skipped: { too_soon: 1 } });
    expect(await pass(la("2026-12-10 18:20"))).toMatchObject({ looked: 1, sent: 1, asked_for: 1, failed: 0, stopped: "done" });

    expect(await texted(id)).toEqual([{ text: "Did the rain ever stop over there?", action: `asked_for:${id}:${THURSDAY}` }]);
    expect(await coming(id)).toMatchObject([{ status: "done", asked_at: la("2026-12-10 18:20") }]);
    expect((await t.db.query(`select title, body, link from notifications where user_id = $1`, [user])).rows).toEqual([{ title: `💬 ${NAME} texted you`, body: "Did the rain ever stop over there?", link: `/companion/${id}` }]);
    // The writer was told what this is, in their evening, with what they'd said in front of it.
    const cue = asked[0].at(-1)!.content;
    expect(cue).toContain("They said yes to you texting them this evening, and this is that text. It's Thursday evening where they are. What you see above was said yesterday, on Wednesday");
    expect(asked[0][0].content).toContain("Today is Thursday, December 10.");
    expect(asked[0].map((m) => m.content).join("\n")).toContain("It rained the whole way home");
    // Once: the hours after send nothing more.
    expect(await pass(la("2026-12-10 19:20"))).toMatchObject({ looked: 0, sent: 0 });
    expect(await pass(la("2026-12-11 18:20"))).toMatchObject({ looked: 0, sent: 0 });
    // A guest who gave no address is written to nowhere.
    expect(mail).toEqual([]);
  });

  describe("for a guest who gave an address and never pressed its link", () => {
    const ADDRESS = "dana@example.com";

    /** A guest's chat, a yes, and the address given that evening: the first email is in `mail`. */
    async function gaveAnAddress(email = ADDRESS) {
      const { user, id } = await chat();
      await yes(user, id, WEDNESDAY);
      const asked = await askWayBack(t.db, { userId: user, threadId: id, email, visitor: null, locale: "en" }, process.env, WEDNESDAY);

      if (!asked.ok) throw new Error(`no link: ${asked.error}`);
      await asked.send({ evening: true, coming: true });

      return { user, id };
    }

    const sends = async (user: string) => (await t.db.query<{ kind: string }>(`select kind from email_sends where user_id = $1 order by created_at, kind`, [user])).rows.map((r) => r.kind);

    it("says at the address that the text is there, once, with a new link and not a word of the text", async () => {
      const { user, id } = await gaveAnAddress();
      expect(mail).toHaveLength(1);
      // The first email said one more would come with the text.
      expect(mail[0].text).toContain(`${NAME} texts you tomorrow evening.`);
      expect(mail[0].text).toContain("If you didn't ask for this, ignore it: one more email may come, when the text does.");
      const first = secretIn(mail[0]);

      expect(await pass(la("2026-12-10 18:20"))).toMatchObject({ sent: 1, asked_for: 1 });
      expect(mail).toHaveLength(2);
      expect(mail[1]).toMatchObject({ to: ADDRESS, subject: `${NAME} texted you` });
      expect(mail[1].text).toContain(`Somebody, we hope you, asked ${NAME} on Botchelor to text them this evening, and the text is there.`);
      expect(mail[1].text).toContain("If you didn't ask for this, ignore it: nobody is signed in unless the button is pressed.");
      // The address is nobody's for sure yet: what the character wrote stays in the chat.
      expect(`${mail[1].subject}\n${mail[1].text}\n${mail[1].html}`).not.toContain("rain");
      expect(await sends(user)).toEqual(["way_back", TEXT_IS_THERE_EMAIL]);
      expect(counted("way_back_sent")).toEqual([{ who: "guest" }, { who: "guest", when: "text" }]);

      // Its link is the one that works now, and it opens the chat as the first would have.
      at(la("2026-12-10 18:30"));
      expect((await new Browser().press(first)).body.error).toBe("invalid_link");
      const phone = new Browser();
      expect((await phone.press(secretIn(mail[1]))).body).toMatchObject({ outcome: "account_made", href: `/companion/${id}` });
      expect(phone.session).toMatchObject({ uid: user, authenticated: true });
    });

    it("goes to the address they gave last, never to one they corrected away from", async () => {
      // A typo, put right at once with "Change the address": the first address is somebody else's, or nobody's.
      const { user, id } = await gaveAnAddress("dnaa@example.com");
      const put_right = await askWayBack(t.db, { userId: user, threadId: id, email: ADDRESS, visitor: null, locale: "en" }, process.env, new Date(WEDNESDAY.getTime() + MINUTE));

      if (!put_right.ok) throw new Error(`no second link: ${put_right.error}`);
      await put_right.send({ evening: true, coming: true });
      mail.length = 0;
      await pass(la("2026-12-10 18:20"));
      expect(mail.map((m) => m.to)).toEqual([ADDRESS]);

      // And in another chat of theirs: the address is the visitor's, whichever chat it was given in.
      const other = await chat({ user, character: OTHER.id });
      await t.db.query(`update email_sends set kind = 'way_back' where user_id = $1`, [user]);
      await t.db.query(`insert into companion_messages (id, thread_id, role, text, created_at) values ($1, $2, 'user', 'Back again', $3)`, [randomUUID(), id, la("2026-12-10 19:00").toISOString()]);
      await yes(user, other.id, la("2026-12-10 19:05"));
      mail.length = 0;
      await pass(la("2026-12-11 18:20"));
      expect(mail.map((m) => m.to)).toEqual([ADDRESS]);
      expect(mail[0].html).toContain("/email/open#t=");
    });

    it("goes where the first email couldn't be sent: they gave the address all the same", async () => {
      const { user } = await gaveAnAddress();
      // The day's cap, or the provider down that evening (lib/email-links.ts linkNotSent).
      await t.db.query(`update email_links set sent = false where user_id = $1`, [user]);
      mail.length = 0;
      await pass(la("2026-12-10 18:20"));
      expect(mail.map((m) => [m.to, m.subject])).toEqual([[ADDRESS, `${NAME} texted you`]]);
    });

    it("sends no second note, however many texts they go on to ask for in that browser", async () => {
      const { user, id } = await gaveAnAddress();
      await pass(la("2026-12-10 18:20"));
      expect(mail).toHaveLength(2);
      // They answer in the browser they never left, and say yes to tomorrow again.
      await t.db.query(`insert into companion_messages (id, thread_id, role, text, created_at) values ($1, $2, 'user', 'It did, around nine', $3)`, [randomUUID(), id, la("2026-12-10 19:00").toISOString()]);
      await t.db.query(`update companion_threads set last_at = $2 where id = $1`, [id, la("2026-12-10 19:00").toISOString()]);
      await yes(user, id, la("2026-12-10 19:05"));
      expect(await pass(la("2026-12-11 18:20"))).toMatchObject({ sent: 1, asked_for: 1 });
      expect(await texted(id)).toHaveLength(2);
      expect(mail).toHaveLength(2);
      expect(await sends(user)).toEqual(["way_back", TEXT_IS_THERE_EMAIL]);
    });

    it("isn't for somebody who pressed it: theirs is an account by then, and the text itself comes by email", async () => {
      const { user } = await gaveAnAddress();
      at(la("2026-12-09 20:30"));
      expect((await new Browser().press(secretIn(mail[0]))).body.outcome).toBe("account_made");
      mail.length = 0;
      expect(await pass(la("2026-12-10 18:20"))).toMatchObject({ sent: 1, asked_for: 1 });
      expect(mail.map((m) => m.subject)).toEqual([`${NAME}: Did the rain ever stop over there?`]);
      expect(await sends(user)).not.toContain(TEXT_IS_THERE_EMAIL);
    });

    it("isn't sent to an address its owner turned our email off for, nor with the way back switched off", async () => {
      // Its owner unsubscribed, on some account of theirs, after the first email went.
      const quiet = await gaveAnAddress("quiet@example.com");
      await t.db.query(`insert into email_prefs (user_id, email, status, confirmed_at) values ($1, 'quiet@example.com', 'off', now())`, [randomUUID()]);
      await gaveAnAddress("open@example.com");
      mail.length = 0;
      expect(await pass(la("2026-12-10 18:20"))).toMatchObject({ sent: 2, asked_for: 2 });
      expect(await texted(quiet.id)).toHaveLength(1);
      expect(mail.map((m) => m.to)).toEqual(["open@example.com"]);
      expect(await sends(quiet.user)).toEqual(["way_back"]);

      // Switched off before somebody's turn: the text still comes in the chat, and nothing goes out.
      const later = await gaveAnAddress("later@example.com");
      mail.length = 0;
      vi.stubEnv("WAY_BACK", "0");
      expect(await pass(la("2026-12-10 19:20"))).toMatchObject({ sent: 1, asked_for: 1 });
      expect(await texted(later.id)).toHaveLength(1);
      expect(mail).toEqual([]);
    });
  });

  it("comes back as a question once they've answered it: again tomorrow evening?", async () => {
    const { user, id } = await chat();
    await yes(user, id, WEDNESDAY);
    await pass(la("2026-12-10 18:20"));
    // It came and they haven't written: nothing is asked.
    expect(await lineOf(user, id, la("2026-12-10 18:30"))).toBeNull();
    at(la("2026-12-10 19:00"));
    expect((await sendMessage(t.db, user, id, "It stopped around noon", la("2026-12-10 19:00"))).ok).toBe(true);
    expect(await lineOf(user, id, la("2026-12-10 19:01"))).toMatchObject({ state: "again", evening: "tomorrow" });
    const again = await yes(user, id, la("2026-12-10 19:02"));

    if (!again.ok) throw new Error(again.message);
    expect(again.view.text_me).toMatchObject({ state: "set", evening: "tomorrow" });
    expect((await coming(id)).map((l) => [l.id, l.status])).toEqual([[`${id}:${THURSDAY}`, "done"], [`${id}:${FRIDAY}`, "open"]]);
  });

  it("is the day's one text from all their companions, and goes before a plan somebody mentioned", async () => {
    const { user, id } = await chat();
    await yes(user, id, WEDNESDAY);
    // Another of their characters was told about a plan for the same day, and may ask how it went.
    const other = await chat({ user, character: OTHER.id });
    await t.db.query(`update companion_threads set muted_proactive = false, follow_up_texts = true where id = $1`, [other.id]);
    const plan = randomUUID();
    await t.db.query(`insert into companion_loops (id, thread_id, text, due_on, from_at, to_at, created_at) values ($1, $2, 'Ask how their interview at the bank went', $3, $4, $4, $4)`, [plan, other.id, THURSDAY, WEDNESDAY.toISOString()]);

    const run = await pass(la("2026-12-10 18:20"));
    expect(run).toMatchObject({ sent: 1, asked_for: 1, skipped: { day_pace: 1 } });
    expect(await texted(id)).toHaveLength(1);
    expect((await t.db.query(`select asked_at from companion_loops where id = $1`, [plan])).rows).toEqual([{ asked_at: null }]);
    // The plan is asked the day after, when nothing was promised.
    draft = words("So, how did the interview go?");
    expect(await pass(la("2026-12-11 18:20"))).toMatchObject({ sent: 1, asked_for: 0 });
  });

  it("asks about a plan of the same chat in the same text, not in another the day after", async () => {
    const { user, id } = await chat();
    await yes(user, id, WEDNESDAY);
    const plan = randomUUID();
    await t.db.query(`insert into companion_loops (id, thread_id, text, due_on, from_at, to_at, created_at) values ($1, $2, 'Ask how their interview at the bank went', $3, $4, $4, $4)`, [plan, id, THURSDAY, WEDNESDAY.toISOString()]);
    expect(await pass(la("2026-12-10 18:20"))).toMatchObject({ sent: 1, asked_for: 1 });
    expect(asked[0].at(-1)!.content).toContain('One thing you meant to come back to, today: "Ask how their interview at the bank went". Ask about that, unless they\'ve told you since.');
    // Both are asked now; the plan stays open until they say how it went, and no second text comes for it.
    const both = (await coming(id)).map((l) => ({ asked_for: l.asked_for, status: l.status, texted: l.asked_at !== null }));
    expect(both).toHaveLength(2);
    expect(both).toContainEqual({ asked_for: false, status: "open", texted: true });
    expect(both).toContainEqual({ asked_for: true, status: "done", texted: true });
    expect(await pass(la("2026-12-11 18:20"))).toMatchObject({ looked: 0, sent: 0 });
  });

  it("isn't held up by something unread, a muted kind of notice or texts left unanswered, only by a chat going on", async () => {
    const { user, id } = await chat();
    await yes(user, id, WEDNESDAY);
    await t.db.query(`insert into notification_mutes (user_id, type) values ($1, 'texts')`, [user]);
    // They're talking at twenty past six: it waits for them to finish.
    await t.db.query(`update companion_threads set last_at = $2 where id = $1`, [id, la("2026-12-10 18:10").toISOString()]);
    expect(await pass(la("2026-12-10 18:20"))).toMatchObject({ looked: 0, sent: 0 });
    expect(await pass(la("2026-12-10 19:20"))).toMatchObject({ looked: 1, sent: 1, asked_for: 1 });
    // In the chat, though no notice goes out for a kind they muted.
    expect(await texted(id)).toHaveLength(1);
  });

  it("comes to somebody with no replies left too: it was promised, and what's under it says how to answer", async () => {
    // A guest who said yes, then used every reply they had and gave no address.
    const { user, id } = await chat();
    await yes(user, id, WEDNESDAY);
    await t.db.query(`insert into companion_usage (user_id, day, replies) values ($1, $2, $3)`, [user, "2026-12-09", COMPANION_GUEST_REPLIES]);
    expect(await pass(la("2026-12-10 18:20"))).toMatchObject({ looked: 1, sent: 1, asked_for: 1, skipped: {} });
    expect(await texted(id)).toHaveLength(1);

    // A plan somebody mentioned isn't asked about while they have none: that one nobody promised.
    const other = await chat();
    await t.db.query(`update companion_threads set muted_proactive = false, follow_up_texts = true where id = $1`, [other.id]);
    await t.db.query(`insert into companion_prefs (user_id, quiet_from, quiet_to, time_zone) values ($1, $2, $3, $4)`, [other.user, QUIET.quiet_from, QUIET.quiet_to, LA]);
    await t.db.query(`insert into companion_loops (id, thread_id, text, due_on, from_at, to_at, created_at) values ($1, $2, 'Ask how their interview at the bank went', $3, $4, $4, $4)`, [randomUUID(), other.id, THURSDAY, WEDNESDAY.toISOString()]);
    await t.db.query(`insert into companion_usage (user_id, day, replies) values ($1, $2, $3)`, [other.user, "2026-12-09", COMPANION_GUEST_REPLIES]);
    expect(await pass(la("2026-12-10 19:20"))).toMatchObject({ sent: 0, skipped: { out_of_replies: 1 } });
  });

  it("comes the next evening when its own was missed, never the next morning, and not after that", async () => {
    const { user, id } = await chat();
    await yes(user, id, WEDNESDAY);
    expect(await pass(la("2026-12-11 08:20"))).toMatchObject({ looked: 1, sent: 0, skipped: { too_soon: 1 } });
    expect(await lineOf(user, id, la("2026-12-11 08:25"))).toMatchObject({ state: "set", evening: "this" });
    expect(await pass(la("2026-12-11 18:20"))).toMatchObject({ sent: 1, asked_for: 1 });

    const late = await chat();
    await yes(late.user, late.id, WEDNESDAY);
    expect(await pass(la("2026-12-12 18:20"))).toMatchObject({ sent: 0, skipped: { too_late: 1 } });
    // Nothing is coming any more, so the chat may ask again.
    expect(await lineOf(late.user, late.id, la("2026-12-12 18:25"))).toMatchObject({ state: "ask" });
  });

  it("says only that it's the text they asked for when its words should stay off a locked phone", async () => {
    const { user, id } = await chat();
    await yes(user, id, WEDNESDAY);
    draft = words("How did the scan go?", true);
    await pass(la("2026-12-10 18:20"));
    expect((await t.db.query(`select body from notifications where user_id = $1`, [user])).rows).toEqual([{ body: ASKED_FOR_NOTICE }]);
    expect(await texted(id)).toEqual([{ text: "How did the scan go?", action: `asked_for:${id}:${THURSDAY}` }]);
  });
});

describe("what the writer is asked for", () => {
  it("is to carry on from their last words, with the days said, no plan made up, no pressure, as JSON", () => {
    const cue = askedForCue(la("2026-12-10 18:20"), LA, "2026-12-09");
    expect(cue).toContain("(They said yes to you texting them this evening, and this is that text. It's Thursday evening where they are.");
    expect(cue).toContain('What you see above was said yesterday, on Wednesday, and they haven\'t written since: what they called "tomorrow" then is today.');
    expect(cue).toContain("Carry on from the last thing you two said. Never make up a plan or an event of theirs. If they did name one, mind which day it was for");
    expect(cue).toContain("Send one short text, two at most");
    expect(cue).toContain("Don't open by naming the time of day.");
    expect(cue).toContain("Don't say they asked you to text.");
    expect(cue).toContain("Never say you missed them or were waiting, never ask where they've been");
    // The words a later pass over the prompt looks for, so the answer's form isn't asked for a second time.
    expect(cue).toContain('Answer only JSON: {"messages":["your text"],"private":true}');
    expect(cue).not.toContain("meant to come back to");
    // Said yes after midnight and texted the same day; a missed evening's text comes two days after the talk.
    expect(askedForCue(la("2026-12-10 18:20"), LA, "2026-12-10")).toContain("What you see above was said earlier today, and they haven't written since. Carry on");
    expect(askedForCue(la("2026-12-11 18:20"), LA, "2026-12-09")).toContain("It's Friday evening where they are. What you see above was said two days ago, on Wednesday, and they haven't written since. Carry on");
    expect(askedForCue(la("2026-12-10 18:20"), LA, "2026-12-09", { text: "Ask how the move went", days: 1 })).toContain('One thing you meant to come back to, yesterday: "Ask how the move went".');
  });
});

describe("the email a text sends", () => {
  const to = { answer: "https://botchelor.com/companion/abc?utm_source=email", unsubscribe: "https://botchelor.com/email/unsubscribe?t=x", settings: "https://botchelor.com/account" };
  const en = tFor("en");

  it("reads like the text: their name and first line as the subject, the lines, one button to answer", () => {
    const email = textEmail(en, { name: "Juniper", lines: ["Did the rain ever stop over there?", "I kept thinking about your walk home."] }, to);
    expect(email.subject).toBe("Juniper: Did the rain ever stop over there?");
    expect(email.text).toBe(
      ["Juniper:", "Did the rain ever stop over there?", "I kept thinking about your walk home.", `Answer Juniper: ${to.answer}`, "Juniper is an AI character on Botchelor. You get these because you turned email on there.", `Unsubscribe: ${to.unsubscribe}`].join("\n\n"),
    );
    expect(email.html).toContain(">Answer Juniper</a>");
    expect(email.html).toContain(`href="${to.unsubscribe}"`);
    expect(email.text + email.html).not.toContain("waiting on you");
  });

  it("keeps the subject under 60 characters, cut at a word, in a language with no spaces too", () => {
    const long = textEmail(en, { name: "Juniper", lines: ["I walked past the bakery you told me about and the whole street smelled of cardamom this morning."] }, to);
    expect(long.subject).toBe("Juniper: I walked past the bakery you told me about and…");
    expect(long.subject.length).toBeLessThan(60);
    const japanese = textEmail(tFor("ja"), { name: "あや", lines: ["きのう話してくれたパン屋さんの前を通ったら、通りじゅうカルダモンの香りがして、あなたのことを思い出していました。もう一度あの話を聞かせてください。"] }, to);
    expect(japanese.subject.length).toBeLessThan(60);
    expect(japanese.subject.startsWith("あや: きのう話してくれた")).toBe(true);
    expect(japanese.subject.endsWith("…")).toBe(true);
  });

  it("says only that they texted when the words are private or the name leaves no room, and that a photo is on the site", () => {
    const hidden = textEmail(en, { name: "Juniper", lines: ["How did the scan go?"], notice: ASKED_FOR_NOTICE }, to);
    expect(hidden.subject).toBe("Juniper texted you");
    expect(hidden.text).toContain("It's the text you asked for.");
    expect(hidden.text + hidden.html).not.toContain("scan");
    const longName = "Maximiliana-Evangelina of the Northern Lighthouse Keepers";
    expect(textEmail(en, { name: longName, lines: ["Hello there, how was the day?"] }, to).subject).toBe(`${longName} texted you`);
    expect(textEmail(en, { name: "Juniper", lines: ["Look at this"], photo: true }, to).text).toContain("📷 There's a photo with this one, on the site.");
    // A name is whatever somebody typed: it never becomes markup.
    expect(textEmail(en, { name: "<b>J</b>", lines: ["<script>x</script>"] }, to).html).not.toMatch(/<b>J<\/b>|<script>/);
  });

  it("goes to an account with email on, in the language they read the site in, and one they asked for has room in their day", async () => {
    const account = await member(t.db, "reads_maps", "dana@example.com");
    await t.db.query(`insert into email_prefs (user_id, email, status) values ($1, 'dana@example.com', 'on')`, [account.id]);
    const { id } = await chat({ user: account.id });
    at(WEDNESDAY);
    const said = await textMe(t.db, account.id, id, { answer: "yes", guest: false, time_zone: LA, locale: "de" }, WEDNESDAY);

    if (!said.ok) throw new Error(said.message);
    expect(said.view.text_me).toMatchObject({ state: "set", reaches: ["email"], can_email: false });
    // Three notices went out to them today already, which is the day's most for what nobody asked for.
    await t.db.query(`insert into email_sends (id, user_id, kind, created_at) select gen_random_uuid()::text, $1, 'character_texted_you', now() from generate_series(1, 3)`, [account.id]);
    await pass(la("2026-12-10 18:20"));
    expect(mail.map((m) => [m.to, m.subject])).toEqual([["dana@example.com", `${NAME}: Did the rain ever stop over there?`]]);
    expect(mail[0].text).toContain(tFor("de")("Answer {name}", { name: NAME }));
    expect(mail[0].text).toContain(`/companion/${id}`);
    expect(mail[0].headers?.["List-Unsubscribe"]).toMatch(/^<https:\/\/botchelor\.com\/api\/email\/optout\?t=/);
  });
});

describe("what's kept of it", () => {
  it("is a promise, not a memory: the ledger never shows, counts or forgets it, and the export says what it was", async () => {
    const account = await member(t.db, "reads_maps");
    const { id } = await chat({ user: account.id });
    await yes(account.id, id, WEDNESDAY, false);
    expect(await openLoops(t.db, id)).toEqual([]);
    expect((await listLedger(t.db, id)).loops).toEqual([]);
    const out = await exportAccount(t.db, account.id);
    const kept = out.companion_conversations.find((c) => c.thread_id === id)!;
    expect(kept).toMatchObject({ follow_ups: [{ due: THURSDAY, status: "open", you_asked_for_it: true }], turned_a_text_down_at: null });
    expect(out.companion_settings).toMatchObject([{ time_zone: LA, locale: "en" }]);
  });

  it("comes in the account's own chat when the visitor's stays behind, because the account already talks with that character", async () => {
    const ADDRESS = "dana@example.com";
    const account = await member(t.db, "reads_maps", ADDRESS);
    const mine = await chatWith(t.db, account.id);
    // A browser they aren't signed in on: a guest's chat with the same character, and an address for its texts.
    const visitor = await guestWithLink(t.db, mail, ADDRESS);
    expect(await coming(visitor.thread)).toMatchObject([{ asked_for: true, status: "open" }]);
    const pressed = await new Browser().press(visitor.secret);
    expect(pressed.body).toMatchObject({ outcome: "signed_in", href: `/companion/${mine}` });
    // The text they asked for is the account's chat's now, with its switches on.
    expect(await coming(mine)).toMatchObject([{ asked_for: true, status: "open" }]);
    expect((await coming(mine))[0].id.startsWith(`${mine}:`)).toBe(true);
    expect(await switches(mine)).toMatchObject({ muted_proactive: false, follow_up_texts: true });
  });

  it("is called off instead where the account said no in its own chat with that character: that no stays, whoever typed the address", async () => {
    const ADDRESS = "dana@example.com";
    const account = await member(t.db, "reads_maps", ADDRESS);
    const mine = await chatWith(t.db, account.id);
    await t.db.query(`update companion_threads set text_ask_declined_at = now() where id = $1`, [mine]);
    const visitor = await guestWithLink(t.db, mail, ADDRESS);
    expect((await new Browser().press(visitor.secret)).body).toMatchObject({ outcome: "signed_in", href: `/companion/${mine}` });
    expect(await coming(mine)).toEqual([]);
    expect(await switches(mine)).toEqual({ muted_proactive: true, follow_up_texts: false, declined: true });
    // What was asked for in the chat left behind doesn't hang on in a chat nobody opens.
    expect(await coming(visitor.thread)).toMatchObject([{ asked_for: true, status: "dropped" }]);
  });
});

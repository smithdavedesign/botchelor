// Where a guest's character should text them (lib/way-back.ts, POST /api/companion/:id/way-back): one email to the address
// they typed, with a link that opens the chat anywhere, and a few more replies at once. The address may be a stranger's,
// so what's held to here is what that stranger gets (one email, no name of the typer, no word of the chat) and what the
// page that asked learns about it (nothing).
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { companionAllowance } from "@/lib/companion-plan";
import { COMPANION_GUEST_REPLIES, COMPANION_WAY_BACK_REPLIES } from "@/lib/companion-shared";
import { setEmailSenderForTests, type EmailMessage } from "@/lib/email";
import { readLink } from "@/lib/email-links";
import { MCP_CALL_PATH } from "@/lib/http";
import { closeForMinor, UNDER_18_MESSAGE } from "@/lib/minor-flags";
import { BASE_URL, startTestDb } from "./helpers";
import { Browser, CAST_NAME, chatWith, closeSite, DAY, guest, guestWithLink, HOUR, hoursOn, ITS_LINE, member, noAccounts, openSite, privateCharacter, secretIn, SITE, THEIR_LINE, type Site } from "./email-link-kit";

/** The page's own language, as it says it with every request. */
const page = vi.hoisted(() => ({ locale: "en" }));

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers({ "x-bz-locale": page.locale }) }));

/** Every sentence put into Spanish comes out in «…», so what wasn't asked for in the page's language shows. */
vi.mock("@/lib/i18n/t-for", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/i18n/t-for")>();

  return { tFor: (locale: Parameters<typeof real.tFor>[0]) => (locale === "es" ? (s: string, v?: Parameters<ReturnType<typeof real.tFor>>[1]) => `«${real.tFor("en")(s, v)}»` : real.tFor(locale)) };
});

let t: Awaited<ReturnType<typeof startTestDb>>;
let mail: EmailMessage[];
let counted: Site["counted"];

beforeAll(async () => {
  t = await startTestDb();
});

afterAll(async () => {
  await t.close();
});

beforeEach(async () => {
  await t.reset();
  await noAccounts(t.db);
  page.locale = "en";
  ({ mail, counted } = openSite());
});

afterEach(closeSite);

const ADDRESS = ["dana", "example.com"].join("@");
const MASKED = "d•••@example.com";
const ENOUGH = { error: "too_many_emails", message: "That's enough emails for now. Try again later." };
const links = async () => (await t.db.query<{ email: string; sent: boolean }>(`select email, sent from email_links order by created_at`)).rows;
const repliesUsed = (user: string, n: number) => t.db.query(`update companion_usage set replies = $2 where user_id = $1`, [user, n]);

/** An address its owner confirmed, then turned our email off for. */
const emailOff = (user: string, email: string) => t.db.query(`insert into email_prefs (user_id, email, status, confirmed_at) values ($1, $2, 'off', now())`, [user, email]);

describe("a guest's address", () => {
  it("gets one email with a link to the chat, and the guest more replies at once", async () => {
    const { id, browser, thread } = await guest(t.db);
    await repliesUsed(id, COMPANION_GUEST_REPLIES);
    expect((await browser.chat(thread)).body.allowance).toMatchObject({ guest: true, left: 0, way_back: { open: true, more: COMPANION_WAY_BACK_REPLIES, sent_to: null } });

    const asked = await browser.wayBack(thread, { email: ` ${ADDRESS.toUpperCase()} ` });
    expect(asked.status).toBe(200);
    expect(asked.body).toMatchObject({ ok: true, status: "sent", sent_to: MASKED });
    expect(asked.body.allowance).toMatchObject({ per_day: COMPANION_GUEST_REPLIES + COMPANION_WAY_BACK_REPLIES, left: COMPANION_WAY_BACK_REPLIES, way_back: { open: true, more: 0, sent_to: MASKED } });
    // The address in full goes to nobody's page: the browser that typed it has it already.
    expect(JSON.stringify(asked.body).toLowerCase()).not.toContain(ADDRESS);

    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ to: ADDRESS, subject: `Your chat with ${CAST_NAME}` });
    expect(mail[0].text).toContain("It works once, for 3 days, on any device.");
    // A text is set for tomorrow evening, and one more email may come with it (lib/way-back.ts textIsThere): it says so.
    expect(mail[0].text).toContain("If you didn't ask for this, ignore it: one more email may come, when the text does.");
    expect(mail[0].html).toContain(`href="${SITE}/email/open#t=${secretIn(mail[0])}"`);
    expect(await readLink(t.db, secretIn(mail[0]))).toMatchObject({ user_id: id, email: ADDRESS, thread_id: thread, kind: "way_back", live: true });

    // Nobody was signed in or given an account by asking, and it's everyday mail for the day's cap.
    expect(browser.session).toEqual({ uid: id, authenticated: false });
    expect((await t.db.query(`select 1 from accounts`)).rows).toHaveLength(0);
    expect((await t.db.query(`select user_id, kind from email_sends`)).rows).toEqual([{ user_id: id, kind: "way_back" }]);
    expect(counted("way_back_sent")).toEqual([{ who: "guest" }]);
  });

  it("brings the extra replies one time, however many links are sent", async () => {
    const { id, browser, thread } = await guest(t.db);
    await repliesUsed(id, COMPANION_GUEST_REPLIES + COMPANION_WAY_BACK_REPLIES);
    expect((await browser.wayBack(thread, { email: ADDRESS })).body.allowance?.left).toBe(0);
    hoursOn(2);
    const again = await browser.wayBack(thread, { email: "other@example.com" });
    expect(again.status).toBe(200);
    expect(again.body.allowance).toMatchObject({ per_day: COMPANION_GUEST_REPLIES + COMPANION_WAY_BACK_REPLIES, left: 0, way_back: { more: 0, sent_to: "o•••@example.com" } });
  });

  it("can be sent another link without typing the address again, and then only that one works", async () => {
    const { browser, thread, secret } = await guestWithLink(t.db, mail, ADDRESS);
    hoursOn(1.1);
    const again = await browser.wayBack(thread, { again: true });
    expect(again.body).toMatchObject({ status: "sent", sent_to: MASKED });
    expect(mail).toHaveLength(2);
    expect(mail[1].to).toBe(ADDRESS);
    expect((await readLink(t.db, secret))?.live).toBe(false);
    expect((await readLink(t.db, secretIn(mail[1])))?.live).toBe(true);
  });

  it("has to be one, and there has to be one to send again to", async () => {
    const { browser, thread } = await guest(t.db);

    for (const body of [{ email: "dana at example" }, { email: "" }, {}, { again: true as const }]) {
      expect(await browser.wayBack(thread, body)).toMatchObject({ status: 422, body: { error: "invalid_email", message: "That doesn't look like an email address." } });
    }

    expect(mail).toHaveLength(0);
    expect(await links()).toEqual([]);
  });

  it("doesn't count when its email couldn't be sent: they can ask again at once, and keep what it brought", async () => {
    const { id, browser, thread } = await guest(t.db);
    vi.spyOn(console, "error").mockImplementation(() => {});
    setEmailSenderForTests(async () => {
      throw new Error("the provider is down");
    });
    // The answer is the one it would have been: it's given before the email goes.
    expect((await browser.wayBack(thread, { email: ADDRESS })).body).toMatchObject({ ok: true, status: "sent" });
    expect(await links()).toEqual([{ email: ADDRESS, sent: false }]);
    expect(counted("way_back_sent")).toEqual([]);
    expect(await companionAllowance(t.db, id, new Date(), process.env, { guest: true })).toMatchObject({ per_day: COMPANION_GUEST_REPLIES + COMPANION_WAY_BACK_REPLIES, way_back: { sent_to: null } });

    setEmailSenderForTests(async (message) => {
      mail.push(message);
    });
    expect((await browser.wayBack(thread, { email: ADDRESS })).status).toBe(200);
    expect(mail).toHaveLength(1);
  });
});

describe("the email", () => {
  it("never holds a word of the chat, nor anything of who asked", async () => {
    const { id, thread } = await guestWithLink(t.db, mail, ADDRESS);
    const all = JSON.stringify(mail);

    for (const kept of [THEIR_LINE, ITS_LINE, "umbrella", "Trieste", id, thread]) expect(all).not.toContain(kept);
  });

  it("names a character only when it's the show's own: a public one's name is still whatever somebody typed", async () => {
    const who = await guest(t.db);
    const name = "Your Bank <b>Call 555 0100</b>";
    const own = await privateCharacter(t.db, who.id, name);
    const thread = await chatWith(t.db, who.id, own);
    await who.browser.wayBack(thread, { email: ADDRESS });
    expect(mail[0].subject).toBe("Your chat with your character");
    expect(mail[0].text).toContain("Somebody, we hope you, asked for this on Botchelor: your character texts you tomorrow evening.");
    expect(JSON.stringify(mail)).not.toMatch(/bank|555/i);

    // Public, it's still a name somebody chose: "evil.example Rose" would put a web address in our mail to a stranger.
    await t.db.query(`update characters set visibility = 'public', name = 'evil.example Rose' where id = $1`, [own]);
    hoursOn(2);
    await who.browser.wayBack(thread, { again: true });
    expect(mail[1].subject).toBe("Your chat with your character");
    expect(JSON.stringify(mail[1])).not.toMatch(/evil\.example/);
    // And the page the link opens doesn't name it either.
    expect((await new Browser().look(secretIn(mail[1]))).body).toMatchObject({ kind: "chat", name: null });

    // One of the show's own is named.
    const cast = await guest(t.db);
    await cast.browser.wayBack(cast.thread, { email: "cast.fan@example.com" });
    expect(mail[2].subject).toBe(`Your chat with ${CAST_NAME}`);
  });

  it("says a text comes tomorrow evening only when one is set: saying where is saying yes, unless that evening can't be had", async () => {
    const { browser, thread } = await guest(t.db);
    expect((await browser.wayBack(thread, { email: ADDRESS })).body.view?.text_me).toMatchObject({ state: "set", evening: "tomorrow", sent_to: MASKED });
    expect(mail[0].text).toContain(`Somebody, we hope you, asked for this on Botchelor: ${CAST_NAME} texts you tomorrow evening.`);
    expect(await t.db.query(`select asked_for, status from companion_loops where thread_id = $1`, [thread])).toMatchObject({ rows: [{ asked_for: true, status: "open" }] });

    // Somebody whose quiet hours take up every evening: the address is kept and the link goes, and it promises no text.
    const quiet = await guest(t.db);
    await t.db.query(`insert into companion_prefs (user_id, quiet_from, quiet_to, time_zone) values ($1, 17, 9, 'UTC')`, [quiet.id]);
    const answer = await quiet.browser.wayBack(quiet.thread, { email: "quiet.evenings@example.com" });
    expect(answer.status).toBe(200);
    expect(answer.body.view?.text_me ?? null).toBeNull();
    expect(mail[1].text).toContain(`Somebody, we hope you, asked for this on Botchelor: a link back to the chat with ${CAST_NAME}.`);
    // No text is set, so none is spoken of. And no email of these promises that nothing else is ever sent.
    expect(mail[1].text).toContain("If you didn't ask for this, ignore it: nobody is signed in unless the button is pressed.");
    expect(mail.map((m) => m.text).join("\n")).not.toMatch(/nothing more is sent|then nothing/);
    expect((await t.db.query(`select 1 from companion_loops where thread_id = $1`, [quiet.thread])).rows).toEqual([]);
  });

  it("is in the language of the page it was asked for on, every sentence of it", async () => {
    page.locale = "es";
    const { browser, thread } = await guest(t.db);
    await browser.wayBack(thread, { email: ADDRESS });
    const [asked, once, button, small] = mail[0].text.split("\n\n");
    expect(mail[0].subject).toMatch(/^«.*»$/);

    for (const sentence of [asked, once, small]) expect(sentence).toMatch(/^«.*»$/);
    expect(button).toMatch(/^«Open the chat»: https:/);
  });
});

describe("what the page that asked learns about the address", () => {
  it("is nothing: on an account, turned off by its owner or on nothing at all, the answer is the same", async () => {
    const onAccount = ["member", "example.com"].join("@");
    const turnedOff = ["quiet", "example.com"].join("@");
    await member(t.db, "a_member", onAccount);
    await emailOff(randomUUID(), turnedOff.toUpperCase());

    const answers = [];

    for (const email of [ADDRESS, onAccount, turnedOff]) {
      const who = await guest(t.db);
      const { status, body, set } = await who.browser.wayBack(who.thread, { email });
      const { sent_to, allowance, view, ...rest } = body;
      expect(sent_to).toBe(allowance?.way_back?.sent_to);
      expect(sent_to).toBe(view?.text_me?.sent_to);
      // Each guest's chat is their own; what the line under it says is what could tell the addresses apart.
      answers.push({ status, rest, set, allowance: { ...allowance, way_back: { ...allowance?.way_back, sent_to: null } }, text_me: { ...view?.text_me, sent_to: null } });
    }

    expect(answers[1]).toEqual(answers[0]);
    expect(answers[2]).toEqual(answers[0]);
    // An address whose owner turned our email off isn't written to because somebody typed it.
    expect(mail.map((m) => m.to)).toEqual([ADDRESS, onAccount]);
    expect(counted("way_back_sent")).toHaveLength(2);
    // And typing it didn't turn it back on.
    expect((await t.db.query(`select status from email_prefs where lower(email) = $1`, [turnedOff])).rows).toEqual([{ status: "off" }]);
  });
});

describe("an address somebody else turned off", () => {
  it("isn't off unless its owner confirmed it: typing it into your own settings and switching that off stops nothing", async () => {
    // Anybody with an account can do that to any address (POST then DELETE /api/me/email): the row was never confirmed.
    const meddler = await member(t.db, "meddler");
    await t.db.query(`insert into email_prefs (user_id, email, status) values ($1, $2, 'off')`, [meddler.id, ADDRESS]);
    const who = await guest(t.db);
    expect((await who.browser.wayBack(who.thread, { email: ADDRESS })).status).toBe(200);
    expect(mail.map((m) => m.to)).toEqual([ADDRESS]);
  });

  it("isn't written to because somebody signed in typed it, and they're answered like anybody", async () => {
    const owner = randomUUID();
    await emailOff(owner, "Quiet@Example.com");
    const me = await member(t.db, "reads_maps");
    const thread = await chatWith(t.db, me.id);
    const answer = await me.browser.wayBack(thread, { email: "quiet@example.com" });
    expect(answer).toMatchObject({ status: 200, body: { ok: true, status: "pending", sent_to: "q•••@example.com" } });
    expect(mail).toEqual([]);
    // Their own settings show it waiting, as after a send: nothing there tells the two apart.
    expect((await t.db.query(`select email, status, confirmed_at from email_prefs where user_id = $1`, [me.id])).rows).toEqual([{ email: "quiet@example.com", status: "pending", confirmed_at: null }]);
    expect((await t.db.query(`select status from email_prefs where user_id = $1`, [owner])).rows).toEqual([{ status: "off" }]);
    // Their own address, which they turned off themselves, they can turn on again here.
    const mine = await member(t.db, "came_back", "mine@example.com");
    await emailOff(mine.id, "mine@example.com");
    const own = await chatWith(t.db, mine.id);
    expect((await mine.browser.wayBack(own, {})).body).toMatchObject({ ok: true, status: "on" });
  });
});

describe("enough emails", () => {
  it("is said in the same words whichever limit it was", async () => {
    // One visitor, a third time in a minute (the second puts a mistyped address right).
    const first = await guest(t.db);
    await first.browser.wayBack(first.thread, { email: ADDRESS });
    expect((await first.browser.wayBack(first.thread, { email: "ana.again@example.com" })).status).toBe(200);
    const refusals = [await first.browser.wayBack(first.thread, { email: "someone.else@example.com" })];

    // One address, twice in an hour, by two people who don't know of each other.
    const second = await guest(t.db);
    refusals.push(await second.browser.wayBack(second.thread, { email: ADDRESS }));

    // One connection, a sixth time in an hour, each time as somebody new and to a new address.
    const ip = "192.0.2.77";

    for (let i = 0; i < 6; i++) {
      const who = await guest(t.db);
      const answer = await new Browser(ip).as({ uid: who.id, authenticated: false }).confirm18().wayBack(who.thread, { email: `person${i}@example.com` });

      if (i < 5) expect(answer.status).toBe(200);
      else refusals.push(answer);
    }

    // The day's cap, which newsletters and notifications share.
    vi.stubEnv("EMAIL_DAILY_CAP", String(mail.length));
    const last = await guest(t.db);
    refusals.push(await last.browser.wayBack(last.thread, { email: "last@example.com" }));

    expect(refusals).toHaveLength(4);

    for (const refused of refusals) expect({ status: refused.status, body: refused.body }).toEqual({ status: 429, body: ENOUGH });
    expect(mail).toHaveLength(7);
  });

  it("doesn't give the extra replies for an address that couldn't be asked for", async () => {
    const taken = await guest(t.db);
    await taken.browser.wayBack(taken.thread, { email: ADDRESS });
    const { id, browser, thread } = await guest(t.db);
    expect((await browser.wayBack(thread, { email: ADDRESS })).status).toBe(429);
    expect(await companionAllowance(t.db, id, new Date(), process.env, { guest: true })).toMatchObject({ per_day: COMPANION_GUEST_REPLIES, way_back: { more: COMPANION_WAY_BACK_REPLIES } });
  });
});

describe("who can't ask", () => {
  it("is somebody who said they're under 18: no email, and the closed words as everywhere", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { id, browser, thread } = await guest(t.db);
    await closeForMinor(t.db, id, "companion");
    expect(await browser.wayBack(thread, { email: ADDRESS })).toMatchObject({ status: 403, body: { error: "adults_only", message: UNDER_18_MESSAGE } });
    expect(mail.filter((m) => m.to === ADDRESS)).toEqual([]);
    expect(await links()).toEqual([]);
  });

  it("is somebody whose chat is paused on the help lines", async () => {
    const { browser, thread } = await guest(t.db);
    await t.db.query(`update companion_threads set paused_at = now() where id = $1`, [thread]);
    expect(await browser.wayBack(thread, { email: ADDRESS })).toMatchObject({ status: 409, body: { error: "paused" } });
    expect(mail).toEqual([]);
  });

  it("is anybody from a chat that isn't theirs, which gives nothing away", async () => {
    const theirs = await guest(t.db);
    const stranger = await guest(t.db);
    const missing = await stranger.browser.wayBack(randomUUID(), { email: ADDRESS });
    expect(missing.status).toBe(404);
    expect(await stranger.browser.wayBack(theirs.thread, { email: ADDRESS })).toEqual(missing);
    expect(mail).toEqual([]);
  });

  it("is a program, over MCP or by its own name", async () => {
    const { id, thread } = await guest(t.db);
    const crawler = new Browser("192.0.2.9", "GPTBot/1.2 (+https://openai.com/gptbot)").as({ uid: id, authenticated: false }).confirm18();
    expect(await crawler.wayBack(thread, { email: ADDRESS })).toMatchObject({ status: 403, body: { error: "people_only" } });

    const { POST } = await import("@/app/api/companion/[id]/way-back/route");
    const tool = new Request(BASE_URL + MCP_CALL_PATH, { method: "POST", headers: { "content-type": "application/json", cookie: `bz_uid=${id}; bz_adult=1` }, body: JSON.stringify({ email: ADDRESS }) });
    expect((await POST(tool, { params: Promise.resolve({ id: thread }) })).status).toBe(403);
    expect(mail).toEqual([]);
  });

  it("is an agent's id in a browser: whoever opened the link would share the account with whoever holds the agent", async () => {
    const { id, browser, thread } = await guest(t.db);
    await t.db.query(`insert into mcp_sessions (id, agent_id) values ('way-back-agent', $1)`, [id]);
    expect(await browser.wayBack(thread, { email: ADDRESS })).toMatchObject({ status: 403, body: { error: "people_only" } });
    expect([mail, await links()]).toEqual([[], []]);
  });
});

it("goes away with WAY_BACK=0, and where this site can't send email; replies already given stay", async () => {
  const { id, browser, thread } = await guest(t.db);
  const before = await guestWithLink(t.db, mail, ADDRESS);
  const allowance = async (user: string) => companionAllowance(t.db, user, new Date(), process.env, { guest: true });

  vi.stubEnv("WAY_BACK", "0");
  expect(await browser.wayBack(thread, { email: "new@example.com" })).toMatchObject({ status: 404, body: { error: "not_found" } });
  expect((await allowance(id)).way_back).toBeUndefined();
  // A link that was sent still works, and says where it went.
  expect(await allowance(before.id)).toMatchObject({ per_day: COMPANION_GUEST_REPLIES + COMPANION_WAY_BACK_REPLIES, way_back: { open: false, more: 0, sent_to: MASKED } });

  vi.stubEnv("WAY_BACK", "");
  vi.stubEnv("RESEND_API_KEY", "");
  expect(await browser.wayBack(thread, { email: "new@example.com" })).toMatchObject({ status: 409, body: { error: "email_unavailable", message: "Email isn't set up here yet." } });
  expect((await allowance(id)).way_back).toBeUndefined();
  expect(mail).toHaveLength(1);
});

describe("somebody signed in", () => {
  const prefs = async (user: string) => (await t.db.query(`select email, status from email_prefs where user_id = $1`, [user])).rows[0];

  it("has their email turned on at their own address at once, with no link and no extra replies", async () => {
    const me = await member(t.db, "a_member", ADDRESS);
    const thread = await chatWith(t.db, me.id);
    expect(await me.browser.wayBack(thread, {})).toMatchObject({ status: 200, body: { ok: true, status: "on", sent_to: MASKED } });
    expect(await prefs(me.id)).toEqual({ email: ADDRESS, status: "on" });
    expect(await links()).toEqual([]);
    expect(mail).toEqual([]);
    expect(counted("way_back_sent")).toEqual([{ who: "account" }]);
    // Asked once more: it's on, and nothing is sent.
    expect((await me.browser.wayBack(thread, { again: true })).body).toMatchObject({ status: "on" });
    expect(mail).toEqual([]);
  });

  it("confirms any other address from its own mailbox first", async () => {
    const me = await member(t.db, "a_member");
    const thread = await chatWith(t.db, me.id);
    expect((await me.browser.wayBack(thread, {})).status).toBe(422);
    expect(await me.browser.wayBack(thread, { email: ADDRESS })).toMatchObject({ status: 200, body: { status: "pending", sent_to: MASKED } });
    expect(await prefs(me.id)).toEqual({ email: ADDRESS, status: "pending" });
    expect(mail.map((m) => [m.to, m.subject])).toEqual([[ADDRESS, "Confirm your email for Botchelor"]]);
    // "Send it again" goes to the address that's waiting, not to one of the account's own.
    expect((await me.browser.wayBack(thread, { again: true })).body).toMatchObject({ status: "pending", sent_to: MASKED });
    expect(mail).toHaveLength(2);
  });

  it("is told it's enough in the same words, and can't ask from a paused chat or one that isn't theirs", async () => {
    const me = await member(t.db, "a_member");
    const thread = await chatWith(t.db, me.id);

    const stop = await vi.waitFor(async () => {
      const answer = await me.browser.wayBack(thread, { email: ADDRESS });
      expect(answer.status).toBe(429);

      return answer.body;
    });

    expect(stop).toEqual(ENOUGH);

    await t.db.query(`update companion_threads set paused_at = now() where id = $1`, [thread]);
    expect((await me.browser.wayBack(thread, { email: ADDRESS })).body.error).toBe("paused");
    const theirs = await guest(t.db);
    expect((await me.browser.wayBack(theirs.thread, { email: ADDRESS })).status).toBe(404);
  });
});

it("counts the link's own time from when it was asked for: three days", async () => {
  const { secret } = await guestWithLink(t.db, mail, ADDRESS);
  const link = (await t.db.query<{ created_at: Date; expires_at: Date }>(`select created_at, expires_at from email_links`)).rows[0];
  expect(link.expires_at.getTime() - link.created_at.getTime()).toBe(3 * DAY);
  expect((await readLink(t.db, secret, new Date(link.created_at.getTime() + 71 * HOUR)))?.live).toBe(true);
});

// What a link in an email does (lib/link-sign-in.ts, POST /api/auth/link): looking at one changes nothing, its button ends
// one of four ways, a dead one always gets the same words, and it's used up together with all it does or not at all. The
// address may be a stranger's, so whoever typed it is out of the chat once it's opened, and gets nothing of it after.
import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as registerRoute } from "@/app/api/auth/register/route";
import { POST as pushRoute } from "@/app/api/push/route";
import FunnelBeacon from "@/app/FunnelBeacon";
import { claimIdentity } from "@/lib/account-claim";
import { registerAccount } from "@/lib/auth";
import type { EmailMessage } from "@/lib/email";
import { makeLink, readLink } from "@/lib/email-links";
import { endedVisitorFromCookieStore } from "@/lib/http";
import { clearMinorFlag, closeForMinor, UNDER_18_MESSAGE } from "@/lib/minor-flags";
import { openedElsewhere } from "@/lib/way-back";
import { startTestDb } from "./helpers";
import { Browser, CAST_NAME, chatWith, closeSite, guest, guestWithLink, hoursOn, member, noAccounts, openSite, PASSWORD, privateCharacter, secretIn, SITE, type Answer, type Guest, type Site } from "./email-link-kit";
import { inUse } from "./in-use";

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
  ({ mail, counted } = openSite());
});

afterEach(() => {
  closeSite();
  vi.unstubAllGlobals();
});

const ADDRESS = ["dana", "example.com"].join("@");
const MASKED = "d•••@example.com";
const DEAD = { error: "invalid_link", message: "This link doesn't work any more: each one works once." };

const withLink = (character?: string) => guestWithLink(t.db, mail, ADDRESS, character);
const live = async (secret: string) => (await readLink(t.db, secret))?.live;
const accountOf = async (id: string) => (await t.db.query(`select handle, email, google_sub, password_hash from accounts where user_id = $1`, [id])).rows[0] ?? null;
const emailOf = async (id: string) => (await t.db.query(`select email, status, confirmed_at is not null as confirmed from email_prefs where user_id = $1`, [id])).rows[0] ?? null;
const ownerOf = async (thread: string) => (await t.db.query<{ user_id: string }>(`select user_id from companion_threads where id = $1`, [thread])).rows[0]?.user_id;

/** The cookies an answer leaves, by name for the two that are signed. One it takes away isn't among them. */
const cookiesSet = (answer: Answer) =>
  answer.set
    .filter((line) => !/max-age=0\b/i.test(line))
    .map((line) => line.slice(0, line.indexOf(";")).replace(/^(bz_sess|bz_claim|bz_link_proof)=.*/, "$1"))
    .sort();

/** The sign-in card, and the chat after it. */
const signIn = (thread: string) => `/account?next=${encodeURIComponent(`/companion/${thread}`)}&signin=1`;

describe("looking at a link", () => {
  it("says what it opens and what the button would do, and changes nothing", async () => {
    const { browser, thread, secret } = await withLink();
    const other = new Browser();
    const seen = await other.look(secret);
    expect(seen).toEqual({ status: 200, body: { kind: "chat", name: CAST_NAME, email: MASKED, will: "account_made", signed_in: false, signed_in_as: null, switches: false, into: null, brings: false, href: null }, set: [] });
    // Neither the address in full nor the chat's id: the page doesn't need them, and a forwarded email may be read by anybody.
    expect(JSON.stringify(seen.body)).not.toMatch(new RegExp(`${thread}|${ADDRESS}`));
    expect(await live(secret)).toBe(true);
    expect((await t.db.query(`select 1 from accounts`)).rows).toHaveLength(0);
    expect((await browser.chat(thread)).status).toBe(200);
  });

  it("doesn't name a character nobody else can see", async () => {
    const who = await guest(t.db);
    const own = await privateCharacter(t.db, who.id, "Captain Marlowe Finch");
    const thread = await chatWith(t.db, who.id, own);
    await who.browser.wayBack(thread, { email: ADDRESS });
    expect((await new Browser().look(secretIn(mail[0]))).body).toMatchObject({ kind: "chat", name: null, will: "account_made" });
  });

  it("says who this browser is signed in as: the handle, or the address masked for an account without one", async () => {
    const { secret } = await withLink();
    const named = await member(t.db, "Reads_Maps");
    expect((await named.browser.look(secret)).body).toMatchObject({ will: "joined", signed_in: true, signed_in_as: "Reads_Maps", switches: false });
    const noHandle = randomUUID();
    await t.db.query(`insert into accounts (user_id, email) values ($1, $2)`, [noHandle, ["olive", "example.com"].join("@")]);
    expect((await new Browser().as({ uid: noHandle, authenticated: true }).look(secret)).body.signed_in_as).toBe("o•••@example.com");
  });
});

describe("pressing it with the address on no account", () => {
  it("makes an account of the visitor's with that address and nothing else, and signs this browser in to it", async () => {
    const { id, browser, thread, secret } = await withLink();
    const phone = new Browser();
    const done = await phone.press(secret);
    expect(done).toMatchObject({ status: 200, body: { outcome: "account_made", href: `/companion/${thread}` } });
    // The session, the page's own 18+ answer, and the one-shot cookie that counts a sign-up.
    expect(cookiesSet(done)).toEqual(["bz_adult=1", "bz_link_proof", "bz_sess", "bz_signup=email"]);
    expect(phone.session).toEqual({ uid: id, authenticated: true });

    expect(await accountOf(id)).toEqual({ handle: null, email: ADDRESS, google_sub: null, password_hash: null });
    expect(await emailOf(id)).toEqual({ email: ADDRESS, status: "on", confirmed: true });
    expect((await t.db.query(`select kind from notifications where user_id = $1`, [id])).rows).toHaveLength(1);
    expect((await phone.chat(thread)).status).toBe(200);
    expect(counted("way_back_opened")).toEqual([{ outcome: "account_made" }]);

    // The browser that asked is out. It's told where its chat is, and keeps the ended cookie that says it was its.
    const left = await browser.chat(thread);
    expect(left).toMatchObject({ status: 409, body: { error: "opened_elsewhere", href: signIn(thread) }, set: [] });
    expect(left.body.message).toBe("This chat is open where you pressed the email's button. To carry on here, get a link on the account page.");
    expect(browser.session).toBeNull();
    expect((await browser.wayBack(thread, { again: true })).body.error).toBe("opened_elsewhere");
  });

  it("shuts out a visitor's session of that id wherever the news hasn't arrived: the account is its own sign-in's", async () => {
    // Another process (After Dark's app, or this one a moment before it reads the new version) still takes the visitor's
    // session for good. It is signed, unended as far as that process knows, and not signed in; the id has an account now.
    const { id, thread, secret } = await withLink();
    await new Browser().press(secret);
    const unheard = new Browser().as({ uid: id, authenticated: false }).confirm18();
    expect(unheard.session).toEqual({ uid: id, authenticated: false });
    expect(await unheard.chat(thread)).toMatchObject({ status: 409, body: { error: "opened_elsewhere" } });
    expect((await unheard.move(thread, { action: "text_me", answer: "yes" })).body.error).toBe("opened_elsewhere");
    // Another chat of nobody's: no way in as a guest either.
    expect((await unheard.chat(randomUUID())).status).toBe(401);

    // And it can't put its notifications back: they'd carry each text's first line to the first browser for good.
    vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
    vi.stubEnv("VAPID_PRIVATE_KEY", ["pri", "vate"].join(""));
    const subscription = { endpoint: "https://fcm.googleapis.com/fcm/send/abc123", keys: { p256dh: "BKey", auth: "auth" } };
    expect((await unheard.read(pushRoute(unheard.request("/api/push", subscription)))).status).toBe(401);
    expect((await t.db.query(`select 1 from push_subscriptions where user_id = $1`, [id])).rows).toEqual([]);
    // The account's own browser can.
    const owner = new Browser().as({ uid: id, authenticated: true });
    expect((await owner.read(pushRoute(owner.request("/api/push", subscription)))).status).toBe(201);
  });

  it("keeps the same browser in when it's the one that pressed", async () => {
    const { id, browser, thread, secret } = await withLink();
    expect((await browser.press(secret)).body.outcome).toBe("account_made");
    expect(browser.session).toEqual({ uid: id, authenticated: true });
    expect((await browser.chat(thread)).status).toBe(200);
  });

  it("stops the notifications the first browser asked for, unless it's the one that pressed", async () => {
    const subscribed = async (who: Guest) => {
      await t.db.query(`insert into push_subscriptions (endpoint, user_id, p256dh, auth) values ($1, $2, 'k', 'a')`, [`https://push.example.com/${randomUUID()}`, who.id]);

      return who;
    };

    const left = async (id: string) => (await t.db.query(`select 1 from push_subscriptions where user_id = $1`, [id])).rows.length;
    const strangers = await withLink();
    await subscribed(strangers);
    await new Browser().press(strangers.secret);
    expect(await left(strangers.id)).toBe(0);

    const own = await guestWithLink(t.db, mail, "own@example.com");
    await subscribed(own);
    await own.browser.press(own.secret);
    expect(await left(own.id)).toBe(1);
  });

  it("doesn't turn email on where its owner turned it off after the link was sent", async () => {
    const { id, secret } = await withLink();
    await t.db.query(`insert into email_prefs (user_id, email, status, confirmed_at) values ($1, $2, 'off', now())`, [randomUUID(), ADDRESS]);
    expect((await new Browser().press(secret)).body.outcome).toBe("account_made");
    expect(await emailOf(id)).toBeNull();
  });
});

describe("pressing it with the address on an account", () => {
  it("signs in to that account, whatever case the address is in, and brings the chat along", async () => {
    const theirs = await member(t.db, "dana_reads", "Dana@Example.com");
    const { id, browser, thread, secret } = await withLink();
    const phone = new Browser();
    // Whoever reads the mailbox is told whose account it is, and that the chat goes into it, before they press.
    expect((await phone.look(secret)).body).toMatchObject({ will: "signed_in", signed_in: false, into: "dana_reads", brings: true });
    const done = await phone.press(secret);
    expect(done).toMatchObject({ status: 200, body: { outcome: "signed_in", href: `/companion/${thread}` } });
    expect(cookiesSet(done)).toEqual(["bz_adult=1", "bz_link_proof", "bz_sess"]);
    expect(phone.session).toEqual({ uid: theirs.id, authenticated: true });
    expect(await ownerOf(thread)).toBe(theirs.id);
    expect(await accountOf(id)).toBeNull();
    expect(await emailOf(theirs.id)).toMatchObject({ email: ADDRESS, status: "on" });
    // Their own browser stays signed in; the visitor's is out, and told where the chat is.
    expect(theirs.browser.session).toEqual({ uid: theirs.id, authenticated: true });
    expect((await browser.chat(thread)).body.error).toBe("opened_elsewhere");
  });

  it("opens the account's own chat when it has one with the same character", async () => {
    const theirs = await member(t.db, "dana_reads", ADDRESS);
    const own = await chatWith(t.db, theirs.id);
    const { thread, secret } = await withLink();
    expect(await new Browser().press(secret)).toMatchObject({ status: 200, body: { outcome: "signed_in", href: `/companion/${own}` } });
    expect(await ownerOf(own)).toBe(theirs.id);
    expect(await ownerOf(thread)).not.toBe(theirs.id);
  });

  it("leaves the account's email as it is when it's on somewhere else, or off", async () => {
    for (const [handle, address, prefs] of [
      ["dana_one", "one@example.com", { email: "work@example.com", status: "on" }],
      ["dana_two", "two@example.com", { email: "two@example.com", status: "off" }],
      // Off at another address than the link's is still the account's no: a press doesn't take it back.
      ["dana_three", "three@example.com", { email: "elsewhere@example.com", status: "off" }],
    ] as const) {
      const theirs = await member(t.db, handle, address);
      const asked = await guestWithLink(t.db, mail, address).catch(() => null);
      await t.db.query(`insert into email_prefs (user_id, email, status) values ($1, $2, $3)`, [theirs.id, prefs.email, prefs.status]);
      expect((await new Browser().press(asked!.secret)).body.outcome).toBe("signed_in");
      expect(await emailOf(theirs.id)).toMatchObject(prefs);
    }
  });

  it("never signs anybody in to an admin's account, whoever typed its address", async () => {
    const admin = await member(t.db, "runs_the_show", ADDRESS);
    await t.db.query(`insert into admins (user_id) values ($1)`, [admin.id]);
    const { thread, secret } = await withLink();
    const phone = new Browser();
    // The page says to sign in the way that account does, and the button signs nobody in.
    expect((await phone.look(secret)).body).toMatchObject({ will: "sign_in_first", href: "/account?next=%2Fcompanion&signin=1" });
    expect(await phone.press(secret)).toMatchObject({ status: 409, body: { error: "sign_in_first" }, set: [] });
    expect(phone.session).toBeNull();
    expect(await ownerOf(thread)).not.toBe(admin.id);
    // The link is kept: in a browser signed in to that account it brings the chat in.
    expect(await live(secret)).toBe(true);
    expect((await admin.browser.look(secret)).body.will).toBe("joined");
    expect((await admin.browser.press(secret)).body.outcome).toBe("joined");
    expect(await ownerOf(thread)).toBe(admin.id);
    // And "Email me a link" sends an admin's address nothing, with the answer everybody gets.
    mail.length = 0;
    expect((await new Browser().emailMeALink(ADDRESS)).status).toBe(200);
    expect(mail).toEqual([]);
  });

  it("is that account's even in a browser signed in to another", async () => {
    const theirs = await member(t.db, "dana_reads", ADDRESS);
    const somebody = await member(t.db, "somebody");
    const { thread, secret } = await withLink();
    expect((await somebody.browser.look(secret)).body).toMatchObject({ will: "signed_in", signed_in: true, signed_in_as: "somebody", switches: true });
    await somebody.browser.press(secret);
    expect(somebody.browser.session?.uid).toBe(theirs.id);
    expect(await ownerOf(thread)).toBe(theirs.id);
  });
});

describe("pressing it in a browser signed in to an account", () => {
  it("brings the chat into it, with its email on at the address, and signs nobody out", async () => {
    const me = await member(t.db, "reads_maps");
    const elsewhere = new Browser().as({ uid: me.id, authenticated: true }).confirm18();
    const { browser, thread, secret } = await withLink();
    const done = await me.browser.press(secret);
    expect(done).toMatchObject({ status: 200, body: { outcome: "joined", href: `/companion/${thread}` } });
    expect(cookiesSet(done)).toEqual(["bz_adult=1", "bz_link_proof"]);
    expect(await ownerOf(thread)).toBe(me.id);
    expect(me.browser.session).toEqual({ uid: me.id, authenticated: true });
    expect(elsewhere.session).toEqual({ uid: me.id, authenticated: true });
    // The address gets the texts. It isn't made the account's own, which signs in: that's asked for with the password.
    expect(await emailOf(me.id)).toEqual({ email: ADDRESS, status: "on", confirmed: true });
    expect(await accountOf(me.id)).toMatchObject({ email: null });
    expect((await browser.chat(thread)).body.error).toBe("opened_elsewhere");
    expect(counted("way_back_opened")).toEqual([{ outcome: "joined" }]);
  });

  it("opens it when it's in that account already, however it got there, and signs nobody out", async () => {
    // They signed up in the browser they were chatting in, under the box that says the email is on its way, and open the
    // email there. The sign-up ends the visitor's other sessions; it must leave the link they were just sent.
    const { id, browser: here, thread, secret } = await withLink();
    const signedUp = await here.read(registerRoute(here.request("/api/auth/register", { handle: "signed_up", password: PASSWORD, attest: true })));
    expect(signedUp.status).toBe(201);
    const signedIn = here.session;
    expect(signedIn).toMatchObject({ uid: id, authenticated: true });
    expect((await here.look(secret)).body).toMatchObject({ will: "joined" });
    const done = await here.press(secret);
    expect(done).toMatchObject({ status: 200, body: { outcome: "joined", href: `/companion/${thread}` } });
    expect(here.session).toEqual(signedIn);
    expect(await emailOf(id)).toMatchObject({ email: ADDRESS, status: "on" });
    expect(await live(secret)).toBe(false);
  });

  it("says so, and keeps the link, when the chat can't join", async () => {
    vi.stubEnv("ACCOUNT_CLAIM", "0");
    const me = await member(t.db, "reads_maps");
    const { thread, secret } = await withLink();
    expect((await me.browser.look(secret)).body.will).toBe("cannot_join");
    expect(await me.browser.press(secret)).toMatchObject({ status: 409, body: { error: "cannot_join" }, set: [] });
    expect(await live(secret)).toBe(true);
    expect(await ownerOf(thread)).not.toBe(me.id);
    // Signed out, it's an account of its own.
    expect((await new Browser().press(secret)).body.outcome).toBe("account_made");
  });
});

describe("a new link asked for with an old one", () => {
  const SAME = { status: 200, body: { ok: true, message: "If that link was to a chat of yours, a new one is on its way to the address it came to." }, set: [] };
  const later = (ms: number) => vi.useFakeTimers({ now: Date.now() + ms, toFake: ["Date"] });
  const HOUR = 3_600_000;

  afterEach(() => void vi.useRealTimers());

  it("goes to the address the old one came to when that ran out unpressed, and opens the chat as the first would have", async () => {
    // They found the email on their phone after its three days. The browser the chat began in is at home.
    const who = await withLink();
    later(4 * 24 * HOUR);
    const phone = new Browser();
    expect((await phone.look(who.secret)).body.error).toBe("invalid_link");
    mail.length = 0;
    expect(await phone.again(who.secret)).toEqual(SAME);
    expect(mail.map((m) => [m.to, m.subject])).toEqual([[ADDRESS, `Your chat with ${CAST_NAME}`]]);
    // Nobody was signed in by asking.
    expect(phone.session).toBeNull();
    expect((await phone.press(secretIn(mail[0]))).body).toMatchObject({ outcome: "account_made", href: `/companion/${who.thread}` });
    expect(phone.session).toMatchObject({ uid: who.id, authenticated: true });
  });

  it("sends nothing to an address the visitor corrected away from: its holder would take the chat", async () => {
    // A typo, put right with "Change the address". The first address is somebody else's, and they hold its dead link.
    const who = await withLink();
    const right = ["dana.right", "example.com"].join("@");
    expect((await who.browser.wayBack(who.thread, { email: right })).status).toBe(200);
    const theirs = secretIn(mail.at(-1)!);
    mail.length = 0;
    later(2 * HOUR);
    expect(await new Browser().again(who.secret)).toEqual(SAME);
    expect(mail).toEqual([]);
    // The link to the right address is the one that still works.
    expect(await live(theirs)).toBe(true);
    expect(await ownerOf(who.thread)).toBe(who.id);
  });

  it("goes again when the old one was replaced by a newer one to the same address", async () => {
    const who = await withLink();
    later(2 * HOUR);
    expect((await who.browser.wayBack(who.thread, { again: true })).status).toBe(200);
    mail.length = 0;
    later(2 * HOUR);
    // The older email is the one they open.
    expect(await new Browser().again(who.secret)).toEqual(SAME);
    expect(mail.map((m) => m.to)).toEqual([ADDRESS]);
  });

  it("answers the same and sends nothing for a link that works, was pressed, never was, or signs in", async () => {
    const working = await withLink();
    expect(await new Browser().again(working.secret)).toEqual(SAME);

    const pressed = await guestWithLink(t.db, mail, ["pressed", "example.com"].join("@"));
    await new Browser().press(pressed.secret);

    await member(t.db, "reads_maps", ["reads", "example.com"].join("@"));
    await new Browser().emailMeALink(["reads", "example.com"].join("@"));
    const signIn = secretIn(mail.at(-1)!);
    mail.length = 0;
    later(5 * 24 * HOUR);

    for (const secret of [pressed.secret, "never-a-link", signIn]) expect(await new Browser().again(secret), secret.slice(0, 12)).toEqual(SAME);
    expect(mail).toEqual([]);
  });

  it("is held by the address's own limit, and never asked for by a program that says it's a bot", async () => {
    const who = await withLink();
    later(4 * 24 * HOUR);
    mail.length = 0;
    expect(await new Browser().again(who.secret)).toEqual(SAME);
    expect(mail).toHaveLength(1);
    // The link that just went is the newest now: the old one asks again within the hour and nothing more goes.
    expect(await new Browser().again(who.secret)).toEqual(SAME);
    expect(mail).toHaveLength(1);

    expect((await new Browser("192.0.2.7", "GPTBot/1.2 (+https://openai.com/gptbot)").again(who.secret)).status).toBe(403);
  });
});

describe("a link whose visitor turns out to be an agent or an admin", () => {
  // What each leaves for whoever set it up, on an id that would then be somebody else's account.
  const marks: [string, string][] = [
    ["a webhook, which is sent its notices", `insert into agent_webhooks (agent_id, url, events, secret_ct, secret_nonce) values ($1, 'https://example.com/hook', '{text}', 'x', 'y')`],
    ["a code that links it to a person", `insert into agent_link_codes (code_hash, agent_id, expires_at) values ('x', $1, now() + interval '1 hour')`],
    ["a connection over MCP", `insert into mcp_sessions (id, agent_id) values ('pressed-agent', $1)`],
    ["a key of its own, on a row in accounts that signs nobody in", `insert into accounts (user_id) values ($1)`],
    ["the back office", `insert into admins (user_id) values ($1)`],
  ];

  it.each(marks)("makes no account of it: %s", async (_what, mark) => {
    const { id, secret } = await withLink();
    await t.db.query(mark, [id]);
    expect(await new Browser().look(secret)).toMatchObject({ status: 400, body: DEAD });
    expect(await new Browser().press(secret)).toMatchObject({ status: 400, body: DEAD, set: [] });
    expect((await t.db.query(`select 1 from accounts where email is not null`)).rows).toEqual([]);
    expect((await t.db.query(`select 1 from session_versions where user_id = $1`, [id])).rows).toEqual([]);
  });

  it("signs in to the account that has the address, and leaves the chat where it is", async () => {
    const { id, thread, secret } = await withLink();
    await t.db.query(marks[0][1], [id]);
    const theirs = await member(t.db, "dana_reads", ADDRESS);
    const phone = new Browser();
    expect(await phone.press(secret)).toMatchObject({ status: 200, body: { outcome: "signed_in", href: "/companion" } });
    expect(phone.session?.uid).toBe(theirs.id);
    expect(await ownerOf(thread)).toBe(id);
  });
});

describe("pressing it once the chat is in an account they aren't signed in to here", () => {
  const asksToSignIn = async (who: { thread: string; secret: string }) => {
    const phone = new Browser();
    const href = signIn(who.thread);
    expect((await phone.look(who.secret)).body).toMatchObject({ will: "in_account", href });
    expect(await phone.press(who.secret)).toMatchObject({ status: 409, body: { error: "in_account", message: "This chat is in an account now. Sign in to open it.", href }, set: [] });
    expect(phone.session).toBeNull();
    expect(await live(who.secret)).toBe(true);
    expect(counted("way_back_opened")).toEqual([{ outcome: "in_account" }]);
  };

  it("signs nobody in when the visitor signed up some other way", async () => {
    const who = await withLink();
    await registerAccount(t.db, who.id, "signed_up", PASSWORD);
    await asksToSignIn(who);
    expect(await accountOf(who.id)).toMatchObject({ handle: "signed_up", email: null });
  });

  it("signs nobody in when they brought it into an account they had", async () => {
    const who = await withLink();
    const theirs = await member(t.db, "had_one");
    expect(await claimIdentity(t.db, who.id, theirs.id)).toMatchObject({ ok: true });
    await asksToSignIn(who);
    // In that account's own browser it opens.
    expect((await theirs.browser.press(who.secret)).body).toEqual({ outcome: "joined", href: `/companion/${who.thread}` });
  });
});

describe("a link that no longer works", () => {
  it("gets the same words whether it was used, ran out, was replaced or never was, looked at or pressed", async () => {
    const used = await withLink();
    await new Browser().press(used.secret);

    const replaced = await guestWithLink(t.db, mail, "replaced@example.com");
    const old = await guestWithLink(t.db, mail, "old@example.com");
    hoursOn(1.1);
    await replaced.browser.wayBack(replaced.thread, { again: true });
    hoursOn(72.1);

    for (const secret of [used.secret, replaced.secret, old.secret, "A".repeat(43), "", "not a link'; --"]) {
      for (const answer of [await new Browser().look(secret), await new Browser().press(secret)]) {
        expect(answer).toEqual({ status: 400, body: { ...DEAD, signed_in: false, again: null }, set: [] });
      }
    }

    // Counted for a chat's link (two each), never for a made-up one, which names no kind.
    expect(counted("way_back_opened").filter((e) => e.outcome === "dead")).toHaveLength(6);
  });

  it("offers to send another only to the browser that asked, by its own session and never by the link", async () => {
    const { browser, thread, secret } = await withLink();
    hoursOn(72.1);
    expect((await browser.look(secret)).body).toEqual({ ...DEAD, signed_in: false, again: { thread, sent_to: MASKED } });
    // The same for a link that was never theirs: nothing about the link is in that answer.
    expect((await browser.look("A".repeat(43))).body).toEqual({ ...DEAD, signed_in: false, again: { thread, sent_to: MASKED } });
    expect((await (await guest(t.db)).browser.look(secret)).body.again).toBeNull();
    expect((await (await member(t.db, "somebody")).browser.look(secret)).body).toEqual({ ...DEAD, signed_in: true, again: null });
    // And that works.
    expect((await browser.wayBack(thread, { again: true })).status).toBe(200);
    expect((await new Browser().press(secretIn(mail[1]))).body.outcome).toBe("account_made");
  });

  it("is dead for the second of two presses", async () => {
    const { id, secret } = await withLink();
    const [one, two] = [new Browser(), new Browser()];
    const answers = await Promise.all([one.press(secret), two.press(secret)]);
    expect(answers.map((a) => a.status).sort()).toEqual([200, 400]);
    expect([one, two].filter((b) => b.session?.uid === id)).toHaveLength(1);
  });
});

describe("when something goes wrong halfway", () => {
  /** Every write to this table fails until `mend` is called. */
  async function broken(table: string): Promise<() => Promise<void>> {
    await t.db.exec(`create or replace function test_breaks() returns trigger language plpgsql as $$ begin raise exception 'the disk is full' using errcode = 'disk_full'; end $$;
      create trigger test_breaks before insert or update on ${table} for each row execute function test_breaks()`);

    return () => t.db.exec(`drop trigger if exists test_breaks on ${table}`);
  }

  it("leaves the link working and no half of an account", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { id, browser, thread, secret } = await withLink();
    const mend = await broken("session_versions"); // the batch's last part
    const phone = new Browser();

    try {
      expect((await phone.press(secret)).status).toBe(500);
    } finally {
      await mend();
    }

    expect(phone.session).toBeNull();
    expect(await accountOf(id)).toBeNull();
    expect(await emailOf(id)).toBeNull();
    expect(await live(secret)).toBe(true);
    expect((await browser.chat(thread)).status).toBe(200);
    expect((await phone.press(secret)).body.outcome).toBe("account_made");
  });

  it("leaves it working when the chat couldn't be brought along either, and nobody is signed in", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await member(t.db, "dana_reads", ADDRESS);
    const { id, thread, secret } = await withLink();
    const mend = await broken("account_aliases");
    const phone = new Browser();

    try {
      expect(await phone.press(secret)).toMatchObject({ status: 409, body: { error: "not_now", message: "That didn't go through, and nothing changed. Press the button again in a moment." }, set: [] });
    } finally {
      await mend();
    }

    expect(await live(secret)).toBe(true);
    expect(await ownerOf(thread)).toBe(id);
    expect((await phone.press(secret)).body.outcome).toBe("signed_in");
  });
});

describe("somebody who said they're under 18", () => {
  it("opens nothing with a link sent before they said so, until it's cleared", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { id, secret } = await withLink();
    await closeForMinor(t.db, id, "companion");

    for (const answer of [await new Browser().look(secret), await new Browser().press(secret)]) {
      expect(answer).toMatchObject({ status: 403, body: { error: "adults_only", message: UNDER_18_MESSAGE } });
    }

    expect(await accountOf(id)).toBeNull();
    expect(await live(secret)).toBe(true);
    await clearMinorFlag(t.db, id);
    expect((await new Browser().press(secret)).body.outcome).toBe("account_made");
  });

  it("isn't signed in to their account by one, nor is a chat brought into it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const theirs = await member(t.db, "dana_reads", ADDRESS);
    const { id, thread, secret } = await withLink();
    await closeForMinor(t.db, theirs.id, "companion");
    expect((await new Browser().press(secret)).status).toBe(403);
    expect(await ownerOf(thread)).toBe(id);
  });
});

it("is never pressed by a program that says what it is, which may look", async () => {
  const { secret } = await withLink();
  const scanner = new Browser("192.0.2.4", "GPTBot/1.2 (+https://openai.com/gptbot)");
  expect((await scanner.look(secret)).status).toBe(200);
  expect(await scanner.press(secret)).toMatchObject({ status: 403, body: { error: "people_only" } });
  expect(await live(secret)).toBe(true);
});

it("still works with WAY_BACK=0: it was sent before", async () => {
  const { secret } = await withLink();
  vi.stubEnv("WAY_BACK", "0");
  expect((await new Browser().press(secret)).body.outcome).toBe("account_made");
});

describe("the browser the chat was left in", () => {
  const store = (browser: Browser) => ({ get: (name: string) => (browser.cookie(name) === null ? undefined : { value: browser.cookie(name)! }) });

  it("is known by its own ended session, for its page too", async () => {
    const { browser, thread, secret } = await withLink();
    expect(endedVisitorFromCookieStore(store(browser))).toBeNull();
    await new Browser().press(secret);
    expect(await openedElsewhere(t.db, endedVisitorFromCookieStore(store(browser)), thread)).toBe(true);
  });

  it("is the only one told: anybody else is told nothing about the chat", async () => {
    const { thread, secret } = await withLink();
    const stranger = await guest(t.db);
    await new Browser().press(secret);
    expect((await stranger.browser.chat(thread)).body.error).toBe("not_found");
    expect(await openedElsewhere(t.db, stranger.id, thread)).toBe(false);
    expect(await openedElsewhere(t.db, null, thread)).toBe(false);
    // Nor is a visitor told about a chat that was never theirs.
    const another = await guest(t.db);
    const mine = await guestWithLink(t.db, mail, "mine@example.com");
    await new Browser().press(mine.secret);
    expect((await mine.browser.chat(another.thread)).body.error).toBe("not_found");
  });
});

it("reads a sign-in link's address once more when it's pressed: off the account, it opens nothing", async () => {
  const theirs = await member(t.db, "dana_reads", ADDRESS);
  const made = (await makeLink(t.db, { kind: "sign_in", userId: theirs.id, email: ADDRESS }))!;
  await t.db.query(`update accounts set email = 'new@example.com' where user_id = $1`, [theirs.id]);
  expect(await new Browser().press(made.secret)).toMatchObject({ status: 400, body: DEAD });
  // It isn't a chat's link, so it isn't counted as one.
  expect(counted("way_back_opened")).toEqual([]);
});

it.each(["email", "google"])("counts an account made with %s on the next page it opens, once", (method) => {
  const jar = new Map([["bz_signup", method]]);
  const gtag = vi.fn();
  vi.stubGlobal("window", { gtag });
  vi.stubGlobal("location", { pathname: "/companion/1", search: "", href: `${SITE}/companion/1` });
  vi.stubGlobal("document", {
    get cookie() {
      return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
    },
    set cookie(line: string) {
      if (/max-age=0/i.test(line)) jar.delete(line.slice(0, line.indexOf("=")));
    },
    visibilityState: "hidden",
    addEventListener: () => {},
    removeEventListener: () => {},
  });

  for (let page = 0; page < 2; page++) inUse(createElement(FunnelBeacon, { production: false, consentDefault: false }));

  expect(gtag.mock.calls).toEqual([["event", "sign_up", { method }]]);
});

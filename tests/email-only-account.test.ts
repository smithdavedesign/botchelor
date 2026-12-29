// Accounts a link by email signs in to. "Email me a link" on the sign-in card (lib/link-sign-in.ts, POST
// /api/auth/email-link) answers everybody alike. For an account a chat's link made it's the only way in: it has an address
// and no handle, no password and no Google, so nothing may take that address off it before it has another, and whatever
// asks how an account signs in, what to call it or where to write to it has to be right for one of these.
import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import FirstPassword from "@/app/account/FirstPassword";
import { POST as emailLinkRoute } from "@/app/api/auth/email-link/route";
import { POST as forgotRoute } from "@/app/api/auth/forgot/route";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { POST as signOutRoute } from "@/app/api/auth/logout/route";
import { POST as changePasswordRoute, PUT as firstPasswordRoute } from "@/app/api/auth/password/route";
import { DELETE as takeAddressOffRoute, GET as recoveryRoute, POST as changeAddressRoute } from "@/app/api/auth/recovery/route";
import { GET as dailyJob } from "@/app/api/jobs/daily/route";
import { DELETE as emailOffRoute, POST as emailOnRoute } from "@/app/api/me/email/route";
import { DELETE as deleteRoute, GET as meRoute } from "@/app/api/me/route";
import I18nProvider from "@/app/I18nProvider";
import { exportAccount } from "@/lib/account";
import { FORGOT_ANSWER, LINK_PROOF_MINUTES } from "@/lib/account-recovery";
import { accountEmail } from "@/lib/adult/billing";
import { googleAccountExists, loginWithGoogle, signLinkProof } from "@/lib/auth";
import { setEmailSenderForTests, type EmailMessage } from "@/lib/email";
import { LINK_CONNECTION_LIMITS, LINK_ROWS_KEPT_DAYS, makeLink, readLink } from "@/lib/email-links";
import { MCP_CALL_PATH } from "@/lib/http";
import { closeForMinor } from "@/lib/minor-flags";
import { BASE_URL, startTestDb } from "./helpers";
import { Browser, CAST_NAME, chatWith, closeSite, DAY, guestWithLink, HOUR, hoursOn, member, MINUTE, noAccounts, openSite, PASSWORD, secretIn, type Answer } from "./email-link-kit";
import { aBrowser, inUse } from "./in-use";

let t: Awaited<ReturnType<typeof startTestDb>>;
let mail: EmailMessage[];

beforeAll(async () => {
  t = await startTestDb();
});

afterAll(async () => {
  await t.close();
});

beforeEach(async () => {
  await t.reset();
  await noAccounts(t.db);
  ({ mail } = openSite());
});

afterEach(() => {
  closeSite();
  vi.unstubAllGlobals();
});

const at = (name: string) => [name, "example.com"].join("@");
const ADDRESS = at("dana");
const MASKED = "d•••@example.com";
const HANDLE = "dana_reads";
const ON_ITS_WAY = { ok: true, message: "If an account has that address, a link to sign in is on its way. It works once, for an hour." };

/** Past the minute there has to be between two links to one account. */
const MINUTES = (n: number) => (n * MINUTE) / HOUR;

const accountOf = async (id: string) => (await t.db.query(`select handle, email, google_sub, password_hash is not null as password from accounts where user_id = $1`, [id])).rows[0] ?? null;
const sends = async () => (await t.db.query<{ user_id: string; kind: string }>(`select user_id, kind from email_sends order by created_at`)).rows;

/** An account a chat's link made just now, signed in where its link was opened, with the chat. */
async function linkOnly(email = ADDRESS): Promise<{ id: string; browser: Browser; thread: string }> {
  const { id, thread, secret } = await guestWithLink(t.db, mail, email);
  const browser = new Browser();
  await browser.press(secret);
  mail.length = 0;

  return { id, browser, thread };
}

const me = async (browser: Browser) => (await meRoute(browser.request("/api/me"))).json();
const howItSignsIn = async (browser: Browser) => (await recoveryRoute(browser.request("/api/auth/recovery"))).json();

const choose = (browser: Browser, handle = HANDLE, password = PASSWORD): Promise<Answer> =>
  browser.read(firstPasswordRoute(browser.request("/api/auth/password", { handle, password }, "PUT")));

const forgot = (who: string) => new Browser().read(forgotRoute(new Browser().request("/api/auth/forgot", { who })));

describe("Email me a link", () => {
  it("sends another link to the chat when no account has the address yet: somebody who gave it and never pressed", async () => {
    // They found the email after its three days, on their phone. The page of a dead link sends them to the sign-in card.
    const who = await guestWithLink(t.db, mail, ADDRESS);
    vi.useFakeTimers({ now: Date.now() + 4 * DAY, toFake: ["Date"] });
    const phone = new Browser();
    expect((await phone.look(who.secret)).body.error).toBe("invalid_link");
    mail.length = 0;
    expect(await phone.emailMeALink(ADDRESS)).toEqual({ status: 200, body: ON_ITS_WAY, set: [] });
    expect(mail.map((m) => [m.to, m.subject])).toEqual([[ADDRESS, `Your chat with ${CAST_NAME}`]]);
    expect(mail[0].text).toContain(`Somebody, we hope you, asked for this on Botchelor: a link back to the chat with ${CAST_NAME}.`);
    expect(mail[0].text).toContain("If you didn't ask for this, ignore it: nothing more is sent.");
    // Pressing it is what makes the account, as the first would have.
    expect((await phone.press(secretIn(mail[0]))).body).toMatchObject({ outcome: "account_made", href: `/companion/${who.thread}` });
    expect(phone.session).toMatchObject({ uid: who.id, authenticated: true });

    // From then on the address is an account's, and the card sends it a link to sign in.
    mail.length = 0;
    vi.useFakeTimers({ now: Date.now() + 2 * MINUTE, toFake: ["Date"] });
    await new Browser().emailMeALink(ADDRESS);
    expect(mail.map((m) => m.subject)).toEqual(["Sign in to Botchelor"]);
  });

  it("holds that to the address's limits, and sends nothing for an address nobody gave", async () => {
    await guestWithLink(t.db, mail, ADDRESS);
    mail.length = 0;
    // Within the hour of the chat's own email: one address, one link an hour, whoever asks and wherever.
    expect(await new Browser().emailMeALink(ADDRESS)).toEqual({ status: 200, body: ON_ITS_WAY, set: [] });
    expect(await new Browser().emailMeALink(at("nobody"))).toEqual({ status: 200, body: ON_ITS_WAY, set: [] });
    expect(mail).toEqual([]);
  });

  it("answers alike for an address on an account, on none, and on one that's closed, and writes to the first alone", async () => {
    const { id } = await member(t.db, "reads_maps", ADDRESS);
    const young = await member(t.db, "said_seventeen", at("sam"));
    await closeForMinor(t.db, young.id, "companion");

    for (const email of [ADDRESS, at("nobody"), at("sam"), ` ${ADDRESS.toUpperCase()} `]) {
      expect(await new Browser().emailMeALink(email), email).toEqual({ status: 200, body: ON_ITS_WAY, set: [] });
    }

    // One email: the second ask for the first account came within the minute.
    expect(mail.map((m) => [m.to, m.subject])).toEqual([[ADDRESS, "Sign in to Botchelor"]]);
    expect(await sends()).toEqual([{ user_id: id, kind: "sign_in_link" }]);
    expect(mail[0].text).toMatch(/^Somebody, we hope you, asked for a link to sign in to Botchelor with this address\.\n\nSign in with the button\. It works once, for an hour, on any device\./);
    expect(mail[0].text).toContain("If you didn't ask for this, ignore it: nobody is signed in unless the button is pressed.");
    expect(mail[0].text + mail[0].html).not.toMatch(/reads_maps/i);
  });

  it("answers before it has looked: an email that can't be sent changes nothing in what's said, and can be asked for again", async () => {
    await member(t.db, "reads_maps", ADDRESS);
    setEmailSenderForTests(async () => {
      throw new Error("the mail server is away");
    });
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await new Browser().emailMeALink(ADDRESS)).toEqual({ status: 200, body: ON_ITS_WAY, set: [] });
    expect(errors).toHaveBeenCalled();

    setEmailSenderForTests(async (message) => void mail.push(message));
    await new Browser().emailMeALink(ADDRESS);
    expect(mail).toHaveLength(1);
  });

  it("signs in to that account wherever it's opened, once, and makes nobody new", async () => {
    const { id } = await member(t.db, "reads_maps", ADDRESS);
    await new Browser().emailMeALink(ADDRESS);
    const secret = secretIn(mail[0]);
    const phone = new Browser();
    expect((await phone.look(secret)).body).toEqual({ kind: "sign_in", email: MASKED, signed_in: false, signed_in_as: null, switches: false, into: "reads_maps" });

    const done = await phone.press(secret);
    expect(done).toMatchObject({ status: 200, body: { outcome: "signed_in", href: "/account?signed_in=1" } });
    expect(phone.session).toEqual({ uid: id, authenticated: true });
    // Its page says nothing of anybody's age, and nobody signed up.
    expect([phone.cookie("bz_adult"), phone.cookie("bz_signup")]).toEqual([null, null]);
    expect((await me(phone)).account).toMatchObject({ handle: "reads_maps" });
    expect((await new Browser().press(secret)).body.error).toBe("invalid_link");
  });

  it("opens the chat they were on the way to, when it's that account's own", async () => {
    const who = await member(t.db, "reads_maps", ADDRESS);
    const other = await member(t.db, "somebody_else", at("eli"));
    const own = await chatWith(t.db, who.id);
    const theirs = await chatWith(t.db, other.id);

    await new Browser().emailMeALink(ADDRESS, `/companion/${own}`);
    hoursOn(MINUTES(2));
    await new Browser().emailMeALink(at("eli"), `/companion/${own}`);
    expect((await new Browser().press(secretIn(mail[0]))).body.href).toBe(`/companion/${own}`);
    expect((await new Browser().press(secretIn(mail[1]))).body.href).toBe("/account?signed_in=1");
    expect(theirs).not.toBe(own);

    // Anywhere else on the site, or off it, isn't somewhere a link in an email takes anybody.
    for (const [i, next] of ["/admin", "https://example.com/companion/x", `//example.com/companion/${own}`].entries()) {
      hoursOn(MINUTES(4 + 2 * i));
      await new Browser().emailMeALink(ADDRESS, next);
      expect((await new Browser().press(secretIn(mail[mail.length - 1]))).body.href, next).toBe("/account?signed_in=1");
    }
  });

  it("needs an address, isn't for programs, and is a few an hour from one connection", async () => {
    const from = "203.0.113.70";
    const one = new Browser(from);
    expect(await one.emailMeALink("dana at example")).toMatchObject({ status: 422, body: { error: "invalid_email", message: "That doesn't look like an email address." } });

    const mcp = new Request(BASE_URL + MCP_CALL_PATH, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: ADDRESS }) });

    for (const ask of [mcp, new Browser(from, "GPTBot/1.2").request("/api/auth/email-link", { email: ADDRESS })]) {
      expect((await emailLinkRoute(ask)).status).toBe(403);
    }

    for (let i = 0; i < LINK_CONNECTION_LIMITS.perHour; i++) expect((await one.emailMeALink(at(`ask${i}`))).status).toBe(200);

    expect(await one.emailMeALink(ADDRESS)).toMatchObject({ status: 429, body: { error: "too_many_emails", message: "That's enough emails for now. Try again later." } });
    expect((await new Browser().emailMeALink(ADDRESS)).status).toBe(200);
  });

  it("still goes on a day whose everyday email is used up: it may be somebody's only way in", async () => {
    await member(t.db, "reads_maps", ADDRESS);
    vi.stubEnv("EMAIL_DAILY_CAP", "0");
    await new Browser().emailMeALink(ADDRESS);
    expect(mail.map((m) => m.subject)).toEqual(["Sign in to Botchelor"]);
  });

  it("doesn't outlive \"Sign out everywhere\" or a new password: an unopened link ends with the sessions", async () => {
    const { browser } = await member(t.db, "reads_maps", ADDRESS);
    await new Browser().emailMeALink(ADDRESS);
    const secret = secretIn(mail[0]);
    expect((await new Browser().look(secret)).body.kind).toBe("sign_in");
    // Signing out of this one browser ends no link: only "everywhere" shuts the account's doors.
    const another = new Browser().as(browser.session!);
    expect((await another.read(signOutRoute(another.request("/api/auth/logout", {})))).status).toBe(200);
    expect((await new Browser().look(secret)).body.kind).toBe("sign_in");
    expect((await browser.read(signOutRoute(browser.request("/api/auth/logout", { everywhere: true })))).body).toMatchObject({ everywhere: true });
    expect((await new Browser().look(secret)).body.error).toBe("invalid_link");
    expect((await new Browser().press(secret)).body.error).toBe("invalid_link");

    // A chat's link that was sent to the account's address ends with a new password, as its own would.
    const theirs = await member(t.db, "new_password", at("changes"));
    const visitor = await guestWithLink(t.db, mail, at("changes"));
    expect((await new Browser().look(visitor.secret)).body.will).toBe("signed_in");
    const changed = await theirs.browser.read(changePasswordRoute(theirs.browser.request("/api/auth/password", { current: PASSWORD, password: `${PASSWORD}-2` })));
    expect(changed.status).toBe(200);
    expect((await new Browser().press(visitor.secret)).body.error).toBe("invalid_link");
  });

  it("is an admin's way in too when its account has no other: only an address", async () => {
    // Shut out of links, an account with nothing but an address could never be signed in to again.
    const { id } = await linkOnly();
    await t.db.query(`insert into admins (user_id) values ($1)`, [id]);
    await new Browser().emailMeALink(ADDRESS);
    expect(mail.map((m) => m.subject)).toEqual(["Sign in to Botchelor"]);
    const phone = new Browser();
    expect((await phone.press(secretIn(mail[0]))).body.outcome).toBe("signed_in");
    expect(phone.session).toMatchObject({ uid: id, authenticated: true });
    // With a password, it signs in with that, and its mailbox opens it no more.
    await t.db.query(`update accounts set handle = 'runs_it', handle_display = 'runs_it', password_hash = 'x' where user_id = $1`, [id]);
    mail.length = 0;
    vi.useFakeTimers({ now: Date.now() + 2 * MINUTE, toFake: ["Date"] });
    await new Browser().emailMeALink(ADDRESS);
    expect(mail).toEqual([]);
  });

  it("goes to an address whose owner turned our emails off, because they asked", async () => {
    const { id } = await member(t.db, "reads_maps", ADDRESS);
    await t.db.query(`insert into email_prefs (user_id, email, status) values ($1, $2, 'off')`, [id, ADDRESS]);
    await new Browser().emailMeALink(ADDRESS);
    await new Browser().press(secretIn(mail[0]));
    // Signing in with it turns nothing on.
    expect((await t.db.query(`select status from email_prefs where user_id = $1`, [id])).rows).toEqual([{ status: "off" }]);
  });

  it("isn't there where sessions or email aren't set up", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    expect((await new Browser().emailMeALink(ADDRESS)).body.error).toBe("email_unavailable");
    vi.stubEnv("SESSION_SECRET", "");
    expect((await new Browser().emailMeALink(ADDRESS)).body.error).toBe("accounts_unavailable");
  });
});

it("sends a link to sign in for a forgotten password there never was, a reset for one there is, and says the same to all", async () => {
  await linkOnly();
  await member(t.db, "reads_maps", at("ann"));
  const google = randomUUID();
  await t.db.query(`insert into accounts (user_id, google_sub, email) values ($1, 'sub-9', $2)`, [google, at("gil")]);

  for (const who of [ADDRESS, "reads_maps", at("gil"), at("nobody"), "no_such_handle"]) {
    expect(await forgot(who), who).toEqual({ status: 200, body: { ok: true, message: FORGOT_ANSWER }, set: [] });
  }

  expect(mail.map((m) => [m.to, m.subject])).toEqual([
    [ADDRESS, "Sign in to Botchelor"],
    [at("ann"), "Reset your Botchelor password"],
  ]);
});

it("gives a Google sign-in an account of its own when its id became somebody's while it ran", async () => {
  // The first browser signs in with Google in the same moment the link is pressed elsewhere and makes an account of the
  // id both hold. Played here by a database that makes that account just before the sign-in writes its own row.
  const id = randomUUID();
  let pressed = false;

  // SAFETY: the test database's own query, with one statement slipped in before another; every call goes on to it.
  const racing: typeof t.db = {
    ...t.db,
    query: (async (sql: string, params?: unknown[]) => {
      if (!pressed && /insert into accounts \(user_id, google_sub, email\)/.test(sql)) {
        pressed = true;
        await t.db.query(`insert into accounts (user_id, email) values ($1, $2)`, [id, ADDRESS]);
      }

      return t.db.query(sql, params);
    }) as typeof t.db.query,
  };

  const signedInAs = await loginWithGoogle(racing, id, { sub: "sub-racing", email: at("other"), hosted: false });
  expect(pressed).toBe(true);
  expect(signedInAs).not.toBe(id);
  // The link's account is untouched: no Google sign-in was attached to it.
  expect(await accountOf(id)).toEqual({ handle: null, email: ADDRESS, google_sub: null, password: false });
  expect(await accountOf(signedInAs)).toMatchObject({ google_sub: "sub-racing" });
});

it("joins the account that appeared when it's the same person's: the same address, where Google runs the mailbox", async () => {
  // They pressed their link on the phone while Google finished on the laptop. One person, one account.
  const id = randomUUID();
  let pressed = false;

  // SAFETY: the test database's own query, with one statement slipped in before another; every call goes on to it.
  const racing: typeof t.db = {
    ...t.db,
    query: (async (sql: string, params?: unknown[]) => {
      if (!pressed && /insert into accounts \(user_id, google_sub, email\)/.test(sql)) {
        pressed = true;
        await t.db.query(`insert into accounts (user_id, email) values ($1, $2)`, [id, ADDRESS]);
      }

      return t.db.query(sql, params);
    }) as typeof t.db.query,
  };

  // Before the press there was no account with this address, so the sign-in set out to make one of the id.
  expect(await loginWithGoogle(racing, id, { sub: "sub-same", email: ADDRESS, hosted: true })).toBe(id);
  expect(pressed).toBe(true);
  expect(await accountOf(id)).toEqual({ handle: null, email: ADDRESS, google_sub: "sub-same", password: false });
  expect((await t.db.query(`select count(*)::int as n from accounts`)).rows).toEqual([{ n: 1 }]);
});

describe("an account with only an address", () => {
  it("is called by it, masked, and says it signs in with a link", async () => {
    const { browser } = await linkOnly();
    expect(await me(browser)).toMatchObject({ authenticated: true, account: { handle: null, name: MASKED, has_password: false, has_google: false } });
    // Its owner, on its own page, sees where the link goes.
    expect(await howItSignsIn(browser)).toEqual({ available: true, has_password: false, email: ADDRESS, first_password: "now" });
    hoursOn(MINUTES(LINK_PROOF_MINUTES + 1));
    expect((await howItSignsIn(browser)).first_password).toBe("link_first");
  });

  it("can't have its address changed or taken off while that's its one way in", async () => {
    const { id, browser } = await linkOnly();
    const words = { error: "no_password", message: "This account has no password yet. Choose a handle and a password on your account page first." };

    for (const route of [
      () => changeAddressRoute(browser.request("/api/auth/recovery", { email: at("new"), password: PASSWORD })),
      () => takeAddressOffRoute(browser.request("/api/auth/recovery", { password: PASSWORD }, "DELETE")),
    ]) {
      expect(await browser.read(route())).toMatchObject({ status: 409, body: words });
    }

    expect(await accountOf(id)).toMatchObject({ email: ADDRESS });
    expect(mail).toEqual([]);
  });

  it("takes a handle and a password after a link opened just now: then the address is a second way in, which can come off", async () => {
    const { id, browser } = await linkOnly();
    const elsewhere = new Browser().as({ uid: id, authenticated: true });
    expect(await choose(browser, "Dana_Reads")).toMatchObject({ status: 200, body: { ok: true, handle: "Dana_Reads" } });
    expect(await accountOf(id)).toEqual({ handle: HANDLE, email: ADDRESS, google_sub: null, password: true });
    expect((await me(browser)).account).toMatchObject({ handle: "Dana_Reads", name: "Dana_Reads", has_password: true });

    // As with any new password: every other session ends, this one stays, and the address hears of it.
    expect([elsewhere.session, browser.session]).toEqual([null, { uid: id, authenticated: true }]);
    expect(mail.map((m) => [m.to, m.subject])).toEqual([[ADDRESS, "Your Botchelor account has a password now"]]);
    expect(mail[0].text).toContain("@Dana_Reads");

    const signIn = await new Browser().read(loginRoute(new Browser().request("/api/auth/login", { handle: HANDLE, password: PASSWORD })));
    expect(signIn.status).toBe(200);
    await new Browser().emailMeALink(ADDRESS);
    expect((await new Browser().press(secretIn(mail[1]))).body.outcome).toBe("signed_in");

    expect((await browser.read(takeAddressOffRoute(browser.request("/api/auth/recovery", { password: PASSWORD }, "DELETE")))).status).toBe(200);
    expect(await accountOf(id)).toMatchObject({ email: null, password: true });
  });

  it("asks for a link first once that was a while ago, and only the browser that opens it may choose", async () => {
    const { id, browser } = await linkOnly();
    hoursOn(MINUTES(LINK_PROOF_MINUTES + 1));
    expect(await choose(browser)).toMatchObject({ status: 403, body: { error: "open_link_first" } });
    expect(await accountOf(id)).toMatchObject({ handle: null, password: false });

    await browser.emailMeALink(ADDRESS);
    // Sent isn't opened: a browser left signed in can ask for a link, and that proves nothing.
    expect((await choose(browser)).body.error).toBe("open_link_first");
    // Opened somewhere else isn't opened here either: a browser left signed in mustn't ride on its owner's own sign-in
    // (2026-12-29 review: it could then set a password, take the address off and keep the account).
    const owners = new Browser();
    await owners.press(secretIn(mail[0]));
    expect((await choose(browser)).body.error).toBe("open_link_first");
    expect((await howItSignsIn(browser)).first_password).toBe("link_first");
    expect(await accountOf(id)).toMatchObject({ handle: null, password: false });
    // The one that pressed it may, once: the proof goes with the choice.
    expect((await howItSignsIn(owners)).first_password).toBe("now");
    const chosen = await choose(owners);
    expect(chosen.status).toBe(200);
    expect(chosen.set.some((c) => c.startsWith("bz_link_proof=;"))).toBe(true);
  });

  it("takes no proof made for another account, another address or an earlier day", async () => {
    const { id, browser } = await linkOnly();
    const forged = (token: string | null) => new Browser().as({ uid: id, authenticated: true }).withCookie("bz_link_proof", token ?? "");
    const other = randomUUID();
    expect((await choose(forged(signLinkProof({ account: other, email: ADDRESS })))).body.error).toBe("open_link_first");
    expect((await choose(forged(signLinkProof({ account: id, email: at("somebody.else") })))).body.error).toBe("open_link_first");
    expect((await choose(forged(signLinkProof({ account: id, email: ADDRESS }, process.env, Date.now() - MINUTES(LINK_PROOF_MINUTES + 1) * 3_600_000)))).body.error).toBe("open_link_first");
    // Nor one that ran out and had its end moved later: the signature is over it.
    const [word, version, ends, signature] = signLinkProof({ account: id, email: ADDRESS }, process.env, Date.now() - 3_600_000)!.split(".");
    expect((await choose(forged([word, version, Number(ends) + 7200, signature].join(".")))).body.error).toBe("open_link_first");
    // A session, signed with the same secret, is no proof.
    expect((await choose(forged(browser.cookie("bz_sess")))).body.error).toBe("open_link_first");
    expect(await accountOf(id)).toMatchObject({ handle: null, password: false });
    expect((await choose(forged(signLinkProof({ account: id, email: ADDRESS.toUpperCase() })))).status).toBe(200);
  });

  it("is left as it was when what it chose can't be had", async () => {
    await member(t.db, "reads_maps");
    const { id, browser } = await linkOnly();
    const elsewhere = new Browser().as({ uid: id, authenticated: true });
    expect(await choose(browser, "Reads_Maps")).toMatchObject({ status: 409, body: { error: "handle_taken", message: "That handle is taken." } });
    expect((await choose(browser, "no spaces here")).status).toBe(422);
    expect((await choose(browser, HANDLE, "short")).status).toBe(422);
    expect(await accountOf(id)).toEqual({ handle: null, email: ADDRESS, google_sub: null, password: false });
    expect(elsewhere.session).toEqual({ uid: id, authenticated: true });
    expect(mail).toEqual([]);
  });

  it("chooses them once, and an account with another way in never does it here", async () => {
    const { id, browser } = await linkOnly();
    await choose(browser);
    expect(await choose(browser, "second_try")).toMatchObject({ status: 409, body: { error: "has_sign_in" } });
    expect(await accountOf(id)).toMatchObject({ handle: HANDLE });

    const google = randomUUID();
    await t.db.query(`insert into accounts (user_id, google_sub, email) values ($1, 'sub-9', $2)`, [google, at("gil")]);
    expect((await choose(new Browser().as({ uid: google, authenticated: true }), "gil_reads")).body.error).toBe("has_sign_in");
    expect((await choose(new Browser().as({ uid: randomUUID(), authenticated: false }), "a_guest")).status).toBe(401);
  });

  it("is what Google signs in to when Google hands out the address itself, and not when it only once checked it", async () => {
    const { id } = await linkOnly();
    const visitor = randomUUID();
    const checkedOnce = { sub: "sub-1", email: ADDRESS, hosted: false };
    expect(await googleAccountExists(t.db, checkedOnce)).toBe(false);
    expect(await loginWithGoogle(t.db, visitor, checkedOnce)).toBe(visitor);
    // That one is an account of its own, and the address stays where it was.
    expect(await accountOf(visitor)).toMatchObject({ google_sub: "sub-1", email: null });
    expect(await accountOf(id)).toMatchObject({ google_sub: null, email: ADDRESS });

    const theirs = { sub: "sub-2", email: ADDRESS.toUpperCase(), hosted: true };
    expect(await googleAccountExists(t.db, theirs)).toBe(true);
    expect(await loginWithGoogle(t.db, randomUUID(), theirs)).toBe(id);
    expect(await accountOf(id)).toEqual({ handle: null, email: ADDRESS, google_sub: "sub-2", password: false });
    // Its own from now on, whatever the address does.
    expect(await loginWithGoogle(t.db, randomUUID(), { sub: "sub-2", email: null, hosted: false })).toBe(id);
  });

  it("isn't what Google signs in to once it has a password: then the owner's word is asked for", async () => {
    const { id, browser } = await linkOnly();
    await choose(browser);
    const visitor = randomUUID();
    expect(await loginWithGoogle(t.db, visitor, { sub: "sub-3", email: ADDRESS, hosted: true })).toBe(visitor);
    expect(await accountOf(id)).toMatchObject({ google_sub: null });
  });

  it("has its email on without confirming an address it's proved already", async () => {
    const { browser } = await linkOnly();
    await browser.read(emailOffRoute(browser.request("/api/me/email", {}, "DELETE")));
    const on = await browser.read(emailOnRoute(browser.request("/api/me/email", {})));
    expect(on).toMatchObject({ status: 200, body: { status: "on", email: ADDRESS } });
    expect(mail).toEqual([]);
  });

  it("is written to at its own address about a subscription; a password account's recovery email is kept to what it was given for", async () => {
    const { id, browser } = await linkOnly();
    await t.db.query(`delete from email_prefs`);
    expect(await accountEmail(t.db, id)).toBe(ADDRESS);
    await choose(browser);
    expect(await accountEmail(t.db, id)).toBeNull();
  });

  it("finds the address and the links in its export, without their secrets, and takes all of it along when it's deleted", async () => {
    const { id, browser, thread } = await linkOnly();
    await browser.emailMeALink(ADDRESS);
    const secret = secretIn(mail[0]);
    const copy = await exportAccount(t.db, id);
    expect(copy.account).toMatchObject({ handle: null, email: ADDRESS, signs_in_with: ["email_link"] });
    expect(copy.email_links).toMatchObject([
      { kind: "way_back", email: ADDRESS, thread_id: thread, used_at: expect.anything() },
      { kind: "sign_in", email: ADDRESS, thread_id: null, used_at: null },
    ]);
    const { rows } = await t.db.query<{ token_hash: string }>(`select token_hash from email_links`);
    expect(JSON.stringify(copy)).not.toMatch(new RegExp([secret, ...rows.map((r) => r.token_hash)].join("|")));

    expect((await browser.read(deleteRoute(browser.request("/api/me", { confirm: true }, "DELETE")))).status).toBe(200);

    for (const table of ["accounts", "email_links", "email_prefs", "email_sends"]) expect((await t.db.query(`select 1 from ${table} where user_id = $1`, [id])).rows, table).toEqual([]);

    // A link still in their inbox opens nothing any more.
    expect((await new Browser().press(secret)).body.error).toBe("invalid_link");
  });
});

describe("the card that offers it a handle and a password", () => {
  /** The card as somebody uses it, against the routes themselves. */
  function card(browser: Browser, onChosen = async () => {}) {
    aBrowser();

    const routes = new Map([
      ["GET /api/auth/recovery", recoveryRoute],
      ["PUT /api/auth/password", firstPasswordRoute],
      ["POST /api/auth/email-link", emailLinkRoute],
    ]);

    vi.stubGlobal("fetch", (url: string, init: RequestInit = {}) => {
      const method = init.method ?? "GET";

      return browser.keep(routes.get(`${method} ${url}`)!(browser.request(url, init.body ? JSON.parse(String(init.body)) : null, method)));
    });

    const page = inUse(createElement(I18nProvider, { locale: "en", words: null, children: createElement(FirstPassword, { onChosen }) }));

    return {
      ...page,
      save(handle: string, password: string) {
        page.named("handle").value = handle;
        page.named("password").value = password;
        page.fire(page.find((el) => el.tag === "form")!, "onSubmit");
      },
      sendLink: () => page.fire(page.find((el) => el.tag === "button")!, "onClick"),
    };
  }

  it("takes them right after a link, and says it in place when it can't", async () => {
    await member(t.db, "reads_maps");
    const { browser } = await linkOnly();
    const chosen = vi.fn(async () => {});
    const page = card(browser, chosen);
    await page.until(() => expect(page.text()).toContain(`You sign in with a link we email to ${ADDRESS}.`));
    page.save("reads_maps", PASSWORD);
    await page.until(() => expect(page.text()).toContain("That handle is taken."));
    expect(chosen).not.toHaveBeenCalled();
    page.save(HANDLE, PASSWORD);
    await page.until(() => expect(chosen).toHaveBeenCalledTimes(1));
  });

  it("sends a link first when the last one was a while ago, and goes back to that when the time runs out on it", async () => {
    const { browser } = await linkOnly();
    const open = card(browser);
    await open.until(() => expect(open.named("handle")).toBeTruthy());
    hoursOn(MINUTES(LINK_PROOF_MINUTES + 1));
    open.save(HANDLE, PASSWORD);
    await open.until(() => expect(open.text()).toContain("Open a link from your email first, so we know it's you."));
    expect(open.named("handle")).toBeNull();

    open.sendLink();
    await open.until(() => expect(open.text()).toContain("A link is on its way."));
    await browser.press(secretIn(mail[0]));
    const back = card(browser);
    await back.until(() => expect(back.named("handle")).toBeTruthy());
  });

  it("is nothing for an account that signs in another way", async () => {
    const { browser } = await member(t.db, "reads_maps", ADDRESS);
    const page = card(browser);
    await page.until(() => expect(page.text()).toBe(""));
    expect((await howItSignsIn(browser)).first_password).toBeUndefined();
  });
});

it("forgets a link and its address 30 days after it was asked for or opened, with the daily job", async () => {
  const cron = ["cron", "test", "secret", "0123456789"].join("-");
  vi.stubEnv("CRON_SECRET", cron);
  const ago = (days: number) => new Date(Date.now() - days * DAY);
  const old = (await makeLink(t.db, { kind: "way_back", userId: randomUUID(), email: ADDRESS }, ago(LINK_ROWS_KEPT_DAYS + 1)))!;
  const recent = (await makeLink(t.db, { kind: "way_back", userId: randomUUID(), email: at("eli") }, ago(LINK_ROWS_KEPT_DAYS - 1)))!;
  const job = await dailyJob(new Request(`${BASE_URL}/api/jobs/daily?backfill=0&part=upkeep`, { headers: { authorization: `Bearer ${cron}` } }));
  // The answer opens at once and ends with the work (lib/http.ts jsonWhenDone).
  expect(await job.json()).toMatchObject({ ok: true });
  expect(await readLink(t.db, old.secret)).toBeNull();
  expect(await readLink(t.db, recent.secret)).not.toBeNull();
});

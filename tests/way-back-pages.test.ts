// What a person sees of the way back, as they use it, against the routes themselves: the line under a chat
// (app/companion/[id]/TextMe.tsx), the guest's wall (GuestWall.tsx), the page an email's link opens (app/email/open) and
// "Email me a link" on the sign-in card (app/account/EmailLink.tsx). How they look is the browser suite's.
import { createElement, Fragment, useState } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import EmailLink from "@/app/account/EmailLink";
import { POST as emailLinkRoute } from "@/app/api/auth/email-link/route";
import { POST as linkRoute } from "@/app/api/auth/link/route";
import { POST as wayBackRoute } from "@/app/api/companion/[id]/way-back/route";
import GuestWall from "@/app/companion/[id]/GuestWall";
import TextMe, { type SendWayBack } from "@/app/companion/[id]/TextMe";
import OpenLink from "@/app/email/open/OpenLink";
import I18nProvider from "@/app/I18nProvider";
import type { CompanionAllowance } from "@/lib/companion-plan";
import { COMPANION_GUEST_REPLIES, COMPANION_WAY_BACK_REPLIES, mayResend, textMeShown, WAY_BACK_AGAIN_AFTER_MS, type CompanionThreadView, type TypedAddress } from "@/lib/companion-shared";
import { Browser, CAST_NAME, closeSite, guest, guestWithLink, member, noAccounts, openSite, secretIn, type Guest, type Site } from "./email-link-kit";
import { startTestDb } from "./helpers";
import { aBrowser, inUse, type El } from "./in-use";

let t: Awaited<ReturnType<typeof startTestDb>>;
let mail: Site["mail"];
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
  await t.db.query(`delete from companion_prefs`);
  ({ mail, counted } = openSite());
});

afterEach(closeSite);

const ADDRESS = ["dana", "example.com"].join("@");
const MASKED = "d•••@example.com";
const repliesUsed = (user: string, n: number) => t.db.query(`update companion_usage set replies = $2 where user_id = $1`, [user, n]);
const words = (children: React.ReactNode) => createElement(I18nProvider, { locale: "en", words: null, children });

/** What a page under test can be asked to do, beside what tests/in-use.ts gives it. */
function hands<P extends ReturnType<typeof inUse>>(page: P) {
  const button = (label: string): El | null => page.find((el) => (el.tag === "button" || el.tag === "a") && el.text === label);

  return {
    ...page,
    button,
    press(label: string) {
      const found = button(label);

      if (!found) throw new Error(`no "${label}" in: ${page.text()}`);
      page.fire(found, "onClick");
    },
    /** Types an address into the one box and sends its form. */
    give(email: string) {
      page.named("email").value = email;
      page.fire(page.find((el) => el.tag === "form")!, "onSubmit");
    },
  };
}

/**
 * A chat's two pieces wired as app/companion/[id]/CompanionChat.tsx wires them: what an answer brings back settles the
 * line and the count, and the address typed is kept whole in this tab only.
 */
function Pieces({ who, first }: { who: Guest; first: { view: CompanionThreadView; allowance: CompanionAllowance } }) {
  const [view, setView] = useState(first.view);
  const [allowance, setAllowance] = useState(first.allowance);
  const [typed, setTyped] = useState<TypedAddress | null>(null);

  const settle = (body: { view?: CompanionThreadView; allowance?: CompanionAllowance }) => {
    if (body.view) setView(body.view);

    if (body.allowance) setAllowance(body.allowance);
  };

  const onSend: SendWayBack = async (ask) => {
    const answer = await who.browser.wayBack(who.thread, "email" in ask ? { email: ask.email } : "again" in ask ? { again: true } : {});

    if (answer.status !== 200) return answer.body.message ?? "refused";
    settle(answer.body);

    if ("email" in ask) setTyped({ email: ask.email, at: Date.now() });

    return null;
  };

  const line = textMeShown(view.text_me, allowance);
  const account = `/account?next=${encodeURIComponent(`/companion/${who.thread}`)}`;

  return createElement(
    Fragment,
    null,
    line &&
      createElement(TextMe, {
        line,
        threadId: who.thread,
        name: CAST_NAME,
        guest: allowance.guest === true,
        busy: false,
        typed,
        google: null,
        pushKey: null,
        onAnswer: (answer) => void who.browser.move(who.thread, { action: "text_me", answer, time_zone: "UTC" }).then((r) => settle(r.body)),
        onSend,
      }),
    allowance.left === 0 && allowance.guest === true && createElement(GuestWall, { allowance, name: CAST_NAME, account, google: null, typed, busy: false, onSend }),
  );
}

/** Their chat's page as it loads now: a reload is another call. */
async function chatPage(who: Guest) {
  aBrowser();
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  const { body } = await who.browser.chat(who.thread);

  if (!body.view || !body.allowance) throw new Error(`no chat: ${JSON.stringify(body)}`);

  return hands(inUse(words(createElement(Pieces, { who, first: { view: body.view, allowance: body.allowance } }))));
}

describe("the line under a chat, in use", () => {
  it("asks, takes a yes, then asks where: the address shows whole only in the tab that typed it", async () => {
    const who = await guest(t.db);
    const page = await chatPage(who);
    expect(page.text()).toBe(`Want ${CAST_NAME} to text you tomorrow evening?YesNot now`);
    // It never takes the keyboard by appearing.
    expect(page.focused()).toBeNull();

    page.press("Yes");
    await page.until(() => expect(page.text()).toContain(`${CAST_NAME} will text you tomorrow evening. It comes here, in this chat.`));
    expect(page.text()).toContain("Where else should it reach you?");
    // The buttons are gone: the keyboard is on the sentence that took their place, not in the box.
    expect(page.focused()?.props.role).toBe("status");
    expect(mail).toEqual([]);

    page.give(ADDRESS);
    await page.until(() => expect(page.text()).toContain(`Check ${ADDRESS}: the link opens this chat on any device, and that's where ${CAST_NAME} texts you.`));
    expect(mail.map((m) => m.to)).toEqual([ADDRESS]);
    expect(page.named("email")).toBeNull();
    // One more to the same address is refused for an hour, so the page that just sent it doesn't offer it.
    expect(page.button("Send it again")).toBeNull();
    expect(page.button("Change the address")).not.toBeNull();

    // An hour on, that tab may: by then one more to the same address goes out.
    expect(mayResend({ email: ADDRESS, at: Date.now() })).toBe(false);
    expect(mayResend({ email: ADDRESS, at: Date.now() - WAY_BACK_AGAIN_AFTER_MS })).toBe(true);

    // After a reload the page has it masked, and may ask for it again.
    const again = await chatPage(who);
    expect(again.text()).toContain(`Check ${MASKED}: the link opens this chat on any device`);
    expect(again.text()).not.toContain(ADDRESS);
    expect(again.button("Send it again")).not.toBeNull();
  });

  it("puts a mistyped address right at once, and says what's wrong under the box", async () => {
    const who = await guest(t.db);
    const page = await chatPage(who);
    page.press("Yes");
    await page.until(() => expect(page.named("email")).not.toBeNull());
    page.give("dana@example");
    await page.until(() => expect(page.text()).toContain("That doesn't look like an email address."));
    expect(page.find((el) => el.props.role === "alert")).not.toBeNull();
    expect(mail).toEqual([]);

    page.give("dnaa@example.com");
    await page.until(() => expect(page.text()).toContain("Check dnaa@example.com:"));
    page.press("Change the address");
    await page.until(() => expect(page.named("email")).not.toBeNull());
    page.give(ADDRESS);
    await page.until(() => expect(page.text()).toContain(`Check ${ADDRESS}:`));
    expect(mail.map((m) => m.to)).toEqual(["dnaa@example.com", ADDRESS]);
    // Only the newest link works.
    expect((await new Browser().look(secretIn(mail[0]))).body.error).toBe("invalid_link");
    expect((await new Browser().look(secretIn(mail[1]))).body.will).toBe("account_made");
  });

  it("\"Not now\" takes the line away for good, and \"Just here is fine\" folds the box without a word to the server", async () => {
    const declines = await guest(t.db);
    const page = await chatPage(declines);
    page.press("Not now");
    await page.until(() => expect(page.text()).toBe(""));
    expect((await chatPage(declines)).text()).toBe("");
    expect(counted("companion_text_asked")).toEqual([{ answer: "not_now", who: "guest" }]);

    const here = await guest(t.db);
    const theirs = await chatPage(here);
    theirs.press("Yes");
    await theirs.until(() => expect(theirs.button("Just here is fine")).not.toBeNull());
    theirs.press("Just here is fine");
    expect(theirs.named("email")).toBeNull();
    expect(theirs.text()).toBe(`${CAST_NAME} will text you tomorrow evening. It comes here, in this chat.Add an email`);
    theirs.press("Add an email");
    expect(theirs.named("email")).not.toBeNull();
    expect(mail).toEqual([]);
  });
});

describe("the guest's wall, in use", () => {
  it("names the plan under its own ways on, once a visitor may take it with no account (lib/guest-checkout.ts)", async () => {
    const who = await guest(t.db);
    await repliesUsed(who.id, COMPANION_GUEST_REPLIES);
    // Not on sale: the wall is as it was.
    expect((await chatPage(who)).text()).not.toContain("the Companion Plan");

    vi.stubEnv("COMPANION_PLAN_LINK", "https://buy.stripe.com/test_botchelorCompanionPlan");
    vi.stubEnv("STRIPE_ALLOW_TEST_LINK", "1");
    const page = await chatPage(who);
    const plan = page.find((el) => el.props["data-track"] === "companion-guest-plan");

    expect(plan?.props.href).toBe("/companion/plan");
    expect(page.text()).toMatch(/or talk without a limit: the Companion Plan, \$[0-9.]+ a month, no account needed/);
    // With the account wall back, it isn't offered here.
    vi.stubEnv("GUEST_CHECKOUT", "0");
    expect((await chatPage(who)).find((el) => el.props["data-track"] === "companion-guest-plan")).toBeNull();
  });

  it("asks where the character should text them, and the chat goes on at once", async () => {
    const who = await guest(t.db);
    await repliesUsed(who.id, COMPANION_GUEST_REPLIES);
    const page = await chatPage(who);
    expect(page.text()).toContain(`That's your ${COMPANION_GUEST_REPLIES} free replies without an account.`);
    expect(page.text()).toContain(`Where should ${CAST_NAME} text you? You get ${COMPANION_WAY_BACK_REPLIES} more replies now, and the link in the email keeps this chat.`);
    // Nobody sees the wall and the question at once, and the way there used to be stays, quietly.
    expect(page.text()).not.toContain("Want ");
    expect(page.button("Make an account with a handle")?.props.href).toBe(`/account?next=${encodeURIComponent(`/companion/${who.thread}`)}`);

    page.give(ADDRESS);
    await page.until(() => expect(page.find((el) => el.props["data-guest-wall"] !== undefined)).toBeNull());
    expect(mail.map((m) => m.to)).toEqual([ADDRESS]);
    // They can write again, and the line says what was set and where to look.
    expect(page.text()).toContain(`${CAST_NAME} will text you tomorrow evening.`);
    expect(page.text()).toContain(`Check ${ADDRESS}:`);

    // Those replies gone too: the way on is in their inbox, and this page didn't send it, so it may send it again.
    await repliesUsed(who.id, COMPANION_GUEST_REPLIES + COMPANION_WAY_BACK_REPLIES);
    const later = await chatPage(who);
    expect(later.text()).toContain(`That's your ${COMPANION_GUEST_REPLIES + COMPANION_WAY_BACK_REPLIES} free replies without an account.`);
    expect(later.text()).toContain(`Open the email we sent to ${MASKED} to keep talking with ${CAST_NAME}.`);
    expect(later.button("Send it again")).not.toBeNull();
    expect(later.button("Change the address")).not.toBeNull();
    expect(later.named("email")).toBeNull();
  });

  it("is what it was where no address can be taken", async () => {
    vi.stubEnv("WAY_BACK", "0");
    const who = await guest(t.db);
    await repliesUsed(who.id, COMPANION_GUEST_REPLIES);
    const page = await chatPage(who);
    expect(page.text()).toBe(`That's your ${COMPANION_GUEST_REPLIES} free replies without an account. Make a free account to keep talking: this conversation is kept, and ${CAST_NAME} remembers all of it.Keep talking with ${CAST_NAME}`);
    expect(page.named("email")).toBeNull();
  });
});

/** The email's page in a browser of its own, opened at an address that ends in `hash`. */
function openPage(browser: Browser, hash: string) {
  aBrowser();
  const went: string[] = [];
  const location = { hash, pathname: "/email/open", assign: (to: string) => void went.push(to) };

  vi.stubGlobal("window", {
    location,
    history: {
      replaceState: (_state: null, _title: string, to: string) => {
        location.hash = to.includes("#") ? to.slice(to.indexOf("#")) : "";
      },
    },
  });

  vi.stubGlobal("fetch", (url: string, init: RequestInit = {}) => {
    const body = init.body ? JSON.parse(String(init.body)) : null;
    const thread = /^\/api\/companion\/([^/]+)\/way-back$/.exec(url)?.[1];

    if (thread) return browser.keep(wayBackRoute(browser.request(url, body), { params: Promise.resolve({ id: thread }) }));

    if (url === "/api/auth/link") return browser.keep(linkRoute(browser.request(url, body)));

    throw new Error(`the page asked for ${url}`);
  });

  return { ...hands(inUse(words(createElement(OpenLink)))), went, location };
}

describe("the page an email's link opens, in use", () => {
  it("says what the button will do before anything happens, does it once, and goes to the chat", async () => {
    const who = await guestWithLink(t.db, mail, ADDRESS);
    const phone = new Browser();
    const page = openPage(phone, `#t=${who.secret}`);
    await page.until(() => expect(page.text()).toContain(`Open your chat with ${CAST_NAME}?`));
    // The secret is out of the address bar as soon as it's read, and reading it used nothing.
    expect(page.location.hash).toBe("");
    expect(page.text()).toContain(`This signs you in here with ${MASKED}.`);
    expect(page.text()).toContain("By opening it you say you're 18 or older and agree to the terms and the privacy notice.");
    expect(phone.session).toBeNull();
    expect((await t.db.query(`select 1 from accounts`)).rows).toEqual([]);

    page.press("Open the chat");
    await page.until(() => expect(page.went).toEqual([`/companion/${who.thread}`]));
    expect(phone.session).toMatchObject({ uid: who.id, authenticated: true });
    expect(phone.cookie("bz_adult")).toBe("1");
    expect(page.text()).toContain("Opening…");
  });

  it("says a dead link is dead in the same words, and offers the next step that fits this browser", async () => {
    const who = await guestWithLink(t.db, mail, ADDRESS);
    await new Browser().press(who.secret);

    // Any other browser: the sign-in page, where a new link can be asked for.
    const stranger = openPage(new Browser(), `#t=${who.secret}`);
    await stranger.until(() => expect(stranger.text()).toContain("This link doesn't work any more: each one works once."));
    expect(stranger.button("Sign in")?.props.href).toBe("/account?signin=1");
    expect(stranger.button("Send a new link")).toBeNull();
    // The card signs accounts in. Somebody who never made one is told where their link can come from.
    expect(stranger.text()).toContain("No account yet? Open the chat on the device you started it on: it can send you a new link.");

    // The browser that asked for one, with a link that was replaced: it can send another.
    const asker = await guestWithLink(t.db, mail, "eli@example.com");
    const old = asker.secret;
    vi.useFakeTimers({ now: Date.now() + 2 * 3_600_000, toFake: ["Date"] });
    await asker.browser.wayBack(asker.thread, { again: true });
    const theirs = openPage(asker.browser, `#t=${old}`);
    await theirs.until(() => expect(theirs.button("Send a new link")).not.toBeNull());
    vi.useFakeTimers({ now: Date.now() + 2 * 3_600_000, toFake: ["Date"] });
    const before = mail.length;
    theirs.press("Send a new link");
    await theirs.until(() => expect(theirs.text()).toContain("A new link is on its way to e•••@example.com."));
    expect(mail).toHaveLength(before + 1);
  });

  it("asks for nothing without a link, and says when the chat is in an account already", async () => {
    const bare = openPage(new Browser(), "");
    await bare.until(() => expect(bare.text()).toContain("This page opens from the button in an email we sent you."));

    // The visitor made an account another way since: no button, and the way to it.
    const who = await guestWithLink(t.db, mail, ADDRESS);
    await t.db.query(`insert into accounts (user_id, handle, handle_display, password_hash) values ($1, 'made_since', 'made_since', 'x')`, [who.id]);
    const page = openPage(new Browser(), `#t=${who.secret}`);
    await page.until(() => expect(page.text()).toContain("This chat is in an account now. Sign in to open it."));
    expect(page.button("Open the chat")).toBeNull();
    expect(page.button("Sign in")?.props.href).toBe(`/account?next=${encodeURIComponent(`/companion/${who.thread}`)}&signin=1`);
  });

  it("names the account an address is already on, and says the chat goes into it, before anybody presses", async () => {
    // The address may have been put on somebody else's account: its handle is what tells the mailbox's reader.
    const who = await guestWithLink(t.db, mail, ADDRESS);
    await member(t.db, "has_the_address", ADDRESS);
    const page = openPage(new Browser(), `#t=${who.secret}`);
    await page.until(() => expect(page.text()).toContain(`This signs you in here as has_the_address, the account that has ${MASKED}.`));
    expect(page.text()).toContain("Your chat goes into that account with you.");
    expect(page.button("Open the chat")).not.toBeNull();
  });

  it("has no button for an address whose account no link signs in to, and says how the chat gets there", async () => {
    const who = await guestWithLink(t.db, mail, ADDRESS);
    const admin = await member(t.db, "runs_the_show", ADDRESS);
    await t.db.query(`insert into admins (user_id) values ($1)`, [admin.id]);
    const page = openPage(new Browser(), `#t=${who.secret}`);
    await page.until(() => expect(page.text()).toContain("Sign in here, then open the link again and your chat comes with you."));
    expect(page.button("Open the chat")).toBeNull();
    expect(page.button("Sign in")?.props.href).toBe("/account?next=%2Fcompanion&signin=1");

    // Signed in to it, the same link brings the chat in.
    const theirs = openPage(admin.browser, `#t=${who.secret}`);
    await theirs.until(() => expect(theirs.text()).toContain("You're signed in as runs_the_show here, and the chat joins that account."));
    expect(theirs.button("Open the chat")).not.toBeNull();
  });

  it("says so first when its button would switch this browser to another account", async () => {
    const who = await guestWithLink(t.db, mail, ADDRESS);
    await member(t.db, "has_the_address", ADDRESS);
    const other = await member(t.db, "somebody_else");
    const page = openPage(other.browser, `#t=${who.secret}`);
    // Out of one account and in to another: both by name.
    await page.until(() => expect(page.text()).toContain(`You're signed in as somebody_else here. This button signs this browser in as has_the_address instead, the account that has ${MASKED}.`));
  });

  it("says the address alone when the account it would switch to has no handle", async () => {
    const who = await guestWithLink(t.db, mail, ADDRESS);
    await t.db.query(`insert into accounts (user_id, email) values (gen_random_uuid()::text, $1)`, [ADDRESS]);
    const other = await member(t.db, "somebody_else");
    const page = openPage(other.browser, `#t=${who.secret}`);
    await page.until(() => expect(page.text()).toContain(`You're signed in as somebody_else here. This button signs this browser in with ${MASKED} instead.`));
  });
});

describe("\"Email me a link\" on the sign-in card", () => {
  it("answers the same whoever asks, and the link it sends signs the account in", async () => {
    await member(t.db, "reads_maps", ADDRESS);
    const browser = new Browser();
    aBrowser();
    vi.stubGlobal("fetch", (url: string, init: RequestInit = {}) => browser.keep(emailLinkRoute(browser.request(url, JSON.parse(String(init.body))))));
    const back = vi.fn();
    const card = hands(inUse(words(createElement(EmailLink, { next: null, onBack: back }))));
    card.give(` ${ADDRESS.toUpperCase()} `);
    await card.until(() => expect(card.text()).toContain("If an account has that address, a link to sign in is on its way. It works once, for an hour."));
    expect(card.named("email")).toBeNull();
    expect(mail.map((m) => [m.to, m.subject])).toEqual([[ADDRESS, "Sign in to Botchelor"]]);
    card.press("Back to sign in");
    expect(back).toHaveBeenCalledTimes(1);

    const phone = new Browser();
    const page = openPage(phone, `#t=${secretIn(mail[0])}`);
    await page.until(() => expect(page.text()).toContain("Sign in to Botchelor?"));
    expect(page.text()).toContain(`This signs you in here as reads_maps, the account that has ${MASKED}.`);
    expect(page.text()).not.toContain("18 or older");
    page.press("Sign in");
    await page.until(() => expect(page.went).toEqual(["/account?signed_in=1"]));
    expect(phone.session?.authenticated).toBe(true);
  });
});

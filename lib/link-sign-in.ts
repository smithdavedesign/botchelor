/**
 * What the links in our emails do (2026-12-28; docs/agents/accounts-and-auth.md, "Links by email"), and "Email me a link" on
 * the sign-in card. Whoever presses one reads the address it went to: that is the whole proof, as a password or Google's
 * word is elsewhere.
 *
 *  - **Opening one changes nothing**: a mail scanner opens links. The page asks what it is (describeLink) and its button
 *    acts (pressLink). Both go by one plan (planFor), so what the page says is what the button does.
 *  - **A chat's link** (lib/way-back.ts) ends one of four ways: signed in to the account that has the address; the chat
 *    joins the account this browser is signed in to; the chat is in an account already, so nothing happens and they're
 *    asked to sign in to it; or an account is made for the visitor, with the address and nothing else. What the visitor
 *    had here comes along by a claim's rules, where the account's own chat with the same character wins.
 *  - **Used up together with all of it.** The link's use, the account or the claim, the email being turned on and the end
 *    of the visitor's old sessions are one transaction (lib/email-links.ts useUpSql, lib/account-claim.ts). When something
 *    changed since the plan was read, the batch stops with the link unused and the plan is read again.
 *  - **The browser the chat began in is out** once it's opened, unless it's the one that pressed: it may be a stranger's,
 *    who typed somebody else's address. Its session ends, and so do the notifications it asked for.
 *  - **Somebody who said they're under 18** is sent nothing and opens nothing (lib/minor-flags.ts).
 */
import { AGENT_SQL, claimIdentity, claimRefusal } from "./account-claim";
import { accountMessage } from "./account-recovery";
import { isAdmin } from "./admins";
import { track } from "./analytics";
import { accountForUser, accountName, accountWithEmail, type Account } from "./auth";
import { knownThreadSql } from "./brought";
import { isUniqueViolation, type Db } from "./db";
import { addressOffSql, emailConfig, looksLikeEmail, sendAccountEmail } from "./email";
import { idSql, linkIsGone, linkNotSent, makeLink, readLink, useUpSql, type EmailLink } from "./email-links";
import { isUnkeptBuyer, unkeptBuyerSql } from "./guest-checkout";
import type { Locale } from "./i18n/locales";
import { tFor } from "./i18n/t-for";
import { maskEmail } from "./mask-email";
import { declaredMinor, saidUnder18Sql } from "./minor-flags";
import { alertTwoPlans, moveStatements } from "./purchases";
import { shortName } from "./names";
import { welcome } from "./notifications";
import { freshSessionVersion, sessionVersionUpSql } from "./session-versions";
import { soft } from "./soft";
import { linkPage } from "./way-back";

type Env = Record<string, string | undefined>;

/**
 * How a link ends. `account` is the one signed in to, or joined (this browser is signed in to it already). `chat`: it comes
 * along now, it's in that account already, or it stays (that id was an agent's or an admin's, or another account's by now).
 */
type Acts = { does: "account_made" } | { does: "signed_in" | "joined"; account: string; chat: "comes" | "there" | "stays" };

type Plan = Acts | { does: "in_account" } | { does: "cannot_join" } | { does: "sign_in_first" } | { does: "closed" } | { does: "dead" };

/**
 * SQL: an id no account is made of for whoever presses. An agent's: its token, its webhook and its link to a person stay
 * with whoever set them up, and a row in `accounts` that signs nobody in holds a key of its own. Or an admin's.
 */
const notAVisitorSql = (id: string) =>
  `(${AGENT_SQL(id)} or exists (select 1 from admins where user_id = ${id}) or exists (select 1 from accounts where user_id = ${id}))`;

/**
 * An admin's account is never opened from a mailbox: signed in, it opens the back office, and a link is a quiet way in
 * (a password reset at least ends its sessions and tells its address). Unless a link is the only way in it has: an
 * account with an address and nothing else would be locked out for good.
 */
const shutToLinks = async (db: Db, account: Account): Promise<boolean> => Boolean(account.password_hash || account.google_sub) && (await isAdmin(db, account.user_id));

/** Whether a plan does anything: its batch then uses the link up, or finds that it can't any more. */
const acts = (plan: Plan): plan is Acts => plan.does === "account_made" || "account" in plan;

/**
 * What pressing this link would do in a browser signed in to `here` (null: signed out). In this order: the account that has
 * the address, the account signed in here, the account the visitor's own id is or was brought into, and else a new one.
 * One thing goes before all of it: a chat that's in the account signed in here is opened there, and nobody is signed out.
 */
async function planFor(db: Db, link: EmailLink, here: string | null): Promise<Plan> {
  if (link.kind === "sign_in") {
    // The address may have come off the account since (lib/account-recovery.ts): then its mailbox opens nothing.
    const account = await accountForUser(db, link.user_id);

    if (!account || account.email?.toLowerCase() !== link.email) return { does: "dead" };

    // sendSignInLink sends such an account none; this is for one that became an admin's since.
    if (await shutToLinks(db, account)) return { does: "dead" };

    return (await declaredMinor(db, link.user_id)) ? { does: "closed" } : { does: "signed_in", account: link.user_id, chat: "stays" };
  }

  const addressOn = await accountWithEmail(db, link.email);
  const owner = addressOn?.user_id ?? null;

  const { rows } = await db.query<{ closed: boolean; not_a_visitor: boolean; is_account: boolean; brought_into: string | null }>(
    `select ${saidUnder18Sql("$1::text")} as closed, ${notAVisitorSql("$1")} as not_a_visitor,
            exists (select 1 from accounts where user_id = $1 and coalesce(handle, email, google_sub, password_hash) is not null) as is_account,
            (select user_id from account_aliases where alias_id = $1) as brought_into`,
    [link.user_id],
  );

  const visitor = rows[0] ?? { closed: false, not_a_visitor: true, is_account: false, brought_into: null };
  const isIn = (account: string | null) => account !== null && (account === link.user_id || account === visitor.brought_into);
  const to = isIn(here) ? here : (owner ?? here);

  if (visitor.closed || (to && (await declaredMinor(db, to)))) return { does: "closed" };
  const elsewhere = visitor.is_account || visitor.brought_into !== null;

  if (!to) return { does: elsewhere ? "in_account" : visitor.not_a_visitor ? "dead" : "account_made" };
  const does = to === here ? "joined" : "signed_in";

  // Nor does a chat's link sign anybody in to an admin's account, whoever typed its address. Its page asks them to sign
  // in the way they do; in a browser signed in to it, this same link then brings the chat in ("joined"). The account
  // signed in to is always the address's own here: `to` is `here` or `owner`, and it isn't `here`.
  if (does === "signed_in" && addressOn && (await shutToLinks(db, addressOn))) return { does: "sign_in_first" };

  if (isIn(to)) return { does, account: to, chat: "there" };

  if (!(await claimRefusal(db, link.user_id, to))) return { does, account: to, chat: "comes" };

  if (to === owner) return { does, account: to, chat: "stays" };

  return { does: elsewhere ? "in_account" : "cannot_join" };
}

/** The link this secret is for, and its plan in a browser signed in to `here`: dead when it no longer works. */
async function linkAndPlan(db: Db, secret: string, here: string | null, now: Date): Promise<{ link: EmailLink | null; plan: Plan }> {
  const link = await readLink(db, secret, now);

  if (!link?.live) return { link, plan: { does: "dead" } };
  const plan = await planFor(db, link, here);

  if (acts(plan)) return { link, plan };

  // No batch checks the link for an end that writes nothing, so it's read once more: the account in its way may be the
  // one another press of this very link just made, and then it's a used link like any other.
  const still = await readLink(db, secret, now);

  return { link, plan: still?.live ? plan : { does: "dead" } };
}

/** The account signed in on this browser, if it still exists. */
const accountHere = async (db: Db, auth: { userId: string; authenticated: boolean } | null) => (auth?.authenticated ? await accountForUser(db, auth.userId) : null);

/** The character's name, only when it's the show's own: any other is whatever somebody typed (a public one too), and this may be a stranger's inbox. */
async function nameInChat(db: Db, link: EmailLink): Promise<string | null> {
  const { rows } = await db.query<{ name: string }>(
    `select c.name from companion_threads t join characters c on c.id = t.character_id where t.id = $1 and c.is_house`,
    [link.thread_id],
  );

  return rows[0] ? shortName(rows[0].name) : null;
}

/** Counted when a chat's link turns out to be dead, whichever way it died. */
const countDead = (link: EmailLink | null) => {
  if (link?.kind === "way_back") track("way_back_opened", { outcome: "dead" });
};

/**
 * A link as its page shows it. `email` is masked. `will`: what the button would do now. `signed_in`: this browser is
 * signed in, to the account `signed_in_as` names (null for one with neither a handle nor an address). `switches`: the
 * button would sign this browser out of that account and in to another, which the page says before anybody presses.
 * `into`: the handle of the account the button signs in to, when that account has one: whoever reads the mailbox is told
 * whose account it is, since somebody else may have put this address on theirs. `brings`: the chat goes into that
 * account with them (a chat's link whose address is on an account already).
 */
export type LinkView = { email: string; signed_in: boolean; signed_in_as: string | null; switches: boolean; into: string | null } & (
  | { kind: "chat"; name: string | null; will: "account_made" | "signed_in" | "joined" | "in_account" | "cannot_join" | "sign_in_first"; thread: string | null; brings: boolean }
  | { kind: "sign_in" }
);

/** What the page says before its button is pressed, or why there's no button. Reads only. */
export async function describeLink(db: Db, secret: string, auth: { userId: string; authenticated: boolean } | null, now: Date = new Date()): Promise<LinkView | "closed" | "dead"> {
  const here = await accountHere(db, auth);
  const { link, plan } = await linkAndPlan(db, secret, here?.user_id ?? null, now);

  if (plan.does === "dead" || !link) {
    countDead(link);

    return "dead";
  }

  if (plan.does === "closed") return "closed";
  const switches = here !== null && plan.does === "signed_in" && plan.account !== here.user_id;
  const target = plan.does === "signed_in" ? await accountForUser(db, plan.account) : null;
  const seen = { email: maskEmail(link.email), signed_in: here !== null, signed_in_as: here && accountName(here), switches, into: target?.handle_display ?? target?.handle ?? null };

  if (link.kind === "sign_in") return { kind: "sign_in", ...seen };

  return { kind: "chat", name: await nameInChat(db, link), will: plan.does, thread: link.thread_id, brings: plan.does === "signed_in" && plan.chat === "comes", ...seen };
}

export type Pressed =
  | { does: "account_made" | "signed_in" | "joined"; kind: EmailLink["kind"]; account: string; /** The address the link went to: whoever pressed reads its mailbox. */ email: string; /** The chat to open, in that account. */ thread: string | null }
  | { does: "in_account"; thread: string | null }
  | { does: "cannot_join" | "sign_in_first" | "closed" | "dead" | "not_now" }
  /** A purchase with no account is in the way (purchaseInTheWay): nothing changed, and the link still works. */
  | { does: "held" | "keep_first" };

/** A batch that stopped because an account was made, or a chat claimed, since the plan was read. */
const CHANGED = "email_link: changed";
const changedSince = (err: Error): boolean => isUniqueViolation(err) || err.message.includes(CHANGED);

/** SQL: the link's own row, for a statement that needs its address (a batch takes no parameters). */
const rowOf = (link: EmailLink) => `(select user_id, email from email_links where id = ${idSql(link.id)})`;

/**
 * Email on for the account, at the address the link was pressed from, unless it's on already, the account turned its
 * email off (at any address: that no is theirs to take back) or that address was turned off by its owner: that is where
 * the person asked their character to text them.
 */
const emailOnSql = (link: EmailLink, account: string) =>
  `insert into email_prefs (user_id, email, status, confirmed_at)
     select ${idSql(account)}, l.email, 'on', now() from ${rowOf(link)} l where not ${addressOffSql("l.email")}
     on conflict (user_id) do update set email = excluded.email, status = 'on', confirmed_at = excluded.confirmed_at, updated_at = now() where email_prefs.status = 'pending'`;

/** An account for the visitor: the address and no other way in. */
const accountSql = (link: EmailLink) => `do $$ begin
      if ${notAVisitorSql(idSql(link.user_id))} or exists (select 1 from account_aliases where alias_id = ${idSql(link.user_id)})
        or exists (select 1 from accounts a join ${rowOf(link)} l on lower(a.email) = l.email) then
        raise exception '${CHANGED}';
      end if;
      insert into accounts (user_id, email) select user_id, email from ${rowOf(link)} l;
    end $$`;

/**
 * A purchase made with no account stands in the way of this press (lib/guest-checkout.ts), or null. Its one proof is the
 * cookie of the browser that paid, so:
 *  - "held": the link is for a visitor who bought with no account, and this isn't the browser that holds their id. Acting would make an account of a paid id for whoever reads the mailbox (a mistyped address's, perhaps)
 *    and sign the buyer out of what they bought.
 *  - "keep_first": this browser holds such an id, and a link that isn't its own would sign it in as somebody else,
 *    leaving the purchase on an id no browser holds. A sign-in with a password or Google takes it along
 *    (lib/purchases.ts), and so does the visitor's own chat link (carryOut); any other link doesn't, since whoever sent
 *    somebody a link to their own account would be sent that somebody's purchase with it.
 */
async function purchaseInTheWay(db: Db, link: EmailLink, auth: { userId: string; authenticated: boolean } | null, own: boolean): Promise<"held" | "keep_first" | null> {
  if (link.kind === "way_back" && !own && (await isUnkeptBuyer(db, link.user_id))) return "held";
  const visitor = auth && !auth.authenticated ? auth.userId : null;

  if (visitor && visitor !== link.user_id && (await isUnkeptBuyer(db, visitor))) return "keep_first";

  return null;
}

/** SQL: stops a batch run outside the visitor's own browser when their id has become a buyer's since the plan was read. */
const notABuyerSql = (link: EmailLink) => `do $$ begin
      if ${unkeptBuyerSql(idSql(link.user_id))} then raise exception '${CHANGED}'; end if;
    end $$`;

/**
 * Does what the plan says, all or nothing. `inItsOwnBrowser`: pressed by the visitor whose chat it is, in the browser they
 * had it in. False: nothing was done, the link is as it was, and the plan is out of date.
 */
async function carryOut(db: Db, link: EmailLink, plan: Acts, inItsOwnBrowser: boolean, now: Date): Promise<boolean | "failed"> {
  // A payment that landed between the plan and this batch: then it stops, and the next plan holds the link.
  const use = link.kind === "way_back" && !inItsOwnBrowser ? `${notABuyerSql(link)};\n${useUpSql(link, now)}` : useUpSql(link, now);
  const visitorOut = sessionVersionUpSql(idSql(link.user_id));
  // The visitor's own chat link, in their own browser, signing them in to the account its address is on: what they
  // bought with no account goes with them in this same batch (lib/purchases.ts), or it would stay on an id nothing holds.
  const money = inItsOwnBrowser && link.kind === "way_back" && plan.does === "signed_in" ? moveStatements(link.user_id, plan.account) : [];

  try {
    if (plan.does === "account_made") {
      // The visitor's id becomes the account, so what the first browser is notified of would be the account's (a claim
      // leaves its subscription behind: lib/person-columns.ts).
      const quiet = inItsOwnBrowser ? [] : [`delete from push_subscriptions where user_id = ${idSql(link.user_id)}`];
      await db.exec([use, accountSql(link), emailOnSql(link, link.user_id), visitorOut, ...quiet].join(";\n"));
    } else if (plan.chat === "comes") {
      const claimed = await claimIdentity(db, link.user_id, plan.account, [use, emailOnSql(link, plan.account), visitorOut, ...money]);

      if (!claimed.ok) return claimed.refused === "failed" ? "failed" : false;
    } else {
      await db.exec([use, ...(plan.chat === "there" ? [emailOnSql(link, plan.account)] : []), ...money].join(";\n"));
    }
  } catch (err) {
    if (err instanceof Error && (linkIsGone(err) || changedSince(err))) return false;
    throw err;
  }

  return true;
}

/** The link's chat as it is in this account now: moved there, or the account's own with the same character. */
async function chatIn(db: Db, link: EmailLink, account: string): Promise<string | null> {
  const { rows } = await db.query<{ id: string }>(
    `select t.id from companion_threads t join companion_threads asked on asked.id = $1 and asked.character_id = t.character_id where t.user_id = $2 and ${knownThreadSql("t")}`,
    [link.thread_id, account],
  );

  return rows[0]?.id ?? null;
}

/** The times a press reads its plan again before it says "try again": each needs somebody else changing the same account that moment. */
const PLANS = 3;

/**
 * Presses a link's button in a browser signed in to `auth` (or not). The caller signs this browser in to `account` when the
 * answer is account_made or signed_in, with the session version this has just read.
 */
export async function pressLink(db: Db, secret: string, auth: { userId: string; authenticated: boolean } | null, now: Date = new Date()): Promise<Pressed> {
  const here = (await accountHere(db, auth))?.user_id ?? null;

  for (let n = 0; n < PLANS; n++) {
    const { link, plan } = await linkAndPlan(db, secret, here, now);

    if (plan.does === "dead" || !link) {
      countDead(link);

      return { does: "dead" };
    }

    if (plan.does === "in_account") {
      track("way_back_opened", { outcome: plan.does });

      return { does: plan.does, thread: link.thread_id };
    }

    if (plan.does === "closed" || plan.does === "cannot_join" || plan.does === "sign_in_first") return { does: plan.does };
    const own = auth !== null && !auth.authenticated && auth.userId === link.user_id;
    const inTheWay = await purchaseInTheWay(db, link, auth, own);

    if (inTheWay) {
      track("link_held", { why: inTheWay, kind: link.kind });

      return { does: inTheWay };
    }

    const done = await carryOut(db, link, plan, own, now);

    if (done === "failed") return { does: "not_now" };

    if (!done) continue;

    const account = plan.does === "account_made" ? link.user_id : plan.account;

    // This process learns of the versions the batch moved: the visitor's old sessions end here at once, and the next
    // one is signed with the account's own.
    for (const id of new Set([link.user_id, account])) await freshSessionVersion(db, id);

    if (plan.does === "account_made") await welcome(db, account).catch(soft("auth: welcome after a link"));

    // Their purchase came along (carryOut): a plan that had to stay behind, beside one of the account's, is told.
    if (own && plan.does === "signed_in") await alertTwoPlans(db, link.user_id, account, "/api/auth/link");

    if (link.kind === "way_back") track("way_back_opened", { outcome: plan.does });

    return { does: plan.does, kind: link.kind, account, email: link.email, thread: await chatIn(db, link, account) };
  }

  return { does: "not_now" };
}

/* ------------------------------------------------ "Email me a link" ------------------------------------------------ */

/** What a sign-in link's email is logged as (email_sends): account mail, with its own reserve (lib/email.ts). */
const SIGN_IN_EMAIL = "sign_in_link";

/**
 * A link to sign in, to the address of the account that has it (Google's, a recovery email, or one a chat's link made),
 * within its limits. `thread`: the chat they were on their way to, opened after signing in if it's that account's own.
 * Whether it went, for the tests: the route gives one answer whatever this does, and before it does it.
 */
export async function sendSignInLink(db: Db, ask: { email: string; thread: string | null; locale: Locale }, env: Env = process.env, now: Date = new Date()): Promise<boolean> {
  if (!emailConfig(env) || !looksLikeEmail(ask.email)) return false;
  const account = await accountWithEmail(db, ask.email);

  // Never to an admin's account that has another way in: a link would make it as open as its mailbox for an hour.
  if (!account?.email || (await declaredMinor(db, account.user_id)) || (await shutToLinks(db, account))) return false;
  const own = ask.thread ? await db.query(`select 1 from companion_threads where id = $1 and user_id = $2`, [ask.thread, account.user_id]) : null;
  const link = await makeLink(db, { kind: "sign_in", userId: account.user_id, email: account.email, threadId: own?.rows.length ? ask.thread : null }, now);

  if (!link) return false;
  const t = tFor(ask.locale);

  const message = accountMessage(
    t("Sign in to Botchelor"),
    [t("Somebody, we hope you, asked for a link to sign in to Botchelor with this address."), t("Sign in with the button. It works once, for an hour, on any device.")],
    { label: t("Sign in"), href: linkPage(link.secret, env), button: true },
    t("If you didn't ask for this, ignore it: nobody is signed in unless the button is pressed."),
  );

  const went = await sendAccountEmail(db, account.user_id, SIGN_IN_EMAIL, account.email, message, env);

  if (went !== "sent") await linkNotSent(db, link.id);

  return went === "sent";
}

/**
 * "Forgot your password?" for an account that never had one: its way in is the link, so that's what it's sent. An account
 * with a password got its reset link (lib/account-recovery.ts), and one of Google's is told on the card to use Google.
 */
export async function sendLinkWithoutPassword(db: Db, who: string, locale: Locale, env: Env = process.env, now: Date = new Date()): Promise<boolean> {
  if (!looksLikeEmail(who)) return false;
  const account = await accountWithEmail(db, who);

  return account && !account.password_hash && !account.google_sub ? sendSignInLink(db, { email: who, thread: null, locale }, env, now) : false;
}

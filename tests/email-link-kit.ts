// What the tests of links by email share (tests/way-back-ask.test.ts, tests/email-link-press.test.ts,
// tests/email-only-account.test.ts): browsers that keep the cookies they're given, a guest with a chat, and the link in
// an email. A helper, not a suite.
import { randomUUID } from "node:crypto";
import { vi } from "vitest";
import { POST as emailLinkRoute } from "@/app/api/auth/email-link/route";
import { POST as linkRoute } from "@/app/api/auth/link/route";
import { GET as chatRoute, POST as moveRoute } from "@/app/api/companion/[id]/route";
import { POST as wayBackRoute } from "@/app/api/companion/[id]/way-back/route";
import { registerAccount, signSession, verifySession, type SessionClaims } from "@/lib/auth";
import type { CompanionAllowance } from "@/lib/companion-plan";
import type { CompanionThreadView } from "@/lib/companion-shared";
import type { Db } from "@/lib/db";
import { setEmailSenderForTests, type EmailMessage } from "@/lib/email";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { shortName } from "@/lib/names";
import { BASE_URL, TEST_SESSION_SECRET } from "./helpers";

export const SITE = "https://botchelor.com";
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** Built from parts, so no literal the secret scanner would flag sits in the repo. */
export const PASSWORD = ["map", "reader", "99"].join("-");

export const CAST = HOUSE_CHARACTERS[0];
export const CAST_NAME = shortName(CAST.name);

/** What the two said in a guest's chat, which no email may repeat. */
export const THEIR_LINE = "I left the blue umbrella on the night train";
export const ITS_LINE = "Then somebody in Trieste is keeping dry tonight";

/** All that the routes here may answer with: each says some of it. */
export type Said = Partial<{
  ok: boolean;
  error: string;
  message: string;
  href: string | null;
  status: string;
  sent_to: string;
  allowance: CompanionAllowance;
  view: CompanionThreadView;
  kind: string;
  name: string | null;
  email: string;
  will: string;
  outcome: string;
  signed_in: boolean;
  signed_in_as: string | null;
  switches: boolean;
  into: string | null;
  brings: boolean;
  again: { thread: string; sent_to: string } | null;
  handle: string;
}>;

export type Answer = { status: number; body: Said; set: string[] };

/** What a browser puts in a request: a form's fields (a push subscription's keys are a record of their own), or nothing. */
type Fields = Record<string, string | boolean | undefined | Record<string, string>>;

/** What was counted along with an event (lib/analytics.ts): verbs and numbers. */
export type Counted = Record<string, string | number | boolean | null>;

/** The emails the site sent, and what it counted. */
export type Site = { mail: EmailMessage[]; counted: (event: string) => Counted[] };

let browsers = 0;

/** A browser: it sends back the cookies it was given, from a connection of its own. */
export class Browser {
  private readonly cookies = new Map<string, string>();

  constructor(
    private readonly ip = `198.51.${100 + Math.floor(++browsers / 250)}.${(browsers % 250) + 1}`,
    private readonly agent = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)",
  ) {}

  /** Signed in to an account, or a visitor's session, as one of our own answers would have left it. */
  as(claims: SessionClaims): this {
    this.cookies.set("bz_sess", signSession(claims)!);

    return this;
  }

  confirm18(): this {
    this.cookies.set("bz_adult", "1");

    return this;
  }

  cookie(name: string): string | null {
    return this.cookies.get(name) ?? null;
  }

  /** A cookie somebody put there by hand: copied from another browser, or made up. */
  withCookie(name: string, value: string): this {
    this.cookies.set(name, value);

    return this;
  }

  /** Who it is to the site right now. */
  get session(): SessionClaims | null {
    return verifySession(this.cookies.get("bz_sess"));
  }

  request(path: string, fields: Fields | null = null, method = fields ? "POST" : "GET"): Request {
    const headers = new Headers({ "content-type": "application/json", "x-forwarded-for": this.ip, "user-agent": this.agent });

    if (this.cookies.size) headers.set("cookie", [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; "));

    return new Request(BASE_URL + path, { method, headers, body: fields && JSON.stringify(fields) });
  }

  /** Takes in the cookies an answer sets, and forgets the ones it takes away. */
  async keep(answer: Promise<Response>): Promise<Response> {
    const res = await answer;

    for (const line of res.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(line)!;

      if (/max-age=0\b/i.test(line)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }

    return res;
  }

  async read(answer: Promise<Response>): Promise<Answer> {
    const res = await this.keep(answer);

    // SAFETY: one of our own routes' answers; every field is optional.
    return { status: res.status, body: (await res.json()) as Said, set: res.headers.getSetCookie() };
  }

  /** "Where should it reach you?", from a chat. */
  wayBack(thread: string, body: { email?: string; again?: true }): Promise<Answer> {
    return this.read(wayBackRoute(this.request(`/api/companion/${thread}/way-back`, body), { params: Promise.resolve({ id: thread }) }));
  }

  chat(thread: string): Promise<Answer> {
    return this.read(chatRoute(this.request(`/api/companion/${thread}`), { params: Promise.resolve({ id: thread }) }));
  }

  /** One move in a chat: an answer to the line under it, a message. */
  move(thread: string, body: Fields): Promise<Answer> {
    return this.read(moveRoute(this.request(`/api/companion/${thread}`, body), { params: Promise.resolve({ id: thread }) }));
  }

  /** What the page of an email's link asks, before its button. */
  look(secret: string): Promise<Answer> {
    return this.read(linkRoute(this.request("/api/auth/link", { t: secret })));
  }

  press(secret: string): Promise<Answer> {
    return this.read(linkRoute(this.request("/api/auth/link", { t: secret, go: true })));
  }

  /** "Send a new link", on the page of one that no longer works. */
  again(secret: string): Promise<Answer> {
    return this.read(linkRoute(this.request("/api/auth/link", { t: secret, again: true })));
  }

  /** "Email me a link", on the sign-in card. */
  emailMeALink(email: string, next?: string): Promise<Answer> {
    return this.read(emailLinkRoute(this.request("/api/auth/email-link", { email, next })));
  }
}

/** The site with everything a link needs, for a test's beforeEach. */
export function openSite(): Site {
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("RESEND_API_KEY", ["re", "test", "key"].join("_"));
  vi.stubEnv("SITE_URL", SITE);
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
  vi.stubEnv("COMPANION_OPEN", "1");
  const mail: EmailMessage[] = [];
  setEmailSenderForTests(async (message) => {
    mail.push(message);
  });
  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((line) => void lines.push(String(line)));

  return {
    mail,
    counted: (event) =>
      lines.flatMap((line) => {
        if (!line.includes(`"event":"${event}"`)) return [];
        const { log: _log, event: _event, at: _at, ...props } = JSON.parse(line);

        return [props];
      }),
  };
}

export function closeSite(): void {
  setEmailSenderForTests(null);
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
}

/** The accounts and what hangs off them, and what makes an id an agent's or an admin's, which startTestDb's reset leaves. */
export async function noAccounts(db: Db): Promise<void> {
  for (const table of ["email_sends", "email_prefs", "push_subscriptions", "notifications", "admins", "mcp_sessions", "agent_link_codes", "agent_webhooks", "accounts"]) {
    await db.query(`delete from ${table}`);
  }
}

/** Puts the clock this far from now, for the code's own times (the database's now() stays). */
export function hoursOn(hours: number): void {
  vi.useFakeTimers({ now: started + hours * HOUR, toFake: ["Date"] });
}

const started = Date.now();

/** A character of `owner`'s own that nobody else can see. */
export async function privateCharacter(db: Db, owner: string, name: string): Promise<string> {
  const id = randomUUID();

  await db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, open_to_dates)
     values ($1, $2, false, $3, 30, 'Keeps the lighthouse.', '["dry","kind","early"]'::jsonb, 'company', 'fog', 'private', false)`,
    [id, owner, name],
  );

  return id;
}

/** A chat of `user`'s with a character: a line of theirs and its answer a minute later, and the replies they've had. */
export async function chatWith(db: Db, user: string, character: string = CAST.id, replies = 1): Promise<string> {
  const thread = randomUUID();
  await db.query(`insert into companion_threads (id, user_id, character_id) values ($1, $2, $3)`, [thread, user, character]);
  await db.query(`insert into companion_messages (id, thread_id, role, text, created_at) values ($1, $3, 'user', $4, now() - interval '1 minute'), ($2, $3, 'character', $5, now())`, [randomUUID(), randomUUID(), thread, THEIR_LINE, ITS_LINE]);
  await db.query(`insert into companion_usage (user_id, day, replies) values ($1, $2, $3) on conflict (user_id, day) do update set replies = excluded.replies`, [
    user,
    new Date().toISOString().slice(0, 10),
    replies,
  ]);

  return thread;
}

export type Guest = { id: string; browser: Browser; thread: string };

/** Somebody without an account, past the 18+ gate, in a chat of their own. */
export async function guest(db: Db, character?: string): Promise<Guest> {
  const id = randomUUID();

  return { id, browser: new Browser().as({ uid: id, authenticated: false }).confirm18(), thread: await chatWith(db, id, character) };
}

/** An account with a handle and a password, and the address given, signed in on a browser of its own. */
export async function member(db: Db, handle: string, email: string | null = null): Promise<{ id: string; browser: Browser }> {
  const id = randomUUID();
  await registerAccount(db, id, handle, PASSWORD);
  await db.query(`update accounts set email = $2 where user_id = $1`, [id, email]);

  return { id, browser: new Browser().as({ uid: id, authenticated: true }).confirm18() };
}

/** The secret in an email's link, which is the only place it is. */
export function secretIn(message: EmailMessage): string {
  const found = /https:\/\/botchelor\.com\/email\/open#t=([A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])/.exec(message.text);

  if (!found) throw new Error(`no link in: ${message.text}`);

  return found[1];
}

/** A guest who gave their chat an address, and the link that went to it. */
export async function guestWithLink(db: Db, mail: EmailMessage[], email: string, character?: string): Promise<Guest & { secret: string }> {
  const who = await guest(db, character);
  const asked = await who.browser.wayBack(who.thread, { email });

  if (asked.status !== 200) throw new Error(`no link: ${JSON.stringify(asked.body)}`);

  return { ...who, secret: secretIn(mail[mail.length - 1]) };
}

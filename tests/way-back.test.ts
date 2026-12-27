// The way into a conversation for someone who isn't through the doors yet (2026-12-27): a first visitor's tap on Text
// (the show's pages open without the 18+ question, so the button asks it), and a link from an email opened in a browser
// that isn't signed in.
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { prerender } from "react-dom/static";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ cookies: new Map<string, string>() }));

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: (name: string) => (jar.cookies.has(name) ? { name, value: jar.cookies.get(name)! } : undefined), has: (name: string) => jar.cookies.has(name), getAll: () => [] }),
}));

// The pages' redirects and not-founds stay Next's own; only the router needs an app around it.
vi.mock("next/navigation", async (original) => ({ ...(await original<typeof import("next/navigation")>()), useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/" }));

import TalkButton from "@/app/companion/TalkButton";
import CompanionThreadPage from "@/app/companion/[id]/page";
import CompanionMemoryPage from "@/app/companion/[id]/memory/page";
import CompanionMessagesPage from "@/app/companion/[id]/messages/page";
import { claimedHref } from "@/app/account/ClaimCard";
import MatchesPage from "@/app/matches/page";
import NotificationsPage from "@/app/notifications/page";
import { CLAIM_COOKIE, claimIdentity } from "@/lib/account-claim";
import { registerAccount, signClaim, signSession } from "@/lib/auth";
import { openThread } from "@/lib/companion";
import { constellation, skyCounts } from "@/lib/graph";
import { SESSION_COOKIE } from "@/lib/http";
import { signInHref } from "@/lib/sign-in-href";
import { api, HOUSE_PARTNER_ID, startTestDb, validCharacter } from "./helpers";

const NOT_FOUND = /NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/;

/** A page as the server streams it, its text-node markers dropped so words can be matched across them. */
const render = async (page: ReactNode): Promise<string> => (await new Response((await prerender(page)).prelude).text()).replace(/<!-- -->/g, "");

/** Where a page sent the reader (Next's redirect is a throw whose digest carries the address), or what else it threw. */
const sentTo = async (page: Promise<unknown>): Promise<string> => {
  const err = await page.then(() => null, (e: unknown) => e as Error & { digest?: string });

  return err?.digest?.startsWith("NEXT_REDIRECT;") ? err.digest.split(";")[2] : String(err?.digest ?? err);
};

const at = (id: string, query: Record<string, string> = {}) => ({ params: Promise.resolve({ id }), searchParams: Promise.resolve(query) });

let t: Awaited<ReturnType<typeof startTestDb>>;

beforeAll(async () => {
  t = await startTestDb();
});

afterAll(async () => {
  await t.close();
});

beforeEach(async () => {
  await t.reset();
  jar.cookies.clear();
  vi.stubEnv("COMPANION_OPEN", "1");
  vi.stubEnv("SESSION_SECRET", "way-back-test-secret-way-back-test-secret");
});

let made = 0;
const account = async (): Promise<string> => (await registerAccount(t.db, crypto.randomUUID(), `wayback${++made}`, "a-long-test-password-1")).user_id;

async function signedInWithThread(): Promise<{ userId: string; thread: string }> {
  const userId = await account();
  const r = await openThread(t.db, userId, HOUSE_PARTNER_ID, new Date(), { opener: false });

  if (!r.ok) throw new Error(`no thread: ${r.error}`);

  return { userId, thread: r.thread_id };
}

describe("a conversation's link, opened by someone who isn't signed in", () => {
  it("goes to sign in and back, with the email it came from still said, whether or not the conversation exists", async () => {
    const { thread } = await signedInWithThread();
    const back = `/account?next=${encodeURIComponent(`/companion/${thread}`)}&signin=1`;
    expect(await sentTo(CompanionThreadPage(at(thread)))).toBe(back);
    expect(await sentTo(CompanionThreadPage(at(thread, { utm_source: "email", utm_medium: "digest", preview: "visitor" })))).toBe(`${back}&utm_source=email&utm_medium=digest`);
    expect(await sentTo(CompanionMemoryPage(at(thread)))).toBe(`/account?next=${encodeURIComponent(`/companion/${thread}/memory`)}&signin=1`);
    expect(await sentTo(CompanionMessagesPage(at(thread)))).toBe(`/account?next=${encodeURIComponent(`/companion/${thread}/messages`)}&signin=1`);
    // No oracle: an address that is nobody's conversation gets the same answer.
    expect(await sentTo(CompanionThreadPage(at("no-such-thread")))).toBe(`/account?next=${encodeURIComponent("/companion/no-such-thread")}&signin=1`);
  });

  it("a visitor browsing without an account goes there too; someone signed in as somebody else finds nothing", async () => {
    const { thread } = await signedInWithThread();
    jar.cookies.set(SESSION_COOKIE, signSession({ uid: crypto.randomUUID(), authenticated: false })!);
    expect(await sentTo(CompanionThreadPage(at(thread)))).toContain("/account?next=");
    jar.cookies.set(SESSION_COOKIE, signSession({ uid: await account(), authenticated: true })!);
    expect(await sentTo(CompanionThreadPage(at(thread)))).toMatch(NOT_FOUND);
  });

  it("someone who signed in from the browser it was started in gets the offer to bring it in, then the conversation", async () => {
    const guest = crypto.randomUUID();
    const character = (await (await api.createCharacter(validCharacter(), `${SESSION_COOKIE}=${signSession({ uid: guest, authenticated: false })}`)).json()).id as string;
    const opened = await openThread(t.db, guest, character, new Date(), { opener: false });
    if (!opened.ok) throw new Error(`no thread: ${opened.error}`);
    const thread = opened.thread_id;
    const userId = await account();
    jar.cookies.set(SESSION_COOKIE, signSession({ uid: userId, authenticated: true })!);
    expect(await sentTo(CompanionThreadPage(at(thread)))).toMatch(NOT_FOUND);

    jar.cookies.set(CLAIM_COOKIE, signClaim({ from: guest, to: userId })!);
    const offer = (path: string) => `/account?next=${encodeURIComponent(path)}`;
    expect(await sentTo(CompanionThreadPage(at(thread)))).toBe(offer(`/companion/${thread}`));
    expect(await sentTo(CompanionMemoryPage(at(thread)))).toBe(offer(`/companion/${thread}/memory`));
    expect(await sentTo(CompanionMessagesPage(at(thread)))).toBe(offer(`/companion/${thread}/messages`));
    // Still no oracle.
    expect(await sentTo(CompanionThreadPage(at("no-such-thread")))).toBe(offer("/companion/no-such-thread"));

    expect(claimedHref(1, `/companion/${thread}`)).toBe(`/companion/${thread}`);
    expect(claimedHref(3)).toBe("/account?claimed=3");
    expect(readFileSync("app/account/page.tsx", "utf8")).toContain("<ClaimCard {...claim} next={next} />");
    expect((await claimIdentity(t.db, guest, userId)).ok).toBe(true);
    await expect(CompanionThreadPage(at(thread))).resolves.toBeTruthy();
    // The offer is spent, so what isn't theirs isn't there: no going round.
    expect(await sentTo(CompanionThreadPage(at("no-such-thread")))).toMatch(NOT_FOUND);
  });

  it("the sign-in card opens on Sign in for them, and says they go straight back", () => {
    expect(signInHref("/notifications")).toBe("/account?next=%2Fnotifications&signin=1");
    const panel = readFileSync("app/account/AccountPanel.tsx", "utf8");
    expect(panel).toContain('useState<"login" | "register">(signIn ? "login" : "register")');
    expect(panel).toContain("Sign in to open that page. You'll go straight back to it.");
    expect(readFileSync("app/account/page.tsx", "utf8")).toContain('signIn={params.signin === "1"}');
  });

  it("an empty inbox says it may only be empty because nobody is signed in", async () => {
    const link = (path: string) => `Have an account? <a href="/account?next=${encodeURIComponent(path)}&amp;signin=1">Sign in</a>.`;
    expect(await render(await NotificationsPage())).toContain(link("/notifications"));
    expect(await render(await MatchesPage({ searchParams: Promise.resolve({}) }))).toContain(link("/matches"));
    const { userId } = await signedInWithThread();
    jar.cookies.set(SESSION_COOKIE, signSession({ uid: userId, authenticated: true })!);
    expect(await render(await NotificationsPage())).not.toContain("Have an account?");
    expect(await render(await MatchesPage({ searchParams: Promise.resolve({}) }))).not.toContain("Have an account?");
  });
});

describe("the names people typed for themselves in Step in", () => {
  it("aren't in the sky, nor in its counts (lib/social/read.ts listedSql, the directory's rule)", async () => {
    const before = await skyCounts(t.db);
    await t.db.query(
      `insert into characters (id, owner_id, name, age, bio, traits, want, dealbreaker, visibility) values ('persona-sky', 'you:somebody', 'Samantha Realname', 30, 'Me.', '[]'::jsonb, 'x', 'y', 'private')`,
    );
    await t.db.query(
      `insert into relationships (character_a, character_b, dates, second_dates, public_dates, public_second_dates, public_last_at, computed_at) values ($1, $2, 1, 0, 1, 0, now(), now())`,
      [HOUSE_PARTNER_ID, "persona-sky"].sort(),
    );
    const sky = await constellation(t.db);
    expect(sky.nodes.some((n) => n.id === HOUSE_PARTNER_ID)).toBe(true);
    expect(JSON.stringify(sky)).not.toContain("Realname");
    expect(sky.edges.some((e) => e.a_id === "persona-sky" || e.b_id === "persona-sky")).toBe(false);
    expect(await skyCounts(t.db)).toEqual(before);
  });
});

describe("a Text button's 18+ question", () => {
  const button = readFileSync("app/companion/TalkButton.tsx", "utf8");

  it("is asked where the tap was, and its yes opens the thread; a refusal there is never a red line with nothing to press", () => {
    expect(button).toContain('data.error === "age_gate" && !saidYes) setStop({ kind: "age" })');
    expect(button).toContain("Before you text {name}: are you 18 or older?");
    expect(button).toMatch(/rememberAdult\(\);\s*void talk\(true\)/);
  });

  it("keeps the answer exactly as the gate does: one place writes the cookie for both", () => {
    expect(button).toContain('from "@/app/rememberAdult"');
    expect(readFileSync("app/AgeGate.tsx", "utf8")).toContain("rememberAdult()");
    expect(readFileSync("app/rememberAdult.ts", "utf8")).toContain("Max-Age=${ADULT_COOKIE_MAX_AGE}; SameSite=Lax");
  });

  it("draws only the button until something stops the tap", () => {
    const html = renderToStaticMarkup(createElement(TalkButton, { characterId: "c1", name: "Teo", label: "Text Teo" }));
    expect(html).toBe('<button type="button" class="button secondary" data-track="companion-open">Text Teo</button>');
  });
});

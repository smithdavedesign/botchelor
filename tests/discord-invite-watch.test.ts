// The site's Discord invite, watched (lib/discord-invite-watch.ts). On 2026-12-29 the invite in the footer turned out to
// have expired, nobody knew since when, and the one made to replace it had 30 days to live. Discord says whether an
// invite works and when it ends to anybody who asks, so the hourly pass asks a few times a day and tells the house.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ALERT_EVERY_HOURS, CHECK_EVERY_HOURS, DISCORD_INVITE_API, inviteAlertLine, inviteCode, inviteStateOf, WARN_DAYS, watchDiscordInvite } from "@/lib/discord-invite-watch";
import { startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;

beforeAll(async () => {
  t = await startTestDb();
});

afterAll(async () => {
  await t.close();
});

beforeEach(async () => {
  await t.reset();
});

const HOOK = "https://hooks.example.test/alerts";
const CODE = "abc123XYZ";
const NOW = new Date("2026-12-29T20:00:00.000Z");
const hours = (n: number) => new Date(NOW.getTime() + n * 60 * 60 * 1000);
const days = (n: number) => hours(n * 24);

const env = (hook: string | null = HOOK, invite: string | null = `https://discord.gg/${CODE}`) => ({
  DISCORD_INVITE_URL: invite ?? undefined,
  REPORT_ALERT_WEBHOOK: hook ?? undefined,
});

/** Discord answering for the invite as told, and the house's webhook taking posts. */
function discord(answer: { status: number; expires_at?: string | null }) {
  const asked: string[] = [];
  const posts: string[] = [];

  // SAFETY: the watch calls fetch with an address and an init and reads status and JSON, which is all this answers.
  const fake = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);

    if (url.startsWith(DISCORD_INVITE_API)) {
      asked.push(url);

      return answer.status === 200 ? Response.json({ code: CODE, expires_at: answer.expires_at ?? null }) : Response.json({ message: "Invite is expired.", code: 50270 }, { status: answer.status });
    }

    if (url === HOOK) {
      posts.push(String(JSON.parse(String(init?.body)).content));

      return new Response("ok");
    }

    throw new Error(`unexpected fetch ${url}`);
  }) as typeof fetch;

  return { fake, asked, posts, answer };
}

describe("what Discord's answer means", () => {
  it("reads an invite as fine, about to end or gone, and a busy Discord as no reading", () => {
    expect(inviteStateOf(200, null, NOW)).toBe("ok");
    expect(inviteStateOf(200, days(30), NOW)).toBe("ok");
    expect(inviteStateOf(200, days(WARN_DAYS), NOW)).toBe("expiring");
    expect(inviteStateOf(200, hours(1), NOW)).toBe("expiring");
    expect(inviteStateOf(200, hours(-1), NOW)).toBe("dead");
    expect(inviteStateOf(404, null, NOW)).toBe("dead");
    expect(inviteStateOf(429, null, NOW)).toBeNull();
    expect(inviteStateOf(503, null, NOW)).toBeNull();
    expect(inviteCode("https://discord.com/invite/abc123XYZ")).toBe("abc123XYZ");
  });

  it("tells the house which invite, when it ends and how to make one that doesn't", () => {
    const soon = inviteAlertLine({ code: CODE, state: "expiring", expires_at: days(3).toISOString() }, NOW);
    const gone = inviteAlertLine({ code: CODE, state: "dead", expires_at: null }, NOW);

    expect(soon).toContain(`discord.gg/${CODE}`);
    expect(soon).toContain("expires on 2027-01-01, in 3 days");
    expect(gone).toContain("no longer works");

    for (const line of [soon, gone]) expect(line).toContain("Expire after: Never");
  });
});

describe("watchDiscordInvite", () => {
  it("does nothing, and asks nobody, when the site shows no invite", async () => {
    const d = discord({ status: 200 });

    expect(await watchDiscordInvite(t.db, env(HOOK, null), d.fake, NOW)).toBeNull();
    expect(await watchDiscordInvite(t.db, env(HOOK, "CHANGE_ME"), d.fake, NOW)).toBeNull();
    expect(d.asked).toEqual([]);
  });

  it("is quiet about an invite that never ends, and asks again only when the reading is old", async () => {
    const d = discord({ status: 200, expires_at: null });

    expect(await watchDiscordInvite(t.db, env(), d.fake, NOW)).toEqual({ code: CODE, state: "ok", expires_at: null, asked: true, alerted: false });
    expect(await watchDiscordInvite(t.db, env(), d.fake, hours(1))).toMatchObject({ state: "ok", asked: false });
    expect(await watchDiscordInvite(t.db, env(), d.fake, hours(CHECK_EVERY_HOURS))).toMatchObject({ state: "ok", asked: true });
    expect(d.asked).toHaveLength(2);
    expect(d.asked[0]).toBe(`${DISCORD_INVITE_API}${CODE}?with_expiration=true`);
    expect(d.posts).toEqual([]);
  });

  it("says once a day that the invite is gone, for as long as it is", async () => {
    const d = discord({ status: 404 });

    expect(await watchDiscordInvite(t.db, env(), d.fake, NOW)).toMatchObject({ state: "dead", asked: true, alerted: true });
    expect(await watchDiscordInvite(t.db, env(), d.fake, hours(1))).toMatchObject({ state: "dead", asked: false, alerted: false });
    expect(await watchDiscordInvite(t.db, env(), d.fake, hours(CHECK_EVERY_HOURS))).toMatchObject({ state: "dead", asked: true, alerted: false });
    expect(d.posts).toHaveLength(1);
    expect(d.posts[0]).toContain(`discord.gg/${CODE}) no longer works`);

    expect(await watchDiscordInvite(t.db, env(), d.fake, hours(ALERT_EVERY_HOURS))).toMatchObject({ state: "dead", alerted: true });
    expect(d.posts).toHaveLength(2);
  });

  it("warns a week before an invite ends, and again at once when it has", async () => {
    const d = discord({ status: 200, expires_at: days(30).toISOString() });

    expect(await watchDiscordInvite(t.db, env(), d.fake, NOW)).toMatchObject({ state: "ok", expires_at: days(30).toISOString(), alerted: false });
    expect(d.posts).toEqual([]);

    const week = days(30 - WARN_DAYS);

    expect(await watchDiscordInvite(t.db, env(), d.fake, week)).toMatchObject({ state: "expiring", alerted: true });
    expect(d.posts[0]).toContain("expires on 2027-01-28, in 7 days");

    // The same day, six hours on: still expiring, and the house has heard today.
    expect(await watchDiscordInvite(t.db, env(), d.fake, new Date(week.getTime() + CHECK_EVERY_HOURS * 60 * 60 * 1000))).toMatchObject({ state: "expiring", alerted: false });

    // Gone before a day has passed: a new state, so it's said now.
    d.answer.status = 404;
    expect(await watchDiscordInvite(t.db, env(), d.fake, new Date(week.getTime() + 2 * CHECK_EVERY_HOURS * 60 * 60 * 1000))).toMatchObject({ state: "dead", alerted: true });
    expect(d.posts).toHaveLength(2);
  });

  it("keeps the last reading when Discord is busy, and asks again on the next pass", async () => {
    const d = discord({ status: 429 });

    await expect(watchDiscordInvite(t.db, env(), d.fake, NOW)).rejects.toThrow("Discord answered 429");
    expect((await t.db.query(`select code from discord_invite_checks`)).rows).toEqual([]);

    d.answer.status = 200;
    expect(await watchDiscordInvite(t.db, env(), d.fake, hours(1))).toMatchObject({ state: "ok", asked: true });
  });

  it("starts again for a new invite, and leaves a line in server_errors when the house has no webhook", async () => {
    const d = discord({ status: 404 });

    expect(await watchDiscordInvite(t.db, env(null), d.fake, NOW)).toMatchObject({ state: "dead", alerted: true });
    expect(d.posts).toEqual([]);

    const errors = (await t.db.query<{ kind: string; message: string }>(`select kind, message from server_errors`)).rows;

    expect(errors).toHaveLength(1);
    expect(errors[0].kind).toBe("discord_invite");
    expect(errors[0].message).toContain("reached nobody");

    d.answer.status = 200;
    expect(await watchDiscordInvite(t.db, env(HOOK, "https://discord.gg/newOne42"), d.fake, hours(1))).toMatchObject({ code: "newOne42", state: "ok", asked: true });
  });
});

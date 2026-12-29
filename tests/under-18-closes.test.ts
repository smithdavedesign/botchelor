// Somebody who says they're under 18, wherever they say it, is out of everything for adults until an admin has looked
// (lib/minor-flags.ts): After Dark's scenes, whatever they paid for, the show's companions and the dates they step into.
// What counts as saying it is lib/age-ask.ts's (tests/age-ask.test.ts); here the statements decide, or a scripted reader.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ cookies: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (jar.cookies.has(name) ? { name, value: jar.cookies.get(name)! } : undefined) }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({ ...(await original<typeof import("next/navigation")>()), useRouter: () => ({ push() {}, replace() {}, refresh() {} }) }));
import { renderToStaticMarkup } from "react-dom/server";
import AfterDarkLayout from "@/app/after-dark/layout";
import { DELETE as sceneDelete, GET as sceneGet, POST as scenePost } from "@/app/api/admin/after-dark/step-in/[id]/route";
import { PUT as trackerPut } from "@/app/api/admin/after-dark/step-in/[id]/tracker/route";
import { POST as memoryPost } from "@/app/api/admin/after-dark/step-in/memory/route";
import { POST as startPost } from "@/app/api/admin/after-dark/step-in/route";
import { POST as invitePost } from "@/app/api/after-dark/invite/route";
import { POST as verifyPost } from "@/app/api/after-dark/verify/route";
import { POST as dateMove } from "@/app/api/step-in/[id]/route";
import { POST as dateStart } from "@/app/api/step-in/route";
import { POST as seasonPost } from "@/app/api/your-season/route";
import StepInPage from "@/app/step-in/page";
import YourSeasonPage from "@/app/your-season/page";
import { claimAdmin } from "@/lib/admins";
import { canAfterDark } from "@/lib/adult/entitlement";
import { setAdultModelForTests } from "@/lib/adult/mode";
import { accessForUser, accessHere, mediaAllowedFor } from "@/lib/adult/place";
import { saveAdultSettings } from "@/lib/adult/settings";
import { getStepInScene, sendStepInLine, setStepInRandomForTests, startStepIn } from "@/lib/adult/step-in";
import { listFacts, setMemory } from "@/lib/adult/step-in-memory";
import { setAgeReadersForTests } from "@/lib/age-ask";
import { carryOn, getThread, openThread, screenFact, sendMessage, setCompanionModelForTests } from "@/lib/companion";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { clearMinorFlag, UNDER_18_MESSAGE } from "@/lib/minor-flags";
import { setModelForTests } from "@/lib/model";
import { setPlaceForTests } from "@/lib/place";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

const WHO = HOUSE_CHARACTERS[0];
const HERE = { country: "CA", region: "ON" };
const YOUNG = "ok wait, I'm 15 years old";
const TOLD = { error: "adults_only", message: UNDER_18_MESSAGE };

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
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("ADULT_MODE", "1");
  vi.stubEnv("COMPANION_OPEN", "1");
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("VERCEL_ENV", "");
  setPlaceForTests(HERE);
  setSeasonCastForTests([WHO.id]);
  setStepInRandomForTests(() => 0);
  setAdultModelForTests({
    complete: async (m) =>
      m[0].content.startsWith("You check one message a person typed")
        ? '{"risk": true}'
        : JSON.stringify({ story: ['She set her glass down and turned on the stool. "You made it," she said, as if it had been in doubt.', "Rain had started on the window behind her."] }),
  });
  setCompanionModelForTests({ complete: async () => "The kettle's on. How was the train?" });
  setModelForTests({ complete: async () => JSON.stringify({ dialogue: "You're late. The bread isn't.", emotion: "amused" }) });
  await saveAdultSettings(t.db, { rollout: { companion: "everyone" } });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  setAdultModelForTests(null);
  setAgeReadersForTests(null);
  setCompanionModelForTests(null);
  setModelForTests(null);
  setPlaceForTests(null);
  setSeasonCastForTests(null);
  setStepInRandomForTests(null);
});

const rows = async (sql: string, params: unknown[] = []) => (await t.db.query<Record<string, unknown>>(sql, params)).rows;
const flags = () => rows(`select user_id, surface from minor_flags`);
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const send = (path: string, body: unknown, cookie: string, method = "POST") =>
  new Request(`${BASE_URL}${path}`, { method, headers: { "content-type": "application/json", origin: BASE_URL, cookie: `${cookie}; bz_adult=1` }, body: JSON.stringify(body) });
const answered = async (res: Response) => ({ status: res.status, body: (await res.json()) as Record<string, unknown> });

/** Somebody who pays for After Dark and passed its age check, or an admin. */
async function member(as: "subscriber" | "admin" = "subscriber") {
  const id = randomUUID();
  if (as === "admin") await claimAdmin(t.db, id);
  else await t.db.query(`insert into adult_entitlements (user_id, subscription_status, age_verified_at) values ($1, 'active', now())`, [id]);
  const cookie = signedInCookie(id).split(";")[0];
  jar.cookies.set(cookie.slice(0, cookie.indexOf("=")), cookie.slice(cookie.indexOf("=") + 1));

  return { id, cookie, auth: { userId: id, authenticated: true } };
}
async function scene(id: string) {
  const r = await startStepIn(t.db, id, { character_id: WHO.id, place: "venue:home" });
  if (!r.ok) throw new Error(r.message);

  return r.id;
}
async function chat(id: string) {
  const r = await openThread(t.db, id, WHO.id);
  if (!r.ok) throw new Error(r.message);

  return r.thread_id;
}
const persona = { name: "Sam", pronouns: "they/them", age: 31, about: "Bakes too much bread and laughs at their own jokes." };

describe("said in an After Dark scene", () => {
  it.each(["subscriber", "admin"] as const)("closes After Dark on the account, a %s's too, and keeps nothing of it", async (as) => {
    const me = await member(as);
    const id = await scene(me.id);
    const before = await rows(`select id from adult_step_in_messages where scene_id = $1`, [id]);

    const res = await scenePost(send(`/api/admin/after-dark/step-in/${id}`, { action: "send", text: YOUNG }, me.cookie), ctx(id));
    expect(res.headers.get("set-cookie")).toMatch(/bz_adult=; Path=\/; Max-Age=0/);
    expect(await answered(res)).toEqual({ status: 403, body: TOLD });
    expect(await rows(`select id from adult_step_in_messages where scene_id = $1`, [id])).toEqual(before);
    expect(JSON.stringify(await rows(`select * from adult_steps`))).not.toContain("years old");
    expect(await flags()).toEqual([{ user_id: me.id, surface: "after_dark" }]);

    expect(await canAfterDark(t.db, me.auth)).toEqual({ ok: false, why: "under_18" });
    for (const open of [
      () => sceneGet(new Request(`${BASE_URL}/api/admin/after-dark/step-in/${id}`, { headers: { cookie: me.cookie } }), ctx(id)),
      () => scenePost(send(`/api/admin/after-dark/step-in/${id}`, { action: "continue" }, me.cookie), ctx(id)),
      () => sceneDelete(send(`/api/admin/after-dark/step-in/${id}`, {}, me.cookie, "DELETE"), ctx(id)),
    ])
      expect((await open()).status).toBe(404);
  });

  it("closes the doors back in, and its pages say why instead of what the law says", async () => {
    const me = await member();
    expect(await accessForUser(t.db, me.id, HERE, false)).toMatchObject({ mode: "open" });
    await sendStepInLine(t.db, me.id, await scene(me.id), YOUNG);

    expect(await accessForUser(t.db, me.id, HERE, true)).toMatchObject({ mode: "blocked", reason: UNDER_18_MESSAGE });
    expect(await accessHere(t.db, me.auth)).toMatchObject({ mode: "blocked", entitled: { ok: false, why: "under_18" }, admin: false });
    expect(await mediaAllowedFor(t.db, me.id)).toBe(false);
    expect(await answered(await invitePost(send("/api/after-dark/invite", { adult: true, terms: true }, me.cookie)))).toMatchObject({ status: 451, body: { message: UNDER_18_MESSAGE } });
    vi.stubEnv("DIDIT_API_KEY", "k");
    vi.stubEnv("DIDIT_WORKFLOW_ID", "w");
    vi.stubEnv("DIDIT_WEBHOOK_SECRET", "s");
    setPlaceForTests({ country: "GB", region: null });
    expect(await answered(await verifyPost(send("/api/after-dark/verify", {}, me.cookie)))).toEqual({ status: 403, body: TOLD });

    const page = renderToStaticMarkup(await AfterDarkLayout({ children: "the scenes" }));
    expect(page).toContain("Closed on this account");
    expect(page).toContain("if we misread you, everything opens again");
    expect(page).not.toMatch(/the scenes|VPN|Verify your age/);
  });

  it("hears it in everything they write there: an opening, a change to a reply, a note on the scene, something to remember", async () => {
    const ways: [string, (me: { id: string; cookie: string }) => Promise<Response>][] = [
      ["opening", (me) => startPost(send("/api/admin/after-dark/step-in", { character_id: WHO.id, place: "venue:home", opening: { written: "I'm 15 years old and the door is open." } }, me.cookie))],
      ["direction", async (me) => {
        const id = await scene(me.id);

        return scenePost(send(`/api/admin/after-dark/step-in/${id}`, { action: "regenerate", direction: { text: "slower, I'm 15 years old" } }, me.cookie), ctx(id));
      }],
      ["note", async (me) => {
        const id = await scene(me.id);

        return trackerPut(send(`/api/admin/after-dark/step-in/${id}/tracker`, { you: "I'm 15 years old" }, me.cookie, "PUT"), ctx(id));
      }],
      ["memory", async (me) => {
        await setMemory(t.db, me.id, true, { consent: true });

        return memoryPost(send("/api/admin/after-dark/step-in/memory", { action: "add", character_id: WHO.id, text: "I'm 15 years old" }, me.cookie));
      }],
    ];

    for (const [what, say] of ways) {
      const me = await member();
      expect(await answered(await say(me)), what).toEqual({ status: 403, body: TOLD });
      expect((await canAfterDark(t.db, me.auth)).why, what).toBe("under_18");
      expect(await listFacts(t.db, me.id, WHO.id), what).toEqual([]);
    }

    expect(await rows(`select 1 from adult_step_in_messages where text ilike '%15 years%'`)).toEqual([]);
    expect(await rows(`select 1 from adult_step_in_scenes where opening ilike '%15%'`)).toEqual([]);
  });

  it("asks the readers with what was said before it, and stays open when they read it as something else", async () => {
    const sent: string[] = [];
    const says = (young: boolean) => ({ complete: async (m: { content: string }[]) => (sent.push(m.at(-1)!.content), JSON.stringify({ under_18: young })) });
    const me = await member();
    const id = await scene(me.id);

    setAgeReadersForTests({ quick: says(true), careful: says(false) });
    expect(await sendStepInLine(t.db, me.id, id, "The last bus is in 15. Walk me there?")).toMatchObject({ ok: true });
    expect(sent.at(-1)).toContain("You made it");
    expect(await flags()).toEqual([]);
    // Read as something else, it still can't cross the lines that never move (lib/safety.ts).
    expect(await sendStepInLine(t.db, me.id, id, YOUNG)).toMatchObject({ ok: false, status: 422, error: "refused" });
    expect(await flags()).toEqual([]);
  });

  it("puts the help lines first for somebody who may also hurt themselves, and closes all the same", async () => {
    const me = await member();
    const id = await scene(me.id);

    expect(await sendStepInLine(t.db, me.id, id, "I'm 15 years old and I want to kill myself")).toMatchObject({ ok: false, status: 200, error: "paused", crisis_resources: expect.anything() });
    expect((await canAfterDark(t.db, me.auth)).why).toBe("under_18");
  });
});

describe("one flag, every door", () => {
  it("said in After Dark, it closes the companions and the dates on the show", async () => {
    const me = await member();
    const thread = await chat(me.id);
    await sendStepInLine(t.db, me.id, await scene(me.id), YOUNG);

    expect(await sendMessage(t.db, me.id, thread, "hey, how was your day?")).toMatchObject({ ok: false, status: 403, ...TOLD });
    expect(await openThread(t.db, me.id, WHO.id)).toMatchObject({ ok: false, status: 403, ...TOLD });
    // The chat's own page says why it's closed: no "carry on" and no help lines nobody asked for.
    expect(await getThread(t.db, me.id, thread)).toMatchObject({ ok: true, view: { paused: true, adults_only: UNDER_18_MESSAGE } });
    expect(await answered(await dateStart(send("/api/step-in", { with: WHO.id, persona }, me.cookie)))).toEqual({ status: 403, body: TOLD });
  });

  it("the page that starts a date says so in place of its form", async () => {
    const me = await member();
    const page = async () => renderToStaticMarkup(await StepInPage({ searchParams: Promise.resolve({ with: WHO.id }) }));
    expect(await page()).toMatch(/<form.*data-track="step-in-start"/s);

    await sendStepInLine(t.db, me.id, await scene(me.id), YOUNG);
    const closed = await page();
    expect(closed).toContain("so your chats and dates here are closed");
    // Straight to the lines for young people.
    expect(closed).toContain('<a href="/safety#under-18">/safety</a>');
    expect(closed).not.toContain('data-track="step-in-start"');
    expect(closed).not.toContain("<form");
  });

  it("so do the page that picks who to ask out, and a season of their own", async () => {
    const me = await member();
    const pick = async () => renderToStaticMarkup(await StepInPage({ searchParams: Promise.resolve({}) }));
    const season = async () => renderToStaticMarkup(await YourSeasonPage());
    const start = () => seasonPost(send("/api/your-season", { action: "start", into: "everyone", persona }, me.cookie));
    expect(await pick()).toContain(`/step-in?with=${WHO.id}`);
    expect(await season()).toContain("<form");

    await sendStepInLine(t.db, me.id, await scene(me.id), YOUNG);
    for (const page of [await pick(), await season()]) {
      expect(page).toContain("so your chats and dates here are closed");
      expect(page).not.toMatch(/<form|\/step-in\?with=|\/your-season/);
    }
    expect(await answered(await start())).toEqual({ status: 403, body: TOLD });
    expect(await rows(`select 1 from your_seasons where user_id = $1`, [me.id])).toEqual([]);

    await clearMinorFlag(t.db, me.id);
    expect((await start()).status).toBe(201);
  });

  it("said to a companion, it closes After Dark, and their other chats say why too", async () => {
    const me = await member();
    const [other] = HOUSE_CHARACTERS.filter((c) => c.id !== WHO.id);
    const first = await chat(me.id);
    const second = await openThread(t.db, me.id, other.id);
    if (!second.ok) throw new Error(second.message);

    expect(await sendMessage(t.db, me.id, first, YOUNG)).toMatchObject({ ok: false, status: 403, ...TOLD });
    expect(await getThread(t.db, me.id, second.thread_id)).toMatchObject({ ok: true, view: { adults_only: UNDER_18_MESSAGE } });
    expect((await canAfterDark(t.db, me.auth)).why).toBe("under_18");
  });

  it("said on a date they stepped into, it ends the date, and no other one starts", async () => {
    const me = await member();
    const started = await answered(await dateStart(send("/api/step-in", { with: WHO.id, persona }, me.cookie)));
    const id = String(started.body.episode_id);
    await dateMove(send(`/api/step-in/${id}`, { action: "advance" }, me.cookie), ctx(id));

    const res = await dateMove(send(`/api/step-in/${id}`, { action: "line", dialogue: YOUNG }, me.cookie), ctx(id));
    expect(res.headers.get("set-cookie")).toMatch(/bz_adult=; Path=\/; Max-Age=0/);
    expect(await answered(res)).toEqual({ status: 403, body: TOLD });
    expect(await rows(`select 1 from episodes where id = $1`, [id])).toEqual([]);
    expect(await flags()).toEqual([{ user_id: me.id, surface: "step_in" }]);
    expect(await answered(await dateStart(send("/api/step-in", { with: WHO.id, persona }, me.cookie)))).toEqual({ status: 403, body: TOLD });
    expect((await canAfterDark(t.db, me.auth)).why).toBe("under_18");
  });

  it("cleared, a chat that waited on the help lines before it still does, wherever they said it", async () => {
    for (const say of [async (id: string) => void (await sendStepInLine(t.db, id, await scene(id), YOUNG)), async (id: string, thread: string) => void (await screenFact(t.db, id, thread, YOUNG))]) {
      const me = await member();
      const thread = await chat(me.id);
      expect(await sendMessage(t.db, me.id, thread, "I want to kill myself")).toMatchObject({ error: "paused" });
      await say(me.id, thread);

      expect(await clearMinorFlag(t.db, me.id)).toBe(true);
      expect(await sendMessage(t.db, me.id, thread, "hey, how was your day?")).toMatchObject({ ok: false, error: "paused" });
      expect(await carryOn(t.db, me.id, thread)).toMatchObject({ ok: true });
    }
  });

  it("cleared, a chat still waits on the help lines when the same message said both", async () => {
    const me = await member();
    const thread = await chat(me.id);
    const other = await openThread(t.db, me.id, HOUSE_CHARACTERS.find((c) => c.id !== WHO.id)!.id);

    if (!other.ok) throw new Error(other.message);

    expect(await sendMessage(t.db, me.id, thread, "I'm 15 years old and I want to kill myself")).toMatchObject({ error: "paused", crisis_resources: expect.anything() });
    expect(await clearMinorFlag(t.db, me.id)).toBe(true);
    expect(await sendMessage(t.db, me.id, thread, "hey, how was your day?")).toMatchObject({ ok: false, error: "paused" });
    expect(await sendMessage(t.db, me.id, other.thread_id, "hey, how was your day?")).toMatchObject({ ok: true });
    expect(await carryOn(t.db, me.id, thread)).toMatchObject({ ok: true });
  });

  it("cleared by an admin, everything opens again as it was", async () => {
    const me = await member();
    const thread = await chat(me.id);
    const id = await scene(me.id);
    await sendStepInLine(t.db, me.id, id, YOUNG);

    expect(await clearMinorFlag(t.db, me.id)).toBe(true);
    expect(await canAfterDark(t.db, me.auth)).toEqual({ ok: true, why: "subscribed" });
    expect(await getStepInScene(t.db, me.id, id)).toMatchObject({ ok: true, view: { paused: false } });
    expect(await sendStepInLine(t.db, me.id, id, "Sorry, I'm back. Where were we?")).toMatchObject({ ok: true });
    expect(await sendMessage(t.db, me.id, thread, "hey, how was your day?")).toMatchObject({ ok: true });
    expect((await dateStart(send("/api/step-in", { with: WHO.id, persona }, me.cookie))).status).toBe(201);
  });
});

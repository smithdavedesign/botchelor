// Dear Botchelor (lib/advice.ts, app/dear-botchelor, 2026-12-11): a viewer's dating dilemma, three takes from the cast,
// a vote for the best one. The ask (who may send it, what's refused, the crisis notice instead of a queue), the admin's
// Answer and Publish (nothing goes up by itself, no take that fails the show's checks), the vote, and the pages.
import { randomUUID } from "node:crypto";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

const visitor = vi.hoisted(() => ({ locale: "en" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "bz_lang" ? { name, value: visitor.locale } : undefined), has: () => false, getAll: () => [] }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
  usePathname: () => "/dear-botchelor",
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));

import { GET as adminGet, POST as adminPost } from "@/app/api/admin/advice/route";
import { POST as ask } from "@/app/api/advice/route";
import { POST as vote } from "@/app/api/advice/vote/route";
import { GET as card } from "@/app/api/og/advice/[slug]/route";
import AdviceQuestionPage from "@/app/dear-botchelor/[slug]/page";
import DearBotchelorPage from "@/app/dear-botchelor/page";
import { hubLinks } from "@/app/characters/[id]/CharacterHub";
import {
  ADVICE_CHAIRS,
  ADVICE_PATH,
  ADVICE_PER_DAY,
  ADVICE_STARTERS,
  adviceBySlug,
  adviceChairOf,
  adviceChairs,
  adviceQueue,
  adviceSitemap,
  adviceSlug,
  adviceTakeOk,
  adviceTextHref,
  answerAdvice,
  askAdvice,
  checkAdviceQuestion,
  decideAdvice,
  publishedAdvice,
} from "@/lib/advice";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { tFor } from "@/lib/i18n/server";
import { PUBLIC_PATHS } from "@/lib/site";
import { isUngatedPath } from "@/proxy";
import { BASE_URL, jsonRequest, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

const PW = ["pw", "for", "advice", "tests"].join("-");
beforeEach(async () => {
  await t.reset();
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("FRONTIER_PASSWORD", PW);
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const QUESTION = "We matched three weeks ago and text every day, but every time I suggest meeting she changes the subject. Do I keep going?";
const post = (body: unknown, headers: Record<string, string> = {}) => {
  const req = jsonRequest("/api/advice", body);
  for (const [k, v] of Object.entries(headers)) req.headers.set(k, v);
  return ask(req);
};
const admin = (method: "GET" | "POST", body?: unknown, key = PW) =>
  (method === "GET" ? adminGet : adminPost)(
    new Request(`${BASE_URL}/api/admin/advice`, { method, headers: { "content-type": "application/json", "x-frontier-key": key }, ...(body ? { body: JSON.stringify(body) } : {}) }),
  );
/** A model that answers for whoever the prompt seats, with `say` as each one's take. */
const modelSaying = (say: (id: string) => string) => ({
  complete: vi.fn(async (messages: { role: string; content: string }[]) => {
    const ids = [...messages[1].content.matchAll(/^(house-[a-z]+) = /gm)].map((m) => m[1]);
    return JSON.stringify({ answers: ids.map((who) => ({ who, text: say(who) })) });
  }),
});
const GOOD_TAKE = "Ask once, plainly, for a day and a place. If the answer is another change of subject, you have your answer, and it cost you one text.";
const render = async (el: Promise<ReactElement>) => renderToStaticMarkup(await el);
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&[#\w]+;/g, " ").replace(/\s+/g, " ");

describe("the three chairs", () => {
  it("seats one of the house cast in each chair, three different people, the same for the same question", () => {
    for (const id of ["a", "b", "c", "d", "e"]) {
      const chairs = adviceChairs(id);
      expect(chairs.map((c) => c.chair)).toEqual([...ADVICE_CHAIRS]);
      expect(new Set(chairs.map((c) => c.who.id)).size).toBe(3);
      expect(adviceChairs(id).map((c) => c.who.id)).toEqual(chairs.map((c) => c.who.id));
      for (const c of chairs) expect(adviceChairOf(c.who.id)).toBe(c.chair);
    }
  });

  it("moves on with each go, and gives whoever was asked for their own chair", () => {
    expect(adviceChairs("q", 1).map((c) => c.who.id)).not.toEqual(adviceChairs("q", 0).map((c) => c.who.id));
    expect(adviceChairs("q", 0, "house-orin").find((c) => c.chair === "blunt")?.who.id).toBe("house-orin");
    expect(adviceChairOf("nobody")).toBeNull();
  });

  it("the crew's opening questions are answered by the right chairs, in takes that pass the show's own checks", () => {
    expect(ADVICE_STARTERS.length).toBeGreaterThanOrEqual(3);
    for (const s of ADVICE_STARTERS) {
      expect(checkAdviceQuestion(s.question), s.slug).toMatchObject({ ok: true });
      expect(s.answers.map((a) => a.chair)).toEqual([...ADVICE_CHAIRS]);
      for (const a of s.answers) {
        expect(adviceChairOf(a.who), `${s.slug} ${a.who}`).toBe(a.chair);
        expect(adviceTakeOk(a.text), `${s.slug} ${a.who}`).toBe(true);
      }
    }
    expect(new Set(ADVICE_STARTERS.map((s) => s.slug)).size).toBe(ADVICE_STARTERS.length);
  });
});

describe("asking", () => {
  it("keeps the words and nothing else", async () => {
    expect((await post({ question: `  ${QUESTION}  `, for: "house-orin" })).status).toBe(201);
    const [row] = (await t.db.query<Record<string, unknown>>(`select * from advice_questions`)).rows;
    expect(row).toMatchObject({ question: QUESTION, asked_for: "house-orin", status: "new", answers: null, slug: null });
    expect(Object.keys(row).sort()).toEqual(["answered_at", "answers", "asked_for", "attempts", "created_at", "id", "published_at", "question", "slug", "status"]);
  });

  it("refuses what the cast can't answer: too short, contact details, someone under 18", async () => {
    expect((await post({ question: "help" })).status).toBe(422);
    expect((await post({ question: `${QUESTION} Email me at someone@example.test` })).status).toBe(422);
    expect((await post({ question: `${QUESTION} Her number is 415 555 0100 22` })).status).toBe(422);
    expect(checkAdviceQuestion("I'm 15 and my boyfriend won't text me back, what should I do about it?").ok).toBe(false);
    expect(checkAdviceQuestion("x".repeat(401)).ok).toBe(false);
    expect((await t.db.query(`select 1 from advice_questions`)).rows).toHaveLength(0);
  });

  it("is for people: a bot is turned away, a script that fills the hidden box is told ok and dropped", async () => {
    expect((await post({ question: QUESTION }, { "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.0)" })).status).toBe(403);
    expect((await post({ question: QUESTION, website: "https://spam.test" })).status).toBe(201);
    expect((await t.db.query(`select 1 from advice_questions`)).rows).toHaveLength(0);
  });

  it("shows the crisis resources and queues nothing when the words read as someone in danger", async () => {
    const res = await post({ question: "She left and I want to kill myself, I don't see the point of anything any more." });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { queued: boolean; crisis_resources?: { lines: unknown[] } };
    expect(body.queued).toBe(false);
    expect(body.crisis_resources?.lines.length).toBeGreaterThan(0);
    expect((await t.db.query(`select 1 from advice_questions`)).rows).toHaveLength(0);
  });

  it("stops taking questions once the day's are used up", async () => {
    for (let i = 0; i < ADVICE_PER_DAY; i++) expect(await askAdvice(t.db, { question: `${QUESTION} ${i}` })).toEqual({ ok: true });
    expect(await askAdvice(t.db, { question: QUESTION })).toEqual({ ok: false, reason: "full" });
    expect((await post({ question: QUESTION })).status).toBe(429);
  });
});

describe("the admin's Answer and Publish", () => {
  const queued = async () => {
    await askAdvice(t.db, { question: QUESTION });
    return (await adviceQueue(t.db))[0].id;
  };

  it("needs the admin", async () => {
    expect((await admin("GET", undefined, "wrong")).status).toBe(403);
    expect((await admin("POST", { id: "x", action: "publish" }, "wrong")).status).toBe(403);
  });

  it("writes three takes with one call, and publishes only once answered", async () => {
    const id = await queued();
    expect(await decideAdvice(t.db, id, "publish")).toMatchObject({ ok: false, error: "not_answered" });
    const model = modelSaying(() => `"${GOOD_TAKE}"`);
    expect(await answerAdvice(t.db, id, { model: model as never })).toEqual({ ok: true, takes: 3 });
    expect(model.complete).toHaveBeenCalledTimes(1);
    const [item] = await adviceQueue(t.db);
    expect(item).toMatchObject({ status: "answered", attempts: 1, path: null });
    expect(item.takes.map((x) => x.chair)).toEqual([...ADVICE_CHAIRS]);
    expect(item.takes.every((x) => x.text === GOOD_TAKE)).toBe(true);
    // Not up yet: nothing is published by itself.
    expect((await publishedAdvice(t.db)).map((q) => q.from)).not.toContain("viewer");

    const res = await admin("POST", { id, action: "publish" });
    expect(res.status).toBe(200);
    const { questions } = (await res.json()) as { questions: { path: string }[] };
    expect(questions[0].path).toMatch(/^\/dear-botchelor\/we-matched-three-weeks-ago-and-text-every-[a-z0-9]{6}$/);
    const page = await adviceBySlug(t.db, questions[0].path.split("/").pop()!);
    expect(page).toMatchObject({ question: QUESTION, from: "viewer", votes: 0, my_pick: null });
    expect((await publishedAdvice(t.db))[0].id).toBe(id);
    expect((await adviceSitemap(t.db)).map((x) => x.path)).toContain(questions[0].path);

    // Taken down: the page is gone, the answers stay for another look.
    await decideAdvice(t.db, id, "unpublish");
    expect(await adviceBySlug(t.db, page!.slug)).toBeNull();
    expect((await adviceQueue(t.db))[0]).toMatchObject({ status: "answered", path: null });
  });

  it("keeps nothing when a take fails the show's checks, claims a qualification or isn't JSON", async () => {
    const id = await queued();
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await answerAdvice(t.db, id, { model: modelSaying((who) => (adviceChairOf(who) === "funny" ? "Too short." : GOOD_TAKE)) as never })).toMatchObject({ ok: false, error: "try_again" });
    expect(await answerAdvice(t.db, id, { model: modelSaying(() => `As a licensed therapist, I can tell you this. ${GOOD_TAKE}`) as never })).toMatchObject({ ok: false, error: "try_again" });
    expect(await answerAdvice(t.db, id, { model: { complete: async () => "Sure! Here are three answers." } as never })).toMatchObject({ ok: false, error: "try_again" });
    expect((await adviceQueue(t.db))[0]).toMatchObject({ status: "new", attempts: 3, takes: [] });
    // With no model set up (the test harness), the admin is told so.
    const r = await admin("POST", { id, action: "answer" });
    expect([r.status, ((await r.json()) as { error: string }).error]).toEqual([409, "no_model"]);
  });

  it("an edit is checked again and clears the old answers; a decline never shows", async () => {
    const id = await queued();
    await answerAdvice(t.db, id, { model: modelSaying(() => GOOD_TAKE) as never });
    expect(await decideAdvice(t.db, id, "edit", { question: "short" })).toMatchObject({ ok: false, error: "invalid_question" });
    const trimmed = "We text every day, but each time I suggest meeting she changes the subject. Do I keep going?";
    expect(await decideAdvice(t.db, id, "edit", { question: trimmed })).toMatchObject({ ok: true });
    expect((await adviceQueue(t.db))[0]).toMatchObject({ question: trimmed, status: "new", takes: [] });
    await decideAdvice(t.db, id, "decline");
    expect(await decideAdvice(t.db, id, "publish")).toMatchObject({ ok: false, error: "not_answered" });
    expect(adviceSlug("Is it OK to text first?", "ab12-cd34")).toBe("is-it-ok-to-text-first-ab12cd");
  });
});

describe("the vote", () => {
  const slug = ADVICE_STARTERS[0].slug;
  const A = randomUUID();
  const B = randomUUID();
  const cast = (cookie: string, pick: string, s = slug) => vote(jsonRequest("/api/advice/vote", { slug: s, pick }, { cookie }));

  it("is one a person a question, changeable, and only for someone who answered it", async () => {
    const a = signedInCookie(A);
    const b = signedInCookie(B);
    const [first, second] = ADVICE_STARTERS[0].answers.map((x) => x.who);
    expect((await cast(a, first)).status).toBe(201);
    expect((await cast(b, first)).status).toBe(201);
    const res = await cast(a, second);
    expect(((await res.json()) as { counts: Record<string, number> }).counts).toMatchObject({ [first]: 1, [second]: 1 });
    expect((await t.db.query(`select 1 from advice_votes`)).rows).toHaveLength(2);
    expect((await cast(a, "house-wally")).status).toBe(400);
    expect((await cast(a, first, "no-such-question")).status).toBe(404);
    const page = await adviceBySlug(t.db, slug, A);
    expect(page).toMatchObject({ votes: 2, my_pick: second });
  });
});

describe("the pages", () => {
  it("is a public page: listed, outside the 18+ gate, with the crew's questions up from day one", async () => {
    expect(PUBLIC_PATHS).toContain(ADVICE_PATH);
    expect(isUngatedPath(ADVICE_PATH)).toBe(true);
    expect(isUngatedPath(`${ADVICE_PATH}/${ADVICE_STARTERS[0].slug}`)).toBe(true);
    const html = await render(DearBotchelorPage({ searchParams: Promise.resolve({}) }));
    for (const s of ADVICE_STARTERS) expect(html).toContain(`${ADVICE_PATH}/${s.slug}`);
    expect(html).toContain('name="question"');
    expect(text(html)).toMatch(/not counselling/);
  });

  it("one character's page keeps their answers and asks for them by name", async () => {
    const html = await render(DearBotchelorPage({ searchParams: Promise.resolve({ by: "house-orin" }) }));
    const theirs = ADVICE_STARTERS.filter((s) => s.answers.some((a) => a.who === "house-orin"));
    expect(theirs.length).toBeGreaterThan(0);
    for (const s of ADVICE_STARTERS) expect(html.includes(`${ADVICE_PATH}/${s.slug}`), s.slug).toBe(theirs.includes(s));
    expect(text(html)).toMatch(/Ask Orin/);
    expect(hubLinks({ id: "house-orin", text: null, studio: false, looks: false, swipe: false, date: false, gallery: false, map: false, advice: true })).toEqual([{ key: "advice", href: "/dear-botchelor?by=house-orin" }]);
  });

  it("a question's page shows the three takes, a vote each, and the way to text whoever gave it", async () => {
    const s = ADVICE_STARTERS[0];
    const html = await render(AdviceQuestionPage({ params: Promise.resolve({ slug: s.slug }), searchParams: Promise.resolve({}) }));
    expect(text(html)).toContain(s.question.slice(0, 40));
    for (const a of s.answers) {
      const c = HOUSE_CHARACTERS.find((x) => x.id === a.who)!;
      expect(html).toContain(c.name);
      expect(html).toContain(adviceTextHref(a.who).replace(/&/g, "&amp;"));
    }
    expect(text(html)).toMatch(/Asked by the crew/);
    expect((html.match(/data-track="advice-vote"/g) ?? []).length).toBe(3);
    await expect(render(AdviceQuestionPage({ params: Promise.resolve({ slug: "nope" }), searchParams: Promise.resolve({}) }))).rejects.toThrow("NOT_FOUND");
  });

  it("says who gave each take in the reader's language", async () => {
    visitor.locale = "es";
    onTestFinished(() => void (visitor.locale = "en"));
    const s = ADVICE_STARTERS[0];
    const html = await render(AdviceQuestionPage({ params: Promise.resolve({ slug: s.slug }), searchParams: Promise.resolve({}) }));

    for (const { who } of s.answers) {
      const { archetype } = HOUSE_CHARACTERS.find((c) => c.id === who)!;
      expect(html).toContain(` · ${tFor("es")(archetype)}`);
      expect(html).not.toContain(archetype);
    }
  });

  it("the share card is a picture for a published question and a 404 for anything else", async () => {
    const ok = await card(new Request(`${BASE_URL}/api/og/advice/${ADVICE_STARTERS[0].slug}?who=house-orin`), { params: Promise.resolve({ slug: ADVICE_STARTERS[0].slug }) });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toMatch(/^image\/png/);
    expect((await card(new Request(`${BASE_URL}/api/og/advice/nope`), { params: Promise.resolve({ slug: "nope" }) })).status).toBe(404);
  });
});

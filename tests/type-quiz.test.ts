// "What's your type?" (lib/type-quiz.ts, app/quiz, 2026-12-11): the quiz's rules (everyone in the cast can come out,
// nobody takes it over, the same answers always name the same one), its links, the two pages and the result's card.
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, onTestFinished, vi } from "vitest";

const visitor = vi.hoisted(() => ({ locale: "en" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "bz_lang" ? { name, value: visitor.locale } : undefined), has: () => false, getAll: () => [] }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));

import { GET as cardRoute } from "@/app/api/og/quiz/[id]/route";
import TypeQuizPage from "@/app/quiz/page";
import TypeQuizResultPage, { generateMetadata as resultMetadata } from "@/app/quiz/result/page";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { tFor } from "@/lib/i18n/server";
import { PUBLIC_PATHS } from "@/lib/site";
import { INTO, readTypeAnswers, TYPE_QUIZ, TYPE_QUIZ_PATH, typeQuizCast, typeQuizQuery, typeQuizResultHref, typeQuizTextHref, typeResult, type Into } from "@/lib/type-quiz";
import { BASE_URL } from "./helpers";

const N = TYPE_QUIZ.length;
const every = (into: Into) => {
  const counts = new Map<string, number>();
  for (let x = 0; x < 4 ** N; x++) {
    const picks = Array.from({ length: N }, (_, i) => Math.floor(x / 4 ** i) % 4);
    const id = typeResult({ into, picks }).match.id;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
};

describe("the quiz's rules", () => {
  it("covers the whole house cast, each side of it non-empty", () => {
    expect(typeQuizCast().map((c) => c.id)).toEqual(HOUSE_CHARACTERS.map((c) => c.id));
    expect(typeQuizCast("men").length).toBeGreaterThan(3);
    expect(typeQuizCast("women").length).toBeGreaterThan(3);
    expect(typeQuizCast("men").length + typeQuizCast("women").length).toBeLessThanOrEqual(typeQuizCast().length);
  });

  it("can name every one of them, and no one takes it over", () => {
    for (const into of INTO) {
      const counts = every(into);
      const cast = typeQuizCast(into);
      for (const c of cast) expect(counts.get(c.id) ?? 0, `${into}: ${c.id} is somebody's type`).toBeGreaterThan(0);
      // Nobody is more than about a third of all the ways to answer.
      expect(Math.max(...counts.values()) / 4 ** N, into).toBeLessThan(0.35);
    }
  }, 60_000);

  it("gives the same answers the same character, with three reasons from the taker's own answers and a runner-up", () => {
    const answers = { into: "anyone" as const, picks: [2, 3, 2, 1, 0, 1, 1, 0] };
    const r = typeResult(answers);
    expect(typeResult(answers).match.id).toBe(r.match.id);
    expect(r.because).toHaveLength(3);
    for (const b of r.because) {
      const q = TYPE_QUIZ.findIndex((x) => x.ask === b.ask);
      expect(TYPE_QUIZ[q].options[answers.picks[q]].label).toBe(b.label);
    }
    expect(r.runnerUp && r.runnerUp.id).not.toBe(r.match.id);
    expect(r.score).toBeGreaterThanOrEqual(60);
    expect(r.score).toBeLessThanOrEqual(99);
    // Asked for men, a man; for women, a woman.
    expect(typeResult({ ...answers, into: "men" }).match.pronouns).toBe("he/him");
    expect(typeResult({ ...answers, into: "women" }).match.pronouns).toBe("she/her");
  });

  it("reads answers from a link or from the form, and nothing else", () => {
    const answers = { into: "men" as const, picks: [0, 1, 2, 3, 0, 1, 2, 3] };
    expect(typeQuizQuery(answers)).toBe("into=men&a=12341234");
    expect(readTypeAnswers(Object.fromEntries(new URLSearchParams(typeQuizQuery(answers))))).toEqual(answers);
    expect(readTypeAnswers(Object.fromEntries(TYPE_QUIZ.map((_, i) => [`q${i + 1}`, "2"])))).toEqual({ into: "anyone", picks: TYPE_QUIZ.map(() => 1) });
    for (const bad of [{}, { a: "1234" }, { a: "123412345" }, { a: "12341235" }, { a: "abcdefgh" }, { q1: "1" }]) expect(readTypeAnswers(bad)).toBeNull();
    expect(readTypeAnswers({ a: "11111111", into: "robots" })?.into).toBe("anyone");
    expect(typeQuizResultHref({ into: "anyone", picks: TYPE_QUIZ.map(() => 0) })).toBe("/quiz/result?a=11111111");
    expect(typeQuizTextHref("house-teo")).toBe("/characters/house-teo?utm_source=quiz&utm_medium=tool&text=1");
  });
});

describe("the quiz's pages", () => {
  it("is a plain form: a radio per answer, sent to the result's address", async () => {
    const html = renderToStaticMarkup((await TypeQuizPage()) as ReactElement);
    expect(html).toMatch(/<form [^>]*action="\/quiz\/result"[^>]*method="get"/);
    expect(html.match(/type="radio"/g)).toHaveLength(INTO.length + N * 4);
    for (let i = 1; i <= N; i++) expect(html).toContain(`name="q${i}"`);
    expect(PUBLIC_PATHS).toContain(TYPE_QUIZ_PATH);
  });

  it("shows who came out, why, and the ways on, and never a dealbreaker", async () => {
    const answers = { into: "anyone" as const, picks: [0, 1, 0, 2, 1, 2, 0, 3] };
    const { match } = typeResult(answers);
    const searchParams = Promise.resolve(Object.fromEntries(new URLSearchParams(typeQuizQuery(answers))));
    const html = renderToStaticMarkup((await TypeQuizResultPage({ searchParams })) as ReactElement).replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
    expect(html).toContain(match.name);
    expect(html).toContain(match.want);
    expect(html).not.toContain(match.dealbreaker);
    for (const c of HOUSE_CHARACTERS) expect(html).not.toContain(c.dealbreaker);
    expect(html).toContain(`href="${typeQuizTextHref(match.id)}"`);
    expect(html).toContain(`href="/characters/${match.id}#dates"`);
    const meta = await resultMetadata({ searchParams });
    expect(meta.robots).toEqual({ index: false, follow: true });
    expect(JSON.stringify(meta.openGraph)).toContain(`/api/og/quiz/${match.id}`);
  });

  it.each([
    ["es", "Coqueteo sin miedo", ", adicción a la adrenalina."],
    ["de", "Der Flirtprofi", ", Der Adrenalinjunkie."],
  ] as const)("says in %s who came out, and who came close", async (locale, type, close) => {
    visitor.locale = locale;
    onTestFinished(() => void (visitor.locale = "en"));
    const answers = { into: "anyone" as const, picks: [0, 0, 0, 0, 0, 0, 0, 0] };
    const { match } = typeResult(answers);
    const searchParams = Promise.resolve(Object.fromEntries(new URLSearchParams(typeQuizQuery(answers))));
    const html = renderToStaticMarkup((await TypeQuizResultPage({ searchParams })) as ReactElement);

    expect(html).toContain(`${type}, ${match.age}`);
    expect(html).toContain(tFor(locale)(match.bio));
    expect(html).toContain(close);
    expect(html).not.toContain(match.archetype);
  });

  it("sends a link with no answers back to the quiz", async () => {
    await expect(TypeQuizResultPage({ searchParams: Promise.resolve({ a: "12" }) })).rejects.toThrow("redirect:/quiz");
  });

  it("draws a card for a cast member and for nobody else", async () => {
    const card = (id: string) => cardRoute(new Request(`${BASE_URL}/api/og/quiz/${id}`), { params: Promise.resolve({ id }) });
    const res = await card("house-rafe");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect((await card("someone-else")).status).toBe(404);
  }, 60_000);
});

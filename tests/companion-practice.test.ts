// Practise a language with a companion (lib/companion-practice.ts): the setting is the plan's to turn on, the prompt asks
// for the language, the level and a note, the note is kept as its own message, and the page that explains it renders.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: (work: () => Promise<unknown>) => void work().catch(() => undefined) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));

import { POST as openRoute } from "@/app/api/companion/route";
import { POST as threadRoute } from "@/app/api/companion/[id]/route";
import LanguagePracticePage from "@/app/language-practice/page";
import { getThread, setCompanionModelForTests, setPractice } from "@/lib/companion";
import { isPracticeNote, PRACTICE_LANG_CODES, PRACTICE_MARK, practiceLines, practiceNoteText, practiceOf } from "@/lib/companion-practice";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

const [CAST] = HOUSE_CHARACTERS;
let prompts: string[] = [];
let answer: string[] = ["Tell me more."];

beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("COMPANION_OPEN", "1");
  prompts = [];
  answer = ["Tell me more."];
  setCompanionModelForTests({
    async complete(messages) {
      const system = String(messages[0]?.content ?? "");
      if (system.startsWith("You check one message")) return `{"risk": false}`;
      if (system.startsWith("You are ")) {
        prompts.push(system);
        return JSON.stringify({ messages: answer });
      }
      return "{}";
    },
  });
});
afterEach(() => {
  setCompanionModelForTests(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const person = () => {
  const id = crypto.randomUUID();
  return { id, cookie: `${signedInCookie(id)}; bz_adult=1` };
};
const post = (path: string, body: unknown, cookie: string) => new Request(BASE_URL + path, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) });
async function openThread(cookie: string): Promise<string> {
  const res = await openRoute(post("/api/companion", { character_id: CAST.id }, cookie));
  expect(res.status).toBeLessThan(300);
  return ((await res.json()) as { thread_id: string }).thread_id;
}
const act = async (threadId: string, body: unknown, cookie: string) => {
  const res = await threadRoute(post(`/api/companion/${threadId}`, body, cookie), { params: Promise.resolve({ id: threadId }) });
  return { status: res.status, body: (await res.json()) as { error?: string; view?: { practice?: unknown; messages: { role: string; text: string }[] } } };
};

describe("the setting", () => {
  it("reads only what it knows, and never the language the notes are written in", () => {
    expect(practiceOf({ lang: "es", level: "new", from: "en" })).toEqual({ lang: "es", level: "new", from: "en" });
    expect(practiceOf({ lang: "es", level: "new" })).toEqual({ lang: "es", level: "new", from: "en" });
    expect(practiceOf({ lang: "es", level: "new", from: "es" })).toBeNull();
    expect(practiceOf({ lang: "xx", level: "new", from: "en" })).toBeNull();
    expect(practiceOf({ lang: "es", level: "fluent", from: "en" })).toBeNull();
    expect(practiceOf(null)).toBeNull();
    expect(PRACTICE_LANG_CODES).toContain("ja");
  });

  it("tells a note from something said", () => {
    expect(isPracticeNote(`${PRACTICE_MARK} "Estoy cansado": estar, not ser.`)).toBe(true);
    expect(isPracticeNote("Estoy cansado.")).toBe(false);
    expect(practiceNoteText(`${PRACTICE_MARK}  One thing.`)).toBe("One thing.");
  });

  it("asks for the language, the level and one note in the person's own language", () => {
    const lines = practiceLines({ lang: "ja", level: "new", from: "es" }).join("\n");
    expect(lines).toContain("practising Japanese");
    expect(lines).toContain("their own language is Spanish");
    expect(lines).toContain("only just started");
    expect(lines).toContain(`starts with "${PRACTICE_MARK} "`);
    expect(practiceLines({ lang: "fr", level: "good", from: "en" }).join("\n")).toContain("grew up with it");
  });
});

describe("in a thread", () => {
  it("is the plan's to turn on, and anyone's to turn off", async () => {
    const me = person();
    const id = await openThread(me.cookie);
    const refused = await act(id, { action: "practice", lang: "es", level: "new" }, me.cookie);
    expect(refused.status).toBe(402);
    expect(refused.body.error).toBe("needs_plan");
    expect((await getThread(t.db, me.id, id)).ok).toBe(true);

    await t.db.query(`insert into admins (user_id) values ($1)`, [me.id]);
    const on = await act(id, { action: "practice", lang: "es", level: "new" }, me.cookie);
    expect(on.status).toBe(200);
    expect(on.body.view?.practice).toEqual({ lang: "es", level: "new", from: "en" });

    await t.db.query(`delete from admins where user_id = $1`, [me.id]);
    const off = await act(id, { action: "practice", lang: null }, me.cookie);
    expect(off.status).toBe(200);
    expect(off.body.view?.practice).toBeNull();
  });

  it("won't practise the language the site is read in, or one it doesn't offer", async () => {
    const me = person();
    const id = await openThread(me.cookie);
    expect((await setPractice(t.db, me.id, id, { lang: "en", level: "some", from: "en" }, true)).ok).toBe(false);
    expect((await act(id, { action: "practice", lang: "tlh" }, me.cookie)).status).toBe(422);
  });

  it("writes the reply in the language and keeps the note as its own message", async () => {
    const me = person();
    const id = await openThread(me.cookie);
    expect((await setPractice(t.db, me.id, id, { lang: "es", level: "some", from: "en" }, true)).ok).toBe(true);
    answer = ["¿Cansado? Cuéntame qué pasó hoy.", `${PRACTICE_MARK} "Estoy cansado": tired is how you are today, so estar.`];
    const sent = await act(id, { action: "send", text: "Hola! Yo soy muy cansado hoy." }, me.cookie);
    expect(sent.status).toBe(200);
    expect(prompts.at(-1)).toContain("practising Spanish");
    expect(prompts.at(-1)).toContain("They get by");
    const said = sent.body.view!.messages.filter((m) => m.role === "character").map((m) => m.text);
    expect(said.slice(-2)).toEqual(answer);
    expect(isPracticeNote(said.at(-1)!)).toBe(true);

    // Off again: the next reply is asked for the usual way.
    expect((await setPractice(t.db, me.id, id, null, false)).ok).toBe(true);
    answer = ["Back to English then."];
    await act(id, { action: "send", text: "That was fun, thank you." }, me.cookie);
    expect(prompts.at(-1)).not.toContain("practising Spanish");
  });
});

describe("the page", () => {
  it("shows the example and the way in", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const html = renderToStaticMarkup(await LanguagePracticePage());
    expect(html).toContain("Flirt your way through a new language");
    expect(html).toContain("Estoy cansado");
    expect(html).toContain('href="/companion"');
    expect(html).toContain("日本語");
  });
});

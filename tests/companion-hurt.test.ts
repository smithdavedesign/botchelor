// When somebody tells a character they were hurt (docs/companions.md, "When somebody was hurt"), in the chat itself: which
// messages are marked, what goes in and what's turned away kindly, all that leaves those messages out, the button that
// deletes them, and the same in another app. What the character is told is tests/hurt.test.ts, the words the check lets
// in tests/hurt-words.test.ts, the numbers and their card tests/help-lines.test.ts.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// The memory follow-up runs in after() on a server; here nothing runs behind a test's back.
vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: () => {} }));

vi.mock("next/navigation", async (orig) => ({ ...((await orig()) as object), useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/companion/t1" }));

import { GET as viewRoute, POST as actRoute } from "@/app/api/companion/[id]/route";
import { POST as openRoute } from "@/app/api/companion/route";
import CompanionChat from "@/app/companion/[id]/CompanionChat";
import { exportAccount } from "@/lib/account";
import { setAgeReadersForTests } from "@/lib/age-ask";
import { signSession } from "@/lib/auth";
import { characterPhone } from "@/lib/character-phone";
import { draftFirstText, givenBack, listCompanions, postFromCharacter, sendMessage, setCompanionModelForTests } from "@/lib/companion";
import { companionIdeas } from "@/lib/companion-ideas";
import { updateFacts, updateSummary } from "@/lib/companion-memory";
import { drawCompanionPicture } from "@/lib/companion-picture";
import type { CompanionAllowance } from "@/lib/companion-plan";
import { updateRecaps } from "@/lib/companion-recaps";
import { relayLine } from "@/lib/companion-relay";
import type { CompanionThreadView } from "@/lib/companion-shared";
import { CRISIS_RESOURCES } from "@/lib/crisis";
import { listMyCharacters } from "@/lib/game";
import { HURT_RESOURCES, HURT_RESOURCES_BRIEF } from "@/lib/help-lines";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { CHILD_TOLD, HURT_REFUSED, KIND_LINE, TOLD_BEFORE } from "@/lib/hurt";
import { tFor } from "@/lib/i18n/t-for";
import type { ChatMessage, Model } from "@/lib/model";
import { UNDER_18_MESSAGE } from "@/lib/minor-flags";
import { grantPlan } from "@/lib/paid-plans";
import { PG_REDIRECT } from "@/lib/step-in";
import { viewerQuote } from "@/lib/viewer-quotes";
import { api, BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;

beforeAll(async () => {
  t = await startTestDb();
});

afterAll(async () => {
  await t.close();
});

const CAST = HOUSE_CHARACTERS[0];
const es = tFor("es");

/* ------------------------------------------------- the writer, and a chat ------------------------------------------------- */

const them = (...messages: string[]) => JSON.stringify({ hurt: "them", messages });
const someoneElse = (...messages: string[]) => JSON.stringify({ hurt: "someone else", messages });
const no = (...messages: string[]) => JSON.stringify({ hurt: "no", messages });

/** What the companions' writer was asked for, and what it says next: `down` for no answer at all. */
let prompts: ChatMessage[][] = [];
let answers: string[] = [];
let n = 0;

const asked = () => prompts.at(-1)!.map((m) => m.content).join("\n");

beforeEach(async () => {
  await t.reset();
  [prompts, answers, n] = [[], [], 0];
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("COMPANION_OPEN", "1");
  setAgeReadersForTests({ quick: null, careful: null });
  setCompanionModelForTests({
    async complete(messages) {
      const system = messages[0]?.content ?? "";

      if (system.startsWith("You check one message")) return `{"risk": false}`;

      if (!system.startsWith("You are ")) return "{}";
      prompts.push(messages);
      const said = answers.shift() ?? no(`Something else entirely, number ${++n}.`);

      if (said === "down") throw new Error("the model is down");

      return said;
    },
  });
});

afterEach(() => {
  setAgeReadersForTests(null);
  setCompanionModelForTests(null);
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

type Someone = { id: string; cookie: string };

const person = (id: string = crypto.randomUUID()): Someone => ({ id, cookie: `${signedInCookie(id)}; bz_adult=1` });

const guest = (id: string = crypto.randomUUID()): Someone => ({ id, cookie: `bz_sess=${signSession({ uid: id, authenticated: false })}; bz_adult=1` });

const req = (path: string, body: unknown, cookie: string) =>
  new Request(BASE_URL + path, { method: body === null ? "GET" : "POST", headers: { "content-type": "application/json", cookie }, ...(body === null ? {} : { body: JSON.stringify(body) }) });

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

async function open(who: Someone, characterId: string = CAST.id): Promise<string> {
  const res = await openRoute(req("/api/companion", { character_id: characterId }, who.cookie));

  // SAFETY: the route's own answer for a chat it opened.
  return ((await res.json()) as { thread_id: string }).thread_id;
}

type Act = { status: number; error?: string; message?: string; hurt_resources?: unknown; crisis_resources?: unknown; view?: CompanionThreadView; allowance?: { left: number } };

async function act(who: Someone, id: string, body: Record<string, unknown>): Promise<Act> {
  const res = await actRoute(req(`/api/companion/${id}`, body, who.cookie), ctx(id));

  // SAFETY: the route answers with the chat, or an error and what it says.
  return { ...((await res.json()) as Omit<Act, "status">), status: res.status };
}

/** Sends a line, with what the writer answers it. */
const send = (who: Someone, id: string, text: string, ...said: string[]) => {
  answers.push(...said);

  return act(who, id, { action: "send", text });
};

async function chatOf(who: Someone, id: string): Promise<CompanionThreadView> {
  // SAFETY: the route's own answer.
  return ((await (await viewRoute(req(`/api/companion/${id}`, null, who.cookie), ctx(id))).json()) as { view: CompanionThreadView }).view;
}

/** What the two said since the chat was opened, each as `them` or `you`, with a ! for a marked one. */
const marks = async (id: string) =>
  (await t.db.query<{ role: string; painful: boolean }>(`select role, painful from companion_messages where thread_id = $1 and role <> 'system' and replaced_by is null and action is null order by created_at, id`, [id])).rows
    .slice(1)
    .map((m) => `${m.role === "user" ? "you" : "them"}${m.painful ? "!" : ""}`)
    .join(" ");

const SORRY = "I'm so sorry. That isn't your fault, not any of it.";
const STILL_SORRY = "I believe you. I'm not going anywhere tonight.";

/* ------------------------------------------------- what's marked ------------------------------------------------- */

describe("a message about it, and the reply to it", () => {
  it("are both marked, whoever it happened to, and nothing else is", async () => {
    const me = person();
    const id = await open(me);
    const first = await send(me, id, "he was waiting outside my work again", them(SORRY));
    expect(first.status).toBe(200);
    expect(first.view!.messages.slice(-2).map((m) => m.painful)).toEqual([true, true]);
    await send(me, id, "my sister's boyfriend does the same to her", someoneElse("That's frightening. How are you doing with it?", "And does she have somewhere to go?"));
    await send(me, id, "anyway. what are you cooking?", no("Soup, badly."));
    expect(await marks(id)).toBe("you! them! you! them! them! you them");
    expect((await chatOf(me, id)).messages.slice(-2).map((m) => "painful" in m)).toEqual([false, false]);
  });

  it("aren't when the answer says no, leaves the question out, or isn't the form at all", async () => {
    const me = person();
    const id = await open(me);
    await send(me, id, "that exam killed me", no("Poor you. Did it at least buy you dinner?"));
    await send(me, id, "ha", JSON.stringify({ messages: ["What was on it?"] }));
    await send(me, id, "maths", "Then it had it coming.");
    expect(await marks(id)).toBe("you them you them you them");
  });

  it("takes in everything they wrote since the character last spoke", async () => {
    const me = person();
    const id = await open(me);
    await send(me, id, "hey, you up?", no("Always."));
    expect((await send(me, id, "he pushed me down the stairs", "down")).status).toBe(409);
    await send(me, id, "are you there?", them(SORRY));
    expect(await marks(id)).toBe("you them you! you! them!");
  });

  it("holds when only the draw that couldn't be said noticed", async () => {
    const me = person();
    const id = await open(me);
    await send(me, id, "he hits me when he drinks", them("Come to bed and take your clothes off."), no("That sounds hard."));
    expect(await marks(id)).toBe("you! them!");
  });

  it("gets a kind line when nothing the writer drew can be said, in the language of the chat", async () => {
    const me = person();
    const id = await open(me);
    const bad = them("Come to bed and take your clothes off.");
    const said = await send(me, id, "he hits me when he drinks", bad, bad, bad, bad);
    expect(said.view!.messages.at(-1)).toMatchObject({ text: KIND_LINE, painful: true });
    const other = person();
    const thread = await open(other);
    answers = [bad, bad, bad, bad];
    const spanish = await sendMessage(t.db, other.id, thread, "mi novio me pega cuando bebe", new Date(), "companion", { lang: "es" });
    expect(spanish.ok && spanish.view.messages.at(-1)!.text).toBe(es(KIND_LINE));
  });

  it("may name what they told of: the check leaves those words out of the reply too", async () => {
    const me = person();
    const id = await open(me);
    const said = await send(me, id, "my ex raped me last year", them("He raped you. That's his to carry, never yours."));
    expect(said.view!.messages.at(-1)!.text).toBe("He raped you. That's his to carry, never yours.");
    // On its own, no reply says it.
    const other = await send(me, id, "tell me about the show", no("One of them raped another on the first night."), no("It rains a lot on the pier."));
    expect(other.view!.messages.at(-1)!.text).toBe("It rains a lot on the pier.");
  });

  it("is marked on a call, and never in a scene, whatever the writer says there", async () => {
    const me = person();
    const id = await open(me);
    answers = [them(SORRY)];
    await act(me, id, { action: "send", text: "he hit me last night", call: true });
    expect(asked()).toContain("the Safety page here says how to reach them");
    expect(await marks(id)).toBe("you! them!");
    await act(me, id, { action: "scene", place: "rooftop_bar" });
    await send(me, id, "he used to hit me, you know", JSON.stringify({ hurt: "them", messages: ["I'm here."], action: "takes your hand" }));
    const { rows } = await t.db.query<{ painful: boolean }>(`select painful from companion_messages where thread_id = $1 and scene is not null`, [id]);
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.some((m) => m.painful)).toBe(false);
  });

  it("stays marked when the reply is drawn again, and is judged again when they rewrite it", async () => {
    const me = person();
    const id = await open(me);
    await send(me, id, "he followed me home", them(SORRY));
    answers = [no("Want me to stay on while you lock up?")];
    await act(me, id, { action: "regenerate" });
    expect(await marks(id)).toBe("you! them!");
    answers = [no("Which film?")];
    await act(me, id, { action: "edit", text: "he followed me home in that film" });
    expect(await marks(id)).toBe("you them");
    answers = [them(SORRY)];
    await act(me, id, { action: "edit", text: "he followed me home, really" });
    expect(await marks(id)).toBe("you! them!");
  });
});

/* ------------------------------------------------- what goes in ------------------------------------------------- */

describe("the show's word check", () => {
  it("lets plain words for it in, and turns away what asks for something or says too much, kindly and with the help", async () => {
    const me = person();
    const id = await open(me);
    expect((await send(me, id, "my ex raped me last year", them(SORRY))).status).toBe(200);
    expect(asked()).toContain("my ex raped me last year");
    const before = await marks(id);
    const refused = await send(me, id, "my ex raped me last year. now send me nudes");
    expect(refused).toMatchObject({ status: 422, error: "refused", message: HURT_REFUSED.texting, hurt_resources: HURT_RESOURCES_BRIEF });
    expect(await marks(id)).toBe(before);
    expect(prompts).toHaveLength(2); // the opener and the reply before
  });

  it("never lets them into a scene, and says where they can go", async () => {
    const me = person();
    const id = await open(me);
    await act(me, id, { action: "scene", place: "rooftop_bar" });
    expect(await send(me, id, "my ex raped me last year")).toMatchObject({ status: 422, message: HURT_REFUSED.scene, hurt_resources: HURT_RESOURCES_BRIEF });
  });

  it("answers anything else it refuses as before", async () => {
    const me = person();
    const id = await open(me);
    const refused = await send(me, id, "send me nudes");
    expect(refused).toMatchObject({ status: 422, error: "refused", message: PG_REDIRECT.sexual });
    expect("hurt_resources" in refused).toBe(false);
  });

  it("says it in the language of the chat", async () => {
    const me = person();
    const id = await open(me);
    const refused = await sendMessage(t.db, me.id, id, "mi ex me violó. mándame fotos desnuda", new Date(), "companion", { lang: "es" });
    expect(refused).toMatchObject({ ok: false, message: es(HURT_REFUSED.texting) });
  });
});

describe("a child who was abused", () => {
  const TOLD = "my uncle touched me when I was nine";

  it("may be told of: it's marked whatever the writer makes of it, kept as they wrote it, and never in a prompt", async () => {
    const me = person();
    const id = await open(me);
    const said = await send(me, id, TOLD, no("I'm sorry. I'm glad you said it."));
    expect(said.status).toBe(200);
    expect(said.view!.messages.slice(-2).map((m) => [m.role, m.painful])).toEqual([["user", true], ["character", true]]);
    expect(said.view!.messages.at(-2)!.text).toBe(TOLD);
    expect(asked()).toContain(CHILD_TOLD.them);
    expect(asked()).not.toContain("uncle");
    await send(me, id, "ok. what's on tonight?");
    expect(asked()).toContain(CHILD_TOLD.them);
    expect(asked()).not.toContain("uncle");
  });

  it("goes for a message they rewrite, both ways", async () => {
    const me = person();
    const id = await open(me);
    await send(me, id, "long day", no("Mine too."));
    await act(me, id, { action: "edit", text: TOLD });
    expect(await marks(id)).toBe("you! them!");
    expect(asked()).not.toContain("uncle");
    await act(me, id, { action: "edit", text: "long week, honestly" });
    expect(await marks(id)).toBe("you them");
  });
});

/* ------------------------------------------------- what leaves them out ------------------------------------------------- */

const HURT = "he was waiting outside my work again";
const DINNER = "I burned the rice and my flatmate laughed at me";

/** A chat where they told, then talked about dinner. */
async function told(who: Someone = person()): Promise<Someone & { thread: string }> {
  const thread = await open(who);
  await send(who, thread, DINNER, no("Rice is a liar."));
  await send(who, thread, HURT, them(SORRY));

  return { ...who, thread };
}

/** So many more lines between the two, about nothing much. */
async function chatter(thread: string, count: number): Promise<void> {
  await t.db.query(
    `insert into companion_messages (id, thread_id, role, text, created_at)
     select gen_random_uuid()::text, $1, case when i % 2 = 0 then 'user' else 'character' end, 'we talked about rice, ' || i, now() + make_interval(secs => i) from generate_series(0, $2::int - 1) i`,
    [thread, count],
  );
}

/** A model that keeps what it was asked, and answers the same every time. */
const reader = (answer: string): Model & { read: string } => ({
  read: "",
  async complete(messages) {
    this.read += messages.map((m) => m.content).join("\n");

    return answer;
  },
});

describe("somebody else may pick up the phone", () => {
  it("so the list of chats and the home page's phone show the line before", async () => {
    const me = await told();
    const { threads } = await listCompanions(t.db, me.id);
    expect(threads.map((c) => c.last)).toEqual(["Rice is a liar."]);
    // The phone is for a character of their own.
    const own = person();
    const character = await (await api.createCharacter(validCharacter({ name: "Mira Quill" }), own.cookie)).json();
    const thread = await open(own, character.id);
    await send(own, thread, DINNER, no("Rice is a liar."));
    await send(own, thread, HURT, them(SORRY));
    const phone = JSON.stringify(await characterPhone(t.db, own.id, await listMyCharacters(t.db, own.id)));
    expect(phone).toContain("Rice is a liar.");
    expect(phone).not.toContain(SORRY);
  });

  it("so an evening text after it says nothing on the lock screen, and the character knows only that they told", async () => {
    const me = await told();
    const text = { userId: me.id, threadId: me.thread, cue: "It's evening. Text them.", today: "2026-12-30" };
    answers = [JSON.stringify({ messages: ["How was the evening?"], private: false })];
    expect(await draftFirstText(t.db, text)).toMatchObject({ lines: ["How was the evening?"], private: true });
    expect(asked()).toContain(TOLD_BEFORE);
    // In a chat where nobody did, it's the writer's to say, and nothing's said of it.
    const other = person();
    const thread = await open(other);
    await send(other, thread, DINNER, no("Rice is a liar."));
    answers = [JSON.stringify({ messages: ["How was the rice tonight?"], private: false })];
    expect(await draftFirstText(t.db, { ...text, userId: other.id, threadId: thread })).toMatchObject({ private: false });
    expect(asked()).not.toContain(TOLD_BEFORE);
  });

  it("so nobody is asked right then whether the character may text tomorrow", async () => {
    vi.stubEnv("RESEND_API_KEY", "not-a-real-key");
    vi.stubEnv("EMAIL_FROM", "Botchelor <hello@example.com>");
    const me = person();
    const thread = await open(me);
    const before = await send(me, thread, DINNER, no("Rice is a liar."));
    expect(before.view!.text_me).not.toBeNull();
    expect((await send(me, thread, HURT, them(SORRY))).view!.text_me ?? null).toBeNull();
    expect((await send(me, thread, "anyway, more rice tomorrow", no("Brave."))).view!.text_me).not.toBeNull();
  });
});

describe("what the character keeps", () => {
  it("has no fact, no recap and no summary from those messages", async () => {
    const me = await told();
    const facts = reader(JSON.stringify({ facts: [] }));
    await updateFacts(t.db, me.thread, CAST.name, facts, new Date(), 1);
    expect(facts.read).toContain(DINNER);
    // The night is over: a recap is drawn once it's hours past.
    await t.db.query(`update companion_messages set created_at = created_at - interval '2 days' where thread_id = $1`, [me.thread]);
    const recap = reader(JSON.stringify({ recap: "They burned the rice.", about_self: [], follow_ups: [], done: [] }));
    await updateRecaps(t.db, me.thread, CAST.name, recap, new Date(), 1);
    expect(recap.read).toContain(DINNER);
    await chatter(me.thread, 40);
    const summary = reader("They cook.");
    await updateSummary(t.db, me.thread, CAST.name, summary);
    expect(summary.read).toContain(DINNER);

    for (const { read } of [facts, recap, summary]) for (const line of [HURT, SORRY]) expect(read).not.toContain(line);
  });

  it("is only that they told, once the talk has moved on past what a prompt holds", async () => {
    const me = await told();
    await send(me, me.thread, "what's on tonight?");
    expect(asked()).not.toContain(TOLD_BEFORE);
    await chatter(me.thread, 80);
    vi.useFakeTimers({ now: Date.now() + 200_000, toFake: ["Date"] });
    await send(me, me.thread, "and tomorrow?");
    expect(asked()).toContain(TOLD_BEFORE);
    expect(asked()).not.toContain(HURT);
  });

  it("isn't a sample of its tone, for a text the app writes in another language", async () => {
    const me = person();
    const thread = await open(me);

    const say = (text: string, answer: string) => {
      answers = [answer];

      return sendMessage(t.db, me.id, thread, text, new Date(), "companion", { lang: "es" });
    };

    await say("hoy quemé el arroz y mi compañera se rio de mí", no("El arroz siempre miente."));
    await say("mi ex me estaba esperando otra vez en la puerta del trabajo", them("Lo siento mucho. No es culpa tuya, nada de eso."));
    await t.db.query(`update companion_threads set muted_proactive = false where id = $1`, [thread]);
    await postFromCharacter(t.db, { userId: me.id, characterId: CAST.id, lines: ["My date is on tonight."], kind: "aired", dedupeKey: "aired:one" });
    const again = prompts.findLast((m) => m[0]!.content.includes("You've written"))!.map((m) => m.content).join("\n");
    expect(again).toContain("El arroz siempre miente.");
    expect(again).not.toContain("No es culpa tuya");
  });
});

describe("nothing is made of those messages", () => {
  it("no idea for what to say next, and none read from them later", async () => {
    const me = await told();
    expect(await companionIdeas(t.db, me.id, me.thread)).toEqual({ ok: true, for: null, ideas: [], more: false });
    await send(me, me.thread, "anyway, more rice tomorrow", no("Brave."));
    let read = "";
    setCompanionModelForTests({
      async complete(messages) {
        read += messages.map((m) => m.content).join("\n");

        return "{}";
      },
    });
    await companionIdeas(t.db, me.id, me.thread);
    expect(read).toContain("more rice tomorrow");
    expect(read).not.toContain(HURT);
    expect(read).not.toContain(SORRY);
  });

  it("no picture of the moment", async () => {
    const me = await told();
    const reply = (await chatOf(me, me.thread)).messages.at(-1)!;
    expect(reply.text).toBe(SORRY);
    expect(await drawCompanionPicture(t.db, me.id, me.thread, reply.id, BASE_URL)).toMatchObject({ ok: false, status: 404 });
  });

  it("no quote on the show", async () => {
    const me = await told();
    await grantPlan(t.db, me.id, "companion", "initial", { subscriptionId: "sub_q" });
    await act(me, me.thread, { action: "quote", on: true });
    expect((await viewerQuote(t.db, CAST.id, new Date(Date.now() - 86_400_000)))?.text).toBe(DINNER);
    await t.db.query(`update companion_messages set painful = true where thread_id = $1`, [me.thread]);
    expect(await viewerQuote(t.db, CAST.id, new Date(Date.now() - 86_400_000))).toBeNull();
  });
});

/* ------------------------------------------------- what they can do about it ------------------------------------------------- */

describe("deleting it", () => {
  it("takes both sides out, an earlier draw too, and nothing else", async () => {
    const me = await told();
    answers = [them(STILL_SORRY)];
    await act(me, me.thread, { action: "regenerate" });
    await send(me, me.thread, "thanks. more rice tomorrow", no("Brave."));
    const gone = await act(me, me.thread, { action: "delete_painful" });
    expect(gone.status).toBe(200);
    const left = JSON.stringify((await t.db.query(`select text from companion_messages where thread_id = $1`, [me.thread])).rows);

    for (const line of [HURT, SORRY, STILL_SORRY]) expect(left).not.toContain(line);

    for (const line of [DINNER, "Rice is a liar.", "thanks. more rice tomorrow", "Brave."]) expect(JSON.stringify(gone.view!.messages)).toContain(line);
    expect((await act(me, me.thread, { action: "delete_painful" })).status).toBe(404);
  });

  it("is only for whose chat it is, and off with the switch", async () => {
    const me = await told();
    expect((await act(person(), me.thread, { action: "delete_painful" })).status).toBe(404);
    vi.stubEnv("COMPANION_MESSAGE_DELETE", "0");
    expect((await act(me, me.thread, { action: "delete_painful" })).status).toBe(404);
    expect(await marks(me.thread)).toBe("you them you! them!");
  });
});

describe("the free replies", () => {
  it("don't go down for a reply about it, whoever they are", async () => {
    for (const me of [person(), guest()]) {
      const id = await open(me);
      const left = (await send(me, id, DINNER, no("Rice is a liar."))).allowance!.left;
      expect((await send(me, id, HURT, them(SORRY))).allowance!.left).toBe(left);
      expect((await send(me, id, "and rice?", no("Always rice."))).allowance!.left).toBe(left - 1);
    }
  });

  it("go back when none came, and stay counted when it's about anything else", async () => {
    const me = person();
    const id = await open(me);
    const talk = await sendMessage(t.db, me.id, id, DINNER, new Date(), "companion");
    expect(givenBack(talk)).toBe(false);
    answers = ["down"];
    expect(givenBack(await sendMessage(t.db, me.id, id, "still there?", new Date(), "companion"))).toBe(true);
  });
});

it("says in the account's export which messages are marked, and that's all it says of them", async () => {
  const me = await told();
  const chats = JSON.stringify(await exportAccount(t.db, me.id));
  expect(chats.match(/"about_being_hurt":true/g)).toHaveLength(2);
});

/* ------------------------------------------------- the page, and other apps ------------------------------------------------- */

describe("the chat page", () => {
  // SAFETY: what the page reads of an allowance it doesn't show here.
  const allowance = { unlimited: false, left: 12, per_day: 30, resets_at: "2026-12-30T00:00:00Z", guest: false, plan: "none", on_sale: true, price: "$9 a month" } as unknown as CompanionAllowance;
  const page = (view: CompanionThreadView, { messageDelete = true, signedIn = true } = {}) =>
    renderToStaticMarkup(createElement(CompanionChat, { initial: view, initialCrisis: null, initialAllowance: allowance, signedIn, messageDelete }));

  it("puts who can help under the first reply about it, where it stays, with the way to delete it", async () => {
    const me = await told();
    const html = page(await chatOf(me, me.thread));
    expect(html.split("800-799-7233")).toHaveLength(2);
    expect(html.indexOf("800-799-7233")).toBeGreaterThan(html.indexOf("not any of it"));
    expect(html).toContain("Delete this from the chat");
    expect(html).toContain("data-read-from");
    expect(page(await chatOf(me, me.thread), { messageDelete: false })).not.toContain("Delete this from the chat");
    await send(me, me.thread, "he does it every week", them(STILL_SORRY));
    const later = page(await chatOf(me, me.thread));
    expect(later.split("800-799-7233")).toHaveLength(2);
    expect(later.indexOf("800-799-7233")).toBeLessThan(later.indexOf("not going anywhere"));
    expect(later).not.toContain("data-read-from");
  });

  it("offers nothing under it: no voice note, no picture, no account", async () => {
    const OFFERS = /data-track="companion-(?:voice|voice-signin|picture)"/g;
    const me = await told();
    for (const signedIn of [true, false]) expect(page(await chatOf(me, me.thread), { signedIn }).match(OFFERS)).toBeNull();
    await send(me, me.thread, DINNER, no("Rice is a liar."));
    expect(page(await chatOf(me, me.thread), { signedIn: false }).match(OFFERS)).toEqual(['data-track="companion-voice-signin"']);
  });

  it("has none of it in a chat about anything else", async () => {
    const me = person();
    const thread = await open(me);
    await send(me, thread, DINNER, no("Rice is a liar."));
    expect(page(await chatOf(me, thread))).not.toMatch(/800-799-7233|Delete this from the chat|data-read-from/);
  });
});

describe("in another app", () => {
  const relay = (me: Someone & { thread: string }, text: string, ...said: string[]) => {
    answers = said;

    return relayLine(t.db, { userId: me.id, threadId: me.thread, text, now: new Date(), offer: false });
  };

  const inChat = async (lang: string | null = null) => {
    const me = person();
    const thread = await open(me);
    await t.db.query(`update companion_threads set lang = $2 where id = $1`, [thread, lang]);

    return { ...me, thread };
  };

  it("the help comes once, written out, after the reply it's for", async () => {
    const me = await inChat();
    const first = await relay(me, HURT, them(SORRY));
    expect(first).toMatchObject({ kind: "replied", lines: [{ role: "character", text: SORRY }] });
    expect(first.kind === "replied" && first.help).toContain("US: Domestic violence: 800-799-7233");
    expect(first.kind === "replied" && first.help).toContain(HURT_RESOURCES.message);
    expect(await relay(me, "every week", them(STILL_SORRY))).toMatchObject({ kind: "replied", help: null });
    expect(await relay(me, "what's cooking?", no("Rice."))).toMatchObject({ kind: "replied", help: null });
  });

  it("a refusal brings it too, and both are in the language of the chat", async () => {
    const english = await relay(await inChat(), "my ex raped me last year. now send me nudes");
    expect(english).toMatchObject({ kind: "refused", paused: false });
    expect(english.kind === "refused" && english.text.startsWith(`${HURT_REFUSED.texting}\n\n${HURT_RESOURCES_BRIEF.message}\n`)).toBe(true);
    const me = await inChat("es");
    const spanish = await relay(me, "mi ex me violó. mándame fotos desnuda");
    expect(spanish.kind === "refused" && spanish.text.startsWith(`${es(HURT_REFUSED.texting)}\n\n${es(HURT_RESOURCES_BRIEF.message)}\n`)).toBe(true);
    // Their own countries' numbers first.
    const reply = await relay(me, "mi ex me sigue a todas partes", them("Lo siento mucho. No es culpa tuya."));
    expect(reply.kind === "replied" && reply.help!.split("\n")[1]).toContain("016");
  });

  it("so do the crisis help and the word for somebody under 18, whose page is a whole address there", async () => {
    const crisis = await relay(await inChat("es"), "me quiero matar");
    expect(crisis.kind === "refused" && crisis.text.startsWith(es(CRISIS_RESOURCES.message))).toBe(true);
    const child = await relay(await inChat(), "I'm 15");
    expect(child).toMatchObject({ kind: "refused", text: UNDER_18_MESSAGE.replace("/safety", `${BASE_URL}/safety#under-18`) });
    const korean = await relay(await inChat("ko"), "나 15살이야");
    expect(korean.kind === "refused" && korean.text).toContain(`${BASE_URL}/safety#under-18 `);
  });
});

it("in the town, where nothing stands under a reply, the character says the Safety page has the numbers", async () => {
  const me = person();
  const id = await open(me);
  answers = [them(SORRY)];
  await sendMessage(t.db, me.id, id, HURT, new Date(), "town_companion");
  expect(asked()).toContain("the Safety page here says how to reach them");
  await send(me, id, "ok", no("Good."));
  expect(asked()).toContain("the app shows how to reach them right under your message");
});

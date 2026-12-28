/**
 * Engine v8, told: what a date says afterwards when one of them did the thing the other can't stand. The page under the
 * line, the quiz's answer, the why, the debrief, what the character learned, its texts, the gallery, the camera and the
 * public numbers all say what happened, and a date where it didn't reads as it always has. How it is decided and played:
 * tests/engine-v8.test.ts, tests/date-turn.test.ts.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import ChatThread from "@/app/ChatThread";
import DealbreakerQuiz from "@/app/episodes/[id]/DealbreakerQuiz";
import { afterDateLines, type AfterDateEpisode } from "@/lib/after-date-text";
import { lifeLines } from "@/lib/character-life";
import { setConversationEnabledForTests, type Turn } from "@/lib/conversation";
import { readDateNumbers } from "@/lib/date-numbers";
import { walkOutSide } from "@/lib/ending-detail";
import type { SideOutcome } from "@/lib/engine";
import type { CharacterRef } from "@/lib/game";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { computeMemory, type MemoryEpisode } from "@/lib/memory";
import { heckles } from "@/lib/peanut-gallery";
import { setModelForTests } from "@/lib/model";
import { tellMoment } from "@/lib/personality";
import type { DateVariable, Ending } from "@/lib/rules";
import { bigLine } from "@/lib/theater-beats";
import { createTemplateParty, getRoomState } from "@/lib/watch";
import { endingWhy } from "@/lib/why";
import { api, scriptOutcome, setupEpisode, startTestDb } from "./helpers";
import { promptModel } from "./prompt-model";

// The quiz asks for a router it only uses when somebody picks.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {}, push() {} }) }));

const side = (over: Partial<SideOutcome> = {}): SideOutcome => ({ wants_another: false, agenda_met: true, satisfied: false, dealbreaker_hit: null, want_met: null, note_followed: null, ...over });
const line = (who: "a" | "b", dialogue: string, over: Partial<Turn> = {}): Turn => ({ side: who, act: 1, dialogue, action: "", emotion: "easy", interest: 0.6, ...over });
const RATS = "Oh, the flying rats? I shoo them off my car.";

/** B did the thing A can't stand, on the second line. */
const DATE: Turn[] = [
  line("a", "I race pigeons. Forty of them, on my roof."),
  line("b", RATS, { crossed: true }),
  line("a", "Rats. You said rats."),
  line("b", "I said what I said.", { interest: 0.5 }),
];

const uncrossed = DATE.map(({ crossed: _crossed, ...rest }) => rest);

const cast: [CharacterRef, CharacterRef] = [
  { id: "a", name: "Mira Quell", house: false, hue: 30, portrait: null },
  { id: "b", name: "The Old Duke", house: true, hue: 75, portrait: null },
];

describe("on the page", () => {
  it("the line they did it on is marked, once, with who did it and whose it was: never what it was", () => {
    const html = renderToStaticMarkup(createElement(ChatThread, { characters: cast, turns: DATE }));
    expect(html.match(/🚩 The Old Duke just did the one thing Mira can(?:&#x27;|')t stand/g)).toHaveLength(1);
    expect(html.indexOf("🚩")).toBeGreaterThan(html.indexOf("flying rats"));
    expect(html.indexOf("🚩")).toBeLessThan(html.indexOf("You said rats"));
    expect(renderToStaticMarkup(createElement(ChatThread, { characters: cast, turns: uncrossed }))).not.toContain("🚩");
  });

  it("a deed that's done, not said, shows under its line without a hover, which a phone hasn't got", () => {
    const watch = [DATE[0], line("b", "So where would it take us, on a Tuesday?", { crossed: true, action: "checks his watch" }), DATE[2]];
    const html = renderToStaticMarkup(createElement(ChatThread, { characters: cast, turns: watch }));
    const item = html.slice(html.indexOf("chat-crossed"), html.indexOf("You said rats"));
    expect(item).toContain('<span class="chat-meta">checks his watch · easy</span>');
    expect(html.match(/chat-crossed/g)).toHaveLength(1);
    const css = readFileSync(resolve(__dirname, "../app/globals.css"), "utf8");
    expect(css).toMatch(/\.episode-read \.chat-crossed \.chat-meta \{\s*display: inline;/);
  });

  it("a name that starts with a title keeps it: \"The Old Duke walks out\", not \"The walks out\"", () => {
    const left = [...uncrossed.slice(0, 3), line("b", "Good night.", { walked_out: true })];
    expect(renderToStaticMarkup(createElement(ChatThread, { characters: cast, turns: left }))).toContain("🚪 The Old Duke walks out");
  });

  it("the quiz's answer says it happened, to those who guessed and those who didn't, and only once it's told", () => {
    const quiz = (over: Partial<Parameters<typeof DealbreakerQuiz>[0]>) =>
      renderToStaticMarkup(createElement(DealbreakerQuiz, { episodeId: "e1", characterName: "Mira", options: ["Calling pigeons rats", "Liars"], myPick: null, revealed: true, answer: "Calling pigeons rats", correct: false, done: { by: "The Old Duke", line: RATS }, ...over }));

    const told = `The Old Duke did it on this date: “${RATS}”`;
    expect(quiz({})).toContain(told);
    expect(quiz({ myPick: "Liars" })).toContain(told);
    expect(quiz({ revealed: false, answer: undefined })).not.toContain("did it on this date");
    expect(quiz({ done: undefined })).not.toContain("did it on this date");
  });

  it("the camera pushes in on it and the back row has something to say", () => {
    expect(bigLine(DATE.slice(0, 2))).toBe(true);
    expect(bigLine(uncrossed.slice(0, 2))).toBe(false);
    const said = heckles(DATE, ["Mira Quell", "The Old Duke"], "ep-rats").find((h) => h.line === 1 && !h.replyTo);
    expect(said?.text).toMatch(/radar just melted|nobody warned|Of all the things|Dealbreaker found|look away/);
    expect(said?.text).not.toContain("rats");
  });
});

describe("what is said of it afterwards", () => {
  const box = (chemistry: number, attraction: number, trust: number, awkwardness: number) =>
    // SAFETY: built from all four of a date's numbers, one line up.
    Object.fromEntries(Object.entries({ chemistry, attraction, trust, awkwardness }).map(([k, final]) => [k, { start: 40, delta: final - 40, final }])) as Record<DateVariable, { start: number; delta: number; final: number }>;

  const names = ["Mira Quell", "The Old Duke"] as const;
  const why = (ending: Ending, sides: [SideOutcome, SideOutcome]) => endingWhy(ending, box(58, 52, 50, 52), sides, "genuine_chemistry", 8, names)!;

  it("the why says who did it and to whom, on any ending, and a dealbreaker on the sheet still reads as one that tripped", () => {
    const did = "The Old Duke did the one thing Mira can't stand";
    expect(why("disaster", [side({ crossed: true }), side()])).toContain(did);
    expect(why("friends", [side({ crossed: true }), side()])).toContain(`, and ${did}.`);
    expect(why("second_date", [side({ crossed: true }), side()])).toContain(`, though ${did}.`);
    expect(why("disaster", [side(), side({ crossed: true })])).toContain("Mira did the one thing The Old Duke can't stand");
    expect(why("disaster", [side({ dealbreaker_hit: "rats" }), side()])).toContain("Mira's dealbreaker tripped");
    expect(why("second_date", [side({ dealbreaker_hit: "rats" }), side()])).not.toMatch(/, though|can't stand/);
    expect(why("disaster", [side(), side()])).not.toMatch(/dealbreaker|can't stand/);
  });

  it("and still says it when their two answers moved the ending, which is when a reader most needs the reason", () => {
    const sides: [SideOutcome, SideOutcome] = [side({ crossed: true }), side()];
    const did = "The Old Duke did the one thing Mira can't stand";

    const moved = (ending: Ending, how: "better" | "worse", s = sides) =>
      endingWhy(ending, box(58, 52, 50, 52), s, "genuine_chemistry", 8, names, null, `Mira said no and The Old Duke said yes, and that moved it one step ${how} than the numbers alone.`)!;

    expect(moved("second_date", "better")).toContain(` helped, though ${did}. `);
    expect(moved("friends", "better")).toContain(`, and ${did}.`);
    expect(moved("friends", "worse")).toContain(`alone. ${did}. `);
    expect(moved("disaster", "worse")).toContain(`alone. ${did}. `);

    for (const [ending, how] of [["second_date", "better"], ["friends", "worse"], ["disaster", "worse"]] as const) expect(moved(ending, how, [side(), side()])).not.toContain("can't stand");
  });

  it("the one it happened to is the one who may walk out, and is annoyed by then", () => {
    const sides: [SideOutcome, SideOutcome] = [side(), side({ crossed: true })];
    const seeds = Array.from({ length: 400 }, (_, seed) => walkOutSide({ ending: "disaster", seed, sides })).filter(Boolean);
    expect(new Set(seeds)).toEqual(new Set(["b"]));
    // SAFETY: the ending and the two sides are all it reads.
    const outcome = { ending: "friends", sides } as Parameters<typeof tellMoment>[0];
    expect(tellMoment(outcome, 1, 1)).toBe("annoyed");
    expect(tellMoment(outcome, 0, 1)).toBe("bored");
  });

  it("its own texts say it in its own words, without quoting the sheet", () => {
    const ep = (ending: Ending, over: Partial<AfterDateEpisode> = {}): AfterDateEpisode => ({ ending, date_number: null, names, venue: null, reflections: null, sides: [side({ crossed: true }), side()], ...over });
    expect(afterDateLines(ep("disaster"), "a")[1]).toBe("The Old Duke did the one thing I can't stand. That was the moment it went sideways for me.");
    expect(afterDateLines(ep("friends"), "a")[1]).toBe("The Old Duke did the one thing I can't stand, if I'm honest.");
    // The one who did it has nothing of the kind to say.
    expect(afterDateLines(ep("disaster"), "b").join(" ")).not.toContain("can't stand");
    // A reflection of its own still comes first.
    expect(afterDateLines(ep("disaster", { reflections: { a: "I should have left at the word rats.", b: null } }), "a")[1]).toBe("I should have left at the word rats.");
    const life = { partner: "Juniper Vale", venue: null, reflection: null, mine: side({ crossed: true }) };
    expect(lifeLines({ ...life, ending: "disaster" })[1]).toBe("Juniper did the one thing I can't stand. It did not recover.");
    expect(lifeLines({ ...life, ending: "friends" })[1]).toBe("Nice enough, but Juniper did the one thing I can't stand. Friends is where it lands.");
  });

  it("it is what the character learned, whatever the date came to, by the line that did it", () => {
    const dated = (ending: Ending, transcript: Turn[], me: "a" | "b"): MemoryEpisode => ({
      id: "ep-rats", ending, sides: [side({ crossed: true }), side()], transcript, reflections: null, is_a: me === "a",
      revealed_at: "2026-12-28T12:00:00Z", drama_question: null, drama_answer: null, venue: null, other_id: "house-duke", other_name: "Otto Duke", other_house: true,
    });

    const learned = (ep: MemoryEpisode) => computeMemory([ep], { want: null, dealbreaker: null });

    for (const ending of ["disaster", "friends", "second_date"] as const) expect(learned(dated(ending, DATE, "a")).turnoffs).toEqual([`when they said “${RATS}”`]);
    // Done, not said: the deed is what it remembers, not the harmless words beside it.
    const watch = [DATE[0], line("b", "So where would it take us?", { crossed: true, action: "checks his watch" }), DATE[2]];
    expect(learned(dated("friends", watch, "a")).turnoffs).toEqual(["when they said “(checks his watch) So where would it take us?”"]);
    // The one who did it learned nothing of the kind from it.
    expect(learned(dated("friends", DATE, "b")).turnoffs).toEqual([]);
    expect(learned(dated("friends", uncrossed, "a")).turnoffs).toEqual([]);
  });
});

describe("to its owner, and in the numbers", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(() => t.close());
  beforeEach(() => t.reset());

  it("the owner's debrief names the thing itself; a stranger is told only that it happened", async () => {
    const { creator, episode } = await setupEpisode("disaster", { sides: [side({ crossed: true }), side()] });
    const mine = await (await api.getEpisode(episode.id, creator)).json();
    // (validCharacter's own dealbreaker.)
    expect(mine.debrief.uncomfortable).toBe("People who hate surprises");
    await api.reveal(episode.id, creator);
    const stranger = await (await api.getEpisode(episode.id)).text();
    expect(stranger).not.toContain("People who hate surprises");
    expect(JSON.parse(stranger).why).toContain("did the one thing Mira can't stand");
  });

  it("the public numbers count it as a dealbreaker that came up", async () => {
    const add = (id: string, sides: [SideOutcome, SideOutcome]) =>
      t.db.query(
        `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, sides, visibility, revealed_at)
         select $1, 'u', (select id from characters order by id limit 1), (select id from characters order by id offset 1 limit 1), 's', '[]', '[]', 't', 'f', 'disaster', $2::jsonb, 'public', now()`,
        [id, JSON.stringify(sides)],
      );

    await add("cn1", [side({ crossed: true }), side()]);
    await add("cn2", [side({ dealbreaker_hit: "rats" }), side()]);
    await add("cn3", [side(), side()]);
    const n = await readDateNumbers(t.db);
    expect([n.dealbreaker.n, n.no_dealbreaker.n]).toEqual([2, 1]);
  });
});

describe("to a room that is watching it", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(() => t.close());
  beforeEach(async () => {
    await t.reset();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  it("a room playing the date doesn't mark the line that answers its quiz until it has aired; the other side's it does", async () => {
    setConversationEnabledForTests(true);

    try {
      const [a, b] = HOUSE_CHARACTERS.slice(0, 2).map((c) => c.id);

      const marks = async (sides: [SideOutcome, SideOutcome]) => {
        scriptOutcome({ ending: "friends", sides });
        setModelForTests(promptModel());
        const made = await createTemplateParty(t.db, a, b, {});

        if (!made?.ok) throw new Error("no room");
        const now = new Date();
        await t.db.query("update watch_parties set starts_at = $2 where id = $1", [made.id, new Date(now.getTime() - 20 * 60_000).toISOString()]);
        const marked = async () => (await getRoomState(t.db, made.id, null, now))!.turns.flatMap((l) => (l.crossed ? [l.side] : []));
        const before = await marked();
        await t.db.query("update episodes set revealed_at = now() where id = (select episode_id from watch_parties where id = $1)", [made.id]);

        return [before, await marked()];
      };

      // The quiz is about the first of the two (a): the line is b's.
      expect(await marks([side({ crossed: true }), side()])).toEqual([[], ["b"]]);
      expect(await marks([side(), side({ crossed: true })])).toEqual([["a"], ["a"]]);
    } finally {
      setConversationEnabledForTests(false);
      setModelForTests(null);
    }
  });
});

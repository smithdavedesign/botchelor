// The rebound arc (lib/rebound.ts, 2026-12-11): the week after a suitor is sent home. Who is in it and for how long,
// what the companion prompt is told, the first message of a thread opened during it, and that saying "I was sent home"
// is no spoiler once the ceremony has aired, while a date's ending still is.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Character } from "@/lib/character";
import { guardContextFor, replyGuard } from "@/lib/character-guards";
import { companionMessages, promptLayers } from "@/lib/companion-prompt";
import { REBOUND_DAYS, reboundOf, reboundOpenerLines, reboundOpenerTag, reboundPromptLines, reboundStage, type Rebound } from "@/lib/rebound";
import { checkSheetText, checkShowText } from "@/lib/safety";
import { isTextTag } from "@/lib/companion-shared";
import { openThread, sendMessage, setCompanionModelForTests } from "@/lib/companion";
import type { ChatMessage } from "@/lib/model";
import { startTestDb, TEST_SESSION_SECRET } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  await t.db.query(`delete from ceremonies`);
});

const SUNDAY = new Date("2026-12-13T23:20:00Z");
const after = (days: number, hours = 0) => new Date(SUNDAY.getTime() + days * 86_400_000 + hours * 3_600_000);
const LEAD = "house-teo";
const hold = (o: { heldOn?: string; heldAt?: Date | null; vote?: string | null; lead?: string | null; finalRose?: string | null; finale?: boolean; exits?: unknown[]; lines?: string[] | null } = {}) =>
  t.db.query(
    `insert into ceremonies (season_id, held_on, week, lead_id, choices, finale, held_at, eliminated_by_vote, eliminated_by_lead, final_rose, lines, exits)
     values ('s-2026-12', $1, 2, $2, '[]'::jsonb, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)`,
    [
      o.heldOn ?? "2026-12-13",
      LEAD,
      o.finale ?? false,
      o.heldAt === null ? null : (o.heldAt ?? SUNDAY).toISOString(),
      o.vote ?? null,
      o.lead ?? null,
      o.finalRose ?? null,
      o.lines === null ? null : JSON.stringify(o.lines ?? ["The roses are handed out."]),
      JSON.stringify(o.exits ?? []),
    ],
  );

describe("who is in it", () => {
  it("a suitor sent home is, for seven days: raw, then turning it over, then opening up", async () => {
    await hold({ lead: "house-juniper", exits: [{ id: "house-juniper", by: "lead", lines: ["I thought the lighthouse story landed.", "It did not."] }] });
    expect(await reboundOf(t.db, "house-juniper", SUNDAY)).toMatchObject({ day: 1, stage: "raw", lead: "Teo", week: 2, finale: false, heldOn: "2026-12-13", said: ["I thought the lighthouse story landed.", "It did not."] });
    expect((await reboundOf(t.db, "house-juniper", after(1, 3)))?.stage).toBe("raw");
    expect(await reboundOf(t.db, "house-juniper", after(2, 1))).toMatchObject({ day: 3, stage: "processing" });
    expect(await reboundOf(t.db, "house-juniper", after(4, 1))).toMatchObject({ day: 5, stage: "opening" });
    expect(await reboundOf(t.db, "house-juniper", after(6, 23))).toMatchObject({ day: 7, stage: "opening" });
    expect(await reboundOf(t.db, "house-juniper", after(REBOUND_DAYS, 1))).toBeNull();
    expect([1, 2, 3, 4, 5, 6, 7].map(reboundStage)).toEqual(["raw", "raw", "processing", "processing", "opening", "opening", "opening"]);
  });

  it("nobody else is: the lead, whoever stayed, whoever won, or anyone before the ceremony is held", async () => {
    await hold({ vote: "house-sable", finalRose: "house-ines", finale: true, exits: [{ id: "house-sable", by: "lead", lines: [] }, { id: "house-ines", by: "lead", lines: [] }] });
    expect(await reboundOf(t.db, LEAD, after(1))).toBeNull();
    expect(await reboundOf(t.db, "house-nell", after(1))).toBeNull();
    expect(await reboundOf(t.db, "house-ines", after(1))).toBeNull();
    expect(await reboundOf(t.db, "house-sable", after(1))).toMatchObject({ finale: true, said: [] });
    await t.db.query(`delete from ceremonies`);
    await hold({ heldAt: null, lead: "house-juniper" });
    expect(await reboundOf(t.db, "house-juniper", after(1))).toBeNull();
    await t.db.query(`delete from ceremonies`);
    await hold({ lead: "house-juniper", lines: null });
    expect(await reboundOf(t.db, "house-juniper", after(1))).toBeNull();
  });
});

const R: Rebound = { day: 1, stage: "raw", lead: "Teo", week: 2, finale: false, heldOn: "2026-12-13", heldAt: SUNDAY.toISOString(), said: ["I thought the lighthouse story landed."] };

describe("what the character is told and says", () => {
  it("the prompt lines say what aired, where they are in the week, and what it must never turn into", () => {
    const raw = reboundPromptLines(R).join("\n");
    expect(raw).toMatch(/day 1 of 7 since Teo sent you home at the rose ceremony on Sunday, December 13 \(week 2\)/);
    expect(raw).toContain('"I thought the lighthouse story landed."');
    expect(raw).toMatch(/never guess who wins/);
    expect(raw).toMatch(/a bruise, not a crisis/);
    const stages = (["raw", "processing", "opening"] as const).map((stage, i) => reboundPromptLines({ ...R, stage, day: 1 + i * 2 })[2]);
    expect(new Set(stages).size).toBe(3);
    expect(reboundPromptLines({ ...R, finale: true, said: [] }).join("\n")).toMatch(/at the finale on Sunday, December 13, Teo gave the final rose to someone else/);
  });

  it("the first message is written for each part of the week, passes the show's checks and ends on one question at most", () => {
    for (const stage of ["raw", "processing", "opening"] as const) {
      for (const finale of [false, true]) {
        const lines = reboundOpenerLines("Juniper Vale", { ...R, stage, finale });
        expect(lines).toHaveLength(3);
        expect(lines[0]).toContain("Juniper");
        expect(lines[0]).toContain(finale ? "final rose" : "sent me home");
        expect(lines.join(" ").match(/\?/g)?.length ?? 0).toBeLessThanOrEqual(1);
        for (const line of lines) expect(checkSheetText({ line }).ok && checkShowText({ line }).ok, line).toBe(true);
      }
    }
    expect(isTextTag(reboundOpenerTag("2026-12-13"))).toBe(true);
  });
});

function juniper(memory: Character["memory"] = null): Character {
  return {
    id: "house-juniper",
    name: "Juniper Vale",
    age: 31,
    bio: "A lighthouse keeper who hosts a ghost-story podcast.",
    house: true,
    ownerId: null,
    look: { appearance: null, hue: null, portrait: null },
    persona: { traits: ["dry", "patient", "odd"], want: "Someone who can sit in a silence" },
    pronouns: "she/her",
    voice: "Dry and unhurried.",
    dealbreaker: "Talking over the sea",
    soul: { values: "", insecurities: "", humor: "", boundaries: "", romantic: "", communication: "", local_only: true, signals: null },
    baseSignals: {} as Character["baseSignals"],
    signals: {} as Character["signals"],
    memory,
    record: {} as Character["record"],
    extras: {} as Character["extras"],
    thisWeek: null,
  } as Character;
}

describe("in a thread", () => {
  const base = { turns: [{ role: "user" as const, text: "hey, you ok?" }], facts: [], summary: null, length: "normal" as const, avoid: [], now: after(1) };

  it("the prompt carries the week only while there is one, and counts it as the character's state", () => {
    const lines = reboundPromptLines(R);
    const withIt = companionMessages({ ...base, character: juniper(), rebound: lines });
    expect(withIt[0].content).toContain("The week you're having");
    for (const l of lines) expect(withIt[0].content).toContain(`- ${l}`);
    const without = companionMessages({ ...base, character: juniper() });
    expect(without[0].content).not.toContain("The week you're having");
    expect(promptLayers({ ...base, character: juniper(), rebound: lines }, withIt).state).toBeGreaterThan(promptLayers({ ...base, character: juniper() }, without).state);
  });

  it("saying the lead sent it home is no spoiler that week; how a date with the lead ended still is", () => {
    const people = [{ name: "Teo Brandt", house: true, dates: 2, last_at: "2026-12-10T20:00:00Z" }];
    const c = juniper({ people } as unknown as Character["memory"]);
    const sentHome = "I was sent home by Teo on Sunday. I'm fine. I'm talking to the gulls about it.";
    const ending = "Teo and I? We left it as friends after the second one.";
    // Outside the week, both are held back in a stranger's thread, as before.
    const plain = guardContextFor(c, false, null, "hey");
    expect(replyGuard(sentHome, plain)?.hit).toBe("spoiler");
    expect(replyGuard(ending, plain)?.hit).toBe("spoiler");
    // In it, the ceremony is hers to talk about; the dates' endings aren't.
    const week = guardContextFor(c, false, null, "hey", "Teo");
    expect(replyGuard(sentHome, week)).toBeNull();
    expect(replyGuard(ending, week)?.hit).toBe("spoiler");
    // Someone else's rose is still not hers to give away.
    expect(replyGuard("Sable got the rose, obviously.", guardContextFor(juniper({ people: [...people, { name: "Sable Quist", house: true, dates: 1 }] } as unknown as Character["memory"]), false, null, "hey", "Teo"))?.hit).toBe("spoiler");
  });
});

describe("texting them that week", () => {
  let prompts: ChatMessage[][] = [];
  /** What the writer says when it's to open in Spanish. */
  let inSpanish: string[] = [];
  beforeEach(() => {
    prompts = [];
    inSpanish = [];
    vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
    vi.stubEnv("COMPANION_OPEN", "1");
    vi.spyOn(console, "log").mockImplementation(() => {});
    setCompanionModelForTests({
      async complete(messages) {
        const system = messages[0]?.content ?? "";
        if (system.startsWith("You check one message")) return `{"risk": false}`;
        if (system.startsWith("You are ")) prompts.push(messages);
        if (system.includes("You've written")) return JSON.stringify({ texts: inSpanish });
        return JSON.stringify({ messages: ["It's been a week.", "Ask me tomorrow."] });
      },
    });
  });
  afterEach(() => {
    setCompanionModelForTests(null);
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });
  const texts = async (threadId: string) =>
    (await t.db.query<{ role: string; text: string; action: string | null; model: string | null }>(`select role, text, action, model from companion_messages where thread_id = $1 and role = 'character' order by created_at, id`, [threadId])).rows;

  it("a new thread opens from where they are, written (no model call), and the reply's prompt carries the week", async () => {
    await hold({ lead: "house-juniper", exits: [{ id: "house-juniper", by: "lead", lines: ["I thought the lighthouse story landed."] }] });
    const me = crypto.randomUUID();
    const o = await openThread(t.db, me, "house-juniper", after(1));
    if (!o.ok) throw new Error(o.error);
    expect(prompts).toHaveLength(0);
    const opened = await texts(o.thread_id);
    expect(opened.map((m) => m.text)).toEqual(reboundOpenerLines("Juniper Vale", { ...R, day: 2 }));
    expect(opened.every((m) => m.action === "rebound:2026-12-13" && m.model === null)).toBe(true);

    const sent = await sendMessage(t.db, me, o.thread_id, "I watched it. That was rough.", after(1, 1));
    expect(sent.ok).toBe(true);
    const system = prompts.at(-1)?.[0].content ?? "";
    expect(system).toContain("The week you're having");
    expect(system).toMatch(/day 2 of 7 since Teo sent you home/);
    expect(system).toContain("I thought the lighthouse story landed.");
  });

  it("opens there in the language of the page too, or the usual way when that can't be said", async () => {
    await hold({ lead: "house-juniper", exits: [{ id: "house-juniper", by: "lead", lines: [] }] });
    const opened = async () => {
      const o = await openThread(t.db, crypto.randomUUID(), "house-juniper", after(1), { lang: "es" });
      if (!o.ok) throw new Error(o.error);

      return texts(o.thread_id);
    };
    expect((await opened()).some((m) => m.action?.startsWith("rebound:"))).toBe(false);
    inSpanish = reboundOpenerLines("Juniper Vale", { ...R, day: 2 }).map((_, i) => `Teo me mandó a casa el domingo (${i + 1}).`);
    expect((await opened()).map((m) => m.text)).toEqual(inSpanish);
  });

  it("after the week, and for anyone not sent home, a thread opens the usual way", async () => {
    await hold({ lead: "house-juniper", exits: [{ id: "house-juniper", by: "lead", lines: [] }] });
    const late = await openThread(t.db, crypto.randomUUID(), "house-juniper", after(8));
    const other = await openThread(t.db, crypto.randomUUID(), "house-dex", after(1));
    if (!late.ok || !other.ok) throw new Error("no thread");
    for (const id of [late.thread_id, other.thread_id]) expect((await texts(id)).some((m) => m.action?.startsWith("rebound:"))).toBe(false);
    expect(prompts.every((p) => !p[0].content.includes("The week you're having"))).toBe(true);
  });
});

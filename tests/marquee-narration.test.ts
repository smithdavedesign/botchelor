// Narration on the show's marquee dates (lib/watch.ts createTemplateParty `marquee`, lib/narrate-date.ts narrateForSave,
// lib/stories.ts houseStory; David, 2026-11-30): the Sunday premiere's date is narrated for everyone who watches it, on
// by default behind MARQUEE_NARRATION, with its story kept; its prose stays outside their heads (the 💭 thoughts show
// beside each line already); a narrator that fails never fails the date. No paid model: a prompt-answering fake.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setConversationEnabledForTests } from "@/lib/conversation";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { marqueeNarrationOn, narratedTastePerDay, NARRATED_TASTE_PER_DAY, showNarrationOn } from "@/lib/marquee-narration-switch";
import { setModelForTests, type ChatMessage } from "@/lib/model";
import { CLOSE_ON_OUTSIDE, narrationPrompt } from "@/lib/narration";
import { setSeasonFormatForTests } from "@/lib/season-format-store";
import { storyFor } from "@/lib/stories";
import { runSundayPremiere } from "@/lib/sunday-premiere";
import { createTemplateParty, getRoomState } from "@/lib/watch";
import { scriptOutcome, startTestDb } from "./helpers";
import { promptModel } from "./prompt-model";

const [A, B] = HOUSE_CHARACTERS.slice(0, 2).map((c) => c.id);
const NARRATOR = "You are the narrator of a story told in dialogue";
const STORY = "You turn a transcript";

/** The narrator's answer for whatever lines it was given: a beat each. */
const beatsFor = (messages: ChatMessage[]): string => {
  const user = messages.find((m) => m.role === "user")?.content ?? "";
  const count = (user.split("The lines to narrate, numbered:")[1] ?? "").split("\n").filter((l) => /^\d+\. /.test(l)).length;
  return JSON.stringify({ beats: Array.from({ length: count }, (_, i) => ({ n: i + 1, before: `She set the cup down, slowly, the ${i + 1}th time.`, after: "" })) });
};
const STORY_JSON = JSON.stringify({ title: "The ferry and the bees", paragraphs: ["They took the table by the window and the waiter left them two menus.", "\"Ferries are underrated,\" he said, and she laughed into her glass."] });

/** A model for the whole date, with the narrator and the story answered (or failing, with `down`). */
const dateModel = (down = false) =>
  promptModel({
    other: (m) => {
      const s = m[0]?.content ?? "";
      if (s.startsWith(NARRATOR)) return down ? new Error("narrator down") : beatsFor(m);
      if (s.startsWith(STORY)) return down ? new Error("narrator down") : STORY_JSON;
    },
  });

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
/** The pass the hour before the first narrated premiere: the clock is pinned there for every test. */
const PASS = new Date(Date.UTC(2026, 11, 6, 22, 20));
beforeEach(async () => {
  vi.useFakeTimers({ now: PASS, toFake: ["Date"] });
  await t.reset();
  await t.db.query("delete from stories");
  setConversationEnabledForTests(true);
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  setConversationEnabledForTests(false);
  setModelForTests(null);
  setSeasonFormatForTests(null);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

type Row = { transcript: { dialogue: string; beat?: { before: string; after: string } }[]; setup: { style?: string }; generated_with: { marquee?: boolean; narration?: Record<string, unknown> } };
const episodeOf = async (partyId: string) =>
  (await t.db.query<Row & { id: string }>(`select e.id, e.transcript, e.setup, e.generated_with from watch_parties w join episodes e on e.id = w.episode_id where w.id = $1`, [partyId])).rows[0];
const asked = (model: ReturnType<typeof promptModel>, start: string) => model.seen.filter((x) => x.messages[0]?.content.startsWith(start));

describe("the switches (lib/marquee-narration-switch.ts)", () => {
  it("marquee narration is on unless MARQUEE_NARRATION=0, and never with WRITING_STYLES off", () => {
    expect(marqueeNarrationOn({})).toBe(true);
    expect(marqueeNarrationOn({ MARQUEE_NARRATION: "1" })).toBe(true);
    expect(marqueeNarrationOn({ MARQUEE_NARRATION: "0" })).toBe(false);
    expect(marqueeNarrationOn({ WRITING_STYLES: "admins" })).toBe(true);
    expect(marqueeNarrationOn({ WRITING_STYLES: "0" })).toBe(false);
    expect(marqueeNarrationOn({ WRITING_STYLES: "off" })).toBe(false);
    expect(showNarrationOn({})).toBe(true);
    expect(showNarrationOn({ SHOW_NARRATION: "0" })).toBe(false);
    expect(showNarrationOn({ WRITING_STYLES: "0" })).toBe(false);
  });

  it("the companion's taste is three a day unless COMPANION_NARRATED_TASTE says otherwise; none with WRITING_STYLES off", () => {
    expect(narratedTastePerDay({})).toBe(NARRATED_TASTE_PER_DAY);
    expect(narratedTastePerDay({ COMPANION_NARRATED_TASTE: "5" })).toBe(5);
    expect(narratedTastePerDay({ COMPANION_NARRATED_TASTE: "0" })).toBe(0);
    expect(narratedTastePerDay({ COMPANION_NARRATED_TASTE: "lots" })).toBe(NARRATED_TASTE_PER_DAY);
    expect(narratedTastePerDay({ COMPANION_NARRATED_TASTE: "900" })).toBe(50);
    expect(narratedTastePerDay({ WRITING_STYLES: "0" })).toBe(0);
  });
});

describe("the narrator outside their heads (narrationPrompt `outside`)", () => {
  it("swaps the flicker of thought for the subtext between the lines; every other rule stays", () => {
    const input = { rating: "pg" as const, people: [{ name: "Mara" }, { name: "Dex" }], place: null, lines: [{ who: "Mara", dialogue: "You're early." }] };
    const inside = narrationPrompt(input)[0].content;
    const outside = narrationPrompt({ ...input, outside: true })[0].content;
    expect(inside).toContain("a flicker of what they think");
    expect(outside).not.toContain("a flicker of what they think");
    expect(outside).toContain(`- ${CLOSE_ON_OUTSIDE}`);
    expect(CLOSE_ON_OUTSIDE).toContain("never tell a thought");
    // The rest of the prompt is the same prompt: the PG rule, the words never changed, no event added.
    expect(outside.replace(CLOSE_ON_OUTSIDE, "")).toBe(inside.replace(/Third person, past tense, close on[^\n]*/, ""));
  });
});

describe("a marquee date (createTemplateParty `marquee`)", () => {
  it("is narrated before it's saved, its story is kept, and the room plays the prose with the lines", async () => {
    scriptOutcome({ ending: "second_date" });
    const model = dateModel();
    setModelForTests(model);
    const made = await createTemplateParty(t.db, A, B, { marquee: true });
    if (!made?.ok) throw new Error("no room");
    const ep = await episodeOf(made.id);
    expect(ep.transcript.length).toBeGreaterThan(0);
    // Every line has its prose; the words are the lines' own.
    expect(ep.transcript.every((l) => l.beat?.before.startsWith("She set the cup down"))).toBe(true);
    expect(ep.transcript[0].dialogue).toBe("Ferries are underrated. Have you ever taken one just to turn around and come back?");
    expect(ep.setup.style).toBe("narrated");
    expect(ep.generated_with.marquee).toBe(true);
    expect(ep.generated_with.narration).toMatchObject({ beats: ep.transcript.length, of: ep.transcript.length, held: 0, failed: false });
    // The lines carry thoughts (a 💭 each), so the narrator was told to stay outside their heads, in batches of eight.
    const calls = asked(model, NARRATOR);
    expect(calls).toHaveLength(Math.ceil(ep.transcript.length / 8));
    expect(calls[0].messages[0].content).toContain(CLOSE_ON_OUTSIDE);
    expect(calls[0].messages[0].content).toContain("This is a PG dating show");
    // Its story, kept for everyone (owner none), told once.
    expect(asked(model, STORY)).toHaveLength(1);
    expect(await storyFor(t.db, "episode", ep.id, null)).toMatchObject({ title: "The ferry and the bees" });
    // The room plays the prose with each line (the thread under the stage reads `beat`), once the clock has run.
    await t.db.query(`update watch_parties set starts_at = $2 where id = $1`, [made.id, new Date(PASS.getTime() - 20 * 60_000).toISOString()]);
    const room = (await getRoomState(t.db, made.id, null, PASS))!;
    expect(room.turns.length).toBe(ep.transcript.length);
    expect(room.turns.every((l) => Boolean(l.beat?.before))).toBe(true);
  });

  it("an ordinary house room is narrated too, on the free director, with no story (2026-12-10: the main show had none)", async () => {
    scriptOutcome({ ending: "friends" });
    const model = dateModel();
    setModelForTests(model);
    const made = await createTemplateParty(t.db, A, B, {});
    if (!made?.ok) throw new Error("no room");
    const ep = await episodeOf(made.id);
    expect(ep.transcript.length).toBeGreaterThan(0);
    expect(ep.transcript.every((l) => l.beat?.before.startsWith("She set the cup down"))).toBe(true);
    expect(ep.setup.style).toBe("narrated");
    expect(ep.generated_with.marquee).toBeUndefined();
    expect(ep.generated_with.narration).toMatchObject({ beats: ep.transcript.length, failed: false });
    expect(asked(model, STORY)).toHaveLength(0);
    expect(await storyFor(t.db, "episode", ep.id, null)).toBeNull();
  });

  it("SHOW_NARRATION=0 airs a house room as script lines, MARQUEE_NARRATION=0 a marquee one, neither with a story", async () => {
    for (const [opts, key] of [[{}, "SHOW_NARRATION"], [{ marquee: true }, "MARQUEE_NARRATION"]] as const) {
      vi.stubEnv(key, "0");
      scriptOutcome({ ending: "friends" });
      const model = dateModel();
      setModelForTests(model);
      const made = await createTemplateParty(t.db, A, B, opts);
      if (!made?.ok) throw new Error("no room");
      const ep = await episodeOf(made.id);
      expect(ep.transcript.length).toBeGreaterThan(0);
      expect(ep.transcript.some((l) => l.beat)).toBe(false);
      expect(ep.setup.style).toBeUndefined();
      expect(ep.generated_with.narration).toBeUndefined();
      expect(asked(model, NARRATOR)).toHaveLength(0);
      expect(asked(model, STORY)).toHaveLength(0);
      expect(await storyFor(t.db, "episode", ep.id, null)).toBeNull();
      vi.unstubAllEnvs();
    }
  });

  it("still airs when the narrator is down: script lines, the failure kept on the date, no story", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    scriptOutcome({ ending: "friends" });
    setModelForTests(dateModel(true));
    const made = await createTemplateParty(t.db, A, B, { marquee: true });
    if (!made?.ok) throw new Error("no room");
    const ep = await episodeOf(made.id);
    expect(ep.transcript.length).toBeGreaterThan(0);
    expect(ep.transcript.some((l) => l.beat)).toBe(false);
    expect(ep.setup.style).toBeUndefined();
    expect(ep.generated_with.narration).toMatchObject({ beats: 0, failed: true });
    expect(await storyFor(t.db, "episode", ep.id, null)).toBeNull();
  });
});

describe("the Sunday premiere is a marquee date", () => {
  it("the pass the hour before builds the premiere's date narrated (the first: 2026-12-06)", async () => {
    setSeasonFormatForTests("botchelor");
    const season = "2026-12-01";
    await t.db.query(`insert into season_casts (season_id, character_id, slot, source) values ($1, $2, 0, 'lead')`, [season, A]);
    for (const [i, id] of HOUSE_CHARACTERS.slice(1, 4).map((c) => c.id).entries()) {
      await t.db.query(`insert into season_casts (season_id, character_id, slot, source) values ($1, $2, $3, 'suitor')`, [season, id, i + 1]);
    }
    scriptOutcome({ ending: "friends" });
    const model = dateModel();
    setModelForTests(model);
    const run = (await runSundayPremiere(t.db, PASS, { BOTCHELOR_AIR_WINDOW_MINUTES: "0" }))!;
    expect(run).toMatchObject({ sunday: "2026-12-06", kind: "weekly", built: true });
    const party = (await t.db.query<{ id: string }>(`select id from watch_parties where kind = 'premiere'`)).rows[0];
    const ep = await episodeOf(party.id);
    expect(ep.generated_with.marquee).toBe(true);
    expect(ep.transcript.length).toBeGreaterThan(0);
    expect(ep.transcript.every((l) => Boolean(l.beat))).toBe(true);
  });
});

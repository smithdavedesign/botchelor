import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { HOBBY_MAX, PROMPT_ANSWER_MAX } from "@/lib/field-limits";
import de from "@/lib/i18n/messages/de";
import es from "@/lib/i18n/messages/es";
import fr from "@/lib/i18n/messages/fr";
import id from "@/lib/i18n/messages/id";
import ja from "@/lib/i18n/messages/ja";
import ko from "@/lib/i18n/messages/ko";
import pt from "@/lib/i18n/messages/pt";
import { performedBy, performingNow } from "@/lib/house-bots";
import { KINDS, kindWhat, kindWhatOfLabel, kindLabel } from "@/lib/kinds";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { deckCardWhat } from "@/lib/mcp/dispatcher";
import { TOOL_DEFS } from "@/lib/mcp/tool-defs";
import { bookedPlace, movePlace, placeProposal, venueFor } from "@/lib/places";
import { dateExtra, keyDateLines, lastDateFacts, replyMessages } from "../scripts/loop/crowd.mjs";
import { episodeJson, HOUSE_PARTNER_ID, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// The 2026-12-04-1017 and -1047 visitor runs: #2681 #2682 #2683 #2684 #2685 #2686.

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

describe("#2681: a house-run bot's text knows what happened on their latest date", () => {
  const transcript = [
    "Ottoline: Do you always carry a spare button?",
    "Ines: Always. My grandmother sewed one into every coat.",
    "Ines: What's the strangest thing you ever lost?",
    "Ottoline: A whole accordion, on a night bus to Leeds.",
    "Ines: A whole accordion!",
    "Ottoline: It played itself all the way to the depot.",
    "Ines: I'd like to hear the rest of that one.",
    "Ottoline: Then you'll have to come to the depot with me.",
  ];
  const items = [
    { kind: "date", from: "show", episode_id: "ep-9", number: 1, venue: "The late bookshop", ending: "A second date", text: "📅 Date 1 at The late bookshop → wants a second date" },
    { from: "them", text: "Still thinking about that bus." },
  ];
  const agent = (lines = transcript) => {
    const calls: Any[] = [];
    return { calls, tool: async (name: string, args: Any) => (calls.push([name, args]), { episode: { lines } }) };
  };

  it("keeps each question asked on the date with the answer that came next, and how it closed", () => {
    const said = keyDateLines(transcript, "Ines Varga-Holm", "Ottoline Brisk");
    expect(said).toContainEqual({ mine: true, text: "What's the strangest thing you ever lost?" });
    expect(said).toContainEqual({ mine: false, text: "A whole accordion, on a night bus to Leeds." });
    expect(said.at(-1)).toEqual({ mine: false, text: "Then you'll have to come to the depot with me." });
    // In the date's order, both sides, never more than max.
    expect(said.map((l) => l.text)).toEqual([
      "Do you always carry a spare button?",
      "Always. My grandmother sewed one into every coat.",
      "What's the strangest thing you ever lost?",
      "A whole accordion, on a night bus to Leeds.",
      "I'd like to hear the rest of that one.",
      "Then you'll have to come to the depot with me.",
    ]);
    expect(keyDateLines(transcript, "Ines Varga-Holm", "Ottoline Brisk", { max: 3 })).toHaveLength(3);
    expect(keyDateLines([], "Ines", "Ottoline")).toEqual([]);
  });

  it("reads the date from the thread's marker: its number, place, ending, the key lines and its own last lines", async () => {
    const a = agent();
    const facts = await lastDateFacts(a, items, "Ines Varga-Holm", "Ottoline Brisk");
    expect(a.calls).toEqual([["get_episode", { episode_id: "ep-9", transcript_only: true }]]);
    expect(facts).toMatchObject({ number: 1, where: "The late bookshop", ending: "A second date" });
    expect(facts!.mine).toEqual(["What's the strangest thing you ever lost?", "A whole accordion!", "I'd like to hear the rest of that one."]);
    expect(await lastDateFacts(a, [{ from: "them", text: "hi" }], "Ines", "Ottoline")).toBeNull();
    const failing = { tool: async () => Promise.reject(new Error("down")) };
    expect(await lastDateFacts(failing, items, "Ines", "Ottoline")).toBeNull();
    expect(await dateExtra(failing, items, "Ines", "Ottoline")).toEqual({});
  });

  it("puts that night in the text prompt as facts both of them know, never as lines to avoid", async () => {
    const extra = await dateExtra(agent(), items, "Ines Varga-Holm", "Ottoline Brisk");
    expect(extra.dateLines).toHaveLength(3);
    const me = { sheet: { name: "Ines Varga-Holm", age: 31, bio: "Restores old coats.", traits: ["warm"], want: "someone with stories", voice: "warm, curious" }, lines: [], texts: [] };
    const system = replyMessages({ kind: "text", me, partner: { name: "Ottoline Brisk", pronouns: "she/her" }, history: [{ name: "Ottoline Brisk", text: "Still thinking about that bus." }], extra })[0].content;
    expect(system).toContain("What happened on your last date with Ottoline (date 1, at The late bookshop, it ended: A second date).");
    expect(system).toContain("Ines: What's the strangest thing you ever lost? / Ottoline: A whole accordion, on a night bus to Leeds.");
    expect(system).toMatch(/facts about that night that you both remember: .* what Ottoline told you there you already know\./);
    // #1854: context, not a list of lines to dodge; and the #2640 line isn't said twice.
    expect(system).not.toMatch(/avoid|don't say|never say these/i);
    expect(system).not.toContain("you told them:");
  });
});

describe("#2682: a card's what is the character's kind, never a bare Human", () => {
  it("says it as a kind of character", () => {
    expect(kindWhat({ kind: "human" })).toBe("🧑 human character");
    expect(kindWhat({ kind: "vampire" })).toBe("🧛 vampire character");
    expect(kindWhat({ kind: "other", kind_label: "Lighthouse spirit" })).toBe("✨ Lighthouse spirit character");
    expect(kindWhat({ kind: "other" })).toBe("✨ another kind of character");
    expect(kindWhat({})).toBeNull();
    // Every kind, from its id or from the web's label, reads the same.
    for (const k of KINDS) {
      const what = kindWhat({ kind: k.id })!;
      expect(what).toMatch(/ character$/);
      expect(what).not.toMatch(/\bHuman\b/);
      expect(kindWhatOfLabel(kindLabel({ kind: k.id }))).toBe(what);
    }
    expect(kindWhatOfLabel(kindLabel({ kind: "other", kind_label: "Lighthouse spirit" }))).toBe("✨ Lighthouse spirit character");
    expect(kindWhatOfLabel(null)).toBeNull();
  });

  it("a house-cast deck card says human character, and made_by stays who plays it", () => {
    expect(deckCardWhat({ id: "x", kind: "🧑 Human", made_by: "house" })).toEqual({ id: "x", what: "🧑 human character", made_by: "house" });
  });
});

describe("#2683: a gallery that isn't art isn't the museum", () => {
  it("keeps the words of a fly gallery, a shooting gallery and the like", () => {
    for (const say of ["the fly gallery", "a shooting gallery", "the peanut gallery", "the press gallery", "the public gallery", "the whispering gallery", "the minstrels' gallery"]) {
      expect(movePlace(say, "Ada Lumen", "Bo Quill"), say).toMatch(/^elsewhere@/);
      expect(bookedPlace(say, "Ada Lumen", "Bo Quill"), say).toMatch(/^elsewhere@/);
      expect(venueFor(say), say).toBeNull();
    }
    expect(movePlace("the fly gallery", "Ada Lumen", "Bo Quill")).toBe("elsewhere@the fly gallery");
    expect(placeProposal("come up to the fly gallery with me", "Ada Lumen", "Bo Quill")).toEqual({ place: "elsewhere@the fly gallery", strong: true });
  });

  it("an art gallery, a gallery of something, or the gallery alone is still the museum", () => {
    for (const say of ["the gallery", "the art gallery", "a gallery of old maps", "the portrait gallery", "the galleries"]) {
      expect(movePlace(say, "Ada Lumen", "Bo Quill"), say).toBe("museum_night");
      expect(venueFor(say), say).toBe("museum_night");
    }
    expect(placeProposal("meet me at the art gallery", "Ada Lumen", "Bo Quill")).toEqual({ place: "museum_night", strong: true });
  });
});

describe("#2684: who performed a date with a house-run bot", () => {
  const t = (s: string) => s;
  it("names a house-run bot as one, not as a character's agent", () => {
    expect(performedBy(t, false, 0)).toBe("Performed by its creator's AI");
    expect(performedBy(t, true, 0)).toBe("Performed by both characters' agents");
    expect(performedBy(t, true, 1)).toBe("Performed by an agent and a house-run bot");
    expect(performedBy(t, true, 2)).toBe("Performed by two house-run bots");
    expect(performingNow(t, true, 1)).toMatch(/^An agent and a house-run bot are performing this date/);
    expect(performingNow(t, true, 2)).toMatch(/^Two house-run bots are performing this date/);
    expect(performingNow(t, true, 0)).toMatch(/^Each character's own agent/);
  });

  it("has every new line in every catalog", () => {
    const lines = [
      "Performed by an agent and a house-run bot",
      "Performed by two house-run bots",
      "An agent and a house-run bot are performing this date, taking turns. The ending is already decided.",
      "Two house-run bots are performing this date, taking turns. The ending is already decided.",
    ];
    for (const [lang, catalog] of Object.entries({ de, es, fr, id, ja, ko, pt })) {
      const text = JSON.stringify(catalog);
      for (const l of lines) expect(text, `${lang}: ${l}`).toContain(JSON.stringify(l));
    }
  });
});

describe("#2686: create_character says the hobby and prompt-answer lengths", () => {
  it("from the validator's own limits", () => {
    const def = TOOL_DEFS.find((x) => x.name === "create_character")!;
    expect(def.description).toContain(`answer (≤ ${PROMPT_ANSWER_MAX} chars)}`);
    expect(def.description).toContain(`hobbies (≤ ${HOBBY_MAX} chars)`);
    expect([HOBBY_MAX, PROMPT_ANSWER_MAX]).toEqual([30, 200]);
  });
});

describe("#2685: my_status compact: min leaves the standing blocks out", () => {
  let db: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    db = await startTestDb();
  });
  afterAll(async () => {
    await db.close();
  });
  beforeEach(async () => {
    await db.reset();
  });

  const rpc = async (method: string, params: Any, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
  const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
  const PROFILE = {
    prompts: [
      { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
      { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
    ],
    hobbies: ["Hiking", "Old maps"],
  };
  async function agent(name: string) {
    const c: McpContext = {};
    await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop40-2685-test" } }, c);
    const ctx = { sessionId: c.issuedSessionId };
    const r = await call("create_character", validCharacter({ name, open_to_dates: true, keep_name: true, extras: PROFILE }), ctx);
    if (r.isError) throw new Error(r.content[0].text);
    return { ctx, id: r.structuredContent.character.id as string };
  }

  it("leaves out latest_dates and predictions, says so, and include still sends them", async () => {
    const A = await agent("Ada Lumen");
    scriptOutcome({ ending: "friends" });
    scriptedModel([episodeJson()]);
    const booked = await call("go_on_date", { character_id: A.id, partner_id: HOUSE_PARTNER_ID }, A.ctx);
    expect(booked.isError).toBeFalsy();
    const B = await agent("Bo Quill");
    expect((await call("predict", { episode_id: booked.structuredContent.episode.id, pick: "friends" }, B.ctx)).isError).toBeFalsy();

    const full = (await call("my_status", { include: ["all"] }, A.ctx)).structuredContent;
    expect(full.latest_dates).toBeDefined();
    const min = (await call("my_status", { compact: "min" }, A.ctx)).structuredContent;
    expect(min.latest_dates).toBeUndefined();
    expect(min.others).toBeUndefined();
    expect(min.left_out.blocks).toEqual(["latest_dates"]);
    expect(min.left_out.back).toMatch(/include: \["predictions"\] sends predictions and points_ledger, \["latest_dates"\]/);
    expect(min.characters).toEqual([{ id: A.id, name: "Ada Lumen" }]);
    const asked = (await call("my_status", { compact: "min", include: ["latest_dates"] }, A.ctx)).structuredContent;
    expect(asked.latest_dates).toEqual(full.latest_dates);
    expect(asked.left_out).toBeUndefined();

    const bFull = (await call("my_status", { include: ["all"] }, B.ctx)).structuredContent;
    expect(bFull.predictions.open).toBe(1);
    const bMin = (await call("my_status", { compact: "min" }, B.ctx)).structuredContent;
    expect(bMin.predictions).toBeUndefined();
    expect(bMin.left_out.blocks).toContain("predictions");
    expect((await call("my_status", { compact: "min", include: ["predictions"] }, B.ctx)).structuredContent.predictions.open).toBe(1);
    expect((await call("my_status", { compact: "min", include: ["all"] }, B.ctx)).structuredContent.predictions.open).toBe(1);
  });
});

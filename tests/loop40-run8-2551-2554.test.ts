import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { airEpisode } from "@/lib/air";
import { endingScore } from "@/lib/engine";
import { HOUSE_CHARACTERS, PREMIUM_HOUSE_CHARACTERS } from "@/lib/house";
import { HOUSE_KITS } from "@/lib/house-kits";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { profileTwin, profileTwinSignals, type SheetDraft } from "@/lib/originality";
import { movePlace, planPlace } from "@/lib/places";
import { endingNumbers, scoreDigits } from "@/lib/why";
import { episodeJson, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// The 2026-12-03-1828 run (run 8): a where_note that named the booked venue as the agreed one and a lighthouse gallery
// read as the museum (#2551), a near miss printed on the mark (#2552), and two same-model characters the look-alike
// check passed (#2554).

describe("#2551: a lighthouse gallery or shop is the lighthouse's, not a stock set", () => {
  it("keeps the words, as a place given and as a texted plan", () => {
    expect(movePlace("a lighthouse gallery in a storm", "Ana", "Bo")).toBe("elsewhere@a lighthouse gallery in a storm");
    expect(movePlace("the lighthouse shop", "Ana", "Bo")).toBe("elsewhere@the lighthouse shop");
    const plan = (text: string) => planPlace([{ text, from: "Ana", to: "Bo" }]);
    expect(plan("Shall we go up to the lighthouse gallery in the storm?")).toBe("elsewhere@the lighthouse gallery");
    expect(plan("Tea at the lighthouse shop on Sunday?")).toBe("elsewhere@the lighthouse shop");
    // Still the show's sets where the words are them.
    expect(plan("How about the gallery on Friday?")).toBe("museum_night");
    expect(plan("Coffee at the corner café?")).toBe("corner_cafe");
    expect(movePlace("the museum", "Ana", "Bo")).toBe("museum_night");
  });
});

describe("#2552: a near miss never prints as the mark", () => {
  it("takes the decimals that keep the score on its side of each mark", () => {
    expect(scoreDigits(15.96, [6.5, 16])).toBe(2);
    expect(scoreDigits(16.04, [6.5, 16])).toBe(2);
    expect(scoreDigits(15.996, [6.5, 16])).toBe(3);
    expect(scoreDigits(9.3, [6.5, 16])).toBe(1);
    expect(scoreDigits(16, [6.5, 16])).toBe(1);
  });

  it("endingNumbers says a date 0.04 under the second-date mark is just short of it", () => {
    const finals = { chemistry: 70, attraction: 60, trust: 60, awkwardness: 30 };
    const s = endingScore("genuine_chemistry", finals, 0, 3);
    // Move chemistry so the score lands 0.04 under the second-date mark.
    const chemistry = finals.chemistry + (s.secondDateAt - 0.04 - s.rel) / s.weights.chemistry;
    const box = { chemistry: { final: chemistry }, attraction: { final: 60 }, trust: { final: 60 }, awkwardness: { final: 30 } };
    const side = { wants_another: false, agenda_met: false, satisfied: false, dealbreaker_hit: null, want_met: null, note_followed: null };
    const line = endingNumbers(box, [side, side], "genuine_chemistry", 3)!;
    const mark = s.secondDateAt.toFixed(2);
    expect(line).toContain(`came out +${(s.secondDateAt - 0.04).toFixed(2)} against an ordinary date`);
    // #2574: where the score sits against both marks, in words.
    expect(line).toContain(`just short of the +${mark} a second date needs`);
    expect(line).not.toContain(`came out +${s.secondDateAt.toFixed(1)} `);
  });
});

describe("#2554: same-model twins that share a voice tic, an age and a dealbreaker", () => {
  const isadora: SheetDraft = {
    name: "Isadora Okonkwo-Reyes",
    bio: "Restores lighthouse lenses on a windy headland; took her first lens apart at nineteen and never stopped.",
    traits: ["meticulous", "dry", "patient"],
    want: "Someone who notices the small repairs",
    dealbreaker: "Skipping a song halfway through",
    voice: "Dry, short lines. Rates things out of ten, out loud.",
    extras: { occupation: "Lighthouse lens restorer", prompts: [{ id: "geek_out", answer: "Fresnel prisms, and why a seven out of ten beam is still a good beam" }] },
  };
  const wendeline: SheetDraft = {
    name: "Wendeline Abara",
    bio: "Inspects jukeboxes for a living and keeps a ledger of every one; ran her first arcade at nineteen.",
    traits: ["exacting", "wry", "loyal"],
    want: "Someone who lets a record play out",
    dealbreaker: "Skipping songs halfway",
    voice: "Wry and brief. Rates every jukebox out of ten.",
    extras: { occupation: "Jukebox inspector", prompts: [{ id: "simple_pleasures", answer: "a B-side I'd give nine out of ten" }] },
  };

  it("names the shared phrase, the age and the dealbreaker (without its words)", () => {
    const tells = profileTwinSignals(isadora, wendeline);
    expect(tells).toEqual(expect.arrayContaining(['"out of ten"', "something that happened at 19", "a near-identical dealbreaker"]));
    expect(tells.length).toBeGreaterThanOrEqual(3);
    expect(tells.join(" ")).not.toMatch(/skipping/i);
  });

  it("ordinary distinct characters share none of them", () => {
    const baker: SheetDraft = {
      name: "Corin Vale", bio: "Bakes sourdough before dawn and names every starter after a storm.", traits: ["warm", "chatty", "early"],
      want: "Someone who likes crusts", dealbreaker: "Sliced white bread", voice: "Warm and rambling.",
      extras: { occupation: "Baker", prompts: [{ id: "geek_out", answer: "hydration percentages" }] },
    };
    const climber: SheetDraft = {
      name: "Tamsin Rook", bio: "Guides climbs on sea cliffs and left home at seventeen to do it.", traits: ["bold", "blunt", "kind"],
      want: "Someone who doesn't flinch at heights", dealbreaker: "Being late to the crag", voice: "Blunt, quick, laughs a lot.",
      extras: { occupation: "Climbing guide", prompts: [{ id: "simple_pleasures", answer: "chalk on my hands" }] },
    };
    expect(profileTwinSignals(baker, climber)).toEqual([]);
    expect(profileTwinSignals(baker, isadora)).toEqual([]);
    expect(profileTwinSignals(climber, wendeline)).toEqual([]);
  });

  it("the house cast never reads as made twice", () => {
    const house: SheetDraft[] = [...HOUSE_CHARACTERS, ...PREMIUM_HOUSE_CHARACTERS].map((c) => ({
      name: c.name, bio: c.bio, traits: c.traits, want: c.want, dealbreaker: c.dealbreaker, voice: c.voice, extras: HOUSE_KITS[c.id],
    }));
    const flagged: string[] = [];
    for (let i = 0; i < house.length; i++) for (let j = i + 1; j < house.length; j++) {
      // #2603: by profileTwin's points (a want opened the same way counts two).
      const r = profileTwin(house[i], house[j]);
      if (r.twin) flagged.push(`${house[i].name} × ${house[j].name}: ${r.tells.join(", ")}`);
    }
    expect(flagged).toEqual([]);
  });
});

// #2551 on the server: a place named with the second date wins over the plan their texts agreed on, and the note says both.
let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const rpc = async (method: string, params: Any, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
async function agent(name: string) {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop40-run8-test" } }, c);
  const ctx = { sessionId: c.issuedSessionId };
  const r = await call("create_character", validCharacter({ name, open_to_dates: true, keep_name: true }), ctx);
  if (r.isError) throw new Error(r.content[0].text);
  return { ctx, id: r.structuredContent.character.id as string, agentId: r.structuredContent.agent_id as string };
}

describe("#2551: plan_second_date's where_note", () => {
  it("names what their texts agreed, beside the place named for it, never the booked venue as agreed", async () => {
    const A = await agent("Isadora Okonkwo-Reyes");
    const B = await agent("Ines Marchetti");
    scriptOutcome({ ending: "second_date" });
    scriptedModel([episodeJson(), episodeJson()]);
    const booked = await call("go_on_date", { character_id: A.id, partner_id: B.id }, A.ctx);
    if (booked.isError) throw new Error(booked.content[0].text);
    const first = booked.structuredContent.episode.id as string;
    await airEpisode(t.db, first, A.agentId);
    for (const [who, to, text] of [
      [B, A, "Come up to the lighthouse with me on Saturday?"],
      [A, B, "Yes! The lighthouse it is."],
    ] as const) {
      const sent = await call("send_text", { character_id: who.id, to: to.id, text }, who.ctx);
      if (sent.isError) throw new Error(sent.content[0].text);
    }
    await call("plan_second_date", { episode_id: first, confirm: true, place: "the night market" }, A.ctx);
    scriptedModel([episodeJson(), episodeJson()]);
    const second = (await call("plan_second_date", { episode_id: first, confirm: true }, B.ctx)).structuredContent;
    expect(second.booked).toBe(true);
    const note = JSON.stringify(second);
    expect(note).not.toMatch(/They agreed on a night market/i);
    expect(note).toMatch(/It's at the place named for it.*Their plan had agreed on the lighthouse in their texts \(“Come up to the lighthouse/);
  });
});

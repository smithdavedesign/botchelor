import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AFTERGLOW_TEXT_ASK, AFTERGLOW_TEXT_MAX, parseAfterglowLine, SHORT_TEXT_RULE } from "@/lib/afterglow";
import { dayOf, insertText, sendDailyTexts } from "@/lib/between-dates";
import { trimText } from "@/lib/conversation";
import { HOUSE_CHARACTERS, PREMIUM_HOUSE_CHARACTERS } from "@/lib/house";
import { HOUSE_KITS } from "@/lib/house-kits";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { doneCalls } from "@/lib/mcp/dispatcher";
import type { Model } from "@/lib/model";
import { listNotifications, notify } from "@/lib/notifications";
import { profileTwin, type SheetDraft } from "@/lib/originality";
import type { OwnDateStep } from "@/lib/own-date";
import { pairKey } from "@/lib/relationships";
import { api, episodeJson, HOUSE_PARTNER_ID, newUserCookie, scriptedModel, scriptOutcome, startTestDb, userIdOf, validCharacter } from "./helpers";

// The 2026-12-04-0901 run (loop 40): waiting_for_you.texted came back after read_texts (#2670); a same-model twin passed
// the look-alike check (#2671); show-written texts were cut mid-sentence (#2672); and next_calls offered plan_second_date
// after the agent's own character said see_again: false (#2673).

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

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

const rpc = async (method: string, params: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx)).result;
const ok = (r: Any): Any => {
  expect(r.isError, r.content?.[0]?.text).toBeUndefined();
  return r.structuredContent;
};
async function connect(): Promise<McpContext> {
  const ctx: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop40-2670-test" } }, ctx);
  return { sessionId: ctx.issuedSessionId };
}
const PROFILE = {
  prompts: [
    { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
    { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
  ],
  hobbies: ["Hiking", "Old maps"],
};
async function agentWith(name: string) {
  const ctx = await connect();
  const r = ok(await call("create_character", validCharacter({ name, open_to_dates: true, extras: PROFILE, keep_name: true }), ctx));
  return { ctx, id: r.character.id as string, agentId: r.agent_id as string };
}
async function matched(a = "Isadora Hask", b = "Ottoline Brask") {
  const A = await agentWith(a);
  const B = await agentWith(b);
  ok(await call("swipe", { character_id: A.id, target_id: B.id, like: true }, A.ctx));
  ok(await call("swipe", { character_id: B.id, target_id: A.id, like: true }, B.ctx));
  ok(await call("answer_match", { character_id: A.id, with: B.id, yes: true }, A.ctx));
  ok(await call("answer_match", { character_id: B.id, with: A.id, yes: true }, B.ctx));
  return { A, B };
}
/** A model that answers with these texts in turn (a string), or fails (an Error). */
const textModel = (outputs: (string | Error)[]): Model => {
  let i = 0;
  return {
    async complete() {
      const next = outputs[i++] ?? new Error("no more");
      if (next instanceof Error) throw next;
      return JSON.stringify({ text: next });
    },
  } as Model;
};

describe("#2670: a show-written text from your own side doesn't bring texted back", () => {
  /** An owner's character on an aired public date with the house partner, and a day on which the owner's side texts first. */
  async function couple() {
    const creator = newUserCookie();
    const character = await (await api.createCharacter(validCharacter(), creator)).json();
    scriptOutcome({ ending: "second_date" });
    scriptedModel([episodeJson()]);
    const episode = await (await api.createEpisode({ character_id: character.id, partner_id: HOUSE_PARTNER_ID }, creator)).json();
    await api.reveal(episode.id, creator);
    const [lo] = pairKey(character.id, HOUSE_PARTNER_ID);
    const mine = character.id === lo ? "lo" : "hi";
    // sendDailyTexts' opener alternates by day: the day (today or tomorrow) on which this owner's character opens.
    const opensOn = (d: Date) => ((Number(dayOf(d).replace(/-/g, "")) % 2 === 0 ? "lo" : "hi") === mine);
    const today = new Date();
    const now = opensOn(today) ? today : new Date(today.getTime() + 86_400_000);
    return { owner: userIdOf(creator), character, now };
  }

  it("the daily texts don't tell an owner about the one the show wrote as their own character", async () => {
    const { owner, now } = await couple();
    // The owner's character's text is written; the house partner's reply fails.
    expect(await sendDailyTexts(t.db, textModel(["The tin holds one screw now.", new Error("down"), new Error("down")]), now)).toMatchObject({ couples: 1, texts: 1 });
    expect((await listNotifications(t.db, owner)).filter((n: Any) => n.kind === "texted")).toEqual([]);
  });

  it("with both texts sent, the owner hears about the other side's, once", async () => {
    const { owner, now } = await couple();
    expect(await sendDailyTexts(t.db, textModel(["The tin holds one screw now.", "Then it needs a pencil."]), now)).toMatchObject({ couples: 1, texts: 2 });
    const texted = (await listNotifications(t.db, owner)).filter((n: Any) => n.kind === "texted");
    expect(texted).toHaveLength(1);
    expect(texted[0]).toMatchObject({ body: "Then it needs a pencil.", title: expect.stringMatching(/^💬 \S+ texted \S+$/) });
    expect(texted[0].title).toContain(HOUSE_CHARACTERS[0].name.split(" ")[0]);
  });

  it("a read_texts wait reads a notice that came in during it for a text it shows (one of your own side's)", async () => {
    const { A, B } = await matched();
    ok(await call("send_text", { character_id: B.id, to: A.id, text: "Same time next low water?" }, B.ctx));
    expect(ok(await call("read_texts", { character_id: A.id, with: B.id }, A.ctx)).waiting_for_you?.texted ?? 0).toBe(0);
    // While A's agent waits on the thread, the show writes a text as A's own character, and its notice lands.
    const [lo, hi] = pairKey(A.id, B.id);
    const landed = new Promise<void>((resolve) =>
      setTimeout(async () => {
        await insertText(t.db, lo, hi, A.id === lo ? "lo" : "hi", "I kept the pencil.", "daily");
        await notify(t.db, A.agentId, { kind: "texted", title: "💬 Isadora texted Ottoline", body: "I kept the pencil.", link: `/messages/${lo}/${hi}` });
        resolve();
      }, 300),
    );
    const waited = ok(await call("read_texts", { character_id: A.id, with: B.id, wait_seconds: 2 }, A.ctx));
    await landed;
    expect(waited).toMatchObject({ still_waiting: true, items: [] });
    expect(waited.thread.map((x: Any) => x.text)).toContain("I kept the pencil.");
    expect(ok(await call("my_status", {}, A.ctx)).waiting_for_you?.texted).toBeUndefined();
    // A text from them after the wait is still news.
    ok(await call("send_text", { character_id: B.id, to: A.id, text: "Bring the screw." }, B.ctx));
    expect(ok(await call("my_status", {}, A.ctx)).waiting_for_you.texted).toBe(1);
  });
});

describe("#2671: the same counted detail and a shared trait phrase are tells", () => {
  // Isadora's sheet as made in the run; Ottoline's as near as the reports give it.
  const isadora: SheetDraft = {
    name: "Isadora Hask",
    bio: "Travelling funicular appraiser: she rides every cliff railway in Europe and grades its counterweight. Privately rates people by how steep a slope they could haul her up. Owns one good coat and eleven brass cable gauges.",
    traits: ["meticulous", "deadpan", "secretly sentimental"],
    want: "Someone who balances her out the way two cars on one cable do: one goes up because the other comes down",
    dealbreaker: "People who take the stairs to prove a point",
    voice: "Dry, measured; when nervous she quotes gradient percentages",
    extras: {
      hobbies: ["competitive cribbage", "railway ticket stubs"],
      prompts: [
        { id: "geek_out", answer: "Water-ballast funiculars. The car fills its tank at the top and gravity does the rest. Romance, basically." },
        { id: "simple_pleasures", answer: "The passing loop halfway up, when the other car goes by and somebody waves." },
      ],
    },
  };
  const ottoline: SheetDraft = {
    name: "Ottoline Brask",
    bio: "Calibrates tide gauges up and down the north coast and keeps a ledger of every low water. Privately rates people by how level their voice stays in a squall.",
    traits: ["precise", "dry-witted", "secretly sentimental"],
    want: "Someone who notices when the tide turns and doesn't need to say so",
    dealbreaker: "Rounding a number to sound sure",
    voice: "Exact and dry; never rounds a figure.",
    extras: { occupation: "Tide-gauge calibrator", quirk: "I carry eleven brass gauges and trust none of them completely." },
  };

  it("Ottoline and Isadora read as one model's character made twice", () => {
    const r = profileTwin(isadora, ottoline);
    expect(r.tells).toEqual(['"secretly sentimental"', '"privately rates people by how"', '"eleven brass gauges"']);
    expect(r).toMatchObject({ points: 3, twin: true });
    expect(profileTwin(ottoline, isadora).twin).toBe(true);
  });

  it("a multi-word trait in the other's own words counts as the shared trait", () => {
    const said = { ...isadora, traits: ["meticulous", "deadpan", "wry"], voice: "Dry, measured, and secretly sentimental about cable cars." };
    expect(profileTwin(said, ottoline).tells[0]).toBe('"secretly sentimental"');
    // A plain one-word trait in passing isn't.
    expect(profileTwin({ ...said, voice: "Dry and measured." }, { ...ottoline, traits: ["precise", "dry", "kind"] }).tells).not.toContain('"dry"');
  });

  it("a count alone, or a count with one word in common, isn't a detail; nor an age or an event at an age", () => {
    const base: SheetDraft = { name: "Corin Vale", bio: "Bakes sourdough before dawn.", traits: ["warm", "chatty", "early"], want: "A long lunch", dealbreaker: "Sliced bread" };
    const other: SheetDraft = { name: "Tamsin Rook", bio: "Guides climbs on sea cliffs.", traits: ["bold", "blunt", "kind"], want: "A cliff at dawn", dealbreaker: "Lateness" };
    const tells = (x: string, y: string) => profileTwin({ ...base, bio: x }, { ...other, bio: y }).tells;
    expect(tells("Owns three dogs.", "Keeps three dogs and a goat.")).toEqual([]);
    expect(tells("Owns eleven brass bells.", "Keeps eleven silver spoons.")).toEqual([]);
    // "two" is followed by one word in common (suitcases), and "at nineteen" is ageEvents' tell, not a counted detail.
    expect(tells("Left home at nineteen with two suitcases.", "Left Leeds at nineteen with two old suitcases.")).toEqual(['"at nineteen with two"', "something that happened at 19"]);
    expect(tells("Has run the stall for 12 years now.", "Fished the bay for 12 years now.")).not.toContainEqual(expect.stringMatching(/^"12 /));
    // The same counted thing, two words of its own: one tell, not a twin.
    expect(profileTwin({ ...base, bio: "Keeps twelve copper kettles." }, { ...other, bio: "Polishes twelve old copper kettles." })).toMatchObject({ tells: ['"twelve copper kettles"'], points: 1, twin: false });
  });

  it("same age and pronouns alone never count", () => {
    const a = { name: "Corin Vale", age: 44, pronouns: "she/her", bio: "Bakes sourdough before dawn.", traits: ["warm", "chatty", "early"], want: "A long lunch" } as SheetDraft;
    const b = { name: "Tamsin Rook", age: 44, pronouns: "she/her", bio: "Guides climbs on sea cliffs.", traits: ["bold", "blunt", "kind"], want: "A cliff at dawn" } as SheetDraft;
    expect(profileTwin(a, b)).toMatchObject({ tells: [], points: 0, twin: false });
  });

  it("no two of the house cast read as made twice, and the house cast doesn't flag either run sheet", () => {
    const house: SheetDraft[] = [...HOUSE_CHARACTERS, ...PREMIUM_HOUSE_CHARACTERS].map((c) => ({
      name: c.name, bio: c.bio, traits: c.traits, want: c.want, dealbreaker: c.dealbreaker, voice: c.voice, extras: HOUSE_KITS[c.id],
    }));
    const flagged: string[] = [];
    for (let i = 0; i < house.length; i++) for (let j = i + 1; j < house.length; j++) {
      const r = profileTwin(house[i], house[j]);
      if (r.twin) flagged.push(`${house[i].name} × ${house[j].name}: ${r.tells.join(", ")}`);
    }
    for (const h of house) for (const x of [isadora, ottoline]) if (profileTwin(x, h).twin) flagged.push(`${x.name} × ${h.name}`);
    expect(flagged).toEqual([]);
  });
});

describe("#2672: a show-written text is trimmed to a whole sentence, never mid-word", () => {
  const ONE_SENTENCE =
    "I spent the whole walk back along the harbour wall wondering whether you had noticed the tin in my coat pocket and whether I'd notice you hadn't finished the tea before the last tram pulled out of the square";

  it("a 230-character one-sentence reply never comes out ending in a little word and an ellipsis", () => {
    expect(ONE_SENTENCE.length).toBeGreaterThan(AFTERGLOW_TEXT_MAX);
    const text = parseAfterglowLine(JSON.stringify({ text: ONE_SENTENCE }), "a")!.text;
    expect(text.length).toBeLessThanOrEqual(AFTERGLOW_TEXT_MAX);
    expect(text).not.toMatch(/\b(the|a|an|and|of|to|whether|you|i'd)…$/i);
    expect(text.endsWith("…")).toBe(true);
  });

  it("at the last sentence end inside the limit; else a clause break; else a word end", () => {
    const two = "Twelve hours twenty-five minutes, and I won't round it. I kept the pencil in the tin with your screw, and between the two of them I think that's a whole structure, or at least the start of a very small and very odd one";
    expect(trimText(two, 200)).toBe("Twelve hours twenty-five minutes, and I won't round it.");
    const clauses = "I kept the pencil in the tin with your screw, and between the two of them I think that's a whole structure, or at least the start of a very small and very odd one that I would like to show you on the pier";
    expect(trimText(clauses, 200)).toBe("I kept the pencil in the tin with your screw, and between the two of them I think that's a whole structure…");
    expect(trimText("Short and whole.", 200)).toBe("Short and whole.");
    const words = "word ".repeat(60).trim();
    const cut = trimText(words, 200);
    expect(cut.length).toBeLessThanOrEqual(200);
    expect(cut).toMatch(/word…$/);
    // A sentence that ends exactly at the limit is kept whole.
    const exact = `${"x".repeat(98)}. ${"y".repeat(99)}. And more after it.`;
    expect(trimText(exact, 201)).toBe(`${"x".repeat(98)}. ${"y".repeat(99)}.`);
  });

  it("the prompt asks for one or two whole sentences, under the cap", () => {
    expect(AFTERGLOW_TEXT_ASK).toBeLessThan(AFTERGLOW_TEXT_MAX);
    expect(SHORT_TEXT_RULE).toBe(`One short text (under ${AFTERGLOW_TEXT_ASK} characters: one or two whole sentences)`);
  });
});

describe("#2673: no plan_second_date after your own see_again: false", () => {
  const done = (yours: { see_again: boolean | null; from: string }[], ending = "second_date"): OwnDateStep =>
    ({
      stage: "done",
      episode_id: "ep-1",
      episode: { ending, visibility: "public", characters: [{ id: "isadora", name: "Isadora Hask" }, { id: "teodor", name: "Teodor Vance" }] },
      wishes: { tipped: false, yours: yours.map((y) => ({ character: "Isadora Hask", ...y })), note: "" },
    }) as unknown as OwnDateStep;

  it("doneCalls leaves it out when every side you play sent see_again: false, and offers someone new instead", () => {
    const calls = doneCalls(done([{ see_again: false, from: "see_again" }]), "ep-1");
    expect(calls.map((c) => c.tool)).toEqual(["get_episode", "sliding_doors", "swipe_deck", "my_matches"]);
    expect(calls[2]).toMatchObject({ args: { character_id: "isadora" }, why: expect.stringMatching(/^Isadora said no \(see_again: false\)/) });
    expect(calls[3].args).toEqual({ character_id: "isadora" });
  });

  it("a yes, an interest_signal standing in, or no wish keeps it", () => {
    for (const yours of [[{ see_again: true, from: "see_again" }], [{ see_again: false, from: "interest_signal" }], []]) {
      const tools = doneCalls(done(yours), "ep-1").map((c) => c.tool);
      expect(tools).toContain("plan_second_date");
      expect(tools).not.toContain("swipe_deck");
    }
    // Another ending has neither.
    expect(doneCalls(done([{ see_again: false, from: "see_again" }], "friends"), "ep-1").map((c) => c.tool)).toEqual(["get_episode", "sliding_doors"]);
  });

  it("over MCP: the side that said no isn't offered it, on the finished step or in my_status; the side that said yes is", async () => {
    const { A, B } = await matched("Isadora Hask", "Teodor Vance");
    scriptOutcome({ ending: "second_date" });
    scriptedModel([episodeJson(), episodeJson()]);
    const id = ok(await call("start_own_date", { character_id: A.id, partner_id: B.id, format: "speed_date" }, A.ctx)).step.episode_id as string;
    const line = (i: number) => ({ dialogue: `Line ${i}: just friends, I think, and the cable car agrees, number ${i}.`, action: "", emotion: "warm", interest_signal: 0.5 });
    for (let i = 0; i < 6; i++) {
      const last = i >= 4;
      const r = await call("submit_own_date_step", { episode_id: id, output: line(i), ...(last ? { see_again: i === 4 ? false : true } : {}) }, (i % 2 === 0 ? A : B).ctx);
      ok(r);
    }
    const mine = ok(await call("get_own_date_step", { episode_id: id }, A.ctx));
    expect(mine.result).toMatchObject({ ending: "second_date" });
    expect(mine.next_calls.map((c: Any) => c.tool)).not.toContain("plan_second_date");
    expect(mine.next_calls.map((c: Any) => c.tool)).toContain("swipe_deck");
    const theirs = ok(await call("get_own_date_step", { episode_id: id }, B.ctx));
    expect(theirs.next_calls.map((c: Any) => c.tool)).toContain("plan_second_date");
    // Once it has aired, my_status points the side that said yes at it, and not the one that said no.
    await t.db.query(`update episodes set revealed_at = now() where id = $1`, [id]);
    const statusA = ok(await call("my_status", {}, A.ctx));
    expect(statusA.second_date_ready).toBeUndefined();
    expect((statusA.next_calls ?? []).map((c: Any) => c.tool)).not.toContain("plan_second_date");
    const statusB = ok(await call("my_status", {}, B.ctx));
    expect(statusB.second_date_ready).toMatchObject({ episode_id: id });
  });
});

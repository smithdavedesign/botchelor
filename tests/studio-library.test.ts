import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as libraryGet, POST as libraryPost } from "@/app/api/library/route";
import { GET, POST } from "@/app/api/admin/after-dark/route";
import { setAdultModelForTests } from "@/lib/adult/mode";
import { claimAdmin } from "@/lib/admins";
import { HOUSE_CHARACTERS } from "@/lib/house";
import type { ChatMessage } from "@/lib/model";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { setSetsFetchForTests } from "@/lib/sets";
import { listedIn } from "@/app/studio/CreateLibrary";
import { checkFor, checkRoleplay, savePrompt, type Library } from "@/lib/studio/library";
import { PLACE_IDEAS, PROMPT_IDEAS, ROLEPLAY_IDEAS } from "@/lib/studio/library-ideas";
import { planPgShoot, pgShootPrompt } from "@/lib/studio/pg-catalog";
import { BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

// The Create library (lib/studio/library.ts; David, 2026-10-25): each person's own prompts, venues and roleplays, safe or
// After Dark, used in both Studios and in a night's Scene & roleplay.

describe("the checks", () => {
  it("hold safe prompts and venues to the Studio's PG words, and After Dark's to its lines", () => {
    expect(checkFor("safe", { text: "golden hour on a rooftop, a denim jacket" }, "prompt")).toBeNull();
    expect(checkFor("safe", { text: "black lace lingerie on the bed" }, "prompt")).toMatch(/safe mode/);
    expect(checkFor("safe", { text: "looks like Taylor Swift" }, "prompt")).toMatch(/real or famous/);
    expect(checkFor("after_dark", { text: "black lace lingerie on the bed, candlelight" }, "prompt")).toBeNull();
    expect(checkFor("after_dark", { text: "she plays his step sister" }, "prompt")).toMatch(/lines that never move/);
    expect(checkFor("after_dark", { text: "a schoolgirl outfit" }, "prompt")).toMatch(/adult/);
    expect(checkFor("safe", { name: "A strip club", description: "neon and mirrors" }, "place")).not.toBeNull();
    expect(checkFor("safe", { name: "The lighthouse lantern room", description: "wind rattling the glass" }, "place")).toBeNull();
  });

  it("hold roleplays to two willing adults: no family, babysitter, teacher, school, nobody paid, drunk or trapped", () => {
    expect(checkRoleplay({ title: "Rival food trucks", premise: "{a} and {b} run food trucks side by side and finally flirt.", roles: ["the taco truck owner", "the ramen truck owner"] })).toBeNull();
    for (const [title, premise] of [
      ["The babysitter", "{a} babysits for {b}"],
      ["Step siblings", "{a} and {b} are step-siblings"],
      ["After class", "{a} is {b}'s teacher"],
      ["Last call", "{b} is drunk and {a} takes them home"],
      ["The escort", "{a} pays {b} for the night"],
      ["Captive", "{a} keeps {b} tied up against their will"],
    ]) {
      expect(checkRoleplay({ title, premise, roles: null }), title).not.toBeNull();
    }
  });

  it("hold a safe roleplay to the show's rules (a date plays it) and After Dark's never-list (so does After Dark)", () => {
    const ok = { title: "Rival food trucks", premise: "{a} and {b} run food trucks parked side by side, and tonight they call a truce.", roles: ["the taco truck owner", "the ramen truck owner"] as [string, string] };
    expect(checkRoleplay(ok, "safe")).toBeNull();
    // The show's check: PG, so a steamy one is After Dark's, and its never-list (nobody with a say over the other's job).
    expect(checkRoleplay({ title: "Steamy", premise: "{a} and {b} spend a steamy night in bed together", roles: null }, "safe")).toMatch(/can't be saved: the show is PG/);
    expect(checkRoleplay({ title: "The office", premise: "{a} is {b}'s boss at the firm", roles: null }, "safe")).toMatch(/can't be saved/);
    // After Dark's never-list too: nobody paid, though the show's own list doesn't name it.
    expect(checkRoleplay({ title: "Hired", premise: "{a} pays {b} to keep them company at a gala", roles: null }, "safe")).toMatch(/nobody paid, drunk or trapped/);
    // What After Dark takes isn't automatically safe.
    expect(checkRoleplay({ title: "Silk", premise: "{a} and {b} undress each other slowly by candlelight", roles: null })).toBeNull();
    expect(checkRoleplay({ title: "Silk", premise: "{a} and {b} undress each other slowly by candlelight", roles: null }, "safe")).not.toBeNull();
    // The PG Create tab still has ideas to start from.
    expect(ROLEPLAY_IDEAS.filter((x) => checkRoleplay(x, "safe") === null).length).toBeGreaterThan(2);
  });

  it("pass every idea the Create tab suggests, each against its own check", () => {
    for (const x of PROMPT_IDEAS.safe) expect(checkFor("safe", { text: x }, "prompt"), x).toBeNull();
    for (const x of PROMPT_IDEAS.after_dark) expect(checkFor("after_dark", { text: x }, "prompt"), x).toBeNull();
    for (const x of PLACE_IDEAS) expect(checkFor("safe", { name: x.name, description: x.description }, "place"), x.name).toBeNull();
    for (const x of ROLEPLAY_IDEAS) expect(checkRoleplay(x), x.title).toBeNull();
  });

  it("put a venue of theirs into a PG Studio picture, in place of the menu's place", () => {
    const r = planPgShoot({ shot: "candid", own_place: { name: "The lighthouse lantern room", description: "the lamp turning slowly" } });
    expect(r.ok && pgShootPrompt(r.plan, { noun: "woman", age: 30, look: "" }, true)).toContain("At The lighthouse lantern room (the lamp turning slowly).");
    expect(planPgShoot({ place: "cafe", own_place: { name: "x" } })).toMatchObject({ ok: false, error: "two_places" });
  });
});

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
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("ADULT_MODE", "1");
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("VERCEL_ENV", "");
  setSeasonCastForTests([HOUSE_CHARACTERS[0].id, HOUSE_CHARACTERS[1].id]);
  setSetsFetchForTests(async () => new Response("no", { status: 500 }));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  setAdultModelForTests(null);
  setSeasonCastForTests(null);
  setSetsFetchForTests(null);
});

const lib = (body: unknown, cookie?: string) =>
  libraryPost(new Request(`${BASE_URL}/api/library`, { method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) }));
const libGet = async (cookie?: string) => libraryGet(new Request(`${BASE_URL}/api/library`, { headers: cookie ? { cookie } : {} }));
const person = () => {
  const id = crypto.randomUUID();
  return { id, cookie: signedInCookie(id) };
};

describe("the library's API", () => {
  it("is signed-in accounts only; anyone keeps safe prompts and venues, After Dark items and roleplays need After Dark", async () => {
    expect((await libGet()).status).toBe(401);
    expect((await lib({ action: "save_prompt", text: "a café", mode: "safe" })).status).toBe(401);
    const me = person();
    expect((await lib({ action: "save_prompt", text: "Reading in a café window seat", title: "Café", mode: "safe" }, me.cookie)).status).toBe(200);
    expect((await lib({ action: "save_place", name: "The lighthouse lantern room", description: "wind on the glass", mode: "safe" }, me.cookie)).status).toBe(200);
    expect((await lib({ action: "save_place", name: "the lighthouse lantern room", mode: "safe" }, me.cookie)).status).toBe(409);
    expect((await lib({ action: "save_prompt", text: "silk robe, candlelight", mode: "after_dark" }, me.cookie)).status).toBe(403);
    expect((await lib({ action: "save_roleplay", title: "Rivals", premise: "{a} and {b} compete" }, me.cookie)).status).toBe(403);
    expect((await lib({ action: "save_prompt", text: "in lingerie", mode: "safe" }, me.cookie)).status).toBe(422);
    const got = await (await libGet(me.cookie)).json();
    expect(got).toMatchObject({ after_dark: false, library: { prompts: [{ title: "Café", mode: "safe" }], places: [{ name: "The lighthouse lantern room" }], roleplays: [] } });
    // Theirs only: someone else can't delete it.
    expect((await lib({ action: "delete", kind: "prompt", id: got.library.prompts[0].id }, person().cookie)).status).toBe(404);
    expect((await lib({ action: "delete", kind: "prompt", id: got.library.prompts[0].id }, me.cookie)).status).toBe(200);
  });

  it("a safe roleplay is anyone's to keep (it plays on show dates), checked by the show's rules, once per title", async () => {
    const me = person();
    const truce = { action: "save_roleplay", title: "Rival food trucks", premise: "{a} and {b} run food trucks side by side, and tonight they call a truce.", roles: ["the taco truck owner", "the ramen truck owner"], mode: "safe" };
    const saved = await lib(truce, me.cookie);
    expect(saved.status).toBe(200);
    expect((await saved.json()).item).toMatchObject({ title: "Rival food trucks", mode: "safe", roles: ["the taco truck owner", "the ramen truck owner"] });
    expect((await lib({ ...truce, title: "rival food trucks" }, me.cookie)).status).toBe(409);
    const steamy = await lib({ action: "save_roleplay", title: "Steamy", premise: "{a} and {b} spend a steamy night in bed together", mode: "safe" }, me.cookie);
    expect(steamy.status).toBe(422);
    expect((await steamy.json()).message).toMatch(/the show is PG/);
    // Without a mode it's After Dark's, as After Dark's Studio has always sent: still After Dark members only.
    expect((await lib({ action: "save_roleplay", title: "Rivals", premise: "{a} and {b} compete" }, me.cookie)).status).toBe(403);
    expect(await (await libGet(me.cookie)).json()).toMatchObject({ after_dark: false, library: { roleplays: [{ title: "Rival food trucks", mode: "safe" }] } });
  });
});

describe("a prompt saved twice", () => {
  it("is kept once (any case, any spacing): the second save hands back the first, with a new name if one came", async () => {
    const me = person();
    const first = await (await lib({ action: "save_prompt", text: "Golden hour on a rooftop", mode: "safe" }, me.cookie)).json();
    const again = await lib({ action: "save_prompt", text: "  golden HOUR on   a rooftop ", title: "Rooftop", mode: "safe" }, me.cookie);
    expect(again.status).toBe(200);
    expect((await again.json()).item).toMatchObject({ id: first.item.id, text: "Golden hour on a rooftop", title: "Rooftop", mode: "safe" });
    // Saved once more without a name: it keeps the one it has.
    await lib({ action: "save_prompt", text: "Golden hour on a rooftop", mode: "safe" }, me.cookie);
    const got = await (await libGet(me.cookie)).json();
    expect(got.library.prompts).toEqual([expect.objectContaining({ id: first.item.id, title: "Rooftop" })]);
  });

  it("saved as safe, an After Dark one becomes usable everywhere, and never keeps a name the safe check refuses", async () => {
    const owner = crypto.randomUUID();
    const ad = await savePrompt(t.db, owner, { text: "golden hour on a rooftop, a denim jacket", title: "Lingerie mood", mode: "after_dark" });
    expect(ad).toMatchObject({ ok: true, item: { mode: "after_dark", title: "Lingerie mood" } });
    const safe = await savePrompt(t.db, owner, { text: "Golden hour on a rooftop, a denim jacket", mode: "safe" });
    expect(safe).toMatchObject({ ok: true, item: { id: ad.ok ? ad.item.id : "", mode: "safe", title: null } });
    // And a safe one stays safe when it's saved again for After Dark.
    expect(await savePrompt(t.db, owner, { text: "golden hour on a rooftop, a denim jacket", mode: "after_dark" })).toMatchObject({ ok: true, item: { mode: "safe" } });
    const rows = (await t.db.query<{ mode: string; title: string | null }>(`select mode, title from creator_prompts where owner_id = $1`, [owner])).rows;
    expect(rows).toEqual([{ mode: "safe", title: null }]);
  });
});

describe("the PG Studio's Create tab", () => {
  it("lists only the safe venues, prompts and roleplays; After Dark's Studio lists them all", () => {
    const at = "2026-11-22T00:00:00.000Z";
    const lib: Library = {
      places: [
        { id: "p1", name: "The lighthouse", description: null, mode: "safe", created_at: at },
        { id: "p2", name: "The velvet room", description: null, mode: "after_dark", created_at: at },
      ],
      prompts: [
        { id: "q1", text: "golden hour", title: null, mode: "safe", created_at: at },
        { id: "q2", text: "silk robe", title: null, mode: "after_dark", created_at: at },
      ],
      roleplays: [
        { id: "r1", title: "Rival food trucks", premise: "{a} and {b} call a truce", roles: null, category: "romance", mode: "safe", created_at: at },
        { id: "r2", title: "Silk", premise: "{a} and {b} by candlelight", roles: null, category: "romance", mode: "after_dark", created_at: at },
      ],
    };
    const safe = listedIn("safe", lib);
    expect([safe.places, safe.prompts, safe.roleplays].map((xs) => xs.map((x) => x.id))).toEqual([["p1"], ["q1"], ["r1"]]);
    expect(listedIn("after_dark", lib)).toBe(lib);
  });
});

// Stored lower id first: house-juniper (Juniper Vale) is "a", house-rafe (Rafe Calloway) is "b".
const [CAST_A, CAST_B] = [HOUSE_CHARACTERS[0].id, HOUSE_CHARACTERS[1].id].sort();
const post = (body: unknown, cookie: string) =>
  POST(new Request(`${BASE_URL}/api/admin/after-dark`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) }));
const get = async (cookie: string) => (await GET(new Request(`${BASE_URL}/api/admin/after-dark?a=${CAST_A}&b=${CAST_B}`, { headers: { cookie } }))).json();
let k = 0;
const six = () => ({ lines: Array.from({ length: 6 }, (_, i) => ({ who: i % 2 ? "b" : "a", text: `line ${k++} of the night, said plainly.` })) });
function scripted() {
  const prompts: ChatMessage[][] = [];
  setAdultModelForTests({
    complete: async (messages: ChatMessage[]) => {
      if (/running recap|factual memory|what a private night left behind/.test(messages[0].content)) return "{}";
      prompts.push(messages);
      return JSON.stringify(six());
    },
  } as never);
  return prompts;
}

describe("in After Dark", () => {
  it("their roleplay and their venue reach the writer; someone else's roleplay never does", async () => {
    const me = person();
    await claimAdmin(t.db, me.id);
    const prompts = scripted();
    const rp = await (await lib({ action: "save_roleplay", title: "Rival food trucks", premise: "{a} and {b} run food trucks side by side.", roles: ["the taco truck owner", "the ramen truck owner"], category: "romance" }, me.cookie)).json();
    await lib({ action: "save_place", name: "The night market alley", description: "steam and lanterns, a dozen stalls closing up", mode: "safe" }, me.cookie);
    const uid = `u:${rp.item.id}`;
    await post({ a: CAST_A, b: CAST_B }, me.cookie);
    const r = await (await post({ a: CAST_A, b: CAST_B, set_scene: "The night market alley", roleplay: { id: uid, swap: true } }, me.cookie)).json();
    expect(r.scene.roleplay).toEqual({ id: uid, swap: true });
    await post({ a: CAST_A, b: CAST_B, start: true }, me.cookie).catch(() => null);
    await post({ a: CAST_A, b: CAST_B }, me.cookie);
    const system = prompts.at(-1)![0].content;
    expect(system).toContain("Tonight's roleplay, chosen by the viewer: Rival food trucks. Rafe and Juniper run food trucks side by side.");
    expect(system).toContain("Tonight's situation: The night market alley: steam and lanterns, a dozen stalls closing up.");
    // Another person's roleplay id is never taken.
    const other = person();
    await claimAdmin(t.db, other.id);
    const theirs = await (await post({ a: CAST_A, b: CAST_B, roleplay: { id: uid } }, other.cookie)).json();
    expect(theirs.scene.roleplay).toBeNull();
    expect((await get(me.cookie)).scene.roleplay).toEqual({ id: uid, swap: true });
  });

  it("its story card reaches a night's writer too, once one is kept; one a check turns against doesn't", async () => {
    const me = person();
    await claimAdmin(t.db, me.id);
    const prompts = scripted();
    const rp = await (await lib({ action: "save_roleplay", title: "The puzzle night", premise: "{a} is set on finishing a hard jigsaw tonight, and {b} keeps asking for attention.", roles: ["the puzzler", "the visitor"], category: "nightin" }, me.cookie)).json();
    const uid = `u:${rp.item.id}`;
    const card = {
      setup: "A half-finished jigsaw covers the table. {a} is bent over it, and {b} has just arrived.",
      wants: ["{a} wants the last corner of the sky done before midnight.", "{b} wants {a} to look up from the table."],
      beats: ["{b} finds a missing edge piece and hides it behind a cushion.", "{a} finally laughs at one of the jokes.", "{a} puts the puzzle aside for a moment."],
      tone: "playful, stubborn, teasing",
      openings: ["{a} doesn't look up when {b} comes in.", "{b} sits across the table and starts sorting colours.", "{a} asks {b} to hold the box lid steady."],
    };
    await t.db.query(`update creator_roleplays set card = $2::jsonb, card_at = now() where id = $1`, [rp.item.id, JSON.stringify(card)]);
    await post({ a: CAST_A, b: CAST_B }, me.cookie);
    await post({ a: CAST_A, b: CAST_B, roleplay: { id: uid, swap: false } }, me.cookie);
    await post({ a: CAST_A, b: CAST_B }, me.cookie);
    const system = prompts.at(-1)![0].content;
    expect(system).toContain("Tonight's roleplay, chosen by the viewer: The puzzle night.");
    expect(system).toContain("The story behind the roleplay (context for you, never a script):");
    expect(system).toMatch(/Where the story can go, in order \(turns it could take, none of them where it ends\): \w+ finds a missing edge piece/);
    expect(system).toContain("- Its tone: playful, stubborn, teasing.");
    // The writer's rule says the story's turns are there to play.
    expect(system).toContain("Its story (how it starts, what each of them wants, where it can go) is there to be played");
    // A kept card that isn't a card any more plays as the premise alone, as before.
    await t.db.query(`update creator_roleplays set card = '{"setup": "x"}'::jsonb where id = $1`, [rp.item.id]);
    await post({ a: CAST_A, b: CAST_B }, me.cookie);
    expect(prompts.at(-1)![0].content).toContain("Tonight's roleplay, chosen by the viewer: The puzzle night.");
    expect(prompts.at(-1)![0].content).not.toContain("The story behind the roleplay");
  });
});

// 2026-12-01: a night in a roleplay of the owner's own drifted off its premise; each steer back held one step.
describe("keeping a night on its roleplay", () => {
  const PUZZLE = {
    action: "save_roleplay",
    title: "The puzzle night",
    premise: "{a} is set on finishing a hard jigsaw tonight and ignores every attempt {b} makes to chat.",
    roles: ["the puzzler", "the visitor"],
    category: "nightin",
  };
  const CARD = {
    setup: "A half-finished jigsaw covers the table. {a} is bent over it, and {b} has just arrived.",
    wants: ["{a} wants the last corner of the sky done before midnight.", "{b} wants {a} to look up from the table."],
    beats: ["{b} finds a missing edge piece and hides it behind a cushion.", "{a} finally laughs at one of the jokes.", "{a} puts the puzzle aside for a moment."],
    tone: "playful, stubborn, teasing",
    openings: ["{a} doesn't look up when {b} comes in.", "{b} sits across the table and starts sorting colours.", "{a} asks {b} to hold the box lid steady."],
  };
  // Lines that never read as a repeat of each other, however many steps a test takes: made-up words.
  const SYL = [["ka", "lo", "mi", "nu", "pe", "ra", "si", "tu", "vo", "ze"], ["ban", "dor", "fel", "gim", "hux", "jor", "kel", "lum", "mox", "nib"], ["a", "e", "i", "o", "u", "y", "ae", "oi", "ua", "ie"]];
  let n = 0;
  const word = () => {
    const i = n++;
    return SYL.map((s, j) => s[Math.floor(i / 10 ** j) % 10]).join("");
  };
  const varied = () => ({ lines: Array.from({ length: 6 }, (_, i) => ({ who: i % 2 ? "b" : "a", text: `${word()} ${word()} ${word()} ${word()}.` })) });
  /** The writer, saying how many of the story's turns have played (`turn`), when a test sets it. */
  function writer() {
    const o = { turn: undefined as number | undefined, prompts: [] as ChatMessage[][] };
    setAdultModelForTests({
      complete: async (messages: ChatMessage[]) => {
        if (/running recap|factual memory|what a private night left behind/.test(messages[0].content)) return "{}";
        o.prompts.push(messages);
        return JSON.stringify({ ...varied(), ...(o.turn !== undefined ? { turn: o.turn } : {}) });
      },
    } as never);
    return o;
  }
  async function puzzleNight() {
    const me = person();
    await claimAdmin(t.db, me.id);
    const w = writer();
    const rp = await (await lib(PUZZLE, me.cookie)).json();
    await t.db.query(`update creator_roleplays set card = $2::jsonb, card_at = now() where id = $1`, [rp.item.id, JSON.stringify(CARD)]);
    await post({ a: CAST_A, b: CAST_B }, me.cookie);
    await post({ a: CAST_A, b: CAST_B, roleplay: { id: `u:${rp.item.id}`, swap: false } }, me.cookie);
    return { me, w };
  }
  const ask = (w: { prompts: ChatMessage[][] }) => w.prompts.at(-1)![1].content;

  it("says the roleplay again in every step's ask: who plays whom, what each wants, the next turn, and what's in the way", async () => {
    const { me, w } = await puzzleNight();
    await post({ a: CAST_A, b: CAST_B }, me.cookie);
    const first = ask(w);
    expect(first).toMatch(/Still the roleplay: The puzzle night \(\w+ plays the puzzler, \w+ the visitor\)\./);
    expect(first).toMatch(/\w+ wants the last corner of the sky done before midnight\. \w+ wants \w+ to look up from the table\./);
    expect(first).toMatch(/The story's next turn, when the roles get there \(turn 1 of 3\): \w+ finds a missing edge piece/);
    expect(first).toMatch(/What's in the way \(the premise: "ignores every attempt \w+ makes to chat"\) holds in every line until a turn of the story resolves it/);
    expect(first).toContain('"turn": 0');
    // The writer says a turn played: the next ask is on the one after it. A jump of two counts as one.
    w.turn = 1;
    await post({ a: CAST_A, b: CAST_B }, me.cookie);
    await post({ a: CAST_A, b: CAST_B }, me.cookie);
    expect(ask(w)).toContain("(turn 2 of 3)");
    w.turn = 3;
    await post({ a: CAST_A, b: CAST_B }, me.cookie);
    w.turn = undefined;
    await post({ a: CAST_A, b: CAST_B }, me.cookie);
    expect(ask(w)).toContain("(turn 3 of 3)");
    // And the page never sees the count.
    expect((await get(me.cookie)).scene.roleplay).toEqual({ id: expect.stringMatching(/^u:/), swap: false });
  });

  it("keeps a Direct steer for the rest of the chapter when asked, until it's let go, rewound or the chapter ends", async () => {
    const { me, w } = await puzzleNight();
    const KEPT = "they keep talking about the jigsaw";
    const sent = await (await post({ a: CAST_A, b: CAST_B, direction: KEPT, steer_mode: "direct", keep_steer: true }, me.cookie)).json();
    expect(sent.scene.kept_steer).toMatchObject({ text: KEPT });
    // Its own step is steered by it as any Direct steer; the kept line is for the steps after.
    expect(ask(w)).toContain(`Steer the scene this way, now: ${KEPT}.`);
    expect(ask(w)).not.toContain("The viewer's kept direction");
    await post({ a: CAST_A, b: CAST_B }, me.cookie);
    expect(ask(w)).toContain(`The viewer's kept direction, which holds for the rest of this chapter: ${KEPT}.`);
    // A nudge on top of it: both.
    await post({ a: CAST_A, b: CAST_B, direction: "a kettle boils over", steer_mode: "nudge" }, me.cookie);
    expect(ask(w)).toContain("a kettle boils over");
    expect(ask(w)).toContain(`kept direction, which holds for the rest of this chapter: ${KEPT}`);
    // Not kept when it isn't asked for, or it's a nudge.
    const plain = person();
    await claimAdmin(t.db, plain.id);
    expect((await (await post({ a: CAST_A, b: CAST_B, direction: KEPT, steer_mode: "nudge", keep_steer: true }, plain.cookie)).json()).scene.kept_steer ?? null).toBeNull();
    // Let go: the next step is unsteered.
    expect((await (await post({ a: CAST_A, b: CAST_B, forget_steer: true }, me.cookie)).json()).scene.kept_steer).toBeNull();
    await post({ a: CAST_A, b: CAST_B }, me.cookie);
    expect(ask(w)).not.toContain("kept direction");
    // Kept again, then the step that kept it rewound: gone with it.
    await post({ a: CAST_A, b: CAST_B, direction: KEPT, steer_mode: "direct", keep_steer: true }, me.cookie);
    expect((await (await post({ a: CAST_A, b: CAST_B, rewind: true }, me.cookie)).json()).scene.kept_steer).toBeNull();
    // Kept for its chapter only.
    await post({ a: CAST_A, b: CAST_B, direction: KEPT, steer_mode: "direct", keep_steer: true }, me.cookie);
    await t.db.query(`update adult_scenes set chapter = chapter + 1 where owner_id = $1`, [me.id]);
    expect((await get(me.cookie)).scene.kept_steer).toBeNull();
  });
});

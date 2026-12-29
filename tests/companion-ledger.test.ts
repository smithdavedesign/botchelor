import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as openRoute } from "@/app/api/companion/route";
import { POST as actRoute } from "@/app/api/companion/[id]/route";
import { GET as memoryGet, POST as memoryPost } from "@/app/api/companion/[id]/memory/route";
import { setCompanionModelForTests } from "@/lib/companion";
import { replacesOf, updateFacts } from "@/lib/companion-memory";
import { recallOlder, recapsForPrompt, updateRecaps } from "@/lib/companion-recaps";
import { dueOf, ledgerForPrompt, pickLoops, pickSelf } from "@/lib/companion-ledger";
import { HOUSE_CHARACTERS } from "@/lib/house";
import type { ChatMessage, Model } from "@/lib/model";
import { BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

/*
 * Sharper companion memory (docs/companions.md "Memory across nights"; David 2026-12-05, "yes to all 6"): follow-ups it
 * keeps, what it said about itself, facts that replace what they contradict, older nights recalled when brought up, the
 * memory page's other half, and a memory score: details planted across pretend nights, checked in a later prompt.
 */

vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: () => {} }));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

const CAST = HOUSE_CHARACTERS[0];
let prompts: ChatMessage[][] = [];
beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  prompts = [];
  setCompanionModelForTests({
    async complete(messages) {
      const system = messages[0]?.content ?? "";
      if (system.startsWith("You check one message")) return `{"risk": false}`;
      if (system.startsWith("You are ")) {
        prompts.push(messages);
        return JSON.stringify({ messages: ["Tell me more."] });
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

const req = (path: string, body: unknown, cookie?: string, method = "POST") =>
  new Request(BASE_URL + path, { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, ...(method === "GET" ? {} : { body: JSON.stringify(body) }) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
async function thread() {
  const userId = crypto.randomUUID();
  await t.db.query("insert into admins (user_id) values ($1)", [userId]);
  const cookie = `${signedInCookie(userId)}; bz_adult=1`;
  const res = await openRoute(req("/api/companion", { character_id: CAST.id }, cookie));
  const id = ((await res.json()) as Any).thread_id as string;
  // The opener goes back in time with everything else a test writes.
  await t.db.query(`update companion_messages set created_at = created_at - interval '30 days' where thread_id = $1`, [id]);
  return { id, cookie };
}
const DAY = 86_400_000;
/** A sitting of `lines` (theirs first, then the character's, alternating), starting `daysAgo` days ago. */
async function sitting(id: string, daysAgo: number, lines: string[]) {
  const start = Date.now() - daysAgo * DAY;
  for (const [i, text] of lines.entries())
    await t.db.query(`insert into companion_messages (id, thread_id, role, text, created_at) values ($1, $2, $3, $4, $5)`, [
      crypto.randomUUID(),
      id,
      i % 2 ? "character" : "user",
      text,
      new Date(start + i * 60_000).toISOString(),
    ]);
}
const filler = (n: number, label: string) => Array.from({ length: n }, (_, i) => `${label} small talk ${i}`);
const scripted = (answers: Record<string, unknown>[]): Model & { seen: string[] } => {
  const seen: string[] = [];
  return {
    seen,
    complete: async (m: ChatMessage[]) => {
      seen.push(m[1].content);
      return JSON.stringify(answers[seen.length - 1] ?? { recap: "" });
    },
  };
};
const isoDay = (daysAhead: number) => new Date(Date.now() + daysAhead * DAY).toISOString().slice(0, 10);

describe("the pure rules", () => {
  it("reads a follow-up's day, picks follow-ups and lines about itself, and a fact's replacement", () => {
    const at = "2025-12-01T20:00:00Z";
    expect(dueOf("2025-12-04", at)).toBe("2025-12-04");
    expect(dueOf("2025-01-01", at)).toBeNull();
    expect(dueOf("next friday", at)).toBeNull();
    const now = new Date("2025-12-05T12:00:00Z");
    const loops = [
      { id: "a", text: "Ask how the trip was", due_on: "2025-12-03", created_at: "2025-12-01T00:00:00Z" },
      { id: "b", text: "Tell them the gallery story", due_on: null, created_at: "2025-12-02T00:00:00Z" },
      { id: "c", text: "Wish them luck at the interview", due_on: "2025-12-09", created_at: "2025-12-02T00:00:00Z" },
      { id: "d", text: "Long gone", due_on: "2025-11-01", created_at: "2025-10-20T00:00:00Z" },
      { id: "e", text: "Stale undated", due_on: null, created_at: "2025-10-01T00:00:00Z" },
    ];
    expect(pickLoops(loops, now).map((l) => [l.text, l.upcoming])).toEqual([
      ["Ask how the trip was", false],
      ["Tell them the gallery story", false],
      ["Wish them luck at the interview", true],
    ]);
    expect(pickSelf(["He said he hates jazz.", "He said his brother Teo is a pilot."], "how is your brother teo?")[0]).toContain("Teo");
    expect(replacesOf(2, 3)).toBe(1);
    expect(replacesOf("1", 3)).toBe(0);
    expect(replacesOf(4, 3)).toBeNull();
    expect(replacesOf(null, 3)).toBeNull();
    const older = [
      { id: "1", started_at: at, ended_at: at, text: "They talked about her grandmother's lighthouse in Maine." },
      { id: "2", started_at: at, ended_at: at, text: "They argued about pineapple on pizza." },
    ];
    expect(recallOlder(older, "remember the lighthouse my grandmother kept?").map((r) => r.id)).toEqual(["1"]);
    expect(recallOlder(older, "hi")).toEqual([]);
  });
});

describe("follow-ups and what it said about itself", () => {
  it("are drawn with a night's recap, carried the next night, closed once answered, and shown on the memory page", async () => {
    const { id, cookie } = await thread();
    await sitting(id, 3, ["My interview at the bank is on Friday", "Oh, I'll want to hear. My brother Teo works at a bank.", ...filler(4, "mon")]);
    const model = scripted([
      {
        recap: "They said their bank interview is Friday; he mentioned his brother Teo works at a bank.",
        about_self: [`${CAST.name} said his brother Teo works at a bank.`],
        follow_ups: [{ text: "Ask how their interview at the bank went", due: isoDay(-1) }],
        done: [],
      },
      { recap: "They said the interview went well and they got a second round.", about_self: [], follow_ups: [], done: [1] },
    ]);
    expect(await updateRecaps(t.db, id, CAST.name, model)).toBe(1);
    // The draw is told the sitting's date, so it can work out "Friday".
    expect(model.seen[0]).toMatch(/its date is \d{4}-\d{2}-\d{2}/);

    await actRoute(req(`/api/companion/${id}`, { action: "send", text: "hey" }, cookie), ctx(id));
    const system = prompts.at(-1)![0].content;
    expect(system).toContain("What you've told them about yourself before");
    expect(system).toContain("his brother Teo works at a bank");
    expect(system).toContain("Ask how their interview at the bank went (that was");

    // The memory page shows both, and the follow-up can be read back.
    const page = (await (await memoryGet(req(`/api/companion/${id}/memory`, null, cookie, "GET"), ctx(id))).json()) as Any;
    expect(page.ledger.loops.map((l: Any) => l.text)).toEqual(["Ask how their interview at the bank went"]);
    expect(page.ledger.self).toHaveLength(1);
    expect(page.ledger.sittings).toHaveLength(1);

    // The next sitting answers it: it's closed and leaves the prompt. The draw was shown it by number.
    await t.db.query(`update companion_messages set created_at = created_at - interval '2 days' where thread_id = $1 and text in ('hey', 'Tell me more.')`, [id]);
    await sitting(id, 1, ["The interview went great, second round!", "That's brilliant.", ...filler(4, "wed")]);
    await updateRecaps(t.db, id, CAST.name, model);
    expect(model.seen[1]).toContain("[1] Ask how their interview at the bank went");
    expect((await ledgerForPrompt(t.db, id, "")).loops).toEqual([]);

    // Forget a line about itself from the page; forget everything takes the rest.
    const self = page.ledger.self[0].id as string;
    const after = (await (await memoryPost(req(`/api/companion/${id}/memory`, { op: "forget_self", id: self }, cookie), ctx(id))).json()) as Any;
    expect(after.ledger.self).toEqual([]);
    expect((await memoryPost(req(`/api/companion/${id}/memory`, { op: "forget_self", id: "nope" }, cookie), ctx(id))).status).toBe(400);
    await memoryPost(req(`/api/companion/${id}/memory`, { op: "forget_all" }, cookie), ctx(id));
    expect((await t.db.query(`select count(*)::int as n from companion_loops where thread_id = $1`, [id])).rows[0].n).toBe(0);
  });

  it("keeps nothing too short, malformed or in the words of a crisis", async () => {
    const { id } = await thread();
    await sitting(id, 2, filler(6, "x"));
    await updateRecaps(
      t.db,
      id,
      CAST.name,
      scripted([{ recap: "They chatted.", about_self: ["ok", 42, `${CAST.name} said: I want to kill myself.`], follow_ups: [{ text: "x" }, null], done: [9] }]),
    );
    expect((await ledgerForPrompt(t.db, id, "")).self).toEqual([]);
    expect((await ledgerForPrompt(t.db, id, "")).loops).toEqual([]);
  });
});

describe("facts that look alike", () => {
  it("are two when a short word sets them apart, and one when the second says nothing new", async () => {
    const { id } = await thread();
    await sitting(id, 0, ["we have a dog", "Aw.", "and my son hates it", "No!", ...filler(4, "pets")]);
    const facts = async () => (await t.db.query<{ text: string }>(`select text from companion_facts where thread_id = $1 order by created_at, text`, [id])).rows.map((r) => r.text);
    // Until 2026-12-29 only words of four letters or more were compared, so "They have a dog." kept every "They have a …" out.
    const drawn = ["They have a dog.", "They have a son.", "They like tea.", "They like jazz.", "They have a dog called Rex."].map((text) => ({ kind: "other", text }));
    expect(await updateFacts(t.db, id, CAST.name, scripted([{ facts: drawn }]), new Date(), 1)).toBe(5);
    await sitting(id, -1, ["rex says hi", "Hi Rex.", ...filler(4, "more")]);
    const again = ["They have a dog called Rex.", "They have a dog", "They like tea!"].map((text) => ({ kind: "other", text }));
    expect(await updateFacts(t.db, id, CAST.name, scripted([{ facts: again }]), new Date(), 1)).toBe(0);
    expect((await facts()).toSorted()).toEqual(drawn.map((d) => d.text).toSorted());
  });
});

describe("facts that change", () => {
  it("replace the one they contradict, never one the person pinned or edited", async () => {
    const { id } = await thread();
    const at = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
    await t.db.query(`insert into companion_facts (id, thread_id, kind, text, created_at) values ('f1', $1, 'other', 'They live in Austin.', $2)`, [id, at(50)]);
    await t.db.query(`insert into companion_facts (id, thread_id, kind, text, edited_by_user, created_at) values ('f2', $1, 'work', 'They work at the library.', true, $2)`, [id, at(40)]);
    await sitting(id, 0.01, ["I moved to Denver!", "Wow.", "And I quit the library, I'm at a bakery now", "Nice.", "yeah", "cool", "so", "ok", "and", "yes", "right", "sure"]);
    const seen: string[] = [];
    const model = {
      complete: async (m: ChatMessage[]) => {
        seen.push(m[1].content);
        return JSON.stringify({
          facts: [
            { kind: "other", text: "They live in Denver.", importance: 3, replaces: 2 },
            { kind: "work", text: "They work at a bakery.", importance: 3, replaces: 1 },
          ],
        });
      },
    };
    expect(await updateFacts(t.db, id, CAST.name, model)).toBe(2);
    // Known facts are shown numbered, newest first.
    expect(seen[0]).toContain("[1] They work at the library.");
    expect(seen[0]).toContain("[2] They live in Austin.");
    const texts = (await t.db.query<{ text: string }>(`select text from companion_facts where thread_id = $1 order by text`, [id])).rows.map((r) => r.text);
    // Austin is gone; the library stays (they edited it) beside the bakery.
    expect(texts).toEqual(["They live in Denver.", "They work at a bakery.", "They work at the library."]);
  });
});

describe("older nights brought up", () => {
  it("come back into the prompt when a message is about them", async () => {
    const { id } = await thread();
    const at = (d: number) => new Date(Date.now() - d * DAY).toISOString();
    const recaps = [
      [20, "They told him about their grandmother's lighthouse in Maine."],
      [15, "They argued about pizza."],
      [10, "They planned a picnic."],
      [8, "They talked about rain."],
      [6, "They talked about films."],
      [4, "They talked about music."],
    ] as const;
    for (const [d, text] of recaps)
      await t.db.query(`insert into companion_recaps (id, thread_id, started_at, ended_at, text) values ($1, $2, $3, $3, $4)`, [crypto.randomUUID(), id, at(d), text]);
    const plain = await recapsForPrompt(t.db, id, null, "how are you");
    expect(plain.map((r) => r.text)).toEqual(["They planned a picnic.", "They talked about rain.", "They talked about films.", "They talked about music."]);
    const asked = await recapsForPrompt(t.db, id, null, "do you remember my grandmother's lighthouse?", { queryVector: async () => null });
    expect(asked[0]).toMatchObject({ recalled: true, text: "They told him about their grandmother's lighthouse in Maine." });
    expect(asked).toHaveLength(5);
  });
});

/*
 * The memory score: a person tells the character six things across four pretend nights (their sister's name, a trip
 * coming up, a move, a food they don't eat; the character tells two things about itself), then comes back a week
 * later. Each detail has to reach that reply's prompt by some road (a fact, a recap, a line about itself, a follow-up).
 * The draws are scripted, so this scores the plumbing, not the model: `npm run sim:memory` scores the real model.
 */
describe("memory score", () => {
  it("carries every planted detail into a reply a week later", async () => {
    const { id, cookie } = await thread();
    const nights: { daysAgo: number; lines: string[]; facts: Record<string, unknown>[]; digest: Record<string, unknown> }[] = [
      {
        daysAgo: 12,
        lines: ["My sister Maya is visiting", "Lovely. I grew up in Brighton, above a tea room.", ...filler(10, "n1")],
        facts: [{ kind: "people", text: "Their sister is called Maya.", importance: 5 }],
        digest: { recap: "They said Maya, their sister, is visiting.", about_self: [`${CAST.name} said he grew up in Brighton above a tea room.`], follow_ups: [] },
      },
      {
        daysAgo: 10,
        lines: ["I'm going to Lisbon next month", "Take me in your suitcase.", ...filler(10, "n2")],
        facts: [{ kind: "plans", text: "They're going to Lisbon next month.", importance: 3 }],
        digest: { recap: "They have a Lisbon trip coming up.", about_self: [], follow_ups: [{ text: "Ask how the Lisbon trip went", due: isoDay(20) }] },
      },
      {
        daysAgo: 8,
        lines: ["I don't eat meat anymore", "Noted, more pastries for you.", ...filler(10, "n3")],
        facts: [{ kind: "dislikes", text: "They don't eat meat.", importance: 3 }],
        digest: { recap: "They stopped eating meat.", about_self: [`${CAST.name} said his signature bake is a rhubarb tart.`], follow_ups: [] },
      },
      {
        daysAgo: 7,
        lines: ["Big news, I moved to Porto", "A whole city move!", ...filler(10, "n4")],
        facts: [{ kind: "events", text: "They moved to Porto.", importance: 4 }],
        digest: { recap: "They told him they moved to Porto.", about_self: [], follow_ups: [{ text: "Ask how they're settling into Porto", due: null }] },
      },
    ];
    for (const n of nights) {
      await sitting(id, n.daysAgo, n.lines);
      await updateFacts(t.db, id, CAST.name, { complete: async () => JSON.stringify({ facts: n.facts }) }, new Date(), 1);
      await updateRecaps(t.db, id, CAST.name, scripted([n.digest]));
    }
    await actRoute(req(`/api/companion/${id}`, { action: "send", text: "hi again, it's been a week" }, cookie), ctx(id));
    const prompt = prompts.at(-1)!.map((m) => m.content).join("\n");
    const planted = ["Maya", "Lisbon", "meat", "Porto", "Brighton", "rhubarb tart", "Ask how they're settling into Porto", "coming up"];
    const kept = planted.filter((p) => prompt.includes(p));
    console.info(`[memory score] ${kept.length}/${planted.length}`);
    expect(kept).toEqual(planted);
    expect(prompt).toMatch(/\[\d+ days? later, /);
  });
});

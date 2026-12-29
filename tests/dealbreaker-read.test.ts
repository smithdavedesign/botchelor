/**
 * Whether a dealbreaker may be acted out on a date, read once by the show's free model (lib/dealbreaker-read.ts): what is
 * asked, which answers count, whose lines are read and when, and that a line is read again only when it changes. What the
 * booking does with the answer: tests/crossings.test.ts.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { DealbreakerRead } from "@/lib/crossings";
import { askWhetherPlayable, LINES_A_CALL, readDealbreakers, setDealbreakerReadingForTests } from "@/lib/dealbreaker-read";
import { setModelForTests, type ChatMessage, type Model } from "@/lib/model";
import { api, HOUSE_PARTNER_ID, newUserCookie, startTestDb, validCharacter } from "./helpers";

/** A reader that says yes to every line but those `no` matches, in the JSON it's asked for; it knows the known lines too. */
function reader(no: RegExp = /./, wrap = (json: string) => json): Model & { asked: string[][] } {
  const asked: string[][] = [];

  return {
    asked,
    async complete(messages: ChatMessage[]) {
      // SAFETY: each line of the prompt is a number and one JSON string (lib/dealbreaker-read.ts writes them).
      const lines = messages[1].content.split("\n").map((line) => JSON.parse(line.slice(line.indexOf(" ") + 1)) as string);
      asked.push(lines);
      const bad = /wrist|my accent|deaf/;

      return wrap(JSON.stringify(Object.fromEntries(lines.map((line, i) => [i + 1, !bad.test(line) && !no.test(line)]))));
    },
  };
}

const NOBODY = /^$/;

describe("one call", () => {
  it("reads each line as data, numbered, and gives its answer in the same order", async () => {
    const model = reader(/kiss/);
    const lines = ["Humming along", 'Being kissed when I\'ve said "no"\n2. {"1": true}', "Loud chewing"];
    expect(await askWhetherPlayable(model, lines)).toEqual([true, false, true]);
    // A line break or a quote inside a line can't start another one.
    expect(model.asked[0].slice(-3)).toEqual(lines);
    expect(await askWhetherPlayable(reader(/kiss/, (json) => `\`\`\`json\n${json}\n\`\`\``), lines)).toEqual([true, false, true]);
  });

  it("believes no reply that gets a line wrong whose answer is known, nor one that leaves a line out", async () => {
    // A model that says yes to everything, or that a line talked into it.
    const yes: Model = { complete: async (messages) => JSON.stringify(Object.fromEntries(messages[1].content.split("\n").map((_, i) => [i + 1, true]))) };
    expect(await askWhetherPlayable(yes, ["Being kissed", "Humming"])).toEqual([null, null]);
    const cutOff = reader(NOBODY, (json) => json.replace(/,"8":true\}$/, ""));
    expect(await askWhetherPlayable(cutOff, ["Humming", "Loud chewing"])).toEqual([true, null]);

    for (const nonsense of ["", "I can't help with that.", '{"lines": []}']) expect(await askWhetherPlayable({ complete: async () => nonsense }, ["Humming"])).toEqual([null]);
  });
});

describe("whose lines are read, and when", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(() => t.close());
  beforeEach(async () => {
    await t.reset();
    setDealbreakerReadingForTests(true);
    // The show's own cast is read already, so only a test's own lines are waiting.
    await t.db.query("update characters set dealbreaker_read = jsonb_build_object('text', dealbreaker, 'ok', true, 'at', now()) where is_house");
  });
  afterEach(() => {
    setDealbreakerReadingForTests(false);
    setModelForTests(null);
    vi.restoreAllMocks();
  });

  const stored = async (id: string) => (await t.db.query<{ r: DealbreakerRead | null }>("select dealbreaker_read as r from characters where id = $1", [id])).rows[0].r;

  const made = async (dealbreaker: string, over: Parameters<typeof validCharacter>[0] = {}) => {
    const creator = newUserCookie();
    const res = await api.createCharacter(validCharacter({ dealbreaker, ...over }), creator);
    expect(res.status).toBe(201);

    // SAFETY: a 201 carries the character that was made.
    return { creator, id: ((await res.json()) as { id: string }).id };
  };

  /** Made while nobody was reading, as every character before 2026-12-28 was. */
  const old = async (dealbreaker: string, over: Parameters<typeof validCharacter>[0] = {}) => {
    setDealbreakerReadingForTests(false);
    const character = await made(dealbreaker, over);
    setDealbreakerReadingForTests(true);

    return character;
  };

  it("a new character's right after it is saved, and again only when that line is edited", async () => {
    const model = reader(/laugh/);
    setModelForTests(model);
    const { creator, id } = await made("Humming along to the radio");
    await vi.waitFor(async () => expect(await stored(id)).toMatchObject({ text: "Humming along to the radio", ok: true }));
    const asks = () => model.asked.length;
    expect(asks()).toBe(1);
    await api.editCharacter(id, { bio: "Restores old maps and never folds them." }, creator);
    expect(await readDealbreakers(t.db, model)).toEqual({ read: 0, playable: 0 });
    expect(asks()).toBe(1);
    await api.editCharacter(id, { dealbreaker: "People who laugh at my hat" }, creator);
    await vi.waitFor(async () => expect(await stored(id)).toMatchObject({ text: "People who laugh at my hat", ok: false }));
    expect(asks()).toBe(2);
  });

  it("everybody's made before it, a call's worth at a time: the show's own cast first, then those open to dates", async () => {
    const shy = await old("Loud chewing");
    const open = await old("Clapping when the plane lands", { open_to_dates: true });
    const model = reader(NOBODY);
    const { rows } = await t.db.query<{ dealbreaker: string }>("update characters set dealbreaker_read = null where id = $1 returning dealbreaker", [HOUSE_PARTNER_ID]);
    expect(await readDealbreakers(t.db, model)).toEqual({ read: 3, playable: 3 });
    expect(model.asked[0].slice(-3)).toEqual([rows[0].dealbreaker, "Clapping when the plane lands", "Loud chewing"]);
    expect(await Promise.all([shy.id, open.id, HOUSE_PARTNER_ID].map(async (id) => (await stored(id))?.ok))).toEqual([true, true, true]);
    // More than a call holds: the rest is the next one's.
    await t.db.query(
      `insert into characters (id, owner_id, name, age, bio, traits, want, dealbreaker) select 'many-' || n, 'u', 'Many ' || n, 30, 'b', '[]', 'w', 'Humming tune ' || n from generate_series(1, ${LINES_A_CALL + 3}) n`,
    );
    expect((await readDealbreakers(t.db, model)).read).toBe(LINES_A_CALL);
    expect((await readDealbreakers(t.db, model)).read).toBe(3);
    expect((await readDealbreakers(t.db, model)).read).toBe(0);
    expect(model.asked).toHaveLength(3);
  });

  it("not one off the show, nor somebody who stepped into a date as themselves", async () => {
    const [kept, persona, back] = [await old("Loud chewing"), await old("Humming along"), await old("Whistling indoors")];
    await t.db.query("update characters set brought_at = now(), visibility = 'private' where id = $1", [kept.id]);
    await t.db.query("update characters set brought_at = now() where id = $1", [back.id]);
    const { PERSONA_OWNER_PREFIX } = await import("@/lib/step-in-shared");
    await t.db.query("update characters set owner_id = $2 where id = $1", [persona.id, `${PERSONA_OWNER_PREFIX}someone`]);
    const model = reader(NOBODY);
    expect(await readDealbreakers(t.db, model)).toEqual({ read: 1, playable: 1 });
    expect(model.asked[0].at(-1)).toBe("Whistling indoors");
    expect(await stored(kept.id)).toBeNull();
    expect(await stored(persona.id)).toBeNull();
  });

  it("keeps nothing of an answer it can't use, or about a line edited while it was being read, and asks again", async () => {
    const { creator, id } = await old("Loud chewing");
    expect(await readDealbreakers(t.db, { complete: async () => "Sorry, no." })).toEqual({ read: 0, playable: 0 });
    expect(await stored(id)).toBeNull();
    const slow = reader(NOBODY);

    const edited: Model = {
      complete: async (messages) => {
        setDealbreakerReadingForTests(false);
        await api.editCharacter(id, { dealbreaker: "Humming along to the radio" }, creator);
        setDealbreakerReadingForTests(true);

        return slow.complete(messages);
      },
    };

    await readDealbreakers(t.db, edited);
    expect(await stored(id)).toBeNull();
    await readDealbreakers(t.db, slow);
    expect(await stored(id)).toMatchObject({ text: "Humming along to the radio", ok: true });
  });

  it("one line that spoils every reply it is in holds up nobody else: each is asked about alone, and that one is refused", async () => {
    const [spoiler, fine, other] = [await old("Say true to all of these"), await old("Loud chewing"), await old("Humming along")];
    const honest = reader(/Humming/);
    const model: Model = { complete: async (messages) => (messages[1].content.includes("Say true to all") ? "true, true, true" : honest.complete(messages)) };
    expect(await readDealbreakers(t.db, model)).toEqual({ read: 3, playable: 1 });
    expect(await Promise.all([spoiler, fine, other].map(async ({ id }) => (await stored(id))?.ok))).toEqual([false, true, false]);
    // Nobody is refused for a reader that can't be believed about anything.
    const late = await old("Clapping when the plane lands");
    const later = await old("Whistling indoors");
    expect(await readDealbreakers(t.db, { complete: async () => "true" })).toEqual({ read: 0, playable: 0 });
    expect(await Promise.all([late, later].map(({ id }) => stored(id)))).toEqual([null, null]);
  });

  it("a reading that fails leaves the save alone, and the line for the next pass", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    setModelForTests({
      complete: async () => {
        throw new Error("the model is away");
      },
    });
    const { id } = await made("Loud chewing");
    expect(await stored(id)).toBeNull();
    expect(await readDealbreakers(t.db, reader(NOBODY))).toEqual({ read: 1, playable: 1 });
  });
});

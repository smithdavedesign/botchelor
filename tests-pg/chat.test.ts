/**
 * A companion's chat on the driver prod uses (pg over a pool), where the main suite has PGlite: a message and its reply
 * go in with one statement each (lib/companion.ts addMessages: several rows, jsonb and numbers among them, their types
 * worked out by Postgres), and what a reply knows is read side by side on connections of its own.
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { setAgeReadersForTests } from "@/lib/age-ask";
import { openThread, sendMessage, setCompanionModelForTests } from "@/lib/companion";
import { takeReply } from "@/lib/companion-plan";
import { ensureSchema, pgPoolDb, type Db } from "@/lib/db";
import { HOUSE_CHARACTERS } from "@/lib/house";

const URL = process.env.PG_RACE_URL;
// On GitHub a missing address is a broken job, never a pass without a run.
if (process.env.CI && !URL) throw new Error("PG_RACE_URL is unset: the race suite needs a Postgres (.github/workflows/pg-races.yml)");

const NOW = new Date("2026-12-10T18:00:00Z");
const after = (seconds: number) => new Date(NOW.getTime() + seconds * 1000);

type Row = { role: string; text: string; draw: string | null; feelings: Record<string, number> | null; prompt_meta: { draws: number } | null; model: string | null };

describe.skipIf(!URL)("a companion's chat on a real Postgres", () => {
  let pool: Pool;
  let db: Db;

  beforeAll(async () => {
    const { Pool } = await import("pg");
    pool = new Pool({ connectionString: URL, max: 10 });
    db = pgPoolDb(pool, { log: () => {} });
    await ensureSchema(db);
    vi.stubEnv("COMPANION_OPEN", "1");
    vi.spyOn(console, "log").mockImplementation(() => {});
    setAgeReadersForTests({ quick: null, careful: null });
    // Every answer says something new, whichever comes first, and that it liked what it heard.
    let n = 0;
    setCompanionModelForTests({ complete: async () => JSON.stringify({ messages: [`The harbour has ${++n} boats in it tonight.`, `I counted ${n} twice.`], feel: { fond: 8 } }) });
  });
  afterAll(async () => {
    setCompanionModelForTests(null);
    vi.unstubAllEnvs();
    await pool?.end();
  });

  const open = async (who: string, character = HOUSE_CHARACTERS[0].id) => {
    const opened = await openThread(db, who, character, NOW);
    if (!opened.ok) throw new Error(opened.message);

    return opened.thread_id;
  };
  const lines = async (id: string) => (await db.query<Row>(`select role, text, draw, feelings, prompt_meta, model from companion_messages where thread_id = $1 order by created_at, id`, [id])).rows;

  it("keeps a message, its reply and what they move on the chat, as they were said", async () => {
    const who = `chat-${crypto.randomUUID()}`;
    const id = await open(who);
    const before = (await lines(id)).length;
    const r = await sendMessage(db, who, id, "I finally cleaned the kitchen.", after(60), "companion", { lang: "es" });

    expect(r.ok).toBe(true);
    const [theirs, first, second, ...rest] = (await lines(id)).slice(before);
    expect(rest).toEqual([]);
    expect(theirs).toMatchObject({ role: "user", text: "I finally cleaned the kitchen.", draw: null, feelings: null, prompt_meta: null, model: null });
    expect(first).toMatchObject({ role: "character", prompt_meta: { draws: expect.any(Number) } });
    expect(first.feelings).toMatchObject({ fond: expect.any(Number) });
    // One draw: its numbers are on its first message alone.
    expect(second).toMatchObject({ role: "character", draw: first.draw, feelings: null, prompt_meta: null });
    const [chat] = (await db.query<{ lang: string; last_at: Date }>(`select lang, last_at from companion_threads where id = $1`, [id])).rows;
    expect(chat.lang).toBe("es");
    expect(new Date(chat.last_at).getTime()).toBeGreaterThanOrEqual(after(60).getTime());
  });

  it("says what it is again after a day, in the statement that keeps their line", async () => {
    const who = `chat-${crypto.randomUUID()}`;
    const id = await open(who);
    const before = (await lines(id)).length;
    const r = await sendMessage(db, who, id, "Good morning.", after(86_400));

    expect(r.ok).toBe(true);
    expect((await lines(id)).slice(before).map((m) => m.role)).toEqual(["system", "user", "character", "character"]);
    const [chat] = (await db.query<{ notice_at: Date }>(`select notice_at from companion_threads where id = $1`, [id])).rows;
    expect(new Date(chat.notice_at).toISOString()).toBe(after(86_400).toISOString());
  });

  it("keeps both of two messages sent at once, each answered, and counts two", async () => {
    const who = `chat-${crypto.randomUUID()}`;
    const id = await open(who);
    const before = (await lines(id)).length;
    const env = { COMPANION_FREE_PER_DAY: "5" };
    const sent = await Promise.all(
      ["One from the phone.", "One from the laptop."].map(async (text, i) => {
        const ticket = await takeReply(db, who, NOW, env);
        const r = await sendMessage(db, who, id, text, after(60 + i));

        return { left: ticket.allowance.left, ok: ticket.ok && r.ok };
      }),
    );
    const kept = (await lines(id)).slice(before);

    expect(sent.map((s) => s.ok)).toEqual([true, true]);
    expect(sent.map((s) => s.left).sort()).toEqual([3, 4]);
    expect(kept.filter((m) => m.role === "user").map((m) => m.text).sort()).toEqual(["One from the laptop.", "One from the phone."]);
    expect(kept.filter((m) => m.role === "character")).toHaveLength(4);
    expect(new Set(kept.flatMap((m) => m.draw ?? [])).size).toBe(2);
  });
});

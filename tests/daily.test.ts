import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as dailyJob } from "@/app/api/jobs/daily/route";
import { BACKFILL_MAX_ATTEMPTS, backfillTranscripts } from "@/lib/backfill";
import { setConversationEnabledForTests } from "@/lib/conversation";
import type { SideOutcome } from "@/lib/engine";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { ModelError, setModelForTests } from "@/lib/model";
import { CONVERSATION_TURNS, ENDING_LABELS } from "@/lib/rules";
import { GET as lobbyJob } from "@/app/api/jobs/lobby/route";
import { GET as health } from "@/app/api/health/route";
import { latestJobRuns, recordJobRun, startJobMeter } from "@/lib/job-meter";
import { jsonWhenDone } from "@/lib/http";
import { createTemplateParty, FRESH_ROOMS_PER_DAY, listLobby, lobbyDeal, refreshLobby } from "@/lib/watch";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { setSeasonFormatForTests } from "@/lib/season-format-store";
import { seasonWindow } from "@/lib/season-window";
import { houseRoomAirsAt } from "@/lib/air";
import { getEpisodeView } from "@/lib/game";
import { api, BASE_URL, episodeJson, HOUSE_PARTNER_ID, newUserCookie, planJson, scriptedModel, scriptOutcome, setupEpisode, startTestDb, userIdOf, validCharacter } from "./helpers";

// Varied openers and no repeated distinctive content words — so the critics (opener, catchphrase, motif, near-
// duplicate, profile) don't force revisions and the scripted model doesn't run out of outputs.
const TURN_LINES = [
  "Hmm.",
  "Mm?",
  "Oh.",
  "Hah.",
  "Yes?",
  "Sure.",
  "Oh?",
  "Mm.",
  "Hmm?",
  "Yes.",
  "OK.",
  "Hah?",
];
const turnJson = (i: number) =>
  JSON.stringify({ dialogue: TURN_LINES[i % TURN_LINES.length], action: "asks", emotion: "curious", interest_signal: 0.5 });
const turns = (n: number) => Array.from({ length: n }, (_, i) => turnJson(i));
const userText = (messages: { role: string; content: string }[]) => messages.filter((m) => m.role === "user").map((m) => m.content).join("\n");

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  await t.db.query("delete from watch_parties");
});
afterEach(() => {
  setConversationEnabledForTests(false);
  vi.unstubAllEnvs();
});

/** One side of a stored outcome, with nothing in it that was met or tripped. */
const side: SideOutcome = { wants_another: false, agenda_met: false, satisfied: false, dealbreaker_hit: null, want_met: null, note_followed: null };

const transcriptOf = async (episodeId: string) =>
  (await t.db.query<{ transcript: unknown[] }>(`select transcript from episodes where id = $1`, [episodeId])).rows[0].transcript;

describe("the lobby only offers rooms that play line by line", () => {
  it("hides an always-on room whose date has no conversation, and shows it once it has one", async () => {
    scriptOutcome({ ending: "friends" });
    scriptedModel([episodeJson()]); // conversation off: the room's date has no transcript
    const room = await createTemplateParty(t.db, HOUSE_CHARACTERS[0].id, HOUSE_CHARACTERS[1].id);
    if (!room?.ok) throw new Error("template setup failed");
    expect((await listLobby(t.db)).map((r) => r.id)).not.toContain(room.id);

    await t.db.query(
      `update episodes set transcript = $2::jsonb where id = (select episode_id from watch_parties where id = $1)`,
      [room.id, JSON.stringify([{ side: "a", act: 0, dialogue: "hi", action: "", emotion: "", interest: 0.5 }])],
    );
    expect((await listLobby(t.db)).map((r) => r.id)).toContain(room.id);
  });
});

describe("a Botchelor season's lobby (2026-12-02: Season 3 offered only suitors dating each other)", () => {
  // Back to the whole roster (tests/helpers.ts), not the real rotation: the suites below date HOUSE_PARTNER_ID, who isn't
  // on every month's real cast (#2720: they failed with the clock 45 and 90 days ahead).
  afterEach(() => {
    setSeasonCastForTests(HOUSE_CHARACTERS.map((c) => c.id));
    setSeasonFormatForTests(null);
  });
  const withLines = async (roomId: string) =>
    t.db.query(`update episodes set transcript = $2::jsonb where id = (select episode_id from watch_parties where id = $1)`, [
      roomId,
      JSON.stringify([{ side: "a", act: 0, dialogue: "hi", action: "", emotion: "", interest: 0.5 }]),
    ]);
  const room = async (a: string, b: string) => {
    scriptOutcome({ ending: "friends" });
    scriptedModel([episodeJson()]);
    const r = await createTemplateParty(t.db, a, b);
    if (!r?.ok) throw new Error("template setup failed");
    await withLines(r.id);
    return r.id;
  };
  const [LEAD, S1, S2] = [HOUSE_CHARACTERS[0].id, HOUSE_CHARACTERS[1].id, HOUSE_CHARACTERS[3].id];

  it("offers only the lead's house rooms while a lead is set, and every room once none is", async () => {
    const suitors = await room(S1, S2);
    const courting = await room(LEAD, S1);
    setSeasonCastForTests([LEAD], [S1, S2], LEAD);
    const ids = (await listLobby(t.db)).map((r) => r.id);
    expect(ids).toContain(courting);
    expect(ids).not.toContain(suitors);
    setSeasonCastForTests(null);
    expect((await listLobby(t.db)).map((r) => r.id)).toEqual(expect.arrayContaining([courting, suitors]));
  });

  it("never offers or airs a house room nobody started last season", async () => {
    const left = await room(S1, S2);
    const start = seasonWindow(new Date()).start;
    const before = new Date(start.getTime() - 60_000);
    await t.db.query(`update watch_parties set created_at = $2 where id = $1`, [left, before.toISOString()]);
    expect((await listLobby(t.db)).map((r) => r.id)).not.toContain(left);
    // A day into the season it would be 24 hours old and due, but it's last season's: it never airs on its own.
    expect(houseRoomAirsAt("template", null, before, new Date(start.getTime() + 86_400_000))).toBeNull();
    const made = new Date(start.getTime() + 60_000);
    expect(houseRoomAirsAt("template", null, made, new Date(start.getTime() + 2 * 86_400_000))?.toISOString()).toBe(new Date(made.getTime() + 24 * 3_600_000).toISOString());
  });

  it("deals no house date on a Botchelor season whose lead isn't loaded yet", async () => {
    setSeasonFormatForTests("botchelor");
    setSeasonCastForTests([S1, S2]);
    expect(await lobbyDeal(t.db, new Date(), 0)).toBeNull();
  });
});

describe("the showcase bar (template rooms are the shop window)", () => {
  // These count the date's own model calls exactly; the show's narration pass (SHOW_NARRATION, tests/marquee-narration.test.ts)
  // is a separate call after the take is chosen, so it's off here.
  beforeEach(() => vi.stubEnv("SHOW_NARRATION", "0"));
  const line = (dialogue: string) => JSON.stringify({ dialogue, action: "", emotion: "curious", interest_signal: 0.5 });
  // Quip ping-pong: no questions, the same words from both sides, every line the same length.
  // Each side says each one twice at most: a third time is a tic the critic sends back (#2665). Short words: a longer one
  // said on every other line is a motif it sends back too.
  const flat = Array.from({ length: CONVERSATION_TURNS }, (_, i) => line(["Nice day.", "Oh, sure.", "Fair, yes."][Math.floor(i / 2) % 3]));
  const alive = [
    "What brings you out on a night like this?",
    "Curiosity, mostly, and a friend who dared me. What about you?",
    "A dare too, sort of. Do you always say yes to dares?",
    "Only the ones with snacks involved. Do you?",
    "Snacks are my weakness. What's the strangest dare you've taken?",
    "I once sang shanties to an empty car park at two in the morning. The echo was incredible.",
    "That's oddly beautiful. Would you sing one now?",
    "Maybe after another round. You'd have to join the chorus.",
    "Deal, though I warn you my voice frightens seagulls.",
    "Then we'll practise somewhere gull-free. Where's the quietest place you know?",
    "A bandstand in the park after midnight. Nobody goes there but the night bus drivers on their break.",
    // #2645: the last line closes the date (one ending on a question goes back to the critic once).
    "Then I'll see you at the bandstand. Goodnight.",
  ].slice(0, CONVERSATION_TURNS).map(line);

  it("a date under the bar gets one more take — same outcome — and the better take airs", async () => {
    setConversationEnabledForTests(true);
    scriptOutcome({ ending: "second_date" });
    const { calls } = scriptedModel([planJson(), ...flat, episodeJson(), planJson(), ...alive, episodeJson()]);
    const room = await createTemplateParty(t.db, HOUSE_CHARACTERS[0].id, HOUSE_CHARACTERS[1].id);
    if (!room?.ok) throw new Error("template setup failed");
    const { rows } = await t.db.query<{ transcript: { dialogue: string }[]; ending: string }>(
      `select e.transcript, e.ending from watch_parties w join episodes e on e.id = w.episode_id where w.id = $1`,
      [room.id],
    );
    expect(rows[0].transcript[0].dialogue).toBe("What brings you out on a night like this?");
    expect(rows[0].ending).toBe("second_date");
    expect(calls).toHaveLength(2 * (CONVERSATION_TURNS + 2));
  });

  it("a date that clears the bar airs on the first take (no extra calls)", async () => {
    setConversationEnabledForTests(true);
    scriptOutcome({ ending: "friends" });
    const { calls } = scriptedModel([planJson(), ...alive, episodeJson()]);
    const room = await createTemplateParty(t.db, HOUSE_CHARACTERS[0].id, HOUSE_CHARACTERS[1].id);
    expect(room?.ok).toBe(true);
    expect(calls).toHaveLength(CONVERSATION_TURNS + 2);
  });
});

describe("refreshLobby (daily)", () => {
  it("adds one fresh room with a full conversation per day, between two distinct house characters", async () => {
    setConversationEnabledForTests(true);
    scriptOutcome({ ending: "second_date" });
    scriptedModel([planJson(), ...turns(CONVERSATION_TURNS), episodeJson()]);
    const now = new Date();
    const first = await refreshLobby(t.db, now);
    expect(first.created).toBeTruthy();

    const { rows } = await t.db.query<{ a: string; b: string; n: number }>(
      `select e.character_a a, e.character_b b, jsonb_array_length(e.transcript)::int n
         from watch_parties w join episodes e on e.id = w.episode_id where w.id = $1`,
      [first.created],
    );
    expect(rows[0].a).not.toBe(rows[0].b);
    expect(rows[0].n).toBe(CONVERSATION_TURNS);
    expect((await listLobby(t.db)).map((r) => r.id)).toContain(first.created);

    // A retried cron the same day is a no-op (no extra model calls, no second room).
    expect(await refreshLobby(t.db, now)).toEqual({ created: null, reason: "already_today" });
  });
});

describe("the watch page is honest about what's playing", () => {
  async function openRoom() {
    scriptOutcome({ ending: "friends" });
    scriptedModel([episodeJson()]);
    const room = await createTemplateParty(t.db, HOUSE_CHARACTERS[0].id, HOUSE_CHARACTERS[1].id);
    if (!room?.ok) throw new Error("template setup failed");
    await t.db.query(
      `update episodes set transcript = $2::jsonb where id = (select episode_id from watch_parties where id = $1)`,
      [room.id, JSON.stringify([{ side: "a", act: 0, dialogue: "hi", action: "", emotion: "", interest: 0.5 }])],
    );
    return room.id;
  }
  const statusOf = async (id: string) => (await listLobby(t.db)).find((r) => r.id === id)?.status;

  it("an open room nobody started is ready, then live once it starts, then a replay", async () => {
    const id = await openRoom();
    expect(await statusOf(id)).toBe("ready");
    await t.db.query("update watch_parties set starts_at = now() where id = $1", [id]);
    expect(await statusOf(id)).toBe("live");
    await t.db.query("update watch_parties set starts_at = now() - interval '1 day' where id = $1", [id]);
    expect(await statusOf(id)).toBe("replay");
  });

  it("the hourly job keeps one room ready, up to its daily limit", async () => {
    const id = await openRoom();
    expect(await refreshLobby(t.db, new Date(), { ensureFresh: true })).toEqual({ created: null, reason: "fresh_room_ready" });
    // Someone started it: the job adds another (a different pairing), all on the model.
    await t.db.query("update watch_parties set starts_at = now() where id = $1", [id]);
    setConversationEnabledForTests(true);
    scriptOutcome({ ending: "second_date" });
    scriptedModel([planJson(), ...turns(CONVERSATION_TURNS), episodeJson()]);
    const made = await refreshLobby(t.db, new Date(), { ensureFresh: true });
    expect(made.created).toBeTruthy();
    expect(await statusOf(made.created!)).toBe("ready");
    // A room whose date already aired on its own (a house room nobody started, lib/air.ts) isn't ready any more.
    await t.db.query("update episodes set revealed_at = now() where id = (select episode_id from watch_parties where id = $1)", [made.created]);
    scriptOutcome({ ending: "friends" });
    scriptedModel([planJson(), ...turns(CONVERSATION_TURNS), episodeJson()]);
    expect((await refreshLobby(t.db, new Date(), { ensureFresh: true })).created).toBeTruthy();
    // At the day's limit it stops, even with nothing ready.
    await t.db.query("update watch_parties set starts_at = now()");
    expect(await refreshLobby(t.db, new Date(), { ensureFresh: true, maxPerDay: 2 })).toEqual({ created: null, reason: "daily_limit" });
    expect(FRESH_ROOMS_PER_DAY).toBeGreaterThan(1);
  });

  it("the hourly job's route is not a public surface", async () => {
    expect((await lobbyJob(new Request(`${BASE_URL}/api/jobs/lobby`))).status).toBe(404);
  });
});

describe("backfillTranscripts", () => {
  it("fills a missing conversation steered to the STORED ending, even if the engine would now decide otherwise", async () => {
    const { episode } = await setupEpisode("friends"); // stored ending: friends; conversation off → no transcript
    expect(await transcriptOf(episode.id)).toEqual([]);

    // The engine would now say "second date" — a backfill must ignore that and land on the stored ending.
    scriptOutcome({ ending: "second_date" });
    setConversationEnabledForTests(true);
    // Two unusable plans → the rules plan (built from the STORED outcome), then the turns.
    const { calls } = scriptedModel(["{}", "{}", ...turns(CONVERSATION_TURNS)]);

    const result = await backfillTranscripts(t.db, 5);
    expect(result).toEqual({ filled: [episode.id], failed: [] });
    expect(await transcriptOf(episode.id)).toHaveLength(CONVERSATION_TURNS);

    // The final act is steered to the stored ending; the re-decided one never appears.
    const finalAct = calls.slice(-2).map(userText).join("\n");
    expect(finalAct).toContain(ENDING_LABELS.friends);
    expect(finalAct).not.toContain(ENDING_LABELS.second_date);
    // Nothing that was scored changes.
    const stored = (await t.db.query<{ ending: string }>(`select ending from episodes where id = $1`, [episode.id])).rows[0];
    expect(stored.ending).toBe("friends");

    // A re-run finds nothing to do.
    expect(await backfillTranscripts(t.db, 5)).toEqual({ filled: [], failed: [] });
  });

  it("a date where one did what the other can't stand (engine v8) has it on the page when it's finished later", async () => {
    // The why, their texts and the numbers already say it happened.
    const { episode } = await setupEpisode("friends", { sides: [{ ...side, crossed: true }, side] });
    setConversationEnabledForTests(true);
    const { calls } = scriptedModel(["{}", "{}", ...turns(CONVERSATION_TURNS)]);
    expect((await backfillTranscripts(t.db, 5)).filled).toEqual([episode.id]);
    const lines = (await transcriptOf(episode.id)) as { side: string; crossed?: true }[];
    expect(lines.flatMap((l, i) => (l.crossed ? [`${i}${l.side}`] : []))).toEqual(["5b"]);
    // One line does it, the next says what just happened, and the one after answers.
    const told = calls.map(userText).filter((text) => text.includes("this_moment"));
    expect(told).toHaveLength(3);
    expect(told[0]).toContain("Without a thought, on this line");
    expect(told[1]).toContain("You have never been able to stand this");
  });

  it("a longer date that broke off is finished at its own length, and nobody answers a moment that never came", async () => {
    const start = (n: number, crossed?: number) =>
      Array.from({ length: n }, (_, i) => ({ side: i % 2 === 0 ? "a" : "b", act: 0, dialogue: `Kept line ${i}.`, action: "", emotion: "easy", interest: 0.5, ...(i === crossed ? { crossed: true } : {}) }));
    const finished = async (kept: ReturnType<typeof start>) => {
      setConversationEnabledForTests(false);
      const { character, episode } = await setupEpisode("friends", { sides: [{ ...side, crossed: true }, side] });
      await t.db.query("update characters set talk = 'longer' where id = $1", [character.id]);
      await t.db.query("update episodes set transcript = $2::jsonb, generated_with = coalesce(generated_with, '{}'::jsonb) || '{\"transcript_partial\": true}' where id = $1", [episode.id, JSON.stringify(kept)]);
      setConversationEnabledForTests(true);
      const { calls } = scriptedModel(["{}", "{}", ...turns(16).slice(kept.length)]);
      expect((await backfillTranscripts(t.db, 5)).filled).toEqual([episode.id]);
      const lines = (await transcriptOf(episode.id)) as { side: string; crossed?: true }[];
      expect(lines).toHaveLength(16);
      return { marked: lines.flatMap((l, i) => (l.crossed ? [`${i}${l.side}`] : [])), notes: new Set(calls.map(userText).flatMap((text) => (/this_moment|since_then/.test(text) ? [text.split('"said":').length] : []))).size };
    };
    // Sixteen lines: the moment starts on the sixth. Broken off before it, it's still to come; after it, only when it was said.
    expect(await finished(start(3))).toEqual({ marked: ["5b"], notes: 11 });
    expect(await finished(start(8))).toEqual({ marked: [], notes: 0 });
    expect(await finished(start(8, 5))).toEqual({ marked: ["5b"], notes: 8 });
  });

  it("is written from the sheets of that night, not from what an owner changed since", async () => {
    const { creator, character, episode } = await setupEpisode("friends", { sides: [{ ...side, crossed: true }, side] });
    await api.editCharacter(character.id, { dealbreaker: "Whistling at breakfast" }, creator);
    setConversationEnabledForTests(true);
    const { calls } = scriptedModel(["{}", "{}", ...turns(CONVERSATION_TURNS)]);
    expect((await backfillTranscripts(t.db, 5)).filled).toEqual([episode.id]);
    const asked = calls.map(userText).join(" ");
    expect(asked).toContain("People who hate surprises");
    expect(asked).not.toContain("Whistling at breakfast");
  });

  it("gives up on a date after BACKFILL_MAX_ATTEMPTS failures, so it stops costing calls", async () => {
    const { episode } = await setupEpisode("disaster");
    setConversationEnabledForTests(true);
    for (let i = 0; i < BACKFILL_MAX_ATTEMPTS; i++) {
      scriptedModel(["{}", "{}", new Error("model down"), new Error("model down")]); // rules plan; the first turn fails twice
      expect((await backfillTranscripts(t.db, 5)).failed).toEqual([episode.id]);
    }
    scriptedModel([]); // any call now would throw "ran out of outputs"
    expect(await backfillTranscripts(t.db, 5)).toEqual({ filled: [], failed: [] });
    expect(await transcriptOf(episode.id)).toEqual([]);
  });

  it("a rate limit costs the date no try and ends the batch (the next run picks up there)", async () => {
    const older = await setupEpisode("friends");
    const newer = await setupEpisode("disaster");
    setConversationEnabledForTests(true);
    // The plan falls back to rules; then the newest date's first turn is refused twice with a 429.
    scriptedModel(["{}", "{}", new ModelError("model returned HTTP 429"), new ModelError("model returned HTTP 429")]);
    const result = await backfillTranscripts(t.db, 5);
    expect(result).toEqual({ filled: [], failed: [], rate_limited: true }); // stopped: the older date wasn't tried
    const attempts = async (id: string) =>
      (await t.db.query<{ n: number }>(`select backfill_failures n from episodes where id = $1`, [id])).rows[0].n;
    expect(await attempts(newer.episode.id)).toBe(0);
    expect(await attempts(older.episode.id)).toBe(0);
  });

  it("does nothing while the conversation is switched off", async () => {
    await setupEpisode("friends");
    expect(await backfillTranscripts(t.db, 5)).toEqual({ filled: [], failed: [] });
  });

  it("turn_meta stays line for line with the transcript: empty after a failed conversation, full after the backfill", async () => {
    const creator = newUserCookie();
    const character = await (await api.createCharacter(validCharacter(), creator)).json();
    scriptOutcome({ ending: "friends" });
    setConversationEnabledForTests(true);
    // The plan falls back to rules, every line fails (so the conversation fails), and the recap is written anyway.
    setModelForTests({
      async complete(messages) {
        const system = messages[0]?.content ?? "";
        if (system.startsWith("You are one fictional adult")) throw new Error("model down");
        return system.includes("story editor") ? "{}" : episodeJson();
      },
    });
    const res = await api.createEpisode({ character_id: character.id, partner_id: HOUSE_PARTNER_ID }, creator);
    expect(res.status).toBe(200);
    const id = (await res.json()).id as string;
    const row = async () =>
      (await t.db.query<{ transcript: unknown[]; turn_meta: { at: string; by: string }[] }>(`select transcript, turn_meta from episodes where id = $1`, [id])).rows[0];
    expect(await row()).toEqual({ transcript: [], turn_meta: [] });

    scriptedModel(["{}", "{}", ...turns(CONVERSATION_TURNS)]);
    expect((await backfillTranscripts(t.db, 5)).filled).toEqual([id]);
    const filled = await row();
    expect(filled.transcript).toHaveLength(CONVERSATION_TURNS);
    expect(filled.turn_meta).toHaveLength(filled.transcript.length);
    // model: the scripted test model doesn't report itself, so the backfill can't name one (turn_meta[].model, 2026-11-18).
    for (const m of filled.turn_meta) expect(m).toEqual({ at: expect.any(String), by: "show", model: null });
  });

  /** A creator's date on a model whose turns answer while `ok(n)` says so for the n-th turn call (0-based), "model down" otherwise. */
  async function dateWithFlakyTurns(ok: (n: number) => boolean) {
    const creator = newUserCookie();
    const character = await (await api.createCharacter(validCharacter(), creator)).json();
    scriptOutcome({ ending: "friends" });
    setConversationEnabledForTests(true);
    let n = 0;
    let said = 0;
    setModelForTests({
      async complete(messages) {
        const system = messages[0]?.content ?? "";
        if (system.startsWith("You are one fictional adult")) {
          if (!ok(n++)) throw new Error("model down");
          return turnJson(said++);
        }
        return system.includes("story editor") ? "{}" : episodeJson();
      },
    });
    const res = await api.createEpisode({ character_id: character.id, partner_id: HOUSE_PARTNER_ID }, creator);
    expect(res.status).toBe(200);
    const id = (await res.json()).id as string;
    const row = async () =>
      (
        await t.db.query<{ transcript: { dialogue: string }[]; turn_meta: unknown[]; partial: boolean | null }>(
          `select transcript, turn_meta, (generated_with->>'transcript_partial')::boolean partial from episodes where id = $1`,
          [id],
        )
      ).rows[0];
    return { id, creator, row };
  }

  it("J1: a line that won't come out doesn't cost the date: it picks up from the lines already said", async () => {
    // The fifth line fails on all three tries; the date picks up once from the four already said and finishes.
    const { row } = await dateWithFlakyTurns((n) => n < 4 || n > 6);
    const stored = await row();
    expect(stored.transcript).toHaveLength(CONVERSATION_TURNS);
    expect(stored.transcript.slice(0, 4).map((l) => l.dialogue)).toEqual(TURN_LINES.slice(0, 4));
    expect(stored.turn_meta).toHaveLength(CONVERSATION_TURNS);
    expect(stored.partial).toBeNull();
  });

  it("J1: when picking up fails too, the lines already said stay (and say so), and the backfill finishes from them", async () => {
    const { id, creator, row } = await dateWithFlakyTurns((n) => n < 4);
    const kept = await row();
    expect(kept.transcript.map((l) => l.dialogue)).toEqual(TURN_LINES.slice(0, 4));
    expect(kept.turn_meta).toHaveLength(4);
    expect(kept.partial).toBe(true);
    const view = await getEpisodeView(t.db, id, userIdOf(creator));
    expect(view?.transcript).toHaveLength(4);
    expect(view?.transcript_partial).toBe(true);
    expect(view?.transcript_note).toMatch(/stops early for now/);

    // The backfill writes only the rest, after the kept lines, and clears the flag.
    scriptedModel(["{}", "{}", ...turns(CONVERSATION_TURNS).slice(4)]);
    expect((await backfillTranscripts(t.db, 5)).filled).toEqual([id]);
    const done = await row();
    expect(done.transcript).toHaveLength(CONVERSATION_TURNS);
    expect(done.transcript.slice(0, 4).map((l) => l.dialogue)).toEqual(TURN_LINES.slice(0, 4));
    expect(done.turn_meta).toHaveLength(CONVERSATION_TURNS);
    expect(done.partial).toBeNull();
    expect((await getEpisodeView(t.db, id, userIdOf(creator)))?.transcript_partial).toBeUndefined();
    expect(await backfillTranscripts(t.db, 5)).toEqual({ filled: [], failed: [] });
  });
});

describe("GET /api/jobs/daily", () => {
  const call = (headers: Record<string, string> = {}) => dailyJob(new Request(`${BASE_URL}/api/jobs/daily?backfill=0`, { headers }));
  const secret = ["cron", "test", "secret", "0123456789"].join("-");

  it("is not a public surface: 404 without the cron secret", async () => {
    vi.stubEnv("CRON_SECRET", secret);
    expect((await call()).status).toBe(404);
    expect((await call({ authorization: "Bearer wrong" })).status).toBe(404);
  });

  it("runs with Vercel Cron's bearer secret", async () => {
    vi.stubEnv("CRON_SECRET", secret);
    setConversationEnabledForTests(true);
    scriptOutcome({ ending: "friends" });
    scriptedModel([planJson(), ...turns(CONVERSATION_TURNS), episodeJson()]);
    const res = await call({ authorization: `Bearer ${secret}` });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.lobby.created).toBeTruthy();
    expect(body.backfill).toEqual({ filled: [], failed: [] });
    // The whole run is measured and kept as one "all" report, step by step.
    expect(body.load.steps.map((s: { step: string }) => s.step)).toEqual(expect.arrayContaining(["retention", "lobby", "texts", "matchmaker", "embeddings"]));
    expect(body.load.heap_limit_mb).toBeGreaterThan(0);
  });

  // 2026-11-11: run whole, the job held the show's only instance for minutes and botchelor.com answered 504 twice.
  // The scheduled job now calls it a part at a time (.do/app.yaml), and each part's cost is kept (lib/job-meter.ts).
  it("runs one part at a time with ?part, and keeps what each part cost the instance", async () => {
    vi.stubEnv("CRON_SECRET", secret);
    const part = (p: string) => dailyJob(new Request(`${BASE_URL}/api/jobs/daily?backfill=0&part=${p}`, { headers: { authorization: `Bearer ${secret}` } }));
    expect((await part("everything")).status).toBe(400);

    const upkeep = await (await part("upkeep")).json();
    expect(upkeep).toHaveProperty("own_dates_cleared");
    expect(upkeep).not.toHaveProperty("lobby"); // the show part didn't run
    expect(upkeep.load.steps.map((s: { step: string }) => s.step)).toEqual([
      "retention",
      "house_bot_logs",
      "address_hashes",
      "crisis_pauses",
      "email_links",
      "inactive_identities",
      "exports",
      "media_deletions",
      "own_dates",
      "rate_hits",
      "mcp_calls",
      "mcp_sessions",
      "companion_usage",
      "extras_usage",
      "live_calls",
      "voices",
      "plan_checkouts",
      "deleted_plans",
      "server_errors",
      "ops_log",
      "low_balances",
      "metrics_digest",
    ]);
    for (const s of upkeep.load.steps) expect(s).toEqual({ step: expect.any(String), ms: expect.any(Number), heap_mb: expect.any(Number), rss_mb: expect.any(Number) });

    const growth = await (await part("growth")).json();
    expect(growth).toHaveProperty("embeddings");
    expect(growth).not.toHaveProperty("texts");

    // The people part runs the day-after texts (lib/after-date-text.ts dayAfterTexts) as one light step and counts them,
    // and the character-life steps (lib/character-life.ts): Sunday's recap before the digest, the house's life dates last.
    const people = await (await part("people")).json();
    const steps = people.load.steps.map((s: { step: string }) => s.step);
    expect(steps).toEqual(expect.arrayContaining(["texts", "character_week", "digests", "went_well", "day_after_texts", "matchmaker", "life_dates"]));
    expect(steps.indexOf("character_week")).toBeLessThan(steps.indexOf("digests"));
    // "The character asks you the rest" (lib/character-questions.ts): after the day-after texts, so a character that
    // texted about a date today asks nothing today.
    expect(steps.indexOf("character_questions")).toBe(steps.indexOf("day_after_texts") + 1);
    expect(people.character_questions).toEqual({ sent: 0, stopped: 0, candidates: 0 });
    expect(people.day_after_texts).toBe(0);
    // What the house said reaches the chat (lib/house-texts.ts): the catch-up runs ahead of the day-after text.
    expect(steps.indexOf("house_texts")).toBeLessThan(steps.indexOf("day_after_texts"));
    expect(steps).toContain("house_word");
    expect(people.house_texts).toEqual({ sent: 0, held: 0, by_kind: {} });
    expect(people.character_weeks).toBe(0);
    expect(people.life_dates).toMatchObject({ booked: 0, candidates: 0 });

    const kept = (await t.db.query<{ part: string }>(`select part from job_runs where job = 'daily' order by at`)).rows;
    expect(kept.map((r) => r.part)).toEqual(expect.arrayContaining(["upkeep", "growth"]));
    const latest = await latestJobRuns(t.db, "daily");
    expect(latest.find((r) => r.part === "upkeep")).toMatchObject({ ms: expect.any(Number), loop_max_ms: expect.any(Number), slowest: expect.stringMatching(/ms$/) });
  });

  it("a part answers only when it's done, sending newlines meanwhile so the edge's 100 s cutoff never ends the call", async () => {
    const slow = jsonWhenDone(new Request(`${BASE_URL}/api/jobs/daily`), () => new Promise((r) => setTimeout(() => r({ done: true }), 120)), 30);
    expect(slow.headers.get("cache-control")).toContain("no-transform"); // the server's compression would hold the newlines back
    const text = await slow.text();
    expect(text).toMatch(/^\n+\{"done":true\}$/);
    expect(JSON.parse(text)).toEqual({ done: true });
    const failed = jsonWhenDone(new Request(`${BASE_URL}/api/jobs/daily`), async () => {
      throw new Error("boom");
    });
    expect(failed.status).toBe(200); // the status is sent before the work ends
    expect(await failed.json()).toEqual({ error: "internal_error" });
  });

  it("the health check shows the instance's memory and the daily job's parts to the monitor only", async () => {
    vi.stubEnv("CRON_SECRET", secret);
    await recordJobRun(t.db, "daily", "people", { ...startJobMeter().finish(), ms: 1234 });
    const pub = await (await health(new Request(`${BASE_URL}/api/health`))).json();
    expect(pub).toEqual({ ok: true });
    const mon = await (await health(new Request(`${BASE_URL}/api/health`, { headers: { authorization: `Bearer ${secret}` } }))).json();
    expect(mon.process).toMatchObject({ uptime_s: expect.any(Number), rss_mb: expect.any(Number), heap_used_mb: expect.any(Number), heap_limit_mb: expect.any(Number) });
    expect(mon.daily_job).toEqual(expect.arrayContaining([expect.objectContaining({ part: "people", ms: 1234, slowest: null })]));
  });
});

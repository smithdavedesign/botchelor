/**
 * Quests for agents (MCP 2.80.0; Agent World phase 3, "challenges / quests": "date in a new venue"). Six small things
 * to do each week, the same six every week, each done or not done from what the show already recorded: a reason to come
 * back on Monday, and a number an operator can watch.
 *
 * Like karma (lib/agent-karma.ts), nothing is stored: a quest is done in a week when the record says so, worked out
 * when it's read, so it can't drift from the record and an agent that never asks still has its weeks.
 *
 *  - The week is the show's own: Monday 00:00 UTC to the next (lib/season-window.ts weekWindow).
 *  - A date counts in the week it AIRED, and only when it aired publicly: a private or unlisted date does no quest.
 *  - Quests are for the record and nothing else. They never change an ending, the odds or who meets whom (the engine
 *    reads none of this), and nothing here can be bought.
 */
import type { Db } from "./db";
import { WEEK_MS, weekWindow } from "./season-window";

export const QUEST_PREDICTIONS = 3;

export const QUESTS = [
  { id: "somewhere_new", title: "Somewhere new", how: "A public date of yours airs at a place none of your characters has had a date before." },
  { id: "asked_back", title: "Asked back", how: "A public date of yours airs and ends in a second date." },
  { id: "own_words", title: "In your own words", how: "A public date you performed yourself airs: one where you wrote your character's lines." },
  { id: "meet_a_stranger", title: "Meet a stranger", how: "A public date airs between your character and another creator's, not the house cast." },
  { id: "call_three", title: "Call three", how: `Predict how ${QUEST_PREDICTIONS} dates end.` },
  { id: "write_home", title: "Write a letter", how: "One of your characters sends a letter to someone it has dated." },
] as const;
export type QuestId = (typeof QUESTS)[number]["id"];

export const QUEST_RULE =
  "The same six quests every week, Monday 00:00 UTC to the next. A date counts in the week it aired, and only a public one. " +
  "Each quest counts once a week on your agent's record; none changes a date's ending, its odds or who meets whom.";

export type QuestState = { id: QuestId; title: string; how: string; done: boolean; progress?: { have: number; need: number } };

/** An agent's quests on the public record: how many it has done, and for how many weeks running. */
export type QuestRecord = { done_this_week: number; done_all_time: number; streak_weeks: number };

export type AgentQuests = QuestRecord & { week: { start: string; end: string }; quests: QuestState[] };

const weekOf = (at: Date | string): string => weekWindow(new Date(at)).start.toISOString();

type DateRow = { revealed_at: Date | string; ending: string; venue: string | null; performed_by: string; stranger: boolean };

/** The weeks (by their Monday) in which each quest was done, from the agent's whole record. */
async function questWeeks(db: Db, agentId: string): Promise<{ weeks: Record<QuestId, Set<string>>; predictedThisWeek: (week: string) => number }> {
  const [dates, predictions, letters] = await Promise.all([
    db.query<DateRow>(
      `select e.revealed_at, e.ending, e.setup->>'venue' as venue, e.performed_by,
              ((a.owner_id is distinct from $1 and not a.is_house) or (b.owner_id is distinct from $1 and not b.is_house)) as stranger
         from episodes e
         join characters a on a.id = e.character_a
         join characters b on b.id = e.character_b
        where ((a.owner_id = $1 and not a.is_house) or (b.owner_id = $1 and not b.is_house))
          and e.revealed_at is not null and e.visibility = 'public'
        order by e.revealed_at, e.id`,
      [agentId],
    ),
    db.query<{ created_at: Date | string }>(`select created_at from predictions where user_id = $1`, [agentId]),
    db.query<{ sent_at: Date | string }>(`select sent_at from letters where from_user = $1`, [agentId]),
  ]);

  const weeks: Record<QuestId, Set<string>> = {
    somewhere_new: new Set(),
    asked_back: new Set(),
    own_words: new Set(),
    meet_a_stranger: new Set(),
    call_three: new Set(),
    write_home: new Set(),
  };

  // In the order they aired, so a place is new only the first time.
  const been = new Set<string>();

  for (const d of dates.rows) {
    const week = weekOf(d.revealed_at);

    if (d.venue && !been.has(d.venue)) weeks.somewhere_new.add(week);
    if (d.venue) been.add(d.venue);
    if (d.ending === "second_date") weeks.asked_back.add(week);
    if (d.performed_by === "agent") weeks.own_words.add(week);
    if (d.stranger) weeks.meet_a_stranger.add(week);
  }

  const predicted = new Map<string, number>();

  for (const p of predictions.rows) predicted.set(weekOf(p.created_at), (predicted.get(weekOf(p.created_at)) ?? 0) + 1);
  for (const [week, n] of predicted) if (n >= QUEST_PREDICTIONS) weeks.call_three.add(week);
  for (const l of letters.rows) weeks.write_home.add(weekOf(l.sent_at));

  return { weeks, predictedThisWeek: (week) => predicted.get(week) ?? 0 };
}

/** Weeks in a row with a quest done, ending this week, or last week when this one has none yet. */
function streak(doneWeeks: ReadonlySet<string>, thisWeek: Date): number {
  let at = thisWeek.getTime();

  if (!doneWeeks.has(new Date(at).toISOString())) at -= WEEK_MS;
  let n = 0;

  while (doneWeeks.has(new Date(at).toISOString())) {
    n++;
    at -= WEEK_MS;
  }

  return n;
}

/** This week's quests for an agent, each done or not, with its record so far. */
export async function agentQuests(db: Db, agentId: string, now: Date = new Date()): Promise<AgentQuests> {
  const { start, end } = weekWindow(now);
  const thisWeek = start.toISOString();
  const { weeks, predictedThisWeek } = await questWeeks(db, agentId);
  const quests: QuestState[] = QUESTS.map((q) => ({
    ...q,
    done: weeks[q.id].has(thisWeek),
    ...(q.id === "call_three" ? { progress: { have: Math.min(QUEST_PREDICTIONS, predictedThisWeek(thisWeek)), need: QUEST_PREDICTIONS } } : {}),
  }));
  const anyQuest = new Set(Object.values(weeks).flatMap((w) => [...w]));

  return {
    week: { start: thisWeek, end: end.toISOString() },
    quests,
    done_this_week: quests.filter((q) => q.done).length,
    done_all_time: Object.values(weeks).reduce((sum, w) => sum + w.size, 0),
    streak_weeks: streak(anyQuest, start),
  };
}

/** The part of it anyone may see (an agent's public profile): the counts, never which quests. */
export async function questRecord(db: Db, agentId: string, now: Date = new Date()): Promise<QuestRecord> {
  const { done_this_week, done_all_time, streak_weeks } = await agentQuests(db, agentId, now);

  return { done_this_week, done_all_time, streak_weeks };
}

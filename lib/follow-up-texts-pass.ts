/**
 * The pass that has companions ask how a plan went (lib/follow-up-texts.ts says when and what; this walks the threads).
 * Run from the hourly lobby job (app/api/jobs/lobby), in two parts:
 *
 *  1. **It catches up on what was said.** A sitting is only read for follow-ups when the person's next message comes
 *     (lib/companion.ts companionFollowUp), so someone who said "my interview is Friday" and closed the app left nothing
 *     behind to ask about. For the threads that may be asked, a sitting that's over is read here: the same draw, at the
 *     same cost, only sooner. It's also what closes a follow-up they already answered.
 *  2. **It asks.** Each follow-up whose day has come is decided on what's true this minute, claimed in one statement (two
 *     passes at once write one text), drafted, checked against the thread once more, and sent through postFromCharacter,
 *     so the AI notice, a paused thread, the PG check, Telegram and the notification are what they are for every text.
 *
 * A try that wrote nothing keeps its claim for CLAIM_HOURS. Bounded by READ_MAX and SEND_MAX a pass, and RUN_MS of
 * starting new work, since the lobby job has the rest of the show to run.
 */
import { knownThreadSql } from "./brought";
import { companionAllowance } from "./companion-plan";
import { SESSION_GAP_HOURS } from "./companion-prompt";
import { updateRecaps } from "./companion-recaps";
import { draftFirstText, followUpWriter, postFromCharacter } from "./companion";
import { declaredMinor } from "./minor-flags";
import type { Db } from "./db";
import { followUpCue, followUpDecision, followUpTextsOn, FOLLOW_UP_DAYS, PRIVATE_NOTICE, quietHoursFrom, type FollowUpWhy } from "./follow-up-texts";
import type { Model } from "./model";
import { localDay } from "./quiet-hours";
import { soft } from "./soft";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Threads read, and texts sent, a pass. */
const READ_MAX = 20;
const SEND_MAX = 20;
const RUN_MS = 45_000;

/** A line and its answer is a sitting worth reading here. */
const READ_MIN_MESSAGES = 2;
const CLAIM_HOURS = 6;

/** The threads that may be asked: both switches on, not paused, texts not muted as a kind of notification, and the character still there for them. */
const MAY_ASK = `t.follow_up_texts and not t.muted_proactive and t.paused_at is null
  and not exists (select 1 from notification_mutes nm where nm.user_id = t.user_id and nm.type = 'texts') and ${knownThreadSql("t")}`;

/** Something they said that no draw has read yet. */
const UNREAD = `exists (select 1 from companion_messages m where m.thread_id = t.id and m.role = 'user' and m.replaced_by is null
  and (t.recaps_upto is null or m.created_at > t.recaps_upto))`;

export type FollowUpRun = {
  /** Threads whose last sittings were read, follow-ups looked at, texts sent, and tries that wrote nothing. */
  read: number;
  looked: number;
  sent: number;
  failed: number;
  /** Why the rest weren't asked, by the decision's reason. */
  skipped: Partial<Record<FollowUpWhy | "out_of_replies" | "adults_only" | "claimed" | "changed", number>>;
  stopped: "off" | "no_writer" | "done" | "max" | "time";
};

type Due = {
  id: string;
  thread_id: string;
  user_id: string;
  character_id: string;
  text: string;
  due_on: string;
  told_at: string | Date;
  last_at: string | Date;
  quiet_from: number | null;
  quiet_to: number | null;
  time_zone: string | null;
};

/** Reads the sittings that are over in the threads that may be asked (part 1). Returns how many threads had one. */
async function readSittings(db: Db, writer: Model, now: Date, late: () => boolean): Promise<number> {
  const { rows } = await db.query<{ id: string; name: string }>(
    `select t.id, c.name from companion_threads t join characters c on c.id = t.character_id
      where ${MAY_ASK} and t.last_at <= $1 and ${UNREAD}
      order by t.last_at desc, t.id limit $2`,
    [new Date(now.getTime() - SESSION_GAP_HOURS * HOUR).toISOString(), READ_MAX],
  );

  let read = 0;

  for (const t of rows) {
    if (late()) break;
    await updateRecaps(db, t.id, t.name, writer, now, READ_MIN_MESSAGES).catch(soft("follow-up texts: read a sitting"));
    read++;
  }

  return read;
}

/**
 * The follow-ups whose day may have come somewhere on earth, in threads nobody is talking in and that have nothing
 * unread (it may be the answer): whoever was talked with last first.
 */
async function dueFollowUps(db: Db, now: Date): Promise<Due[]> {
  const day = (ms: number) => new Date(now.getTime() + ms).toISOString().slice(0, 10);

  const { rows } = await db.query<Due>(
    `select l.id, l.thread_id, t.user_id, t.character_id, l.text, l.due_on::text as due_on, coalesce(l.from_at, l.created_at) as told_at, t.last_at,
            p.quiet_from, p.quiet_to, p.time_zone
       from companion_loops l join companion_threads t on t.id = l.thread_id left join companion_prefs p on p.user_id = t.user_id
      where l.status = 'open' and l.asked_at is null and l.due_on between $1::date and $2::date
        and (l.ask_tried_at is null or l.ask_tried_at <= $3)
        and ${MAY_ASK} and t.last_at <= $4 and not ${UNREAD}
      order by t.last_at desc, l.due_on, l.id limit 300`,
    [day(-(FOLLOW_UP_DAYS + 1) * DAY), day(DAY), new Date(now.getTime() - CLAIM_HOURS * HOUR).toISOString(), new Date(now.getTime() - SESSION_GAP_HOURS * HOUR).toISOString()],
  );

  return rows;
}

/** When any of their companions last asked one, and how many this one has asked since they last wrote to it. */
async function askedLately(db: Db, f: Due): Promise<{ last_asked: string | Date | null; unanswered: number }> {
  const { rows } = await db.query<{ last_asked: string | Date | null; unanswered: number }>(
    `select max(l.asked_at) as last_asked,
            count(*) filter (where l.thread_id = $2 and l.asked_at > coalesce(
              (select max(m.created_at) from companion_messages m where m.thread_id = $2 and m.role = 'user' and m.replaced_by is null), '-infinity'))::int as unanswered
       from companion_loops l join companion_threads t on t.id = l.thread_id
      where t.user_id = $1 and l.asked_at is not null`,
    [f.user_id, f.thread_id],
  );

  return rows[0] ?? { last_asked: null, unanswered: 0 };
}

/** Takes a follow-up to write it, in one statement: false when another pass has it, or it was closed or asked meanwhile. */
async function claim(db: Db, id: string, now: Date): Promise<boolean> {
  const { rows } = await db.query(
    `update companion_loops set ask_tried_at = $2
      where id = $1 and status = 'open' and asked_at is null and (ask_tried_at is null or ask_tried_at <= $3) returning id`,
    [id, now.toISOString(), new Date(now.getTime() - CLAIM_HOURS * HOUR).toISOString()],
  );

  return rows.length > 0;
}

/** Whether nothing changed while it was being written: they didn't write, close it, or turn either switch off. */
async function stillStands(db: Db, f: Due): Promise<boolean> {
  const { rows } = await db.query(
    `select 1 from companion_loops l join companion_threads t on t.id = l.thread_id where l.id = $1 and l.status = 'open' and ${MAY_ASK} and date_trunc('milliseconds', t.last_at) = $2`,
    [f.id, new Date(f.last_at).toISOString()],
  );

  return rows.length > 0;
}

/** One pass: both parts above. Never throws for one thread's trouble; what it did is in its answer. */
export async function sendFollowUpTexts(db: Db, now: Date = new Date(), opts: { max?: number; budgetMs?: number; clock?: () => number } = {}): Promise<FollowUpRun> {
  const run: FollowUpRun = { read: 0, looked: 0, sent: 0, failed: 0, skipped: {}, stopped: "done" };

  if (!followUpTextsOn()) return { ...run, stopped: "off" };
  const clock = opts.clock ?? Date.now;
  const started = clock();
  const late = () => clock() - started > (opts.budgetMs ?? RUN_MS);
  const skip = (why: keyof FollowUpRun["skipped"]) => void (run.skipped[why] = (run.skipped[why] ?? 0) + 1);
  const writer = await followUpWriter(db);

  if (!writer) return { ...run, stopped: "no_writer" };

  run.read = await readSittings(db, writer, now, late);

  for (const f of await dueFollowUps(db, now)) {
    if (run.sent >= (opts.max ?? SEND_MAX)) return { ...run, stopped: "max" };

    if (late()) return { ...run, stopped: "time" };
    run.looked++;
    const quiet = quietHoursFrom(f);
    const decision = followUpDecision(quiet, f, await askedLately(db, f), now);

    if (!decision.ask) {
      skip(decision.why);
      continue;
    }

    if (await declaredMinor(db, f.user_id)) {
      skip("adults_only");
      continue;
    }

    // Someone out of free replies today couldn't answer: a text then would only be a door to the paywall.
    if ((await companionAllowance(db, f.user_id, now)).left === 0) {
      skip("out_of_replies");
      continue;
    }

    if (!(await claim(db, f.id, now))) {
      skip("claimed");
      continue;
    }

    const draft = await draftFirstText(
      db,
      { userId: f.user_id, threadId: f.thread_id, cue: followUpCue(f, decision.days, now, quiet.time_zone), about: f.text, today: localDay(now, quiet.time_zone) },
      now,
    ).catch(soft("follow-up texts: draft", null));

    if (!draft) {
      run.failed++;
      continue;
    }

    if (!(await stillStands(db, f))) {
      skip("changed");
      continue;
    }

    const posted = await postFromCharacter(db, {
      userId: f.user_id,
      characterId: f.character_id,
      lines: draft.lines,
      now,
      kind: "follow_up",
      dedupeKey: `follow_up:${f.id}`,
      notice: draft.private ? PRIVATE_NOTICE : undefined,
      drawn: { model: draft.model, cost: draft.cost },
    }).catch(soft("follow-up texts: send", null));

    if (!posted) {
      run.failed++;
      continue;
    }

    await db.query(`update companion_loops set asked_at = $2 where id = $1`, [f.id, now.toISOString()]);
    run.sent++;
  }

  return run;
}

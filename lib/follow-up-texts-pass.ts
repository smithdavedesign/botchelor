/**
 * The pass that has companions text their people in the evening: the text somebody asked for (lib/text-me.ts), and how a
 * plan they mentioned went (lib/follow-up-texts.ts says when and what; this walks the threads). Run from the hourly lobby
 * job (app/api/jobs/lobby), in three parts:
 *
 *  1. **What was asked for goes first**, a guest's as an account's, before anything is read: it was promised. It isn't
 *     held up by something unread, by a kind of notice they turned off (it comes in the chat all the same), by texts
 *     they didn't answer or by having no replies left; only by a conversation going on. A plan of the same chat whose
 *     day has come is asked in it.
 *  2. **It catches up on what was said.** A sitting is only read for follow-ups when the person's next message comes
 *     (lib/companion.ts companionFollowUp), so someone who said "my interview is Friday" and closed the app left nothing
 *     behind to ask about. For the threads that may be asked, a sitting that's over is read here: the same draw, at the
 *     same cost, only sooner. It's also what closes a follow-up they already answered.
 *  3. **It asks.** Each follow-up whose day has come, on a day nobody was promised a text.
 *
 * Each text is decided on what's true this minute, claimed in one statement (two passes at once write one text), drafted,
 * checked against the thread once more, and sent through postFromCharacter, so the AI notice, a paused thread, the PG
 * check, Telegram and the notification are what they are for every text. A try that wrote nothing keeps its claim (PACE).
 * Bounded by READ_MAX and SEND_MAX a pass, and RUN_MS of starting new work, since the lobby job has the rest of the show to
 * run.
 */
import { knownThreadSql } from "./brought";
import { companionAllowance } from "./companion-plan";
import { SESSION_GAP_HOURS } from "./companion-prompt";
import { updateRecaps } from "./companion-recaps";
import { draftFirstText, followUpWriter, postFromCharacter } from "./companion";
import { hasAccount } from "./auth";
import { dayDiff } from "./chart";
import { declaredMinor } from "./minor-flags";
import type { Db } from "./db";
import {
  ASKED_FOR_DAYS,
  ASKED_FOR_KIND,
  ASKED_FOR_NOTICE,
  askedForCue,
  followUpCue,
  followUpDecision,
  followUpTextsOn,
  FOLLOW_UP_DAYS,
  PRIVATE_NOTICE,
  quietHoursFrom,
  type FollowUpWhy,
} from "./follow-up-texts";
import type { Model } from "./model";
import { localDay } from "./quiet-hours";
import { soft } from "./soft";
import { textIsThere } from "./way-back";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Threads read, and texts sent, a pass. */
const READ_MAX = 20;
const SEND_MAX = 20;
const RUN_MS = 45_000;

/** A line and its answer is a sitting worth reading here. */
const READ_MIN_MESSAGES = 2;

/** How long nobody has spoken before each kind of text, and how long a try that wrote nothing keeps it: an evening has only a few passes. */
const PACE = {
  asked_for: { silent: HOUR / 2, claim: (HOUR * 5) / 6 },
  follow_up: { silent: SESSION_GAP_HOURS * HOUR, claim: 6 * HOUR },
} as const;

/** The threads that may be texted: both switches on, not paused, and the character still there for them. */
const MAY_TEXT = `t.follow_up_texts and not t.muted_proactive and t.paused_at is null and ${knownThreadSql("t")}`;

/** Of those, the ones that may be asked how a plan went: texts not muted as a kind of notification. */
const MAY_ASK = `${MAY_TEXT} and not exists (select 1 from notification_mutes nm where nm.user_id = t.user_id and nm.type = 'texts')`;

/** Something they said that no draw has read yet. */
const UNREAD = `exists (select 1 from companion_messages m where m.thread_id = t.id and m.role = 'user' and m.replaced_by is null
  and (t.recaps_upto is null or m.created_at > t.recaps_upto))`;

export type FollowUpRun = {
  /** Threads whose last sittings were read, follow-ups looked at, texts sent, and tries that wrote nothing. */
  read: number;
  looked: number;
  sent: number;
  failed: number;
  /** Of the texts sent, the ones that were asked for. */
  asked_for: number;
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
  asked_for: boolean;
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

const pace = (askedFor: boolean) => PACE[askedFor ? "asked_for" : "follow_up"];
const ago = (now: Date, ms: number): string => new Date(now.getTime() - ms).toISOString();

/**
 * The texts whose day may have come somewhere on earth, in threads nobody is talking in: the ones asked for, the longest
 * promised first, or the follow-ups, which wait until nothing is unread (it may be the answer), whoever was talked with last first.
 */
async function dueTexts(db: Db, now: Date, askedFor: boolean): Promise<Due[]> {
  const { silent, claim: held } = pace(askedFor);

  const { rows } = await db.query<Due>(
    `select l.id, l.thread_id, t.user_id, t.character_id, l.text, l.due_on::text as due_on, l.asked_for, coalesce(l.from_at, l.created_at) as told_at, t.last_at,
            p.quiet_from, p.quiet_to, p.time_zone
       from companion_loops l join companion_threads t on t.id = l.thread_id left join companion_prefs p on p.user_id = t.user_id
      where l.asked_for = $5 and l.status = 'open' and l.asked_at is null and l.due_on between $1::date and $2::date
        and (l.ask_tried_at is null or l.ask_tried_at <= $3)
        and t.last_at <= $4 and ${askedFor ? MAY_TEXT : `${MAY_ASK} and not ${UNREAD}`}
      order by ${askedFor ? "l.due_on, " : ""}t.last_at desc, l.due_on, l.id limit 300`,
    [ago(now, (FOLLOW_UP_DAYS + 1) * DAY).slice(0, 10), ago(now, -DAY).slice(0, 10), ago(now, held), ago(now, silent), askedFor],
  );

  return rows;
}

/**
 * When any of their companions last texted them so, how many times this one has asked since they last wrote to it (what
 * they asked for isn't counted), and whether one of them owes them a text `today`, their day.
 */
async function askedLately(db: Db, f: Due, today: string): Promise<{ last_asked: string | Date | null; unanswered: number; promised: boolean }> {
  const { rows } = await db.query<{ last_asked: string | Date | null; unanswered: number; promised: boolean }>(
    `select max(l.asked_at) as last_asked,
            count(*) filter (where l.thread_id = $2 and not l.asked_for and l.asked_at > coalesce(
              (select max(m.created_at) from companion_messages m where m.thread_id = $2 and m.role = 'user' and m.replaced_by is null), '-infinity'))::int as unanswered,
            coalesce(bool_or(l.asked_for and l.status = 'open' and l.asked_at is null and l.due_on between $3::date - ${ASKED_FOR_DAYS} and $3::date and ${MAY_TEXT}), false) as promised
       from companion_loops l join companion_threads t on t.id = l.thread_id
      where t.user_id = $1 and (l.asked_at is not null or l.asked_for)`,
    [f.user_id, f.thread_id, today],
  );

  return rows[0] ?? { last_asked: null, unanswered: 0, promised: false };
}

/** A plan of the same chat whose day has come by `today`: asked in the text they asked for, not in another the day after. */
async function planDue(db: Db, threadId: string, today: string): Promise<{ id: string; text: string; days: number } | null> {
  const { rows } = await db.query<{ id: string; text: string; due_on: string }>(
    `select id, text, due_on::text as due_on from companion_loops
      where thread_id = $1 and status = 'open' and asked_at is null and not asked_for and due_on between $2::date - ${FOLLOW_UP_DAYS} and $2::date
      order by due_on desc, created_at desc limit 1`,
    [threadId, today],
  );

  return rows[0] ? { id: rows[0].id, text: rows[0].text, days: dayDiff(rows[0].due_on, today) } : null;
}

/** Takes a text to write it, in one statement: false when another pass has it, or it was closed or sent meanwhile. */
async function claim(db: Db, f: Due, now: Date): Promise<boolean> {
  const { rows } = await db.query(
    `update companion_loops set ask_tried_at = $2
      where id = $1 and status = 'open' and asked_at is null and (ask_tried_at is null or ask_tried_at <= $3) returning id`,
    [f.id, now.toISOString(), ago(now, pace(f.asked_for).claim)],
  );

  return rows.length > 0;
}

/** Whether nothing changed while it was being written: they didn't write, close it, or turn either switch off. */
async function stillStands(db: Db, f: Due): Promise<boolean> {
  const { rows } = await db.query(
    `select 1 from companion_loops l join companion_threads t on t.id = l.thread_id
      where l.id = $1 and l.status = 'open' and ${f.asked_for ? MAY_TEXT : MAY_ASK} and date_trunc('milliseconds', t.last_at) = $2`,
    [f.id, new Date(f.last_at).toISOString()],
  );

  return rows.length > 0;
}

type Outcome = "sent" | "failed" | keyof FollowUpRun["skipped"];

/** One text, if it's due this minute: what became of it. */
async function textOne(db: Db, f: Due, now: Date): Promise<Outcome> {
  const quiet = quietHoursFrom(f);
  const today = localDay(now, quiet.time_zone);
  const decision = followUpDecision(quiet, f, await askedLately(db, f, today), now);

  if (!decision.ask) return decision.why;

  if (await declaredMinor(db, f.user_id)) return "adults_only";

  // Someone out of replies couldn't answer a plan's follow-up: a text then would only be a door to the paywall, and a
  // guest's replies never come back. A text they asked for comes all the same: it was promised (the page said "{name}
  // will text you tomorrow evening"), it costs them no reply, and what stands under it says how to answer: the address
  // a guest hasn't given yet, the email whose link they haven't opened, or tomorrow's replies.
  if (!f.asked_for && (await companionAllowance(db, f.user_id, now, process.env, { guest: !(await hasAccount(db, f.user_id)) })).left === 0) return "out_of_replies";

  if (!(await claim(db, f, now))) return "claimed";
  const plan = f.asked_for ? await planDue(db, f.thread_id, today) : null;
  const cue = f.asked_for ? askedForCue(now, quiet.time_zone, localDay(new Date(f.last_at), quiet.time_zone), plan) : followUpCue(f, decision.days, now, quiet.time_zone);

  const draft = await draftFirstText(db, { userId: f.user_id, threadId: f.thread_id, cue, about: f.asked_for ? plan?.text : f.text, today }, now).catch(soft("follow-up texts: draft", null));

  if (!draft) return "failed";

  if (!(await stillStands(db, f))) return "changed";
  const kind = f.asked_for ? ASKED_FOR_KIND : "follow_up";

  const posted = await postFromCharacter(db, {
    userId: f.user_id,
    characterId: f.character_id,
    lines: draft.lines,
    now,
    kind,
    dedupeKey: `${kind}:${f.id}`,
    notice: draft.private ? (f.asked_for ? ASKED_FOR_NOTICE : PRIVATE_NOTICE) : undefined,
    drawn: { model: draft.model, cost: draft.cost },
  }).catch(soft("follow-up texts: send", null));

  if (!posted) return "failed";

  // A plan stays open until they've said how it went; what they asked for is done.
  await db.query(
    `update companion_loops set asked_at = $2, status = case when asked_for then 'done' else status end, closed_at = case when asked_for then $2 else closed_at end where id = any($1::text[])`,
    [plan ? [f.id, plan.id] : [f.id], now.toISOString()],
  );

  // A guest who gave an address and never pressed its link hears there that the text has come, once (lib/way-back.ts).
  if (f.asked_for) await textIsThere(db, { userId: f.user_id, threadId: f.thread_id }, process.env, now).catch(soft("follow-up texts: the note to an address", false));

  return "sent";
}

/** One pass: the parts above. Never throws for one thread's trouble; what it did is in its answer. */
export async function sendFollowUpTexts(db: Db, now: Date = new Date(), opts: { max?: number; budgetMs?: number; clock?: () => number } = {}): Promise<FollowUpRun> {
  const run: FollowUpRun = { read: 0, looked: 0, sent: 0, failed: 0, asked_for: 0, skipped: {}, stopped: "done" };

  if (!followUpTextsOn()) return { ...run, stopped: "off" };
  const clock = opts.clock ?? Date.now;
  const started = clock();
  const late = () => clock() - started > (opts.budgetMs ?? RUN_MS);
  const writer = await followUpWriter(db);

  if (!writer) return { ...run, stopped: "no_writer" };

  const textAll = async (askedFor: boolean): Promise<FollowUpRun["stopped"]> => {
    for (const f of await dueTexts(db, now, askedFor)) {
      if (run.sent >= (opts.max ?? SEND_MAX)) return "max";

      if (late()) return "time";
      run.looked++;
      const came = await textOne(db, f, now);

      if (came === "failed") run.failed++;
      else if (came === "sent") {
        run.sent++;
        run.asked_for += askedFor ? 1 : 0;
      } else run.skipped[came] = (run.skipped[came] ?? 0) + 1;
    }

    return "done";
  };

  run.stopped = await textAll(true);

  if (run.stopped !== "done") return run;
  run.read = await readSittings(db, writer, now, late);
  run.stopped = await textAll(false);

  return run;
}

/**
 * A character its person brought here to text with texts first (lib/brought.ts). Its chat page asks once, when it
 * opens on a thread nobody has spoken in, and gets the text back. Free: it counts against nobody's replies.
 *
 * - **One page draws it.** The claim is one statement (companion_threads.hello_at), so a second tab, or a reload while
 *   the first still waits, is told "drawing" and asks again. A claim nobody finished opens again after HELLO_CLAIM_MS.
 * - **Never late for long.** One draw of DRAW_MS; a second only when the first came back unusable inside
 *   AGAIN_WITHIN_MS; then a written line: their own words handed back (writtenHello), or a plain hi between strangers.
 * - **What they say first wins.** It's kept by one statement that also looks whether anybody has spoken, so somebody who
 *   wrote before it came gets an answer to that, and this one is dropped.
 */
import { randomUUID } from "node:crypto";
import { track } from "./analytics";
import { broughtCue, HELLO_CLAIM_MS, strangersIn, writtenHello, writtenMeeting, type ThreadBrought } from "./brought";
import { draftFirstText, getThread, loaded, putNotice, writtenLines, type CompanionSend } from "./companion";
import { leftOff } from "./companion-memory";
import type { Db } from "./db";
import type { T } from "./i18n/translate";
import { shortName } from "./names";
import { soft } from "./soft";

const DRAW_MS = 12_000;
const AGAIN_WITHIN_MS = 8_000;

const NOBODY_SPOKE = `not exists (select 1 from companion_messages m where m.thread_id = t.id and m.role <> 'system')`;
/** A first text is still owed: brought here, none kept yet, not paused, nobody has spoken. */
const OWED = `t.brought is not null and t.brought->'said' is null and t.paused_at is null and ${NOBODY_SPOKE}`;

/** Takes the thread's first text for this page to draw. False when none is owed, or another page has it. */
async function claim(db: Db, threadId: string, now: Date): Promise<boolean> {
  const { rows } = await db.query(
    `update companion_threads t set hello_at = $2
      where t.id = $1 and ${OWED} and (t.hello_at is null or t.hello_at <= $3)
      returning t.id`,
    [threadId, now.toISOString(), new Date(now.getTime() - HELLO_CLAIM_MS).toISOString()],
  );

  return rows.length > 0;
}

type Kept = { lines: readonly string[]; said: NonNullable<ThreadBrought["said"]>; model: string | null; cost: number | null };

/**
 * Puts the text in the thread as one reply (so "Again" draws another), unless they spoke while it was being drawn. It
 * goes where it was `asked` for: a line of theirs that's still being read, sent since, comes after it.
 */
async function keep(db: Db, threadId: string, o: Kept, asked: Date): Promise<boolean> {
  const draw = randomUUID();
  // After the notice, and a millisecond apart, so they always sort in the order said.
  const at = (i: number) => new Date(asked.getTime() + 1 + i).toISOString();
  const texts = o.lines.map((text, i) => ({ id: i ? randomUUID() : draw, text, at: at(i), model: i ? null : o.model, cost: i ? null : o.cost }));
  const { rows } = await db.query(
    `with still as (
       update companion_threads t set brought = t.brought || jsonb_build_object('said', $2::jsonb), last_at = $3
        where t.id = $1 and ${OWED} returning t.id
     )
     insert into companion_messages (id, thread_id, role, text, model, cost, created_at, draw)
     select x.id, still.id, 'character', x.text, x.model, x.cost, x.at, $4
       from still, jsonb_to_recordset($5::jsonb) as x (id text, text text, at timestamptz, model text, cost numeric)
     returning id`,
    [threadId, JSON.stringify(o.said), at(texts.length), draw, JSON.stringify(texts)],
  );

  return rows.length > 0;
}

/** The day where they are, for the prompt's "Today is": the one their browser says, when it can be right. */
function dayThere(said: string | undefined, now: Date): string {
  const day = said && /^\d{4}-\d{2}-\d{2}$/.test(said) ? Date.parse(`${said}T12:00:00Z`) : NaN;

  return Math.abs(day - now.getTime()) < 48 * 3_600_000 ? said! : now.toISOString().slice(0, 10);
}

/** The thread with its first text in it. With `hello: "drawing"` still on it, another page is drawing: ask again shortly. */
export async function sayHello(db: Db, userId: string, threadId: string, o: { t: T; today?: string; clock?: () => Date }): Promise<CompanionSend> {
  const clock = o.clock ?? (() => new Date());
  const asked = clock();
  const l = await loaded(db, userId, threadId);

  if ("status" in l) return l;

  if (await claim(db, threadId, asked)) {
    // The save put the notice in, and nothing has been said since: it's still what they see first, however long ago that was.
    if (!l.t.notice_at) await putNotice(db, l.t, l.character.name, asked);
    const left = await leftOff(db, threadId);
    const strangers = l.t.brought ? strangersIn(l.t.brought) : false;
    const drawn = await draftFirstText(
      db,
      { userId, threadId, cue: broughtCue({ left, strangers }), about: "", today: dayThere(o.today, asked), leash: { drawMs: DRAW_MS, againWithinMs: AGAIN_WITHIN_MS } },
      asked,
    ).catch(soft("companion: a brought character's first text", null));
    const now = clock();
    const said = { at: now.toISOString(), how: drawn ? ("model" as const) : ("written" as const), ms: now.getTime() - asked.getTime() };
    // Their words were checked at the door; handed back, they're checked as what the character says.
    const written = () => (strangers ? writtenMeeting(shortName(l.character.name), o.t) : (writtenLines(writtenHello(left, o.t)) ?? writtenHello([], o.t)));
    const lines = drawn?.lines ?? written();

    if (await keep(db, threadId, { lines, said, model: drawn?.model ?? null, cost: drawn?.cost ?? null }, asked)) track("bring_first_text", { from: l.t.brought?.from, how: said.how, ms: said.ms, cost: drawn?.cost ?? undefined });
  }

  return getThread(db, userId, threadId);
}

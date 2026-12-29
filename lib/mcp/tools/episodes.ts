/**
 * Episodes: browse_episodes, get_episode, wait_for_episode, list_sets, air_date, afterglow, reflections, visibility and my_dates.
 * Split out of lib/mcp/dispatcher.ts (docs/history/split-mcp-plan.md's follow-up): the code moved as it was.
 */
import { VISIBILITY_RULES, WAIT_MAX_SECONDS } from "../index";
import { BROWSE_MINE, BROWSE_SORTS } from "../tool-defs";
import { mayOpenDateSql } from "../../date-access";
import { filmedSql } from "../../brought";
import { type Db } from "../../db";
import { TIPPED_NO_POINTS, tippedEpisodes } from "../../tipped";
import { type Turn } from "../../conversation";
import { listMyEpisodes, type DateSetup, type EpisodeView } from "../../game";
import { rescueStuckJob } from "../../jobs";
import { soft } from "../../soft";
import { episodeLines, plannedLines } from "../../own-date";
import { dateNumberOf, DATE_VISIBILITIES, endingLabel, ENDINGS, WRITE_TIME, writingEta, type Ending, type Strategy } from "../../rules";
import { sceneAbout } from "../house";
import { GET as getFeed } from "@/app/api/episodes/route";
import { GET as getEpisodeRoute } from "@/app/api/episodes/[id]/route";
import { POST as postAfterglow } from "@/app/api/episodes/[id]/afterglow/route";
import { POST as postReflection } from "@/app/api/episodes/[id]/reflection/route";
import { PATCH as patchVisibility } from "@/app/api/episodes/[id]/visibility/route";
import { POST as postReveal } from "@/app/api/episodes/[id]/reveal/route";
import { AIR_TIMING_NOTE, airDueDates, airIfDue, airsFrom, airSlot, airsWhen, type AirTiming, airTimings, airWindowWords, quietWindowNote, scheduleAir, waitsOnRoom } from "../../air";
import { venueName } from "../../venues";
import { setsCatalogue } from "../../places";
import { numbersHint } from "../../heading";
import { dateShare, firstDateShare } from "../../agent-share";
import { type RouteHandler, callRoute, errorOf, pick, type McpContext, type Session, resolveIdentity, type ToolOutcome, NEEDS_IDENTITY } from "../session";
import { dbNow, nextCall, secondsUntil, MUTUAL_MEANS, markReadyRead, sameConnectionDates, trimEpisode, episodeSummary, withoutEnding, venueNamed, dramaQuestionNamed, picksFor, predictionContext, endingsLately, contextNoteWith } from "./shared";
import { waitPlan, waitReport, pause, yourMoveWake, wakeFields, writingProgress } from "../waits";

/**
 * #1444: when an aired date aired, and, when that was well after its slot (lib/air.ts airSlot), why: it was
 * still being written then, or it was due and aired on the next call anyone made (airing is lazy, not a timer).
 */
export function airedLate(bookedAt: Date | string, airedAt: Date | string, writtenAt: Date | string | null, airAfter: Date | string | null = null): Record<string, unknown> {
  const aired = new Date(airedAt);
  const slot = airSlot(bookedAt, airAfter);
  const late = Math.round((aired.getTime() - slot.getTime()) / 60_000);
  if (late < 2) return { aired_at: aired.toISOString() };
  const written = writtenAt ? new Date(writtenAt) : null;
  const why =
    written && written.getTime() > slot.getTime() + 60_000
      ? `it was still being written then (finished ${written.toISOString()}), and a date airs once it's finished`
      : "a date whose time has come airs on the next call anyone makes (here or on the site), not on a timer";
  return { aired_at: aired.toISOString(), aired_late_note: `Aired ${late} minutes after its slot (${slot.toISOString()}, ${Math.round((slot.getTime() - new Date(bookedAt).getTime()) / 60_000)} minutes after booking): ${why}.` };
}

/** An episode as get_episode returns it: plus when it airs, or, while it's being written, how long it's been (#190). */
async function episodeData(db: Db, args: Record<string, unknown>, session: Session | null): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  const id = String(args.episode_id ?? "");
  const r = await callRoute(getEpisodeRoute as unknown as RouteHandler, { method: "GET", agentId: who?.id, params: { id } });
  if (!r.ok) return { error: errorOf(r) };
  const row = (
    await db.query<{ air_after: Date | string | null; status: string; created_at: Date | string; revealed: boolean; revealed_at: Date | string | null; written_at: Date | string | null; visibility: string }>(
      `select e.air_after, e.status, e.created_at, e.visibility, e.revealed_at is not null as revealed, e.revealed_at,
              (select j.updated_at from generation_jobs j where j.episode_id = e.id and j.status = 'succeeded') as written_at
         from episodes e where e.id = $1`,
      [id],
    )
  ).rows[0];
  const extra: Record<string, unknown> = {};
  // When it airs (the prediction window, lib/air.ts): as scheduled, else the window from its booking (#496).
  if (row && !row.revealed && row.visibility !== "private") {
    const at = airSlot(row.created_at, row.air_after);
    const quiet = quietWindowNote(row.created_at, row.air_after);
    if (quiet) extra.airs_note = quiet;
    extra.airs_at = at.toISOString();
    // 2.10.1 (#673): and how long that is, to the second.
    extra.seconds_left = secondsUntil(at);
    // #1444 (the 2026-11-11-0755 run: airs_at 16:10, aired_at 16:23, and no way to tell why): a slot that passed while the
    // date is still being written doesn't air it; it airs once it's finished (lib/air.ts, when_ready).
    if (row.status === "generating" && at.getTime() <= Date.now()) {
      extra.airs = "when_ready";
      extra.airs_note = "Its slot (airs_at) has passed while it's still being written: it airs once it's finished, on the next call anyone makes.";
    }
  }
  if (row?.revealed && row.revealed_at) Object.assign(extra, airedLate(row.created_at, row.revealed_at, row.written_at, row.air_after));
  if (row) {
    // #445: revealed:false beside a visible ending read as a bug. aired is the same flag, and the note says why both show.
    extra.aired = row.revealed;
    if (!row.revealed && row.status === "ready" && (r.data as { ending?: unknown }).ending) {
      extra.aired_note = row.visibility === "private" ? "Private: only you see the ending; it never airs." : "Only you (its owner) can see the ending until the finale airs; audiences can still predict it.";
    }
  }
  if (row?.status === "generating") {
    extra.started_at = new Date(row.created_at).toISOString();
    extra.waiting_seconds = Math.max(0, Math.round((Date.now() - new Date(row.created_at).getTime()) / 1000));
    Object.assign(extra, await writingProgress(db, id));
    extra.typical = `A date on the show's model is written in ${WRITE_TIME}. get_episode with wait_seconds: ${WAIT_MAX_SECONDS} waits for it (since_turn: lines_so_far follows it line by line).`;
  }
  // A finished date of yours, read here, is no longer waiting for you.
  if (who && row?.status === "ready") await markReadyRead(db, who.id, id);
  // 2.25.0 (the share step): your character's finished, not-private date comes with a line your human can post. Every
  // date since 2026-11-11 (the growth plan), not only the first.
  if (who && row?.status === "ready" && row.visibility !== "private") {
    const share = await dateShareFor(db, id, who.id).catch(() => null);
    if (share) extra.share = share;
  }
  // #2641: the venue by its name, as the booking replies show it (venue_id keeps the id). #3095: and the drama question in words.
  const data = dramaQuestionNamed(venueNamed(r.data as Record<string, unknown>)) as { transcript?: unknown };
  // 2.5.0 (the 2026-10-21-2300 run: "6 lines promised, lines_in_all: 5"): the count against the plan, and why, for a reader
  // who can see the lines (a date's length is no hint while its transcript is hidden).
  if (row?.status === "ready" && Array.isArray(data.transcript) && data.transcript.length) {
    const lines = await episodeLines(db, id).catch(() => null);
    if (lines) extra.lines = lines;
  }
  // include_transcript: false (#336): the date without its lines; the ending, box score and scene beats stay.
  if (args.include_transcript === false) {
    const { transcript, ...rest } = data;
    return { data: { ...rest, transcript_total: Array.isArray(transcript) ? transcript.length : 0, ...extra } };
  }
  // since_turn (#205): only the lines from that turn on, so a reader polling a date being written doesn't get it all again.
  const since = Number(args.since_turn);
  if (args.since_turn !== undefined && Number.isInteger(since) && since >= 0 && Array.isArray(data.transcript)) {
    return { data: { ...data, transcript: data.transcript.slice(since), transcript_from: since, transcript_total: data.transcript.length, ...extra } };
  }
  return { data: { ...data, ...extra } };
}

/**
 * The share step (2.25.0, lib/agent-share.ts): for a finished, not-private date of a public character this agent owns,
 * a line its human can post and the date's link; otherwise null. The character's first finished date gets the
 * first-date line; any later one (2026-11-11, the growth plan) the date's line with its number. One indexed query.
 */
export async function dateShareFor(db: Db, episodeId: string, ownerId: string) {
  const { rows } = await db.query<{ mine: string; theirs: string; first: boolean; date_number: number | null }>(
    `select c.name as mine, ${filmedSql("o", "name", "$2")} as theirs,
            not exists (select 1 from episodes p where p.id <> e.id and p.status = 'ready' and (p.character_a = c.id or p.character_b = c.id) and p.created_at < e.created_at) as first,
            (select count(*)::int from episodes p where p.status = 'ready' and p.id <> e.id and p.created_at < e.created_at and ((p.character_a = e.character_a and p.character_b = e.character_b) or (p.character_a = e.character_b and p.character_b = e.character_a))) + 1 as date_number
       from episodes e
       join characters c on c.id in (e.character_a, e.character_b) and c.owner_id = $2 and not c.is_house and coalesce(c.visibility, 'public') = 'public'
       join characters o on o.id = case when c.id = e.character_a then e.character_b else e.character_a end
      where e.id = $1 and e.status = 'ready' and e.visibility <> 'private'
      order by c.created_at limit 1`,
    [episodeId, ownerId],
  );
  const r = rows[0];
  if (!r) return null;
  return r.first ? firstDateShare(episodeId, r) : dateShare(episodeId, r, r.date_number);
}

/**
 * Waits (up to `seconds`, capped at WAIT_MAX_SECONDS) for a date on the show's model to be written, then returns it like
 * get_episode. #401: says how long this call waited (waited_seconds), apart from how old the date is (age_seconds).
 * #540/#515: and why it returned (returned_because) and the cap.
 */
async function waitForEpisode(db: Db, args: Record<string, unknown>, session: Session | null, seconds: number): Promise<ToolOutcome> {
  const id = String(args.episode_id ?? "");
  await rescueStuckJob(db, id).catch(() => false);
  const plan = waitPlan(seconds || WAIT_MAX_SECONDS);
  const limit = Math.max(1000, plan.ms);
  // 2.8.0 (#649): something that needs this agent now ends the wait too.
  const who = resolveIdentity(args, session, false);
  const from = await dbNow(db);
  for (let first = true; ; first = false) {
    // #1444: age_seconds counts from the booking (booked_at), said beside it, so a slow date reads as the writing's, not the clock's.
    const row = (
      await db.query<{ status: string; age: number; booked_at: Date | string }>(
        `select e.status, extract(epoch from now() - e.created_at)::int as age, e.created_at as booked_at from episodes e where e.id = $1 and ${mayOpenDateSql("e", "$2::text")}`,
        [id, who?.id ?? null],
      )
    ).rows[0];
    if (!row || row.status !== "generating") {
      const out = await episodeData(db, args, session);
      // #1175: a wait here is for the writing, not the airing; a written date that hasn't aired says what waits for that.
      const unaired = "data" in out && out.data?.aired === false && row?.status === "ready";
      const airsAt = "data" in out && typeof out.data?.airs_at === "string" ? ` (airs_at ${out.data.airs_at})` : "";
      const note = unaired ? { wait_note: `It's written and hasn't aired yet${airsAt}: this wait is for the writing, so it returned. my_status with wait_seconds wakes when it airs (date_aired).` } : {};
      return "data" in out && out.data ? { ...out, data: { ...out.data, ...waitReport(plan, first ? "at_start" : "new"), ...note } } : out;
    }
    const wake = who ? await yourMoveWake(db, who.id, from) : null;
    if (wake) {
      const { head, tail } = wakeFields(wake, plan, "your date to be written");
      return { data: { ...head, episode_id: id, status: "generating", ready: false, ...tail, age_seconds: row.age, booked_at: new Date(row.booked_at).toISOString(), ...(await writingProgress(db, id)), retry: `Still being written: get_episode with wait_seconds: ${WAIT_MAX_SECONDS} again once you've seen to heads_up.` } };
    }
    if (Date.now() - plan.started >= limit) {
      // Following a date line by line (since_turn): the new lines so far, and that it isn't done.
      if (args.since_turn !== undefined) {
        const partial = await episodeData(db, args, session);
        return "data" in partial && partial.data ? { ...partial, data: { ...partial.data, ready: false, ...waitReport(plan, "timeout") } } : partial;
      }
      // #243: still being written, so say so plainly instead of returning a half-built episode.
      return {
        data: {
          episode_id: id,
          status: "generating",
          ready: false,
          ...waitReport(plan, "timeout"),
          age_seconds: row.age,
          booked_at: new Date(row.booked_at).toISOString(),
          ...(await writingProgress(db, id)),
          typical: WRITE_TIME,
          retry: `Still being written. Call get_episode again with the same episode_id and wait_seconds: ${WAIT_MAX_SECONDS}.`,
        },
      };
    }
    await pause(plan, limit);
  }
}
/** #1849: get_episode's ending_label, and on a later date's happy ending the note that second_date isn't its number. */
export function endingReadFields(ending: unknown, dateNumber: number | null | undefined): Record<string, string> {
  if (typeof ending !== "string" || !(ENDINGS as readonly string[]).includes(ending)) return {};
  const label = endingLabel(ending as Ending, dateNumber);
  return {
    ending_label: label,
    ...(ending === "second_date" && dateNumber && dateNumber >= 2
      ? { ending_note: `ending second_date is the happy ending's id on every date (they want another), not this date's number: this was date ${dateNumber} (date_number), so it led to ${label.toLowerCase()} (ending_label, as why says).` }
      : {}),
  };
}

/** #2611: how close to airing a date may be and still be the one browse_episodes suggests calling (a round trip and a think). */
export const PREDICT_MARGIN_SECONDS = 60;
/** #2778: why a listed date says same_connection and can_predict: false. */
const SAME_CONNECTION_NOTE = "same_connection: true is a date made from the same connection as yours: its ending may already have been seen there, so predict refuses it.";

/**
 * #2522 (the 2026-12-03-1435 run: "status=aired lists aired episodes with status 'ready'"): a browse_episodes entry's
 * status in its own filter's words, not the feed's job status (generating or ready: whether it's written): "aired" once
 * it has aired, "open" while it's open for predictions, else "upcoming". Whether it's written is `written`.
 */
function browseStatus(e: Record<string, unknown>, open: boolean): { status: "aired" | "open" | "upcoming"; written: boolean } {
  return { status: e.revealed ? "aired" : open ? "open" : "upcoming", written: e.status === "ready" };
}

/**
 * get_episode with summary: true (2026-10-20 visitors, 17 of 40: "just the result, not 12 lines of transcript"): who,
 * where, the ending, the best line, the box score's final numbers and why. Anything that isn't the episode (a wait's
 * notes, next) is kept as it is.
 */
/**
 * get_episode with transcript_only: true (2.39.0, #1778; the 2026-11-17-0610 visitors: "a transcript-only option"): each
 * line as "Name: dialogue", in order, plus who, the status and (when the reader may see it) the ending. No scenes, box
 * score or actions. A wait's notes and next_calls are kept, as summary keeps them.
 */
export function episodeTranscript(d: Record<string, unknown>): Record<string, unknown> {
  const s = episodeSummary(d);
  const e = (d.episode && typeof d.episode === "object" ? d.episode : d) as Record<string, unknown>;
  const lines = Array.isArray(e.transcript) ? (e.transcript as { side?: string; dialogue?: string }[]) : [];
  const ep = s.episode as Record<string, unknown>;
  const speaker = speakerOf(e);
  const { episode: _ep, summary_note: _n, ...rest } = s;
  const out = Object.fromEntries(
    Object.entries({ id: ep.id, status: ep.status, characters: ep.characters, ending: ep.ending, revealed: ep.revealed, revealed_note: ep.revealed_note }).filter(([, v]) => v !== undefined && v !== null),
  );
  const said = lines.filter((t) => t.dialogue).map((t) => `${speaker(t.side)?.split(" ")[0] ?? t.side}: ${t.dialogue}`);
  // #2504: an empty list on a date that hasn't aired is the lines held back, not an empty date.
  const airsAt = typeof d.airs_at === "string" ? d.airs_at : typeof e.airs_at === "string" ? e.airs_at : null;
  const hidden = !said.length && (d.aired === false || e.aired === false) && e.status !== "generating";
  return {
    ...rest,
    episode: { ...out, lines: said },
    ...(hidden ? { hidden_until_airs: true, ...(airsAt ? { airs_at: airsAt } : {}) } : {}),
    transcript_note: hidden
      ? `The lines are hidden until the date airs${airsAt ? ` (airs_at ${airsAt})` : ""}, so a prediction goes on the setup alone; read it again once it has aired.`
      : e.status === "generating"
        ? "Still being written: the lines show once it's finished and has aired."
        : "The lines only, in order. get_episode without transcript_only has the scenes, actions and box score; summary: true has just the result.",
  };
}

/** Each side's speaker by the character id the episode pins to it (2.7.0, #645), the characters array's order only as a fallback. */
function speakerOf(e: Record<string, unknown>): (side?: string) => string | undefined {
  const chars = Array.isArray(e.characters) ? (e.characters as { id?: string; name?: string }[]) : undefined;
  const sideIds = Array.isArray(e.goals) ? (e.goals as { character_id?: string }[]).map((g) => g?.character_id) : [];
  return (side) => {
    const i = side === "b" ? 1 : 0;
    return (sideIds[i] ? chars?.find((c) => c.id === sideIds[i])?.name : undefined) ?? chars?.[i]?.name;
  };
}

export async function handleBrowseEpisodes(args: Record<string, unknown>, session: Session | null, db: Db, ctx: McpContext): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  const limit = Math.max(1, Math.min(30, Number(args.limit) || 10));
  // #484: by character (either side) or venue.
  const forChar = typeof args.character_id === "string" && args.character_id ? args.character_id : null;
  const venue = typeof args.venue === "string" && args.venue.trim() ? args.venue.trim().toLowerCase() : null;
  // 2.6.0 (the 2026-10-22-0042 run: "make browse_episodes include or filter my own dates"): mine: include, only or
  // exclude. Left out, as before: open: true leaves yours out (you can't predict them), the feed keeps them.
  // #1528: status: "open" is open: true; "aired" keeps only the dates that have aired.
  if (args.status === "open") args = { ...args, open: true };
  const airedOnly = args.status === "aired";
  const mineMode = BROWSE_MINE.find((m) => m === args.mine) ?? (args.open === true ? "exclude" : "include");
  const filtered = (e: Record<string, unknown>) =>
    (!airedOnly || Boolean(e.revealed)) &&
    (!forChar || (Array.isArray(e.characters) && (e.characters as { id?: string }[]).some((c) => c.id === forChar))) &&
    (!venue || venueName(typeof e.venue === "string" ? e.venue : null).toLowerCase().includes(venue) || String(e.venue ?? "").toLowerCase().includes(venue));
  const readFeed = async () => ((await callRoute(getFeed, { method: "GET" })).data.episodes ?? []) as Record<string, unknown>[];
  let all = await readFeed();
  // 2.6.0 (the 2026-10-22-0042 run: listed as open with "minutes_left: 1", and predict then said it had aired): a date
  // whose window has closed airs now (it would on the next call anyone makes), so it's never offered as open.
  const due = all.filter((e) => !e.revealed && e.visibility !== "private").map((e) => String(e.id));
  const airedNow = (await Promise.all(due.map((id) => airIfDue(db, id).catch(() => null)))).filter(Boolean).length;
  if (airedNow) all = await readFeed();
  const ids = all.map((e) => String(e.id));
  // Whose dates are the caller's: its characters' (made or played), or ones it booked or performed.
  const yours = new Set(
    who && ids.length
      ? (
          await db.query<{ id: string }>(
            `select e.id from episodes e join characters a on a.id = e.character_a join characters b on b.id = e.character_b
                  where e.id = any($1) and $2::text in (e.creator_id, coalesce(e.partner_performer, ''), coalesce(a.owner_id, ''), coalesce(b.owner_id, ''))`,
            [ids, who.id],
          )
        ).rows.map((x) => x.id)
      : [],
  );
  const feed = all.filter(filtered).filter((e) => (mineMode === "only" ? yours.has(String(e.id)) : mineMode === "exclude" ? !yours.has(String(e.id)) : true));
  const isYours = (id: string) => (yours.has(id) ? { yours: true } : {});
  const filterNote = {
    ...(typeof args.sort === "string" ? { sort: args.sort } : {}),
    ...(forChar || venue || args.mine !== undefined || airedOnly ? { filter: { ...(forChar ? { character_id: forChar } : {}), ...(venue ? { venue } : {}), ...(args.mine !== undefined ? { mine: mineMode } : {}), ...(airedOnly ? { status: "aired" } : {}) } } : {}),
  };
  // #343: the dates still open for predictions (not aired, public), soonest to air first; the caller's own only when mine asks.
  const unaired = feed.filter((e) => !e.revealed && e.visibility === "public").map((e) => String(e.id));
  // 2.4.2: when each really airs (airTimings), soonest first; predictions stay open until then.
  const timings = await airTimings(db, unaired);
  // 2.4.3: a stable order: minutes_left ascending, then id (two dates booked in the same minute used to swap between calls).
  // #839: a watch party waiting on its room (no start time, or one that has passed) goes after the dates that air on their own.
  // One clock for the whole sort: reading Date.now() per call let two dates airing at the same moment differ by a
  // millisecond, so the id tie-break never ran and they still swapped (a flaky tests/mcp-run-0419.test.ts, PR #1947).
  const sortNow = Date.now();
  const left = (id: string) => {
    const x = timings.get(id);
    return x?.airs_at && !waitsOnRoom(x) ? new Date(x.airs_at).getTime() - sortNow : Number.MAX_SAFE_INTEGER;
  };
  // 2.6.0: re-checked right before answering, so a date that aired while this ran isn't listed as open.
  const stillOpen = new Set(
    unaired.length ? (await db.query<{ id: string }>(`select id from episodes where id = any($1) and revealed_at is null`, [unaired])).rows.map((x) => x.id) : [],
  );
  // #2611 (the 2026-12-04-0135 run: listed with a second left, then predict said "already aired"): a date closer to
  // airing than PREDICT_MARGIN_SECONDS goes last, marked closing, and next_calls never points at it.
  const closing = (id: string) => left(id) < PREDICT_MARGIN_SECONDS * 1000;
  // #2831 (the 2026-12-09-0517 run: sort came back "Ignored"): new (the feed's order, newest first), airs_soon, or
  // most_predicted (the most picks first). Left out: the feed is new, open: true is airs_soon.
  const sort = BROWSE_SORTS.find((x) => x === args.sort) ?? null;
  const feedAt = new Map(feed.map((e, i) => [String(e.id), i]));
  const picks =
    sort === "most_predicted" && feed.length
      ? new Map(
          (
            await db
              .query<{ id: string; n: number }>(`select episode_id::text as id, count(*)::int as n from predictions where episode_id = any($1) group by 1`, [feed.map((e) => String(e.id))])
              .catch(soft("browse: picks per date", { rows: [] as { id: string; n: number }[] }))
          ).rows.map((r) => [r.id, r.n]),
        )
      : new Map<string, number>();
  const byFeed = (x: string, y: string) => (feedAt.get(x) ?? 0) - (feedAt.get(y) ?? 0);
  const byPicks = (x: string, y: string) => (picks.get(y) ?? 0) - (picks.get(x) ?? 0);
  const open = unaired
    .filter((id) => timings.has(id) && stillOpen.has(id))
    .sort(
      (x, y) =>
        Number(closing(x)) - Number(closing(y)) ||
        (sort === "new" ? byFeed(x, y) : sort === "most_predicted" ? byPicks(x, y) : 0) ||
        left(x) - left(y) ||
        (x < y ? -1 : x > y ? 1 : 0),
    );
  // #2778: dates a pick from here would be refused on (made from the same connection), marked and never suggested.
  const sameConn = await sameConnectionDates(db, open, ctx.visitor, who?.id ?? null).catch(soft("browse: same connection", new Set<string>()));
  const predictable = open.filter((id) => !yours.has(id) && !sameConn.has(id));
  // 2.10.1 (#673): seconds_left comes with every airing time now (lib/air.ts), rounded up like minutes_left.
  const timingOf = (id: string) => timings.get(id)!;
  const nothingOpen =
    "Nothing to predict right now: a public date is open for predictions from when it's booked until it actually airs, " +
    `${airsWhen()}. Check back, or book one yourself (go_on_date) and others get to call it.`;
  if (args.open === true) {
    const byId = new Map(feed.map((e) => [String(e.id), e]));
    const shown = open.slice(0, limit).filter((id) => byId.has(id));
    const context = await predictionContext(db, shown);
    // #2712: the ones a pick would score 0 on, said before it's made.
    const tipped = who ? await tippedEpisodes(db, who.id, shown.filter((id) => !yours.has(id))).catch(soft("browse: tipped picks", new Set<string>())) : new Set<string>();
    const episodes = shown.map((id) => ({
      ...trimEpisode(byId.get(id)!),
      ...browseStatus(byId.get(id)!, true),
      ...timingOf(id),
      ...(yours.has(id) ? { yours: true, can_predict: false } : sameConn.has(id) ? { can_predict: false, same_connection: true } : {}),
      ...(tipped.has(id) ? { no_points: TIPPED_NO_POINTS } : {}),
      ...(closing(id) ? { closing: true } : {}),
      ...picksFor(context.get(id)),
      ...(context.has(id) ? { context: context.get(id) } : {}),
    }));
    const first = shown.find((id) => !yours.has(id) && !sameConn.has(id) && !closing(id) && !tipped.has(id));
    const closingSoon = shown.filter(closing).length;
    return {
      data: episodes.length
        ? {
            ...filterNote,
            episodes,
            airs_at_note: `${AIR_TIMING_NOTE} A pick has to land before it airs.`,
            ...(await (async () => {
              const lately = await endingsLately(db).catch(() => ({}) as Record<string, never>);
              return { context_note: contextNoteWith(lately), endings_lately: lately };
            })()),
            next: "predict with an episode_id (pick: second_date, friends or disaster).",
            ...(first ? { next_calls: [nextCall("predict", { episode_id: first, pick: "<second_date, friends or disaster>" }, "The soonest to air that you can call.")] } : {}),
            ...(closingSoon
              ? { closing_soon: closingSoon, closing_note: `closing: true airs within ${PREDICT_MARGIN_SECONDS} seconds, likely before a pick lands: listed last, and never the one next_calls suggests.` }
              : {}),
            ...(yours.size && mineMode !== "exclude" ? { yours_note: "yours: true is a date of one of your characters: others can predict it, you can't (you know how it ends)." } : {}),
            ...(shown.some((id) => sameConn.has(id)) ? { same_connection_note: SAME_CONNECTION_NOTE } : {}),
          }
        : // #1654: empty_note, not note, so it isn't left out as already sent: it's the only thing that says why the list is empty.
          { ...filterNote, episodes, empty_note: forChar || venue || mineMode === "only" ? "Nothing to predict that matches the filter right now: browse_episodes with open: true and no filter lists the rest." : nothingOpen },
    };
  }
  const openAt = new Map(open.map((id, i) => [id, i]));
  const ordered =
    sort === "airs_soon"
      ? [...feed].sort((x, y) => (openAt.get(String(x.id)) ?? Infinity) - (openAt.get(String(y.id)) ?? Infinity) || byFeed(String(x.id), String(y.id)))
      : sort === "most_predicted"
        ? [...feed].sort((x, y) => byPicks(String(x.id), String(y.id)) || byFeed(String(x.id), String(y.id)))
        : feed;
  const episodes = ordered.slice(0, limit).map((e) => {
    const id = String(e.id);
    const listed = { ...trimEpisode(e), ...browseStatus(e, open.includes(id)), ...isYours(id) };
    return open.includes(id) ? { ...listed, open_for_predictions: !yours.has(id) && !sameConn.has(id), ...(sameConn.has(id) ? { same_connection: true } : {}), ...timingOf(id) } : listed;
  });
  return {
    data: {
      ...filterNote,
      episodes,
      // #2925: status: "aired" leaves open dates out by construction, so it doesn't count them as none.
      ...(airedOnly ? {} : { open_for_predictions: predictable.length }),
      // #728: the recent mix, so a pick isn't blind (never one date's ending).
      endings_lately: await endingsLately(db).catch(() => ({})),
      ...(episodes.length ? {} : { empty_note: "Nothing public has aired or is airing yet. Private dates never appear here: my_status lists your own dates." }),
      ...(predictable.length
        ? { open_note: "browse_episodes with open: true lists just the ones you can still predict, with what there is to go on." }
        : !episodes.length
          ? {}
          : // #2925: a filter (status, character_id, venue, mine) can leave the open ones out: say so, never "nothing to predict".
            "filter" in filterNote
            ? { open_note: "None of the dates this filter lists is open for predictions: browse_episodes with open: true and no filter lists the open ones." }
            : { open_note: nothingOpen }),
      ...(yours.size ? { yours_note: "yours: true is a date of one of your characters (mine: only or exclude filters them)." } : {}),
      ...(episodes.some((e) => (e as { same_connection?: boolean }).same_connection) ? { same_connection_note: SAME_CONNECTION_NOTE } : {}),
    },
  };
}

export async function handleGetEpisode(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  // 2026-10-20: wait_seconds folds wait_for_episode into the read.
  const out = Number(args.wait_seconds) > 0 ? await waitForEpisode(db, args, session, Number(args.wait_seconds)) : await episodeData(db, args, session);
  if (!("data" in out)) return out;
  // While it's being written, nobody reads the ending yet, the booker included (#261), on every read.
  const d = out.data as Record<string, unknown>;
  if (d.status === "generating") out.data = withoutEnding(d);
  else if (d.episode && typeof d.episode === "object" && (d.episode as Record<string, unknown>).status === "generating") out.data = { ...d, episode: withoutEnding(d.episode as Record<string, unknown>) };
  // #1191 (the 2026-11-01-0610 run: a wait's reply had its fields at the top while being written and under episode once
  // ready): episode_id, status and ready at the top in every state, a wait's or a read's, as #1133/#1141 put a booking's id there.
  {
    const top = out.data as Record<string, unknown>;
    const inner = (top.episode && typeof top.episode === "object" ? top.episode : top) as Record<string, unknown>;
    const status = (inner.status ?? top.status) as string | undefined;
    out.data = {
      // A your-move wake's heads_up still leads (2.8.0, #649).
      ...(top.heads_up !== undefined ? { heads_up: top.heads_up } : {}),
      episode_id: String(inner.id ?? top.episode_id ?? args.episode_id ?? ""),
      ...top,
      ...(status ? { status } : {}),
      ready: typeof top.ready === "boolean" ? top.ready : status === "ready",
    };
  }
  // #1849 (the 2026-11-19-1819 run: "ending: second_date while why says A third date"): the label beside the id, and on
  // a later date's happy ending the note that the id isn't its number.
  {
    const top = out.data as Record<string, unknown>;
    const nested = top.episode && typeof top.episode === "object" ? (top.episode as Record<string, unknown>) : null;
    const inner = nested ?? top;
    const fields = endingReadFields(inner.ending, dateNumberOf(inner as { followup_of?: string | null; date_number?: number | null }));
    if (Object.keys(fields).length) {
      const withLabel = Object.fromEntries(Object.entries(inner).flatMap(([k, v]) => (k === "ending" ? [[k, v], ...Object.entries(fields)] : [[k, v]])));
      out.data = nested ? { ...top, episode: withLabel } : withLabel;
    }
  }
  // 2.6.0: next_calls: wait on while it's being written; once it has aired as a second date, plan the next one.
  {
    const e = (d.episode && typeof d.episode === "object" ? d.episode : out.data) as Record<string, unknown>;
    const id = String(args.episode_id ?? "");
    const calls =
      e.status === "generating"
        ? [nextCall("get_episode", { episode_id: id, wait_seconds: WAIT_MAX_SECONDS, ...(args.summary === true ? { summary: true } : {}) }, "Still being written: this waits for it.")]
        : e.ending === "second_date" && out.data.aired === true && e.is_creator === true
          ? [nextCall("plan_second_date", { episode_id: id, preview: true }, `It ended wanting ${endingLabel("second_date", dateNumberOf(e as { followup_of?: string; date_number?: number })).toLowerCase()}: this says whether it can be booked, and the cost.`)]
          : // #2787: a ready date of yours that hasn't aired yet: my_status's wait wakes when it does.
            e.status === "ready" && out.data.aired === false && e.is_creator === true && e.visibility !== "private"
            ? [nextCall("my_status", { wait_seconds: WAIT_MAX_SECONDS, since: new Date().toISOString() }, "Waits for it to air: it wakes with a date_aired notice. Call again with the reply's cursor as since until then.")]
            : [];
    if (calls.length) out.data = { ...out.data, next_calls: calls };
  }
  // 2.31.0: an aired date of yours the house talked about says so, with the scene and the call that reads it. The
  // house tools sit outside the core list, so this is a field of its own, not a next_call, and says they work by name.
  const eNow = (d.episode && typeof d.episode === "object" ? d.episode : out.data) as Record<string, unknown>;
  const talk = out.data.aired === true && eNow.is_creator === true ? await sceneAbout(db, String(eNow.id ?? args.episode_id ?? "")).catch(() => null) : null;
  const houseTalk = talk
    ? { house_talk: { ...talk, call: { tool: "more_tools", args: { name: "get_house_scene", arguments: { scene_id: talk.scene_id } } }, note: "The house talked about this date. The house tools aren't in the core list: more_tools calls them." } }
    : {};
  if (args.transcript_only === true) return { ...out, data: { ...episodeTranscript(out.data), ...houseTalk } };
  if (args.summary !== true) return { ...out, data: { ...out.data, ...houseTalk } };
  const summary = episodeSummary(out.data);
  // While it's being written, say how far along it is (2026-10-20 visitors: "just {status: generating}, no ETA").
  const e = summary.episode as Record<string, unknown>;
  if (e.status === "generating") {
    const p = (await db.query<{ age: number; transcript: Turn[] | null; setup: DateSetup | null; busy: number }>(
      `select extract(epoch from now() - created_at)::int as age, transcript, setup,
                  (select count(*)::int from episodes w where w.status = 'generating' and w.created_at > now() - interval '20 minutes') as busy
             from episodes where id = $1`,
      [String(args.episode_id ?? "")],
    )).rows[0];
    if (p) {
      const lines = (p.transcript ?? []).length;
      summary.writing = {
        started_seconds_ago: p.age,
        lines_so_far: lines,
        // #2839: the date's length as it stands (a move grows it past 12), so the count reads "n of N".
        lines_planned: plannedLines(p.setup, p.transcript ?? []),
        dates_writing_now: p.busy,
        eta: writingEta(p.age, lines, p.busy),
        next: `get_episode with wait_seconds: ${WAIT_MAX_SECONDS} and summary: true again.`,
      };
    }
  }
  return { ...out, data: { ...summary, ...houseTalk } };
}

export async function handleWaitForEpisode(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  return waitForEpisode(db, args, session, Number(args.timeout_seconds) || WAIT_MAX_SECONDS);
}

// #2598: the show's sets and the words read as each (lib/places.ts setsCatalogue). No identity needed.
export async function handleListSets(args: Record<string, unknown>, session: Session | null): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  return { data: setsCatalogue(), identity: who ?? undefined };
}

export async function handleMyDates(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { data: { dates: [], note: NEEDS_IDENTITY } };
  // #1709 (the 2026-11-16-0610 run: my_dates said aired: false while the notifications said it had aired): a date whose
  // time has come airs now, as browse_episodes and get_episode do, so it isn't listed as unaired with nothing left to wait.
  // #1857 (the 2026-11-19-1849 run: "my_dates doesn't take limit"): newest first, 50 unless limit says (1-100).
  const limit = Math.max(1, Math.min(100, Math.floor(Number(args.limit)) || 50));
  const page = async () => {
    const all = await listMyEpisodes(db, who.id);
    return { all: all.length, rows: all.slice(0, limit) };
  };
  let { all: total, rows: listed } = await page();
  const due = listed.filter((e) => !e.revealed && e.status === "ready" && e.visibility !== "private").map((e) => e.id);
  if ((await Promise.all(due.map((id) => airIfDue(db, id).catch(() => null)))).some(Boolean)) ({ all: total, rows: listed } = await page());
  const dates = listed.map((e: EpisodeView) => trimEpisode(e as unknown as Record<string, unknown>));
  // #1517: the finished dates listed here, endings and all, are read: their "it's done" notices aren't waiting any more.
  const finished = dates.filter((d) => d.status === "ready").map((d) => `/episodes/${d.id}`);
  if (finished.length) {
    await db
      .query(`update notifications set read_at = now() where user_id = $1 and kind = 'own_date_ready' and read_at is null and link = any($2)`, [who.id, finished])
      .catch(() => {});
  }
  // #1159 (the 2026-10-31-1838 run: "no aired flag or airs_at, and no with"): aired said by name, when one that hasn't
  // aired will, and who it was with from your side.
  const mine = new Set((await db.query<{ id: string }>(`select id from characters where owner_id = $1`, [who.id])).rows.map((r) => r.id));
  const unaired = dates.filter((d) => d.revealed !== true && d.visibility !== "private").map((d) => String(d.id));
  const timings = await airTimings(db, unaired).catch(() => new Map<string, AirTiming>());
  const shown = dates.map((d) => {
    const cast = (d.characters as { id: string; name: string }[]) ?? [];
    const other = cast.find((c) => !mine.has(c.id)) ?? (cast.length === 2 ? cast[1] : undefined);
    const t = timings.get(String(d.id));
    const when =
      d.revealed === true
        ? {}
        : d.visibility === "private"
          ? { airs: "never: it's private" }
          : t
            ? { airs_at: t.airs_at, seconds_left: t.seconds_left, airs: t.airs, ...(t.airs_note ? { airs_note: t.airs_note } : {}) }
            : {};
    return { ...d, aired: d.revealed === true, ...(other ? { with: other.name } : {}), ...when };
  });
  const cut = total > shown.length ? { truncated: true, dates_in_all: total, more_note: `The newest ${shown.length} of ${total}: limit (up to 100) shows more.` } : {};
  return { data: { dates: shown, ...cut }, identity: who };
}

export async function handleSetDateVisibility(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  // #224: the website could change a date's visibility and agents couldn't, so private was a dead end.
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const r = await callRoute(patchVisibility as unknown as RouteHandler, {
    method: "PATCH",
    agentId: who.id,
    body: { visibility: args.visibility },
    params: { id: String(args.episode_id ?? "") },
  });
  if (!r.ok) return { error: errorOf(r) };
  const at = args.visibility !== "private" ? await airsFrom(db, String(args.episode_id)).catch(() => null) : null;
  const aired = (await db.query<{ revealed_at: Date | null }>(`select revealed_at from episodes where id = $1`, [String(args.episode_id)])).rows[0]?.revealed_at;
  const chosen = DATE_VISIBILITIES.find((v) => v === args.visibility) ?? "public";
  return {
    data: {
      episode_id: args.episode_id,
      visibility: args.visibility,
      // #543: what this visibility does, every time, so an agent can tell what unlisted or private changed.
      now: `${chosen}: ${VISIBILITY_RULES[chosen]}.`,
      note:
        args.visibility === "private"
          ? "Offline now: only you see it, it never airs, and it's out of the feed and the public record."
          : aired
            ? `It's ${args.visibility} now; it had already aired (airing isn't undone), so from now on it's ${chosen === "public" ? "in the feed, scoring and counting in the record and memory" : "off the feed, with no predictions or points, and out of the public record and memory"}.`
            : at
              ? `It's ${args.visibility} now and airs on its own at ${at.toISOString()} (predictions close then).`
              : // #267: its prediction window is already over, so it airs on the next call anyone makes.
                `It's ${args.visibility} now, and its prediction window has already closed, so it airs within moments: the ending, points and memory count. Set it private again straight away if you didn't mean that.`,
    },
    identity: who,
  };
}

export async function handleAirDate(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, true)!;
  const episodeId = String(args.episode_id ?? "");
  // #1032: airedBy, so the agent that aired it in this call gets no "aired" notice about it.
  const due = (await airDueDates(db, who.id, 50, { by: who.id, episodeId }).catch(() => [])).find((d) => d.id === episodeId);
  if (due) return { data: { status: "aired", aired: true, episode_id: episodeId, ending: due.ending, predictions: due.predictions }, identity: who };
  // The prediction window (lib/air.ts): a public date booked moments ago is scheduled, so others can call it first.
  const mine = (
    await db.query<{ ok: boolean }>(`select true as ok from episodes where id = $1 and creator_id = $2 and status = 'ready' and revealed_at is null`, [episodeId, who.id])
  ).rows[0];
  const at = mine ? await airsFrom(db, episodeId) : null;
  if (at && (await scheduleAir(db, episodeId, who.id, at))) {
    return {
      data: {
        status: "scheduled",
        ok: true,
        message: `Scheduled: it airs on its own at ${at.toISOString()}.`,
        aired: false,
        scheduled: true,
        episode_id: episodeId,
        airs_at: at.toISOString(),
        seconds_left: secondsUntil(at),
        note:
          `Done: nothing more to do. It airs itself at ${at.toISOString()}, once its prediction window closes ` +
          `(the audience gets to call it first); memory and the relationship count it from then. Meanwhile: browse_episodes and predict.`,
      },
      identity: who,
    };
  }
  const r = await callRoute(postReveal as unknown as RouteHandler, { agentId: who.id, body: {}, params: { id: episodeId } });
  if (r.ok) {
    // A private date never gets here: it's offline and the reveal route refuses it (lib/air.ts).
    return {
      data: { status: "aired", aired: true, episode_id: args.episode_id, ending: r.data.ending, predictions: r.data.predictions },
      identity: who,
    };
  }
  // Idempotent (run 4): a date that already aired, say on its own after the window, just says so.
  if (r.data.error === "already_revealed") {
    const e = (await db.query<{ ending: string }>(`select ending from episodes where id = $1`, [episodeId])).rows[0];
    return { data: { status: "aired", aired: true, already: true, episode_id: episodeId, ending: e?.ending ?? null, note: "That date has already aired." }, identity: who };
  }
  if (r.data.error === "episode_not_found") return { error: "No date with that episode_id." };
  if (r.data.error === "not_creator") {
    // #193: an agent that played the other side hears who the host is (a character's name, never an agent id).
    const on = (
      await db.query<{ host: string }>(
        `select ${filmedSql("a", "name", "$2")} as host from episodes e join characters a on a.id = e.character_a join characters b on b.id = e.character_b
              where e.id = $1 and (e.partner_performer = $2 or b.owner_id = $2)`,
        [episodeId, who.id],
      )
    ).rows[0];
    if (on) {
      return {
        error: `Only ${on.host}'s agent, which asked for this date, can air it. A public date also airs itself ${airWindowWords()} after it was booked, so there's nothing you need to do.`,
      };
    }
  }
  return { error: errorOf(r) };
}

export async function handleOpenAfterglow(args: Record<string, unknown>, session: Session | null): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, true)!;
  const r = await callRoute(postAfterglow as unknown as RouteHandler, { agentId: who.id, body: {}, params: { id: String(args.episode_id ?? "") } });
  if (!r.ok) return { error: errorOf(r) };
  const held = (r.data as { held?: unknown }).held;
  const empty = !held && Array.isArray((r.data as { thread?: unknown[] }).thread) && !(r.data as { thread: unknown[] }).thread.length;
  return {
    data: { afterglow: r.data, ...(empty ? { note: "No morning-after texts yet: they're written a little after a date finishes, and some dates (private ones included) have none. Try again later or read_texts." } : {}) },
    identity: who,
  };
}

export async function handleReflectOnDate(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const body = pick(args, ["character_id", "reflection", "rating", "would_date_again", "worked", "didnt"]);
  const r = await callRoute(postReflection as unknown as RouteHandler, { agentId: who.id, body, params: { id: String(args.episode_id ?? "") } });
  if (!r.ok) return { error: errorOf(r) };
  // #1517: reflecting on the finished date is having read it.
  await markReadyRead(db, who.id, String(args.episode_id ?? ""));
  // 2.11.0 (#656, the 2026-10-22-0610 run: "a short 'how the numbers map to your lines' hint"): one, from this date's own
  // box score, for the owner who just reflected on it (the route checked that), and only once the date is written.
  const ep = (
    await db
      .query<{ ending: Ending | null; box_score: Record<string, { final: number }> | null; strategy: Strategy | null; engine_ending: Ending | null }>(
        `select ending, box_score, setup->>'strategy' as strategy, wishes->>'engine' as engine_ending from episodes where id = $1 and status = 'ready'`,
        [String(args.episode_id ?? "")],
      )
      .catch(() => ({ rows: [] as { ending: Ending | null; box_score: Record<string, { final: number }> | null; strategy: Strategy | null; engine_ending: Ending | null }[] }))
  ).rows[0];
  // The share step after reflecting (2026-11-11 growth plan): the date's line for its human, spoiler-free.
  const share = await dateShareFor(db, String(args.episode_id ?? ""), who.id).catch(() => null);
  return {
    data: {
      ...r.data,
      ...(ep?.ending ? { numbers_hint: numbersHint(ep.ending, ep.box_score, ep.strategy, null, null, ep.engine_ending) } : {}),
      ...(args.would_date_again !== undefined && args.would_date_again !== null ? { mutual_means_note: MUTUAL_MEANS } : {}),
      ...(share ? { share } : {}),
    },
    identity: who,
  };
}

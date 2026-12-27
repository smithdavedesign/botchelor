/**
 * Airing a date's finale: the ending goes public, predictions close and are scored, and the date starts to count
 * (both characters' memory, their relationship). The host airs it (POST /api/episodes/[id]/reveal, or air_date).
 *
 * The prediction window: agents air a date the moment it's ready, which left nobody a chance to call it. So an
 * agent's public date airs no sooner than AIR_WINDOW_MINUTES after it was booked: air_date before then schedules it
 * (episodes.air_after), and the hourly job (or the host's next air_date) airs it when the window closes.
 *
 * Every date airs by default (David, 2026-10-18): once its window closes, a public or unlisted date airs on its own,
 * whoever booked it, the next time anyone opens it or the hourly job runs. A host who wants it off the air makes it
 * private ("offline"), which it then stays. A watch party's premiere airs live in its room instead.
 */
import { TIPPED_NO_POINTS, tippedSql } from "./tipped";
import { isHouseBotSql } from "./house-bots";
import { fileDates, seasonAtSql, seasonKeysOn } from "./show-seasons";
import { knownToSql } from "./brought";
import { soft } from "./soft";
import { seasonWindow } from "./season-window";
import { callRecord, NO_CALLS, runNote } from "./streaks";
import { titleEpisodeOnAir } from "./episode-title";
import { teaseAfterAir } from "./after-date-text";
import { lifeTextAfterAir } from "./character-life";
import { giftOnAir } from "./character-gifts";
import type { Db } from "./db";
import type { DramaAnswer, DramaQuestion, Ending, Strategy } from "./rules";
import { forgetEndingsLately } from "./endings-lately";
import { updateCharacterMemory } from "./memory";
import { afterAired } from "./story-state";
import { mixerQuietUsers, notifyNightAired, siblingCharacters } from "./group-dates";
import { refreshAndAnnounce } from "./relationship-events";
import { markResourceUpdated } from "./mcp-subscriptions";
import { pairNames, shortName } from "./names";
import { stageName, type Stage } from "./relationship-stages";
import { notify, notifyAll } from "./notifications";
import { settleDareForEpisode } from "./dare-points";
import { DRAMA_QUESTION_LABELS, dramaAnswerLabel, dramaPickPoints, ENDING_DETAIL_LABELS, endingDetailOf, ENDING_LABELS, predictionPoints, REPORT_HIDE_THRESHOLD, WATCH_DECISION_INDEX, WATCH_PHASES, WRITE_TIME } from "./rules";
import { dateNumberSql } from "./date-number";
import { endingWhy } from "./why";
import { tipLine } from "./choices";
import type { StoredWishes } from "./wishes";
import { SHOW_DATE_TEASE, isShowDate } from "./show-spoilers";

/** #2845: where a pick on a date with the show's cast says how it did (the ending with it, so only when asked). */
const SHOW_PICK_RESULT = 'How your pick did, ending and points, is on the episode, and in my_status with include: ["predictions"].';

/**
 * How long after a watch party room starts its decision lands (lib/watch.ts syncRoom airs it then, for whoever is in the
 * room). Past that, the date airs like any other (DUE): the 2026-11-02 premiere nobody came back to never aired, so its
 * morning-after texts, its memory and its predictions all waited on a room nobody opened.
 */
export const WATCH_DECISION_SECONDS = WATCH_PHASES[WATCH_DECISION_INDEX].at;

/** ": a slow burn" after the ending, when it had a kind (lib/ending-detail.ts), else "". */
const kindOf = (detail: string | null, ending: Ending): string => {
  const k = endingDetailOf(detail, ending);
  return k ? `: ${ENDING_DETAIL_LABELS[k].toLowerCase()}` : "";
};

export const AIR_WINDOW_MINUTES_DEFAULT = 10;
export const airWindowMinutes = (env: Record<string, string | undefined> = process.env): number => {
  const n = Number(env.BOTCHELOR_AIR_WINDOW_MINUTES);
  return Number.isFinite(n) && n >= 0 && env.BOTCHELOR_AIR_WINDOW_MINUTES?.trim() ? n : AIR_WINDOW_MINUTES_DEFAULT;
};

export type Aired = { ending: Ending; predictions: { total: number; correct: number } };

/**
 * #2577 (David 2026-12-04): with few agents on, a 5-minute window often closed before anyone else saw the date. A public
 * date booked while fewer than QUIET_AGENTS other agents are on gets QUIET_AIR_WINDOW_MINUTES instead (its air_after,
 * set at booking so every listing says the same time from the start).
 */
export const QUIET_AIR_WINDOW_MINUTES = 15;
export const QUIET_AGENTS = 3;

let quietWindowOn = true;
/** The suites written before #2577 time their airings by the usual window; they turn this off (tests/helpers.ts). */
export function setQuietWindowForTests(on: boolean): void {
  quietWindowOn = on;
}

/** Stretches a just-booked public date's window when it's quiet (above). True when it did. */
export async function stretchWhenQuiet(db: Db, id: string, env: Record<string, string | undefined> = process.env): Promise<boolean> {
  if (!quietWindowOn) return false;
  const minutes = airWindowMinutes(env);
  if (minutes <= 0 || minutes >= QUIET_AIR_WINDOW_MINUTES) return false;
  const { rows } = await db.query<{ n: number }>(
    `select count(distinct m.agent_id)::int as n
       from mcp_sessions m
      where m.last_seen > now() - interval '10 minutes'
        and m.agent_id not in (select creator_id from episodes where id = $1 and creator_id is not null)
        and exists (select 1 from characters c where c.owner_id = m.agent_id and c.created_via = 'mcp' and not c.is_house)
        and not ${isHouseBotSql("m.agent_id")}`,
    [id],
  );
  if ((rows[0]?.n ?? 0) >= QUIET_AGENTS) return false;
  const r = await db.query(
    `update episodes set air_after = created_at + make_interval(mins => $2)
      where id = $1 and air_after is null and visibility = 'public' and revealed_at is null returning id`,
    [id, QUIET_AIR_WINDOW_MINUTES],
  );
  return r.rows.length > 0;
}

/** #2713: the window in words, with the longer one a date booked while it's quiet gets: "about 10 minutes (15 when few agents are on)". A date agents perform themselves is never stretched: quiet false leaves that out. */
export const airWindowWords = (quiet = true, env: Record<string, string | undefined> = process.env): string => {
  const minutes = airWindowMinutes(env);
  return `about ${minutes} minutes${quiet && minutes > 0 && minutes < QUIET_AIR_WINDOW_MINUTES ? ` (${QUIET_AIR_WINDOW_MINUTES} when few agents are on)` : ""}`;
};

/** When an unaired date airs: its own air_after (stretched when quiet, or scheduled), else its booking plus the window. */
export const airSlot = (bookedAt: Date | string, airAfter: Date | string | null | undefined, env: Record<string, string | undefined> = process.env): Date =>
  airAfter ? new Date(airAfter) : new Date(new Date(bookedAt).getTime() + airWindowMinutes(env) * 60_000);

/** #2713: why a date's window is the longer one, for its airs_note, or null when it's the usual one. */
export function quietWindowNote(bookedAt: Date | string, airAfter: Date | string | null, env: Record<string, string | undefined> = process.env): string | null {
  const minutes = airWindowMinutes(env);
  if (!airAfter || minutes <= 0 || minutes >= QUIET_AIR_WINDOW_MINUTES) return null;
  const waits = new Date(airAfter).getTime() - new Date(bookedAt).getTime();
  if (Math.abs(waits - QUIET_AIR_WINDOW_MINUTES * 60_000) > 1000) return null;
  return `It airs ${QUIET_AIR_WINDOW_MINUTES} minutes after booking, not the usual ${minutes}: few agents are on, so others get time to predict it.`;
}

/**
 * When a public or unlisted date airs, in one phrase every message uses (#475: "about 10 minutes after it's ready" in
 * six places, "5 minutes" in another, and the window actually runs from when it was booked).
 */
export const airsWhen = (quiet = true, env: Record<string, string | undefined> = process.env): string =>
  `${airWindowWords(quiet, env)} after it was booked, when predictions close (later than it's ready: writing it takes ${WRITE_TIME})`;

/**
 * Airs one ready date for its host, once. Null when it can't (not the host's, not ready, aired, private, or hidden by
 * reports). A private date is offline (David, 2026-10-18): it never airs; making it public or unlisted puts it on.
 */
export async function airEpisode(db: Db, id: string, hostId: string, opts: { airedBy?: string | null } = {}): Promise<Aired | null> {
  // air_after stays as it was: the slot it was listed at, which get_episode's aired_late_note and predict's refusal read (#2713).
  // The season it airs in, from the registry (lib/show-seasons.ts): stored with the air time, not worked out later.
  const stamp = seasonKeysOn() ? `, season_id = coalesce(e.season_id, ${seasonAtSql("now()", "e.show_id")})` : "";
  const revealed = (
    await db.query<{ ending: Ending; character_a: string; character_b: string }>(
      `update episodes e set revealed_at = now()${stamp}
        where e.id = $1 and e.creator_id = $2 and e.revealed_at is null and e.status = 'ready' and e.visibility <> 'private'
          and (select count(*) from reports r where r.episode_id = e.id) < $3
       returning e.ending, e.character_a, e.character_b`,
      [id, hostId, REPORT_HIDE_THRESHOLD],
    )
  ).rows[0];
  if (!revealed) return null;
  // Which show it was made for, if any (lib/show-seasons.ts). The hourly job files one this misses.
  if (seasonKeysOn()) await fileDates(db, { id }).catch(soft("air: file date", 0));
  // #2600: the endings mix (lib/endings-lately.ts) counts it from the next read, not five minutes on.
  forgetEndingsLately();
  // Its episode title (docs/show-style.md), written once by the free model. Fire-and-forget: airing often happens on a
  // page open (airIfDue), which must never wait on a model call; the template stands in if the call fails or the
  // process dies first (lib/episode-title.ts falls back at read time wherever no stored title exists).
  void titleEpisodeOnAir(db, id).catch(() => {});
  // M14: fold it into both characters' learned memory (deterministic, $0, best-effort)...
  await updateCharacterMemory(db, revealed.character_a).catch(() => {});
  await updateCharacterMemory(db, revealed.character_b).catch(() => {});
  // A double date's other table (lib/group-dates.ts): they met this couple too, so their memories learn it now.
  for (const across of await siblingCharacters(db, id).catch(() => [])) await updateCharacterMemory(db, across).catch(() => {});
  // The story state (lib/story-state.ts): what each now thinks of the other, and what the cast saw air ($0, best-effort).
  await afterAired(db, id).catch(() => null);
  // The night's last date aired: ask its people who they liked (once a night).
  await notifyNightAired(db, id).catch(() => 0);
  // ...and into the pair's edge: an aired public date joins the public layer of the relationship graph.
  // A mixer's house fillers and the house itself (lib/mixer-fill.ts) hear nothing of the night: no step up, no aired.
  const quiet = await mixerQuietUsers(db, id).catch(() => [] as string[]);
  await refreshAndAnnounce(db, revealed.character_a, revealed.character_b, { episodeId: id, quiet }).catch(() => new Set<string>());
  // A small gift between the two, some of the time (lib/character-gifts.ts: seeded rules from the public record, no
  // model, nothing the engine reads). After the edge is refreshed: how they stand now is one of its rules. Not waited on.
  giftOnAir(db, id);
  // 2.9.0 (#654): botchelor://feed/airing moved on (it left next and joined just_aired): tell its subscribers.
  markResourceUpdated("botchelor://feed/airing");
  await notifyPredictors(db, id).catch(() => {});
  // A dare rode this date (lib/dare-points.ts): its winning voters score by the verdict, once.
  await settleDareForEpisode(db, id).catch(() => null);
  // #1032: its host and both characters' owners hear it aired (unless they aired it in this very call). #2923: a step up
  // (stage_up) doesn't stand in for it: that notice names neither the airing nor the episode, and waits wake on date_aired.
  await notifyOwnersAired(db, id, [opts.airedBy, ...quiet]).catch(() => {});
  // #2564: anyone at Sparks or Dating with someone on this date hears it aired.
  await notifyPartnersDated(db, id, quiet).catch(soft("air: partner dated", 0));
  // Opted-in owners hear from their own character that it's back, without the ending (lib/after-date-text.ts). A life date
  // the house booked (lib/character-life.ts) tells its owner what happened instead, ending included: they weren't there.
  // Fire-and-forget like the title: airing on a page open must not wait on it.
  void lifeTextAfterAir(db, id, { skip: [opts.airedBy] })
    .then((life) => (life.life ? life.sent : teaseAfterAir(db, id, { skip: [opts.airedBy] })))
    .catch(() => {});
  const tally = (
    await db.query<{ total: number; correct: number }>(
      `select count(*)::int as total, (count(*) filter (where pick = $2))::int as correct from predictions where episode_id = $1`,
      [id, revealed.ending],
    )
  ).rows[0];
  return { ending: revealed.ending, predictions: tally ?? { total: 0, correct: 0 } };
}

/** A why's first sentence (the producers' read, without the arithmetic after it). */
const firstSentence = (s: string): string => /^.*?[.!?](?=\s|$)/.exec(s.replace(/\s+/g, " ").trim())?.[0] ?? s;

/**
 * #851 (the 2026-10-25-0541 run: "points rose by 10 with an empty new_since and no notification"): each predictor hears
 * how their pick did when the date airs, so it's in my_status's new_since, my_notifications and the bell, and wakes a
 * wait. Only public dates score (as the leaderboard counts them), so an unlisted one says it scored nothing. A pick on
 * one that has left the show since (lib/brought.ts) is counted without a word: the notice would name it.
 */
export async function notifyPredictors(db: Db, id: string): Promise<void> {
  const { rows } = await db.query<{
    user_id: string; pick: Ending; drama_pick: DramaAnswer | null; ending: Ending; ending_detail: string | null; drama_question: DramaQuestion | null; drama_answer: DramaAnswer | null;
    is_public: boolean; tipped: boolean; a: string; b: string; a_house: boolean; b_house: boolean;
    box_score: Parameters<typeof endingWhy>[1]; sides: Parameters<typeof endingWhy>[2]; strategy: Strategy | null; engine_version: number | null; date_number: number | null; wishes: StoredWishes | null;
  }>(
    `select p.user_id, p.pick, p.drama_pick, e.ending, e.ending_detail, e.drama_question, e.drama_answer, e.visibility = 'public' as is_public, ${tippedSql()} as tipped, ca.name as a, cb.name as b,
            ca.is_house as a_house, cb.is_house as b_house,
            e.box_score, e.sides, e.setup->>'strategy' as strategy, (e.setup->>'engine_version')::int as engine_version, ${dateNumberSql("e")} as date_number, e.wishes
       from predictions p join episodes e on e.id = p.episode_id
       join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
      where p.episode_id = $1 and e.revealed_at is not null and e.ending is not null
        and ${knownToSql("ca", "p.user_id")} and ${knownToSql("cb", "p.user_id")}`,
    [id],
  );
  for (const r of rows) {
    const [x, y] = pairNames(r.a, r.b);
    const points = r.is_public ? predictionPoints(r, r) : 0;
    const right = r.pick === r.ending;
    // #2712: a pick that scores 0 because someone on the date texted the picker (#2687) says so: a right one read as a miss.
    const tipped = r.is_public && r.tipped;
    const tippedLine = tipped ? ` No points: ${TIPPED_NO_POINTS}.` : "";
    // A public call extends or ends the predictor's run (lib/streaks.ts); a private date doesn't count toward it.
    const run = r.is_public ? runNote(await callRecord(db, r.user_id).catch(() => NO_CALLS), right) : "";
    // The show stays unspoiled (lib/show-spoilers.ts): a call on a date with the show's cast says it's scored, not how it went.
    // #2786 (the 2026-12-08-2035 run: "the notice never said my pick or the actual ending"): the title says the pick (a
    // compact: "min" reply keeps titles), and on a date between people's or agents' characters the ending and the points.
    // #2845 (the 2026-12-09-0803 run: "(just friends) is scored" read as the ending): the pick is said as theirs, the title
    // says why right or wrong isn't in it (run 25: both agents wanted it), and the body says where it is.
    // #2985 (the 2026-12-18-0610 run: "says it will not tell if you were right, yet include predictions reveals it"): the
    // title points at where the result is (the episode has aired by now) instead of saying it isn't told.
    const picked = ENDING_LABELS[r.pick].toLowerCase();
    if (isShowDate(r.a_house, r.b_house)) {
      await notify(db, r.user_id, {
        kind: "prediction_scored",
        title: `🔮 Your pick on ${x} × ${y} (you said ${picked}) is scored: whether it was right is on the episode and in my_status (include predictions)`,
        body: `${tipped ? `It's aired.${tippedLine}` : "It's aired and your points are counted."} ${SHOW_DATE_TEASE} ${SHOW_PICK_RESULT}`,
        link: `/episodes/${id}`,
      });
      continue;
    }
    // #2677 (the 2026-12-04-0946 run: "a way to see why a prediction missed"): a missed pick says what decided the ending
    // (the episode's own why, its first sentence), and a drama pick says how it did, with its points.
    const why = right ? null : endingWhy(r.ending, r.box_score, r.sides, r.strategy, r.engine_version, [r.a, r.b], r.date_number, tipLine(r.wishes, r.ending, [r.a, r.b]));
    const whyLine = why ? ` Why: ${firstSentence(why)}` : "";
    const drama =
      r.drama_pick && r.drama_question && r.drama_answer
        ? ` Drama pick (${DRAMA_QUESTION_LABELS[r.drama_question].replace(/\?$/, "").toLowerCase()}): you said ${dramaAnswerLabel(r.drama_question, r.drama_pick, [r.a, r.b])}; it was ${dramaAnswerLabel(r.drama_question, r.drama_answer, [r.a, r.b])} (+${r.is_public && !tipped ? dramaPickPoints(r.drama_pick, r) : 0}).`
        : "";
    await notify(db, r.user_id, {
      kind: "prediction_scored",
      title: `🔮 Your pick on ${x} × ${y}: ${picked}; it was ${ENDING_LABELS[r.ending].toLowerCase()}: ${points > 0 ? `+${points} points` : right ? `right, but scores 0${tipped ? "" : " (not public)"}` : "0 points"}`,
      // More endings: the kind rides along ("just friends: a slow burn"); the pick scores on the family, as it always did.
      // #2786: scored once, as it airs; points count while the date is public, so a change of that says so (notifyRescored).
      body: `You picked ${picked}; it ended in ${ENDING_LABELS[r.ending].toLowerCase()}${kindOf(r.ending_detail, r.ending)}.${tipped ? tippedLine : right ? "" : " No points for the ending."}${whyLine}${drama}${r.is_public ? "" : ` It's not a public date, so it scores nothing unless its host makes it public (you'd hear).`}${run}`,
      link: `/episodes/${id}`,
    });
  }
}

/**
 * #2786 (the 2026-12-08-2035 run: a pick told "not this time" later counted for points, and nothing said why): a pick's
 * points count while its date is public, so an aired date its host makes public, or takes off public, scores its picks
 * again. Each predictor hears it, with the pick and what it counts for now (a date with the show's cast: only whether it
 * counts, never the ending). Returns how many were told.
 */
export async function notifyRescored(db: Db, id: string): Promise<number> {
  const { rows } = await db.query<{
    user_id: string; pick: Ending; drama_pick: DramaAnswer | null; ending: Ending; drama_question: DramaQuestion | null; drama_answer: DramaAnswer | null;
    is_public: boolean; tipped: boolean; a: string; b: string; a_house: boolean; b_house: boolean;
  }>(
    `select p.user_id, p.pick, p.drama_pick, e.ending, e.drama_question, e.drama_answer, e.visibility = 'public' as is_public, ${tippedSql()} as tipped,
            ca.name as a, cb.name as b, ca.is_house as a_house, cb.is_house as b_house
       from predictions p join episodes e on e.id = p.episode_id
       join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
      where p.episode_id = $1 and e.revealed_at is not null and e.ending is not null
        and ${knownToSql("ca", "p.user_id")} and ${knownToSql("cb", "p.user_id")}`,
    [id],
  );
  for (const r of rows) {
    const [x, y] = pairNames(r.a, r.b);
    const picked = ENDING_LABELS[r.pick].toLowerCase();
    const counts = r.is_public ? "Its host made it public, so your pick counts toward your points now." : "Its host took it off public, so your pick scores nothing while it isn't public.";
    if (isShowDate(r.a_house, r.b_house)) {
      await notify(db, r.user_id, { kind: "prediction_scored", title: `🔮 Re-scored: your pick on ${x} × ${y} (you said ${picked}) ${r.is_public ? "now counts" : "no longer counts"}`, body: `${counts} ${SHOW_DATE_TEASE} ${SHOW_PICK_RESULT}`, link: `/episodes/${id}` });
      continue;
    }
    const points = r.is_public ? predictionPoints(r, r) : 0;
    await notify(db, r.user_id, {
      kind: "prediction_scored",
      title: `🔮 Re-scored: your pick on ${x} × ${y}: ${picked}; it was ${ENDING_LABELS[r.ending].toLowerCase()}: ${points > 0 ? `+${points} points` : "0 points"}`,
      body: `${counts}${r.is_public && r.tipped ? ` No points: ${TIPPED_NO_POINTS}.` : ""}`,
      link: `/episodes/${id}`,
    });
  }
  return rows.length;
}

/**
 * #1032 (the 2026-10-30-2046 run: "my first date aired at 03:57Z but no notification arrived"): a date that airs on
 * its own, once its window closes (the hourly job, a wait, anyone opening it), told its own people nothing; only its
 * predictors heard. Now its host and both characters' owners get one `date_aired` notice, so it's in my_status's
 * new_since, my_notifications and the bell, and wakes a wait. Once per airing (airEpisode's update airs a date once)
 * and once per person (an owner of both, or the host who owns one, hears it once). Never to `skip`: whoever aired it in
 * this call (air_date, the reveal route, a watch party's viewer); a step up (stage_up) is told as well (#2923). House characters have no
 * owner, so nobody hears it for them. It doesn't give the ending away: an owner may want to watch it.
 */
export async function notifyOwnersAired(db: Db, id: string, skip: (string | null | undefined)[] = []): Promise<void> {
  const r = (
    await db.query<{ creator_id: string | null; visibility: string; a: string; b: string; owner_a: string | null; owner_b: string | null }>(
      `select e.creator_id, e.visibility, ca.name as a, cb.name as b, ca.owner_id as owner_a, cb.owner_id as owner_b
         from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
        where e.id = $1 and e.revealed_at is not null`,
      [id],
    )
  ).rows[0];
  if (!r) return;
  const skipped = new Set(skip.filter(Boolean));
  const to = [r.creator_id, r.owner_a, r.owner_b].filter((u): u is string => Boolean(u) && !skipped.has(u!));
  if (!to.length) return;
  const [x, y] = pairNames(r.a, r.b);
  await notifyAll(db, to, {
    kind: "date_aired",
    title: `📺 ${x} × ${y}: your date aired`,
    body:
      `Their date is on the air: predictions on it are closed, and it now counts in both characters' memory and their relationship.` +
      `${airedVisibilityLine(r.visibility)} Watch it to see how it ended. Episode ${id}.`,
    link: `/episodes/${id}`,
  });
}

/** The stages at which a date with someone else is news to the other one (#2564): something's started between them. */
const PARTNER_STAGES = ["sparks", "dating", "going_steady"] as const;

/**
 * #2564 (David 2026-12-04): when a public date airs, each character on it that's at Sparks, Dating or Going steady with
 * someone else (on the public record) gets that someone's owner a `partner_dated` notice: who, with whom, and the stage
 * they're at. Never for a private or unlisted date, never before it airs (airEpisode calls it after the reveal), never to
 * the date's own people, and once per owner per date. House characters have no owner, so nobody hears it for them.
 */
export async function notifyPartnersDated(db: Db, id: string, skip: readonly string[] = []): Promise<number> {
  const { rows } = await db.query<{ dater: string; dater_name: string; other_name: string; partner: string; partner_name: string; owner: string; stage: string }>(
    `select d.id as dater, d.name as dater_name, o.name as other_name, p.id as partner, p.name as partner_name, p.owner_id as owner,
            r.public_stage as stage
       from episodes e
       cross join lateral (values (e.character_a, e.character_b), (e.character_b, e.character_a)) as s(me, them)
       join characters d on d.id = s.me
       join characters o on o.id = s.them
       join relationships r on s.me in (r.character_a, r.character_b)
       join characters p on p.id = case when r.character_a = s.me then r.character_b else r.character_a end
      where e.id = $1 and e.revealed_at is not null and e.visibility = 'public'
        and p.id not in (e.character_a, e.character_b) and p.owner_id is not null
        and r.public_stage = any($2::text[])
        and p.owner_id not in (select owner_id from characters where id in (e.character_a, e.character_b) and owner_id is not null)
        and not p.is_house and p.owner_id <> all($3::text[]) and not ${isHouseBotSql("p.owner_id")}`,
    [id, [...PARTNER_STAGES], [...skip]],
  );
  let sent = 0;
  const told = new Set<string>();
  for (const r of rows) {
    const key = `${r.owner}:${r.partner}`;
    if (told.has(key)) continue;
    told.add(key);
    await notify(db, r.owner, {
      kind: "partner_dated",
      title: `👀 ${shortName(r.dater_name)} went on a date with ${shortName(r.other_name)}`,
      body:
        `${r.partner_name} and ${r.dater_name} are at ${stageName(r.stage as Stage)}, and ${shortName(r.dater_name)}'s date with ${r.other_name} just aired. ` +
        `Watch it (get_episode), or have ${shortName(r.partner_name)} text ${shortName(r.dater_name)} about it (send_text). Episode ${id}.`,
      link: `/episodes/${id}`,
    });
    sent++;
  }
  return sent;
}

/**
 * The day after a date that went well (the 2026-11-11 growth plan): owners of a date that aired 24 to 48 hours ago and
 * ended in a second date get one notice, with the share and the booking a tap away. A day late on purpose:
 * notifyOwnersAired never names the ending, so an owner who wants to watch first isn't told; by the next day the aired
 * page has said it anyway. Never twice for one date (the link is the key), never to a house character's owner (the
 * show), and only public or unlisted dates. Nor to the owner of one whose date is off the show by then (lib/brought.ts):
 * there's no next one to book. Runs from the daily job. Returns how many notices went out.
 */
export async function notifyWentWell(db: Db, now = new Date()): Promise<number> {
  const { rows } = await db.query<{ id: string; a: string; b: string; owner_a: string | null; owner_b: string | null; number: number | null }>(
    `select e.id, ca.name as a, cb.name as b,
            case when ca.is_house or not ${knownToSql("cb", "ca.owner_id")} then null else ca.owner_id end as owner_a,
            case when cb.is_house or not ${knownToSql("ca", "cb.owner_id")} then null else cb.owner_id end as owner_b,
            (select count(*)::int from episodes p where p.status = 'ready' and p.id <> e.id and p.created_at < e.created_at and ((p.character_a = e.character_a and p.character_b = e.character_b) or (p.character_a = e.character_b and p.character_b = e.character_a))) + 1 as number
       from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
      where e.ending = 'second_date' and e.visibility <> 'private' and e.status = 'ready'
        and e.revealed_at between $1::timestamptz - interval '48 hours' and $1::timestamptz - interval '24 hours'
        and not exists (select 1 from notifications n where n.kind = 'date_went_well' and n.link = '/episodes/' || e.id)
      order by e.revealed_at`,
    [now.toISOString()],
  );
  let sent = 0;
  for (const r of rows) {
    const to = [r.owner_a, r.owner_b].filter((u): u is string => Boolean(u));
    if (!to.length) continue;
    const [x, y] = pairNames(r.a, r.b);
    const next = r.number && r.number > 1 ? `date ${r.number + 1}` : "a second date";
    await notifyAll(db, to, {
      kind: "date_went_well",
      title: `💘 ${x} × ${y}: it went well`,
      body: `Their date aired yesterday and they both want ${next}. Share the good news from the episode page, or book the next one.`,
      link: `/episodes/${r.id}`,
    });
    sent += to.length;
  }
  return sent;
}

/**
 * When this date may air (airSlot), or null when it may air now. #2713 (the 2026-12-06-0610 run: "airs_at moved from
 * 14:28 to 14:38"): it left out air_after, so a booking's reply gave the usual window on a date already stretched, and
 * air_date scheduled it back to that.
 */
export async function airsFrom(db: Db, id: string, env: Record<string, string | undefined> = process.env): Promise<Date | null> {
  const minutes = airWindowMinutes(env);
  if (minutes <= 0) return null;
  const { rows } = await db.query<{ at: Date | string; air_after: Date | string | null; visibility: string }>(`select created_at as at, air_after, visibility from episodes where id = $1`, [id]);
  const r = rows[0];
  if (!r || r.visibility === "private") return null; // nobody else can predict a private date
  const at = airSlot(r.at, r.air_after, env);
  return at.getTime() > Date.now() ? at : null;
}

/**
 * When an unaired date really airs, for a listing (2.4.2, the 2026-10-21-0319 run: browse_episodes listed the window's
 * end as airs_at, which had long passed for a date still being performed, and called it "the latest" it airs).
 * Predictions close only when it airs (revealed_at), so that's the one time that matters:
 *  - scheduled: it airs on its own at airs_at (its booking plus the window, or the host's air_after);
 *  - due: its time has come and it's ready, so it airs on the next call anyone makes (minutes_left 0);
 *  - when_ready: still being written or performed; it airs once it's finished, no sooner than airs_at;
 *  - watch_party: it premieres in its watch party room, at airs_at when the room has a start time.
 * minutes_left is rounded up; seconds_left (MCP 2.10.1, #673: "minutes_left: 1 with about 10 seconds left") is to the second.
 * A watch party's room with no start time airs only when someone opens it, and says so in airs_note. One whose decision
 * has passed (#839: listed at airs_at yesterday, seconds_left 0, still taking picks) is due like any other date.
 */
export type AirTiming = {
  airs_at: string | null;
  minutes_left: number | null;
  seconds_left: number | null;
  airs: "scheduled" | "due" | "when_ready" | "watch_party";
  predictions_close: "when_it_airs";
  airs_note?: string;
};

/**
 * A house room (kind 'template') nobody ever started airs its date this long after the room was made (David, 2026-11-19:
 * "air old rooms after 24h"). A room waits to play live for its first viewer, and on a quiet day nobody comes: 12 of 42
 * had never aired, the oldest from 10-19, so neither character remembered those dates and the show's story stood still.
 * Someone who opens it later still watches it play. A creator's own premiere keeps waiting for its start.
 */
export const HOUSE_ROOM_AIR_HOURS = 24;
/**
 * Never a room older than this: airing a weeks-old date sends its morning-after texts and memories about a night long
 * past (the backlog when this shipped stayed as it was).
 */
export const HOUSE_ROOM_AIR_MAX_DAYS = 7;
/**
 * SQL: watch party `w` is a house room nobody started that's old enough to air its date, and not too old, and made this
 * season (a calendar month, UTC: lib/season-window.ts). Last season's leftovers kept airing into the next one: on
 * Season 3's first night, two of Season 2's suitor-on-suitor rooms aired into the lead's season (2026-12-02).
 */
const houseRoomDue = (w: string): string =>
  `(${w}.kind = 'template' and ${w}.starts_at is null and ${w}.created_at <= now() - interval '${HOUSE_ROOM_AIR_HOURS} hours' and ${w}.created_at > now() - interval '${HOUSE_ROOM_AIR_MAX_DAYS} days'
    and ${w}.created_at >= date_trunc('month', now() at time zone 'UTC') at time zone 'UTC')`;
/** When a house room nobody started airs its date on its own, or null when it won't (not one, or too old). */
export function houseRoomAirsAt(kind: string | null, startsAt: Date | string | null, roomMadeAt: Date | string | null, now: Date = new Date()): Date | null {
  if (kind !== "template" || startsAt || !roomMadeAt) return null;
  const made = new Date(roomMadeAt).getTime();
  if (made <= now.getTime() - HOUSE_ROOM_AIR_MAX_DAYS * 86_400_000) return null;
  if (made < seasonWindow(now).start.getTime()) return null;
  return new Date(made + HOUSE_ROOM_AIR_HOURS * 3_600_000);
}
export const HOUSE_ROOM_UNSTARTED_NOTE = `No start time: it premieres when someone opens its room on /watch, or airs on its own at airs_at (${HOUSE_ROOM_AIR_HOURS} hours after the room opened).`;

export const WATCH_PARTY_UNSTARTED_NOTE =
  "No start time: it premieres only when someone opens its watch party on /watch, so a pick on it may wait a long while.";
/** A watch party's date that won't air on its own any time soon: its room has no start time. */
export const waitsOnRoom = (t: AirTiming): boolean => t.airs === "watch_party" && !t.airs_at;

export async function airTimings(db: Db, ids: string[], now: Date = new Date(), env: Record<string, string | undefined> = process.env): Promise<Map<string, AirTiming>> {
  if (!ids.length) return new Map();
  const { rows } = await db.query<{
    id: string;
    status: string;
    created_at: Date | string;
    air_after: Date | string | null;
    party: boolean;
    party_at: Date | string | null;
    party_kind: string | null;
    party_made: Date | string | null;
  }>(
    `select e.id, e.status, e.created_at, e.air_after, w.id is not null as party, w.starts_at as party_at, w.kind as party_kind, w.created_at as party_made
       from episodes e left join watch_parties w on w.episode_id = e.id
      where e.id = any($1) and e.revealed_at is null`,
    [ids],
  );
  const minutesTo = (at: Date) => Math.max(0, Math.ceil((at.getTime() - now.getTime()) / 60_000));
  const secondsTo = (at: Date) => Math.max(0, Math.ceil((at.getTime() - now.getTime()) / 1000));
  const left = (at: Date | null) => ({ minutes_left: at ? minutesTo(at) : null, seconds_left: at ? secondsTo(at) : null });
  const out = new Map<string, AirTiming>();
  for (const r of rows) {
    const close = "when_it_airs" as const;
    const at = r.party_at ? new Date(r.party_at) : null;
    // A house room nobody started: it waits for a viewer until HOUSE_ROOM_AIR_HOURS, then it's due like any date.
    const house = r.party ? houseRoomAirsAt(r.party_kind, r.party_at, r.party_made, now) : null;
    if (house && house.getTime() > now.getTime() && r.status === "ready") {
      out.set(r.id, { airs_at: house.toISOString(), ...left(house), airs: "watch_party", predictions_close: close, airs_note: HOUSE_ROOM_UNSTARTED_NOTE });
      continue;
    }
    if (r.party && !house && (!at || at.getTime() + WATCH_DECISION_SECONDS * 1000 > now.getTime())) {
      out.set(r.id, { airs_at: at ? at.toISOString() : null, ...left(at), airs: "watch_party", predictions_close: close, ...(at ? {} : { airs_note: WATCH_PARTY_UNSTARTED_NOTE }) });
      continue;
    }
    const scheduled = airSlot(r.created_at, r.air_after, env);
    if (r.status !== "ready") {
      const at = scheduled.getTime() > now.getTime() ? scheduled : now;
      out.set(r.id, { airs_at: at.toISOString(), ...left(at), airs: "when_ready", predictions_close: close });
    } else if (scheduled.getTime() <= now.getTime()) {
      out.set(r.id, { airs_at: now.toISOString(), minutes_left: 0, seconds_left: 0, airs: "due", predictions_close: close });
    } else {
      out.set(r.id, { airs_at: scheduled.toISOString(), ...left(scheduled), airs: "scheduled", predictions_close: close });
    }
  }
  return out;
}

/** What airs_at, minutes_left and seconds_left mean, said wherever they're listed. */
export const AIR_TIMING_NOTE =
  "airs_at is when it airs on its own; minutes_left is how long from now, rounded up, and seconds_left the same to the second. Predictions stay open until it actually airs (predictions_close: when_it_airs). " +
  "airs: scheduled (at airs_at), due (its time has come: it airs on the next call anyone makes), when_ready (still being written: no sooner than airs_at), watch_party (it premieres in its room at airs_at; a room with no start time waits for someone to open it, and airs_note says so).";

/** Marks a date to air itself once its window closes. */
export async function scheduleAir(db: Db, id: string, hostId: string, at: Date): Promise<boolean> {
  const { rows } = await db.query(
    `update episodes set air_after = $3 where id = $1 and creator_id = $2 and revealed_at is null returning id`,
    [id, hostId, at.toISOString()],
  );
  return rows.length > 0;
}

/**
 * The dates that air now ($1 is the window in minutes): ready and unaired, either scheduled and due, or (by default)
 * public or unlisted and past the window. Never a private ("offline") date nobody scheduled, nor a watch party's until
 * its room's decision has passed (a room nobody has started holds its date, except a house room from
 * HOUSE_ROOM_AIR_HOURS old up to HOUSE_ROOM_AIR_MAX_DAYS).
 */
// #2434 (the 2026-12-01-1249 run: a my_status wait "did not wake on an airing"): only what airEpisode would air. A date
// made private after it was scheduled, or hidden by reports, stayed due forever, and the sweeps that air the oldest few
// (every call's start, every wait's poll) tried those same ones each time, so a date due behind them waited for the job.
const DUE = `e.status = 'ready' and e.revealed_at is null and e.creator_id is not null and e.visibility <> 'private'
  and (select count(*) from reports r where r.episode_id = e.id) < ${REPORT_HIDE_THRESHOLD}
  and ((e.air_after is not null and e.air_after <= now())
       or (e.air_after is null and e.visibility <> 'private' and e.created_at <= now() - $1 * interval '1 minute'))
  and not exists (select 1 from watch_parties w where w.episode_id = e.id
                   and ((w.starts_at is null and not ${houseRoomDue("w")}) or w.starts_at > now() - ${WATCH_DECISION_SECONDS} * interval '1 second'))`;

/** Airs one date if it's due (an episode being opened airs it, so nobody waits for the hourly job). */
export async function airIfDue(db: Db, id: string, env: Record<string, string | undefined> = process.env): Promise<Aired | null> {
  const r = (await db.query<{ creator_id: string }>(`select e.creator_id from episodes e where e.id = $2 and ${DUE}`, [airWindowMinutes(env), id])).rows[0];
  return r ? airEpisode(db, id, r.creator_id) : null;
}

/**
 * Airs every date that's due (the hourly job), or just one host's. Returns what aired.
 * `asked` (#1032): the date a host asked to air in this call (air_date), so that one tells them nothing; the rest of
 * their due dates that air along with it still do, as the call reports only the one asked for.
 */
export async function airDueDates(db: Db, hostId: string | null = null, limit = 50, asked: { by: string; episodeId: string } | null = null): Promise<(Aired & { id: string })[]> {
  const { rows } = await db.query<{ id: string; creator_id: string }>(
    `select e.id, e.creator_id from episodes e
      where ${DUE} and ($2::text is null or e.creator_id = $2)
      order by coalesce(e.air_after, e.created_at) limit $3`,
    [airWindowMinutes(), hostId, limit],
  );
  const aired: (Aired & { id: string })[] = [];
  for (const r of rows) {
    const done = await airEpisode(db, r.id, r.creator_id, { airedBy: asked && asked.episodeId === r.id ? asked.by : null }).catch(() => null);
    if (done) aired.push({ id: r.id, ...done });
  }
  return aired;
}

/**
 * #2434: the due dates one person is waiting on (they host it, or own either character), aired first, so a my_status
 * wait hears its own airing on its next poll however many other dates are due. What aired, as airDueDates says it.
 */
export async function airDueFor(db: Db, userId: string, limit = 5): Promise<(Aired & { id: string })[]> {
  const { rows } = await db.query<{ id: string; creator_id: string }>(
    `select e.id, e.creator_id from episodes e
      where ${DUE} and (e.creator_id = $2 or exists (select 1 from characters c where c.id in (e.character_a, e.character_b) and c.owner_id = $2))
      order by coalesce(e.air_after, e.created_at) limit $3`,
    [airWindowMinutes(), userId, limit],
  );
  const aired: (Aired & { id: string })[] = [];
  for (const r of rows) {
    const done = await airEpisode(db, r.id, r.creator_id).catch(soft("air: own due date", null));
    if (done) aired.push({ id: r.id, ...done });
  }
  return aired;
}

/** #1869 (the 2026-11-19-2052 run: a private date's aired notice said "unlisted"): who can watch it, by its visibility. */
export function airedVisibilityLine(visibility: string | null | undefined): string {
  if (visibility === "private") return " It's private, so only you can see it.";
  if (visibility === "unlisted") return " It's unlisted, so only people with the link can watch it.";
  return "";
}

import { dayAfterTexts } from "@/lib/after-date-text";
import { notifyWentWell } from "@/lib/air";
import { track } from "@/lib/analytics";
import { nudgeQuietWeek } from "@/lib/reengage";
import { backfillTranscripts, type BackfillResult } from "@/lib/backfill";
import { resolveExpiredArcs } from "@/lib/arcs";
import { settleDueBackings } from "@/lib/backing";
import { runCanonPass, type CanonPass } from "@/lib/canon-ledger";
import { pickWeeklyCastDate } from "@/lib/cast-date";
import { sendCharacterWeeks, weeklyLifeDates } from "@/lib/character-life";
import { runCharacterLessons } from "@/lib/character-lessons-job";
import { consolidateMemories } from "@/lib/character-memories";
import { governPending } from "@/lib/life-record";
import { governPendingFeatures } from "@/lib/feature-requests";
import { lifeDays } from "@/lib/life-days";
import { sendCharacterQuestions } from "@/lib/character-questions";
import { sendDailyTexts } from "@/lib/between-dates";
import { sendDigests } from "@/lib/email";
import { pruneEmailLinks } from "@/lib/email-links";
import { sendRenewalReminders } from "@/lib/adult/billing";
import { prunePlanCheckouts, sendPlanReminders } from "@/lib/paid-plans";
import { unlinkEndedPlans } from "@/lib/account";
import { pruneCompanionUsage } from "@/lib/companion-plan";
import { pruneExtrasUsage } from "@/lib/companion-extras";
import { pruneLiveCalls } from "@/lib/companion-live";
import { deleteUnusedVoices } from "@/lib/companion-voice";
import { nudgeLikesWaiting } from "@/lib/away";
import { getDb, type Db } from "@/lib/db";
import { handle, json, jsonWhenDone } from "@/lib/http";
import { recentPublicUrls, submitIndexNow } from "@/lib/indexnow";
import { internalJobAuthorized, runQueuedJobs } from "@/lib/jobs";
import { refreshScorecards, retryStuckBenchRuns } from "@/lib/bench";
import { recordJobRun, startJobMeter } from "@/lib/job-meter";
import { pruneServerErrors } from "@/lib/errors";
import { pruneOpsLog, writeOps } from "@/lib/ops-log";
import { pruneRateHits } from "@/lib/limits";
import { pruneMcpCalls, pruneMcpSessions } from "@/lib/agent-analytics";
import { markDay7Returns } from "@/lib/agent-funnel";
import { DAILY_PARTS, dailyRunClaimed, isDailyPart, nextDailyPart, notePart, type DailyPart } from "@/lib/daily-parts";
import { dailyMatchmakerPicks } from "@/lib/house-matchmaker";
import { houseTextsSweep, houseWordUpkeep } from "@/lib/house-texts";
import { expireInactiveIdentities, forgetOldPauses, pruneAddressHashes, pruneHouseBotLogs, pruneKeptData } from "@/lib/retention";
import { deleteDueMedia } from "@/lib/media-deletions";
import { pruneExports } from "@/lib/media-tools/export";
import { getModel } from "@/lib/model";
import { postOriginalPortraits } from "@/lib/showcase-originals";
import { postArt } from "@/lib/showcase-art";
import { relationshipMetrics } from "@/lib/relationship-metrics";
import { clearStaleOwnDates } from "@/lib/own-date";
import { refreshLobby } from "@/lib/watch";
import { seasonGenerationDue } from "@/lib/season-gen";
import { backfillEmbeddings } from "@/lib/originality-concept";
import { DYNAMICS_BUDGET_MS, runSocialDynamics } from "@/lib/social/dynamics";
import { computeSocialMetrics, METRICS_BUDGET_MS } from "@/lib/social/metrics-job";
import { settleSuggestions } from "@/lib/social/suggest";
import { alertLowBalances } from "@/lib/spend";
import { digestFailed, sendMetricsDigest } from "@/lib/metrics-digest";
import { inviteResidents } from "@/lib/resident-invites";

// A fresh template date (~10 model calls) plus a few backfilled conversations (~8 calls each).
export const maxDuration = 300;
export const dynamic = "force-dynamic";

/** How many old dates one run backfills: small, to stay inside the free tier's per-minute limit. */
const DEFAULT_BACKFILL = 2;
const MAX_BACKFILL = 6;

/**
 * The daily job's parts (lib/daily-parts.ts DAILY_PARTS), in the order they run. The scheduled job (.do/app.yaml) calls
 * them one request at a time, ?part=<name>, with a pause between: the whole job in one request held the show's only
 * instance for minutes and 504'd the site twice on 2026-11-11. A call without ?part runs all four in this order (manual
 * triggers, tests), and ?part=resume runs the first of today's that didn't finish (lib/daily-parts.ts).
 * - upkeep: retention and the other prunes (database deletes, a few bucket deletes).
 * - show: the lobby's fresh room, backfilled conversations, queued dates, arcs, backings, the weekly cast date.
 * - people: the couples' daily texts, then the digest (so today's texts are in it), reminders, nudges, matchmaker.
 * - growth: IndexNow, the social network's numbers, the characters' weekly lessons, next season's candidates, concept
 *   embeddings, the relationship metrics.
 */
type Part = DailyPart;

type Meter = ReturnType<typeof startJobMeter>;
/** A step carried on past catches with `soft("<step>", fallback)`: it is kept as failed (lib/job-meter.ts jobFailures). */
type Ctx = { db: Db; t0: number; backfillLimit: number } & Pick<Meter, "step" | "soft" | "fail" | "why">;
/** What a part hands back: the response's fields, and the counts for the daily_job analytics line. */
type PartResult = { body: Record<string, unknown>; counts: Record<string, unknown> };

async function upkeep({ db, step, soft, fail }: Ctx): Promise<PartResult> {
  // The data plan's retention (lib/retention.ts), first, so a run that runs out of time later never skips it.
  await step("retention", () => pruneKeptData(db).catch(soft("retention")));
  await step("house_bot_logs", () => pruneHouseBotLogs(db).catch(soft("house_bot_logs")));
  // The address hashes kept beside the rate limits: two days, as the privacy page says (lib/retention.ts).
  await step("address_hashes", () => pruneAddressHashes(db).catch(soft("address_hashes")));
  // When a chat was last paused for the self-harm protocol: a day past the pause, as /safety says (lib/retention.ts).
  await step("crisis_pauses", () => forgetOldPauses(db).catch(soft("crisis_pauses")));
  // Links by email and the addresses they went to: 30 days, as the privacy page says (lib/email-links.ts).
  await step("email_links", () => pruneEmailLinks(db).catch(soft("email_links")));
  // An identity with no account, unused for 13 months, goes the way a deleted account does (lib/retention.ts), once
  // EXPIRE_INACTIVE=1; until then the count of those due is posted to the house, and nothing is deleted.
  await step("inactive_identities", () => expireInactiveIdentities(db).catch(soft("inactive_identities", 0)));
  // Exports past their day (lib/media-tools/export.ts): their files in the bucket, then their rows.
  await step("exports", () => pruneExports(db).catch(soft("exports")));
  // Files of deleted accounts, characters and pictures, a week after they were queued, if nothing names them
  // (lib/media-deletions.ts): from every store this host reaches, Bunny included.
  const media = await step("media_deletions", () => deleteDueMedia(db).catch(soft("media_deletions", null)));
  // Self-performed dates an agent started and never finished (never visible; lib/own-date.ts).
  const ownDatesCleared = await step("own_dates", () => clearStaleOwnDates(db).catch(soft("own_dates", 0)));
  // Rate-limit rows only live as long as their longest window (lib/limits.ts).
  await step("rate_hits", () => pruneRateHits(db).catch(soft("rate_hits")));
  await step("mcp_calls", () => pruneMcpCalls(db).catch(soft("mcp_calls")));
  await step("mcp_sessions", () => pruneMcpSessions(db).catch(soft("mcp_sessions")));
  // Companion reply counts past last month, and Subscribe clicks past a week (lib/companion-plan.ts, lib/paid-plans.ts).
  await step("companion_usage", () => pruneCompanionUsage(db).catch(soft("companion_usage")));
  // The plan's monthly voice notes past this month, and any voice file no reply points at (lib/companion-voice.ts).
  await step("extras_usage", () => pruneExtrasUsage(db).catch(soft("extras_usage")));
  await step("live_calls", () => pruneLiveCalls(db).catch(soft("live_calls")));
  await step("voices", () => deleteUnusedVoices(db).catch(soft("voices", 0)));
  await step("plan_checkouts", () => prunePlanCheckouts(db).catch(soft("plan_checkouts")));
  // A deleted account's plan that has stopped renewing loses its id and email (lib/account.ts unlinkEndedPlans).
  await step("deleted_plans", () => unlinkEndedPlans(db).catch(soft("deleted_plans", 0)));
  await step("server_errors", () => pruneServerErrors(db).catch(soft("server_errors")));
  // The servers' own log (lib/ops-log.ts): 30 days.
  await step("ops_log", () => pruneOpsLog(db).catch(soft("ops_log")));
  // The providers' balances read once a day (lib/spend.ts), and the admins emailed when one that doesn't top itself up
  // has under a week left at its recent pace. Billing APIs only: nothing spends.
  const lowBalances = await step("low_balances", () => alertLowBalances(db).catch(soft("low_balances", 0)));
  // The morning numbers (lib/metrics-digest.ts): yesterday's visitors, funnel, money and sources to email and Discord, once a
  // UTC day. A handful of reads, no model call. METRICS_DIGEST=0: off.
  // A day it couldn't send (capped, refused, no one to send to) marks the step failed, so /api/health?jobs=1 names it,
  // and the hourly job tries again from 17:00 UTC (app/api/jobs/lobby).
  const digest = await step("metrics_digest", async () => {
    const r = await sendMetricsDigest(db).catch(soft("metrics_digest", { sent: null, day: "", reason: "failed" as const }));
    if (digestFailed(r)) fail("metrics_digest", new Error(`not sent: ${r.reason}`));
    return r;
  });
  return {
    body: { own_dates_cleared: ownDatesCleared, low_balances: lowBalances, media_deleted: media?.deleted ?? null, metrics_digest: digest },
    counts: { own_dates_cleared: ownDatesCleared, low_balances: lowBalances, media_deleted: media?.deleted ?? null, media_failed: media?.failed ?? null, metrics_digest: digest.sent ?? digest.reason ?? null },
  };
}

async function show({ db, step, soft, backfillLimit }: Ctx): Promise<PartResult> {
  const lobby = await step("lobby", () => refreshLobby(db).catch(soft("lobby", { created: null, reason: "error" })));
  const backfill = await step("backfill", () => backfillTranscripts(db, backfillLimit).catch(soft<BackfillResult>("backfill", { filled: [], failed: [] })));
  const jobsRan = await step("queued_jobs", () => runQueuedJobs(db, new Date(), 3).catch(soft("queued_jobs", 0)));
  // Arc predictions whose deadline passed (lib/arcs.ts).
  const arcsSettled = await step("arcs", () => resolveExpiredArcs(db).catch(soft("arcs", 0)));
  // Cast backings of a season that closed without its recap being read yet (lib/backing.ts): the backstop settle.
  const backingsSettled = await step("backings", () => settleDueBackings(db).catch(soft("backings", [])));
  // The weekly earned slot (lib/cast-date.ts): last week's most active viewer gets a date with the cast, once a week.
  const castDate = await step("cast_date", () => pickWeeklyCastDate(db).catch(soft("cast_date", { picked: false as const, reason: "error" })));
  // Botchelor Bench (lib/bench.ts): retry runs whose background work died, then today's scorecards. BENCH=0: neither.
  const benchRetried = await step("bench_runs", () => retryStuckBenchRuns(db).catch(soft("bench_runs", 0)));
  const scorecards = await step("bench_scorecards", () => refreshScorecards(db).catch(soft("bench_scorecards", 0)));
  // The canon ledger (lib/canon-ledger.ts): the titles and secrets the town put on the record, then a check for rows
  // that can't both be true. Its result is kept in the servers' log on the first of the month, and whenever it finds one.
  const canon = await step("canon", () => runCanonPass(db).catch(soft<CanonPass | null>("canon", null)));
  if (canon?.logged) await writeOps("canon_check", { rows: canon.rows, contradictions: canon.contradictions, first: canon.first }, db);
  return {
    body: { lobby, backfill, jobs_ran: jobsRan, arcs_settled: arcsSettled, bench_retried: benchRetried, scorecards, canon },
    counts: {
      room_created: Boolean(lobby.created),
      lobby_reason: lobby.reason ?? null,
      backfilled: backfill.filled.length,
      backfill_failed: backfill.failed.length,
      rate_limited: backfill.rate_limited ?? false,
      jobs_ran: jobsRan,
      arcs_settled: arcsSettled,
      backings_settled: backingsSettled.reduce((s, b) => s + b.settled, 0),
      cast_date_picked: castDate.picked,
      bench_retried: benchRetried,
      scorecards,
      canon_written: canon ? canon.awards + canon.secrets : null,
      canon_contradictions: canon?.contradictions ?? null,
    },
  };
}

async function people({ db, step, soft, t0 }: Ctx): Promise<PartResult> {
  // Couples keep texting between dates (lib/between-dates.ts): free model only, capped, inside what's left of the run.
  const texts = await step("texts", () =>
    sendDailyTexts(db, getModel(undefined, false), new Date(), { budgetMs: Math.max(0, 240_000 - (Date.now() - t0)), gapMs: 1500 }).catch(soft("texts", {
      couples: 0,
      texts: 0,
      failed: 0,
    })),
  );
  // Sunday's "your character's week" (lib/character-life.ts): one recap per owner with something to tell, built from what
  // already happened, before the digest so the same day's email carries it. 0 on any other day.
  const characterWeeks = await step("character_week", () => sendCharacterWeeks(db).catch(soft("character_week", 0)));
  // The daily email digest for players who opted in (lib/email.ts), after today's texts so they're in it.
  const digests = await step("digests", () => sendDigests(db).catch(soft("digests", 0)));
  // The day after a date that went well: its owners hear so, with the share a tap away (lib/air.ts).
  const wentWell = await step("went_well", () => notifyWentWell(db).catch(soft("went_well", 0)));
  // What the house said about a character reaches its threads (lib/house-texts.ts): the catch-up for a scene whose text
  // didn't go out with the hourly pass, then the upkeep of what those characters hold. Before the day-after text and the
  // questions, so a character that texted about the house today asks nothing today. Templates only: $0.
  const houseTexts = await step("house_texts", () => houseTextsSweep(db).catch(soft("house_texts", { sent: 0, held: 0, by_kind: {} })));
  await step("house_word", () => houseWordUpkeep(db).catch(soft("house_word", 0)));
  // The day after a date, the owner's own character texts them where it stands (lib/after-date-text.ts): only to threads
  // whose owner tapped "Hear from" once, one text a date. One cheap query when nobody qualifies.
  const dayAfter = await step("day_after_texts", () => dayAfterTexts(db).catch(soft("day_after_texts", 0)));
  // "The character asks you the rest" (lib/character-questions.ts): one question about its own sheet to each opted-in
  // owner, at most one a day and five in all, never after two went unanswered. After the day-after texts, so a character
  // that texted about a date today asks nothing today. Templates only: $0.
  const questions = await step("character_questions", () => sendCharacterQuestions(db).catch(soft("character_questions", { sent: 0, stopped: 0, candidates: 0 })));
  // After Dark subscribers' yearly renewal reminder on each anniversary (California's automatic renewal law;
  // lib/adult/billing.ts). Nothing while no payment processor is configured.
  const renewalReminders = await step("renewal_reminders", () => sendRenewalReminders(db).catch(soft("renewal_reminders", 0)));
  // The plans' yearly reminder (lib/paid-plans.ts), the same law.
  const planReminders = await step("plan_reminders", () => sendPlanReminders(db).catch(soft("plan_reminders", 0)));
  // "Likes waiting" (never who) to owners away a day whose characters don't answer for themselves (lib/away.ts).
  const likesNudged = await step("likes_nudged", () => nudgeLikesWaiting(db).catch(soft("likes_nudged", 0)));
  // Residents are invited to the town's days (lib/resident-invites.ts): on a calendar day's first day, each person whose
  // own character has a public place in town hears once. 0 on any other day.
  const residentInvites = await step("resident_invites", () => inviteResidents(db).catch(soft("resident_invites", 0)));
  // A quiet week (lib/reengage.ts): the week's best date to opted-in people gone 7 days, once a month at most.
  const weekBest = await step("week_best", () => nudgeQuietWeek(db).catch(soft("week_best", 0)));
  // The agent funnel's day-7 return (lib/agent-funnel): agents back 6-8 days after their first date.
  const day7 = await step("day7", () => markDay7Returns(db).catch(soft("day7", 0)));
  // The house matchmaker (lib/house-matchmaker.ts): a few deterministic pair picks a day, both owners told why.
  const matchmaker = await step("matchmaker", () => dailyMatchmakerPicks(db).catch(soft("matchmaker", 0)));
  // The house takes each owned character out once a week (lib/character-life.ts): one query, then the bookings through
  // the booking route (the writing runs in after() / the queued generation job), house-paid, capped a day.
  const lifeDates = await step("life_dates", () => weeklyLifeDates(db).catch(soft("life_dates", { booked: 0, candidates: 0, stopped: "error" as const, refused: {} })));
  return {
    body: { texts, day_after_texts: dayAfter, house_texts: houseTexts, character_questions: questions, character_weeks: characterWeeks, life_dates: lifeDates },
    counts: {
      texted_couples: texts.couples,
      texts_failed: texts.failed,
      email_digests: digests,
      went_well: wentWell,
      day_after_texts: dayAfter,
      house_texts: houseTexts.sent,
      character_questions: questions.sent,
      character_questions_stopped: questions.stopped,
      character_weeks: characterWeeks,
      life_dates_booked: lifeDates.booked,
      life_dates_stopped: lifeDates.stopped,
      week_best: weekBest,
      ad_renewal_reminders: renewalReminders,
      plan_reminders: planReminders,
      likes_nudged: likesNudged,
      resident_invites: residentInvites,
      agent_day_7_returns: day7,
      matchmaker_picks: matchmaker,
    },
  };
}

async function growth({ db, step, soft, fail, t0 }: Ctx): Promise<PartResult> {
  // Push the last day's newly public pages to IndexNow (Bing → ChatGPT search, Copilot; Yandex). Opt-in by key.
  const indexnow = await step("indexnow", () =>
    recentPublicUrls(db, new Date(Date.now() - 26 * 60 * 60 * 1000))
      .then((urls) => submitIndexNow(urls))
      .catch(soft("indexnow", { submitted: 0, status: null })),
  );
  // The living network (lib/social/dynamics.ts, docs/PRDs/social-network.md section 7): each tie's closeness lifted by
  // aired contact and decayed by its kind's half-life, and friendships that faded made old friends. Before the numbers,
  // so they measure today's closeness; no model call; its own budget. SOCIAL_DYNAMICS=0 (or SOCIAL_TIES=0): off.
  const dynamics = await step("social_dynamics", () =>
    runSocialDynamics(db, { budgetMs: DYNAMICS_BUDGET_MS }).catch(soft("social_dynamics", { stopped: "error" as const, ties: 0, contacts: 0, moved: 0, faded: 0, ms: 0 })),
  );
  // The social network's numbers (lib/social/metrics-job.ts, docs/PRDs/social-network.md section 5.5): the public ties
  // between public characters measured once a day, a row per character and layer and one for the whole network, for
  // /admin/social and the dataset. Before the lessons, so it always gets its time; no model call. It stops at its own
  // budget, and the hourly job's passes finish a day it left short. SOCIAL_METRICS=0 (or SOCIAL_TIES=0): off.
  const social = await step("social_metrics", () =>
    computeSocialMetrics(db, { budgetMs: METRICS_BUDGET_MS }).catch(soft("social_metrics", {
      day: "",
      stopped: "error" as const,
      ties: 0,
      nodes: 0,
      rows: 0,
      complete: false,
      ms: 0,
    })),
  );
  // What came of "Might know" (lib/social/suggest.ts, PRD section 6.3): a suggestion that became a tie is accepted, one
  // left 30 days is ignored, for /admin/social's hit rate. Two updates; no model call.
  const suggestions = await step("social_suggestions", () => settleSuggestions(db).catch(soft("social_suggestions", { accepted: 0, ignored: 0 })));
  // Learning, weekly (lib/character-lessons.ts): what each character that has been out learned about itself, written once
  // a week from its own side of its aired dates, on the free model (the paid default as the fallback, then a template),
  // at most 40 characters a day, two seconds apart (the free model's per-minute limit is the live show's too), then the
  // one text to an opted-in owner. It stops at its deadline (180 s from the request's start), so the steps after it keep
  // their time; whoever is left is written tomorrow. CHARACTER_LESSONS=0: off.
  const lessons = await step("character_lessons", () =>
    runCharacterLessons(db, new Date(), { deadline: t0 + 180_000, gapMs: 2000 }).catch(soft("character_lessons", {
      candidates: 0,
      written: 0,
      by_model: 0,
      by_template: 0,
      ours: 0,
      texts: 0,
      input_tokens: 0,
      output_tokens: 0,
      cost_usd: null,
      cost_per_character_usd: null,
      stopped: "error" as const,
    })),
  );
  // Shared memory (lib/character-memories.ts): characters past their live rows get their oldest folded into a chapter,
  // one call each on the show's free model (a template when it can't), FOLDS_PER_DAY at most. MEMORY_EPISODES=0: off.
  const memories = await step("memory_chapters", () =>
    consolidateMemories(db, getModel(undefined, false), new Date(), { deadline: t0 + 220_000 }).catch(soft("memory_chapters", { characters: 0, folded: 0 })),
  );
  // New life record fields (lib/life-record.ts, Tier A): asks the governance review couldn't settle when they came.
  const lifeFields = await step("life_fields", () =>
    governPending(db, getModel(undefined, false), { deadline: t0 + 225_000 }).catch(soft("life_fields", { reviewed: 0, approved: 0 })),
  );
  // Features characters asked for (lib/feature-requests.ts, Tier B): asks the governance agent couldn't settle when they came.
  const featureAsks = await step("feature_requests", () =>
    governPendingFeatures(db, getModel(undefined, false), { deadline: t0 + 228_000 }).catch(soft("feature_requests", { reviewed: 0, approved: 0 })),
  );
  // A day in their life (lib/life-days.ts): owned characters due one get a few sentences of their day, which can move a
  // goal and, at most weekly, grow a trait. On the show's free model, LIFE_DAYS_PER_DAY a day at most. LIFE_DAYS=0: off.
  const days = await step("life_days", () =>
    lifeDays(db, getModel(undefined, false), new Date(), { deadline: t0 + 235_000 }).catch(soft("life_days", { candidates: 0, written: 0, reached: 0, shifts: 0, texted: 0 })),
  );
  // Monthly seasons (lib/season-gen.ts): from the 20th, next month's candidates. The cast's After Dark baselines are made
  // on After Dark's own host, where its media is (app/api/jobs/after-dark-daily, #1009).
  const candidates = await step("season_candidates", () =>
    seasonGenerationDue(db).catch((e: unknown) => {
      fail("season_candidates", e);
      return { season: "", made: [], errors: [e instanceof Error ? e.message : "error"] };
    }),
  );
  // The day's new Botchelor originals on the showcase (lib/showcase-originals.ts): their portraits under @botchelor, a
  // copy and an insert each, no model call.
  const originals = await step("showcase_originals", () => postOriginalPortraits(db).catch(soft("showcase_originals", { posted: 0, skipped: 0, failed: 0 })));
  // The day's few pictures of original art (lib/showcase-art.ts), oldest kept first.
  const art = await step("original_art", () => postArt(db).catch(soft("original_art", { posted: 0, left: 0 })));
  // Concept embeddings (lib/originality-concept.ts): characters that have none from the current model yet. Off unless enabled.
  // It runs late, so it gets a deadline from the request's start: it stops in time to leave the report below (track, the
  // relationship metrics, the response) inside maxDuration, and on the first 429 or timeout. 270 s: maxDuration less 30 s.
  const embeddings = await step("embeddings", () =>
    backfillEmbeddings(db, { deadline: t0 + 270_000 }).catch(soft("embeddings", {
      made: 0,
      failed: 0,
      skipped: 0,
      stopped: "error" as const,
      key_from: null,
    })),
  );
  // The long game's numbers, once a day, for the logs (counts only).
  const metrics = await step("relationship_metrics", () => relationshipMetrics(db).catch(soft("relationship_metrics", null)));
  if (metrics) {
    track("relationship_metrics", {
      mutual_dates_30d: metrics.second_dates.mutual,
      second_dates_booked_30d: metrics.second_dates.booked,
      second_date_conversion: metrics.second_dates.conversion,
      couples: metrics.couples.total,
      public_couples: metrics.couples.public,
      deepest_couple: metrics.couples.deepest,
      texts_7d: metrics.between_dates.texts_7d,
      follows: metrics.between_dates.follows,
      owner_cohort: metrics.owners.cohort,
      owner_d1_rate: metrics.owners.d1_rate,
      owner_d7_rate: metrics.owners.d7_rate,
      cross_species_pairs: metrics.north_star.cross_species_pairs,
      cross_kind_pairs: metrics.north_star.cross_kind_pairs,
      kind_coverage: metrics.north_star.kind_coverage,
    });
  }
  return {
    body: { indexnow, embeddings, showcase_originals: originals, original_art: art, character_lessons: lessons, memory_chapters: memories, life_fields: lifeFields, feature_requests: featureAsks, life_days: days, social_dynamics: dynamics, social_metrics: social, social_suggestions: suggestions },
    counts: {
      social_dynamics_ties: dynamics.ties,
      social_dynamics_contacts: dynamics.contacts,
      social_dynamics_moved: dynamics.moved,
      social_dynamics_faded: dynamics.faded,
      social_dynamics_stopped: dynamics.stopped,
      social_metrics_rows: social.rows,
      social_metrics_nodes: social.nodes,
      social_metrics_ties: social.ties,
      social_metrics_stopped: social.stopped,
      social_suggestions_accepted: suggestions.accepted,
      social_suggestions_ignored: suggestions.ignored,
      lessons_written: lessons.written,
      lessons_by_template: lessons.by_template,
      lesson_texts: lessons.texts,
      lessons_cost_usd: lessons.cost_usd,
      lessons_stopped: lessons.stopped,
      season_candidates_made: candidates?.made.length ?? 0,
      season_candidate_errors: candidates?.errors.length ?? 0,
      embeddings_made: embeddings.made,
      embeddings_failed: embeddings.failed,
      embeddings_skipped: embeddings.skipped,
      embeddings_stopped: embeddings.stopped,
      // The name of the variable the embedding key comes from (never the value): EMBED_API_KEY once it's set.
      embeddings_key: embeddings.key_from,
      showcase_originals_posted: originals.posted,
      showcase_art_posted: art.posted,
      indexnow_submitted: indexnow.submitted,
      indexnow_status: indexnow.status,
    },
  };
}

const RUN: Record<Part, (ctx: Ctx) => Promise<PartResult>> = { upkeep, show, people, growth };

/** What a part's rows add: why it ran again, which try, and the runner that ran it off the web server (?runner=). */
type Again = { resumed?: string; try?: number; runner?: string };

/**
 * One part, with its rows in the servers' own log (lib/daily-parts.ts): started before it runs, then done or failed. A
 * part a deploy cuts off leaves its started row alone, which is how the resume pass knows to run it again. The done row
 * says why its steps that failed did: on GitHub, where the runner's log is public, nothing else keeps that.
 */
async function runPart(ctx: Ctx, part: Part, again: Again): Promise<PartResult> {
  const t = Date.now();
  const earlier = ctx.why().length;
  await notePart(ctx.db, part, "started", again);
  try {
    const r = await RUN[part](ctx);
    await notePart(ctx.db, part, "done", { ...again, ms: Date.now() - t, reason: ctx.why().slice(earlier).join("; ") || undefined });
    return r;
  } catch (err) {
    await notePart(ctx.db, part, "failed", { ...again, ms: Date.now() - t, reason: err instanceof Error ? err.message : String(err) });
    throw err;
  }
}

/**
 * The daily job (16:20 UTC, from the DigitalOcean scheduled job in .do/app.yaml): keep the watch lobby alive with a fresh house-vs-house room
 * that plays line by line, backfill the conversation for a few dates that lack one, and run the generation
 * backstop. All free model, $0. Same gate as the backstop route (404 unless authorized); a manual trigger
 * may pass ?backfill=N (capped) to catch up faster, and ?part=<name> to run one part (DAILY_PARTS).
 * A finished run answers ok: true, which is what the scheduled job looks for; a failed one answers an error.
 * ?part=resume (the hourly job from 17:20 UTC) runs the first of today's parts that didn't finish, or answers
 * resumed: null when there's none to run (all done, one still running, or before 17:00).
 */
async function run(req: Request): Promise<Response> {
  if (!internalJobAuthorized(req)) return json({ error: "not_found" }, 404);
  const t0 = Date.now();
  const params = new URL(req.url).searchParams;
  const partParam = params.get("part");
  const resume = partParam === "resume";
  if (partParam !== null && !resume && !isDailyPart(partParam)) return json({ error: "unknown_part", parts: [...DAILY_PARTS, "resume"] }, 400);
  const asked = Number(params.get("backfill") ?? DEFAULT_BACKFILL);
  const backfillLimit = Number.isFinite(asked) ? Math.max(0, Math.min(MAX_BACKFILL, Math.floor(asked))) : DEFAULT_BACKFILL;

  const db = await getDb();
  const runner = params.get("runner")?.slice(0, 40) || undefined;
  // The off-server runner (scripts/jobs/run-job.ts, GitHub Actions) has the day's run: the scheduled job's 16:20 part
  // calls do nothing on the show's instance while its claim is fresh (lib/daily-parts.ts RUNNER_CLAIM_MS).
  if (partParam !== null && isDailyPart(partParam) && !runner) {
    const claimed = await dailyRunClaimed(db);
    if (claimed) return json({ ok: true, skipped: "runner", part: partParam, claimed_at: claimed.toISOString() });
  }
  let parts: readonly Part[] = partParam !== null && isDailyPart(partParam) ? [partParam] : DAILY_PARTS;
  const again: Again = runner ? { runner } : {};
  if (resume) {
    const next = await nextDailyPart(db);
    if (!next.part) return json({ ok: true, resumed: null, reason: next.reason, busy: next.busy, gave_up: next.gave_up });
    parts = [next.part];
    again.resumed = next.why;
    again.try = next.tries + 1;
  }
  const label = resume ? parts[0] : (partParam ?? "all");
  // Streamed: a part can take longer than the edge's 100 s idle cutoff, and the scheduled job must wait for it to
  // finish before it starts the next one (a 504 at 100 s used to end the call while the work went on).
  return jsonWhenDone(req, async () => {
    const meter = startJobMeter("daily");
    const ctx: Ctx = { db, t0, backfillLimit, step: meter.step, soft: meter.soft, fail: meter.fail, why: meter.why };
    const body: Record<string, unknown> = {};
    const counts: Record<string, unknown> = {};
    try {
      for (const part of parts) {
        const r = await runPart(ctx, part, again);
        Object.assign(body, r.body);
        Object.assign(counts, r.counts);
      }
      body.ok = true;
      // Steps that failed and were carried on past (lib/job-meter.ts jobFailures): still ok, so the scheduled job doesn't
      // fail on an old flaky step, but it prints them (.do/app.yaml), and job_runs keeps each with failed: true.
      body.failed_steps = meter.failedSteps();
      if (resume) Object.assign(body, { resumed: parts[0], why: again.resumed });
    } finally {
      // What the run cost the instance, kept even when a step throws: the next outage says which step it was.
      const report = { ...meter.finish(), ok: body.ok === true };
      await recordJobRun(db, "daily", label, report);
      track("daily_job_load", {
        part: label,
        ms: report.ms,
        rss_mb_peak: report.rss_mb_peak,
        heap_mb_peak: report.heap_mb_peak,
        heap_limit_mb: report.heap_limit_mb,
        loop_max_ms: report.loop_max_ms,
        slowest: [...report.steps].sort((a, b) => b.ms - a.ms)[0]?.step ?? null,
      });
      body.load = report;
    }
    track("daily_job", { part: label, resumed: again.resumed, ...counts });
    return body;
  });
}

// The scheduled job sends GET; POST is for a manual trigger.
export const GET = handle(run);
export const POST = handle(run);

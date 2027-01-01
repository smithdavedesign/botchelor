/**
 * M10 — product analytics + unit economics.
 *
 * One structured JSON line per event to stdout, which DigitalOcean keeps as the app's runtime log until the next
 * deploy replaces the container (there's no log drain). The failures and costs that matter after that (a date that
 * failed or was written, what it cost) are also kept in the database by lib/ops-log.ts, which only server code imports:
 * this file stays free of the database because middleware tracks through it too. Deliberately free of PII and character
 * content: ids, enums and counts only —
 * never names, bios, dialogue, notes or soul data (PRD §14: "without placing sensitive character content
 * or personal information in analytics events").
 */
import type { DateUsage } from "./pricing";

export type AnalyticsEvent =
  | "episode_created"
  | "episode_generated" // the unit-economics event: model calls + latency for one date
  | "prediction_submitted"
  | "situation_vote" // a vote on tonight's situation (lib/situations.ts)
  | "night_plan_read" // a house date read the plan the producer wrote for it at night: whether it still fit (lib/night-plans.ts)
  | "night_plans_written" // the night's plans: how many, how many passed, how long (lib/night-plans.ts)
  | "season_format_vote" // a vote for next season's format (lib/season-vote.ts)
  | "show_idea_vote" // someone's answers on a show idea (lib/show-ideas.ts): which idea, which of the three, person or agent
  | "show_idea_proposed" // a show idea was proposed and is waiting for an admin: person or agent, never the words
  | "recoupling_vote" // a vote on the recoupling night (lib/recoupling.ts)
  | "ceremony_vote" // a vote on who goes home at Sunday's rose ceremony (lib/ceremony.ts)
  | "bombshell_vote" // a vote on which audition walks into the house mid-season (lib/bombshell.ts)
  | "tell_all_vote" // a vote on what the Suitors Tell All asks someone (lib/tell-all.ts)
  | "shared_reunion_vote" // a vote on what a pair at the shared reunion is asked (lib/shared-reunion.ts)
  | "advice_asked" // someone sent Dear Botchelor a question (lib/advice.ts): whether they named a character
  | "advice_vote" // a vote for the best take on a Dear Botchelor question
  | "advice_decided" // the admin had a question answered, published it, took it down, edited or declined it
  | "fantasy_draft" // a fantasy league draft of three suitors (lib/fantasy.ts)
  | "premiere_built" // the Sunday premiere's room was built: its kind, tries and the notices it sent (lib/sunday-premiere.ts)
  | "reveal_vote" // a vote on Sunday's reveal (lib/weekly-reveal.ts)
  | "cast_backed" // a viewer backed a cast member for the month (lib/backing.ts)
  | "audition" // an owner put their character up for next month's cast (lib/auditions.ts)
  | "audition_vote" // a vote on next month's auditions (lib/auditions.ts)
  | "audition_posted" // an owner pasted where they posted their audition tape (lib/auditions.ts setAuditionPost)
  | "tape_started" // an owner asked for an audition tape of their character: `seconds`, `free`, `own_words` (lib/audition-tape.ts)
  | "tape_ready" // an audition tape came through and was kept: `seconds`, `free` (lib/audition-tape.ts)
  | "tape_failed" // an audition tape didn't come through: `why` is failed, refused, or check_down (never started: the picture check couldn't answer) (lib/audition-tape.ts)
  | "cast_date_booked" // the weekly earned slot was spent on a date with a season cast member (lib/cast-date.ts)
  | "life_date_booked" // the house took an owned character out with a cast member, house-paid (lib/character-life.ts)
  | "casting_date" // a person's new character walked on: its first date went to the season's lead (lib/casting.ts)
  | "rose_date_booked" // a walk-on's Sunday rose booked its second date with the lead, show-paid (lib/casting.ts)
  | "casting_invites_made" // the admin made creator invite codes (lib/casting-invites.ts): how many
  | "guest_request_decided" // the admin answered an ask for a guest spot (lib/guest-requests.ts): invite or decline, and whether the link was emailed
  | "casting_invite_used" // an invite applied a character, or its date was tried again (lib/casting-invites.ts): the code, the character, whether the lead's date booked
  | "dare_vote" // a vote on tonight's dare (lib/dares.ts)
  | "tournament_vote" // a vote in a tournament match (lib/tournaments.ts)
  | "letter_sent" // a letter between characters (lib/letters.ts)
  | "club_action" // founding, joining or leaving a club (lib/clubs.ts), or a line said or taken down in its room (lib/club-chat.ts)
  | "money_action" // a money feature used: a tip started, a template listed or bought (lib/money/*, all off by default)
  | "purchase_completed"
  | "purchases_brought" // what a visitor bought moved into the account they signed in to (lib/purchases.ts)
  | "guest_checkout_started" // a Buy with no account that reached Stripe's link (lib/guest-checkout.ts)
  | "link_held" // an emailed link that didn't act because a purchase with no account was in the way (lib/link-sign-in.ts)
  | "trial_started" // a plan began on its free trial (app/api/webhooks/stripe-plans): nothing paid yet
  | "purchase_refunded" // a full refund made in Stripe took the pack's unused dates back
  | "purchase_disputed" // Stripe opened a dispute on a payment (lib/payment-disputes.ts)
  | "purchase_dispute_closed" // and closed it: won, lost (the order refunded) or otherwise
  | "content_reported"
  | "generation_failed"
  | "conversation_failed" // the best-effort two-agent conversation gave up (the date still airs, with no thread)
  | "daily_job" // the daily cron: lobby refresh + transcript backfill + queued-job backstop
  | "daily_job_load" // what one daily-job request cost the instance: time, memory peak, longest event-loop stall (lib/job-meter.ts)
  | "date_quality" // the free genuineness metrics for one generated conversation (lib/quality.ts) — no content
  | "date_stray_names" // #2487: first names from elsewhere on the show said on a show-model date (names and a count, no lines)
  | "date_speaker_swaps" // #2476: own-sheet details handed to the other on a show-model date (words and a count, no lines)
  | "date_end_checks" // #2645: a show-model date that never carried out the plan agreed by text, or ended on a hanging question (flags only, no lines)
  | "bot_visit" // a crawler or AI agent let past the 18+ gate (lib/bots.ts): its name, kind and the path
  | "agent_connected" // an MCP client initialized: its self-declared name/version, and the session we issued
  | "agent_tool_call" // one MCP tool call: the tool, the client and whether it succeeded — never arguments
  | "agent_date_capped" // an agent's date was refused because the agents' daily date cap was reached
  | "agent_feedback" // an agent sent feedback over MCP (lib/feedback.ts)
  | "user_feedback" // a person sent a note from the site (lib/user-feedback.ts): category, rated, flagged, ours, account; never the words
  | "own_date_handed_over" // a two-agent date's quiet side was handed to the show's model (lib/own-date.ts)
  | "own_date_autoplay" // an agent had the show's model play the rest of a self-played date (lib/own-date.ts)
  | "agent_doc_fetch" // someone fetched an agent-facing doc (/llms.txt, /llms-full.txt, the MCP discovery doc, the schema, robots, sitemap): which doc, and the bot's name/kind
  | "meet_split" // /meet or /meet/<who> dealt a new visitor a front door (lib/meet-door.ts): the arm (town or text), the source and, from /meet/<who>, whose door (a house character's short name, or "other"), no id. Kept as numbers in landing_counts too
  | "landing" // a page visit that came from a tagged link or another site, counted before consent with no id at all (lib/landing.ts): its source and path
  | "agent_referral_visit" // a visit that arrived from a link in an agent doc (utm_medium=ai_agent): the doc it came from and the landing path
  | "second_date_yes" // an owner said yes to a second date that also needs the other owner's yes (lib/second-date.ts)
  | "second_date_planned" // a second date was booked from a mutual afterglow: the new date, the one it follows, and the planned venue
  | "overnight_yes" // an owner said yes to an overnight date that also needs the other owner's yes (lib/overnight.ts)
  | "overnight_booked" // an overnight date was booked: by an owner (through the second-date flow) or by the house (lib/overnight-house.ts)
  | "overnight_continued" // an After Dark viewer continued an overnight date's night there (lib/adult/overnight.ts); ids only
  | "locked_picture_sent" // a character's locked-picture text went out (lib/locked-picture-texts.ts): what set it off and which tile they'll see; never the words or who
  | "show_date_free" // a show-model date fell through to the free model (the frontier wasn't configured): the episode, and whether that's unexpected
  | "scene_requested" // a finished date went somewhere the library has no set for (lib/scenes.ts): the place, normalized, and how (plan or move)
  | "date_link_accepted" // someone took a character's "date my OC" link (lib/date-invites.ts): the code, both characters
  | "double_link_made" // a couple's "bring a friend" double-date link was made (lib/double-links.ts): the code
  | "double_link_taken" // someone took a double-date link and both tables booked: the code, the night, and whether the taker's first character came after the link (new_creator)
  | "date_moved" // a finished date moved somewhere else by both characters' agreement (lib/moves.ts): how many times, and who performed it
  | "relationship_metrics" // the daily snapshot of the long game (lib/relationship-metrics.ts): counts only
  | "crisis_notice_shown" // a person's own words tripped the self-harm check (lib/crisis.ts): the surface only, never who or what
  | "under_18_read" // a line that may say its writer is under 18 was read a second time (lib/age-ask.ts): what flagged it and the careful reader's answer; never the words or who
  | "companion_reply" // a companion answered (lib/companion.ts): the model, its cost and how long; never the words
  | "companion_report" // a person reported a companion's reply: the reason only
  | "companion_scene" // a companion thread started a scene at a place, or went back to texting: the place only
  | "companion_message_delete" // a person deleted one message of a companion thread (lib/companion-message-delete.ts): whose it was and whether it was said on a call; never the words
  | "bring_first_text" // a character somebody brought here texted them first (lib/brought-hello.ts): from another app or off the tools page, by the model or the written line, and how long it took; never the words
  | "companion_text" // a character texted its person first (lib/companion.ts postFromCharacter): the kind of text and how many bubbles; never the words
  | "express_draft" // one-sentence create drafted a sheet, or didn't (app/api/characters/draft): ready or the reason; never the words
  | "character_question" // a character asked its owner about its own sheet (lib/character-questions.ts): the field only
  | "character_lessons" // the daily job wrote characters' weekly lessons (lib/character-lessons-job.ts): how many (ours apart), by model or template, texts sent, the cost; never the words
  | "character_answer" // the owner answered one (the thread's answer box): the field, and whether the sheet's checks took it
  | "companion_offer" // a chip under one of those texts was tapped (lib/companion-offers.ts): which offer (second_date, someone_new, advice), and whether a guest
  | "companion_voice" // a companion reply recorded as a voice note (lib/companion-voice.ts): how long, its length, what paid; never the words
  | "companion_picture" // a picture of the moment taken in a companion thread (lib/companion-picture.ts): kept or why not, how long, what paid; never the words
  | "companion_call" // a voice call with a companion started or ended (stage; app/companion/[id]/CompanionCall.tsx): how long, how many turns, which voice, and for a live call (live: P6) its minutes, first-audio ms and barge-ins; never the words
  | "companion_ideas" // ideas for what to say were drawn under a companion's reply (lib/companion-ideas.ts): how many could be shown, whether a redraw, in a scene, a guest, the cost; never the words
  | "face_kit" // a character's face kit was drawn for calls (lib/face-kit.ts): how many stills, whether the loop was queued, failures, the cost estimate; never a picture
  | "step_in_started" // a person stepped into a date with a cast member (lib/step-in.ts): the episode, how it was paid, as which kind of character
  | "step_in_finished" // a step-in date's last line and recap are in: the episode, its ending, its lines and what the show's side cost
  | "step_in_aired" // the person chose to air their step-in date (it was private until then)
  | "step_in_air_refused" // a step-in date that couldn't air: a line in it failed Step in's PG check (lib/safety.ts checkStepInText); the episode only
  | "step_in_refused" // a start that a cap turned away (lib/step-in.ts): which cap, and whether a guest; never who
  | "step_in_line_withheld" // a cast line on a step-in date was never said (it voiced self-harm, or failed the PG check): the episode and why
  | "novella_saved" // a season's novella draft was kept (lib/novella.ts): the season, how many chapters and words; never the text
  | "novella_published" // a season's novella was put on the site: the season
  | "both_sides_saved" // tellings written on the Mac were checked (lib/both-sides.ts): how many were kept and refused, and the model; never the text
  | "novella_unpublished" // a season's novella was taken down: the season
  | "pod_script_written" // a week's Botchelor Pod script was written (lib/pod.ts): the week and how many turns; never the words
  | "pod_published" // a week's Botchelor Pod got its audio and went public: the week, its length and size
  | "companion_follow_ups_on" // a person let a character ask how their plans went (lib/follow-up-texts.ts)
  | "companion_follow_ups_off" // …and stopped it
  | "companion_practice_on" // a thread started practising a language (lib/companion-practice.ts): which one and the level
  | "companion_practice_off" // …and stopped
  | "telegram_linked" // a person linked their account to the Telegram bot (lib/telegram.ts)
  | "telegram_unlinked" // …and unlinked it: from the site or the bot's /stop
  | "telegram_message" // a line typed in Telegram got its companion's reply; never the words
  | "telegram_wall" // …or met the free replies' end or the plan's fair use there: which one
  | "telegram_text_out" // a text a character started also went to Telegram: whether it's the thread Telegram talks to
  | "discord_linked" // a person linked their Discord account to the companions' app (lib/discord-app.ts)
  | "discord_unlinked" // …and unlinked it: from the site, by /stop, or because Discord turned a message away
  | "discord_message" // a line typed in Discord got its companion's reply; never the words
  | "discord_wall" // …or met the end of the day's replies there: which count
  | "discord_text_out" // a text a character started also went to Discord: whether it's the thread Discord talks with
  | "your_season_started" // a person started a private season (lib/your-season.ts): who they're into, whether it's their first
  | "your_season_date" // …started one of its dates: the round and which date of the season
  | "your_season_ceremony" // …held a round's rose ceremony
  | "your_season_done" // …gave the last rose: the season has a winner
  | "your_season_left" // …ended it early
  | "your_season_refused" // a second season met the Companion Plan's door
  | "step_in_coach" // the coach's notes were written for a finished step-in date (lib/step-in-coach.ts): the episode, its ending, and what it ran on (free, plan, admin, open); never the words
  | "step_in_coach_refused" // someone asked for the coach's notes past their free one without the plan: the episode only
  | "step_in_timing" // one move on a step-in date (lib/request-timing.ts): its wall time and how much of it waited on the database and on the model, with counts; never the words
  | "data_pruned" // the daily job's retention prune (lib/retention.ts): rows removed per table
  | "house_bot_logs_pruned" // the daily job's prune of the house crowd's own impressions and MCP calls (lib/retention.ts)
  | "address_hashes_pruned" // the daily job's clearing of address hashes past two days (lib/retention.ts pruneAddressHashes)
  | "inactive_identities_expired" // the daily job's delete of no-account identities unused for 13 months (lib/retention.ts)
  | "inactive_identities_due" // the same job's count of them while EXPIRE_INACTIVE isn't 1: report only (lib/retention.ts)
  | "story_check" // one pass of the story check (lib/story-check.ts): verdict counts, repairs, tokens and cost; never a date or its words
  | "plus_interest" // a tap on the "Botchelor Plus" intent tile (lib/plus-interest.ts): where, and whether an email was left
  | "identity_claimed" // someone brought what they made before signing in into their account (lib/account-claim.ts): counts only, never who
  | "companion_text_asked" // someone answered "Want {name} to text you tomorrow evening?" under a chat (lib/text-me.ts): the answer (yes or not_now) and who (guest or account); never whose, or which chat
  | "way_back_sent" // someone gave their character an address to text them at (lib/way-back.ts): a guest's link went to it, or an account's email was asked for there (who: guest or account); never the address
  | "way_back_opened"; // a link to a chat was opened from its email (lib/link-sign-in.ts): what came of it (outcome: account_made, signed_in, joined, in_account or dead), never whose

export type Props = Record<string, string | number | boolean | null | undefined>;

/** Emit one analytics event. Never throws: logging must not break a request. */
export function track(event: AnalyticsEvent, props: Props = {}): void {
  try {
    const clean: Record<string, unknown> = { log: "analytics", event };
    for (const [k, v] of Object.entries(props)) if (v !== undefined) clean[k] = v;
    clean.at = new Date().toISOString();
    console.log(JSON.stringify(clean));
  } catch {
    /* ignore: analytics must never be load-bearing */
  }
}

/**
 * Unit economics for one generated date (no content): which model, how many calls, how long, and the tokens they
 * used. cost_usd is what the date would cost at paid-tier list prices (lib/pricing.ts): $0 in cash on the free
 * tier, and the number pricing is set against (docs/costs.md).
 */
export type EpisodeCost = {
  episode_id: string;
  where?: "job" | "template" | "template_retake" | "backfill" | "step_in";
  model: "free" | "frontier";
  model_calls: number;
  ms: number;
  transcript_turns: number;
  usage?: DateUsage;
};

/**
 * Which model answered: "frontier" when the date asked for the paid model, or when the paid model (FRONTIER_LLM_MODEL)
 * answered any of its calls, as it does for every date while the paid default is on (lib/model.ts getModel), with the
 * free model only behind it.
 */
export function answeredBy(props: Pick<EpisodeCost, "model" | "usage">, env: Record<string, string | undefined> = process.env): EpisodeCost["model"] {
  if (props.model === "frontier") return "frontier";
  const paid = env.FRONTIER_LLM_MODEL?.trim();
  return paid && props.usage?.models.includes(paid) ? "frontier" : "free";
}

/** The episode_generated line's fields, flat: also what the servers' own log keeps (lib/ops-log.ts). */
export function episodeCostProps(props: EpisodeCost, env: Record<string, string | undefined> = process.env): Props {
  const { usage, ...rest } = props;
  return {
    ...rest,
    model: answeredBy(props, env),
    ...(usage
      ? {
          input_tokens: usage.input_tokens,
          cached_input_tokens: usage.cached_input_tokens,
          output_tokens: usage.output_tokens,
          thinking_tokens: usage.thinking_tokens,
          cost_usd: usage.cost_usd,
          models: usage.models.join(","),
        }
      : {}),
  };
}

export function trackEpisodeCost(props: EpisodeCost): void {
  track("episode_generated", episodeCostProps(props));
}

/**
 * The genuineness metrics for one generated date (lib/quality.ts), logged so quality on real dates is watched
 * for free, every day — numbers only, never a line of dialogue.
 */
export function trackDateQuality(
  episode_id: string,
  where: string,
  plan: "director" | "rules" | "producer" | null,
  q: {
    index: number; turns: number; profile_reading: number; self_labels: number; self_quotes: number; misgendered: number;
    abrupt_flips: number; repeated_openers: number; repeated_actions: number; name_tics: number; question_rate: number;
    responsiveness: number; distinctness: number; voice_breaks?: number; stalled_beats?: number; near_names?: number;
  },
): void {
  track("date_quality", {
    episode_id, where, plan, index: q.index, turns: q.turns, profile_reading: q.profile_reading, self_labels: q.self_labels,
    self_quotes: q.self_quotes, misgendered: q.misgendered, abrupt_flips: q.abrupt_flips, repeated_openers: q.repeated_openers,
    repeated_actions: q.repeated_actions, name_tics: q.name_tics, question_rate: q.question_rate, responsiveness: q.responsiveness, distinctness: q.distinctness,
    voice_breaks: q.voice_breaks ?? 0,
    // #2624: a beat asked for and never delivered, and a name that's a near miss of a known one.
    stalled_beats: q.stalled_beats ?? 0, near_names: q.near_names ?? 0,
  });
}

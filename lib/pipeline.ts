/**
 * The date-generation pipeline: everything that turns a built date + the engine's decided outcome into the
 * episode's words. One place for it, used by the async generation job (lib/jobs.ts), the template rooms
 * (lib/watch.ts) and the quality eval (lib/eval.ts), so all three produce dates the same way.
 *
 * Order (M15, docs/date-quality.md):
 *   1. plan       — the beat sheet the conversation plays from (lib/beats.ts). With DATE_PLAN_AT_NIGHT on (the
 *                   default; lib/night-plans.ts) it is the one the producer wrote the night before when the date has
 *                   one, and otherwise the deterministic rules plan, at once: no call in front of line 1. With it off
 *                   the director is asked first (best-effort: it falls back to the rules plan).
 *   2. conversation — the two agents play the date turn by turn from their beats (lib/conversation.ts).
 *                   Best-effort: a failure leaves it empty.
 *   3. recap      — the narration, written FROM the conversation when there is one, so the recap and the lines
 *                   agree and the best line is a line that was actually said. Fails closed: no recap, no episode.
 *   4. afterglow  — the morning-after texts, which now remember the date. Best-effort: a failed text ends the
 *                   exchange there and the texts before it are kept.
 *
 * The engine has already decided the outcome. The one thing that can still move it, with `wishes` on: once the
 * conversation is in, each character's own last read of the other (its interest) weighs in, one step at most and only
 * when both agree (lib/wishes.ts); the recap, afterglow and reflections then follow the ending as it stands.
 */
import { AfterglowError, simulateAfterglow, type AfterglowLine } from "./afterglow";
import { planDate, rulesPlan, type DatePlan } from "./beats";
import { dateErrandsOn, withErrands } from "./date-errand";
import { dateInterruptionsOn, withInterruption } from "./date-interruption";
import { crossedSide, earnedEndingsOn, withTurn } from "./date-turn";
import type { Character } from "./character";
import { bestLine, ConversationError, simulateConversation, type Turn } from "./conversation";
import type { Outcome } from "./engine";
import type { FormatContext, FormatId } from "./formats";
import type { ChatMessage, Model, ModelOptions, Usage } from "./model";
import { isLogistics, sharedHistory } from "./memory";
import { simulateReflections, type Reflections } from "./reflection";
import { summarizeUsage, type DateUsage } from "./pricing";
import { transcriptQuality, type QualityContext, type QualityMetrics } from "./quality";
import { inSpan } from "./request-timing";
import { agenda } from "./rules";
import { narrateEpisode, type EpisodeDraft } from "./showrunner";
import type { BuiltDate } from "./simulation";
import { venue, type PlaceId } from "./venues";
import { applyWishes, resolveWishes, settledWishes, type StoredWishes } from "./wishes";
import { applyChoices, askChoices, CHOICE_ENGINE_VERSION, choiceWish } from "./choices";
import { getEngine } from "./engine";
import { innerOf, outerLine, type StoredInner } from "./inner-life";
import { endingDetail as detailOf, ghostSide, walkOutSide } from "./ending-detail";
import type { EndingDetail } from "./rules";
import type { SecretSlip } from "./cast-secrets";

/**
 * The version of the date's prompts (the actor, director, narrator, reflection and afterglow prompts, and what each
 * is handed). Recorded on every generated date with the models that wrote it, so a change in quality can be traced
 * to a prompt or a model. Bump it whenever a prompt or its data changes.
 */
export const PROMPT_VERSION = "2026-11-16.earned-endings";

/** Which models wrote a date, by role (whichever actually answered, fallbacks included), and with which prompts. */
export type GeneratedWith = { actor: string[]; director: string[]; byok: string[]; prompts: string };

/** The models a date is generated with: the actor speaks the turns, the director plans and narrates. */
export type DateModels = { actor: Model; director: Model };

export type GenerateOptions = {
  formatId: FormatId;
  formatCtx: FormatContext;
  /** Run the turn-by-turn conversation (best-effort). */
  conversation: boolean;
  /** Run the morning-after texts (best-effort). */
  afterglow: boolean;
  /** Run each character's post-date reflection (best-effort; lib/reflection.ts). */
  reflection: boolean;
  /**
   * BYOK: the model for a given side's actor turns (and afterglow texts), or null for the platform model.
   * A side's prompt only ever carries that side's own soul, so a user's key never sees another user's
   * private soul. The plan and recap (which see both souls) always stay on the platform director.
   */
  keyForSide?: (side: "a" | "b") => Model | null;
  /**
   * Each finished conversation line as it's written, for the live theater (lib/jobs.ts saves them), with the lines'
   * inner life so far (kept apart from the lines, episodes.inner_life), so each line's thought can show with it.
   */
  onTurn?: (transcript: Turn[], models: (string | null)[], inner: StoredInner | null) => void | Promise<void>;
  /** How long the date and the texts after run (lib/talk.ts); the format's own length (or the standard) when absent. */
  talk?: { date: number; texts: number };
  /** The date can move when both characters agree (lib/moves.ts); off unless the booking said so (setup.moves). */
  moves?: boolean;
  /** Epoch ms: no new move after `moveCutoff`, and the date wraps up by `deadline` (lib/conversation.ts). */
  moveCutoff?: number;
  deadline?: number;
  /** Set the scene (lib/scene-suggestions.ts): the creator's paid place, proposed on the next line that can. */
  suggestion?: () => Promise<{ id: string; to: PlaceId } | null>;
  onSuggestionProposed?: (id: string) => Promise<void>;
  /**
   * Let the two characters' wishes weigh in on the ending: a show date's job. Under engine v5+ (`engineVersion`) each side
   * answers "see them again?" itself and the answers decide, with the engine as the guardrail (lib/choices.ts); before
   * v5, each side's last interest is its wish and the old roll applies (lib/wishes.ts).
   */
  wishes?: boolean;
  /** The engine version the date was decided with (setup.engine_version as booked; 1 when it has none). */
  engineVersion?: number | null;
  /** Critic-rejected drafts, as they're replaced (lib/conversation.ts onDraft; stored as turn_drafts by the job). */
  onDraft?: (d: { turn_index: number; side: "a" | "b"; reason: string; rejected: string }) => void;
  /**
   * The early verdict (the 2026-11-14 core plan, PR3): called once, with the ending as it will stand, the moment the two
   * characters' own answers have weighed in (after applyChoices) and before the recap, afterglow and reflections are
   * written. The creator's filming stage shows the verdict card from this (lib/jobs.ts writes it while the date is still
   * 'generating'), 30-60 s before the date is ready. Never from the booking-time roll: under engine v5 the characters'
   * answers can move that ending (lib/choices.ts), so the booked one isn't final. Best effort: a failure here is logged
   * and the date goes on.
   */
  onOutcome?: (outcome: Outcome, transcript: Turn[]) => void | Promise<void>;
  /**
   * The fast first date (lib/fast-date.ts, which has the measurements): the conversation starts at once on the rules
   * plan, with no director call in front of line 1, and once the ending stands the recap, the morning-after texts and
   * the reflections are written side by side. Same calls, same checks, same order of lines; off, the date is written
   * exactly as before.
   */
  fast?: boolean;
  /**
   * The plan the date plays from (lib/night-plans.ts, DATE_PLAN_AT_NIGHT):
   *   a DatePlan   the one the producer wrote at night for exactly this date (its fit already checked);
   *   "rules"      there is none: play from the rules plan at once, no director call in front of line 1;
   *   left out     the old order: the director is asked first (the switch off, and the evals' director arm).
   * It shapes how the conversation moves, never the ending: `decided` is the engine's either way.
   */
  plan?: DatePlan | "rules";
};

export type GeneratedDate = {
  /** The outcome the date was written to: the engine's, unless the wishes tipped it. */
  outcome: Outcome;
  /** How the wishes counted (for episodes.wishes); null when they weren't weighed. */
  wishes: StoredWishes | null;
  /**
   * Living dates (lib/inner-life.ts): each line's private feeling, thought and note, and each side's own see-again
   * answer, for episodes.inner_life (shown only once the date airs). Null when no line carried any. The lines in
   * `transcript` never carry it.
   */
  inner: StoredInner | null;
  /** Cast secrets the date let slip (lib/cast-secrets.ts), for the caller to record once the date is saved. */
  slips: SecretSlip[];
  /** More endings (lib/ending-detail.ts): which kind of its ending this date had, for episodes.ending_detail. */
  endingDetail: EndingDetail | null;
  draft: EpisodeDraft;
  transcript: Turn[];
  afterglow: AfterglowLine[];
  /** Each character's post-date reflection (null per side when it couldn't be produced). */
  reflections: Reflections;
  /** The beat sheet the conversation was played from (null when there was no conversation). */
  plan: DatePlan | null;
  /** The free genuineness metrics for the conversation (lib/quality.ts); null without one. */
  quality: QualityMetrics | null;
  /** Exactly how many model calls this date took (retries included): the unit-economics number. */
  modelCalls: number;
  /** The tokens those calls used (thinking included) and what they'd cost at paid-tier prices (lib/pricing.ts). */
  usage: DateUsage;
  /** Which models actually wrote it (by role) and the prompt version: stored on the episode (generated_with). */
  generatedWith: GeneratedWith;
  /** Why the conversation came back empty, when it did (content-free; for the logs). */
  conversationError: unknown;
  /** When it did: the lines said before it failed (J1), for the episode to keep and the backfill to finish from. */
  partialTranscript: Turn[];
  /** Why the morning-after texts stopped short or weren't written, when they did (content-free; for the logs). */
  afterglowError: unknown;
};

/**
 * Wraps a model so every call (retries included) is counted, along with the tokens each one reports. Its time counts
 * toward a timed request's model time (lib/request-timing.ts), when one is running.
 */
export function countingModel(model: Model): { model: Model; calls: () => number; usage: () => Usage[]; served: () => string[] } {
  let n = 0;
  const usage: Usage[] = [];
  const served = new Set<string>();
  return {
    model: {
      complete(messages: ChatMessage[], options?: ModelOptions) {
        n++;
        return inSpan("model", () =>
          model.complete(messages, {
            ...options,
            onUsage: (u) => {
              usage.push(u);
              options?.onUsage?.(u);
            },
            onModel: (id) => {
              served.add(id);
              options?.onModel?.(id);
            },
          }),
        );
      },
    },
    calls: () => n,
    usage: () => usage,
    served: () => [...served],
  };
}

/** Wraps a BYOK side's model so the models that actually answered are recorded (never anything else about the key). */
function recording(model: Model, into: Set<string>): Model {
  return {
    complete: (messages, options) => model.complete(messages, { ...options, onModel: (id) => (into.add(id), options?.onModel?.(id)) }),
  };
}

/** Generates the words for one date. Throws (ShowrunnerError) only when the recap fails on every model. */
export async function generateDate(
  models: DateModels,
  built: BuiltDate,
  decided: Outcome,
  opts: GenerateOptions,
): Promise<GeneratedDate> {
  const actor = countingModel(models.actor);
  const director = models.director === models.actor ? actor : countingModel(models.director);
  const byokServed = new Set<string>();
  const keyForSide = opts.keyForSide
    ? (side: "a" | "b") => {
        const m = opts.keyForSide!(side);
        return m ? recording(m, byokServed) : null;
      }
    : undefined;
  const characters: [Character, Character] = built.characters;
  const { producer, venue: venueId } = built.setup;

  // The theater plays each line as it's written, never with its inner life on it: that goes apart (episodes.inner_life),
  // so its creator's theater can show each line's thought as the line comes (2026-11-29: they all landed at airing).
  const onTurn = opts.onTurn ? (lines: Turn[], models: (string | null)[]) => opts.onTurn!(lines.map(outerLine), models, innerOf(lines)) : undefined;
  let plan: DatePlan | null = null;
  let transcript: Turn[] = [];
  let conversationError: unknown = null;
  let partialTranscript: Turn[] = [];
  if (opts.conversation) {
    // A director that is down (a stronger free model at its quota) costs nothing: planDate falls back to rules. A fast
    // date doesn't ask it: the plan call ran 50 s in front of the first line and came back empty (lib/fast-date.ts).
    // With the plan at night (lib/night-plans.ts) no format asks it: the stored plan when the date has one, else the rules.
    plan =
      opts.plan && opts.plan !== "rules"
        ? opts.plan
        : opts.fast || opts.plan === "rules"
          ? rulesPlan(built.input, decided, characters, producer, venueId)
          : await planDate(director.model, built.input, decided, characters, producer, venueId, opts.formatId, opts.formatCtx);
    // Earned endings (lib/date-turn.ts, EARNED_ENDINGS): a plan the rules wrote also carries the moment the decided
    // ending comes from. It reads `decided` and never writes it; a director's or the producer's plan is left as written,
    // unless one of them does the other's dealbreaker tonight (engine v8): those lines are always the same rule's.
    if (earnedEndingsOn() && (plan.source === "rules" || crossedSide(decided))) plan = withTurn(plan, built.input, decided, characters);
    // The interruption (lib/date-interruption.ts, DATE_INTERRUPTIONS): one thing the place does late in a classic date,
    // dealt from the date's seed. It reads nothing of the outcome and writes nothing to it.
    if (dateInterruptionsOn()) plan = withInterruption(plan, decided.seed, venueId, opts.formatId);
    // The errand (lib/date-errand.ts, DATE_ERRANDS): one small thing each side is privately after tonight, dealt from
    // the date's seed. Lines only: the engine never sees it, and nothing here reads or writes the outcome.
    if (dateErrandsOn()) plan = withErrands(plan, decided.seed, opts.formatId, { roleplay: [Boolean(characters[0].roleplay), Boolean(characters[1].roleplay)] });
    const converse = (from?: Turn[]) =>
      simulateConversation(actor.model, built.input, decided, characters, producer, venueId, opts.formatId, opts.talk?.date, opts.formatCtx, plan ?? undefined, keyForSide, onTurn, {
        moves: opts.moves,
        moveCutoff: opts.moveCutoff,
        deadline: opts.deadline,
        suggestion: opts.suggestion,
        onSuggestionProposed: opts.onSuggestionProposed,
        onDraft: opts.onDraft,
        from,
        // More endings (engine v5): on a disaster, the side it went worse for may walk out (lib/ending-detail.ts).
        walkOut: (opts.engineVersion ?? 1) >= CHOICE_ENGINE_VERSION ? walkOutSide(decided) : null,
      });
    try {
      transcript = await converse();
    } catch (err) {
      // J1: one line that wouldn't come out cost the whole date, lines the creator had watched included. It picks up
      // once from the lines already said (the creator's stage keeps playing); if that fails too, they're kept for the
      // backfill to finish from (lib/backfill.ts).
      partialTranscript = err instanceof ConversationError ? err.partial : [];
      try {
        transcript = await converse(partialTranscript);
        partialTranscript = [];
      } catch (again) {
        conversationError = again;
        if (again instanceof ConversationError && again.partial.length > partialTranscript.length) partialTranscript = again.partial;
      }
    }
  }

  // Living dates: what each line carried privately, kept apart; from here on every line is only what was said and done.
  let inner = innerOf(transcript);
  const lived = transcript;
  const slips: SecretSlip[] = lived.flatMap((t, i) =>
    t.inner?.secret ? [{ character_id: characters[t.side === "a" ? 0 : 1].id, season_id: t.inner.secret.season_id, idx: t.inner.secret.idx, line: i }] : [],
  );
  transcript = transcript.map(outerLine);
  partialTranscript = partialTranscript.map(outerLine);

  // Each character's own say in how it ends; everything after follows where it ends.
  let outcome = decided;
  let wishes: StoredWishes | null = null;
  if (opts.wishes && transcript.length) {
    if ((opts.engineVersion ?? 1) >= CHOICE_ENGINE_VERSION) {
      // Engine v5 (lib/choices.ts): each side answers "see them again?" itself, and the answers decide within a step of
      // the engine's ending. A test's forced outcome stands exactly as given.
      const choices = await askChoices(actor.model, characters, lived, keyForSide);
      outcome = getEngine().exact ? decided : applyChoices(decided, choices, opts.engineVersion ?? undefined);
      wishes = { ...settledWishes({ a: choiceWish(choices.a), b: choiceWish(choices.b) }, decided.ending), choices: { a: choices.a.see_again, b: choices.b.see_again } };
      inner = { ...(inner ?? { v: 1 as const, lines: transcript.map(() => null) }), choices };
    } else {
      const read = resolveWishes(null, transcript);
      outcome = applyWishes(decided, read, built.seed);
      wishes = settledWishes(read, decided.ending);
    }
  }

  // The ending is now final: everything written from here follows it, so the creator can be told before it's all written.
  if (opts.onOutcome) {
    try {
      await opts.onOutcome(outcome, transcript);
    } catch (err) {
      console.warn("[pipeline] early verdict not saved:", err instanceof Error ? err.message : err);
    }
  }

  // The recap: on the director, from what was actually said; on the actor's model if the director can't.
  const story = { transcript, plan };
  const narrate = async (): Promise<EpisodeDraft> => {
    try {
      return await narrateEpisode(director.model, built.input, outcome, characters, producer, venueId, opts.formatId, opts.formatCtx, story);
    } catch (err) {
      if (director === actor) throw err;
      return narrateEpisode(actor.model, built.input, outcome, characters, producer, venueId, opts.formatId, opts.formatCtx, story);
    }
  };

  // More endings: the side that said no against a yes or a maybe may never answer the morning after (ghosted).
  const seeAgain = wishes?.choices?.a && wishes.choices.b ? { a: wishes.choices.a, b: wishes.choices.b } : null;
  const ghost = ghostSide(seeAgain, built.seed);
  let afterglow: AfterglowLine[] = [];
  let afterglowError: unknown = null;
  // The morning-after texts. Best-effort: a text that fails ends the exchange there and the texts before it are kept
  // (lib/afterglow.ts); why it stopped, or why there are none, is kept for the logs and the date goes on.
  const text = async (): Promise<void> => {
    if (!opts.afterglow) return;
    try {
      afterglow = await simulateAfterglow(actor.model, built.input, outcome, characters, venueId, opts.formatId, opts.talk?.texts, opts.formatCtx, transcript, keyForSide, ghost, (reasons) => {
        afterglowError = new AfterglowError(reasons);
      });
    } catch (err) {
      afterglowError = err;
    }
  };
  // Each character's own postmortem. Best-effort and never throws (nulls on failure), so it can't cost a date.
  const reflect = async (): Promise<Reflections> =>
    opts.reflection
      ? simulateReflections(actor.model, built.input, outcome, characters, venueId, opts.formatId, opts.formatCtx, transcript, keyForSide)
      : { a: null, b: null };

  let draft: EpisodeDraft;
  let reflections: Reflections;
  if (opts.fast) {
    // Side by side: each is written from the lines and the ending, none from another's words (the recap took ~10 s, the
    // four texts ~11 s, the reflections ~3 s, one after another). The recap still fails closed, once the other two have
    // settled (neither can reject), so a failed date leaves no call running behind it.
    const [recap, , thought] = await Promise.allSettled([narrate(), text(), reflect()]);
    if (recap.status === "rejected") throw recap.reason;
    draft = recap.value;
    reflections = thought.status === "fulfilled" ? thought.value : { a: null, b: null };
  } else {
    draft = await narrate();
    await text();
    reflections = await reflect();
  }

  // A scheduling line is never the date's best line (it became what they remembered, and booked, every time).
  if (draft.best_line && isLogistics(draft.best_line)) draft = { ...draft, best_line: bestLine(transcript) ?? draft.best_line };

  const quality = transcript.length ? transcriptQuality(transcript, characters, qualityContext(built, draft.setting, decided)) : null;

  const modelCalls = actor.calls() + (director === actor ? 0 : director.calls());
  const usage = summarizeUsage([...actor.usage(), ...(director === actor ? [] : director.usage())], modelCalls);
  const generatedWith: GeneratedWith = {
    actor: actor.served(),
    director: director.served(),
    byok: [...byokServed],
    prompts: PROMPT_VERSION,
  };
  // Which kind of its ending it was (decided here, before the date is ready: predictions never see it move).
  const endingDetail = (opts.engineVersion ?? 1) >= CHOICE_ENGINE_VERSION && transcript.length
    ? detailOf({ ending: outcome.ending, choices: seeAgain, transcript: lived, afterglow: opts.afterglow ? afterglow : null, ghost, names: [characters[0].name, characters[1].name] })
    : null;
  return { outcome, wishes, inner, slips, endingDetail, draft, transcript, afterglow, reflections, plan, quality, modelCalls, usage, generatedWith, conversationError, partialTranscript, afterglowError };
}

/** What the quality checks treat as shared (the venue, the recap's setting) and as each side's private notes. */
export function qualityContext(built: BuiltDate, setting: string, outcome?: Pick<Outcome, "sides">): QualityContext {
  const [a, b] = built.characters;
  return {
    pronouns: [a.pronouns, b.pronouns],
    crossed: outcome ? crossedSide(outcome) : null,
    shared: `${venue(built.setup.venue).prompt} ${setting} ${sharedHistory(a.memory, b.id)} ${sharedHistory(b.memory, a.id)}`,
    secrets: [
      [agenda(built.input.a.agendaId).label, built.input.a.note ?? ""].filter(Boolean),
      [agenda(built.input.b.agendaId).label, built.input.b.note ?? ""].filter(Boolean),
    ],
  };
}

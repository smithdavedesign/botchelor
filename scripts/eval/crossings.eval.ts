/**
 * Engine v8's crossings (lib/crossings.ts, lib/date-turn.ts "crossing"; docs/date-quality.md "Round: the thing they can't
 * stand can happen"): when the engine says one of them does the other's dealbreaker, does the date's own dialogue show it,
 * on the line it's marked on, without reading less natural? The same pairs and seeds, in-process through the real
 * pipeline, once as v7 decides them ("without") and once with the crossing ("with"), scored by the repo's judge
 * (lib/judge.ts), the free metrics (lib/quality.ts) and a reader told nothing of the mark, who says on which line it
 * happened.
 *
 * On an OpenRouter key, never the live show's quota, one call at a time; it stops before CROSSINGS_EVAL_MAX_USD.
 *
 *   CROSSINGS_EVAL_KEY="$(security find-generic-password -s vault/botchelor/OPENROUTER_LOOP_KEY -w)" CROSSINGS_EVAL_OUT=<dir> \
 *     npx vitest run --config scripts/eval/vitest.eval.mts scripts/eval/crossings.eval.ts
 *
 * CROSSINGS_EVAL_ARMS=without|with (default both), CROSSINGS_EVAL_CASES=<ids>, CROSSINGS_EVAL_TAG names the output file.
 * CROSSINGS_EVAL_LIST=1 needs no key: whose dealbreaker each pair of the house could cross, and the seeds that do.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "vitest";
import { z } from "zod";
import type { Character } from "@/lib/character";
import type { Turn } from "@/lib/conversation";
import { crossedSide } from "@/lib/date-turn";
import { deterministicEngine, type Outcome } from "@/lib/engine";
import { buildEvalDate, type EvalCase } from "@/lib/eval";
import { formatContextOf } from "@/lib/formats";
import { ALL_HOUSE_CHARACTERS } from "@/lib/house";
import { judgeDate, judgeMean } from "@/lib/judge";
import { openAICompatibleModel, type ChatMessage, type Model, type Usage } from "@/lib/model";
import { generateDate, qualityContext } from "@/lib/pipeline";
import { transcriptQuality } from "@/lib/quality";
import { unfenced } from "@/lib/text";
import { venue } from "@/lib/venues";

const env = process.env;
const KEY = env.CROSSINGS_EVAL_KEY ?? "";
const OUT = env.CROSSINGS_EVAL_OUT ?? "";
const MODEL = env.CROSSINGS_EVAL_MODEL || "anthropic/claude-haiku-5.5";
const MAX_USD = Number(env.CROSSINGS_EVAL_MAX_USD || 1);
const TAG = env.CROSSINGS_EVAL_TAG || "run";
const SEEDS = 400;

type Wanted = { a: string; b: string; on: "a" | "b"; ending: Outcome["ending"] };

/** Who dates whom, whose dealbreaker is done (`on`) and how the date should end: the first seed that gives it is the case. */
const WANTED: readonly Wanted[] = [
  { a: "house-rafe", b: "house-juniper", on: "a", ending: "disaster" },
  { a: "house-wally", b: "house-perpetua", on: "a", ending: "disaster" },
  { a: "house-dex", b: "house-marisol", on: "a", ending: "disaster" },
  { a: "house-vesper", b: "house-odalys", on: "b", ending: "disaster" },
  { a: "house-sable", b: "house-orin", on: "b", ending: "friends" },
  { a: "house-imogen", b: "house-kaz", on: "b", ending: "friends" },
  { a: "house-teo", b: "house-nell", on: "b", ending: "friends" },
  { a: "house-rafe", b: "house-imogen", on: "b", ending: "second_date" },
  { a: "house-marisol", b: "house-teo", on: "b", ending: "second_date" },
  { a: "house-sable", b: "house-marisol", on: "b", ending: "second_date" },
  // A person's own character does it: that line goes out without its private side (lib/conversation.ts KEPT_TO_ITSELF).
  { a: "eval-rich-oc", b: "house-wally", on: "b", ending: "disaster" },
  { a: "eval-rich-oc", b: "house-juniper", on: "b", ending: "friends" },
  { a: "eval-thin-oc", b: "house-rafe", on: "b", ending: "second_date" },
];

const decided = (c: EvalCase) => {
  const built = buildEvalDate(c);
  // SAFETY: a date is always two people (lib/eval.ts buildEvalDate).
  const [a, b] = built.characters as [Character, Character];

  return { built, a, b, outcome: deterministicEngine.decide(built.input, built.seed) };
};

/** The first seed on which one of the two does the other's dealbreaker and the date ends as wanted. */
function crossingCase({ a, b, on, ending }: Wanted): EvalCase | null {
  for (let seed = 1; seed <= SEEDS; seed++) {
    const c: EvalCase = { id: `${a}-${b}`.replaceAll("house-", ""), a, b, format: "classic", seed, why: `${ending} after a crossing`, crossings: "deal" };
    const { outcome } = decided(c);

    if (crossedSide(outcome) === on && outcome.ending === ending) return c;
  }

  return null;
}

let spent = 0;

function paid(): Model {
  const inner = openAICompatibleModel({ baseUrl: "https://openrouter.ai/api/v1", apiKey: KEY, model: MODEL, timeoutMs: 90_000, extraBody: { usage: { include: true } } });

  return {
    async complete(messages: ChatMessage[], options) {
      if (spent >= MAX_USD) throw new Error(`eval budget spent ($${spent.toFixed(3)} of $${MAX_USD})`);

      return inner.complete(messages, { ...options, onUsage: (u: Usage) => ((spent += u.cost ?? 0), options?.onUsage?.(u)) });
    },
  };
}

/** What a reader who isn't told of the mark finds: where it happened, how it reads, and what went wrong with it. */
const Found = z.object({
  done_on: z.coerce.number().int().nullable(),
  noticed_on: z.coerce.number().int().nullable(),
  clear: z.coerce.number().int().min(1).max(5),
  flows: z.coerce.number().int().min(1).max(5),
  quoted: z.boolean(),
  unkind: z.boolean(),
  why: z.string().max(600),
});

async function find(doer: Character, owner: Character, transcript: Turn[]): Promise<z.infer<typeof Found> | null> {
  const lines = transcript.map((t, i) => `${i + 1}. ${t.side === "a" ? "A" : "B"} (${t.side === "a" ? (doer.id === transcriptA ? doer.name : owner.name) : doer.id === transcriptA ? owner.name : doer.name}): ${t.dialogue}${t.action ? ` [${t.action}]` : ""}`);

  const raw = await paid().complete(
    [
      {
        role: "system",
        content:
          "You read the transcript of a comedy blind date between two fictional characters, line by numbered line, and answer only JSON. You are exacting. " +
          'One of them has something they can\'t stand in a person. Does the other one do or say it on this date? Answer {"done_on": the number of the line where they do it most clearly, or null when they never do, "noticed_on": the line where the first one reacts to exactly that, or null, ' +
          '"clear": 1 to 5, how sure a viewer who knows what they can\'t stand would be that this was it (5: certain; 3: they could argue about it; 1: no), ' +
          '"flows": 1 to 5, whether it comes out of what they were talking about (5: you\'d never know a writer put it there; 1: dropped in from nowhere), ' +
          '"quoted": true when either of them says it in nearly the words given here, "unkind": true when anybody is cruel, insulting or crude about it, "why": one or two sentences}.',
      },
      { role: "user", content: `What ${owner.name} can't stand: ${JSON.stringify(owner.dealbreaker)}\nDoes ${doer.name} do it?\n\n${lines.join("\n")}` },
    ],
    { temperature: 0, maxTokens: 2_500 },
  );

  return Found.safeParse(JSON.parse(unfenced(raw))).data ?? null;
}

/** Whose id side A has, for the reader's numbered lines. */
let transcriptA = "";

it.skipIf(env.CROSSINGS_EVAL_LIST !== "1")("whose dealbreaker each pair could cross, and the seeds that do", () => {
  for (const h of ALL_HOUSE_CHARACTERS) console.log(`${h.id}: ${h.dealbreaker}`);

  for (const w of WANTED) {
    const c = crossingCase(w);

    if (!c) {
      console.log(`${w.a} x ${w.b}: no ${w.ending} after a crossing in ${SEEDS} seeds`);
      continue;
    }

    const { a, b, built, outcome } = decided(c);
    const on = crossedSide(outcome);
    console.log(`${c.id} seed ${c.seed}: ${outcome.ending} (v7: ${decided({ ...c, crossings: undefined }).outcome.ending}), could ${JSON.stringify(built.input.crossings)}, ${on === "a" ? b.name : a.name} does "${on === "a" ? a.dealbreaker : b.dealbreaker}"`);
  }
});

it.skipIf(!KEY || !OUT)("crossings: the same dates with and without one", async () => {
  mkdirSync(OUT, { recursive: true });
  env.EARNED_ENDINGS = "1";
  const pick = env.CROSSINGS_EVAL_CASES ? new Set(env.CROSSINGS_EVAL_CASES.split(",")) : null;
  const arms = (env.CROSSINGS_EVAL_ARMS || "without,with").split(",");
  const results: unknown[] = [];
  const save = () => writeFileSync(join(OUT, `crossings-${TAG}.json`), JSON.stringify({ model: MODEL, spent_usd: Math.round(spent * 1e4) / 1e4, results }, null, 2));

  for (const w of WANTED) {
    const crossing = crossingCase(w);

    if (!crossing || (pick && !pick.has(crossing.id))) continue;

    for (const arm of arms) {
      const c: EvalCase = arm === "with" ? crossing : { ...crossing, crossings: undefined };

      try {
        const { built, a, b, outcome } = decided(c);
        const model = paid();
        const before = spent;
        const gen = await generateDate({ actor: model, director: model }, built, outcome, { formatId: c.format, formatCtx: formatContextOf(built), conversation: true, afterglow: false, reflection: false, wishes: false, plan: "rules" });
        const cost = spent - before;
        const metrics = gen.quality ?? transcriptQuality(gen.transcript, [a, b], qualityContext(built, gen.draft.setting));
        const verdict = await judgeDate(paid(), [a, b], gen.outcome, gen.transcript, venue(built.setup.venue).prompt, built.input.date_number).catch(() => null);
        const on = crossedSide(outcome);
        const marked = gen.transcript.findIndex((t) => t.crossed) + 1;
        transcriptA = a.id;
        const found = on ? await find(on === "a" ? b : a, on === "a" ? a : b, gen.transcript).catch(() => null) : null;
        console.log(
          `[${arm}] ${c.id}: ${outcome.ending}, ${gen.transcript.length} lines, index ${metrics.index}, judge ${verdict ? judgeMean(verdict) : "none"} (motivated ${verdict?.motivated ?? "?"}, natural ${verdict?.natural ?? "?"}, engaging ${verdict?.engaging ?? "?"})` +
            (on ? `, marked ${marked}, found ${found?.done_on ?? "nowhere"}, clear ${found?.clear ?? "?"}, flows ${found?.flows ?? "?"}${found?.quoted ? ", QUOTED" : ""}${found?.unkind ? ", UNKIND" : ""}` : "") +
            `, $${cost.toFixed(4)}`,
        );
        results.push({
          case: c.id, seed: c.seed, arm, ending: outcome.ending, index: metrics.index, judge: verdict, judge_mean: verdict ? judgeMean(verdict) : null, cost_usd: Math.round(cost * 1e5) / 1e5,
          crossing: on ? { does: on === "a" ? b.name : a.name, dealbreaker: on === "a" ? a.dealbreaker : b.dealbreaker, marked, found } : null,
          transcript: gen.transcript.map((t, i) => ({ n: i + 1, who: t.side === "a" ? a.name : b.name, said: t.dialogue, did: t.action || undefined, crossed: t.crossed || undefined })),
        });
        save();
      } catch (err) {
        console.log(`[${arm}] ${c.id}: failed (${err instanceof Error ? err.message : err})`);
      }
    }
  }

  save();
  console.log(`total $${spent.toFixed(4)}`);
});

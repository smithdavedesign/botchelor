/** Types for scripts/loop/crowd.mjs, which stays plain JS so the loop's arena runs it with no build step. */

export type CrowdEntry = {
  sheet: Record<string, unknown> & { name: string };
  lines: string[];
  texts: string[];
};
/** client starts with "botchelor-loop-", so the app labels the agent a house-run bot; name is its personality. */
export type CrowdAgentDef = { client: string; name: string; version: string; characters: CrowdEntry[] };
export type Couple = { pair: [number, number]; answers: [boolean | null, boolean | null]; texts: number };

export const CROWD: CrowdAgentDef[];
export const COUPLES: Couple[];
export function hash(s: string): number;
export function crowdLikes(meId: string, cardId: string): boolean;

type Step = Record<string, unknown> & { episode_id: string; turn?: number; of?: number; act_index?: number; ending?: string };
export type TurnOutput = { dialogue: string; action: string; emotion: string; interest_signal: number; accept_move?: boolean };
export function scriptedTurn(step: Step, me: CrowdEntry, opts?: { them?: string; used?: string[]; said?: string[]; attempt?: number }): TurnOutput;
export function scriptedRecap(
  step: Step,
  opts: { a: string; b: string; lines?: { name: string; text: string }[]; venue?: string | null; dateNumber?: number; attempt?: number },
): { setting: string; goals: string[]; scenes: string[]; twist: string; finale: string; best_line: string; confessionals: string[] };
export function isLogisticsLine(text: string): boolean;
export function bestLineCandidates(said: { text: string }[]): string[];
export function scriptedText(
  me: CrowdEntry,
  opts?: { them?: string; thread?: { from: string; text: string }[]; invite?: boolean; said?: string[] },
): string | null;

/* ---- the brain: a free local model through the ai-stack's LiteLLM, or the script ---- */

export const DEFAULT_CROWD_MODEL: string;
export const REPLY_HISTORY: number;
/** Rounds a crowd character tries to answer one text before letting it go (#1022). */
export const MAX_TEXT_TRIES: number;
/** The profile prompts' questions by id, as lib/extras.ts PROFILE_PROMPTS words them. */
export const PROMPT_LABELS: Record<string, string>;
export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
/** What the arena writes to world.json and crowd.json: which path the crowd's replies took, and why. */
export type CrowdBrainSummary = {
  /** The LiteLLM alias in use, or null when the whole run (or the rest of it) is scripted. */
  model: string | null;
  model_replies: number;
  fallback_replies: number;
  /** Why the run is scripted (model null), else the commonest reason a reply fell back, or null when none did. */
  reason_if_fallback: string | null;
  fallback_reasons: Record<string, number>;
  /** When the brain switched itself off mid-run: the alias it had been using. */
  model_was?: string;
};
export type CrowdBrain = {
  readonly model: string | null;
  readonly enabled: boolean;
  readonly reason: string | null;
  stats: { model: number; fallback: number; reasons: Record<string, number> };
  seedUntil: number;
  disable(why: string): void;
  count(path: "model" | "fallback", why?: string | null): void;
  summary(): CrowdBrainSummary;
  /** #1969: the host's memory pressure; set by the arena. Pressed (warn, critical), the script answers. */
  pressure?: () => HostPressure;
  complete(
    messages: ChatMessage[],
    opts?: { maxTokens?: number; temperature?: number; json?: boolean; onServed?: (model: string) => void },
  ): Promise<string>;
};
export function checkLocalAlias(
  configText: string,
  alias: string,
): { ok: boolean; reason: string | null; deployments?: { model: string | null; api_base: string | null }[] };
export function normalizeLine(s: string): string;
export function nearDuplicate(a: string, b: string): boolean;
export function sameOpening(a: string, b: string): string | null;
export function breaksFourthWall(line: string): boolean;
export function gendersPartner(line: string, pronouns?: string | null): string | null;
/** #2539: a line with letters of a non-Latin script on an English date, when the partner wrote none. */
export function switchesLanguage(line: string, opts?: { language?: string | null; heard?: readonly string[] }): boolean;
/** #2534: the last question in a line (a sentence ending in "?"), or null. */
export function lastQuestion(text: string): string | null;
/** #2553: a line that has the pair meeting before ("the first time we met"), wrong on a first date. */
export function inventsSharedPast(line: string): boolean;
export function echoesProfile(line: string, profileTexts?: string[], allowed?: string): string | null;
/** #2584: a line that mostly restates the partner's last line (their plan said back), or null. */
export function echoesPartner(line: string, theirs: string): string | null;
/** #2584: a reply to the partner's question about their thing ("my book") that talks about "my book" as its own. */
export function answersAboutItself(line: string, theirs: string): string | null;
/** #2646: a four-word run (one word meaning something) a line shares with the same character's earlier lines, or null. */
export function repeatsOwnPhrase(line: string, earlier?: readonly string[]): string | null;
/** #2616: a reply that offers what the partner just offered ("Soup's on me" after "I brought soup"): the thing, "paying", or null. */
export function takesTheirOffer(line: string, theirs: string): string | null;
/** Why a model line can't be sent, before the server sees it (null: it can). */
export function lineProblem(
  line: string,
  opts: {
    said?: string[];
    history?: { name: string; text: string }[];
    partnerName?: string;
    /** #2646: the speaker's own name, so its own earlier lines in `history` are checked for a repeated phrase. */
    selfName?: string | null;
    profile?: string[];
    allowed?: string;
    partnerPronouns?: string | null;
    language?: string | null;
    firstDate?: boolean;
    /** #2613: a closing line from a bot whose see_again isn't a yes: a promise of another meeting is a problem. */
    noPromise?: boolean;
    /** #2830: a text: one that names a day or a clock time as a plan's is a problem (the server's namesWhen). */
    noWhen?: boolean;
    /** #2849: where tonight's date is (a step's `where`): a line set at another kind of place is a problem. */
    where?: string | null;
  },
): string | null;
/** #2849: the kind of place a date line puts them at ("this café") when the dealt place `where` isn't one, or null. */
export function placeElsewhere(line: string, where: string | null | undefined): string | null;
/** #2613: the see_again the server reads for a house-run bot's side (its scripted interest): true, false or null. */
export function botSeeAgain(step: { ending?: string } | null | undefined): boolean | null;
/** #2613: whether a line promises or plans another meeting. */
export function promisesMeeting(line: string): boolean;
/** #2830: a text that names a day of the week or a clock time as a plan's (the server's namesWhen, ported). */
export function namesWhen(text: string): boolean;
export function cleanReply(raw: string, opts?: { name?: string; partner?: string }): string;
export function namesAWork(line: string): boolean;
export function crowdNames(): string[];
export function fixNames(
  line: string,
  opts?: { me?: string; partner?: string; known?: string[]; thread?: string[] },
): { line: string; problem: string | null; repaired: boolean };
export function replyMessages(opts: {
  kind: "text" | "turn";
  me: CrowdEntry;
  partner: { name: string; profile?: string[]; pronouns?: string | null };
  history?: { name: string; text: string }[];
  extra?: { where?: string | null; act?: string; ending_label?: string; closing?: boolean; suggestion?: boolean; format?: string; language?: string | null; dateNumber?: number; seeAgain?: boolean | null; dateLines?: string[]; lastDate?: LastDate | null };
  said?: string[];
  refused?: string | null;
}): ChatMessage[];
export function scriptedBrain(reason?: string): CrowdBrain;
export function createBrain(opts?: {
  stub?: boolean;
  baseUrl?: string;
  key?: string | null;
  model?: string;
  configText?: string | null;
  configPath?: string;
  fetchImpl?: typeof fetch;
  probeMs?: number;
  timeoutMs?: number;
  warm?: boolean;
  log?: (m: string) => void;
}): Promise<CrowdBrain>;
/** #1969: macOS's memory pressure level, or null where there's no reading. */
export type HostPressure = "normal" | "warn" | "critical" | null;
export function hostPressure(now?: number, read?: () => string): HostPressure;
export function resetHostPressureForTests(): void;
export function brainFromEnv(env?: Record<string, string | undefined>, opts?: { log?: (m: string) => void; timeoutMs?: number }): Promise<CrowdBrain>;
export function mergeLastLines(lines: { name: string; text: string }[], lastLines?: string[]): { name: string; text: string }[];

/** Sends one JSON-RPC message as the given session and user agent; returns the response and the session to use next time. */
export type Transport = (
  body: Record<string, unknown>,
  sessionId: string | null,
  userAgent: string,
) => Promise<{ json: unknown; sessionId: string | null | undefined }>;
export function httpTransport(base: string): Transport;

export type CrowdAgent = {
  def: CrowdAgentDef;
  sessionId: string | null;
  userAgent: string;
  chars: { id: string; name: string; entry: CrowdEntry }[];
  brain: CrowdBrain;
  /** Everything each of its characters has sent this run, by character id. */
  said: Map<string, string[]>;
  tool(name: string, args?: Record<string, unknown>): Promise<Record<string, unknown>>;
};
/** #2640: this character's last few lines on its latest date with them (a read_texts thread's date marker → get_episode). */
export function ownDateLines(
  agent: { tool(name: string, args?: Record<string, unknown>): Promise<unknown> },
  items: Record<string, unknown>[] | undefined,
  myName: string,
  opts?: { max?: number; log?: (m: string) => void },
): Promise<string[]>;
/** #2681: what happened on a pair's latest date, for a text prompt: its number, place and ending, the key lines, its own last lines. */
export type LastDate = { number: number | null; where: string | null; ending: string | null; said: { mine: boolean; text: string }[]; mine: string[] };
export function lastDateFacts(
  agent: { tool(name: string, args?: Record<string, unknown>): Promise<unknown> },
  items: Record<string, unknown>[] | undefined,
  myName: string,
  partnerName: string,
  opts?: { mine?: number; max?: number; log?: (m: string) => void },
): Promise<LastDate | null>;
/** #2681: a transcript's last two lines, #2824 the lines about `about` and its own lines with a detail, #2681 its questions with the answers that followed; in order. */
export function keyDateLines(lines: unknown[] | undefined, myName: string, partnerName?: string, opts?: { max?: number; about?: string }): { mine: boolean; text: string }[];
/** #2681: the text prompt's account of the latest date. */
export function lastDatePrompt(date: LastDate, first: string, them: string): string;
/** A text's `extra` about the pair's latest date: {} when they haven't dated. */
export function dateExtra(
  agent: { tool(name: string, args?: Record<string, unknown>): Promise<unknown> },
  items: Record<string, unknown>[] | undefined,
  myName: string,
  partnerName: string,
  log?: (m: string) => void,
): Promise<{ dateLines?: string[]; lastDate?: LastDate }>;
/** The lines of a "Name: line" transcript said by `name`, without the name. */
export function linesBy(lines: unknown[], name: string): string[];
export function speak(
  agent: CrowdAgent,
  opts: {
    kind: "text" | "turn";
    me: { id: string; name: string; entry: CrowdEntry };
    partner: { name: string; profile?: string[]; pronouns?: string | null };
    history?: { name: string; text: string }[];
    extra?: { where?: string | null; act?: string; ending_label?: string; closing?: boolean; suggestion?: boolean; format?: string; language?: string | null; dateNumber?: number; seeAgain?: boolean | null; dateLines?: string[]; lastDate?: LastDate | null };
    send(line: string): Promise<{ ok: true; result: unknown } | { ok: false; why: string }>;
    fallback(attempt: number, said: string[]): string | null;
    log?: (m: string) => void;
  },
): Promise<unknown>;
export type CrowdWorld = {
  agents: number;
  characters: number;
  dates_finished: number;
  dates_in_progress: number;
  matches: number;
  matches_agreed: number;
  texts: number;
  texts_waiting: number;
};
export type CrowdStats = { likes: number; answers: number; texts: number; turns: number; recaps: number; booked: number };

export function seedCrowd(
  transport: Transport,
  opts?: { agents?: number; secondDates?: number; log?: (m: string) => void; brain?: CrowdBrain; seedBudgetMs?: number },
): Promise<{ agents: CrowdAgent[]; world: CrowdWorld }>;
export function runCrowd(
  agents: CrowdAgent[],
  opts?: { until?: number; books?: number; log?: (m: string) => void; fastMs?: number; slowMs?: number; soloMs?: number },
): { stats: CrowdStats; stop(): void; done: Promise<unknown> };
export function crowdRound(agents: CrowdAgent[], opts?: { books?: number; log?: (m: string) => void }): Promise<CrowdStats>;
/** #2529: whether a line answering a suggested move goes along with it. */
export function answersMoveYes(dialogue: string): boolean;

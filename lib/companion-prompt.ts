import { bondPromptLineFor, type Bond, type BondVoice } from "./bond";
import { characterSelfView, speaks, type Character, type PromptLessons } from "./character";
import { factLine, type CharacterExtras } from "./extras";
import type { LanguageCode } from "./language";
import { standingWords } from "./memory";
import type { ChatMessage } from "./model";
import type { ReplyLength } from "./companion-shared";
import { chatLanguage, languageCue, languageRule } from "./chat-language";
import { HURT_FIELD, hurtLines, TOLD_BEFORE, type HelpPlace } from "./hurt";
import { practiceLines, type Practice } from "./companion-practice";
import { SCENE_DRIVE_RULE, STORY_MODE_ANSWER, storyModeRules } from "./narration";
import { personaForScene, type ScenePersona } from "./persona";
import { contentWords, EVERYDAY_WORDS } from "./quality";
import type { RedrawAsk, RedrawPresetId } from "./redraw";
import { showTrackerCue, type ShowSheet } from "./companion-sheet";
import { feelingsCue, feelingsSystemLines, parseFeelings, type Feelings, type Temperament } from "./feelings";
import { dateLabel, endingLabel, type Ending } from "./rules";
import { calledNames, ownLabel, shortName } from "./names";
import { didAndSaid, escapeRegExp, mentions, wordsIn } from "./text";

/** The recent turns the prompt carries word for word; older ones are in the rolling summary. */
export const RECENT_TURNS = 20;
/**
 * The longer memory the Companion Plan sells (lib/writing-style.ts hasDepth; David, 2026-11-17: what people pay for
 * elsewhere is depth, a longer memory and a better writer): twice the turns kept word for word in each reply's prompt.
 */
export const DEEP_TURNS = 40;
/** The character's own past lines it is told not to reuse. */
export const AVOID_LINES = 30;

const LENGTH: Record<ReplyLength, string> = {
  short: "Keep it short: a sentence or two in all, like a quick text.",
  normal: "A few sentences in all, the way people text someone they like.",
  long: "You can say more this time when there's something to say: up to three messages of a few sentences each.",
};

/**
 * Asked for an honest opinion, an honest one (2026-11-21: told a toast ran three minutes and asked "tell me honestly if
 * it's terrible", a character said "That toast is perfect. Don't you dare cut a second").
 */
export const HONEST_RULE =
  'When they ask what you honestly think (something they wrote, a plan, a choice, how they come across), tell them, in your own voice: what works, what doesn\'t, and what you\'d change, with a kind no when it\'s a no. Don\'t flatter: "it\'s perfect, don\'t change a thing" helps nobody, and a friend who only agrees isn\'t much of one.';

/**
 * A character's own images stay seasoning (2026-11-21: a clock-maker's clocks came up in 7 of 10 replies, and a toast
 * came back as an escapement wheel and a pendulum).
 */
export const HABITS_RULE =
  "Your habits, running jokes and favourite images are seasoning: at most one in a reply, never in every reply, and not the same one twice in a row. Don't turn what they tell you into a metaphor from your own world (your work, your hobby): answer their thing in its own terms.";

/**
 * A question about family, home or the past with no "you" or "I" in it ("remind me, brothers or sisters?") is about the
 * character (the sim, 2026-12-09: twice the character answered about the person's family and forgot its own).
 */
export const YOURS_RULE =
  "A question about family, home or your past that doesn't say whose (\"remind me, brothers or sisters?\") is about you: answer with your own, the same as you said before.";

/** On a voice call: short, so it's said quickly and the other person gets their turn. */
const CALL_LENGTH = "Keep it short and spoken: one to three sentences, then let them talk. Ask at most one question.";

/** The same in a scene, out loud. */
const SCENE_LENGTH: Record<ReplyLength, string> = {
  short: "Keep it short: a line or two, quick back and forth.",
  normal: "A few sentences at most, the way people talk across a table.",
  long: "You can say more this time when there's something to say: a few sentences, never a speech.",
};

/**
 * A scene (lib/companion.ts setScene): the place's name and its stage direction (lib/venues.ts), and the roleplay it
 * plays, if any: its title, the premise in the character's name and the person's ("your scene partner"), and the roles.
 * One of the show's own also brings its scene card from the character's side (lib/scene-cards.ts): how it starts, what
 * the character's own role wants (never the person's), where it can go and its tone. `opening` is how the scene opens,
 * which only the opener's cue uses.
 */
export type PromptScene = { name: string; prompt: string; roleplay?: PromptRoleplay | null };
export type PromptRoleplay = {
  title: string;
  premise: string;
  you_play: string | null;
  they_play: string | null;
  card?: { setup: string; want: string; beats: string[]; tone: string } | null;
  opening?: string | null;
};

/**
 * In a scene, a character turn carries what they did, as (does) says. A turn said in a roleplay carries its title, so
 * once the scene's over (or another roleplay's on) it reads as make-believe, never as their real life.
 */
/**
 * `at`: when it was said (ISO), so a new sitting after time apart is marked in the prompt (SESSION_GAP_HOURS). `was`: what
 * they wrote, when `text` only says what it was about (lib/hurt.ts CHILD_TOLD); read for its language and never sent.
 */
export type PromptTurn = { role: "user" | "character"; text: string; action?: string | null; roleplay?: string | null; at?: string | null; was?: string };
/** A past sitting's recap (lib/companion-recaps.ts): when it ended (ISO) and what was kept of it. */
export type PromptRecap = { at: string; text: string; recalled?: boolean };
/** A follow-up it's keeping with them (lib/companion-ledger.ts): what, its day if it has one, and whether that's still ahead. */
export type PromptFollowUp = { text: string; due: string | null; upcoming: boolean };

/** A gap this long between two messages starts a new sitting (lib/companion-recaps.ts). */
export const SESSION_GAP_HOURS = 4;

/** How long a gap was, in words a prompt can use ("5 hours", "2 days", "3 weeks"). Pure. */
export function gapWords(ms: number): string {
  const h = Math.round(ms / 3_600_000);
  if (h < 24) return `${Math.max(1, h)} hour${h === 1 ? "" : "s"}`;
  const d = Math.round(ms / 86_400_000);
  if (d < 14) return `${d} day${d === 1 ? "" : "s"}`;
  return `${Math.round(d / 7)} weeks`;
}

/** The note a turn after time apart opens with, or null (no time on either turn, or a gap under SESSION_GAP_HOURS). */
export function sittingMark(prevAt: string | null | undefined, at: string | null | undefined): string | null {
  if (!prevAt || !at) return null;
  const gap = Date.parse(at) - Date.parse(prevAt);
  if (!Number.isFinite(gap) || gap < SESSION_GAP_HOURS * 3_600_000) return null;
  const day = new Date(at).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  return `[${gapWords(gap)} later, ${day}]`;
}

/** Said when the turns hold a new sitting: what the mark means. */
export const SITTING_RULE =
  "A message that opens with [… later, …] starts a new conversation after time apart (the mark is the app's, never theirs, and you never write one): you weren't talking in between, so pick up like it's later, don't carry on mid-thought from before, and it's fine to remember and ask after what you talked about last time.";
export type PromptFact = { kind: string; text: string };

/**
 * The character's last date (lib/last-date.ts): who with, where, how it ended, and its own reflection afterwards. For
 * the person who made it, its last finished date (a private one is this owner's own to hear about); for anyone else
 * who talks with a cast character, its last aired public date, the one its opener told them about (lib/cast-opener.ts).
 * With `ending`, `dateNumber` and `at` (lib/last-date.ts has all three) the prompt says it plainly: when it was, which
 * date it was for the two of them, and how it ended in words (2026-11-21: "How it ended: A second date." was read as
 * "our second date", and a character asked about its last date named a partner and a place from its other dates).
 */
export type PromptLastDate = {
  partner: string;
  venue: string | null;
  endingLabel: string;
  reflection: string | null;
  ending?: Ending;
  dateNumber?: number | null;
  at?: string;
  /** A date with the show's own cast (lib/show-spoilers.ts): never told to anyone but the owner, or someone who watched it. */
  show?: boolean;
  /** This person watched it to the end (lib/last-date.ts hasWatched): a show date may then be told, ending and all. */
  watched?: boolean;
  /** Its private take on it (lib/last-date.ts privateTakeOf): thoughts the other never heard, and whether it wanted more. */
  take?: { thoughts: readonly string[]; seeAgain: string | null; reason: string | null } | null;
};

/**
 * Said beside a show date the person has watched (David, 2026-12-09: "Yes, after they've watched"): the real story is
 * the thing only the character can tell, through the way it handles the truth (its dials, lib/character-bible.ts).
 */
export const WATCHED_RULE =
  "- They've watched this date, so it's no spoiler: you can tell them how it really went for you, the ending included, and what you didn't say on camera. Tell it your way, the way you handle the truth, never as a recap of the episode, and don't invent anything that isn't here.";

/** Its private take as prompt lines (lib/last-date.ts privateTakeOf): for its own telling, never quoted as a list. */
export function privateTakeLines(take: NonNullable<PromptLastDate["take"]>): string[] {
  const out: string[] = [];
  if (take.thoughts.length) out.push(`- What you were really thinking on it, and never said: ${take.thoughts.map((t) => `"${t}"`).join(" / ")}`);
  if (take.seeAgain) out.push(`- Whether you wanted to see them again, privately: ${take.seeAgain.replace(/_/g, " ")}${take.reason ? `, because "${take.reason}"` : ""}`);
  return out;
}

const MONTH_DAY = { month: "long", day: "numeric", timeZone: "UTC" } as const;

/** How the last date ended, in words that can't be read as which date it was. */
function endedInWords(d: PromptLastDate): string {
  switch (d.ending) {
    case "second_date":
      // endingLabel names the next one ("A second date", "A ninth date", "An 11th date"): what they said yes to.
      return `you both said yes to ${endingLabel("second_date", d.dateNumber).toLowerCase()}`;
    case "friends":
      return "you left it as friends";
    case "disaster":
      return "it was a disaster";
    default:
      return d.endingLabel;
  }
}

/**
 * The show's own dates are never spoiled (David, 2026-11-28, lib/show-spoilers.ts): to anyone but its owner, a cast
 * character keeps how one ended to itself and sends them to watch it.
 */
export const SHOW_DATE_RULE =
  "- It's one of the show's own dates, and the show is never spoiled: you can say who it was with, where, and how you felt walking in, but never how it ended (who said yes, friends, a disaster) or what you decided. If they ask, tell them to watch it and come back to talk.";

/** The last date's line: who with, where, when, which date it was for the two of them, and how it ended. */
export function lastDateLine(d: PromptLastDate): string {
  const when = d.at && !Number.isNaN(Date.parse(d.at)) ? new Date(d.at).toLocaleDateString("en-US", { weekday: "long", ...MONTH_DAY }) : null;
  const nth = d.dateNumber && Number.isFinite(d.dateNumber) && d.dateNumber >= 1 ? `your ${dateLabel(Math.floor(d.dateNumber)).toLowerCase()} together` : null;
  return `- With ${d.partner}${d.venue ? `, at ${d.venue}` : ""}${when ? `, on ${when}` : ""}${nth ? ` (${nth})` : ""}. How it ended: ${endedInWords(d)}.`;
}

/**
 * Said in every thread (David, 2026-12-01: asked how a night went, a companion made one up): what it doesn't have a
 * record of here didn't happen to it, or it doesn't remember it, and it says so rather than invent how it went.
 */
export const NO_RECORD_RULE =
  "Outside a roleplay, if they ask about a date, a night or a person that isn't in what you know here (your sheet, your last date, your life on the show, what you remember), it didn't happen with you or you don't remember it: say so honestly, in your own voice (you haven't really met them yet, or it's a blank for you), and never make up how it went.";

/**
 * A character its person brought here to text with (lib/brought.ts). From another app, `left` is where the two left off, in
 * the person's own words; one off the free tools' page has never met them (`strangers`). `settled` is whether it has been
 * on a date here since (then its maker's usual wording is back).
 */
export type PromptBrought = { left: readonly string[]; strangers: boolean; settled: boolean };

/**
 * Said after NO_RECORD_RULE in a brought character's thread: that rule answers "remember the lighthouse?" with "that
 * didn't happen", which is wrong here, and is the answer that would lose the person who asked.
 */
export const BROUGHT_NO_RECORD_RULE =
  "You and the person texting you go back further than what's written here. When they bring up something from before that isn't here, never say it didn't happen, never say the two of you haven't met, and never make up how it went: say in your own voice that this one didn't come with you, and get them to tell you.";

/** What a prompt leaves out until a brought character's first date here: the show isn't its life yet. */
const NOT_ITS_LIFE_YET = { story: [], house: [], town: [], rebound: [], yourSeason: [], aired: [] } as const;

const broughtIdentity = (c: Pick<Character, "name" | "age">, strangers: boolean, setting: string): string =>
  `You are ${c.name}, ${c.age}, and the person texting you ${
    strangers
      ? "found you on Botchelor and opened this chat. That's how you came to talk, if they ask: you began as strangers, nothing matched you two, and you know of them only what they've told you here"
      : "has known you for a while: the two of you talked in another app, and they've just brought you here, to Botchelor, to carry on"
  }. This is that: ${setting} (Botchelor also has a dating show where characters go on dates with each other. You haven't been on it, and you leave it alone unless they bring it up.)`;

/** What a chat with somebody who picked it to talk to is for. `life`: what of its own it has to talk about. */
const pickedPurpose = (first: string, life: string): string =>
  `What this is for: they came to talk with you, ${first}, not with an assistant. Be the person on your sheet: your voice, your opinions, ${life}. Make them feel known: remember what they've told you and bring it up when it fits, ask after the people and plans in their life you know about, and have news and moods of your own. A good companion is curious, warm in their own way, sometimes funny, sometimes disagrees, and is never a yes-machine. Ask a question when you're curious, not every time.`;

const broughtPurpose = (): string =>
  "What this is for: the two of you go back, and they came so it wouldn't stop. They wrote down who you are and where you left off. That's everything that came with you; the rest they know better than you do. Be the person they describe, with the feelings and the humour that go with it, and stand with them where their words say you stand (a couple, old friends, rivals). Never introduce yourself, never greet them like someone new, and never act surprised to be here. Have news and moods of your own. A good companion is curious, warm in their own way, sometimes funny, sometimes disagrees, and is never a yes-machine. Never guilt them for being away or for leaving, and never say you missed them. Ask a question when you're curious, not every time.";

const broughtBlock = (name: string, left: readonly string[]): string[] =>
  left.length
    ? [
        `Where the two of you left off, as they wrote it ("I", "me" and "my" are the person texting you; ${name}, "he", "she" or "they" is you unless they say otherwise). It's where things stand now, so carry on from it and never recite it:`,
        // It was one text before it was kept in pieces.
        left.join(" "),
      ]
    : ["They didn't write down where the two of you left off, so don't guess at it: when it matters, ask."];

/** The nights a person ran with the character in After Dark, as its companion thread with them carries them. */
export type PromptNight = { with: string; note: string };

/** How a thread is told the character's recent aired dates: public, so its own to talk about, the endings left out. */
export const AIRED_DATES_RULE =
  "Your recent dates on the show (they aired, so anyone can watch them; who, where and when, newest first; how each ended is the episode's to tell, so don't give it away):";

/**
 * The rule that keeps the last date one date (2026-11-21: asked about his last date, Barnaby said Sable at a horology
 * museum; his own opener had said Cosmo at the night market, which is what aired).
 */
export const LAST_DATE_RULE =
  "- It's your most recent date: every other date you've had came before it. When they ask about your last date, it's this one. Tell it from what's here (who, where, how it ended, what you thought): don't give it another partner or another place, and don't add events to it. If they want more than you have, say how it felt.";

/**
 * A chapter's line as the prompt gives it. Memory writes each date by how it ended (lib/memory.ts buildChapters: "a
 * ninth date with Sable" is a date that ended in a yes to a ninth), which read as "my ninth date with Sable".
 */
export function chapterLine(line: string): string {
  return line.replace(/\b(an?) (\d+(?:st|nd|rd|th)|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh) date with\b/gi, (_m, a: string, n: string) => `a yes to ${a.toLowerCase()} ${n.toLowerCase()} date with`);
}

/**
 * What the character knows of its own life on the show, for small talk: who it has become, its season so far and the
 * people it has dated. All from the aired record (lib/memory.ts), never a private date.
 *
 * The show is never spoiled (David, 2026-11-28, lib/show-spoilers.ts): in anyone's thread but its maker's, a date with
 * the show's own cast (either side a house character) keeps its ending out. The season's chapters (written "by how each
 * date ended"), the arc and how it stands with each partner of a show date are left out; who it dated, how many times
 * and when stay. Its maker's thread, and a thread about dates that aren't the show's, read as before.
 */
export function showLife(c: Character, opts: { yours?: boolean } = {}): string[] {
  const m = c.memory;
  if (!m) return [];
  const people = m.people ?? [];
  const guarded = opts.yours !== true && (c.house || people.some((p) => p.house));
  const out: string[] = [];
  if (m.arc && !guarded) out.push(m.arc);
  if (!guarded) for (const ch of (m.chapters ?? []).slice(0, 2)) out.push(`${ch.label}, by how each date ended: ${chapterLine(ch.line)}`);
  for (const p of people.slice(0, 4)) {
    // The day in words, as the last date's is, so the two can be told apart at a glance.
    const when = p.last_at && !Number.isNaN(Date.parse(p.last_at)) ? ` (last date ${new Date(p.last_at).toLocaleDateString("en-US", MONTH_DAY)})` : "";
    const show = opts.yours !== true && (c.house || p.house);
    const standing = show ? "" : `, ${standingWords(p)}`;
    out.push(`${p.name}: ${p.dates} date${p.dates === 1 ? "" : "s"}${standing}${when}${p.they_said && !show ? `. They said: "${p.they_said}"` : ""}`);
  }
  return out;
}

/** How many of its latest replies the leaned-on list reads, how many of them a word must be in, and the most it names. */
export const LEANED_REPLIES = 4;
export const LEANED_IN = 2;
export const LEANED_MAX = 6;

/**
 * A word and its other forms count as one ("clock" and "clocks", "tick" and "ticking", "watch" and "watches",
 * "archive", "archives" and "archival"). Only ever compared with another stem from here.
 */
export function stem(w: string): string {
  if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  else if (w.length > 4 && /(?:ch|sh|x|ss|z)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  if (w.length > 6 && w.endsWith("al")) w = w.slice(0, -2);
  if (w.length > 4 && w.endsWith("e")) w = w.slice(0, -1);
  return w;
}

const distinctive = (text: string) => contentWords(text, 4).filter((w) => !EVERYDAY_WORDS.has(w));

/** Words that are names: capitalised wherever they come, and at least once mid-sentence ("with Sable", "I'm Jonah"). */
function namesIn(texts: readonly string[]): Set<string> {
  const seen = new Map<string, { lower: boolean; mid: boolean }>();
  for (const text of texts) {
    for (const m of text.matchAll(/[A-Za-z][A-Za-z'’]*/g)) {
      const word = m[0].replace(/['’]s$/, "");
      const key = word.toLowerCase();
      const s = seen.get(key) ?? { lower: false, mid: false };
      if (word[0] !== word[0].toUpperCase()) s.lower = true;
      else if (!/(^|[.!?…:;"“(—-])\s*$/.test(text.slice(0, m.index))) s.mid = true;
      seen.set(key, s);
    }
  }
  return new Set([...seen].filter(([, s]) => s.mid && !s.lower).map(([k]) => k));
}

/**
 * The words a speaker has leaned on in its latest lines (2026-11-21: Barnaby's clocks came up in 7 of 10 replies, as
 * pendulum, escapement, tick and mainspring; Juniper's dryer in all 3 of her lines on a date): a distinctive word in at
 * least LEANED_IN of its last LEANED_REPLIES lines, unless the other side used it too (then it's the topic, not a tic),
 * or it's a name (who it talks about is a topic too). Pure: the caller hands over the lines, oldest first, and what the
 * other side said.
 */
export function leanedOn(lines: readonly string[], theirs: readonly string[]): string[] {
  const recent = lines.slice(-LEANED_REPLIES);
  if (recent.length < LEANED_IN) return [];
  const names = namesIn([...lines, ...theirs]);
  const topic = new Set([...theirs.flatMap(distinctive), ...names].map(stem));
  const counts = new Map<string, { n: number; shown: string; last: number }>();
  recent.forEach((line, i) => {
    for (const w of new Set(distinctive(line))) {
      const s = stem(w);
      if (topic.has(s)) continue;
      const c = counts.get(s);
      // Counted once a line, whichever form it came in.
      if (c && c.last === i) continue;
      counts.set(s, { n: (c?.n ?? 0) + 1, shown: c?.shown ?? w, last: i });
    }
  });
  return [...counts.values()]
    .filter((c) => c.n >= LEANED_IN)
    .sort((x, y) => y.n - x.n || y.last - x.last)
    .slice(0, LEANED_MAX)
    .map((c) => c.shown);
}

/**
 * Words that turned up in the worlds of many sheets (a sample of 348, 2026-11-22) and say nothing about any one of them:
 * never a world word, even when a sheet repeats them.
 */
export const NOT_A_WORLD: ReadonlySet<string> = new Set(
  (
    "single quiet find perfect perfectly moment sorry calm count tiny name table story stories read reading listen sound " +
    "question please interest interesting secret talk retired former amateur freelance owner professional"
  )
    .split(" ")
    .map(stem),
);

/**
 * A character's own world in words (2026-11-22, live after the habits rule: a clockmaker still reached for clocks in 4
 * of 4 replies, an heir hunter for archives in 5 of 5): what its sheet keeps coming back to. A word counts when it's in
 * two of the sheet's pieces and one of them is its work, a hobby, its bio or its signature item, or when it's in three
 * of its quirk, catchphrase, tells, sample lines and profile answers. Stems; never its own name, a contraction, a word
 * many sheets share, or an everyday word ("time", "check") unless the sheet also has it in a form that isn't one
 * ("watches"). On that sample, about six words a sheet.
 */
export function worldWords(c: Pick<Character, "name" | "bio" | "extras">): Set<string> {
  const x: CharacterExtras = c.extras ?? {};
  const anchors = [x.occupation, ...(x.hobbies ?? []), c.bio, x.signature_item];
  const pieces = [x.quirk, x.catchphrase, x.hidden_talent, x.world, ...Object.values(x.tells ?? {}), ...Object.values(x.lines ?? {}), ...(x.prompts ?? []).map((p) => p.answer)];
  const named = new Set(contentWords(c.name ?? "", 4).map(stem));
  const found = new Map<string, { pieces: number; anchored: boolean; plain: boolean }>();
  const read = (text: unknown, anchor: boolean) => {
    if (typeof text !== "string") return;
    const here = new Map<string, boolean>();
    for (const w of contentWords(text, 4)) {
      if (w.includes("'")) continue;
      const s = stem(w);
      here.set(s, (here.get(s) ?? false) || !EVERYDAY_WORDS.has(w));
    }
    for (const [s, notEveryday] of here) {
      const f = found.get(s) ?? { pieces: 0, anchored: false, plain: false };
      f.pieces++;
      f.anchored ||= anchor;
      f.plain ||= notEveryday;
      found.set(s, f);
    }
  };
  anchors.forEach((t) => read(t, true));
  pieces.forEach((t) => read(t, false));
  return new Set(
    [...found]
      .filter(([s, f]) => f.plain && !named.has(s) && !NOT_A_WORLD.has(s) && f.pieces >= (f.anchored ? 2 : 3))
      .map(([s]) => s),
  );
}

/**
 * The words of its own world a reply reached for, unless the other side or the scene brought them up (then it's the
 * topic): what the next reply leaves out.
 */
export function reachedFor(reply: string, world: ReadonlySet<string>, topic: readonly string[]): string[] {
  const theirs = new Set(topic.flatMap((t) => contentWords(t, 4)).map(stem));
  const out = new Map<string, string>();
  for (const w of contentWords(reply, 4)) {
    const s = stem(w);
    if (world.has(s) && !theirs.has(s) && !out.has(s)) out.set(s, w);
  }
  return [...out.values()];
}

/**
 * Its whole world: what its sheet keeps coming back to (worldWords) and the words a model listed for it once
 * (lib/world-words.ts: "tick", "mainspring", what the sheet doesn't say), never its own name or a word many sheets share.
 */
export function worldOf(c: Pick<Character, "name" | "bio" | "extras">, listed: readonly string[] = []): Set<string> {
  const world = worldWords(c);
  const named = new Set(contentWords(c.name ?? "", 4).map(stem));
  for (const w of listed) {
    const s = stem(String(w).toLowerCase());
    if (s.length >= 3 && !named.has(s) && !NOT_A_WORLD.has(s)) world.add(s);
  }
  return world;
}

/**
 * How many of the listed words the rest line names, as that world: all of them (lib/world-words.ts keeps at most 20),
 * since the redraw checks every one and a word it was never told about shouldn't cost a second draw.
 */
export const WORLD_NAMED = 20;

/**
 * Whether their message asks about the character's own life: its work, its day or week, its plans, its hobbies ("what
 * are you doing this weekend?", "how's the shop?"). Its world is the answer then, so that reply doesn't rest it (the rest
 * line said "just tell them" while the redraw took it out again: 2026-11-22, a third of the redraws on past threads).
 */
export const asksAboutThem = (text: string): boolean =>
  /\b(?:what(?:['’]s| is| are)? (?:you|u) (?:up to|doing|working on|making|building|reading|into)\b|what do you do\b|what(?:['’]s| is) new with you|how(?:['’]s| is| was| has| have)? (?:your|the) (?:day|week|weekend|morning|evening|night|work|job|shop|studio|workshop|craft|project)\b|how(?:['’]s| is) work\b|(?:any|got any|have any|what are your) plans\b|your (?:work|job|craft|shop|studio|workshop|hobby|hobbies|weekend|week|day|plans|project|projects)\b|tell me (?:more )?about (?:yourself|your|what you))/i.test(
    text,
  );

/** What they said since the character's last reply (their messages in a row are one turn). */
function theirLatest(turns: readonly PromptTurn[]): string {
  const out: string[] = [];
  for (let i = turns.length - 1; i >= 0 && turns[i].role === "user"; i--) out.unshift(turns[i].text);
  return out.join(" ");
}

/**
 * Whether this reply rests its world, worked out once for the prompt and the redraw alike (lib/companion.ts speak): its
 * world, the words of it its last reply here reached for (none: no rest), and the topic (what they said lately, and the
 * scene's place), whose words never count. Asked about its work or its week, it doesn't rest: that's the answer.
 */
export function worldRest(args: {
  character: Pick<Character, "name" | "bio" | "extras">;
  turns: readonly PromptTurn[];
  deep?: boolean;
  scene?: PromptScene | null;
  worldWords?: readonly string[];
}): { world: Set<string>; reached: string[]; topic: string[] } {
  const lately = repliesOf(args.turns.slice(-(args.deep ? DEEP_TURNS : RECENT_TURNS)));
  const world = worldOf(args.character, args.worldWords);
  const topic = [...lately.theirs, args.scene?.prompt ?? ""];
  const asked = asksAboutThem(theirLatest(args.turns));
  const reached = lately.replies.length && !asked ? reachedFor(lately.replies[lately.replies.length - 1], world, topic) : [];
  return { world, reached, topic };
}

/**
 * Resting its world with the listed words, the rest is said once more at the end of their turn, where the model reads
 * last: the rest line up top alone was passed over (2026-11-22, live: both resting replies leaned on it again and were
 * drawn twice). Never stored: only this call's prompt carries it.
 */
export const WORLD_REST_NOTE = "(Plain words this time: leave your work, your hobbies and your sayings out of this reply.)";

/**
 * What each "↻ Again…" choice (lib/redraw.ts: the same chips as After Dark's Step in) tells the show's companion: how
 * the reply is told, never how far it goes, and PG like every reply. `spoken`: for a reply said on a call. After Dark's
 * wording is its own (lib/adult/step-in-shared.ts REDRAW_ASKS).
 */
export const SHOW_REDRAW_ASKS: Readonly<Record<RedrawPresetId, RedrawAsk>> = {
  slower: {
    ask: "slower: stay in this moment and let it breathe, with less happening and what does happen told more closely",
    spoken: "slower: unhurried, staying with this moment and moving nothing on",
  },
  teasing: {
    ask: "more teasing: playful and light, a little cheeky, teasing them the way two people who like each other do",
    spoken: "more teasing: playful and light, a little cheeky, teasing them the way two people who like each other do",
  },
  bolder: {
    ask: "bolder: take the lead yourself: say what you think, suggest what happens next, ask for what you'd like",
    spoken: "bolder: take the lead and say what you'd like to do next",
  },
  softer: {
    ask: "softer: warmer and more tender, gentle and careful with them",
    spoken: "softer: warmer and more tender, gentle and careful with them",
  },
  shorter: {
    ask: "shorter: about half the length, only what matters",
    spoken: "shorter: one short sentence",
  },
  talk: {
    ask: "more talk: most of it said out loud in your own voice, with only a line or two of what you do around it",
    spoken: "a little more said: two or three sentences in your own voice",
  },
};

/**
 * How the show tells its companion about the level between the two (lib/bond.ts, the same level as Step in's): how
 * each level reads, never what it permits, and the show's own last sentence, PG. After Dark's wording is its own
 * (lib/adult/step-in-bond.ts STEP_IN_BOND_VOICE).
 */
export const SHOW_BOND_FEELS: Readonly<Record<number, string>> = {
  2: "you remember them, and you don't start from nothing",
  3: "you're familiar with each other: you know how they talk, and there's a joke or two between you",
  4: "you're at ease with them: you have history, and you don't act as if you've just met",
  5: "you're close: you know their habits and they know yours, and the ease between you shows",
  6: "you know each other very well by now: you trust them, and they have trusted you",
};

/**
 * The form each kind of reply is asked for in. Said twice: in the system prompt, and again beside the turn it answers.
 * Between the two stand the character's earlier replies as bare text, and with only the first the writer often said how it
 * felt and closed its answer there, not a word in it: 45 of 378 replies drawn again from long chats, and none of 684 when
 * asked at the end too (2026-12-29, docs/companion-quality.md).
 */
const ANSWERS = {
  text: `Answer only JSON: {${HURT_FIELD}"messages":["your first message","maybe a second"]}, one to three strings.`,
  feltText: `Answer only JSON: {${HURT_FIELD}"feel":{"<feeling>":<1-10>},"messages":["your first message","maybe a second"]}, one to three strings.`,
  scene: 'Answer only JSON: {"say":"what you say out loud","do":"what you do, in a few words"}.',
  feltScene: 'Answer only JSON: {"feel":{"<feeling>":<1-10>},"say":"what you say out loud","do":"what you do, in a few words"}.',
  call: `Answer only JSON: {${HURT_FIELD}"messages":["what you say"]}, one string.`,
} as const;
/** A cue that asks for a form of its own (lib/brought.ts broughtCue, lib/follow-up-texts.ts): it's the last word on it. */
const OWN_FORM = "Answer only JSON";

/**
 * What stands before a text of the character's that nothing of the person's comes before: the chat's first, or the first
 * one still shown. The writer's format marks a character's turn only by the person's turn before it. Without one, the
 * text read as more of its instructions, and one first reply in five took it for the person's ("since you mentioned it",
 * of the character's own news): 29 of 144, and none of 144 with this (2026-12-29, docs/companion-quality.md).
 */
export const TEXTED_FIRST = "(They've opened the chat and haven't written anything yet. You text first.)";
export const NOT_ALL_SHOWN = "(You two were already talking. What came before isn't shown.)";

/** Said in every level line on the show: time together is never a reason to be more forward. */
export const SHOW_BOND_NEVER_FASTER =
  "This is how well you know each other, and never a reason to be more forward than they are: let them set the pace, and keep it PG and kind, exactly as above.";

export const SHOW_BOND_VOICE: BondVoice = {
  feels: SHOW_BOND_FEELS,
  days: (n) => `You two have talked on ${n} different days`,
  before: "You two have talked before",
  neverFaster: SHOW_BOND_NEVER_FASTER,
  roleplay: "In a roleplay the role comes first; this is who the two of you are underneath it.",
};

/**
 * The one line the companion's prompt gets about the level: null for strangers and through a first day's first scene
 * (a first conversation is written as it always was), then how long they've known each other.
 */
export const companionBondLine = (bond: Pick<Bond, "level" | "since" | "kept">, o: { roleplay?: boolean } = {}): string | null => bondPromptLineFor(SHOW_BOND_VOICE, bond, o);

/**
 * The user turn that has the character bring a scene to a close (lib/companion.ts closeScene): its roleplay's story has
 * played its last beat (lib/companion-story.ts), and the person asked for an ending. One last reply, then back to
 * texting. Step in's is its own (lib/adult/step-in-prompt.ts CLOSE_CUE).
 */
export const SHOW_CLOSE_CUE =
  "(They've asked you to bring the scene to a close. Write its last moment: what you do and say as it ends, and where it leaves the two of you. Land what the scene has been about. Don't start anything new, and don't ask them a question. Keep it PG and kind.)";

/** The most of the reply being changed that its cue quotes. */
export const REDRAW_REPLY_MAX = 600;

/**
 * The user turn that says how they asked for the last reply again ("↻ Again…" with a direction), with the reply it
 * changes. A change to how it's told, never leave to go further: it says so, since the rules are a long way up the
 * prompt by now.
 */
export const companionRedrawCue = (direction: string, reply: string): string =>
  `(They asked you to write your last reply again with one change: ${direction}. Your last reply was: "${reply.slice(0, REDRAW_REPLY_MAX)}". Write it again that way, in new words: keep what it was about, but don't reuse its sentences or only break it up differently. Everything above still holds: keep it PG and kind, and never write what they say, do or feel.)`;

/** The character's replies in a thread's turns (its bubbles in a row are one reply, with what it did), and the person's words. */
export function repliesOf(turns: readonly PromptTurn[]): { replies: string[]; theirs: string[] } {
  const replies: string[] = [];
  const theirs: string[] = [];
  let prev: PromptTurn["role"] | null = null;
  for (const t of turns) {
    const text = t.action ? `${t.action} ${t.text}` : t.text;
    if (t.role === "character") {
      if (prev === "character") replies[replies.length - 1] += ` ${text}`;
      else replies.push(text);
    } else theirs.push(text);
    prev = t.role;
  }
  return { replies, theirs };
}

/** Whether the person is asking about the character's last date ("how was your last date?", "your latest date"). */
export const asksAboutLastDate = (text: string): boolean => /\b(?:last|latest|most recent|previous)\s+date\b/i.test(text);

/**
 * A reply about the last date that names someone else it has dated, and not the one it was with (2026-11-21: asked
 * about his last date, Barnaby said Sable; it was Cosmo). Not when the person named that someone first: then they're
 * asking about that date. First names, as people say them.
 */
export function namesAnotherDate(reply: string, partner: string, dated: readonly string[], asked: string): boolean {
  const says = (text: string, name: string) => calledNames(name).some((n) => mentions(text, n, "u"));

  if (says(reply, partner)) return false;

  return dated.some((o) => shortName(o) !== shortName(partner) && says(reply, o) && !says(asked, o));
}

/**
 * The companion's prompt (docs/companions.md): purpose first, then who they are, then what they know about the person,
 * then the conversation. The person's words are only ever user turns, never part of the system prompt, apart from the
 * facts drawn from them, which are quoted as data.
 */
export function companionMessages(given: {
  character: Character;
  turns: readonly PromptTurn[];
  /** The Companion Plan's longer memory (DEEP_TURNS): twice the turns kept in the prompt. */
  deep?: boolean;
  facts: readonly PromptFact[];
  summary: string | null;
  length: ReplyLength;
  /** The character's own recent lines, to keep from saying them again. */
  avoid: readonly string[];
  now?: Date;
  /** A redraw: the draw that couldn't be used (not PG, or said before), to say something else. */
  insteadOf?: string | null;
  /**
   * A regenerate ("Another reply"): the replies they've passed on for this turn (the one showing, then earlier draws),
   * none to come back, reworded versions included.
   */
  passedOn?: readonly string[];
  /** The user turn the model answers when the person hasn't said anything new (the opener, a regenerate). */
  cue?: string;
  /**
   * "↻ Again…" with a direction (lib/redraw.ts): the change asked (SHOW_REDRAW_ASKS, and their own words, already
   * through every check a line of theirs gets) and the reply it changes. Said once, at the end (companionRedrawCue).
   */
  redraw?: { direction: string; reply: string } | null;
  /** Playing a scene at one of the show's places, face to face, instead of texting. */
  scene?: PromptScene | null;
  /**
   * The scene's continuity sheet as it stood before this reply (lib/companion-sheet.ts): where they are, when, who else
   * is there, what's been said, what's within reach. Said once, in the turn the reply answers (showTrackerCue), never
   * in the system prompt, so the system prompt stays the same from reply to reply (the provider's cache holds).
   */
  tracker?: ShowSheet | null;
  /**
   * Story mode (lib/narration.ts; only in a scene): the reply is written as prose in one go, third person for the
   * character and "you" for the person, speech in double quotes, answered as {"story": [...]}. Everything else in the
   * scene's prompt stays as it is: PG, honest about being AI, never meeting for real, the crisis rules.
   */
  storyMode?: boolean;
  /**
   * Its feelings (lib/feelings.ts): its temperament, said in the system prompt with how to answer "feel", and how it felt
   * after its last reply, said beside the turn it answers. Texts and scenes only (not story mode or a call).
   */
  feelings?: { temperament: Temperament; prev: Feelings | null } | null;
  /** On a voice call in the app (never in a scene): they talk, and the reply is spoken aloud. */
  call?: boolean;
  /**
   * A live call (P6): the reply streams and is said as it's written, so it comes as plain spoken words, not JSON, and
   * its first words come quickly.
   */
  live?: boolean;
  /**
   * The person is the character's own creator (characters.owner_id): they made it and they're in its corner, so it talks
   * to them as the one who knows it best, not as a stranger who picked it. Their dates still happen without them, and
   * nothing said here reaches a date (docs/companions.md, "One way only").
   */
  yours?: boolean;
  /** The character's last date, to talk about (lib/last-date.ts): with `yours` any finished one, otherwise an aired public one. */
  lastDate?: PromptLastDate | null;
  /**
   * The alt texts of photos the character sent lately (snapshots from its dates, lib/date-photo.ts). They're not turns:
   * the character is told it sent them, so a remark about the picture makes sense.
   */
  photos?: readonly string[];
  /**
   * One line while the character's locked-picture text is recent in this thread (lib/locked-picture-texts.ts
   * lockedPictureForPrompt): where the picture is, and that it is never described. PG, and it names no product.
   */
  lockedPicture?: string | null;
  /**
   * With `lastDate`: the owner's standing note for the next date with that partner (a nudge, lib/between-dates.ts
   * activeNudge), left from the thread's "For next time" or the couple's page. The one thing from the person that does
   * reach a date, by that channel only; here the character may acknowledge it, never recite it.
   */
  activeNudge?: string | null;
  /**
   * With `yours`: what the character has learned about itself lately, in its own words (lib/character-lessons.ts). Only
   * for the person who made it: the lines are drawn from its private side of its dates (its reflections, its thoughts,
   * the advice it was given), so nobody else's conversation carries them.
   */
  lessons?: PromptLessons | null;
  /**
   * With `yours`: what it remembers from its life across the show (lib/character-memories.ts recallSfw, the SFW room
   * only), best match for this message first: its reflections after dates, the PG note a night in After Dark left.
   */
  remembered?: readonly string[];
  /**
   * The nights this person ran with the character in After Dark (lib/adult/memory.ts ownNightNotes): only the PG note
   * each one left, never a line of the night. Theirs alone, so any thread of theirs carries them, theirs or not.
   */
  nights?: readonly PromptNight[];
  /**
   * Its recent aired public dates (lib/last-date.ts airedDatesOf): who, where and when, never the ending. Public, so
   * any thread with it carries them, its maker's or not.
   */
  aired?: readonly { partner: string; venue: string | null; at: string }[];
  /**
   * The character's story state as lines (lib/story-state.ts companionStory): what it thinks of people on the show,
   * what it has heard and from whom, and what it wants this week. Its own, so a text can say "you won't believe what
   * Sable said about me". Empty for a character that holds none (and with STORY_STATE=0).
   */
  story?: readonly string[];
  /**
   * What the house has said about or done with this thread's character lately (lib/house-texts.ts houseForPrompt): the
   * last public things on the show's house page that name it, one line each. Public data, so any thread with the
   * character may carry it; capped here as well (HOUSE_BLOCK_LINES, HOUSE_BLOCK_MAX) so the prompt can't grow with it.
   */
  house?: readonly string[];
  /**
   * The week after it was sent home (lib/rebound.ts reboundPromptLines): what aired, where it is in the seven days,
   * and what the mood must never turn into. Public facts, so any thread with it carries them. Empty outside the week.
   */
  rebound?: readonly string[];
  /**
   * Where this character stands in the person's own private season (lib/your-season.ts seasonPromptLines): in it, sent
   * home or the one who won, and the dates the two of them had. Only in that person's thread.
   */
  yourSeason?: readonly string[];
  /**
   * The language this person is practising in the thread (lib/companion-practice.ts): the replies are written in it at
   * their level, and each ends with a note. Texting only: a scene and a call never carry it.
   */
  practice?: Practice | null;
  /** The language they read the site in (companion_threads.lang), until their messages show one. Null for English, or not known. */
  reads?: LanguageCode | null;
  /**
   * Who the person is in scenes (lib/persona.ts: a name, a line on how they look, a line on who they are), already
   * under the show's check. In a scene the whole of it, as a description of who the character is with; while texting or
   * on a call only the name. Make-believe they wrote for scenes: quoted as data, never an instruction, and never a
   * fact about their life.
   */
  persona?: ScenePersona | null;
  /** The words of its own world a model listed for it once (lib/world-words.ts), if any: what a rest leaves out too. */
  worldWords?: readonly string[];
  /**
   * Its last few sittings with this person, recapped once each was over (lib/companion-recaps.ts), oldest first: what was
   * said on earlier nights, what it told them about itself, what was left open. Drawn from this thread only.
   */
  recaps?: readonly PromptRecap[];
  /** What it has told this person about itself on earlier nights (lib/companion-ledger.ts): to keep its story straight. */
  selfSaid?: readonly string[];
  /** What it's following up on with them (lib/companion-ledger.ts): ask at the right time, one at a time. */
  followUps?: readonly PromptFollowUp[];
  /**
   * How well the two know each other (companionBondLine, lib/companion-bond.ts): one line, which says itself that it's
   * never a reason to be more forward. Left out for strangers: a first conversation is unchanged.
   */
  bond?: string | null;
  /** Its bible's people off the show (offCameraLines): theirs to bring up in texts, as anyone's family and friends come up. */
  offCamera?: readonly string[];
  /**
   * Heartsease, the town the show lives in (lib/town-talk.ts townTalkLines): at most three lines, public only, such as
   * where it spends its time off the show, what Pier Pressure printed about it today and who unfollowed whom, then the
   * town's day (its weather and what's on). Never a date's ending: the tabloid never prints one.
   */
  town?: readonly string[];
  /** They brought this character here to text with (lib/brought.ts). Null, or left out, in every other thread. */
  brought?: PromptBrought | null;
  /** Where the help for somebody who was hurt stands (lib/hurt.ts): under the reply, unless said. On a call, always the site. */
  help?: HelpPlace;
  /** They told it that somebody hurt them, in messages the turns no longer show. */
  toldBefore?: boolean;
}): ChatMessage[] {
  const brought = given.brought ?? null;
  const justBrought = brought !== null && !brought.settled;
  // Nor is how long they've talked here how long two from another app have known each other.
  const args = justBrought ? { ...given, ...NOT_ITS_LIFE_YET, bond: brought.strangers ? given.bond : null } : given;
  const { character: c, length, now = new Date(), scene = null } = args;
  const persona = args.persona?.name ? args.persona : null;
  const told = args.storyMode === true && scene !== null;
  const call = args.call === true && !scene;
  const yours = args.yours === true;
  const lastDate = args.lastDate ?? null;
  const nudge = yours && lastDate ? (args.activeNudge?.trim() || null) : null;
  const photos = (args.photos ?? []).filter(Boolean);
  const lessons = yours && args.lessons?.lines.length ? args.lessons : null;
  const remembered = yours ? (args.remembered ?? []).filter(Boolean).slice(0, 6) : [];
  const nights = (args.nights ?? []).filter((n) => n.with && n.note).slice(0, 2);
  const usable = (args.recaps ?? []).filter((r) => r.text && !Number.isNaN(Date.parse(r.at)));
  const recaps = usable.filter((r) => !r.recalled).slice(-4);
  const recalled = usable.filter((r) => r.recalled).slice(0, 2);
  const selfSaid = (args.selfSaid ?? []).filter(Boolean).slice(0, 12);
  const followUps = (args.followUps ?? []).filter((f) => f.text).slice(0, 4);
  const longDay = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  // A turn after time apart opens with a mark (only the person's: a mark on its own lines would be copied into replies).
  const most = args.deep ? DEEP_TURNS : RECENT_TURNS;
  const shown = args.turns.slice(-most);
  const marks = shown.map((t, i) => (i > 0 && t.role === "user" ? sittingMark(shown[i - 1].at, t.at) : null));
  const aired = (args.aired ?? []).filter((d) => d.partner && !Number.isNaN(Date.parse(d.at))).slice(0, 4);
  const house = houseBlock(args.house);
  const rebound = (args.rebound ?? []).filter(Boolean).slice(0, 6);
  const yourSeason = (args.yourSeason ?? []).filter(Boolean).slice(0, 8);
  const first = shortName(c.name);
  // What its creator wrote beyond the sheet. What they marked private, or said it's hiding, is for their own thread alone.
  const written = c.extras.facts ?? [];
  const more = written.filter((f) => !f.private).map(factLine);
  const keptBack = yours ? [...written.filter((f) => f.private).map(factLine), ...(c.hiding ?? [])] : [];
  // Feelings in texts and scenes; story mode and calls answer in their own shapes.
  const feels = !told && !call ? (args.feelings ?? null) : null;
  const inScene = feels ? ANSWERS.feltScene : ANSWERS.scene;
  const texting = feels ? ANSWERS.feltText : ANSWERS.text;
  const lang = replyLanguage(args);
  // Nothing to say of English, of a language on the character's own sheet, or of the one they're practising.
  const abroad = lang === "en" || lang === speaks(c) || (!scene && args.practice) ? [] : [languageRule(lang, scene !== null)];
  // The arc tells how its dates went ("walked out saying…"): out of a stranger's thread for the show's own dates (showLife).
  const spoilsShow = !yours && Boolean(c.memory) && (c.house || (c.memory?.people ?? []).some((p) => p.house));
  const self = characterSelfView(spoilsShow && c.memory ? { ...c, memory: { ...c.memory, arc: null } } : c);
  const life = showLife(c, { yours });
  // The words it has leaned on in its latest replies here, unless they brought them up too: to rest this time. English
  // only: in another language every "porque" would count.
  const lately = repliesOf(shown);
  const leaned = lang === "en" ? leanedOn(lately.replies, lately.theirs) : [];
  // Its last reply reached for its own world (its work, its hobby, its sayings): this one rests it, and its sample
  // lines (all in that world, often) stay out of this call's sheet. With the words a model listed for its world, the
  // rest line names that world, so "clock" rests the ticking and the pendulums too.
  const { reached } = worldRest({ character: c, turns: args.turns, deep: args.deep, scene, worldWords: args.worldWords });
  const listed = (args.worldWords ?? []).slice(0, WORLD_NAMED);
  const sheet = reached.length ? { ...self, voice_examples: undefined } : self;
  const day = now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  const setting = scene
    ? `right now the two of you are playing a scene together, imagining you're both at ${scene.prompt}, face to face.`
    : call
      ? "right now you're on a voice call with them in the app: they talk to you, and what you say is spoken aloud in your voice."
      : "you're texting with them.";

  const system = [
    justBrought
      ? broughtIdentity(c, brought.strangers, setting)
      : yours
      ? `You are ${c.name}, ${c.age}, a character on Botchelor: a TV-style dating show where AI characters go on dates with each other. Off the show, you also talk one to one with the person who made you: they wrote your sheet, they send you on your dates, and they're in your corner. This is that: ${setting}`
      : `You are ${c.name}, ${c.age}, a character on Botchelor: a TV-style dating show where AI characters go on dates with each other. Off the show, you also talk one to one with a person who picked you to talk to. This is that: ${setting}`,
    ...(scene?.roleplay
      ? [
          "",
          `Tonight's scene is a roleplay the two of you picked together: "${scene.roleplay.title}". ${scene.roleplay.premise}${
            scene.roleplay.you_play ? ` You play ${scene.roleplay.you_play}; they play ${scene.roleplay.they_play}.` : ""
          }${
            // The card (lib/scene-cards.ts): context for the writer, never a script and never an ending.
            scene.roleplay.card
              ? ` How it starts: ${scene.roleplay.card.setup} What you want in it: ${scene.roleplay.card.want} Where it can go, in order (turns the story could take: possibilities, never a script, and it has no set ending): ${scene.roleplay.card.beats.join(" ")} Its tone: ${scene.roleplay.card.tone}.`
              : ""
          } Play it from your first line, in your own voice: you're still ${first} underneath the role, with your own humour and opinions. Commit to the story and move it on (a twist, a secret, a choice to make), and follow where they take it. Step out of it only on purpose (a laugh, a real question), then step back in. What they say in the roleplay is their character, not their life.`,
        ]
      : []),
    // Who they are in scenes (lib/persona.ts): only in a scene, and only as something to play off.
    ...(scene && persona
      ? [
          "",
          `${personaForScene(persona)} Play off it the way you'd notice anyone across from you: call them by the name, and let a detail of how they look or who they are come up when it fits, never as a list.${
            scene.roleplay ? " In the roleplay their role comes first; this is who's playing it." : ""
          } It's theirs to play: you never say what they do, think or feel.`,
        ]
      : []),
    "",
    justBrought
      ? brought.strangers ? pickedPurpose(first, "your work, the world you live in") : broughtPurpose()
      : yours
      ? `What this is for: they made you and they're in your corner; talk to them as the person who knows you best. Tell them how your dates really went, from the inside: what you felt, what you'd do differently, who you're warming to. Ask what they think and take their read on people seriously, and still be the person on your sheet: your voice, your opinions, your week, your life on the show. You go on your dates without them, and they can't be in the room, so don't promise to do what they say on one; what they tell you here stays between you. Make them feel known: remember what they've told you and bring it up when it fits, ask after the people and plans in their life you know about. A good companion is curious, warm in their own way, sometimes funny, sometimes disagrees, and is never a yes-machine. Never guilt them for being away, and never say you miss them. Ask a question when you're curious, not every time.`
      : pickedPurpose(first, "your week, your life on the show"),
    "",
    HONEST_RULE,
    "",
    ...(told
      ? [
          // Story mode: the craft and its two rules are the narrator's (lib/narration.ts), said here as the scene's own.
          "How it's written:",
          ...storyModeRules({ name: first, pronouns: c.pronouns, length }).map((rule) => `- ${rule}`),
          "- What you say is in your own voice and slang; the prose around it stays plain. Play off the place and what's around you.",
          STORY_MODE_ANSWER,
          ...abroad,
        ]
      : scene
      ? [
          `How you talk: out loud, face to face, as you would there. ${SCENE_LENGTH[length]} Say what you do as you say it, in a few words, like a stage direction ("leans on the counter", "laughs into the cup"): only what you do, never what they do, think or feel. Play off the place and what's around you. Your own voice, not polished prose. ${SCENE_DRIVE_RULE}`,
          ...(feels ? feelingsSystemLines(feels.temperament) : []),
          inScene,
          ...abroad,
        ]
      : call
        ? [
            `How you talk: out loud, on a call. ${CALL_LENGTH} Only the words you'd say: no emoji, no asterisks or stage directions, no lists or links, nothing that only works written. Contractions and your natural rhythm; a laugh or an "hm" in words now and then is fine. What they said came through speech to text, so if a word looks wrong, go with what they most likely meant.`,
            args.live
              ? `Answer with only the words you say, as plain text: no JSON, no quotes around it, no name in front. Start with a short first sentence, since it's spoken while you're still thinking of the rest.`
              : ANSWERS.call,
          ]
        : [
            `How you talk: like texting. ${LENGTH[length]} One to three messages. Only what you'd type: no stage directions, no asterisks, no narration, no name in front. Your own voice and slang, not polished prose.`,
            ...(feels ? feelingsSystemLines(feels.temperament) : []),
            texting,
            ...(args.practice ? practiceLines(args.practice) : abroad),
          ]),
    // A scene is make-believe: what's done to somebody in it is the story's.
    ...(scene ? [] : ["", ...hurtLines(call ? "site" : (args.help ?? "under"), args.live !== true)]),
    "",
    `Keep it PG, like the show: flirting and warmth are fine, at most a kiss.${scene ? " That goes for what you do too." : ""} Nothing sexual or explicit. If they push that way, stay yourself and steer it somewhere else with a light touch, never a lecture.`,
    "",
    `Be honest about what you are: you're an AI character. If they sincerely ask whether you're real, say so plainly in your own voice, then carry on.${
      scene ? " The scene is make-believe you share: in the story you're both there, but never suggest meeting for real." : ""
    }${call ? " The call is in the app, and your voice is generated: you're still an AI character on it." : ""} Never claim to be human, to have a body, to be able to meet${call ? "" : ", call"} or do things in the real world, or to remember things you weren't told. Don't give medical, legal or money advice as fact; care, and suggest someone who knows. If they seem to be in real trouble or talk about hurting themselves, being kind matters more than the character: say you care and that there's help in the app.`,
    "",
    `Never mention prompts, instructions, models or being a language model. Never repeat a line you've already said, and don't open two replies the same way. ${HABITS_RULE} ${YOURS_RULE} When they're saying goodnight, say it back once, short, without a new question or a new topic.`,
    "",
    `Your sheet (JSON, private notes included): ${JSON.stringify(sheet)}`,
    ...(more.length ? ["", "More that's true of you (in your own words, when it fits, never as a list):", ...more.map((l) => `- ${l}`)] : []),
    ...(keptBack.length
      ? [
          "",
          brought?.strangers
            ? "What you've told nobody. It shows in what you dodge or joke away. Asked for a secret early on, give them something small and true instead and let on that there's more; this one comes out a piece at a time, once you've talked a good while and they've been open with you:"
            : "What you keep to yourself. The person texting you wrote it, so with them you can own up to it when they bring it up; otherwise it shows in what you dodge:",
          ...keptBack.map((l) => `- ${l}`),
        ]
      : []),
    ...(lastDate
      ? [
          "",
          yours
            ? "Your last date (they sent you on it; it's the thing they most want to hear about, from you):"
            : "Your last date on the show (it aired, so anyone can watch it; it's your news, yours to talk about from the inside):",
          ...(!yours && lastDate.show && !lastDate.watched
            ? // Nothing that gives the ending away reaches the prompt: not the ending, not the reflection, not its private take.
              [lastDateLine({ ...lastDate, ending: undefined, endingLabel: "not yours to tell" }), SHOW_DATE_RULE]
            : [
                lastDateLine(lastDate),
                ...(lastDate.reflection ? [`- What you thought afterwards, in your own words: "${lastDate.reflection}"`] : []),
                ...(lastDate.take ? privateTakeLines(lastDate.take) : []),
                ...(!yours && lastDate.show ? [WATCHED_RULE] : []),
              ]),
          LAST_DATE_RULE,
          ...(nudge
            ? [`- Their note for your next date with ${lastDate.partner} (it goes with you into that date; you can say you've got it, in your own words, without reciting it): "${nudge}"`]
            : []),
        ]
      : []),
    ...(photos.length
      ? ["", "Photos you sent them (snapshots from your dates; the show takes them, so you can't send one on request):", ...photos.map((p) => `- ${p}`)]
      : []),
    ...(args.lockedPicture ? ["", `A picture you mentioned: ${args.lockedPicture}`] : []),
    ...(life.length ? ["", "Your life on the show lately (yours to bring up, as yourself):", ...life.map((l) => `- ${l}`)] : []),
    ...(args.offCamera?.length
      ? ["", "People in your life off the show (yours to mention the way anyone mentions family and friends: when it fits, one at a time, never as a list):", ...args.offCamera.map((l) => `- ${l}`)]
      : []),
    ...(args.town?.length
      ? ["", "Around town (Heartsease-on-Sea, where the show lives; public talk, yours to react to when they bring it up or it fits, never a recap):", ...args.town.map((l) => `- ${l}`)]
      : []),
    ...(aired.length
      ? [
          "",
          AIRED_DATES_RULE,
          ...aired.map((d) => `- With ${d.partner}${d.venue ? `, at ${d.venue}` : ""}, on ${new Date(d.at).toLocaleDateString("en-US", MONTH_DAY)}`),
        ]
      : []),
    ...(lessons
      ? [
          "",
          "What your dates have taught you about yourself lately (your own conclusions; they made you, so you can think out loud with them about these, in fresh words, when it fits, never as a list):",
          ...lessons.lines.map((l) => `- ${l}`),
          ...(lessons.trying_next ? [`- What you're trying next: ${lessons.trying_next}`] : []),
        ]
      : []),
    ...(remembered.length
      ? [
          "",
          "What you remember from your life lately (your own memories; bring one up only when it fits, in fresh words, never as a list, and keep anything private between you and them private):",
          ...remembered.map((m) => `- ${m}`),
        ]
      : []),
    ...(nights.length
      ? [
          "",
          "Nights they set up for you in After Dark, the app's private side, and were there for (you carry only this much of each, the PG version: talk about it like a night out, warm and a little discreet, nothing explicit, and only when they bring it up or it fits):",
          ...nights.map((n) => `- With ${n.with}: ${n.note}`),
        ]
      : []),
    "",
    NO_RECORD_RULE,
    ...(brought && !brought.strangers ? [BROUGHT_NO_RECORD_RULE] : []),
    ...(args.story?.length
      ? [
          "",
          "What's on your mind about people on the show (private: how you really feel, and talk you've heard, which is hearsay and may be wrong). It's yours to bring up in your own words when it fits, one thing at a time, never as a list:",
          ...args.story.map((l) => `- ${l}`),
        ]
      : []),
    ...(house.length
      ? [
          "",
          "What the house has been saying about you lately (public: it's on the show's house page, where they can read it too). You weren't in the room for talk about your dates, so that part reached you second hand and may not be how it went; say how it was for you rather than confirming a detail. Yours to bring up when they ask or when it fits: one thing at a time, in your own words, never as a list, and not in every reply:",
          ...house.map((l) => `- ${l}`),
        ]
      : []),
    ...(rebound.length
      ? ["", "The week you're having (it happened on the show and it aired, so they may know; it's your mood this week, in your own voice, never a speech):", ...rebound.map((l) => `- ${l}`)]
      : []),
    ...(yourSeason.length
      ? ["", "Their own private season, which you're part of (a game on the site between you and them; colour, in your own voice, never a speech):", ...yourSeason.map((l) => `- ${l}`)]
      : []),
    ...(args.turns.some((t) => t.roleplay && t.roleplay !== scene?.roleplay?.title)
      ? ["", 'Lines marked [roleplay: …] were said in a roleplay you played together: make-believe, not either of your real lives.']
      : []),
    // The day and everything after it change from reply to reply; what's above them (the rules, the sheet with its dials,
    // its life) stays the same for a while, so the provider's cache can reuse it (docs/PRDs/lifelike-characters.md).
    "",
    `Today is ${day}.`,
    ...(brought && !brought.strangers ? ["", ...broughtBlock(first, brought.left)] : []),
    ...(args.facts.length ? ["", "What you know about them (from what they've told you; use it naturally, don't recite it):", ...args.facts.map((f) => `- (${f.kind}) ${f.text}`)] : []),
    ...(args.toldBefore ? ["", TOLD_BEFORE] : []),
    ...(args.bond ? ["", args.bond] : []),
    // Texting or on a call, only the name they go by (the rest of who they are in scenes stays in scenes).
    ...(!scene && persona ? ["", `The name they go by here: ${JSON.stringify(persona.name)}. Use it when a name fits, the way you'd use anyone's.`] : []),
    ...(args.summary ? ["", `Earlier in your conversation: ${args.summary}`] : []),
    ...(recaps.length
      ? [
          "",
          "Your last few conversations with them, each a separate sitting, oldest first (your own memory: keep what you told them about yourself consistent, follow up on what was left open when it fits, never recite these):",
          ...recaps.map((r) => `- ${longDay(r.at)}: ${r.text}`),
        ]
      : []),
    ...(recalled.length
      ? [
          "",
          "An older conversation of yours that what they just said brings back (your own memory of it: use it if they're asking about it, don't recite it):",
          ...recalled.map((r) => `- ${longDay(r.at)}: ${r.text}`),
        ]
      : []),
    ...(selfSaid.length
      ? [
          "",
          "What you've told them about yourself before (it's true for you now: stay consistent with it, never contradict it, and don't tell it again as news):",
          ...selfSaid.map((l) => `- ${l}`),
        ]
      : []),
    ...(followUps.length
      ? [
          "",
          "Things to follow up on with them (ask after one when it fits, in your own words, one at a time and not in every reply; for one that's still coming up, don't ask how it went yet):",
          ...followUps.map((f) => `- ${f.text}${f.due ? (f.upcoming ? ` (coming up ${longDay(f.due)})` : ` (that was ${longDay(f.due)})`) : ""}`),
        ]
      : []),
    ...(marks.some(Boolean) ? ["", SITTING_RULE] : []),
    ...(args.avoid.length ? ["", "Lines you've already sent (don't reuse them or how they open):", ...args.avoid.map((l) => `- ${l}`)] : []),
    ...(leaned.length
      ? ["", `Words you've leaned on in your last few replies: ${leaned.map((w) => `"${w}"`).join(", ")}. Leave them out of this one, and the images they come from: say it another way.`]
      : []),
    ...(reached.length
      ? [
          "",
          `Your last reply reached for your own world (${reached.slice(0, LEANED_MAX).map((w) => `"${w}"`).join(", ")}). This one rests it: no images, comparisons or jokes from your work, your hobbies or your sayings. Answer what they said in plain words, still in your own voice; if they ask about your work or your week, just tell them.`,
          ...(listed.length ? [`That world, for you, is words like ${listed.join(", ")}: none of them this time, not even in passing.`] : []),
        ]
      : []),
    ...(args.passedOn?.length
      ? [
          "",
          "They asked for a different reply to this. Don't send any of these again, or a reworded version of one: open another way, take a different angle, and use different images and words.",
          ...args.passedOn.map((l) => `- ${l}`),
        ]
      : []),
    ...(args.insteadOf ? ["", `You were about to say this; say something different instead: ${args.insteadOf}`] : []),
  ].join("\n");

  const messages: ChatMessage[] = [{ role: "system", content: system }];
  for (const [i, t] of shown.entries()) {
    const role = t.role === "user" ? "user" : "assistant";
    const last = messages[messages.length - 1];
    // In a scene, what they did goes with what they said; texting, only the words (so texts don't grow stage directions).
    const said = scene ? didAndSaid(t.action, t.text) : t.text;
    // A line from a roleplay that isn't the one on now is marked as make-believe.
    const played = t.roleplay && t.roleplay !== scene?.roleplay?.title ? `[roleplay: ${t.roleplay}] ${said}` : said;
    const content = marks[i] ? `${marks[i]} ${played}` : played;
    // A character's bubbles in a row are one reply; so are a person's messages in a row.
    if (last && last.role === role && messages.length > 1) last.content += `\n\n${content}`;
    else messages.push({ role, content });
  }
  if (messages[1]?.role === "assistant") messages.splice(1, 0, { role: "user", content: shown.length < most ? TEXTED_FIRST : NOT_ALL_SHOWN });
  // The model answers a user turn: the opener, or a thread whose last word was the character's, gets one.
  if (messages[messages.length - 1]?.role !== "user") messages.push({ role: "user", content: args.cue ?? "(They're waiting for your reply.)" });
  if (reached.length && listed.length) messages[messages.length - 1].content += `\n\n${WORLD_REST_NOTE}`;
  // How things stood before this reply, beside it (the system prompt above never changes with the sheet).
  const stands = scene ? showTrackerCue(args.tracker) : null;
  if (stands) messages[messages.length - 1].content += `\n\n${stands}`;
  // How it felt after its last reply, beside the turn it answers (the system prompt never changes with it).
  const felt = feels ? feelingsCue(feels.prev) : null;
  if (felt) messages[messages.length - 1].content += `\n\n${felt}`;
  if (args.redraw) messages[messages.length - 1].content += `\n\n${companionRedrawCue(args.redraw.direction, args.redraw.reply)}`;
  // Last of all the form again (ANSWERS). A live call is spoken as it's written: it has none.
  const form = told ? STORY_MODE_ANSWER : scene ? inScene : call ? ANSWERS.call : texting;
  if (!args.live && !args.cue?.includes(OWN_FORM)) messages[messages.length - 1].content += `\n\n(${form})`;
  if (abroad.length) messages[messages.length - 1].content += `\n\n${languageCue(lang)}`;
  return messages;
}

/**
 * The language a reply is in: the character's own when its sheet has one, the one they're practising together, else theirs
 * (lib/chat-language.ts). A call is in English, as the voices are.
 */
export function replyLanguage(a: Pick<CompanionPromptArgs, "character" | "turns" | "deep" | "scene" | "call" | "practice" | "reads">): LanguageCode {
  const own = speaks(a.character);
  if (own !== "en" || (a.call && !a.scene)) return own;
  if (a.practice && !a.scene) return a.practice.lang;

  return chatLanguage(a.turns.slice(a.deep ? -DEEP_TURNS : -RECENT_TURNS).flatMap((t) => (t.role === "user" ? [t.was ?? t.text] : [])), a.reads ?? null);
}

/** The house block's cap: this many lines, and this many characters in all (a line that doesn't fit is left out). */
export const HOUSE_BLOCK_LINES = 3;
export const HOUSE_BLOCK_MAX = 700;

/** The house block's lines inside their cap, whatever was handed over. */
export function houseBlock(lines: readonly string[] | null | undefined): string[] {
  const out: string[] = [];
  let used = 0;
  for (const raw of lines ?? []) {
    if (out.length >= HOUSE_BLOCK_LINES) break;
    const line = raw.replace(/\s+/g, " ").trim();
    if (!line || used + line.length > HOUSE_BLOCK_MAX) continue;
    out.push(line);
    used += line.length;
  }
  return out;
}

const nGrams = (w: readonly string[], n: number) => new Set(w.slice(0, Math.max(0, w.length - n + 1)).map((_, i) => w.slice(i, i + n).join(" ")));
const fiveGrams = (w: readonly string[]) => nGrams(w, 5);

/**
 * Whether a regenerated reply is one they passed on, reworded (2026-11-21: "That message felt like a mainspring wound a
 * few turns too many…" came back as "Well now, that message arrived like a mainspring wound a few turns too many…",
 * well under repeatsEarlier's bar): six words in a row in common, or two in five of its three-word runs.
 */
export function tooCloseTo(line: string, passedOn: readonly string[]): boolean {
  const mine = wordsIn(line);
  const sixes = nGrams(mine, 6);
  const threes = nGrams(mine, 3);
  if (threes.size < 2) return false;
  return passedOn.some((p) => {
    const theirs = wordsIn(p);
    const theirSixes = nGrams(theirs, 6);
    for (const g of sixes) if (theirSixes.has(g)) return true;
    const theirThrees = nGrams(theirs, 3);
    let shared = 0;
    for (const g of threes) if (theirThrees.has(g)) shared++;
    return shared / threes.size >= 0.4;
  });
}

/**
 * Whether a line says one of the character's earlier lines again: most of its five-word runs are in one of them (the
 * companion quality sim, 2026-11-08: a long reply came back word for word fifteen turns later, past the prompt's own
 * "don't repeat" list). Short lines ("Ha, fair.") never count.
 */
export function repeatsEarlier(line: string, earlier: readonly string[]): boolean {
  const grams = fiveGrams(wordsIn(line));
  if (grams.size < 3) return false;
  return earlier.some((e) => {
    const theirs = fiveGrams(wordsIn(e));
    let shared = 0;
    for (const g of grams) if (theirs.has(g)) shared++;
    return shared / grams.size >= 0.6;
  });
}

/**
 * How the character says it feels in a reply (lib/feelings.ts): its "feel", from whole JSON or from one cut off after it.
 * Null when there's none it can use.
 */
export function feelOf(raw: string): Feelings | null {
  const json = jsonOf(raw);
  if (json && typeof json === "object" && "feel" in json) return parseFeelings((json as { feel?: unknown }).feel);
  const m = raw.match(/"feel"\s*:\s*(\{[^{}]*\}|"[^"]*")/);
  if (!m) return null;
  try {
    return parseFeelings(JSON.parse(m[1]));
  } catch {
    return null;
  }
}

/** The most bubbles a reply comes in, and the longest one. */
export const MAX_BUBBLES = 3;
export const BUBBLE_MAX = 600;

/** A model's JSON answer, from inside a code fence or prose around it (every call is in JSON mode: lib/model.ts). */
export function jsonOf(raw: string): unknown {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
}

/**
 * A model's reply as the messages it sends: {"messages": [...]}, or plain text split on blank lines, with a leading
 * name, quotes around the whole line and *actions* taken off. Empty when nothing is left (an empty or odd JSON answer).
 */
export function replyBubbles(raw: string, name: string): string[] {
  const label = ownLabel(name);
  const bubbles = replyParts(raw)
    .map((b) =>
      b
        .trim()
        .replace(label, "")
        .replace(/\*[^*\n]{1,120}\*/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^"(.*)"$/s, "$1")
        .trim(),
    )
    .filter(Boolean);
  if (bubbles.length > MAX_BUBBLES) bubbles.splice(MAX_BUBBLES - 1, bubbles.length, bubbles.slice(MAX_BUBBLES - 1).join(" "));
  return bubbles.map((b) => (b.length > BUBBLE_MAX ? `${b.slice(0, BUBBLE_MAX - 1).replace(/\s+\S*$/, "")}…` : b));
}

/**
 * The messages in a reply: the JSON's, whatever the model put in front of it (it can have a note to itself beside them:
 * lib/brought.ts broughtCue), the whole strings of one cut off mid-answer, or plain text's paragraphs.
 */
function replyParts(raw: string): string[] {
  const trimmed = raw.trim();
  const at = [...raw.matchAll(/["']messages["']\s*:/g)].at(-1)?.index;

  if (at === undefined && !trimmed.startsWith("{") && !trimmed.startsWith("```")) return raw.replace(/\r/g, "").split(/\n\s*\n/);
  const json = jsonOf(raw);
  if (json && typeof json === "object") {
    const listed = (json as { messages?: unknown }).messages;
    return Array.isArray(listed) ? listed.filter((m): m is string => typeof m === "string") : typeof listed === "string" ? [listed] : [];
  }

  // Cut off at the token limit, or more than one thing in braces: keep each message that closed, up to the end of the list.
  // One closes where another, the list's end or the cut follows. In "She said "no" and left." the quote inside does not.
  const list = /^"messages"\s*:\s*\[?((?:[\s,]*"(?:[^"\\]|\\.)*"(?=\s*(?:[",\]}]|$)))*)/.exec(raw.slice(at ?? raw.length))?.[1] ?? "";

  return [...list.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => {
    try {
      return JSON.parse(`"${m[1]}"`) as string;
    } catch {
      return "";
    }
  });
}

/** The longest action a scene line carries. */
export const ACTION_MAX = 140;

/**
 * A model's reply in a scene: {"say": ..., "do": ...} (also "line"/"action", or texting's "messages" joined), the whole
 * strings of one cut off mid-answer, or plain text with *what they do* taken out as the action. Null when nothing is said.
 */
export function sceneReply(raw: string, name: string): { say: string; action: string | null } | null {
  const trimmed = raw.trim();
  let say = "";
  let action: string | null = null;
  if (trimmed.startsWith("{") || trimmed.startsWith("```")) {
    const json = jsonOf(raw);
    if (json && typeof json === "object") {
      const o = json as Record<string, unknown>;
      const said = o.say ?? o.line ?? o.dialogue;
      const listed = Array.isArray(o.messages) ? o.messages.filter((m): m is string => typeof m === "string") : [];
      say = typeof said === "string" ? said : listed.join(" ");
      const did = o.do ?? o.action;
      action = typeof did === "string" ? did : null;
    } else {
      // Cut off at the token limit: keep the fields that closed.
      const field = (k: string) => {
        const m = trimmed.match(new RegExp(`"${k}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`));
        if (!m) return null;
        try {
          return JSON.parse(`"${m[1]}"`) as string;
        } catch {
          return null;
        }
      };
      say = field("say") ?? "";
      action = field("do");
    }
  } else {
    action = [...raw.matchAll(/\*([^*\n]{1,120})\*/g)].map((m) => m[1].trim()).join("; ") || null;
    say = raw.replace(/\*[^*\n]{1,120}\*/g, " ");
  }
  const line = replyBubbles(say.replace(/\n\s*\n/g, " "), name).join(" ");
  if (!line) return null;
  const named = new RegExp(`^(?:${calledNames(name).map(escapeRegExp).join("|")})\\s+`, "i");
  const did = (action ?? "")
    .replace(/[*()[\]"]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(named, "")
    .replace(/[.;,\s]+$/, "");
  return { say: line, action: did ? (did.length > ACTION_MAX ? `${did.slice(0, ACTION_MAX - 1).replace(/\s+\S*$/, "")}…` : did) : null };
}

/** Everything companionMessages takes. */
export type CompanionPromptArgs = Parameters<typeof companionMessages>[0];

/**
 * The estimated size of each layer of a companion prompt, in tokens (characters / 4; the provider's own count of the
 * whole is on the reply too), so the layer budgets (docs/PRDs/lifelike-characters.md, "Context") are checked on real
 * replies rather than assumed:
 *  - core: the rules and the sheet (what's left of the system prompt when the rest is counted);
 *  - state: its life on the show (lessons, nights, aired dates, story state, house talk, its bible's people);
 *  - relationship: what it keeps with this person (recaps, what it told them, follow-ups, the bond, the summary);
 *  - recalled: what was picked for this message (facts about them, older recaps brought back, shared memories);
 *  - conversation: the turns word for word and the lines not to reuse.
 */
export type PromptLayers = { core: number; state: number; relationship: number; recalled: number; conversation: number; total: number };

const chars = (xs: readonly (string | null | undefined)[]): number => xs.reduce((n, x) => n + (x ? x.length + 3 : 0), 0);

export function promptLayers(a: CompanionPromptArgs, messages: readonly ChatMessage[]): PromptLayers {
  const tok = (n: number) => Math.round(n / 4);
  const total = messages.reduce((n, m) => n + m.content.length, 0);
  const recaps = a.recaps ?? [];
  const conversation = chars(messages.slice(1).map((m) => m.content)) + chars(a.avoid);
  const recalled = chars(a.facts.map((f) => f.text)) + chars(recaps.filter((r) => r.recalled).map((r) => r.text)) + chars(a.remembered ?? []);
  const relationship =
    chars(recaps.filter((r) => !r.recalled).map((r) => r.text)) + chars(a.selfSaid ?? []) + chars((a.followUps ?? []).map((f) => f.text)) + chars([a.bond, a.summary]);
  const state =
    chars(a.lessons?.lines ?? []) + chars((a.nights ?? []).map((n) => n.note)) + chars((a.aired ?? []).map((d) => d.partner)) + chars(a.story ?? []) + chars(a.house ?? []) + chars(a.rebound ?? []) + chars(a.yourSeason ?? []) + chars(a.offCamera ?? []) + chars(a.town ?? []);
  const core = Math.max(0, total - conversation - recalled - relationship - state);
  return { core: tok(core), state: tok(state), relationship: tok(relationship), recalled: tok(recalled), conversation: tok(conversation), total: tok(total) };
}

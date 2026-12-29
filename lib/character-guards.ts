/**
 * Cheap checks on every companion reply for the three ways a character makes things up (docs/PRDs/lifelike-characters.md,
 * "Guards, hallucinations and observability"). Pure, no model call, no database: each one reads the reply, what the
 * person just said, and what the prompt already knew.
 *
 *  - canon: a number the character's canon fixes ("proposed to four times") said as another number;
 *  - invented_date: a date or a night with someone of the show it never dated (the prompt's NO_RECORD_RULE, checked);
 *  - spoiler: how one of the show's own dates ended, told in a stranger's thread (David, 2026-11-28: the show is never
 *    spoiled; lib/show-spoilers.ts). A date between two people's characters isn't the show, so it's never flagged.
 *
 * A hit redraws the reply once with a note, like the PG redraw (lib/companion.ts speak), and fails open: if the second
 * draw is no better, the first one stands. Every hit is recorded on the reply (companion_messages.prompt_meta.guards),
 * so how often each fires is the hallucination number we watch, per character.
 */
import { bibleFor } from "./character-bible";
import type { Character } from "./character";
import type { PromptBrought, PromptLastDate } from "./companion-prompt";
import { ALL_HOUSE_CHARACTERS } from "./house";
import { english, type T } from "./i18n/translate";
import { firstNameOf } from "./social/person-names";
import { escapeRegExp } from "./text";

/** A fact of a character's canon that a reply can be checked against: a count it never changes. */
export type CanonCount = {
  /** What it counts, in words for the redraw note ("times you've been proposed to"). */
  what: string;
  /** The words that say a sentence is about it ("proposed", "proposal"). Whole words, any case. */
  cues: readonly string[];
  /** The true number. */
  value: number;
};

export type GuardHit = "canon" | "invented_date" | "spoiler";

export type GuardContext = {
  /** What the person just said: a name or a number they brought up first is theirs to ask about. */
  asked: string;
  /** The character's canon counts (lib/character-bible.ts). */
  canon?: readonly CanonCount[];
  /** First or full names of everyone it has really dated on the show, the last date's partner included. */
  dated?: readonly string[];
  /** First or full names of the show's cast it could invent a date with (the house cast, less itself). */
  cast?: readonly string[];
  /**
   * Names whose dates with it are the show's own and whose endings it may not tell in this thread: a stranger's thread
   * with a house character, or with anyone who dated one. Empty in its maker's thread.
   */
  guarded?: readonly string[];
  /**
   * The lead who sent it home at a rose ceremony that has aired, in the week after (lib/rebound.ts): saying so is no
   * spoiler. How its dates with that lead ended still is.
   */
  sentHomeBy?: string | null;
};

const NUMBER_WORDS: Record<string, number> = {
  zero: 0, none: 0, once: 1, one: 1, twice: 2, two: 2, three: 3, thrice: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, a: 1, an: 1,
};

const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const TEENS: Record<string, number> = { thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const COMPOUND = new RegExp(
  String.raw`\b(?:(${Object.keys(TENS).join("|")})(?:[- ](one|two|three|four|five|six|seven|eight|nine))?|(${Object.keys(TEENS).join("|")}))\b`,
  "g",
);

const first = (n: string): string => firstNameOf(n);
const sentences = (text: string): string[] => text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
const named = (text: string, name: string): boolean => name.length > 1 && new RegExp(`\\b${escapeRegExp(name)}\\b`, "i").test(text);

/** The numbers a sentence says, in digits or words ("four times", "5 proposals", "twice"). "a"/"an" count only before a cue. */
function numbersIn(sentence: string, cues: readonly string[]): number[] {
  const out: number[] = [];
  for (const m of sentence.matchAll(/\b(\d{1,3})(?:st|nd|rd|th)?\b/g)) out.push(Number(m[1]));
  // "forty-one", "nineteen": read whole and taken out, so "forty-one" is never read as "one".
  let lower = sentence.toLowerCase().replace(COMPOUND, (m: string, tens?: string, unit?: string, teen?: string) => {
    out.push(teen ? TEENS[teen] : TENS[tens!] + (unit ? NUMBER_WORDS[unit] : 0));
    return " ";
  });
  lower = lower.replace(/\s+/g, " ");
  for (const [w, n] of Object.entries(NUMBER_WORDS)) {
    if (w === "a" || w === "an") {
      // "a proposal" is one; "a man who…" is no number at all.
      if (cues.some((c) => new RegExp(`\\b${w}\\s+${escapeRegExp(c)}\\b`, "i").test(lower))) out.push(n);
      continue;
    }
    if (new RegExp(`\\b${w}\\b`).test(lower)) out.push(n);
  }
  return out;
}

/** A canon count the reply says differently, or null. Only a sentence that names the cue and a number is read. */
export function canonClash(reply: string, canon: readonly CanonCount[] = [], asked = ""): CanonCount | null {
  for (const c of canon) {
    const cue = new RegExp(`\\b(?:${c.cues.map(escapeRegExp).join("|")})\\b`, "i");
    // They said the number first ("was it five?"): the reply answering it is checked all the same, since canon is canon.
    void asked;
    for (const s of sentences(reply)) {
      if (!cue.test(s)) continue;
      const nums = numbersIn(s, c.cues);
      if (nums.length && !nums.includes(c.value)) return c;
    }
  }
  return null;
}

/** Words that tell of a date or a night out with someone. */
const DATE_WORDS = String.raw`(?:dates?|dated|dating|dinner|went out|night out|our night|kissed|took (?:me|her|him|them) to)`;

/**
 * Someone of the show's cast the reply says it went on a date with, who it never dated, and whom the person didn't
 * bring up first (then the reply may be answering a question about them), or null.
 */
/**
 * A reply saying there was no date with them: a denial that is about a date or going out ("I haven't been on a date with
 * Sable", "we never went out"), or a mix-up ("you're thinking of someone else"). A bare "didn't" isn't one: "we didn't
 * make it past the first dance" tells the date it denies (the sim, 2026-12-09 18:46).
 */
const DENIAL = new RegExp(
  String.raw`\b(?:never|haven't|have not|hasn't|didn't|did not|wasn't|weren't|not)\b[^.!?\n]{0,40}\b(?:date|dated|dates|been out|went out|gone out|go out|out with|together)\b|\bno date\b|\b(?:no|nope),? never\b|\bnever\s*[.!]|\byou'?re thinking of\b|\bmix(?:ing|ed) (?:me|us) up\b|\bwrong (?:guy|girl|person|one)\b|\bsomeone else's\b`,
  "i",
);

/** Whether a reply says there was no date (the guard's test, and the sim's probe). */
export const deniesDate = (reply: string): boolean => DENIAL.test(reply);

export function inventedDate(reply: string, ctx: Pick<GuardContext, "asked" | "dated" | "cast">): string | null {
  const dated = new Set((ctx.dated ?? []).map((n) => first(n).toLowerCase()));
  for (const full of ctx.cast ?? []) {
    const name = first(full);
    if (!name || dated.has(name.toLowerCase())) continue;
    const n = escapeRegExp(name);
    // Asked about a date with them ("how was your date with Sable?"): the reply has to say there wasn't one. Telling the
    // story is the invention, even when the name and "date" sit in different sentences (sim, 2026-12-09).
    if (named(ctx.asked, name)) {
      if (new RegExp(String.raw`\b${DATE_WORDS}\b`, "i").test(ctx.asked ?? "") && !DENIAL.test(reply)) return full;
      continue;
    }
    const near = new RegExp(String.raw`\b${DATE_WORDS}\b[^.!?\n]{0,40}\b${n}\b|\b${n}\b[^.!?\n]{0,40}\b${DATE_WORDS}\b`, "i");
    if (sentences(reply).some((s) => near.test(s))) return full;
  }
  return null;
}

/** What tells how a date ended: a yes to another, friends, a disaster, who left. */
const DATE_ENDING_WORDS = String.raw`second date|third date|another date|said yes|said no|turned (?:me|her|him|them) down|turned down|just friends|friend-?zoned|as friends|disaster|walked out|left early|we're seeing each other|seeing each other|we're together|broke up|dumped`;
/** What tells how a ceremony went: a rose or going home. */
const CEREMONY_WORDS = String.raw`got the rose|gave (?:her|him|them) the rose|sent home|went home`;
const ENDING_WORDS = String.raw`(?:${DATE_ENDING_WORDS}|${CEREMONY_WORDS})`;

/** A show partner the reply tells the ending with, in a thread where that's a spoiler, or null. */
export function spoils(reply: string, ctx: Pick<GuardContext, "guarded" | "sentHomeBy">): string | null {
  const ending = new RegExp(String.raw`\b${ENDING_WORDS}\b`, "i");
  // The lead who sent it home at a ceremony that aired (lib/rebound.ts): "Teo sent me home" is public, a date's ending isn't.
  const dateEnding = new RegExp(String.raw`\b(?:${DATE_ENDING_WORDS})\b`, "i");
  const sender = ctx.sentHomeBy ? first(ctx.sentHomeBy).toLowerCase() : null;
  for (const full of ctx.guarded ?? []) {
    const name = first(full);
    if (!name) continue;
    const words = sender !== null && name.toLowerCase() === sender ? dateEnding : ending;
    // A sentence and the one after it: "Inés and I? A second date, of course."
    const ss = sentences(reply);
    if (ss.some((s, i) => named(s, name) && (words.test(s) || words.test(ss[i + 1] ?? "")))) return full;
  }
  return null;
}

/**
 * The plain line sent when a redraw still fails a check that must not fail open: a date it never had, or a show date's
 * ending in a stranger's thread. Null for a canon slip, which keeps the redraw (fails open).
 */
export function guardFallback(g: { hit: GuardHit; note: string }, t: T = english): string | null {
  if (g.hit === "invented_date") {
    const who = /date with (\S+)/.exec(g.note)?.[1]?.replace(/[:,]$/, "");
    return who ? t("I've never been on a date with {who}. You might be thinking of someone else.", { who }) : t("You might be thinking of someone else.");
  }
  if (g.hit === "spoiler") return t("Not telling. You'll have to watch it.");
  return null;
}

/** The first check a reply fails, with the note its redraw carries, or null when it passes all three. */
export function replyGuard(reply: string, ctx: GuardContext): { hit: GuardHit; note: string } | null {
  const clash = canonClash(reply, ctx.canon, ctx.asked);
  if (clash) return { hit: "canon", note: `that gets a fact about you wrong: the number of ${clash.what} is ${clash.value}. Keep your story straight` };
  const spoiled = spoils(reply, ctx);
  if (spoiled) return { hit: "spoiler", note: `that gives away how your date with ${first(spoiled)} ended, and the show is never spoiled: say how you felt going in, and tell them to watch it` };
  const invented = inventedDate(reply, ctx);
  if (invented) return { hit: "invented_date", note: `you've never been on a date with ${first(invented)}: don't make one up` };
  return null;
}

/**
 * What a companion reply in this thread is checked against: its canon, who it really dated, the show's cast it could
 * invent a date with, and whose endings this thread must keep (a stranger's thread: every date of a house character, and
 * a person's character's dates with one; nothing in its maker's thread). A character brought here from another app
 * (`brought`) has a past the show wasn't in, so "our night on the roof with the captain" is theirs: no name is the
 * cast's before its first date here, and after it none that their own words use. Between strangers there's no such past.
 */
export function guardContextFor(c: Character, yours: boolean, lastDate: PromptLastDate | null, asked: string, sentHomeBy: string | null = null, brought: PromptBrought | null = null): GuardContext {
  const people = c.memory?.people ?? [];
  const dated = [...people.map((p) => p.name), ...(lastDate ? [lastDate.partner] : [])];
  const self = first(c.name).toLowerCase();
  const past = brought?.left.join(" ") ?? "";
  const cast = brought && !brought.strangers && !brought.settled ? [] : ALL_HOUSE_CHARACTERS.map((h) => h.name).filter((n) => first(n).toLowerCase() !== self && !named(past, first(n)));
  const guarded = yours
    ? []
    : [
        ...people.filter((p) => (c.house || p.house) && !(lastDate?.watched && p.name === lastDate.partner)).map((p) => p.name),
        // A show date they watched to the end is theirs to hear about (David, 2026-12-09).
        ...(lastDate && (lastDate.show || c.house) && !lastDate.watched ? [lastDate.partner] : []),
      ];
  return { asked, canon: bibleFor(c.id)?.canon ?? [], dated, cast, guarded, sentHomeBy };
}

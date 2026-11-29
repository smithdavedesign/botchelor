/**
 * A companion scene's continuity sheet, "Where things stand", the same as After Dark's Step in has (docs/companions.md
 * "A goal, an ending and where things stand, the same as Step in"; Step in's is lib/adult/step-in-tracker.ts). After
 * every reply in a scene one small call reads how things stand now; the next reply is told it beside the turn it
 * answers (trackerCue: never in the system prompt, so that stays byte-identical from reply to reply and the provider's
 * cache holds); and the person can open it and correct any line.
 *
 * The show's lines are its own, and PG: where the two of them are (the place and the spot in it), when (the time of day
 * or the moment), who else is there, what the two have said or agreed that the scene should remember, and the things
 * in play. Nothing about clothes, bodies, looks or moods: that's Step in's, and has no place here.
 *
 * The shared part is lib/scene-sheet.ts (what's kept, which sheet holds after a reply is drawn again, a line's things
 * and the word each is known by) and app/stage/SheetFold.tsx (the fold). What's the show's own is here: the lines,
 * what the read is asked, and how its answer is settled (settleSheet: held to what the lines and the sheet so far
 * mention, whatever the model answered). The read itself is lib/companion-scene-reads.ts. Pure and client-safe.
 *
 * Kept on companion_threads.tracker, with `scene`: the id of the line that started the scene (its 🎭 marker), so a
 * new scene starts a fresh sheet without anything having to clear the old one.
 */
import { clientMsg } from "./i18n/translate";
import type { ChatMessage } from "./model";
import { cleanThing, NOT_A_THING, saidIn, sameThing, sheetKit, sheetLine, SHEET_FIELD_MAX, things, type Sheet, type SheetAt, type StoredSheet } from "./scene-sheet";
import { escapeRegExp as esc } from "./text";

/** The sheet's lines, in the order they're shown and said. */
export const SHOW_SHEET_FIELDS = ["where", "when", "who", "said", "around"] as const;
export type ShowSheetField = (typeof SHOW_SHEET_FIELDS)[number];
export type ShowSheet = Sheet<ShowSheetField>;
export type StoredShowSheet = StoredSheet<ShowSheetField> & { scene: string };

const KIT = sheetKit(SHOW_SHEET_FIELDS);
export const NO_SHOW_SHEET: ShowSheet = KIT.empty;
export const showSheetIsEmpty = KIT.isEmpty;
export const holdShowSheet = KIT.hold;

/** What each line is called on the page (translated where it's shown: docs/i18n.md). */
export const SHOW_SHEET_LABELS: Record<ShowSheetField, string> = {
  where: clientMsg("Where you are"),
  when: clientMsg("When"),
  who: clientMsg("Who else is here"),
  said: clientMsg("Said and agreed"),
  around: clientMsg("Within reach"),
};

/** The new lines a read is shown, and with no sheet to start from, the scene's last turns instead; the most of each. */
export const SHOW_SHEET_NEW_LINES = 6;
export const SHOW_SHEET_COLD_LINES = 8;
export const SHOW_SHEET_LINE_CHARS = 600;
export const SHOW_SHEET_REPLY_CHARS = 1600;
/** Room for the answer: five short lines. */
export const SHOW_SHEET_REPLY_TOKENS = 320;
/** The most people, things and things said kept on a line. */
export const WHO_MAX = 4;
export const SAID_MAX = 4;
export const AROUND_MAX = 4;

/** What the thread keeps, read back for this scene (the one its marker line `scene` started); null for another scene's or none. */
export function storedShowSheet(raw: unknown, scene: string | null): StoredShowSheet | null {
  if (!scene || !raw || typeof raw !== "object" || (raw as { scene?: unknown }).scene !== scene) return null;
  const kept = KIT.stored(raw);
  return kept ? { ...kept, scene } : null;
}

/** The sheet that holds for the scene as it stands (`standing`: its turns' ids, nothing drawn again and set aside). */
export function showSheetFor(raw: unknown, scene: string | null, standing: ReadonlySet<string>): SheetAt<ShowSheetField> | null {
  const kept = storedShowSheet(raw, scene);
  return kept ? KIT.sheetFor(kept, standing) : null;
}

/** One of the new lines a read is shown: the person's or the character's. */
export type ShowSheetLine = { who: "them" | "character"; text: string };

/* ------------------------------------------------ what's asked ------------------------------------------------ */

export type ShowSheetInput = {
  /** The character's first name. */
  name: string;
  /** The sheet so far; null for a first read. */
  base: ShowSheet | null;
  /** Where the scene is set (the place's name and its stage direction), and the roleplay's premise when it plays one. */
  seed?: { place: string; roleplay: string | null } | null;
  /** The lines since the sheet was last read, oldest first. */
  lines: readonly ShowSheetLine[];
};

/** What the read is asked: the sheet so far, where the scene is set, the lines since, then the sheet after them. */
export function showSheetMessages(input: ShowSheetInput): ChatMessage[] {
  const { name } = input;
  const said = input.lines
    .map((l) => {
      const text = l.text.replace(/\s+/g, " ").trim();
      return l.who === "them" ? `The person: ${text.slice(0, SHOW_SHEET_LINE_CHARS)}` : `${name}: ${text.slice(0, SHOW_SHEET_REPLY_CHARS)}`;
    })
    .join("\n");
  const so = input.base ?? NO_SHOW_SHEET;
  return [
    {
      role: "system",
      content: `You keep the continuity sheet of a roleplay scene between a person and ${name}, an AI character, on a PG dating show: where the two of them are, when it is, who else is there, what the two have said or agreed that the scene should remember, and where the things in play are, so that nothing in the scene appears, vanishes or changes without the story saying so. You go by what the lines say and nothing else: a thing stays exactly where the sheet has it until a line moves it. You answer with JSON and nothing else.`,
    },
    {
      role: "user",
      content: [
        `The sheet so far:\n${JSON.stringify({ where: so.where, when: so.when, who: so.who, said: so.said, around: so.around })}`,
        input.seed?.place && !so.where ? `The scene is set at ${input.seed.place}.` : "",
        input.seed?.roleplay ? `The roleplay they're playing: ${input.seed.roleplay}` : "",
        `The newest lines, oldest first ("The person" is the one ${name} is with):\n${said}`,
        [
          'Write the sheet as it stands after these lines, five lines. Copy a line from the sheet so far word for word unless these lines change it ("said" is the exception: these lines add to it):',
          '- "where": the place and the spot in it (the bakery, by the window). Only the place: nobody\'s name, and nobody sitting or standing in it.',
          '- "when": the time of day or the moment, only when the lines say it (late evening; just before closing). "" until they do.',
          `- "who": anyone in the scene besides the person and ${name}, by name or by role (the barista; a dog called Biscuit). Someone stays until a line has them leave. "" when it's just the two of them.`,
          `- "said": only what one of them has told the other about themselves (just moved here), or a plan, a deal, a promise, a name or a secret between them (next time you pick the place). Never what's seen, heard, described or happening: "the lamp flickering" or "lights reflecting on the water" is the scene, not something said (leave it out; a thing in play goes under "around"), and neither is the imagery of a reading, a story or a toast. Each a few words, ${SAID_MAX} at most, separated by semicolons, the newest first; "" until something like that is said. Add each new one these lines give; to make room, drop the oldest that matters least, and how the scene began (how they got there, which seat) goes first.`,
          `- "around": the things in play, each with where it is (a map on the table; a lantern in ${name}'s hand), ${AROUND_MAX} at most, separated by semicolons.`,
          "Rules:",
          "- Never clothes, bodies, looks or moods: only the place, the time, people, what's been said and objects.",
          '- Plain words. Never write "nothing", "none" or "unknown": leave the line "" instead.',
          `- Each line on one line, under ${SHEET_FIELD_MAX} characters.`,
          'Reply with a JSON object: {"where": "...", "when": "...", "who": "...", "said": "...", "around": "..."}',
        ].join("\n"),
      ]
        .filter(Boolean)
        .join("\n\n"),
    },
  ];
}

/* ------------------------------------------------ the answer ------------------------------------------------ */

/** The answer a read gave, its five lines; null for anything else (no JSON, a line missing). */
export function parseShowSheet(raw: string): ShowSheet | null {
  const found = raw.match(/\{[\s\S]*\}/);
  if (!found) return null;
  let o: Record<string, unknown>;
  try {
    const parsed = JSON.parse(found[0]) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    o = parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  const str = (v: unknown) => (typeof v === "string" ? v : Array.isArray(v) ? v.filter((x) => typeof x === "string").join("; ") : null);
  const out = {} as ShowSheet;
  for (const f of SHOW_SHEET_FIELDS) {
    const v = str(o[f]);
    if (v === null) return null;
    out[f] = v;
  }
  return out;
}

/** Clothes, bodies, looks and moods: never on the show's sheet, whatever the answer put there. */
const NOT_ON_SHOW_SHEET =
  /\b(?:clothes|clothing|dress|shirt|top|blouse|jeans|trousers|pants|skirt|sweater|jumper|cardigan|bra|underwear|lingerie|socks?|shoes?|boots?|heels|jacket|coat|tee|t-shirt|robe|towel|shorts|stockings|tights|vest|naked|nude|undress\w*|topless|shirtless|body|skin|lips?|kiss\w*|hair|blush\w*|mood|smile|grin|look|gaze|eyes?|bed|bedroom)\b/i;
/**
 * What's seen or heard rather than said: the scene going on around them (a lamp flickering, lights on the water). An
 * item of "said" that reads like this and has nobody in it ("lamp flickering old wiring", "city lights reflecting on
 * water", both kept live on 2026-11-28) is narration, never something one of them told the other.
 */
const SCENERY = /\b(?:flicker|glow|shimmer|shin(?:e|es|ing)\b|sparkl|reflect|twinkl|glitter|gleam|glint|hum(?:s|ming)?\b|buzz|creak|rustl|drip|echo|crackl|rippl)\w*/i;
/** Somebody in an item: one of the two of them, or someone they name. */
const SOMEBODY = /\b(?:i|i'm|i’m|me|my|mine|you|you're|you’re|your|yours|we|we're|we’re|us|our|ours|he|she|him|her|his|hers|they|them|their|both|each other|name|named|called)\b/i;
/** A part of a "where" that's about someone, not the place. */
const POSTURE = /\b(?:sitting|seated|sat|sits|standing|stood|stands|leaning|leans|leaned|lying|lies|kneeling|kneels|perched|crouched|curled|waiting|facing|watching|looking|holding|wearing)\b/i;

export type ShowSettleContext = {
  /** The character's first name. */
  name: string;
  /** The sheet so far; null for a first read. */
  base: ShowSheet | null;
  /** The lines the read was shown, oldest first. */
  lines: readonly ShowSheetLine[];
};

/**
 * The sheet that's kept of a read's answer, held to what the lines and the sheet so far allow, whatever the model
 * answered (Step in's lesson: a new small-model read is held by code, never trusted as it comes):
 *
 *  - nothing about clothes, bodies, looks or moods on any line, and nobody in "where";
 *  - nothing under "said" that's only the scenery (a lamp flickering) with nobody in it: that's narration;
 *  - nobody and nothing new that neither the lines nor the sheet so far mention (a model's guess, or a word from the
 *    prompt's examples), and never the two of them under "who";
 *  - someone or something the sheet had that no line mentions is still there, whatever the answer did with it;
 *  - a line the answer left empty keeps what the sheet had (where, when, what's been said): nothing empties by itself;
 *  - each line held to its count and its length.
 */
export function settleShowSheet(read: ShowSheet, ctx: ShowSettleContext): ShowSheet {
  const { name } = ctx;
  const said = ctx.lines.map((l) => l.text).join(" \n ");
  const base = ctx.base ?? NO_SHOW_SHEET;
  const pg = (t: string) => !NOT_ON_SHOW_SHEET.test(t);
  const grounded = (t: string, before: readonly string[]) => saidIn(said, t) || before.some((b) => sameThing(b, t));
  const once = (list: string[]): string[] => list.filter((t, i) => list.findIndex((x) => x === t || sameThing(x, t)) === i);
  const theTwo = new RegExp(`^(?:the )?(?:person|you|me|us|both|the two of them|each other|${esc(name)})$`, "i");

  // Where: the place and the spot in it, with nobody in it.
  const people = new RegExp(`\\b(?:${esc(name)}(?!'s|’s)|person|people|you|she|he|they|both|each other|together|two of them)\\b`, "i");
  const where = things(read.where, true)
    .filter((part) => !people.test(part) && !POSTURE.test(part) && pg(part))
    .join(", ");

  // Who else: by name or role, never the two of them; nobody the lines never mention; nobody dropped without a word.
  const whoBefore = things(base.who);
  const who = things(read.who).filter((p) => !theTwo.test(p) && pg(p) && grounded(p, whoBefore));
  for (const p of whoBefore) if (!saidIn(said, p) && !who.some((x) => sameThing(x, p))) who.push(p);

  // What's been said and agreed: a few short items, kept unless the answer has others.
  const items = (line: string) =>
    cleanThing(line)
      .split(/\s*;\s*/)
      .map(cleanThing)
      .filter((t) => t && !NOT_A_THING.test(t) && pg(t));
  // Only what was said or agreed: an item that's the scenery with nobody in it is narration (SCENERY).
  const named = new RegExp(`\\b${esc(name)}\\b`, "i");
  const spoken = (t: string) => !SCENERY.test(t) || SOMEBODY.test(t) || named.test(t);
  const saidNow = items(read.said).filter(spoken);

  // Things in play: only what the lines or the sheet so far mention, and what the sheet had stays unless a line moved it.
  const aroundBefore = items(base.around);
  const around = items(read.around).filter((t) => grounded(t, aroundBefore));
  for (const t of aroundBefore) {
    if (saidIn(said, t)) continue;
    const i = around.findIndex((x) => sameThing(x, t));
    if (i >= 0) around[i] = t;
    else around.push(t);
  }

  return {
    where: sheetLine(where) || base.where,
    when: (pg(read.when) ? sheetLine(read.when) : "") || base.when,
    who: sheetLine(once(who).slice(0, WHO_MAX).join("; ")),
    said: sheetLine((saidNow.length ? saidNow : items(base.said).filter(spoken)).slice(0, SAID_MAX).join("; ")),
    around: sheetLine(once(around).slice(0, AROUND_MAX).join("; ")),
  };
}

const noStop = (s: string) => s.trim().replace(/[.\s]+$/, "");

/**
 * The sheet as the character is told it, in the turn its reply answers (lib/companion-prompt.ts companionMessages), never
 * in the system prompt. It says how things stood before this turn, since what the person has just written can change
 * it, and lists what the scene has established without claiming to be everything. Null with nothing to say.
 */
export function showTrackerCue(sheet: ShowSheet | null | undefined): string | null {
  if (!sheet) return null;
  const parts = [
    sheet.where ? `Where you both are: ${noStop(sheet.where)}.` : "",
    sheet.when ? `When: ${noStop(sheet.when)}.` : "",
    sheet.who ? `Who else is here: ${noStop(sheet.who)}.` : "",
    sheet.said ? `What you've said or agreed: ${noStop(sheet.said)}.` : "",
    sheet.around ? `Within reach: ${noStop(sheet.around)}.` : "",
  ].filter(Boolean);
  if (!parts.length) return null;
  return `(For continuity, how things stood just before this. ${parts.join(" ")} Keep to it: what's listed stays as it is until the story changes it, and anything not listed that your reply brings in gets a word on where it came from. Don't recite any of it.)`;
}

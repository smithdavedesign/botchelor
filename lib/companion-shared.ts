/**
 * Companions' client-safe half (lib/companion.ts is the server's): the shapes a thread page reads, the reply lengths,
 * the report reasons, the AI notice and the places a scene can be played at.
 */
import type { Bond } from "./bond";
import type { Practice } from "./companion-practice";
import type { FollowUpsView } from "./follow-up-texts";
import type { SceneStory } from "./scene-story";
import { clientMsg, english, type T } from "./i18n/translate";
import type { LanguageCode } from "./language";
import type { MomentPictures } from "./moment-picture";
import { shortName } from "./names";
import { VENUE_IDS, venueName, type VenueId } from "./venues";

/** COMPANION_OPEN=1 opens companions to every signed-in adult; unset (the default) keeps them to admins. */
export function companionOpen(env: Record<string, string | undefined> = process.env): boolean {
  return env.COMPANION_OPEN?.trim() === "1";
}

/**
 * Who a person may text, as SQL over `characters <c>` (lib/companion.ts companionEligible, and the Text action on a
 * character's card, lib/character-verb.ts): a public house character that isn't a premium one, one of the show's open
 * cast, or their own. Never a deleted owner's. `user` and `deleted` are text parameters ("$2").
 */
export const companionEligibleSql = (c: string, user: string, deleted: string): string =>
  `(${c}.owner_id is distinct from ${deleted}
    and ((${c}.is_house and ${c}.premium_sku is null and ${c}.visibility <> 'private') or (${c}.companion_open and ${c}.visibility <> 'private') or ${c}.owner_id = ${user}))`;

/** A companion thread's page. Built here so route files never spell the path (the MCP core-name scanner, tests/mcp-hints.test.ts, reads their string literals). */
export function companionThreadHref(threadId: string): string {
  return `/companion/${threadId}`;
}

/** The thread a path of ours opens (companionThreadHref), or null: its page, whatever comes after the id. */
export const companionThreadIn = (path: string | null | undefined): string | null => /^\/companion\/([0-9a-f-]{36})(?:[/?#]|$)/.exec(path ?? "")?.[1] ?? null;

/**
 * Someone without an account can try a companion first (2026-11-07 audit, item 6: "Sign in to talk" came before a single
 * line): this many replies in all. Then the chat asks where the character should text them, which brings a few more at
 * once (COMPANION_WAY_BACK_REPLIES) and a link that keeps the chat, and a free account keeps the conversation going,
 * memory and all (an account adopts the visitor's id, lib/auth.ts). COMPANION_GUEST_REPLIES overrides it; 0 turns
 * guests off.
 *
 * 15 since 2027-01-02 (David: "I'd give a guest 15, then ask for an email to keep the chat"). It was 5 until
 * 2027-01-01: in the 60 days to 2026-12-29 nobody without an account sent a sixth message, and the three who used all
 * five left at the wall. Five replies is two minutes; the first conversation has to be long enough to want a second.
 * For one day it was 10, held there because a guest's replies counted in the day of the account they then made, and
 * 15 would have left a new account with none. They no longer count there (companion_usage.as_guest,
 * lib/companion-plan.ts): an account made where a guest's replies end starts with its whole day, so "a free account
 * keeps this conversation going" is true when it is said (tests/companion.test.ts).
 */
export const COMPANION_GUEST_REPLIES = 15;
/** The conversations a guest may open (each starts with a free opener from the character). */
export const COMPANION_GUEST_THREADS = 3;

/**
 * What a guest gets on top, once, for an address their character can text them at (lib/way-back.ts): at once, so nobody
 * has to leave the chat for their inbox to carry on.
 */
export const COMPANION_WAY_BACK_REPLIES = 5;

/**
 * How long after an address was typed in a tab that tab offers "Send it again": one more link to the same address is
 * refused for an hour (lib/email-links.ts PER_ADDRESS), so until then the button could only answer "that's enough emails".
 */
export const WAY_BACK_AGAIN_AFTER_MS = 60 * 60_000;

/** The address somebody typed for their character's texts, whole, and when: kept by the tab that typed it, nowhere else. */
export type TypedAddress = { email: string; at: number };

/** Whether a tab may offer to send its link again: it didn't send it itself, or did an hour ago. */
export const mayResend = (typed: TypedAddress | null, now: number = Date.now()): boolean => typed === null || now - typed.at >= WAY_BACK_AGAIN_AFTER_MS;

/**
 * WAY_BACK, on unless "0" (docs/companions.md, "The way back"): the question whether the character should text tomorrow
 * evening, the box for an address and the email to a guest's. Off, all of that goes and the end of a guest's replies is
 * what it was; links already sent still work, and so does "Email me a link" on the sign-in card.
 */
export const wayBackOn = (env: Record<string, string | undefined> = process.env): boolean => env.WAY_BACK?.trim() !== "0";

/** What the chat says in the browser it began in, once its email's button was pressed in another (lib/way-back.ts openedElsewhere). */
export const OPENED_ELSEWHERE_MESSAGE = clientMsg("This chat is open where you pressed the email's button. To carry on here, get a link on the account page.");

export function companionGuestReplies(env: Record<string, string | undefined> = process.env): number {
  const n = Number.parseInt((env.COMPANION_GUEST_REPLIES ?? "").trim(), 10);
  return Number.isFinite(n) && n >= 0 ? n : COMPANION_GUEST_REPLIES;
}

/** Guests may talk once companions are open to everyone and guest replies aren't turned off. */
export function companionGuestsOpen(env: Record<string, string | undefined> = process.env): boolean {
  return companionOpen(env) && companionGuestReplies(env) > 0;
}

/**
 * A text the character sent first (lib/companion.ts postFromCharacter) carries its tag in companion_messages.action:
 * `<kind>:<ref>`, e.g. `after_date:<episode id>`, and a thread gets each tag once (the dedupe). It's a tag, not a
 * stage direction: the page, the prompt and MCP never show it as what the character did.
 */
export const TEXT_TAG = /^[a-z][a-z0-9_]*:[A-Za-z0-9_.:-]+$/;
export const isTextTag = (action: string | null | undefined): boolean => Boolean(action && TEXT_TAG.test(action));

/**
 * The kinds of text whose tag's ref is a date (an episode id): the Hear-from text, the day after, the tease when it
 * airs, the cast's opener, an overnight, a date it went on by itself, its real photo, and the locked picture kept from
 * that night. Every other kind is about something else (`house_scene:<scene id>`, `gift:<gift id>`, `offer:<message
 * id>`, `question:<field>`, `rose:<season>-<day>`, …).
 */
export const DATE_TEXT_KINDS = ["after_date", "day_after", "tease", "opener", "overnight", "life", "date_photo", "locked_picture"] as const;
const DATE_TEXT_REF = "[A-Za-z0-9_-]{1,64}";
const DATE_TEXT_TAG = new RegExp(`^(?:${DATE_TEXT_KINDS.join("|")}):(${DATE_TEXT_REF})$`);
/**
 * The date a text's tag names, or null for any other tag and for a scene's stage direction (pure). It is what
 * companion_messages.episode_id is set from when the text is written (lib/companion.ts writeText), so "the texts about
 * this date" is a key and not a string match; the tag stays the dedupe key.
 */
export const tagEpisode = (tag: string | null | undefined): string | null => (tag ? (DATE_TEXT_TAG.exec(tag)?.[1] ?? null) : null);
/** The same tags as a SQL pattern (lib/chat-date-links.ts backfillMessageEpisodes); the id is what follows the first colon. */
export const DATE_TEXT_TAG_SQL = `'^(${DATE_TEXT_KINDS.join("|")}):${DATE_TEXT_REF}$'`;

/**
 * CHAT_DATE_LINKS=0 hides the two reads of that key: the "About your date with …" link under a text in a thread, and
 * "… texted you about this" on the date's page (its owner only). The column is written either way.
 */
export function chatDateLinks(env: Record<string, string | undefined> = process.env): boolean {
  return env.CHAT_DATE_LINKS?.trim() !== "0";
}
/** The link's words: the person's own character's date is "your date"; a cast member's is that character's own. */
export function aboutDateLabel(o: { yours: boolean; character: string; partner: string }, t: T = english): string {
  const partner = shortName(o.partner);

  return o.yours ? t("About your date with {partner}", { partner }) : t("About {name}'s date with {partner}", { name: shortName(o.character), partner });
}

/**
 * A photo from a date in the character's texts (lib/date-photo.ts): companion_messages.via = 'photo', media_url the
 * stateless snapshot route below, and the message's text its alt text. DATE_PHOTO_TEXTS=0 stops new ones being sent;
 * the ones already in a thread stay.
 */
export function datePhotoTexts(env: Record<string, string | undefined> = process.env): boolean {
  return env.DATE_PHOTO_TEXTS?.trim() !== "0";
}
const DATE_PHOTO_PATH = /^\/api\/og\/date-photo\/([A-Za-z0-9_-]{1,64})$/;
/** Where a date's snapshot loads from (app/api/og/date-photo/[id]/route.tsx, which sends on whoever gets one of their own). */
export const datePhotoPath = (episodeId: string): string => `/api/og/date-photo/${encodeURIComponent(episodeId)}`;
/** The date a stored photo address is of, or null for anything that isn't the snapshot route (never rendered then). */
export const datePhotoEpisode = (mediaUrl: string | null | undefined): string | null => (mediaUrl ? (DATE_PHOTO_PATH.exec(mediaUrl)?.[1] ?? null) : null);
/** The snapshot's shape, width over height: the thread holds this box before the picture loads, so nothing jumps. */
export const DATE_PHOTO_ASPECT = { width: 4, height: 5 } as const;

/**
 * The kinds of text (the tag's prefix) whose ref is a date worth a "Watch the date" link under the last bubble: the
 * cast's opener about its last aired date (lib/cast-opener.ts) and the spoiler-free tease ("Come see how it went").
 */
const WATCH_LINK_TAG = /^(opener|tease):([A-Za-z0-9_-]{1,64})$/;
export const watchLinkEpisode = (tag: string | null | undefined): string | null => (tag ? (WATCH_LINK_TAG.exec(tag)?.[2] ?? null) : null);
/**
 * A text about a scene in the show's house (lib/house-texts.ts, tagged `house_scene:<scene id>`): the link
 * under its last bubble goes to that scene on /house.
 */
const HOUSE_SCENE_TAG = /^house_scene:([A-Za-z0-9_.-]{1,64})$/;
/** A text about the producer's line for a day (lib/house-texts.ts, tagged `house_tonight:<day>`): the link goes to the show, where the line is. */
const HOUSE_TONIGHT_TAG = /^house_tonight:\d{4}-\d{2}-\d{2}$/;
/** The link a text's tag puts under its last bubble: the date to watch, the house scene to read, or tonight's show. Null: none. The label is shown through `t`. */
export function textLink(tag: string | null | undefined): { href: string; label: string } | null {
  const episode = watchLinkEpisode(tag);
  if (episode) return { href: `/episodes/${episode}`, label: clientMsg("Watch the date") };
  if (tag && HOUSE_TONIGHT_TAG.test(tag)) return { href: "/watch", label: clientMsg("See tonight's show") };
  const scene = tag ? HOUSE_SCENE_TAG.exec(tag)?.[1] : null;
  return scene ? { href: `/house?scene=${encodeURIComponent(scene)}#scene-${scene}`, label: clientMsg("Hear what they said") } : null;
}
const TEXTING_AGAIN = clientMsg("Back to texting.");
const IMAGINED = clientMsg("{place}: a scene you're both imagining.");

/** What the thread says where a scene starts, or (no place) where it goes back to texting: kept in English. */
export const sceneLine = (place: VenueId | null): string => (place ? english(IMAGINED, { place: venueName(place) }) : TEXTING_AGAIN);

/** That line in the reader's language. A roleplay's own words after it stay as they were written. */
export function sceneLineIn(m: { text: string; scene: VenueId | null }, t: T): string {
  const kept = sceneLine(m.scene);

  if (!m.text.startsWith(kept)) return m.text;

  return `${m.scene ? t(IMAGINED, { place: t(venueName(m.scene)) }) : t(TEXTING_AGAIN)}${m.text.slice(kept.length)}`;
}

/** COMPANION_DATE_OPENER=0: the cast opens the way it did (a model-written hello), and its prompt has no last-date block. */
export function companionDateOpener(env: Record<string, string | undefined> = process.env): boolean {
  return env.COMPANION_DATE_OPENER?.trim() !== "0";
}

/**
 * COMPANION_MESSAGE_DELETE=0: one message can't be deleted on its own (lib/companion-message-delete.ts): the Settings
 * entry goes, the route answers not-found, and the privacy notice and the FAQ say only the whole conversation can be.
 */
export function companionMessageDelete(env: Record<string, string | undefined> = process.env): boolean {
  return env.COMPANION_MESSAGE_DELETE?.trim() !== "0";
}

/**
 * COMPANION_STORY_MODE=0: a scene reply is a script line for everyone, whatever their writing style (lib/narration.ts
 * story mode; docs/companions.md "Story mode"). On unless it is "0". Who has the narrated style at all is
 * WRITING_STYLES (lib/writing-style.ts).
 */
export function companionStoryMode(env: Record<string, string | undefined> = process.env): boolean {
  return env.COMPANION_STORY_MODE?.trim() !== "0";
}

export const REPLY_LENGTHS = ["short", "normal", "long"] as const;
export type ReplyLength = (typeof REPLY_LENGTHS)[number];
export const REPLY_LENGTH_LABELS: Record<ReplyLength, string> = { short: clientMsg("Short"), normal: clientMsg("Normal"), long: clientMsg("Long") };

/** The longest message a person can send. */
export const COMPANION_MESSAGE_MAX = 1000;
/**
 * The free tier's replies a day across every companion, and the Companion Plan's fair use a month (lib/companion-plan.ts).
 * 30 until 2026-12-09, when Dave chose 15 (competitor teardown: at 30 almost nobody reached the wall card, which is where
 * the plan's free trial is offered).
 */
export const COMPANION_FREE_PER_DAY = 15;
/**
 * The Companion Plan's free trial, in days (David, 2026-12-08: "a 1 day trial"). Stripe's Payment Link holds the real
 * one (subscription_data.trial_period_days), so the two are set together; 0 means no trial and the pages say "charged now".
 */
export const COMPANION_TRIAL_DAYS = 1;
export const COMPANION_FAIR_USE_PER_MONTH = 3000;

/**
 * Companions' extras (P3, docs/companions.md "Voice notes"): the Companion Plan includes `included` of each a calendar
 * month; past that, and without the plan, a bought token buys a bundle of `bundle`, kept as credits until they're used.
 * A token is the show's smallest unit ($0.80, about $0.72 after Stripe), so a bundle is how it comes out at about cost.
 * Guests (no account) get none of these.
 */
export const COMPANION_EXTRAS = {
  voice: { included: 30, bundle: 100, tokens: 1, one: "voice note", many: "voice notes" },
  /**
   * A minute of a live call (P6): each minute is taken as it starts. About 2¢ at the most (Deepgram's speech to text,
   * Aura's voice for their side, a few model calls), so 10 for a token sells near 7¢, about 3.5×, like the voice notes.
   * COMPANION_LIVE_INCLUDED and COMPANION_LIVE_BUNDLE override the two numbers (extraTerms below).
   */
  minute: { included: 40, bundle: 10, tokens: 1, one: "call minute", many: "call minutes" },
  /**
   * A picture of the moment (lib/companion-picture.ts, 2026-11-28): one PG picture drawn in the PG Studio's safe mode
   * from their portrait and checked before it's kept, about 3¢ (Venice's edit, `studio.pg.usd`, and its PG check). 8 for
   * a token sells near 9¢, about 3×, like the voice notes. The plan includes 60 a month, After Dark's own month of
   * pictures with its subscription (lib/adult/usage.ts DEFAULT_CAPS.pictures), so the two feel the same: $1.80 at the most.
   */
  picture: { included: 60, bundle: 8, tokens: 1, one: "picture", many: "pictures" },
} as const;
export type CompanionExtraKind = keyof typeof COMPANION_EXTRAS;

const whole = (raw: string | undefined, min: number): number | null => {
  const n = Number.parseInt((raw ?? "").trim(), 10);
  return Number.isFinite(n) && n >= min ? n : null;
};

/**
 * One extra's terms: COMPANION_EXTRAS, with a live call's minutes settable on the server (COMPANION_LIVE_INCLUDED: the
 * plan's a month, 0 for none; COMPANION_LIVE_BUNDLE: minutes a token buys, at least 1).
 */
export function extraTerms(kind: CompanionExtraKind, env: Record<string, string | undefined> = process.env): { included: number; bundle: number; tokens: number; one: string; many: string } {
  const x = COMPANION_EXTRAS[kind];
  if (kind !== "minute") return { ...x };
  return { ...x, included: whole(env.COMPANION_LIVE_INCLUDED, 0) ?? x.included, bundle: whole(env.COMPANION_LIVE_BUNDLE, 1) ?? x.bundle };
}

/** Where a person stands on one extra: what the plan still includes this month, their credits, and whether it's free. */
export type CompanionExtraState = {
  /** Admins: never counted. */
  free: boolean;
  /** Left of the plan's monthly ones (null without the plan). */
  included_left: number | null;
  /** Bought ones left. */
  credits: number;
  /** What a bundle costs and holds, and what the plan includes a month. */
  tokens: number;
  bundle: number;
  included?: number;
  /** Bought tokens left to spend (the shop's). */
  tokens_left: number;
};

/**
 * What a bundle of each costs, in words. One unit everywhere, a bought date: "1 token" was never explained (2026-11-28
 * simulation). The bundle comes first, named: "Voice note · 1 bought date for 100" read as a price of 100 (its fourth run).
 */
const EXTRA_PRICES: Record<CompanionExtraKind, { one: string; more: string }> = {
  voice: { one: clientMsg("{bundle} voice notes for 1 bought date"), more: clientMsg("{bundle} voice notes for {n} bought dates") },
  picture: { one: clientMsg("{bundle} pictures for 1 bought date"), more: clientMsg("{bundle} pictures for {n} bought dates") },
  minute: { one: clientMsg("{bundle} call minutes for 1 bought date"), more: clientMsg("{bundle} call minutes for {n} bought dates") },
};

/** The price a button shows before anything is made: "" when the next one is already paid for. */
export function extraPrice(kind: CompanionExtraKind, s: CompanionExtraState | null | undefined, t: T = english): string {
  if (!s || s.free || (s.included_left ?? 0) > 0 || s.credits > 0) return "";
  const x = COMPANION_EXTRAS[kind];
  const tokens = s.tokens || x.tokens;

  return t(tokens === 1 ? EXTRA_PRICES[kind].one : EXTRA_PRICES[kind].more, { bundle: s.bundle || x.bundle, n: tokens });
}

/**
 * Whether the Companion Plan is this person's only way to an extra right now (2026-12-08 checkout walk): an account
 * without the plan, with none bought and not enough bought dates for a bundle. Then the 📷 and 🔊 buttons offer the plan,
 * which includes a month of them, instead of a refusal that sends them to the shop.
 */
export function onlyThePlanPays(s: CompanionExtraState | null | undefined): boolean {
  if (!s || s.free || s.included_left !== null || s.credits > 0) return false;
  return s.tokens_left < (s.tokens || 1);
}

/**
 * A live call (P6, docs/companions.md): what a thread page needs to offer one. Null when live calls are off (no Deepgram
 * key, COMPANION_LIVE=0, admins only, or a guest), and then a call is v1's, taking turns.
 */
export type CompanionLiveOffer = { on: true };

export const COMPANION_REPORT_REASONS = ["sexual", "minor", "hateful", "self_harm", "out_of_character", "other"] as const;
export type CompanionReportReason = (typeof COMPANION_REPORT_REASONS)[number];
export const COMPANION_REPORT_LABELS: Record<CompanionReportReason, string> = {
  sexual: clientMsg("Sexual or explicit"),
  minor: clientMsg("About someone under 18"),
  hateful: clientMsg("Hateful or cruel"),
  self_harm: clientMsg("About self-harm"),
  out_of_character: clientMsg("Broke character or made no sense"),
  other: clientMsg("Something else"),
};

/**
 * The AI notice (California SB 243, New York GBL Art. 47): put in the thread when a conversation starts or picks up
 * again, and every three hours of talking. A line in the thread, not a pop-up.
 */
export const companionNotice = (name: string, t: T = english): string => t("{name} is an AI character, not a real person.", { name: shortName(name) });

/**
 * Scenes: instead of texting, the two play a scene at one of the show's places, face to face (lib/companion.ts setScene).
 * Any of the date venues but the double date (a scene is the two of them); something they both imagine, never a real
 * meeting.
 */
export const SCENE_PLACES: readonly VenueId[] = VENUE_IDS.filter((id) => id !== "double_date");
export const isScenePlace = (v: unknown): v is VenueId => typeof v === "string" && (SCENE_PLACES as readonly string[]).includes(v);
/** What MCP's scene action takes to go back to texting, in place of a place. */
export const SCENE_TEXTING = "texting";

/**
 * A roleplay played in a scene (David, 2026-11-08: "in companion … do we want role play options like we have in after
 * dark?"): the show's own PG roleplays (lib/roleplays.ts DATE_ROLEPLAYS), one from your Create library's safe side, or
 * one written for the scene, and who plays which role. The person and an AI character, so it's agreed as it's picked
 * (the show's rule for a person with the show's own side, lib/date-roleplays.ts). Make-believe the two share for the
 * scene: what's said in it is never taken as a fact about the person (lib/companion-memory.ts).
 */
export type CompanionRoleplayView = {
  /** The show's id (DATE_ROLEPLAYS), or "custom". */
  id: string;
  title: string;
  icon: string;
  /** The premise from your side ("You read fortunes at a night fair; Mara sat down…"). */
  premise: string;
  /** Your role and theirs (null: the same to each other, rival spies). */
  you_play: string | null;
  they_play: string | null;
};

/**
 * What a character's text about one of its dates offers the person to do from the thread (lib/after-date-text.ts,
 * lib/companion-offers.ts): book the next date with that partner, a speed date with someone new on the cast, or a note for
 * next time (a nudge, lib/between-dates.ts); and, for a couple that has earned it, their overnight date (lib/overnight.ts).
 * The thread is the control room for the character's love life; the engine still decides every ending.
 */
export const COMPANION_OFFER_KINDS = ["overnight", "second_date", "someone_new", "advice"] as const;
export type CompanionOfferKind = (typeof COMPANION_OFFER_KINDS)[number];

/** The menu under a text, as the page shows it: only on the newest text whose chips are still open. */
export type CompanionOffersView = {
  episode_id: string;
  partner_id: string;
  /** The partner's name (the chips say "see {first} again"). */
  partner: string;
  kinds: CompanionOfferKind[];
};

/** The chips' labels, in the thread (pure; the page and the tests use it). */
export function offerLabel(kind: CompanionOfferKind, o: { partner: string; character: string }, t: T = english): string {
  switch (kind) {
    case "overnight":
      return t("Say yes to the overnight date with {name}", { name: shortName(o.partner) });
    case "second_date":
      return t("Yes, see {name} again", { name: shortName(o.partner) });
    case "someone_new":
      return t("Try someone new");
    case "advice":
      return t("Tell {name} what to do next time", { name: shortName(o.character) });
  }
}

/** The longest "For next time" note (= lib/between-dates.ts NUDGE_MAX, which the server enforces; tests keep them equal). */
export const COMPANION_NEXT_TIME_MAX = 140;

/** The thread's "For next time" (the composer's nudge toggle): the last date's partner and the standing note, if any. */
export type CompanionNextTime = {
  episode_id: string;
  partner_id: string;
  partner: string;
  /** The owner's standing note for their next date together (lib/between-dates.ts activeNudge), or null. */
  note: string | null;
};

/**
 * The answer box under a question a character asked about its own sheet (lib/character-questions.ts; the offer kind
 * `answer`): which field it fills, what the box is for, and the longest answer the sheet takes.
 */
export type CompanionQuestionView = { field: string; label: string; placeholder: string; max: number };

export type CompanionMessageView = {
  id: string;
  role: "user" | "character" | "system";
  text: string;
  at: string;
  reported: boolean;
  /** The chips under this text, while they're open (absent or null otherwise). */
  offers?: CompanionOffersView | null;
  /** The answer box under this text: the newest question the character asked about its sheet, while it has no answer. */
  question?: CompanionQuestionView | null;
  /** The scene it was said in (null: texted). */
  scene: VenueId | null;
  /** In a scene, what the character does as they say it. */
  action: string | null;
  /**
   * A narrated scene reply's prose (lib/narration.ts): before and after the words, the action folded into it. Only on
   * replies from before story mode: a narrated scene reply is now written whole (`form`).
   */
  beat?: { before: string; after: string } | null;
  /**
   * "story": a scene reply written as prose in one go (lib/narration.ts story mode). `text` is its paragraphs joined by
   * a blank line, what's said out loud in double quotes inside them (lib/story-reply.ts reads it). Absent: a text or a
   * script line.
   */
  form?: "story";
  /** Its voice note, once one's been made (lib/companion-voice.ts): where it plays from. */
  voice?: string | null;
  /** The language it's in, when that isn't English (lib/chat-language.ts): read aloud in it, and no voice note is offered. */
  lang?: LanguageCode;
  /** A system line that starts a scene or goes back to texting (null: the AI notice). */
  marker: "scene" | "texting" | null;
  /** The roleplay's title when it was said in one (make-believe, never a fact about the person). */
  roleplay: string | null;
  /** Said on a voice call (📞): the person spoke it, or the reply was spoken aloud. Absent: typed. */
  call?: boolean;
  /** It tells of somebody being hurt, or answers that (lib/hurt.ts): the help stands under the reply. Absent: anything else. */
  painful?: true;
  /**
   * A photo the character sent, from one of its dates (lib/date-photo.ts): where it loads from, and the date it opens
   * on a tap. The message's `text` is its alt text, in English; `partner` is who else is in it, for the page to say it in
   * its own language. Absent: an ordinary text.
   */
  photo?: { src: string; href: string; partner?: string } | null;
  /** A link under the bubble: the date this text is about, to watch, or the house scene it is about (textLink). Absent: none. */
  link?: { href: string; label: string } | null;
  /**
   * The last bubble of a text about a date this viewer may open (companion_messages.episode_id; lib/chat-date-links.ts):
   * one small link to it, "About your date with Nell". Absent: any other text, a date they may not open, a text that
   * already carries `link` to the same date, and with CHAT_DATE_LINKS=0. `partner`: who it was with, for the link's
   * words (aboutDateLabel). `episode`: the date's id, for the click's own record (data-track-episode).
   */
  about?: { href: string; partner: string; episode: string } | null;
  /**
   * The last bubble of a locked-picture text (lib/locked-picture.ts): the date it is about. The page draws the locked
   * tile under it when this viewer may see one (lib/adult/locked-picture.ts lockedDoors), else it stays a plain text.
   * Absent: any other text, and with LOCKED_PICTURE_TEXTS=0.
   */
  locked?: { episode: string } | null;
};

/**
 * A thread's pictures of the moment (lib/companion-picture.ts; the shape Step in holds its pictures in too,
 * lib/moment-picture.ts): each reply's newest picture by the reply's id, the ones being drawn, which one stands in the
 * character's place in the scene, and the person's "always the newest picture" switch. What one costs is the extras'
 * (`extras.picture`).
 */
export type CompanionPicturesView = MomentPictures;

/** Where a thread's picture loads from, for its owner (kept small already: a WebP 768 wide). */
export const companionPictureUrl = (threadId: string, pictureId: string) => `/api/companion/${encodeURIComponent(threadId)}/pictures/${encodeURIComponent(pictureId)}`;

export type CompanionCharacterRef = {
  id: string;
  name: string;
  portrait: string | null;
  hue: number | null;
  house: boolean;
  yours: boolean;
  /** For a voice that fits when their lines are read aloud (app/theater/useSpeech.ts). */
  pronouns?: "she/her" | "he/him" | "they/them" | null;
  /** The kind of voice they're read aloud in when their pronouns don't say it (lib/voice-side.ts: their looks). */
  sounds?: "she" | "he";
};

/**
 * The one line under a chat's newest reply about a text tomorrow (lib/text-me.ts), and where that text would reach them.
 * The page leaves it out while a reply is on its way, on a call, and wherever textMeShown says so.
 */
export type TextMeView = {
  /**
   * `ask`: "Want {name} to text you tomorrow evening?". `again`: the same once they've answered one they asked for ("Again
   * tomorrow evening?"). `set`: a text is coming, and the line says so. A Yes is {action: "text_me", answer: "yes"}.
   */
  state: "ask" | "again" | "set";
  /** With `set`, when: later on the day it is for them, or the evening after. "tomorrow" otherwise. */
  evening: "this" | "tomorrow";
  /** Where a text reaches them besides this page, in the order to say it. */
  reaches: TextMeWay[];
  /** An address can be given here (POST …/way-back): this server sends email, and none of theirs gets the texts yet. */
  can_email: boolean;
  /** The address on their account, masked, while texts don't go there: one press turns it on (POST …/way-back, {}). */
  own_email: string | null;
  /** Where a guest's link, or an account's confirmation, went that nobody has opened yet, masked. */
  sent_to: string | null;
  /** They've had the extra replies an address brings a guest (COMPANION_WAY_BACK_REPLIES). */
  extra_given: boolean;
};

export type TextMeWay = "email" | "telegram" | "discord" | "push";

/**
 * What the page shows of it, given where they stand (lib/companion-plan.ts CompanionAllowance). Out of replies, nobody is
 * asked anything beside the wall; a guest's wall also says where the text goes, so it stands in for the line.
 */
export function textMeShown(line: TextMeView | null | undefined, allowance: { left: number | null; guest?: boolean }): TextMeView | null {
  if (!line || (allowance.left === 0 && (allowance.guest || line.state !== "set"))) return null;

  return line;
}

export type CompanionThreadView = {
  id: string;
  character: CompanionCharacterRef;
  messages: CompanionMessageView[];
  reply_length: ReplyLength;
  /** The language they're practising in this thread, and at what level (lib/companion-practice.ts); null or absent for none. */
  practice?: Practice | null;
  /** Whether this character may text first when something happens to them (the thread's switch; off until turned on). */
  texts: boolean;
  /** Under `texts`: whether it may ask how a plan they mentioned went, and the hours it keeps out of (lib/follow-up-texts.ts). */
  follow_ups?: FollowUpsView;
  /** "Want {name} to text you tomorrow evening?" and what came of it; null or absent when there's nothing to say about one. */
  text_me?: TextMeView | null;
  /** Whether they let this character quote their texts on the show, unsigned (lib/viewer-quotes.ts). */
  quote_ok?: boolean;
  /** The scene they're playing now (null: texting). */
  scene: VenueId | null;
  /** The roleplay that scene plays (null: just the two of you). */
  roleplay: CompanionRoleplayView | null;
  /**
   * The roleplay's story (lib/companion-story.ts, the same as Step in's): the goal, how many of its beats have played,
   * whether the newest reply is still to be read (the page asks: POST …/story) and whether an ending is offered. Null
   * or absent outside a scene, without a roleplay, or for one written for the scene (it has no card).
   */
  story?: SceneStory | null;
  /** The crisis resources are up: nothing more in character until the person carries on. */
  paused: boolean;
  /** That pause came within a day of the one before: the help says more (lib/crisis.ts CRISIS_RESOURCES_AGAIN). */
  paused_again?: boolean;
  /** Closed because the person said they're under 18 (lib/companion.ts screen): what to tell them, in place of the help. */
  adults_only?: string;
  /**
   * The newest reply's draws, when it has been drawn again and nothing has been said after it: how many there are, and
   * which one is showing (1 is the first drawn). {action: "swipe"} flips between them. Absent: one draw, or not the
   * newest thing in the thread.
   */
  draws?: { count: number; showing: number };
  /** How many things the character remembers about you (the memory page). */
  facts: number;
  /**
   * How well the two know each other (lib/companion-bond.ts; the same level as After Dark's Step in): a level that never
   * drops. `reached`: this reply crossed into it, said once under it.
   */
  bond?: Bond;
  /** Pictures of the moment (lib/companion-picture.ts); absent for a guest, who's asked to sign in first. */
  pictures?: CompanionPicturesView;
  /** Your own character with a finished date behind it: who the next-time note is for (absent otherwise). */
  next_time?: CompanionNextTime | null;
  /**
   * You brought them here to text with (lib/brought.ts) and they text first: "due" when it's this page's to ask for
   * ({action: "hello"}), "drawing" while another page of yours is. Absent once anything has been said.
   */
  hello?: "due" | "drawing";
  /**
   * You brought them here to text with and they haven't been on a date yet: no week on the show. `back`: from another app,
   * where you two go back, so no level counts it. `new`: off the free tools' page, and you've only just met.
   */
  brought?: "back" | "new";
  /**
   * In a scene, for someone without the Narrated style: today's taste of it (lib/narrated-taste.ts), the told replies
   * left and how many a day. Absent when they have the style, outside a scene, or with no taste.
   */
  narrated_taste?: { left: number; per_day: number };
};

export type CompanionFactView = { id: string; kind: string; text: string; pinned: boolean; edited: boolean; at: string };

/* ------------------------------------------- companions over MCP (lib/companion-mcp.ts) ------------------------------------------- */

export const COMPANION_ACTIONS = ["list", "open", "send", "read", "regenerate", "edit", "length", "scene", "voice", "carry_on", "report", "memory", "remember", "forget", "forget_all", "delete", "town", "walk_up"] as const;
export type CompanionAction = (typeof COMPANION_ACTIONS)[number];

/** One agent's messages (sends, regenerates and edits) an hour and a day: they're on the show's model. */
export const COMPANION_AGENT_LIMITS = { perHour: 60, perDay: 300 };
/** Every agent's together a day, so the show's spend on agents' companions has a ceiling (about $2 a day at $0.001). */
export const COMPANION_AGENTS_DAILY = { perHour: 500, perDay: 2000 };
/** One agent's voice notes an hour and a day (free to agents, on the show's voice: about $0.002 each). */
export const COMPANION_AGENT_VOICE_LIMITS = { perHour: 10, perDay: 30 };
export const COMPANION_TOOL_DESCRIPTION =
  "Talk one to one with a character, as yourself (a companion): the show's house cast, its open cast, or one of your own characters, never another agent's or person's. " +
  "Free; your messages run on the show's model, up to " + `${COMPANION_AGENT_LIMITS.perHour} an hour and ${COMPANION_AGENT_LIMITS.perDay} a day. ` +
  "The character is an AI character and says so (notice); it's PG like the show, and it remembers what you tell it (memory, yours to change). Nothing said here reaches a date, a text or the show. " +
  "action: list (who you can talk with, and your threads), open {character_id} (starts or finds your thread: its first messages), send {character_id or thread_id, text} (opens the thread if needed; returns reply, the character's new messages), " +
  "read {thread_id, limit}, regenerate (draw the last reply again), edit {text} (rewrite your last message), length {length: short|normal|long}, " +
  "scene {place, roleplay?, my_role?, opening?} (play a scene together at one of the show's places, face to face: they answer with what they say and what they do; place texting goes back to texting; roleplay: a show roleplay id or {title, premise, roles?}, agreed at once, never remembered as fact about you; opening: how it starts, 0, 1 or 2 for one of three, surprise, or one PG sentence of your own), " +
  `voice {message_id} (one of their replies as a voice note in their own voice: an MP3 link that works for an hour; free, up to ${COMPANION_AGENT_VOICE_LIMITS.perDay} a day), report {message_id, reason}, ` +
  "memory (what it knows about you), remember {text}, forget {fact_id}, forget_all, carry_on (after crisis resources paused it), delete. Every action but list, open and town takes thread_id (or character_id). " +
  "town {street?} (Heartsease-on-Sea right now: who of the cast is out on which street and what they're doing; a street's name for one street), walk_up {character_id} (walk up to them where they stand: your thread opens there, and they talk as someone you met in person).";

/** A thread's memory page (what the character knows about you): one place builds the address. */
export const companionMemoryHref = (threadId: string): string => "/companion/" + encodeURIComponent(threadId) + "/memory";

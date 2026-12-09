/** A couple's text chain: its types and how a day reads, safe for client components (the chain lives in lib/text-chain.ts). */
import type { End } from "./relationships";

/** A date between them, as a marker in the chain. */
export type ChainDate = {
  kind: "date";
  /** Sorts the chain and pages it: the time, the order within that moment, then what it is. Unique. */
  id: string;
  at: string;
  /** The UTC day, "2026-10-16". */
  day: string;
  episode_id: string;
  /** Which of their dates this was (1, 2, ...), counting the dates this viewer can see, like the couple page. */
  number: number;
  venue: string;
  /** How it ended, as the couple's timeline tells it (lib/relationships.ts timelineLabel). */
  ending_label: string;
  aired: boolean;
};

/** One text. `who` is the end that sent it. */
export type ChainText = {
  kind: "text";
  id: string;
  at: string;
  day: string;
  who: End;
  text: string;
  /** The morning after a date (the afterglow, `episode_id` is that date), or a text between dates. */
  source: "afterglow" | "between";
  episode_id: string | null;
  /** Who wrote a text between dates (couple_texts.via): the show ('daily', 'show'), an agent or a person's own key. */
  via?: string;
  /** A photo sent with it (a Studio picture, lib/adult/shares.ts): the show asset's path, /api/assets/<id>. */
  photo?: string;
  /**
   * A morning-after text whose date has aired: when the airing let it out (it was held until then). Its `id` stays the
   * booking's, so it keeps its place right behind its date; its `at` is this (#2844), and a reader's cursor goes by it
   * (lib/text-chain.ts chainSince).
   */
  released?: string;
};

/**
 * A moment in their story that isn't a text or a date: they matched in the swipe deck, both said yes to a date, a date's
 * morning-after texts are waiting for it to air (`count` of them, `airs` about when), or one side never answered them
 * (`who` went quiet: ghosted).
 */
export type ChainEvent = {
  kind: "event";
  id: string;
  at: string;
  day: string;
  event: "matched" | "date_agreed" | "afterglow_held" | "ghosted";
  count?: number;
  airs?: string;
  who?: "lo" | "hi";
  episode_id?: string;
  /** `ghosted` only: when its date's airing let the morning after out, like the texts it follows (ChainText.released). */
  released?: string;
};

/** Talk, then decide: how long a match's answer can wait on the first texts before it shows anyway. */
export const DECIDE_AFTER_TEXTS_MS = 2 * 60 * 60 * 1000;

/**
 * When a match's answers about a date show (David, 2026-11-02: "after a match it says they agreed to a date or wasn't
 * feeling it, but there aren't any texts exchanged before they make the decision"): once each of them has texted since
 * they matched, or DECIDE_AFTER_TEXTS_MS after the match if one never does. The answers themselves are decided as
 * before (lib/swipes.ts); this is when anyone sees them.
 */
export function decisionShownAt(matchedAt: string, items: readonly ChainItem[]): string {
  const since = new Date(matchedAt).getTime();
  const first = (who: "lo" | "hi") => items.find((i): i is ChainText => i.kind === "text" && i.source === "between" && i.who === who && new Date(i.at).getTime() >= since)?.at;
  const lo = first("lo");
  const hi = first("hi");
  const fallback = new Date(since + DECIDE_AFTER_TEXTS_MS).toISOString();
  if (!lo || !hi) return fallback;
  const both = lo > hi ? lo : hi;
  return both < fallback ? both : fallback;
}

/**
 * Where "Both said yes to a date" stands in a pair's thread: when both yeses were in, or once they've talked
 * (decisionShownAt), but never after the first date that came of the match (#2599, the 2026-12-03-2358 run: a date
 * started within minutes of the yes, before both had texted, and the marker showed after the date it led to). With a
 * date in the thread, the marker sits just before it.
 */
export function agreedShownAt(matchedAt: string, agreedAt: string, items: readonly ChainItem[]): string {
  const shown = decisionShownAt(matchedAt, items);
  const agreed = agreedAt > shown ? agreedAt : shown;
  const since = new Date(matchedAt).getTime();
  const firstDate = items
    .filter((i) => i.kind === "date" && new Date(i.at).getTime() >= since)
    .reduce<number | null>((min, i) => (min === null || new Date(i.at).getTime() < min ? new Date(i.at).getTime() : min), null);
  if (firstDate === null || new Date(agreed).getTime() < firstDate) return agreed;
  // Just before the date, never before the match itself.
  return new Date(Math.max(since, firstDate - 1)).toISOString();
}

/** Whether a match's answers show yet (decisionShownAt). */
export const decisionShown = (matchedAt: string, items: readonly ChainItem[], now = Date.now()): boolean => new Date(decisionShownAt(matchedAt, items)).getTime() <= now;

/**
 * The photo of a date, sent by one of the two (lib/text-chain.ts, DATE_PHOTO_IN_CHAIN): the newest approved real photo
 * an owner made of it (lib/studio/date-photos.ts) when there is one, else the snapshot the show composes from the place
 * and the two portraits (lib/date-photo.ts). It sits right after its date's marker, before the morning-after texts.
 * Neither the picture, its alt text nor the line says how the date ended.
 */
export type ChainPhoto = {
  kind: "photo";
  id: string;
  at: string;
  day: string;
  /** The end that sent it (seeded by the date, lib/date-photo.ts photoSender). */
  who: End;
  episode_id: string;
  /** Where the picture is served: /api/assets/<id> (a real one) or /api/og/date-photo/<episode id> (the snapshot). */
  src: string;
  /** An owner's real photo, not the composed snapshot. */
  real: boolean;
  /** Who, where, when: never the ending. */
  alt: string;
  /** The sender's short line with it, from templates in its own tone (no model call). */
  text: string;
};

/** How the receiver took a gift (lib/character-gifts.ts). */
export type GiftReaction = "touched" | "amused" | "unimpressed";

/**
 * A small gift from one character to the other (lib/character-gifts.ts, CHARACTER_GIFTS): fiction between the two,
 * written by rules after one of their dates aired publicly. Nobody pays for one and no person can send one.
 */
export type ChainGift = {
  kind: "gift";
  id: string;
  at: string;
  day: string;
  /** The end that gave it. */
  who: End;
  /** The date it followed. */
  episode_id: string;
  /** What it is, with its article ("a jar of wildflower honey"). */
  name: string;
  /** The giver's one-line note. */
  note: string;
  reaction: GiftReaction;
  /** The receiver's one line back. */
  reply: string;
};

export type ChainItem = ChainDate | ChainText | ChainEvent | ChainPhoto | ChainGift;

/** A date's photo or a gift: what they send each other besides texts. */
export type ChainKeepsake = ChainPhoto | ChainGift;
export const isKeepsake = (item: ChainItem): item is ChainKeepsake => item.kind === "photo" || item.kind === "gift";

/**
 * What of a chain anyone may see: the dates and the keepsakes (each date's photo, the gifts), never a text, a held
 * morning after, a match or who went quiet. The texts stay the owners' (docs/relationship-graph.md, "Their texts").
 * Meant for a chain loaded on the public layer (lib/text-chain.ts PUBLIC_VIEWER), which holds only dates that aired
 * publicly and weren't reported away; a keepsake follows its date, so it is in that chain only when its date is.
 */
export const publicKeepsakes = (items: readonly ChainItem[]): (ChainDate | ChainKeepsake)[] =>
  items.filter((i): i is ChainDate | ChainKeepsake => i.kind === "date" || isKeepsake(i));

/**
 * A house couple's thread, for anyone: the dates, the keepsakes and each date's morning-after texts, with who went
 * quiet. Only for two characters nobody owns (the caller checks): the show wrote both sides and there is no owner whose
 * texts these are. Still never a text between dates (those can speak of a date that hasn't aired), a held morning
 * after or a match. Meant, like `publicKeepsakes`, for a chain loaded on the public layer, where every date has aired.
 */
export const publicHouseThread = (items: readonly ChainItem[]): ChainItem[] =>
  items.filter((i) => i.kind === "date" || isKeepsake(i) || (i.kind === "text" && i.source === "afterglow") || (i.kind === "event" && i.event === "ghosted"));

/** One page of the chain, oldest first. `cursor` asks for the page before it; null at the start of their texts. */
export type ChainPage = { items: ChainItem[]; cursor: string | null; has_more: boolean };

/** How long one text may be: open-ended (a text is as long as its writer wants), with a ceiling only against abuse. */
export const TEXT_MAX = 10_000;

/** How many items a page holds: the newest page first, then earlier ones as the reader scrolls up. */
export const CHAIN_PAGE = 60;

export const isText = (item: ChainItem): item is ChainText => item.kind === "text";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * A day the way a phone's thread shows it: "Today", "Yesterday", or "Thu, Oct 16" (with the year when it isn't this
 * one). UTC, and no Intl, so the server and the browser print the same thing.
 */
export function dayLabel(day: string, today: string): string {
  if (day === today) return "Today";
  const d = new Date(`${day}T00:00:00Z`);
  const t = new Date(`${today}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  if (t.getTime() - d.getTime() === 86_400_000) return "Yesterday";
  const label = `${WEEKDAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
  return d.getUTCFullYear() === t.getUTCFullYear() ? label : `${label}, ${d.getUTCFullYear()}`;
}

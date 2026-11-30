/**
 * Audition tapes (lib/audition-tape.ts): what the browser and the server both need to know. No server imports.
 */

/** The lengths a tape can be, in seconds. */
export const TAPE_LENGTHS = [10, 20] as const;
export type TapeSeconds = (typeof TAPE_LENGTHS)[number];

/**
 * What a take costs in BOUGHT tokens (lib/allowance.ts: a pack is 5 for $4, so 2 is $1.60 and 4 is $3.20), against
 * about 50¢ and $1 at the model. Each person's first tape is free, at the short length.
 */
export const TAPE_TOKENS: Readonly<Record<TapeSeconds, number>> = { 10: 2, 20: 4 };

/**
 * The longest line a take can say: the model speaks about 13 characters a second (measured on the 2026-11-29 test
 * scenes), and a tape wants a breath before the line and after.
 */
export const TAPE_MAX_CHARS: Readonly<Record<TapeSeconds, number>> = { 10: 110, 20: 230 };

/** The shortest line worth filming. */
export const TAPE_MIN_CHARS = 12;

export type TapeStatus = "making" | "ready" | "failed" | "refused" | "removed";

/** One tape as its owner's panel shows it. */
export type TapeView = {
  id: string;
  status: TapeStatus;
  seconds: number;
  line: string;
  own_words: boolean;
  free: boolean;
  tokens: number;
  /** The clip, once it's ready. */
  url: string | null;
  /** Why it didn't come through, in words for its owner; null otherwise. */
  problem: string | null;
  created_at: string;
};

/** What the owner's panel needs: their tapes of this character, and what the next one would cost. */
export type TapeState = {
  /** Why a tape can't be filmed now (the feature is off here, the character has no portrait, …); null when one can. */
  blocked: string | null;
  name: string;
  /** The one in the making, if any: the panel asks again until it lands. */
  making: TapeView | null;
  /** The newest first, the one in the making aside. */
  tapes: TapeView[];
  /** This person still has their free tape (and today's free ones aren't all gone). */
  free: boolean;
  /** Admins film free. */
  admin: boolean;
  /** The line a take says when its owner writes none. */
  line: string;
  prices: Readonly<Record<TapeSeconds, number>>;
  max_chars: Readonly<Record<TapeSeconds, number>>;
  /** What to post it with: the casting page, the contest tags and the AI note. */
  caption: string;
};

/** What a tape costs this person now: nothing for an admin or a free short one, else its tokens. */
export const tapePrice = (s: Pick<TapeState, "free" | "admin">, seconds: TapeSeconds): number => (s.admin || (s.free && seconds === 10) ? 0 : TAPE_TOKENS[seconds]);

/** The file a tape is served as: a ready one never changes, so the name is all a cache needs. */
export const tapeUrl = (id: string): string => `/api/audition-tape/${encodeURIComponent(id)}/tape.mp4`;
/** The same clip as a download (the browser saves it under their name). */
export const tapeDownloadUrl = (id: string): string => `${tapeUrl(id)}?download=1`;

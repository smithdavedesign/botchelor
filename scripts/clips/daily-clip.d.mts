/** Types for scripts/clips/daily-clip.mjs, which stays plain JS so launchd runs it with no build step. */

export type FeedEpisode = {
  id: string;
  revealed?: boolean;
  ending?: string;
  best_line?: string | null;
  transcript?: unknown[];
  characters?: { id?: string; name: string }[];
};
/** What a date with the season's lead adds to its score. */
export const LEAD_SCORE: number;
/** `prefer`: the episodes the day's story is about (the producer's beat, GET /api/story). `skip`: never these (fetchSkip). */
export function pickClip<T extends FeedEpisode>(episodes: T[], opts?: { clipped?: Set<string>; prefer?: Set<string>; skip?: Set<string>; lead?: string | null; featured?: Set<string> }): T | null;
/** The dates among `ids` with one of our own test characters in them, from GET /api/admin/home-clip; empty when it can't ask. */
export function fetchSkip(base: string, key: string | null, ids: string[], send?: typeof fetch): Promise<Set<string>>;
/** The show's story by episode id (the logline each aired date played under); empty when there is none. */
export function fetchStory(base: string, headers?: Record<string, string>): Promise<Map<string, string>>;
export function captionFor(e: FeedEpisode, base: string, logline?: string | null): string;
export function chromiumPath(): string;
/** Chromium launched with retries: `attempts` tries of `timeout` ms, `wait` ms apart (a starved Mac, 2026-11-20). */
export function launchChromium<B>(
  chromium: { launch(options: Record<string, unknown>): Promise<B> },
  opts?: { attempts?: number; timeout?: number; wait?: number; sleep?: (ms: number) => Promise<void>; log?: (line: string) => void; executablePath?: string; [option: string]: unknown },
): Promise<B>;

/** The home page's web loop (lib/home-clip.ts). */
export const WEB_LOOP: { width: number; height: number; fps: number; min: number; max: number; target: number; maxBytes: number };
export const WEB_LOOP_FROM: number;
export function webLoopWindow(marks: (number | null)[] | null | undefined, totalSeconds: number, from?: number): { start: number; seconds: number };
export function webLoopArgs(o: { src: string; out: string; start: number; seconds: number; crf?: number }): string[];
export function posterArgs(o: { src: string; out: string; start: number }): string[];
/** The page's 60-second version: the whole render with its voices, web-sized (lib/home-clip.ts cut). */
export const WEB_CUT: { width: number; height: number; maxBytes: number; maxSeconds: number };
export function webCutArgs(o: { src: string; out: string; crf?: number }): string[];
export function makeWebCut(o: { mp4: string; dir: string; name: string; seconds: number; ffmpeg?: string }): { cut: string; seconds: number; bytes: number } | null;
/** Press the theater's "Start the date" when its cold open is up (lib/cold-open.ts). */
export function startTheDate(page: { locator(selector: string): { getByRole(role: string, o: { name: RegExp }): { waitFor(o: { timeout: number }): Promise<void>; click(): Promise<void> } } }, timeout?: number): Promise<void>;
export function parseUpload(argv: string[]): { file: string; episode: string; from: number; dry: boolean } | null;
export function dayOfClip(file: string): string | null;
export function adminKey(env?: Record<string, string | undefined>, read?: () => string | null | undefined): string | null;
export function makeWebClip(o: { mp4: string; dir: string; name: string; window: { start: number; seconds: number }; ffmpeg?: string }): { loop: string; poster: string; bytes: number };
export function uploadWebClip(o: { base: string; key: string; episode: string; day?: string | null; loop: string; poster: string; seconds: number; cut?: string | null; cutSeconds?: number | null; send?: typeof fetch }): Promise<{ ok: boolean; status: number; error: string | null; id: string | null }>;
export function sendWebClip(o: { mp4: string; out: string; name: string; episode: string; day?: string | null; window: { start: number; seconds: number }; base: string; dry?: boolean }): Promise<{ ok: boolean; error: string | null; dry?: boolean }>;

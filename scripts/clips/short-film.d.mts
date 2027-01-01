/** Types for scripts/clips/short-film.mjs, plain JS so it runs with no build step. */
import type { ShotUrls } from "../../lib/show-shots-shared";
import type { Camera } from "./cliffhanger.mjs";
import type { DailyEpisode } from "./daily-episode.mjs";
import type { Beat, CutCharacter, Edl } from "./episode-cut.mjs";

type Side = "a" | "b";

type Line = { side: Side; dialogue?: string | null; emotion?: string | null; interest?: number | null; walked_out?: boolean | null; act?: number | null };

/** A date as its public JSON gives it (GET /api/episodes/<id>), the parts its short version is cut from. */
export type FilmDate = Omit<DailyEpisode, "characters" | "transcript"> & {
  characters: (CutCharacter & { shots?: ShotUrls | null })[];
  transcript?: Line[];
  date_number?: number | null;
  /** The acts' recaps: "act 2: The challenge. Teo offers his elbow…". */
  scenes?: string[] | null;
  film?: {
    scenes?: { src: string; line_at?: number | null; caption?: string | null }[];
    confessionals?: { character_id: string; src: string; seconds: number; line: string }[];
  } | null;
};

/** Two lines that follow one another, by their places in the transcript. */
export type Moment = [ask: number, answer: number];

type FilmedLine = { src: string; seconds: number };

export type Confessional = { side: Side; line: string; clip: FilmedLine | null };

export type PlacedConfessional = Confessional & { after: number; telling: boolean; about: string[] };

export type FilmSegment = Omit<Edl["segments"][number], "keep"> & {
  keep?: number[] | null;
  /** The exchange it belongs to (its place in pickMoments), whether it starts one, and the act's name when it's the act's first. */
  moment?: number;
  opens?: boolean;
  act?: string | null;
  /** A confessional's own words, its clip when it was filmed, and whether it says how the date went. */
  said?: string;
  clip?: FilmedLine | null;
  telling?: boolean;
};

export type FilmShot =
  | { kind: "clip"; src: string }
  | { kind: "scene"; src: string | null; camera: Camera; dip?: boolean; solo?: boolean }
  | { kind: "pair"; faces: (string | null)[]; camera: Camera; dip?: boolean };

export type LoopMoment = { at: number; text: string; secs: number };

/** Who spoke, from the lines' sound files: Kokoro (MP3), macOS say (M4A), or how many of each. */
export function voicesBy(files: (string | null)[]): string;
export type ShortFilm = { film: string; loop: string; seconds: number; loopSeconds: number; voices: string | null; scenes: number; filmed: number };

export const SHORT: { target: number; lines: number[]; floor: number; moments: number };
export const HOLD: { title: number; ending: number; confessional: number; beat: number; last: number };
export const LOOP: { shots: number; chars: [number, number]; perSecond: number; min: number; max: number; total: number };

export function pickMoments(e: FilmDate): Moment[];
export function excerpt(text: string, opts?: { from?: "head" | "tail"; focus?: string | null; max?: number }): number[] | null;
export function sentenceAbout(text: string, words: string[]): string | null;
export function actNameOf(e: FilmDate, line: number): string | null;
export function confessionalsOf(e: FilmDate): Confessional[];
export function placeConfessionals(e: FilmDate, moments: Moment[]): PlacedConfessional[];
export function sceneFor(e: FilmDate, line: number): string | null;
export function endingFaces(e: FilmDate): (string | null)[];
export function shortEdl(e: FilmDate): { name: string; episodes: string[]; segments: FilmSegment[] };
export function filmBeats(e: FilmDate, segments: FilmSegment[]): Beat[];
export function filmShots(e: FilmDate, segments: FilmSegment[]): FilmShot[];
export function loopPlan(segments: FilmSegment[], beats: Pick<Beat, "text">[]): LoopMoment[];
export function captionHtml(words: { who: string; face?: string | null; text: string; act?: string | null; rec?: boolean; big?: boolean }, opts: { base: string }): string;
export function titleHtml(beat: Pick<Beat, "kicker" | "title" | "sub">): string;
export function pairHtml(faces: (string | null)[], opts: { base: string }): string;
export function revealHtml(beat: Pick<Beat, "title">, opts: { told: boolean }): string;
export function captionTimes(parts: string[], spoken: number, seconds: number): number[];
export function beatLengths(
  segments: FilmSegment[],
  beats: Pick<Beat, "kind" | "voiced" | "secs" | "text">[],
  opts: { voices: number[]; clips: ({ seconds: number; to: number } | null)[]; silent?: boolean },
): number[];
export function renderShortFilm(e: FilmDate, opts: { base: string; out: string; silent?: boolean; log?: (m: string) => void }): Promise<ShortFilm>;
export function makeShortFilm(id: string, opts: { base: string; out: string; silent?: boolean; log?: (m: string) => void }): Promise<ShortFilm>;

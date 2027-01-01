export const MAX_A_RUN: number;
export const POSTER_AT: number;
export function filmPosterArgs(o: { src: string; out: string; at?: number }): string[];
export type MadeFilm = { film: string; poster: string; seconds: number };
export function fitToSell(voices: string | null): boolean;
export function cut(episode: string, o: { base: string; dir: string; log: (m: string) => void }): Promise<MadeFilm>;
export function makeBoughtFilms(o: {
  base: string;
  key: string;
  make?: (episode: string, o: { base: string; dir: string; log: (m: string) => void }) => Promise<MadeFilm>;
  send?: typeof fetch;
  max?: number;
  log?: (m: string) => void;
}): Promise<{ made: string[]; failed: { episode: string; why: string }[] }>;

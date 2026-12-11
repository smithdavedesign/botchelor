type Message = { role: string; content: string };
type Plan = { title: string; blurb: string; chapters: { n: number; title: string }[] };

export const NOVELLA_DEFAULT_BASE: string;
export const NOVELLA_DEFAULT_MODEL: string;
export const NOVELLA_MAX_TOKENS: number;
export const NOVELLA_MIN_WORDS: number;
export const NOVELLA_TRIES: number;
export function tidyLocalChapter(raw: unknown): string;
export function wordsIn(text: unknown): number;
export function chapterRequest(model: string, messages: Message[]): { model: string; messages: Message[]; temperature: number; max_tokens: number; stream: false };
export function novellaMarkdown(plan: Plan, texts: string[], model: string): string;
export function novellaHtml(plan: Plan, texts: string[], model: string, site?: string): string;

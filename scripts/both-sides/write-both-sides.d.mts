type Message = { role: string; content: string };

/** What an OpenAI-compatible chat completion answers, as far as the script reads it. */
type Answer = { choices?: { message?: { content?: string | null } }[] } | null;

export const SIDES_DEFAULT_BASE: string;
export const SIDES_DEFAULT_MODEL: string;
export const SIDES_MAX_TOKENS: number;
export const SIDES_TRIES: number;
export const SIDES_BATCH: number;

export function sideRequest(model: string, messages: Message[], attempt?: number): { model: string; messages: Message[]; temperature: number; max_tokens: number; stream: false };
export function answerOf(data: Answer): string;
export function batches<T>(list: readonly T[], size?: number): T[][];

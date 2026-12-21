export const TELEGRAM_WEBHOOK_PATH: string;
export const TELEGRAM_COMMANDS: { command: string; description: string }[];
export const TELEGRAM_ABOUT: string;
export const TELEGRAM_DESCRIPTION: string;
export function webhookSecret(token: string): string;
export function siteProblem(
  base: string,
  token: string,
  ask?: (url: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<{ ok: boolean; status: number }>,
): Promise<string | null>;
export function setupCalls(base: string, token: string): [string, Record<string, unknown>][];
export function botToken(env?: Record<string, string | undefined>, read?: () => string): string | null;

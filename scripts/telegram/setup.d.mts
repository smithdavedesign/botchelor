export const TELEGRAM_WEBHOOK_PATH: string;
export const TELEGRAM_COMMANDS: { command: string; description: string }[];
export const TELEGRAM_ABOUT: string;
export const TELEGRAM_DESCRIPTION: string;
export function webhookSecret(token: string): string;
export function setupCalls(base: string, token: string): [string, Record<string, unknown>][];
export function botToken(env?: Record<string, string | undefined>, read?: () => string): string | null;

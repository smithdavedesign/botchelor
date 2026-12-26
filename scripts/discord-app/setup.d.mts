export const DISCORD_REDIRECT_PATH: string;
export const DISCORD_COMMANDS: { name: string; description: string; type: number; contexts: number[]; integration_types: number[] }[];
export const DISCORD_ABOUT: string;

export function setupCalls(appId: string): [method: string, path: string, body: object][];

/** The part of Discord's application object that is set by hand. */
export type PortalSettings = {
  redirect_uris?: string[];
  interactions_endpoint_url?: string | null;
  terms_of_service_url?: string;
  privacy_policy_url?: string;
  integration_types_config?: { 0?: object; 1?: object };
};

export function missing(app: PortalSettings, base: string): string[];
export function botToken(env?: Record<string, string | undefined>, read?: () => string): string | null;

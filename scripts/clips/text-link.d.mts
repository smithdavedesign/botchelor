/** Types for scripts/clips/text-link.mjs, which stays plain JS so launchd runs it with no build step. */

export type ClipLead = { id: string; name: string; textable: boolean };
export type TextTarget = { id: string; name: string; first: string; slug: string };
export function textSlug(id: string): string;
export function fetchLead(base: string, headers?: Record<string, string>): Promise<ClipLead | null>;
export function textTarget(e: { characters?: { id?: string; name?: string; house?: boolean; private?: boolean }[] } | null | undefined, lead?: ClipLead | null): TextTarget | null;
export function textUrl(target: TextTarget, base?: string, s?: string | null): string;
export function textLine(target: TextTarget, base?: string, s?: string): string;
export function textCardUrl(target: TextTarget, base?: string): string;

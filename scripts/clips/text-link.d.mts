/** Types for scripts/clips/text-link.mjs, which stays plain JS so launchd runs it with no build step. */

export type ClipLead = { id: string; name: string; textable: boolean };
export type TextTarget = { id: string; name: string; first: string; slug: string };
export function textSlug(id: string): string;
export type ClipVote = { question: string; path: string; closes_at: string | null };
export type ClipShow = { featured: ClipLead[]; vote: ClipVote | null };
export function fetchShow(base: string, headers?: Record<string, string>): Promise<ClipShow>;
export function textTarget(e: { characters?: { id?: string; name?: string; house?: boolean; private?: boolean }[] } | null | undefined, lead?: ClipLead | ClipShow | null): TextTarget | null;
export function voteLine(vote: ClipVote | null | undefined, base?: string, s?: string): string | null;
export function textUrl(target: TextTarget, base?: string, s?: string | null): string;
export function textLine(target: TextTarget, base?: string, s?: string): string;
export function textCardUrl(target: TextTarget, base?: string): string;
export function textSay(target: TextTarget): string;

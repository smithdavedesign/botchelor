/** Types for scripts/loop/fix-queue.mjs, which stays plain JS so the loop runs it with no build step. */

export type QueueIssue = { number: number; title?: string; labels?: Array<{ name: string } | string>; updatedAt?: string };

export const APPROVED_LABEL: string;
export const HOLD_LABEL: string;
export const CHARACTER_REQUEST_LABEL: string;
export const STALE_DAYS: number;
export const CHARACTER_REQUEST_LABELS: string[];
export function awaitingApproval(issue: QueueIssue): boolean;
export function fixableIssues(issues: QueueIssue[], max: number, now?: number): number[];
export function characterRequestIssue(q: {
  id?: unknown;
  slug?: unknown;
  title?: unknown;
  build_title?: unknown;
  ask?: unknown;
  spec?: unknown;
  backers?: unknown;
}): { title: string; labels: string[]; body: string };

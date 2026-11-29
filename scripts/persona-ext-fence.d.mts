export const EXT_BRANCH: RegExp;
export const CHARACTER_REQUEST_LABEL: string;
export const APPROVED_LABEL: string;
export function fencePaths(branch: string, paths: string[], characterRequest?: boolean): string[];
export function referencedIssues(branch: string, text: string): number[];
export function fenceVerdict(pr: { branch: string; paths: string[]; issues: { number: number; labels: string[] }[] }): {
  applies: boolean;
  outside: string[];
  unapproved: number[];
};

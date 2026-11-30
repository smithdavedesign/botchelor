/** Types for scripts/untested-routes.mjs (the API routes no test touches). */
export const BASELINE: string;
export function routeFiles(): string[];
export function urlOf(file: string): string;
export function matcher(file: string): RegExp;
export function untestedRoutes(sources?: string[]): string[];

/** Types for scripts/data/export-totals.mjs, which stays plain JS so it runs with no build step. */
export type Query = (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;
/** lib/ml-consent.ts, or the part of it the totals read. */
export type ConsentModule = {
  airedPublicSql: (e: string) => string;
  consentedCharactersSql: (a: string, b: string, atExpr: string, scope?: "ours" | "partners") => string;
  PARTNER_CONSENT_VERSION?: string;
};
/** lib/origin.ts, or the part of it the totals read. */
export type OriginModule = { originSql: (alias: string) => string };
export type Ending = "second_date" | "friends" | "disaster";
export type CutName = "by_month" | "by_place" | "by_date_number" | "by_performer" | "by_makers" | "by_trait" | "by_trait_pair";
/** A number as the file holds it: how many dates, and how they ended. */
export type Counts = { dates: number; endings: Record<Ending, number> };
/** A group while it's being counted: the counts, and the people whose characters are in it (never written). */
export type Tally = Counts & { people: Set<string> };
export type Group = Counts & { label: string };
export type Totals = {
  overall: Counts;
  by_month: Group[];
  by_place: Group[];
  by_date_number: Group[];
  by_performer: Group[];
  by_makers: Group[];
  by_trait: (Counts & { trait: string })[];
  by_trait_pair: (Counts & { traits: [string, string] })[];
};
export type DateTotals = {
  version: string;
  created_at: string;
  totals: Totals;
  counts: { dates_aired_publicly: number; dates_in_totals: number; people: number } & Record<CutName, number>;
  thresholds: { min_dates: number; min_people: number };
  filters: Record<string, unknown> & { consent: string };
};
export type Manifest = {
  name: string;
  version: string;
  created_at: string;
  counts: DateTotals["counts"];
  thresholds: DateTotals["thresholds"];
  files: Record<string, { bytes: number; sha256: string }>;
  filters: DateTotals["filters"];
};

export const DATASET_NAME: string;
export const MIN_DATES: number;
export const MIN_PEOPLE: number;
export const ENDINGS: Ending[];
export const CUTS: CutName[];
export const OTHER: string;
export function loadConsent(): Promise<ConsentModule>;
export function loadOrigin(): Promise<OriginModule>;
export function normalTrait(raw: unknown): string | null;
export function partitionCut(cells: Map<string, Tally>, ok: (c: Tally) => boolean): Group[];
export function buildTotals(
  query: Query,
  deps: { consent: ConsentModule; origin: OriginModule; version: string; now?: Date; minDates?: number; minPeople?: number },
): Promise<DateTotals>;
export function datasheet(set: DateTotals): string;
export function writeTotals(dir: string, set: DateTotals): { dir: string; manifest: Manifest };
export function parseArgs(argv: string[]): { out: string; version: string; minDates: number; minPeople: number; db?: string; pglite?: string };

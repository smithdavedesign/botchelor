/**
 * Someone's quiet hours, in their own clock: when nobody may write to them first. After Dark's first notes
 * (lib/adult/step-in-notes.ts) and the show's follow-up texts (lib/follow-up-texts.ts) judge them the same way. Pure,
 * and safe in a client component.
 */
export type QuietHours = {
  /** Two whole hours (0 to 23) in their own clock; the same hour twice means none. */
  quiet_from: number;
  quiet_to: number;
  /** The IANA zone they're judged in. */
  time_zone: string;
};

/** The quiet hours a person starts with: 22:00 to 08:00 in their own clock. */
export const QUIET_DEFAULT = { from: 22, to: 8 } as const;

export const HOURS_OF_DAY: readonly number[] = Array.from({ length: 24 }, (_, h) => h);

/** An hour as a picker says it: 22:00, 08:00. The same words on the server and in the browser. */
export const hourLabel = (h: number): string => `${String(h).padStart(2, "0")}:00`;

/** This device's time zone, as the browser names it; the server keeps one it doesn't know as UTC. */
export function deviceTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/**
 * A time zone the runtime knows, as it was given (an alias like "UTC" or "US/Pacific" included, and "Asia/Kolkata" kept
 * as that, not as the older name the runtime files it under), else "UTC".
 */
export function timeZoneOf(raw: unknown): string {
  if (typeof raw !== "string") return "UTC";
  const zone = raw.trim();

  if (!zone || zone.length > 64 || !/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(zone)) return "UTC";

  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });

    return zone;
  } catch {
    return "UTC";
  }
}

/** The hour of the day (0 to 23) it is in a zone at a moment. */
export function localHour(now: Date, timeZone: string): number {
  const part = new Intl.DateTimeFormat("en-US", { timeZone: timeZoneOf(timeZone), hour: "numeric", hourCycle: "h23" }).formatToParts(now).find((p) => p.type === "hour");
  const hour = Number(part?.value);

  return Number.isInteger(hour) ? hour % 24 : now.getUTCHours();
}

/** The day (YYYY-MM-DD) it is in a zone at a moment. */
export function localDay(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: timeZoneOf(timeZone), year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";

  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** An hour someone gave (0 to 23), else `fallback`. */
export const hourOf = (raw: unknown, fallback: number): number => {
  const n = typeof raw === "number" ? raw : Number.parseInt(String(raw ?? ""), 10);

  return Number.isInteger(n) && n >= 0 && n <= 23 ? n : fallback;
};

/**
 * Whether a whole hour of their day (0 to 23) is inside someone's quiet hours. From 22 to 8 is 22:00 up to 07:59 (it
 * wraps midnight); from 13 to 15 is 13:00 up to 14:59; the same hour twice is no quiet hours at all.
 */
export function quietAt(hour: number, { quiet_from: from, quiet_to: to }: Pick<QuietHours, "quiet_from" | "quiet_to">): boolean {
  if (from === to) return false;

  return from < to ? hour >= from && hour < to : hour >= from || hour < to;
}

/** Whether a moment is inside someone's quiet hours, by the whole hour in their own zone. */
export const inQuietHours = (now: Date, quiet: QuietHours): boolean => quietAt(localHour(now, quiet.time_zone), quiet);

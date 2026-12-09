/**
 * Dates the billing code shares. A month on from a date, for a subscription whose processor sent no period end (Stripe
 * plans, the operator pass, After Dark): the same day of the next month in UTC, or that month's last day when it has no
 * such day (Jan 31 → Feb 28 or 29, never Mar 3), at the same time of day.
 */
export function plusMonth(from: Date): Date {
  const d = new Date(from.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

/** A year on from a date (a yearly plan's first period): the same day next year in UTC, Feb 29 → Feb 28. */
export function plusYear(from: Date): Date {
  const d = new Date(from.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

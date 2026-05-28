// Pure helpers for recurring-expense cadence math.
// Kept dependency-free so the tests run in the same vitest config as
// debt-simplify + split, and so the cron script can import them.

export type Cadence = 'daily' | 'weekly' | 'monthly';

/**
 * Given a template's cadence and the date it was last generated (or
 * its start date if never), return the next due date — the next
 * calendar day on or after `lastOrStart + 1 cadence`.
 *
 * - `daily`: lastOrStart + 1 day
 * - `weekly`: next occurrence of `dayOfWeek` after lastOrStart
 * - `monthly`: next occurrence of `dayOfMonth` (clamped to last day of
 *   the month if dayOfMonth > monthLength) after lastOrStart
 */
export function nextDueDate(
  cadence: Cadence,
  lastOrStart: Date,
  opts: { dayOfWeek?: number | null; dayOfMonth?: number | null } = {},
): Date {
  // Use UTC throughout so the cron is deterministic regardless of where
  // it runs (server timezone, summer vs winter time, etc.).
  const out = new Date(lastOrStart);
  out.setUTCHours(0, 0, 0, 0);

  if (cadence === 'daily') {
    out.setUTCDate(out.getUTCDate() + 1);
    return out;
  }

  if (cadence === 'weekly') {
    const target = opts.dayOfWeek ?? lastOrStart.getUTCDay();
    out.setUTCDate(out.getUTCDate() + 1);
    while (out.getUTCDay() !== target) {
      out.setUTCDate(out.getUTCDate() + 1);
    }
    return out;
  }

  // monthly
  const target = opts.dayOfMonth ?? lastOrStart.getUTCDate();
  out.setUTCMonth(out.getUTCMonth() + 1, 1);
  const lastDay = new Date(Date.UTC(out.getUTCFullYear(), out.getUTCMonth() + 1, 0)).getUTCDate();
  out.setUTCDate(Math.min(target, lastDay));
  return out;
}

/** Returns true if `due` is on or before midnight UTC at end of `today`. */
export function isDue(due: Date, today: Date): boolean {
  const dueDay = new Date(due);
  dueDay.setUTCHours(0, 0, 0, 0);
  const t = new Date(today);
  t.setUTCHours(0, 0, 0, 0);
  return dueDay.getTime() <= t.getTime();
}

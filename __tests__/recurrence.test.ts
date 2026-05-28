import { describe, expect, it } from 'vitest';
import { nextDueDate, isDue } from '@/lib/recurrence';

describe('nextDueDate — daily', () => {
  it('advances by one calendar day', () => {
    const out = nextDueDate('daily', new Date('2026-03-15T10:00:00Z'));
    expect(out.toISOString().slice(0, 10)).toBe('2026-03-16');
  });
});

describe('nextDueDate — weekly', () => {
  it('jumps to the next occurrence of dayOfWeek', () => {
    // 2026-03-15 = Sunday (0). Target: Wednesday (3).
    const out = nextDueDate('weekly', new Date('2026-03-15'), { dayOfWeek: 3 });
    expect(out.toISOString().slice(0, 10)).toBe('2026-03-18');
  });

  it('skips to next week when the target day == today', () => {
    // 2026-03-18 is Wed. Asking for the next Wed → 2026-03-25.
    const out = nextDueDate('weekly', new Date('2026-03-18'), { dayOfWeek: 3 });
    expect(out.toISOString().slice(0, 10)).toBe('2026-03-25');
  });

  it('defaults dayOfWeek to the input date if not provided', () => {
    const out = nextDueDate('weekly', new Date('2026-03-15')); // Sun
    expect(out.toISOString().slice(0, 10)).toBe('2026-03-22');
  });
});

describe('nextDueDate — monthly', () => {
  it('advances to the same day next month', () => {
    const out = nextDueDate('monthly', new Date('2026-03-15'), { dayOfMonth: 15 });
    expect(out.toISOString().slice(0, 10)).toBe('2026-04-15');
  });

  it('clamps dayOfMonth=31 to last day of shorter months', () => {
    const out = nextDueDate('monthly', new Date('2026-01-31'), { dayOfMonth: 31 });
    expect(out.toISOString().slice(0, 10)).toBe('2026-02-28'); // 2026 isn't a leap year
  });

  it('clamps day 30 to Feb 28/29', () => {
    const out = nextDueDate('monthly', new Date('2024-01-30'), { dayOfMonth: 30 });
    expect(out.toISOString().slice(0, 10)).toBe('2024-02-29'); // 2024 IS leap
  });
});

describe('isDue', () => {
  it('returns true when due date is today', () => {
    expect(isDue(new Date('2026-03-15T08:00:00'), new Date('2026-03-15T23:30:00'))).toBe(true);
  });
  it('returns true when due date is in the past', () => {
    expect(isDue(new Date('2026-03-14'), new Date('2026-03-15'))).toBe(true);
  });
  it('returns false when due date is in the future', () => {
    expect(isDue(new Date('2026-03-16'), new Date('2026-03-15'))).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { resolveSplits, splitItems } from '@/lib/split';

const u = (id: string, value?: number) => ({ userId: id, value });
const sum = (shares: { shareMinor: bigint }[]) => shares.reduce((a, s) => a + s.shareMinor, 0n);

describe('resolveSplits — equal', () => {
  it('divides evenly when total is divisible', () => {
    const s = resolveSplits(900n, 'equal', [u('a'), u('b'), u('c')]);
    expect(s.map((x) => x.shareMinor)).toEqual([300n, 300n, 300n]);
  });

  it('allocates remainder to first participants', () => {
    const s = resolveSplits(1000n, 'equal', [u('a'), u('b'), u('c')]);
    expect(s.map((x) => x.shareMinor)).toEqual([334n, 333n, 333n]);
    expect(sum(s)).toBe(1000n);
  });

  it('handles 1-member groups', () => {
    const s = resolveSplits(500n, 'equal', [u('a')]);
    expect(s[0].shareMinor).toBe(500n);
  });
});

describe('resolveSplits — exact', () => {
  it('passes through when shares sum exactly', () => {
    const s = resolveSplits(1000n, 'exact', [u('a', 600), u('b', 400)]);
    expect(s.map((x) => x.shareMinor)).toEqual([600n, 400n]);
  });

  it('throws when shares do not sum to total', () => {
    expect(() => resolveSplits(1000n, 'exact', [u('a', 600), u('b', 300)])).toThrow();
  });
});

describe('resolveSplits — percent', () => {
  it('splits by percentage with sum exactly equal to total', () => {
    const s = resolveSplits(10_000n, 'percent', [u('a', 50), u('b', 30), u('c', 20)]);
    expect(sum(s)).toBe(10_000n);
    expect(s[0].shareMinor).toBe(5_000n);
    expect(s[1].shareMinor).toBe(3_000n);
    expect(s[2].shareMinor).toBe(2_000n);
  });

  it('handles rounding so sum still equals total', () => {
    const s = resolveSplits(1000n, 'percent', [u('a', 33.33), u('b', 33.33), u('c', 33.34)]);
    expect(sum(s)).toBe(1000n);
  });

  it('throws when percentages do not sum to 100', () => {
    expect(() => resolveSplits(1000n, 'percent', [u('a', 50), u('b', 30)])).toThrow();
  });
});

describe('resolveSplits — shares', () => {
  it('splits by raw share count', () => {
    const s = resolveSplits(1000n, 'shares', [u('a', 2), u('b', 2), u('c', 1)]);
    expect(sum(s)).toBe(1000n);
    // 2/5, 2/5, 1/5 => 400, 400, 200
    expect(s[0].shareMinor).toBe(400n);
    expect(s[1].shareMinor).toBe(400n);
    expect(s[2].shareMinor).toBe(200n);
  });

  it('allocates remainder when shares do not divide evenly', () => {
    const s = resolveSplits(1001n, 'shares', [u('a', 1), u('b', 1), u('c', 1)]);
    expect(sum(s)).toBe(1001n);
  });
});

describe('splitItems', () => {
  it('sums item amounts into total and divides each item among its participants', () => {
    // Restaurant: pasta $20 (A+B), wine $30 (A+B+C), dessert $9 (B only)
    const { totalMinor, splits } = splitItems([
      { name: 'pasta', amountMinor: 2000n, participantIds: ['A', 'B'] },
      { name: 'wine', amountMinor: 3000n, participantIds: ['A', 'B', 'C'] },
      { name: 'dessert', amountMinor: 900n, participantIds: ['B'] },
    ]);
    expect(totalMinor).toBe(5900n);
    const byUser = Object.fromEntries(splits.map((s) => [s.userId, s.shareMinor]));
    // A: 1000 (pasta /2) + 1000 (wine /3) = 2000
    // B: 1000 + 1000 + 900 = 2900
    // C: 0 + 1000 + 0 = 1000
    expect(byUser).toEqual({ A: 2000n, B: 2900n, C: 1000n });
    // Splits sum to total
    expect(splits.reduce((acc, s) => acc + s.shareMinor, 0n)).toBe(totalMinor);
  });

  it('allocates rounding remainder to first participants of each item', () => {
    const { totalMinor, splits } = splitItems([
      { name: 'pizza', amountMinor: 1001n, participantIds: ['A', 'B', 'C'] },
    ]);
    expect(totalMinor).toBe(1001n);
    const byUser = Object.fromEntries(splits.map((s) => [s.userId, s.shareMinor]));
    // 1001/3 = 333 base, 2 remainder → A=334, B=334, C=333
    expect(byUser).toEqual({ A: 334n, B: 334n, C: 333n });
  });

  it('throws when an item has no participants', () => {
    expect(() =>
      splitItems([{ name: 'orphan', amountMinor: 100n, participantIds: [] }]),
    ).toThrow(/no participants/);
  });

  it('throws on empty items list', () => {
    expect(() => splitItems([])).toThrow(/No items/);
  });
});

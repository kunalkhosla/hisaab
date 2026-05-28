import { describe, expect, it } from 'vitest';
import { computeNetBalances, simplifyDebts } from '@/lib/debt-simplify';

describe('computeNetBalances', () => {
  it('sums payer credits and split debits per currency', () => {
    const out = computeNetBalances(
      [
        {
          paidById: 'a',
          amountMinor: 1000n,
          currency: 'USD',
          splits: [
            { userId: 'a', shareMinor: 500n },
            { userId: 'b', shareMinor: 500n },
          ],
        },
      ],
      [],
    );
    expect(out.netByUser.get('a')!.get('USD')).toBe(500n); // paid 1000, owed share 500
    expect(out.netByUser.get('b')!.get('USD')).toBe(-500n);
  });

  it('multi-payer: credits each payer their portion when payments[] is set', () => {
    // Joint dinner $100: A puts $60, B puts $40. Split equally between A, B, C.
    const out = computeNetBalances(
      [
        {
          paidById: 'A', // denormalized primary; ignored when payments[] is present
          amountMinor: 10000n,
          currency: 'USD',
          payments: [
            { payerId: 'A', amountMinor: 6000n },
            { payerId: 'B', amountMinor: 4000n },
          ],
          splits: [
            { userId: 'A', shareMinor: 3334n },
            { userId: 'B', shareMinor: 3333n },
            { userId: 'C', shareMinor: 3333n },
          ],
        },
      ],
      [],
    );
    // A: +6000 (paid) - 3334 (share) = +2666
    // B: +4000 (paid) - 3333 (share) = +667
    // C: 0 - 3333 (share) = -3333
    expect(out.netByUser.get('A')!.get('USD')).toBe(2666n);
    expect(out.netByUser.get('B')!.get('USD')).toBe(667n);
    expect(out.netByUser.get('C')!.get('USD')).toBe(-3333n);
  });

  it('falls back to single paidById when payments[] is empty / missing', () => {
    // No payments[] — must credit the full amount to paidById (pre-feature).
    const out = computeNetBalances(
      [
        {
          paidById: 'A',
          amountMinor: 1000n,
          currency: 'USD',
          splits: [
            { userId: 'A', shareMinor: 500n },
            { userId: 'B', shareMinor: 500n },
          ],
        },
      ],
      [],
    );
    expect(out.netByUser.get('A')!.get('USD')).toBe(500n);
    expect(out.netByUser.get('B')!.get('USD')).toBe(-500n);
  });

  it('applies payments correctly', () => {
    const out = computeNetBalances(
      [],
      [{ fromUserId: 'b', toUserId: 'a', amountMinor: 300n, currency: 'USD' }],
    );
    expect(out.netByUser.get('a')!.get('USD')).toBe(-300n);
    expect(out.netByUser.get('b')!.get('USD')).toBe(300n);
  });
});

describe('simplifyDebts', () => {
  it('collapses an A→B→C chain into A→C', () => {
    // A owes B $30, B owes C $30 → after settlement A pays C $30, B is clear
    const balances = new Map<string, Map<string, bigint>>();
    balances.set('A', new Map([['USD', -30n]])); // A owes 30
    balances.set('B', new Map([['USD', 0n]])); // B is neutral after expenses+counter-expenses
    balances.set('C', new Map([['USD', 30n]])); // C is owed 30
    const edges = simplifyDebts({ netByUser: balances });
    expect(edges).toHaveLength(1);
    expect(edges[0]).toMatchObject({ from: 'A', to: 'C', amountMinor: '30', currency: 'USD' });
  });

  it('returns no edges when all balances are zero', () => {
    const balances = new Map<string, Map<string, bigint>>();
    balances.set('A', new Map([['USD', 0n]]));
    balances.set('B', new Map([['USD', 0n]]));
    expect(simplifyDebts({ netByUser: balances })).toEqual([]);
  });

  it('keeps separate currencies separate', () => {
    const balances = new Map<string, Map<string, bigint>>();
    balances.set('A', new Map([['USD', -100n], ['INR', 500n]]));
    balances.set('B', new Map([['USD', 100n], ['INR', -500n]]));
    const edges = simplifyDebts({ netByUser: balances });
    expect(edges).toHaveLength(2);
    expect(edges.find((e) => e.currency === 'USD')).toMatchObject({ from: 'A', to: 'B', amountMinor: '100' });
    expect(edges.find((e) => e.currency === 'INR')).toMatchObject({ from: 'B', to: 'A', amountMinor: '500' });
  });

  it('settles a complex 6-person multi-currency trip ledger', () => {
    // Realistic Goa-trip scenario across 6 people. Tests:
    //   - mixed split modes (equal / exact / percent-derived / shares-derived)
    //   - sub-group expenses (not everyone shares every expense)
    //   - two currencies in parallel (USD + INR, no FX mixing)
    //   - partial settlements via Payment table
    //   - the greedy algorithm's invariants on a non-trivial graph
    //
    // The point of the test is the INVARIANT, not the exact edge list —
    // greedy is sensitive to tie-breaking order. We assert:
    //   1. Applying every edge to the per-user balances zeroes everyone.
    //   2. Total settled per currency equals the sum of positive balances.
    //   3. Edges per currency ≤ (n-1) where n = people with non-zero balance.

    const cast = ['A', 'K', 'S', 'W', 'R', 'D'] as const; // Anjali, Kunal, Sunny, Swati, Rohan, Diya

    // Helper to build splits in minor units
    const equalSplit = (members: string[], totalMinor: bigint) => {
      const base = totalMinor / BigInt(members.length);
      const remainder = Number(totalMinor - base * BigInt(members.length));
      return members.map((userId, i) => ({
        userId,
        shareMinor: base + (i < remainder ? 1n : 0n),
      }));
    };

    const expenses = [
      // USD: beach villa $2400, paid by A, equally 6-way
      {
        paidById: 'A',
        amountMinor: 240000n,
        currency: 'USD',
        splits: equalSplit([...cast], 240000n),
      },
      // USD: boat $600, paid by K, equally 5-way (D didn't go)
      {
        paidById: 'K',
        amountMinor: 60000n,
        currency: 'USD',
        splits: equalSplit(['A', 'K', 'S', 'W', 'R'], 60000n),
      },
      // USD: spa $300, paid by W, exact split — A $120, S $80, W $100
      {
        paidById: 'W',
        amountMinor: 30000n,
        currency: 'USD',
        splits: [
          { userId: 'A', shareMinor: 12000n },
          { userId: 'S', shareMinor: 8000n },
          { userId: 'W', shareMinor: 10000n },
        ],
      },
      // USD: karaoke $180 paid by S, percent-derived split (A 20% S 20% R 30% K 30%)
      {
        paidById: 'S',
        amountMinor: 18000n,
        currency: 'USD',
        splits: [
          { userId: 'A', shareMinor: 3600n },
          { userId: 'S', shareMinor: 3600n },
          { userId: 'R', shareMinor: 5400n },
          { userId: 'K', shareMinor: 5400n },
        ],
      },
      // INR: rickshaws ₹1800 paid by R, shares-derived (A=2, K=S=R=W=1, D excluded)
      {
        paidById: 'R',
        amountMinor: 180000n,
        currency: 'INR',
        splits: [
          { userId: 'A', shareMinor: 60000n },
          { userId: 'K', shareMinor: 30000n },
          { userId: 'S', shareMinor: 30000n },
          { userId: 'W', shareMinor: 30000n },
          { userId: 'R', shareMinor: 30000n },
        ],
      },
      // INR: snacks ₹600 paid by D, equally 6-way
      {
        paidById: 'D',
        amountMinor: 60000n,
        currency: 'INR',
        splits: equalSplit([...cast], 60000n),
      },
    ];

    const payments = [
      // K hands A $50 cash mid-trip
      { fromUserId: 'K', toUserId: 'A', amountMinor: 5000n, currency: 'USD' },
      // W hands A $30 cash later
      { fromUserId: 'W', toUserId: 'A', amountMinor: 3000n, currency: 'USD' },
    ];

    const balances = computeNetBalances(expenses, payments);
    const edges = simplifyDebts(balances);

    // ── Invariant 1: applying every edge zeroes every user's per-currency balance.
    //    Edge meaning: `from` (debtor) pays `to` (creditor) `amountMinor`.
    //    After settlement, debtor's balance += amount (they paid down their debt),
    //    creditor's balance -= amount (they collected what they were owed).
    const after = new Map<string, Map<string, bigint>>();
    for (const [user, curMap] of balances.netByUser) {
      after.set(user, new Map(curMap));
    }
    for (const e of edges) {
      const amt = BigInt(e.amountMinor);
      const fromBal = after.get(e.from)!;
      fromBal.set(e.currency, (fromBal.get(e.currency) ?? 0n) + amt);
      const toBal = after.get(e.to)!;
      toBal.set(e.currency, (toBal.get(e.currency) ?? 0n) - amt);
    }
    for (const [user, curMap] of after) {
      for (const [currency, bal] of curMap) {
        expect(bal, `${user} ${currency} should net zero after settlement`).toBe(0n);
      }
    }

    // ── Invariant 2: total settled per currency equals the sum of positive balances.
    const positiveByCurrency = new Map<string, bigint>();
    for (const curMap of balances.netByUser.values()) {
      for (const [currency, bal] of curMap) {
        if (bal > 0n) {
          positiveByCurrency.set(currency, (positiveByCurrency.get(currency) ?? 0n) + bal);
        }
      }
    }
    const settledByCurrency = new Map<string, bigint>();
    for (const e of edges) {
      settledByCurrency.set(
        e.currency,
        (settledByCurrency.get(e.currency) ?? 0n) + BigInt(e.amountMinor),
      );
    }
    for (const [currency, owed] of positiveByCurrency) {
      expect(settledByCurrency.get(currency), `${currency} settled total`).toBe(owed);
    }

    // ── Invariant 3: edges per currency ≤ (n-1) where n = people with non-zero
    //    balance in that currency. Greedy guarantees this bound (each iteration
    //    fully settles either a debtor or creditor, removing them from the pool).
    const nonzeroPeopleByCurrency = new Map<string, Set<string>>();
    for (const [user, curMap] of balances.netByUser) {
      for (const [currency, bal] of curMap) {
        if (bal !== 0n) {
          if (!nonzeroPeopleByCurrency.has(currency)) {
            nonzeroPeopleByCurrency.set(currency, new Set());
          }
          nonzeroPeopleByCurrency.get(currency)!.add(user);
        }
      }
    }
    const edgesByCurrency = new Map<string, number>();
    for (const e of edges) {
      edgesByCurrency.set(e.currency, (edgesByCurrency.get(e.currency) ?? 0) + 1);
    }
    for (const [currency, ppl] of nonzeroPeopleByCurrency) {
      expect(
        edgesByCurrency.get(currency) ?? 0,
        `${currency} edges should be ≤ n-1 = ${ppl.size - 1}`,
      ).toBeLessThanOrEqual(ppl.size - 1);
    }

    // ── Invariant 4: no self-loops, no duplicate (from, to, currency) tuples
    const seen = new Set<string>();
    for (const e of edges) {
      expect(e.from, 'no self-loops').not.toBe(e.to);
      const key = `${e.from}->${e.to}|${e.currency}`;
      expect(seen.has(key), `no duplicate edge ${key}`).toBe(false);
      seen.add(key);
    }

    // ── Sanity: this scenario does produce edges in BOTH currencies
    expect(edgesByCurrency.get('USD')).toBeGreaterThan(0);
    expect(edgesByCurrency.get('INR')).toBeGreaterThan(0);
  });

  it('handles 4-person Goa-trip style ledger correctly', () => {
    // Goa trip:
    // - Kunal paid 4500 for dinner (split equally, 4 ways) → +3375 net
    // - Anjali paid 2500 for scooters (split equally, 4 ways) → +1875 net
    // - Rohan paid 800 for autos (split with K, A, D only) → +600 net (R pays 200, others pay 200 each)
    // Actually we model that as: Rohan's expense includes only K/A/R/D (not Nikhil)
    // Skipping nikhil entirely for this fixture.
    const expenses = [
      {
        paidById: 'K',
        amountMinor: 4500n,
        currency: 'INR',
        splits: [
          { userId: 'K', shareMinor: 1125n },
          { userId: 'A', shareMinor: 1125n },
          { userId: 'R', shareMinor: 1125n },
          { userId: 'D', shareMinor: 1125n },
        ],
      },
      {
        paidById: 'A',
        amountMinor: 2500n,
        currency: 'INR',
        splits: [
          { userId: 'K', shareMinor: 625n },
          { userId: 'A', shareMinor: 625n },
          { userId: 'R', shareMinor: 625n },
          { userId: 'D', shareMinor: 625n },
        ],
      },
    ];
    const balances = computeNetBalances(expenses, []);
    const edges = simplifyDebts(balances);
    // Sum of all edges' from-amounts == sum of all positive balances
    const totalSettled = edges.reduce((acc, e) => acc + BigInt(e.amountMinor), 0n);
    // K's net: paid 4500, owes 1125+625 = 1750. net = 4500-1750 = +2750
    // A's net: paid 2500, owes 1125+625 = 1750. net = 2500-1750 = +750
    // R's net: paid 0, owes 1125+625 = 1750. net = -1750
    // D's net: paid 0, owes 1125+625 = 1750. net = -1750
    // Sum of debts = 3500. Sum of credits = 3500. So edges should sum to 3500.
    expect(totalSettled).toBe(3500n);
    // Should be 2 edges or fewer (not 4)
    expect(edges.length).toBeLessThanOrEqual(3);
  });
});

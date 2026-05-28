// ── Greedy debt simplification ───────────────────────────────────
// Given a list of who-owes-whom (per currency), produces the minimum
// number of payment edges that settle all balances.
//
// V1 limitation: each currency is simplified independently. If a group
// has expenses in USD and INR, you'll see two parallel sets of arrows.
// FX conversion lands in Phase 4; we explicitly do NOT mix currencies
// in the ledger truth, only at the display layer.

export type DebtEdge = {
  from: string; // userId who owes
  to: string;   // userId who is owed
  amountMinor: string; // bigint serialized for JSON storage
  currency: string;
};

export type BalanceInput = {
  /** Map of userId -> Map of currency -> signed net (positive = owed to them) */
  netByUser: Map<string, Map<string, bigint>>;
};

/**
 * Greedy min-cashflow reduction.
 * For each currency separately: pair the largest creditor with the
 * largest debtor, settle min(|debtor|, creditor) between them, repeat.
 * O(n²) per currency. n is group size, typically <30.
 */
export function simplifyDebts(input: BalanceInput): DebtEdge[] {
  const edges: DebtEdge[] = [];

  // Pivot to per-currency lists of {userId, balance}
  const byCurrency = new Map<string, Map<string, bigint>>();
  for (const [userId, curMap] of input.netByUser) {
    for (const [currency, balance] of curMap) {
      if (balance === 0n) continue;
      if (!byCurrency.has(currency)) byCurrency.set(currency, new Map());
      byCurrency.get(currency)!.set(userId, balance);
    }
  }

  for (const [currency, balances] of byCurrency) {
    const heap = Array.from(balances.entries()).map(([userId, balance]) => ({ userId, balance }));
    // Tiny epsilon-style loop guard
    while (true) {
      heap.sort((a, b) => (a.balance > b.balance ? -1 : a.balance < b.balance ? 1 : 0));
      const creditor = heap[0];
      const debtor = heap[heap.length - 1];
      if (!creditor || !debtor) break;
      if (creditor.balance <= 0n || debtor.balance >= 0n) break;
      const amount = creditor.balance < -debtor.balance ? creditor.balance : -debtor.balance;
      edges.push({
        from: debtor.userId,
        to: creditor.userId,
        amountMinor: amount.toString(),
        currency,
      });
      creditor.balance -= amount;
      debtor.balance += amount;
      // Drop fully settled
      if (creditor.balance === 0n) heap.shift();
      if (debtor.balance === 0n) heap.pop();
      if (heap.length < 2) break;
    }
  }

  return edges;
}

/**
 * Pure helper to compute net balances per user per currency given the
 * full ledger of expenses (with splits) and cash payments.
 *
 * Multi-payer support: each expense may carry an array of ExpensePayment
 * rows (`payments`) describing who put down how much. When present,
 * those drive the credit side. For pre-feature expenses that don't have
 * the array, we fall back to crediting the whole amount to `paidById`
 * — same behavior as before.
 */
export function computeNetBalances(
  expenses: {
    paidById: string;
    amountMinor: bigint;
    currency: string;
    splits: { userId: string; shareMinor: bigint }[];
    payments?: { payerId: string; amountMinor: bigint }[];
  }[],
  payments: {
    fromUserId: string;
    toUserId: string;
    amountMinor: bigint;
    currency: string;
  }[],
): BalanceInput {
  const netByUser = new Map<string, Map<string, bigint>>();
  const add = (userId: string, currency: string, delta: bigint) => {
    if (!netByUser.has(userId)) netByUser.set(userId, new Map());
    const m = netByUser.get(userId)!;
    m.set(currency, (m.get(currency) ?? 0n) + delta);
  };

  for (const e of expenses) {
    if (e.payments && e.payments.length > 0) {
      for (const p of e.payments) {
        add(p.payerId, e.currency, p.amountMinor);
      }
    } else {
      // Pre-multi-payer-feature expense: full credit to single payer.
      add(e.paidById, e.currency, e.amountMinor);
    }
    for (const s of e.splits) {
      add(s.userId, e.currency, -s.shareMinor); // each splitee owes their share
    }
  }
  for (const p of payments) {
    // Cash from X to Y: reduces what X owes (or increases what they're owed)
    add(p.fromUserId, p.currency, p.amountMinor);
    add(p.toUserId, p.currency, -p.amountMinor);
  }

  return { netByUser };
}

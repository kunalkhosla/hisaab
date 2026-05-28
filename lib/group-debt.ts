// Helper for server-side: load all the ledger inputs for a group,
// run the simplification, and persist the cache.

import { db } from '@/lib/db';
import {
  computeNetBalances,
  simplifyDebts,
  type DebtEdge,
} from '@/lib/debt-simplify';

export async function recomputeGroupDebt(groupId: string): Promise<DebtEdge[]> {
  const [expenses, payments] = await Promise.all([
    db.expense.findMany({
      where: { groupId },
      select: {
        paidById: true,
        amountMinor: true,
        currency: true,
        splits: { select: { userId: true, shareMinor: true } },
        payments: { select: { payerId: true, amountMinor: true } },
      },
    }),
    db.payment.findMany({
      where: { groupId },
      select: { fromUserId: true, toUserId: true, amountMinor: true, currency: true },
    }),
  ]);

  const balances = computeNetBalances(expenses, payments);
  const edges = simplifyDebts(balances);

  await db.group.update({
    where: { id: groupId },
    data: { simplifiedDebt: edges as unknown as object },
  });

  return edges;
}

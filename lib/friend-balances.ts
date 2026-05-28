// Cross-group balance aggregation per contact.
// For each friend, walk every group both users are members of, sum
// the net (in friend's currency-of-record from each expense), then
// convert to the viewer's displayCurrency. Returns one row per friend.

import { db } from '@/lib/db';
import { convertAmount } from '@/lib/fx';
import { getCurrency } from '@/lib/currency';
import { computeNetBalances, simplifyDebts } from '@/lib/debt-simplify';

export type FriendBalance = {
  friendId: string;
  /** Net in display currency. Positive = friend owes you. Negative = you owe friend. */
  netMajor: number;
  /** How many groups contributed to this aggregate. */
  sharedGroupCount: number;
  /** Per-currency breakdown so the UI can flag "USD net + INR net" if mixed. */
  perCurrency: { currency: string; major: number }[];
};

export async function computeFriendBalances(
  myUserId: string,
  friendIds: string[],
  displayCurrency: string,
): Promise<Map<string, FriendBalance>> {
  if (friendIds.length === 0) return new Map();

  // Find all groups where I AND each friend are co-members.
  // One query, then partition in-memory.
  const sharedGroups = await db.group.findMany({
    where: {
      AND: [
        { members: { some: { userId: myUserId } } },
        { members: { some: { userId: { in: friendIds } } } },
      ],
    },
    select: {
      id: true,
      members: { select: { userId: true } },
      expenses: {
        select: {
          paidById: true,
          amountMinor: true,
          currency: true,
          splits: { select: { userId: true, shareMinor: true } },
          payments: { select: { payerId: true, amountMinor: true } },
        },
      },
      payments: {
        select: { fromUserId: true, toUserId: true, amountMinor: true, currency: true },
      },
    },
  });

  // For each friend, accumulate per-currency net (their POV vs. me).
  const result = new Map<string, FriendBalance>();
  for (const friendId of friendIds) {
    const perCurrency = new Map<string, bigint>();
    let shared = 0;
    for (const g of sharedGroups) {
      const memberIds = g.members.map((m) => m.userId);
      if (!memberIds.includes(friendId) || !memberIds.includes(myUserId)) continue;
      shared++;

      // Compute the full group's simplified debt graph, then pluck the
      // friend→me + me→friend edges. Avoids double-counting in groups
      // with shared third parties.
      const balances = computeNetBalances(g.expenses, g.payments);
      const edges = simplifyDebts(balances);
      for (const edge of edges) {
        if (edge.from === friendId && edge.to === myUserId) {
          // friend owes me — POSITIVE
          perCurrency.set(
            edge.currency,
            (perCurrency.get(edge.currency) ?? 0n) + BigInt(edge.amountMinor),
          );
        } else if (edge.from === myUserId && edge.to === friendId) {
          // I owe friend — NEGATIVE
          perCurrency.set(
            edge.currency,
            (perCurrency.get(edge.currency) ?? 0n) - BigInt(edge.amountMinor),
          );
        }
      }
    }

    // Convert each currency segment to display currency, sum.
    let netMajor = 0;
    const breakdown: { currency: string; major: number }[] = [];
    for (const [currency, minor] of perCurrency) {
      const cur = getCurrency(currency);
      const major = Number(minor) / 10 ** cur.decimals;
      breakdown.push({ currency, major });
      if (currency === displayCurrency) {
        netMajor += major;
      } else {
        const sign = minor < 0n ? -1 : 1;
        const conv = await convertAmount(minor < 0n ? -minor : minor, currency, displayCurrency);
        if (!conv.fallback) {
          const cur2 = getCurrency(conv.toCurrency);
          netMajor += sign * (Number(conv.toAmountMinor) / 10 ** cur2.decimals);
        } else {
          // Couldn't convert — leave as-is in the breakdown, don't roll up
        }
      }
    }

    result.set(friendId, {
      friendId,
      netMajor: Math.round(netMajor * 100) / 100,
      sharedGroupCount: shared,
      perCurrency: breakdown,
    });
  }

  return result;
}

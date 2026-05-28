// Weekly outstanding-balance digest.
// Designed to be run on zeno as a cron alongside scripts/update-fx-rates.ts:
//   0 9 * * 1  docker compose exec -T hisaab node scripts/send-reminders.js
//
// For each user with reminderOptIn=true, sum the simplified-debt edges
// touching them across all groups they belong to, group by group,
// format per-currency lines, and send via Resend. Users with no
// outstanding balance are skipped (no empty emails).

import { PrismaClient } from '@prisma/client';
import { simplifyDebts, computeNetBalances } from '../lib/debt-simplify';
import { getCurrency } from '../lib/currency';
import { sendReminderEmail, type ReminderEntry } from '../lib/email';

const db = new PrismaClient();

function formatMoneyMinor(minor: bigint, currency: string): string {
  const cur = getCurrency(currency);
  const major = Number(minor) / 10 ** cur.decimals;
  return `${cur.symbol}${major.toLocaleString('en-US', {
    minimumFractionDigits: cur.decimals,
    maximumFractionDigits: cur.decimals,
  })}`;
}

async function main() {
  const users = await db.user.findMany({
    where: { reminderOptIn: true },
    select: { id: true, email: true, name: true },
  });

  console.log(`[reminders] scanning ${users.length} opted-in users`);
  let sent = 0;
  let skipped = 0;

  for (const user of users) {
    // All groups the user is a member of, with the ledger inputs
    // needed to recompute their simplified-debt slice.
    const groups = await db.group.findMany({
      where: { members: { some: { userId: user.id } } },
      select: {
        id: true,
        name: true,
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

    const entries: ReminderEntry[] = [];
    for (const g of groups) {
      const balances = computeNetBalances(g.expenses, g.payments);
      const edges = simplifyDebts(balances);

      // Sum per-currency: positive = I'm owed, negative = I owe.
      const perCurrency = new Map<string, bigint>();
      for (const e of edges) {
        if (e.to === user.id) {
          perCurrency.set(
            e.currency,
            (perCurrency.get(e.currency) ?? 0n) + BigInt(e.amountMinor),
          );
        } else if (e.from === user.id) {
          perCurrency.set(
            e.currency,
            (perCurrency.get(e.currency) ?? 0n) - BigInt(e.amountMinor),
          );
        }
      }
      if (perCurrency.size === 0) continue;

      const lines = Array.from(perCurrency, ([currency, minor]) => {
        const youOwe = minor < 0n;
        const abs = minor < 0n ? -minor : minor;
        return {
          youOwe,
          formatted: youOwe
            ? `you owe ${formatMoneyMinor(abs, currency)}`
            : `you're owed ${formatMoneyMinor(abs, currency)}`,
        };
      });
      entries.push({ groupId: g.id, groupName: g.name, lines });
    }

    if (entries.length === 0) {
      skipped++;
      continue;
    }

    const firstName = (user.name ?? user.email.split('@')[0]).split(' ')[0];
    const result = await sendReminderEmail({
      toEmail: user.email,
      recipientFirstName: firstName,
      entries,
    });
    if (result.sent) {
      sent++;
      console.log(`[reminders] sent → ${user.email} (${entries.length} groups)`);
    } else {
      console.log(`[reminders] skipped → ${user.email}: ${result.reason}`);
    }
  }

  console.log(`[reminders] done — sent=${sent} skipped=${skipped}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[reminders] fatal:', err);
    process.exit(1);
  })
  .finally(() => db.$disconnect());

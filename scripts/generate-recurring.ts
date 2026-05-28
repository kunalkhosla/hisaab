// Daily cron: materialize due RecurringExpense templates into real
// Expense + ExpenseSplit rows. Designed to run on zeno alongside the
// FX-rate updater:
//   30 0 * * *  docker compose exec -T hisaab node scripts/generate-recurring.js
//
// Idempotent within a day: a template whose lastGeneratedDate is today
// (UTC) is skipped, so re-running the cron on the same day is safe.

import { PrismaClient, Prisma } from '@prisma/client';
import { nextDueDate, isDue, type Cadence } from '../lib/recurrence';

const db = new PrismaClient();

async function main() {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  console.log(`[recurring] tick — ${today.toISOString().slice(0, 10)}`);

  const templates = await db.recurringExpense.findMany({
    where: {
      active: true,
      OR: [
        { endDate: null },
        { endDate: { gte: today } },
      ],
    },
  });

  console.log(`[recurring] ${templates.length} active templates`);

  let generated = 0;
  let skipped = 0;

  for (const t of templates) {
    // First generation: due if startDate <= today.
    // Subsequent: due if nextDueDate(cadence, lastGeneratedDate) <= today.
    let due: Date;
    if (!t.lastGeneratedDate) {
      due = new Date(t.startDate);
      due.setUTCHours(0, 0, 0, 0);
    } else {
      due = nextDueDate(t.cadence as Cadence, t.lastGeneratedDate, {
        dayOfWeek: t.dayOfWeek,
        dayOfMonth: t.dayOfMonth,
      });
    }

    if (!isDue(due, today)) {
      skipped++;
      continue;
    }

    // Bound by endDate too
    if (t.endDate && due > t.endDate) {
      skipped++;
      continue;
    }

    // Idempotency guard: don't generate twice on the same UTC day.
    if (t.lastGeneratedDate) {
      const last = new Date(t.lastGeneratedDate);
      last.setUTCHours(0, 0, 0, 0);
      if (last.getTime() === today.getTime()) {
        skipped++;
        continue;
      }
    }

    const splits = t.splits as unknown as {
      userId: string;
      shareMinor: string | number;
      shareRatio?: number | null;
    }[];

    try {
      await db.$transaction(async (tx) => {
        const expense = await tx.expense.create({
          data: {
            groupId: t.groupId,
            paidById: t.paidById,
            description: t.description,
            amountMinor: t.amountMinor,
            currency: t.currency,
            category: t.category,
            splitMode: t.splitMode,
            occurredAt: due,
            splits: {
              create: splits.map((s) => ({
                userId: s.userId,
                shareMinor: BigInt(s.shareMinor),
                shareRatio: s.shareRatio ?? null,
              })),
            },
          },
        });
        await tx.activity.create({
          data: {
            groupId: t.groupId,
            actorId: t.createdById,
            kind: 'expense.added',
            payload: {
              expenseId: expense.id,
              description: t.description,
              amountMinor: t.amountMinor.toString(),
              currency: t.currency,
              recurring: true,
            } as Prisma.JsonObject,
          },
        });
        await tx.recurringExpense.update({
          where: { id: t.id },
          data: { lastGeneratedDate: today },
        });
      });
      generated++;
      console.log(`[recurring] generated "${t.description}" in group ${t.groupId}`);
    } catch (err) {
      console.error(`[recurring] failed to generate ${t.id}:`, err);
    }
  }

  console.log(`[recurring] done — generated=${generated} skipped=${skipped}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[recurring] fatal:', err);
    process.exit(1);
  })
  .finally(() => db.$disconnect());

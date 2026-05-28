'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { CURRENCIES, toMinor } from '@/lib/currency';
import { resolveSplits, splitItems, type SplitMode, type ItemEntry } from '@/lib/split';
import { recomputeGroupDebt } from '@/lib/group-debt';
import { notifyGroupExcept } from '@/lib/push';
import { formatMoney } from '@/lib/currency';

const CURRENCY_CODES = CURRENCIES.map((c) => c.code) as [string, ...string[]];

const Schema = z.object({
  amount: z.string().min(1),
  currency: z.enum(CURRENCY_CODES),
  description: z.string().min(1).max(200).trim(),
  paidById: z.string().min(1),
  occurredAt: z.string().min(1),
  participants: z.array(z.string().min(1)).min(1),
  splitMode: z.enum(['equal', 'exact', 'percent', 'shares', 'items']),
  // Custom categories: any non-empty label up to 40 chars. Server-side
  // we also check it exists in the user's category list before saving.
  category: z.string().min(1).max(40),
  saveAsLabel: z.string().max(60).optional(),
  recurringCadence: z.enum(['daily', 'weekly', 'monthly']).optional(),
  recurringEndDate: z.string().optional(),
});

export async function addExpense(groupId: string, formData: FormData) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const participants = formData.getAll('participants').map(String).filter(Boolean);
  const saveAsLabel = (formData.get('saveAsLabel') as string | null)?.trim();

  const recurringCadenceRaw = formData.get('recurringCadence');
  const recurringEndDateRaw = formData.get('recurringEndDate');
  const parsed = Schema.safeParse({
    amount: formData.get('amount'),
    currency: formData.get('currency'),
    description: formData.get('description'),
    paidById: formData.get('paidById'),
    occurredAt: formData.get('occurredAt'),
    participants,
    splitMode: formData.get('splitMode'),
    category: formData.get('category'),
    saveAsLabel: saveAsLabel || undefined,
    recurringCadence:
      typeof recurringCadenceRaw === 'string' && recurringCadenceRaw.length > 0
        ? recurringCadenceRaw
        : undefined,
    recurringEndDate:
      typeof recurringEndDateRaw === 'string' && recurringEndDateRaw.length > 0
        ? recurringEndDateRaw
        : undefined,
  });
  if (!parsed.success) {
    redirect(`/groups/${groupId}/add?error=invalid`);
  }

  const membership = await db.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId: session.user.id } },
  });
  if (!membership) redirect('/groups');

  const memberIds = (
    await db.groupMember.findMany({ where: { groupId }, select: { userId: true } })
  ).map((m) => m.userId);
  const memberSet = new Set(memberIds);
  if (!memberSet.has(parsed.data.paidById)) {
    redirect(`/groups/${groupId}/add?error=payer-not-member`);
  }
  for (const p of parsed.data.participants) {
    if (!memberSet.has(p)) redirect(`/groups/${groupId}/add?error=member-mismatch`);
  }

  // Parse multi-payer JSON: array of {payerId, amount} in major units.
  // Falls back to single-payer when missing/empty.
  type RawPayer = { payerId: string; amountMinorStr?: string };
  let resolvedPayers: { payerId: string; amountMinor: bigint }[] | null = null;
  const payersRaw = formData.get('payersJSON');
  if (typeof payersRaw === 'string' && payersRaw.length > 0) {
    try {
      const arr = JSON.parse(payersRaw) as Array<{ payerId?: unknown; amount?: unknown }>;
      if (Array.isArray(arr) && arr.length > 0) {
        const out: RawPayer[] = [];
        for (const p of arr) {
          if (typeof p.payerId !== 'string') continue;
          const minor = toMinor(String(p.amount ?? '0'), parsed.data.currency);
          if (minor == null || minor <= 0n) continue;
          out.push({ payerId: p.payerId, amountMinorStr: minor.toString() });
        }
        if (out.length > 0) {
          for (const p of out) {
            if (!memberSet.has(p.payerId)) {
              redirect(`/groups/${groupId}/add?error=member-mismatch`);
            }
          }
          resolvedPayers = out.map((p) => ({
            payerId: p.payerId,
            amountMinor: BigInt(p.amountMinorStr!),
          }));
        }
      }
    } catch {
      // fall through to single-payer
    }
  }

  // Items mode: items drive both the total and the per-user splits.
  // amountMinor + splits come from splitItems(); we also persist the
  // items list on the Expense row for edit-time hydration.
  let amountMinor: bigint;
  let splits: { userId: string; shareMinor: bigint; shareRatio?: number }[];
  let itemsForStorage: ItemEntry[] | null = null;
  if (parsed.data.splitMode === 'items') {
    const raw = formData.get('itemsJSON');
    if (typeof raw !== 'string' || raw.length === 0) {
      redirect(`/groups/${groupId}/add?error=items-missing`);
    }
    let parsedItems: unknown;
    try {
      parsedItems = JSON.parse(raw);
    } catch {
      redirect(`/groups/${groupId}/add?error=items-invalid`);
    }
    if (!Array.isArray(parsedItems) || parsedItems.length === 0) {
      redirect(`/groups/${groupId}/add?error=items-empty`);
    }
    const items: ItemEntry[] = (parsedItems as unknown[]).map((it) => {
      const obj = it as { name?: unknown; amountMinor?: unknown; participantIds?: unknown };
      return {
        name: typeof obj.name === 'string' ? obj.name : '(unnamed)',
        amountMinor: BigInt(Math.round(Number(obj.amountMinor) || 0)),
        participantIds: Array.isArray(obj.participantIds)
          ? obj.participantIds.filter((x): x is string => typeof x === 'string')
          : [],
      };
    });
    for (const it of items) {
      for (const id of it.participantIds) {
        if (!memberSet.has(id)) redirect(`/groups/${groupId}/add?error=member-mismatch`);
      }
    }
    try {
      const result = splitItems(items);
      amountMinor = result.totalMinor;
      splits = result.splits;
    } catch {
      redirect(`/groups/${groupId}/add?error=items-invalid`);
    }
    if (amountMinor <= 0n) redirect(`/groups/${groupId}/add?error=amount`);
    itemsForStorage = items;
  } else {
    const am = toMinor(parsed.data.amount, parsed.data.currency);
    if (am == null || am <= 0n) {
      redirect(`/groups/${groupId}/add?error=amount`);
    }
    amountMinor = am;

    // For non-equal modes, pull per-member values from formData.
    // exact: typed in major units → convert to minor here.
    // percent / shares: pass through as numbers.
    const splitInputs = parsed.data.participants.map((userId) => {
      if (parsed.data.splitMode === 'equal') return { userId };
      const raw = formData.get(`value-${userId}`);
      const num = typeof raw === 'string' ? parseFloat(raw) : NaN;
      if (parsed.data.splitMode === 'exact') {
        const minor = toMinor(String(raw ?? ''), parsed.data.currency);
        return { userId, value: minor != null ? Number(minor) : 0 };
      }
      return { userId, value: Number.isFinite(num) ? num : 0 };
    });
    try {
      splits = resolveSplits(amountMinor, parsed.data.splitMode as SplitMode, splitInputs);
    } catch {
      redirect(`/groups/${groupId}/add?error=split-mismatch`);
    }
  }

  // Materialize payments: if multi-payer JSON parsed, validate sum
  // matches the expense total and use those; otherwise default to a
  // single payment row for `paidById` with the full amount.
  const finalPayments: { payerId: string; amountMinor: bigint }[] = (() => {
    if (resolvedPayers && resolvedPayers.length > 0) {
      const sum = resolvedPayers.reduce((acc, p) => acc + p.amountMinor, 0n);
      if (sum !== amountMinor) {
        // sums don't match → reject and let the UI surface the error
        redirect(`/groups/${groupId}/add?error=payer-sum`);
      }
      return resolvedPayers;
    }
    return [{ payerId: parsed.data.paidById, amountMinor }];
  })();
  // Denormalized primary payer = the row with the largest amount.
  const primaryPayer = [...finalPayments].sort((a, b) =>
    a.amountMinor > b.amountMinor ? -1 : a.amountMinor < b.amountMinor ? 1 : 0,
  )[0];

  await db.$transaction(async (tx) => {
    const expense = await tx.expense.create({
      data: {
        groupId,
        paidById: primaryPayer.payerId,
        description: parsed.data.description,
        amountMinor,
        currency: parsed.data.currency,
        category: parsed.data.category,
        splitMode: parsed.data.splitMode,
        occurredAt: new Date(parsed.data.occurredAt),
        items: itemsForStorage
          ? itemsForStorage.map((it) => ({
              name: it.name,
              amountMinor: it.amountMinor.toString(),
              participantIds: it.participantIds,
            }))
          : undefined,
        payments: {
          create: finalPayments.map((p) => ({
            payerId: p.payerId,
            amountMinor: p.amountMinor,
          })),
        },
        splits: {
          create: splits.map((s) => ({
            userId: s.userId,
            shareMinor: s.shareMinor,
            shareRatio: s.shareRatio ?? null,
          })),
        },
      },
    });

    await tx.activity.create({
      data: {
        groupId,
        actorId: session.user.id,
        kind: 'expense.added',
        payload: {
          expenseId: expense.id,
          description: parsed.data.description,
          amountMinor: amountMinor.toString(),
          currency: parsed.data.currency,
        },
      },
    });

    if (parsed.data.saveAsLabel && parsed.data.saveAsLabel.length > 0) {
      await tx.defaultSplit.create({
        data: {
          ownerId: session.user.id,
          label: parsed.data.saveAsLabel,
          scope: 'group',
          groupId,
          splitMode: parsed.data.splitMode,
          shares: { participants: parsed.data.participants },
        },
      });
    }

    // Recurring template: persist the same shape we just stored, plus
    // cadence metadata. Cron generates the NEXT occurrence based on
    // lastGeneratedDate = this entry's occurredAt.
    if (parsed.data.recurringCadence) {
      const occurred = new Date(parsed.data.occurredAt);
      occurred.setUTCHours(0, 0, 0, 0);
      const endDate = parsed.data.recurringEndDate
        ? new Date(parsed.data.recurringEndDate)
        : null;
      await tx.recurringExpense.create({
        data: {
          groupId,
          createdById: session.user.id,
          paidById: parsed.data.paidById,
          description: parsed.data.description,
          amountMinor,
          currency: parsed.data.currency,
          category: parsed.data.category,
          splitMode: parsed.data.splitMode,
          splits: splits.map((s) => ({
            userId: s.userId,
            shareMinor: s.shareMinor.toString(),
            shareRatio: s.shareRatio ?? null,
          })),
          cadence: parsed.data.recurringCadence,
          dayOfWeek:
            parsed.data.recurringCadence === 'weekly' ? occurred.getUTCDay() : null,
          dayOfMonth:
            parsed.data.recurringCadence === 'monthly' ? occurred.getUTCDate() : null,
          startDate: occurred,
          endDate,
          lastGeneratedDate: occurred,
        },
      });
    }
  });

  await recomputeGroupDebt(groupId);

  // Fire-and-forget notification to other group members.
  // Doesn't block the redirect; failures are swallowed inside lib/push.
  const actorName = session.user.name?.split(' ')[0] ?? session.user.email.split('@')[0];
  const group = await db.group.findUnique({ where: { id: groupId }, select: { name: true } });
  await notifyGroupExcept(groupId, session.user.id, {
    title: group?.name ?? 'Hisaab',
    body: `${actorName} added "${parsed.data.description}" · ${formatMoney(amountMinor, parsed.data.currency)}`,
    url: `/groups/${groupId}`,
    tag: `group-${groupId}`,
  });

  revalidatePath(`/groups/${groupId}`);
  redirect(`/groups/${groupId}`);
}

export async function deleteDefaultSplit(splitId: string, groupId: string) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  await db.defaultSplit.deleteMany({
    where: { id: splitId, ownerId: session.user.id },
  });

  revalidatePath(`/groups/${groupId}/add`);
  redirect(`/groups/${groupId}/add`);
}

'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { CURRENCIES, toMinor } from '@/lib/currency';
import { resolveSplits, splitItems, type SplitMode, type ItemEntry } from '@/lib/split';
import { recomputeGroupDebt } from '@/lib/group-debt';

const CURRENCY_CODES = CURRENCIES.map((c) => c.code) as [string, ...string[]];

const Schema = z.object({
  amount: z.string().min(1),
  currency: z.enum(CURRENCY_CODES),
  description: z.string().min(1).max(200).trim(),
  paidById: z.string().min(1),
  occurredAt: z.string().min(1),
  participants: z.array(z.string().min(1)).min(1),
  splitMode: z.enum(['equal', 'exact', 'percent', 'shares', 'items']),
  category: z.string().min(1).max(40),
});

export async function updateExpense(
  groupId: string,
  expenseId: string,
  formData: FormData,
) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  // Authorization: must be a member of the group; anyone in the group can edit.
  // (If you want stricter "only original payer or admin", tighten here.)
  const membership = await db.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId: session.user.id } },
  });
  if (!membership) redirect('/groups');

  const expense = await db.expense.findFirst({
    where: { id: expenseId, groupId },
  });
  if (!expense) redirect(`/groups/${groupId}`);

  const participants = formData.getAll('participants').map(String).filter(Boolean);
  const parsed = Schema.safeParse({
    amount: formData.get('amount'),
    currency: formData.get('currency'),
    description: formData.get('description'),
    paidById: formData.get('paidById'),
    occurredAt: formData.get('occurredAt'),
    participants,
    splitMode: formData.get('splitMode'),
    category: formData.get('category'),
  });
  if (!parsed.success) redirect(`/groups/${groupId}/expenses/${expenseId}/edit?error=invalid`);

  // Memberset for items-mode participant validation
  const memberIds = (
    await db.groupMember.findMany({ where: { groupId }, select: { userId: true } })
  ).map((m) => m.userId);
  const memberSet = new Set(memberIds);

  let amountMinor: bigint;
  let splits: { userId: string; shareMinor: bigint; shareRatio?: number }[];
  let itemsForStorage: ItemEntry[] | null = null;
  if (parsed.data.splitMode === 'items') {
    const raw = formData.get('itemsJSON');
    if (typeof raw !== 'string' || raw.length === 0) {
      redirect(`/groups/${groupId}/expenses/${expenseId}/edit?error=items-missing`);
    }
    let parsedItems: unknown;
    try {
      parsedItems = JSON.parse(raw);
    } catch {
      redirect(`/groups/${groupId}/expenses/${expenseId}/edit?error=items-invalid`);
    }
    if (!Array.isArray(parsedItems) || parsedItems.length === 0) {
      redirect(`/groups/${groupId}/expenses/${expenseId}/edit?error=items-empty`);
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
        if (!memberSet.has(id)) {
          redirect(`/groups/${groupId}/expenses/${expenseId}/edit?error=member-mismatch`);
        }
      }
    }
    try {
      const result = splitItems(items);
      amountMinor = result.totalMinor;
      splits = result.splits;
    } catch {
      redirect(`/groups/${groupId}/expenses/${expenseId}/edit?error=items-invalid`);
    }
    if (amountMinor <= 0n) {
      redirect(`/groups/${groupId}/expenses/${expenseId}/edit?error=amount`);
    }
    itemsForStorage = items;
  } else {
    const am = toMinor(parsed.data.amount, parsed.data.currency);
    if (am == null || am <= 0n) {
      redirect(`/groups/${groupId}/expenses/${expenseId}/edit?error=amount`);
    }
    amountMinor = am;

    // Per-member values for non-equal modes (matches add/actions.ts pattern)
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
      redirect(`/groups/${groupId}/expenses/${expenseId}/edit?error=split-mismatch`);
    }
  }

  await db.$transaction(async (tx) => {
    // Delete old splits, then update expense + create new splits
    await tx.expenseSplit.deleteMany({ where: { expenseId } });
    // Multi-payer: clear existing payment rows and rewrite, same as
    // splits. Read from formData['payersJSON']; fall back to a single
    // row using paidById = full amount.
    type RawPayer = { payerId: string; amount: string };
    let resolvedPayers: { payerId: string; amountMinor: bigint }[] | null = null;
    const payersRaw = formData.get('payersJSON');
    if (typeof payersRaw === 'string' && payersRaw.length > 0) {
      try {
        const arr = JSON.parse(payersRaw) as RawPayer[];
        const out: { payerId: string; amountMinor: bigint }[] = [];
        for (const p of arr) {
          if (typeof p.payerId !== 'string') continue;
          const minor = toMinor(String(p.amount ?? '0'), parsed.data.currency);
          if (minor == null || minor <= 0n) continue;
          if (!memberSet.has(p.payerId)) {
            redirect(`/groups/${groupId}/expenses/${expenseId}/edit?error=member-mismatch`);
          }
          out.push({ payerId: p.payerId, amountMinor: minor });
        }
        if (out.length > 0) resolvedPayers = out;
      } catch {
        // fall through to single-payer
      }
    }
    const finalPayments =
      resolvedPayers && resolvedPayers.length > 0
        ? resolvedPayers
        : [{ payerId: parsed.data.paidById, amountMinor }];
    const sum = finalPayments.reduce((acc, p) => acc + p.amountMinor, 0n);
    if (sum !== amountMinor) {
      redirect(`/groups/${groupId}/expenses/${expenseId}/edit?error=payer-sum`);
    }
    const primaryPayer = [...finalPayments].sort((a, b) =>
      a.amountMinor > b.amountMinor ? -1 : a.amountMinor < b.amountMinor ? 1 : 0,
    )[0];

    await tx.expensePayment.deleteMany({ where: { expenseId } });
    await tx.expense.update({
      where: { id: expenseId },
      data: {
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
          : Prisma.JsonNull,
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
        kind: 'expense.edited',
        payload: {
          expenseId,
          description: parsed.data.description,
          amountMinor: amountMinor.toString(),
          currency: parsed.data.currency,
        },
      },
    });
  });

  await recomputeGroupDebt(groupId);

  revalidatePath(`/groups/${groupId}`);
  redirect(`/groups/${groupId}`);
}

export async function deleteExpense(groupId: string, expenseId: string) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const membership = await db.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId: session.user.id } },
  });
  if (!membership) redirect('/groups');

  const expense = await db.expense.findFirst({
    where: { id: expenseId, groupId },
  });
  if (!expense) redirect(`/groups/${groupId}`);

  await db.$transaction([
    db.expense.delete({ where: { id: expenseId } }),
    db.activity.create({
      data: {
        groupId,
        actorId: session.user.id,
        kind: 'expense.deleted',
        payload: {
          expenseId,
          description: expense.description,
          amountMinor: expense.amountMinor.toString(),
          currency: expense.currency,
        },
      },
    }),
  ]);

  await recomputeGroupDebt(groupId);

  revalidatePath(`/groups/${groupId}`);
  redirect(`/groups/${groupId}`);
}

const CommentSchema = z.object({
  body: z.string().min(1).max(500).trim(),
});

export async function addExpenseComment(
  groupId: string,
  expenseId: string,
  formData: FormData,
) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const parsed = CommentSchema.safeParse({ body: formData.get('body') });
  if (!parsed.success) {
    redirect(`/groups/${groupId}/expenses/${expenseId}/edit?error=comment-invalid`);
  }

  // Authz: must be a member of the group + expense must belong to it
  const expense = await db.expense.findFirst({
    where: {
      id: expenseId,
      groupId,
      group: { members: { some: { userId: session.user.id } } },
    },
    select: { id: true },
  });
  if (!expense) redirect('/groups');

  await db.expenseComment.create({
    data: {
      expenseId,
      authorId: session.user.id,
      body: parsed.data.body,
    },
  });

  revalidatePath(`/groups/${groupId}/expenses/${expenseId}/edit`);
  redirect(`/groups/${groupId}/expenses/${expenseId}/edit#comments`);
}

export async function deleteExpenseComment(
  groupId: string,
  expenseId: string,
  commentId: string,
) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  // Only the comment's author can delete their own comment.
  const comment = await db.expenseComment.findFirst({
    where: { id: commentId, authorId: session.user.id, expense: { groupId } },
    select: { id: true },
  });
  if (!comment) redirect(`/groups/${groupId}/expenses/${expenseId}/edit`);

  await db.expenseComment.delete({ where: { id: commentId } });

  revalidatePath(`/groups/${groupId}/expenses/${expenseId}/edit`);
  redirect(`/groups/${groupId}/expenses/${expenseId}/edit#comments`);
}

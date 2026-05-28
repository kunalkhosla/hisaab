'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { recomputeGroupDebt } from '@/lib/group-debt';
import { sendToUsers } from '@/lib/push';
import { formatMoney } from '@/lib/currency';

const Schema = z.object({
  fromUserId: z.string().min(1),
  toUserId: z.string().min(1),
  amountMinor: z.string().min(1),
  currency: z.string().min(3).max(3),
  note: z.string().max(200).optional(),
});

export async function recordPayment(groupId: string, formData: FormData) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const parsed = Schema.safeParse({
    fromUserId: formData.get('fromUserId'),
    toUserId: formData.get('toUserId'),
    amountMinor: formData.get('amountMinor'),
    currency: formData.get('currency'),
    note: formData.get('note') ?? undefined,
  });
  if (!parsed.success) redirect(`/groups/${groupId}/settle?error=invalid`);

  // Verify actor is in the group and is one of the two parties
  const membership = await db.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId: session.user.id } },
  });
  if (!membership) redirect('/groups');
  if (parsed.data.fromUserId !== session.user.id && parsed.data.toUserId !== session.user.id) {
    redirect(`/groups/${groupId}/settle?error=not-yours`);
  }

  const amountMinor = BigInt(parsed.data.amountMinor);
  if (amountMinor <= 0n) redirect(`/groups/${groupId}/settle?error=amount`);

  await db.$transaction([
    db.payment.create({
      data: {
        groupId,
        fromUserId: parsed.data.fromUserId,
        toUserId: parsed.data.toUserId,
        amountMinor,
        currency: parsed.data.currency,
        method: 'cash',
        note: parsed.data.note,
      },
    }),
    db.activity.create({
      data: {
        groupId,
        actorId: session.user.id,
        kind: 'payment.recorded',
        payload: {
          fromUserId: parsed.data.fromUserId,
          toUserId: parsed.data.toUserId,
          amountMinor: amountMinor.toString(),
          currency: parsed.data.currency,
        },
      },
    }),
  ]);

  await recomputeGroupDebt(groupId);

  // Notify the other party (whoever isn't the actor).
  const otherUserId =
    parsed.data.fromUserId === session.user.id ? parsed.data.toUserId : parsed.data.fromUserId;
  const group = await db.group.findUnique({ where: { id: groupId }, select: { name: true } });
  const actorName = session.user.name?.split(' ')[0] ?? session.user.email.split('@')[0];
  await sendToUsers([otherUserId], {
    title: group?.name ?? 'Hisaab',
    body:
      parsed.data.fromUserId === session.user.id
        ? `${actorName} paid you ${formatMoney(amountMinor, parsed.data.currency)} in cash`
        : `${actorName} recorded your ${formatMoney(amountMinor, parsed.data.currency)} payment`,
    url: `/groups/${groupId}`,
    tag: `payment-${groupId}`,
  });

  revalidatePath(`/groups/${groupId}`);
  revalidatePath(`/groups/${groupId}/settle`);
  redirect(`/groups/${groupId}?settled=1`);
}

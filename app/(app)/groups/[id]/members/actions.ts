'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { sendToUsers } from '@/lib/push';
import { sendInviteEmail } from '@/lib/email';

const InviteSchema = z.object({
  email: z.string().email().trim().toLowerCase(),
});

export async function inviteMember(groupId: string, formData: FormData) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const parsed = InviteSchema.safeParse({ email: formData.get('email') });
  if (!parsed.success) redirect(`/groups/${groupId}/members?error=email`);

  const isMember = await db.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId: session.user.id } },
  });
  if (!isMember) redirect('/groups');

  // If a user with this email already exists, add them directly
  const existing = await db.user.findUnique({ where: { email: parsed.data.email } });
  if (existing) {
    const alreadyIn = await db.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId: existing.id } },
    });
    if (!alreadyIn) {
      await db.$transaction([
        db.groupMember.create({
          data: { groupId, userId: existing.id, role: 'member' },
        }),
        db.activity.create({
          data: {
            groupId,
            actorId: session.user.id,
            kind: 'member.added',
            payload: { userId: existing.id, email: parsed.data.email, mode: 'direct' },
          },
        }),
      ]);

      // Notify the newly-added member
      const group = await db.group.findUnique({ where: { id: groupId }, select: { name: true } });
      const actorName = session.user.name?.split(' ')[0] ?? session.user.email.split('@')[0];
      await sendToUsers([existing.id], {
        title: `you've been added to ${group?.name ?? 'a group'}`,
        body: `${actorName} added you. Tap to see entries.`,
        url: `/groups/${groupId}`,
        tag: `group-add-${groupId}`,
      });
    }
    revalidatePath(`/groups/${groupId}`);
    revalidatePath(`/groups/${groupId}/members`);
    redirect(`/groups/${groupId}/members`);
  }

  // Create the Invite row + (optional) send the magic-link email.
  await db.invite.create({
    data: {
      groupId,
      email: parsed.data.email,
      token: randomBytes(24).toString('base64url'),
      invitedById: session.user.id,
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 14), // 14 days
    },
  });

  // Fire-and-forget — if RESEND_API_KEY is set, sends. Either way the
  // Invite row exists so the recipient auto-joins on first sign-in
  // via redeemPendingInvites in auth.ts.
  const group = await db.group.findUnique({ where: { id: groupId }, select: { name: true } });
  const inviterName = session.user.name ?? session.user.email;
  await sendInviteEmail({
    toEmail: parsed.data.email,
    inviterName,
    groupName: group?.name ?? 'a group',
  });

  revalidatePath(`/groups/${groupId}/members`);
  redirect(`/groups/${groupId}/members?invited=1`);
}

export async function removeMember(groupId: string, userId: string) {
  const session = await auth();
  if (!session?.user) redirect('/login');
  if (userId === session.user.id) redirect(`/groups/${groupId}/members`); // can't remove self

  const isMember = await db.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId: session.user.id } },
  });
  if (!isMember) redirect('/groups');

  // Safety: don't let removal happen if the user has any expense activity in the group.
  // (V1 — keep it simple; full account-merge UX is V2.)
  const hasExpenses = await db.expenseSplit.findFirst({
    where: { userId, expense: { groupId } },
  });
  const paidAny = await db.expense.findFirst({ where: { groupId, paidById: userId } });
  if (hasExpenses || paidAny) {
    redirect(`/groups/${groupId}/members?error=has-history`);
  }

  await db.groupMember.delete({ where: { groupId_userId: { groupId, userId } } });
  revalidatePath(`/groups/${groupId}/members`);
  redirect(`/groups/${groupId}/members`);
}

/**
 * Delete a group entirely. Only the original creator can do this.
 * Cascades to GroupMember, Expense, ExpenseSplit, Payment, Activity,
 * Invite, DefaultSplit(scope='group') via Prisma onDelete: Cascade.
 *
 * Requires the caller to POST a confirm field with the literal string
 * "DELETE" — guards against accidental triggering from automated tools
 * or misclicks (the UI confirms via form-typing).
 */
export async function deleteGroup(groupId: string, formData: FormData) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  if (formData.get('confirm') !== 'DELETE') {
    redirect(`/groups/${groupId}/members?error=confirm`);
  }

  const group = await db.group.findUnique({
    where: { id: groupId },
    select: { createdById: true, name: true },
  });
  if (!group) redirect('/groups');
  if (group.createdById !== session.user.id) {
    redirect(`/groups/${groupId}/members?error=not-owner`);
  }

  await db.group.delete({ where: { id: groupId } });
  revalidatePath('/groups');
  redirect('/groups?deleted=1');
}

/**
 * Leave a group as yourself. Available to non-creators (creators must
 * delete the group instead, or transfer ownership — V2). Same history
 * safety as removeMember: blocked if you have expenses tied to this group.
 */
export async function leaveGroup(groupId: string) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const group = await db.group.findUnique({
    where: { id: groupId },
    select: { createdById: true },
  });
  if (!group) redirect('/groups');
  if (group.createdById === session.user.id) {
    redirect(`/groups/${groupId}/members?error=owner-cant-leave`);
  }

  const userId = session.user.id;
  const hasExpenses = await db.expenseSplit.findFirst({
    where: { userId, expense: { groupId } },
  });
  const paidAny = await db.expense.findFirst({ where: { groupId, paidById: userId } });
  if (hasExpenses || paidAny) {
    redirect(`/groups/${groupId}/members?error=has-history`);
  }

  await db.$transaction([
    db.groupMember.delete({ where: { groupId_userId: { groupId, userId } } }),
    db.activity.create({
      data: {
        groupId,
        actorId: userId,
        kind: 'member.left',
        payload: { userId },
      },
    }),
  ]);
  revalidatePath(`/groups/${groupId}`);
  revalidatePath('/groups');
  redirect('/groups');
}

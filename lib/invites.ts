// Auto-redeem any pending Invites for this user's email.
// Called from the Auth.js JWT callback after a user signs in.

import { db } from '@/lib/db';

export async function redeemPendingInvites(userId: string, email: string) {
  const pending = await db.invite.findMany({
    where: {
      email: email.toLowerCase(),
      acceptedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: { id: true, groupId: true, invitedById: true },
  });
  if (pending.length === 0) return 0;

  let joined = 0;
  for (const inv of pending) {
    const existing = await db.groupMember.findUnique({
      where: { groupId_userId: { groupId: inv.groupId, userId } },
    });
    if (!existing) {
      await db.$transaction([
        db.groupMember.create({
          data: { groupId: inv.groupId, userId, role: 'member' },
        }),
        db.activity.create({
          data: {
            groupId: inv.groupId,
            actorId: userId,
            kind: 'member.added',
            payload: { userId, email, mode: 'invite-redeemed', invitedById: inv.invitedById },
          },
        }),
        db.invite.update({
          where: { id: inv.id },
          data: { acceptedAt: new Date() },
        }),
      ]);
      joined++;
    } else {
      // Already a member — just mark the invite accepted
      await db.invite.update({
        where: { id: inv.id },
        data: { acceptedAt: new Date() },
      });
    }
  }
  return joined;
}

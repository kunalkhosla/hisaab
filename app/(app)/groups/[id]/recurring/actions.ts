'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { auth } from '@/auth';
import { db } from '@/lib/db';

export async function deleteRecurring(groupId: string, templateId: string) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const membership = await db.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId: session.user.id } },
  });
  if (!membership) redirect('/groups');

  await db.recurringExpense.deleteMany({
    where: { id: templateId, groupId },
  });

  revalidatePath(`/groups/${groupId}/recurring`);
  redirect(`/groups/${groupId}/recurring`);
}

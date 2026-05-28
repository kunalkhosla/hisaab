'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { findUserByEmail, firstName } from '@/lib/users';

const EmailSchema = z.object({ email: z.string().email().trim().toLowerCase() });

export async function addContact(formData: FormData) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const parsed = EmailSchema.safeParse({ email: formData.get('email') });
  if (!parsed.success) redirect('/friends?error=email');

  if (parsed.data.email === session.user.email.toLowerCase()) {
    redirect('/friends?error=self');
  }

  const target = await findUserByEmail(parsed.data.email);
  if (!target) {
    redirect(`/friends?notfound=${encodeURIComponent(parsed.data.email)}`);
  }

  // Idempotent — Friend's compound PK enforces uniqueness; createMany skipDuplicates handles re-adds.
  await db.friend.createMany({
    data: [{ ownerId: session.user.id, friendId: target.id }],
    skipDuplicates: true,
  });

  revalidatePath('/friends');
  redirect('/friends?added=1');
}

export async function removeContact(friendId: string) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  await db.friend.deleteMany({
    where: { ownerId: session.user.id, friendId },
  });

  revalidatePath('/friends');
  redirect('/friends');
}

export async function createOneOnOneGroup(friendId: string) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  // Confirm contact + load both users
  const contact = await db.friend.findUnique({
    where: { ownerId_friendId: { ownerId: session.user.id, friendId } },
    include: {
      friend: { select: { id: true, name: true, email: true } },
      owner: { select: { id: true, name: true, email: true } },
    },
  });
  if (!contact) redirect('/friends');

  const me = contact.owner;
  const them = contact.friend;
  const name = `${firstName(me)} & ${firstName(them)}`;

  const group = await db.group.create({
    data: {
      name,
      baseCurrency: 'USD',
      createdById: me.id,
      members: {
        create: [
          { userId: me.id, role: 'owner' },
          { userId: them.id, role: 'member' },
        ],
      },
      activities: {
        create: {
          actorId: me.id,
          kind: 'group.created',
          payload: { name, via: 'contact', friendId: them.id },
        },
      },
    },
  });

  revalidatePath('/groups');
  redirect(`/groups/${group.id}`);
}

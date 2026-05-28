'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { CURRENCIES } from '@/lib/currency';

const CURRENCY_CODES = CURRENCIES.map((c) => c.code) as [string, ...string[]];

const Schema = z.object({
  name: z.string().min(1).max(80).trim(),
  baseCurrency: z.enum(CURRENCY_CODES),
});

export async function createGroup(formData: FormData) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const parsed = Schema.safeParse({
    name: formData.get('name'),
    baseCurrency: formData.get('baseCurrency'),
  });
  if (!parsed.success) redirect('/groups/new?error=invalid');

  const group = await db.group.create({
    data: {
      name: parsed.data.name,
      baseCurrency: parsed.data.baseCurrency,
      createdById: session.user.id,
      members: { create: { userId: session.user.id, role: 'owner' } },
      activities: {
        create: {
          actorId: session.user.id,
          kind: 'group.created',
          payload: { name: parsed.data.name },
        },
      },
    },
  });

  redirect(`/groups/${group.id}`);
}

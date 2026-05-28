'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { CURRENCIES } from '@/lib/currency';

const CURRENCY_CODES = CURRENCIES.map((c) => c.code) as [string, ...string[]];

const Schema = z.object({
  name: z.string().min(1).max(80).trim(),
  displayCurrency: z.enum(CURRENCY_CODES),
  theme: z.enum(['heritage', 'minimal', 'playful']),
  reminderOptIn: z.string().optional(),
});

export async function updateProfile(formData: FormData) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const parsed = Schema.safeParse({
    name: formData.get('name'),
    displayCurrency: formData.get('displayCurrency'),
    theme: formData.get('theme'),
    reminderOptIn: formData.get('reminderOptIn') ?? undefined,
  });
  if (!parsed.success) redirect('/profile?error=invalid');

  await db.user.update({
    where: { id: session.user.id },
    data: {
      name: parsed.data.name,
      displayCurrency: parsed.data.displayCurrency,
      theme: parsed.data.theme,
      reminderOptIn: parsed.data.reminderOptIn === 'on',
    },
  });

  revalidatePath('/', 'layout');
  redirect('/profile?saved=1');
}

const NewCategorySchema = z.object({
  label: z.string().min(1).max(40).trim(),
});

export async function addCategory(formData: FormData) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const parsed = NewCategorySchema.safeParse({ label: formData.get('label') });
  if (!parsed.success) redirect('/profile#categories?error=invalid');

  // Highest current sortOrder + 1
  const last = await db.category.findFirst({
    where: { ownerId: session.user.id },
    orderBy: { sortOrder: 'desc' },
    select: { sortOrder: true },
  });

  try {
    await db.category.create({
      data: {
        ownerId: session.user.id,
        label: parsed.data.label,
        sortOrder: (last?.sortOrder ?? 0) + 1,
      },
    });
  } catch {
    // Unique constraint: label already exists for this user; silently
    // drop and redirect — the existing row stays as-is.
  }

  revalidatePath('/profile');
  redirect('/profile#categories');
}

export async function deleteCategory(categoryId: string) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  await db.category.deleteMany({
    where: { id: categoryId, ownerId: session.user.id },
  });

  revalidatePath('/profile');
  redirect('/profile#categories');
}

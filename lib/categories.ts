// Per-user expense categories.
// V1 used a hardcoded enum of 6; V1.5 lets each user customize.
// Existing expenses persist their label as a string, so legacy values
// keep displaying even if the user later renames or deletes the
// category from their list.

import { db } from '@/lib/db';

const DEFAULTS: { label: string; sortOrder: number }[] = [
  { label: 'food', sortOrder: 0 },
  { label: 'transport', sortOrder: 1 },
  { label: 'lodging', sortOrder: 2 },
  { label: 'utilities', sortOrder: 3 },
  { label: 'fun', sortOrder: 4 },
  { label: 'other', sortOrder: 5 },
];

/**
 * Ensure the user has at least the default category list. Idempotent;
 * safe to call on every profile/add load. Returns the user's categories
 * in display order.
 */
export async function ensureUserCategories(userId: string) {
  const existing = await db.category.findMany({
    where: { ownerId: userId },
    orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
  });
  if (existing.length > 0) return existing;

  await db.category.createMany({
    data: DEFAULTS.map((d) => ({ ...d, ownerId: userId })),
    skipDuplicates: true,
  });
  return db.category.findMany({
    where: { ownerId: userId },
    orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
  });
}

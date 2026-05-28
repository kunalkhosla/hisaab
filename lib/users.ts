import { db } from '@/lib/db';

/**
 * Find a user by email, case-insensitive. Returns null if not on Hisaab yet.
 * Centralized so /friends and /groups/[id]/members both use the same lookup.
 */
export async function findUserByEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  if (!normalized || !normalized.includes('@')) return null;
  return db.user.findUnique({
    where: { email: normalized },
    select: { id: true, email: true, name: true, image: true },
  });
}

/** First word of `name`, or the part before '@' if name is missing. */
export function firstName(user: { name: string | null; email: string }): string {
  if (user.name && user.name.trim().length > 0) return user.name.split(' ')[0];
  return user.email.split('@')[0];
}

'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { auth, signOut } from '@/auth';
import { db } from '@/lib/db';
import { CURRENCIES } from '@/lib/currency';

const CURRENCY_CODES = CURRENCIES.map((c) => c.code) as [string, ...string[]];

const Schema = z.object({
  name: z.string().min(1).max(80).trim(),
  displayCurrency: z.enum(CURRENCY_CODES),
  displayCurrencyOther: z.union([z.enum(CURRENCY_CODES), z.literal('')]).optional(),
});

export async function saveOnboarding(formData: FormData) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const parsed = Schema.safeParse({
    name: formData.get('name'),
    displayCurrency: formData.get('displayCurrency'),
    displayCurrencyOther: formData.get('displayCurrencyOther') ?? '',
  });
  if (!parsed.success) {
    // V1: keep error handling minimal — bounce back to the form
    redirect('/onboarding?error=invalid');
  }

  // "see all" dropdown wins if user picked from it
  const finalCurrency =
    parsed.data.displayCurrencyOther && parsed.data.displayCurrencyOther !== ''
      ? parsed.data.displayCurrencyOther
      : parsed.data.displayCurrency;

  await db.user.update({
    where: { id: session.user.id },
    data: {
      name: parsed.data.name,
      displayCurrency: finalCurrency,
      onboarded: true,
    },
  });

  // Force the JWT to refresh on next request — easiest is to sign out and back in?
  // No — we want a seamless redirect. The next request will hit /groups, where the
  // (app) layout re-reads session (and Auth.js will re-issue the JWT on next sign-in).
  // For the immediate redirect, the cookie's `onboarded` flag will be stale until next
  // sign-in. To avoid that one-request flicker, force a server-side re-read on the
  // (app) layout by querying DB (see app/(app)/layout.tsx).
  redirect('/groups');
}

export async function signOutAction() {
  'use server';
  await signOut({ redirectTo: '/login' });
}

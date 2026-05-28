import Link from 'next/link';
import { redirect } from 'next/navigation';
import { auth, signOut } from '@/auth';
import { db } from '@/lib/db';
import { CURRENCIES } from '@/lib/currency';
import { updateProfile, addCategory, deleteCategory } from './actions';
import { NotificationsToggle } from '@/components/notifications-toggle';
import { ensureUserCategories } from '@/lib/categories';

export default async function ProfilePage() {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      name: true,
      email: true,
      displayCurrency: true,
      theme: true,
      reminderOptIn: true,
      createdAt: true,
    },
  });
  if (!user) redirect('/login');

  const categories = await ensureUserCategories(session.user.id);

  const THEMES = [
    { id: 'heritage', label: 'Heritage', hint: 'Daadi’s diary — serif + indigo + marigold' },
    { id: 'minimal',  label: 'Minimal',  hint: 'Stripe-esque — sans-serif + sage' },
    { id: 'playful',  label: 'Playful',  hint: 'Cash-app — chunky + coral' },
  ] as const;

  async function signOutAction() {
    'use server';
    await signOut({ redirectTo: '/login' });
  }

  return (
    <>
      <h1 className="font-serif text-3xl text-ink">you</h1>
      <p className="mt-1 font-serif italic text-ink-faded">
        signed in as {user.email} · keeping hisaab since{' '}
        {user.createdAt.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}
      </p>

      <div className="diary-divider"><span>preferences</span></div>

      <form action={updateProfile} className="max-w-[480px] space-y-5">
        <label className="block">
          <span className="block font-serif text-xs italic text-ink-faded">your name</span>
          <input
            name="name"
            defaultValue={user.name ?? ''}
            className="mt-0.5 w-full appearance-none border-0 border-b-[1.5px] border-dashed border-ink-faded bg-transparent pb-1 font-serif text-xl text-ink focus:border-solid focus:border-margin focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="block font-serif text-xs italic text-ink-faded">
            display currency
          </span>
          <select
            name="displayCurrency"
            defaultValue={user.displayCurrency}
            className="mt-0.5 w-full appearance-none border-0 border-b-[1.5px] border-dashed border-ink-faded bg-transparent pb-1 font-serif text-base text-ink focus:outline-none"
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.symbol} {c.code} · {c.name}
              </option>
            ))}
          </select>
        </label>

        <fieldset className="block">
          <legend className="block font-serif text-xs italic text-ink-faded">theme</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {THEMES.map((t) => (
              <label
                key={t.id}
                className="group relative flex cursor-pointer flex-col gap-1 rounded-[var(--radius-soft)] border border-[var(--t-border)] bg-[var(--t-bg-tinted)] px-3 py-2.5 text-ink transition-colors hover:border-[var(--t-text-secondary)] has-[:checked]:border-[var(--t-accent)] has-[:checked]:bg-[var(--t-bg)] has-[:checked]:shadow-[var(--shadow-page)]"
              >
                <input
                  type="radio"
                  name="theme"
                  value={t.id}
                  defaultChecked={user.theme === t.id}
                  className="peer sr-only"
                />
                <span className="font-serif text-base">{t.label}</span>
                <span className="font-serif text-xs italic text-ink-faded">{t.hint}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            name="reminderOptIn"
            defaultChecked={user.reminderOptIn}
            className="mt-1 size-4 accent-[var(--t-accent)]"
          />
          <span className="block">
            <span className="block font-serif text-sm text-ink">
              weekly reminder of outstanding balances
            </span>
            <span className="block font-serif text-xs italic text-ink-faded">
              one email on Monday morning, only if you actually have something outstanding.
            </span>
          </span>
        </label>

        <button type="submit" className="seal">save</button>
      </form>

      <div id="categories" className="diary-divider"><span>categories</span></div>
      <p className="mb-3 max-w-[48ch] font-serif text-xs italic text-ink-faded">
        Pick what you actually spend money on. Old entries keep their original label even
        if you delete the category here.
      </p>
      <ul className="mb-3 flex flex-wrap gap-2">
        {categories.map((c) => (
          <li
            key={c.id}
            className="flex items-center gap-1 rounded-full border border-paper-edge bg-paper px-3 py-1 font-serif text-sm text-ink shadow-[var(--shadow-page)]"
          >
            {c.label}
            <form action={deleteCategory.bind(null, c.id)} className="inline">
              <button
                type="submit"
                aria-label={`Delete ${c.label}`}
                className="ml-1 text-ink-faded hover:text-pen-red"
              >
                ×
              </button>
            </form>
          </li>
        ))}
      </ul>
      <form action={addCategory} className="flex max-w-[420px] items-end gap-2">
        <label className="flex-1">
          <span className="block font-serif text-xs italic text-ink-faded">add a category</span>
          <input
            name="label"
            required
            maxLength={40}
            placeholder="e.g. coffee, gifts, rent"
            className="mt-0.5 w-full appearance-none border-0 border-b-[1.5px] border-dashed border-ink-faded bg-transparent pb-1 font-serif text-base text-ink focus:border-solid focus:border-margin focus:outline-none"
          />
        </label>
        <button type="submit" className="ghost">
          + add
        </button>
      </form>

      <div className="diary-divider"><span>notifications</span></div>
      <p className="mb-3 max-w-[48ch] font-serif text-xs italic text-ink-faded">
        get a push notification when someone adds an entry, settles a debt, or
        adds you to a group. needs an installed PWA on iOS (see{' '}
        <Link href="/install" className="underline decoration-dashed">
          install guide
        </Link>
        ).
      </p>
      <NotificationsToggle />

      <div className="diary-divider"><span>install as an app</span></div>
      <p className="font-serif italic text-ink-faded">
        <Link href="/install" className="underline decoration-dashed">how to add hisaab to your home screen →</Link>
      </p>

      <div className="diary-divider"><span>session</span></div>
      <form action={signOutAction}>
        <button type="submit" className="ghost">sign out</button>
      </form>
    </>
  );
}

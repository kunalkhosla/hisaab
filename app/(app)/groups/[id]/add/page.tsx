import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { CURRENCIES } from '@/lib/currency';
import { SplitInputs } from '@/components/split-inputs';
import { PayerInputs } from '@/components/payer-inputs';
import { addExpense, deleteDefaultSplit } from './actions';
import { ensureUserCategories } from '@/lib/categories';

export default async function AddExpensePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) redirect('/login');

  const group = await db.group.findFirst({
    where: { id, members: { some: { userId: session.user.id } } },
    include: { members: { include: { user: { select: { id: true, name: true, email: true } } } } },
  });
  if (!group) notFound();

  const addWithGroup = addExpense.bind(null, group.id);
  const todayIso = new Date().toISOString().slice(0, 10);

  // Per-user shortcuts saved for this group
  const shortcuts = await db.defaultSplit.findMany({
    where: { ownerId: session.user.id, groupId: group.id },
    orderBy: { createdAt: 'desc' },
  });

  const categories = await ensureUserCategories(session.user.id);

  return (
    <>
      <header className="mb-4 flex items-baseline justify-between">
        <h1 className="font-script text-4xl text-ink">new entry</h1>
        <Link href={`/groups/${group.id}`} className="ghost">
          cancel
        </Link>
      </header>
      <p className="mb-6 font-serif italic text-ink-faded">
        adding to <strong className="not-italic">{group.name}</strong>
      </p>

      {shortcuts.length > 0 ? (
        <section className="mb-6 rounded-md border border-dashed border-pen-blue/60 bg-[rgb(31_58_95_/_0.04)] p-3">
          <div className="mb-2 font-serif text-xs italic text-pen-blue">
            your saved shortcuts ↓ tap one to prefill, then edit
          </div>
          <div className="flex flex-wrap gap-2">
            {shortcuts.map((s) => {
              const ppl = (s.shares as { participants?: string[] })?.participants ?? [];
              return (
                <div key={s.id} className="flex items-center gap-1 rounded-full bg-paper px-3 py-1.5 font-serif text-sm shadow-[var(--shadow-page)]">
                  <button
                    type="submit"
                    form="add-expense-form"
                    name="__shortcut"
                    value={s.id}
                    className="text-ink hover:underline"
                    formNoValidate
                  >
                    {s.label}
                    <em className="ml-1 text-xs italic text-ink-faded">· {s.splitMode} · {ppl.length}p</em>
                  </button>
                  <form action={deleteDefaultSplit.bind(null, s.id, group.id)} className="inline">
                    <button type="submit" aria-label="Delete shortcut" className="ml-1 text-ink-faded hover:text-pen-red">×</button>
                  </form>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      <form id="add-expense-form" action={addWithGroup} className="max-w-[560px] space-y-6">
        <div className="flex flex-wrap gap-3">
          <label className="flex-1">
            <span className="block font-serif text-xs italic text-ink-faded">amount</span>
            <input
              name="amount"
              required
              inputMode="decimal"
              placeholder="0.00"
              className="money mt-0.5 w-full appearance-none border-0 border-b-[1.5px] border-dashed border-ink-faded bg-transparent pb-1 font-serif text-4xl text-pen-blue focus:border-solid focus:border-margin focus:outline-none"
            />
          </label>
          <label className="w-[140px]">
            <span className="block font-serif text-xs italic text-ink-faded">currency</span>
            <select
              name="currency"
              defaultValue={group.baseCurrency}
              className="mt-0.5 w-full appearance-none border-0 border-b-[1.5px] border-dashed border-ink-faded bg-transparent pb-1 font-serif text-base text-ink focus:outline-none"
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.symbol} {c.code}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="block">
          <span className="block font-serif text-xs italic text-ink-faded">what was it for?</span>
          <input
            name="description"
            required
            placeholder="Beach shack dinner"
            className="mt-0.5 w-full appearance-none border-0 border-b-[1.5px] border-dashed border-ink-faded bg-transparent pb-1 font-serif text-xl text-ink focus:border-solid focus:border-margin focus:outline-none"
          />
        </label>

        <PayerInputs
          members={group.members.map(({ user }) => user)}
          currentUserId={session.user.id}
        />

        <label className="block max-w-[240px]">
          <span className="block font-serif text-xs italic text-ink-faded">date</span>
          <input
            name="occurredAt"
            type="date"
            defaultValue={todayIso}
            className="mt-0.5 w-full appearance-none border-0 border-b-[1.5px] border-dashed border-ink-faded bg-transparent pb-1 font-serif text-base text-ink focus:outline-none"
          />
        </label>

        <SplitInputs
          members={group.members.map(({ user }) => user)}
          currentUserId={session.user.id}
        />

        <fieldset>
          <legend className="block font-serif text-xs italic text-ink-faded">
            category
            <Link
              href="/profile#categories"
              className="ml-2 not-italic text-pen-blue underline decoration-dashed"
            >
              edit
            </Link>
          </legend>
          <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
            {categories.map((c, i) => (
              <label
                key={c.id}
                className="flex min-h-[56px] cursor-pointer flex-col items-center justify-center gap-1 rounded-[14px] border-[1.5px] border-dashed border-transparent px-2 py-2 font-serif text-xs text-ink-faded has-[input:checked]:border-solid has-[input:checked]:border-margin has-[input:checked]:bg-[color-mix(in_srgb,var(--t-accent)_6%,transparent)] has-[input:checked]:text-ink"
              >
                <input
                  type="radio"
                  name="category"
                  value={c.label}
                  defaultChecked={i === 0}
                  className="sr-only"
                />
                {c.label}
              </label>
            ))}
          </div>
        </fieldset>

        <details className="rounded-md border border-dashed border-ink-faded p-3">
          <summary className="cursor-pointer font-serif text-xs italic text-ink-faded">
            repeat this entry on a schedule?
          </summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="block font-serif text-xs italic text-ink-faded">cadence</span>
              <select
                name="recurringCadence"
                defaultValue=""
                className="mt-0.5 w-full appearance-none border-0 border-b border-dashed border-ink-faded bg-transparent pb-1 font-serif text-base focus:outline-none"
              >
                <option value="">— don&rsquo;t repeat —</option>
                <option value="daily">every day</option>
                <option value="weekly">every week (on this entry&rsquo;s weekday)</option>
                <option value="monthly">every month (on this entry&rsquo;s day-of-month)</option>
              </select>
            </label>
            <label className="block">
              <span className="block font-serif text-xs italic text-ink-faded">end date (optional)</span>
              <input
                name="recurringEndDate"
                type="date"
                className="mt-0.5 w-full appearance-none border-0 border-b border-dashed border-ink-faded bg-transparent pb-1 font-serif text-base focus:outline-none"
              />
            </label>
          </div>
          <p className="mt-2 font-serif text-[11px] italic text-ink-faded">
            the next entry lands automatically. manage from{' '}
            <em>group → recurring</em>.
          </p>
        </details>

        <details className="rounded-md border border-dashed border-ink-faded p-3">
          <summary className="cursor-pointer font-serif text-xs italic text-ink-faded">
            save this combination as a shortcut?
          </summary>
          <label className="mt-2 block">
            <span className="block font-serif text-xs italic text-ink-faded">shortcut label</span>
            <input
              name="saveAsLabel"
              placeholder='e.g. "split with Sunny" or "Goa 5-way"'
              className="mt-0.5 w-full appearance-none border-0 border-b border-dashed border-ink-faded bg-transparent pb-1 font-serif text-base focus:outline-none"
            />
            <span className="mt-1 block font-serif text-[11px] italic text-ink-faded">
              leave blank to skip. shortcuts save: split mode + participants only.
            </span>
          </label>
        </details>

        <div className="flex items-center justify-between gap-3 pt-2">
          <span className="max-w-[24ch] font-serif text-xs italic text-ink-faded">
            we&rsquo;ll record the entry and update everyone&rsquo;s balances.
          </span>
          <button type="submit" className="seal">
            save entry
          </button>
        </div>
      </form>
    </>
  );
}

import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { getCurrency } from '@/lib/currency';
import { deleteRecurring } from './actions';

const CADENCE_LABEL: Record<string, string> = {
  daily: 'every day',
  weekly: 'every week',
  monthly: 'every month',
};

export default async function RecurringPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) redirect('/login');

  const group = await db.group.findFirst({
    where: { id, members: { some: { userId: session.user.id } } },
    select: { id: true, name: true },
  });
  if (!group) notFound();

  const templates = await db.recurringExpense.findMany({
    where: { groupId: id },
    orderBy: [{ active: 'desc' }, { createdAt: 'desc' }],
    include: {
      paidBy: { select: { id: true, name: true, email: true } },
    },
  });

  return (
    <>
      <header className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="font-serif text-3xl text-ink">{group.name} · recurring</h1>
        <Link href={`/groups/${group.id}`} className="ghost">
          ← back to group
        </Link>
      </header>

      {templates.length === 0 ? (
        <p className="mt-6 font-serif italic text-ink-faded">
          No recurring entries yet. Pick a cadence on the{' '}
          <Link href={`/groups/${group.id}/add`} className="underline decoration-dashed">
            add entry
          </Link>{' '}
          page (under &ldquo;repeat this entry on a schedule&rdquo;) to set one up.
        </p>
      ) : (
        <ul className="space-y-3">
          {templates.map((t) => {
            const cur = getCurrency(t.currency);
            const major =
              Number(t.amountMinor) / 10 ** cur.decimals;
            return (
              <li
                key={t.id}
                className="rounded-md border border-paper-edge bg-paper p-4 shadow-[var(--shadow-page)]"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate font-serif text-lg text-ink">{t.description}</div>
                    <div className="font-serif text-xs italic text-ink-faded">
                      {CADENCE_LABEL[t.cadence] ?? t.cadence}
                      {' · '}paid by{' '}
                      {t.paidBy.id === session.user.id ? 'you' : (t.paidBy.name ?? t.paidBy.email)}
                      {t.endDate ? ` · until ${t.endDate.toLocaleDateString('en-US')}` : ''}
                      {!t.active ? ' · paused' : ''}
                    </div>
                  </div>
                  <div className="money font-serif text-lg text-pen-blue">
                    {cur.symbol}
                    {major.toLocaleString('en-US', {
                      minimumFractionDigits: cur.decimals,
                      maximumFractionDigits: cur.decimals,
                    })}
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between gap-3 font-serif text-xs italic text-ink-faded">
                  <span>
                    {t.lastGeneratedDate
                      ? `last generated ${t.lastGeneratedDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
                      : 'never generated yet'}
                  </span>
                  <form action={deleteRecurring.bind(null, id, t.id)}>
                    <button
                      type="submit"
                      className="text-ink-faded hover:text-pen-red"
                      aria-label="Delete recurring entry"
                    >
                      delete
                    </button>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

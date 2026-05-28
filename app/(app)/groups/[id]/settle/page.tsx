import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { formatMoney } from '@/lib/currency';
import { recordPayment } from './actions';
import type { DebtEdge } from '@/lib/debt-simplify';

export default async function SettlePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) redirect('/login');

  const group = await db.group.findFirst({
    where: { id, members: { some: { userId: session.user.id } } },
    include: {
      members: { include: { user: { select: { id: true, name: true, email: true } } } },
    },
  });
  if (!group) notFound();

  const memberById = new Map(group.members.map((m) => [m.user.id, m.user]));
  const debts = ((group.simplifiedDebt as unknown as DebtEdge[]) ?? []).filter(Boolean);
  const youDebts = debts.filter((d) => d.from === session.user.id || d.to === session.user.id);

  return (
    <>
      <header className="mb-4 flex items-baseline justify-between">
        <h1 className="font-serif text-3xl text-ink">settle accounts</h1>
        <Link href={`/groups/${group.id}`} className="ghost">
          ← back
        </Link>
      </header>

      {youDebts.length === 0 ? (
        <p className="font-serif italic text-ink-faded">
          You&rsquo;re all settled in {group.name}. Nothing to pay or collect.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {youDebts.map((d, i) => {
            const fromU = memberById.get(d.from);
            const toU = memberById.get(d.to);
            const youOwe = d.from === session.user.id;
            return (
              <li
                key={i}
                className="rounded-md border border-paper-edge bg-paper p-4 shadow-[var(--shadow-page)]"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <div className="font-serif text-lg text-ink">
                    {youOwe ? 'you' : (fromU?.name ?? fromU?.email)}{' '}
                    <span className="font-script text-xl text-ink-faded">↝</span>{' '}
                    {!youOwe ? 'you' : (toU?.name ?? toU?.email)}
                  </div>
                  <div className="money font-serif text-xl text-pen-red">
                    {formatMoney(BigInt(d.amountMinor), d.currency)}
                  </div>
                </div>
                <form
                  action={recordPayment.bind(null, group.id)}
                  className="mt-3 flex flex-wrap items-end gap-2"
                >
                  <input type="hidden" name="fromUserId" value={d.from} />
                  <input type="hidden" name="toUserId" value={d.to} />
                  <input type="hidden" name="amountMinor" value={d.amountMinor} />
                  <input type="hidden" name="currency" value={d.currency} />
                  <label className="flex-1 min-w-[160px]">
                    <span className="block font-serif text-xs italic text-ink-faded">note</span>
                    <input
                      name="note"
                      placeholder="paid in cash"
                      className="mt-0.5 w-full appearance-none border-0 border-b border-dashed border-ink-faded bg-transparent pb-1 font-serif text-sm"
                    />
                  </label>
                  <button type="submit" className="seal seal--green">
                    record cash payment
                  </button>
                </form>
              </li>
            );
          })}
        </ul>
      )}

      {debts.length > youDebts.length ? (
        <>
          <div className="diary-divider"><span>others</span></div>
          <ul className="flex flex-col gap-2">
            {debts
              .filter((d) => d.from !== session.user.id && d.to !== session.user.id)
              .map((d, i) => {
                const fromU = memberById.get(d.from);
                const toU = memberById.get(d.to);
                return (
                  <li
                    key={i}
                    className="flex items-baseline justify-between gap-3 rounded-md border border-paper-edge bg-paper px-4 py-2 font-serif text-sm text-ink-muted"
                  >
                    <span>
                      {fromU?.name ?? fromU?.email}{' '}
                      <span className="font-script text-base text-ink-faded">↝</span>{' '}
                      {toU?.name ?? toU?.email}
                    </span>
                    <span className="money text-pen-red">
                      {formatMoney(BigInt(d.amountMinor), d.currency)}
                    </span>
                  </li>
                );
              })}
          </ul>
        </>
      ) : null}
    </>
  );
}

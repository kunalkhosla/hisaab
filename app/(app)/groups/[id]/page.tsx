import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { formatMoney } from '@/lib/currency';
import { convertAmount } from '@/lib/fx';
import type { DebtEdge } from '@/lib/debt-simplify';

async function DebtRow(props: {
  from: string;
  to: string;
  amountMinor: bigint;
  currency: string;
  youOwe: boolean;
  youAreOwed: boolean;
  displayCurrency: string;
}) {
  const conv = await convertAmount(props.amountMinor, props.currency, props.displayCurrency);
  const showConverted = !conv.fallback && conv.toCurrency !== props.currency;
  return (
    <li className="grid grid-cols-[auto_1fr_auto] items-center gap-3 py-2">
      <span className="monogram monogram-sm">{props.from[0]?.toUpperCase()}</span>
      <span className="font-serif text-lg text-ink">
        {props.youOwe ? 'you' : props.from}{' '}
        <span className="font-script mx-1 text-xl text-ink-faded">↝</span>{' '}
        {props.youAreOwed ? 'you' : props.to}
      </span>
      <span className="text-right">
        <span
          className={`money block font-serif text-lg ${props.youAreOwed ? 'text-pen-blue' : 'text-pen-red'}`}
        >
          {formatMoney(props.amountMinor, props.currency)}
        </span>
        {showConverted ? (
          <span
            className="money block font-serif text-xs italic text-ink-faded"
            title={`Rate ${conv.rate?.toFixed(4)} on ${conv.rateDate?.toLocaleDateString()}`}
          >
            ≈ {formatMoney(conv.toAmountMinor, conv.toCurrency)}
          </span>
        ) : null}
      </span>
    </li>
  );
}

export default async function GroupPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ q?: string; cat?: string }>;
}) {
  const { id } = await params;
  const { q, cat } = await searchParams;
  const queryTrim = (q ?? '').trim();
  const session = await auth();
  if (!session?.user) redirect('/login');

  const group = await db.group.findFirst({
    where: { id, members: { some: { userId: session.user.id } } },
    include: {
      members: {
        include: { user: { select: { id: true, name: true, email: true } } },
      },
      expenses: {
        where: {
          ...(queryTrim
            ? {
                OR: [
                  { description: { contains: queryTrim, mode: 'insensitive' } },
                  { paidBy: { name: { contains: queryTrim, mode: 'insensitive' } } },
                  { paidBy: { email: { contains: queryTrim, mode: 'insensitive' } } },
                ],
              }
            : {}),
          ...(cat ? { category: cat } : {}),
        },
        orderBy: { occurredAt: 'desc' },
        take: queryTrim || cat ? 200 : 25,
        include: { paidBy: { select: { name: true } } },
      },
    },
  });
  if (!group) notFound();

  const isFiltered = Boolean(queryTrim || cat);

  return (
    <>
      <header className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl text-ink">{group.name}</h1>
          <p className="font-script mt-0.5 text-lg text-ink-faded">
            {group.members.length} {group.members.length === 1 ? 'person' : 'people'} · base{' '}
            {group.baseCurrency}
          </p>
          <Link href={`/groups/${group.id}/members`} className="mt-2 inline-flex hover:opacity-80">
            {group.members.map(({ user }, i) => (
              <span
                key={user.id}
                className="monogram"
                style={{ marginLeft: i === 0 ? 0 : '-8px', boxShadow: '-2px 0 0 var(--color-paper)' }}
                title={user.name ?? user.email}
              >
                {(user.name ?? user.email)[0]?.toUpperCase()}
              </span>
            ))}
            <span className="ml-3 self-center font-serif text-xs italic text-ink-faded underline decoration-dashed underline-offset-2">
              manage
            </span>
          </Link>
        </div>
        <div className="flex flex-col items-end gap-2">
          <Link href="/groups" className="ghost">
            ← back
          </Link>
          <div className="flex flex-wrap gap-2 justify-end">
            <Link href={`/groups/${group.id}/activity`} className="ghost">
              activity
            </Link>
            <a
              href={`/groups/${group.id}/export`}
              className="ghost"
              title="Download all entries as CSV"
            >
              ⬇ csv
            </a>
            <Link href={`/groups/${group.id}/insights`} className="ghost">
              insights
            </Link>
            <Link href={`/groups/${group.id}/recurring`} className="ghost">
              recurring
            </Link>
            <Link href={`/groups/${group.id}/add`} className="seal">
              + add entry
            </Link>
          </div>
        </div>
      </header>

      {(() => {
        const debts = ((group.simplifiedDebt as unknown as DebtEdge[]) ?? []).filter(Boolean);
        const memberById = new Map(group.members.map((m) => [m.user.id, m.user]));
        const totalEntries = group.expenses.length;
        return (
          <>
            <div className="diary-divider">
              <span>
                simplified
                {debts.length > 0 ? (
                  <em className="ml-2 font-serif text-[11px] not-italic text-ink-faded">
                    · {totalEntries} entries collapsed to {debts.length} line{debts.length === 1 ? '' : 's'}
                  </em>
                ) : null}
              </span>
            </div>
            {debts.length === 0 ? (
              <div className="rounded-md border border-dashed border-ink-faded bg-paper p-5 font-serif italic text-ink-faded">
                Everyone&rsquo;s settled (or no entries yet). Add one with{' '}
                <Link href={`/groups/${group.id}/add`} className="underline decoration-dashed">
                  + add entry
                </Link>
                .
              </div>
            ) : (
              <section className="rounded-md border border-paper-edge bg-paper p-5 shadow-[var(--shadow-page)]">
                <ul className="divide-y divide-dashed divide-[color:var(--color-line-strong)]">
                  {debts.map((d, i) => {
                    const fromU = memberById.get(d.from);
                    const toU = memberById.get(d.to);
                    const youOwe = d.from === session!.user.id;
                    const youAreOwed = d.to === session!.user.id;
                    return (
                      <DebtRow
                        key={i}
                        from={fromU?.name ?? fromU?.email ?? '?'}
                        to={toU?.name ?? toU?.email ?? '?'}
                        amountMinor={BigInt(d.amountMinor)}
                        currency={d.currency}
                        youOwe={youOwe}
                        youAreOwed={youAreOwed}
                        displayCurrency={session!.user.displayCurrency}
                      />
                    );
                  })}
                </ul>
                <div className="mt-4 flex justify-end">
                  <Link href={`/groups/${group.id}/settle`} className="seal seal--green">
                    settle up
                  </Link>
                </div>
              </section>
            )}
          </>
        );
      })()}

      <div className="diary-divider">
        <span>
          {isFiltered ? (
            <>
              search results
              <em className="ml-2 font-serif text-[11px] not-italic text-ink-faded">
                · {group.expenses.length} match{group.expenses.length === 1 ? '' : 'es'}
              </em>
            </>
          ) : (
            'recent entries'
          )}
        </span>
      </div>

      <form
        method="GET"
        className="mb-3 flex flex-wrap items-center gap-2"
        action={`/groups/${group.id}`}
      >
        <input
          name="q"
          defaultValue={queryTrim}
          placeholder="search entries…"
          className="flex-1 min-w-[180px] appearance-none rounded-full border border-dashed border-ink-faded bg-paper px-4 py-2 font-serif text-sm text-ink placeholder:italic placeholder:text-ink-faded focus:border-margin focus:border-solid focus:outline-none"
        />
        <select
          name="cat"
          defaultValue={cat ?? ''}
          className="appearance-none rounded-full border border-dashed border-ink-faded bg-paper px-3 py-2 font-serif text-sm text-ink focus:outline-none"
        >
          <option value="">all categories</option>
          <option value="food">food</option>
          <option value="transport">transport</option>
          <option value="lodging">lodging</option>
          <option value="utilities">utilities</option>
          <option value="entertainment">fun</option>
          <option value="other">other</option>
        </select>
        <button type="submit" className="ghost">go</button>
        {isFiltered ? (
          <Link href={`/groups/${group.id}`} className="ghost">clear</Link>
        ) : null}
      </form>

      {group.expenses.length === 0 ? (
        <p className="font-serif italic text-ink-faded">
          {isFiltered ? 'No entries match this search.' : 'No entries yet. Use + add entry above.'}
        </p>
      ) : (
        <ul className="ruled">
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          {await Promise.all(
            group.expenses.map(async (e) => {
              const conv = await convertAmount(e.amountMinor, e.currency, session.user.displayCurrency);
              const showConverted = !conv.fallback && conv.toCurrency !== e.currency;
              return (
                <li
                  key={e.id}
                  className="grid min-h-[56px] grid-cols-[56px_1fr_auto] items-center gap-3 pl-1.5"
                >
                  <span className="font-script text-base leading-tight text-ink-faded">
                    {e.occurredAt.toLocaleDateString('en-US', { day: '2-digit' })}
                    <small className="block text-xs">
                      {e.occurredAt.toLocaleDateString('en-US', { month: 'short' })}
                    </small>
                  </span>
                  <span className="font-serif text-ink">
                    {e.description}
                    <em className="block text-xs italic text-ink-faded">
                      {e.paidBy.name ?? 'someone'} paid · {e.category}
                    </em>
                  </span>
                  <span className="text-right">
                    <span className="money block font-serif text-base text-pen-blue">
                      {formatMoney(e.amountMinor, e.currency)}
                    </span>
                    {showConverted ? (
                      <span
                        className="money block font-serif text-xs italic text-ink-faded"
                        title={`Rate ${conv.rate?.toFixed(4)} on ${conv.rateDate?.toLocaleDateString()}`}
                      >
                        ≈ {formatMoney(conv.toAmountMinor, conv.toCurrency)}
                      </span>
                    ) : null}
                    <Link
                      href={`/groups/${group.id}/expenses/${e.id}/edit`}
                      className="mt-1 inline-block font-serif text-[11px] italic text-ink-faded underline decoration-dashed underline-offset-2 hover:text-pen-blue"
                    >
                      edit
                    </Link>
                  </span>
                </li>
              );
            }),
          )}
        </ul>
      )}
    </>
  );
}

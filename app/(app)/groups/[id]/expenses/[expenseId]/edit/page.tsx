import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { CURRENCIES } from '@/lib/currency';
import { SplitInputs, type SplitMode } from '@/components/split-inputs';
import { PayerInputs } from '@/components/payer-inputs';
import { updateExpense, deleteExpense, addExpenseComment, deleteExpenseComment } from '../actions';
import { ensureUserCategories } from '@/lib/categories';

export default async function EditExpensePage({
  params,
}: {
  params: Promise<{ id: string; expenseId: string }>;
}) {
  const { id, expenseId } = await params;
  const session = await auth();
  if (!session?.user) redirect('/login');

  const group = await db.group.findFirst({
    where: { id, members: { some: { userId: session.user.id } } },
    include: { members: { include: { user: { select: { id: true, name: true, email: true } } } } },
  });
  if (!group) notFound();

  const expense = await db.expense.findFirst({
    where: { id: expenseId, groupId: id },
    include: {
      splits: { select: { userId: true, shareMinor: true, shareRatio: true } },
      payments: { select: { payerId: true, amountMinor: true } },
      comments: {
        orderBy: { createdAt: 'asc' },
        include: { author: { select: { id: true, name: true, email: true } } },
      },
    },
  });
  if (!expense) notFound();

  const updateAction = updateExpense.bind(null, id, expenseId);
  const deleteAction = deleteExpense.bind(null, id, expenseId);

  const userCategories = await ensureUserCategories(session.user.id);
  // Always include the expense's current category, even if the user
  // has since deleted it from their list — so the existing entry's
  // category still shows correctly when editing.
  const categories = userCategories.some((c) => c.label === expense.category)
    ? userCategories
    : [...userCategories, { id: '__legacy__', label: expense.category, sortOrder: 999 }];

  const decimals = CURRENCIES.find((c) => c.code === expense.currency)?.decimals ?? 2;
  const amountMajor = Number(expense.amountMinor) / 10 ** decimals;
  const dateIso = expense.occurredAt.toISOString().slice(0, 10);
  const participantIds = expense.splits.map((s) => s.userId);

  // Hydrate per-member values for the SplitInputs component.
  // exact: shareMinor in major units. percent/shares: stored shareRatio.
  const initialValues: Record<string, string> = {};
  for (const s of expense.splits) {
    if (expense.splitMode === 'exact') {
      initialValues[s.userId] = (Number(s.shareMinor) / 10 ** decimals).toString();
    } else if (s.shareRatio != null) {
      initialValues[s.userId] = String(s.shareRatio);
    }
  }

  return (
    <>
      <header className="mb-4 flex items-baseline justify-between">
        <h1 className="font-script text-4xl text-ink">edit entry</h1>
        <Link href={`/groups/${group.id}`} className="ghost">
          cancel
        </Link>
      </header>
      <p className="mb-6 font-serif italic text-ink-faded">
        editing in <strong className="not-italic">{group.name}</strong>
      </p>

      <form action={updateAction} className="max-w-[560px] space-y-6">
        <div className="flex flex-wrap gap-3">
          <label className="flex-1">
            <span className="block font-serif text-xs italic text-ink-faded">amount</span>
            <input
              name="amount"
              required
              inputMode="decimal"
              defaultValue={amountMajor.toString()}
              className="money mt-0.5 w-full appearance-none border-0 border-b-[1.5px] border-dashed border-ink-faded bg-transparent pb-1 font-serif text-4xl text-pen-blue focus:border-solid focus:border-margin focus:outline-none"
            />
          </label>
          <label className="w-[140px]">
            <span className="block font-serif text-xs italic text-ink-faded">currency</span>
            <select
              name="currency"
              defaultValue={expense.currency}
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
            defaultValue={expense.description}
            className="mt-0.5 w-full appearance-none border-0 border-b-[1.5px] border-dashed border-ink-faded bg-transparent pb-1 font-serif text-xl text-ink focus:border-solid focus:border-margin focus:outline-none"
          />
        </label>

        <PayerInputs
          members={group.members.map(({ user }) => user)}
          currentUserId={session.user.id}
          initial={(() => {
            // If multiple payments exist, hydrate them. Otherwise the
            // component renders the simple single-payer select using
            // expense.paidById as the default.
            if (expense.payments.length > 1) {
              return expense.payments.map((p) => ({
                payerId: p.payerId,
                amount: (Number(p.amountMinor) / 10 ** decimals).toFixed(decimals),
              }));
            }
            return [
              {
                payerId: expense.payments[0]?.payerId ?? expense.paidById,
                amount: amountMajor.toFixed(decimals),
              },
            ];
          })()}
        />

        <label className="block max-w-[240px]">
          <span className="block font-serif text-xs italic text-ink-faded">date</span>
          <input
            name="occurredAt"
            type="date"
            defaultValue={dateIso}
            className="mt-0.5 w-full appearance-none border-0 border-b-[1.5px] border-dashed border-ink-faded bg-transparent pb-1 font-serif text-base text-ink focus:outline-none"
          />
        </label>

        <SplitInputs
          members={group.members.map(({ user }) => user)}
          currentUserId={session.user.id}
          currencyDecimals={decimals}
          initial={{
            mode: expense.splitMode as SplitMode,
            participantIds,
            values: initialValues,
            items:
              expense.splitMode === 'items' && Array.isArray(expense.items)
                ? (expense.items as Array<{
                    name: string;
                    amountMinor: string | number;
                    participantIds: string[];
                  }>)
                : undefined,
          }}
        />

        <fieldset>
          <legend className="block font-serif text-xs italic text-ink-faded">category</legend>
          <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
            {categories.map((c) => (
              <label
                key={c.id}
                className="flex min-h-[56px] cursor-pointer flex-col items-center justify-center gap-1 rounded-[14px] border-[1.5px] border-dashed border-transparent px-2 py-2 font-serif text-xs text-ink-faded has-[input:checked]:border-solid has-[input:checked]:border-margin has-[input:checked]:bg-[color-mix(in_srgb,var(--t-accent)_6%,transparent)] has-[input:checked]:text-ink"
              >
                <input
                  type="radio"
                  name="category"
                  value={c.label}
                  defaultChecked={c.label === expense.category}
                  className="sr-only"
                />
                {c.label}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="flex items-center justify-between gap-3 pt-2">
          <button type="submit" className="seal">save changes</button>
        </div>
      </form>

      <div id="comments" className="diary-divider"><span>comments</span></div>
      {expense.comments.length === 0 ? (
        <p className="mb-3 font-serif italic text-ink-faded">
          No comments yet. Add context, IOUs, who-ate-what notes…
        </p>
      ) : (
        <ul className="mb-4 space-y-3">
          {expense.comments.map((c) => {
            const isMine = c.authorId === session.user.id;
            const who = isMine ? 'you' : (c.author.name ?? c.author.email);
            const initial = (c.author.name ?? c.author.email)[0]?.toUpperCase() ?? '?';
            return (
              <li key={c.id} className="flex items-start gap-3">
                <span className="monogram monogram-sm mt-0.5">{initial}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="font-serif text-sm text-ink">{who}</span>
                    <span className="font-serif text-[11px] italic text-ink-faded">
                      {c.createdAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </span>
                  </div>
                  <p className="mt-0.5 whitespace-pre-wrap font-serif text-base text-ink">{c.body}</p>
                </div>
                {isMine ? (
                  <form action={deleteExpenseComment.bind(null, id, expenseId, c.id)}>
                    <button
                      type="submit"
                      aria-label="Delete comment"
                      className="text-ink-faded hover:text-pen-red"
                    >
                      ×
                    </button>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <form action={addExpenseComment.bind(null, id, expenseId)} className="space-y-2">
        <label className="block">
          <span className="sr-only">Add a comment</span>
          <textarea
            name="body"
            required
            maxLength={500}
            rows={2}
            placeholder="add a note…"
            className="w-full appearance-none rounded-md border border-paper-edge bg-paper px-3 py-2 font-serif text-sm text-ink placeholder:italic placeholder:text-ink-faded focus:border-margin focus:outline-none"
          />
        </label>
        <button type="submit" className="ghost">post</button>
      </form>

      <div className="diary-divider"><span>danger zone</span></div>
      <form action={deleteAction}>
        <p className="mb-2 font-serif italic text-ink-faded">
          Deleting an expense recomputes balances for everyone in the group. This can&rsquo;t be undone.
        </p>
        <button type="submit" className="ghost" style={{ borderColor: 'var(--color-pen-red)', color: 'var(--color-pen-red)' }}>
          delete this entry
        </button>
      </form>
    </>
  );
}

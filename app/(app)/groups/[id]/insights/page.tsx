import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { convertAmount } from '@/lib/fx';
import { getCurrency } from '@/lib/currency';
import { MonthlyTrend, CategoryBars, PaidVsShare } from '@/components/charts';

type WindowKey = '30d' | '90d' | 'year' | 'all';
const WINDOWS: { key: WindowKey; label: string; days: number | null }[] = [
  { key: '30d', label: 'last 30d', days: 30 },
  { key: '90d', label: 'last 90d', days: 90 },
  { key: 'year', label: 'this year', days: null },
  { key: 'all', label: 'all time', days: null },
];

function pickWindow(raw: unknown): WindowKey {
  const v = String(raw ?? '');
  return WINDOWS.find((w) => w.key === v)?.key ?? 'all';
}

function windowCutoff(w: WindowKey): Date | null {
  const now = new Date();
  if (w === 'all') return null;
  if (w === 'year') return new Date(now.getFullYear(), 0, 1);
  const win = WINDOWS.find((x) => x.key === w);
  if (!win?.days) return null;
  const d = new Date(now);
  d.setDate(d.getDate() - win.days);
  return d;
}

export default async function GroupInsightsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ window?: string }>;
}) {
  const { id } = await params;
  const { window: rawWindow } = await searchParams;
  const win = pickWindow(rawWindow);
  const cutoff = windowCutoff(win);

  const session = await auth();
  if (!session?.user) redirect('/login');

  const group = await db.group.findFirst({
    where: { id, members: { some: { userId: session.user.id } } },
    include: {
      members: { include: { user: { select: { id: true, name: true, email: true } } } },
      expenses: {
        where: cutoff ? { occurredAt: { gte: cutoff } } : undefined,
        orderBy: { occurredAt: 'asc' },
        include: { splits: { select: { userId: true, shareMinor: true } } },
      },
    },
  });
  if (!group) notFound();

  const display = session.user.displayCurrency;
  const symbol = getCurrency(display).symbol;

  // Convert all expenses to display currency once.
  const convertedExpenses = await Promise.all(
    group.expenses.map(async (e) => {
      const conv = await convertAmount(e.amountMinor, e.currency, display);
      return {
        id: e.id,
        occurredAt: e.occurredAt,
        category: e.category,
        paidById: e.paidById,
        totalMajor: Number(conv.toAmountMinor) / 10 ** getCurrency(conv.toCurrency).decimals,
        splits: e.splits.map((s) => ({
          userId: s.userId,
          shareMajor:
            (Number(s.shareMinor) / Number(e.amountMinor)) *
            (Number(conv.toAmountMinor) / 10 ** getCurrency(conv.toCurrency).decimals),
        })),
      };
    }),
  );

  // ── Monthly trend ─────────────────────────────────────────────
  const monthlyMap = new Map<string, number>();
  for (const e of convertedExpenses) {
    const key = e.occurredAt.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
    monthlyMap.set(key, (monthlyMap.get(key) ?? 0) + e.totalMajor);
  }
  const monthly = Array.from(monthlyMap, ([month, total]) => ({ month, total: round2(total) }));

  // ── Category breakdown ───────────────────────────────────────
  const catMap = new Map<string, number>();
  for (const e of convertedExpenses) {
    catMap.set(e.category, (catMap.get(e.category) ?? 0) + e.totalMajor);
  }
  const categoryData = Array.from(catMap, ([category, total]) => ({
    category,
    total: round2(total),
  })).sort((a, b) => b.total - a.total);

  // ── Per-member paid vs share ─────────────────────────────────
  const memberById = new Map(group.members.map((m) => [m.user.id, m.user]));
  const pvsMap = new Map<string, { paid: number; share: number }>();
  for (const e of convertedExpenses) {
    const cur = pvsMap.get(e.paidById) ?? { paid: 0, share: 0 };
    cur.paid += e.totalMajor;
    pvsMap.set(e.paidById, cur);
    for (const s of e.splits) {
      const c = pvsMap.get(s.userId) ?? { paid: 0, share: 0 };
      c.share += s.shareMajor;
      pvsMap.set(s.userId, c);
    }
  }
  const paidVsShare = Array.from(pvsMap, ([userId, v]) => {
    const u = memberById.get(userId);
    const name = u?.id === session.user.id ? 'you' : (u?.name ?? u?.email ?? '?');
    return { name, paid: round2(v.paid), share: round2(v.share) };
  });

  // ── Top-line totals ──────────────────────────────────────────
  const totalSpend = convertedExpenses.reduce((acc, e) => acc + e.totalMajor, 0);
  const biggestCategory = categoryData[0]?.category ?? null;
  const topSpender = paidVsShare.reduce<typeof paidVsShare[number] | null>(
    (best, p) => (best === null || p.paid > best.paid ? p : best),
    null,
  );
  const avgPerEntry = convertedExpenses.length > 0 ? totalSpend / convertedExpenses.length : 0;

  return (
    <>
      <header className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="font-serif text-3xl text-ink">{group.name} · insights</h1>
        <Link href={`/groups/${group.id}`} className="ghost">
          ← back to group
        </Link>
      </header>

      {/* Window selector */}
      <div className="mb-4 inline-flex rounded-full border border-paper-edge bg-paper-deep p-1">
        {WINDOWS.map((w) => {
          const active = w.key === win;
          return (
            <Link
              key={w.key}
              href={`?window=${w.key}`}
              scroll={false}
              className={`rounded-full px-3 py-1 font-serif text-sm ${
                active
                  ? 'bg-paper text-ink shadow-[var(--shadow-page)]'
                  : 'text-ink-faded hover:text-ink'
              }`}
            >
              {w.label}
            </Link>
          );
        })}
      </div>

      {/* Top-line summary cards */}
      <section className="mb-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <SummaryCard
          label="total spent"
          value={`${symbol} ${round2(totalSpend).toLocaleString()}`}
        />
        <SummaryCard
          label="entries"
          value={String(convertedExpenses.length)}
          sublabel={
            convertedExpenses.length > 0
              ? `avg ${symbol} ${round2(avgPerEntry).toLocaleString()}`
              : undefined
          }
        />
        <SummaryCard
          label="biggest category"
          value={biggestCategory ?? '—'}
          sublabel={
            biggestCategory
              ? `${symbol} ${round2(categoryData[0].total).toLocaleString()}`
              : undefined
          }
        />
        <SummaryCard
          label="top spender"
          value={topSpender ? topSpender.name : '—'}
          sublabel={
            topSpender
              ? `${symbol} ${round2(topSpender.paid).toLocaleString()} paid`
              : undefined
          }
        />
      </section>

      {convertedExpenses.length === 0 ? (
        <p className="mt-8 font-serif italic text-ink-faded">
          No entries in this window. Try widening it.
        </p>
      ) : (
        <>
          <div className="diary-divider"><span>monthly trend</span></div>
          <div className="rounded-md border border-paper-edge bg-paper p-4 shadow-[var(--shadow-page)]">
            <MonthlyTrend data={monthly} symbol={symbol} />
          </div>

          <div className="diary-divider"><span>by category</span></div>
          <div className="rounded-md border border-paper-edge bg-paper p-4 shadow-[var(--shadow-page)]">
            <CategoryBars data={categoryData} symbol={symbol} />
          </div>

          <div className="diary-divider"><span>paid vs share, per person</span></div>
          <div className="rounded-md border border-paper-edge bg-paper p-4 shadow-[var(--shadow-page)]">
            <PaidVsShare data={paidVsShare} symbol={symbol} />
            <p className="mt-2 font-serif text-xs italic text-ink-faded">
              <span className="inline-block size-2 rounded-sm bg-pen-blue"></span> paid &middot;{' '}
              <span className="inline-block size-2 rounded-sm bg-pen-red"></span> own share
            </p>
          </div>
        </>
      )}

      <p className="mt-6 font-serif text-xs italic text-ink-faded">
        amounts shown in your display currency ({display}) — multi-currency expenses are converted at today&rsquo;s FX rate.
      </p>
    </>
  );
}

function SummaryCard({
  label,
  value,
  sublabel,
}: {
  label: string;
  value: string;
  sublabel?: string;
}) {
  return (
    <div className="rounded-md border border-paper-edge bg-paper p-3 shadow-[var(--shadow-page)]">
      <div className="font-serif text-[11px] uppercase tracking-wide text-ink-faded">{label}</div>
      <div className="mt-1 truncate font-serif text-xl text-ink">{value}</div>
      {sublabel ? (
        <div className="mt-0.5 truncate font-serif text-xs italic text-ink-faded">{sublabel}</div>
      ) : null}
    </div>
  );
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { getCurrency } from '@/lib/currency';

// CSV export of a group's ledger.
// GET /groups/[id]/export
// Returns the full expense + payment history as one CSV with a stable header.

function csvEscape(value: unknown): string {
  if (value == null) return '';
  const s = String(value);
  if (s.includes('"') || s.includes(',') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function fmtAmount(minor: bigint, currency: string) {
  const cur = getCurrency(currency);
  const major = Number(minor) / 10 ** cur.decimals;
  return major.toFixed(cur.decimals);
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const session = await auth();
  if (!session?.user) return new NextResponse('Unauthorized', { status: 401 });

  const group = await db.group.findFirst({
    where: { id, members: { some: { userId: session.user.id } } },
    include: {
      members: { include: { user: { select: { id: true, name: true, email: true } } } },
      expenses: {
        orderBy: { occurredAt: 'asc' },
        include: {
          paidBy: { select: { name: true, email: true } },
          splits: { include: { user: { select: { name: true, email: true } } } },
        },
      },
      payments: {
        orderBy: { occurredAt: 'asc' },
        include: {
          fromUser: { select: { name: true, email: true } },
          toUser: { select: { name: true, email: true } },
        },
      },
    },
  });
  if (!group) return new NextResponse('Not found', { status: 404 });

  const lines: string[] = [];
  lines.push(
    ['kind', 'date', 'description', 'category', 'currency', 'amount',
     'paid_by', 'from', 'to', 'split_mode', 'shares', 'note']
      .map(csvEscape)
      .join(','),
  );

  for (const e of group.expenses) {
    const sharesStr = e.splits
      .map((s) => `${s.user.name ?? s.user.email}=${fmtAmount(s.shareMinor, e.currency)}`)
      .join(' · ');
    lines.push(
      [
        'expense',
        e.occurredAt.toISOString().slice(0, 10),
        e.description,
        e.category,
        e.currency,
        fmtAmount(e.amountMinor, e.currency),
        e.paidBy.name ?? e.paidBy.email,
        '',
        '',
        e.splitMode,
        sharesStr,
        '',
      ]
        .map(csvEscape)
        .join(','),
    );
  }
  for (const p of group.payments) {
    lines.push(
      [
        'payment',
        p.occurredAt.toISOString().slice(0, 10),
        'cash payment',
        '',
        p.currency,
        fmtAmount(p.amountMinor, p.currency),
        '',
        p.fromUser.name ?? p.fromUser.email,
        p.toUser.name ?? p.toUser.email,
        p.method,
        '',
        p.note ?? '',
      ]
        .map(csvEscape)
        .join(','),
    );
  }

  const csv = lines.join('\n') + '\n';
  const filename = `hisaab-${group.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${
    new Date().toISOString().slice(0, 10)
  }.csv`;

  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}

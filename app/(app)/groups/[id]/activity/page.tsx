import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { formatMoney } from '@/lib/currency';

type ActivityPayload = {
  description?: string;
  amountMinor?: string;
  currency?: string;
  email?: string;
  userId?: string;
  expenseId?: string;
  fromUserId?: string;
  toUserId?: string;
  name?: string;
  mode?: string;
};

const KIND_LABEL: Record<string, { verb: string; emoji: string }> = {
  'group.created': { verb: 'created the group', emoji: '📒' },
  'member.added': { verb: 'added a member', emoji: '👤' },
  'member.left': { verb: 'left the group', emoji: '🚪' },
  'expense.added': { verb: 'added', emoji: '➕' },
  'expense.edited': { verb: 'edited', emoji: '✏️' },
  'expense.deleted': { verb: 'deleted', emoji: '🗑' },
  'payment.recorded': { verb: 'recorded a payment', emoji: '💵' },
};

function summarize(kind: string, payload: ActivityPayload, memberById: Map<string, string>): string {
  const k = KIND_LABEL[kind];
  if (!k) return kind;

  if (kind === 'expense.added' || kind === 'expense.edited' || kind === 'expense.deleted') {
    const amt =
      payload.amountMinor && payload.currency
        ? formatMoney(BigInt(payload.amountMinor), payload.currency)
        : '';
    return `${k.verb} "${payload.description ?? '(no description)'}"${amt ? ' · ' + amt : ''}`;
  }
  if (kind === 'payment.recorded') {
    const from = payload.fromUserId ? memberById.get(payload.fromUserId) ?? 'someone' : 'someone';
    const to = payload.toUserId ? memberById.get(payload.toUserId) ?? 'someone' : 'someone';
    const amt =
      payload.amountMinor && payload.currency
        ? formatMoney(BigInt(payload.amountMinor), payload.currency)
        : '';
    return `${from} → ${to}${amt ? ' · ' + amt : ''}`;
  }
  if (kind === 'member.added') {
    return `${k.verb}: ${payload.email ?? payload.userId ?? ''}`;
  }
  if (kind === 'group.created') {
    return `${k.verb} "${payload.name ?? ''}"`;
  }
  return k.verb;
}

export default async function GroupActivityPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) redirect('/login');

  const group = await db.group.findFirst({
    where: { id, members: { some: { userId: session.user.id } } },
    select: {
      id: true,
      name: true,
      members: { include: { user: { select: { id: true, name: true, email: true } } } },
      activities: {
        orderBy: { createdAt: 'desc' },
        take: 200,
        include: { actor: { select: { id: true, name: true, email: true } } },
      },
    },
  });
  if (!group) notFound();

  const memberById = new Map(group.members.map((m) => [m.user.id, m.user.name ?? m.user.email]));

  return (
    <>
      <header className="mb-4 flex items-baseline justify-between">
        <h1 className="font-serif text-3xl text-ink">{group.name} · activity</h1>
        <Link href={`/groups/${group.id}`} className="ghost">
          ← back
        </Link>
      </header>
      <p className="font-script text-lg text-ink-faded">
        {group.activities.length} {group.activities.length === 1 ? 'entry' : 'entries'} in the log
      </p>

      {group.activities.length === 0 ? (
        <p className="mt-6 font-serif italic text-ink-faded">No activity yet.</p>
      ) : (
        <ul className="mt-4 ruled">
          {group.activities.map((a) => {
            const k = KIND_LABEL[a.kind] ?? { emoji: '·', verb: a.kind };
            const actor =
              a.actor.id === session.user.id ? 'you' : (a.actor.name ?? a.actor.email);
            return (
              <li
                key={a.id}
                className="grid min-h-[56px] grid-cols-[56px_1fr_auto] items-center gap-3 pl-1.5"
              >
                <span className="font-script text-base leading-tight text-ink-faded">
                  {a.createdAt.toLocaleDateString('en-US', { day: '2-digit' })}
                  <small className="block text-xs">
                    {a.createdAt.toLocaleDateString('en-US', { month: 'short' })}
                  </small>
                </span>
                <span className="font-serif text-ink">
                  <span className="mr-2">{k.emoji}</span>
                  <strong className="font-semibold not-italic">{actor}</strong>{' '}
                  {summarize(a.kind, a.payload as ActivityPayload, memberById)}
                </span>
                <span className="font-serif text-xs italic text-ink-faded">
                  {a.createdAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

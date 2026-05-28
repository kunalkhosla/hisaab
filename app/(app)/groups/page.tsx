import Link from 'next/link';
import { auth } from '@/auth';
import { db } from '@/lib/db';

// Phase 1 stub: just lists groups by name. Real balances + simplified
// debt land in Phase 3.
export default async function GroupsPage() {
  const session = (await auth())!;

  const memberships = await db.groupMember.findMany({
    where: { userId: session.user.id },
    include: {
      group: {
        select: { id: true, name: true, baseCurrency: true, _count: { select: { members: true } } },
      },
    },
    orderBy: { joinedAt: 'desc' },
  });

  return (
    <>
      <h1 className="font-serif text-3xl text-ink">your diary</h1>
      <p className="font-script mt-0.5 text-lg text-ink-faded">
        {new Date().toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' })}
      </p>

      <div className="diary-divider">
        <span>open accounts</span>
      </div>

      {memberships.length === 0 ? (
        <div className="rounded-md border border-paper-edge bg-paper p-8 text-center shadow-[var(--shadow-page)]">
          <p className="font-script text-2xl text-ink">Your diary is empty.</p>
          <p className="mt-1 font-serif italic text-ink-faded">
            Start an account to begin keeping hisaab.
          </p>
          <Link href="/groups/new" className="seal mt-6 inline-flex">
            + create your first group
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {memberships.map(({ group }) => (
            <li key={group.id}>
              <Link
                href={`/groups/${group.id}`}
                className="grid grid-cols-[auto_1fr_auto] items-center gap-4 rounded-md border border-paper-edge bg-paper px-5 py-4 shadow-[var(--shadow-page)] transition hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)]"
              >
                <span className="monogram monogram-lg">
                  {group.name
                    .split(' ')
                    .slice(0, 2)
                    .map((w) => w[0])
                    .join('')
                    .toUpperCase()}
                </span>
                <div>
                  <div className="font-serif text-xl text-ink">{group.name}</div>
                  <div className="font-serif text-xs italic text-ink-faded">
                    {group._count.members} {group._count.members === 1 ? 'person' : 'people'} · base{' '}
                    {group.baseCurrency}
                  </div>
                </div>
                <span className="font-script text-2xl text-ink-faded">›</span>
              </Link>
            </li>
          ))}

          <li className="mt-2 text-center">
            <Link href="/groups/new" className="ghost inline-flex" style={{ borderColor: 'var(--color-margin)', color: 'var(--color-margin)' }}>
              + start a new account
            </Link>
          </li>
        </ul>
      )}
    </>
  );
}

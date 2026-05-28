import Link from 'next/link';
import { auth } from '@/auth';
import { db } from '@/lib/db';

export default async function InsightsTab() {
  const session = (await auth())!;
  const memberships = await db.groupMember.findMany({
    where: { userId: session.user.id },
    include: { group: { select: { id: true, name: true, _count: { select: { expenses: true } } } } },
    orderBy: { joinedAt: 'desc' },
  });

  return (
    <>
      <h1 className="font-serif text-3xl text-ink">insights</h1>
      <p className="mt-1 mb-6 font-serif italic text-ink-faded">
        pick a group to see its charts. cross-group insights arrive in V2.
      </p>

      {memberships.length === 0 ? (
        <p className="font-serif italic text-ink-faded">No groups yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {memberships.map(({ group }) => (
            <li key={group.id}>
              <Link
                href={`/groups/${group.id}/insights`}
                className="flex items-center justify-between rounded-md border border-paper-edge bg-paper px-4 py-3 font-serif text-base text-ink hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)]"
              >
                <span>
                  {group.name}{' '}
                  <em className="text-xs italic text-ink-faded">
                    · {group._count.expenses} entries
                  </em>
                </span>
                <span className="font-script text-2xl text-ink-faded">›</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

import Link from 'next/link';
import { auth } from '@/auth';
import { db } from '@/lib/db';

// The bottom-nav "+ add" tab. If you've got groups, it's a quick chooser;
// otherwise it nudges you to create one.
export default async function AddTab() {
  const session = (await auth())!;
  const memberships = await db.groupMember.findMany({
    where: { userId: session.user.id },
    include: { group: { select: { id: true, name: true } } },
    orderBy: { joinedAt: 'desc' },
  });

  if (memberships.length === 0) {
    return (
      <>
        <h1 className="font-serif text-3xl text-ink">add an entry</h1>
        <p className="mt-2 font-serif italic text-ink-faded">
          you don&rsquo;t have any groups yet. start one first.
        </p>
        <Link href="/groups/new" className="seal mt-6 inline-flex">
          + create a group
        </Link>
      </>
    );
  }

  return (
    <>
      <h1 className="font-serif text-3xl text-ink">add to which group?</h1>
      <ul className="mt-4 flex flex-col gap-2">
        {memberships.map(({ group }) => (
          <li key={group.id}>
            <Link
              href={`/groups/${group.id}/add`}
              className="flex items-center justify-between rounded-md border border-paper-edge bg-paper px-4 py-3 font-serif text-base text-ink hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)]"
            >
              {group.name}
              <span className="font-script text-2xl text-ink-faded">›</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

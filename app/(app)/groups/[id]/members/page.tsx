import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { inviteMember, removeMember, deleteGroup, leaveGroup } from './actions';

export default async function MembersPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) redirect('/login');

  const group = await db.group.findFirst({
    where: { id, members: { some: { userId: session.user.id } } },
    include: {
      members: {
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { joinedAt: 'asc' },
      },
      invites: { where: { acceptedAt: null }, orderBy: { createdAt: 'desc' } },
    },
  });
  if (!group) notFound();

  // Contacts that aren't yet in this group → shown as one-tap "+ add" buttons
  const memberIds = new Set(group.members.map((m) => m.user.id));
  const contacts = await db.friend.findMany({
    where: { ownerId: session.user.id, friendId: { notIn: Array.from(memberIds) } },
    include: { friend: { select: { id: true, name: true, email: true } } },
    orderBy: { addedAt: 'desc' },
  });

  const inviteWithGroup = inviteMember.bind(null, group.id);

  return (
    <>
      <header className="mb-4 flex items-baseline justify-between">
        <h1 className="font-serif text-3xl text-ink">{group.name} · members</h1>
        <Link href={`/groups/${group.id}`} className="ghost">
          ← back
        </Link>
      </header>

      <div className="diary-divider"><span>in the group</span></div>
      <ul className="flex flex-col gap-2">
        {group.members.map(({ user, role, joinedAt }) => (
          <li
            key={user.id}
            className="flex items-center justify-between gap-3 rounded-md border border-paper-edge bg-paper px-4 py-3"
          >
            <div className="flex items-center gap-3">
              <span className="monogram">{(user.name ?? user.email)[0]?.toUpperCase()}</span>
              <div>
                <div className="font-serif text-base text-ink">
                  {user.name ?? user.email}{' '}
                  {user.id === session.user.id ? (
                    <span className="text-xs italic text-ink-faded">(you)</span>
                  ) : null}
                </div>
                <div className="font-serif text-xs italic text-ink-faded">
                  {role} · joined {joinedAt.toLocaleDateString()}
                </div>
              </div>
            </div>
            {user.id !== session.user.id ? (
              <form action={removeMember.bind(null, group.id, user.id)}>
                <button className="ghost" type="submit">
                  remove
                </button>
              </form>
            ) : null}
          </li>
        ))}
      </ul>

      {group.invites.length > 0 ? (
        <>
          <div className="diary-divider"><span>pending invites</span></div>
          <ul className="flex flex-col gap-2">
            {group.invites.map((inv) => (
              <li
                key={inv.id}
                className="flex items-center justify-between rounded-md border border-dashed border-ink-faded bg-paper px-4 py-3 font-serif text-sm"
              >
                <span>{inv.email}</span>
                <span className="text-xs italic text-ink-faded">
                  expires {inv.expiresAt.toLocaleDateString()}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {contacts.length > 0 ? (
        <>
          <div className="diary-divider"><span>from your contacts</span></div>
          <ul className="flex flex-col gap-2">
            {contacts.map(({ friend }) => (
              <li
                key={friend.id}
                className="flex items-center justify-between gap-3 rounded-md border border-dashed border-pen-blue/40 bg-[rgb(31_58_95_/_0.04)] px-4 py-2"
              >
                <div className="flex items-center gap-3">
                  <span className="monogram monogram-sm">{(friend.name ?? friend.email)[0]?.toUpperCase()}</span>
                  <span className="font-serif text-sm text-ink">
                    {friend.name ?? friend.email}
                    {friend.name ? (
                      <span className="ml-2 text-xs italic text-ink-faded">{friend.email}</span>
                    ) : null}
                  </span>
                </div>
                <form action={inviteWithGroup}>
                  <input type="hidden" name="email" value={friend.email} />
                  <button type="submit" className="seal seal--ink" style={{ minHeight: '34px', padding: '4px 12px' }}>
                    + add
                  </button>
                </form>
              </li>
            ))}
          </ul>
          <p className="mt-2 font-serif text-xs italic text-ink-faded">
            don&rsquo;t see them? add by email below — or go to{' '}
            <Link href="/friends" className="underline decoration-dashed">/friends</Link> first.
          </p>
        </>
      ) : null}

      <div className="diary-divider"><span>invite by email</span></div>
      <form action={inviteWithGroup} className="flex flex-wrap items-end gap-3">
        <label className="flex-1">
          <span className="block font-serif text-xs italic text-ink-faded">their email</span>
          <input
            name="email"
            type="email"
            required
            placeholder="anjali@example.com"
            className="mt-0.5 w-full appearance-none border-0 border-b-[1.5px] border-dashed border-ink-faded bg-transparent pb-1 font-serif text-base text-ink focus:border-solid focus:border-margin focus:outline-none"
          />
        </label>
        <button type="submit" className="seal seal--ink">
          send invite
        </button>
      </form>
      <p className="mt-3 font-serif text-xs italic text-ink-faded">
        V1: existing users join the group instantly. New emails get an Invite row — they&rsquo;ll
        auto-join the group on their first sign-in with that email (magic-link email out of scope
        for V1).
      </p>

      <div className="diary-divider"><span>danger zone</span></div>

      {(() => {
        const isCreator = group.createdById === session!.user.id;
        return isCreator ? (
          <form action={deleteGroup.bind(null, group.id)} className="flex flex-wrap items-end gap-3">
            <p className="basis-full font-serif italic text-ink-faded">
              <strong className="not-italic text-pen-red">Delete</strong> permanently removes
              this group and every entry, payment, and shortcut tied to it. This cannot be undone.
              <br/>
              Type <code>DELETE</code> in the field below and submit to confirm.
            </p>
            <label className="flex-1">
              <span className="block font-serif text-xs italic text-ink-faded">type DELETE to confirm</span>
              <input
                name="confirm"
                required
                autoComplete="off"
                className="mt-0.5 w-full appearance-none border-0 border-b-[1.5px] border-dashed border-pen-red bg-transparent pb-1 font-serif text-base text-pen-red focus:outline-none"
              />
            </label>
            <button
              type="submit"
              className="ghost"
              style={{ borderColor: 'var(--color-pen-red)', color: 'var(--color-pen-red)' }}
            >
              delete this group
            </button>
          </form>
        ) : (
          <form action={leaveGroup.bind(null, group.id)}>
            <p className="mb-2 font-serif italic text-ink-faded">
              <strong className="not-italic">Leave</strong> removes you from this group. You can&rsquo;t
              leave if you have any expenses tied to it (settle/delete those first). Only the group&rsquo;s
              creator can delete the whole group.
            </p>
            <button
              type="submit"
              className="ghost"
              style={{ borderColor: 'var(--color-pen-red)', color: 'var(--color-pen-red)' }}
            >
              leave this group
            </button>
          </form>
        );
      })()}
    </>
  );
}

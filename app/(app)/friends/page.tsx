import Link from 'next/link';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { addContact, removeContact, createOneOnOneGroup } from './actions';
import { computeFriendBalances } from '@/lib/friend-balances';
import { getCurrency } from '@/lib/currency';

export default async function FriendsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; notfound?: string; added?: string; error?: string }>;
}) {
  const { q, notfound, added, error } = await searchParams;
  const session = await auth();
  if (!session?.user) redirect('/login');

  const contacts = await db.friend.findMany({
    where: { ownerId: session.user.id },
    include: { friend: { select: { id: true, name: true, email: true, image: true } } },
    orderBy: { addedAt: 'desc' },
  });
  const contactIds = new Set(contacts.map((c) => c.friendId));

  // Cross-group balance aggregation per contact (converted to display ccy)
  const balances = await computeFriendBalances(
    session.user.id,
    contacts.map((c) => c.friendId),
    session.user.displayCurrency,
  );
  const sym = getCurrency(session.user.displayCurrency).symbol;

  const query = (q ?? '').trim();
  const showSearch = query.length >= 2;
  const candidates = showSearch
    ? await db.user.findMany({
        where: {
          AND: [
            { id: { not: session.user.id } },
            { id: { notIn: Array.from(contactIds) } },
            {
              OR: [
                { email: { contains: query, mode: 'insensitive' } },
                { name: { contains: query, mode: 'insensitive' } },
              ],
            },
          ],
        },
        select: { id: true, email: true, name: true, image: true },
        take: 12,
      })
    : [];

  return (
    <>
      <h1 className="font-serif text-3xl text-ink">friends</h1>
      <p className="mt-1 mb-6 font-serif italic text-ink-faded">
        your hisaab address book. add by email, then start a 1:1 group with one tap.
      </p>

      {/* ── Search bar ────────────────────────────────────────────── */}
      <form method="GET" action="/friends" className="mb-3 flex flex-wrap items-center gap-2">
        <input
          name="q"
          defaultValue={query}
          placeholder="search by name or email (min 2 chars)"
          className="flex-1 min-w-[220px] appearance-none rounded-full border border-dashed border-ink-faded bg-paper px-4 py-2 font-serif text-sm text-ink placeholder:italic placeholder:text-ink-faded focus:border-margin focus:border-solid focus:outline-none"
        />
        <button type="submit" className="ghost">find</button>
        {query ? <Link href="/friends" className="ghost">clear</Link> : null}
      </form>

      {/* ── Notices ───────────────────────────────────────────────── */}
      {added ? (
        <p className="mb-3 font-serif text-xs italic text-stamp-green">added to your contacts.</p>
      ) : null}
      {notfound ? (
        <p className="mb-3 font-serif text-xs italic text-pen-red">
          <strong className="not-italic">{notfound}</strong> isn&rsquo;t on hisaab yet.
          Add them by email from any group&rsquo;s <code>/members</code> page — they&rsquo;ll
          auto-join when they sign in.
        </p>
      ) : null}
      {error === 'self' ? (
        <p className="mb-3 font-serif text-xs italic text-pen-red">that&rsquo;s you :)</p>
      ) : null}

      {/* ── Search results ────────────────────────────────────────── */}
      {showSearch ? (
        <>
          <div className="diary-divider"><span>search results</span></div>
          {candidates.length === 0 ? (
            <p className="font-serif italic text-ink-faded">
              No new users match &ldquo;{query}&rdquo;.
              {contactIds.size > 0 ? ' (already-added contacts are hidden.)' : ''}
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {candidates.map((u) => (
                <li
                  key={u.id}
                  className="flex items-center justify-between gap-3 rounded-md border border-paper-edge bg-paper px-4 py-3"
                >
                  <div className="flex items-center gap-3">
                    <span className="monogram">{(u.name ?? u.email)[0]?.toUpperCase()}</span>
                    <div>
                      <div className="font-serif text-base text-ink">{u.name ?? u.email}</div>
                      {u.name ? (
                        <div className="font-serif text-xs italic text-ink-faded">{u.email}</div>
                      ) : null}
                    </div>
                  </div>
                  <form action={addContact}>
                    <input type="hidden" name="email" value={u.email} />
                    <button type="submit" className="seal seal--ink" style={{ minHeight: '36px', padding: '6px 14px' }}>
                      + add
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}

      {/* ── Your contacts ─────────────────────────────────────────── */}
      <div className="diary-divider"><span>your contacts</span></div>
      {contacts.length === 0 ? (
        <p className="font-serif italic text-ink-faded">
          No contacts yet. Search by email or name above to add someone.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {contacts.map(({ friend, addedAt }) => {
            const bal = balances.get(friend.id);
            const net = bal?.netMajor ?? 0;
            const shared = bal?.sharedGroupCount ?? 0;
            return (
              <li
                key={friend.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-paper-edge bg-paper px-4 py-3"
              >
                <div className="flex items-center gap-3">
                  <span className="monogram">{(friend.name ?? friend.email)[0]?.toUpperCase()}</span>
                  <div>
                    <div className="font-serif text-base text-ink">
                      {friend.name ?? friend.email}
                    </div>
                    <div className="font-serif text-xs italic text-ink-faded">
                      {friend.email} · added {addedAt.toLocaleDateString()}
                    </div>
                    {shared > 0 ? (
                      net === 0 ? (
                        <div className="font-serif text-xs italic text-stamp-green">
                          settled across {shared} {shared === 1 ? 'group' : 'groups'}
                        </div>
                      ) : (
                        <div
                          className={`money font-serif text-sm ${
                            net > 0 ? 'text-pen-blue' : 'text-pen-red'
                          }`}
                        >
                          {net > 0 ? '+' : '−'} {sym} {Math.abs(net).toFixed(2)}
                          <em className="ml-1 text-xs italic text-ink-faded">
                            · across {shared} {shared === 1 ? 'group' : 'groups'}
                          </em>
                        </div>
                      )
                    ) : (
                      <div className="font-serif text-xs italic text-ink-faded">
                        no shared groups yet
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <form action={createOneOnOneGroup.bind(null, friend.id)}>
                    <button type="submit" className="seal" style={{ minHeight: '36px', padding: '6px 14px' }}>
                      + start 1:1 group
                    </button>
                  </form>
                  <form action={removeContact.bind(null, friend.id)}>
                    <button
                      type="submit"
                      aria-label="Remove contact"
                      title="Remove contact"
                      className="rounded-full border border-paper-edge bg-paper px-2 py-1 font-serif text-sm text-ink-faded hover:text-pen-red"
                    >
                      ×
                    </button>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

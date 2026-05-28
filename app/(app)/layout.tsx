import Link from 'next/link';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { Wordmark } from '@/components/wordmark';
import type { ThemeName } from '@/app/layout';

// Protected app shell: header + bottom nav. Re-reads the DB onboarded
// flag so that a freshly-onboarded user doesn't get bounced by a stale JWT.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { onboarded: true },
  });
  if (!user?.onboarded) redirect('/onboarding');

  const theme = (session.user.theme as ThemeName) ?? 'heritage';

  return (
    <>
      <main className="page-sheet">
        <header className="mb-6 flex items-center justify-between border-b-0 pb-3">
          <Link href="/groups" className="inline-flex items-baseline gap-3">
            <Wordmark theme={theme} />
          </Link>
          {/* Desktop-only: mobile uses the bottom-nav "you" tab */}
          <Link href="/profile" className="ghost hidden sm:inline-flex" aria-label="Your profile">
            you
          </Link>
        </header>

        {children}
      </main>

      {/* Bottom nav (mobile-first) */}
      <nav
        aria-label="primary"
        className="app-nav fixed inset-x-0 bottom-0 z-10 flex items-center justify-around px-2 pb-[calc(env(safe-area-inset-bottom)+6px)] pt-1.5 sm:hidden"
      >
        <NavLink href="/groups" label="diary" icon="nav-groups" active />
        <NavLink href="/friends" label="friends" icon="nav-friends" />
        <NavLink href="/add" label="add" icon="nav-add" emphasize />
        <NavLink href="/insights" label="insights" icon="nav-insights" />
        <NavLink href="/profile" label="you" icon="nav-profile" />
      </nav>
    </>
  );
}

function NavLink({
  href,
  label,
  icon,
  active,
  emphasize,
}: {
  href: string;
  label: string;
  icon: string;
  active?: boolean;
  emphasize?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`relative flex min-h-[48px] min-w-[56px] flex-col items-center gap-0.5 px-2 py-1.5 font-serif text-[11px] ${
        active ? 'text-ink' : 'text-ink-faded'
      }`}
    >
      <svg width={emphasize ? 28 : 22} height={emphasize ? 28 : 22} style={{ color: emphasize ? 'var(--color-pen-red)' : 'currentColor', stroke: 'currentColor', fill: 'none', strokeWidth: 1.6 }}>
        <use href={`/brand/flourishes.svg#${icon}`} />
      </svg>
      {label}
      {active ? (
        <span className="absolute bottom-0 left-1/2 h-0.5 w-4 -translate-x-1/2 rounded bg-margin opacity-75" />
      ) : null}
    </Link>
  );
}

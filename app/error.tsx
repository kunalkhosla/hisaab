'use client';

import { useEffect } from 'react';
import Link from 'next/link';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log to the server-side observability hook if you wire one up later;
    // for now, browser console keeps it visible during dev.
    console.error('[hisaab] error boundary:', error);
  }, [error]);

  return (
    <main className="page-sheet flex min-h-screen flex-col items-center justify-center text-center">
      <p className="font-script text-6xl leading-none text-pen-red">oops</p>
      <h1 className="mt-2 font-serif text-2xl text-ink">a stroke went wrong</h1>
      <p className="mt-2 max-w-[44ch] font-serif italic text-ink-faded">
        Something tripped on the way to that page. Try once more, or head back
        to your diary &mdash; the data is safe.
      </p>
      {error.digest ? (
        <p className="mt-1 font-serif text-xs italic text-ink-faded">ref: {error.digest}</p>
      ) : null}
      <div className="mt-6 flex gap-2">
        <button type="button" className="seal" onClick={reset}>
          try again
        </button>
        <Link href="/groups" className="ghost">
          back to diary
        </Link>
      </div>
    </main>
  );
}

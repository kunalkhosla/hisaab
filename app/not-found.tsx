import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="page-sheet flex min-h-screen flex-col items-center justify-center text-center">
      <p className="font-script text-7xl leading-none text-pen-red">404</p>
      <h1 className="mt-2 font-serif text-2xl text-ink">page missing from the diary</h1>
      <p className="mt-2 max-w-[40ch] font-serif italic text-ink-faded">
        Either the page you tried doesn&rsquo;t exist, or it was deleted. The
        rest of your hisaab is fine.
      </p>
      <div className="mt-6 flex gap-2">
        <Link href="/groups" className="seal">
          back to your diary
        </Link>
        <Link href="/about" className="ghost">
          about hisaab
        </Link>
      </div>
    </main>
  );
}

import Image from 'next/image';
import { redirect } from 'next/navigation';
import { auth, signIn } from '@/auth';

export default async function LoginPage() {
  const session = await auth();
  if (session?.user) {
    redirect(session.user.onboarded ? '/groups' : '/onboarding');
  }

  const devBypass = process.env.AUTH_DEV_BYPASS === '1';
  const devDefaultEmail = process.env.DEV_DEFAULT_EMAIL ?? '';
  const devDefaultName = process.env.DEV_DEFAULT_NAME ?? '';

  async function signInWithGoogle() {
    'use server';
    await signIn('google', { redirectTo: '/' });
  }

  async function signInDev(formData: FormData) {
    'use server';
    await signIn('dev', {
      email: formData.get('email'),
      name: formData.get('name'),
      redirectTo: '/',
    });
  }

  return (
    <main className="page-sheet flex min-h-screen flex-col items-center justify-center">
      <div className="w-full max-w-[420px] text-center">
        <Image
          src="/brand/wordmark.svg"
          alt="Hisaab"
          width={280}
          height={96}
          priority
          className="mx-auto mb-6 h-auto w-[260px] max-w-[80%]"
        />

        <p className="font-serif text-ink-muted italic">the family diary, digitized.</p>
        <p className="font-script mt-1 mb-10 text-lg text-ink-faded">
          after Badi Mummy&rsquo;s hisaab wali diary.
        </p>

        <form action={signInWithGoogle}>
          <button
            type="submit"
            className="inline-flex min-h-[52px] items-center gap-3 rounded-[14px] border-[1.5px] border-ink-faded bg-paper px-5 font-serif text-base text-ink shadow-[var(--shadow-page)] transition hover:-translate-y-px hover:border-ink"
          >
            <svg width="22" height="22" viewBox="0 0 48 48" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M44.5 20H24v8.5h11.7C34.7 33.4 30 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 8 3l6-6C34.5 5 29.6 3 24 3 12.4 3 3 12.4 3 24s9.4 21 21 21c10.5 0 20-7.6 20-21 0-1.3-.2-2.7-.5-4z"
              />
              <path
                fill="#34A853"
                d="M6.3 14.7l7 5.1C15 16.2 19.1 13 24 13c3 0 5.8 1.1 8 3l6-6C34.5 6 29.6 4 24 4c-7.9 0-14.6 4.5-18 11l.3-.3z"
              />
              <path
                fill="#FBBC04"
                d="M24 45c5.5 0 10.4-1.9 14.2-5l-6.6-5.4c-2 1.4-4.6 2.3-7.6 2.3-5.9 0-10.9-3.9-12.7-9.2l-7 5.4C7.4 40.5 14.9 45 24 45z"
              />
              <path
                fill="#EA4335"
                d="M44.5 20H24v8.5h11.7c-.7 2-2 3.7-3.7 5l6.6 5.4C42.4 35.6 45 30.2 45 24c0-1.3-.2-2.7-.5-4z"
              />
            </svg>
            Continue with Google
          </button>
        </form>

        <p className="mt-10 font-serif text-xs italic text-ink-faded">
          no passwords. no ads.
          <br />
          your hisaab stays on Kunal&rsquo;s home server.
        </p>

        {devBypass ? (
          <details className="mt-10 text-left">
            <summary className="cursor-pointer text-center font-serif text-xs italic text-pen-blue underline decoration-dashed underline-offset-2">
              dev sign-in (Google OAuth not yet wired)
            </summary>
            <form action={signInDev} className="mt-3 space-y-2 rounded-md border border-dashed border-ink-faded p-4">
              <label className="block">
                <span className="block font-serif text-xs italic text-ink-faded">name</span>
                <input
                  name="name"
                  defaultValue={devDefaultName}
                  className="mt-0.5 w-full border-0 border-b border-dashed border-ink-faded bg-transparent pb-1 font-serif text-base"
                />
              </label>
              <label className="block">
                <span className="block font-serif text-xs italic text-ink-faded">email</span>
                <input
                  name="email"
                  type="email"
                  required
                  defaultValue={devDefaultEmail}
                  className="mt-0.5 w-full border-0 border-b border-dashed border-ink-faded bg-transparent pb-1 font-serif text-base"
                />
              </label>
              <button type="submit" className="seal seal--ink mt-2 w-full">
                continue as dev user
              </button>
              <p className="font-serif text-[11px] italic text-ink-faded">
                creates a real User row in the DB. set <code>AUTH_DEV_BYPASS=0</code> to hide this.
              </p>
            </form>
          </details>
        ) : null}
      </div>
    </main>
  );
}

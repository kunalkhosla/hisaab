import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { CURRENCIES } from '@/lib/currency';
import { saveOnboarding } from './actions';

export default async function OnboardingPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');
  if (session.user.onboarded) redirect('/groups');

  const defaultName = session.user.name ?? '';
  const defaultCurrency = session.user.displayCurrency ?? 'USD';
  // First-page picker shows 6 common; the dropdown below covers the rest.
  const featured = ['USD', 'INR', 'EUR', 'GBP', 'AED', 'JPY'];

  return (
    <main className="page-sheet flex min-h-screen items-center justify-center">
      <form action={saveOnboarding} className="w-full max-w-[480px]">
        <h1 className="font-script text-5xl leading-tight text-ink">
          Welcome, <span className="text-pen-red">{defaultName.split(' ')[0] || 'friend'}</span>.
        </h1>
        <p className="mt-2 mb-8 font-serif text-base italic text-ink-muted">
          Two quick things, then we&rsquo;ll open your first page.
        </p>

        {/* Step 1: name */}
        <div className="mt-6 mb-2 flex items-baseline gap-3 font-script text-lg text-ink-faded">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border-[1.5px] border-margin font-serif text-sm font-semibold text-margin">
            1
          </span>
          <span>what should the others see?</span>
        </div>
        <label className="block">
          <span className="block font-serif text-xs italic text-ink-faded">your name</span>
          <input
            name="name"
            required
            defaultValue={defaultName}
            className="mt-1 w-full appearance-none border-0 border-b-[1.5px] border-dashed border-ink-faded bg-transparent pb-2 font-serif text-xl text-ink focus:border-margin focus:border-solid focus:outline-none"
          />
        </label>

        {/* Step 2: display currency */}
        <div className="mt-8 mb-2 flex items-baseline gap-3 font-script text-lg text-ink-faded">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border-[1.5px] border-margin font-serif text-sm font-semibold text-margin">
            2
          </span>
          <span>your display currency</span>
        </div>
        <p className="mb-3 max-w-[32ch] font-serif text-xs italic text-ink-faded">
          we&rsquo;ll show every balance in this currency, no matter what your friends entered it
          in. you can change this anytime.
        </p>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {CURRENCIES.filter((c) => featured.includes(c.code)).map((c) => (
            <label
              key={c.code}
              className="flex min-h-[56px] cursor-pointer items-center gap-2 rounded-[14px] border-[1.5px] border-dashed border-ink-faded px-3 py-3 font-serif text-sm has-[input:checked]:border-solid has-[input:checked]:border-margin has-[input:checked]:bg-[color-mix(in_srgb,var(--t-accent)_5%,transparent)]"
            >
              <input
                type="radio"
                name="displayCurrency"
                value={c.code}
                defaultChecked={c.code === defaultCurrency}
                className="sr-only"
              />
              <span className="money min-w-6 text-center text-lg text-pen-blue">{c.symbol}</span>
              <span>
                {c.code}
                <br />
                <small className="font-serif text-xs text-ink-faded">{c.name}</small>
              </span>
            </label>
          ))}
        </div>

        <details className="mt-3">
          <summary className="cursor-pointer font-serif text-xs italic text-pen-blue underline decoration-dashed underline-offset-2">
            see all {CURRENCIES.length} currencies →
          </summary>
          <select
            name="displayCurrencyOther"
            defaultValue=""
            className="mt-2 w-full appearance-none border-0 border-b-[1.5px] border-dashed border-ink-faded bg-transparent pb-2 font-serif text-base text-ink focus:outline-none"
          >
            <option value="">— pick another —</option>
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.symbol} {c.code} · {c.name}
              </option>
            ))}
          </select>
        </details>

        <div className="mt-10 flex items-center justify-between gap-3">
          <span className="max-w-[32ch] font-serif text-xs italic text-ink-faded">
            you can change either of these later in <em>you → settings</em>.
          </span>
          <button type="submit" className="seal">
            open the diary
          </button>
        </div>
      </form>
    </main>
  );
}

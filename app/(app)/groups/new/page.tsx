import { CURRENCIES } from '@/lib/currency';
import { createGroup } from './actions';

export default function NewGroupPage() {
  return (
    <>
      <h1 className="font-serif text-3xl text-ink">start a new account</h1>
      <p className="mt-1 mb-8 font-serif italic text-ink-faded">
        a group is one shared ledger. roommates, a trip, a household, anything.
      </p>

      <form action={createGroup} className="max-w-[480px] space-y-6">
        <label className="block">
          <span className="block font-serif text-xs italic text-ink-faded">group name</span>
          <input
            name="name"
            required
            autoFocus
            placeholder="Goa Trip 2026"
            className="mt-1 w-full appearance-none border-0 border-b-[1.5px] border-dashed border-ink-faded bg-transparent pb-2 font-serif text-xl text-ink focus:border-solid focus:border-margin focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="block font-serif text-xs italic text-ink-faded">base currency</span>
          <select
            name="baseCurrency"
            defaultValue="USD"
            className="mt-1 w-full appearance-none border-0 border-b-[1.5px] border-dashed border-ink-faded bg-transparent pb-2 font-serif text-lg text-ink focus:outline-none"
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.symbol} {c.code} · {c.name}
              </option>
            ))}
          </select>
          <span className="mt-1 block font-serif text-xs italic text-ink-faded">
            the group&rsquo;s ledger is kept in this currency. members can still enter expenses in
            their own currency — we convert at display time.
          </span>
        </label>

        <button type="submit" className="seal mt-6">
          open the page
        </button>
      </form>
    </>
  );
}

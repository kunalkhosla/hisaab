import Link from 'next/link';
import Image from 'next/image';

export default function AboutPage() {
  return (
    <>
      <h1 className="font-serif text-3xl text-ink">about hisaab</h1>
      <p className="font-script mt-1 text-lg text-ink-faded">the diary, digitized.</p>

      <div className="diary-divider"><span>where this name came from</span></div>

      <div className="space-y-4 font-serif text-base leading-relaxed text-ink max-w-[60ch]">
        <p>
          When Kunal&rsquo;s paternal grandmother &mdash; <em className="not-italic font-semibold">Badi
          Mummy</em> &mdash; ran her household, she kept a small notebook with her
          everywhere. Cream pages, a vermilion margin down the left, a fountain
          pen tucked into the spine. Anyone in the family who borrowed money,
          paid for groceries, or covered a meal for a cousin ended up in that
          notebook.
        </p>
        <p>
          The family called it <em className="not-italic">Badi Mummy ki hisaab wali diary</em> &mdash;
          Badi Mummy&rsquo;s account-keeping diary. <strong className="not-italic">Hisaab</strong>{' '}
          (Hindi/Urdu) means &ldquo;account, reckoning, calculation.&rdquo; The diary was the
          family ledger.
        </p>
        <p>
          This app is its digital descendant. Same idea, same warmth, same
          purpose &mdash; track who paid for what so nothing accidentally falls on
          one person. With a few additions Badi Mummy didn&rsquo;t need:
          multi-currency for family scattered across countries, a simplified-debt
          graph so settling up is one cash payment instead of five, and a button
          that exports the whole thing as a spreadsheet.
        </p>
        <p>
          No ads. No paywall. No selling your data. Your hisaab lives on a
          server in Kunal&rsquo;s home, backed up nightly.
        </p>
      </div>

      <div className="diary-divider"><span>the page-corner seal</span></div>
      <div className="flex items-start gap-6">
        <svg width="84" height="84" style={{ color: 'var(--color-pen-red)' }}>
          <use href="/brand/flourishes.svg#bmhd-seal" />
        </svg>
        <p className="font-serif text-sm italic text-ink-faded max-w-[40ch]">
          <strong className="not-italic">BMHD</strong> = <em className="not-italic">Badi Mummy ki
          Hisaab wali Diary</em>. You&rsquo;ll see this seal on a few pages around
          the app &mdash; it&rsquo;s our quiet nod to where the name came from.
        </p>
      </div>

      <div className="diary-divider"><span>built by</span></div>
      <p className="font-serif italic text-ink-faded">
        Kunal Khosla &middot;{' '}
        <Link href="/install" className="underline decoration-dashed">install hisaab</Link>{' '}
        on your phone, or read the{' '}
        <a
          href="https://github.com/kunalkhosla/hisaab"
          className="underline decoration-dashed"
          target="_blank"
          rel="noreferrer"
        >
          source on GitHub
        </a>
        .
      </p>

      <div className="mt-8 flex justify-center">
        <Image
          src="/brand/wordmark.svg"
          alt="Hisaab"
          width={220}
          height={76}
          className="h-[76px] w-auto opacity-80"
        />
      </div>
    </>
  );
}

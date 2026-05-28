import type { ThemeName } from '@/app/layout';

export function Wordmark({ theme }: { theme: ThemeName }) {
  if (theme === 'minimal') {
    return (
      <span
        aria-label="Hisaab"
        className="font-serif inline-flex items-baseline text-[18px] font-bold tracking-[-0.02em] text-ink"
      >
        hisaab
        <span
          aria-hidden
          className="ml-[3px] inline-block h-[6px] w-[6px] -translate-y-[1px] rounded-full"
          style={{ background: 'var(--t-accent)' }}
        />
      </span>
    );
  }

  if (theme === 'playful') {
    return (
      <span
        aria-label="Hisaab"
        className="font-serif text-[22px] font-extrabold tracking-[-0.025em] text-ink"
      >
        Hi<span style={{ color: 'var(--t-accent)' }}>saab</span>
      </span>
    );
  }

  // heritage (default)
  return (
    <span aria-label="Hisaab" className="inline-flex items-baseline gap-2">
      <span
        className="font-serif text-[24px] font-medium tracking-[-0.02em] text-ink"
        style={{ fontVariationSettings: '"opsz" 48' }}
      >
        Hisaab
      </span>
      <span
        aria-hidden
        className="font-deva text-[13px]"
        style={{ color: 'var(--t-accent)' }}
      >
        हिसाब
      </span>
    </span>
  );
}

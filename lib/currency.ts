// ── Currency reference data ──────────────────────────────────────
// Symbol + locale used for display formatting. `decimals` is the
// number of minor units (2 for most, 0 for JPY, etc.) — used when
// converting between user input and Expense.amountMinor.

export type CurrencyCode = (typeof CURRENCIES)[number]['code'];

export const CURRENCIES = [
  { code: 'USD', symbol: '$',    name: 'US Dollar',     locale: 'en-US', decimals: 2 },
  { code: 'INR', symbol: '₹',    name: 'Indian Rupee',  locale: 'en-IN', decimals: 2 },
  { code: 'EUR', symbol: '€',    name: 'Euro',          locale: 'de-DE', decimals: 2 },
  { code: 'GBP', symbol: '£',    name: 'Pound',         locale: 'en-GB', decimals: 2 },
  { code: 'AED', symbol: 'د.إ',  name: 'UAE Dirham',    locale: 'ar-AE', decimals: 2 },
  { code: 'JPY', symbol: '¥',    name: 'Yen',           locale: 'ja-JP', decimals: 0 },
  { code: 'CAD', symbol: 'C$',   name: 'Canadian $',    locale: 'en-CA', decimals: 2 },
  { code: 'AUD', symbol: 'A$',   name: 'Australian $',  locale: 'en-AU', decimals: 2 },
  { code: 'SGD', symbol: 'S$',   name: 'Singapore $',   locale: 'en-SG', decimals: 2 },
  { code: 'CHF', symbol: 'CHF',  name: 'Swiss Franc',   locale: 'de-CH', decimals: 2 },
  { code: 'CNY', symbol: '¥',    name: 'Chinese Yuan',  locale: 'zh-CN', decimals: 2 },
  { code: 'HKD', symbol: 'HK$',  name: 'Hong Kong $',   locale: 'en-HK', decimals: 2 },
  { code: 'NZD', symbol: 'NZ$',  name: 'New Zealand $', locale: 'en-NZ', decimals: 2 },
  { code: 'THB', symbol: '฿',    name: 'Thai Baht',     locale: 'th-TH', decimals: 2 },
  { code: 'PKR', symbol: '₨',    name: 'Pakistani Rs',  locale: 'en-PK', decimals: 2 },
] as const;

const BY_CODE = new Map<string, (typeof CURRENCIES)[number]>(
  CURRENCIES.map((c) => [c.code, c]),
);

export function getCurrency(code: string) {
  return BY_CODE.get(code) ?? CURRENCIES[0]; // fall back to USD
}

/**
 * Convert a human-typed amount string (e.g. "1,234.50") into integer
 * minor units in the target currency (e.g. 123450n for USD, 1235n for JPY).
 * Returns null if the input doesn't parse.
 */
export function toMinor(input: string, currencyCode: string): bigint | null {
  const cur = getCurrency(currencyCode);
  // Accept commas as thousands sep, allow "."/"," for decimal
  // Use the en-US convention internally; UI is responsible for locale parsing
  const cleaned = input.replace(/[,\s]/g, '').trim();
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  const factor = 10 ** cur.decimals;
  // Use Math.round to avoid float drift on values like 0.1
  return BigInt(Math.round(num * factor));
}

/**
 * Format integer minor units as a human-readable money string with the
 * currency symbol. e.g. (123450n, "USD") -> "$1,234.50".
 */
export function formatMoney(minor: bigint | number, currencyCode: string): string {
  const cur = getCurrency(currencyCode);
  const num = (typeof minor === 'bigint' ? Number(minor) : minor) / 10 ** cur.decimals;
  // Intl.NumberFormat with currency style respects locale conventions
  try {
    return new Intl.NumberFormat(cur.locale, {
      style: 'currency',
      currency: cur.code,
      minimumFractionDigits: cur.decimals,
      maximumFractionDigits: cur.decimals,
    }).format(num);
  } catch {
    return `${cur.symbol} ${num.toFixed(cur.decimals)}`;
  }
}

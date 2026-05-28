// ── FX conversion ────────────────────────────────────────────────
// Reads daily snapshots from the FxRate table (filled by
// scripts/update-fx-rates.ts). Conversion happens only at DISPLAY
// time; the ledger (Expense.amountMinor) stays in the expense's
// native currency forever.

import { db } from '@/lib/db';
import { getCurrency } from '@/lib/currency';

export type ConversionResult = {
  fromAmountMinor: bigint;
  fromCurrency: string;
  toAmountMinor: bigint;
  toCurrency: string;
  /** Multiplicative rate applied (1 unit of from = rate units of to). null if same currency. */
  rate: number | null;
  /** The FxRate.date used. null if same currency or rate not found. */
  rateDate: Date | null;
  /** If true, no rate was found and we returned the original amount unchanged. */
  fallback: boolean;
};

/**
 * Convert a single amount. Same-currency is free. Otherwise hits the
 * FxRate table for the latest available rate (any date <= today).
 */
export async function convertAmount(
  amountMinor: bigint,
  from: string,
  to: string,
): Promise<ConversionResult> {
  if (from === to) {
    return {
      fromAmountMinor: amountMinor,
      fromCurrency: from,
      toAmountMinor: amountMinor,
      toCurrency: to,
      rate: null,
      rateDate: null,
      fallback: false,
    };
  }

  // Try direct from→to; if missing, try via USD; else fallback to passthrough.
  const direct = await db.fxRate.findFirst({
    where: { base: from, quote: to },
    orderBy: { date: 'desc' },
  });
  if (direct) {
    return convert(amountMinor, from, to, direct.rate, direct.date);
  }

  const fromUsd = from === 'USD' ? null : await db.fxRate.findFirst({
    where: { base: from, quote: 'USD' },
    orderBy: { date: 'desc' },
  });
  const usdTo = to === 'USD' ? null : await db.fxRate.findFirst({
    where: { base: 'USD', quote: to },
    orderBy: { date: 'desc' },
  });

  if (from === 'USD' && usdTo) {
    return convert(amountMinor, from, to, usdTo.rate, usdTo.date);
  }
  if (to === 'USD' && fromUsd) {
    return convert(amountMinor, from, to, fromUsd.rate, fromUsd.date);
  }
  if (fromUsd && usdTo) {
    const composite = fromUsd.rate * usdTo.rate;
    const composedDate = fromUsd.date > usdTo.date ? usdTo.date : fromUsd.date;
    return convert(amountMinor, from, to, composite, composedDate);
  }

  // No rate found — show original amount in target's display, flagged
  return {
    fromAmountMinor: amountMinor,
    fromCurrency: from,
    toAmountMinor: amountMinor, // pass through
    toCurrency: from, // tell the caller we couldn't convert
    rate: null,
    rateDate: null,
    fallback: true,
  };
}

function convert(
  amountMinor: bigint,
  from: string,
  to: string,
  rate: number,
  rateDate: Date,
): ConversionResult {
  const fromCur = getCurrency(from);
  const toCur = getCurrency(to);
  const fromMajor = Number(amountMinor) / 10 ** fromCur.decimals;
  const toMajor = fromMajor * rate;
  const toMinor = BigInt(Math.round(toMajor * 10 ** toCur.decimals));
  return {
    fromAmountMinor: amountMinor,
    fromCurrency: from,
    toAmountMinor: toMinor,
    toCurrency: to,
    rate,
    rateDate,
    fallback: false,
  };
}

/**
 * Pull today's FX rates from exchangerate.host (free, no key) and
 * upsert into the FxRate table. Run daily on hestia via cron. The
 * data model assumes USD is the pivot — we fetch USD-base rates for
 * every currency Hisaab supports, and the convertAmount helper falls
 * back to USD-pivot triangulation for currency pairs we didn't store
 * directly.
 *
 * Usage:
 *   npm run fx:update
 *
 * Idempotent — safe to run multiple times per day; uses (date, base, quote) PK.
 */

import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { CURRENCIES } from '../lib/currency';

const FX_API_BASE = process.env.FX_API_BASE ?? 'https://api.exchangerate.host';

async function main() {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
  const db = new PrismaClient({ adapter });

  const quotes = CURRENCIES.map((c) => c.code).filter((c) => c !== 'USD');
  const url = `${FX_API_BASE}/latest?base=USD&symbols=${quotes.join(',')}`;
  console.log(`Fetching ${url}`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`FX fetch failed: HTTP ${res.status} ${await res.text()}`);
  }
  const json = (await res.json()) as { date?: string; rates?: Record<string, number> };
  if (!json.rates || typeof json.rates !== 'object') {
    throw new Error(`Bad FX response: ${JSON.stringify(json).slice(0, 200)}`);
  }
  const date = new Date(json.date ?? new Date().toISOString().slice(0, 10));

  let wrote = 0;
  for (const [quote, rate] of Object.entries(json.rates)) {
    if (typeof rate !== 'number' || !Number.isFinite(rate)) continue;
    await db.fxRate.upsert({
      where: { date_base_quote: { date, base: 'USD', quote } },
      update: { rate },
      create: { date, base: 'USD', quote, rate },
    });
    // Also store the inverse for convenience (saves a triangulation step)
    const inv = 1 / rate;
    await db.fxRate.upsert({
      where: { date_base_quote: { date, base: quote, quote: 'USD' } },
      update: { rate: inv },
      create: { date, base: quote, quote: 'USD', rate: inv },
    });
    wrote += 2;
  }

  console.log(`Wrote ${wrote} FxRate rows for ${date.toISOString().slice(0, 10)}`);
  await db.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

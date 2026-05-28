/**
 * Seed FxRate with a hardcoded snapshot of common rates so the app
 * has something to convert with even when offline / before the daily
 * cron has fired. Approximate mid-market rates as of 2026-05.
 * Run via:  npx tsx scripts/seed-fx-fallback.ts
 */

import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

// USD as the pivot. Numbers are approximate; the daily cron overwrites
// these with the real rate once it runs.
const USD_RATES: Record<string, number> = {
  INR: 84.1,
  EUR: 0.92,
  GBP: 0.78,
  AED: 3.67,
  JPY: 156.4,
  CAD: 1.37,
  AUD: 1.51,
  SGD: 1.34,
  CHF: 0.88,
  CNY: 7.24,
  HKD: 7.81,
  NZD: 1.65,
  THB: 36.7,
  PKR: 278.0,
};

async function main() {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
  const db = new PrismaClient({ adapter });

  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);

  let n = 0;
  for (const [quote, rate] of Object.entries(USD_RATES)) {
    await db.fxRate.upsert({
      where: { date_base_quote: { date, base: 'USD', quote } },
      update: { rate },
      create: { date, base: 'USD', quote, rate },
    });
    await db.fxRate.upsert({
      where: { date_base_quote: { date, base: quote, quote: 'USD' } },
      update: { rate: 1 / rate },
      create: { date, base: quote, quote: 'USD', rate: 1 / rate },
    });
    n += 2;
  }

  console.log(`Seeded ${n} fallback FxRate rows for ${date.toISOString().slice(0, 10)}`);
  await db.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

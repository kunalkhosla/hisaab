// ── Expense splitting ────────────────────────────────────────────
// Given an expense total in integer minor units, resolve each
// participant's share. Returns an array of { userId, shareMinor }
// where shares sum exactly to total (last-cent remainder allocated
// to early users to avoid drift).

export type SplitMode = 'equal' | 'exact' | 'percent' | 'shares' | 'items';

export type SplitInput = {
  userId: string;
  /** for 'exact': exact minor units · for 'percent': percentage 0–100 · for 'shares': share count */
  value?: number;
};

export type ResolvedSplit = { userId: string; shareMinor: bigint; shareRatio?: number };

/** Itemized split entry: one line item shared equally among a subset of users. */
export type ItemEntry = {
  name: string;
  amountMinor: bigint;
  participantIds: string[];
};

export function resolveSplits(
  totalMinor: bigint,
  mode: SplitMode,
  participants: SplitInput[],
): ResolvedSplit[] {
  if (participants.length === 0) throw new Error('No participants');
  if (totalMinor < 0n) throw new Error('Negative total');

  switch (mode) {
    case 'equal':
      return splitEqual(totalMinor, participants);
    case 'exact':
      return splitExact(totalMinor, participants);
    case 'percent':
      return splitPercent(totalMinor, participants);
    case 'shares':
      return splitShares(totalMinor, participants);
    case 'items':
      throw new Error('items mode uses splitItems(items) — not resolveSplits');
  }
}

/**
 * Items mode: total + per-user shares are derived from a list of items,
 * each split equally among that item's participant subset. Cent-level
 * remainders go to the first few participants of each item.
 */
export function splitItems(items: ItemEntry[]): {
  totalMinor: bigint;
  splits: ResolvedSplit[];
} {
  if (items.length === 0) throw new Error('No items');
  const perUserMinor = new Map<string, bigint>();
  let totalMinor = 0n;
  for (const item of items) {
    if (item.participantIds.length === 0) {
      throw new Error(`Item "${item.name}" has no participants`);
    }
    if (item.amountMinor < 0n) {
      throw new Error(`Item "${item.name}" has negative amount`);
    }
    totalMinor += item.amountMinor;
    const n = BigInt(item.participantIds.length);
    const base = item.amountMinor / n;
    const remainder = item.amountMinor - base * n;
    item.participantIds.forEach((userId, i) => {
      const add = base + (BigInt(i) < remainder ? 1n : 0n);
      perUserMinor.set(userId, (perUserMinor.get(userId) ?? 0n) + add);
    });
  }
  const splits = Array.from(perUserMinor, ([userId, shareMinor]) => ({ userId, shareMinor }));
  return { totalMinor, splits };
}

function splitEqual(totalMinor: bigint, participants: SplitInput[]): ResolvedSplit[] {
  const n = BigInt(participants.length);
  const base = totalMinor / n;
  const remainder = totalMinor - base * n;
  return participants.map((p, i) => ({
    userId: p.userId,
    shareMinor: base + (BigInt(i) < remainder ? 1n : 0n),
  }));
}

function splitExact(totalMinor: bigint, participants: SplitInput[]): ResolvedSplit[] {
  const shares = participants.map((p) => ({
    userId: p.userId,
    shareMinor: BigInt(Math.round(p.value ?? 0)),
  }));
  const sum = shares.reduce((acc, s) => acc + s.shareMinor, 0n);
  if (sum !== totalMinor) {
    throw new Error(`Exact shares total ${sum} does not match expense total ${totalMinor}`);
  }
  return shares;
}

function splitPercent(totalMinor: bigint, participants: SplitInput[]): ResolvedSplit[] {
  const sum = participants.reduce((acc, p) => acc + (p.value ?? 0), 0);
  if (Math.round(sum * 100) !== 10_000) {
    throw new Error(`Percentages must sum to 100 (got ${sum})`);
  }
  // Floor each share to ensure we don't over-allocate, then push the
  // remainder to the largest-percentage participants first.
  const raw = participants.map((p) => {
    const ratio = (p.value ?? 0) / 100;
    const minor = (totalMinor * BigInt(Math.round(ratio * 1_000_000))) / 1_000_000n;
    return { userId: p.userId, shareMinor: minor, shareRatio: p.value, raw: ratio };
  });
  let allocated = raw.reduce((acc, r) => acc + r.shareMinor, 0n);
  let remainder = totalMinor - allocated;
  // Distribute remainder to first participants
  for (let i = 0; remainder > 0n; i = (i + 1) % raw.length) {
    raw[i].shareMinor += 1n;
    remainder -= 1n;
  }
  return raw.map(({ userId, shareMinor, shareRatio }) => ({ userId, shareMinor, shareRatio }));
}

function splitShares(totalMinor: bigint, participants: SplitInput[]): ResolvedSplit[] {
  const totalShares = participants.reduce((acc, p) => acc + (p.value ?? 0), 0);
  if (totalShares <= 0) throw new Error('Shares must be positive');
  const totalSharesBig = BigInt(totalShares);
  const raw = participants.map((p) => {
    const s = BigInt(p.value ?? 0);
    const minor = (totalMinor * s) / totalSharesBig;
    return { userId: p.userId, shareMinor: minor, shareRatio: p.value };
  });
  let allocated = raw.reduce((acc, r) => acc + r.shareMinor, 0n);
  let remainder = totalMinor - allocated;
  for (let i = 0; remainder > 0n; i = (i + 1) % raw.length) {
    raw[i].shareMinor += 1n;
    remainder -= 1n;
  }
  return raw;
}

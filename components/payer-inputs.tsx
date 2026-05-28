'use client';

import { useEffect, useMemo, useState } from 'react';

export type Member = {
  id: string;
  name: string | null;
  email: string;
};

export type InitialPayer = { payerId: string; amount: string };

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

/**
 * Multi-payer editor for the add/edit expense form. Default = one
 * row, behaves like the single-payer select. Adding rows lets you
 * split who put down what.
 *
 * Submits the array as a hidden `payersJSON` field. Also keeps a
 * single `paidById` field (the first row) so the server's existing
 * single-payer code path still gets a valid id when payersJSON is
 * empty / unparseable.
 */
export function PayerInputs({
  members,
  currentUserId,
  initial,
}: {
  members: Member[];
  currentUserId: string;
  initial?: InitialPayer[];
}) {
  const [rows, setRows] = useState<({ rowUid: string } & InitialPayer)[]>(() => {
    if (initial && initial.length > 0) {
      return initial.map((p) => ({ rowUid: uid(), ...p }));
    }
    return [{ rowUid: uid(), payerId: currentUserId, amount: '' }];
  });

  const isSingle = rows.length === 1;

  // Hidden serialized blob for the server action.
  const payersJSON = useMemo(() => {
    if (isSingle) return ''; // server treats empty as single-payer mode
    return JSON.stringify(rows.map((r) => ({ payerId: r.payerId, amount: r.amount })));
  }, [rows, isSingle]);

  // When multi-payer mode is active, sync the parent's `amount` input
  // to the sum so the user sees the running total. Leave it editable.
  useEffect(() => {
    if (isSingle) return;
    const amountInput = document.querySelector<HTMLInputElement>('input[name="amount"]');
    if (!amountInput) return;
    let total = 0;
    for (const r of rows) {
      const n = parseFloat(r.amount);
      if (Number.isFinite(n)) total += n;
    }
    amountInput.value = total.toFixed(2);
  }, [rows, isSingle]);

  return (
    <fieldset>
      <legend className="block font-serif text-xs italic text-ink-faded">who paid</legend>

      {isSingle ? (
        <select
          name="paidById"
          value={rows[0].payerId}
          onChange={(e) =>
            setRows((prev) => [{ ...prev[0], payerId: e.target.value }])
          }
          className="mt-0.5 w-full appearance-none border-0 border-b-[1.5px] border-dashed border-ink-faded bg-transparent pb-1 font-serif text-base text-ink focus:outline-none"
        >
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.id === currentUserId ? 'you' : (m.name ?? m.email)}
            </option>
          ))}
        </select>
      ) : (
        <>
          {/* Server still wants a single paidById for back-compat; use the first row. */}
          <input type="hidden" name="paidById" value={rows[0].payerId} />
          <input type="hidden" name="payersJSON" value={payersJSON} />
          <ul className="mt-2 grid gap-2">
            {rows.map((r, idx) => (
              <li
                key={r.rowUid}
                className="grid grid-cols-[1fr_auto_auto] items-center gap-2"
              >
                <select
                  value={r.payerId}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((p) => (p.rowUid === r.rowUid ? { ...p, payerId: e.target.value } : p)),
                    )
                  }
                  className="w-full appearance-none rounded-md border border-paper-edge bg-paper px-2 py-1 font-serif text-sm text-ink focus:border-margin focus:outline-none"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id === currentUserId ? 'you' : (m.name ?? m.email)}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={r.amount}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((p) => (p.rowUid === r.rowUid ? { ...p, amount: e.target.value } : p)),
                    )
                  }
                  className="w-24 appearance-none rounded-md border border-paper-edge bg-paper-deep px-2 py-1 text-right font-serif text-sm text-ink focus:border-margin focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    setRows((prev) =>
                      prev.length === 1 ? prev : prev.filter((p) => p.rowUid !== r.rowUid),
                    )
                  }
                  aria-label="Remove payer"
                  className="text-ink-faded hover:text-pen-red"
                >
                  ×
                </button>
                {idx === 0 ? null : null}
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="mt-2 flex items-center gap-3">
        {isSingle ? (
          <button
            type="button"
            onClick={() =>
              setRows((prev) => [
                ...prev,
                { rowUid: uid(), payerId: currentUserId, amount: '' },
              ])
            }
            className="font-serif text-xs italic text-pen-blue underline decoration-dashed"
          >
            + add another payer
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() =>
                setRows((prev) => [
                  ...prev,
                  { rowUid: uid(), payerId: currentUserId, amount: '' },
                ])
              }
              className="font-serif text-xs italic text-pen-blue underline decoration-dashed"
            >
              + add payer
            </button>
            <button
              type="button"
              onClick={() =>
                setRows((prev) => [
                  { rowUid: uid(), payerId: prev[0]?.payerId ?? currentUserId, amount: '' },
                ])
              }
              className="font-serif text-xs italic text-ink-faded underline decoration-dashed"
            >
              ↶ single payer
            </button>
          </>
        )}
      </div>
    </fieldset>
  );
}

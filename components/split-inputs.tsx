'use client';

import { useEffect, useMemo, useState } from 'react';

export type SplitMode = 'equal' | 'exact' | 'percent' | 'shares' | 'items';

export type Member = {
  id: string;
  name: string | null;
  email: string;
};

export type ItemEntry = {
  /** stable local id for React keys; not persisted */
  uid: string;
  name: string;
  /** amount as string (input-controlled, major units) */
  amount: string;
  participantIds: string[];
};

export type InitialSplit = {
  /** participants selected initially */
  participantIds?: string[];
  mode?: SplitMode;
  /** per-member values, key=userId, value=string for input control */
  values?: Record<string, string>;
  /** items list when restoring items-mode expense */
  items?: { name: string; amountMinor: string | number; participantIds: string[] }[];
};

const HELPERS: Record<SplitMode, string> = {
  equal: 'amount divides evenly across selected members.',
  exact: 'each selected member pays an exact amount. they must sum to the total.',
  percent: 'each selected member pays this %. percentages must sum to 100.',
  shares: 'split by shares (e.g. 2 / 2 / 1). any positive numbers; we compute proportions.',
  items: 'list each item with its price and who shared it; total auto-computes.',
};

const VALUE_STEP: Record<Exclude<SplitMode, 'items'>, string> = {
  equal: '1',
  exact: '0.01',
  percent: '0.01',
  shares: '1',
};

const VALUE_PLACEHOLDER: Record<Exclude<SplitMode, 'items'>, string> = {
  equal: '',
  exact: 'amount',
  percent: '%',
  shares: 'shares',
};

function makeUid() {
  return Math.random().toString(36).slice(2, 10);
}

export function SplitInputs({
  members,
  currentUserId,
  initial,
  currencyDecimals = 2,
}: {
  members: Member[];
  currentUserId: string;
  initial?: InitialSplit;
  /** Used to convert items' minor↔major units; falls back to 2 (USD-style). */
  currencyDecimals?: number;
}) {
  const [mode, setMode] = useState<SplitMode>(initial?.mode ?? 'equal');
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(initial?.participantIds ?? members.map((m) => m.id)),
  );
  const [values, setValues] = useState<Record<string, string>>(initial?.values ?? {});
  const [items, setItems] = useState<ItemEntry[]>(() => {
    if (initial?.items && initial.items.length > 0) {
      const denom = 10 ** currencyDecimals;
      return initial.items.map((it) => ({
        uid: makeUid(),
        name: it.name,
        amount: (Number(it.amountMinor) / denom).toFixed(currencyDecimals),
        participantIds: it.participantIds,
      }));
    }
    return [{ uid: makeUid(), name: '', amount: '', participantIds: members.map((m) => m.id) }];
  });

  const showValueInputs = mode !== 'equal' && mode !== 'items';
  const isItemsMode = mode === 'items';

  // Live sum of typed values across selected participants
  const sum = useMemo(() => {
    if (mode === 'equal' || mode === 'items') return null;
    let s = 0;
    for (const id of selected) {
      const v = parseFloat(values[id] ?? '');
      if (Number.isFinite(v)) s += v;
    }
    return s;
  }, [mode, selected, values]);

  const target = mode === 'percent' ? 100 : null;

  // Items-mode total in major units (for display + amount-input sync)
  const itemsTotalMajor = useMemo(() => {
    if (!isItemsMode) return 0;
    return items.reduce((acc, it) => {
      const n = parseFloat(it.amount);
      return acc + (Number.isFinite(n) ? n : 0);
    }, 0);
  }, [isItemsMode, items]);

  // When items mode is active, write the computed total back into the parent
  // form's "amount" input (and disable user editing). Restore on switch-away.
  useEffect(() => {
    const amountInput = document.querySelector<HTMLInputElement>('input[name="amount"]');
    if (!amountInput) return;
    if (isItemsMode) {
      amountInput.value = itemsTotalMajor.toFixed(currencyDecimals);
      amountInput.setAttribute('readonly', 'true');
      amountInput.setAttribute('data-items-readonly', '1');
    } else if (amountInput.getAttribute('data-items-readonly') === '1') {
      amountInput.removeAttribute('readonly');
      amountInput.removeAttribute('data-items-readonly');
    }
  }, [isItemsMode, itemsTotalMajor, currencyDecimals]);

  // Serialized items for the server action (sent as a hidden field).
  const itemsJSON = useMemo(() => {
    if (!isItemsMode) return '';
    const denom = 10 ** currencyDecimals;
    return JSON.stringify(
      items.map((it) => ({
        name: it.name.trim() || '(unnamed)',
        amountMinor: Math.round((parseFloat(it.amount) || 0) * denom),
        participantIds: it.participantIds,
      })),
    );
  }, [isItemsMode, items, currencyDecimals]);

  // In items mode, derive participants for the action (union of all items).
  const itemsParticipantUnion = useMemo(() => {
    if (!isItemsMode) return [] as string[];
    const set = new Set<string>();
    for (const it of items) for (const id of it.participantIds) set.add(id);
    return Array.from(set);
  }, [isItemsMode, items]);

  return (
    <>
      {!isItemsMode ? (
        <fieldset>
          <legend className="block font-serif text-xs italic text-ink-faded">who&rsquo;s involved</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {members.map((m) => {
              const isMe = m.id === currentUserId;
              const isOn = selected.has(m.id);
              return (
                <label
                  key={m.id}
                  className="flex cursor-pointer items-center gap-2 rounded-full border border-paper-edge bg-paper-deep px-3 py-1.5 font-serif text-sm has-[input:checked]:border-margin has-[input:checked]:bg-paper"
                >
                  <input
                    type="checkbox"
                    name="participants"
                    value={m.id}
                    checked={isOn}
                    onChange={(e) => {
                      setSelected((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.add(m.id);
                        else next.delete(m.id);
                        return next;
                      });
                    }}
                    className="sr-only"
                  />
                  <span className="monogram monogram-sm">
                    {(m.name ?? m.email)[0]?.toUpperCase()}
                  </span>
                  {isMe ? 'you' : (m.name ?? m.email)}
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : (
        // In items mode, participants are derived from the items list.
        // Submit them as hidden fields so the server's existing
        // participant-validation path keeps working unchanged.
        <>
          {itemsParticipantUnion.map((id) => (
            <input key={id} type="hidden" name="participants" value={id} />
          ))}
          <input type="hidden" name="itemsJSON" value={itemsJSON} />
        </>
      )}

      <fieldset>
        <legend className="block font-serif text-xs italic text-ink-faded">split</legend>
        <div className="mt-2 inline-flex flex-wrap rounded-full border border-paper-edge bg-paper-deep p-1">
          {(['equal', 'exact', 'percent', 'shares', 'items'] as const).map((m) => (
            <label
              key={m}
              className={`cursor-pointer rounded-full px-4 py-1.5 font-serif text-sm has-[input:checked]:bg-paper has-[input:checked]:text-ink has-[input:checked]:shadow-[var(--shadow-page)] ${
                mode === m ? '' : 'text-ink-faded'
              }`}
            >
              <input
                type="radio"
                name="splitMode"
                value={m}
                checked={mode === m}
                onChange={() => setMode(m)}
                className="sr-only"
              />
              {m === 'percent' ? '%' : m === 'items' ? 'by item' : m}
            </label>
          ))}
        </div>
        <p className="mt-2 font-serif text-xs italic text-ink-faded">{HELPERS[mode]}</p>
      </fieldset>

      {showValueInputs ? (
        <fieldset className="rounded-md border border-dashed border-ink-faded p-3">
          <legend className="px-1 font-serif text-xs italic text-ink-faded">
            per-member {mode === 'exact' ? 'amounts' : mode === 'percent' ? 'percentages' : 'shares'}
          </legend>
          <ul className="grid gap-2">
            {members
              .filter((m) => selected.has(m.id))
              .map((m) => (
                <li key={m.id} className="grid grid-cols-[1fr_auto] items-center gap-3">
                  <span className="flex items-center gap-2 font-serif text-sm text-ink">
                    <span className="monogram monogram-sm">{(m.name ?? m.email)[0]?.toUpperCase()}</span>
                    {m.id === currentUserId ? 'you' : (m.name ?? m.email)}
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    name={`value-${m.id}`}
                    step={VALUE_STEP[mode as Exclude<SplitMode, 'items'>]}
                    min="0"
                    placeholder={VALUE_PLACEHOLDER[mode as Exclude<SplitMode, 'items'>]}
                    value={values[m.id] ?? ''}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, [m.id]: e.target.value }))
                    }
                    className="w-28 appearance-none rounded-md border border-paper-edge bg-paper px-2 py-1 text-right font-serif text-sm text-ink focus:border-margin focus:outline-none"
                  />
                </li>
              ))}
          </ul>
          {target ? (
            <p
              className={`mt-2 font-serif text-xs italic ${
                Math.abs((sum ?? 0) - target) < 0.01 ? 'text-stamp-green' : 'text-pen-red'
              }`}
            >
              sum: {(sum ?? 0).toFixed(2)} / {target} {mode === 'percent' ? '%' : ''}
            </p>
          ) : (
            <p className="mt-2 font-serif text-xs italic text-ink-faded">
              sum so far: {(sum ?? 0).toFixed(mode === 'shares' ? 0 : 2)}
            </p>
          )}
        </fieldset>
      ) : null}

      {isItemsMode ? (
        <fieldset className="rounded-md border border-dashed border-ink-faded p-3">
          <legend className="px-1 font-serif text-xs italic text-ink-faded">items</legend>
          <ul className="grid gap-3">
            {items.map((it, idx) => (
              <li
                key={it.uid}
                data-testid={`item-row-${idx}`}
                className="rounded-md border border-paper-edge bg-paper p-3"
              >
                <div className="grid grid-cols-[1fr_auto_auto] items-center gap-2">
                  <input
                    type="text"
                    value={it.name}
                    placeholder="item name (e.g. pasta)"
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((p) => (p.uid === it.uid ? { ...p, name: e.target.value } : p)),
                      )
                    }
                    data-testid={`item-name-${idx}`}
                    className="appearance-none border-0 border-b border-dashed border-ink-faded bg-transparent pb-1 font-serif text-base text-ink focus:border-solid focus:border-margin focus:outline-none"
                  />
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={it.amount}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((p) =>
                          p.uid === it.uid ? { ...p, amount: e.target.value } : p,
                        ),
                      )
                    }
                    data-testid={`item-amount-${idx}`}
                    className="w-24 appearance-none rounded-md border border-paper-edge bg-paper-deep px-2 py-1 text-right font-serif text-sm text-ink focus:border-margin focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setItems((prev) =>
                        prev.length === 1 ? prev : prev.filter((p) => p.uid !== it.uid),
                      )
                    }
                    aria-label="Remove item"
                    className="text-ink-faded hover:text-pen-red"
                  >
                    ×
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {members.map((m) => {
                    const isOn = it.participantIds.includes(m.id);
                    return (
                      <label
                        key={m.id}
                        className="flex cursor-pointer items-center gap-1.5 rounded-full border border-paper-edge bg-paper-deep px-2 py-0.5 font-serif text-xs has-[input:checked]:border-margin has-[input:checked]:bg-paper has-[input:checked]:text-ink"
                      >
                        <input
                          type="checkbox"
                          checked={isOn}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((p) => {
                                if (p.uid !== it.uid) return p;
                                const next = new Set(p.participantIds);
                                if (e.target.checked) next.add(m.id);
                                else next.delete(m.id);
                                return { ...p, participantIds: Array.from(next) };
                              }),
                            )
                          }
                          className="sr-only"
                        />
                        <span className="monogram monogram-sm">
                          {(m.name ?? m.email)[0]?.toUpperCase()}
                        </span>
                        {m.id === currentUserId ? 'you' : (m.name ?? m.email)}
                      </label>
                    );
                  })}
                </div>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() =>
              setItems((prev) => [
                ...prev,
                {
                  uid: makeUid(),
                  name: '',
                  amount: '',
                  participantIds: members.map((m) => m.id),
                },
              ])
            }
            data-testid="add-item-btn"
            className="ghost mt-3"
          >
            + add item
          </button>
          <p className="mt-3 font-serif text-sm text-ink">
            total:{' '}
            <strong className="not-italic" data-testid="items-total">
              {itemsTotalMajor.toFixed(currencyDecimals)}
            </strong>
          </p>
        </fieldset>
      ) : null}
    </>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import { X, Lock, RefreshCw } from 'lucide-react';
import {
  CurrencyCode,
  DecryptedExpense,
  ExpenseCategory,
  GroupMember,
  SplitType,
} from '../types';
import { CATEGORY_LABELS, CURRENCY_LIST, formatMoney, getFxRate } from '../lib/currency';

interface AddExpenseSheetProps {
  open: boolean;
  onClose: () => void;
  groupCurrency: CurrencyCode;
  members: GroupMember[];
  currentUserMemberId: string;
  editingExpense?: DecryptedExpense | null;
  onSubmit: (payload: {
    id?: string;
    title: string;
    amount: number;
    currency: CurrencyCode;
    fxRateToBase: number;
    baseAmount: number;
    paidByMemberId: string;
    splitType: SplitType;
    splits: Record<string, number>;
    category: ExpenseCategory;
    expenseDate: string;
    notes: string;
  }) => Promise<void>;
}

export const AddExpenseSheet: React.FC<AddExpenseSheetProps> = ({
  open,
  onClose,
  groupCurrency,
  members,
  currentUserMemberId,
  editingExpense,
  onSubmit,
}) => {
  const [title, setTitle] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>(groupCurrency);
  const [fxRateStr, setFxRateStr] = useState('1');
  const [paidBy, setPaidBy] = useState(currentUserMemberId || members[0]?.id || '');
  const [category, setCategory] = useState<ExpenseCategory>('food');
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [splitType, setSplitType] = useState<SplitType>('equal');
  const [includedIds, setIncludedIds] = useState<string[]>([]);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingExpense) {
      setTitle(editingExpense.title);
      setAmountStr(String(editingExpense.amount));
      setCurrency(editingExpense.currency);
      setFxRateStr(String(editingExpense.fxRateToBase));
      setPaidBy(editingExpense.paidByMemberId);
      setCategory(editingExpense.category);
      setExpenseDate(editingExpense.expenseDate);
      setNotes(editingExpense.notes || '');
      setSplitType(editingExpense.splitType);
      const keys = Object.keys(editingExpense.splits || {});
      setIncludedIds(keys.length > 0 ? keys : members.map((m) => m.id));
      const vals: Record<string, string> = {};
      for (const m of members) {
        vals[m.id] = editingExpense.splits[m.id] ? String(editingExpense.splits[m.id]) : '';
      }
      setCustomValues(vals);
    } else {
      setTitle('');
      setAmountStr('');
      setCurrency(groupCurrency);
      setFxRateStr('1');
      setPaidBy(currentUserMemberId || members[0]?.id || '');
      setCategory('food');
      setExpenseDate(new Date().toISOString().slice(0, 10));
      setNotes('');
      setSplitType('equal');
      setIncludedIds(members.map((m) => m.id));
      const defaults: Record<string, string> = {};
      for (const m of members) defaults[m.id] = '1';
      setCustomValues(defaults);
    }
  }, [open, editingExpense, groupCurrency, members, currentUserMemberId]);

  const handleCurrencyChange = (nextCurrency: CurrencyCode) => {
    setCurrency(nextCurrency);
    setFxRateStr(String(getFxRate(nextCurrency, groupCurrency)));
  };

  const amount = Number(amountStr) || 0;
  const fxRate = Math.max(0.000001, Number(fxRateStr) || 1);
  const baseAmount = Number((amount * fxRate).toFixed(2));

  const computedSplits = useMemo(() => {
    const result: Record<string, number> = {};
    if (amount <= 0) return result;

    if (splitType === 'equal') {
      const count = includedIds.length;
      if (count === 0) return result;
      const each = Math.floor((amount / count) * 100) / 100;
      let remainder = Number((amount - each * count).toFixed(2));
      includedIds.forEach((id) => {
        const extra = remainder > 0 ? 0.01 : 0;
        if (remainder > 0) remainder = Number((remainder - 0.01).toFixed(2));
        result[id] = Number((each + extra).toFixed(2));
      });
    } else if (splitType === 'exact') {
      for (const m of members) {
        const val = Number(customValues[m.id] || 0);
        if (val > 0) result[m.id] = Number(val.toFixed(2));
      }
    } else if (splitType === 'percent') {
      for (const m of members) {
        const pct = Number(customValues[m.id] || 0);
        if (pct > 0) result[m.id] = Number(((amount * pct) / 100).toFixed(2));
      }
    } else if (splitType === 'shares') {
      const totalShares = members.reduce((sum, m) => sum + Math.max(0, Number(customValues[m.id] || 0)), 0);
      if (totalShares > 0) {
        for (const m of members) {
          const s = Math.max(0, Number(customValues[m.id] || 0));
          if (s > 0) result[m.id] = Number(((amount * s) / totalShares).toFixed(2));
        }
      }
    }
    return result;
  }, [amount, splitType, includedIds, customValues, members]);

  const splitSum = useMemo(
    () => Number(Object.values(computedSplits).reduce((a, b) => a + b, 0).toFixed(2)),
    [computedSplits]
  );

  const allocationDiff = Number((amount - splitSum).toFixed(2));

  const toggleMember = (id: string) => {
    setIncludedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError('Enter a short description for this expense.');
      return;
    }
    if (amount <= 0) {
      setError('Enter a valid amount greater than zero.');
      return;
    }
    if (!paidBy) {
      setError('Select who paid for this expense.');
      return;
    }
    if (Object.keys(computedSplits).length === 0) {
      setError('Select at least one group member to split with.');
      return;
    }
    if (Math.abs(allocationDiff) > 0.05) {
      setError(`Split breakdown does not equal total (${formatMoney(allocationDiff, currency)} remaining).`);
      return;
    }

    setSaving(true);
    try {
      await onSubmit({
        id: editingExpense?.id,
        title: title.trim(),
        amount,
        currency,
        fxRateToBase: fxRate,
        baseAmount,
        paidByMemberId: paidBy,
        splitType,
        splits: computedSplits,
        category,
        expenseDate,
        notes: notes.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save encrypted expense.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expense-sheet-title"
    >
      <div className="w-full sm:max-w-xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 pt-3 pb-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 id="expense-sheet-title" className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                {editingExpense ? 'Edit Encrypted Expense' : 'Add Shared Expense'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>AES-256-GCM encrypted before sync</span>
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Close expense dialog"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <form onSubmit={handleFormSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-7">
              <label htmlFor="exp-title" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Description
              </label>
              <input
                id="exp-title"
                type="text"
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Dinner at Thalassa or Shinkansen tickets"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                required
              />
            </div>

            <div className="sm:col-span-5">
              <label htmlFor="exp-date" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Date
              </label>
              <input
                id="exp-date"
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-5">
              <label htmlFor="exp-currency" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Expense Currency
              </label>
              <select
                id="exp-currency"
                value={currency}
                onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {CURRENCY_LIST.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol}) — {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-7">
              <label htmlFor="exp-amount" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Amount
              </label>
              <input
                id="exp-amount"
                type="number"
                step="0.01"
                min="0.01"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-base font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                required
              />
            </div>
          </div>

          {currency !== groupCurrency && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <RefreshCw className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>1 {currency} =</span>
                <input
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  value={fxRateStr}
                  onChange={(e) => setFxRateStr(e.target.value)}
                  className="w-24 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-white"
                  aria-label="Exchange rate to group base currency"
                />
                <span>{groupCurrency}</span>
              </div>
              <span className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                Ledger total: {formatMoney(baseAmount, groupCurrency)}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="exp-payer" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Paid By
              </label>
              <select
                id="exp-payer"
                value={paidBy}
                onChange={(e) => setPaidBy(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="exp-cat" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Category
              </label>
              <select
                id="exp-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Split Mode</span>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
                {(['equal', 'exact', 'percent', 'shares'] as SplitType[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setSplitType(mode)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      splitType === mode
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {members.map((m) => {
                const isIncluded = includedIds.includes(m.id);
                const shareVal = computedSplits[m.id] || 0;
                return (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white dark:bg-slate-900"
                  >
                    {splitType === 'equal' ? (
                      <label className="flex items-center gap-3 flex-1 min-h-[36px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isIncluded}
                          onChange={() => toggleMember(m.id)}
                          className="w-4 h-4 rounded accent-emerald-600"
                        />
                        <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                          {m.displayName}
                        </span>
                      </label>
                    ) : (
                      <div className="flex items-center gap-3 flex-1">
                        <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                          {m.displayName}
                        </span>
                      </div>
                    )}

                    {splitType === 'equal' ? (
                      <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
                        {formatMoney(shareVal, currency)}
                      </span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={customValues[m.id] ?? ''}
                          onChange={(e) =>
                            setCustomValues((prev) => ({ ...prev, [m.id]: e.target.value }))
                          }
                          placeholder="0"
                          className="w-24 min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-right font-mono text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        <span className="text-xs text-slate-500 w-10 text-right font-mono">
                          {splitType === 'percent' ? '%' : splitType === 'shares' ? 'sh' : currency}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {amount > 0 && (
              <div className="flex items-center justify-between text-xs px-1">
                <span className="text-slate-500 dark:text-slate-400">
                  Allocated: <span className="font-mono">{formatMoney(splitSum, currency)}</span>
                </span>
                <span
                  className={`font-mono font-medium ${
                    Math.abs(allocationDiff) <= 0.05
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {Math.abs(allocationDiff) <= 0.05
                    ? 'Balanced'
                    : `${formatMoney(allocationDiff, currency)} left`}
                </span>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="exp-notes" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Encrypted Notes (optional)
            </label>
            <textarea
              id="exp-notes"
              rows={2}
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Receipt details, booking ref, or shared items..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
            >
              {saving ? 'Encrypting & Saving...' : editingExpense ? 'Update Expense' : 'Save Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

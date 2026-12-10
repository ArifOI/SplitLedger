import React, { useState } from 'react';
import { X, Users, Plane, Home } from 'lucide-react';
import { CurrencyCode, GroupKind } from '../types';
import { CURRENCY_LIST } from '../lib/currency';
import { encodeTripDateRange, extractInviteCode } from '../lib/inviteLinks';
import { CustomSelect } from './CustomSelect';

interface CreateJoinGroupModalProps {
  open: boolean;
  onClose: () => void;
  defaultCurrency: CurrencyCode;
  onCreateGroup: (payload: {
    name: string;
    kind: GroupKind;
    tripDate?: string;
    baseCurrency: CurrencyCode;
    budgetLimit: number;
  }) => Promise<void>;
  onJoinGroup: (inviteCode: string, optionalKey?: string) => Promise<void>;
}

export const CreateJoinGroupModal: React.FC<CreateJoinGroupModalProps> = ({
  open,
  onClose,
  defaultCurrency,
  onCreateGroup,
  onJoinGroup,
}) => {
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [name, setName] = useState('');
  const [kind, setKind] = useState<GroupKind>('trip');
  const [tripStartDate, setTripStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [tripEndDate, setTripEndDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().slice(0, 10);
  });
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>(defaultCurrency);
  const [budgetStr, setBudgetStr] = useState('50000');
  const [inviteCode, setInviteCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const currencyOptions = CURRENCY_LIST.map((c) => ({
    value: c.code,
    label: `${c.code} (${c.symbol})`,
    sublabel: c.name,
  }));

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Enter a group or trip name.');
      return;
    }
    if (kind === 'trip' && tripStartDate && tripEndDate && tripEndDate < tripStartDate) {
      setError('Trip end date must be on or after the start date.');
      return;
    }
    setBusy(true);
    try {
      const encodedRange =
        kind === 'trip' ? encodeTripDateRange(tripStartDate, tripEndDate) : '';
      await onCreateGroup({
        name: name.trim(),
        kind,
        tripDate: encodedRange || undefined,
        baseCurrency,
        budgetLimit: Math.max(0, Number(budgetStr) || 0),
      });
      setName('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create group.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const extracted = extractInviteCode(inviteCode);
    if (!extracted) {
      setError('Enter an invite code or invite link.');
      return;
    }
    setBusy(true);
    try {
      await onJoinGroup(extracted);
      setInviteCode('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid or expired invite code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="group-modal-title"
    >
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100">
        <div className="px-5 pt-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
          <div className="flex items-center justify-between">
            <h2 id="group-modal-title" className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              {mode === 'create' ? 'New Trip or Household' : 'Join Shared Group'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => { setMode('create'); setError(null); }}
              className={`min-h-[38px] rounded-lg text-xs font-medium cursor-pointer ${
                mode === 'create'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Create Group
            </button>
            <button
              type="button"
              onClick={() => { setMode('join'); setError(null); }}
              className={`min-h-[38px] rounded-lg text-xs font-medium cursor-pointer ${
                mode === 'join'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Join with Code
            </button>
          </div>
        </div>

        <div className="p-5">
          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {mode === 'create' ? (
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setKind('trip')}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-2 cursor-pointer ${
                    kind === 'trip'
                      ? 'border-emerald-700 dark:border-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Plane className="w-4 h-4" />
                  <span>Trip</span>
                </button>
                <button
                  type="button"
                  onClick={() => setKind('household')}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-2 cursor-pointer ${
                    kind === 'household'
                      ? 'border-emerald-700 dark:border-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Home className="w-4 h-4" />
                  <span>Household</span>
                </button>
              </div>

              <div>
                <label htmlFor="grp-name" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Group Name
                </label>
                <input
                  id="grp-name"
                  type="text"
                  maxLength={90}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={kind === 'trip' ? 'e.g., Goa Beach Trip' : 'e.g., Flat 402 Expenses'}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700 dark:focus:ring-emerald-400"
                  required
                />
              </div>

              {kind === 'trip' && (
                <div>
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Trip Date Range
                  </span>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="grp-trip-start" className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        Start Date
                      </label>
                      <input
                        id="grp-trip-start"
                        type="date"
                        value={tripStartDate}
                        onChange={(e) => {
                          const next = e.target.value;
                          setTripStartDate(next);
                          if (tripEndDate && next && tripEndDate < next) {
                            setTripEndDate(next);
                          }
                        }}
                        className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 font-mono text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700 dark:focus:ring-emerald-400"
                      />
                    </div>
                    <div>
                      <label htmlFor="grp-trip-end" className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        End Date
                      </label>
                      <input
                        id="grp-trip-end"
                        type="date"
                        min={tripStartDate || undefined}
                        value={tripEndDate}
                        onChange={(e) => setTripEndDate(e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 font-mono text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700 dark:focus:ring-emerald-400"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="grp-currency" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Base Currency
                  </label>
                  <CustomSelect
                    id="grp-currency"
                    value={baseCurrency}
                    onChange={(v) => setBaseCurrency(v as CurrencyCode)}
                    options={currencyOptions}
                    mono
                  />
                </div>
                <div>
                  <label htmlFor="grp-budget" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Budget Cap
                  </label>
                  <input
                    id="grp-budget"
                    type="number"
                    min="0"
                    step="100"
                    value={budgetStr}
                    onChange={(e) => setBudgetStr(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700 dark:focus:ring-emerald-400"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-400 dark:hover:bg-emerald-300 disabled:opacity-60 text-white dark:text-slate-950 text-sm font-semibold transition-colors cursor-pointer"
              >
                {busy ? 'Creating Group...' : 'Create Group'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleJoin} className="space-y-4">
              <div>
                <label htmlFor="join-code" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Invite Code or Link
                </label>
                <input
                  id="join-code"
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="e.g., GOA-8F3K9A or paste invite link"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700 dark:focus:ring-emerald-400"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-400 dark:hover:bg-emerald-300 disabled:opacity-60 text-white dark:text-slate-950 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Users className="w-4 h-4" />
                <span>{busy ? 'Joining Group...' : 'Join Shared Group'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

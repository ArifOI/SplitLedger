import React, { useState } from 'react';
import { X, Users, Plane, Home } from 'lucide-react';
import { CurrencyCode, GroupKind } from '../types';
import { CURRENCY_LIST } from '../lib/currency';

interface CreateJoinGroupModalProps {
  open: boolean;
  onClose: () => void;
  defaultCurrency: CurrencyCode;
  onCreateGroup: (payload: {
    name: string;
    kind: GroupKind;
    baseCurrency: CurrencyCode;
    budgetLimit: number;
    companions: string[];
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
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>(defaultCurrency);
  const [budgetStr, setBudgetStr] = useState('50000');
  const [companionsStr, setCompanionsStr] = useState('Aarav, Meera');
  const [inviteCode, setInviteCode] = useState('');
  const [importedKey, setImportedKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Enter a group or trip name.');
      return;
    }
    setBusy(true);
    try {
      const companions = companionsStr
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await onCreateGroup({
        name: name.trim(),
        kind,
        baseCurrency,
        budgetLimit: Math.max(0, Number(budgetStr) || 0),
        companions,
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
    if (!inviteCode.trim()) {
      setError('Enter an invite code.');
      return;
    }
    setBusy(true);
    try {
      await onJoinGroup(inviteCode.trim(), importedKey.trim() || undefined);
      setInviteCode('');
      setImportedKey('');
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
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 pt-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
          <div className="flex items-center justify-between">
            <h2 id="group-modal-title" className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              {mode === 'create' ? 'New Trip or Household' : 'Join Shared Group'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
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
                      ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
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
                      ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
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
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="grp-currency" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Base Currency
                  </label>
                  <select
                    id="grp-currency"
                    value={baseCurrency}
                    onChange={(e) => setBaseCurrency(e.target.value as CurrencyCode)}
                    className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
                  >
                    {CURRENCY_LIST.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} ({c.symbol})
                      </option>
                    ))}
                  </select>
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
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="grp-members" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Initial Companions (comma-separated)
                </label>
                <input
                  id="grp-members"
                  type="text"
                  value={companionsStr}
                  onChange={(e) => setCompanionsStr(e.target.value)}
                  placeholder="Aarav, Meera, Kabir"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
              >
                {busy ? 'Generating AES-256 Key & Creating...' : 'Create Encrypted Group'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleJoin} className="space-y-4">
              <div>
                <label htmlFor="join-code" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Invite Code
                </label>
                <input
                  id="join-code"
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="e.g., GOA-8F3K9A"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-sm"
                  required
                />
              </div>

              <div>
                <label htmlFor="join-key" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Group Encryption Key (optional, to decrypt existing memos)
                </label>
                <input
                  id="join-key"
                  type="text"
                  value={importedKey}
                  onChange={(e) => setImportedKey(e.target.value)}
                  placeholder="Paste base64 group key from creator"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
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

import React, { useState } from 'react';
import { Check, Copy, Share2, UserPlus, X } from 'lucide-react';
import { CurrencyCode } from '../types';
import { CURRENCY_LIST } from '../lib/currency';
import { buildInviteShareMessage, extractInviteCode } from '../lib/inviteLinks';
import { CustomSelect } from './CustomSelect';

interface InviteIndividualModalProps {
  open: boolean;
  onClose: () => void;
  defaultCurrency: CurrencyCode;
  inviterName: string;
  onCreateDirectContact: (payload: {
    personName: string;
    upiId: string;
    baseCurrency: CurrencyCode;
  }) => Promise<{ groupId: string; inviteCode: string; personName: string } | null>;
  onJoinGroup: (inviteCode: string, optionalKey?: string) => Promise<void>;
}

export const InviteIndividualModal: React.FC<InviteIndividualModalProps> = ({
  open,
  onClose,
  defaultCurrency,
  inviterName,
  onCreateDirectContact,
  onJoinGroup,
}) => {
  const [mode, setMode] = useState<'invite' | 'join'>('invite');
  const [personName, setPersonName] = useState('');
  const [upiId, setUpiId] = useState('');
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>(defaultCurrency);
  const [inviteCode, setInviteCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    groupId: string;
    inviteCode: string;
    personName: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);

  if (!open) return null;

  const currencyOptions = CURRENCY_LIST.map((c) => ({
    value: c.code,
    label: `${c.code} (${c.symbol})`,
    sublabel: c.name,
  }));

  const handleClose = () => {
    setCreatedResult(null);
    setError(null);
    setPersonName('');
    setUpiId('');
    setInviteCode('');
    onClose();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!personName.trim()) {
      setError("Enter the person's name.");
      return;
    }
    setBusy(true);
    try {
      const res = await onCreateDirectContact({
        personName: personName.trim(),
        upiId: upiId.trim(),
        baseCurrency,
      });
      if (res) {
        setCreatedResult(res);
      } else {
        handleClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create 1-to-1 ledger.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const extracted = extractInviteCode(inviteCode);
    if (!extracted) {
      setError('Enter the invite code or invite link you received.');
      return;
    }
    setBusy(true);
    try {
      await onJoinGroup(extracted);
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid or expired invite code.');
    } finally {
      setBusy(false);
    }
  };

  const shareText = createdResult
    ? buildInviteShareMessage({
        code: createdResult.inviteCode,
        groupName: createdResult.personName,
        inviterName,
        kind: 'direct',
      })
    : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invite-individual-title"
    >
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100">
        <div className="px-5 pt-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
          <div className="flex items-center justify-between">
            <h2
              id="invite-individual-title"
              className="font-display text-lg font-semibold text-slate-900 dark:text-white"
            >
              {createdResult
                ? `Invite Ready for ${createdResult.personName}`
                : mode === 'invite'
                ? 'Invite Individual (1-to-1)'
                : 'Accept Individual Invite'}
            </h2>
            <button
              type="button"
              onClick={handleClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {!createdResult && (
            <div className="mt-3 grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setMode('invite');
                  setError(null);
                }}
                className={`min-h-[38px] rounded-lg text-xs font-medium cursor-pointer ${
                  mode === 'invite'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Invite Individual
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('join');
                  setError(null);
                }}
                className={`min-h-[38px] rounded-lg text-xs font-medium cursor-pointer ${
                  mode === 'join'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Join with Code
              </button>
            </div>
          )}
        </div>

        <div className="p-5">
          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {createdResult ? (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Your 1-to-1 ledger with <strong className="text-slate-900 dark:text-white">{createdResult.personName}</strong> is ready. You can log expenses immediately or send this invite so they can join PaySplitr, view analytics, and chat with you.
              </p>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Invite Code
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(createdResult.inviteCode);
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 1800);
                    }}
                    className="font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>{createdResult.inviteCode}</span>
                    {copiedCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(shareText);
                    setCopiedMessage(true);
                    setTimeout(() => setCopiedMessage(false), 2000);
                  }}
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedMessage ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                      <span>Copied App Link &amp; Invite Code</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                      <span>Copy Invite Message &amp; App Link</span>
                    </>
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={handleClose}
                className="w-full min-h-[46px] rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-400 dark:hover:bg-emerald-300 text-white dark:text-slate-950 text-sm font-semibold transition-colors cursor-pointer"
              >
                Open {createdResult.personName}&rsquo;s Ledger
              </button>
            </div>
          ) : mode === 'invite' ? (
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label
                  htmlFor="direct-person-name"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                >
                  Person&rsquo;s Name
                </label>
                <input
                  id="direct-person-name"
                  type="text"
                  maxLength={80}
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  placeholder="e.g., Rohan Sharma"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700 dark:focus:ring-emerald-400"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="direct-currency"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                  >
                    Currency
                  </label>
                  <CustomSelect
                    id="direct-currency"
                    value={baseCurrency}
                    onChange={(v) => setBaseCurrency(v as CurrencyCode)}
                    options={currencyOptions}
                    mono
                  />
                </div>
                <div>
                  <label
                    htmlFor="direct-upi"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                  >
                    UPI ID (optional)
                  </label>
                  <input
                    id="direct-upi"
                    type="text"
                    maxLength={100}
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="rohan@okaxis"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700 dark:focus:ring-emerald-400"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-400 dark:hover:bg-emerald-300 disabled:opacity-60 text-white dark:text-slate-950 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>{busy ? 'Creating 1-to-1 Ledger...' : 'Add Person & Generate Invite'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleJoin} className="space-y-4">
              <div>
                <label
                  htmlFor="direct-join-code"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                >
                  Individual Invite Code
                </label>
                <input
                  id="direct-join-code"
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="e.g., ROHA-9K2M4P"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700 dark:focus:ring-emerald-400"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-400 dark:hover:bg-emerald-300 disabled:opacity-60 text-white dark:text-slate-950 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>{busy ? 'Joining...' : 'Join 1-to-1 Ledger'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

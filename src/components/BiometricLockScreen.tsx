import React, { useState } from 'react';
import { Fingerprint, KeyRound, Lock, LogOut } from 'lucide-react';
import { verifyPasskey } from '../lib/biometric';
import { hashPin } from '../lib/crypto';

interface BiometricLockScreenProps {
  uid: string;
  userName: string;
  webauthnCredentialId?: string;
  pinHash?: string;
  onUnlock: () => void;
  onSignOut: () => void;
}

export const BiometricLockScreen: React.FC<BiometricLockScreenProps> = ({
  uid,
  userName,
  webauthnCredentialId,
  pinHash,
  onUnlock,
  onSignOut,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleBiometricUnlock = async () => {
    if (!webauthnCredentialId) return;
    setError(null);
    setBusy(true);
    try {
      const ok = await verifyPasskey(webauthnCredentialId);
      if (ok) {
        onUnlock();
      } else {
        setError('Biometric verification failed.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Biometric prompt dismissed. Use your 6-digit PIN if set.');
    } finally {
      setBusy(false);
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinHash) return;
    setError(null);
    setBusy(true);
    try {
      const computed = await hashPin(pinInput.trim(), uid);
      if (computed === pinHash) {
        onUnlock();
      } else {
        setError('Incorrect vault PIN. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#090D16] px-4">
      <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm">
        <div className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 flex items-center justify-center text-emerald-600 dark:text-emerald-400 mb-5">
          <Lock className="w-6 h-6" />
        </div>

        <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          SplitLedger Vault Locked
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          Authenticate as <span className="font-medium text-slate-900 dark:text-slate-200">{userName}</span> to decrypt shared financial records.
        </p>

        {error && (
          <div className="mt-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="mt-6 space-y-4">
          {webauthnCredentialId && (
            <button
              type="button"
              onClick={handleBiometricUnlock}
              disabled={busy}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Fingerprint className="w-5 h-5" />
              <span>{busy ? 'Verifying Passkey...' : 'Unlock with Passkey / Biometrics'}</span>
            </button>
          )}

          {pinHash && (
            <form onSubmit={handlePinSubmit} className="space-y-3">
              <div>
                <label htmlFor="vault-pin" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  {webauthnCredentialId ? 'Or enter 6-digit fallback PIN' : 'Enter 6-digit Vault PIN'}
                </label>
                <input
                  id="vault-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  pattern="\d{4,6}"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••••"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center font-mono text-lg tracking-[0.4em] focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={busy || pinInput.length < 4}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                <span>Unlock with PIN</span>
              </button>
            </form>
          )}

          {!webauthnCredentialId && !pinHash && (
            <button
              type="button"
              onClick={onUnlock}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium cursor-pointer"
            >
              Continue to Workspace
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="mt-6 w-full min-h-[40px] flex items-center justify-center gap-2 text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign out of Google account</span>
        </button>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { ShieldCheck, Globe, WifiOff, ArrowRight, Sun, Moon, Monitor } from 'lucide-react';
import { ThemePreference } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthGateProps {
  onSignIn: () => Promise<void>;
  theme: ThemePreference;
  onThemeChange: (t: ThemePreference) => void;
  error: string | null;
}

export const AuthGate: React.FC<AuthGateProps> = ({ onSignIn, theme, onThemeChange, error }) => {
  const [signingIn, setSigningIn] = useState(false);

  const handleClick = async () => {
    setSigningIn(true);
    try {
      await onSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#090D16] text-slate-900 dark:text-slate-100">
      <header className="w-full border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-950/80 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
            SplitLedger
          </span>
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onThemeChange('system')}
              aria-label="System theme"
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                theme === 'system'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Monitor className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onThemeChange('light')}
              aria-label="Light theme"
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                theme === 'light'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Sun className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onThemeChange('dark')}
              aria-label="Dark theme"
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                theme === 'dark'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Moon className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
            <div className="space-y-3">
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                Progressive Web App · INR Default · AES-256-GCM Encrypted
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
                Split trip &amp; household expenses with cryptographic clarity.
              </h1>
              <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
                Track shared bills across INR and global currencies, simplify group debts in real time, settle via UPI QR or simulated gateway checkout, and keep logging even offline.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mb-2" />
                <h2 className="text-sm font-semibold">End-to-End Encrypted</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  AES-256-GCM encryption + WebAuthn Passkey lock.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <Globe className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mb-2" />
                <h2 className="text-sm font-semibold">INR &amp; Multi-Currency</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Switch currencies per account and per trip expense.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <WifiOff className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mb-2" />
                <h2 className="text-sm font-semibold">Offline Traveler Sync</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Install directly from browser; auto-syncs on reconnect.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col justify-between p-6 sm:p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                  Sign in to SplitLedger
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Your shared trips and household ledgers sync securely across your devices.
                </p>
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              <button
                type="button"
                onClick={handleClick}
                disabled={signingIn}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>{signingIn ? 'Connecting Google Account...' : 'Continue with Google'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="pt-6 mt-6 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Browser-native Progressive Web App — no app store required.
              </p>
              <PWAInstallButton />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

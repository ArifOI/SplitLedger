import React, { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  Copy,
  Fingerprint,
  KeyRound,
  Lock,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { CurrencyCode, ExpenseGroup, ThemePreference, UserProfile } from '../types';
import { CURRENCY_LIST } from '../lib/currency';
import { isBiometricAvailable, registerPasskey } from '../lib/biometric';
import {
  exportEncryptedKeyring,
  getGroupKeyLocally,
  hashPin,
  importEncryptedKeyring,
  importGroupKeyFromBase64,
  saveGroupKeyLocally,
} from '../lib/crypto';
import { requestPushPermission } from '../lib/notifications';
import { PWAInstallButton } from './PWAInstallButton';

interface SecurityVaultViewProps {
  profile: UserProfile;
  activeGroup: ExpenseGroup | null;
  theme: ThemePreference;
  onThemeChange: (t: ThemePreference) => void;
  onUpdateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  onLockNow: () => void;
  onKeyImported: () => void;
}

export const SecurityVaultView: React.FC<SecurityVaultViewProps> = ({
  profile,
  activeGroup,
  theme,
  onThemeChange,
  onUpdateProfile,
  onLockNow,
  onKeyImported,
}) => {
  const [bioSupported, setBioSupported] = useState(false);
  const [upiInput, setUpiInput] = useState(profile.upiId || '');
  const [pinInput, setPinInput] = useState('');
  const [groupKeyStr, setGroupKeyStr] = useState<string>('');
  const [importGroupKeyInput, setImportGroupKeyInput] = useState('');
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [exportedBundle, setExportedBundle] = useState('');
  const [restoreBundle, setRestoreBundle] = useState('');
  const [restorePass, setRestorePass] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  useEffect(() => {
    isBiometricAvailable().then(setBioSupported);
  }, []);

  useEffect(() => {
    setUpiInput(profile.upiId || '');
  }, [profile.upiId]);

  useEffect(() => {
    if (!activeGroup) {
      setGroupKeyStr('');
      return;
    }
    getGroupKeyLocally(activeGroup.id).then((k) => setGroupKeyStr(k || ''));
  }, [activeGroup]);

  const notify = (msg: string) => {
    setErrorMsg(null);
    setStatusMsg(msg);
  };

  const fail = (err: unknown) => {
    setStatusMsg(null);
    setErrorMsg(err instanceof Error ? err.message : 'Operation failed.');
  };

  const handleEnrollPasskey = async () => {
    try {
      const credId = await registerPasskey(profile.uid, profile.email, profile.displayName);
      await onUpdateProfile({ webauthnCredentialId: credId, biometricEnabled: true });
      notify('WebAuthn Passkey registered and biometric vault lock enabled.');
    } catch (err) {
      fail(err);
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.length < 4) {
      fail(new Error('PIN must be 4–6 digits.'));
      return;
    }
    try {
      const pinHash = await hashPin(pinInput, profile.uid);
      await onUpdateProfile({ pinHash, biometricEnabled: true });
      setPinInput('');
      notify('Vault PIN saved and lock enabled.');
    } catch (err) {
      fail(err);
    }
  };

  const handleToggleLock = async () => {
    try {
      await onUpdateProfile({ biometricEnabled: !profile.biometricEnabled });
      notify(!profile.biometricEnabled ? 'Launch lock enabled.' : 'Launch lock disabled.');
    } catch (err) {
      fail(err);
    }
  };

  const handleToggleNotifications = async () => {
    try {
      if (!profile.notificationsEnabled) {
        const perm = await requestPushPermission();
        await onUpdateProfile({ notificationsEnabled: true });
        notify(
          perm === 'granted'
            ? 'Browser push notifications and budget alerts active.'
            : 'In-app alerts enabled (browser notification permission was blocked).'
        );
      } else {
        await onUpdateProfile({ notificationsEnabled: false });
        notify('Push notification alerts paused.');
      }
    } catch (err) {
      fail(err);
    }
  };

  const handleCopyGroupKey = async () => {
    if (!groupKeyStr) return;
    await navigator.clipboard.writeText(groupKeyStr);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 1800);
  };

  const handleImportGroupKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !importGroupKeyInput.trim()) return;
    try {
      await importGroupKeyFromBase64(importGroupKeyInput.trim());
      await saveGroupKeyLocally(activeGroup.id, importGroupKeyInput.trim());
      setGroupKeyStr(importGroupKeyInput.trim());
      setImportGroupKeyInput('');
      onKeyImported();
      notify(`Imported AES-256 key for ${activeGroup.name}.`);
    } catch (err) {
      fail(err);
    }
  };

  const handleExportKeyring = async (e: React.FormEvent) => {
    e.preventDefault();
    if (backupPassphrase.length < 6) {
      fail(new Error('Use at least 6 characters for your keyring backup passphrase.'));
      return;
    }
    try {
      const bundle = await exportEncryptedKeyring(backupPassphrase);
      setExportedBundle(bundle);
      await onUpdateProfile({ keyringBackup: bundle });
      notify('Encrypted keyring backup generated and saved to your account.');
    } catch (err) {
      fail(err);
    }
  };

  const handleRestoreKeyring = async (e: React.FormEvent) => {
    e.preventDefault();
    const source = restoreBundle.trim() || profile.keyringBackup || '';
    if (!source || !restorePass) {
      fail(new Error('Provide both the encrypted backup and passphrase.'));
      return;
    }
    try {
      const count = await importEncryptedKeyring(source, restorePass);
      setRestorePass('');
      onKeyImported();
      notify(`Restored ${count} group encryption keys to this device.`);
    } catch {
      fail(new Error('Incorrect passphrase or malformed keyring backup.'));
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          Security Vault, Account Preferences &amp; PWA
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Configure account currency, WebAuthn biometrics, AES-256-GCM keys, push alerts, and offline PWA installation.
        </p>
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Account Currency, UPI &amp; Appearance
          </h3>

          <div>
            <label htmlFor="acct-currency" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Default Account Reporting Currency
            </label>
            <select
              id="acct-currency"
              value={profile.defaultCurrency}
              onChange={(e) => onUpdateProfile({ defaultCurrency: e.target.value as CurrencyCode })}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
            >
              {CURRENCY_LIST.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} ({c.symbol}) — {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="acct-upi" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Your UPI ID (for receiving trip settlements)
            </label>
            <div className="flex gap-2">
              <input
                id="acct-upi"
                type="text"
                value={upiInput}
                onChange={(e) => setUpiInput(e.target.value)}
                placeholder="yourname@okaxis"
                className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-sm"
              />
              <button
                type="button"
                onClick={() => onUpdateProfile({ upiId: upiInput.trim() }).then(() => notify('UPI ID updated.'))}
                className="min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-medium cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Theme Mode
            </span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              {(
                [
                  { id: 'system', label: 'System', Icon: Monitor },
                  { id: 'light', label: 'Light', Icon: Sun },
                  { id: 'dark', label: 'Dark', Icon: Moon },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    onThemeChange(id);
                    onUpdateProfile({ themePreference: id });
                  }}
                  className={`min-h-[38px] rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                    theme === id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Fingerprint className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Biometric Passkey &amp; PIN Lock</span>
            </h3>
            <button
              type="button"
              onClick={onLockNow}
              className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Lock Vault Now</span>
            </button>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            {bioSupported
              ? 'Platform authenticator detected (Touch ID / Face ID / Windows Hello).'
              : 'Hardware Passkey not available in this browser context; 6-digit PIN fallback is active.'}
          </p>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleEnrollPasskey}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-2 cursor-pointer"
            >
              <Fingerprint className="w-4 h-4" />
              <span>{profile.webauthnCredentialId ? 'Re-enroll Passkey' : 'Enroll WebAuthn Passkey'}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleLock}
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
            >
              {profile.biometricEnabled ? 'Launch Lock: Active' : 'Launch Lock: Off'}
            </button>
          </div>

          <form onSubmit={handleSavePin} className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <label htmlFor="new-pin" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Set / Update 6-Digit Fallback PIN
            </label>
            <div className="flex gap-2">
              <input
                id="new-pin"
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
                placeholder="6 digits"
                className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-sm"
              />
              <button
                type="submit"
                className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Set PIN</span>
              </button>
            </div>
          </form>
        </section>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>AES-256-GCM Group Encryption Keys</span>
          </h3>

          {activeGroup ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Active Group: <strong className="text-slate-800 dark:text-slate-200">{activeGroup.name}</strong> · Fingerprint{' '}
                <span className="font-mono">{activeGroup.keyFingerprint}</span>
              </p>

              {groupKeyStr ? (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={groupKeyStr}
                    aria-label="Current group encryption key"
                    className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleCopyGroupKey}
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedKey ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              ) : (
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  Key not found on this device. Import the group key below to decrypt notes.
                </p>
              )}

              <form onSubmit={handleImportGroupKey} className="flex gap-2">
                <input
                  type="text"
                  value={importGroupKeyInput}
                  onChange={(e) => setImportGroupKeyInput(e.target.value)}
                  placeholder="Paste group base64 key..."
                  className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs"
                />
                <button
                  type="submit"
                  className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium cursor-pointer"
                >
                  Import
                </button>
              </form>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select or create a group to view its AES-256-GCM key.
            </p>
          )}

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <form onSubmit={handleExportKeyring} className="flex gap-2">
              <input
                type="password"
                value={backupPassphrase}
                onChange={(e) => setBackupPassphrase(e.target.value)}
                placeholder="Backup passphrase (min 6 chars)"
                className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
              />
              <button
                type="submit"
                className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                Backup Keys
              </button>
            </form>
            {exportedBundle && (
              <textarea
                readOnly
                rows={2}
                value={exportedBundle}
                className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[11px]"
              />
            )}

            <form onSubmit={handleRestoreKeyring} className="space-y-2">
              <div className="flex gap-2">
                <input
                  type="password"
                  value={restorePass}
                  onChange={(e) => setRestorePass(e.target.value)}
                  placeholder="Passphrase to restore cloud/pasted backup"
                  className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                />
                <button
                  type="submit"
                  className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
                >
                  Restore
                </button>
              </div>
              <input
                type="text"
                value={restoreBundle}
                onChange={(e) => setRestoreBundle(e.target.value)}
                placeholder={profile.keyringBackup ? 'Optional: leave blank to restore from cloud backup' : 'Paste encrypted keyring JSON'}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[11px]"
              />
            </form>
          </div>
        </section>

        <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Push Alerts &amp; Progressive Web App
          </h3>

          <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Debt &amp; Budget Push Alerts</span>
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Alerts at 80% / 100% group budget and pending debt reminders.
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleNotifications}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                profile.notificationsEnabled
                  ? 'bg-emerald-600 text-white'
                  : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              {profile.notificationsEnabled ? 'Enabled' : 'Enable'}
            </button>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              SplitLedger runs as a browser-native Progressive Web App with Workbox caching and Firestore IndexedDB offline sync—no app store installation needed.
            </p>
            <PWAInstallButton />
          </div>
        </section>
      </div>
    </div>
  );
};

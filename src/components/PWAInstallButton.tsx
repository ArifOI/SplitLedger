import React, { useState } from 'react';
import { Download, Share, X, CheckCircle2 } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  variant?: 'default' | 'header';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  variant = 'default',
}) => {
  const { isInstallable, isStandalone, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  const handleInstallClick = async () => {
    if (isStandalone) return;
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuide(true);
  };

  if (variant === 'header') {
    return (
      <>
        <button
          type="button"
          disabled={isStandalone}
          onClick={handleInstallClick}
          title={isStandalone ? 'Already opened from installed PWA' : 'Install as PWA'}
          aria-label={isStandalone ? 'Installed as PWA' : 'Install as PWA'}
          className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
            isStandalone
              ? 'bg-emerald-700/20 dark:bg-emerald-400/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900 opacity-60 cursor-not-allowed'
              : 'bg-slate-950 hover:bg-slate-800 dark:bg-black dark:hover:bg-slate-900 dark:border dark:border-slate-700 text-white cursor-pointer'
          }`}
        >
          {isStandalone ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          ) : isIOS ? (
            <Share className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Download className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>Install</span>
        </button>

        {showGuide && (
          <PWAInstallGuideModal isIOS={isIOS} onClose={() => setShowGuide(false)} />
        )}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        disabled={isStandalone}
        onClick={handleInstallClick}
        className={`flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-2 text-xs min-h-[40px]' : 'w-full px-4 py-2.5 text-sm min-h-[44px]'
        } ${
          isStandalone
            ? 'bg-emerald-700 dark:bg-emerald-400 text-white dark:text-slate-950 cursor-default disabled:opacity-95'
            : 'bg-slate-950 hover:bg-slate-800 dark:bg-black dark:hover:bg-slate-900 dark:border dark:border-slate-700 text-white cursor-pointer'
        }`}
      >
        {isStandalone ? (
          <>
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Installed as PWA</span>
          </>
        ) : (
          <>
            {isIOS ? (
              <Share className="w-4 h-4 shrink-0" />
            ) : (
              <Download className="w-4 h-4 shrink-0" />
            )}
            <span>Install as PWA</span>
          </>
        )}
      </button>

      {showGuide && (
        <PWAInstallGuideModal isIOS={isIOS} onClose={() => setShowGuide(false)} />
      )}
    </>
  );
};

interface PWAInstallGuideModalProps {
  isIOS: boolean;
  onClose: () => void;
}

const PWAInstallGuideModal: React.FC<PWAInstallGuideModalProps> = ({ isIOS, onClose }) => (
  <div
    className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
    role="dialog"
    aria-modal="true"
    aria-labelledby="pwa-guide-title"
  >
    <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl text-slate-900 dark:text-slate-100">
      <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-4 sm:hidden" />
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 id="pwa-guide-title" className="text-lg font-semibold text-slate-900 dark:text-white">
            Install PaySplitr PWA
          </h3>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Run offline from your home screen with no app store installation required.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          aria-label="Close install guide"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="mt-5 space-y-3 text-sm text-slate-700 dark:text-slate-300">
        {isIOS ? (
          <>
            <p>1. Open this page in Safari and tap the <strong>Share</strong> icon in the toolbar.</p>
            <p>2. Scroll down and tap <strong>Add to Home Screen</strong>.</p>
            <p>3. Launch PaySplitr directly from your home screen in standalone mode.</p>
          </>
        ) : (
          <>
            <p>1. Click the <strong>Install</strong> icon in your browser address bar (Chrome, Edge, Brave, or Android).</p>
            <p>2. Confirm <strong>Install</strong> to cache the full app shell for offline travel use.</p>
          </>
        )}
      </div>

      <button
        type="button"
        onClick={onClose}
        className="mt-6 w-full min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-400 dark:hover:bg-emerald-300 text-white dark:text-slate-950 text-sm font-semibold transition-colors cursor-pointer"
      >
        Got It
      </button>
    </div>
  </div>
);

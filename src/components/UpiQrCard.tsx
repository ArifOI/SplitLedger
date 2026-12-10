import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Maximize2 } from 'lucide-react';

export const UPI_ID_PATTERN = /^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9]{2,}$/;

export function buildUpiPaymentUri(upiId: string, payeeName: string): string {
  const pa = upiId.trim();
  const pn = (payeeName || 'PaySplitr User').trim();
  return `upi://pay?pa=${encodeURIComponent(pa)}&pn=${encodeURIComponent(pn)}&cu=INR`;
}

interface UpiQrCardProps {
  upiId: string;
  payeeName: string;
  size?: 'inline' | 'fullscreen';
  onExpandFullScreen?: () => void;
}

export const UpiQrCard: React.FC<UpiQrCardProps> = ({
  upiId,
  payeeName,
  size = 'inline',
  onExpandFullScreen,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const cleanUpi = upiId.trim();
  const isValid = UPI_ID_PATTERN.test(cleanUpi);

  useEffect(() => {
    let active = true;
    if (!isValid) {
      setQrDataUrl('');
      return;
    }
    const uri = buildUpiPaymentUri(cleanUpi, payeeName);
    QRCode.toDataURL(uri, {
      width: size === 'fullscreen' ? 360 : 300,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [cleanUpi, payeeName, isValid, size]);

  if (!isValid) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(cleanUpi);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className={`flex flex-col items-center text-center ${
        size === 'fullscreen'
          ? 'w-full max-w-sm mx-auto space-y-5'
          : 'p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3.5'
      }`}
    >
      <div className="relative bg-white p-4 rounded-2xl shadow-sm border border-slate-200">
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt={`UPI payment QR code for ${payeeName}`}
            className={
              size === 'fullscreen'
                ? 'w-64 h-64 sm:w-72 sm:h-72 object-contain block'
                : 'w-52 h-52 sm:w-60 sm:h-60 object-contain block'
            }
          />
        ) : (
          <div
            className={`${
              size === 'fullscreen' ? 'w-64 h-64 sm:w-72 sm:h-72' : 'w-52 h-52 sm:w-60 sm:h-60'
            } flex items-center justify-center`}
          >
            <div className="w-7 h-7 rounded-full border-2 border-emerald-700 border-t-transparent animate-spin" />
          </div>
        )}
      </div>

      <div className="space-y-1">
        <p className="font-display text-base font-bold text-slate-900 dark:text-white">
          {payeeName || 'PaySplitr User'}
        </p>
        <div className="flex items-center justify-center gap-2 flex-wrap">
          <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
            {cleanUpi}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {onExpandFullScreen && size === 'inline' && (
        <button
          type="button"
          onClick={onExpandFullScreen}
          className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
          <span>Full Screen QR</span>
        </button>
      )}
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  MessageSquare,
  QrCode,
  Settings,
  X,
} from 'lucide-react';
import { CurrencyCode, SettlementMethod, SimplifiedDebt } from '../types';
import { convertCurrency, formatMoney } from '../lib/currency';

interface SettleUpModalProps {
  open: boolean;
  onClose: () => void;
  debt: SimplifiedDebt | null;
  groupName: string;
  groupCurrency: CurrencyCode;
  currentUserMemberId?: string;
  onOpenSettings?: () => void;
  onRemindRecipientInChat?: (recipientName: string) => Promise<void>;
  onConfirmSettlement: (payload: {
    fromMemberId: string;
    toMemberId: string;
    amount: number;
    currency: CurrencyCode;
    fxRateToBase: number;
    baseAmount: number;
    method: SettlementMethod;
    transactionRef: string;
    memo: string;
  }) => Promise<void>;
}

export const SettleUpModal: React.FC<SettleUpModalProps> = ({
  open,
  onClose,
  debt,
  groupName,
  groupCurrency,
  currentUserMemberId,
  onOpenSettings,
  onRemindRecipientInChat,
  onConfirmSettlement,
}) => {
  const [amountInput, setAmountInput] = useState('');
  const [utrInput, setUtrInput] = useState('');
  const [memo, setMemo] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [reminding, setReminding] = useState(false);
  const [reminded, setReminded] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [completedInfo, setCompletedInfo] = useState<{
    ref: string;
    paidAmount: number;
    isPartial: boolean;
    upiId: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !debt) return;
    setError(null);
    setCompletedInfo(null);
    setProcessing(false);
    setCopiedUpi(false);
    setReminding(false);
    setReminded(false);
    setAmountInput(debt.amountBase.toFixed(2));
    setUtrInput('');
    setMemo(`Settlement for ${groupName}`);
  }, [open, debt, groupName]);

  const recipientUpi = (debt?.toUpiId || '').trim();
  const maxAmount = debt ? Number(debt.amountBase.toFixed(2)) : 0;
  const parsedAmount = Number.parseFloat(amountInput);
  const isAmountValid =
    Number.isFinite(parsedAmount) && parsedAmount > 0 && parsedAmount <= maxAmount + 0.01;
  const effectiveAmount = isAmountValid ? Math.min(parsedAmount, maxAmount) : 0;
  const isPartialAmount = isAmountValid && maxAmount - effectiveAmount > 0.01;
  const remainingAfterPayment = isAmountValid ? Math.max(0, maxAmount - effectiveAmount) : maxAmount;

  const inrAmount =
    debt && effectiveAmount > 0 ? convertCurrency(effectiveAmount, groupCurrency, 'INR') : 0;

  const upiUri =
    debt && recipientUpi && inrAmount > 0
      ? `upi://pay?pa=${encodeURIComponent(recipientUpi)}&pn=${encodeURIComponent(
          debt.toName
        )}&am=${inrAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(
          (memo.trim() || `PaySplitr ${groupName}`).slice(0, 60)
        )}`
      : '';

  useEffect(() => {
    if (!open || !upiUri) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(upiUri, {
      width: 220,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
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
  }, [open, upiUri]);

  if (!open || !debt) return null;

  const isSelfRecipient = Boolean(currentUserMemberId && debt.toMemberId === currentUserMemberId);

  const handleCopyUpi = async () => {
    if (!recipientUpi) return;
    try {
      await navigator.clipboard.writeText(recipientUpi);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleRemind = async () => {
    if (!onRemindRecipientInChat || reminding) return;
    setReminding(true);
    setError(null);
    try {
      await onRemindRecipientInChat(debt.toName);
      setReminded(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reminder.');
    } finally {
      setReminding(false);
    }
  };

  const handleComplete = async () => {
    if (!recipientUpi) {
      setError(`${debt.toName} must add a UPI ID in Settings first.`);
      return;
    }
    if (!isAmountValid) {
      setError(`Enter an amount between 0.01 and ${formatMoney(maxAmount, groupCurrency)}.`);
      return;
    }

    const cleanedUtr = utrInput.trim().slice(0, 64);
    if (cleanedUtr && cleanedUtr.length < 4) {
      setError('UPI UTR / reference number must be at least 4 characters (or leave blank).');
      return;
    }

    setError(null);
    setProcessing(true);
    try {
      const ref =
        cleanedUtr ||
        `UPI-${Date.now().toString(36).toUpperCase()}-${Math.random()
          .toString(36)
          .slice(2, 6)
          .toUpperCase()}`;

      await onConfirmSettlement({
        fromMemberId: debt.fromMemberId,
        toMemberId: debt.toMemberId,
        amount: effectiveAmount,
        currency: groupCurrency,
        fxRateToBase: 1,
        baseAmount: effectiveAmount,
        method: 'upi_qr',
        transactionRef: ref,
        memo: memo.trim().slice(0, 280) || `UPI settlement for ${groupName}`,
      });

      setCompletedInfo({
        ref,
        paidAmount: effectiveAmount,
        isPartial: isPartialAmount,
        upiId: recipientUpi,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Settlement recording failed.');
    } finally {
      setProcessing(false);
    }
  };

  const downloadReceipt = () => {
    if (!completedInfo) return;
    const text = [
      'PAYSPLITR UPI SETTLEMENT RECEIPT',
      '====================================',
      `Reference / UTR: ${completedInfo.ref}`,
      `Ledger:          ${groupName}`,
      `From:            ${debt.fromName}`,
      `To:              ${debt.toName}`,
      `Recipient UPI:   ${completedInfo.upiId}`,
      `Amount Paid:     ${formatMoney(completedInfo.paidAmount, groupCurrency)}${
        completedInfo.isPartial ? ' (Partial)' : ' (Full)'
      }`,
      `Channel:         UPI`,
      `Status:          COMPLETED`,
      `Timestamp:       ${new Date().toISOString()}`,
      `Note:            ${memo.trim() || `UPI settlement for ${groupName}`}`,
    ].join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `upi-receipt-${completedInfo.ref}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settle-modal-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100">
        <div className="px-5 pt-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2
                id="settle-modal-title"
                className="font-display text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2"
              >
                <QrCode className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                <span>Settle Balance via UPI</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {debt.fromName} paying {debt.toName} · Total owed{' '}
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {formatMoney(debt.amountBase, groupCurrency)}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Close settle modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {completedInfo ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div>
                <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  {completedInfo.isPartial ? 'Partial UPI Settlement Recorded' : 'UPI Settlement Recorded'}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  {formatMoney(completedInfo.paidAmount, groupCurrency)} paid from {debt.fromName} to{' '}
                  {debt.toName} ({completedInfo.upiId}).
                </p>
                <p className="font-mono text-xs text-slate-500 dark:text-slate-400 mt-2">
                  UTR / Ref: {completedInfo.ref}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="button"
                  onClick={downloadReceipt}
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-medium flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Receipt</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-400 dark:hover:bg-emerald-300 text-white dark:text-slate-950 text-sm font-semibold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : !recipientUpi ? (
            <div className="space-y-4">
              {error && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              <div className="p-5 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 space-y-3 text-center">
                <div className="w-12 h-12 mx-auto rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-400 flex items-center justify-center">
                  <AlertCircle className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    {isSelfRecipient
                      ? 'Add your UPI ID in Settings first'
                      : `${debt.toName} hasn’t added a UPI ID yet`}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-sm mx-auto">
                    {isSelfRecipient
                      ? 'UPI QR codes are generated from your Profile Settings UPI ID. Save your UPI ID in Settings so members can pay you directly.'
                      : `UPI QR codes are generated from each member's saved Profile Settings UPI ID. Ask ${debt.toName} to add their UPI ID in Settings to enable UPI settlement.`}
                  </p>
                </div>

                {reminded && (
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    Reminder posted to {groupName} Chat.
                  </p>
                )}

                <div className="flex flex-col sm:flex-row gap-2.5 pt-2 justify-center">
                  {isSelfRecipient && onOpenSettings ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenSettings();
                      }}
                      className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-400 dark:hover:bg-emerald-300 text-white dark:text-slate-950 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Settings className="w-4 h-4" />
                      <span>Open Profile Settings</span>
                    </button>
                  ) : (
                    onRemindRecipientInChat && (
                      <button
                        type="button"
                        disabled={reminding || reminded}
                        onClick={handleRemind}
                        className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-400 dark:hover:bg-emerald-300 disabled:opacity-60 text-white dark:text-slate-950 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <MessageSquare className="w-4 h-4" />
                        <span>
                          {reminded
                            ? 'Reminder Sent in Chat'
                            : reminding
                              ? 'Sending Reminder...'
                              : `Remind ${debt.toName} in Chat`}
                        </span>
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {error && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              {/* Saved Recipient UPI ID */}
              <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Recipient UPI ID ({debt.toName})
                  </p>
                  <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                    {recipientUpi}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyUpi}
                  className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  {copiedUpi ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                      <span className="text-emerald-700 dark:text-emerald-400">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              {/* Editable Settlement Amount (Full or Partial) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="upi-settle-amount"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Settlement Amount ({groupCurrency})
                  </label>
                  {isPartialAmount && (
                    <button
                      type="button"
                      onClick={() => setAmountInput(maxAmount.toFixed(2))}
                      className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      Reset to full ({formatMoney(maxAmount, groupCurrency)})
                    </button>
                  )}
                </div>
                <input
                  id="upi-settle-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={maxAmount}
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700 dark:focus:ring-emerald-400"
                />
                {!isAmountValid ? (
                  <p className="text-[11px] text-red-600 dark:text-red-400">
                    Enter an amount greater than 0 and up to {formatMoney(maxAmount, groupCurrency)}.
                  </p>
                ) : isPartialAmount ? (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Partial payment · Remaining balance after settlement:{' '}
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                      {formatMoney(remainingAfterPayment, groupCurrency)}
                    </span>
                  </p>
                ) : null}
              </div>

              {/* Live UPI QR Code */}
              <div className="flex flex-col items-center justify-center p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                {qrDataUrl && isAmountValid ? (
                  <img
                    src={qrDataUrl}
                    alt={`UPI QR code to pay ${debt.toName}`}
                    referrerPolicy="no-referrer"
                    className="w-44 h-44 rounded-xl bg-white p-2 border border-slate-200"
                  />
                ) : (
                  <div className="w-44 h-44 rounded-xl bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 text-center px-4">
                    Enter a valid amount to generate UPI QR
                  </div>
                )}
                <p className="mt-3 font-mono text-sm font-semibold text-slate-900 dark:text-white">
                  {formatMoney(inrAmount, 'INR')}
                  {groupCurrency !== 'INR' && isAmountValid && (
                    <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-1.5">
                      ({formatMoney(effectiveAmount, groupCurrency)})
                    </span>
                  )}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Scan with GPay, PhonePe, Paytm, or BHIM
                </p>
                {upiUri && (
                  <a
                    href={upiUri}
                    className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    <span>Open UPI App</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              {/* Optional UTR / Reference ID + Note */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="upi-utr-ref"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    UPI UTR / Ref ID (optional)
                  </label>
                  <input
                    id="upi-utr-ref"
                    type="text"
                    maxLength={64}
                    value={utrInput}
                    onChange={(e) => setUtrInput(e.target.value)}
                    placeholder="e.g. 412890123456"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-emerald-700 dark:focus:ring-emerald-400"
                  />
                </div>
                <div>
                  <label
                    htmlFor="upi-memo"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Note (optional)
                  </label>
                  <input
                    id="upi-memo"
                    type="text"
                    maxLength={200}
                    value={memo}
                    onChange={(e) => setMemo(e.target.value)}
                    placeholder="Paid via GPay"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-700 dark:focus:ring-emerald-400"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={processing || !isAmountValid}
                onClick={handleComplete}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-400 dark:hover:bg-emerald-300 disabled:opacity-60 text-white dark:text-slate-950 text-sm font-semibold transition-colors cursor-pointer"
              >
                {processing
                  ? 'Recording UPI Payment...'
                  : isPartialAmount
                    ? `Confirm Partial UPI Payment (${formatMoney(effectiveAmount, groupCurrency)})`
                    : 'Confirm UPI Payment Completed'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

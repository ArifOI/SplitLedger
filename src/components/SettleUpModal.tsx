import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  QrCode,
  ShieldCheck,
  Smartphone,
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

type GatewayTab = 'upi' | 'razorpay' | 'stripe';

export const SettleUpModal: React.FC<SettleUpModalProps> = ({
  open,
  onClose,
  debt,
  groupName,
  groupCurrency,
  onConfirmSettlement,
}) => {
  const [tab, setTab] = useState<GatewayTab>('upi');
  const [upiHandle, setUpiHandle] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [payerUpi, setPayerUpi] = useState('');
  const [cardLast4, setCardLast4] = useState('4242');
  const [memo, setMemo] = useState('');
  const [processing, setProcessing] = useState(false);
  const [completedRef, setCompletedRef] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !debt) return;
    setError(null);
    setCompletedRef(null);
    setProcessing(false);
    setTab(groupCurrency === 'INR' ? 'upi' : 'stripe');
    setUpiHandle(debt.toUpiId || `${debt.toName.toLowerCase().replace(/[^a-z0-9]/g, '')}@okaxis`);
    setMemo(`Settlement for ${groupName}`);
  }, [open, debt, groupName, groupCurrency]);

  const inrAmount = debt ? convertCurrency(debt.amountBase, groupCurrency, 'INR') : 0;
  const upiUri = debt
    ? `upi://pay?pa=${encodeURIComponent(upiHandle || 'splitledger@upi')}&pn=${encodeURIComponent(
        debt.toName
      )}&am=${inrAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`SplitLedger ${groupName}`)}`
    : '';

  useEffect(() => {
    if (!open || !upiUri) return;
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

  const handleComplete = async (method: SettlementMethod) => {
    setError(null);
    setProcessing(true);
    try {
      await new Promise((r) => setTimeout(r, 900));
      const prefix =
        method === 'upi_qr' ? 'UPI' : method === 'razorpay_sim' ? 'RZP' : 'STRP';
      const ref = `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random()
        .toString(36)
        .slice(2, 6)
        .toUpperCase()}`;

      await onConfirmSettlement({
        fromMemberId: debt.fromMemberId,
        toMemberId: debt.toMemberId,
        amount: debt.amountBase,
        currency: groupCurrency,
        fxRateToBase: 1,
        baseAmount: debt.amountBase,
        method,
        transactionRef: ref,
        memo: memo.trim() || `Settled via ${method}`,
      });
      setCompletedRef(ref);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Settlement recording failed.');
    } finally {
      setProcessing(false);
    }
  };

  const downloadReceipt = () => {
    if (!completedRef) return;
    const text = [
      'SPLITLEDGER SETTLEMENT RECEIPT',
      '====================================',
      `Reference:  ${completedRef}`,
      `Group:      ${groupName}`,
      `From:       ${debt.fromName}`,
      `To:         ${debt.toName}`,
      `Amount:     ${formatMoney(debt.amountBase, groupCurrency)}`,
      `Channel:    ${tab.toUpperCase()}`,
      `Status:     COMPLETED`,
      `Timestamp:  ${new Date().toISOString()}`,
      `Memo:       ${memo}`,
    ].join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `receipt-${completedRef}.txt`;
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
      <div className="w-full sm:max-w-lg max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 pt-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
          <div className="flex items-center justify-between">
            <div>
              <h2 id="settle-modal-title" className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Settle Trip Balance
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {debt.fromName} paying {debt.toName} ·{' '}
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {formatMoney(debt.amountBase, groupCurrency)}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Close settle modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {completedRef ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div>
                <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  Settlement Recorded
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  {formatMoney(debt.amountBase, groupCurrency)} paid from {debt.fromName} to {debt.toName}.
                </p>
                <p className="font-mono text-xs text-slate-500 mt-2">
                  Ref: {completedRef}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="button"
                  onClick={downloadReceipt}
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Receipt</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <>
              {error && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setTab('upi')}
                  className={`min-h-[40px] px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    tab === 'upi'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>UPI QR</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('razorpay')}
                  className={`min-h-[40px] px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    tab === 'razorpay'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Razorpay</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('stripe')}
                  className={`min-h-[40px] px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    tab === 'stripe'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Stripe</span>
                </button>
              </div>

              {tab === 'upi' && (
                <div className="space-y-4">
                  <div>
                    <label htmlFor="upi-payee" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      Recipient UPI ID
                    </label>
                    <input
                      id="upi-payee"
                      type="text"
                      value={upiHandle}
                      onChange={(e) => setUpiHandle(e.target.value)}
                      placeholder="name@okaxis"
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-sm"
                    />
                  </div>

                  <div className="flex flex-col items-center justify-center p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt={`UPI QR code to pay ${debt.toName}`}
                        className="w-44 h-44 rounded-xl bg-white p-2 border border-slate-200"
                      />
                    ) : (
                      <div className="w-44 h-44 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
                    )}
                    <p className="mt-3 font-mono text-sm font-semibold text-slate-900 dark:text-white">
                      {formatMoney(inrAmount, 'INR')}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Scan with GPay, PhonePe, Paytm, or BHIM
                    </p>
                    <a
                      href={upiUri}
                      className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      <span>Open UPI App Intent</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>

                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => handleComplete('upi_qr')}
                    className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
                  >
                    {processing ? 'Confirming UPI Transfer...' : 'Confirm UPI Payment Completed'}
                  </button>
                </div>
              )}

              {tab === 'razorpay' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        Razorpay Checkout (Simulated)
                      </span>
                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                        {formatMoney(inrAmount, 'INR')}
                      </span>
                    </div>
                    <div>
                      <label htmlFor="rzp-upi" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Payer UPI ID or Netbanking Handle
                      </label>
                      <input
                        id="rzp-upi"
                        type="text"
                        value={payerUpi}
                        onChange={(e) => setPayerUpi(e.target.value)}
                        placeholder="you@okicici"
                        className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-sm"
                      />
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>Simulated gateway checkout for instant trip balance reconciliation.</span>
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => handleComplete('razorpay_sim')}
                    className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
                  >
                    {processing ? 'Authorizing Razorpay Checkout...' : `Pay ${formatMoney(inrAmount, 'INR')} via Razorpay`}
                  </button>
                </div>
              )}

              {tab === 'stripe' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        Stripe Express Checkout (Simulated)
                      </span>
                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                        {formatMoney(debt.amountBase, groupCurrency)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="stripe-card" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                          Test Card Ending
                        </label>
                        <input
                          id="stripe-card"
                          type="text"
                          maxLength={4}
                          value={cardLast4}
                          onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, ''))}
                          className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-sm"
                        />
                      </div>
                      <div>
                        <label htmlFor="stripe-memo" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                          Encrypted Memo
                        </label>
                        <input
                          id="stripe-memo"
                          type="text"
                          value={memo}
                          onChange={(e) => setMemo(e.target.value)}
                          className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
                        />
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => handleComplete('stripe_sim')}
                    className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
                  >
                    {processing
                      ? 'Processing Stripe Payment...'
                      : `Pay ${formatMoney(debt.amountBase, groupCurrency)} via Stripe`}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

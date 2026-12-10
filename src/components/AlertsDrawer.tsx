import React from 'react';
import { Bell, Check, Send, X } from 'lucide-react';
import { UserAlert } from '../types';

interface AlertsDrawerProps {
  open: boolean;
  onClose: () => void;
  alerts: UserAlert[];
  onMarkRead: (alertId: string) => Promise<void>;
  onSendDebtReminder: () => Promise<void>;
}

export const AlertsDrawer: React.FC<AlertsDrawerProps> = ({
  open,
  onClose,
  alerts,
  onMarkRead,
  onSendDebtReminder,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="alerts-drawer-title"
    >
      <div className="w-full max-w-md h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl text-slate-900 dark:text-slate-100">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
            <h2 id="alerts-drawer-title" className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Alerts &amp; Debt Reminders
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Close alerts drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onSendDebtReminder}
            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>Dispatch Pending Debt Push Reminder</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {alerts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No pending budget alerts or debt notifications right now.
            </div>
          ) : (
            alerts.map((alert) => (
              <div
                key={alert.id}
                className={`p-4 flex items-start justify-between gap-3 ${
                  alert.read ? 'opacity-65' : 'bg-emerald-50/40 dark:bg-emerald-950/20'
                }`}
              >
                <div className="space-y-1">
                  <p className="text-sm font-medium text-slate-900 dark:text-white">{alert.title}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {alert.message}
                  </p>
                </div>
                {!alert.read && (
                  <button
                    type="button"
                    onClick={() => onMarkRead(alert.id)}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 cursor-pointer shrink-0"
                    title="Mark as read"
                    aria-label="Mark alert as read"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import {
  CurrencyCode,
  DecryptedExpense,
  ExpenseGroup,
  GroupMember,
  MemberBalance,
} from '../types';
import {
  aggregateCategorySpending,
  aggregateMonthlySpending,
  exportExpensesCsv,
} from '../lib/balances';
import { CATEGORY_LABELS, convertCurrency, formatMoney } from '../lib/currency';
import {
  CategoryBreakdownChart,
  DebtDistributionChart,
  MonthlySpendingChart,
} from './Charts';

interface AnalyticsReportsViewProps {
  group: ExpenseGroup;
  members: GroupMember[];
  expenses: DecryptedExpense[];
  balances: MemberBalance[];
  reportCurrency: CurrencyCode;
}

export const AnalyticsReportsView: React.FC<AnalyticsReportsViewProps> = ({
  group,
  members,
  expenses,
  balances,
  reportCurrency,
}) => {
  const [monthFilter, setMonthFilter] = useState<string>('all');

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    expenses.forEach((e) => set.add(e.expenseDate.slice(0, 7)));
    return Array.from(set).sort().reverse();
  }, [expenses]);

  const filteredExpenses = useMemo(() => {
    if (monthFilter === 'all') return expenses;
    return expenses.filter((e) => e.expenseDate.startsWith(monthFilter));
  }, [expenses, monthFilter]);

  const monthlyData = useMemo(
    () => aggregateMonthlySpending(filteredExpenses, group.baseCurrency, reportCurrency),
    [filteredExpenses, group.baseCurrency, reportCurrency]
  );

  const categoryData = useMemo(
    () => aggregateCategorySpending(filteredExpenses, group.baseCurrency, reportCurrency),
    [filteredExpenses, group.baseCurrency, reportCurrency]
  );

  const totalSpendBase = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + e.baseAmount, 0),
    [filteredExpenses]
  );
  const totalSpendReport = convertCurrency(totalSpendBase, group.baseCurrency, reportCurrency);
  const budgetReport = convertCurrency(group.budgetLimit, group.baseCurrency, reportCurrency);
  const budgetPct = budgetReport > 0 ? Math.min(100, Math.round((totalSpendReport / budgetReport) * 100)) : 0;

  const memberLookup = useMemo(() => new Map(members.map((m) => [m.id, m.displayName])), [members]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Expense Reports &amp; Visual Analytics
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {group.name} · Reporting in {reportCurrency} · {filteredExpenses.length} recorded expenses
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            aria-label="Filter report by month"
            className="min-h-[40px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-medium"
          >
            <option value="all">All Months</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => exportExpensesCsv(group.name, filteredExpenses, members, group.baseCurrency)}
            className="min-h-[40px] px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {group.budgetLimit > 0 && (
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Budget Utilization
              </span>
              <p className="font-mono text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                {formatMoney(totalSpendReport, reportCurrency)}{' '}
                <span className="text-xs font-normal text-slate-500">
                  of {formatMoney(budgetReport, reportCurrency)}
                </span>
              </p>
            </div>
            <span
              className={`font-mono text-xs font-semibold ${
                budgetPct >= 100
                  ? 'text-red-600 dark:text-red-400'
                  : budgetPct >= 80
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {budgetPct}% used {budgetPct >= 100 ? '· Over Budget' : budgetPct >= 80 ? '· Near Limit' : '· On Track'}
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              style={{ width: `${budgetPct}%` }}
              className={`h-full rounded-full transition-all duration-150 ${
                budgetPct >= 100
                  ? 'bg-red-600'
                  : budgetPct >= 80
                  ? 'bg-amber-500'
                  : 'bg-emerald-600 dark:bg-emerald-500'
              }`}
            />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-4">
            Monthly Spending Patterns
          </h3>
          <MonthlySpendingChart data={monthlyData} currency={reportCurrency} />
        </div>

        <div className="lg:col-span-5 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-4">
            Member Debt Distribution
          </h3>
          <DebtDistributionChart
            balances={balances}
            groupCurrency={group.baseCurrency}
            displayCurrency={reportCurrency}
          />
        </div>
      </div>

      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-4">
          Category Breakdown
        </h3>
        <CategoryBreakdownChart data={categoryData} currency={reportCurrency} />
      </div>

      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Detailed Expense Statement
          </h3>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
            {filteredExpenses.length} items
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/60">
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Description</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4">Paid By</th>
                <th className="py-2.5 px-4 text-right">Original</th>
                <th className="py-2.5 px-4 text-right">In {reportCurrency}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    No expenses match this report period.
                  </td>
                </tr>
              ) : (
                filteredExpenses.map((exp) => {
                  const reportVal = convertCurrency(
                    exp.baseAmount,
                    group.baseCurrency,
                    reportCurrency
                  );
                  return (
                    <tr key={exp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {exp.expenseDate}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                        {exp.title}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                        {CATEGORY_LABELS[exp.category]}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                        {memberLookup.get(exp.paidByMemberId) || 'Member'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatMoney(exp.amount, exp.currency)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {formatMoney(reportVal, reportCurrency)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

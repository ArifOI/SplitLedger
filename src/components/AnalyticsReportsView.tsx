import React, { useEffect, useMemo, useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import {
  CurrencyCode,
  DecryptedExpense,
  ExpenseCategory,
  ExpenseGroup,
  GroupMember,
  MemberBalance,
} from '../types';
import {
  aggregateCategorySpending,
  aggregateMemberSpending,
  aggregateMonthlySpending,
  aggregateYearlySpending,
  exportExpensesCsv,
} from '../lib/balances';
import { CATEGORY_LABELS, convertCurrency, formatMoney } from '../lib/currency';
import {
  CategoryBreakdownChart,
  MemberSpendingDonutChart,
  MonthlySpendingChart,
  YearlySpendingChart,
} from './Charts';
import { CustomSelect } from './CustomSelect';

interface AnalyticsReportsViewProps {
  group: ExpenseGroup;
  displayName?: string;
  members: GroupMember[];
  expenses: DecryptedExpense[];
  balances: MemberBalance[];
  reportCurrency: CurrencyCode;
}

function formatMonthShort(monthKey: string): string {
  const [year, month] = monthKey.split('-');
  const dateObj = new Date(Number(year), Number(month) - 1, 1);
  if (isNaN(dateObj.getTime())) return monthKey;
  return dateObj.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
}

export const AnalyticsReportsView: React.FC<AnalyticsReportsViewProps> = ({
  group,
  displayName,
  members,
  expenses,
  balances: _balances,
  reportCurrency,
}) => {
  void _balances;
  const resolvedName = displayName || group.name;
  const isTripGroup = group.kind === 'trip';

  const [yearFilter, setYearFilter] = useState<string>('all');
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<ExpenseCategory | null>(null);

  useEffect(() => {
    setYearFilter('all');
    setSelectedMonth(null);
    setSelectedCategory(null);
  }, [group.id]);

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    expenses.forEach((e) => {
      const yr = e.expenseDate.slice(0, 4);
      if (/^\d{4}$/.test(yr)) set.add(yr);
    });
    return Array.from(set).sort().reverse();
  }, [expenses]);

  const yearOptions = useMemo(
    () => [
      { value: 'all', label: 'All Years' },
      ...availableYears.map((yr) => ({ value: yr, label: yr })),
    ],
    [availableYears]
  );

  const handleYearChange = (nextYear: string) => {
    setYearFilter(nextYear);
    if (nextYear !== 'all' && selectedMonth && !selectedMonth.startsWith(nextYear)) {
      setSelectedMonth(null);
    }
  };

  // Non-trip groups (household & direct) apply yearFilter; Trip groups never filter by year
  const yearScopedExpenses = useMemo(() => {
    if (isTripGroup || yearFilter === 'all') return expenses;
    return expenses.filter((e) => e.expenseDate.startsWith(yearFilter));
  }, [expenses, isTripGroup, yearFilter]);

  // Statement & KPI filtered expenses (also respect clicked month/category)
  const filteredExpenses = useMemo(() => {
    return yearScopedExpenses.filter((e) => {
      if (selectedMonth && !e.expenseDate.startsWith(selectedMonth)) return false;
      if (selectedCategory && e.category !== selectedCategory) return false;
      return true;
    });
  }, [yearScopedExpenses, selectedMonth, selectedCategory]);

  // Yearly spending pattern (all years, for non-trip groups & non-groups only)
  const yearlyData = useMemo(
    () =>
      isTripGroup
        ? []
        : aggregateYearlySpending(
            selectedCategory
              ? expenses.filter((e) => e.category === selectedCategory)
              : expenses,
            group.baseCurrency,
            reportCurrency
          ),
    [isTripGroup, expenses, selectedCategory, group.baseCurrency, reportCurrency]
  );

  // Monthly vertical bar chart (filtered by year for non-trips + selectedCategory for cross-filtering)
  const monthlyData = useMemo(() => {
    const scoped = selectedCategory
      ? yearScopedExpenses.filter((e) => e.category === selectedCategory)
      : yearScopedExpenses;
    return aggregateMonthlySpending(scoped, group.baseCurrency, reportCurrency);
  }, [yearScopedExpenses, selectedCategory, group.baseCurrency, reportCurrency]);

  // Category donut chart (filtered by year for non-trips + selectedMonth for cross-filtering)
  const categoryData = useMemo(() => {
    const scoped = selectedMonth
      ? yearScopedExpenses.filter((e) => e.expenseDate.startsWith(selectedMonth))
      : yearScopedExpenses;
    return aggregateCategorySpending(scoped, group.baseCurrency, reportCurrency);
  }, [yearScopedExpenses, selectedMonth, group.baseCurrency, reportCurrency]);

  const memberSpendingData = useMemo(
    () => aggregateMemberSpending(members, filteredExpenses, group.baseCurrency, reportCurrency),
    [members, filteredExpenses, group.baseCurrency, reportCurrency]
  );

  const totalSpendBase = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + e.baseAmount, 0),
    [filteredExpenses]
  );
  const totalSpendReport = convertCurrency(totalSpendBase, group.baseCurrency, reportCurrency);
  const budgetReport = convertCurrency(group.budgetLimit, group.baseCurrency, reportCurrency);
  const budgetPct =
    budgetReport > 0 ? Math.min(100, Math.round((totalSpendReport / budgetReport) * 100)) : 0;

  const memberLookup = useMemo(() => new Map(members.map((m) => [m.id, m.displayName])), [members]);

  const selectedMonthLabel = selectedMonth ? formatMonthShort(selectedMonth) : null;
  const selectedCategoryLabel = selectedCategory ? CATEGORY_LABELS[selectedCategory] : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Expense Reports &amp; Visual Analytics
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {resolvedName} · Reporting in {reportCurrency} · {filteredExpenses.length} recorded expenses
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          {!isTripGroup && (
            <CustomSelect
              value={yearFilter}
              onChange={handleYearChange}
              options={yearOptions}
              ariaLabel="Filter report by year"
              compact
              mono
              className="w-32"
            />
          )}

          <button
            type="button"
            onClick={() => exportExpensesCsv(resolvedName, filteredExpenses, members, group.baseCurrency)}
            className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-400 dark:hover:bg-emerald-300 text-white dark:text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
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
              <p className="font-mono text-lg font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                {formatMoney(totalSpendReport, reportCurrency)}{' '}
                <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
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
              {budgetPct}% used{' '}
              {budgetPct >= 100 ? '· Over Budget' : budgetPct >= 80 ? '· Near Limit' : '· On Track'}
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
                  : 'bg-emerald-700 dark:bg-emerald-400'
              }`}
            />
          </div>
        </div>
      )}

      {/* Category Spending Pattern (Above Monthly & Yearly) */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Category Spending Pattern
          </h3>
          <div className="flex items-center gap-2 text-xs no-print">
            {selectedMonthLabel && (
              <button
                type="button"
                onClick={() => setSelectedMonth(null)}
                className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                <span>{selectedMonthLabel}</span>
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            {selectedCategory && (
              <button
                type="button"
                onClick={() => setSelectedCategory(null)}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                Clear
              </button>
            )}
            {!isTripGroup && (
              <CustomSelect
                value={yearFilter}
                onChange={handleYearChange}
                options={yearOptions}
                ariaLabel="Filter category spending by year"
                compact
                mono
                className="w-28"
              />
            )}
          </div>
        </div>
        <CategoryBreakdownChart
          data={categoryData}
          currency={reportCurrency}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          emptyText={
            selectedMonthLabel
              ? `No category expenses in ${selectedMonthLabel}.`
              : 'No category spend recorded yet.'
          }
        />
      </div>

      {/* Monthly Spending Pattern */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Monthly Spending Pattern
          </h3>
          <div className="flex items-center gap-2 text-xs no-print">
            {selectedCategoryLabel && (
              <button
                type="button"
                onClick={() => setSelectedCategory(null)}
                className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                <span>{selectedCategoryLabel}</span>
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            {selectedMonth && (
              <button
                type="button"
                onClick={() => setSelectedMonth(null)}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                Clear
              </button>
            )}
            {!isTripGroup && (
              <CustomSelect
                value={yearFilter}
                onChange={handleYearChange}
                options={yearOptions}
                ariaLabel="Filter monthly spending by year"
                compact
                mono
                className="w-28"
              />
            )}
          </div>
        </div>
        <MonthlySpendingChart
          data={monthlyData}
          currency={reportCurrency}
          selectedMonth={selectedMonth}
          onSelectMonth={setSelectedMonth}
          emptyText={
            selectedCategoryLabel
              ? `No monthly expenses in ${selectedCategoryLabel}.`
              : 'Log expenses to visualize monthly spending patterns.'
          }
        />
      </div>

      {/* Yearly Spending Pattern (Below Monthly — Non-Trip Groups & Non-Groups Only) */}
      {!isTripGroup && (
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Yearly Spending Pattern
            </h3>
            <div className="flex items-center gap-2 text-xs">
              {selectedCategoryLabel && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory(null)}
                  className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  <span>{selectedCategoryLabel}</span>
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              {yearFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => handleYearChange('all')}
                  className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  All Years
                </button>
              )}
            </div>
          </div>
          <YearlySpendingChart
            data={yearlyData}
            currency={reportCurrency}
            selectedYear={yearFilter === 'all' ? null : yearFilter}
            onSelectYear={(yr) => handleYearChange(yr ?? 'all')}
            emptyText={
              selectedCategoryLabel
                ? `No yearly expenses in ${selectedCategoryLabel}.`
                : 'Log expenses to visualize yearly spending patterns.'
            }
          />
        </div>
      )}

      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-4">
          Member Spending Distribution
        </h3>
        <MemberSpendingDonutChart data={memberSpendingData} currency={reportCurrency} />
      </div>

      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Detailed Expense Statement
          </h3>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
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
                      <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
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
                      <td className="py-2.5 px-4 text-right font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                        {formatMoney(exp.amount, exp.currency)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900 dark:text-white whitespace-nowrap tabular-nums">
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

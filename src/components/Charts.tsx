import React, { useState } from 'react';
import { CurrencyCode, MemberBalance } from '../types';
import { CategoryBucket, MonthlyBucket } from '../lib/balances';
import { CATEGORY_COLORS, convertCurrency, formatMoney } from '../lib/currency';

interface MonthlySpendingChartProps {
  data: MonthlyBucket[];
  currency: CurrencyCode;
}

export const MonthlySpendingChart: React.FC<MonthlySpendingChartProps> = ({ data, currency }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="h-52 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        Log expenses to visualize monthly spending patterns.
      </div>
    );
  }

  const maxVal = Math.max(...data.map((d) => d.total), 1);

  return (
    <div className="space-y-4">
      <div className="relative h-52 flex items-end gap-2 sm:gap-4 pt-8 pb-2 px-1">
        {data.map((bucket, idx) => {
          const pct = Math.max(8, Math.round((bucket.total / maxVal) * 100));
          const isHovered = hoveredIdx === idx;
          return (
            <div
              key={bucket.monthKey}
              className="flex-1 h-full flex flex-col items-center justify-end group relative"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onClick={() => setHoveredIdx(isHovered ? null : idx)}
            >
              {isHovered && (
                <div className="absolute -top-1 z-10 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-mono whitespace-nowrap shadow-md pointer-events-none">
                  {formatMoney(bucket.total, currency)} · {bucket.count} tx
                </div>
              )}
              <div className="w-full flex-1 flex items-end justify-center">
                <div
                  style={{ height: `${pct}%` }}
                  className={`w-full max-w-[44px] rounded-t-lg transition-all duration-150 cursor-pointer ${
                    isHovered
                      ? 'bg-emerald-500 dark:bg-emerald-400'
                      : 'bg-emerald-600/85 dark:bg-emerald-500/80 hover:bg-emerald-600'
                  }`}
                />
              </div>
              <span className="mt-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {bucket.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface CategoryDonutChartProps {
  data: CategoryBucket[];
  currency: CurrencyCode;
}

export const CategoryBreakdownChart: React.FC<CategoryDonutChartProps> = ({ data, currency }) => {
  const [activeCat, setActiveCat] = useState<string | null>(null);

  if (data.length === 0) {
    return (
      <div className="h-44 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        No category spend recorded yet.
      </div>
    );
  }

  const total = data.reduce((acc, item) => acc + item.total, 0);
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
      <div className="sm:col-span-5 flex items-center justify-center">
        <div className="relative w-40 h-40">
          <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
            {data.map((item) => {
              const fraction = total > 0 ? item.total / total : 0;
              const dash = fraction * circumference;
              const offset = -cumulative * circumference;
              cumulative += fraction;
              const isSelected = activeCat === item.category;
              return (
                <circle
                  key={item.category}
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="transparent"
                  stroke={CATEGORY_COLORS[item.category]}
                  strokeWidth={isSelected ? 18 : 14}
                  strokeDasharray={`${dash} ${circumference}`}
                  strokeDashoffset={offset}
                  className="transition-all duration-150 cursor-pointer"
                  onMouseEnter={() => setActiveCat(item.category)}
                  onMouseLeave={() => setActiveCat(null)}
                  onClick={() => setActiveCat(isSelected ? null : item.category)}
                />
              );
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2 pointer-events-none">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {activeCat ? data.find((d) => d.category === activeCat)?.label : 'Total Spend'}
            </span>
            <span className="font-mono text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
              {formatMoney(
                activeCat ? data.find((d) => d.category === activeCat)?.total ?? 0 : total,
                currency,
                true
              )}
            </span>
          </div>
        </div>
      </div>

      <div className="sm:col-span-7 space-y-2.5">
        {data.slice(0, 6).map((item) => (
          <div
            key={item.category}
            onMouseEnter={() => setActiveCat(item.category)}
            onMouseLeave={() => setActiveCat(null)}
            className={`space-y-1 p-1.5 rounded-lg transition-colors cursor-pointer ${
              activeCat === item.category ? 'bg-slate-100 dark:bg-slate-800/70' : ''
            }`}
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200 flex items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: CATEGORY_COLORS[item.category] }}
                />
                {item.label}
              </span>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                {formatMoney(item.total, currency)} · {item.percent}%
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-150"
                style={{
                  width: `${Math.max(4, item.percent)}%`,
                  backgroundColor: CATEGORY_COLORS[item.category],
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

interface DebtDistributionChartProps {
  balances: MemberBalance[];
  groupCurrency: CurrencyCode;
  displayCurrency: CurrencyCode;
}

export const DebtDistributionChart: React.FC<DebtDistributionChartProps> = ({
  balances,
  groupCurrency,
  displayCurrency,
}) => {
  if (balances.length === 0) {
    return (
      <div className="h-36 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        Add group members to see debt distribution.
      </div>
    );
  }

  const converted = balances.map((b) => ({
    ...b,
    netDisplay: convertCurrency(b.netBalanceBase, groupCurrency, displayCurrency),
  }));
  const maxAbs = Math.max(...converted.map((b) => Math.abs(b.netDisplay)), 1);

  return (
    <div className="space-y-3">
      {converted.map((b) => {
        const pct = Math.min(100, Math.round((Math.abs(b.netDisplay) / maxAbs) * 100));
        const isPositive = b.netDisplay >= 0.01;
        const isNegative = b.netDisplay <= -0.01;
        return (
          <div key={b.memberId} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-800 dark:text-slate-200 truncate max-w-[160px]">
                {b.displayName}
              </span>
              <span
                className={`font-mono font-medium ${
                  isPositive
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : isNegative
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {isPositive ? 'Owed ' : isNegative ? 'Owes ' : 'Settled · '}
                {formatMoney(Math.abs(b.netDisplay), displayCurrency)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-0.5 h-2.5 bg-slate-100 dark:bg-slate-800/80 rounded-full overflow-hidden p-0.5">
              <div className="flex justify-end">
                {isNegative && (
                  <div
                    style={{ width: `${Math.max(8, pct)}%` }}
                    className="h-full rounded-l-full bg-red-500 dark:bg-red-500 transition-all duration-150"
                  />
                )}
              </div>
              <div className="flex justify-start">
                {isPositive && (
                  <div
                    style={{ width: `${Math.max(8, pct)}%` }}
                    className="h-full rounded-r-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-150"
                  />
                )}
              </div>
            </div>
          </div>
        );
      })}
      <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
        <span>Owes Group</span>
        <span>Balanced</span>
        <span>Owed by Group</span>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { CurrencyCode, ExpenseCategory, MemberBalance } from '../types';
import { CategoryBucket, MemberSpendingBucket, MonthlyBucket, YearlyBucket } from '../lib/balances';
import { CATEGORY_COLORS, convertCurrency, formatMoney } from '../lib/currency';

const DONUT_SERIES_COLORS = [
  '#047857',
  '#0EA5E9',
  '#6366F1',
  '#F59E0B',
  '#EC4899',
  '#14B8A6',
  '#8B5CF6',
  '#64748B',
];

/**
 * Builds a smooth Catmull-Rom -> cubic Bezier SVG path through normalized bar-crest points.
 */
function buildSmoothTrendPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  if (points.length === 2) {
    return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)} L ${points[1].x.toFixed(2)} ${points[1].y.toFixed(2)}`;
  }

  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = Math.max(0, Math.min(100, p1.y + (p2.y - p0.y) / 6));
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = Math.max(0, Math.min(100, p2.y - (p3.y - p1.y) / 6));

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

type BarTrendDirection = 'up' | 'down' | 'baseline';

function getBarColorClasses(
  direction: BarTrendDirection,
  isSelected: boolean,
  isHovered: boolean
): string {
  if (direction === 'up') {
    if (isSelected) {
      return 'bg-red-600 dark:bg-red-400 ring-2 ring-red-600/35 dark:ring-red-400/45';
    }
    if (isHovered) {
      return 'bg-red-700 dark:bg-red-300';
    }
    return 'bg-red-600/90 dark:bg-red-400/90 hover:bg-red-600 dark:hover:bg-red-400';
  }

  if (direction === 'down') {
    if (isSelected) {
      return 'bg-emerald-700 dark:bg-emerald-400 ring-2 ring-emerald-700/35 dark:ring-emerald-400/45';
    }
    if (isHovered) {
      return 'bg-emerald-800 dark:bg-emerald-300';
    }
    return 'bg-emerald-700/90 dark:bg-emerald-400/90 hover:bg-emerald-700 dark:hover:bg-emerald-400';
  }

  // First period baseline (no prior month/year)
  if (isSelected) {
    return 'bg-slate-700 dark:bg-slate-300 ring-2 ring-slate-700/35 dark:ring-slate-300/45';
  }
  if (isHovered) {
    return 'bg-slate-800 dark:bg-slate-200';
  }
  return 'bg-slate-700/90 dark:bg-slate-300/90 hover:bg-slate-700 dark:hover:bg-slate-300';
}

function getDotColorClass(direction: BarTrendDirection): string {
  if (direction === 'up') return 'bg-red-600 dark:bg-red-400';
  if (direction === 'down') return 'bg-emerald-700 dark:bg-emerald-400';
  return 'bg-slate-700 dark:bg-slate-300';
}

function formatDeltaLabel(current: number, previous: number | null): string | null {
  if (previous === null || previous <= 0) return null;
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return '0%';
  return `${pct > 0 ? '+' : ''}${pct}%`;
}

interface MonthlySpendingChartProps {
  data: MonthlyBucket[];
  currency: CurrencyCode;
  selectedMonth?: string | null;
  onSelectMonth?: (monthKey: string | null) => void;
  emptyText?: string;
}

export const MonthlySpendingChart: React.FC<MonthlySpendingChartProps> = ({
  data,
  currency,
  selectedMonth,
  onSelectMonth,
  emptyText,
}) => {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const isInteractive = onSelectMonth !== undefined;
  const activeSelected = isInteractive ? (selectedMonth ?? null) : null;

  const handleBarClick = (monthKey: string) => {
    if (isInteractive && onSelectMonth) {
      onSelectMonth(activeSelected === monthKey ? null : monthKey);
    } else {
      setHoveredKey((prev) => (prev === monthKey ? null : monthKey));
    }
  };

  if (data.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400 text-center px-4">
        {emptyText || 'Log expenses to visualize monthly spending patterns.'}
      </div>
    );
  }

  const maxVal = Math.max(...data.map((d) => d.total), 1);
  const totalSpend = data.reduce((sum, item) => sum + item.total, 0);

  const enriched = data.map((bucket, idx) => {
    const prevTotal = idx > 0 ? data[idx - 1].total : null;
    const direction: BarTrendDirection =
      prevTotal === null
        ? 'baseline'
        : bucket.total > prevTotal
        ? 'up'
        : 'down';
    const pct = Math.max(20, Math.round((bucket.total / maxVal) * 100));
    const deltaLabel = formatDeltaLabel(bucket.total, prevTotal);
    return { bucket, idx, direction, pct, deltaLabel };
  });

  const trendPoints = enriched.map(({ idx, pct }) => ({
    x: ((idx + 0.5) / enriched.length) * 1000,
    y: 100 - pct,
  }));
  const trendPath = buildSmoothTrendPath(trendPoints);
  const minWidthPx = data.length > 6 ? `${data.length * 64}px` : undefined;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
        <div className="flex items-center gap-3">
          <span>Peak: {formatMoney(maxVal, currency, true)}</span>
          <span aria-hidden="true">·</span>
          <span>Total: {formatMoney(totalSpend, currency, true)}</span>
        </div>
        <div className="flex items-center gap-3 font-sans text-[11px]">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-xs bg-red-600 dark:bg-red-400" />
            <span>Up</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-xs bg-emerald-700 dark:bg-emerald-400" />
            <span>Down</span>
          </span>
          {data.length >= 2 && (
            <span className="inline-flex items-center gap-1">
              <span className="w-3 h-0.5 rounded-full bg-slate-800 dark:bg-slate-200" />
              <span>Trend</span>
            </span>
          )}
        </div>
      </div>

      <div className="overflow-x-auto seamless-scroll">
        <div className="pt-8 pb-1" style={{ minWidth: minWidthPx }}>
          {/* Exact-height bar + trend-line plot region */}
          <div className="relative h-48 flex items-end border-b border-slate-200 dark:border-slate-800">
            {/* Subtle 50% & 100% reference lines */}
            <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-slate-200/80 dark:border-slate-800/80" />
            <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-slate-200/60 dark:border-slate-800/60" />

            {enriched.map(({ bucket, direction, pct, deltaLabel }) => {
              const isSelected = activeSelected === bucket.monthKey;
              const isHovered = hoveredKey === bucket.monthKey;
              const isDimmed = activeSelected !== null && !isSelected && !isHovered;

              return (
                <button
                  key={bucket.monthKey}
                  type="button"
                  className="flex-1 min-w-[52px] h-full px-1 sm:px-1.5 flex items-end justify-center group relative focus:outline-none cursor-pointer"
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') setHoveredKey(bucket.monthKey);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') setHoveredKey(null);
                  }}
                  onClick={() => handleBarClick(bucket.monthKey)}
                  aria-pressed={isSelected}
                  title={`${bucket.label}: ${formatMoney(bucket.total, currency)} (${bucket.count} tx${deltaLabel ? `, ${deltaLabel}` : ''})`}
                >
                  {(isHovered || isSelected) && (
                    <div className="absolute -top-7 left-1/2 -translate-x-1/2 z-30 px-2 py-0.5 rounded-md bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-mono whitespace-nowrap shadow-md pointer-events-none tabular-nums">
                      {formatMoney(bucket.total, currency, true)} · {bucket.count} tx
                      {deltaLabel ? ` · ${deltaLabel}` : ''}
                    </div>
                  )}

                  <div
                    style={{ height: `${pct}%` }}
                    className={`w-full max-w-[54px] rounded-t-lg transition-all duration-150 flex flex-col items-center justify-start pt-2 px-0.5 overflow-hidden ${getBarColorClasses(
                      direction,
                      isSelected,
                      isHovered
                    )} ${isDimmed ? 'opacity-35' : 'opacity-100'}`}
                  >
                    <span className="w-full text-center font-mono text-[9px] sm:text-[10px] font-bold leading-tight text-white dark:text-slate-900 truncate tabular-nums select-none">
                      {formatMoney(bucket.total, currency, true)}
                    </span>
                  </div>
                </button>
              );
            })}

            {/* Overlaid Trend Line + Anchor Nodes aligned directly to bar crests */}
            {data.length >= 2 && (
              <>
                <svg
                  viewBox="0 0 1000 100"
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute inset-0 w-full h-full overflow-visible z-10"
                  aria-hidden="true"
                >
                  <path
                    d={trendPath}
                    fill="none"
                    className="stroke-white dark:stroke-slate-900"
                    strokeWidth={4.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                    opacity={0.85}
                  />
                  <path
                    d={trendPath}
                    fill="none"
                    className="stroke-slate-900 dark:stroke-white"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>

                {enriched.map(({ bucket, idx, direction, pct }) => {
                  const isSelected = activeSelected === bucket.monthKey;
                  const isHovered = hoveredKey === bucket.monthKey;
                  const isDimmed = activeSelected !== null && !isSelected && !isHovered;
                  return (
                    <span
                      key={`dot-${bucket.monthKey}`}
                      aria-hidden="true"
                      style={{
                        left: `${((idx + 0.5) / enriched.length) * 100}%`,
                        top: `${100 - pct}%`,
                      }}
                      className={`pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white dark:ring-slate-900 transition-all duration-150 ${
                        isSelected || isHovered ? 'w-3 h-3' : 'w-2 h-2'
                      } ${getDotColorClass(direction)} ${isDimmed ? 'opacity-35' : 'opacity-100'}`}
                    />
                  );
                })}
              </>
            )}
          </div>

          {/* X-axis Labels Row aligned 1:1 with columns */}
          <div className="flex items-center pt-2">
            {enriched.map(({ bucket }) => {
              const isSelected = activeSelected === bucket.monthKey;
              return (
                <button
                  key={`label-${bucket.monthKey}`}
                  type="button"
                  onClick={() => handleBarClick(bucket.monthKey)}
                  className={`flex-1 min-w-[52px] text-center text-[11px] font-mono whitespace-nowrap transition-colors cursor-pointer ${
                    isSelected
                      ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {bucket.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

interface YearlySpendingChartProps {
  data: YearlyBucket[];
  currency: CurrencyCode;
  selectedYear?: string | null;
  onSelectYear?: (year: string | null) => void;
  emptyText?: string;
}

export const YearlySpendingChart: React.FC<YearlySpendingChartProps> = ({
  data,
  currency,
  selectedYear,
  onSelectYear,
  emptyText,
}) => {
  const [hoveredYear, setHoveredYear] = useState<string | null>(null);

  const isInteractive = onSelectYear !== undefined;
  const activeSelected =
    isInteractive && selectedYear && selectedYear !== 'all' ? selectedYear : null;

  const handleBarClick = (year: string) => {
    if (isInteractive && onSelectYear) {
      onSelectYear(activeSelected === year ? null : year);
    } else {
      setHoveredYear((prev) => (prev === year ? null : year));
    }
  };

  if (data.length === 0) {
    return (
      <div className="h-52 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400 text-center px-4">
        {emptyText || 'Log expenses to visualize yearly spending patterns.'}
      </div>
    );
  }

  const maxVal = Math.max(...data.map((d) => d.total), 1);
  const totalSpend = data.reduce((sum, item) => sum + item.total, 0);

  const enriched = data.map((bucket, idx) => {
    const prevTotal = idx > 0 ? data[idx - 1].total : null;
    const direction: BarTrendDirection =
      prevTotal === null
        ? 'baseline'
        : bucket.total > prevTotal
        ? 'up'
        : 'down';
    const pct = Math.max(20, Math.round((bucket.total / maxVal) * 100));
    const deltaLabel = formatDeltaLabel(bucket.total, prevTotal);
    return { bucket, idx, direction, pct, deltaLabel };
  });

  const trendPoints = enriched.map(({ idx, pct }) => ({
    x: ((idx + 0.5) / enriched.length) * 1000,
    y: 100 - pct,
  }));
  const trendPath = buildSmoothTrendPath(trendPoints);
  const minWidthPx = data.length > 6 ? `${data.length * 80}px` : undefined;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
        <div className="flex items-center gap-3">
          <span>Peak: {formatMoney(maxVal, currency, true)}</span>
          <span aria-hidden="true">·</span>
          <span>All Years: {formatMoney(totalSpend, currency, true)}</span>
        </div>
        <div className="flex items-center gap-3 font-sans text-[11px]">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-xs bg-red-600 dark:bg-red-400" />
            <span>Up</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-xs bg-emerald-700 dark:bg-emerald-400" />
            <span>Down</span>
          </span>
          {data.length >= 2 && (
            <span className="inline-flex items-center gap-1">
              <span className="w-3 h-0.5 rounded-full bg-slate-800 dark:bg-slate-200" />
              <span>Trend</span>
            </span>
          )}
        </div>
      </div>

      <div className="overflow-x-auto seamless-scroll">
        <div className="pt-8 pb-1" style={{ minWidth: minWidthPx }}>
          <div className="relative h-44 flex items-end border-b border-slate-200 dark:border-slate-800">
            <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-slate-200/80 dark:border-slate-800/80" />
            <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-slate-200/60 dark:border-slate-800/60" />

            {enriched.map(({ bucket, direction, pct, deltaLabel }) => {
              const isSelected = activeSelected === bucket.year;
              const isHovered = hoveredYear === bucket.year;
              const isDimmed = activeSelected !== null && !isSelected && !isHovered;

              return (
                <button
                  key={bucket.year}
                  type="button"
                  className="flex-1 min-w-[68px] h-full px-1.5 sm:px-2.5 flex items-end justify-center group relative focus:outline-none cursor-pointer"
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') setHoveredYear(bucket.year);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') setHoveredYear(null);
                  }}
                  onClick={() => handleBarClick(bucket.year)}
                  aria-pressed={isSelected}
                  title={`${bucket.year}: ${formatMoney(bucket.total, currency)} (${bucket.count} tx${deltaLabel ? `, ${deltaLabel}` : ''})`}
                >
                  {(isHovered || isSelected) && (
                    <div className="absolute -top-7 left-1/2 -translate-x-1/2 z-30 px-2 py-0.5 rounded-md bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-mono whitespace-nowrap shadow-md pointer-events-none tabular-nums">
                      {formatMoney(bucket.total, currency, true)} · {bucket.count} tx
                      {deltaLabel ? ` · ${deltaLabel}` : ''}
                    </div>
                  )}

                  <div
                    style={{ height: `${pct}%` }}
                    className={`w-full max-w-[68px] rounded-t-lg transition-all duration-150 flex flex-col items-center justify-start pt-2 px-1 overflow-hidden ${getBarColorClasses(
                      direction,
                      isSelected,
                      isHovered
                    )} ${isDimmed ? 'opacity-35' : 'opacity-100'}`}
                  >
                    <span className="w-full text-center font-mono text-[10px] sm:text-[11px] font-bold leading-tight text-white dark:text-slate-900 truncate tabular-nums select-none">
                      {formatMoney(bucket.total, currency, true)}
                    </span>
                  </div>
                </button>
              );
            })}

            {data.length >= 2 && (
              <>
                <svg
                  viewBox="0 0 1000 100"
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute inset-0 w-full h-full overflow-visible z-10"
                  aria-hidden="true"
                >
                  <path
                    d={trendPath}
                    fill="none"
                    className="stroke-white dark:stroke-slate-900"
                    strokeWidth={4.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                    opacity={0.85}
                  />
                  <path
                    d={trendPath}
                    fill="none"
                    className="stroke-slate-900 dark:stroke-white"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>

                {enriched.map(({ bucket, idx, direction, pct }) => {
                  const isSelected = activeSelected === bucket.year;
                  const isHovered = hoveredYear === bucket.year;
                  const isDimmed = activeSelected !== null && !isSelected && !isHovered;
                  return (
                    <span
                      key={`dot-${bucket.year}`}
                      aria-hidden="true"
                      style={{
                        left: `${((idx + 0.5) / enriched.length) * 100}%`,
                        top: `${100 - pct}%`,
                      }}
                      className={`pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white dark:ring-slate-900 transition-all duration-150 ${
                        isSelected || isHovered ? 'w-3 h-3' : 'w-2 h-2'
                      } ${getDotColorClass(direction)} ${isDimmed ? 'opacity-35' : 'opacity-100'}`}
                    />
                  );
                })}
              </>
            )}
          </div>

          <div className="flex items-center pt-2">
            {enriched.map(({ bucket }) => {
              const isSelected = activeSelected === bucket.year;
              return (
                <button
                  key={`label-${bucket.year}`}
                  type="button"
                  onClick={() => handleBarClick(bucket.year)}
                  className={`flex-1 min-w-[68px] text-center text-xs font-mono whitespace-nowrap transition-colors cursor-pointer ${
                    isSelected
                      ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {bucket.year}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

function polarToCartesian(cx: number, cy: number, radius: number, angleInDegrees: number) {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(angleInRadians),
    y: cy + radius * Math.sin(angleInRadians),
  };
}

/**
 * Generates an exact closed SVG path for an annular donut wedge (from startAngle to endAngle,
 * clockwise starting at 12 o'clock). Each slice's hit area matches its exact visible wedge with
 * zero overlap across slices or the hollow center.
 */
function describeDonutSectorPath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number
): string {
  const sweep = endAngle - startAngle;
  if (sweep >= 359.99) {
    // Full 360° ring rendered as two 180° outer arcs + two 180° inner arcs (evenodd fill)
    return [
      `M ${cx} ${cy - outerR}`,
      `A ${outerR} ${outerR} 0 1 1 ${cx} ${cy + outerR}`,
      `A ${outerR} ${outerR} 0 1 1 ${cx} ${cy - outerR}`,
      `M ${cx} ${cy - innerR}`,
      `A ${innerR} ${innerR} 0 1 0 ${cx} ${cy + innerR}`,
      `A ${innerR} ${innerR} 0 1 0 ${cx} ${cy - innerR}`,
      'Z',
    ].join(' ');
  }

  const outerStart = polarToCartesian(cx, cy, outerR, startAngle);
  const outerEnd = polarToCartesian(cx, cy, outerR, endAngle);
  const innerEnd = polarToCartesian(cx, cy, innerR, endAngle);
  const innerStart = polarToCartesian(cx, cy, innerR, startAngle);
  const largeArcFlag = sweep > 180 ? 1 : 0;

  return [
    `M ${outerStart.x.toFixed(3)} ${outerStart.y.toFixed(3)}`,
    `A ${outerR} ${outerR} 0 ${largeArcFlag} 1 ${outerEnd.x.toFixed(3)} ${outerEnd.y.toFixed(3)}`,
    `L ${innerEnd.x.toFixed(3)} ${innerEnd.y.toFixed(3)}`,
    `A ${innerR} ${innerR} 0 ${largeArcFlag} 0 ${innerStart.x.toFixed(3)} ${innerStart.y.toFixed(3)}`,
    'Z',
  ].join(' ');
}

interface MonthlySpendingDonutChartProps {
  data: MonthlyBucket[];
  currency: CurrencyCode;
  selectedMonth?: string | null;
  onSelectMonth?: (monthKey: string | null) => void;
  emptyText?: string;
}

export const MonthlySpendingDonutChart: React.FC<MonthlySpendingDonutChartProps> = ({
  data,
  currency,
  selectedMonth,
  onSelectMonth,
  emptyText,
}) => {
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);
  const [internalMonth, setInternalMonth] = useState<string | null>(null);

  const isControlled = onSelectMonth !== undefined;
  const activeSelected = isControlled ? (selectedMonth ?? null) : internalMonth;

  const handleToggleMonth = (monthKey: string) => {
    const next = activeSelected === monthKey ? null : monthKey;
    if (isControlled && onSelectMonth) {
      onSelectMonth(next);
    } else {
      setInternalMonth(next);
    }
  };

  if (data.length === 0) {
    return (
      <div className="h-44 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400 text-center px-4">
        {emptyText || 'Log expenses to visualize monthly spending patterns.'}
      </div>
    );
  }

  const total = data.reduce((acc, item) => acc + item.total, 0);
  let cumulativeAngle = 0;

  const enriched = data.map((item, idx) => {
    const fraction = total > 0 ? item.total / total : 0;
    const startAngle = cumulativeAngle;
    const endAngle = cumulativeAngle + fraction * 360;
    cumulativeAngle = endAngle;
    return {
      ...item,
      startAngle,
      endAngle,
      color: DONUT_SERIES_COLORS[idx % DONUT_SERIES_COLORS.length],
      percent: total > 0 ? Number(((item.total / total) * 100).toFixed(1)) : 0,
    };
  });

  const focusedKey = hoveredMonth ?? activeSelected;
  const focused = focusedKey ? enriched.find((d) => d.monthKey === focusedKey) : null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
      <div className="sm:col-span-5 flex items-center justify-center">
        <div className="relative w-40 h-40">
          <svg viewBox="0 0 140 140" className="w-full h-full select-none">
            {enriched.map((item) => {
              if (item.endAngle - item.startAngle <= 0.01) return null;
              const isSelected = activeSelected === item.monthKey;
              const isFocused = focusedKey === item.monthKey;
              const isDimmed = activeSelected !== null && !isSelected && hoveredMonth !== item.monthKey;
              const outerR = isFocused ? 65 : 63;
              const innerR = isFocused ? 47 : 49;
              const d = describeDonutSectorPath(70, 70, outerR, innerR, item.startAngle, item.endAngle);
              return (
                <path
                  key={item.monthKey}
                  d={d}
                  fill={item.color}
                  fillRule="evenodd"
                  className={`transition-opacity duration-150 cursor-pointer ${isDimmed ? 'opacity-35' : 'opacity-100'}`}
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') setHoveredMonth(item.monthKey);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') setHoveredMonth(null);
                  }}
                  onClick={() => handleToggleMonth(item.monthKey)}
                />
              );
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2 pointer-events-none">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[90px]">
              {focused ? focused.label : 'Total Spend'}
            </span>
            <span className="font-mono text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
              {formatMoney(focused ? focused.total : total, currency, true)}
            </span>
          </div>
        </div>
      </div>

      <div className="sm:col-span-7 space-y-2 max-h-56 overflow-y-auto pr-1">
        {enriched.map((item) => {
          const isSelected = activeSelected === item.monthKey;
          const isDimmed = activeSelected !== null && !isSelected;
          return (
            <button
              key={item.monthKey}
              type="button"
              onPointerEnter={(e) => {
                if (e.pointerType === 'mouse') setHoveredMonth(item.monthKey);
              }}
              onPointerLeave={(e) => {
                if (e.pointerType === 'mouse') setHoveredMonth(null);
              }}
              onClick={() => handleToggleMonth(item.monthKey)}
              className={`w-full text-left space-y-1 p-1.5 rounded-lg transition-all cursor-pointer ${
                isSelected
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 ring-1 ring-emerald-700/30 dark:ring-emerald-400/40'
                  : hoveredMonth === item.monthKey
                  ? 'bg-slate-100 dark:bg-slate-800/70'
                  : ''
              } ${isDimmed ? 'opacity-55 hover:opacity-100' : 'opacity-100'}`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-200 flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="truncate">{item.label}</span>
                  <span className="font-mono text-[11px] text-slate-400 shrink-0">
                    ({item.count} tx)
                  </span>
                </span>
                <span className="font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0">
                  {formatMoney(item.total, currency)} · {item.percent}%
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-150"
                  style={{
                    width: `${Math.max(4, item.percent)}%`,
                    backgroundColor: item.color,
                  }}
                />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface MemberSpendingDonutChartProps {
  data: MemberSpendingBucket[];
  currency: CurrencyCode;
}

export const MemberSpendingDonutChart: React.FC<MemberSpendingDonutChartProps> = ({
  data,
  currency,
}) => {
  const [hoveredMemberId, setHoveredMemberId] = useState<string | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);

  const total = data.reduce((acc, item) => acc + item.incurredTotal, 0);

  if (data.length === 0 || total <= 0) {
    return (
      <div className="h-44 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        No member spending recorded for this period yet.
      </div>
    );
  }

  let cumulativeAngle = 0;
  const enriched = data.map((item, idx) => {
    const fraction = total > 0 && item.incurredTotal > 0 ? item.incurredTotal / total : 0;
    const startAngle = cumulativeAngle;
    const endAngle = cumulativeAngle + fraction * 360;
    cumulativeAngle = endAngle;
    return {
      ...item,
      startAngle,
      endAngle,
      color: DONUT_SERIES_COLORS[idx % DONUT_SERIES_COLORS.length],
    };
  });

  const focusedMemberId = hoveredMemberId ?? selectedMemberId;
  const selected = focusedMemberId ? enriched.find((d) => d.memberId === focusedMemberId) : null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
      <div className="sm:col-span-5 flex items-center justify-center">
        <div className="relative w-40 h-40">
          <svg viewBox="0 0 140 140" className="w-full h-full select-none">
            {enriched
              .filter((item) => item.incurredTotal > 0 && item.endAngle - item.startAngle > 0.01)
              .map((item) => {
                const isSelected = selectedMemberId === item.memberId;
                const isFocused = focusedMemberId === item.memberId;
                const isDimmed =
                  selectedMemberId !== null && !isSelected && hoveredMemberId !== item.memberId;
                const outerR = isFocused ? 65 : 63;
                const innerR = isFocused ? 47 : 49;
                const d = describeDonutSectorPath(70, 70, outerR, innerR, item.startAngle, item.endAngle);
                return (
                  <path
                    key={item.memberId}
                    d={d}
                    fill={item.color}
                    fillRule="evenodd"
                    className={`transition-opacity duration-150 cursor-pointer ${isDimmed ? 'opacity-35' : 'opacity-100'}`}
                    onPointerEnter={(e) => {
                      if (e.pointerType === 'mouse') setHoveredMemberId(item.memberId);
                    }}
                    onPointerLeave={(e) => {
                      if (e.pointerType === 'mouse') setHoveredMemberId(null);
                    }}
                    onClick={() =>
                      setSelectedMemberId((prev) => (prev === item.memberId ? null : item.memberId))
                    }
                  />
                );
              })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2 pointer-events-none">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[90px]">
              {selected ? selected.displayName : 'Total Incurred'}
            </span>
            <span className="font-mono text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
              {formatMoney(selected ? selected.incurredTotal : total, currency, true)}
            </span>
          </div>
        </div>
      </div>

      <div className="sm:col-span-7 space-y-2.5 max-h-56 overflow-y-auto pr-1">
        {enriched.map((item) => {
          const isSelected = selectedMemberId === item.memberId;
          const isDimmed = selectedMemberId !== null && !isSelected;
          return (
            <button
              key={item.memberId}
              type="button"
              onPointerEnter={(e) => {
                if (e.pointerType === 'mouse') setHoveredMemberId(item.memberId);
              }}
              onPointerLeave={(e) => {
                if (e.pointerType === 'mouse') setHoveredMemberId(null);
              }}
              onClick={() =>
                setSelectedMemberId((prev) => (prev === item.memberId ? null : item.memberId))
              }
              className={`w-full text-left space-y-1 p-1.5 rounded-lg transition-all cursor-pointer ${
                isSelected
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 ring-1 ring-emerald-700/30 dark:ring-emerald-400/40'
                  : hoveredMemberId === item.memberId
                  ? 'bg-slate-100 dark:bg-slate-800/70'
                  : ''
              } ${isDimmed ? 'opacity-55 hover:opacity-100' : 'opacity-100'}`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-200 flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="truncate">{item.displayName}</span>
                </span>
                <span className="font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0">
                  {formatMoney(item.incurredTotal, currency)} · {item.percent}%
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-150"
                  style={{
                    width: `${item.incurredTotal > 0 ? Math.max(4, item.percent) : 0}%`,
                    backgroundColor: item.color,
                  }}
                />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface CategoryDonutChartProps {
  data: CategoryBucket[];
  currency: CurrencyCode;
  selectedCategory?: ExpenseCategory | null;
  onSelectCategory?: (category: ExpenseCategory | null) => void;
  emptyText?: string;
}

export const CategoryBreakdownChart: React.FC<CategoryDonutChartProps> = ({
  data,
  currency,
  selectedCategory,
  onSelectCategory,
  emptyText,
}) => {
  const [hoveredCat, setHoveredCat] = useState<ExpenseCategory | null>(null);
  const [internalCat, setInternalCat] = useState<ExpenseCategory | null>(null);

  const isControlled = onSelectCategory !== undefined;
  const activeSelected = isControlled ? (selectedCategory ?? null) : internalCat;

  const handleToggleCat = (category: ExpenseCategory) => {
    const next = activeSelected === category ? null : category;
    if (isControlled && onSelectCategory) {
      onSelectCategory(next);
    } else {
      setInternalCat(next);
    }
  };

  if (data.length === 0) {
    return (
      <div className="h-44 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400 text-center px-4">
        {emptyText || 'No category spend recorded yet.'}
      </div>
    );
  }

  const total = data.reduce((acc, item) => acc + item.total, 0);
  let cumulativeAngle = 0;

  const slices = data.map((item) => {
    const fraction = total > 0 ? item.total / total : 0;
    const startAngle = cumulativeAngle;
    const endAngle = cumulativeAngle + fraction * 360;
    cumulativeAngle = endAngle;
    return {
      ...item,
      startAngle,
      endAngle,
    };
  });

  const focusedCat = hoveredCat ?? activeSelected;
  const focusedItem = focusedCat ? slices.find((d) => d.category === focusedCat) : null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
      <div className="sm:col-span-5 flex items-center justify-center">
        <div className="relative w-40 h-40">
          <svg viewBox="0 0 140 140" className="w-full h-full select-none">
            {slices.map((item) => {
              if (item.endAngle - item.startAngle <= 0.01) return null;
              const isSelected = activeSelected === item.category;
              const isFocused = focusedCat === item.category;
              const isDimmed = activeSelected !== null && !isSelected && hoveredCat !== item.category;
              const outerR = isFocused ? 65 : 63;
              const innerR = isFocused ? 47 : 49;
              const d = describeDonutSectorPath(70, 70, outerR, innerR, item.startAngle, item.endAngle);
              return (
                <path
                  key={item.category}
                  d={d}
                  fill={CATEGORY_COLORS[item.category]}
                  fillRule="evenodd"
                  className={`transition-opacity duration-150 cursor-pointer ${isDimmed ? 'opacity-35' : 'opacity-100'}`}
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') setHoveredCat(item.category);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') setHoveredCat(null);
                  }}
                  onClick={() => handleToggleCat(item.category)}
                />
              );
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2 pointer-events-none">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[90px]">
              {focusedItem ? focusedItem.label : 'Total Spend'}
            </span>
            <span className="font-mono text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
              {formatMoney(focusedItem ? focusedItem.total : total, currency, true)}
            </span>
          </div>
        </div>
      </div>

      <div className="sm:col-span-7 space-y-2 max-h-56 overflow-y-auto pr-1">
        {slices.map((item) => {
          const isSelected = activeSelected === item.category;
          const isDimmed = activeSelected !== null && !isSelected;
          return (
            <button
              key={item.category}
              type="button"
              onPointerEnter={(e) => {
                if (e.pointerType === 'mouse') setHoveredCat(item.category);
              }}
              onPointerLeave={(e) => {
                if (e.pointerType === 'mouse') setHoveredCat(null);
              }}
              onClick={() => handleToggleCat(item.category)}
              className={`w-full text-left space-y-1 p-1.5 rounded-lg transition-all cursor-pointer ${
                isSelected
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 ring-1 ring-emerald-700/30 dark:ring-emerald-400/40'
                  : hoveredCat === item.category
                  ? 'bg-slate-100 dark:bg-slate-800/70'
                  : ''
              } ${isDimmed ? 'opacity-55 hover:opacity-100' : 'opacity-100'}`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-200 flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: CATEGORY_COLORS[item.category] }}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0">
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
            </button>
          );
        })}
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
                    className="h-full rounded-r-full bg-emerald-700 dark:bg-emerald-400 transition-all duration-150"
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

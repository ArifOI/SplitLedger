import React, { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { Archive, Home, Plane, User as UserIcon, X } from 'lucide-react';
import {
  CurrencyCode,
  DecryptedExpense,
  ExpenseCategory,
  ExpenseGroup,
  GroupExpense,
  GroupMember,
  GroupSettlement,
  UserProfile,
} from '../types';
import { db } from '../lib/firebase';
import { CategoryBucket, MonthlyBucket, YearlyBucket, computeGroupBalances } from '../lib/balances';
import { CATEGORY_LABELS, convertCurrency, formatMoney } from '../lib/currency';
import { formatPhoneDisplay } from '../lib/phone';
import { CategoryBreakdownChart, MonthlySpendingChart, YearlySpendingChart } from './Charts';
import { CustomSelect } from './CustomSelect';

interface ProfileAnalyticsViewProps {
  profile: UserProfile;
  currentUserUid: string;
  googlePhotoUrl?: string | null;
  groups: ExpenseGroup[];
  accountCurrency: CurrencyCode;
  getGroupDisplayName: (grp: ExpenseGroup) => string;
  onOpenGroup: (groupId: string) => void;
}

interface GroupPositionRow {
  groupId: string;
  name: string;
  kind: ExpenseGroup['kind'];
  archived: boolean;
  netAccount: number;
  userSpendAccount: number;
}

interface UserSpendEntry {
  id: string;
  groupId: string;
  monthKey: string;
  monthLabel: string;
  category: ExpenseCategory;
  amountAccount: number;
}

function formatMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split('-');
  const dateObj = new Date(Number(year), Number(month) - 1, 1);
  if (isNaN(dateObj.getTime())) return monthKey;
  return dateObj.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
}

export const ProfileAnalyticsView: React.FC<ProfileAnalyticsViewProps> = ({
  profile,
  currentUserUid,
  googlePhotoUrl,
  groups,
  accountCurrency,
  getGroupDisplayName,
  onOpenGroup,
}) => {
  const [loading, setLoading] = useState(true);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [groupPositions, setGroupPositions] = useState<GroupPositionRow[]>([]);
  const [spendEntries, setSpendEntries] = useState<UserSpendEntry[]>([]);
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<ExpenseCategory | null>(null);

  useEffect(() => {
    setAvatarFailed(false);
  }, [profile.photoUrl, googlePhotoUrl]);

  useEffect(() => {
    let active = true;

    const loadAllGroupAnalytics = async () => {
      if (groups.length === 0) {
        if (active) {
          setGroupPositions([]);
          setSpendEntries([]);
          setLoading(false);
        }
        return;
      }

      setLoading(true);
      try {
        const results = await Promise.all(
          groups.map(async (grp) => {
            try {
              const [memSnap, expSnap, stlSnap] = await Promise.all([
                getDocs(
                  query(
                    collection(db, 'groups', grp.id, 'members'),
                    where('groupMemberUids', 'array-contains', currentUserUid),
                    limit(50)
                  )
                ),
                getDocs(
                  query(
                    collection(db, 'groups', grp.id, 'expenses'),
                    where('groupMemberUids', 'array-contains', currentUserUid),
                    limit(500)
                  )
                ),
                getDocs(
                  query(
                    collection(db, 'groups', grp.id, 'settlements'),
                    where('groupMemberUids', 'array-contains', currentUserUid),
                    limit(500)
                  )
                ),
              ]);

              const grpMembers = memSnap.docs.map((d) => d.data() as GroupMember);
              const grpExpenses: DecryptedExpense[] = expSnap.docs.map((d) => {
                const raw = d.data() as GroupExpense;
                return {
                  ...raw,
                  title: raw.title || raw.fallbackTitle || 'Expense',
                  notes: raw.notes || '',
                  isDecrypted: true,
                };
              });
              const grpSettlements = stlSnap.docs.map((d) => d.data() as GroupSettlement);

              const balances = computeGroupBalances(grpMembers, grpExpenses, grpSettlements);
              const myMember = grpMembers.find((m) => m.uid === currentUserUid);
              const myBal = myMember
                ? balances.find((b) => b.memberId === myMember.id)
                : undefined;

              const netAccount = myBal
                ? Number(
                    convertCurrency(
                      myBal.netBalanceBase,
                      grp.baseCurrency,
                      accountCurrency
                    ).toFixed(2)
                  )
                : 0;

              let userSpendAccount = 0;
              const entries: UserSpendEntry[] = [];

              if (myMember) {
                for (const exp of grpExpenses) {
                  const shareOriginal = exp.splits?.[myMember.id] || 0;
                  if (shareOriginal <= 0) continue;
                  const shareBase = shareOriginal * exp.fxRateToBase;
                  const shareAccount = Number(
                    convertCurrency(shareBase, grp.baseCurrency, accountCurrency).toFixed(2)
                  );
                  if (shareAccount <= 0) continue;
                  userSpendAccount += shareAccount;
                  const monthKey = exp.expenseDate.slice(0, 7);
                  entries.push({
                    id: `${grp.id}_${exp.id}`,
                    groupId: grp.id,
                    monthKey,
                    monthLabel: formatMonthLabel(monthKey),
                    category: exp.category,
                    amountAccount: shareAccount,
                  });
                }
              }

              const row: GroupPositionRow = {
                groupId: grp.id,
                name: getGroupDisplayName(grp),
                kind: grp.kind,
                archived: Boolean(grp.archived),
                netAccount,
                userSpendAccount: Number(userSpendAccount.toFixed(2)),
              };

              return { row, entries };
            } catch {
              return {
                row: {
                  groupId: grp.id,
                  name: getGroupDisplayName(grp),
                  kind: grp.kind,
                  archived: Boolean(grp.archived),
                  netAccount: 0,
                  userSpendAccount: 0,
                } as GroupPositionRow,
                entries: [] as UserSpendEntry[],
              };
            }
          })
        );

        if (!active) return;

        const nextRows = results
          .map((r) => r.row)
          .sort((a, b) => Math.abs(b.netAccount) - Math.abs(a.netAccount));
        const nextEntries = results.flatMap((r) => r.entries);

        setGroupPositions(nextRows);
        setSpendEntries(nextEntries);
      } finally {
        if (active) setLoading(false);
      }
    };

    loadAllGroupAnalytics();
    return () => {
      active = false;
    };
  }, [groups, currentUserUid, accountCurrency, getGroupDisplayName]);

  const combinedStats = useMemo(() => {
    let combinedNet = 0;
    let totalOwedToYou = 0;
    let totalYouOwe = 0;
    let totalSpend = 0;

    for (const row of groupPositions) {
      combinedNet += row.netAccount;
      if (row.netAccount >= 0.01) totalOwedToYou += row.netAccount;
      else if (row.netAccount <= -0.01) totalYouOwe += Math.abs(row.netAccount);
      totalSpend += row.userSpendAccount;
    }

    return {
      combinedNet: Number(combinedNet.toFixed(2)),
      totalOwedToYou: Number(totalOwedToYou.toFixed(2)),
      totalYouOwe: Number(totalYouOwe.toFixed(2)),
      totalSpend: Number(totalSpend.toFixed(2)),
    };
  }, [groupPositions]);

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    for (const item of spendEntries) {
      const yr = item.monthKey.slice(0, 4);
      if (/^\d{4}$/.test(yr)) set.add(yr);
    }
    return Array.from(set).sort().reverse();
  }, [spendEntries]);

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

  const yearScopedEntries = useMemo(() => {
    if (yearFilter === 'all') return spendEntries;
    return spendEntries.filter((e) => e.monthKey.startsWith(yearFilter));
  }, [spendEntries, yearFilter]);

  // Yearly spending across all years (filtered by selectedCategory if active)
  const yearlyData: YearlyBucket[] = useMemo(() => {
    const filtered = selectedCategory
      ? spendEntries.filter((e) => e.category === selectedCategory)
      : spendEntries;
    const map = new Map<string, YearlyBucket>();
    for (const item of filtered) {
      const yr = item.monthKey.slice(0, 4);
      if (!/^\d{4}$/.test(yr)) continue;
      const prev = map.get(yr) || { year: yr, total: 0, count: 0 };
      prev.total = Number((prev.total + item.amountAccount).toFixed(2));
      prev.count += 1;
      map.set(yr, prev);
    }
    return Array.from(map.values()).sort((a, b) => a.year.localeCompare(b.year));
  }, [spendEntries, selectedCategory]);

  // Monthly vertical bar chart filtered by yearFilter + selectedCategory (two-way cross-filtering)
  const monthlyData: MonthlyBucket[] = useMemo(() => {
    const filtered = selectedCategory
      ? yearScopedEntries.filter((e) => e.category === selectedCategory)
      : yearScopedEntries;

    const map = new Map<string, MonthlyBucket>();
    for (const item of filtered) {
      const prev = map.get(item.monthKey) || {
        monthKey: item.monthKey,
        label: item.monthLabel,
        total: 0,
        count: 0,
      };
      prev.total = Number((prev.total + item.amountAccount).toFixed(2));
      prev.count += 1;
      map.set(item.monthKey, prev);
    }

    return Array.from(map.values()).sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  }, [yearScopedEntries, selectedCategory]);

  // Category chart filtered by yearFilter + selectedMonth (two-way cross-filtering)
  const categoryData: CategoryBucket[] = useMemo(() => {
    const filtered = selectedMonth
      ? yearScopedEntries.filter((e) => e.monthKey === selectedMonth)
      : yearScopedEntries;

    const map = new Map<ExpenseCategory, { total: number; count: number }>();
    let grand = 0;
    for (const item of filtered) {
      grand += item.amountAccount;
      const prev = map.get(item.category) || { total: 0, count: 0 };
      prev.total += item.amountAccount;
      prev.count += 1;
      map.set(item.category, prev);
    }

    const list: CategoryBucket[] = [];
    for (const [category, stats] of map.entries()) {
      list.push({
        category,
        label: CATEGORY_LABELS[category],
        total: Number(stats.total.toFixed(2)),
        percent: grand > 0 ? Number(((stats.total / grand) * 100).toFixed(1)) : 0,
        count: stats.count,
      });
    }
    return list.sort((a, b) => b.total - a.total);
  }, [yearScopedEntries, selectedMonth]);

  const maxAbsPosition = useMemo(
    () => Math.max(...groupPositions.map((g) => Math.abs(g.netAccount)), 1),
    [groupPositions]
  );

  const effectivePhoto = profile.photoUrl || googlePhotoUrl || '';
  const initials = (profile.displayName || profile.email || 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  const sharedCount = groups.filter((g) => g.kind !== 'direct').length;
  const directCount = groups.filter((g) => g.kind === 'direct').length;

  const selectedMonthLabel = selectedMonth ? formatMonthLabel(selectedMonth) : null;
  const selectedCategoryLabel = selectedCategory ? CATEGORY_LABELS[selectedCategory] : null;

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Read-Only Profile Summary */}
      <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-4 sm:gap-5">
        {effectivePhoto && !avatarFailed ? (
          <img
            src={effectivePhoto}
            alt={profile.displayName}
            referrerPolicy="no-referrer"
            onError={() => setAvatarFailed(true)}
            className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-slate-200 dark:border-slate-700 shrink-0"
          />
        ) : (
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-emerald-700 dark:bg-emerald-400 text-white dark:text-slate-950 font-display text-xl font-bold flex items-center justify-center shrink-0">
            {initials}
          </div>
        )}
        <div className="min-w-0 space-y-1">
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white truncate">
            {profile.displayName}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 truncate">
            {profile.email}
            {profile.phoneNumber ? ` · ${formatPhoneDisplay(profile.phoneNumber)}` : ''}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {sharedCount} {sharedCount === 1 ? 'group' : 'groups'} · {directCount}{' '}
            {directCount === 1 ? 'non-group' : 'non-groups'} · {accountCurrency}
          </p>
        </div>
      </section>

      {/* Combined Net Position Across All Groups & Non-Groups */}
      <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Combined Net Position
            </p>
            {loading ? (
              <div className="h-9 w-40 mt-1 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
            ) : (
              <p
                className={`font-mono text-2xl sm:text-3xl font-bold mt-0.5 tabular-nums ${
                  combinedStats.combinedNet >= 0.01
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : combinedStats.combinedNet <= -0.01
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-slate-900 dark:text-white'
                }`}
              >
                {combinedStats.combinedNet >= 0.01
                  ? `+${formatMoney(combinedStats.combinedNet, accountCurrency)}`
                  : combinedStats.combinedNet <= -0.01
                  ? `-${formatMoney(Math.abs(combinedStats.combinedNet), accountCurrency)}`
                  : formatMoney(0, accountCurrency)}
              </p>
            )}
          </div>
          {!loading && (
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {combinedStats.combinedNet >= 0.01
                ? 'Owed to you overall'
                : combinedStats.combinedNet <= -0.01
                ? 'You owe overall'
                : 'Settled across all ledgers'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Total Owed to You</p>
            <p className="font-mono text-base font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
              {loading ? '—' : formatMoney(combinedStats.totalOwedToYou, accountCurrency)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Total You Owe</p>
            <p className="font-mono text-base font-semibold text-red-600 dark:text-red-400 mt-0.5 tabular-nums">
              {loading ? '—' : formatMoney(combinedStats.totalYouOwe, accountCurrency)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Your Total Spending</p>
            <p className="font-mono text-base font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
              {loading ? '—' : formatMoney(combinedStats.totalSpend, accountCurrency)}
            </p>
          </div>
        </div>
      </section>

      {/* Group-Wise Net Position Horizontal Bar Chart */}
      <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Group-Wise Net Position
          </h3>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
            {groupPositions.length} {groupPositions.length === 1 ? 'ledger' : 'ledgers'}
          </span>
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="space-y-1.5">
                <div className="h-3.5 w-36 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 animate-pulse" />
              </div>
            ))}
          </div>
        ) : groupPositions.length === 0 ? (
          <div className="h-32 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
            Create or join a group or 1-to-1 ledger to view group-wise balances.
          </div>
        ) : (
          <div className="space-y-3">
            {groupPositions.map((row) => {
              const pct = Math.min(100, Math.round((Math.abs(row.netAccount) / maxAbsPosition) * 100));
              const isPositive = row.netAccount >= 0.01;
              const isNegative = row.netAccount <= -0.01;
              return (
                <button
                  key={row.groupId}
                  type="button"
                  onClick={() => onOpenGroup(row.groupId)}
                  className="w-full text-left space-y-1.5 p-2 -mx-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200 flex items-center gap-2 min-w-0">
                      {row.archived ? (
                        <Archive className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                      ) : row.kind === 'direct' ? (
                        <UserIcon className="w-3.5 h-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                      ) : row.kind === 'trip' ? (
                        <Plane className="w-3.5 h-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                      ) : (
                        <Home className="w-3.5 h-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                      )}
                      <span className="truncate">{row.name}</span>
                    </span>
                    <span
                      className={`font-mono font-medium shrink-0 tabular-nums ${
                        isPositive
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : isNegative
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {isPositive ? 'Owed ' : isNegative ? 'Owes ' : 'Settled · '}
                      {formatMoney(Math.abs(row.netAccount), accountCurrency)}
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
                </button>
              );
            })}
            <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
              <span>You Owe</span>
              <span>Balanced</span>
              <span>Owed to You</span>
            </div>
          </div>
        )}
      </section>

      {/* Category Spending Pattern (Above Monthly & Yearly) */}
      <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Category Spending Pattern
          </h3>
          <div className="flex items-center gap-2 text-xs">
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
            <CustomSelect
              value={yearFilter}
              onChange={handleYearChange}
              options={yearOptions}
              ariaLabel="Filter category spending by year"
              compact
              mono
              className="w-28"
            />
          </div>
        </div>

        {loading ? (
          <div className="h-44 flex items-center justify-center">
            <div className="w-7 h-7 rounded-full border-2 border-emerald-700 dark:border-emerald-400 border-t-transparent animate-spin" />
          </div>
        ) : (
          <CategoryBreakdownChart
            data={categoryData}
            currency={accountCurrency}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            emptyText={
              selectedMonthLabel
                ? `No category expenses in ${selectedMonthLabel}.`
                : 'No category spend recorded yet.'
            }
          />
        )}
      </section>

      {/* Monthly Spending Pattern */}
      <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Monthly Spending Pattern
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
            {selectedMonth && (
              <button
                type="button"
                onClick={() => setSelectedMonth(null)}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                Clear
              </button>
            )}
            <CustomSelect
              value={yearFilter}
              onChange={handleYearChange}
              options={yearOptions}
              ariaLabel="Filter monthly spending by year"
              compact
              mono
              className="w-28"
            />
          </div>
        </div>

        {loading ? (
          <div className="h-56 flex items-center justify-center">
            <div className="w-7 h-7 rounded-full border-2 border-emerald-700 dark:border-emerald-400 border-t-transparent animate-spin" />
          </div>
        ) : (
          <MonthlySpendingChart
            data={monthlyData}
            currency={accountCurrency}
            selectedMonth={selectedMonth}
            onSelectMonth={setSelectedMonth}
            emptyText={
              selectedCategoryLabel
                ? `No monthly expenses in ${selectedCategoryLabel}.`
                : 'Log expenses to visualize your monthly spending.'
            }
          />
        )}
      </section>

      {/* Yearly Spending Pattern (Below Monthly) */}
      <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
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

        {loading ? (
          <div className="h-52 flex items-center justify-center">
            <div className="w-7 h-7 rounded-full border-2 border-emerald-700 dark:border-emerald-400 border-t-transparent animate-spin" />
          </div>
        ) : (
          <YearlySpendingChart
            data={yearlyData}
            currency={accountCurrency}
            selectedYear={yearFilter === 'all' ? null : yearFilter}
            onSelectYear={(yr) => handleYearChange(yr ?? 'all')}
            emptyText={
              selectedCategoryLabel
                ? `No yearly expenses in ${selectedCategoryLabel}.`
                : 'Log expenses to visualize your yearly spending.'
            }
          />
        )}
      </section>
    </div>
  );
};

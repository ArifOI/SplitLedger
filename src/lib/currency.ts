import { CurrencyCode, ExpenseCategory } from '../types';

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  name: string;
  inrRate: number; // 1 unit of currency in INR
  decimals: number;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyMeta> = {
  INR: { code: 'INR', symbol: '₹', name: 'Indian Rupee', inrRate: 1, decimals: 2 },
  USD: { code: 'USD', symbol: '$', name: 'US Dollar', inrRate: 84.5, decimals: 2 },
  EUR: { code: 'EUR', symbol: '€', name: 'Euro', inrRate: 91.2, decimals: 2 },
  GBP: { code: 'GBP', symbol: '£', name: 'British Pound', inrRate: 108.4, decimals: 2 },
  JPY: { code: 'JPY', symbol: '¥', name: 'Japanese Yen', inrRate: 0.55, decimals: 0 },
  AED: { code: 'AED', symbol: 'د.إ', name: 'UAE Dirham', inrRate: 23.01, decimals: 2 },
  THB: { code: 'THB', symbol: '฿', name: 'Thai Baht', inrRate: 2.46, decimals: 2 },
  SGD: { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', inrRate: 63.1, decimals: 2 },
};

export const CURRENCY_LIST: CurrencyMeta[] = Object.values(CURRENCIES);

export function getFxRate(from: CurrencyCode, to: CurrencyCode): number {
  if (from === to) return 1;
  const fromInInr = CURRENCIES[from].inrRate;
  const toInInr = CURRENCIES[to].inrRate;
  return Number((fromInInr / toInInr).toFixed(6));
}

export function convertCurrency(amount: number, from: CurrencyCode, to: CurrencyCode, customRate?: number): number {
  if (from === to) return Number(amount.toFixed(2));
  const rate = customRate ?? getFxRate(from, to);
  return Number((amount * rate).toFixed(2));
}

export function formatMoney(amount: number, currency: CurrencyCode = 'INR', compact = false): string {
  const meta = CURRENCIES[currency] || CURRENCIES.INR;
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  const absVal = Math.abs(amount);
  const sign = amount < -0.005 ? '-' : '';

  if (compact && absVal >= 100000 && currency === 'INR') {
    return `${sign}${meta.symbol}${(absVal / 100000).toFixed(2)}L`;
  }
  if (compact && absVal >= 1000 && currency !== 'INR') {
    return `${sign}${meta.symbol}${(absVal / 1000).toFixed(1)}k`;
  }

  try {
    return `${sign}${new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: meta.decimals === 0 ? 0 : absVal % 1 === 0 ? 0 : 2,
      maximumFractionDigits: meta.decimals,
    }).format(absVal)}`;
  } catch {
    return `${sign}${meta.symbol}${absVal.toFixed(meta.decimals)}`;
  }
}

export const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  stay: 'Accommodation',
  food: 'Food & Dining',
  transport: 'Transport & Flights',
  utilities: 'Utilities & Bills',
  groceries: 'Groceries',
  activities: 'Activities & Entry',
  shopping: 'Shopping',
  other: 'Miscellaneous',
};

export const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  stay: '#059669',
  food: '#D97706',
  transport: '#0284C7',
  utilities: '#4F46E5',
  groceries: '#16A34A',
  activities: '#DB2777',
  shopping: '#7C3AED',
  other: '#64748B',
};

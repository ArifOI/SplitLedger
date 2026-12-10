import { useCallback, useEffect, useState } from 'react';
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

export interface CountryCurrencyOption {
  code: string;
  name: string;
  currency: CurrencyCode;
}

export const COUNTRY_CURRENCY_OPTIONS: CountryCurrencyOption[] = [
  { code: 'IN', name: 'India', currency: 'INR' },
  { code: 'US', name: 'United States', currency: 'USD' },
  { code: 'GB', name: 'United Kingdom', currency: 'GBP' },
  { code: 'AE', name: 'United Arab Emirates', currency: 'AED' },
  { code: 'SG', name: 'Singapore', currency: 'SGD' },
  { code: 'TH', name: 'Thailand', currency: 'THB' },
  { code: 'JP', name: 'Japan', currency: 'JPY' },
  { code: 'DE', name: 'Germany', currency: 'EUR' },
  { code: 'FR', name: 'France', currency: 'EUR' },
  { code: 'IT', name: 'Italy', currency: 'EUR' },
  { code: 'ES', name: 'Spain', currency: 'EUR' },
  { code: 'NL', name: 'Netherlands', currency: 'EUR' },
  { code: 'IE', name: 'Ireland', currency: 'EUR' },
  { code: 'PT', name: 'Portugal', currency: 'EUR' },
  { code: 'CA', name: 'Canada (USD)', currency: 'USD' },
  { code: 'AU', name: 'Australia (USD)', currency: 'USD' },
  { code: 'OTHER', name: 'Other Country', currency: 'USD' },
];

export function detectDefaultCountryCode(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (tz.startsWith('Asia/Kolkata') || tz.startsWith('Asia/Calcutta')) return 'IN';
    if (tz.startsWith('Asia/Dubai')) return 'AE';
    if (tz.startsWith('Asia/Singapore')) return 'SG';
    if (tz.startsWith('Asia/Bangkok')) return 'TH';
    if (tz.startsWith('Asia/Tokyo')) return 'JP';
    if (tz.startsWith('Europe/London')) return 'GB';
    if (tz.startsWith('Europe/Berlin')) return 'DE';
    if (tz.startsWith('Europe/Paris')) return 'FR';
    if (tz.startsWith('Europe/Rome')) return 'IT';
    if (tz.startsWith('Europe/Madrid')) return 'ES';
    if (tz.startsWith('Europe/Amsterdam')) return 'NL';
    if (tz.startsWith('America/')) return 'US';

    const lang = (navigator.language || '').toUpperCase();
    const region = lang.split('-')[1];
    if (region && COUNTRY_CURRENCY_OPTIONS.some((c) => c.code === region)) {
      return region;
    }
  } catch {
    // Fallback to India default
  }
  return 'IN';
}

export function getCurrencyForCountry(countryCode: string): CurrencyCode {
  const match = COUNTRY_CURRENCY_OPTIONS.find((c) => c.code === countryCode);
  return match ? match.currency : 'INR';
}

// --- Live Exchange Rate Store (with offline localStorage cache) ---

const FX_CACHE_KEY = 'splitledger_live_fx_v1';
const FX_REFRESH_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes

export interface LiveFxState {
  source: 'live' | 'cached' | 'default';
  updatedAt: number | null;
  version: number;
  refreshing: boolean;
}

const fxListeners = new Set<() => void>();
let fxState: LiveFxState = {
  source: 'default',
  updatedAt: null,
  version: 0,
  refreshing: false,
};
let activeFetchPromise: Promise<void> | null = null;

function notifyFxListeners() {
  fxListeners.forEach((fn) => fn());
}

function applyRatesFromInrBase(ratesPerInr: Record<string, number>, source: 'live' | 'cached', updatedAt: number) {
  let changed = false;
  (Object.keys(CURRENCIES) as CurrencyCode[]).forEach((code) => {
    if (code === 'INR') {
      CURRENCIES.INR.inrRate = 1;
      return;
    }
    const perInr = ratesPerInr[code];
    if (typeof perInr === 'number' && Number.isFinite(perInr) && perInr > 0) {
      CURRENCIES[code].inrRate = Number((1 / perInr).toFixed(6));
      changed = true;
    }
  });
  if (changed) {
    fxState = {
      source,
      updatedAt,
      version: fxState.version + 1,
      refreshing: false,
    };
    notifyFxListeners();
  }
}

// Hydrate cached live rates immediately on module load
(function hydrateCachedFx() {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(FX_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { rates?: Record<string, number>; updatedAt?: number };
    if (parsed.rates && typeof parsed.updatedAt === 'number') {
      applyRatesFromInrBase(parsed.rates, 'cached', parsed.updatedAt);
    }
  } catch {
    // Ignore malformed cache
  }
})();

export async function refreshLiveExchangeRates(force = false): Promise<void> {
  if (typeof window === 'undefined') return;
  if (!force && fxState.updatedAt && Date.now() - fxState.updatedAt < FX_REFRESH_INTERVAL_MS && fxState.source === 'live') {
    return;
  }
  if (activeFetchPromise) return activeFetchPromise;

  fxState = { ...fxState, refreshing: true };
  notifyFxListeners();

  activeFetchPromise = (async () => {
    try {
      let rates: Record<string, number> | null = null;
      try {
        const res = await fetch('https://open.er-api.com/v6/latest/INR', { cache: 'no-store' });
        if (res.ok) {
          const json = (await res.json()) as { result?: string; rates?: Record<string, number> };
          if (json.rates && typeof json.rates.USD === 'number') {
            rates = json.rates;
          }
        }
      } catch {
        // Try secondary free endpoint
      }

      if (!rates) {
        try {
          const res2 = await fetch('https://api.frankfurter.app/latest?from=INR', { cache: 'no-store' });
          if (res2.ok) {
            const json2 = (await res2.json()) as { rates?: Record<string, number> };
            if (json2.rates && typeof json2.rates.USD === 'number') {
              rates = json2.rates;
            }
          }
        } catch {
          // Offline or blocked
        }
      }

      if (rates) {
        const now = Date.now();
        applyRatesFromInrBase(rates, 'live', now);
        try {
          window.localStorage.setItem(FX_CACHE_KEY, JSON.stringify({ rates, updatedAt: now }));
        } catch {
          // Ignore storage quota errors
        }
      } else {
        fxState = { ...fxState, refreshing: false };
        notifyFxListeners();
      }
    } finally {
      activeFetchPromise = null;
    }
  })();

  return activeFetchPromise;
}

export function useLiveExchangeRates(): LiveFxState & { refresh: () => Promise<void> } {
  const [snapshot, setSnapshot] = useState<LiveFxState>(fxState);

  useEffect(() => {
    const onChange = () => setSnapshot({ ...fxState });
    fxListeners.add(onChange);
    refreshLiveExchangeRates(false);
    return () => {
      fxListeners.delete(onChange);
    };
  }, []);

  const refresh = useCallback(() => refreshLiveExchangeRates(true), []);
  return { ...snapshot, refresh };
}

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

export function formatConversionRateLabel(from: CurrencyCode, to: CurrencyCode): string {
  if (from === to) return `1 ${from} = 1 ${to}`;
  const rate = getFxRate(from, to);
  if (rate < 1) {
    const per100 = Number((rate * 100).toFixed(2));
    return `100 ${from} = ${formatMoney(per100, to)}`;
  }
  return `1 ${from} = ${formatMoney(Number(rate.toFixed(2)), to)}`;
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
  stay: '#047857',
  food: '#D97706',
  transport: '#0284C7',
  utilities: '#4F46E5',
  groceries: '#047857',
  activities: '#DB2777',
  shopping: '#7C3AED',
  other: '#64748B',
};

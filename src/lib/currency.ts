export type SupportedCurrency = 'EUR' | 'ZAR' | 'USD' | 'GBP' | 'NAD';

export interface CurrencyConfig {
  code: SupportedCurrency;
  symbol: string;
  label: string;
  rateFromEur: number;
}

export const DEFAULT_CURRENCY_RATES: Record<SupportedCurrency, CurrencyConfig> = {
  EUR: { code: 'EUR', symbol: '€', label: 'Euro (EUR)', rateFromEur: 1.0 },
  ZAR: { code: 'ZAR', symbol: 'R', label: 'South African Rand (ZAR)', rateFromEur: 19.65 },
  USD: { code: 'USD', symbol: '$', label: 'US Dollar (USD)', rateFromEur: 1.08 },
  GBP: { code: 'GBP', symbol: '£', label: 'British Pound (GBP)', rateFromEur: 0.85 },
  NAD: { code: 'NAD', symbol: 'N$', label: 'Namibian Dollar (NAD)', rateFromEur: 19.65 },
};

const RATES_STORAGE_KEY = 'sfs_currency_rates_v1';
const ACTIVE_CURRENCY_KEY = 'sfs_active_currency_v1';

export function getStoredCurrency(): SupportedCurrency {
  try {
    const saved = localStorage.getItem(ACTIVE_CURRENCY_KEY) as SupportedCurrency | null;
    if (saved && saved in DEFAULT_CURRENCY_RATES) return saved;
  } catch {
    // ignore
  }
  return 'EUR';
}

export function setStoredCurrency(code: SupportedCurrency) {
  try {
    localStorage.setItem(ACTIVE_CURRENCY_KEY, code);
  } catch {
    // ignore
  }
}

export function getStoredCurrencyRates(): Record<SupportedCurrency, CurrencyConfig> {
  try {
    const raw = localStorage.getItem(RATES_STORAGE_KEY);
    if (!raw) return DEFAULT_CURRENCY_RATES;
    const parsed = JSON.parse(raw) as Partial<Record<SupportedCurrency, number>>;
    const merged = { ...DEFAULT_CURRENCY_RATES };
    (Object.keys(DEFAULT_CURRENCY_RATES) as SupportedCurrency[]).forEach((code) => {
      const override = parsed[code];
      if (code !== 'EUR' && typeof override === 'number' && override > 0) {
        merged[code] = { ...merged[code], rateFromEur: override };
      }
    });
    return merged;
  } catch {
    return DEFAULT_CURRENCY_RATES;
  }
}

export function saveCurrencyRates(rates: Partial<Record<SupportedCurrency, number>>) {
  try {
    localStorage.setItem(RATES_STORAGE_KEY, JSON.stringify(rates));
  } catch {
    // ignore
  }
}

export function convertFromEur(
  amountEur: number,
  targetCurrency: SupportedCurrency,
  rates: Record<SupportedCurrency, CurrencyConfig>
): number {
  const rate = rates[targetCurrency]?.rateFromEur || 1;
  return Number((amountEur * rate).toFixed(2));
}

export function formatConvertedPrice(
  amountEur: number,
  targetCurrency: SupportedCurrency,
  rates: Record<SupportedCurrency, CurrencyConfig>
): string {
  const converted = convertFromEur(amountEur, targetCurrency, rates);
  if (targetCurrency === 'NAD') {
    return `N$${converted.toLocaleString('en-NA', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  try {
    return new Intl.NumberFormat(
      targetCurrency === 'ZAR'
        ? 'en-ZA'
        : targetCurrency === 'GBP'
        ? 'en-GB'
        : targetCurrency === 'USD'
        ? 'en-US'
        : 'en-IE',
      {
        style: 'currency',
        currency: targetCurrency,
        minimumFractionDigits: 2,
      }
    ).format(converted);
  } catch {
    const sym = rates[targetCurrency]?.symbol || '€';
    return `${sym}${converted.toFixed(2)}`;
  }
}

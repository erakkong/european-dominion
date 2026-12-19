import type { DateState } from '../types';

const LOCALE = 'de-DE';

const INTEGER_FORMATTER = new Intl.NumberFormat(LOCALE, {
  maximumFractionDigits: 0,
});

const DECIMAL_1_FORMATTER = new Intl.NumberFormat(LOCALE, {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const DECIMAL_2_FORMATTER = new Intl.NumberFormat(LOCALE, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const EXTRA_DECIMAL_FORMATTERS = new Map<number, Intl.NumberFormat>();

const MONTHS_DE: readonly string[] = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
];

function getDecimalFormatter(decimals: number): Intl.NumberFormat {
  const clamped = Math.max(0, Math.min(20, decimals | 0));
  if (clamped === 0) return INTEGER_FORMATTER;
  if (clamped === 1) return DECIMAL_1_FORMATTER;
  if (clamped === 2) return DECIMAL_2_FORMATTER;

  let fmt = EXTRA_DECIMAL_FORMATTERS.get(clamped);
  if (!fmt) {
    fmt = new Intl.NumberFormat(LOCALE, {
      minimumFractionDigits: clamped,
      maximumFractionDigits: clamped,
    });
    EXTRA_DECIMAL_FORMATTERS.set(clamped, fmt);
  }
  return fmt;
}

/**
 * Formats a number using cached `de-DE` Intl.NumberFormat instances.
 */
export function formatNumber(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) return '0';
  return getDecimalFormatter(decimals).format(value);
}

/**
 * Formats treasury values in Goldtaler (₳) using cached integer formatting.
 */
export function formatTreasury(value: number, withSymbol = true): string {
  if (!Number.isFinite(value)) return withSymbol ? '0 ₳' : '0';
  const formatted = INTEGER_FORMATTER.format(Math.round(value));
  return withSymbol ? `${formatted} ₳` : formatted;
}

/**
 * Formats a numeric value with an explicit `+` prefix for positive values.
 */
export function formatSigned(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) return '0';
  const formatted = getDecimalFormatter(decimals).format(value);
  return value > 0 ? `+${formatted}` : formatted;
}

/**
 * Formats population counts cleanly (`17,1 Mio.` for millions, otherwise `de-DE` integer).
 */
export function formatPopulation(value: number, compact = true): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  if (compact && value >= 1_000_000) {
    return `${DECIMAL_1_FORMATTER.format(value / 1_000_000)} Mio.`;
  }
  return INTEGER_FORMATTER.format(Math.round(value));
}

/**
 * Formats a DateState into a German date string without allocating Intl.DateTimeFormat.
 * Default: `1. Januar 1836`. Compact: `01.01.1836`.
 */
export function formatDateDE(date: DateState, compact = false): string {
  const day = date.day;
  const month = date.month;
  const year = date.year;

  if (compact) {
    const dd = day < 10 ? `0${day}` : `${day}`;
    const mm = month < 10 ? `0${month}` : `${month}`;
    return `${dd}.${mm}.${year}`;
  }

  const monthName = MONTHS_DE[month - 1] ?? `${month}.`;
  return `${day}. ${monthName} ${year}`;
}

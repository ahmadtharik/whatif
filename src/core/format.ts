import type { Snapshot } from './types.ts';

const LOCALE = 'en-CA';

const wholeDollars = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'CAD',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
const centDollars = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'CAD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const percents = new Intl.NumberFormat(LOCALE, { style: 'percent', maximumFractionDigits: 2 });
const months = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Such as `$7,000` or `$7,000.50`. Amounts that round to whole dollars have no cents. */
export function formatDollars(amount: number): string {
  const whole = Math.round(amount * 100) % 100 === 0;
  return (whole ? wholeDollars : centDollars).format(amount);
}

/** A fraction as a percent with at most two decimals, such as `7.5%` for 0.075. */
export function formatPercent(fraction: number): string {
  return percents.format(fraction);
}

/** The calendar month `month` months after `asOf`, such as `January 2028`. */
export function formatMonth(snapshot: Snapshot, month: number): string {
  const year = Number(snapshot.asOf.slice(0, 4));
  const start = Number(snapshot.asOf.slice(5, 7)) - 1;
  return months.format(Date.UTC(year, start + month, 1));
}

/** In years when a multiple of 12, otherwise in months, such as `5 years`, `1 year` or `18 months`. */
export function formatPeriod(monthCount: number): string {
  const [count, unit] = monthCount % 12 === 0 ? [monthCount / 12, 'year'] : [monthCount, 'month'];
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

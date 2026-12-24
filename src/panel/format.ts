/** Every amount to the cent, as in the chart data, such as `$154,998.97` or `-$1,200.00`. */
const cents = new Intl.NumberFormat('en-CA', {
  style: 'currency',
  currency: 'CAD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Short amounts for chart axes, such as `$150K` or `-$2.5K`. */
const short = new Intl.NumberFormat('en-CA', {
  style: 'currency',
  currency: 'CAD',
  notation: 'compact',
  maximumFractionDigits: 1,
});

export function formatCents(amount: number): string {
  return cents.format(amount);
}

export function formatShortDollars(amount: number): string {
  return short.format(amount);
}

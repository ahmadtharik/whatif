import type { BarSeries, ChartData, ChartRequest, Comparison, LineSeries, MonthResult, Snapshot } from './types.ts';

const PLANS = [
  { key: 'current', label: 'Current plan' },
  { key: 'changed', label: 'Changed plan' },
] as const;

const ACCOUNTS = [
  { key: 'TFSA', label: 'TFSA', value: (m: MonthResult) => m.balances.TFSA },
  { key: 'RRSP', label: 'RRSP', value: (m: MonthResult) => m.balances.RRSP },
  { key: 'cash', label: 'Cash', value: (m: MonthResult) => m.cash },
] as const;

/** The calendar month `month` months after `asOf`, such as "2027-02". */
function calendarMonth(snapshot: Snapshot, month: number): string {
  const index = Number(snapshot.asOf.slice(0, 4)) * 12 + Number(snapshot.asOf.slice(5, 7)) - 1 + month;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** Returns the data for one chart, every month from 0 to the last. Nothing is rounded. */
export function buildChart(snapshot: Snapshot, comparison: Comparison, request: ChartRequest): ChartData {
  const series = (
    key: LineSeries['key'],
    label: string,
    months: MonthResult[],
    value: (m: MonthResult) => number,
  ): LineSeries => ({
    key,
    label,
    points: months.map((m) => ({ month: m.month, date: calendarMonth(snapshot, m.month), value: value(m) })),
  });

  switch (request.type) {
    case 'lines': {
      const { metric } = request;
      const value = (m: MonthResult) => (metric === 'total' ? m.total : metric === 'cash' ? m.cash : m.balances[metric]);
      return { type: 'lines', series: PLANS.map((p) => series(p.key, p.label, comparison[p.key].months, value)) };
    }
    case 'room': {
      const { account } = request;
      const value = (m: MonthResult) => m.rooms[account];
      return { type: 'room', series: PLANS.map((p) => series(p.key, p.label, comparison[p.key].months, value)) };
    }
    case 'stacked': {
      const months = comparison[request.plan].months;
      return { type: 'stacked', series: ACCOUNTS.map((a) => series(a.key, a.label, months, a.value)) };
    }
    case 'bars': {
      const month = comparison.changed.months[comparison.changed.months.length - 1].month;
      const bar = (p: (typeof PLANS)[number]): BarSeries => {
        const m = comparison[p.key].months[month];
        return {
          key: p.key,
          label: p.label,
          values: { TFSA: m.balances.TFSA, RRSP: m.balances.RRSP, cash: m.cash, total: m.total },
        };
      };
      return { type: 'bars', month, date: calendarMonth(snapshot, month), series: PLANS.map(bar) };
    }
  }
}

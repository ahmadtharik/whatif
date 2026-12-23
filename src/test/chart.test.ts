import { describe, expect, it } from 'vitest';
import { buildChart } from '@/core/chart';
import { compare } from '@/core/compare';
import { parseQuery } from '@/core/query';
import type { ChartData, ChartRequest, Query } from '@/core/types';
import { sam } from '@/snapshot/sam';

function query(input: unknown, snapshot = sam): Query {
  const result = parseQuery(input, snapshot);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.query;
}
const car = { kind: 'oneOff', direction: 'cost', amount: 15000, month: 12 };
const extraTfsa = { kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500 };

function chart(changes: unknown[], request: ChartRequest, snapshot = sam): ChartData {
  const q = query({ changes, chart: request }, snapshot);
  return buildChart(snapshot, compare(snapshot, q), q.chart);
}
function lines(data: ChartData) {
  if (data.type === 'bars') throw new Error('expected a line chart');
  return data.series;
}

describe('buildChart', () => {
  it('lines: current and changed, every month from 0, cash below zero kept as it is', () => {
    const data = chart([car], { type: 'lines', metric: 'cash' });
    expect(data.type).toBe('lines');
    const series = lines(data);
    expect(series.map((s) => [s.key, s.label])).toEqual([
      ['current', 'Current plan'],
      ['changed', 'Changed plan'],
    ]);
    for (const s of series) {
      expect(s.points).toHaveLength(61);
      expect(s.points.map((p) => p.month)).toEqual([...Array(61).keys()]);
    }
    const [current, changed] = series;
    expect(current.points[0]).toEqual({ month: 0, date: '2027-01', value: 12000 });
    expect(current.points[12].value).toBeCloseTo(13800, 6);
    expect(changed.points[12]).toMatchObject({ month: 12, date: '2028-01' });
    expect(changed.points[12].value).toBeCloseTo(-1200, 6);
    expect(changed.points[60]).toMatchObject({ month: 60, date: '2032-01' });
    expect(changed.points[60].value).toBeCloseTo(15200, 6);
  });

  it('lines: reads the metric asked for, without rounding', () => {
    const q = query({ changes: [extraTfsa], chart: { type: 'lines', metric: 'total' } });
    const r = compare(sam, q);
    for (const metric of ['total', 'TFSA', 'RRSP', 'cash'] as const) {
      const [current, changed] = lines(buildChart(sam, r, { type: 'lines', metric }));
      const read = (m: (typeof r.current.months)[number]) =>
        metric === 'total' ? m.total : metric === 'cash' ? m.cash : m.balances[metric];
      expect(current.points.map((p) => p.value)).toEqual(r.current.months.map(read));
      expect(changed.points.map((p) => p.value)).toEqual(r.changed.months.map(read));
    }
  });

  it('stacked: TFSA, RRSP and cash of the plan asked for', () => {
    const series = lines(chart([car], { type: 'stacked', plan: 'changed' }));
    expect(series.map((s) => [s.key, s.label])).toEqual([
      ['TFSA', 'TFSA'],
      ['RRSP', 'RRSP'],
      ['cash', 'Cash'],
    ]);
    const [tfsa, rrsp, cash] = series;
    expect(tfsa.points).toHaveLength(61);
    expect(tfsa.points[0].value).toBe(18900);
    expect(tfsa.points[12].value).toBeCloseTo(31167.72, 2);
    expect(tfsa.points[60].value).toBeCloseTo(87783.8, 2);
    expect(rrsp.points[0].value).toBe(10920);
    expect(rrsp.points[60].value).toBeCloseTo(37015.18, 2);
    expect(cash.points[12].value).toBeCloseTo(-1200, 6);

    const current = lines(chart([car], { type: 'stacked', plan: 'current' }));
    expect(current[2].points[12].value).toBeCloseTo(13800, 6);
  });

  it('room: room left in the account asked for, current and changed', () => {
    const [current, changed] = lines(chart([extraTfsa], { type: 'room', account: 'TFSA' }));
    expect([current.key, changed.key]).toEqual(['current', 'changed']);
    expect(current.points).toHaveLength(61);
    expect(current.points[0].value).toBe(22600);
    expect(current.points[12].value).toBeCloseTo(19300, 6);
    expect(changed.points[12].value).toBeCloseTo(13300, 6);
    expect(current.points[60].value).toBeCloseTo(6600, 6);
    expect(changed.points[60].value).toBeCloseTo(6100, 6);
  });

  it('bars: every account and the total at the last month, current and changed', () => {
    const data = chart([car], { type: 'bars' });
    if (data.type !== 'bars') throw new Error('expected bars');
    expect(data.month).toBe(60);
    expect(data.date).toBe('2032-01');
    expect(data.series.map((s) => [s.key, s.label])).toEqual([
      ['current', 'Current plan'],
      ['changed', 'Changed plan'],
    ]);
    const [current, changed] = data.series;
    expect(current.values.TFSA).toBeCloseTo(87783.8, 2);
    expect(current.values.RRSP).toBeCloseTo(37015.18, 2);
    expect(current.values.cash).toBeCloseTo(30200, 6);
    expect(current.values.total).toBeCloseTo(154998.97, 2);
    expect(changed.values.cash).toBeCloseTo(15200, 6);
    expect(changed.values.total).toBeCloseTo(139998.97, 2);
  });

  it('bars: uses the last month of the horizon asked for', () => {
    const q = query({ changes: [], assumptions: { months: 7 }, chart: { type: 'bars' } });
    const data = buildChart(sam, compare(sam, q), q.chart);
    if (data.type !== 'bars') throw new Error('expected bars');
    expect([data.month, data.date]).toEqual([7, '2027-08']);
  });

  it('gives the right calendar months across year ends', () => {
    const december = { ...sam, asOf: '2027-12-01' };
    const [current] = lines(chart([], { type: 'room', account: 'TFSA' }, december));
    expect(current.points.slice(0, 3).map((p) => p.date)).toEqual(['2027-12', '2028-01', '2028-02']);
    expect(current.points[12].date).toBe('2028-12');
    expect(current.points[13].date).toBe('2029-01');
    expect(current.points[60].date).toBe('2032-12');

    const [fromSam] = lines(chart([], { type: 'lines', metric: 'total' }));
    expect(fromSam.points.slice(10, 14).map((p) => p.date)).toEqual(['2027-11', '2027-12', '2028-01', '2028-02']);
  });

  it('takes each example question in the spec from parseQuery through compare to buildChart', () => {
    const examples: [string, unknown, number][] = [
      ['What if I go to 4 days a week in July?', { kind: 'income', amount: { percent: -0.2 }, from: '2027-07' }, 74405.1],
      ['What if rent goes up $300?', { kind: 'expenses', amount: { by: 300 } }, 134706.03],
      ['What if I put it all in my TFSA?', { kind: 'split', allocation: { TFSA: 1, RRSP: 0, CASH: 0 } }, 153300.95],
      ['What if I add $500 a month to my TFSA?', extraTfsa, 157125.84],
      ['What if I buy a $15,000 car next year?', { ...car, month: '2028-01' }, 139998.97],
      ['What if I put $5,000 in my RRSP?', { kind: 'oneTimeContribution', account: 'RRSP', amount: 5000, month: 1 }, 156062.16],
    ];
    for (const [question, change, total] of examples) {
      const data = chart([change], { type: 'bars' });
      if (data.type !== 'bars') throw new Error(question);
      expect(data.series[1].values.total, question).toBeCloseTo(total, 2);
    }
  });
});

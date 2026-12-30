import { formatDollars } from '../core/format.ts';
import type { BarSeries } from '../core/types.ts';
import { barsGoBelowZero, ChartLegend, PLAN_STYLE, ZERO_LINE } from './chartParts.tsx';

const ACCOUNTS = [
  ['TFSA', 'TFSA'],
  ['RRSP', 'RRSP'],
  ['Cash', 'cash'],
  ['Total', 'total'],
] as const;

/** How the changed plan's amount compares, such as `$1,063 more`. Rounded like the key facts. */
export function gapText(current: number, changed: number): string {
  const gap = Math.round(Math.abs(changed - current));
  return gap === 0 ? 'No change' : `${formatDollars(gap)} ${changed > current ? 'more' : 'less'}`;
}

/**
 * Each account at the last month. One bar shows the changed plan, a line across it marks the current plan, and the
 * difference is written out, so nobody has to compare two bars by eye. Every amount is on the chart, so it needs no axis.
 */
export function BarsChart({ series }: { series: BarSeries[] }) {
  const plan = (key: BarSeries['key']) => series.find((s) => s.key === key)!.values;
  const current = plan('current');
  const changed = plan('changed');
  const all = [...Object.values(current), ...Object.values(changed)];
  const low = Math.min(0, ...all);
  const high = Math.max(0, ...all);
  const at = (value: number) => ((value - low) / (high - low || 1)) * 100;
  const below = barsGoBelowZero(series);
  return (
    <>
      <ul aria-label="Accounts" className="space-y-5 py-2">
        {ACCOUNTS.map(([label, key]) => {
          const [from, to] = [at(Math.min(0, changed[key])), at(Math.max(0, changed[key]))];
          const gap = gapText(current[key], changed[key]);
          return (
            <li key={key} className="grid grid-cols-[3.25rem_minmax(0,1fr)_7.5rem] items-center gap-x-3 sm:gap-x-5">
              <span className="font-bold">{label}</span>
              <span aria-hidden="true" className="relative h-9">
                <span
                  data-bar={key}
                  className="absolute inset-y-1 rounded-xs"
                  style={{ left: `${from}%`, width: `${to - from}%`, background: PLAN_STYLE.changed.color }}
                />
                {below && <span className="absolute inset-y-0 w-px" style={{ left: `${at(0)}%`, background: ZERO_LINE.stroke }} />}
                <span
                  data-mark={key}
                  className="absolute inset-y-0 w-[3px] -translate-x-1/2 bg-ink outline-2 outline-ground"
                  style={{ left: `${at(current[key])}%` }}
                />
              </span>
              <span className="leading-tight tabular-nums">
                <span className="block font-bold">{formatDollars(Math.round(changed[key]))}</span>{' '}
                <span className={`block text-sm ${gap === 'No change' ? 'text-mute' : 'text-hot'}`}>{gap}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <ChartLegend
        items={[
          { label: 'Changed plan', color: PLAN_STYLE.changed.color, mark: 'box' },
          { label: 'Current plan', color: '#e9e4d8', mark: 'tick' },
        ]}
      />
    </>
  );
}

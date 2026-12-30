import { useId, type ReactNode } from 'react';
import { formatDollars, formatPercent } from '../core/format.ts';
import type { Snapshot } from '../core/types.ts';

/** What the plan starts with. Every figure comes from the snapshot. */
export function PlanFigures({ snapshot, title, about }: { snapshot: Snapshot; title: string; about: ReactNode }) {
  const headingId = useId();
  const { balances, rooms, accountAllocation: split } = snapshot;
  const figures: [string, number][] = [
    ['Take-home pay a month', snapshot.monthlyIncome],
    ['Spending a month', snapshot.monthlyExpenses],
    ['Cash', snapshot.emergencyFund],
    ['Emergency target', snapshot.emergencyTarget],
    ['TFSA', balances.TFSA],
    ['TFSA room left', rooms.TFSA],
    ['RRSP', balances.RRSP],
    ['RRSP room left', rooms.RRSP],
  ];
  return (
    <section aria-labelledby={headingId} className="rounded-lg border border-slate-300 bg-white p-4 sm:p-5">
      <h2 id={headingId} className="text-lg font-semibold">
        {title}
      </h2>
      <p className="mt-1">{about}</p>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
        {figures.map(([label, amount]) => (
          <div key={label}>
            <dt className="text-sm text-slate-700">{label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{formatDollars(amount)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4">
        What is left each month is split {formatPercent(split.TFSA)} to the TFSA, {formatPercent(split.RRSP)} to the RRSP and{' '}
        {formatPercent(split.CASH)} to cash.
      </p>
    </section>
  );
}

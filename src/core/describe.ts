import { formatDollars, formatMonth, formatPercent, formatPeriod } from './format.ts';
import { DEFAULT_ASSUMPTIONS } from './project.ts';
import type { Amount, Change, Query, Snapshot } from './types.ts';

function describeAmount(amount: Amount): string {
  if ('to' in amount) return `${formatDollars(amount.to)} a month`;
  if ('by' in amount) return `${amount.by < 0 ? 'down' : 'up'} ${formatDollars(Math.abs(amount.by))} a month`;
  return `${amount.percent < 0 ? 'down' : 'up'} ${formatPercent(Math.abs(amount.percent))}`;
}

function describeChange(change: Change, snapshot: Snapshot): string {
  const from = (text: string, month: number) => (month === 1 ? text : `${text} from ${formatMonth(snapshot, month)}`);
  switch (change.kind) {
    case 'income':
      return from(`Income ${describeAmount(change.amount)}`, change.from);
    case 'expenses':
      return from(`Expenses ${describeAmount(change.amount)}`, change.from);
    case 'split': {
      const { TFSA, RRSP, CASH } = change.allocation;
      const shares = [
        [TFSA, 'TFSA'],
        [RRSP, 'RRSP'],
        [CASH, 'cash'],
      ] as const;
      const parts = shares.filter(([share]) => share > 0).map(([share, name]) => `${formatPercent(share)} ${name}`);
      return from(`Split ${parts.join(' / ')}`, change.from);
    }
    case 'extraContribution':
      return from(`Extra ${formatDollars(change.monthlyAmount)} a month to ${change.account}`, change.from);
    case 'oneOff':
      return `${formatDollars(change.amount)} ${change.direction} in ${formatMonth(snapshot, change.month)}`;
    case 'oneTimeContribution':
      return `${formatDollars(change.amount)} into ${change.account} in ${formatMonth(snapshot, change.month)}`;
  }
}

/** The one-line reading of a checked query, such as `Extra $500 a month to TFSA, 5 years, 6% return`. */
export function describeQuery(query: Query, snapshot: Snapshot): string {
  const { annualReturn, months, yearlyTfsaRoom } = query.assumptions;
  const parts = query.changes.length === 0 ? ['No changes'] : query.changes.map((c) => describeChange(c, snapshot));
  parts.push(formatPeriod(months), `${formatPercent(annualReturn)} return`);
  if (yearlyTfsaRoom !== DEFAULT_ASSUMPTIONS.yearlyTfsaRoom) {
    parts.push(`${formatDollars(yearlyTfsaRoom)} new TFSA room a year`);
  }
  return parts.join(', ');
}

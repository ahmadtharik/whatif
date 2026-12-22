import { project } from '@/core/project';
import { snapshot } from './config';

const dollars = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
const percent = new Intl.NumberFormat('en-CA', { style: 'percent', maximumFractionDigits: 2 });
const columns = ['Month', 'TFSA', 'RRSP', 'Cash', 'Total', 'TFSA room', 'RRSP room'];

export default function Home() {
  const { assumptions, months } = project(snapshot);

  return (
    <main className="mx-auto max-w-5xl p-6">
      <h1 className="text-2xl font-semibold">WhatIf</h1>
      <p className="mt-2">Sam&apos;s current plan. Sam is made up, and month 0 is {snapshot.asOf}.</p>
      <p className="mt-2">
        Assumes a {percent.format(assumptions.annualReturn)} yearly return, 0% on cash and{' '}
        {dollars.format(assumptions.yearlyTfsaRoom)} of new TFSA room each January. Leaves out income tax, RRSP
        refunds, inflation and currency conversion. Not financial advice.
      </p>
      <div className="mt-6 overflow-x-auto">
        <table className="w-full text-right tabular-nums">
          <caption className="sr-only">Balances and contribution room by month</caption>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column} scope="col" className="p-2">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {months.map(({ month, balances, cash, total, rooms }) => (
              <tr key={month} className="border-t">
                <th scope="row" className="p-2">
                  {month}
                </th>
                {[balances.TFSA, balances.RRSP, cash, total, rooms.TFSA, rooms.RRSP].map((amount, index) => (
                  <td key={columns[index + 1]} className="p-2">
                    {dollars.format(amount)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}

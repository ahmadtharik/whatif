import { formatPercent } from '@/core/format';
import { DEFAULT_ASSUMPTIONS } from '@/core/project';
import { sam } from '@/snapshot/sam';

const usual = formatPercent(DEFAULT_ASSUMPTIONS.annualReturn);
const returns = (value: string) =>
  value === usual
    ? `The TFSA and RRSP grow by ${usual} a year, the same as in the current plan.`
    : `Sam does nothing differently. The TFSA and RRSP just grow by ${value} a year instead of ${usual}.`;

/**
 * Why each answer comes out as it does, in one or two sentences. `value` is the slider's amount as text, and
 * `amount` is the same as a number.
 * Written by hand, and true at every slider position: `notes.test.ts` checks each claim against the calculator.
 */
export const NOTES: Record<string, (value: string, amount: number) => string> = {
  'extra-tfsa': (value) =>
    `The ${value} a month isn't new money. It moves from Sam's cash, which earns nothing, into the TFSA, which grows, while there is room. The gap is only that growth.`,
  'four-days': (value, amount) =>
    sam.monthlyIncome * (1 - amount / 100) < sam.monthlyExpenses
      ? `Pay drops ${value} from July and spending stays the same. Sam then spends more than comes in, so savings stop and cash runs down.`
      : `Pay drops ${value} from July and spending stays the same, so the whole cut comes out of what Sam saves.`,
  rent: (value) => `Pay stays the same, so the extra ${value} a month comes out of what Sam saves.`,
  'all-tfsa': (value) => {
    if (value === formatPercent(1)) return 'Sam saves the same amount. All of it goes to the TFSA, and what does not fit stays in cash.';
    if (value === formatPercent(0)) return 'Sam saves the same amount. All of it stays in cash, which earns nothing.';
    return `Sam saves the same amount. ${value} of it goes to the TFSA while there is room, the rest stays in cash, and none goes to the RRSP.`;
  },
  car: (value) => `The ${value} comes out of Sam's cash, which is what the chart shows. The TFSA and RRSP don't change.`,
  bonus: (value) =>
    `The ${value} is new money. It goes into the RRSP and grows there, but it also fills the RRSP sooner. After that, savings meant for the RRSP stay in cash, so cash ends up higher too.`,
  returns,
  'ten-years': (value) =>
    value === usual ? "This is Sam's current plan. The chart shows where the money sits." : returns(value),
  S7: () => 'Spending stays the same, so Sam saves the whole raise.',
  C7: () => 'Pay and spending both go up in July. The raise is slightly bigger, so Sam saves a little more each month.',
  F1: () => 'This follows the $500 TFSA question. Both plans now grow by 7% a year.',
};

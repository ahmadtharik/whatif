import type { Snapshot } from '@/core/types';

/** Made up. The same fictional figures as the Investment Planner's demo account. */
export const sam: Snapshot = {
  asOf: '2027-01-15',
  monthlyIncome: 6500,
  monthlyExpenses: 5000,
  emergencyFund: 12000,
  emergencyTarget: 15000,
  accountAllocation: { TFSA: 0.6, RRSP: 0.3, CASH: 0.1 },
  rooms: { TFSA: 22600, RRSP: 18300 },
  balances: { TFSA: 18900, RRSP: 10920 },
};

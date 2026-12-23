import { describe, expect, it } from 'vitest';
import { formatDollars, formatMonth, formatPercent, formatPeriod } from '@/core/format';
import { sam } from '@/snapshot/sam';

describe('formatDollars', () => {
  it('leaves out cents on whole dollars', () => {
    expect(formatDollars(0)).toBe('$0');
    expect(formatDollars(500)).toBe('$500');
    expect(formatDollars(15000)).toBe('$15,000');
    expect(formatDollars(10_000_000)).toBe('$10,000,000');
  });
  it('shows two decimals otherwise', () => {
    expect(formatDollars(7000.5)).toBe('$7,000.50');
    expect(formatDollars(0.05)).toBe('$0.05');
    expect(formatDollars(1234.567)).toBe('$1,234.57');
  });
  it('treats an amount that rounds to whole dollars as whole', () => {
    expect(formatDollars(7000.001)).toBe('$7,000');
  });
  it('shows a minus sign on negatives', () => {
    expect(formatDollars(-250)).toBe('-$250');
  });
});

describe('formatPercent', () => {
  it('has at most two decimals', () => {
    expect(formatPercent(0.06)).toBe('6%');
    expect(formatPercent(0.075)).toBe('7.5%');
    expect(formatPercent(0.12345)).toBe('12.35%');
    expect(formatPercent(1)).toBe('100%');
    expect(formatPercent(-0.05)).toBe('-5%');
  });
});

describe('formatMonth', () => {
  it('names the calendar month counted from asOf, in UTC', () => {
    expect(formatMonth(sam, 0)).toBe('January 2027');
    expect(formatMonth(sam, 1)).toBe('February 2027');
    expect(formatMonth(sam, 12)).toBe('January 2028');
    expect(formatMonth(sam, 360)).toBe('January 2057');
    expect(formatMonth({ ...sam, asOf: '2027-12-31' }, 1)).toBe('January 2028');
  });
});

describe('formatPeriod', () => {
  it('uses years for multiples of 12 and months otherwise, singular for 1', () => {
    expect(formatPeriod(1)).toBe('1 month');
    expect(formatPeriod(18)).toBe('18 months');
    expect(formatPeriod(12)).toBe('1 year');
    expect(formatPeriod(60)).toBe('5 years');
    expect(formatPeriod(360)).toBe('30 years');
  });
});

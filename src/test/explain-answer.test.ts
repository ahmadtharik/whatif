import { describe, expect, it } from 'vitest';
import { checkExplanation, explainAnswer, fillBlanks } from '@/agent/explain';
import { EXPLAIN_PROMPT, explainSchema } from '@/agent/explainPrompt';
import type { ModelAdapter, ModelRequest } from '@/agent/model';
import { compare } from '@/core/compare';
import { describeQuery } from '@/core/describe';
import { explanationFacts, type ExplanationFact } from '@/core/explain';
import { formatDollars } from '@/core/format';
import { parseQuery } from '@/core/query';
import type { Query, Snapshot } from '@/core/types';
import { sam } from '@/snapshot/sam';

const FACTS: ExplanationFact[] = [
  { name: 'tfsaFull', means: 'm', value: 'November 2028' },
  { name: 'total', means: 't', value: '$157,126' },
];
const check = (text: unknown, typed = '') => checkExplanation(text, FACTS, typed);

/** A model that records every request and answers from a list. An Error in the list is thrown. */
function spy(...replies: unknown[]): ModelAdapter & { seen: ModelRequest[] } {
  const seen: ModelRequest[] = [];
  return {
    name: 'spy',
    seen,
    async complete(request) {
      seen.push(request);
      const reply = replies.length > 0 ? replies.shift() : new Error('No more replies');
      if (reply instanceof Error) throw reply;
      return reply;
    },
  };
}

function query(input: unknown): Query {
  const parsed = parseQuery(input, sam);
  if (!parsed.ok) throw new Error('bad test query');
  return parsed.query;
}
const EXTRA = query({ changes: [{ kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500 }], chart: { type: 'lines', metric: 'total' } });
const explain = (model: ModelAdapter, question = 'Add 500?', q = EXTRA) =>
  explainAnswer({ question, query: q, snapshot: sam, model });

describe('checkExplanation: blanks', () => {
  it('accepts a known blank, and the same blank twice', () => {
    expect(check('It fills in {tfsaFull}.')).toEqual([]);
    expect(check('It fills in {tfsaFull}, yes {tfsaFull}.')).toEqual([]);
  });

  it('refuses a blank that is not in the facts, and names it', () => {
    expect(check('It fills in {rrspFull}.')).toEqual(['Take out "{rrspFull}": it is not a name in "facts".']);
  });

  it('refuses an empty blank', () => {
    expect(check('It fills in {}.')).toHaveLength(1);
  });

  it.each(['A { brace.', 'A } brace.', 'Nested {{total}}.'])('refuses a stray brace: %s', (text) => {
    expect(check(text).some((error) => error.includes('stray brace'))).toBe(true);
  });
});

describe('checkExplanation: numbers', () => {
  it('refuses a digit that is not typed, and says to take it out', () => {
    expect(check('It is $99.')).toEqual(['Take out the number "99": it is not in the question or the reading.']);
  });

  it('accepts a typed number written with or without commas', () => {
    expect(check('Your $1,650 rent.', 'from 1400 to 1650')).toEqual([]);
    expect(check('Your $1650 rent.', 'to $1,650')).toEqual([]);
  });

  it('reads a decimal as one number', () => {
    expect(check('Rate 6.5%.', '6% for 5 years')).toHaveLength(1);
    expect(check('Rate 6.5%.', 'at 6.5%')).toEqual([]);
  });

  it('refuses each number word that is not typed', () => {
    expect(check('You get five hundred.', '$500')).toHaveLength(2);
    expect(check('You get thousands.')).toHaveLength(1);
  });

  it.each([
    ['two', 2], ['three', 3], ['four', 4], ['five', 5], ['six', 6], ['seven', 7], ['eight', 8], ['nine', 9],
    ['ten', 10], ['eleven', 11], ['twelve', 12], ['thirteen', 13], ['fourteen', 14], ['fifteen', 15],
    ['sixteen', 16], ['seventeen', 17], ['eighteen', 18], ['nineteen', 19], ['twenty', 20], ['thirty', 30],
    ['forty', 40], ['fifty', 50], ['sixty', 60], ['seventy', 70], ['eighty', 80], ['ninety', 90],
    ['hundred', 100], ['thousand', 1000], ['million', 1_000_000],
  ])('refuses "%s" unless %d is typed', (word, value) => {
    expect(check(`Over ${word} years.`)).toHaveLength(1);
    expect(check(`Over ${word} years.`, `for ${value} years`)).toEqual([]);
    expect(check(`Over ${word} years.`, `for ${value + 1} years`)).toHaveLength(1);
  });

  it.each(['half', 'halves', 'third', 'quarter', 'dozen', 'double', 'twice', 'triple', 'doubled'])('refuses "%s"', (word) => {
    expect(check(`It is ${word} as much.`)).toHaveLength(1);
  });

  it('allows "one"', () => {
    expect(check('It grows in one account.')).toEqual([]);
  });

  it('allows a number word whose value is typed, or the same word typed', () => {
    expect(check('Over five years.', '5 years')).toEqual([]);
    expect(check('A dozen times.', 'a dozen times')).toEqual([]);
  });

  it('allows "half" only when the typed text says 50%', () => {
    expect(check('Sending half there.', 'Split 50% TFSA / 50% RRSP')).toEqual([]);
    expect(check('Sending half there.', 'Split 50.0% TFSA')).toEqual([]);
    expect(check('Sending half there.', 'Split 50 % TFSA')).toEqual([]);
    expect(check('In two halves.', 'two ways, 50% each')).toEqual([]);
    expect(check('Sending half there.', 'Split 60% TFSA')).toHaveLength(1);
    expect(check('Sending half there.', 'Spend $50 less')).toHaveLength(1);
  });

  it('allows "two accounts" and "two plans", but not "two" alone', () => {
    expect(check('The two accounts and the two plans.')).toEqual([]);
    expect(check('Two accounts grow. Two plans differ.')).toEqual([]);
    expect(check('The two of them.')).toHaveLength(1);
  });
});

describe('checkExplanation: months, advice and length', () => {
  it.each([
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ])('refuses the month "%s" when it is not typed', (month) => {
    expect(check(`It fills in ${month}.`)).toHaveLength(1);
    expect(check(`It fills in ${month}.`, `in ${month.toLowerCase()}`)).toEqual([]);
  });

  it('counts a month only with a capital, and matches the typed text in any case', () => {
    expect(check('It may grow.')).toEqual([]);
    expect(check('Less from March.', 'rent goes up in march')).toEqual([]);
  });

  it.each([
    'should', 'recommend', 'suggest', 'advise', 'better', 'worse', 'best', 'worst',
    'recommended', 'suggests', 'advisable',
  ])('refuses the advice word "%s"', (word) => {
    expect(check(`It is the ${word} plan.`)).toHaveLength(1);
  });

  it('refuses an advice word with a capital', () => {
    expect(check('Should you wait?')).toHaveLength(1);
    expect(check('Better not.')).toHaveLength(1);
  });

  it('refuses no text and more than 500 characters', () => {
    expect(check('   ')).toHaveLength(1);
    expect(check(null)).toHaveLength(1);
    expect(check(5)).toHaveLength(1);
    expect(check('a'.repeat(500))).toEqual([]);
    expect(check('a'.repeat(501))).toHaveLength(1);
  });
});

describe('checkExplanation: edges of the patterns', () => {
  it.each([
    ['a month inside a word', 'Maybe the PreMay plan.', ''],
    ['an advice word inside a word', 'Your shoulders and the Norbest fund.', ''],
    ['a number word inside a word', 'Over seventytwo accounts.', ''],
    ['two accounts over a line break', 'The two\n accounts grow.', ''],
    ['a number with several commas', 'You have $1,000,000.', '1000000'],
    ['a capital number word that is typed as digits', 'Five years on.', '5 years'],
    ['the same form of a word typed', 'Dozens of times.', 'dozens of times'],
    ['another form of a word typed', 'Dozens of times.', 'a dozen times'],
    ['500 characters with spaces around them', ` ${'a'.repeat(500)} `, ''],
  ])('accepts %s', (_, text, typed) => {
    expect(check(text, typed)).toEqual([]);
  });

  it.each([
    ['"half" when the typed percent only ends in 50%', 'Sending half there.', 'Split 150% TFSA'],
    ['"two" before a word that only starts with plans', 'The two planshapes.', ''],
    ['a capital "Half"', 'Half goes there.', ''],
  ])('refuses %s', (_, text, typed) => {
    expect(check(text, typed)).toHaveLength(1);
  });

  it('does not join the text on both sides of a blank', () => {
    expect(check('It is 1{total}2.', '12')).toHaveLength(2);
  });

  it.each(['{x} and {x}.', '$99 and $99.', 'ten or ten.', 'June and June.', 'better, Better.'])('names a repeated problem once: %s', (text) => {
    expect(check(text)).toHaveLength(1);
  });
});

describe('fillBlanks', () => {
  it('leaves a name that is not in the facts as it is', () => {
    expect(fillBlanks('In {rrspFull}.', FACTS)).toBe('In {rrspFull}.');
  });

  it('fills every blank, including one used twice', () => {
    expect(fillBlanks('In {tfsaFull}, {total}, {total}.', FACTS)).toBe('In November 2028, $157,126, $157,126.');
  });
});

describe('explainAnswer', () => {
  it('returns the filled text and the trimmed template after one try', async () => {
    const model = spy({ text: ' Room ends in {tfsaFull}, so you end with {difference}. ' });
    const { result, attempts } = await explain(model);
    expect(result).toEqual({
      kind: 'text',
      text: 'Room ends in November 2028, so you end with $2,127 more than the current plan.',
      template: 'Room ends in {tfsaFull}, so you end with {difference}.',
    });
    expect(attempts).toHaveLength(1);
    expect(model.seen[0].system).toBe(EXPLAIN_PROMPT);
    expect(model.seen[0].schema).toBe(explainSchema);
  });

  it('gives a refused reply exactly one more try, with the errors', async () => {
    const model = spy({ text: 'You get $99.' }, { text: 'It fills in {tfsaFull}.' });
    const { result, attempts } = await explain(model);
    expect(result).toMatchObject({ kind: 'text', text: 'It fills in November 2028.' });
    expect(attempts.map((a) => a.errors.length)).toEqual([1, 0]);
    expect(JSON.parse(model.seen[0].prompt).errors).toBeUndefined();
    expect(JSON.parse(model.seen[1].prompt).errors).toEqual(attempts[0].errors);
  });

  it('returns none after a second refusal, without a third try', async () => {
    const model = spy({ text: '$99' }, { text: '$98' }, { text: 'fine' });
    const { result, attempts } = await explain(model);
    expect(result).toEqual({ kind: 'none' });
    expect(attempts).toHaveLength(2);
    expect(model.seen).toHaveLength(2);
  });

  it('gives a model that throws no second try', async () => {
    const model = spy(new Error('down'), { text: 'fine' });
    const { result, attempts } = await explain(model);
    expect(result).toEqual({ kind: 'none' });
    expect(attempts).toEqual([{ reply: undefined, errors: ['down'] }]);
    expect(model.seen).toHaveLength(1);
  });

  it.each([null, undefined, 'text', 42, [], { text: 5 }, { other: 'x' }])('never throws for the reply %j', async (reply) => {
    const { result } = await explain(spy(reply, reply));
    expect(result).toEqual({ kind: 'none' });
  });

  it('never throws when the calculator cannot run', async () => {
    const model = spy({ text: 'fine' });
    const { result, attempts } = await explainAnswer({ question: 'x', query: EXTRA, snapshot: null as unknown as Snapshot, model });
    expect(result).toEqual({ kind: 'none' });
    expect(attempts).toHaveLength(1);
    expect(model.seen).toHaveLength(0);
  });

  it('sends the question, the reading and each fact as only its name and meaning', async () => {
    const model = spy({ text: 'Fine.' });
    await explain(model);
    const prompt = JSON.parse(model.seen[0].prompt);
    expect(Object.keys(prompt)).toEqual(['question', 'reading', 'facts']);
    expect(prompt.reading).toBe('Extra $500 a month to TFSA, 5 years, 6% return');
    for (const fact of prompt.facts) expect(Object.keys(fact)).toEqual(['name', 'means']);
  });

  it.each([
    ['Add 500?', EXTRA],
    ['Rent up in March?', query({ changes: [{ kind: 'expenses', amount: { by: 300 }, from: 3 }], chart: { type: 'lines', metric: 'cash' } })],
    ['Nothing?', query({ changes: [], chart: { type: 'bars' } })],
  ])('sends no value, amount or month from the results or snapshot: %s', async (question, q) => {
    const model = spy({ text: 'Fine.' }, { text: 'Fine.' });
    await explain(model, question, q);
    const sent = model.seen[0].prompt;
    const typed = `${question}\n${describeQuery(q, sam)}`;
    const comparison = compare(sam, q);
    const last = comparison.changed.months[comparison.changed.months.length - 1];
    const amounts = [last.total, last.cash, last.balances.TFSA, last.balances.RRSP, sam.emergencyFund, sam.monthlyExpenses, sam.rooms.TFSA, sam.balances.TFSA, sam.balances.RRSP]
      .map((n) => formatDollars(Math.round(n)).slice(1));
    const values = explanationFacts(sam, q, comparison).map((fact) => fact.value);
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    for (const secret of [...values, ...amounts, ...months]) {
      if (!typed.includes(secret)) expect(sent).not.toContain(secret);
    }
  });
});

describe('explainAnswer: what counts as typed', () => {
  it('accepts a number from the question and one from the reading', async () => {
    const { result } = await explain(spy({ text: 'All 7 of them, over 5 years.' }), 'Add 500 to all 7?');
    expect(result.kind).toBe('text');
    const { attempts } = await explain(spy({ text: 'All 8 of them.' }, { text: 'Fine.' }), 'Add 500 to all 7?');
    expect(attempts[0].errors).toHaveLength(1);
  });
});

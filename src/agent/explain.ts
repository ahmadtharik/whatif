import { compare } from '../core/compare.ts';
import { describeQuery } from '../core/describe.ts';
import { explanationFacts, type ExplanationFact } from '../core/explain.ts';
import type { Query, Snapshot } from '../core/types.ts';
import { EXPLAIN_PROMPT, explainSchema } from './explainPrompt.ts';
import type { ModelAdapter } from './model.ts';

/** `template` is the checked reply with its blanks, as the model wrote it. `text` has the blanks filled in. */
export type ExplainResult = { kind: 'text'; text: string; template: string } | { kind: 'none' };

export interface ExplainAttempt {
  reply: unknown;
  errors: string[];
}

export interface ExplainInput {
  question: string;
  query: Query;
  snapshot: Snapshot;
  model: ModelAdapter;
}

const MAX_TEXT = 500;
const BLANK = /\{([^{}]*)\}/g;
const MONTHS = /\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/g;
const ADVICE = /\b(should|recommend\w*|suggest\w*|advis\w*|better|worse|best|worst)\b/gi;
/** Number words with their value, so "five" passes when the question or reading has a 5. */
const VALUED: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  hundred: 100, thousand: 1000, million: 1_000_000,
};
/** Words that hold a number but pass only when the visitor typed the same word. */
const OTHER_NUMBER_WORDS = ['half', 'halves', 'third', 'quarter', 'dozen', 'double', 'twice', 'triple'];

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Every number in a text, without "$" or commas, so "$1,400" and "1400" are the same. */
function numbersIn(text: string): { raw: string; value: number }[] {
  return (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((raw) => ({ raw, value: Number(raw.replaceAll(',', '')) }));
}

const wordsIn = (text: string) => (text.match(/[A-Za-z]+/g) ?? []).map((word) => word.toLowerCase());

/** The number word a word is a form of ("thousands", "doubled"), or undefined. */
function numberWord(word: string): string | undefined {
  const forms = [word, word.endsWith('s') ? word.slice(0, -1) : '', word.endsWith('ed') ? word.slice(0, -1) : ''];
  return forms.find((form) => Object.hasOwn(VALUED, form) || OTHER_NUMBER_WORDS.includes(form));
}

const unique = (list: string[]) => [...new Set(list)];

/**
 * Checks a reply before any blank is filled in. `typed` is the question and the reading together: a number or
 * month in it may be written. Returns one sentence per problem, each saying what to take out, or none.
 */
export function checkExplanation(template: unknown, facts: ExplanationFact[], typed: string): string[] {
  if (typeof template !== 'string' || template.trim() === '') return ['Write the explanation in "text".'];
  const text = template.trim();
  const errors: string[] = [];
  if (text.length > MAX_TEXT) errors.push(`Make it shorter: at most ${MAX_TEXT} characters.`);

  const names = new Set(facts.map((fact) => fact.name));
  for (const name of unique([...text.matchAll(BLANK)].map((match) => match[1]))) {
    if (name === '') errors.push('Take out "{}": a blank needs a name from "facts".');
    else if (!names.has(name)) errors.push(`Take out "{${name}}": it is not a name in "facts".`);
  }
  const words = text.replace(BLANK, ' ');
  if (/[{}]/.test(words)) errors.push('Take out the stray brace: use braces only around a name from "facts".');

  const allowed = new Set(numbersIn(typed).map((number) => number.value));
  for (const raw of unique(numbersIn(words).filter((number) => !allowed.has(number.value)).map((n) => n.raw))) {
    errors.push(`Take out the number "${raw}": it is not in the question or the reading.`);
  }

  const typedWords = new Set(wordsIn(typed));
  const halfOk = /\b50(?:\.0+)?\s*%/.test(typed);
  const counted = wordsIn(words.replace(/\btwo\s+(accounts|plans)\b/gi, ' '));
  const badWords = counted.filter((word) => {
    const base = numberWord(word);
    if (base === undefined || typedWords.has(word) || typedWords.has(base)) return false;
    if (Object.hasOwn(VALUED, base)) return !allowed.has(VALUED[base]);
    return !(halfOk && (base === 'half' || base === 'halves'));
  });
  for (const word of unique(badWords)) {
    errors.push(`Take out the number word "${word}": it is not in the question or the reading.`);
  }

  const typedLower = typed.toLowerCase();
  for (const month of unique(words.match(MONTHS) ?? [])) {
    if (!typedLower.includes(month.toLowerCase())) {
      errors.push(`Take out "${month}": write no month unless it is in the question or the reading, and use a blank instead.`);
    }
  }

  for (const word of unique((words.match(ADVICE) ?? []).map((found) => found.toLowerCase()))) {
    errors.push(`Take out "${word}": give no advice and do not call a plan better or worse.`);
  }
  return errors;
}

/** Puts each fact's value in place of its blank. A blank may be used more than once. */
export function fillBlanks(template: string, facts: ExplanationFact[]): string {
  return template.replace(BLANK, (blank, name: string) => facts.find((fact) => fact.name === name)?.value ?? blank);
}

/** The prompt, as JSON. Facts go without their values, so no amount or month from the results is sent. */
function buildPrompt(question: string, reading: string, facts: ExplanationFact[], errors?: string[]): string {
  return JSON.stringify({ question, reading, facts: facts.map(({ name, means }) => ({ name, means })), errors });
}

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Runs the calculator, asks the model for a sentence with blanks, checks it and fills in the numbers.
 * A refused reply gets one more try with its errors. A model that throws gets none. Never throws.
 */
export async function explainAnswer(input: ExplainInput): Promise<{ result: ExplainResult; attempts: ExplainAttempt[] }> {
  const attempts: ExplainAttempt[] = [];
  try {
    const { question, query, snapshot, model } = input;
    const facts = explanationFacts(snapshot, query, compare(snapshot, query));
    const reading = describeQuery(query, snapshot);
    const typed = `${question}\n${reading}`;
    let errors: string[] | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      let reply: unknown;
      try {
        const prompt = buildPrompt(question, reading, facts, errors);
        reply = await model.complete({ system: EXPLAIN_PROMPT, prompt, schema: explainSchema });
      } catch (error) {
        attempts.push({ reply: undefined, errors: [errorMessage(error)] });
        return { result: { kind: 'none' }, attempts };
      }
      const template = isObject(reply) ? reply.text : undefined;
      errors = checkExplanation(template, facts, typed);
      attempts.push({ reply, errors });
      if (errors.length === 0 && typeof template === 'string') {
        const trimmed = template.trim();
        return { result: { kind: 'text', text: fillBlanks(trimmed, facts), template: trimmed }, attempts };
      }
    }
  } catch (error) {
    attempts.push({ reply: undefined, errors: [errorMessage(error)] });
  }
  return { result: { kind: 'none' }, attempts };
}

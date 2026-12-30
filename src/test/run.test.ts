import { describe, expect, it } from 'vitest';
import { queryToDraft } from '@/agent/draft';
import { ModelError } from '@/agent/model';
import { askOnce, type EvalModel, runEval, type RunInput, type Try } from '@/evals/run';
import { type EvalQuestion, toQuery } from '@/evals/score';
import { sam } from '@/snapshot/sam';

const Q = (id: string, more: Partial<EvalQuestion> = {}): EvalQuestion => ({
  id,
  group: 'should ask',
  set: 'tuning',
  question: id,
  right: [{ reply: 'ask' }],
  ...more,
});
const ask = () => ({ reply: 'ask', ask: 'How much?' });
const down = (): never => {
  throw new ModelError('unavailable', 'signed out');
};

type Act = (n: number, prompt: Record<string, unknown>) => unknown;
interface Stub extends EvalModel {
  asked: string[];
  prompts: Record<string, unknown>[];
}

function model(name: string, act: Act, version: () => string | undefined = () => `${name}-1`): Stub {
  const stub: Stub = {
    name,
    asked: [],
    prompts: [],
    adapter: {
      name,
      version,
      async complete(request) {
        const prompt = JSON.parse(request.prompt) as Record<string, unknown>;
        stub.prompts.push(prompt);
        stub.asked.push(String(prompt.question));
        return act(stub.asked.length, prompt);
      },
    },
  };
  return stub;
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 1));

async function run(input: Partial<RunInput> & Pick<RunInput, 'questions' | 'models'>) {
  const saved: Try[] = [];
  const result = await runEval({ snapshot: sam, times: 1, atOnce: 1, save: (t) => void saved.push(t), ...input });
  return { result, saved };
}

const three = [Q('X1'), Q('X2'), Q('X3')];
const ids = (tries: Try[]) => tries.map((t) => `${t.model}${t.time}${t.id}`).join(' ');

describe('runEval', () => {
  it('asks every question on every model, and orders tries by model, time and question', async () => {
    const a = model('a', async (n) => {
      await tick();
      if (n === 1) await tick();
      return ask();
    });
    const b = model('b', ask);
    const { result, saved } = await run({ questions: [Q('X1'), Q('X2')], models: [a, b], times: 2, atOnce: 3 });
    expect(result.ok).toBe(true);
    expect(ids(result.tries)).toBe('a1X1 a1X2 a2X1 a2X2 b1X1 b1X2 b2X1 b2X2');
    expect(saved).toHaveLength(8);
    expect(result.tries[0]).toMatchObject({ version: 'a-1', outcome: 'right', chart: null, secondTry: false });
  });

  it('asks no more than atOnce at the same time, and atOnce when there is enough to do', async () => {
    let active = 0;
    let most = 0;
    const m = model('a', async () => {
      most = Math.max(most, ++active);
      await tick();
      active--;
      return ask();
    });
    await run({ questions: [Q('X1'), Q('X2'), Q('X3'), Q('X4'), Q('X5')], models: [m], atOnce: 2 });
    expect(most).toBe(2);
    most = 0;
    await run({ questions: [Q('X1')], models: [m], atOnce: 3 });
    expect(most).toBe(1);
  });

  it('asks 3 at once unless given, and at least 1', async () => {
    let active = 0;
    let most = 0;
    const m = model('a', async () => {
      most = Math.max(most, ++active);
      await tick();
      active--;
      return ask();
    });
    const five = [Q('X1'), Q('X2'), Q('X3'), Q('X4'), Q('X5')];
    await run({ questions: five, models: [m], atOnce: undefined });
    expect(most).toBe(3);
    for (const atOnce of [0, -1, Number.NaN]) {
      most = 0;
      const { result } = await run({ questions: five, models: [m], atOnce });
      expect(most).toBe(1);
      expect(result.tries).toHaveLength(5);
    }
  });

  it('does not repeat a try that was not reached once the run has stopped', async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    let downs = 0;
    const m = model('a', async (_, prompt) => {
      if (prompt.question === 'X1') await gate;
      else if (++downs === 2) setTimeout(release, 1);
      return down();
    });
    const { result } = await run({ questions: three, models: [m], atOnce: 2 });
    expect(result).toMatchObject({ ok: false, reason: 'signed out' });
    expect(m.asked.filter((q) => q === 'X1')).toHaveLength(1);
  });

  it('repeats a try once when the model is not reached, and counts only the try that worked', async () => {
    let clock = 0;
    const m = model('a', (n) => (n === 2 ? down() : ask()));
    const { result } = await run({ questions: three, models: [m], now: () => (clock += 10) });
    expect(result.ok).toBe(true);
    expect(result.tries).toHaveLength(3);
    expect(m.asked).toEqual(['X1', 'X2', 'X2', 'X3']);
    expect(result.tries.map((t) => t.ms)).toEqual([10, 10, 10]);
  });

  it('leaves the time of a try that was not reached out of the time it records', async () => {
    let clock = 0;
    const slowThenFast = model('m', (n) => {
      clock += n === 1 ? 5000 : 200;
      return n === 1 ? down() : ask();
    });
    const { result } = await run({ questions: [Q('X1')], models: [slowThenFast], now: () => clock });
    expect(result.tries.map((t) => t.ms)).toEqual([200]);
  });

  it('stops without a score when the model is not reached twice', async () => {
    const m = model('a', (n) => (n > 1 ? down() : ask()));
    const { result, saved } = await run({ questions: three, models: [m] });
    expect(result).toMatchObject({ ok: false, reason: 'signed out' });
    expect(result.tries).toHaveLength(1);
    expect(saved).toHaveLength(1);
    expect(m.asked).toEqual(['X1', 'X2', 'X2']);
  });

  it('counts a plain Error as not reached, and a timeout or unusable reply as failed', async () => {
    const plain = model('a', () => {
      throw new Error('no claude');
    });
    expect((await run({ questions: three, models: [plain] })).result).toMatchObject({ ok: false, reason: 'no claude' });

    const m = model('a', (n) => {
      if (n === 1) throw new ModelError('timeout', 'slow');
      if (n === 2) throw new ModelError('unusable', 'bad');
      return n === 3 ? { reply: 'what' } : ask();
    });
    const { result } = await run({ questions: three, models: [m] });
    expect(result.ok).toBe(true);
    expect(result.tries.map((t) => `${t.id}:${t.outcome}:${t.secondTry}`)).toEqual([
      'X1:failed:false',
      'X2:failed:false',
      'X3:right:true',
    ]);
  });

  it('saves the tries still being asked when the run stops, and starts no new one', async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    let downs = 0;
    const m = model('a', async (_, prompt) => {
      if (prompt.question === 'X1') {
        await gate;
        return ask();
      }
      if (++downs === 2) setTimeout(release, 1);
      return down();
    });
    const { result, saved } = await run({ questions: three, models: [m], atOnce: 2 });
    expect(result).toMatchObject({ ok: false, reason: 'signed out' });
    expect(saved.map((t) => t.id)).toEqual(['X1']);
    expect(result.tries.map((t) => t.id)).toEqual(['X1']);
    expect(m.asked).not.toContain('X3');
  });

  it('continues from saved tries, with none, some and all done', async () => {
    const first = await run({ questions: three, models: [model('a', ask)] });
    const all = first.saved;

    for (const [saved, expected] of [
      [[], ['X1', 'X2', 'X3']],
      [all.slice(0, 1), ['X2', 'X3']],
      [all, []],
    ] as const) {
      const m = model('a', ask);
      const copy = structuredClone(saved);
      const { result, saved: added } = await run({ questions: three, models: [m], saved: [...saved] });
      expect(result.ok).toBe(true);
      expect(result.tries.map((t) => t.id)).toEqual(['X1', 'X2', 'X3']);
      expect(m.asked).toEqual(expected);
      expect(added.map((t) => t.id)).toEqual(expected);
      expect(saved).toEqual(copy);
    }
  });

  it('stops when the version changes during a run, and does not save that try', async () => {
    let n = 0;
    const m = model('a', ask, () => (++n > 2 ? 'a-2' : 'a-1'));
    const { result, saved } = await run({ questions: [...three, Q('X4')], models: [m] });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.reason.includes('a-1') && result.reason.includes('a-2')).toBe(true);
    expect(saved).toHaveLength(2);
    expect(m.asked).toHaveLength(3);
  });

  it('stops when the version differs from the saved tries', async () => {
    const first = await run({ questions: three.slice(0, 1), models: [model('a', ask)] });
    const m = model('a', ask, () => undefined);
    const { result, saved } = await run({ questions: three, models: [m], saved: first.saved });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.reason.includes('a-1') && result.reason.includes('unknown')).toBe(true);
    expect(saved).toHaveLength(0);
    expect(result.tries.map((t) => t.id)).toEqual(['X1']);
  });

  it('never throws because of a model, and changes no argument', async () => {
    const m = model('a', () => {
      throw 'not an error';
    }, () => {
      throw new Error('no version');
    });
    const questions = [Q('X1')];
    const copy = structuredClone(questions);
    const { result } = await run({ questions, models: [m] });
    expect(result).toMatchObject({ ok: false, reason: 'not an error' });
    expect(questions).toEqual(copy);

    const odd = model('a', () => null, () => {
      throw new Error('no version');
    });
    const second = await run({ questions, models: [odd] });
    expect(second.result.tries[0]).toMatchObject({ version: 'unknown', outcome: 'failed', secondTry: true });
  });
});

describe('askOnce', () => {
  it('asks a follow-up with its earlier question and query, and a reply with its pending question', async () => {
    const draft = { changes: [{ kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500 }], chart: { type: 'lines', metric: 'total' } };
    const m = model('a', ask);
    const earlier = { question: 'Put 500 in my TFSA', draft };
    expect(await askOnce(Q('F1', { earlier }), m, sam)).toMatchObject({ result: { kind: 'ask' }, secondTry: false });
    expect(m.prompts[0].earlier).toEqual({ question: earlier.question, draft: queryToDraft(toQuery(draft, sam), sam) });

    const pending = { question: 'What if I save more?', ask: 'How much more?' };
    await askOnce(Q('500 a month', { pending }), m, sam);
    expect(m.prompts[1].pending).toEqual(pending);
  });

  it('gives the message when the model is not reached', async () => {
    expect(await askOnce(Q('X1'), model('a', down), sam)).toEqual({ unavailable: 'signed out' });
  });
});

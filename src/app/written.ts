import { fillBlanks } from '@/agent/explain';
import { compare } from '@/core/compare';
import { explanationFacts } from '@/core/explain';
import { parseQuery } from '@/core/query';
import type { Snapshot } from '@/core/types';
import type { Explanation } from '@/panel/answer';
import type { Question } from '@/panel/types';

/**
 * Explanations of the prepared questions, for when no model is on. Claude Sonnet 5.5 wrote them on Dec 29, 2026,
 * and each was read by hand. The words are never edited: a wrong one is replaced by asking again.
 */
export const WRITTEN: Record<string, string> = {
  'extra-tfsa':
    'The extra contributions are paid from cash and move into the TFSA, where they grow at {return} a year, while cash earns nothing. That is why your total of {total} is {difference}. The TFSA also runs out of room in {tfsaFull}, before {tfsaFullCurrent} in the current plan.',
  'four-days':
    "With 4 days a week, your income drops, so less is left after spending each month to split between TFSA, RRSP and cash. Because less flows in, cash no longer reaches the emergency target and the accounts don't fill their room.",
  rent:
    'Higher rent leaves less of your income each month to split between accounts and cash. Cash then fills its emergency target later, in {targetReached} instead of {targetReachedCurrent}, and the RRSP fills later too, in {rrspFull}.',
  'all-tfsa':
    "With everything going to the TFSA, its room fills up, and money that doesn't fit stays in cash, which earns nothing. That leaves {cashEnd} in cash at the end, and less money growing at {return}. The TFSA ran out of room in {tfsaFull}.",
  car:
    'The car is paid from cash, not from your TFSA or RRSP, so those grow exactly as before and the whole difference sits in cash. Cash earns nothing, so no growth is lost, and it dips below zero in {cashBelowZero}. That pushes the emergency target back to {targetReached}.',
  bonus:
    'The $5,000 bonus lands in cash and then moves straight into your RRSP, where it grows at {return} a year, so the RRSP holds more by the end. That extra money also uses up RRSP room sooner, so it fills in {rrspFull} instead of {rrspFullCurrent}.',
  returns:
    "Your TFSA and RRSP grow by the yearly return, so a {return} return instead of {returnCurrent} adds less growth each month, which leaves the total at {total}. Contributions and cash don't depend on the return, so the months accounts fill up and cash stay the same.",
  'ten-years':
    'Each month, what is left after spending is split between TFSA, RRSP and cash, and the TFSA and RRSP grow by {return} a year. Cash first fills to the emergency target in {targetReached}. The RRSP runs out of room in {rrspFull}, and the TFSA in {tfsaFull}.',
};

/** The saved explanation at the question's starting settings, with its blanks filled in, or undefined. */
export function writtenFor(question: Question, snapshot: Snapshot): Explanation | undefined {
  const template = Object.hasOwn(WRITTEN, question.id) ? WRITTEN[question.id] : undefined;
  if (template === undefined) return undefined;
  const parsed = parseQuery(question.toQuery(question.slider.value), snapshot);
  if (!parsed.ok) return undefined;
  const facts = explanationFacts(snapshot, parsed.query, compare(snapshot, parsed.query));
  return { kind: 'text', text: fillBlanks(template, facts), template };
}

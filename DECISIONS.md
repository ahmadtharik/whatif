# Decisions

Main choices, what else was possible, and why. Newest last.

## Next.js and TypeScript (Dec 22, 2026)

The same stack as the Investment Planner, so the chat panel can move there later. Plain TypeScript with no dependencies was the other option, but the panel would have needed a rewrite.

## The model writes one query, code does the math (Dec 22, 2026)

The other option was letting the model call several calculation tools. One structured query is easier to show, correct and score.

## The calculator never rounds (Dec 22, 2026)

It keeps full precision and the page rounds for display, as the planner does. Yes-or-no checks, such as "is cash below zero", allow half a cent so tiny floating-point errors do not count.

## Month 0 counts for "first month" results (Dec 22, 2026)

If the emergency target is already met at the start, the answer is month 0, not month 1.

## An extra contribution is still paid when the surplus is negative (Dec 22, 2026)

The rules in HANDOFF.md say a negative surplus contributes nothing, then say extra contributions are paid from cash. We read the first rule as covering only the regular split. Cash can go below zero, and the result says when.

## Charts wait for M2 (Dec 22, 2026)

Recharts, the planner's chart library, is not installed until something uses it.

## Version 1 leaves out tax, RRSP refunds, inflation and currency conversion (Dec 22, 2026)

Each one adds rules that are easy to get wrong, and the comparison between two plans is still useful without them. The page says they are left out.

## The public demo uses prepared questions only (Dec 22, 2026)

The other option was live questions through a free model tier. Free limits change and can run out, which would break the demo. Prepared questions cost nothing and still use the real calculator.

## Claude through Ahmad's plan is the model (Dec 22, 2026)

The other option was a local model plus a free online one. One provider is less to build and test, and it adds no cost. The model interface allows others later.

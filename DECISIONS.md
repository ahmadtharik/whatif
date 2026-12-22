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

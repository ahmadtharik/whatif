# Build handoff: WhatIf

Written Dec 22, 2026, for a coding agent working with Ahmad. You have no prior context, so read all of this before writing code. Ahmad said to start M0 on Dec 22, 2026.

## 1. What we are building

**Ask a money question in plain English and get real numbers, with an interactive chart built for that question.** The numbers come from code, never from the model guessing.

It is a chat panel. You ask:

> What if I put an extra $500 a month into my TFSA?

WhatIf then:

1. Turns the question into a small structured query: what changes, over how long, and what to show.
2. Shows that reading in one line ("Extra $500 a month to TFSA, 5 years, 6% return") so you can correct it.
3. Runs your current plan and the changed plan through tested code.
4. Draws a chart chosen for that question, with both versions on it.
5. Explains the result in a few sentences. Code checks every number in the text.

You can follow up: "and at 4%?"

**It is built to move into the Investment Planner.** WhatIf starts as its own app on made-up data. Later the same chat panel goes into Ahmad's Investment Planner and reads the signed-in user's plan. Section 4 is what makes that a small step instead of a rewrite.

## 2. Where this scope comes from

| Source | What it says |
|---|---|
| Earlier design notes (Nov 2026) | Plain-English money questions, real numbers from code, an interactive chart per question, Next.js and TypeScript, accuracy by model, a live demo, a 60-second video, built by Foreman |
| Foreman handoff (Nov 2026) | M0 by hand: scaffold, calculation core with unit tests, sample persona. M1 onward through Foreman. Ahmad reviews the test set. No paid API use |
| Ahmad, Dec 22, 2026 | Start standalone, with integration into the Investment Planner in mind |
| Original WhatIf handoff (Nov 14, 2026) | Next.js and TypeScript, its own calculation core on made-up data, a fixed set of chart components, a trace of what ran, a slider on charts, a plain-text fallback, about 50 test questions |
| Proposed here | The query and chart design, the calculator rules, the milestones, and how the live demo works |

The original handoff was found and compared on Dec 22, 2026. A copy is on Ahmad's computer in `private/`, which git ignores. Never commit it or quote it in this repo. Where the two differ, this document wins:

- **The model writes one structured query.** The original had it call calculation tools. One query is easier to check, correct and score.
- **Quotes, holdings and currency conversion are left out of v1.** They can come later.
- **Kept from the original, for later milestones:** a slider that re-runs the calculator in the browser (M2), a trace of the query and results behind each answer (M3), a logged plain-text fallback when model output is invalid (M3), and the draft test questions (M5).

## 3. What it is not

- **Not financial advice.** It compares scenarios from stated assumptions. It never recommends a product or tells the user what to buy or sell. It declines those questions and says why.
- **Not a second Investment Planner.** No accounts, holdings screens, quotes or contribution records. The planner already has those.
- **Not a general chatbot.** Anything outside money scenarios gets a short, polite refusal.
- v1 leaves out income tax, RRSP refunds, inflation and currency conversion. Say so wherever results are shown.

## 4. Built for the integration

The Investment Planner is in `../investment-tracking`: Next.js 16, React 19, TypeScript, Tailwind 4, Recharts, Vitest and Supabase. WhatIf uses the same stack, without Supabase.

| Part | Job | Rule |
|---|---|---|
| `src/core/` | Calculator, queries, chart data | Pure TypeScript. No React, Next.js, network, clock or storage |
| `src/agent/` | Question to query, result to explanation | Talks to a model only through one `ModelAdapter` interface |
| `src/panel/` | The chat panel and charts | One React component. Gets the snapshot and an `ask` function as props. Never loads data itself |
| `src/snapshot/` | Turns a data source into a `Snapshot` | The only part that knows where data comes from |
| `src/app/` | The standalone site | Thin: wires the parts together |

**The snapshot is the contract between the two apps.** Its names and units match the planner's `PlanInput` in `src/lib/engine/types.ts`, so the planner's adapter is a short mapping:

```ts
interface Snapshot {
  asOf: string;                 // YYYY-MM-DD
  monthlyIncome: number;        // take-home, CAD
  monthlyExpenses: number;
  emergencyFund: number;        // treated as the cash balance
  emergencyTarget: number;
  accountAllocation: { TFSA: number; RRSP: number; CASH: number }; // fractions, sum to 1
  rooms: { TFSA: number; RRSP: number };       // contribution room left
  balances: { TFSA: number; RRSP: number };    // current value in CAD
}
```

`balances` is the one field `PlanInput` lacks. The planner can work it out from its holdings.

- The snapshot has no name, email, user id or account number, so none can reach the model.
- Follow the planner's conventions: dollars as numbers, rates as fractions, month 0 = now, round only for display.
- Do not import from the planner or change its code. When a formula matches one of its own, test for the same answer.

## 5. The calculator

**Assumptions**, always shown with the result and changeable in a question:

- Investment return: 6% a year by default. Cash earns 0%.
- New TFSA room each January: $7,000 by default. This is a planning assumption, not a prediction. In M1, look up the official CRA limit and record the figure, source and date beside the default. Do not write it from memory. No RRSP room is ever added, as in the planner.
- Horizon: 5 years by default, 30 at most.

**Each month, in this order:**

1. If the calendar month is January, add the yearly TFSA room.
2. Grow TFSA and RRSP: `balance x (1 + annual return / 12)`.
3. Surplus = income - expenses. If it is positive, split it by the account allocation. If it is negative, contribute nothing and take the shortfall from cash.
4. Add any extra contribution from the scenario. It is paid from cash.
5. Cap each account's contribution at its remaining room. Whatever does not fit stays in cash. Never move it to another account silently.
6. Take one-off costs out of cash.

If cash goes below zero, keep calculating and report the first month it happened. Never sell investments to cover it.

**Changes a query can contain (v1).** Months count from 1.

| Change | Example |
|---|---|
| Income, new amount or percent, from a month | "What if I go to 4 days a week in July?" |
| Expenses, new amount or percent, from a month | "What if rent goes up $300?" |
| Account split | "What if I put it all in my TFSA?" |
| Extra monthly contribution to an account | "What if I add $500 a month to my TFSA?" |
| One-off cost or income | "What if I buy a $15,000 car next year?" |
| One-time contribution to an account | "What if I put my $5,000 bonus in my RRSP?" |
| Assumptions: return, yearly TFSA room | "What if returns are 4%?" |

**Results:** monthly balances, contributions and room for each account, total, the first month each account runs out of room, the first month cash is below zero, and the month the emergency target is reached.

**Charts.** The model picks from a fixed list of chart types and which results to show. Code fills in the data. The model never writes chart code or data points. v1 types: line comparison (current and changed plan), stacked accounts over time, bar comparison at the end date, and room remaining. Charts have hover values, a horizon control, and a table view for accessibility.

## 6. Sample persona and worked examples

Sam is made up. The figures are the same fictional ones the planner's demo account uses, so the two apps can be compared.

Sam takes home $6,500 a month and spends $5,000. The emergency fund is $12,000 with a $15,000 target. The surplus goes 60% to TFSA, 30% to RRSP and 10% to cash. Room left: TFSA $22,600, RRSP $18,300. Balances: TFSA $18,900, RRSP $10,920. Use `asOf` 2027-01-15, so month 1 is February and month 12 is the next January.

These came from a separate throwaway script that follows section 5. Use them as test cases, to the cent. If the calculator disagrees, find out which one is wrong; do not just change the expected number.

| Case | Month | TFSA | RRSP | Cash | Total | TFSA room | RRSP room |
|---|---|---|---|---|---|---|---|
| Current plan | 1 | 19,894.50 | 11,424.60 | 12,150.00 | 43,469.10 | 21,700.00 | 17,850.00 |
| Current plan | 12 | 31,167.72 | 17,144.52 | 13,800.00 | 62,112.24 | 18,800.00 | 12,900.00 |
| Current plan | 60 | 85,762.22 | 37,015.18 | 32,200.00 | 154,977.40 | 6,100.00 | 0.00 |
| Return 4% | 60 | 80,229.88 | 34,196.62 | 32,200.00 | 146,626.50 | 6,100.00 | 0.00 |
| Extra $500 a month to TFSA | 12 | 37,335.50 | 17,144.52 | 7,800.00 | 62,280.02 | 12,800.00 | 12,900.00 |
| Extra $500 a month to TFSA | 60 | 88,155.26 | 37,015.18 | 31,700.00 | 156,870.43 | 5,600.00 | 0.00 |
| Income -20% from month 7 | 12 | 26,428.83 | 14,775.08 | 13,020.00 | 54,223.90 | 23,480.00 | 15,240.00 |
| Income -20% from month 7 | 60 | 40,069.28 | 22,017.45 | 13,980.00 | 76,066.72 | 45,720.00 | 12,360.00 |
| $15,000 cost in month 12 | 12 | 31,167.72 | 17,144.52 | -1,200.00 | 47,112.24 | 18,800.00 | 12,900.00 |
| $15,000 cost in month 12 | 60 | 85,762.22 | 37,015.18 | 17,200.00 | 139,977.40 | 6,100.00 | 0.00 |

| Case | TFSA contribution first capped | RRSP first capped | Cash first below zero | Emergency target reached |
|---|---|---|---|---|
| Current plan | 57 | 41 | never | 20 |
| Return 4% | 57 | 41 | never | 20 |
| Extra $500 a month to TFSA | 22 | 41 | never | 44 |
| Income -20% from month 7 | never | never | never | never |
| $15,000 cost in month 12 | 57 | 41 | 12 | 58 |

"Never" means not within 60 months. The extra $500 case shows why this is useful: the TFSA fills up in month 22, so after 5 years Sam is only about $1,900 ahead.

## 7. Milestones

| | What | Built by | Done when |
|---|---|---|---|
| M0 | Scaffold, calculator, Sam, CI, test server | By hand | Section 8 is complete |
| M1 | Queries: every change in section 5, validation, comparison, and chart data | Foreman | Any valid query gives numbers and chart data; an invalid one gives a clear error |
| M2 | The chat panel with charts, using prepared questions | Foreman | A visitor can click a question, see its chart, change the horizon and drag a slider that re-runs the calculator, with no model involved |
| M3 | Plain-English questions, follow-ups, asking when unclear, declining when out of scope | Foreman | "And at 4%?" works after an earlier question, and vague questions get a question back, not a guess. Each answer can show the query and results behind it. Invalid model output falls back to plain text and is logged |
| M4 | Explanations with every number checked | Foreman | Text containing a number that is not in the results is rejected |
| M5 | Test set and accuracy by model | Foreman, reviewed by Ahmad | One command scores each model and writes the results page |
| M6 | Public demo, README, 60-second video | By hand | A stranger can use the demo and understand the results |
| M7 | The panel inside the Investment Planner | Planned separately | A signed-in user can ask about their own plan |

**Cut line:** M0 to M6 is a complete project. M7 changes a live app with real users, so it gets its own spec in the planner's repo and its own go-ahead from Ahmad.

**Test set (M5).** 40 to 50 questions, starting from Ahmad's 49-question draft without its quote questions, each with its correct query: simple, combined, follow-up, vague (should ask) and out of scope (should decline). Ahmad reviews every one before it counts. Keep a third aside and do not use it while tuning prompts. Report exact matches, wrong guesses, needless clarifying questions and failures as they are, for each model.

## 8. M0 checklist

1. Next.js app on the planner's stack (section 4), on Node 24. No Supabase and no state library.
2. The `Snapshot` type, and Sam as sample data.
3. The calculator in `src/core/`. For M0 it needs only the changes used in section 6: return, extra monthly contribution, income percent and one-off cost.
4. Unit tests for every row in both tables in section 6, plus zero room, zero balances, a negative surplus and a year crossing January.
5. One plain page that shows Sam's current plan as a table, to prove the wiring. No chart or styling work yet.
6. A test that fails if anything in `src/core/` imports React, Next.js or another part of the app.
7. `npm run check`: type check and tests.
8. `npm run start:test`: builds and starts the app with Sam loaded and the fake model, on `PORT` (default 4173), and answers `GET /api/health`. Foreman's reviewer uses this command.
9. GitHub Actions CI with a job named `check` that also runs the production build. Foreman waits for CI before it merges, so this must exist before the first ticket.
10. `README.md`, `DECISIONS.md` and `FAILURES.md`, short and in plain language.

## 9. Models, cost and the live demo

- Never set `ANTHROPIC_API_KEY`, and never pass `--bare` to `claude`. Both switch to paid API billing.
- On Ahmad's computer, the model is Claude Code signed in with Ahmad's plan. Check the current documentation for non-interactive use instead of relying on memory.
- Tests and CI use a fake model with recorded answers. They never call a real one.
- **Accuracy by model** compares the Claude models the plan includes. Adding other providers would cost money, so ask first.
- **The public demo uses prepared questions** with real calculations and charts, and says so on the page. Free-form questions work only when running locally. A plan sign-in must never serve public visitors.
- **M7 needs a decision first.** Free-form questions for the planner's users would need paid API access, with spending limits. Until Ahmad approves that, the planner could offer prepared questions only.
- Tell Ahmad before a long run, such as the full test set.

**Privacy:** the public repo and demo contain made-up data only. When someone uses their own numbers, the figures a question needs go to the model provider, so say that before the first question.

## 10. Connecting Foreman (after M0 is merged)

Foreman lives in `../Foreman`. Its README has the full steps. In short:

1. Copy the three `foreman-*` skills from Foreman's `.claude/skills/` into this repo.
2. In Foreman, run `npm run setup:labels -- <owner>/whatif`.
3. Create Foreman's `foreman.config.json` from its example: `targetRepo` is `<owner>/whatif`, `targetPath` is `../whatif`, `testStartCommand` is `npm run start:test`.
4. Give both of Foreman's tokens access to the `whatif` repo. `FOREMAN_GITHUB_TOKEN` is the runner's. `FOREMAN_AGENT_TOKEN` is the agents'.
5. Protect `main` so that only the runner's token can merge.
6. Write the M1 spec, plan it with `foreman-plan`, and get Ahmad's approval on the tickets.
7. Do a dry run, then start the runner.

This is Foreman's first run on a repo other than itself, so expect setup problems. Log them in Foreman's `FAILURES.md`. Write one spec per milestone, one at a time, and keep a run report for each.

## 11. Working rules

- Work on a branch and open a pull request. Only the first commit goes straight to `main`.
- Commits come from Ahmad, with no Claude attribution in commits or pull requests.
- Never delete files or folders without asking Ahmad first.
- Never invent results. Every reported number comes from a run.
- No secrets and no real financial data in git.
- Keep replies to Ahmad short.
- Text Ahmad may paste elsewhere: no em dashes, straight apostrophes.

## 12. Open questions for Ahmad

None of these blocks M0.

| Question | Needed by |
|---|---|
| Is it fine to leave out tax, RRSP refunds, inflation and currency conversion in v1? M0 assumes yes | M1 |
| Should the public demo use prepared questions only (section 9), or also answer live ones through a free model tier, as the original handoff planned? | M2 |
| Which models: Claude through the plan (section 9), or a local qwen3.8 and the Gemini free tier, as the original handoff planned? | M3 |
| Create an empty `whatif` repo on GitHub | When M0 is ready to push |

# Spec 001: Queries, comparison and chart data (M1)

## Goal

Turn one structured query into two plans, current and changed, and the data for one chart. M2 draws it and M3 lets a model write the query, so an invalid query must give an error a person or a model can act on. HANDOFF.md section 5 has the calculator rules. They still hold unless this spec says otherwise.

No screen changes and no model in this spec. Everything here is in `src/core/`.

## What it must do

### Changes

`project()` supports every change below. `Amount` is exactly one of `{ to }`, `{ by }` or `{ percent }`: a new amount, an amount added (negative to subtract), or a fraction of the amount at that point (-0.2 is 20% less).

| Kind | Fields | Example question |
|---|---|---|
| `income` | `amount: Amount`, `from` | "What if I go to 4 days a week in July?" |
| `expenses` | `amount: Amount`, `from` | "What if rent goes up $300?" |
| `split` | `allocation: { TFSA, RRSP, CASH }`, `from` | "What if I put it all in my TFSA?" |
| `extraContribution` | `account`, `monthlyAmount`, `from` | "What if I add $500 a month to my TFSA?" |
| `oneOff` | `direction: "cost"` or `"income"`, `amount`, `month` | "What if I buy a $15,000 car next year?" |
| `oneTimeContribution` | `account`, `amount`, `month` | "What if I put $5,000 in my RRSP?" |

- `income` replaces today's `incomePercent`, and `oneOff` replaces `oneOffCost`. Remove the old kinds.
- `by` exists so that a model never has to add $300 to the rent itself.
- Changes to the same thing apply in the order listed, each month from their start month.
- A one-time contribution is paid from cash and capped at the room left, like an extra contribution. All contributions to one account in a month are capped together.
- One-off income goes to cash. It is not split between accounts.

### Months

`from` and `month` accept a whole number (1 is the month after `asOf`) or a calendar month such as `"2027-07"`. Code turns a calendar month into a number, so a model never counts months. `from` defaults to 1.

### Query and validation

`parseQuery(input: unknown, snapshot: Snapshot)` returns `{ ok: true, query }` or `{ ok: false, errors }`. It never throws, whatever the input.

A query has:

- `changes`: a list of 0 to 10 changes. An empty list is valid ("what does my plan look like in 10 years?").
- `assumptions`, optional: `annualReturn`, `yearlyTfsaRoom`, `months`.
- `chart`: one of the requests under Charts.

The returned query has every month as a number and every default filled in. `errors` lists every problem found, not just the first. Each has a `path` such as `changes[0].amount` and a plain-English `message` that says what is allowed.

| Field | Allowed |
|---|---|
| Any amount of money | A finite number up to 10,000,000. `by` may be negative and not 0. `to` and `yearlyTfsaRoom` may be 0. All others are above 0 |
| `percent` | -1 to 5, and not 0 |
| `annualReturn` | -0.2 to 0.2, so that 6 instead of 0.06 is caught |
| `months` | A whole number from 1 to 360 |
| `from`, `month` | From month 1 to the end of the horizon |
| `allocation` | Three fractions from 0 to 1 that sum to 1, within 0.000001 |
| Income and expenses after all changes | Never below 0 in any month |
| Unknown fields, unknown kinds, missing fields | An error that names the field |

### Comparison

`compare(snapshot, query)` returns `{ current, changed, difference }`. `current` and `changed` are `project()` results. `difference` is changed minus current at the last month, for TFSA, RRSP, cash and total.

Which plan the assumptions apply to:

- `months` always applies to both.
- With no changes in the query, `annualReturn` and `yearlyTfsaRoom` apply to the changed plan only. "What if returns are 4%?" compares 6% with 4%.
- With at least one change, they apply to both. "Add $500 a month, at 4%" shows the effect of the $500 alone.

### Charts

`buildChart(snapshot, comparison, request)` returns the data for one chart. Nothing is rounded.

| Request | Data |
|---|---|
| `{ type: "lines", metric }`, metric `total`, `TFSA`, `RRSP` or `cash` | Two series, current and changed, every month from 0 |
| `{ type: "stacked", plan }`, plan `current` or `changed` | Three series, TFSA, RRSP and cash, every month from 0 |
| `{ type: "bars" }` | TFSA, RRSP, cash and total at the last month, for current and changed |
| `{ type: "room", account }` | Two series, current and changed, room left every month from 0 |

Every series has a stable `key` and a readable `label`. Every monthly point has the month number, the calendar month (`"2027-02"`) and the value. Cash below zero is returned as it is.

### TFSA limit

- Put the official limit in one data file in `src/core/`, with its source and the date it was checked: $7,500 for 2027, from https://www.canada.ca/en/revenue-agency/services/tax/registered-plans-administrators/pspa/mp-rrsp-dpsp-tfsa-limits-ympe.html, checked 2026-12-22.
- The default `yearlyTfsaRoom` becomes 7,500, read from that file. It is still an assumption for later years.
- The worked examples in HANDOFF.md section 6 were made with $7,000. Their tests pass `yearlyTfsaRoom: 7000` and keep every expected figure.

## Constraints

- TypeScript on Node 24. No new dependencies.
- `src/core/` imports only its own files. `src/test/core-boundary.test.ts` checks this.
- Imports inside `src/core/` end in `.ts`, so a reviewer can run it with plain `node`, for example `node -e "import('./src/core/project.ts').then(...)"`.
- Every expected number in a ticket comes from running code that follows section 5, never from a model's own arithmetic.
- `npm run check` and `npm run build` pass after every ticket.

## Out of scope

- Any screen, chart drawing or chart library (M2). The page at `/` changes only where the new default changes its numbers.
- The one-line description of a query, prepared questions and the slider (M2).
- Any model call or prompt (M3).
- Tax, RRSP refunds, inflation, currency conversion, holdings and quotes.
- Changes to `.claude/` or `.github/`.

## How we will know it works

- Every figure in HANDOFF.md section 6 still matches to the cent.
- Each kind of change has a test with figures worked out separately from the calculator.
- Each rule in the validation table has a test on both sides of its limit.
- Each example question in the table of changes can be written as a query that parses, compares and gives chart data.

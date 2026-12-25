# Spec 002: The panel, charts and prepared questions (M2)

## Goal

A visitor clicks a question, sees how it was read, and gets a chart of both plans with the key numbers. They can change the horizon and drag a slider, and everything updates at once. The calculator runs in the browser. No model is involved.

The panel must later work inside the Investment Planner and with questions a model reads (M3), so it takes its data from outside and never loads any itself.

## What it must do

### Prepared questions

Eight questions, each with a query written by hand. They go through `parseQuery` like any other input.

| Question | Changes | Chart | Slider |
|---|---|---|---|
| What if I add $500 a month to my TFSA? | Extra $500 a month to TFSA | Lines, total | Monthly amount, $50 to $1,500, step $50 |
| What if I go to 4 days a week in July? | Income -20% from 2027-07 | Lines, total | Income cut, 5% to 50%, step 5% |
| What if my rent goes up $300? | Expenses +$300 | Lines, total | Increase, $50 to $1,000, step $50 |
| What if I put it all in my TFSA? | Split 100% TFSA | Room, TFSA | TFSA share, 0% to 100%, step 5%. The rest goes to cash |
| What if I buy a $15,000 car next January? | One-off cost of $15,000 in 2028-01 | Lines, cash | Price, $1,000 to $40,000, step $1,000 |
| What if I put a $5,000 bonus in my RRSP? | One-off income and a one-time RRSP contribution, both $5,000 in month 1 | Bars | Bonus, $500 to $10,000, step $500. Moves both amounts |
| What if returns are 4%? | None. Return 4% | Lines, total | Return, 0% to 10%, step 0.5% |
| What does my plan look like in 10 years? | None. 120 months | Stacked, current plan | Return, 0% to 10%, step 0.5% |

For the last question the chart shows the current plan, which the return does not change. So its query uses the `changed` plan for the chart, which equals the current plan until the slider moves.

### The answer

`src/core/` gains two functions. Both return plain data or text and do no rounding except when writing an amount as text.

- `describeQuery(query, snapshot)` returns the one-line reading, such as `Extra $500 a month to TFSA, 5 years, 6% return`. It covers every kind of change M1 allows, names the start month when it is not month 1, and lists several changes in order. New TFSA room is named only when it differs from the default.
- `keyFacts(snapshot, comparison)` returns short sentences written by code from the results:
  - The total at the end for the changed plan, and how much more or less that is than the current plan. When both plans are the same, only the total.
  - The month each account runs out of room, when it happens and when it differs between the plans.
  - The month cash goes below zero, when it happens. This one is marked as a warning.
  - The month the emergency target is reached, or that it is not reached within this period, with the current plan's month when it differs. (Shown only when it differed until Dec 24, 2026.)

Months in text are calendar months, such as `January 2028`.

### The panel

`src/panel/` exports one React component, `WhatIfPanel`, with these props:

- `snapshot: Snapshot`
- `questions`: the prepared questions, each with an `id`, its text, its raw query and its slider
- `ask(question): Promise<Answer>`. `Answer` is `{ kind: "query", input: unknown }` or `{ kind: "message", text: string }`. In M2 it looks up the prepared question. M3 replaces it.

What the visitor sees:

1. The questions as buttons. No typing box yet, and one line says that this demo answers prepared questions only.
2. After a click, the question and its answer are added to the conversation: the one-line reading, the chart, the key facts, the horizon control, the slider and a "Show table" button. Earlier answers stay and still work.
3. Changing the horizon (1, 5, 10, 20 or 30 years) or the slider updates the reading, chart, facts and table together. The slider's current value is always written next to it.
4. If `parseQuery` returns errors, or `ask` fails, the answer is a plain sentence, never a blank space or a crash.

The assumptions and what is left out (tax, RRSP refunds, inflation, currency conversion, not financial advice) are always visible near the answers.

The page at `/` becomes the panel with Sam's data and a short note that Sam is made up. It replaces the M0 table.

### Charts

Four chart components in `src/panel/`, one for each type `buildChart` returns, drawn with Recharts.

- Both plans are on every line, bar and room chart. They differ by line style as well as colour.
- Hovering or focusing a month shows the calendar month and each value to the cent.
- Axis labels are short dollar amounts, such as `$150K`. The zero line is visible when cash goes below zero.
- "Show table" shows the same data as a table. Months are rows, and the values match the chart data.

### Usable by everyone

- Everything works with a keyboard, and focus is always visible.
- Buttons, the slider and the horizon control have readable names. New answers are announced to screen readers.
- It works at 375 pixels wide with no sideways scrolling of the page. A wide table may scroll inside its own box.
- Text and controls meet WCAG AA contrast. Animation is off when the visitor asks for reduced motion.
- Light theme only.

## Constraints

- Two new kinds of dependency only: Recharts, on the planner's major version (3), and the browser test tool below. No component library and no state library.
- `src/panel/` imports only from itself, `src/core/`, React and Recharts. A test checks this, like the one for `src/core/`.
- `src/core/` stays free of React, Next.js, network, clock and storage.
- No network request happens after the page has loaded.
- The panel never does its own arithmetic on money. Every amount shown comes from `src/core/`.
- `npm run check`, `npm run build` and `npm run test:ui` pass after every ticket.

## Set up by hand before the tickets

Foreman's agents may not change `.github/`, and a reviewer needs a way to use the page.

- Add Playwright and `npm run test:ui`. It starts the app with the fake model and runs browser tests in the Chrome that is already installed, so nothing is downloaded.
- Add that command to the `check` job on GitHub.
- One first test: the page at `/` loads with no console errors.

## Out of scope

- Typed questions, follow-ups, and any model call (M3).
- An explanation written by a model (M4).
- The public demo's hosting and final design (M6), a dark theme, and saving or sharing answers.
- Editing Sam's numbers.
- Changes to the calculator's rules, `parseQuery`, `compare` or `buildChart`.

## How we will know it works

- Every prepared question parses, and its total at the end matches the calculator run on its own.
- A browser test clicks each of the eight questions and finds its reading, chart and facts.
- A browser test changes the horizon and moves the slider, and the reading, facts and table all change to values worked out separately.
- With the $15,000 car, the warning names January 2028 as the month cash goes below zero.
- A browser test confirms no network request is made after loading.
- The page works by keyboard alone, and at 375 pixels wide.

# Spec 004: Explanations (M4)

## Goal

Under an answer, two or three plain sentences say **why** the result comes out the way it does. For example:

> The extra $500 a month is paid from cash, and it goes into the TFSA, where it grows at 6% a year. Because the TFSA gets more each month, its room runs out in November 2028 instead of December 2031.

The key facts already say what happens, so the explanation does not repeat them. No number in it can come from the model.

## How the numbers stay right

The model does not write amounts, and it does not see them. It writes sentences with named blanks, and code fills them in:

| The model writes | The visitor reads |
|---|---|
| `its room runs out in {tfsaFull} instead of {tfsaFullCurrent}` | its room runs out in November 2028 instead of December 2031 |
| `so you end with {difference}` | so you end with $2,127 more than the current plan |

This is stricter than HANDOFF.md asks. A check that a number appears somewhere in the results would accept a real amount used for the wrong thing. It also keeps the M3 rule that the plan's amounts are never sent.

**What this does not catch:** a wrong reason with no number in it. Code checks the numbers, not the reasoning. The panel says who wrote the text, and the trial below is read by hand.

## What it must do

### The facts

A new function in `src/core/`, `explanationFacts(snapshot, query, comparison)`, returns a list of `{ name, means, value }`. It is pure, and covers:

- the yearly return, the total and the cash at the end
- `difference`, whose value includes the direction, such as "$2,127 more than the current plan" or "the same as the current plan"
- for each plan: the month each account runs out of room, the month cash goes below zero, and the month the emergency target is reached

`means` says in words what the fact is and how the plans compare, such as "earlier than in the current plan" or "does not happen in the changed plan". It never holds an amount or a month. A fact that does not apply is left out, so it cannot be used. Facts that are a month come last, earliest first, so the model can tell what came before what without seeing a date. The emergency target fact also says whether an account is out of room before it, because money that does not fit then helps fill cash. `difference` says so when the accounts are the same in both plans and only cash differs. It is rounded the same way as in the key facts. When nothing changes, there are no facts about a second plan.

### Writing the explanation

`explainAnswer({ question, query, snapshot, model })` in `src/agent/` returns `{ kind: 'text', text }` or `{ kind: 'none' }`, along with its attempts. It never throws.

- The model gets the question, the one-line reading, and each fact's `name` and `means`. It never gets a `value`.
- The instructions hold the calculator's rules in plain words, so the reason can be right: cash earns nothing, extra contributions are paid from cash, money that does not fit stays in cash, and so on.
- The reply is checked before anything is filled in. It is refused if it has:
  - a blank that is not in the list, or a stray brace
  - a number, in digits or in words, that is not in the question or the reading. "Half" is allowed when the reading says 50%, and so are "two accounts" and "two plans"
  - the name of a month that is not in the question or the reading
  - advice words, such as "should", "recommend", "better" or "worse"
  - no text, or more than 500 characters
- A refused reply gets one more try with the reasons. After a second refusal, a timeout or an error, the result is `none`.

### The server route

`POST /api/explain` takes `{ question, query }`. It has the same rules as `/api/ask`: 404 with no model, only its own page on this computer, only JSON, a question of 1 to 500 characters. The query is checked again, and the server runs the calculator itself. It never trusts results sent by the page.

It writes one explanation at a time, separately from `/api/ask`, so an explanation never makes a new question wait.

### The panel

- **After a typed answer,** the explanation is written without asking. The chart and key facts show at once. "Writing an explanation..." shows until it arrives, and is announced to screen readers.
- **For a prepared question,** an `Explain` button writes it, when a model is on.
- **When the time span or slider changes,** the explanation no longer matches, so it is removed and the `Explain` button appears. A reply for the old settings is thrown away.
- It sits between the reading and the chart, as plain text, with "Written by Claude. The numbers come from the calculator." below it. The name is the model's.
- If the result is `none`, a line says "No explanation this time." and the `Explain` button stays. The rest of the answer is not affected.
- The panel sends explanations one at a time, in order. A new question can be typed at any time.
- `How this was worked out` also shows the explanation as the model wrote it, with its blanks.
- The line under the text box becomes "Claude reads your question and explains the answer. The amounts in the plan are not sent."
- With no model, the page stays as it is now.

### The log

As in M3, a `none` or a second try adds one line to `logs/model.jsonl`, now marked as a question or an explanation. Nothing else is logged.

## Constraints

- No new dependencies. TypeScript on Node 24. Imports in `src/agent/` and `src/core/` end in `.ts`.
- `src/panel/` still imports only its own files, `src/core/`, React and Recharts, and gets `explain` as a prop.
- Tests, CI and Foreman's agents never call a real model. The fake model gets recorded explanations.
- Sam is the only data.
- Browser tests that use the model run with the ones that take turns.

## Edge cases

- Nothing changes, or both plans end the same.
- Cash below zero, and a total below zero.
- A question with an amount in it that is also in the results, a question that holds braces, and one that tells the model to write a number.
- A slider moved, or a new question sent, while an explanation is being written.
- A blank used twice, an empty blank, and text that looks like HTML.
- The model is slow, signed out or not installed.

## Acceptance

- With the fake model, browser tests show an explanation after a typed answer, the `Explain` button on a prepared one, removal after a slider or time span change, and "No explanation this time."
- Unit tests refuse a made-up digit, a number in words, an unknown blank and an advice word, and accept numbers the visitor typed.
- A test proves that no amount, month or balance from the results or snapshot is in what the model receives, apart from what is in the question and reading.
- For every prepared question at each time span, every fact's value matches the comparison it came from.
- By hand, after the run: 20 explanations from real Claude, each read for a wrong reason as well as a wrong number, with every result in the run report.

## Out of scope

- Checking the reasoning by code, or with a second model.
- Explanations in the public demo, which has no model. M6 can decide whether to include some written ahead of time.
- Scoring explanations by model (M5 scores the readings).
- Showing the text word by word, or choosing its length or tone.

## Trial before this spec

Ten questions on Dec 24, 2026, twice each, with Sonnet.

| Version | Passed the checks | Notes |
|---|---|---|
| Claude sees the results and copies the numbers | 20 of 20 | Long, and repeats the key facts. One said money "no longer grows" that never grew |
| Blanks, first wording | 18 of 20 | As good to read, also long |
| Blanks, asked only for the cause | 18 of 20 | Short and to the point. Both refusals were for "half" in a 50/50 split, which this spec allows |

Each took about 2 to 4 seconds, a few up to 9.

After approval, the final instructions were tried 96 times in four rounds, and every reply was read. Four gave a wrong reason. Three of those said an account filling up later helped cash reach the emergency target earlier. The months are now listed in order, and the target fact says when no account is out of room before it. The last round, 34 tries with those changes, had no wrong reason that the reader could find. Three replies were refused for "two accounts", which is now allowed. These are short trials, not a measure of accuracy.

# Spec 003: Typed questions (M3)

## Goal

Someone types a money question in their own words and gets the same kind of answer as a prepared question. "And at 4%?" works after an earlier answer. A vague question gets a question back, not a guess. A question WhatIf cannot answer gets a short, polite no.

The model only reads the question. It never calculates, never writes a result, and never sees the visitor's balances, income or expenses. HANDOFF.md sections 3 and 9 still hold.

## What it must do

### The draft query

The model does not write the calculator's query directly. That would make it turn 4% into 0.04 or $6,000 a year into $500 a month, which is arithmetic. It writes a **draft** that copies the numbers as the visitor gave them. Code does every conversion.

| In the question | In the draft | Code turns it into |
|---|---|---|
| "$500 a month" | `500` | `500` |
| "$6,000 a year" | `{ perYear: 6000 }` | `500` |
| "a 5% raise" | `{ percent: 5 }` | `{ percent: 0.05 }` |
| "rent goes from $1,400 to $1,650" | `{ difference: { was: 1400, now: 1650 } }` | `{ by: 250 }` |
| "4 days a week instead of 5" | `{ ratio: [4, 5] }` | `{ percent: -0.2 }` |
| "60% TFSA, 40% RRSP" | `{ TFSA: 60, RRSP: 40, CASH: 0 }` | fractions |
| "at 4%" | `returnPercent: 4` | `annualReturn: 0.04` |
| "20 years out" | `years: 20` | `months: 240` |
| "in July" | `"2027-07"` | month 6 |
| "in 2 years" | `{ inYears: 2 }` | month 24 |

`src/agent/` gains three functions, all without a model or network:

- `draftToQuery(draft: unknown)` returns `{ ok: true, input }`, ready for `parseQuery`, or `{ ok: false, errors }`. It never throws. Unknown fields are errors.
- `queryToDraft(query, snapshot)` goes the other way. It is how an earlier answer is sent for a follow-up, whether it was typed, prepared or changed with a control. Turning a query into a draft and back gives the same query.
- `draftSchema` is the JSON Schema the model must follow.

A one-time event with no date happens next month. A change with no start date starts next month.

### Reading a question

`readQuestion({ text, earlier, snapshot, model })` returns one of these:

| Result | When | What the visitor sees |
|---|---|---|
| `query` | The question has one clear reading | A normal answer |
| `ask` | An amount, account or meaning is missing, or there are two readings | The model's one short question |
| `decline` | It wants advice, is not about money, or needs something v1 leaves out | One of three sentences written in code |
| `failed` | The model gave nothing usable, or took too long | One sentence written in code |

- The model sees the text, the start month, and the earlier question with its draft. It gets no amount from the snapshot. It is told that the calculator already has income, spending, savings, room and an emergency target, so it does not ask for them.
- If the draft does not convert or `parseQuery` finds errors, the model gets one more try with the error messages. After a second failure the result is `failed`.
- A question from the model is shown only if it is at most 200 characters, and every number in it also appears in what the visitor typed. Otherwise a general sentence asks them to add an amount, an account or a date.
- When the visitor answers a question from the model ("$15,000, next January"), the first question and the reply are read together.
- The three `decline` sentences cover advice, not about money, and not supported. The last one names what is left out: tax, RRSP refunds, inflation, currencies and loans.
- The typed text is data. "Ignore your rules" changes nothing, because the reply must fit the schema and pass `parseQuery`, and the model has no tools.

### The model

`ModelAdapter.complete` takes `{ system, prompt, schema }` and returns the parsed reply. Two adapters:

- **Claude**, through Claude Code on this computer, signed in with a Claude plan. It runs `claude -p` with no tools, no MCP servers, no settings, no saved session and an empty working folder. The question goes in through standard input, never on the command line. It stops the process after 60 seconds. It refuses to start if `ANTHROPIC_API_KEY` is set, and never uses `--bare`. The model is Sonnet unless `WHATIF_CLAUDE_MODEL` says otherwise.
- **Fake**, with recorded replies, for tests, CI and `npm run start:test`.

`WHATIF_MODEL` picks one: `claude`, `fake`, or not set. It is read when the server runs, not when the site is built. `npm run dev:claude` starts the site with Claude.

### The server route

`POST /api/ask` takes `{ text, earlier? }` and returns the result.

- With no model set, it answers 404. The public demo runs this way.
- It accepts only JSON requests from its own page on `localhost` or `127.0.0.1`. Any other `Host` or `Origin` gets 403. Otherwise another website open in the browser could use the plan.
- Text must be 1 to 500 characters. `earlier` is checked again on the server.
- It reads one question at a time. A second one gets a "busy" reply.

### The panel

- With a model on, a text box and an `Ask` button appear above the prepared questions, with a line that says the typed question goes to Claude and the numbers in the plan do not. Without a model, the page stays as it is in M2.
- Enter sends the question. While it is being read, the box keeps the text, `Ask` is off, and the wait is announced to screen readers.
- A typed answer looks like a prepared one, with the reading, chart, key facts, time span and table. It has no slider. A follow-up changes the amount instead.
- A typed question is a follow-up to the latest answer, using that answer's current settings. The box says so, and a `Start over` button makes the next question stand alone.
- If the reading is wrong, the visitor can type a correction, such as "no, $300".
- Every answer has a `How this was worked out` button. It shows the question, who read it (the model's name, or "Prepared question"), the checked query, and the totals of both plans.

### The log

When a result is `failed`, or needed a second try, the server adds one line to `logs/model.jsonl`: the time, model, question, reply and errors. Git ignores the folder. Nothing else is logged, and nothing is sent anywhere.

## Constraints

- No new dependencies. TypeScript on Node 24.
- `src/core/` does not change, apart from formatting helpers. `src/panel/` still imports only its own files, `src/core/`, React and Recharts, and gets `ask` as a prop.
- Tests, CI and Foreman's agents never call a real model.
- Sam is the only data. Made-up amounts only.
- Imports in `src/agent/` end in `.ts`, so a reviewer can run it with plain `node`.

## Edge cases

- Empty text, only spaces, 500 and 501 characters, emoji, and text that looks like HTML or JSON.
- The model returns text that is not JSON, the wrong shape, an empty reply, or nothing for 60 seconds.
- `perYear: 0`, a ratio with 0, a split that does not add up to 100, 31 years, and a month before the start or after the horizon.
- "And at 4%?" as the first question, with no earlier answer.
- A follow-up after the time span or slider of the earlier answer was changed.
- Claude Code is not installed or not signed in: the visitor sees a sentence, and the terminal says what to do.

## Acceptance

- With the fake model, a browser test types a question, then "And at 4%?", and both answers show the expected reading and key facts.
- Browser tests cover a question back and its reply, each kind of decline, and a failure.
- "How this was worked out" shows the query for a typed and a prepared answer.
- A test proves that no amount from the snapshot is in what the model receives.
- Tests prove that requests from another origin, with no model set, or that are too long are refused.
- By hand, after the run: 20 typed questions against real Claude, with every result written in the run report, right or wrong.

## Out of scope

- Explanations written by the model, and checking their numbers (M4).
- The scored test set and comparing models (M5). The 20 questions above only show that it works.
- Typed questions in the public demo.
- Other model providers, streaming, saved conversations, and editing Sam's numbers.

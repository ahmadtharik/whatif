# WhatIf

Ask a money question in plain English and get real numbers, with a chart built for that question. Tested code does the math, never the model.

**[Try the demo](https://whatif-ashy.vercel.app)**. No sign-up, and all the data is made up.

![A chart of a plan with a four-day week from July 2027. Its total ends well below the current plan.](src/app/opengraph-image.png)

## Watch it in 60 seconds

https://github.com/user-attachments/assets/58feffc4-edec-4deb-97d6-3ae876fc1f94

The video has captions and no sound. Most of it is the public demo. The typed questions are answered by real Claude on my computer, with the waits shortened.

## How it works

You ask, "What if my rent goes from $1,400 to $1,900?"

1. **Claude reads the question** and fills in a small form: what changes, from when, and which chart to show. It copies the numbers as you typed them and never does arithmetic.
2. **Code checks the form.** If something is missing, WhatIf asks you. If the question is not about a money plan, or asks for advice, it says no.
3. **The calculator runs two plans** month by month: the current one and the changed one.
4. **You see the answer:** how the question was read, a chart, the key facts and a table. You can follow up with "and at 4%?".
5. **Claude explains why,** in sentences with blanks such as `{difference}`. Code fills in the numbers, and refuses text that has a number of its own.

The amounts in the plan are never sent to Claude. The plan belongs to Sam, who is made up.

## How well Claude reads questions

50 questions, each asked 3 times on each model, on December 30, 2026.

| Model | Right | Right all 3 times | Wrong guesses | Needless questions | Wrong noes | Failed | Middle time |
|---|---|---|---|---|---|---|---|
| claude-haiku-5-5 | 147 of 150 (98%) | 49 of 50 | 3 | 0 | 0 | 0 | 2.7 s |
| claude-sonnet-5-5 | 149 of 150 (99%) | 49 of 50 | 1 | 0 | 0 | 0 | 2.0 s |
| claude-sonnet-5-6 | 146 of 150 (97%) | 48 of 50 | 2 | 0 | 2 | 0 | 2.1 s |
| claude-opus-5-5 | 145 of 150 (96%) | 48 of 50 | 3 | 0 | 2 | 0 | 3.5 s |
| claude-opus-5-6 | 150 of 150 (100%) | 50 of 50 | 0 | 0 | 0 | 0 | 2.3 s |

Every miss came from the same two questions, so the models are too close to say that one is better, even though Opus 5.6 missed nothing. A wrong guess is the worst kind of miss, because it is a confident answer to a different question.

What this does not show: these are 50 questions about one made-up person, mostly written by Claude and reviewed by Ahmad, asked in English on one day. They score how a question was read, not the explanations. [The full results](evals/results.md) list every question and explain every miss.

## What failed and what changed

- **Claude gave wrong reasons with the right numbers.** Some explanations said that a one-off cost lost growth, when the money came from cash, which never grows. No check on numbers can catch that. Code now states the facts Claude was guessing at.
- **"From $1,400 to $1,650" was sometimes read as total spending of $1,650.** The form had nowhere to put two amounts. Now it does, and code subtracts them.
- **An explanation and a key fact could be a dollar apart,** because the two were rounded in different ways. The tests passed. Comparing with a separate version of the code found it.
- **"How much will I have later?" should get a question back, and usually does not.** In 9 of 15 tries, Claude showed 5 years instead. Opus 5.6 asked every time. It is not fixed.

The rest are in [FAILURES.md](FAILURES.md).

## Main decisions

- **The model fills in one form, and code does the math.** The other option was to let it call calculation tools. One form is easier to check, correct and score.
- **Explanations have blanks.** Checking that every number appears in the results would accept a real amount used for the wrong thing.
- **Only the reading is scored,** and a third of the questions are held out, so the prompt is not adjusted to fit them.
- **The public demo has no live model.** It uses prepared questions and saved replies, so it costs nothing to run. The calculator in it is the real one.

The rest are in [DECISIONS.md](DECISIONS.md).

## How it was built

Ahmad directed it and approved each spec and plan. Claude wrote most of the words and code. Each milestone has a written spec in [specs/](specs). For milestones 1 to 5, [Foreman](https://github.com/ahmadtharik/Foreman), a tool that runs coding agents, built 32 tickets, and a separate agent reviewed each one. 29 of them never stopped to wait for a person. Every run has a report in [reports/](reports), with what was checked and fixed by hand afterwards.

[HANDOFF.md](HANDOFF.md) has the full plan.

## Limits

WhatIf compares scenarios from stated assumptions. It is not financial advice. It leaves out income tax, RRSP refunds, inflation and currency conversion. Contribution room is the amount you start with plus a yearly TFSA amount, not the full tax rules.

## Run it

You need Node 24.

```
npm install
npm run dev
```

That gives you the prepared questions. To type your own, install [Claude Code](https://code.claude.com/docs), sign in with a Claude plan, and run `npm run dev:claude` instead.

| Command | What it does |
|---|---|
| `npm run check` | Type check and tests |
| `npm run build` | Production build |
| `npm run test:ui` | Browser tests, in the Chrome installed on your computer. Builds the app and serves it on ports 4174 and 4175, with a fake model and with none |
| `npm run start:test` | Builds and serves the app on `PORT` (default 4173) with sample data and a fake model, which replays recorded readings and explanations. `GET /api/health` answers when it is up |
| `npm run dev:claude` | Starts the site on `127.0.0.1` with typed questions read by Claude. It uses the Claude plan on this computer, through Claude Code, so install it and sign in first. Sonnet unless `WHATIF_CLAUDE_MODEL` says otherwise |

## Scoring the models

`npm run eval` asks Claude the questions in `evals/questions.json` and prints how many each model read right. It uses the Claude plan on this computer, through Claude Code, so install it and sign in first, and leave `ANTHROPIC_API_KEY` unset. It counts toward the plan's normal limits.

| Option | What it does |
|---|---|
| none | The 33 tuning questions, once, on Sonnet |
| `--model haiku,sonnet,opus` | Which models. An exact version such as `claude-opus-5-6` also works |
| `--times 3` | How many times to ask each question, from 1 to 10 |
| `--held-out` | Also ask the 17 held-out questions |
| `--publish` | All 50 questions, 3 times, on every published model, then writes `evals/results.md` and `evals/results.json`. Takes no other option |
| `--add claude-opus-5-6` | The same for a newer model, added to the published run, with every earlier try kept |

Each try is saved in `logs/evals/`. If a run stops, run the same command again to continue it.

## Where things are

| Folder | Job |
|---|---|
| `src/core/` | The calculator. Plain TypeScript with no outside imports |
| `src/snapshot/` | The data it runs on: Sam's plan |
| `src/panel/` | The panel: questions, answers, charts and controls |
| `src/agent/` | Everything that talks to a model: prompts, checks, Claude, and the fake model for tests |
| `src/server/` | The two routes the page calls for typed questions and explanations |
| `src/evals/` | Scoring the models |
| `src/app/` | The site, with the demo's saved replies and explanations |
| `evals/` | The test questions and the published results |
| `e2e/` | Browser tests |

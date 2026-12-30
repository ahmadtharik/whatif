# WhatIf

Ask a money question in plain English and get real numbers, with a chart built for that question. Tested code does the math, never the model.

**Status: M5.** Type a question in plain English, or pick one of eight prepared ones, to see a chart, key facts and a table. Follow up with something like "And at 4%?", and open `How this was worked out` to see the query and totals behind an answer. Typed questions need Claude Code on your own computer (`npm run dev:claude`). With it, the site also explains why an answer comes out as it does, with every number filled in by the calculator. A typed answer is explained at once, and any other answer has an `Explain` button. `How this was worked out` shows the explanation as the model wrote it, with its blanks. Without it, the prepared questions still work. See [HANDOFF.md](HANDOFF.md) for the full plan.

## Run it

You need Node 24.

```
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm run check` | Type check and tests |
| `npm run build` | Production build |
| `npm run test:ui` | Browser tests, in the Chrome installed on your computer. Builds and serves the app on port 4174 |
| `npm run start:test` | Builds and serves the app on `PORT` (default 4173) with sample data and a fake model, which replays recorded readings and explanations. `GET /api/health` answers when it is up |
| `npm run dev:claude` | Starts the site on `127.0.0.1` with typed questions read by Claude. It uses the Claude plan on this computer, through Claude Code, so install it and sign in first. Sonnet unless `WHATIF_CLAUDE_MODEL` says otherwise |

## Scoring the models

`npm run eval` asks Claude the questions in `evals/questions.json` and prints how many each model read right. It uses the Claude plan on this computer, through Claude Code, so install it and sign in first, and leave `ANTHROPIC_API_KEY` unset. It counts toward the plan's normal limits.

| Option | What it does |
|---|---|
| none | The 33 tuning questions, once, on Sonnet |
| `--model haiku,sonnet,opus` | Which models |
| `--times 3` | How many times to ask each question, from 1 to 10 |
| `--held-out` | Also ask the 17 held-out questions |
| `--publish` | All 50 questions, 3 times, on all three models, then writes `evals/results.md` and `evals/results.json`. Takes no other option |

The latest results are in [evals/results.md](evals/results.md). On 50 questions, the three models are too close to call.

Each try is saved in `logs/evals/`. If a run stops, run the same command again to continue it.

## Where things are

| Folder | Job |
|---|---|
| `src/core/` | The calculator. Plain TypeScript with no outside imports |
| `src/snapshot/` | The data it runs on. Sam, the sample person, is made up |
| `src/panel/` | The panel: questions, answers, charts and controls |
| `src/agent/` | The model interface. Only a fake model so far |
| `src/app/` | The site |
| `e2e/` | Browser tests |

## Limits

WhatIf compares scenarios from stated assumptions. It is not financial advice. It leaves out income tax, RRSP refunds, inflation and currency conversion. Contribution room is the amount you start with plus a yearly TFSA amount, not the full tax rules.

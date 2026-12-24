# WhatIf

Ask a money question in plain English and get real numbers, with a chart built for that question. Tested code does the math, never the model.

**Status: M2.** Pick one of eight prepared questions to see a chart, key facts and a table. Change the time span or drag the slider and everything recalculates in the browser. Typed questions come next. See [HANDOFF.md](HANDOFF.md) for the full plan.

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
| `npm run start:test` | Builds and serves the app on `PORT` (default 4173) with sample data and a fake model. `GET /api/health` answers when it is up |
| `npm run dev:claude` | Starts the site on `127.0.0.1` with typed questions read by Claude. It uses the Claude plan on this computer, through Claude Code, so install it and sign in first. Sonnet unless `WHATIF_CLAUDE_MODEL` says otherwise |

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

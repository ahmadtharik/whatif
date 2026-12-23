# WhatIf

Ask a money question in plain English and get real numbers, with a chart built for that question. Tested code does the math, never the model.

**Status: M1.** The calculator can check a structured query, compare two plans and prepare the data for a chart. The one page still shows only a sample plan as a table. The chat panel and charts come next. See [HANDOFF.md](HANDOFF.md) for the full plan.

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

## Where things are

| Folder | Job |
|---|---|
| `src/core/` | The calculator. Plain TypeScript with no outside imports |
| `src/snapshot/` | The data it runs on. Sam, the sample person, is made up |
| `src/agent/` | The model interface. Only a fake model so far |
| `src/app/` | The site |
| `e2e/` | Browser tests |

## Limits

WhatIf compares scenarios from stated assumptions. It is not financial advice. It leaves out income tax, RRSP refunds, inflation and currency conversion. Contribution room is the amount you start with plus a yearly TFSA amount, not the full tax rules.

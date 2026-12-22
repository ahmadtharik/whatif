# WhatIf: working rules

Read [HANDOFF.md](HANDOFF.md) first. It holds the scope, the calculator rules, the milestones and the working rules.

- The model never does arithmetic. Every number shown comes from the calculator in `src/core/`.
- `src/core/` stays free of React, Next.js, network and storage, so it can move into the Investment Planner.
- Do not change anything in `../investment-tracking` or `../Foreman`.
- Never set `ANTHROPIC_API_KEY`. Never pass `--bare` to `claude`. CI never calls a model.
- No Claude attribution in commits or pull requests. Commits come from Ahmad.
- Work on a branch, never on `main`. Run `npm run check` before opening a pull request.
- Log failures in FAILURES.md and decisions in DECISIONS.md, in plain language.
- Keep replies short.

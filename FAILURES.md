# Failures

What broke, why, and what changed. Newest last.

## Next.js picked the wrong project folder (Dec 22, 2026)

Foreman builds each ticket in a folder inside its own project. In a test copy laid out the same way, Next.js took the outer folder as the project root, because it has its own lockfile. The build still passed, with a warning. `next.config.ts` now sets the root. Found before the first Foreman run.

## The planned TFSA limit was out of date (Dec 22, 2026)

The plan assumed $7,000 a year. The CRA's figure for 2027 is $7,500. Found by checking the source while writing the M1 spec. M1 changes the default.

## Foreman cannot read test results on a private repo (Dec 23, 2026)

Foreman merges only after it sees the checks pass on GitHub. Its tokens can reach this repo, but GitHub refuses to show them check results while the repo is private, and this kind of token has no permission that allows it. Foreman's own repo is public, so this never came up there. Found by testing the tokens before the first run. Fixed the same day by making this repo public.

## Git could not push without asking which account to use (Dec 23, 2026)

This computer has two saved GitHub sign-ins, and Foreman runs git where nobody can answer a question. Foreman refuses to start in that case. Found by running its start-up check before the first run. Fixed by naming the account in this repo's git settings, the same fix Foreman needed for its own repo.

## A leftover test server blocked Foreman's reviews (Dec 23, 2026)

The builder of the first M1 ticket started the app to check its work, and the server kept running after the builder finished. It held port 4173, so five reviews in a row could not start the app. That cost about 24 minutes. The sixth got through by using another port. The server also kept Foreman from deleting that ticket's working copy. Not fixed yet: Foreman should stop anything a build or review leaves running, or give each one its own port. Until then, check that port 4173 is free before a run. Details are in `reports/001.md`.

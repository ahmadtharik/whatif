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

The builder of the first M1 ticket started the app to check its work, and the server kept running after the builder finished. It held port 4173, so five reviews in a row could not start the app. That cost about 24 minutes. The sixth got through by using another port. The server also kept Foreman from deleting that ticket's working copy. Fixed in Foreman the same day: it now stops anything a build or review leaves running. In the M2 run it did so five times and no review was blocked. Details are in `reports/001.md`.

## A small follow-up fix put a ticket over the size limit (Dec 23, 2026)

The M2 charts ticket passed all its test cases, then the reviewer asked for two missing tests. Adding them took the change to 611 lines, and Foreman stops anything over 600 so a person can look. The run then waited 3 hours 43 minutes for an answer. Ahmad approved the change as it was. Next time, plan tickets with room for a round of fixes, and split a ticket that builds four things at once.

## A ticket left out a file it needed (Dec 24, 2026)

The M3 ticket that connects typed questions to the site did not list `src/app/page.tsx`. The page could no longer import the site settings, because they now load code that runs only on the server. The reviewer passed everything else and stopped on that. The list was corrected and the ticket passed. Next time, check which files import a file before planning a change to it.

## "From $1,400 to $1,650" is read as total spending (Dec 24, 2026)

Asked about rent going from $1,400 to $1,650, Claude sometimes sets all spending to $1,650 a month. The answer is then far too good. Other times it subtracts the two amounts itself, which the model must never do. The draft it fills in has no way to write "from this to that". Found by typing 20 questions on real Claude after the M3 run. The trial before the run had no question like it. Fixed the same day: Claude now passes both amounts and code works out the difference.

## Claude asks for the emergency target the plan already has (Dec 24, 2026)

"When will I reach my emergency target?" gets a question back asking for the amount. The model never sees the plan's amounts, and nothing told it that the plan has a target. Fixed the same day: it is now told that a target exists, without the amount.

## Browser tests could block each other (Dec 24, 2026)

The server reads one typed question at a time. The browser tests ran side by side against one server, so two of them could ask at the same moment and one got "Another question is being read". It happened once in the runs after M3, and could have failed a pull request at random. The tests that send a typed question now take turns. The others still run side by side.

## A review went round in circles over missing tests (Dec 25, 2026)

An M4 ticket asked for a test behind every rule that checks Claude's text. The code was right from the start, but three reviews in a row each found different untested details, and Foreman stopped at its limit of three. Fixed by breaking the code on purpose in 37 ways and adding a test for each break that went unnoticed. Next time, list the edge cases in the ticket.

## An explanation and a key fact could be a dollar apart (Dec 25, 2026)

The ticket said to work out the difference from rounded totals. The key facts round the exact difference. In about a quarter of the plans compared, the two amounts on the same card differed by $1. The reviewer checked against the ticket, so it passed. Found by comparing with a separate version after the run. Both now round the same way.

## Claude gave wrong reasons with the right numbers (Dec 25, 2026)

Some explanations said a one-off cost lost growth, or left out the money from full accounts when saying how cash recovered. Every number was right, so no check could refuse them. Found by reading the explanations. Code now states both facts, so Claude does not have to guess. Others may remain.

## A test command came out garbled when typed (Dec 30, 2026)

A test case in the M5 results page ticket used doubled backslashes. They were halved when the reviewer typed the command, so it printed the wrong thing although the page was right. The reviewer wrote "pass (see note)", Foreman accepts only a plain "pass", and the review was rejected. Fixed by building the backslash inside the command. Next time, leave backslashes out of commands in tickets.

## Models show 5 years when "later" has no date (Dec 30, 2026)

"How much will I have later?" should get a question back about when. In the M5 scoring, 7 of 9 tries showed the plan over 5 years instead, which is what WhatIf uses when no time is given. The answer says "5 years", so the guess can be seen. Not fixed. It is a held-out question, so the prompt should not be adjusted to fit it. Later the same day, Sonnet 5.6 did it in 2 of 3 tries and Opus 5.6 in none.

## Reasons written by hand were wrong at some slider positions (Dec 30, 2026)

The new public page gives a short reason under each answer. Two of the first ones did not always hold. One said a pay cut comes out of what Sam saves, but above about 23% Sam spends more than comes in. Another said a bonus all goes into the RRSP and grows there, but it fills the RRSP sooner, so most of the extra ends up in cash. Found by running the calculator at every slider position. Both were reworded, and a test now checks every reason that way.

## Pointing at a line chart showed "gap: $NaN" (Dec 30, 2026)

The redesign shades the space between the two lines. The chart library treats that shading as a third line, so the box that appears on hover listed it as "gap: $NaN". It was live for a few hours. The shading was marked as hidden, but the library honours that only in its own box, not in ours. The browser test only looked for the right words and did not notice an extra line. Found while rehearsing the video. Fixed, and the test now checks the whole list.

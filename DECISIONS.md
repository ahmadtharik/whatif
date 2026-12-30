# Decisions

Main choices, what else was possible, and why. Newest last.

## Next.js and TypeScript (Dec 22, 2026)

The same stack as the Investment Planner, so the chat panel can move there later. Plain TypeScript with no dependencies was the other option, but the panel would have needed a rewrite.

## The model writes one query, code does the math (Dec 22, 2026)

The other option was letting the model call several calculation tools. One structured query is easier to show, correct and score.

## The calculator never rounds (Dec 22, 2026)

It keeps full precision and the page rounds for display, as the planner does. Yes-or-no checks, such as "is cash below zero", allow half a cent so tiny floating-point errors do not count.

## Month 0 counts for "first month" results (Dec 22, 2026)

If the emergency target is already met at the start, the answer is month 0, not month 1.

## An extra contribution is still paid when the surplus is negative (Dec 22, 2026)

The rules in HANDOFF.md say a negative surplus contributes nothing, then say extra contributions are paid from cash. We read the first rule as covering only the regular split. Cash can go below zero, and the result says when.

## Charts wait for M2 (Dec 22, 2026)

Recharts, the planner's chart library, is not installed until something uses it.

## Version 1 leaves out tax, RRSP refunds, inflation and currency conversion (Dec 22, 2026)

Each one adds rules that are easy to get wrong, and the comparison between two plans is still useful without them. The page says they are left out.

## The public demo uses prepared questions only (Dec 22, 2026)

The other option was live questions through a free model tier. Free limits change and can run out, which would break the demo. Prepared questions cost nothing and still use the real calculator.

## Claude through Ahmad's plan is the model (Dec 22, 2026)

The other option was a local model plus a free online one. One provider is less to build and test, and it adds no cost. The model interface allows others later.

## Income and expenses can change by an amount (Dec 22, 2026)

The first design allowed a new amount or a percent. "Rent goes up $300" would then make the model add $300 to the current rent. Letting code do that keeps the model away from arithmetic. Calendar months such as "2027-07" are allowed for the same reason.

## A different return applies to both plans when something else changes too (Dec 22, 2026)

"Add $500 a month, at 4%" should show what the $500 does. If only the changed plan used 4%, the result would mix two effects. When the return is the only change, it is the thing being compared, so it applies to the changed plan only.

## The default TFSA limit moves to $7,500 in M1 (Dec 22, 2026)

That is the CRA's figure for 2027. The worked examples were made with $7,000, so their tests keep that number instead of new expected results.

## Core files import each other with .ts endings (Dec 22, 2026)

Node can then run the calculator directly, with no build. Foreman's reviewer uses this to check results without relying on the builder's tests.

## The repo is public and main is protected (Dec 23, 2026)

Foreman has to read check results, and its tokens can only do that on a public repo. The other options were a token that reaches every repo, or changing Foreman. Being public also allows protection: nothing reaches `main` without a pull request and a passing `check`, and nobody can bypass that. The figures here are made up.

## Key facts in M2 are written by code (Dec 23, 2026)

A chart alone does not say why the lines bend, for example that the TFSA is full. The other option was to wait for the model's explanation in M4. Short sentences filled in by code need no model, cannot invent a number, and stay useful as the fallback when a model's text is rejected.

## Browser tests use the Chrome already installed (Dec 23, 2026)

In M1 the reviewer had no browser and read the page's HTML. That is not enough for charts and a slider. Playwright can use the Chrome on this computer and on GitHub's machines, so there is no browser to download.

## Chart axes use our own steps (Dec 24, 2026)

Recharts chose steps such as $10.5K, which are hard to read. Its option for round steps left as much as 61% of a chart empty. A small function in `src/panel/chartParts.tsx` now picks round steps and stops at the last one the data needs. It only sets the scale. The amounts shown still come from the calculator.

## The model copies numbers and code converts them (Dec 24, 2026)

The calculator needs 4% as 0.04 and $6,000 a year as $500 a month. Asking the model for that would make it do arithmetic. In M3 it writes the numbers as the visitor typed them, and code converts them. A trial on Dec 24 with 14 made-up questions, run once each on Haiku and Sonnet, gave 28 replies in the right format. The readings looked right, with two differences: which month "rent goes up 300" starts when "next January" comes later in the sentence, and whether to decline or ask back when told to ignore the rules. It was too small to measure accuracy. That is M5.

## The model never sees the plan's amounts (Dec 24, 2026)

The model only has to read the question, so it gets the text, the start month and the earlier query. Balances, income and expenses stay out. This protects privacy when WhatIf moves to real data, and leaves the model nothing to calculate with. The cost is that "invest half of my savings" gets a question back.

## The model passes an old and a new amount, and code subtracts (Dec 24, 2026)

"Rent goes from $1,400 to $1,650" had no form in the draft, so Claude either set all spending to $1,650 or subtracted by itself. The draft now has `{ difference: { was: 1400, now: 1650 } }`. The other option was a stricter instruction alone, but with nowhere to put the two amounts Claude would still have to pick a wrong form. In a retest on real Claude, all 18 tries that gave an old and a new amount used the new form, and the 20 questions from the M3 run were read as expected. This is still a small trial.

## The emergency target is always in the key facts (Dec 24, 2026)

It was shown only when the two plans differed. "When do I reach my emergency target?" changes nothing, so its answer would not have said. The line now always appears, as a full account's month already does. If neither plan reaches the target, it says so.

## Explanations have blanks that code fills in (Dec 24, 2026)

In M4 the model writes a sentence such as "its room runs out in {tfsaFull}", and code puts in the month. The other option was to send the results and check that every number in the text appears in them. That check would accept a real amount used for the wrong thing, and it would mean sending the plan's amounts. In a trial of ten questions, twice each, both ways read about equally well. Neither way can catch a wrong reason with no number in it.

## Code states causes that Claude would guess at (Dec 25, 2026)

When an explanation gives a wrong reason, the fix is to have the calculator work out the missing fact and say it in words, such as "the TFSA and RRSP are the same in both plans". The other option was to add more rules to the instructions. That was not enough on its own: the instructions already said that money leaving cash loses no growth, and Claude still got it wrong.

## Both missed questions keep their expected answers (Dec 30, 2026)

In the M5 scoring, the models missed two questions: "How much will I have later?" and, on Opus only, "Will the market go up next year?". Both answers they gave could be defended. The expected answers were agreed before the run, so they stay as they are and the misses count. Changing them after seeing the results would make the score mean less.

## The demo shows saved replies from the test run (Dec 30, 2026)

Visitors cannot type their own questions, because that would need paid access to a model. Without something in its place, the demo would never show WhatIf reading plain English. It now has five typed questions with the replies Claude gave in the published M5 run, and says they are saved and picked. The other option was a video alone, which nobody can try. A test fails if the replies stop matching the results file.

## Explanations in the demo are written ahead of time (Dec 30, 2026)

Claude wrote one for each prepared question, and each was read by hand. Of the first eight, one gave a wrong reason (it said higher rent is paid from cash) and two read badly, so Claude was asked for those three again. The words were never edited. An explanation shows only at the settings it was written for, because moving the slider can make its reason wrong.

## The questions sit beside the answers on a wide screen (Dec 30, 2026)

The spec lists the page from top to bottom, with an open answer before the questions. On a computer that would push the questions below the first screen, so they are in a second column. A phone keeps the order in the spec. A "Skip to the questions" link lets a keyboard pass the open answer.

## The demo runs on Vercel's free plan (Dec 30, 2026)

The Investment Planner already runs there, it is made for Next.js, and the free plan cannot create a bill. GitHub Pages was the other free option, but it cannot run the small server the site uses, so there would have been two setups. Only `main` is published, which `vercel.json` sets. No key or model setting is stored there, so typed questions stay off.

## The public page shows one question at a time (Dec 30, 2026)

The first public page put Sam's figures, an open answer, two lists of questions and the notes on one screen, and it felt crowded. It now shows one question with its answer, and the rest are one click away. The colours are those of Foreman's plan page. They were chosen from several tried as prototypes, including mint, white, blue and pink.

- **A picked question is typed out, then read, then worked out,** in about a second and a half. The page says that it is a prepared demo and that Claude's words were saved. With reduced motion on, nothing is typed.
- **Claude's explanation stays when the slider moves.** Hiding it left a gap that confused people. It is headed with the amount it was written for, and a line says so when the slider is elsewhere. This replaces the rule from earlier the same day.
- **One or two sentences under each amount say why,** and follow the slider. They are written by hand, and a test checks each claim against the calculator at every slider position.
- **The time span control is gone from the public page.** The key facts, the table and the query are behind "Check the numbers".
- **With a model on, the page keeps the panel with a text box,** in the same colours. That panel is the part meant for the Investment Planner.

## One bar for each account, with the difference in words (Dec 30, 2026)

The bar chart had two bars for each account, and the reader had to compare them by eye. Now one bar shows the changed plan, a line across it marks the current plan, and the difference is written beside it. Every amount is on the chart, so the axis and the hover box are gone.

## Every miss gets a written review (Dec 30, 2026)

The results page said what each model got wrong, but not why. Each missed question now has a review in `evals/reviews.json`: what happened, how it was scored, the likely cause and what was done. The models were not asked why, so the cause comes from comparing the reply with the instructions, and the page says it is only likely. The site's accuracy page shows the same reviews. A review belongs to one run, so a new run starts with none, and a test fails until its misses are explained.

## Newer models are added beside the old ones (Dec 30, 2026)

Sonnet 5.6 and Opus 5.6 were asked the same 50 questions, 3 times each, with the same instructions. They sit beside the 5.5 models, whose tries were kept as they were, so the versions can be compared. `npm run eval -- --add` does this, and refuses if the questions or instructions have changed. Opus 5.6 missed nothing. Sonnet 5.6 missed the same two questions as the others. The demo still shows Sonnet 5.5's saved replies.

## The demo video is recorded by a script (Dec 30, 2026)

The plan was for Ahmad to record it by hand. A script now clicks through the live site, and types two questions to real Claude on this computer, while Chrome is filmed. The page is enlarged to 150% before filming, not afterwards, so the text is sharp at 1920 x 1080. Captions say which parts are the prepared demo and which are live, and that the waits are shortened. The file is attached through GitHub and is not in git. The site links to it in the README, where it plays in the page.

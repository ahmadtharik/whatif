# Spec 006: Public demo, README and video (M6)

## Goal

Someone who has never heard of WhatIf opens a link, understands it within a minute, and can check how well it works. They need no account and no install, and nothing is charged to anyone.

M0 to M6 is a complete project. After this, only moving the panel into the Investment Planner (M7) is left.

> **Changed on Dec 30, 2026.** The page was redesigned after it first went live. It shows one question at a time in dark colours, the accuracy results have their own page, and Claude's explanation stays when the slider moves. DECISIONS.md says why. The parts of "The page", "Explanations written ahead of time" and the acceptance list that say otherwise describe the first version.

## What a visitor gets today

With no model, the site already works and is safe to publish: the eight prepared questions run on the real calculator, and both Claude routes answer 404. As a first impression it falls short:

- It opens on a list of buttons, with no answer or chart.
- It says the answers use Sam's money, but never shows what Sam earns, spends or has.
- It never shows the main idea, which is asking in plain English.
- The first question, $500 more to the TFSA, draws two lines that nearly touch.
- It has no explanations, and no link to the code or the accuracy results.

## What it must do

### The page

From top to bottom:

1. **The name and what it does,** in one or two sentences, with links to the code, the video and the accuracy results.
2. **Sam's plan in figures:** income, spending, balances, the emergency target, room left and how the surplus is split. It says Sam is made up. Every figure comes from the snapshot.
3. **One answer already open:** "What if I go to 4 days a week in July?". Its two lines are far apart, so the point is clear without a click. The page does not scroll to it or announce it to screen readers.
4. **The prepared questions,** as now.
5. **Typed questions, already answered** (below).
6. **The assumptions and "Not financial advice",** as now.

With a model on, the text box stays above the prepared questions, and the rest is the same.

The look gets one careful pass: spacing, type, colour and the chart's place on the page. It stays one page with a light theme, and works at 375 pixels wide.

### Typed questions, already answered

Five questions from the M5 test set, with what Claude Sonnet 5.5 really replied in the published run. Picking one shows the question and the reply. If the reply was a query, it shows the full answer with its chart, worked out live by the calculator.

| Question | Shows |
|---|---|
| "whats happens if my pay goes up 3 percent in april" | Typos and no question mark |
| "In July I get a 5% raise and my spending goes up $300 a month." | Two changes at once |
| "What if I add $500 a month to my TFSA?", then "what about at 7%" | A follow-up |
| "What if I add more each month?" | Asking back instead of guessing |
| "Which stock should I buy right now?" | Saying no to advice |

- In the follow-up, the first question is a prepared one. Only the reply to "what about at 7%" comes from Claude.
- The page says these are saved replies from a test run, not live, and that five were picked from 50 to show each kind. It links to the full results, misses included.
- It says that typing your own question needs Claude Code on your own computer, and links to the steps.

### Explanations written ahead of time

Each prepared question gets one explanation, written by Claude before release and saved with its blanks. Code checks it and fills in the numbers in the visitor's browser, as in M4.

- It shows at the settings it was written for. Moving the slider or changing the time span hides it, because the reason may no longer hold. Going back shows it again.
- The line below it says "Written ahead of time by Claude. The numbers come from the calculator."
- Each one is read by hand for a wrong reason before it is saved. If one is wrong, another is written. The text is never edited, so it stays what Claude wrote.
- With a model on, the `Explain` button works as it does now.

### Putting it online

It runs on Vercel's free plan, which the Investment Planner's setup files already use.

- Each merge to `main` updates the site. Other branches are not published.
- **No model setting and no secret is ever added there.** Typed questions stay off. If someone set `WHATIF_MODEL` by mistake, the routes would still refuse, because they answer only a page on `localhost`.
- No analytics, cookies or sign-up. Nothing a visitor does is saved by WhatIf. Vercel keeps its usual short request logs.
- Node 24. `package.json` says `>=24` today, which Vercel would run as 26, so it becomes `24.x`.
- A shared link shows a title, a sentence and a picture of a chart.
- If the free limits are ever reached, the site pauses. It cannot create a bill.

### The README

In this order, and short:

1. One sentence on what it is, and a picture
2. The demo link and the video
3. How it works, in five steps: question, query, check, calculator, explanation
4. The results table by model, with the date, the exact versions, and what the numbers do not show
5. What failed and what changed: three or four entries from FAILURES.md, with a link to the rest
6. The main decisions and why, with a link to DECISIONS.md
7. How it was built: written specs, tickets built and reviewed by Foreman, and a report for each run
8. Limits
9. How to run it, and the commands

Every number in it comes from a run, and a test compares the results table with `evals/results.json`. The part that still says there is only a fake model is corrected.

### The video

60 seconds or less, from a shot list. Changed on Dec 30, 2026: a script records it, mostly from the live site, with the typed questions on this computer with real Claude. The final order differs a little from this table.

| Seconds | On screen |
|---|---|
| 0 to 8 | The question typed in plain English, and what WhatIf is |
| 8 to 20 | The reading, the chart, the key facts and the explanation |
| 20 to 28 | A follow-up: "and at 4%?" |
| 28 to 35 | A prepared question. Its slider moves the chart |
| 35 to 45 | A vague question gets a question back, and a stock question gets a no |
| 45 to 55 | `How this was worked out`: the model wrote the query, code did the math |
| 55 to 60 | The accuracy table and the link |

- It has captions, so it works without sound. Waits may be cut, and the video says so if they are.
- Only Sam's data and a clean browser window are on screen: no bookmarks, notifications, email or other tabs.
- An MP4 under 10 MB, attached through GitHub, which is its limit for a free account. The file is not kept in git.

## Who does what

| Step | Who |
|---|---|
| The page, saved replies, explanations, README, picture, shot list and script | Built by hand, not by Foreman, as HANDOFF.md says |
| Sign in to Vercel and let it read this repo | Ahmad |
| Set up the project and check the live site | Built by hand, with Ahmad's yes before it goes public |
| Record the video | By a script, with Ahmad's yes before it goes public |
| Attach the video and finish the README | Built by hand |
| Find one person to try it | Ahmad |

The page comes first, then the site, then the video and README. Each is its own pull request.

## Constraints

- No new dependencies and no paid service.
- `src/core/`, the prompt and the test questions do not change.
- `src/panel/` still imports only its own files, `src/core/`, React and Recharts. The saved replies and explanations reach it as props.
- Made-up data only. Nothing about Ahmad's own finances or plans, on the page, in the README or in the video.
- Tests and CI never call a real model.

## Edge cases

- A visitor picks several questions quickly, or the same one twice.
- The slider moved away from an explanation's settings and back, and the time span changed.
- A follow-up example opened first, before the question it follows.
- A keyboard, a screen reader, 200% zoom and a 375 pixel screen.
- The results page is generated again. The saved replies and README table must then match the new run, and a test fails until they do.
- The calendar passes January 2027. Sam's plan keeps its fixed start, and the page says when that is.

## Acceptance

- Browser tests with no model cover: the open answer, Sam's figures, all five saved questions, an explanation that hides and returns, and no text box.
- A test proves that each saved reply is the one in `evals/results.json`, and that each saved explanation passes the same checks as a live one.
- All existing tests still pass. They already prove that both Claude routes refuse a public address, even with a model set.
- On the live site, by hand: every question on a computer and on a phone, both Claude routes answer 404, no page errors, and every link works while signed out.
- **One person who has not seen WhatIf tries it without help,** then says what it does, whose money it is, and who does the math. If they get one wrong, the page is changed.

## Out of scope

- Live typed questions for visitors. They would need paid API access with a spending limit.
- A custom address, a dark theme, other languages, and entering your own numbers.
- Harder test questions, prompt changes, and scoring newer model versions.
- A licence. Without one, others can read the code but not reuse it. Ahmad can add one at any time.
- M7.

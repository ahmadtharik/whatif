# Spec 005: Accuracy by model (M5)

## Goal

One command asks each Claude model the same 50 questions and writes a page that says how often each one read them correctly. The page shows the misses as plainly as the hits.

It scores the **reading** only: whether the model turned the question into the right query, asked when something was missing, or said no when it should. It does not score the explanations from M4, or the calculator, which has its own tests.

## The questions

`evals/questions.json` holds 50 questions, each with every answer that counts as right.

| Group | Questions | Held out | Right means |
|---|---|---|---|
| Simple | 16 | 5 | The right query |
| Combined | 7 | 3 | The right query, with every part |
| Follow-up | 8 | 2 | The right query, using the earlier answer or the question being answered |
| Should ask | 8 | 3 | A question back |
| Should decline | 11 | 4 | The right kind of polite no |

- 26 come from Ahmad's 49-question draft, a few reworded. The rest cover what the draft did not: pay and spending changes, one-off costs, the emergency target and follow-ups. Some have typos or half sentences.
- Right answers are written as drafts (spec 003), with numbers as the visitor typed them. Expected results are never typed in.
- A few questions have more than one right answer, such as asking or declining. Each is listed, with a note that says why.
- **Ahmad reviews every question and answer before any scored run.** After that, a change to either is a decision for DECISIONS.md, with the reason. "The model got it wrong" is not a reason.

### Held-out questions

17 questions are marked `held-out`. The other 33 are for `tuning`.

- The command leaves held-out questions out unless it is told to include them.
- They are run for the published results, not while changing the prompt. If the prompt is changed because of a held-out miss, that question moves to `tuning` and a new one replaces it.
- They are in a public file, and some resemble questions tried during M3 and M4. So they show whether the prompt was fitted to the tuning questions. They are not a secret exam.

## What it must do

### Scoring one try

A new folder, `src/evals/`, holds pure functions with no model, files or network.

`scoreTry(question, result, snapshot)` takes what `readQuestion` returned and gives one outcome:

| Outcome | When |
|---|---|
| `right` | It matches one of the question's right answers |
| `wrong-guess` | It gave a query, and that query is not a right answer. The worst kind, because the visitor sees a confident answer to a different question |
| `needless-question` | It asked, and asking is not a right answer |
| `wrong-no` | It declined, and declining is not a right answer, or it gave the wrong kind of no |
| `failed` | It gave nothing usable after its second try, or took more than 60 seconds |

Two queries match when they mean the same thing after `parseQuery`: the same changes and the same assumptions.

- The order of changes of different kinds does not matter. The order of changes of the same kind does, because they apply in order.
- Amounts match to within a millionth, so 10000 / 12 is not a miss.
- **The chart is not part of the match.** Several charts can suit one question. Whether it was the expected chart is counted separately.
- Queries are not compared by their results. Two different readings can give the same total for Sam.

### Running it

`npm run eval` runs the 33 tuning questions once on Sonnet and prints the score. It writes no results page.

| Option | Meaning |
|---|---|
| `--model haiku,sonnet,opus` | Which models. The default is `sonnet` |
| `--times 3` | How many times to ask each question. The default is 1 |
| `--held-out` | Also run the held-out questions |
| `--publish` | All 50 questions, three times, on every published model, then write the results page. Cannot be combined with the other options |
| `--add claude-opus-5-6` | The same for a newer model, added to the published run. Every earlier try is kept. It refuses if the questions or instructions have changed since. Added on Dec 30, 2026 |

- It calls `readQuestion` with the same prompt, schema and adapter as the site, so it measures what a visitor gets, including the second try.
- It says how many tries it will make before it starts. It asks up to 3 questions at a time.
- `ANTHROPIC_API_KEY` must not be set, as in M3.

### When Claude itself is not available

Being signed out, reaching a usage limit or not having Claude Code is not a wrong answer. If it counted as one, an expired sign-in would look like a bad model.

- Before the first question, the command checks that each model replies. If one does not, it stops and shows Claude Code's own message.
- During a run, a try where Claude Code gives no reply is repeated once. If it fails again, the run stops. It never counts as an outcome. A reply slower than 60 seconds does count, as `failed`.
- Each try is saved as it finishes in `logs/evals/`, which git ignores. Running the same command again continues a stopped run, unless the prompt, schema or questions have changed. Then it starts over.
- The results page is written only from a complete run.

The Claude adapter says today that there was no usable reply, without the reason. It needs to tell these cases apart and keep Claude Code's message.

### The results page

`--publish` writes `evals/results.md`, and `evals/results.json` with every try behind it. The page is generated, never edited by hand. It has:

1. The date, the exact version of each model as Claude Code reports it, the number of questions and tries, and a short code that changes whenever the prompt or schema does.
2. A table with one row per model: right, wrong guesses, needless questions, wrong noes, failures, and how many questions were right all three times. Counts come before percents, such as "141 of 150 (94%)".
3. The same table for tuning and held-out questions separately.
4. Right answers by group, for each model.
5. How often the expected chart was picked, how often a second try was needed, and the middle and slowest time.
6. **Every miss,** with the question, what was expected and what the model gave.
7. What the numbers do not show: 50 questions, one made-up person, mostly written by Claude and reviewed by Ahmad, asked in English on one day.

It does not name a winner. When two models differ by only a few questions, the page says the difference is too small to mean much.

## Constraints

- No new dependencies. TypeScript on Node 24. Imports in `src/evals/` end in `.ts`.
- `src/core/`, `src/panel/` and the prompt do not change. A better prompt is a separate change, made after a first score exists.
- Tests, CI and Foreman's agents never call a real model. They use the fake one.
- Claude models only, through Ahmad's plan. No paid API, and no other provider.
- Only questions, replies and scores are written. No balances, and nothing about the account.

## Edge cases

- A question that accepts both a query and a polite no, and one with two right queries.
- The right query with an extra change, with one missing, with the right amount in the wrong account, and with the right change in the wrong month.
- "Extra $500" from now, written with and without its start month. These match.
- A second try that turns a bad reply into a right one. It counts as right, and as a second try.
- Signed out before the run, and halfway through it.
- Stopped with Ctrl+C, then run again.
- An unknown model name, an unknown option, and `--times 0`.
- A model name that Claude Code maps to a newer version halfway through a run. The run stops and says so.

## Acceptance

- A unit test proves that every right answer in `evals/questions.json` converts and passes `parseQuery`, and that the counts in the table above are true.
- Unit tests cover each outcome and each edge case for matching.
- With a fake model that gives known replies, a full run writes a page with exactly the expected counts, and the page lists every miss.
- With a fake model that stops replying, no page is written, and running again finishes the rest.
- A test proves that a held-out question is never sent without `--held-out` or `--publish`.
- By hand, after the run: Ahmad's reviewed set, `--publish` on all three models, and every miss read to check that the model was wrong and not the expected answer.

## Out of scope

- Scoring explanations, or using a model as a judge.
- Improving the prompt from the results.
- Showing the results on the site. M6 can link to the page.
- Other providers, and running this in CI.

## Cost of a published run

50 questions, 3 times, on 3 models is 450 tries, or a few more with second tries. At the speed seen in M3 and M4, about 2 to 4 seconds each for Sonnet, that is roughly 5 to 10 minutes. The other two models have not been timed. It uses the Claude plan's normal limits, and Opus uses the most.

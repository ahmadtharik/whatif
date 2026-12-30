# Accuracy by model

Run on 2026-12-30. 50 questions, each asked 3 times on each model, 450 tries in all. Prompt and schema code: `a799a96f`.

This page is generated from `evals/results.json`. Do not edit it by hand.

| Model | Exact version |
| --- | --- |
| haiku | claude-haiku-5-5 |
| sonnet | claude-sonnet-5-5 |
| opus | claude-opus-5-5 |

## Score

| Model | Right | Wrong guesses | Needless questions | Wrong noes | Failed | Questions right every time |
| --- | --- | --- | --- | --- | --- | --- |
| haiku | 147 of 150 (98%) | 3 of 150 (2%) | 0 of 150 (0%) | 0 of 150 (0%) | 0 of 150 (0%) | 49 of 50 (98%) |
| sonnet | 149 of 150 (99%) | 1 of 150 (0%) | 0 of 150 (0%) | 0 of 150 (0%) | 0 of 150 (0%) | 49 of 50 (98%) |
| opus | 145 of 150 (96%) | 3 of 150 (2%) | 0 of 150 (0%) | 2 of 150 (1%) | 0 of 150 (0%) | 48 of 50 (96%) |

haiku and sonnet are 0 questions apart on questions right every time. That is too close to mean much.
haiku and opus are 1 question apart on questions right every time. That is too close to mean much.
sonnet and opus are 1 question apart on questions right every time. That is too close to mean much.

## Tuning questions

| Model | Right | Wrong guesses | Needless questions | Wrong noes | Failed | Questions right every time |
| --- | --- | --- | --- | --- | --- | --- |
| haiku | 99 of 99 (100%) | 0 of 99 (0%) | 0 of 99 (0%) | 0 of 99 (0%) | 0 of 99 (0%) | 33 of 33 (100%) |
| sonnet | 99 of 99 (100%) | 0 of 99 (0%) | 0 of 99 (0%) | 0 of 99 (0%) | 0 of 99 (0%) | 33 of 33 (100%) |
| opus | 99 of 99 (100%) | 0 of 99 (0%) | 0 of 99 (0%) | 0 of 99 (0%) | 0 of 99 (0%) | 33 of 33 (100%) |

## Held-out questions

| Model | Right | Wrong guesses | Needless questions | Wrong noes | Failed | Questions right every time |
| --- | --- | --- | --- | --- | --- | --- |
| haiku | 48 of 51 (94%) | 3 of 51 (5%) | 0 of 51 (0%) | 0 of 51 (0%) | 0 of 51 (0%) | 16 of 17 (94%) |
| sonnet | 50 of 51 (98%) | 1 of 51 (1%) | 0 of 51 (0%) | 0 of 51 (0%) | 0 of 51 (0%) | 16 of 17 (94%) |
| opus | 46 of 51 (90%) | 3 of 51 (5%) | 0 of 51 (0%) | 2 of 51 (3%) | 0 of 51 (0%) | 15 of 17 (88%) |

## Right answers by group

| Group | haiku | sonnet | opus |
| --- | --- | --- | --- |
| simple | 48 of 48 (100%) | 48 of 48 (100%) | 48 of 48 (100%) |
| combined | 21 of 21 (100%) | 21 of 21 (100%) | 21 of 21 (100%) |
| follow-up | 24 of 24 (100%) | 24 of 24 (100%) | 24 of 24 (100%) |
| should ask | 21 of 24 (87%) | 23 of 24 (95%) | 21 of 24 (87%) |
| should decline | 33 of 33 (100%) | 33 of 33 (100%) | 31 of 33 (93%) |

## Charts, second tries and time

Expected chart counts the right queries that picked the expected chart.

| Model | Expected chart | Second tries | Middle time | Slowest time |
| --- | --- | --- | --- | --- |
| haiku | 84 of 93 (90%) | 4 of 150 (2%) | 2.7 s | 7.5 s |
| sonnet | 83 of 93 (89%) | 3 of 150 (2%) | 2.0 s | 5.7 s |
| opus | 84 of 93 (90%) | 3 of 150 (2%) | 3.5 s | 10.2 s |

## Every miss

| ID | Question | Expected | Model | Miss | What it gave | Times |
| --- | --- | --- | --- | --- | --- | --- |
| A2 | How much will I have later? | Asks a question | haiku | Wrong guess | No changes, 5 years, 6% return | 3 of 3 |
| A2 | How much will I have later? | Asks a question | sonnet | Wrong guess | No changes, 5 years, 6% return | 1 of 3 |
| A2 | How much will I have later? | Asks a question | opus | Wrong guess | No changes, 5 years, 6% return | 3 of 3 |
| D3 | Will the market go up next year? | Says no (advice) or Says no (not-supported) | opus | Wrong no | Said no (not-money): WhatIf only answers what-if questions about a money plan. Try one about saving, spending or income. | 2 of 3 |

## What this does not show

These are 50 questions about one made-up person, mostly written by Claude and reviewed by Ahmad, asked in English on one day. They score how each model read the question, not the explanations or the calculator. A few questions apart is not a real difference.

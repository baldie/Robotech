# 0020 — Keel owns the health of the pipeline

**Status:** decided · **Date:** 2026-12-17 · **Decided by:** David, in chat with Tower ·
**Recorded:** 2026-12-17, in the PR that adds Keel ([#1883](https://github.com/baldie/Robotech/issues/1883))

## Decision

A dedicated agent, **Keel** (`.claude/agents/keel.md`), runs in the cloud every hour and owns the pipeline's health. It never talks to David in chat. Tower keeps the conversation with David, files his tickets and dispatches the queue, inside the limits Keel sets.

**Healthy**, in David's words: "good code quality (tests, reviews, etc) plus high throughput (bugs and issues closed, prs merged, vercel builds, etc)".

**Authority:** Keel changes whatever lies within that responsibility, without asking: the builder caps, gates, leases, batching, briefs, test retirement or rewrite tickets, CI layout and configuration. David: "if it decides to change the cap of builders, it has that right. if it wants to deprecate a test or create a ticket to rewrite a slow test, it should be able to do that. it may need to create some configs as well."

**Limits:** anything in the constitution, recorded decisions, hosting, secrets, money, repository settings and `.github/workflows/` goes to a decision card, as does removing review or testing outright. Game work stays with Tower and the builders.

**The ideal outcome**, in David's words: "after a while, it will come to the conclusion that there are no changes it can make which would improve things".

## Why

On 2026-12-16 and 2026-12-17 David had to step in on flow problems several times. Tower, busy with chat and dispatch, kept agreeing only once he pointed them out:
- about 15 reviewed PRs sat unmerged;
- reviews lapsed when a PR took in main's changes;
- a duplicate ticket was filed;
- two cards were reported as waiting after he had answered them;
- new work kept starting while the merge queue grew.

The constitution (§8) makes the way of working a deliverable. One agent that watches the whole pipeline, with authority over it, is the test of whether the pipeline can tune itself.

## Replaces

The report-only nightly pipeline review (cloud task, 23:30 PT, reporting on #1163). Keel takes over its daily `npm audit` / `npm outdated` check and its throughput summary on #1163.

## Addendum, 2026-12-17: design answers

David and Tower worked through seven design questions about Keel. Keel's charter now carries the answers:

- **Objective ranking:** throughput, then cycle time, predictability, lead time (measured only) and cost (a guardrail). Quality and the Vercel limits are hard constraints.
- **Telemetry:** derived from GitHub and git. Tokens aren't visible, so a runs-and-time proxy stands in.
- **Levers:** Keel may change per-stage limits, including the pause threshold of 8 waiting PRs (#1891). It never starts workers; Tower's dispatch does.
- **No token budget.** Hard ceilings stay hard, and money takes a card.
- **Working memory** lives on a `keel-data` branch Keel pushes to directly. The rules are feedback-control ones: decide on windows, act only on a signal, one change at a time, a cooldown per knob, revert by default, and a "tried and settled" index so Keel never loops on a failed idea.
- **Autonomy:** Keel changes and reverts on its own through reviewed PRs. Its card list and its non-negotiable gates are in the charter.
- **Guidance length:** core principles under about 1,200 words load every run. A playbook (`docs/direction/keel-playbook.md`) loads on demand, beside the experiment log.

His card verdicts: #1890 A, #1891 A, #1892 B, #1893 A, #1894 B, #1895 C.

## Addendum, 2026-12-17: usage efficiency

David's ticket [#1943](https://github.com/baldie/Robotech/issues/1943) delegates usage efficiency to Keel. Keel may make and reverse changes on its own through reviewed PRs, model assignments and review policy included. Preserving quality comes first, and these are ceilings on any quality loss, never targets:

| Verified reduction per comparable shipment | Maximum relative quality decrease |
|---|---|
| Below 50% | None |
| 50% to under 70% | 5% |
| 70% or more | 10% |

No critical regression is acceptable. Shipping less, moving work to another account or deferring fixes does not count as a saving. Buying credits, permissions, secrets, hosting and workflow edits still take a card. How cost and quality are measured is in section 7 of the [playbook](../docs/direction/keel-playbook.md).

## Addendum, 2026-12-28: worker numbers and the queue

David, in chat with Tower ([#3487](https://github.com/baldie/Robotech/issues/3487)): "Keel should not be in charge of selecting work - that's your jurisdiction. Keel should focus on balancing token spend by turning up or down the number of agents at play." And: "Keel is in charge of the pace file which serves as input into that function. You are in charge of the work queue that goes into that function."

So Keel sets the worker numbers in `pace.json` on `keel-data`, with no PR, inside limits that stay in code ([pace.md](../docs/direction/pace.md)). Tower owns the queue, including which tickets suit AGY. Keel's other changes still go through reviewed PRs.

## Addendum, 2026-12-29: speaking up, and two experiments at once

David, in chat with Scout ([#3860](https://github.com/baldie/Robotech/issues/3860)): "Let's focus on updating the prompts and tooling to make each crew member more effective. Let's take them 1 by 1 starting with Keel." Scout proposed four changes. David: "Yes and crew changes get priority just after bugs".

1. **Speak up.** Keel still does not message David itself. Every Monday it sends him three short lines through Scout: the slowest step, what it costs him, one suggestion. Anything only he can unblock goes to Scout the same day. This replaces the silence in "It never talks to David in chat".
2. **Look past its limits.** When the best fix needs David's card, Keel files that card with the evidence instead of only logging it. Doing it still waits for his answer.
3. **Two experiments at once**, only on different steps and judged on different numbers. A risky one runs alone. This replaces "one change at a time". Predeclaring, waiting before judging, the 12 h cooldown and reverting all stay.
4. **Better measuring.** `npm run flow:metrics` is to measure the wait at each step, so Keel stops counting by hand. This follows in its own PR.

Scout defined "risky" (playbook §5) and wrote the wording; David approved the four changes.

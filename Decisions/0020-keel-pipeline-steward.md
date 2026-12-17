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

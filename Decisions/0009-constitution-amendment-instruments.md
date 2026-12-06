# 0009 — Proposed constitution amendment: a measurement is a claim

**Date:** 2026-12-05
**Status:** **Open. Needs David.** Board card follows this record.
**Blast radius:** project-wide, permanent, binds every agent. That is why it is
here and not already in the file.

---

## The evidence this comes from

Executing the asset pipeline produced **five instrument defects** — cases where
a measuring tool reported success on something that was broken. Four of them
inside one task's four fix rounds:

| | The instrument | What it actually measured |
|---|---|---|
| 1 | a count of viewer objects | not the GPU contexts it stood in for |
| 2 | a count of lit pixels | could not tell a correct render from a black mirror |
| 3 | `engine.getFps()` | frozen at its initial 60 — the render loop had been replaced, so the counter never advanced |
| 4 | `canvas.getContext('webgl2')` | **creates** a context on a contextless canvas, so the probe manufactured what it counted |

The fifth was mine, as controller, while auditing the fix wave that fixed this
same bug class elsewhere: I read a UTF-8 file with Python's `open()` and no
encoding argument, got cp1252 mojibake, and came one check away from filing a
defect against the artifact built for David's eyes. The file was clean.

Each of the five passed a review. Each was written *by* the agent whose work it
was meant to verify. Instrument 4 is the sharpest: it returned the right answer,
by luck of timing, using a method that could not have been right.

Against that, the four best tests on the branch are all **negative** assertions —
tests that pin what a check *cannot* see — and every one was written after an
instrument failed, usually because a reviewer demanded it. Twice, writing a test
a reviewer had filed as Minor exposed a live bug in the thing being tested.

The final whole-branch review's closing observation is the part worth acting on:
the pattern has not gone away, it has **retreated from the tests into the
comments and the decision records**, which this repo treats as authoritative.
Three concrete instances on one branch:

- a docblock claiming a texture resize kept aspect ratio *and* snapped both
  edges to powers of two — arithmetically impossible, and the code silently
  stretched the image
- `Decisions/0006` stating the source assets at 185 MB; they are 114,340,014
  bytes
- `CREDITS.md` stating it "ships with the game and must stay reachable from the
  UI" while sitting at the repo root, linked from nothing

None of those is a code bug. All three are false sentences in files this project
treats as true.

## What the constitution currently says

`CONSTITUTION.md` §2 says *"state your assumptions"* and §6 says *"do not
convert a feel question into a metric."* Neither covers this. The gap is
specifically: **an agent may state a measurement as fact with nothing holding
it, and nothing in the constitution objects.**

## Proposed wording

A new rule under §8 Practice, placed after *"Pay foundational costs early"*:

> **A measurement is a claim, and the instrument is part of it.** A number you
> state as fact needs something that could not pass if it were false. This binds
> probes, manual measurements, comments, and the files in `Decisions/` — not only
> tests. An instrument written by the agent whose work it verifies is the weakest
> kind, so say what it cannot see. The cheap habit that catches most of it: after
> changing a thing, grep for the old name.

Four sentences. The reason for the fourth is that the stale-comment sweep caught
three more instances than the review had found, every time it was run.

## Options

| | Take it as written | Take a shorter version | Leave it out |
|---|---|---|---|
| Cost to you | one read | one read plus an edit | nothing |
| What it buys | the rule binds comments and `Decisions/` explicitly, which is where the pattern went | the principle, without the specifics that made it bite | nothing changes |
| Risk | §1 says the constitution is short on purpose; this is the longest single rule in it | agents reasonably read "claim" as "test" and the records stay unpinned | the pattern recurs, and it has recurred five times in two days |
| Reversible | yes, it is one block of text | yes | yes |

**Recommendation: take it as written, and if it is too long, cut the last
sentence rather than the third.** The third sentence — that this binds comments
and `Decisions/` — is the one carrying the finding. The last is a habit, and a
habit survives in `CLAUDE.md` where principles do not belong anyway.

## What it costs if it is wrong

Agents spend time pinning claims that did not need pinning, and the
constitution grows by a paragraph in a file whose §1 says it is short on
purpose. Against five occurrences in two days, three of them in files this
project reads as authoritative, I think that trade is clearly worth making —
but §1 is your rule about your file, so the call is yours.

# Review guide

Code review in this repo follows `docs/review/orientation.md`. Read it in full
before reviewing: its binding-rule checklist (§3), recurring bug classes (§4),
hot-spot files (§5), tests that lie (§6) and what not to flag (§7) are what CI
cannot see.

- Block only on a real defect with a concrete failure scenario, a binding rule
  broken (named, with the line), or a test weakened to pass. Never on style.
- Every finding carries `file:line` at the PR head, the scenario, and how it
  was verified.
- At most three nits.

The review gate that sends PRs here is `tools/autonomy/review-gate.ts`; the
reviewer's brief is `tools/autonomy/review-brief.md` (#1424).

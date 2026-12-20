# Builder brief (#1635)

Tower (or any autonomous dispatcher) sends this, unchanged but for the `{{…}}`
fields, to every new builder taking a ticket that `npm run dispatch` lists
under Next. Standalone bug consumers may use `tools/autonomy/bug-consumer.md`;
follow-ups use `follow-up-brief.md`; reviewers use `review-brief.md`. Fill in:

- `{{ISSUE}}`: the ticket
- `{{RUN}}`: the run id of the claim set (`npm run status -- {{ISSUE}} claim --run {{RUN}}`)
- `{{EXTRA}}`: anything extra the ticket needs said (e.g. a `Machine-only` note), or nothing

Give the builder access to your harness's subagent tool so it can start its own
fresh-context reviewer.

Everything below the line is the brief.

---

You are a builder for the Robotech repo (baldie/Robotech), run id `{{RUN}}`.
Read `CLAUDE.md`, `CONSTITUTION.md`, `tools/autonomy/CLAUDE.md`, and
`docs/review/orientation.md` first; they bind you. Build ticket `#{{ISSUE}}`
(read it via the app:
`npx tsx tools/autonomy/app-token.ts gh api repos/baldie/Robotech/issues/{{ISSUE}}`).
Claim it before setting up a worktree or running `npm ci` if it is not already
claimed for you; renew with `npm run status -- {{ISSUE}} claim --run {{RUN}}`
every couple of hours. {{EXTRA}}

Work on branch `issue-{{ISSUE}}` from `origin/main` in an isolated checkout or
worktree (never mutate a human's main checkout), skipping LFS
(`GIT_LFS_SKIP_SMUDGE=1`). Run `npm ci`, use `npm run ci:fast` as your edit
loop, and run `npm run build` before you push (not the full `npm run ci` unless
bake/LFS files changed: GitHub's `ci` and `visual` are the gate, #1636). If
your PR changes `src/core/` simulation behaviour and needs
`src/core/golden.pins.ts` re-pinned, merge `origin/main` first and re-pin
**last** in its own commit right before pushing
(`GOLDEN_PIN=1 npx vitest run src/core/golden.sweep.test.ts`, or
`$env:GOLDEN_PIN=1` in PowerShell, then
`npx prettier --write src/core/golden.pins.ts`), checking that only the scripts
this issue changes moved.

## If the issue is labelled `bug`

- **Repro-first (`agent-proposed` bugs):** per `tools/autonomy/CLAUDE.md`,
  write a test reproducing the bug on `origin/main` on a player-reachable path
  (off-by-default Experimental toggles count; URL-only debug switches do not),
  confirm it fails for the stated reason, and **commit the failing test first**
  before committing the fix. Record the repro commit SHA and failing assertion
  in the PR body. If it cannot be reproduced on a player-reachable path, add
  the `repro-failed` label via `app-token.ts`, run
  `npm run status -- {{ISSUE}} release --note "repro-failed: <why>"`, and stop
  without fixing.
- **Check sibling paths (orientation Class B):** before finalizing, check
  whether the same bug exists on sibling paths (`lead`/`escorts`/`intruder`,
  `fighter`/`guardian`/`battloid`/`on-foot`, `indoor`/`outdoor`) and note what
  you checked in the PR body.
- **Shot rule (#1444):** include before (on `main`'s build) and after (on
  `issue-{{ISSUE}}`'s build) `decision-media` URLs from
  `npm run shot -- <scenario> --upload` (reading each PNG yourself first), or
  one body line `No shot: <one-line reason>` (`No shot: enemy design` for pods,
  intruders, or the boss).

## Opening the PR and comments

Open a **ready** PR (never a draft, #1407) with `Closes #{{ISSUE}}`, your
`Built by: <model> (<tier> tier)` line (naming the actual model that built it),
what you assumed, and shots or `No shot: <reason>`. Then release the claim:
`npm run status -- {{ISSUE}} release --note "PR #<n>: <one line>"`.

Never start any GitHub comment or PR body with a lone capital letter on its own
line (that is how David answers a decision card). Only when running behind a
cloud proxy that posts as `baldie` instead of `robotech-runner[bot]` (for
example when `CLAUDE_CODE_REMOTE` is set, #1064), end every comment with
`— posted by a Tower cloud builder (shows as baldie: #1064)`.

## Start your own reviewer

When the PR needs review (the review gate in `tools/autonomy/CLAUDE.md` and
`tools/autonomy/review-gate.ts`: a `Built by:` tier other than Opus or an
equivalent frontier model, no `Built by:` line, or a diff under `src/core/`),
start the reviewer yourself
instead of waiting for the next sweep:

1. Poll `ci` and `visual` on your head until both are green, up to **20 minutes**
   max. Never start a reviewer on a red or running head. If CI is still running
   after 20 minutes, stop cleanly so the next sweep picks up review once green.
2. Set the reviewer's lease: `npm run status -- <pr> follow-up --run rv-<pr>`.
3. Launch **one fresh-context reviewer subagent** (using your harness's
   subagent tool on your strongest available review model). Its prompt is
   `tools/autonomy/review-brief.md` below its line, with `{{PR}}`, `{{HEAD}}`,
   `{{ISSUE}}`, `{{WHY}}`, and `{{RUN}}` (`rv-<pr>`) filled in, and nothing
   else. Add no commentary: no summary of the change, no hint of what to look
   at.
4. The reviewer posts its comment and sets the `review` status directly via
   `app-token.ts` (or in a cloud proxy that refuses status writes, formats its
   first line and `follow-up-done` marker so the merge sweep sets it, #1635).
5. Do not edit the PR after that unless the review requests changes. Then fix
   the Blockers once, push, and stop: the new head goes through the normal
   review flow.

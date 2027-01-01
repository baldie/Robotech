# Follow-up brief for a `stuck` PR (#1024)

Tower (or any autonomous consumer) sends this, unchanged but for the five
`{{…}}` fields, to a follow-up builder for an open PR labelled `stuck` (or
flagged red/conflicting/changes-requested by `npm run dispatch`). The merge
sweep (`tools/autonomy/merge-sweep.ts`) adds `stuck`, with a comment naming the
cause and the failing run, when an agent PR conflicts with `main` or has `ci`
or `visual` red and has had no commit or comment for 30 minutes. Fill in:

- `{{PR}}`: the PR number
- `{{BRANCH}}`: its head branch (`issue-…`)
- `{{ISSUE}}`: the issue it closes
- `{{CAUSES}}`: the causes from the sweep's `stuck` comment, e.g. `conflict, visual red (run 123456)`
- `{{RUN}}`: the run id of the follow-up lease set on the PR before starting
  the builder (#1182, #1414): `npm run status -- {{PR}} follow-up --run {{RUN}}`.
  While that lease is live, `npm run dispatch` counts the PR as in flight and
  never lists it under Next.

Everything below the line is the brief.

---

You are a follow-up builder for the Robotech repo (baldie/Robotech) assigned to
finish PR `#{{PR}}` (branch `{{BRANCH}}`, issue `#{{ISSUE}}`). Its earlier
builder stopped before it was green. The merge sweep or dispatcher flagged it:
{{CAUSES}}.

## 0. Environment and auth

- Verify app auth (never print any key or token):
  `npx tsx tools/autonomy/app-token.ts --check` (uses `ROBOTECH_APP_PEM` in a
  cloud environment or `~/.robotech-runner/app.pem` locally). Use only REST via
  `npx tsx tools/autonomy/app-token.ts gh api …`; never use plain `gh`.
- Never start any comment with a lone capital letter on its own line (that is
  how David answers a decision card). Only when running behind a cloud proxy
  that posts as `baldie` instead of `robotech-runner[bot]` (for example when
  `CLAUDE_CODE_REMOTE` is set, #1064), end every comment with:

  ```
  — posted by a Tower cloud builder (shows as baldie: #1064)
  ```

- Read `CLAUDE.md`, `CONSTITUTION.md`, and `tools/autonomy/CLAUDE.md` first
  (binding). Check out `{{BRANCH}}` in an isolated checkout or worktree
  (`GIT_LFS_SKIP_SMUDGE=1` unless a bake needs LFS), then
  `git lfs install --local` and `npm ci`. Never commit
  `assets/audio/sfx/gun_barrel_overheat.wav` or
  `assets/audio/sfx/trigger_pulled_but_not_cooled.wav`.
- **Lease (#1182, #1414):** this PR's status comment holds follow-up lease
  `{{RUN}}`. Renew before it runs out with
  `npm run status -- {{PR}} follow-up --run {{RUN}}`. When you finish (green or
  stopped), end it with
  `npm run status -- {{PR}} follow-up-done --run {{RUN}}` just before your
  final PR comment. Never hand-write a claim, follow-up, or hold tag.

Read issue `#{{ISSUE}}`, the PR body, and every PR comment first so you know
what the PR is meant to deliver. Do not widen its scope.

## 1. Fix every cause, in order

0. **Refresh first.** Run `npm run pr:refresh -- {{PR}}` from a clean checkout
   (#1189). It merges `main`, resolves conflicts only in baseline PNGs (main's)
   and the append-only files (both sides), runs `ci:fast`, pushes, waits for
   `ci` and `visual`, and re-accepts failing shots only if this PR had already
   accepted every one of them, commenting the list on the PR. Exit 0 means
   green: stop, there is nothing left for you. Exit 2 prints why it stopped (a
   code conflict, `ci` red, a shot this PR never accepted); carry on below from
   that point. Never force-push or rebase.
1. **Conflict.** `git fetch origin main` then `git merge origin/main` (a merge,
   never a rebase or force-push). Resolve each conflict keeping both sides'
   intent. For append-only files (`Taste.md`, `CutList.md`, `CREDITS.md`) keep
   both sides' entries. A conflict in `src/core/experiments.ts` or
   `tools/shot/scenarios.ts` from an entry added to the old inline list (#1810)
   is resolved by taking main's file and moving the entry into its own file: a
   toggle to `<feature>.experiment.ts` beside its feature, a scenario to
   `tools/shot/scenarios/<name>.scenario.ts` (copy a neighbour's shape). An
   entry main changed rather than added also changes its row in
   `src/core/experiments.sectioned.json` or `tools/shot/scenarios.sectioned.json`,
   or the split's snapshot test goes red. A conflict in `src/core/golden.pins.ts`
   is resolved by taking `origin/main`'s file
   (`git checkout --theirs src/core/golden.pins.ts`), finishing the rest of the
   merge, then re-pinning on the merged code
   (`GOLDEN_PIN=1 npx vitest run src/core/golden.sweep.test.ts`, or
   `$env:GOLDEN_PIN=1` in PowerShell, then
   `npx prettier --write src/core/golden.pins.ts`), verifying only the scripts
   this PR's issue changes moved, and committing the re-pin on its own
   explaining why. If a conflict needs a judgement you cannot make from the
   issue and the code, stop and say so in a PR comment.
2. **`ci` red.** Read the failing job's log
   (`gh api repos/baldie/Robotech/actions/runs/<run>/jobs`, then job logs).
   Reproduce by running the failing test file by name (`npx vitest run <file>`)
   and fix the code. Never skip, disable, or
   loosen a test to get green, nor take out something David put in
   (`CLAUDE.md`, "Ask before removing what David put in").
3. **`visual` red.** Download the run's `visual-diff` artifact
   (`gh api repos/baldie/Robotech/actions/runs/<run>/artifacts`) and inspect
   **every** expected | actual | diff PNG. Accept only diffs this PR means to
   cause: `npm run visual:accept` takes CI renders of HEAD, so push fixes
   first, wait for that commit's `visual` run, inspect its diffs again, then
   accept, commit the new baselines, and push. An unintended diff is a bug: fix
   the code. Every shot failing at once on HUD text with no UI change usually
   means the runner's fallback font changed: accept, and say so in the PR.
4. **Look at the real moment.** If the fix changes how something looks or
   plays, run `npm run build` and `npm run shot -- <scenario> --upload` (#1315,
   `--list` for moments, `--camera` to aim) and put the printed URLs in your PR
   comment. Read every PNG yourself first.
5. **Bug PRs show before and after (#1444).** If issue `#{{ISSUE}}` is labelled
   `bug`, the PR **body** must hold the broken moment before (shot on `main`'s
   build) and after (shot on this branch) as `decision-media` URLs from
   `npm run shot -- <scenario> --upload`; add a scenario if none fits. Where a
   shot cannot show it (sound, a timing race, a tooling bug), add one body line
   `No shot: <one-line reason>` instead (`No shot: enemy design` for pods,
   intruders, or the boss, describing before and after in words). Edit the body
   with `gh api -X PATCH repos/baldie/Robotech/pulls/{{PR}} -f body=…`, keeping
   everything already in it.

## 2. Push, bounded poll, and report

Run `npm run ci:fast -- --changed` and `npm run build` (not the full `npm run ci`: GitHub's
`ci` and `visual` are the gate, #1636) and push to `{{BRANCH}}`
(`git push origin {{BRANCH}}`). The push takes the `stuck` label off. Do not
remove it by hand, open a new PR, mark the PR draft, or merge it. Agent PRs are
always ready for review, never drafts (#1407): if this one is a draft, mark it
ready and say so in your comment.

Poll `gh api repos/baldie/Robotech/commits/<sha>/check-runs` until `ci` and
`visual` both succeed, up to **20 minutes** max; if one fails, go back to the
step above. If CI is still queued/running after 20 minutes, end your lease and
post a brief progress comment so the next sweep takes over once CI finishes.

When both are green, end the lease
(`npm run status -- {{PR}} follow-up-done --run {{RUN}}`) and post one PR
comment saying what you changed and what you assumed, ending with
`Follow-up run {{RUN}} done.` (plus proxy footer only if required by step 0).
Then stop. The merge sweep merges it once review passes.

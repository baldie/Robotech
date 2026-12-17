# Follow-up brief for a `stuck` PR (#1024)

Tower sends this, unchanged but for the five `{{…}}` fields, to a new cloud
builder for every open PR labelled `stuck`. The merge sweep
(`tools/autonomy/merge-sweep.ts`) adds that label, with a comment naming the
cause and the failing run, when an agent PR conflicts with `main` or has `ci` or
`visual` red and has had no commit or comment for 30 minutes. Fill in:

- `{{PR}}`: the PR number
- `{{BRANCH}}`: its head branch (`issue-…`)
- `{{ISSUE}}`: the issue it closes
- `{{CAUSES}}`: the causes from the sweep's `stuck` comment, e.g. `conflict, visual red (run 123456)`
- `{{RUN}}`: the run id of the follow-up lease Tower set on the PR before
  starting the builder (#1182, #1414): `npm run status -- {{PR}} follow-up --run {{RUN}}`.
  While that lease is live, `npm run dispatch` counts the PR as in flight and
  never lists it under Next.

Everything below the line is the brief.

---

You are a follow-up builder for the Robotech repo (baldie/Robotech). Tower sent
you to finish PR #{{PR}} (branch `{{BRANCH}}`, issue #{{ISSUE}}). Its builder
stopped before it was green. The merge sweep flagged it `stuck`: {{CAUSES}}.

STEP 0 (key check, never print the key): `test -n "$ROBOTECH_APP_PEM" && echo key-present || echo key-missing`; after npm ci run `npx tsx tools/autonomy/app-token.ts --check`. Never echo, cat, log or paste ROBOTECH_APP_PEM or any token. Use only REST via `npx tsx tools/autonomy/app-token.ts gh api ...`; GraphQL is blocked here; never plain gh.

COMMENTS (#1064): this cloud session's GitHub proxy posts every comment as `baldie`, David's own account, even through app-token.ts. So: never start a comment with a lone capital letter on its own line (that is how David answers a decision card), and end **every** comment you post, on any issue or PR, with this exact last line:

```
— posted by a Tower cloud builder (shows as baldie: #1064)
```

Read CLAUDE.md and CONSTITUTION.md first (binding). Check out `{{BRANCH}}` (`GIT_LFS_SKIP_SMUDGE=1` unless a bake needs LFS), then `git lfs install --local && npm ci`. Never commit assets/audio/sfx/gun_barrel_overheat.wav or assets/audio/sfx/trigger_pulled_but_not_cooled.wav. End commit messages with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

LEASE (#1182, #1414): Tower set this PR's status comment to a follow-up lease, run `{{RUN}}`. While you work, renew it before it runs out with `npm run status -- {{PR}} follow-up --run {{RUN}}` (3 more hours; it edits the one status comment in place). When you finish, green or stopped, end it with `npm run status -- {{PR}} follow-up-done --run {{RUN}}` just before your final PR comment. Never hand-write a claim, follow-up or hold tag in a comment.

Read issue #{{ISSUE}}, the PR body and every PR comment first, so you know what the PR is meant to deliver. Do not widen its scope.

Do every step that applies, in this order:

0. **Refresh first.** Run `npm run pr:refresh -- {{PR}}` from a clean checkout (#1189). It merges `main`, resolves conflicts only in baseline PNGs (main's) and the append-only files (both sides), runs `ci:fast`, pushes, waits for `ci` and `visual`, and re-accepts the failing shots only if this PR had already accepted every one of them, commenting the list on the PR. Exit 0 means green: stop, there is nothing left for you. Exit 2 prints why it stopped (a code conflict, `ci` red, a shot this PR never accepted); carry on below from that point. It never force-pushes or rebases; do not either.
1. **Conflict.** `git fetch origin main && git merge origin/main` (a merge, never a rebase or force-push). Resolve each conflict keeping both sides' intent: main's change and the PR's change both survive. For the append-only files (`Taste.md`, `CutList.md`, `CREDITS.md`) keep both sides' entries. A conflict in `src/core/experiments.ts` or `tools/shot/scenarios.ts` from an entry added to the old inline list (#1810) is resolved by taking main's file and moving the entry into its own file: a toggle to `<feature>.experiment.ts` beside its feature, a scenario to `tools/shot/scenarios/<name>.scenario.ts` (copy a neighbour's shape). An entry main changed rather than added also changes its row in `src/core/experiments.sectioned.json` or `tools/shot/scenarios.sectioned.json`, or the split's snapshot test goes red. If a conflict needs a judgement you cannot make from the issue and the code, stop and say so in a PR comment.
2. **`ci` red.** Read the failing job's log (`gh api repos/baldie/Robotech/actions/runs/<run>/jobs`, then the job's logs). Reproduce with `npm run ci:fast` and fix the code. Never skip, disable or loosen a test to get green.
3. **`visual` red.** Download the run's `visual-diff` artifact (`gh api repos/baldie/Robotech/actions/runs/<run>/artifacts`) and look at **every** expected | actual | diff PNG with the Read tool. Accept only the diffs this PR means to cause: `npm run visual:accept` takes the CI renders of HEAD, so push your fixes first, wait for that commit's `visual` run, look at its diffs again, then accept, commit the new baselines and push. A diff the PR did not intend is a bug: fix the code. Every shot failing at once on HUD text with no UI change usually means the runner's fallback font changed: accept, and say so in the PR.
4. **Look at the real moment.** If the fix changes how something looks or plays, `npm run build && npm run shot -- <scenario> --upload` (#1315, `--list` for the moments, `--camera` to aim) and put the printed URLs in your PR comment. Read every PNG yourself first.
5. **Bug PRs show before and after** (#1444). If issue #{{ISSUE}} is labelled `bug`, the PR **body** must hold the broken moment before (shot on `main`'s build) and after (shot on this branch) as `decision-media` URLs from `npm run shot -- <scenario> --upload`; add a scenario if none fits. Where a shot cannot show it (sound, a timing race, a tooling bug), add one body line `No shot: <one-line reason>` instead; a bug about the pods, the intruders or the boss always uses `No shot: enemy design` and describes the before and after in words. The merge sweep holds a bug PR with neither and says so in one comment (not `stuck`). Edit the body with `gh api -X PATCH repos/baldie/Robotech/pulls/{{PR}} -f body=…`, keeping everything already in it.

Then run `npm run ci:fast` and `npm run build` (not the full `npm run ci`: GitHub's `ci` and `visual` are the gate, #1636) and push to `{{BRANCH}}` (`git push origin {{BRANCH}}`). The push takes the `stuck` label off. Do not remove it by hand, open a new PR, mark the PR draft, or merge it. Agent PRs are always ready for review, never drafts (#1407): if this one is a draft, mark it ready (`gh api -X POST repos/baldie/Robotech/pulls/{{PR}}/ccr/ready_for_review`) and say so in your comment.

Poll `gh api repos/baldie/Robotech/commits/<sha>/check-runs` until `ci` and `visual` both succeed; if one fails, go back to the step above. When both are green, post one PR comment saying what you changed and what you assumed, ending with:

```
Follow-up run {{RUN}} done.

---
_Generated by [Claude Code](https://claude.ai/code)_
— posted by a Tower cloud builder (shows as baldie: #1064)
```

Then stop. The merge sweep merges it.

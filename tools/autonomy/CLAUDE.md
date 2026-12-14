# tools/autonomy

Rules for merging, holds, follow-ups, review, decision cards and the runner, moved here from the root `CLAUDE.md` (#1422). The root
file and `CONSTITUTION.md` still apply.

## Commands

| Command | What it does |
|---|---|
| `npm run pr:refresh -- <pr>` | Brings an agent PR up to date without a builder round (#1189): merges `main` (never a rebase or force-push), takes main's baseline PNGs and keeps both sides of the append-only files, runs `ci:fast`, pushes; then, if the only failing shots are ones the PR had already accepted, takes CI's renders of those, pushes, and lists them in one PR comment. Any code conflict, red `ci`, or other failing shot stops it (exit 2) for a follow-up. `--no-wait` stops after the push |
| `npm run worktrees:sweep [-- --dry-run]` | Removes stale worktrees safely (#1270). Never the main checkout, `Robotech-refresh`, `Robotech-latest` (#1378), the one it runs in, or anything outside David's Robotech folders; keeps any with uncommitted or unpushed work, an open PR, a live claim, follow-up lease or `in-progress` on its issue (from `issue-<n>…` or the folder's `Robotech-<n>`), a file modified in the last 6 h, or files under `assets/private/` (#1339), and keeps all if it cannot read GitHub. Deletes a local branch only when it is in `origin/main`, prunes, and prints what it removed and kept and why |

## Merging

**How PRs merge** (David, 2026-12-12). Tower merges green PRs back to back, 6 AM to 10 PM Pacific, keeping the rolling 24 h under 90 deploys (Vercel Hobby allows 100). A PR that falls behind `main` is brought up to date by the merge runner: it merges `main`, keeps both sides of the append-only files (`Taste.md`, `CutList.md`, the `EXPERIMENTS` list), runs `ci:fast` and pushes. Only a conflict that needs judgement comes back to its author. So builders should not refresh PRs themselves, and should accept visual baselines once, to show the intended look. If a later refresh changes the shots, they are re-accepted just before the merge. That refresh is `npm run pr:refresh -- <pr>` (#1189): a PNG or append-only conflict and a re-accept of the PR's own shots need no builder; a code conflict, a red `ci` or a shot the PR never accepted still does. The merge sweep runs the merge half itself (#1415, `tools/autonomy/sweep-refresh.ts`, sharing `refresh-merge.ts`): as soon as an `issue-*` PR is `behind` or `dirty`, it merges main's head, takes main's PNGs, keeps both sides of the append-only files, runs `ci:fast` and pushes with the Robotech Runner app token (so CI runs), at most 2 PRs a run and once per PR head per main head. It trusts the real merge, not GitHub's `dirty`: GitHub ignores the `union` driver `.gitattributes` gives `Taste.md` and `CutList.md` (#1412). Shot re-accepts still need `pr:refresh` by hand.

**The merge sweeper runs on GitHub** (#816): `.github/workflows/merge-sweep.yml`
merges every 5 minutes each open PR from this repo that is `clean` with `ci` and
`visual` green, under the deploy cap.

**Review gate** (#1424). A PR whose `Built by: <model> (<tier> tier)` line
names a tier other than Opus, an agent PR with no such line, and any PR whose
diff touches `src/core/` merge only once a `review` commit status on the head
commit is `success`, set by `baldie` or the app (`tools/autonomy/review-gate.ts`).
A new push needs a new review. Every builder PR body states its `Built by:` line.
`npm run dispatch` lists green PRs waiting on review under Next, after
follow-ups and before new tickets; Tower starts each reviewer on Opus with
`tools/autonomy/review-brief.md`, posting the usual follow-up lease on the PR
first (a `pending` status also holds the slot for two hours). A cloud session
cannot write statuses (its proxy refuses them), so the app sets the record from
the reviewer's comment. `failure` (changes requested) sends the PR to a follow-up.
Waiting on review is not stuck. Reviewers read `docs/review/orientation.md`.

**Stuck PRs** (#1024). After merging, the sweep labels `stuck` (with one
comment naming the cause and failing run, and the stuck key recorded in the
PR's status comment, #1414) every open `issue-*` PR that
conflicts with `main` or has `ci` / `visual` red and has had no commit or PR
comment for 30 minutes. The label comes off on a new commit or once green and
clean. When the sweep's own refresh (#1415) hits a code conflict or a red
`ci:fast`, it labels `stuck` at once, without the 30 minutes, and its comment
names the cause; a refresh that could not run gets a note and no label. Tower's
queue sweep starts a follow-up for every PR labelled `stuck`,
briefed with `tools/autonomy/follow-up-brief.md`.

## Holds, follow-ups and worktrees

**Hold a ticket** (#1178) that waits on David's word, a download or another
ticket: `npm run status -- <n> hold "<reason>"`, which adds `held`. The
dispatcher lists it under Skipped as `held: <reason>` and never under Next; a
`held` label with no status counts too. Lift it with `npm run status -- <n> unhold`.
**Every wait on David is a decision card** (#1414): a hold whose reason names
David (or "his OK") is refused without `--card <n>`, an open `decision` card,
so file the card first, e.g.
`npm run status -- <n> hold "deletes David's files: waiting on his OK" --card <card>`.
A ticket filed already held may carry a hold tag in its body, outside code;
a later status supersedes it.

**Sweep worktrees** (#1270). Tower runs `npm run worktrees:sweep` on every
queue sweep. Builders remove their own worktree once their PR merges.

**Mark a running follow-up** (#1182). When Tower starts a follow-up builder or
reviewer on a PR, it first runs `npm run status -- <pr> follow-up --run <id>`,
setting the PR's status comment. While that lease is live the dispatcher counts
the PR as in flight (`follow-up running`) and never lists it under Next. The
builder renews it (the same command, same run id) while it works and ends it
with `npm run status -- <pr> follow-up-done --run <id>` before its final
comment; an expired lease frees the PR too.

## Decision cards

**Filing a decision card:** lettered options (A, B, …), one composed image
when the choice is visual, a trade-off table, your recommendation, and what you
already shipped as your guess. File it as the app with labels `decision` (plus
`taste:<category>` or `blocking` as they apply), and put the options marker in
the body — without it, nothing locks:

    <!-- options: A=Keep today's level | B=No simplification -->

David answers with a lone letter on the first line; a note may follow. The
`Lock decision verdict` Action then labels it `decided:<letter>`, confirms with
the option's title and a hash of the card body, and closes it. Do not edit a
card's options after it is answered: the hash is how a change is caught.

**Fewer cards** (David, 2026-12-08, #256). In `colour-lighting`, `silhouettes`
and `pacing` his verdict has matched the recommendation every time (`Taste.md`).
There, ship your best guess, log it in the PR and in `Taste.md` as a guess not
yet seen by David, and file no card unless it is `blocking`. Cards still go to
him for `materials`, `ui` and `audio`. He plays every merge; silence means
aligned.

**Images for cards** go on the `decision-media` branch, never `main`:
`tools/autonomy/game-card.ts` screenshots the real game under two to five URL
variants (`?battle=c`, `?battle=d`, …) from the same spawn pose and composes
one labelled A|B PNG. It serves `dist/` itself on a free port, so `npm run build` first. (The comparison
page and its `card-image.ts` were deleted in #13; both are in git history if an
asset-rung comparison is ever needed again.) Upload it as the app with the contents API (`branch=decision-media`) and
link the `raw.githubusercontent.com` URL. The repo is public, so it renders in
the GitHub mobile app. When a look must be judged at several ranges,
`tools/autonomy/range-card.ts` lays variants out as rows against the spawn, a
close pass about 150 m off the hull (`?at=close`) and the deck shot, stepped on
the fake clock like the visual check.

## Pause and resume

**Pause or resume the autonomous runner** by commenting `pause` or `resume` on
the pinned issue labelled `autonomy-control`. The daily nudge posts there too.

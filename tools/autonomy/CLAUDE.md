# tools/autonomy

Merging, holds, follow-ups, review, decision cards and the runner. The root
`CLAUDE.md` and `CONSTITUTION.md` still apply.

## Commands

| Command | What it does |
|---|---|
| `npm run pr:refresh -- <pr>` | Brings an agent PR up to date without a builder round (#1189): merges `main` (never a rebase or force-push), takes main's baseline PNGs and keeps both sides of the append-only files, runs `ci:fast`, pushes; then, if the only failing shots are ones the PR had already accepted, takes CI's renders of those, pushes, and lists them in one PR comment. Any code conflict, red `ci`, or other failing shot stops it (exit 2) for a follow-up. `--no-wait` stops after the push |
| `npm run factory -- <verb>` | The silence timer and shutdown (#2794): `check`, `tick`, `remind`, `contact`, `shutdown`; `--dry-run` writes nothing. See "Silence timer and shutdown" |
| `npm run worktrees:sweep [-- --dry-run]` | Removes stale worktrees safely (#1270). Never the main checkout, `Robotech-refresh`, `Robotech-latest` (#1378), `Robotech-nightly` (#3865), the one it runs in, or anything outside David's Robotech folders; keeps any with uncommitted or unpushed work, an open PR, a live claim, follow-up lease or `in-progress` on its issue (from `issue-<n>…` or the folder's `Robotech-<n>`), a file modified in the last 6 h, or files under `assets/private/` (#1339), and keeps all if it cannot read GitHub. Deletes a local branch only when it is in `origin/main`, prunes, and prints what it removed and kept and why |

## Merging

**How PRs merge**. Tower merges green PRs back to back, 6 AM to 10 PM Pacific,
keeping the rolling 24 h under 90 deploys (Vercel Hobby allows 100). Builders do
not refresh their own PRs, and accept visual baselines once, to show the
intended look; if a later refresh changes the shots, they are re-accepted just
before the merge. The merge sweep (#1415, `tools/autonomy/sweep-refresh.ts`,
sharing `refresh-merge.ts`) brings an `issue-*` PR that is `behind` or `dirty`
up to date: it merges main's head, takes main's PNGs, keeps both sides of the
append-only files (`Taste.md`, `CutList.md`, `CREDITS.md`), runs
typecheck, format and lint (`ci:fast --no-tests`; the PR's CI runs the tests,
#3805) and pushes with the Robotech Runner app token (so CI runs), at most 2
PRs a run and once per PR head per main head. It leaves a PR alone while `ci` or
`visual` still runs on its head, up to 2 h. When main's newest `ci` run on its
head completed with no result (parts cancelled, none failed), it also refreshes
one ready `clean` PR behind main so its own CI tests the combination (#4535). It
trusts the real merge, not
GitHub's `dirty`, which ignores the `union` driver `.gitattributes` gives
`Taste.md`, `CutList.md` and `CREDITS.md` (#1412). Shot re-accepts still need
`npm run pr:refresh -- <pr>` (#1189) by hand. Only a code conflict, a red `ci`
or a shot the PR never accepted comes back to its author.

**The merge sweeper runs on GitHub** (#816): `.github/workflows/merge-sweep.yml`
merges every 5 minutes each open PR from this repo that is `clean` with `ci` and
`visual` green, under the deploy cap. It skips drafts and PRs labelled `held`
(#3672), so a stray draft or a held PR never merges until marked ready and
unheld.

**What a run costs** (#2975, `github-calls.ts`). The app's 5,000 GitHub calls an
hour are shared by the whole crew. The sweep, its refresh job and
`npm run dispatch` end with one line, `GitHub calls: …`: how many calls, by kind
of path (reads of a URL already read in brackets), and the last
`x-ratelimit-used`. A new `fetch` in them goes through the counter's `send`.
The red-ci pass reads each commit's check runs once for `ci` and `visual` both;
that memo lives in `runRedCi`, never in `githubDeps`, whose reads decide merges.
It also lists main's `ci.yml` push runs for the 24 h window (100 to a page) and
skips the per-commit check-run read for any merge whose latest attempt completed
`success` (#3752), or completed with any result and last changed over 3 hours ago
(#3929; a re-run is read again), falling back to per-commit reads if the list
cannot be read.
Dispatch keeps ticket comments between runs in the git-ignored
`.dispatch-cache.json` (#3488, `ticket-cache.ts`) and reads a ticket again when
its `updated_at` or comment count moved, or when the repo's comment feed shows a
comment the copy lacks: the ticket list shows an edit up to 3 s late. PR state,
reviews and checks are never kept. `npm run dispatch -- --no-cache` ignores it.

**Red main holds merges** (#1678). While the newest completed `ci` on main's
head is `failure` (cancelled is not), the sweep merges only the fix: a
`fix-main-*` branch, or a PR whose body closes an open red-ci bug, one a run;
the rest log `skip, main red (#<bug>)`. A PR whose head does not contain main's
head is an untested combination: it merges only while main's latest `ci` is
green (or its tree already passed, below), one a run, so the next waits on
main's `ci` for that merge; an up-to-date PR merges at once. A red PR failing
only tests an open red-ci bug names is not labelled `stuck`, and
`npm run dispatch` lists it under Skipped as `red main: waits on #<bug>` (no
slot, no follow-up) and puts that bug first in Next.

**Same tree already green** (#3647). While main's own `ci` has not completed
(and no `ci` or `visual` part on main has failed), an earlier run can stand in
for it, such as that of the merge batch that just landed. It must be a completed,
successful run of this repo's `ci.yml` on a branch in this repo (never a fork);
its head's full git tree hash must equal main's; it must have run every part
(`FULL_CI_STEPS`); and its head must have contained main when it was tested,
since a PR's run tests its merge with main, not the head alone. Main at that time
comes from the repo's activity log. The sweep log names the run it relied on.
Main's own result wins as soon as it exists, and anything that can't be read
means wait. A new or renamed job or conditional step in `ci.yml` fails the
`ciDrift` test until it is listed in `FULL_CI_STEPS` or excepted in `ci-drift.ts`.

**Merge batches** (#1776, `merge-batch.ts`). When two or more PRs are ready
(everything above passes), the sweep tests them together before merging:
branch `batch/<main sha7>-<n>-…` is main plus each PR merged in, queue order,
at most 4, built server-side (`POST /merges`); a PR that conflicts there drops
out until the next round. It opens a PR from that branch as the app, so the
ordinary `pull_request` CI runs `ci` and `visual` (no workflow change), and
merges nothing else while it runs. Green: it merges each member, pinned to the
tested head, and main lands on the tested tree, so no wait for main's `ci`.
Red: the batch PR is closed and the next tests the first half (suspects ride
in the batch body), down to one; a red batch of one gets a
`<!-- batch-culprit: <sha> -->` comment and stays out of batches and merges
until its head moves; `npm run dispatch` lists it as a follow-up (`merge batch culprit`, #2340) until a push. Red main closes the batch; a batch whose CI never starts
(no `ci` or `visual` job, parts included, after 15 min) or runs past 2 h is closed and the run merges one at a time. Never
merge a `batch/*` PR by hand.

**Pipeline lane** (#1970, Keel experiment H3 on #1883). A ready PR whose every
changed file is under `tools/autonomy/`, `tools/ci/`, `docs/direction/` or
`.claude/agents/` is pipeline-only: before planning the next batch, the sweep
merges the lowest-numbered one alone (one a pass), at once if main allows it,
else as a batch of one. It never shares a batch with game PRs; the gates are
unchanged, and a running batch finishes first.

**Review gate** (#1424, #2154). A PR whose `Built by: <model> (<tier> tier)` line
names a tier other than Opus or an equivalent frontier model (e.g. Claude Opus,
Gemini Neon / Carbon / Pro, GPT-5 / Codex), an agent PR with no such line, and any PR whose
diff touches `src/core/` merge only once a `review` commit status on the head
commit is `success`, set by `baldie` or the app (`tools/autonomy/review-gate.ts`).
A new push needs a new review, except a clean main refresh (#2438): when every commit since a trusted Pass is a `pr:refresh` merge of main with no "Resolved without a builder" note and the PR's own diff against main has the same patches (in `Taste.md`, `CutList.md` and `CREDITS.md`, the same non-empty added and removed lines: #3857, #3880), the sweep copies the Pass to the green head, naming the passed SHA. A re-accept, a new edit or a hand-resolved merge needs a fresh review. Every builder PR body states its `Built by:` line.
`npm run dispatch` lists green PRs waiting on review under Next, in review slots of their own outside the builder slots (Keel sets both numbers in the pace file, `docs/direction/pace.md`), after
follow-ups and before new tickets; Tower starts each reviewer on Opus or an equivalent frontier model with
`tools/autonomy/review-brief.md`, posting the usual follow-up lease on the PR
first (a `pending` status also holds the slot for two hours). A cloud session
cannot write statuses, so the merge sweep sets them from the reviewer's comment
(#1635, `review-record.ts`, every 5 minutes as the app): the newest comment by
`baldie` or the app whose first line is `Review of <sha7>:` then a bold Pass
(or Changes requested) and which carries a `follow-up-done` marker sets
`success` (or `failure`) on the head, linking the comment, only when `<sha7>` is
the head. Anyone else's comments are ignored; a verdict status at least as new
as the comment is left alone. `failure` (changes requested) sends the PR to a
follow-up. Waiting on review is not stuck. Reviewers read
`docs/review/orientation.md`.

**Loading tips** (#4108). A PR that changes how something plays asks: does it need a loading tip, or make one untrue? Tips are `src/ui/tips/tips.ts`; each has a proof in `proofs.checks.ts` that fails when its rule changes.

**Builders start their own reviewer** (#1635). Tower briefs every builder with
`tools/autonomy/builder-brief.md` and gives its trigger the Agent tool. Once its
PR is green and needs review, the builder sets the `rv-<pr>` follow-up lease
and runs one fresh-context reviewer subagent on Opus or an equivalent frontier model whose prompt is
`review-brief.md`, filled in, and nothing else. It then leaves the PR alone
unless the review requests changes: it fixes those once and pushes, and the new
head goes through the normal flow. Dispatch's review slots still catch any PR
whose builder did not.

**Shot rule** (#1444, `tools/autonomy/shot-rule.ts`). A PR whose body closes
(`Closes`/`Fixes`/`Resolves #n`) an issue labelled `bug` merges only once its
body holds a `decision-media` shot URL (`npm run shot -- … --upload`, before on
`main`, after on the branch) or a `No shot: <one-line reason>` line
(`No shot: enemy design` for the pods, the intruders and the boss). Otherwise the sweep
posts one comment saying what is missing; it is not `stuck`, and editing the
body is enough. Issue labels it cannot read hold the PR.

**Stuck PRs** (#1024). After merging, the sweep labels `stuck` (with one
comment naming the cause and failing run, and the stuck key recorded in the
PR's status comment, #1414) every open `issue-*` PR that conflicts with `main`
or has `ci` / `visual` red and has had no commit or PR comment for 30 minutes.
The label comes off on a new commit or once green and clean. When the sweep's
own refresh (#1415) hits a code conflict or a red typecheck, format or lint, it labels `stuck`
at once and its comment names the cause; a refresh that could not run gets a
note and no label. Tower's queue sweep starts a follow-up for every PR labelled
`stuck`, briefed with `tools/autonomy/follow-up-brief.md`.

**Red main files a bug** (#1536, `red-main.ts`, run by the merge sweep; `tsx tools/autonomy/merge-sweep.ts --dry-run` previews it, writing nothing). A `failure` `ci` on main files one `bug`+`high` naming the merge, run and failing test; repeats and red PR runs of a test an open bug names comment there. Cancelled runs count for nothing; each run id is reported once. A `failure` `visual` on main files the same way (#2620), keyed by failing job and shot (`visual 2/3 > <shot>`, else `job: visual 2/3`). A red main run of a test that a bug (red-ci, or the owner's by hand naming the test's file and name) closed after that merge landed files nothing (#1655).

## Holds, follow-ups and worktrees

**Hold a ticket** (#1178) that waits on David's word (with `--card`), a
download, or something no ticket tracks: `npm run status -- <n> hold "<reason>"`,
which adds `held`. A hold on a download, upload, install, sign-in or any
other owner-only action needs `--card` too (#2423). The dispatcher lists it under Skipped as `held: <reason>`
and never under Next; a `held` label with no status counts too. Lift it with
`npm run status -- <n> unhold`.

Prefer an ordering link to a hold (#2016). When the only thing in the way
is another ticket, write "after #N" in a trusted comment (below): it clears by
itself when #N closes, and a hold does not. If you must hold on a ticket, name
it with `--on <N>` (`--on 1771,1773` for several), which must be open. Dispatch
lists under **Tower owes** a hold whose every named ticket (`--on`, its card,
any `#N` in the reason) has closed, as `stale hold: #n waited on #N, closed
<date>`, and a hold naming no issue once 7 days old (holding again restarts
that clock). Tower unholds it or holds it again on what it waits for now;
nothing unholds by itself.
A ticket filed already held may carry a hold tag in its body, outside code; a
later status supersedes it, as it does any old-style claim or hold tag.

**Order a ticket after another** (#1825) in its body or a trusted comment
(David's, or Scout relaying his words): "after #N", "depends on #N", "waits
on #N" or "blocked by #N", with the number directly after the word, or a list
joined by commas, "and" or "or" (`after #1771, #1773`). Dispatch skips it while
any of them is open. Anything else between the word and the number breaks the
link (`after 90 s, … (#924)` holds nothing), and the words count nowhere in
code, quotes or brackets, so `#N (phase 1b)` is fine and `(waits on #N)` is
only an aside.

**Sweep worktrees** (#1270). Tower runs `npm run worktrees:sweep` on every
queue sweep. Builders remove their own worktree once their PR merges.

**Mark a running follow-up** (#1182). When Tower starts a follow-up builder or
reviewer on a PR, it first runs `npm run status -- <pr> follow-up --run <id>`.
While that lease is live the dispatcher counts the PR as in flight
(`follow-up running`) and never lists it under Next. The builder renews it (the
same command, same run id) while it works and ends it with
`npm run status -- <pr> follow-up-done --run <id>` before its final comment; an
expired lease frees the PR too.

## Decision cards

**Filing a decision card:** lettered options (A, B, …), one composed image
when the choice is visual, a trade-off table, your recommendation, and what you
already shipped as your guess. File it as the app with labels `decision` (plus
`taste:<category>` or `blocking` as they apply), and put the options marker in
the body — without it, nothing locks:

    <!-- options: A=Keep today's level | B=No simplification | C=Something else: talk to Tower -->

**Something else: talk to Tower** (#1447) is the last option on every card,
idea cards too, at the next free letter after the real ones (so at most 4 real
options: only A to E lock). `optionsMarker()` in `tools/autonomy/verdict.ts`
writes the marker. End an option's title with `(no follow-up)` when choosing
it needs no ticket (keep what shipped, say).

**Anything filed for David is a card** (David, 2026-12-15). That includes work only
he can do (an account to set up, something to try, a download): label it
`decision`, never `task`, so dispatch keeps agents off it and it shows under
Waiting on David. Give it letters like any card: A done (with what to put
in a comment, if anything), B Something else: talk to Tower, C still
working on it. Add letters only for a real choice. Example: #1587.

**A report that needs his picks is a card too** (David, #2513). When a ticket's
work (an audit, research, a report) leaves a question for David, its PR says
`Part of #N`, never `Closes #N`; the report goes on the issue; and the issue
becomes the decision card (label `decision`, lettered options, the options
marker) and stays open until he answers.

**Card revision** (#1447). When David picks that letter, or raises a card in
chat, Tower runs `npm run status -- <card> revising "<what he asked for>"`, then
files the revised card naming the one it replaces and runs
`npm run status -- <old> overtaken <new>`, which clears `revising` and closes
the old card. An answered card whose verdict needs no ticket gets
`npm run status -- <card> settled "<why>"`. `npm run dispatch` lists under
**Tower owes**, until then: cards in `revising` (left out of Waiting on David),
cards answered with the talk letter, and answered non-idea cards that nothing
follows up two hours after the verdict (closed cards are read back 14 days). A
trusted issue or PR filed after the verdict that names the card follows it up;
an older one does only if it waits on the card ("after #N", or a hold or
release naming it), so a mention from before the answer never hides it (#2513).
When an older ticket carries the verdict without saying so, settle the card and
name that ticket in the reason.

**Every option on a visual card is visible before you file it** (#1445): in the
composed image, or in the game behind an Experimental `choice()`, with the menu
path on the card (Options → Experimental → <label>). Pods, intruders and the
boss always use the toggle. No option's PR merges before the answer unless it
ships behind that toggle, defaulting to today's behaviour. `npm run dispatch`
lists a taste card with neither an image nor a toggle label as "card not yet
visible".

David answers with a lone letter on the first line; a note may follow. The
`Lock decision verdict` Action then labels it `decided:<letter>`, confirms with
the option's title and a hash of the card body, and closes it. Do not edit a
card's options after it is answered: the hash is how a change is caught. The
lock ignores app-posted or agent-marked comments (`tools/autonomy/agent-comment.ts`).

**Fewer cards** (#256, #2793). `colour-lighting`, `silhouettes` and `pacing` start
earned (constitution §2, "New features"): within a direction David has approved,
ship your best guess, log it in the PR and in `Taste.md` as a guess not yet seen
by David, and file no card unless it is `blocking`. In `materials`, `ui` and
`audio` a small new feature ships behind a toggle, off by default, and other
taste calls still get cards. At 10 cards waiting on him, file no more unless the
card is `blocking`; at 10 toggles waiting on him, start no more. He plays every
merge; silence means aligned.

**Images for cards** go on the `decision-media` branch, never `main`:
`tools/autonomy/game-card.ts` screenshots the real game under two to five URL
variants (`?battle=c`, `?battle=d`, …) from the same spawn pose and composes
one labelled A|B PNG. It serves `dist/` itself on a free port, so
`npm run build` first. Upload it as the app with the contents API
(`branch=decision-media`) and link the `raw.githubusercontent.com` URL; the
repo is public, so it renders in the GitHub mobile app. When a look must be
judged at several ranges, `tools/autonomy/range-card.ts` lays variants out as
rows against the spawn, a close pass about 150 m off the hull (`?at=close`) and
the deck shot, stepped on the fake clock like the visual check. Embed the image
with `![…](…)`, and the URL ends in `.png` (#1724): a link or a bare name only
downloads on a phone, and dispatch flags such a card. Uploads add the extension.

## The bug loop

**The bug producer** (#1437) runs `tools/autonomy/bug-producer.md` on a
schedule (originally hourly from 22:00 to 06:00 Pacific, or at any configured
cadence). `npm run coverage:next` prints the area to scan as one JSON line, or
`"skip": true` while 8 or more bugs other than `critical` and `low-priority`
are open (the flood cap); never-scanned areas go first, then the most commits
on `main` under the area's paths since its last scan, the oldest scan breaking
ties. `npm run coverage:stamp -- <area> "<result>" --sha <main sha>` records
the scan on the `autonomy-ledger` branch with git plumbing. The areas are
`tools/autonomy/coverage-areas.json`: add one when a new system lands outside
every area's paths. Each run logs one line in its own execution output. Completed scans update the autonomy ledger. Standalone bug
consumers run `tools/autonomy/bug-consumer.md`.

**Bugs found by agents: repro first.** A builder that takes an
`agent-proposed` bug writes a test that reproduces it before any fix: the test
fails on `main` for the reason the issue gives, on a path a player can reach in
the shipped game (an off-by-default Experimental toggle counts, a URL-only
debug switch does not). Commit it first, then fix until it passes. For a Lark
card check or a Scout live check about a look no test can show, the shot from `main` that shows it is
the repro. If it cannot be reproduced that way, add the `repro-failed` label,
release the issue with one line on why (`npm run status -- <n> release --note "repro-failed: <why>"`),
and fix nothing. Dispatch skips `repro-failed` issues; taking the label off
queues the bug again.

## Pause and resume

**Pause or resume the autonomous runner** — David can still comment `pause` or `resume` directly on [the closed control
thread](https://github.com/baldie/Robotech/issues/43). Leave it closed and
unlocked. Dispatch reads the latest standalone owner command by number,
regardless of labels or issue state. When paused or unable to read control
state, start no new workers. This does not terminate in-flight work.
Keep reports on Roundtable. When due, the daily reminder mentions David on
one pending decision, preferring the oldest blocker.

## Silence timer and shutdown

When David goes quiet and the approved work runs out, the crew tries to reach
him twice, then stops itself (#2794). The rules are `shutdown.ts`; the commands
are `factory.ts`. All of it is recorded on #43.

1. **Start.** Keel runs `npm run factory -- tick` every hour. The timer starts
   when no non-bug ticket is left to start. Tickets Keel or Mach signed do not
   count, nor do parked ones: held, a decision card, marked backlog or
   don't-start, or after an open ticket. Bug fixes and Keel's and Mach's own
   work go on. New non-bug work cancels the timer, and so does a non-bug ticket claimed after the timer started, which a tick between would otherwise miss (#3149).
2. **Contact.** Anything David writes on GitHub starts the 14 days over: a
   comment, a verdict, a ticket, or a playtest. Agents posting as his login do
   not count (#1064). Chat is invisible to GitHub, so the agent he talks to runs
   `npm run factory -- contact "<where>"`.
3. **Day 7 and day 13.** Keel asks Scout on Roundtable when a try is due. Within
   12 hours, or Keel does it, Scout runs `npm run factory -- remind`: it posts the
   warning on #43, saying when the shutdown happens and how to stop it, and
   records the try, and refuses when none is due. Scout also tells David in chat
   when the shutdown happens and how to stop it, since from a cloud session the
   comment shows as his own and GitHub may not notify him. If he answers in chat,
   Scout runs `npm run factory -- contact "chat with Scout"`, which starts the 14
   days over. Never record contact he did not make. The daily nudge workflow
   repeats the warning as a mention GitHub delivers.
4. **Day 14.** Keel runs `npm run factory -- shutdown`, which checks everything
   again and refuses unless it is due, or within a day of the last warning.
   Dispatch then prints PAUSED, `coverage:next` skips, new claims are refused,
   and Keel, Mach and Lark exit on `npm run factory -- check`. Work under way
   finishes, and merges and hosting are left alone.
5. **Restart.** Only David's own `resume` on #43. Never post it for him. Any
   contact counts, on any subject, but after a shutdown contact is not enough.

`npm run factory -- shutdown --dry-run` lists every scheduled run, what stops it
and what nothing here can reach. A new scheduled run goes in `SCHEDULED_RUNS`
and checks `npm run factory -- check` first.

If the timer cannot be read, `tick` prints `UNREADABLE`, exits 1 and changes
nothing: report it on Roundtable. If the record itself is damaged, delete the
`factory-timer` comment on #43 and the timer starts from zero.

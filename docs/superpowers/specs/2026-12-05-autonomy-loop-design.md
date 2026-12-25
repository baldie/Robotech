# Design — The autonomy loop

**Date:** 2026-12-05 · **Status:** approved by David 2026-12-05, revised after an adversarial review the same day

## Intent

Robotech should keep moving when David is not at the keyboard, and still come
out the way he would have made it. Today his taste reaches agents only when he
speaks, and work waits for him; he is the bottleneck. This design moves him
from gate to source: his taste is written down where agents can read it, his
verdicts arrive asynchronously from his phone, and agents earn autonomy over
whole categories of decision as they prove they can predict him.

It extends the constitution's purpose ("general with trusted lieutenants") and
its scarce-resource rule: David's attention is the only thing this system is
allowed to spend freely on purpose, and it spends it in batches.

## Goals

- Agents never wait on David for a decision that is cheap to undo.
- David answers every decision from his phone, on the page that asks it, in
  seconds. His answer is final and agents learn of it without him returning to
  a chat session.
- Work continues unattended: one card's merge starts the next.
- Playing the game is the main way David's taste enters the system, and it
  costs him nothing extra to give it.
- His taste accumulates as precedent agents can read, and categories he has
  stopped needing to see stop reaching him.
- The build a friend opens always loads and runs.
- No lock-in to one agent provider.

## Non-goals

- Not a general agent platform. It serves this repo.
- Not a replacement for David playing the game. It makes that cheaper and more
  consequential; it does not simulate it.
- No cloud execution of agents. Runs on David's PC (decided; see Q13).
- No change to the game's own design or appetite beyond what Q7 grants.

## Anti-goals

Ways this fails even if every piece works:

1. **The tooling eats the game.** Building the loop becomes the project. The
   PocketSquire retrospective's "busy-work stream" and "illegible work loses"
   pattern. Guarded by thin slices (Q11) and by game work continuing alongside.
2. **Notification spam.** If David's phone buzzes per card, he mutes it, and
   the nudge is dead. One nudge per batch, never per card.
3. **A broken deployed build.** Unattended merges at 3am must never be what a
   friend opens at 9am.
4. **Agents fill the appetite with work that does not matter.** Volume that
   reads as progress but would not survive David playing it.
5. **A shadow queue.** Any second place where work or decisions live — a local
   file, a chat transcript, a leftover board — splits the shared memory again.

## Constraints

- **Windows 11 PC**, Git Bash and PowerShell both present. The runner must
  survive reboots and must not require a terminal left open.
- **Two agent providers in active use:** Claude Code and Codex. Codex agents
  work in worktrees `Robotech-flight` (`codex/flight-core`) and
  `Robotech-music` (`codex/music-vitest`). Codex reads `AGENTS.md`, which routes
  to `CONSTITUTION.md` and `CLAUDE.md`; instructions must live in those files,
  not only in `.claude/skills/`.
- **Subscription usage only** (Q10). No paid overage.
- **`gh` CLI is not installed.** The repo has **no GitHub Actions workflows**;
  `npm run ci` runs locally today.
- Source assets (110 MB) are committed, so a fresh worktree runs the whole
  pipeline.
- **Vercel** hosts the game; `vercel.json` exists. Production currently tracks
  `main`.
- GitHub does not notify you of your own actions. Anything filed under David's
  own account will not reach his phone.
- Constitution §7: "keep playing cheap" — anything that raises the cost of David
  sitting down to play is a defect.

## Decided in conversation

David's answers, in order. These are his calls.

| # | Question | Decision |
|---|---|---|
| Q1 | When does an agent stop for David on a taste call? | **Only when it is expensive to undo.** Otherwise guess, ship the guess reversibly, log it as a decision card. |
| Q2 | How do verdicts reach him? | **Whenever he likes, with a nudge** when ~5 cards are pending or one is 7+ days old. **Must work from his phone**, with side-by-side comparisons and clear trade-offs. |
| Q3 | Where does the review page live? | **GitHub issues, one per decision.** Requirement: he answers *on the page*, the answer locks in, agents learn of it. (He delegated the mechanism; issues chosen for certainty.) |
| Q4 | How is the taste record seeded? | **A small upfront session with David, then mostly agent-assembled** reference candidates sent through decision cards in batches. |
| Q5 | What starts work unattended? | **Chained** in the early days: a merge starts the next card. **Eventually** the BugProducer/BugConsumer loop from PocketSquire. |
| Q6 | Where does the work queue live? | **Everything moves to GitHub issues. The kanban board is retired completely**, with a clean sweep so no agent finds a remnant. |
| Q7 | Where does new work come from when the queue empties? | **Agents add cards freely within the current appetite; beyond it, they file a decision card.** |
| Q8 | How are play sessions recorded? | **An in-game hotkey and end-of-run button** open a pre-filled GitHub issue. |
| Q9 | Should an agent learn to predict him? | **Yes, full auto-handover**: a category stops reaching him once the critic clears a threshold. |
| Q10 | Spending ceiling? | **Subscription only.** |
| Q11 | System vs game work? | **Thin slices alongside the game.** The first real decision through it is the waiting Queadluun-Rau material choice. |
| Q12 | Do autonomous merges go straight to production? | **No: an automated boot check promotes builds.** Failing builds stay off production and file a bug. |
| Q13 | Where do agents run? | **On David's PC**, provider-agnostic. "I don't want to be locked in to an agent provider just yet." |
| Q14 | How locked down are unattended agents? | **A separate Windows account with access to exactly two folders: Robotech read-write, PocketSquire-Arena read-only.** |

## Approaches considered (where agents run)

| | GitHub Actions | Claude cloud agents + Actions glue | **Local runner on David's PC** (chosen) |
|---|---|---|---|
| Provider lock-in | Tied to whatever action is installed | Tied to Claude's cloud | **None: adapters per CLI** |
| Chaining | Natural, event-driven | Unverified trigger, hourly fallback | Natural: a loop |
| Secrets | Provider token in GitHub | Trigger key | None for agents |
| Needs PC on | No | No | **Yes** |
| Actions minutes | Heavy (asset pipeline) | Light | Light |

Chosen by David for provider independence. Accepted cost: the project only
moves while the PC is on. Deterministic glue that involves no model (locking
verdicts, the boot check, promotion) still runs in GitHub Actions, because it
must happen even when the PC is off and it carries no provider lock-in.

## The design

### 1. The decision rule (constitution change)

Replace §2's surfacing trigger "you had to guess at David's taste" with:

> **Guess, ship it reversibly, log it.** On a taste call, make your best guess
> using `Taste.md`, keep it cheap to undo, and file a decision card. Stop and
> wait only when the call is **expensive to undo**.

"Expensive to undo" is defined in the constitution, not left to judgement:

- deletes or replaces something David made or chose (an asset he picked, a
  verdict, a reference);
- changes `assets/source/`, `Canon.md` facts, or the constitution;
- sets a foundation three or more later cards will build on (controls, camera,
  core movement, UI design language, the art direction baseline);
- touches hosting, domains, secrets, or anything that costs money;
- changes what a friend sees in the first ten seconds: the title, the first
  screen, the first moments of play.

**Outstanding guesses are capped.** At 3 unanswered guesses in one `taste:`
category, agents stop guessing in it and wait; a `blocking` card is in the next
daily nudge regardless of the 5-card / 7-day rule. (Superseded 2026-12-23, #2793: the constitution
now caps cards and toggles waiting on David at 10 each.)

For these the agent still does the work up to the decision (judgment handoff),
files the card, and works on something else while it waits.

The card Queadluun-Rau "ships as a chrome mirror" is the worked example of the
cheap kind: restoring the author's own texture is fidelity, not taste, and
should have been done and logged.

### 2. Work and decisions live in GitHub issues

**One queue.** Every piece of work, decision, bug, playtest note and taste
reference is a GitHub issue. A GitHub Project board gives the column view
(Todo / In Progress / Done) in VS Code and in the GitHub mobile app.

**Labels** (the builder may refine names; the kinds are fixed):

| Kind | Label | Notes |
|---|---|---|
| Planned work | `task` | Plus `system:<name>` when it builds a new game system (§6). |
| Decision for David | `decision` | Plus `taste:<category>` when it is a taste call; `blocking` when expensive to undo. |
| Bug | `bug` | Plus severity `critical` / `high` / `medium`. |
| Play feedback | `playtest` | Plus `session` when filed from the end-of-run screen. |
| Taste reference | `taste-ref` | Keep / reject candidates for `Taste.md`. |
| Agent-originated | `agent-proposed` | Added to any card an agent created on its own (Q7). |

**A GitHub App files everything.** A GitHub App installed only on this repo
(e.g. "Robotech Runner") is the identity the runner, Actions and every agent act
as. It has scoped permissions (issues, pull requests, contents; **not**
workflows), mints one-hour tokens from a private key held by the runner, and is
its own identity, so its actions notify David. Chosen over a second user account
because fine-grained tokens do not work for collaborators on a user-owned repo.

**No agent ever holds David's GitHub identity.** Interactive Claude and Codex
sessions get `GH_TOKEN` set to an App token, never David's login. Otherwise any
agent could reply "A" as David. David's own `gh` login is for David.

**The repo is public** (checked 2026-12-05: GitHub answers unauthenticated). Any
stranger can open issues and comment. Consequences, all binding:

- The runner only takes cards **authored by David or the App**, and briefs never
  include comments from anyone else.
- Every Action that acts on a comment matches David by **numeric user id**.
- Taste references are **linked, not committed**: frames from the 1985 series
  are someone else's copyright, and the repo is public. `taste/refs/` holds
  links and reasons, plus anything David made himself.
- Public repos get rulesets on GitHub Free, so the server-side protection in §5
  is free.

### 3. Decision cards

**What David sees on his phone** (GitHub issue body, rendered by the app):

```
[decision] [taste:materials]
Queadluun-Rau renders as a chrome mirror

What you'll notice: the Meltrandi mech is solid black in flight.

  ┌─ A: keep the texture ─┐  ┌─ B: scale factors ─┐
  │   [screenshot]        │  │   [screenshot]     │
  └───────────────────────┘  └────────────────────┘
  ▶ Open the 3D comparison (preview link)

| | A | B | C |
|---|---|---|---|
| ... trade-off rows ... |

Recommendation: A, because ...

Reply with a letter (A, B, C), optionally followed by a note.
```

Rules for the card:

- Options are lettered. Screenshots side by side; a live preview link when the
  choice is visual.
- A trade-off table and a recommendation, always (David's standing question
  format).
- **The critic's prediction is never in the issue** (§7).
- The agent states what it already shipped as its guess, if anything, so the
  verdict is either "keep it" or "switch to X".

**Locking a verdict** (GitHub Action, no model involved):

1. Triggered on `issue_comment` on issues (not PRs) labelled `decision`, with a
   per-issue concurrency group. The comment body reaches the script through an
   environment variable, never interpolated into `run:`.
2. Accepts only comments whose author's **numeric user id** is David's.
3. **Strict grammar.** The first line must be a lone option letter, optionally
   followed by punctuation (`^\s*([A-Za-z])\s*[.:)\-–—]?\s*$`). Anything
   after the first line is the note. "Actually neither", "Both look off" or a
   question do **not** lock; the Action replies with the valid letters and how
   to answer, and changes nothing.
4. Validates the letter against the options listed when the card was filed.
5. Adds `decided:<letter>`, removes any previous `decided:*`, posts a
   confirmation that names the chosen option's **title** and records a hash of
   the card body, then closes the issue.
6. David can change his mind by replying again on the closed issue; the Action
   relabels. The latest verdict wins.

**Labels are a cache, not the truth.** The runner derives every verdict from
David's latest qualifying comment and rejects it if the card body's hash no
longer matches the confirmation (the options changed after he answered). An
agent adding a `decided:*` label decides nothing.

**The record is the closed issue**, not a commit. The Action never pushes to
`main` (pushing to `main` directly is outside David's delegation grant). Agents
fold verdicts into `Taste.md` through ordinary PRs (§7).

**Agents learn of verdicts** by querying closed `decision` issues with a
`decided:*` label they have not yet processed. The runner does this before
choosing each card, and a verdict on a `blocking` card unblocks its dependants.

**The nudge** (Q2): the machine account files cards silently from David's point
of view (he sets repo notifications to *Participating and @mentions*). A
scheduled Action posts one comment on a pinned "Decisions waiting" issue that
@mentions David when **5 or more** decisions are open or **any** is **7+ days**
old, at most once per 24 hours. That one mention is the only buzz.

### 4. The release gate (Q12)

Decision 0003 stands: Vercel's Git integration still builds and deploys every
push to `main`. Only promotion changes. (The adversarial review found that
Vercel Hobby refuses to deploy commits by non-owners on **private** repos; this
repo is public, so App-authored commits deploy. If the repo ever goes private,
the fallback is deploying from the Action with `vercel deploy --prebuilt --prod
--skip-domain`, which would itself be a decision against 0003.)

- In Vercel's project settings, production deployments stop auto-assigning
  `robotech.baldie.ai` (staged production, available on all plans).
- An Action on Vercel's commit **status** (context `Vercel`, state success,
  commit on `main`; concurrency group `release`, newer runs cancel older) finds
  the deployment through Vercel's API, runs the boot check against its URL,
  then promotes it through the API. *(Corrected 2026-12-05 while planning slice
  3: Vercel posts commit statuses, not GitHub deployments, so
  `deployment_status` never fires; and deployment URLs sit behind Vercel
  Authentication, so the check sends a Protection Bypass for Automation
  secret.)*
- **The boot check** is Playwright with Chromium launched for software WebGL
  (`--use-gl=angle --use-angle=swiftshader-webgl --enable-unsafe-swiftshader`;
  Chromium no longer falls back to SwiftShader on its own). It waits for an
  explicit `window.__robotechReady` flag and a minimum frame count, and fails on
  console errors outside a short allowlist. The 30-second flight is added once
  flight is on `main`.
- **Promote only if** the deployed commit contains the commit that is live,
  read again after the boot check, so a slow older check cannot roll production
  backwards. *(Changed 2026-12-25, #3066: it had to be `main`'s head exactly,
  which threw away a quarter of the finished builds. A build `main` has moved
  past is now checked when it is on `main`, newer than the live commit, and no
  newer build is ready. If the live commit or the ancestry cannot be read,
  nothing is promoted.)*
- **Fail:** production stays on the last good build. The Action keeps **one**
  open `release-blocked` issue, updated in place, not a new issue per failure.
  A failure of a build `main` has moved past files nothing: the next build
  answers for itself.
- Secrets: a Vercel token scoped to this project, as a GitHub Actions secret.
  It never exists on the PC.

### 5. The runner (Q5, Q13)

A Node/TypeScript script, source in the repo (`tools/autonomy/`), started by
Windows Task Scheduler **at startup** with stored credentials (so it runs
whether or not anyone is logged in), single-instance (a lock file), restartable
at any time. It runs from a **pinned copy** outside the clone agents edit, and is
updated only when David merges a change to it, so an agent cannot edit the
runner that is running it.

**The loop:**

1. Read the control state (kill switch, below). If paused, sleep and re-check.
2. Process newly decided verdicts.
3. Pick the next card: open `task` / `bug` issues authored by David or the
   App, not blocked, not under a live claim, ordered by priority then age. While
   `main` is red or `release-blocked` is open, pick **only** the fix for it
   (or open a revert PR) instead of halting. Apply the session gate and the
   play budget (§6).
4. **Claim** it with a claim comment carrying claimant, run id and a lease
   expiry, plus the `in-progress` label; re-read, and the earliest claim wins.
   Leases are renewed while working. Expired leases are released; on start the
   runner reclaims or releases its own.
5. Create a fresh worktree of the agent clone, off `origin/main`.
6. Run an agent through a **provider adapter** with the card as its brief,
   under a wall-clock timeout that kills the whole process tree. Usage limit or
   timeout mid-card: discard the branch, release the claim, requeue.
7. The agent implements and opens a PR that closes the card.
8. **The runner** rebases the branch onto current `origin/main` and runs
   `npm run ci` itself, then posts the result as a commit status. The agent's own
   claim that CI passed counts for nothing.
9. A **review agent** — through an adapter, on the other provider when both are
   available — reviews the PR and returns structured findings. A reviewer error,
   timeout or usage limit **fails closed**.
10. **Path guard** (deterministic, in the runner): if the diff touches
    `.github/**`, `tools/autonomy/**`, `CONSTITUTION.md`, `CLAUDE.md`,
    `AGENTS.md`, `Canon.md`, `Taste.md` (except via `verdict-followup`) or
    `vercel.json`, the runner does **not** merge; it files a `blocking`
    decision linking the PR.
11. Merge if CI is green, the review has no Critical or Important findings (the
    existing delegation grant) and the path guard passed. Otherwise label the
    card `needs-attention` and move on; three in a row stops the runner.
12. Remove the worktree. Go to 1.

**Server-side protection** (free because the repo is public): a ruleset on
`main` requires a pull request and the runner's CI status, and blocks force
pushes and deletion. David is on the bypass list; the App is not. The App's
token has no `workflow` permission, so it cannot change Actions at all.

**Provider adapters.** One small module per CLI (`claude -p …`, `codex exec …`)
exposing the same interface: run a brief in a directory, return the outcome and
whether a usage limit was hit. Adding a provider is adding an adapter. Which
provider takes which card is configuration.

**Lockdown (Q14, David's call: "two folders, Robotech read-write,
PocketSquire read-only").** The runner and every agent it starts run as a
dedicated **standard (non-admin) Windows account**, not as David. Windows
folder permissions (NTFS ACLs) grant that account exactly:

| Folder | Access |
|---|---|
| `C:\RobotechAgent\Robotech` — **the agent's own clone** | Modify (read-write) |
| `C:\Users\David\PocketSquire-Arena` | Read |
| its own profile | full (its CLI logins and installs live here) |

**Robotech read-write means the agent's own clone, not David's checkout.**
The adversarial review showed write access to David's folder is not a boundary:
an agent could plant a git hook, a `core.fsmonitor` setting, a VS Code task or
an npm script that then runs **as David** the next time VS Code runs `git
status`. A shared `.git` would also let the agent's `git worktree prune` delete
the entries for David's Codex worktrees, which it cannot see. The agent clone
syncs with David's only through GitHub. It is still two folders.

Nothing else under `C:\Users\David` is readable by it. The account gets no
GitHub key file: the runner hands each agent a short-lived App token through
the environment. `claude` and `codex` are installed in the account's own
profile, because both update themselves per user. Agents run with permission
prompts disabled; the folder permissions, the path guard and the ruleset are
the boundary. Task Scheduler starts the runner as this account.

Known gaps, accepted: network access is not limited. `npm ci` in runner
worktrees uses `--ignore-scripts` where the build allows. Web research for
taste references and canon runs as a separate agent invocation with no GitHub
token, whose output is data for the next brief, not instructions. The PC must be
awake: sleep stops the loop, and the heartbeat (below) reports it.

**One card at a time** at first. PocketSquire's dominant cost was agents
clobbering each other; parallelism waits until single-file chaining has held up.

**Stop conditions** (each posts why on the control issue and is in the next
nudge):

- the kill switch says pause (checked during a card too, not only between
  cards; a pause mid-card ends that card as a timeout would);
- three `needs-attention` cards in a row;
- the play budget is spent (§6);
- the queue is empty and the appetite rule (§6) produced nothing new;
- every configured provider is at its usage headroom (below).

A red `main` or a blocked release does **not** stop the runner; it narrows the
picker to the fix (step 3).

**Heartbeat.** The runner writes a timestamp to `autonomy-ledger` every few
minutes. The scheduled nudge Action reads it and @mentions David once if the
runner has been silent for 24 hours while work is queued. A sleeping PC, a
crash and a hung agent all look the same from his phone, and all get reported.

**Usage headroom** (Q10, with the 70% buffer as an agent recommendation David
accepted alongside A): autonomous work stops at about 70% of each provider's
usage window so David keeps headroom for his own sessions. **Unverified:**
whether either CLI exposes window usage. If not, the fallback is a configurable
cap of cards per window per provider, and a usage-limit response from one
provider switches to the other.

**Kill switch, from the phone:** a pinned "Autonomy control" issue. David
comments `pause` or `resume`; the runner reads the latest such comment by him
before each card. The runner also posts a short status comment there when it
stops on its own, saying why.

**Durable state** the runner needs (critic predictions, scores, bug-coverage
dates, heartbeat) lives on an orphan branch `autonomy-ledger` that only the
runner pushes to. Not `main`, not a git-ignored local file: survives a PC
rebuild, never dirties `main`. Agents could forge it with the same App token, so
nothing that decides on David's behalf trusts it alone: verdicts come from his
comments (§3), and critic handover is recomputed from those comments.

### 6. Where new work comes from, and the session gate (Q7)

- When the queue is empty, an agent proposes the next cards. Cards that fit the
  constitution's current appetite ("one biome, a few mechs, one complete run")
  are filed as `task` + `agent-proposed` and enter the queue. Anything beyond the
  appetite is a `decision`, never a task. (Superseded 2026-12-23, #2793: the appetite is gone;
  a new biome, mode, enemy type or control change needs a card.)
- **Play budget.** An agent asked for more work always finds some, so the queue
  never empties on its own. At most **5** `agent-proposed` cards merge between
  `playtest` issues from David; then the runner stops proposing and says so.
  David's play is what refills the budget. Cards David filed, bugs and
  `verdict-followup` tasks do not count against it.
- **Session gate:** a card labelled `system:<name>` may not start until David
  has filed a `playtest` issue whose build commit contains the last system's
  merge (checked by git ancestry, not by filing date). Until the end-of-run
  screen exists, a hotkey playtest counts. The runner, not the proposing agent,
  decides whether a card is a system: a card whose PR adds a new top-level
  module under `src/` is one. Gate-blocked cards are listed in the nudge.

(The session gate was an agent recommendation attached to Q7. David chose C
without objecting to it; flagged here so he can strike it.)

### 7. Taste: the record, the references, and the critic

**`Taste.md`** at the repo root: precedent, not principles. Each entry: the
verdict, the issue it came from, and the general rule an agent should draw from
it. Agents read it before any taste guess. Constitution §6 points to it.

**References** in `taste/refs/`: links to frames David keeps and frames he
rejects, each with a one-line reason. Only things David made are committed as
images (the repo is public; §2).

**Seeding (Q4):** one short upfront session (about an hour) where an agent
interviews David and he supplies a first handful of references. After that,
agents gather candidates from the 1985 series and the mech designs and send them
as `taste-ref` decision cards in batches of ~5: keep or reject. This is also
the loop's dress rehearsal on stakes that do not matter.

**The critic (Q9):** before a `taste:<category>` decision card is published,
the runner has a critic agent read `Taste.md`, the references and the card's
options and screenshots, and record its predicted letter on `autonomy-ledger`.
The critic **never sees the recommendation or the author's reasoning**, and runs
on a different provider from the author when both are available. Otherwise a
critic that echoes the recommendation would score as well as David's
agreement with it.

**Categories are a fixed list** in the constitution (starting: materials,
silhouettes, UI, colour and lighting, audio, pacing). Agents cannot invent a
category to route work into one that has been handed over.

**Handover:** a category passes to the critic when it has **at least 10
verdicts from David**, the critic matched **9 of the last 10**, and **at least 3
of its correct calls were cards where David overrode the recommendation**, so it
has beaten "always pick the recommendation". From then on the critic's pick is
applied directly and logged, and the card is filed closed with a
`decided-by-critic` label. Agent safeguards on David's full-auto choice:

- **Audit:** 1 in 3 of the first 10 cards after handover, then 1 in 10, still go
  to David as normal cards, prediction hidden.
- **Revocation:** any 2 audit misses return the category to David, and the
  runner says so on the control issue.
- Handover and revocation never apply to `blocking` cards.
- **Only David's verdicts enter `Taste.md`.** The critic is never trained or
  scored on its own decisions.

**Constitution §6 amendment:** "do not convert a feel question into a metric"
gains an explicit exception: the critic's agreement score measures how well it
predicts David, not whether the game feels good, and it is the one metric
allowed to route taste decisions.

### 8. Playtest capture (Q8)

- A debug hotkey (key chosen by the builder; must not collide with browser
  shortcuts) and an end-of-run screen button.
- Both open `github.com/<repo>/issues/new` with title, labels and body
  pre-filled: build commit, mech, area, time into run, any recent console
  errors. The end-of-run button adds `session`. Verify early that the GitHub
  mobile app honours the pre-fill; if it does not, the link opens in the browser.
- The screenshot is copied to the clipboard inside the same click or keypress
  (browsers require a user gesture), for David to paste.
- **Shown only in debug mode** (the existing debug access), so friends never see
  a button to an issue tracker they cannot open.
- Must work on the phone if the game runs there.

### 9. The bug loop (Q5, later)

Port PocketSquire's BugProducer/BugConsumer to this runner rather than to tmux:

- **Producer:** picks the least-recently-scanned game area from a committed
  catalog (`tools/autonomy/coverage-areas.json`), dates on `autonomy-ledger`;
  files every verified finding as a `bug` issue with severity, through a
  premise gate against `Canon.md` (reachable in the shipped game, consistent
  with canon) carried over from `/write-bug`.
- **Consumer:** is simply the runner's card picker; bugs are cards.
- Starts only once the game has enough surface to scan. Scheduling between
  producer runs and normal cards is the builder's call.

### 10. Retiring the kanban board (Q6)

A clean sweep. After it, `git grep -i kanban` on `main` returns only historical
documents.

1. **Migrate** every card from the board on every branch (`main` has the
   oldest copy; `asset-pipeline` is 58 commits ahead and holds most of it) to
   issues before deleting anything, de-duplicated by card id: To Do → open `task`; In Progress → open `task` + `in-progress`;
   Needs David → `decision`; Done → closed, for history. Card text and ids are
   preserved in the issue body.
2. **Capture in-flight board edits** on `codex/flight-core` and
   `codex/music-vitest` (and `asset-pipeline`): migrate their cards too, then
   merge `main` into each branch (or tell their agents) so the board does not
   come back with them.
3. **Delete** `Robotech.kanban.md` and `.claude/skills/kanban/`.
4. **Rewrite** the references in `CONSTITUTION.md` (§2 surfacing, §3 "Read
   `Decisions/`", §8 "Keep the board current"), `CLAUDE.md` (where-things-live table, board mechanics),
   `AGENTS.md` ("how the board is edited"), `README.md`, `.gitattributes` and
   `.prettierignore`.
5. **Replace** the skill with issue mechanics written where both providers read
   them (`CLAUDE.md`, which `AGENTS.md` routes to). A Claude skill may wrap
   them, but must not be their only home.
6. **Leave** historical plans, specs and `.superpowers/` ledgers untouched: they
   record what was true then.
6a. **`Decisions/` stays the readable record.** Verdicts live in issues, but an
   agent offline or grepping must still find settled calls. Every
   `verdict-followup` PR, and every decision David answers that changes the
   project rather than one asset, adds a `Decisions/NNNN` entry linking the
   issue. §3 says so. `CutList.md` is unchanged.
7. **Update agent memory:** delete `kanban-as-shared-memory.md`, replace it with
   an issues-as-shared-memory note, update `MEMORY.md`.

### 11. Order of work (Q11)

Thin slices. Each one is usable on its own; game work continues throughout.

**Tripwire against the tooling eating the game:** after slice 4, loop work
stops until the tracer bullet (one complete run) is playable on production.
After that, each further slice needs a `playtest` issue from David filed since
the previous one. The critic (slice 7) is built only once some category
actually has 10 verdicts.

**Before slice 2's build, a ten-second phone check:** one hand-made decision
card with a composed A|B image, opened in the GitHub mobile app. Composing the
two options into one image is the default; side-by-side layout in markdown is
not reliable on a phone.

| Slice | Delivers | Done when |
|---|---|---|
| 1. Foundations | `gh` installed and authed; GitHub App; ruleset on `main`; labels; Project board; card migration; kanban sweep; constitution amendments (§2, §3, §6, §8); memory updates | No board remains; every former card is an issue; Codex and Claude agents both read the new mechanics |
| 2. Decision cards | Card format, verdict-lock Action, nudge Action, control issue | **The Queadluun-Rau material choice is answered from David's phone and the fix merges** |
| 3. Release gate | Deploy from Actions, boot check, promotion, `release-blocked` issue | A deliberately broken build stays off production |
| 4. Runner | Agent account and clone, chained loop, two adapters, claims and leases, runner-run CI, review, path guard, merge, stop conditions, heartbeat, kill switch, Task Scheduler start | Three cards merged unattended overnight; `pause` from the phone stops it |
| 5. Playtest capture | Hotkey, end-of-run button, session gate | A session issue filed from the game unblocks a `system:` card |
| 6. Taste seeding | Upfront session, `Taste.md`, `taste/refs/`, first reference batches | First `taste-ref` batch answered from the phone |
| 7. Critic | Predictions, scores, handover, audit, revocation | Scores visible per category; handover proven on a test category |
| 8. Bug loop | Producer, coverage catalog, premise gate | Producer files a verified bug the runner then fixes |

## Calls made after the builder check

A reviewer read this spec as its builder. These answers are the agent's calls,
recorded so David can strike any of them.

- **Approving this design approves its constitution amendments and the board
  deletion.** David asked for both directly (Q1, Q6, Q9). Slice 1 is one sweep;
  no interim period where board and issues coexist.
- **One claim protocol for everyone.** Interactive sessions (David's, Codex's)
  claim cards with the same claim comment and lease the runner uses (§5 step 4),
  and the mechanics in `CLAUDE.md` say so. The runner never takes a card under a
  live claim. Migrated In Progress cards stay with whoever holds them.
- **The runner has its own ports.** Dev and preview inside runner worktrees use
  a second pinned pair (proposed 5183 / 4183, `strictPort`), set by the runner
  through an environment variable that `vite.config.ts` reads. The "never pass
  `--port`" rule exists to stop new origins costing David a browser grant; no
  human opens the runner's ports, so the rule's reason does not apply there.
  `CLAUDE.md` records the exception.
- **The runner does not wait for David to be idle.** The 70% headroom is
  measured against the whole usage window, David's use included, which is what
  protects his sessions. The runner's processes run at below-normal priority so
  his machine stays responsive.
- **A verdict that differs from the shipped guess** makes the runner file a
  `task` labelled `verdict-followup`, top priority, exempt from the session
  gate, linked to the decision. The agent that picks it up switches the game to
  David's choice and, in the same PR, adds or supersedes the `Taste.md` entry.
  A changed verdict on a closed card does the same, and the critic's score for
  that card is recomputed from the latest verdict.
- **Slices 3 and 5 depend on game milestones, and wait for them.** Neither
  builds game features. Until flight lands on `main`, the boot check is "loads,
  renders a frame, no console errors"; the 30-second flight is added when the
  flight core merges. Slice 5 needs an end-of-run screen; until one exists, only
  the hotkey ships. Debug mode itself is a `?debug` URL flag. Friends who find
  it see a debug overlay and a link to an issue tracker they cannot open, which
  is harmless for a non-commercial game among friends.

## Left to the builder

- Label names, Project field names, exact issue-template wording.
- Runner internals: language details, polling intervals, logging, worktree
  location, lock-file mechanics.
- Exact CLI invocations and flags per adapter; how each reports usage limits.
- How the boot check detects "playable" and drives the 30-second flight.
- The playtest hotkey and how the screenshot reaches the clipboard on each
  platform.
- Whether the nudge runs as a scheduled Action or on each `decision` event.

## Unknowns to settle in the first slice that needs them

- **Is the repo private?** Decision cards with screenshots and the playtest
  link assume yes. (`gh` was not installed to check.)
- **Can either CLI report usage-window consumption?** Decides the headroom
  mechanism (§5).
- **Vercel promotion** with the current plan and `vercel.json`: confirm
  production can be decoupled from `main` and promoted by API.
- **Codex headless mode** on Windows: confirm `codex exec` can run a full
  card unattended, including `npm run ci`.

## Adversarial review, 2026-12-05

A second reviewer attacked the approved design. Its findings are folded into the
sections above; this is the index, so the reasons survive.

| Finding | Fix | Where |
|---|---|---|
| Write access to David's checkout lets an agent run code as David (git hooks, fsmonitor, VS Code tasks); a shared `.git` lets it prune his Codex worktrees | The agent account gets its **own clone**; "Robotech read-write" means that clone | §5 Lockdown |
| Nothing server-side stopped agents editing their own gates | Ruleset on `main` (free: repo is public), App token without `workflow`, runner path guard, runner runs from a pinned copy | §5 |
| Verdicts trusted labels agents can write, and agents could act as David through his `gh` login | Verdicts derived from David's comments by user id, body hash; agents never hold David's identity | §2, §3 |
| "Actually neither" would lock A | Strict lone-letter first line | §3 |
| Fine-grained tokens do not work for collaborators on a user repo | GitHub App instead of a machine user | §2 |
| Repo is public: strangers' issues and comments are injection paths | Runner only takes cards by David or the App; briefs exclude other comments; references linked, not committed | §2 |
| Stop conditions halted silently; no heartbeat; crash left claims stuck | Narrow to the fix instead of halting; heartbeat reported by the nudge; leased claims | §5 |
| CI was self-reported; reviewer failure read as "no findings" | Runner runs CI itself; reviewer fails closed | §5 |
| The queue never empties, so busy work is built in | Play budget: 5 agent-proposed merges per playtest | §6 |
| Session gate could deadlock and did not prove the build was played | Hotkey playtests count; ancestry check | §6 |
| Critic could pass by echoing the recommendation | Critic blind to it; must beat that baseline; fixed categories; stricter audit | §7 |
| "Visible to friends before David" made every visual change blocking | Narrowed to the first ten seconds; cap of 3 unanswered guesses per category | §1 |
| Headless Chromium no longer falls back to software WebGL; late checks could roll production back | SwiftShader flags, ready flag, promote only `main` head, one `release-blocked` issue | §4 |
| Phone rendering of side-by-side screenshots unproven | Phone check before slice 2; composed A|B image | §11 |
| `Decisions/` orphaned by issue verdicts | Project-level verdicts still get a `Decisions/` entry | §10 |
| Eight slices of tooling before the game is playable | Tripwire after slice 4 until the tracer bullet is on production | §11 |

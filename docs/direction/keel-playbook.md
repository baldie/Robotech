# Keel playbook

Keel reads this only when diagnosing something. Its core principles are in `.claude/agents/keel.md`. When a lesson from the experiment log proves durable, Keel moves it here through a PR.

## Measuring each stage

All stage times come from issue and PR timelines, read through the app.

| Stage | From | To |
|---|---|---|
| Queue | issue opened | first `claim` in the status comment |
| Build | claim | PR opened |
| CI | PR head pushed | `ci` and `visual` concluded |
| Review | PR green | `Review of <sha>` comment |
| Rework | `Changes requested` | next head pushed |
| Merge wait | Pass and green | merged |
| Deploy | merged | the Vercel deployment status on GitHub is `success` |

- **Rework rate:** reviews with Changes requested, divided by all reviews, over 24 h.
- **Re-review rate:** reviews of a head whose own diff matches an earlier Pass.
- **Conflicts:** PRs whose mergeable state is `CONFLICTING`, plus "merge main into" commits.
- **Escaped defects:** bugs that name a suspect PR merged in the previous 48 h.
- **Cost proxy:** runs (claims, follow-ups, reviews) and their wall-clock time per merged issue. Token counts aren't visible to agents, and David chose not to be in the loop for them.

## Known failure patterns

| Symptom | Usual cause | First lever |
|---|---|---|
| Many reviewed, green PRs unmerged | A gate failing on batch heads (2026-12-17, PR #1889), or review lapsing on merges from main | The gate's batch handling; #1890's carry-over |
| Batches fail and bisect one round at a time | One red member, or a gate that judges the batch rather than its members | Smaller batches, or gating members on their own PRs |
| WIP climbs while merges stay flat | Starting outruns merging | The per-stage WIP limit; pausing new tickets |
| One PR churns through 3 or more fix rounds | The ticket is too big or too vague | Split the ticket with the same scope; sharpen the brief |
| Tickets held for no real reason | Dispatch's dependency-word rule misreading prose (#1825) | Reword the ticket; fix the rule |
| `ci fast` slows down | A slow test file, or a lost cache | Shard or cache it; file a rewrite; retire it only with evidence |

## Splitting a ticket

- Split when a PR has needed 2 or more fix rounds, or has been open more than 24 h with review findings unaddressed.
- Each part keeps the original scope and has its own done line.
- The original issue lists the parts and closes when they land.
- Nothing David asked for is dropped. If a split would drop or change scope, file a card instead.

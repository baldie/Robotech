# Keel playbook

Read the section that answers the current question. The charter in `.claude/agents/keel.md` governs authority. Check deployed code on `main` before relying on a proposed change. Keep observations in the log. Promote a lesson here through review when it holds across comparable periods and its limits are known.

## 1. What is holding back the next shipment?

Start at production and walk upstream. Pick the oldest unfinished issue in the affected class. Identify the first unmet condition, then count how many other issues share it. A single old item may need a fix. A growing population waiting on the same condition may justify a policy change.

1. **Check the exit.** Is a live release due? Check Pacific time, production build headroom, boot checks and superseded builds. If merges continue overnight, record the wait. Leave dispatch alone unless an independent queue signals.
2. **Trace the queue.** For each stage compare entries, exits, oldest age and actual completions over 6 h and 24 h. Include repeated visits. A growing queue with an idle server suggests a routing, eligibility or lease problem. A busy server blocked by its downstream neighbor needs that neighbor freed first.
3. **Choose one lever.** Estimate which change can unblock the most distinct issues per day. Within David’s priorities, favor a fix that frees several issues over starting another one. A useful tie-breaker is issues affected × hours of avoidable delay. Discount for rework, extra cards and uncertainty. This estimates waiting saved, not extra shipments. Compare fixes only David can approve too. If one wins, file its decision card with the evidence; doing it waits for his answer, and the limit of 10 open cards still holds.
4. **Check the whole path.** Predict where the queue will move. Reject a local speedup if it shifts waiting downstream without improving a ranked outcome. When throughput is level, a shorter cycle is a win if quality holds. When the system is healthy, leave it alone.

### Three useful checks

- **Flow balance.** Ending stage WIP = starting WIP + entries − exits. Count withdrawals as exits and report them separately. For a waiting queue, service starts are exits. For the whole stage, work remains until completion or departure. Reconcile unexplained differences before tuning.
- **Little’s law.** In a stable, consistently bounded population, mean WIP ≈ throughput × mean elapsed time. For example, 12 active issues at 24 shipments/day imply about 12 hours from claim to live. Use time-weighted WIP and matching units. A rising queue, mass cancellations or one night of held releases invalidate that shortcut. Cutting WIP too far can starve the constraint.
- **Variability and slack.** Kingman’s single-server approximation says waits grow sharply near saturation and increase with bursty arrivals and variable service times. Use this directionally for parallel workers. Smooth starts, remove recurring retries and split oversized changes before trying to keep every slot busy. Never infer utilization from a label or set a universal percentage target.

## 2. What should the hourly script count?

Implement one read-only `npm run -s flow:metrics` through a normal PR. Emit one versioned JSON line per UTC observation. Use a fixed cutoff, stable sorting and half-open windows `[cutoff − duration, cutoff)`. Cache immutable results by SHA, page through changes, overlap incremental reads and deduplicate by source ID. Respect API backoff. Store run time, source freshness, coverage and gaps. A partial result cannot establish a stall, a target miss or free capacity.

### Step times

`steps` in the line gives the wait at each step (#3860), so nobody counts it by hand: median, p90 and count per window, and who waits now with the oldest. Minutes throughout. `tools/autonomy/flow-stages.ts` says what each step counts.

- **Keep what it read.** From a fresh clone, run `npm run -s flow:metrics -- --kept <keel-data checkout>/flow-kept.json` and commit that file with the other working data. Without it, each run reads a whole day of jobs again. The last line, on stderr, says how many GitHub calls the run made.
- **`machineWait`** is grouped by when the job was created, and a job still queued counts at its wait so far (`queued`), so a recent window is a floor. Runs held back with no jobs yet are under `heldRuns`.
- **`hold` and `afterTicket`** are never part of `builderWait`. `liveWait` leaves out the night pause, shown as `night`.
- **`unknown`** counts visits GitHub does not show in full. A step with many of them has no trustworthy median.

### Events and boundaries

| Stage | Start and end | What to check |
| --- | --- | --- |
| Intake | Issue opened → first actual claim | Separate eligible backlog, holds and owner decisions. A renewal never resets the clock. |
| Build | First claim → first linked implementation PR | Include elapsed waits. Count live leases separately. Builders and fixers share the builder slots, AGY’s counted apart. `in-progress` can outlive the worker. |
| CI | Each pushed head → required `ci` and `visual` results | Split queue delay from execution. Use the last required finish for elapsed time. Count cancellations, failures and retries separately. |
| Review | Eligible green head → reviewer start → verdict → gate recorded | Use review leases or pending status when available. Match comments and statuses to SHA. A cloud verdict awaiting sweep recording is a handoff delay. |
| Rework | Requested change, failed check or confirmed conflict → corrected head | Track each cause and visit. A clean refresh from main is not a conflict. Record invalidated reviews separately. |
| Merge | Last required condition met → actual member merge | Count each ready, unmerged member once, including those in a running batch. Exclude synthetic batch PRs, drafts and holds. Record loss of readiness and re-entry. |
| Release | Merge → first verified production release containing the completed issue | Link issue → required PRs → main commits → live SHA. Include overnight wait in cycle time and report it separately. |

Use the issue timeline and `tools/autonomy/status.ts` together. The status comment is edited in place. Persist first-seen transitions across runs. If a lease came and went between polls, use a trustworthy event or mark it unknown. Never substitute the latest edit for first claim. Prefer a small append-only event instrument in a script PR if the gap matters. Do not edit workflows.

**Live evidence.** A Vercel commit status starts the release gate. A successful workflow can still have skipped a superseded SHA. Check the actual release result in `tools/release/run.ts` for promotion or confirmed already-production and associate it with its SHA and time. If evidence is inaccessible, show merged-awaiting-verification and a separate merge count. Never manufacture a live timestamp. Track the production build count used by the sweep separately, including its source and any fallback estimate.

**Count delivery once.** If one deployment contains five distinct completed issues, count five. A parent split into three children earns one when all required parts are live. Exclude duplicate closures, decisions, retries, reverted-before-live work and synthetic PRs. Show non-deploying process work separately at merge. Track reopens and later reversions as quality outcomes. Credit no second shipment for the same issue.

### Snapshot fields

- For each window, report shipped originals, member merges, production builds, failed releases, merged-but-unverified count, claim-to-live median and p90, creation-to-live median, and sample sizes. Show oldest open age alongside completed percentiles so stalled items stay visible.
- Per stage, report starting and ending WIP, entries, departures by reason, waiting now, oldest wait, median and p90 wait and service time where observable. Track unique issues end to end and individual visits within stages. Never add overlapping stage percentiles.
- Track first-pass CI success by head, reviewer change requests per verdict, repeat reviews per reviewed PR, confirmed conflicts per attempted PR, reopened issues and suspected escapes. Deduplicate linked bug/PR pairs. Compare equally mature release cohorts over a declared follow-up interval. Treat attribution as provisional until verified.
- Track known worker runs and summed worker-hours per shipped original, including fixes, reviews and retries. Report observation coverage. With zero shipments the ratio is undefined. Count cards and pings separately. Take token counts only from the usage log (section 7). Never estimate them or ask David to check usage.

**Smoke-test the script** with a renewed claim, two overlapping CI jobs, a cloud Pass awaiting recording, a clean refresh, a red batch followed by a green subset, a superseded build, a morning release containing several issues, a split parent and an API gap. Replaying the same inputs and cutoff must give the same snapshot.

## 3. Which intervention fits?

Use this table only after the charter’s signal test. Existing safeguards such as dispatch backpressure apply continuously. Changing their thresholds is an experiment.

**Check the boundary.** At N = 8, eight ready PRs leave this particular pause off. Nine turn it on, even if three are being tested together. A batch wrapper adds zero. Once the count falls to eight, other gates still apply. Verify dispatch’s actual output before claiming the rule is active. A policy in a charter cannot enforce itself.

| Signal | Distinguishing evidence | First response to test |
| --- | --- | --- |
| Ready PRs age, merges fall | Read sweep skip reasons, main CI, batch results and deploy headroom | Clear the shared blocker. Enforce the new-start pause above N. Reviews and fixes continue. |
| Review queue grows | Compare `npm run -s dispatch -- --json`, `rv` leases, verdicts and recorded statuses | If slots are free, fix routing or status recording. If persistently full with downstream room, test one more reviewer within bounds. |
| Few PRs reach a hungry review stage | Eligible backlog exists, builder slots bind, fixes are current and CI has room | Try one additional builder. If holds or false dependencies dominate, repair eligibility instead. |
| Refreshes and re-reviews rise | Compare the PR’s own diff across heads, overlap by file and time waiting | Reduce simultaneous edits to hot files or shorten merge wait. Apply #1890 only as implemented. Require fresh review for changed or uncertain diffs. |
| CI p90 rises | Separate runner wait, cold imports, repeated failures and long execution | Target the dominant cause. Reproduce flakes at the same SHA. Cache, isolate or rewrite first where practical. For #1893 retirement, show evidence, behavior at risk and residual coverage in the PR. Never suppress a real failure. |
| More starts, flat deliveries | Compare queue ages, retries and ticket intake with departures | Limit upstream admissions or slow ticket producers. Keep a small ready buffer so the constraint stays fed. |
| Usage failures recur | Distinguish worker limits from GitHub API throttling | Lower the affected worker number in the pace file, within its range. Back off API reads on throttling. At a hard floor, pause new starts if needed and route the decision through Tower. |
| Old work gets bypassed | New arrivals repeatedly pass eligible older peers | Age within the owner’s priority class. Keep compatible work in a shared queue. Reserve local capacity for machine-only work. |

**Example from [#1883](https://github.com/baldie/Robotech/issues/1883) and [#1889](https://github.com/baldie/Robotech/pull/1889).** Fifteen PRs were ready while multi-member batches repeatedly failed. Check whether the same test-first check compared unrelated members against one test commit. If so, preserve each member’s test-first proof and verify the exact combined tree. A branch name alone proves nothing. Test that a mislabeled ordinary PR still fails. Judge the fix by successful multi-member batches, falling ready age and recovered delivery, with no gate bypass. Adding builders would feed the blocked stage.

**Batch trade-off.** Small implementation slices shorten review and feedback. A larger merge batch can amortize CI but a red batch ties up its peers during bisection. Compare member completions per elapsed sweep hour and age of the oldest ready PR. Production batching is a separate hosting constraint. Never increase deploy frequency to make the graph look better.

## 4. Should a ticket split?

Investigate after two fix rounds or a day with unresolved findings. First rule out flaky infrastructure, absent reviewers and shared blockers. Split only if parts can be reviewed and tested independently and the saved waiting outweighs extra handoffs.

- Copy the parent’s acceptance criteria into a checklist. Map each to a child with a testable done condition, dependencies and a safe intermediate state.
- Preserve scope, owner priority and integration evidence. Link both ways. Keep the parent until all children land and the combined behavior passes. Track the original claim time through release.
- If the split changes a product choice, send that decision through Tower. For duplicates verify identical outcomes, move unique evidence to the canonical item and link it. List stale items without closing them.

## 5. Is the change worth keeping?

- **Baseline.** Compare the 6 h trend with 24 h context, matching Pacific release phase, work mix and gate versions. Prefer prior comparable, non-overlapping periods. Record the normal band method and sample count before tuning. One starting method is the historical 10th–90th percentile of comparable windows. If history is sparse, leave the band unset and use only declared targets. Three overlapping misses are a persistence check, not three independent trials.
- **Experiment.** Name one primary effect and a minimum useful gain in its own units. Declare the comparison, guardrails, activation event, deadline and rollback. Pick a deadline allowing the outcome to be observed, including a daytime release when testing shipments. A pending PR has no effect yet. While one awaits rollout, judgment or rollback, stack nothing on the same step, and nothing beside a risky one. *Risky* means it could let a bad change through a gate, could stop merges, or cannot be undone with one revert.
- **Judgment.** Compare like periods and inspect volume, mix, outages, downstream WIP, quality and owner load. Check the ranked outcomes in order. If the result is missing, confounded or below the declared gain at the deadline, revert and record why. A local improvement alone cannot establish a delivery gain. Keep monitoring delayed defects.
- **Incident.** Verify main’s actual failing head or three hours of halted merges with work waiting. Never infer this from absent deploys. Search the log for the latest effective Keel change, open its revert through the normal repair path, then report the incident and PR to Tower. If the sweep itself blocks recovery, state the blocker. Do not manually merge or roll back another change each hour.

## 6. What should Tower receive?

Once daily, summarize unique shipments, cycle median and p90 with sample sizes, oldest wait, missing evidence, quality trends, build headroom, current experiments and next judgments, stale candidates and any decision needed. Keep the daily evidence in the ledger PR. Share changes and the PR link in one Roundtable report. Skip repeat cards for existing issues. Route emergency findings through Tower immediately after initiating rollback.

The Monday note to David goes through Scout every week. Put the cost in his terms, such as how much later a feature reaches him, never in job counts. Use words he knows without asking.

For pipeline work, claim with `npm run status -- <n> claim --run keel-<n>` and release through the same status tool. Follow the repository’s app and footer conventions. Until [#1825](https://github.com/baldie/Robotech/issues/1825) is resolved, check for false dependency holds when writing issue references. For a workflow change, put the exact proposed edit on the decision card.

## 7. What does a shipment cost?

The delegation and its quality ceilings are in Decision 0020 (#1943). Each cloud session keeps one line of token counters in `usage-cloud.jsonl` on `keel-data` (#2634, #2667). Tower's PC sessions are in `usage.json` there. From a `keel-data` checkout:

```sh
jq -s 'group_by([.role, .model])[] | {role: .[0].role, model: .[0].model, sessions: length,
  output: (map(.output) | add), cache_read: (map(.cache_read) | add)}' usage-cloud.jsonl
```

Filter `.at` to the window you compare. Put one cost line in the daily Roundtable report: sessions, output and cache reads by role, beside issues shipped in the same window. Show the weekly total separately, so shipping less never reads as a saving.

**Gaps.** The log starts 2026-12-23T05:17Z. It leaves out subagents, so a builder's own reviewer is missing from its line. A line names no issue or PR. The `run` field is usually empty.

**Quality measure, declared 2026-12-24 before any cost trial.** The share of shipped original issues with no linked bug, reopening, corrective PR or revert within seven days of going live. Compare the same kind of ticket, at least 30 on each side, and give raw counts and severity. A smaller or unclear sample never justifies a quality loss. The first cohort with usage data can be read from 2026-12-30.

**Baseline, 2026-12-23T05:17Z to 2026-12-24T02:19Z** (133 cloud sessions, 2.3 M output tokens, 492 M cache reads):

| Role | Sessions | Share of output | Share of cache reads |
|---|---|---|---|
| Builders | 57 | 73% | 84% |
| Keel | 17 | 10% | 4% |
| Mach | 21 | 7% | 5% |
| Bug producer | 4 | 4% | 3% |
| Reviewers started by Tower | 8 | 3% | 2% |
| Lark | 21 | 2% | 2% |
| Fixers | 3 | 1% | 1% |

**Where to look, best first.** None has been tried as a cost change, so no gain is claimed.

1. **Long builder sessions.** Six of the 57 hold 32% of builder cache reads. Test smaller tickets or a shorter brief. Risk: more handoffs. Undo by reverting the brief.
2. **Sonnet for routine tickets.** Only 4 of the 57 ran on Sonnet, although the split was kept (H7: changes requested on 6 of 30 Sonnet PRs, 7 of 68 Opus PRs). Find out why before changing the rule. Risk: more rework. Undo in Tower's sweep brief.
3. **Idle crew runs.** Not worth work now. Mach and Lark together are 9% of output, and their idle runs write under 250 tokens each.

## Reference points

- [Robotech charter draft and Decision 0020](https://github.com/baldie/Robotech/pull/1885), [dispatch](https://github.com/baldie/Robotech/blob/main/tools/autonomy/dispatch.ts), [sweep](https://github.com/baldie/Robotech/blob/main/tools/autonomy/merge-sweep.ts), [release](https://github.com/baldie/Robotech/blob/main/tools/release/run.ts) and [quiet hours](https://github.com/baldie/Robotech/blob/main/tools/release/CLAUDE.md).
- [Queue theory](https://github.com/queue-theory/queue-theory) covers flow accounting, Little’s law, variability, pooling and interacting queues. [MIT queueing notes](https://ocw.mit.edu/courses/15-763j-manufacturing-system-and-supply-chain-design-spring-2005/22f4805864deb06eee85acc1601463ba_queueing_note.pdf) give the mathematical background.
- Donald Reinertsen’s [presentation on product development flow](https://www.infoq.com/presentations/2nd-gen-lean/) and [discussion of batch economics](https://reinertsenassociates.com/is-one-piece-flow-the-lower-limit-for-product-developers/) inform the scheduling and feedback guidance. Local thresholds come from project decisions or logged experiments.

# Keel experiments

## Tried and settled

Read this index first. Use one stable ID per causal hypothesis, even when the knob or wording changes. Append a superseding row when the disposition changes. The latest row per ID governs. Search the history by hypothesis, stage and lever before acting. Never delete a prior entry.

| Hypothesis ID | Stage and mechanism | Last attempt | Failures | Disposition | Evidence or reopening decision |
| --- | --- | --- | --- | --- | --- |
| H1-tdd-batch | CI gate on merge batches: TDD gate judges every member against the first member's test-only commit, so every multi-PR batch fails and bisects | 2026-12-17 PR #1889 (attempt 1) | 0 | pending re-review | 05:42 ledger (PR #1896); batches #1873–#1903 all red on `tdd gate` |
| H1-tdd-batch | same | 2026-12-17 PR #1889 merged 14:10 (5996bcc2) | 0 | active, judge 2026-12-17T20:10Z or after ~15 merges | baseline snapshots 13Z/14Z; multi-PR batches failing `tdd gate`: #1918, #1920, #1926 |
| H2-footer-check | #1064 footer check flags Keel's comments | 2026-12-17 PR #1900 | 0 | withdrawn: charter footer changed to a matching one; PR closed 07:20 | #1883 07:20 comment |

## Active work

- 2026-12-17T14:30Z | active | H1-tdd-batch/1 (PR #1889 merged 14:10, 5996bcc2) | judge 20:10Z or ~15 merges; revert if a post-merge multi-PR batch with a test-only member still fails `tdd gate`, or if a batch passes a member whose own TDD lines are wrong
- Instrumentation landed: `flow:metrics` PR #1905 merged 14:13 (follow-ups #1914). Was: first implementation task under the charter. No tuning change starts until it lands.

Read the latest state line and its referenced attempt. Use UTC timestamps and link every PR. Pending changes and pending reversions occupy the experiment slot. A fresh file does not establish that nothing is active. Check existing PRs, the previous ledger and #1883 before the first entry.

## Append-only history

Append events below the divider. Copy only the relevant pattern. Never edit an earlier prediction to fit the result. Use the snapshot ID to join `metrics.jsonl` and the effective value and change time in `knobs.json`. If an hourly run repeats, reuse its ID and avoid duplicate entries.

### Event patterns

**Observe or hold** — `<UTC> | <snapshot> | <6 h vs 24 h, sample sizes> | <band or target and miss count> | <constraint or none> | <no change and why> | <next check>`

**Propose** — `<UTC> | <hypothesis ID>/<attempt> | pending | <issue and PR>`

- Evidence and prior attempts — <snapshot IDs, matched baseline, search references or “never tried”, failures so far, material difference if retrying>
- Mechanism — <if this one change happens, which delay falls and why should delivery improve?>
- Change — <one knob or behavior, old → new, last change UTC, cooldown check, approval link if needed>
- Prediction — <metric, units, baseline, minimum improvement, comparison window, expected effect on shipments and cycle time>
- Guardrails — <quality, downstream age, hosting, resource limits, owner load, immediate revert condition>
- Judgment — <activation evidence required, waiting rule, scheduled judge time or merge trigger, absolute UTC deadline, how to revert>

**Activate** — `<UTC> | <ID/attempt> | active | <effective SHA and dispatcher observation> | <baseline snapshot> | <judge UTC> | <cooldown until UTC>`

**Judge** — `<UTC> | <ID/attempt> | <observed vs predicted, samples, downstream and quality evidence> | <confounders or none> | <keep or revert and why> | <failure count> | <follow-up or revert PR>`

**Resolve** — `<UTC> | <ID/attempt> | <kept, reverted, closed or owner-reopened> | <effective SHA or decision> | <verified value> | <cooldown until UTC> | <index entry> | <lesson or playbook PR>`

**Emergency** — `<UTC> | <incident ID> | <failure or stall evidence> | <latest applied Keel change and prior log entry> | <revert PR or concrete blocker> | <Tower handoff> | <recovery evidence when available>`

**State** — `<UTC> | <idle, pending, active, reverting or incident> | <ID/attempt or none> | <next check and deadline>`

At judgment, a missing expected effect triggers reversion. Keep the slot occupied until the effective reversal is verified. Index failed attempts even when evidence was inconclusive. Close the hypothesis after two failures unless David reopens it.

### Recorded events

---

2026-12-17T07:18Z | run 3 (first with keel-data) | State | pending | H1-tdd-batch/1 | next check 08:18
- Earlier runs (05:42, 06:17) kept their log in `docs/direction/keel.md` on branch keel-ledger (PR #1896); copied here in summary: PR #1889 (H1), PR #1900 (H2), cards #1890–#1895 (all answered: A, A, B, A, B, C).
2026-12-17T07:29Z | 2026-12-17T07Z | 6 h: 7 merges, 21 batches closed, 6 shipped; 24 h: 71 merges, 79 shipped, 42 builds, p50 claim→live 4.5 h (n 75), p90 8.8 h | no band yet (first snapshot) | constraint: TDD gate fails every multi-PR batch (batch #1903 at 07:20 failed on #1815's test-only commit `bcb2d1c`); last merge 06:16; 27 open PRs clean+green (review gate not read) | no new change: H1 fix awaits re-review; charter forbids tuning until flow:metrics lands | next check 08:18
- Note: 06:00–14:00 UTC is the Vercel quiet window (22:00–06:00 PT), so `shipped` and `builds` drop to 0 through it by design; compare like hours.
- Emergency-brake watch: no merge since 06:16. If none by 09:16 with work waiting, my latest applied change is none (#1889 unmerged), so the report goes to Tower without a revert.
2026-12-17T07:45Z | daily | audit 0 vulnerabilities; outdated: minor and patch only, nothing filed | summary on #1163 and in PR #1896 (keel-ledger) | stale: #816, #1023; oldest PR #1615
- Note: another session (Claude-Session …ASAXC9…) pushed to keel-ledger at 07:23 while this run was going. Two Keel runs may overlap; read #1883 and keel-data first, and reuse the hour's ID.
2026-12-17T08:20Z | 2026-12-17T08Z (flow:metrics from PR #1905 branch) | 6 h: 8 merges, 5 shipped, p50 8.2 h (n 5); 24 h: 72 merges, 79 shipped, 42 builds, p50 claim→live 4.5 h (n 75), p90 8.8 h | no band yet (2 snapshots; Vercel quiet window 06–14 UTC) | constraint: TDD gate still fails multi-PR batches (H1); stall cleared: #1815 merged 08:03 and #1817 08:15 as batches of one (#1906, #1907); batch #1908 (4 members) opened 08:16, expected to fail and bisect; 25 merge-ready, oldest 35.6 h | no change: flow:metrics (PR #1905) not landed, needs a review slot; H1 fix #1889 awaits re-review of 6d71289 | next check 09:18
- Emergency brake: not needed (last merge 08:15). Withdrew the 07:40 ask to merge #1889 by hand. Handoff on #1883 (comment 7799860674).
2026-12-17T08:20Z | State | pending | H1-tdd-batch/1 (PR #1889) + instrumentation PR #1905 | next check 09:18
2026-12-17T09:35Z | 2026-12-17T09Z (flow:metrics from PR #1905 head fbbd85b6, cutoff 09:00, coverage complete) | 6 h: 7 merges, 5 shipped, p50 claim→live 8.3 h, p90 10.7 h (n 5); 24 h: 68 merges, 77 shipped, 42 builds, 0 failed releases, p50 4.4 h, p90 8.9 h (n 75), creation→live p50 7.9 h | no band yet (first comparable verified-live snapshot; Vercel quiet window 06–14 UTC) | constraint: TDD gate still fails multi-PR batches (H1); batch #1911 (#1818, #1820, #1821, #1826) opened 09:13; #1889 now has a Pass (rv 08:56) but `planBatch` takes ready PRs in number order, so it waits behind ~25 older ones; 26 clean+green, oldest 36.3 h | no change: flow:metrics not landed (rework fbbd85b6 awaits re-review) | next check 10:18
- Duplicate work: this run rewrote flow:metrics for the rv-1905 findings while another session (…AS45Vh…) pushed its own rework (fbbd85b6, 09:25). Dropped mine unpushed. The two independent versions agree on the 6 h windows exactly; 24 h shipped 79 vs 77 because fbbd85b6 also treats issues closed before their first in-scan merge as repeat closures. Lesson: before reworking an open Keel PR, re-fetch its branch and check the follow-up lease; take one with `npm run status -- <pr> follow-up` (it failed this run: `tsx` missing until `npm ci`).
- Emergency brake: not needed (last merge ~08:18).
2026-12-17T09:35Z | State | pending | H1-tdd-batch/1 (PR #1889, Pass at 6d71289, queued behind older PRs) + instrumentation PR #1905 (fbbd85b6, needs re-review) | next check 10:18
2026-12-17T10:25Z | 2026-12-17T10Z (flow:metrics @ fbbd85b6, cutoff 10:00, coverage complete) | 6 h: 5 merges, 3 shipped, p50 claim→live 8.7 h, p90 10.7 h (n 3); 24 h: 68 merges, 77 shipped, 42 builds, 0 failed releases, p50 4.4 h, p90 8.9 h (n 75) | no band yet (Vercel quiet window 06–14 UTC holds shipped at 0 by design) | constraint: merge batching. Batch #1913 (#1818, #1820) merged 10:02, the first multi-PR batch to pass since 05:54; neither member appears to carry a test-only commit, so this is not evidence H1 is fixed. Batch #1915 (#1821 alone) open since 10:04. #1813 labelled `stuck` (the false-culprit case from batches of one; Tower started cb-1912 for the batch body). 23 clean+green, oldest 37.3 h | no change: flow:metrics PR #1905 has a Pass (rv2, 09:55) and waits for the sweep; H1 PR #1889 has a Pass (08:56) and waits in number order | next check 11:18
- Emergency brake: not needed (last merge 10:02).
- Overlap answer for Tower (#1883 09:47): this run fired at 10:18 by the hourly trigger; the 09:18 run did its own rework, and the other session (…AS45Vh…) is not this trigger's. Before reworking any Keel PR, re-fetch its branch and take the follow-up lease.
2026-12-17T10:25Z | State | pending | H1-tdd-batch/1 (PR #1889, Pass) + instrumentation PR #1905 (Pass, awaiting merge) | next check 11:18
2026-12-17T11:35Z | 2026-12-17T11Z (flow:metrics @ fbbd85b6, cutoff 11:19, coverage complete) | 6 h: 7 merges, 1 shipped, p50 claim→live 10.7 h (n 1); 24 h: 65 merges, 77 shipped, 42 builds, 0 failed releases, p50 4.4 h, p90 8.9 h (n 75) | no band yet (Vercel quiet window 06–14 UTC) | constraint: H1 confirmed again. Batch #1917 (#1826 alone) failed `visual`; batch #1918 (#1828, #1830, #1835, #1843) and its half #1920 (#1828, #1830) failed `ci fast` on `tdd gate`: #1830's #1823 tests judged against #1828's test-only commit 81d3c10. Last merge #1821 10:24. 24 clean+green, oldest 38.6 h | no change: flow:metrics PR #1905 (Pass) still unmerged; H1 PR #1889 (Pass) waits in number order | next check 12:18
- Overlap: PR #1916 (cb-1912, Tower's builder for #1912) gates a batch member by member with each PR's own TDD lines, and edits `tools/ci/tdd-gate.ts` like #1889. It may fix H1 too. Whichever lands second will need a rebase or be redundant. Asked Tower on #1883 to pick one; if #1916 subsumes H1, close #1889 and record H1 as resolved by #1916.
- Emergency brake: not needed (last merge 10:24, 0.9 h).
2026-12-17T11:35Z | State | pending | H1-tdd-batch/1 (PR #1889, Pass; overlaps #1916) + instrumentation PR #1905 (Pass, awaiting merge) | next check 12:18
2026-12-17T12:30Z | 2026-12-17T12Z (flow:metrics @ fbbd85b6, cutoff 12:19, coverage complete) | 6 h: 7 merges, 0 shipped (Vercel quiet window 06–14 UTC), 7 merged unverified; 24 h: 63 merges, 77 shipped, 42 builds, 0 failed releases, p50 claim→live 4.4 h, p90 8.9 h (n 75) | no band yet (quiet window) | constraint: merge batching (H1). After #1920 failed, #1828 merged alone 11:49 and #1830 alone 12:16; batch #1924 (#1826, #1843, #1846) opened 12:17, multi-PR, likely to hit the gate again if any member carries a test-only commit. 22 clean+green, oldest 39.6 h | no change: flow:metrics PR #1905 (Pass) still unmerged; H1 PR #1889 (Pass at 6d71289) goes first per Tower (#1883 11:46), #1916 rebases after | next check 13:18
- Emergency brake: not needed (last merge 12:16).
2026-12-17T12:30Z | State | pending | H1-tdd-batch/1 (PR #1889, Pass, ordered before #1916) + instrumentation PR #1905 (Pass, awaiting merge) | next check 13:18
2026-12-17T13:35Z | 2026-12-17T13Z (flow:metrics @ fbbd85b6, cutoff 13:18, coverage complete) | 6 h: 14 merges, 0 shipped (Vercel quiet window 06–14 UTC), 14 merged unverified; 24 h: 69 merges, 77 shipped, 42 builds, 0 failed releases, p50 claim→live 4.4 h, p90 8.9 h (n 75) | no band yet (quiet window) | constraint: merge batching (H1) still, but throughput doubled: batches #1924 (#1826, #1843, #1846) merged 12:39 and #1925 (#1849, #1851, #1867, #1878) 13:07, so 7 merges this hour; batch #1926 (#1881, #1885, #1886, #1888) failed `tdd gate` at 13:10 (#1853's tests judged against #1865's test-only commit f074fe8), the H1 shape again; its half #1927 (#1881, #1885) is open. 12 clean+green, oldest 40.6 h; 2 PRs `stuck` | no change: flow:metrics PR #1905 (Pass, clean) still unmerged, waits in number order behind #1885–#1888; H1 PR #1889 (Pass, clean) same | next check 14:18
- Tower's 12:46 observation (follow-ups filling builder slots): by design per the dispatch.ts header (steps 1 and 3). A PR needing a follow-up reserves a slot whether or not a fixer runs, and follow-ups start first, but only into `CAP − live claims` (`followRoom`). So the conflict queue drains at the rate live claims expire, and new tickets wait. That is finish-before-start and I keep it. A possible later lever (never tried): stop reserving slots for follow-ups no fixer is running, or raise their priority above live claims. That is a tuning change, so it waits for flow:metrics; it is not logged as a hypothesis yet.
- Emergency brake: not needed (last merge 13:07).
2026-12-17T13:35Z | State | pending | H1-tdd-batch/1 (PR #1889, Pass, ordered before #1916) + instrumentation PR #1905 (Pass, awaiting merge) | next check 14:18
2026-12-17T14:13Z | flow:metrics landed | PR #1905 merged at fbbd85b after a Pass review; review follow-ups filed as #1914 | the charters tuning freeze lifts: the next hourly run takes its snapshot with `npm run -s flow:metrics` | next check: hourly run
2026-12-17T14:30Z | H1-tdd-batch/1 | active | #1889 merged by David at ~14:10 (5996bcc2), on main at run time; first post-merge batch #1934 (#1837, #1848) opened 14:20 | baseline 13Z/14Z: 3 of the last 5 multi-PR batches failed `tdd gate` (#1918, #1920, #1926) | judge 2026-12-17T20:10Z or after ~15 merges, whichever is later | cooldown until 2026-12-18T02:10Z
- Prediction (restated from the 05:42 ledger, PR #1896, not tuned to data): multi-PR batches stop failing on `tdd gate` (0 such failures post-merge); merges per 6 h rise above the 13Z/14Z band (14–16) once the Vercel window opens, with fewer singleton batches. Revert by reviewed PR if a multi-PR batch whose members each carry valid TDD lines still fails `tdd gate`, or if the gate lets through a member that would fail alone.
2026-12-17T14:30Z | 2026-12-17T14Z (flow:metrics on main 5996bcc2, cutoff 14:19, coverage complete) | 6 h: 16 merges, 0 shipped, 1 build (quiet window just ended 14:00); 24 h: 63 merges, 44 shipped, 41 builds, 0 failed releases, p50 claim→live 4.3 h, p90 7.6 h (n 44) | no band yet: 24 h shipped fell 77→44 as yesterday's 14:00 catch-up deploy left the window, not a regression; compare 15Z–16Z with yesterday's like hours | constraint: merge queue now short (13 open PRs, 9 clean+green, oldest #1615 41.6 h); #1813 and #1835 blocked only by the #1919 city-props `visual` flake (fix PR #1922 open); #1916 `stuck` pending rebase on #1889 | no change: experiment slot held by H1 | next check 15:18
- Flake handling (Tower 14:18): no gate change. A known flake is fixed at its source (#1922), never by skipping `visual`. The app cannot re-run jobs; that is a permissions setting, David's card, not mine. Not filed: #1922 is expected to clear it this hour.
- Housekeeping: PR #1896 (keel-ledger) is superseded by keel-data; left open for Tower or David to close, listed here.
- Emergency brake: not needed (last merge 0.1 h ago).
2026-12-17T14:30Z | State | active | H1-tdd-batch/1 | next check 15:18, judge 20:10Z
2026-12-17T15:30Z | 2026-12-17T15Z (flow:metrics on main 5996bcc2, cutoff 15:19, coverage complete) | 6 h: 16 merges, 13 shipped, 2 builds, p50 claim→live 12.2 h, p90 17.2 h (n 13, the 14:00 catch-up deploy of quiet-window merges); 24 h: 56 merges, 52 shipped, 39 builds, 0 failed releases, p50 6.2 h, p90 13.7 h (n 52) | no band yet (first post-window hour; compare with yesterday's 15Z) | constraint: red main. `ci` red on 5996bcc since 14:10 (#1936, `claude-md.test.ts`: `**Keel**` from #1885 missing in `tools/claude-md-rules.txt`); the sweep merges only the fix, so 0 merges since 14:10 (1.1 h). Fix PR #1938 (Tower, tw-1936) was green but held by the shot rule (no `No shot:` line) | action: added `No shot: test-list only` to #1938's body (a rule-sanctioned body edit, no gate change) and commented there and on #1883 | no change | next check 16:18
- Emergency brake: main broke, but the cause is #1885's CLAUDE.md line, not my latest applied change (#1889's tdd-gate edit). Reverting #1889 would not fix main, so no revert. Incident red-main-1936: if main is still red at 16:18, chase #1938; merge stall reaches 3 h at 17:10.
- H1 evidence: no post-merge batch yet (red main holds batches). The judge clock still runs (20:10Z or ~15 merges, whichever is later).
- David's direction (#1883 14:26, pipeline lane): queued H3-pipeline-lane (never tried): merge pipeline-only PRs first, alone, and exempt pipeline work from the #1891 pause. Predeclare it after H1 is judged. Declined the lighter gate (`ci` without `visual`): the charter forbids weakening a gate, and it would touch workflows. Today's evidence for H3: the red-main fix lost ~1 h to the shot rule even inside the fix lane.
- Backlog: #1937 (beads ideas: typed deps, per-run issue snapshot, claim races), after H1.
- Note: `flow:metrics` took ~4 min this run.
2026-12-17T15:30Z | State | active (+ incident watch red-main-1936) | H1-tdd-batch/1 | next check 16:18, judge 20:10Z
2026-12-17T15:35Z | red-main-1936 | #1938 merged by the sweep 15:24, minutes after the shot line was added; main should go green on its push run | recovery: verify at 16:18
2026-12-17T16:30Z | 2026-12-17T16Z (flow:metrics on main 19eb076b, cutoff 16:19, coverage complete) | 6 h: 20 merges, 16 shipped, 6 builds, p50 claim→live 12.2 h, p90 18.2 h (n 16); 24 h: 59 merges, 52 shipped, 40 builds, 0 failed releases, p50 6.5 h, p90 13.7 h (n 52) | no band yet (second post-window hour) | constraint: no longer the merge queue. 9 open PRs, 3 clean+green (under N=8), oldest #1615 43.6 h; 12 issues in-progress, 5 held | no change: slot held by H1 | next check 17:18
- red-main-1936 resolved: #1938 merged 15:24; `ci` green on main 19eb076b. Merges resumed: batch #1939 (#1816, #1872) at 15:40, batch #1940 (#1886, #1916, #1922) at 16:09. The stall lasted ~1.2 h, so the brake never triggered.
- H1 evidence (first post-merge batches): both multi-PR batches were green. #1940 had a non-first member with a test-only commit (#1916 `0ba52ff`) and passed `tdd gate`. Confounder: #1916 (cb-1912) also changed `tools/ci/tdd-gate.ts` and landed at 16:10, so batches from now on run under both changes. Separate them at judgment. Merges since activation: 6 of ~15. #1837 dropped from #1939 (unstable).
- Handoff on #1883 (comment 7812654040).
2026-12-17T16:30Z | State | active | H1-tdd-batch/1 | next check 17:18, judge 20:10Z or ~15 merges
2026-12-17T17:30Z | 2026-12-17T17Z (flow:metrics on main 153c6ae2, cutoff 17:18, coverage complete) | 6 h: 20 merges, 20 shipped, 7 builds, p50 claim→live 12.2 h, p90 17.2 h (n 20); 24 h: 57 merges, 53 shipped, 38 builds, 0 failed releases, p50 6.7 h, p90 14.4 h (n 53) | no band yet (third post-window hour) | constraint: merge stage, one PR cycling. Only merge this hour: #1848 at 16:30 (0.8 h ago). #1837 has now been in seven batches since 14:08 (#1930, #1931, #1933, #1934, #1939 dropped unstable, #1944 red on `visual 3/3`, now #1946 alone); each failure re-runs CI for its batchmates (#1944 cost #1935 a cycle). 9 open PRs, 7 clean+green (under N=8), oldest #1615 44.6 h; 0 stuck | no change: slot held by H1 | next check 18:18
- H1 evidence: #1944 failed `visual`, not `tdd gate`, so it is neutral for H1. Merges since activation: 7 of ~15. Judge stays 20:10Z or ~15 merges, whichever is later.
- Candidate (never tried, not logged as a hypothesis): a PR that repeatedly fails or is dropped from batches keeps re-entering multi-PR batches and costs its batchmates a CI cycle each time. Watch whether #1946 (#1837 alone) goes red on `visual`; if so, the sweep's culprit isolation is working and this is the PR's own defect, not a pipeline lever.
- Emergency brake: not needed (main green on 153c6ae2, last merge 0.8 h). Daily audit already done at 07:45. No #1883 comment since 16:24; nothing new needs Tower.
2026-12-17T17:30Z | State | active | H1-tdd-batch/1 | next check 18:18, judge 20:10Z or ~15 merges

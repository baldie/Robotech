# Keel's ledger

Keel's own record (Decision 0020, `.claude/agents/keel.md`). One row per run, newest last. Keel writes it; David reads it when he likes.

## Measurements

| Run (UTC) | Open PRs (clean+reviewed / waiting review / CI / stuck) | Merged 24 h | Vercel builds 24 h | Re-reviews 24 h | in-progress / held / stuck | Change |
|---|---|---|---|---|---|---|
| 2026-12-17 05:42 (first) | 28 open: 15 / 8 green unreviewed or Opus / 4 running or red / 0; 1 batch | 76 (only 6 since 01:13) | not read (deployments API empty; Vercel status on main's head: success) | 3 known (#1813, #1816, #1830) | 28 / 4 / 0 | PR #1889: TDD gate skips `batch/*` |
| 2026-12-17 06:17 | 29 open: dispatch shows 4 building, 2 reviewing, 1 stuck (#1830), 4 waiting review; 1 batch running (#1899: #1813, #1815, #1820) | 74 (2 since 05:42: #1802, #1814) | not read | not read | 26 / 5 / 1 (#1883, by the sweep) | PR #1900: #1064 footer check accepts Keel's footer |

## Changes and what they were expected to do

### 2026-12-17 05:42: PR #1889, TDD gate skips merge batches
- **Evidence:** 15 batch PRs since #1776 landed (01:13 UTC). Every batch of two or more failed `ci fast` on the TDD gate, which judged all members' tests against the first member's test-only commit (#1879: #1808's and #1784's cases checked against `9331f22`). Merges: 6 in 4.5 h against ~3/h before. 15 PRs reviewed and green but unmerged.
- **Change:** `isBatchHead()` in `tools/ci/tdd-gate.ts`; a `batch/*` head skips the gate. Each member passed the gate on its own PR at the pinned head.
- **Expect, by 09:00 UTC:** multi-member batches go green with no TDD gate lines; most of the 15 merge (merging runs all night; only Vercel builds pause 22:00 to 06:00 PT). If batches keep going red, read the next failure.

### 2026-12-17 06:17: PR #1900, #1064 footer check accepts Keel's own footer
- **Evidence:** my first-run reply on #1883 signed `— posted by Keel (cloud; shows as baldie: #1064)`, as my charter says. The merge sweep flagged it as an unsigned agent comment under David's name (`<!-- as-david: 7796780622 -->`) and labelled #1883 `stuck`. `AGENT_FOOTER` in `tools/autonomy/agent-comment.ts` needs `(shows as` right after the bracket, so `(cloud; shows as` misses. Every Keel comment would be flagged the same way.
- **Change:** the bracket may hold other words before `shows as baldie: #1064)`. One test added.
- **Expect, next Keel comment:** no `as-david` flag. Then take `stuck` off #1883 (it was put there for this alone).
- **Outcome (07:23):** PR #1900 closed unmerged. The charter's footer changed instead, to `— posted by Keel, cloud (shows as baldie: #1064)` on `flow-agent` (PR #1885), which `AGENT_FOOTER` already accepts. No code change needed. The 06:17 run made no change in effect.

### Alignment cards filed (first run, at David's request)
#1890 re-review across clean merges · #1891 WIP limit on PRs waiting to merge · #1892 cap band · #1893 test retirement · #1894 closing stale tickets · #1895 how loud. No change in those areas until he answers.

## Watching

- #1889 has no review requirement (Opus tier, no `src/core`) and is green and clean; it waits its turn behind batch #1899, which carries 3 members and will meet the TDD gate fault. Note: dispatch lists only `issue-*` PRs, so Keel's own PRs never get a review slot; they must not need one, or Keel starts its own reviewer.
- PR #1889's effect on batch green rate and merges/hour (next run).
- #1876: #1815 alone failed the TDD gate on `view.test.ts` ("does not pass at the head"). Batch of one, so it's a real culprit, not the batch fault. Check its PR gets a follow-up.
- #1839: #1802 alone went `visual` red; batch #1882 (#1802 alone) was running at 05:45.
- `tests` in batch `ci fast` logs show "Macross City … kit did not load … Invalid URL" noise; check whether it is a failure or only log spam.
- 28 `in-progress` against 3 builders in flight: most are PRs waiting to merge, by design (#1891 asks about a limit).
- Vercel production build count: find a readable source (deploy-catch-up workflow runs) next run.
- PR #1843 (dependency-word fix) is green and waiting for review.
- Hand-offs on #1883: covered in the reply there.

# Regult Gen 2: give up a lost search, or keep looking (#2133)

Developer tools only. The shipping default is unchanged: Gen 2 runs only when a
lab is handed a Gen 2 table (`Experiment.gen2`), which happens when an unlocked
device picks **Options → Experimental → Regult AI → Gen 2** (#2100). Gen 1 (`src/core/guide/regultPolicy.json`, the
60-step table) is the control and is unchanged.

## What it decides

One grounded Regult has lost contact. Each fixed tick it sees only the
`regult-gen2/obs-v1` observation (`src/core/guide/regultGen2.ts`):

- `lost`: 1 for an ordinary lost sight (a remembered point), 2 for a witnessed
  building entry (#2115's building search);
- `age`: how long it has searched since losing contact, in four buckets
  (under 3 s, 3 to 8 s, 8 to 15 s, 15 s and over).

It either keeps searching (the existing rules' search, unchanged) or gives up.
Giving up forgets the lead, its corner search and its witnessed building, and it
goes back to its rounds (`guide/roam`, gated on `lab.gen2`). Hard gates are not
learned: a pod that sees its quarry, was just shot or is retreating cannot give
up, and orders (`plan`) skip the lab entirely. The policy never reads the
pilot's position, a hidden exit or occupancy.

The shipped candidate is `src/core/guide/regultGen2.candidate.json`: 8 rows of
`[search, patrol]` scores out of 10000. `regultGen2.fixtures.json` is the shared
observation fixture for #2100.

## Reproduce

Node from the repo, Python 3.11 with PyTorch (CUDA build for the real run).
Outputs go outside the checkout.

```sh
# 1. Paired encounters: 40 Macross City layouts, ~30 s on 24 cores.
npx tsx tools/regult/gen2/harness.ts collect --seeds 1-40 --out ../regult-gen2/pairs.jsonl
# 2. Train and pick: layouts 1-24 train, 25-32 validate, 33-40 test.
python tools/regult/gen2/train_gen2.py --pairs ../regult-gen2/pairs.jsonl --out ../regult-gen2/cuda-run
#    (--device cpu for a smoke run; same table.)
# 3. Closed loop on the untouched test layouts, every controller under matched seeds.
npx tsx tools/regult/gen2/harness.ts eval --seeds 33-40 --policy gen2=../regult-gen2/cuda-run/candidate.json --out ../regult-gen2/eval-test.jsonl
# 4. The same as a table (#2100).
npx tsx tools/regult/gen2/harness.ts report --in ../regult-gen2/eval-test.jsonl
```

`train_gen2.py` writes `candidate.json` (the compact table), `weights.pt` (the
raw network: keep it local), every run's table under `tables/`, and
`report.json` (device, GPU, timings, per-run scores, controls, export parity
and every held-out trace where the pick disagrees with the teacher).

## The harness

`harness.ts` finds buildings with open ground round them in each city layout
and stands a pod on the street in front. The pilot is spotted at the door, then
either goes in (family `W`, witnessed entry) or round the corner (family `O`,
ordinary loss). Seven hidden variants per family (hide, re-emerge, slip out the
back, circle round to ambush, each at two times) start their hidden clock only
once the pod has lost the pilot, so every variant shares the visible history.
Rows whose pod state at a decision differs from the script's majority are
dropped and counted.

At the first lost step and each age-bucket edge it snapshots the pod and runs
two branches for 25 s with the same follow-up controller: keep searching (Gen 2
machinery, table always `search`) and give up now (table always `patrol`).
Outcome per branch: legitimate reacquisition (the game's own sight), ambush
landed, time spent searching vs free for its rounds, time stuck. The trainer's
reward is `reacquired - ambushed + cost x free/25 s`, averaged over three
opportunity costs (0.25, 0.5, 1.0); the cost is not observable to the pod.

## Since the search walks (#2473)

The candidate was trained while a witnessed search mostly stood at the nearest
intersection. #2473 fixed that and the table was not retrained. The same held-out
layouts on the fixed search (`eval --seeds 33-40`, witnessed entries, 133 runs each):

| Loss | Controller | Runs | Re-found | Searching (s) | Stuck (s) | Unseen exits that worked | Gave up | Ambushed |
|---|---|---|---|---|---|---|---|---|
| witnessed entry | always-leave | 133 | 0.11 | 0.0 | 0.0 | 0.89 | 1.00 | 0 |
| witnessed entry | always-search | 133 | 0.82 | 14.9 | 6.5 | 0.00 | 0.00 | 7 |
| witnessed entry | gen1 | 133 | 0.82 | 14.9 | 6.5 | 0.00 | 0.00 | 7 |
| witnessed entry | gen2 | 133 | 0.65 | 3.5 | 1.9 | 0.37 | 0.74 | 0 |
| witnessed entry | rules | 133 | 0.84 | 16.3 | 5.9 | 0.08 | 0.00 | 5 |

A long search is worth more than it was in training, so Gen 2 is now the more
forgettable pod, not plainly the better one. Ordinary losses did not move.

## Limits

- The ordinary-loss family almost always reacquires inside 3 s, so rows for
  ordinary ages 1-3 have no training support. They keep the rules' search.
- The ambush variants almost never land (the pilot is slow next to a pod), so
  damage is barely exercised.
- One choice, one step. A later trial should let the policy decide repeatedly
  and see delayed consequences (multi-step RL).
- Sound and Minmei's song memory, and hit and shield-recovery retreats, are not
  in this pass (`CutList.md`).

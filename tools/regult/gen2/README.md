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
R=../Robotech-regult-runs/gen2
# 1. Paired encounters on Macross City layouts, ~20 s for each 32 layouts on 16 cores.
npx tsx tools/regult/gen2/harness.ts collect --seeds 1-32,101-132 --out $R/pairs.jsonl
# 2. Train and pick: layouts 1-24 train, 25-32 validate, --test only scores the pick.
python tools/regult/gen2/train_gen2.py --pairs $R/pairs.jsonl --out $R/cuda-run --test 101-132
#    (--device cpu for a smoke run.)
# 3. Closed loop on the test layouts, every controller under matched seeds.
npx tsx tools/regult/gen2/harness.ts eval --seeds 101-132 --policy gen2=src/core/guide/regultGen2.candidate.json --policy retrained=$R/cuda-run/candidate.json --out $R/eval-test.jsonl
# 4. The same as tables (#2100, #2763).
npx tsx tools/regult/gen2/harness.ts report --in $R/eval-test.jsonl
```

Layouts 33-40 and 101-132 have been used as tests: pick fresh ones for the next.
`eval` also takes `--pilot-speed`, `--only` and `--jobs` (see the top of
`harness.ts`).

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

## Retrained on the fixed search (#2763)

The shipped table was trained while a witnessed search mostly stood at the
nearest intersection. #2473 fixed that, and #2687 stopped a pod that lost you
from reacting to where you really are. Retraining on fresh encounters gave **the
same pod**: search 3 s, then give up. All 18 runs that learn from outcomes agree.
The new table (`gen2-outcome-fit-30-s2`) matched the shipped one in every one of
the 847 test runs, so the shipped table stays and the menu has no new entry.

Test layouts 101-132, unused before, after a witnessed entry (462 runs each):

| Controller | Re-found | Searching (s) | Stuck (s) | Unseen exits that worked | Gave up | Ambushes landed |
|---|---|---|---|---|---|---|
| Rules | 0.89 | 16.7 | 5.8 | 0.01 | 0.00 | 20 of 132 |
| Gen 1 | 0.78 | 16.0 | 6.9 | 0.04 | 0.00 | 43 of 132 |
| Gen 2 (shipped) | 0.61 | 3.5 | 1.7 | 0.34 | 0.82 | 2 of 132 |
| Gen 2 retrained | 0.61 | 3.5 | 1.7 | 0.34 | 0.82 | 2 of 132 |
| Gives up after 8 s (set by hand) | 0.66 | 11.6 | 4.9 | 0.27 | 0.76 | 16 of 132 |

Why it did not move: the reward pays the pod for time back on its rounds. At 3 s
into a search, giving up is worth 0.13 more than searching at the middle price
(0.5) and 0.06 less at the lowest (0.25). Training averages the prices, so it
leaves. A different answer needs a different reward, not more training.

**Ambushes.** It is the pod, not a slow test pilot. Against Gen 2, 2 of 132 land
at the game's sprint, and 4, 2 and 4 with a pilot 1.5, 2 and 3 times faster. It
walks off at once, and usually sees a pilot who does catch up.

**The patient one (#2887).** David asked to try the 8 s row (#2789 D), so the menu
has **Patient Gen 2** (`?regultlab=patient`): `patientGen2()` takes the shipped
table and changes only the witnessed-building rows, to search until 8 s and then
leave. The 8 s is set by hand, not learned.

## Limits

- The ordinary-loss family almost always reacquires inside 3 s, so rows for
  ordinary ages 1-3 have no training support. They keep the rules' search.
- An ambush here is a pilot on foot who runs a fixed route and then straight at
  the pod. Lying in wait on its way, or a Veritech, is not tried.
- One choice, one step. A later trial should let the policy decide repeatedly
  and see delayed consequences (multi-step RL).
- Sound and Minmei's song memory, and hit and shield-recovery retreats, are not
  in this pass (`CutList.md`).

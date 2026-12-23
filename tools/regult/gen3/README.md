# Regult Gen 3: how to move in a fight that is going nowhere (#2672)

Developer tools and an opt-in policy slot. The game ships none of this on:
`Experiment.gen3` (`src/core/guide/regultLab.ts`) is empty for Rules, Gen 1 and
Gen 2, and with it empty `guide/roam` does exactly what it did.

## What it decides

One walking Regult is fighting a Veritech it has spotted. Every 0.8 s, and at
once when it gains or loses sight or is hit, it picks **hold**, **advance**,
**backpedal** or **reposition** (another intersection with a line to where it
last had you). The body keeps the telegraph, sight, muzzle, retreat and street
rules: a retreat takes over, and a pod owed a burst keeps its shot (#2671). The
trace says what was selected, what was executed and why they differ
(`RoamTrace.duel`).

It sees seven small buckets (`regult-gen3/obs-v1`, `src/core/guide/regultGen3.ts`):
contact, range, pressed, and four of encounter memory: failed looks, fired
lately, standing where a look already failed, last move got nowhere. Memory
fades (20 to 30 s) and holds only what the pod saw and did. The policy is a
576-row table, 2.3 kB of digits.

## Reproduce

Python 3.11 with a CUDA PyTorch. Outputs go outside the checkout.

```sh
R=../Robotech-regult-runs/gen3
python tools/regult/gen3/train_gen3.py --out $R/run2   # about 20 minutes
npx tsx tools/regult/gen3/harness.ts eval --split test --policy rules --policy gen1 --policy gen2 \
  --policy hold --policy advance --policy backpedal --policy reposition --policy random \
  --policy nomem=$R/run2/nomem.json --policy mem=$R/run2/mem.json --out $R/test.jsonl
npx tsx tools/regult/gen3/harness.ts report --in $R/test.jsonl --against mem:gen1 \
  --against "mem:always reposition" --against mem:nomem
npx tsx tools/regult/gen3/harness.ts cost --policy gen1 --policy mem=$R/run2/mem.json
npx tsx tools/regult/gen3/street.ts --policy nomem=$R/run2/nomem.json --policy mem=$R/run2/mem.json
```

## How it is trained

`encounters.ts` finds places in real city seeds where a pod has a machine in
view (`edge`: from part of its street; `open`; `blocked`: a post before its
guns) and gives the machine a script. Split before any variation is drawn:

| | City seeds | Scripts |
|---|---|---|
| Training | 1 to 28 | still, pace, peek (deliberate scouting), leave |
| Validation, picks the table | 29 to 36 | the same |
| Held out, read once | 37 to 52 | those, and circle, doubleback, dash, snipe |

The #2671 street (seed 342230) is in none of them.

From one state of a fight every legal move is tried for 1.6 s, then the same
follow-up policy plays on to 14 s; `score()` says what each came to. The network
fits each move against the others from that state, is distilled into the table,
and the table plays the next round. The same is done with the memory hidden.

## What counts as success

Written before the held-out set was run. The candidate succeeds if, on held-out
streets with held-out scripts, with whole layouts resampled:

1. it scores above Gen 1, 95% interval over zero;
2. it scores above the best single move (picked on validation: always
   reposition), 95% interval over zero. The first is what the four moves are
   worth; only this is what learning is worth;
3. it dies no more than 0.05 oftener than Gen 1, no hidden machine changes what
   it does, and the #2671 street still gets its shot.

Memory is worth having only if it beats the same training without it, 95%
interval over zero. Anything less is reported as a negative result and the menu
gets no new entry.

## Result: not good enough to offer (2026-12-23)

One run, `run2`: RTX 4070 SUPER, driver 621.47, PyTorch 2.6.0+cu124, training
seeds 1 to 3, four rounds an arm, 10,668 branched states in the last fit. Fitting
and distilling took 36 s of a 20 minute run; the rest is simulation on the CPU.
Both picked tables are in `run2.json`; weights and rollouts stay local.

384 fights on held-out streets with held-out scripts, every controller from the
same starts:

| Controller | Score | First clear shot (s) | Looks | Empty | Repeated empty | New-side bursts | Hits taken | Died |
|---|---|---|---|---|---|---|---|---|
| Rules | 0.386 | 4.8 | 2.22 | 1.00 | 0.27 | 0.46 | 3.27 | 0.18 |
| Gen 1 (Gen 2 is the same here) | 0.425 | 4.9 | 4.47 | 2.53 | 1.47 | 0.65 | 3.57 | 0.17 |
| Always reposition | 0.716 | 4.6 | 2.93 | 1.44 | 0.38 | 2.96 | 3.92 | 0.23 |
| Always advance | 0.758 | 4.4 | 1.91 | 0.85 | 0.20 | 2.98 | 4.20 | 0.35 |
| Learned, no memory | 0.914 | 4.5 | 2.74 | 1.25 | 0.23 | 3.58 | 4.02 | 0.24 |
| Learned, memory | 0.848 | 4.6 | 3.05 | 1.45 | 0.50 | 3.19 | 4.05 | 0.25 |

Against the bar above:

1. **Above Gen 1: yes**, by 0.423 (0.337 to 0.507).
2. **Above always reposition: yes** with new scripts, by 0.132 (0.078 to 0.188);
   not shown with known scripts, 0.088 (-0.006 to 0.176). Most of the gain over
   Gen 1 (0.291) comes from having the four moves at all.
3. **Dies no more than 0.05 oftener: no.** 0.25 against 0.17. The audit is not
   clean either (99 of 765 replays differ; Gen 1 92 of 838, Rules 495 of 633).
   Traced on 24 training-seed sites, every one began on a step in the air, when
   the shipped rules have the pod and Gen 3 has no say. The #2671 street is fine.

**Memory did not earn its place.** The picked memory table scored 0.066 below the
picked one without (0.018 to 0.110 below). Over all three seeds of the last round,
looked at afterwards, it is 0.036 below (-0.081 to 0.012): no gain shown. It
won on validation (1.132 to 1.091), so that was a poor guide. It has 576 rows, of
which training reached 159; without memory there are 24. Too little data for so
many rows is a likely cause, not a tested one.

The table agrees with its network on 80% of unseen states (85% without memory)
and loses nothing by it: 0.068 a decision against the network's 0.063. A pod's
whole step costs about 37 µs with it, 25 µs under Gen 1.

A second attempt should price dying higher and needs fresh held-out streets
(53 up): these have now been read.

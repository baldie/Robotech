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
python tools/regult/gen3/train_gen3.py --out $R/run2
npx tsx tools/regult/gen3/harness.ts eval --split test --policy rules --policy gen1 --policy gen2 \
  --policy hold --policy advance --policy backpedal --policy reposition --policy random \
  --policy nomem=$R/run2/nomem.json --policy mem=$R/run2/mem.json --out $R/test.jsonl
npx tsx tools/regult/gen3/harness.ts report --in $R/test.jsonl --against mem:gen1 \
  --against "mem:always reposition" --against mem:nomem
npx tsx tools/regult/gen3/harness.ts cost --policy gen1 --policy mem=$R/run2/mem.json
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

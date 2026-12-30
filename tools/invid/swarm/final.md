# The final evaluation

Does useful group behavior come of simple Scouts as the crowd grows (#3513)? One run of
the frozen table (`frozen.ts`, #3512) on the final towns, by the frozen protocol
(`protocol.md`, #3499). Neither was touched. What they left open is settled here.

The table is the hand-made reference. **Nothing in it was learned**: the first search
found nothing better.

**Result (2026-12-29): no benefit from seeing neighbors, at any size. Verdict `inconclusive`; no
promotion.** Read "What limits it" with it: these cases left too little room for a positive.

```
npx tsx tools/invid/swarm/final.ts rehearse --dir test-results/swarm/dry     # on development towns
npx tsx tools/invid/swarm/final.ts run --dir test-results/swarm/final --rehearsed test-results/swarm/dry
npx tsx tools/invid/swarm/final.ts report --dir test-results/swarm/final     # count it up again
npx tsx tools/invid/swarm/final.ts replay --case final-01/pursuit-weave/n5l0 --arm B
```

## Rules, written before a final town was opened

- **Scripts.** Nobody had written the final split's ten. They are in
  `scenarios.final.ts`, tried on development towns alone and with what ships alone.
- **Before opening**, `run` holds the protocol's hash, the table's SHA-256, that no town
  or script is in two splits, the count of encounters, and that a rehearsal by the very same
  code came out whole with no fault. If any fails, no seed is drawn.
- **Towns.** The first 9 final towns in order, one after the other, each at every size it is to
  have. A verdict wants 8. The other 15 are not opened.
- **Sizes.** Totals of 1, 3, 5, 10 and 16 with no Soldier, and 3 to 16 with one among
  them. The first 3 towns also have 20 and 50: simulation only, never judged.
- **Every kind**, the reported and the impossible ones too.
- **Budget.** 3,368 encounters, under the protocol's 3,456. That ceiling and its hour were set for the
  search; the encounters are held to here, and the hour is not: no unit is begun
  after 4 hours.
- **Controls**, on the same towns, inputs and random streams:
  - no leader: every contrast with no Soldier;
  - a leader muted: B with the Soldier standing there;
  - a leader lost: C with the Soldier taken out 3.5 s in, beside C with it living and B;
  - a common pulse: the cascade's shot felt by all at once, and the decoy's cell sealed;
  - C with no Soldier, which has to be B.
- **Proved runs.** A run of A may be taken from B's if nothing B saw of others mattered to any
  choice (`first.md`). In the first town every one is played.
- **Nothing is played twice.** Each unit is a file. A run cut off goes on from the first
  that has none. One that fails is kept as failed, and its case counts as missing.
- **What decides** is `protocol.judge.ts` as it stands. If it says inconclusive, that is the result.
- **Recommendation.** Promotion is proposed only if overall, neighbors and directed are all
  positive. Otherwise none is, and the task is closed all the same.
- **Words.** Only A to B can speak of emergence. Orders, and the way round a Soldier sends
  half of them, are programmed.

**Known before it ran:** the judge calls a pair with other starting Invid no pair, and `replacement` swaps a
Scout for a Soldier. So its verdict is `invalid` by construction. It is left so, and its differences
are given as description alone.

`blocked-late` needs a way that shuts, and nothing in the game shuts one. The runner puts a block on
the Invid's ground at a set tick, the same in every arm (`SwarmCase.shuts`).

## What came of it

Played at `85bf5ad`, on 4 cores: 9 of 9 towns, 340 of 340 units, 118 minutes, 466 of CPU.
`final.results.json` has every figure; raw logs are not in git.

| Encounters | |
|---|---|
| Planned | 3,368 |
| On ground that could not be had | 105 (3 of 90 sites: `blocked-late` in final-03 and final-05, `choke-side` in final-04) |
| Asked for | 3,263: 3,045 played, 218 proved |
| With a result | 3,181 |
| Failed in staging | 34, all `decoy-throw-over` |
| No room for 20 or 50 | 48 |
| Timeouts, leaks, illegal acts, replays that differed | 0 |

The shell's own 2-hour limit stopped the run at 321 units. It went on from there: units with a file were
not played again, and those then under way, which had none, were begun again.

### Verdicts

Gain in utility on contact cases, over 9 towns, 95% range. A gain worth having is 0.05.

| Contrast | Gain | Verdict | Why |
|---|---|---|---|
| overall (shipped to B) | -0.0003 (-0.0013 to 0.0008) | inconclusive | 5 of 435 cases missing |
| instincts (shipped to A) | 0 (0 to 0) | inconclusive | 3 of 435 missing |
| **neighbors (A to B)** | -0.0003 (-0.0017 to 0.0010) | inconclusive | 5 of 348 missing |
| orders (B to C) | -0.0193 (-0.0259 to -0.0128) | inconclusive | 2 of 348 missing |
| directed (shipped to C) | -0.0003 (-0.0011 to 0.0005) | inconclusive | 4 of 348 missing; the control let the player escape 8% of the time, and 20% is wanted |
| replacement | -0.0196 (-0.0265 to -0.0127) | invalid | by construction, as said above |

**The missing cases are a fault in our script.** `decoy-throw-over` wants the cell to crack 25 m or more
from the quarry. Where a Scout had walked under it, it broke on that Scout at 24.75 m. The rehearsal
had no such case. The check was not loosened and nothing was played again: that would be mending a rule after
seeing results.

No missing case is a contact case, so none could move a gain above. Had they all been staged, `overall`,
`instincts`, `neighbors` and `orders` would be `negative` by the frozen rule whatever those cases gave
(short of a fault). That is a reading; the verdict stays as the judge gave it.

### Does it change with the crowd?

A to B, by total. The slope is -0.0002 (-0.0018 to 0.0014) of utility for each doubling.

| Scouts | Pairs | Went another way | Gain |
|---|---|---|---|
| 3 | 87 | 25 | 0 |
| 5 | 86 | 47 | 0 |
| 10 | 85 | 79 | -0.0014 (-0.0037 to 0.0009) |
| 16 | 85 | 82 | 0 (-0.0042 to 0.0042) |
| 20, simulation only | 26 | 25 | 0.0012 (-0.0375 to 0.0398), 3 towns |
| 50, simulation only | 21 | 21 | 0.0003 (-0.0361 to 0.0367), 3 towns |

What they do changes more with a crowd. What comes of it does not. One Scout is the same in A and B, and with no Soldier
C is B in all 20 checks. A played the very run that ships in every encounter: without
neighbors these weights change nothing.

### Each Scout and the group

Means over all kinds but the impossible one, at 1 to 16 with no Soldier and 3 to 16 with one.
Compare within a half only.

| | shipped = A | B | shipped, led | B, muted | C, led |
|---|---|---|---|---|---|
| Scouts that made contact | 76% | 75% | 88% | 75% | 89% |
| Alive with nothing to go by | 16% | 16% | 9% | 18% | 8% |
| Jammed | 8.6% | 8.5% | 7.7% | 9.5% | 7.7% |
| Routes | 1.61 | 1.61 | 1.84 | 1.69 | 1.85 |
| Spread of bearings, 0 to 1 | 0.22 | 0.24 | 0.41 | 0.23 | 0.42 |
| Drawn by the decoy | 99% | 100% | 92% | 100% | 92% |
| Over the decoy after | 23 s | 25 s | 17 s | 25 s | 17 s |
| Player got away | 56% | 56% | 8% | 44% | 7% |
| Hits on the player in 90 s | 293 | 289 | 357 | 309 | 361 |

The player cannot die here, so hits say how hard they press and nothing of odds.

- **Neighbors.** Of 18 differences looked at, two have a range clear of 0: bearings 0.019 wider (0.008 to 0.030), and
  first contact 0.13 s later (0.03 to 0.22). Neither is scored as a gain, nor allowed for having looked at 18. No escape or decoy was lost or won.
- **Orders are programmed, not emergent.** Delivered, they bring 14 points more of the Scouts to the
  player and widen the approach, partly because the code sends half of them round. First contact
  comes later on contact cases. The player's escapes fall by 38 points (31 to 44). What ships has these orders
  already, so this says what a Soldier does today, not what the candidate adds.
- **Leader lost** 3.5 s in, against one that lives: the player gets away 46 points more often (39 to 53) and
  21 points fewer Scouts make contact.
- **A common cue and secondary spread.** A pulse all feel stirs every one, and all make contact, in every arm.
  Felt by one of 16, 13% of the Scouts are stirred by the others alone in shipped and A, 15% in B.
  Shipped and A see no neighbors, so that spread is what every arm shares: who looks where, who
  tends what, and bodies. It is not cooperation.

### Worst and best

| | A | B | |
|---|---|---|---|
| `final-04/routes-circle/n16l0` | 0.927 | 0.885 | Worst of the live sizes: the same 15 of 16 get there, B jams more (36% to 26%) |
| `final-09/routes-circle/n10l0` | 0.943 | 0.905 | |
| `final-05/routes-circle/n16l0` | 0.897 | 0.931 | Best: more ground made good, though one fewer gets there |
| `final-01/routes-circle/n16l0` | 0.881 | 0.912 | |

By town, neighbors gain -0.0029 at worst (final-04) and 0.0021 at best (final-05), sizes past the cap included. The same script
is at both ends, so this looks like luck of the crowd and no skill. To see the ends, and one escape a Soldier's orders took away:

```
npx tsx tools/invid/swarm/final.ts replay --case final-04/routes-circle/n16l0 --arm A     # and --arm B
npx tsx tools/invid/swarm/final.ts replay --case final-05/routes-circle/n16l0 --arm A     # and --arm B
npx tsx tools/invid/swarm/final.ts replay --case final-06/lost-dust-wait/n3l1 --arm B     # gets away
npx tsx tools/invid/swarm/final.ts replay --case final-06/lost-dust-wait/n3l1 --arm C     # caught; add --loss 1: gets away
```

All seven were played again after the run and gave the same digests.

## What limits it

- **A positive could not have been had.** What ships already scores 0.954 of 1 on these cases, and A 0.952 at the
  sizes `neighbors` is judged by. That leaves 0.046 and 0.048 to gain, and the bar is 0.05. The first search had shown 0.92 on
  one town, so this could have been seen before the run, and was not. The result says neighbors gave nothing on cases
  the Scouts nearly always win. It does not say they give nothing on harder ones.
- **The weights are asked seldom**, at three kinds of moment. This tests these few choices, by one
  hand-made table. It is no test of learned weights.
- **The final towns are used.** 15 were not opened, but the scripts have now been seen. Anything new wants the reserve,
  whose scripts are not written, with `decoy-throw-over`'s fault in mind.
- 20 and 50 were played in 3 towns, with fewer sites that have the room.

## Recommendation

**Do not promote. Keep what ships as the default, and the table as the labeled, hand-made
reference in the opt-in modes.** None of the three contrasts that promotion wants is positive. More
search over these six weights on this course is not worth its time: there is no room on it to win. If the
question is taken up again, it wants a new protocol version with cases that what ships often fails, checked for
room before any candidate is played.

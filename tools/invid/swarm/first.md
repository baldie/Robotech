# The first search on the real game

Pilot, search, validation and pick inside one hour (#3512), on one machine's CPU.
`protocol.md` has the score and the verdicts, and neither was touched. What it left
open is settled here.

```
npx tsx tools/invid/swarm/first.ts run --dir test-results/swarm/first        # again: goes on from where it stopped
npx tsx tools/invid/swarm/first.ts rehearse --dir test-results/swarm/try     # all of it in 2 min, on a toy; opens no validation town
npx tsx tools/invid/swarm/first.ts report --dir test-results/swarm/first
```

## Rules, written before it ran

- **Search.** Two searches apart, seeds 3506 and 3512, one
  worker each: 8 vectors and one town a generation, up to 6 generations or 26 minutes.
  One town and not the plan's three, because three would leave time for one
  generation. No Soldiers. The second search is the replication.
- **Who goes to validation.** Each search's best of its last whole generation, if it beat
  the hand-made reference there: two at the most.
- **Validation.** Whole towns in order, every kind at 1, 3, 5, 10 and 16 Scouts, by
  shipped, and by the reference and each candidate as B and as A (the neighbor terms off,
  same weights). Shipped and the reference are settled already, so they are played there while
  the searches go on; nothing of it is read until those are over.
- **The pick.** One candidate at the most, and only if it is `positive` over what ships by
  the frozen verdict **and** the 95% range of its utility less the reference's is above 0.
  Two that do: the larger gain. None: the reference is locked, and called hand-made.
- **Under 8 whole towns** nothing can be positive: underpowered, and said so.
- **Soldiers.** After four towns, every scored kind in one development town with one
  Soldier among five, B beside C. It is reported and decides nothing.
- **Time.** Searches end by minute 35, no unit of validation is begun after 53. What is
  not whole is counted and not judged.

### Changed 9 minutes in

The pilot (3 vectors, one town) hit the smoke run's own limit of 10 minutes: 48
encounters at 8.6 s each, and no generation whole, so no score. The driver then went
on without a search. It was stopped and mended, and the clock was **not** set back.
The searches now start at once by that measured rate and end at 35, not 26; the
Soldiers come after four towns, not six. No score, and nothing of validation, had been
read. The eight units already played for shipped and the reference were kept: nothing
that plays a case changed.

## A run stands for all who would play it alike

A Scout asks its weights only when it has a choice, and nothing else in a run hangs
on them. So a run keeps every choice it put to the table (`SwarmProfile.asked`), and
where other weights settle each of those the same way, theirs is that very run:
the first choice to differ never comes. It is counted as `proved`, not played again.
The same goes for A by a run of B, if nothing it saw of others mattered. One in 16
is played all the same (`audited`), and one that went another way would stop it all.
The budget counts a proved encounter as one asked for.

## What came of it (2026-12-28)

**Nothing better than the reference was found, and the pass was too small to rule it out by
the frozen verdict.** The reference is locked for the mechanism study. A hand made it;
nothing here is learned. It took 55.1 of 60 minutes, the failed pilot's 9 included, on 4 cores.

| | Planned at most | Done |
|---|---|---|
| Whole generations, each search | 6 | 1 (seed 3506), 1 (seed 3512); a second was begun in each and not finished |
| Vectors scored | 96 | 15, the reference among them |
| Encounters asked for in searches, the pilot's 48 included | 3,456 | 552 |
| Development towns searched | 6 | 1 whole |
| Validation towns | 12 | 6 whole (300 cases, 10 on unfit ground), a 7th begun and not judged |
| Encounters in validation and with Soldiers | | 1,590: 853 played, 694 proved, 43 proved and audited, none otherwise |

**The searches.** One generation is a sample and no evolution: nothing was bred from a score.
Of 14 new vectors two beat the reference, 0.9248 to 0.9236, both of seed 3506. Seed 3512
found none, so the replication does not bear it out. Two random ones with little care for
protoculture lost the player's decoys (0.67 and all of them) and scored 0.26 and 0.

**Validation**, utility on contact cases, six towns, 95% ranges:

| | Gain |
|---|---|
| Candidate over shipped | -0.0001 (-0.0016 to 0.0013) |
| Candidate over the reference | 0.0003 (-0.0004 to 0.0010) |
| Candidate, neighbors on over off | -0.0002 (-0.0020 to 0.0016) |
| Reference over shipped | -0.0004 (-0.0024 to 0.0015) |
| Reference, neighbors on over off | -0.0005 (-0.0030 to 0.0019) |

All are `inconclusive`: six towns, and a verdict wants eight. A gain worth having is 0.05,
and no range comes near it, but by the rules that is not yet a `negative`.

- **Decoys** drew every one's share of Scouts in all arms; no escape or lure was lost.
- **Individuality** held: 2.7 different goals at once in crowds in every arm, 1.6 Scouts at the
  most on one that is not the quarry, 1.7 ways in.
- **Clipping:** no weight of the candidate is at an end of its range. The reference's `contact`
  is at 1, by hand.
- **Soldiers** (one town, five Invid, one of them a Soldier): B and C score 0.925 and 0.925, shipped 0.925.
  One town says little.

**Why so little.** Weights are asked only at three kinds of moment, about 16 times an
encounter, and 77% of those were with 10 or 16 Scouts. Without neighbors both tables
played the very run that ships, tick for tick, in all 290 encounters. With them 140 went
another way, none of those with one Scout, and came to the same. The first contact was no
sooner or later in any scored encounter, so 0.4 of the score never moved (it did in 9 of the
`cascade` ones, which are not scored). In the town searched the reference had 0.92 of 1 to
begin with. More generations of the same six numbers look unlikely to find 0.05; more places
to choose, or harder cases, might. That is a reading of these results and has not been tested.

`frozen/` has the table, the ledger (every vector, score, failure, hash and setting), 1 in 64
of the 3,882 choices the reference was put to, and a manifest with their SHA-256. All of the
choices came out the same from the exported table when it was counted up.

The numbers are of the game at `c4739b4`. `main`'s Scouts have changed since, so the final
evaluation plays the table on its own revision and compares only runs made there.

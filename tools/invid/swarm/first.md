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

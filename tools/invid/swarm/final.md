# The final evaluation

Does useful group behavior come of simple Scouts as the crowd grows (#3513)? One run of
the frozen table (`frozen.ts`, #3512) on the final towns, by the frozen protocol
(`protocol.md`, #3499). Neither was touched. What they left open is settled here.

The table is the hand-made reference. **Nothing in it was learned**: the first search
found nothing better.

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

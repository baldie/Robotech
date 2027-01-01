# The colony's second search (#4068)

Two searches over a Scout's weights, by the study locked as `cb5e6d91a08f3a04`
([`scorecard.locked.json`](../invid/swarm/v2/scorecard.locked.json)). The design is
[`colony-v2.md`](../invid/swarm/colony-v2.md) sections 7 and 9; what a score is, is
[`scorecard.md`](../invid/swarm/v2/scorecard.md)'s.

**This folder is outside `src` and `tools/invid` on purpose.** The lock pins a hash of those two at
`729f5aeb`, and it has to go on holding there. The search runs in a checkout of that commit with this
folder copied in.

| File | What it does |
|---|---|
| `plan.ts` | The rules: breeding, ranking, who may be put forward |
| `lock.ts` | Every pin of the lock against the code that is there |
| `score.ts` | Rows to a card, by the study's own judge |
| `run.ts` | The searches, the replay and the runoff. Development towns alone |
| `validate.ts`, `validate.worker.ts` | The one vector put forward, in the validation towns |

## Rules, written before it ran

- **One vector for every Scout**: the eleven weights the pilot found alive. `table.protoculture` stays as it is.
- **Two searches apart**, seeds 4068 and 8604, five generations of eight vectors each, the hand-set
  one in every generation. Each generation plays two development towns, all of `fitCases` (19 runs a
  town), beside Directed: 342 runs. Search 1 has towns 01 to 10, search 2 towns 07 to 16.
- **Breeding** is the first study's (`optimize.ts`): the best 2 stay, the best 3 are mutated, steps of 0.35 of a
  range shrinking by 0.8 a generation. Generation 1 is half random.
- **Ranking**, in one generation only: the composite. Nothing is paid for causes, gestures, orders, kills or the
  player's harm. Equal scores go to the one whose difficulty is nearer Directed's, harder and easier
  alike, then to the one nearer the hand-set table. A run that is missing, broken or a hard failure leaves no score.
- **One generation again**: search 2's fourth, bred and played afresh from the checkpoint before it. Every
  vector, score and run digest has to be the same, or it stops.
- **The runoff**: each search's best of its last generation, if it beat the hand-set one there, in
  development towns 17 to 24, which neither search has seen. It goes on to validation only if its means
  there pass the study's own bars (0.03 over Directed, no axis down more than 0.02, every guardrail inside its band) and it is above
  the hand-set one. Of two, the better ranked. **One at the most; if none, validation stays shut.**
- **Time**: two hours for all of that, all sittings together, four workers. If what is left cannot fit it
  stops and says so.
- **Validation**: Directed, the hand-set one and the one put forward, whole, in the lock's 8 towns, once, in two
  hours of its own. The verdict is `judge`'s. The pins are checked before and after.
- **Export**: only on a `positive` `overall`, and only if the table plays the same on `main`.

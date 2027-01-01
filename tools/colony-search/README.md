# The colony's second search (#4068)

Two searches over a Scout's weights, by the study locked as `cb5e6d91a08f3a04`
([`scorecard.locked.json`](../invid/swarm/v2/scorecard.locked.json)). The design is
[`colony-v2.md`](../invid/swarm/colony-v2.md) sections 7 and 9; what a score is, is
[`scorecard.md`](../invid/swarm/v2/scorecard.md)'s.

**Nothing was exported.** The search put one vector forward, and validation **rejected** it by the locked rule. The table to
go on using is `v2-reference`. A hand made it; nothing in it is learned. Earth's Directed C is as it was.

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

## What came of it (2027-01-01)

Searched and validated at `729f5aeb`, where the lock holds: every pin was checked before the search, before validation and after it.
Nothing was exported, so there was no table to show parity for on `main`, and none was shown.
[`results.json`](results.json) has every vector, score, lineage, chance and hash. Node 22.24, four workers on a 4-core cloud machine.

### The search

Ten whole generations, five in each search: 54 new vectors, all of them scored, none a hard failure. 4,370 runs in 93.1 of the 120 minutes, the
replay and the runoff in it. Scouts came to 7,851 choices about something noticed, and who was in view changed 1,475 of them.

| Search | Generation | Towns | New | Directed | By hand | Best | Which |
|---|---|---|---|---|---|---|---|
| 1 | 1 | 01, 02 | 7 | 0.259 | 0.809 | 0.859 | `50f83b` (mutation) |
| 1 | 2 | 03, 04 | 5 | 0.263 | 0.738 | 0.863 | `50f83b` (mutation) |
| 1 | 3 | 05, 06 | 5 | 0.260 | 0.785 | 0.860 | `ce92bc` (mutation) |
| 1 | 4 | 07, 08 | 5 | 0.258 | 0.858 | 0.858 | `2f9173` (by hand) |
| 1 | 5 | 09, 10 | 5 | 0.259 | 0.784 | 0.784 | `d1bf26` (mutation) |
| 2 | 1 | 07, 08 | 7 | 0.258 | 0.858 | 0.858 | `2f9173` (by hand) |
| 2 | 2 | 09, 10 | 5 | 0.259 | 0.784 | 0.784 | `c53815` (mutation) |
| 2 | 3 | 11, 12 | 5 | 0.263 | 0.862 | 0.862 | `2f9173` (by hand) |
| 2 | 4 | 13, 14 | 5 | 0.261 | 0.786 | 0.844 | `e84b8f` (mutation) |
| 2 | 5 | 15, 16 | 5 | 0.263 | 0.813 | 0.863 | `f14117` (mutation) |

Scores compare within a row only: the next row has other towns.

- **Cut off and gone on with.** The first sitting was killed on purpose in search 2's first generation, after 11.6 minutes.
  The second went on from there, and the time of both is counted.
- **The same again.** Search 2's fourth generation, from its checkpoint: the same vectors, scores and digests in all 342 runs.

The runoff, eight development towns neither search had seen, five Invid:

| | Composite | Collective | Competent | Composite over the hand-set one |
|---|---|---|---|---|
| `f14117` | 0.861 | 0.500 | 0.999 | +0.037 (+0.000 to +0.074) |
| `d1bf26` | 0.849 | 0.438 | 1.000 | +0.025 (-0.014 to +0.064) |
| `2f9173` (by hand) | 0.824 | 0.438 | 0.875 |  |

Responsive and adaptive were 1 and plausible 0.806 for all three. `f14117` went on to validation. Most of what it has over the hand is
what the pilot had found: it cares less how far off a thing is (`stretch` 0.16, by hand 0.3), so it goes to see more often.

### Validation: rejected

1,368 runs, none missing, in 39.3 of 120 minutes: three whole arms in the lock's 8 towns, once.

**Why.** In 11 `bait` cases a Scout was marked as acting on what it could not have known (`leak`). That is a hard failure, and
the rule rejects for one. `handset`, the hand-set table against Directed, is rejected for the same 11.

**The mark looks like the checker's mistake.** The weights have no part in it:

- Directed has it in the same 11 cases, and all three arms are the same run there, digest for digest.
- It was traced on a development town with the same script. The pilot jumps off a Cyclone that rolls on with its engine running. The Scout feels
  that engine, as the game means it to (#3816, `empty` in `src/core/run.ts`). `pulsesIn` in `tools/invid/swarm/scenarios.events.ts`
  works the senses out again and knows only an engine with its rider on it, so it finds nothing that could have told the Scout.
- Each split has its own scripts, and nobody had played this one before. Development's `bait` is a cracked cell.

**The verdict stands all the same.** The rule was fixed beforehand and these towns are spent. And without the mark it would not have been `positive`:
contact with the player has a range past the ±0.05 band, as #4357 warned it might, so it would have been `inconclusive`.

What was measured, which proves nothing by the rule:

| | Directed | By hand | `f14117` | Over Directed | Over the hand-set one |
|---|---|---|---|---|---|
| Composite | 0.263 | 0.736 | 0.833 | +0.571 (+0.561 to +0.581) | +0.098 (+0.053 to +0.143) |
| Responsive | 0.000 | 1.000 | 1.000 | +1.000 (+1.000 to +1.000) | +0.000 (+0.000 to +0.000) |
| Collective | 0.000 | 0.344 | 0.500 | +0.500 (+0.500 to +0.500) | +0.156 (+0.048 to +0.264) |
| Adaptive | 0.500 | 0.897 | 0.876 | +0.376 (+0.376 to +0.376) | -0.021 (-0.021 to -0.021) |
| Plausible | 0.813 | 0.813 | 0.813 | +0.000 (+0.000 to +0.000) | +0.000 (+0.000 to +0.000) |
| Competent | 0.000 | 0.625 | 0.978 | +0.978 (+0.929 to +1.028) | +0.354 (+0.165 to +0.543) |
| Damaged | 0.708 | 0.729 | 0.719 | +0.010 (-0.014 to +0.035) | -0.010 (-0.035 to +0.014) |
| Severity | 0.708 | 0.715 | 0.719 | +0.010 (-0.014 to +0.035) | +0.003 (-0.005 to +0.012) |
| Escaped | 0.104 | 0.115 | 0.104 | +0.000 (+0.000 to +0.000) | -0.010 (-0.035 to +0.014) |
| Contact | 0.792 | 0.823 | 0.823 | +0.031 (-0.021 to +0.083) | +0.000 (+0.000 to +0.000) |
| Casualties | 0.000 | 0.000 | 0.000 | +0.000 (+0.000 to +0.000) | +0.000 (+0.000 to +0.000) |
| Duration | 0.958 | 0.953 | 0.959 | +0.001 (-0.001 to +0.002) | +0.006 (-0.009 to +0.021) |

The last six are the guardrails: ±0.05, and ±0.10 for duration. Against the hand-set table it came out higher on the composite, by being better at getting to
things and at passing a look on, and 0.021 lower on adaptive. That is a lead for another study, not a finding of this one.

### For whoever goes next

- **Mend the checker before any kept town is played again**: `pulsesIn` has to know an engine left running. That changes what the lock
  pins, so it takes a new lock, and validation towns nobody has played: 8 more would do out of the 16 that were drawn.
- **Play every split's scripts on development ground first.** They had been laid out there and never played, which is how this was missed.
  The final and reserve scripts are in the same case. The reserve's `bait` has a running engine in it too.
- **The final towns are shut**, and #4069 has no learned table to open them for.

## Assumed

- A kill in the middle of the search was a fair test of going on, and its lost seconds were counted.
- A tiny smoke run came first (10 minutes, seeds 1 and 2, development towns 23 and 24, which the runoff plays too). It changed one thing: whether the
  rest still fits is worked out from the runs left. No rule of breeding, ranking or picking was touched after it.
- Tracing the mark took a few short Directed runs of the spent script in development towns 01 and 05. No protected town was played again.

## To run it again

In a checkout of `729f5aeb`, with this folder and the lock copied in and `npm ci` done:

```
git worktree add --detach ../frozen 729f5aeb
cp -r tools/colony-search ../frozen/tools/
mkdir -p ../frozen/test-results && cp tools/invid/swarm/v2/scorecard.locked.json ../frozen/test-results/
cd ../frozen && npm ci
npx tsx tools/colony-search/run.ts search --dir test-results/colony --lock test-results/scorecard.locked.json   # 93 minutes; the same command goes on with it
npx tsx tools/colony-search/run.ts report --dir test-results/colony --out test-results/colony/ledger.json
npx tsx tools/colony-search/run.ts vector --dir test-results/colony --key f141174e904f > test-results/f141.json
npx tsx tools/invid/swarm/v2/trial.ts --case development-17/reach/open/n5l0 --arm candidate --weights test-results/f141.json
npx tsx tools/colony-search/validate.ts --dir test-results/colony --lock test-results/scorecard.locked.json     # 39 minutes
```

The one case comes to digest `14fa8857f35a…`, as it did in the runoff. Without the search, the vector's two tables are in `results.json`, under `validation.weights`:
they are there to repeat this, and are no winner. Never commit a run.

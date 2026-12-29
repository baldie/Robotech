# Invid swarm: how it will be judged

Frozen for #3499 before any weights were searched for. It asks whether Scouts
that see their neighbors do better as a group than Scouts that do not, without
taking the player's ways out. By Decision 0021 it scores outcomes, never tactics.

| File | What it is |
|---|---|
| `protocol.ts` | The plan: arms, comparisons, script families, towns, every number. `FROZEN` is hashed, and a test pins the hash |
| `protocol.manifest.json` | The 84 towns: a hash of each seed, and of the streets and houses it laid at the freeze (main `7ebfcd3`) |
| `protocol.reduce.ts` | One encounter's events to measures |
| `protocol.judge.ts` | Measures to a fitness, a ranking and a verdict |

The runner (#3501) and the scenarios (#3504) produce the events; the types to
fill are `Encounter` and `Event`. Every bar was a guess made before any real encounter
had been scored, and is provisional. `first.md` has the first results.

## Arms

| Arm | Weights | Sees neighbors | Soldier's orders reach Scouts |
|---|---|---|---|
| shipped | none | no | yes |
| A | shared vector | no | no |
| B | the same | yes | no |
| C | the same | yes | yes |

- **neighbors (A to B)** is the only comparison that can speak of emergence.
- **orders (B to C)** has the same Soldier in both, muted in B: the orders-muted
  control. What it shows is programmed (`invidOrders.ts` sends half round each
  side), so it is never called emergent.
- **replacement** swaps one Scout for a Soldier at the same total. It matches
  cost; it does not isolate a cause.
- **overall**, **instincts** and **directed** compare with what ships.

A pair shares town, script, inputs and random stream. Plant bookkeeping (who
tends which plant) and bodies keeping apart are the same in every arm: the
runner hashes them into `shared`, a mismatch voids the pair, and reports name
them, because they are coordination every arm already has. One Scout must play the
same in A and B, and B the same as C with no Soldier (`parity`).

Sizes are totals of 1, 3, 5, 10 and 16. 20 and 50 are past the live cap:
reported as simulation only, never judged. Scouts and Soldiers are counted apart.

## Towns and scripts

| Split | Towns | For |
|---|---|---|
| development | 24 | the search, tuning, the CI course |
| validation | 12 | picking among at most 3 finished candidates |
| final | 24 | one run of one frozen candidate |
| reserve | 24 | takes over if the final towns are spoiled |

Each split has its own towns **and** its own script family of each kind. A
mirrored case belongs to its town and is not a second sample. Seeds are drawn from one
master number, above every seed used before.

`seedsOf` opens validation only for picking and final only with a frozen
candidate's SHA-256, never in CI. That stops accidents, not intent: the repo is
public and the draw can be repeated. Final towns are spoiled if anyone tuned,
picked or fixed a bug after seeing a result from them. Say what happened, pass it
as `spoiled`, and use the reserve once.

**Eligibility.** Each kind lists what ground it needs (`KINDS[…].needs`). #3504
checks it from the town alone, before any arm runs, and takes an unfit site out
for every arm and size. An unfit site is not swapped for another.

## What is measured

Three primary outcomes, over the Scouts that *started*:

1. **Soon**: time to the first legal contact. A miss counts as the full 90 s.
   A contact is a claw going up at a quarry that Scout sees, in reach.
2. **Many**: the share of Scouts that made contact.
3. **Unproductive Scout-seconds**: all time not credited, dead time and time after
   an early end included. Time is credited for new ground gained toward the
   Scout's own goal, for the cycle of a legal claw, and for one short look or tend
   at a place it walked to. Going back and forth earns nothing.

Reported apart and never scored: deaths, damage, jams, spread of approach
bearings, distinct routes, waves cleared, escapes, lures and recovery, with rates
per live time. The player cannot die in a scored encounter (`death=off`), so a
kill can neither pay nor cut one short.

## Fitness, for the search

`utility = 0.4 × soon + 0.3 × many + 0.3 × productive`, each 0 to 1, over contact
cases. `score = utility − lost escapes − lost decoys`, held to 0 to 1, the losses
being shares against what ships on the same cases. Sizes 1, 5 and 16 count the
same, so an easy crowd cannot carry a poor lone Scout. Any missing case or fault
gives no score.

Ties, to 0.000001: better worst town, fewer chances lost, nearer the hand-made
reference, then the smaller first number.

The first search stops at 6 generations of 8 vectors, 3,456 encounters or one
hour, whichever is first. These are ceilings; the runner's speed is not measured yet.

## Verdicts

Differences are paired, averaged within each town (sizes equal), then given a 95%
t range over towns. The town is the sample, however much was played in it.
Reports give pairs played, pairs planned and sites ruled out.

| Outcome | When |
|---|---|
| **invalid** | Any perception leak, illegal act, run that differs from its replay, or pair that does not match |
| **inconclusive** | Under 8 whole towns, a planned case missing, over 20% of sites ruled out, the control gave the player an escape or a decoy under 20% of the time, or the range is too wide to say |
| **negative** | A gain of 0.05 is ruled out (the whole range is under it), or a bar below is clearly broken |
| **positive** | Gain at least 0.05, its range above 0, and every bar held |

The bars, each held only if the *worse end* of its range is inside: no primary
outcome down more than 0.05; escapes and worked decoys down no more than 0.10;
jammed time up no more than 0.05; deaths up no more than 0.10 a Scout.

Towns are played in order and whole, so a bad one cannot be left out. A negative
or inconclusive result is a finished result: publish it, and do not add towns until it
turns positive.

A default change may be *proposed* only if overall, neighbors and directed are
all positive on the final towns (`promotes`). David decides.

## Changing it

Bump `VERSION`, re-pin the hash in `protocol.test.ts`, and add a line here with the
reason and whether any result had been seen. After a final result, a change also
needs the reserve.

- **1** (2026-12-28): first version. No encounter had been run.

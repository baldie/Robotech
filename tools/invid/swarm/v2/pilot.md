# The second pilot, and the lock (#4297)

**Go.** All eight gates passed and the second study is locked, `cb5e6d91a08f3a04`
([`scorecard.locked.json`](scorecard.locked.json)). No bar was moved. Nothing has been trained, no table is picked, no
protected town has been played, and Earth's Directed C is as it was. The first pilot, a no go, is kept as it stood:
[`pilot.first.md`](pilot.first.md).

| Gate | First (#4067) | Now | What was measured now |
|---|---|---|---|
| Sensitivity | passed | passed | Every weight that would be searched moves somebody |
| Headroom | **failed** | passed | 0.599 on the composite between Directed and the best, 0.05 asked for. Collective is 0.5 for the best and 0 for every broken colony, 0.2 asked for |
| Learning | passed | passed, just about | `stretch` at 0 is 0.062 over the hand-set one, 0.03 asked for. Still all of it one weight on one kind |
| Pairs | passed | passed | 3,002 runs, none missing, broken or doing what none may |
| Restore | passed | passed | The same runs on kept towns, fresh ones, in another order, and cut off and gone on with |
| Guardrails | **failed** | passed | 293 choices in the cases with a player, 0 before. The hand-set one's widest range is ±0.032 in 8 towns, the band ±0.05 |
| Capacity | passed | passed | A search takes 1.09 h of the 1.7 there are; validation 0.47 h, the final 1.19 h |
| Ground | **failed** | passed | Validation 16 of 16 towns (8 wanted), final 23 of 24 (12), reserve 15 of 32 (12) |

`pilot.results.json` has every figure and hash. Played at `729f5aeb` (2027-01-01), protocol `e05a0a50c954bb39`, Node
22.24, four workers on a 4-core cloud machine.

## Before a search starts, know this

- **Validation may still come back with no verdict.** The guardrail gate asks only how far apart the towns are for the
  hand-set vector. For `stretch` at 0, the likeliest winner, contact with the player has a range of ±0.058 in
  the 8 validation towns, over the ±0.05 band: 10 would do. The 12 final towns are enough (±0.044). The gate was left as it
  was and not made stricter after seeing this. More validation towns would mean a new protocol and a new lock.
- **Only a look is passed on.** Of the collective score, the half for noticing is earned and the half for getting to the
  patch is 0 for every vector played on all the towns. A Scout that sees another looking looks too, and goes back to what it was at.
  So no vector passed 0.5, and the search has little to learn there.
- **There is little to learn at all.** `notice`, `falseAlarm` and `leaderless` are at the top by hand already.
- **Curiosity has its say in `passing` alone.** In `encounter`, `getaway` and `bait` there are still no choices.

## What was mended

1. **A Scout can see that another has noticed something** (`src/core/earth/colony/company.ts`; the rules are in
   [`../colony.curiosity.md`](../colony.curiosity.md)). It goes by how the other holds itself, with its own eyes, and is never told
   what or where the thing is. It reaches a game only through `?colony=reference`.
2. **`passing`**, a fourth kind with a player: something goes off before two Scouts while the pilot is out of everybody's
   sight, and then the pilot runs across their street.
3. **32 reserve towns drawn, not 24.** They are drawn last, so the other splits' towns are the same ones.

Chains of three, all 24 development towns, six runs each:

| | Scouts | Second or third moved by sight, in time | Whole chains | Hidden link leaked |
|---|---|---|---|---|
| Hand-set | 3 | 40 of 48 (21 of 96 before, at both sizes) | 16 of 24 | 4 |
| Hand-set | 5 | 40 of 48 | 16 of 24 | 0 |
| `follower` | 3 and 5 | 96 of 96 | 48 of 48 | 0 |
| `bold` | 3 and 5 | 80 of 96 | 32 of 48 | 0 |

With nobody in view, and past the hidden link, no Scout of the chain took notice in any `relay` case of the hand-set
vector's or `stretch`'s. The 4 leaks are third Scouts that walked elsewhere with the link hidden, and did not take notice.

Full scorecard, 8 development towns, every size to 16. It is no verdict.

| | Composite | Responsive | Collective | Adaptive | Plausible | Competent |
|---|---|---|---|---|---|---|
| Directed | 0.260 | 0.000 | 0.000 | 0.500 | 0.799 | 0.000 |
| Hand-set | 0.797 | 1.000 | 0.438 | 1.000 | 0.799 | 0.749 |
| `stretch` at 0 | 0.859 | 1.000 | 0.500 | 1.000 | 0.799 | 0.997 |
| `bold` | 0.722 | 1.000 | 0.500 | 0.833 | 0.799 | 0.477 |
| All turn when one does (made up, the best of six broken) | 0.310 | 0.511 | 0.000 | 0.230 | 0.300 | 0.511 |

With a player, the same towns, each kind counting the same:

| | Damaged | Severity | Contact | Escaped | Duration |
|---|---|---|---|---|---|
| Directed | 0.229 | 0.153 | 0.438 | 0.240 | 0.891 |
| Hand-set | 0.229 | 0.160 | 0.448 | 0.260 | 0.877 |
| `stretch` at 0 | 0.250 | 0.167 | 0.448 | 0.229 | 0.896 |
| `bold` | 0.240 | 0.163 | 0.448 | 0.229 | 0.896 |

## It was played twice

The first playing, at `71e871cb`, failed `pairs`: in `development-04/passing/play/n16l1` a Scout of `bold`'s was at the patch
sooner than it could walk. It had been stood right beside it. That was the new case's fault and not the gate's:
now nobody but the two witnesses begins within 25 m of it, a test holds that, and everything was played again. The other seven gates
passed both times.

## To run

```
npx tsx tools/invid/swarm/v2/trial.ts --case development-02/relay/linked/n3l0 --arm reference
npx tsx tools/invid/swarm/v2/trial.ts --case development-01/passing/play/n5l1 --arm reference
npx tsx tools/invid/swarm/v2/trial.ts --chains 3 --towns 24
npx tsx tools/invid/swarm/v2/pilot.ts --vector curious.stretch:least > test-results/stretch.json
npx tsx tools/invid/swarm/v2/trial.ts --case development-02/reach/open/n5l0 --arm candidate --weights test-results/stretch.json
npx tsx tools/invid/swarm/v2/scorecard.ts --check tools/invid/swarm/v2/scorecard.locked.json --stage locked
```

In the game: `?biome=earth&intro=0&cityseed=5&colony=reference`. The pilot again, about an hour and a quarter, at `729f5aeb`:

```
npx tsx tools/invid/swarm/v2/pilot.ts --play generation --dir test-results/pilot   # alone on the machine: it is timed
npx tsx tools/invid/swarm/v2/pilot.ts --play restore --dir test-results/pilot
npx tsx tools/invid/swarm/v2/pilot.ts --play primary --dir test-results/pilot
npx tsx tools/invid/swarm/v2/pilot.ts --play vectors --dir test-results/pilot
npx tsx tools/invid/swarm/v2/pilot.ts --play chains --dir test-results/pilot
npx tsx tools/invid/swarm/v2/pilot.ts --ground --dir test-results/pilot
npx tsx tools/invid/swarm/v2/pilot.ts --report --dir test-results/pilot --out test-results/pilot/report.json
npx tsx tools/invid/swarm/v2/pilot.ts --freeze --dir test-results/pilot --out test-results/pilot/locked.json
```

## Assumed

- **A pose is something to see.** `colony-v2.md` let a neighbor's pose stand for no event. It is still none, but a Scout can now see
  it, as the player does.
- 12 ticks, 0.69 and 8 m (`COMPANY`) are guesses made before the pilot, and were not changed after it.
- The pilot of `passing` comes out 0.8 to 1.5 s after the cue. It was 3 to 5 s at first, and a lone Scout then hardly
  ever met them. That was changed on development runs, before the pilot.
- Reading a kept town's ground, and staging its cases for the lock, is not opening it: nobody was stood there. `seedsOf` still
  refuses to play one until a table is picked.
- `pins.game` in the lock is the hash of the code at `729f5aeb`. This report, the lock and its test were committed after.
- `table.protoculture` is still inert, and out of the search.

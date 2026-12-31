# The pilot, and why nothing is locked (#4067)

**No go.** The second study is not frozen, no search may start on it, and no Invid has stood in a town
kept back. The hand-set reference plays on, and Earth's Directed C is as it was. Three gates of
eight failed.

| Gate | | What was measured |
|---|---|---|
| Sensitivity | passed | Every weight that would be searched moves somebody. All five vectors that go one way choose, do and score otherwise in two families or more |
| Headroom | **failed** | Collective is 0 for every one of 30 vectors, and for every broken colony. Against Directed there is 0.499 on the composite, not the 0.05 asked for |
| Learning | passed, just about | One vector is 0.062 over the hand-set one. All of it is one weight on one kind |
| Pairs | passed | 2,844 runs, none missing or broken, all begun alike in every arm |
| Restore | passed | The same 36 runs on kept towns, on fresh ones, in another order, and cut off and gone on with |
| Guardrails | **failed** | In 216 cases with a player no Scout came to one of the colony's choices. They would pass any vector |
| Capacity | passed | A search takes 0.98 h of the 1.7 there are; validation 0.35 h, the final 0.88 h |
| Ground | **failed** | Validation 16 of 16 towns (8 wanted), final 23 of 24 (12 wanted), **reserve 11 of 24 (12 wanted)** |

`pilot.results.json` has every figure, and hashes for the code, manifest, evaluator, scripts, ground,
thresholds, budget and both hand-made tables. Played at `b544de92` (2026-12-31), protocol `84ddf1784b72751d`,
Node 22.24, four workers on a 4-core cloud machine.

## The reference, to run

```
npx tsx tools/invid/swarm/v2/trial.ts --case development-02/reach/open/n5l0 --arm reference
npx tsx tools/invid/swarm/v2/pilot.ts --vector curious.stretch:least > test-results/stretch.json
npx tsx tools/invid/swarm/v2/trial.ts --case development-02/reach/open/n5l0 --arm candidate --weights test-results/stretch.json
```

In the game: `?biome=earth&intro=0&cityseed=5&colony=reference` ([`../colony.mode.md`](../colony.mode.md)). It is set by hand;
nothing has been trained.

## The pilot again

```
npx tsx tools/invid/swarm/v2/pilot.ts --play generation --dir test-results/pilot   # alone on the machine: it is timed
npx tsx tools/invid/swarm/v2/pilot.ts --play restore --dir test-results/pilot
npx tsx tools/invid/swarm/v2/pilot.ts --play vectors --dir test-results/pilot
npx tsx tools/invid/swarm/v2/pilot.ts --play primary --dir test-results/pilot
npx tsx tools/invid/swarm/v2/pilot.ts --play chains --dir test-results/pilot
npx tsx tools/invid/swarm/v2/pilot.ts --ground --dir test-results/pilot
npx tsx tools/invid/swarm/v2/pilot.ts --report --dir test-results/pilot --out test-results/pilot/report.json
npx tsx tools/invid/swarm/v2/pilot.ts --freeze --dir test-results/pilot --out test-results/pilot/locked.json
```

About an hour in all. `--play` goes on from where it stopped. `--freeze` works the gates out again, and refuses
with the list of those not passed; it also refuses runs of other code, and files not committed. Passed, it writes
the `locked` manifest of `scorecard.manifest.ts`. `--vector <name>` prints any vector, for `trial.ts --weights`.

| File | What it holds |
|---|---|
| `pilot.vectors.ts` | The hand-set vector, each of the twelve weights at either end of its range, and five that go one way |
| `pilot.report.ts` | The gates, pure |
| `pilot.ts` | What is played, the ground, the lock, the command |
| `trial.job.ts` | A colony case as a job for `batch.ts`: its workers, audits and checkpoints |

## What the weights change

Two towns, 36 runs a vector. "Chooses" is another choice, or another act done, about a thing noticed.

| Weight | At its least | At its most |
|---|---|---|
| `glance` | goes to see in place of looking; `reach` falls to 0.50 | next to nothing |
| `probe` | never goes: `reach` 0.50 | is there by hand already |
| `stretch` | goes as far as it may: **`reach` 0.75 to 1.00** | never goes: 0.50 |
| `alarm` | does not back off; no score moves | backs off more; no score moves |
| `habit` | looks up every time: `falseAlarm` falls, `reach` rises | hardly looks up: 0.359 in all |
| `company` | nobody does anything else | who is in view changes 6 of 73 choices |
| the other table (`crowd`, `tending` and so on) | other places on their rounds; scores hardly move | the same |
| `table.protoculture` | nothing | nothing |

- **`table.protoculture` is inert, and is out of the search** (`SEARCHED`). It speaks only where a Scout has a quarry in
  sight and a cracked cell both, and no case gave one that choice.
- **By hand it is at the top already** in `notice`, `falseAlarm` and `leaderless`. All there is to gain is a patch
  further off, and `stretch` at 0 takes it all. A search for that is not worth two hours: it is a number to set.
- `relay` and `leaderless` come to the same for every vector.

Full scorecard, 8 towns, every size to 16:

| | Composite | Responsive | Collective | Adaptive | Plausible | Competent |
|---|---|---|---|---|---|---|
| Directed | 0.260 | 0.000 | 0.000 | 0.500 | 0.799 | 0.000 |
| Hand-set | 0.697 | 1.000 | 0.000 | 1.000 | 0.799 | 0.687 |
| `stretch` at 0 | 0.759 | 1.000 | 0.000 | 1.000 | 0.799 | 0.997 |
| `bold` | 0.626 | 1.000 | 0.000 | 0.833 | 0.799 | 0.497 |
| All turn when one does (made up, the best of six broken) | 0.310 | 0.511 | 0.000 | 0.230 | 0.300 | 0.511 |

## Why collective is 0, and was not mended here

It asks that a Scout **notice** because of a neighbor. Noticing starts from a Scout's own senses alone;
those in view only weigh in a choice it has already come to. No weight can change that.

The axis could count being **moved** instead. Six runs a chain, all 24 towns, 3 and 5 Scouts:

| | Second or third moved by sight, in time | Whole chains | Hidden link leaked | Took notice |
|---|---|---|---|---|
| Hand-set | 21 of 96 | 1 of 48 | 7 | 0 |
| `follower` | 31 of 96 | 2 of 48 | 7 | 0 |
| `bold` | 24 of 96 | 1 of 48 | 9 | 0 |

That might clear the bar, and would be wrong. What moves is the next place on a Scout's rounds. Nobody comes to the
patch, and word almost never goes further than one link. It would pay for jostling and call it a swarm.

## Mended on the way

- **Nobody could get used to an alarm** (protocol 3). They are 6 s apart now, not 12. Adaptive went from 0.833 to 1.000 by hand.
- **The missing player was somebody.** A Soldier lands clear of whoever plays (#4163), and the placeholder for nobody
  stood in the town: with it moved, `development-08/reach/shut/n16l1` went another way. The audit caught that and stopped
  the first pilot. Both placeholders are now 28 km off or more, a test has that case, and everything here was played after.
- **A leap that was none.** One still at the patch when the next alarm went off there was taken for quicker than it could walk.
- One rule of my own was changed after it failed: enough runs made twice is asked of a whole stage, not of 36 runs of one
  vector. Each arm that is judged is still asked for it by `scorecard.judge.ts`.

## Before anybody tries again

1. **A Scout has to be able to notice that one near it has noticed.** That is a new ability in `src/core/earth/colony`,
   with its own controls (the hidden link, the common cause), and no tuning. Without it, take the axis and the claim of
   social learning out.
2. **Cases with a player where curiosity has a say**: a cue near Scouts who have not seen the player yet.
3. **More reserve towns, or another reserve script for `relay`.** `relay-rise` wants a raised yard and finds
   none in 13 of 24. Drawing 32 in the same order is blind to everything, and moves no other split.
4. All three change the protocol: bump `VERSION`, and play the pilot again.

## Assumed

- `learning` is this ticket's own gate: 0.03 over the hand-set vector, by something really played. `colony-v2.md` asks for room against Directed alone.
- The broken colonies are made up (`scorecard.checks.ts`), on the ground and chances really staged.
- Reading the ground of a town kept back is not opening it (`scorecard.md`, "Towns and scripts"): it was laid out, asked
  for places, and hashed. The pilot shows no seed and has played nothing there. The manifest is still `reserved`.
- v1's shut towns are kept off by their seeds' hashes. Its layouts moved since its freeze, so their hashes there are old ones.
- The stage times take five whole arms in the final towns, as `scorecard.md` does.

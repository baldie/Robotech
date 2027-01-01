# Following a cue

What happened in the town, who it reached and by what sense, who it did not and why, and what
each Invid then chose and did (#4062; the design is [`colony-v2.md`](colony-v2.md), sections 2 to
4, 6 and 8). It records a run of [`colony.md`](colony.md)'s evidence and
[`colony.curiosity.md`](colony.curiosity.md)'s choices. Tools only: no link or menu row turns it
on, and nothing in a run reads it.

```
npx tsx tools/invid/swarm/colony.trace.cli.ts --id hidden-shot@5
npx tsx tools/invid/swarm/colony.trace.cli.ts --id loss@development-03 --who 1
npx tsx tools/invid/swarm/colony.trace.cli.ts --id late-blast@5 --of 151.2.0
npx tsx tools/invid/swarm/colony.trace.cli.ts --id recovery@5 --from 1600 --out test-results/recovery.json
npx tsx tools/invid/swarm/colony.trace.cli.ts --id all@5
npx vitest run tools/invid/swarm/colony.trace.test.ts
npx vitest run tools/invid/swarm/colony.trace.sweep.test.ts
```

| Word | Meaning |
|---|---|
| `--id` | `<case>@<town>`: a town is a `?cityseed` or a development town's name. `all@<town>` plays every case |
| `--who`, `--of` | Only that Invid; only that occurrence, by its id |
| `--from` | Begin at that tick. What lies about by then is told of too. The case is then not judged, for want of its start |
| `--out` | Write the whole trace there as JSON, with the revision and the command. Never commit one |

## Reading it

```
  151 HAPPENED 151.2.0 mine:151:0 [blast] at (-120, 0.3, 0): sight 0.5/90 m, flash 1/150 m, …
  151   #1 sensed 151.2.0 by sight+flash about (-120, 0), 0.8; not by sound no such sense, …
  151   #2 missed 151.2.0: sight not in front, flash not in front, sound no such sense, …
  152   #1 chose glance (direct) of carry on 0.18, glance 0.72, inspect 0.65, withdraw [not close]
  152   #1 scout: unaware, minds 151.2.0 about (-120, 0), new 1, to glance, direct, looks startled
```

- **Ticks** are the ledger's, the first step being 1. What happened on `t` is sensed on `t` and
  acted on in `t + 1`. `reported at` is there when the producer spoke before it happened.
- **A line is a stretch**: `till` is the last tick on which nothing in it changed.
- **Why not**: `no such sense`, `too near`, `out of range`, `too faint`, `not in front`,
  `hidden`, `not for it`, `left alone`, `in the air`, `over`; or for all of it, `senseless now`
  or `its own`. They come from the very code that decides (`project.ts`), not from a copy.
- **Whose doing**: `direct` (its own senses), `social` (it would have chosen otherwise without
  the others it saw), `commanded` (under an order), `older path` (its `alert`: the player, a blow,
  an engine, a cell or a plant; a Scout's line says which).
- **Chosen and done**: `to inspect` is what it is about. `(not done)` says its body did not.
  `held by` says what came first. `went` and `turned` are what its body really did.
- **`looks`** is what its bearing is to say (`expressionOf`). Nothing: a pose of the game's own.
- **`ORDERS`** is a leader's word, and each that took it.

## Kept apart

The trace alone puts an occurrence's id beside a mind, by when and about where the thing was. An
Invid's record has neither the id nor the cause. The sweep holds that to be so: the same window
shot out from two places is the same to the Scout, to the last field, and so is every blast with
its key and source changed.

With it off, a run is the same on every tick, to the last field: each case is played both ways.
It asks each Invid's senses again after a step, and `FAULT` says so if that is not what the Invid
was told. So it is no good for timing a run.

## Room

| What | Most |
|---|---|
| Things that happened | 256 |
| Senses, minds | 2,048 each |
| Choices | 512 |
| Orders | 256 |

The first are kept and the rest counted (`NO ROOM`). To see later ones, begin later. A case here
takes 1 to 9 kB. Seventy flashes a tick, more than the ledger itself has room for, stay under 1 MB.

## The cases

Each is the game's own guns, mines, bikes and cells, played through `stepRun` under Directed C with
evidence and curiosity on. What is staged: where the Invid stand till it happens, the mine laid,
the tank run dry, and the blow or the shot that fells the Soldier.

| Case | What has to be so |
|---|---|
| `hidden-shot` | A window is shot out by somebody out of sight. The muzzle does not reach the Scout, the glass does, once, on its tick. It looks, goes after nobody, and has nothing of where the shot came from |
| `late-blast` | A mine laid long before is one blast, told on its own tick and not before. One Scout sees it; the other has its back turned, and neither hears it |
| `vanishing-bike` | The dust is seen by a Scout that comes later, and says nothing of where the bike is |
| `empty-trigger` | An empty blaster makes nothing, and nobody makes anything of it |
| `decoy` | A thrown cell draws a Scout by the older path alone. It is told once, and lets it be in the end |
| `loss` | A Soldier's order reaches a Scout and is put down to the Soldier. The Soldier falls, in its sight; the order ends, and it has its own mind back |
| `recovery` | A blow stops its look at a blast. It hunts, calms down, and then goes to a new blast |

A failure reads `<case>@<town>/<what>: <why>` with the command that plays it again; the same
revision and Node version give the same run.

**What the traces show today**, not judged here: a mine's smoke is gone in a second and a half,
sooner than a Scout is done with its first look, so from 30 m it looks and does not go. A Soldier
that hears the same blast calls the Scout on the very step the Scout takes notice, and the call wins.

## For the next to use it (#4063, #4065)

`recorder(rules)` takes any run that keeps evidence: call `after(step)` as soon as each step is
done, since it looks past the walls as they stand. Choices and orders are in it only with `tells`
on (`withSwarm`, `withCuriosity`). `linesOf(trace)` is the text above.

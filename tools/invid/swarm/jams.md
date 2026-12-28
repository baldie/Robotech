# Jams

An offline observer (#3503) that says where a swarm got stuck, and keeps quiet
about what is only insect behavior. It watches the runner's ticks and changes
nothing: no game code, score or CI bar reads it.

```
npx tsx tools/invid/swarm/jams.run.ts --scenario stand --town 5 --rng 1 --scouts 16
npx tsx tools/invid/swarm/jams.run.ts --file cases.json --only <id>
npx tsx tools/invid/swarm/jams.run.ts --development 4
```

The words are the runner's (`README.md`). `--development n` plays the first `n`
development towns. One line a case, then one a finding, 20 at the most. It
files no issue, writes no file, and a finding is no failure.

| File | What it is |
|---|---|
| `jams.ts` | The observer: frames in, a report out. Knows nothing of the game |
| `jams.frame.ts` | The runner's ticks as frames: what each Scout is doing, and where its own mind says it is going |
| `jams.run.ts` | The command, the second play, and one line for one place |
| `jams.found.json` | Three cases in which the shipped Scouts do get stuck |

## What it tells

| Cause | When |
|---|---|
| `stuck` | A Scout tried for 8 s, came under 1 m nearer to any goal, and stayed inside 1 m |
| `jam` | Three or more like that, touching (5 m), jostling up to 3 m, and nobody gets through |
| `shuttle` | Over 12 s or 30 s of trying it walked 1.5 m/s or more, turned back 4 times, and under a fifth of it was new ground |

`scope` tells a `straggler` (one or two) from a `pack` (three or more) and a
`wave` (three or more, and half of all that are up), at its worst. A cause is told once
a run, by its first window: IDs, time, region, goals, progress, what the whole
swarm gained a second for each Scout, when it was over (`overMs`), and how often it came
back (`later`).

`repeats` means a second play gave the same digest and the same report. `inspect`
means it did not, and proves nothing yet. Neither says it is a bug: somebody has to look.

## What it does not hold against them

Only trying to go somewhere reachable counts. Clawing, tending, looking about or
into a house, turning to an engine, a Soldier's call, watching a door, flying
and a blocked way each have their own share of the time in `doing`.
They stop a Scout's clock and do not set it back.

- **A goal's name proves nothing.** Progress is new ground toward each goal, so
  changing between two earns none.
- **A goal that moves** is taken out: chasing somebody who runs is not failing.
- **A queue** is a pack where one makes contact, or where one that was among them got on
  the same way. It is counted in `queuedShare`. One held fast while others stream by is still stuck.
- **History is dropped** at a contact, a death, a flight, a despawn, a jump, a gap in time and a new wave.

## The bars

Guesses, in `JAMS`, checked on development towns alone (`seedsOf`, purpose `course`).
No validation, final or reserve town was opened. Change them there and nowhere else.

On 2026-12-28 the shipped Scouts were watched for 90 s in all 24 development towns.
Standing and riding, with 1, 5 and 15 Scouts (the 15 with a Soldier): 144 runs, no suspect. With a
player who sidesteps, runs or leaves the Cyclone: 144 runs, suspects in three, all of
which repeat. They are in `jams.found.json`:

- `head-on`: two Scouts after one quarry by opposite ways press on each other for 40 s.
- `one-door`, `two-doors`: Scouts sent to watch the same door keep shoving each other off the spot.

## Limits

- Soldiers are bodies in the way, not judged: their minds are their own.
- `blocked` includes a way the game's own search gave up on. A big share of it is worth a look.
- A Scout that made for a new place every second, never the same twice, would earn a little for each.
- Trouble shorter than its window is not seen.

# The v2 runner: the same runs, sooner

Offline only (#4051, `../colony-v2.md` §§7, 9). It plays `../runner.ts` `runCase`, step for
step, in up to four processes, and keeps the towns between runs. No physics of its own, no
game code changed, nothing here opens a protected town.

```
npx tsx tools/invid/swarm/v2/bench.ts --jobs test-results/swarm-v2/jobs.json
npx tsx tools/invid/swarm/v2/batch.ts --jobs test-results/swarm-v2/jobs.json --dir test-results/swarm-v2/run --workers 4
npx tsx tools/invid/swarm/v2/batch.ts --jobs test-results/swarm-v2/jobs.json --only development-01/pursuit-straight/n5l0/C
```

The second goes on from where it stopped if it is given again. The third plays one job alone
on a new town: its `summary.digest` and `summary.final` are to be those of the batch.

## What is where

| File | What it does |
|---|---|
| `encounter.ts` | A `Job`: a v1 `SwarmCase` with `runCase`'s own options, a full trace if asked, and the scorecard's events. Plain data in and out. v2 cases go in as they are |
| `scene.ts` | `Scenes.run`, `runCase` in every way, on a kept town |
| `batch.ts` | `runBatch(jobs, { workers, dir, audit, … })`: the workers, bounds, checkpoints |
| `trial.job.ts` | A colony case as a job for `batch.ts` (#4067) |
| `budget.ts` | `estimate(plan, pace)`: whether a search fits its time |
| `bench.ts` | The measurements below |

## Why the runs are the same

- **A town is kept only unchanged.** After each run every box is held against how it was laid,
  bit for bit, with what is gone and what fell. One difference, and the town is thrown away.
  The rocks in the pass are the one thing put back: each step seats them again, a rounding
  error from where they were laid. Rules, street and run are new each time.
- **Audits.** One job in 16, picked by its name, is played again on a new town. If it
  goes another way the whole batch stops.
- **No outcome is reused.** v1's shortcut, one run standing for all weights that would choose
  alike (`../earth.ts`), is off: every job is stepped, and a test keeps that import out.
- **Tests.** Serial and parallel, kept and new towns, shuffled order, cut off and gone on
  with, bundled and not: each has to give the same facts every tick, everything said in every
  step in its order, the whole run once a second and at its end. `parity.sweep.test.ts` does it on
  whole 90 s encounters, and against v1's own `play`.

## Bounds

Four workers at most, fewer if the machine lacks the cores or the memory (1.4 GB allowed for
each). A worker has 1 GB of old heap and two towns. An encounter over 5 minutes or a dead worker
stops the batch, and what was done stays on disk. No job is begun past 2 hours, all sittings
together. A job not played is listed as `missing`, never left out. A checkpoint made by
other code, another Node or other jobs is refused.

## Measured (2026-12-30)

30 development encounters of 90 s (towns 01 and 02, five kinds, 1, 5 and 16 Scouts, today's Directed),
at `8833b678`, Node 22.24, on a 4-core 2.1 GHz cloud machine. "Cold" is v1's way in the same
pool: sources through `tsx`, a new town for each run. All six passes gave the same results. One
pass each, start-up and audits in it: take differences under a tenth or so as noise.

| | Workers | Seconds | Encounters/h | ...of 1 / 5 / 16 Scouts | Largest worker, MB | All workers, MB |
|---|---|---|---|---|---|---|
| Cold | 1 | 143.4 | 753 | 1295 / 909 / 474 | 390 | 390 |
| Optimized | 1 | 114.4 | 944 | 1681 / 1111 / 594 | 380 | 380 |
| Cold | 2 | 78.6 | 1374 | 2058 / 1605 / 930 | 401 | 784 |
| Optimized | 2 | 61.8 | 1748 | 2740 / 2029 / 1165 | 365 | 718 |
| Cold | 4 | 55.5 | 1946 | 3157 / 2140 / 1321 | 374 | 1439 |
| Optimized | 4 | 44.2 | 2442 | 3802 / 2698 / 1681 | 359 | 1392 |

The parent held up to 690 MB more, most of it from finding the cases' ground and making the
workers' program. An encounter here is one run. v1's `play` makes two of each, so a scored v1
encounter cost twice the cold figure; here the audits take the second one's place.

- **Kept towns and the bundle give 1.25 times**, at any number of workers. Four workers give 2.6
  times one, not 4: each has its own code to warm up, and they share the machine's memory.
- **Where a run goes** (5 Scouts, `--profile`, ms for five runs, cold → kept): stepping 11,965 →
  13,720, which is the same work and shows the noise; facts, digest and events 3,733 → 4,135;
  the town 1,391 → 0; the rules 582 → 535; garbage 1,106 → 1,111. Start-up is about 1 s a
  batch, and writing results was too small to see.
- **What is left is the game's own step.** Nothing here may change it, so more speed means more
  machines or fewer ticks.
- `choke`, `blocked` and `escape` take some 4 s a town to find ground for, once a town, before
  the batch. They are not in the table.

```
npx tsx tools/invid/swarm/v2/bench.ts --out test-results/swarm-v2/bench.json     # about 9 minutes
npx tsx tools/invid/swarm/v2/bench.ts --profile
```

## What a search would take

```
npx tsx tools/invid/swarm/v2/bench.ts --estimate test-results/swarm-v2/bench.json --per-town 1:3,5:3,16:3 --controls 3
```

§9's least (2 starts, 5 generations, 8 vectors, 2 towns), with 9 encounters a vector in each town
and 3 control arms, is 1,980 encounters: 0.81 h at four workers, of 1.7 h once 15% is
kept back. It fits, at 12 generations an hour, with room for up to 18 encounters a vector and
town. The pace is today's Scouts: measure again once the v2 senses are in, and plan from that.
A size nobody has measured is refused, not guessed.

Measured so with the v2 senses ([`pilot.md`](pilot.md), #4297): a generation of 342 runs takes 391 s, and the least search 1.09 h.

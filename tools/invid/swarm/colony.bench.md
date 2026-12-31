# What the colony costs a frame

Sensing, acting, poses and sound under `?colony=reference` ([`colony.mode.md`](colony.mode.md)), each
timed by itself and beside today's Directed (#4066; the budget is [`colony-v2.md`](colony-v2.md),
section 8: under 1 ms more simulation p95 with 16 of them). `colony.bench.*` has the code.

```
npm run colony:bench                                       # every scene at 1, 5, 10 and 16: some 6 minutes
npm run colony:bench -- --phone                            # the same in a slowed Chromium
npm run colony:bench -- --scenes quiet,flood --sizes 20,50 --repeats 1     # offline only
npm run colony:bench -- --scenes flood --sizes 16 --repeats 1              # one cell, half a minute
npm run colony:bench -- --boot                             # bytes and time at the start
npx vitest run tools/invid/swarm/colony.bench src/core/earth/colony        # what must hold, no times
```

`--json <file>` keeps it all. Nothing else should run beside it.

## What came of it

- **At 16, in the three scenes that are like a game, it is inside the budget.** Its own work is 0.06 ms at p95 in a quiet town,
  0.09 with a player shooting, and 0.26 with a mine going off in plain view every second. A whole
  step's p95 is 0.10, 0.12 and 0.30 ms more than Directed's; Directed against itself differs by up to 0.13 there.
- **In a flood it is not.** With 96 things a tick for four seconds, more than the ledger has room
  for, its own p95 with 16 is 2.7 ms (1.0 at p50), and with 10 it is 1.06. The other scenes never had more than 3
  waiting at once; a house coming down with all its glass was not tried. Most of what is left is the collector and the lines of sight, the game's own ray.
- **On the slowed browser it is over 1 ms in the blasts too** (2.6 ms of its own with 16), and there Directed's own
  step takes 11 ms at p95. That is a sum done on a server, not a phone: see below.
- **So nothing here is a reason to promote it.** It stays off by default, for this and for want of a
  real phone.
- **Off, it costs the branch**: the same few looks at one setting in each step, whatever happens
  and however many there are. Nothing is kept, sent or posed. Its 37 KB of code (13 gzipped) is in every page, on or off.
- **A flood is got over.** Nothing of it is sensed 26 ticks after its last, nobody has it in mind
  after 121, a step takes what it did, and they sense the next blast just as if there had been none.
- **What is drawn changes nothing they sense**: all out of the picture, all in it, drawn one tick in
  three, or on a weak machine's settings, it is the same to the last field.

### What was mended

| What | Before | After |
|---|---|---|
| **A crash.** An Invid used to four things, its mind on a fifth when that happened again, threw in the middle of a step | The flood found it; bangs in five places could do it | It goes on, the fifth thing one time less new |
| A thing that cannot reach one made as much garbage as one that does | A flood, 16: 3.4 MB a tick | 1.5 MB |
| The ledger worked out how strong a thing was each time it set two side by side | Its own work 2.1 ms p50, 4.4 p95 | 1.0 and 2.7 |

The last two change no run: the floods of 10 and 16 and the blasts of 16, played both ways, end the
same to the last bit, and tests hold both to the long way round, thing by thing (`project.test.ts`, `ledger.test.ts`).

## What is not measured, or not to be trusted

- **No physical phone.** `--phone` is Chromium on this machine slowed to a quarter of a reference
  machine's pace (`tools/budget/cpu.ts`), as the first-play budget does it. It says nothing of a phone's heat, memory or its
  own cores, and Chrome slows a page by stopping it for a moment at a time, which lands
  in whatever part is running: trust its p50 before its p95. To measure one: `docs/direction/mach-playbook.md`,
  with `?biome=earth&shotbunch=16&colony=reference` and the same without its last word.
- **No graphics card.** The pose times are of the CPU's work on an engine that draws nothing. On `perf:city --live`
  (16 Scouts, on and off, SwiftShader) the most draws were the same, 43 on a desktop's page and 65 on
  a phone's, as they add no mesh. Its frame times there are software's and are left out: none can be held against 16.67 ms.
- **No David's PC.** The machine is a 4-thread cloud server. v1's table ([`bench.md`](bench.md)) is of
  another machine, and of `tsx`, which wraps every inner function in a call: it more than doubled
  what sensing takes. This bench builds itself first, as the game is.
- **Sound is what is chosen to be heard**, not its playing. That starts one in 4 s at the most, by the voices' own limits.

## How it is measured

- One development town. One in five is a Soldier, from five up. Every arm plays at once, a tick each in turn, the
  first of them moving round; 900 ticks, the first 60 left out, three times over. A flood's
  figures are of its own 240 ticks.
- `again` is Directed once more: how far it is from Directed is the noise. `senses` senses and does
  nothing about it. `reference` is the setting.
- The parts go by a clock put round the functions a run's rules carry, in an arm of its own. What a choice has a
  Scout's older step do is only in `reference`.

| Scene | What goes on |
|---|---|
| `quiet` | Nobody there, and nothing happens |
| `blasts` | Nobody there, and every second a mine goes off in plain view of one Scout |
| `player` | Somebody runs about and fires twice a second |
| `flood` | 96 things a tick for four seconds, every way they can be sensed, 32 of them to stay |

## Desktop: a 4-thread Intel Xeon at 2.10 GHz, Linux, Node v22.24.0, 2026-12-31, `9dc42d9a`

### Steps, ms

| Scene | Units | directed p50 / p95 / p99 | again p50 / p95 / p99 | senses p50 / p95 / p99 | reference p50 / p95 / p99 |
| --- | --- | --- | --- | --- | --- |
| quiet | 1 | 0.059 / 0.17 / 0.28 | 0.056 / 0.17 / 0.31 | 0.061 / 0.17 / 0.27 | 0.064 / 0.18 / 0.26 |
| quiet | 5 | 0.14 / 0.31 / 0.62 | 0.14 / 0.31 / 0.42 | 0.15 / 0.32 / 2.00 | 0.15 / 0.33 / 2.15 |
| quiet | 10 | 0.25 / 0.60 / 2.27 | 0.24 / 0.61 / 1.96 | 0.25 / 0.63 / 2.43 | 0.27 / 0.62 / 2.17 |
| quiet | 16 | 0.45 / 0.89 / 2.58 | 0.44 / 0.95 / 2.36 | 0.46 / 0.91 / 2.43 | 0.47 / 0.99 / 2.49 |
| blasts | 1 | 0.095 / 0.28 / 0.50 | 0.084 / 0.25 / 0.72 | 0.11 / 0.33 / 0.87 | 0.13 / 0.35 / 1.82 |
| blasts | 5 | 0.22 / 0.47 / 1.81 | 0.20 / 0.45 / 1.91 | 0.25 / 0.50 / 1.87 | 0.29 / 0.57 / 1.89 |
| blasts | 10 | 0.37 / 0.84 / 2.22 | 0.34 / 0.75 / 2.20 | 0.40 / 0.87 / 2.16 | 0.47 / 0.99 / 2.38 |
| blasts | 16 | 0.78 / 1.45 / 3.27 | 0.75 / 1.37 / 3.01 | 0.84 / 1.49 / 3.01 | 0.92 / 1.69 / 3.47 |
| player | 1 | 0.18 / 0.51 / 1.86 | 0.18 / 0.50 / 1.13 | 0.18 / 0.50 / 1.40 | 0.20 / 0.53 / 1.33 |
| player | 5 | 0.37 / 0.68 / 2.20 | 0.37 / 0.68 / 1.91 | 0.38 / 0.67 / 2.07 | 0.39 / 0.76 / 2.14 |
| player | 10 | 0.47 / 1.02 / 2.45 | 0.45 / 1.06 / 2.47 | 0.47 / 1.15 / 2.45 | 0.48 / 1.07 / 2.37 |
| player | 16 | 0.69 / 1.43 / 2.71 | 0.68 / 1.38 / 2.79 | 0.70 / 1.43 / 2.66 | 0.72 / 1.50 / 2.62 |
| flood | 1 | 0.15 / 0.31 / 0.45 | 0.11 / 0.29 / 0.65 | 0.30 / 0.58 / 2.33 | 0.41 / 0.77 / 2.59 |
| flood | 5 | 0.29 / 0.51 / 0.63 | 0.22 / 0.45 / 0.57 | 0.49 / 0.79 / 2.18 | 0.74 / 2.43 / 2.72 |
| flood | 10 | 0.46 / 0.87 / 2.39 | 0.40 / 0.85 / 2.58 | 0.77 / 1.57 / 2.88 | 1.13 / 2.96 / 3.71 |
| flood | 16 | 0.61 / 1.06 / 2.62 | 0.53 / 0.99 / 2.66 | 1.22 / 3.13 / 3.96 | 1.60 / 3.64 / 4.20 |

### Added to a step's p95, ms: the middle of three [least, most]

| Scene | Units | again [least, most] | senses [least, most] | reference [least, most] |
| --- | --- | --- | --- | --- |
| quiet | 1 | +0.001 [-0.003, +0.002] | +0.005 [-0.002, +0.012] | +0.010 [+0.005, +0.012] |
| quiet | 5 | +0.003 [-0.002, +0.018] | +0.008 [-0.017, +0.010] | +0.030 [+0.023, +0.050] |
| quiet | 10 | +0.006 [-0.018, +0.009] | +0.010 [-0.001, +0.031] | +0.023 [+0.010, +0.039] |
| quiet | 16 | +0.000 [-0.001, +0.054] | +0.015 [+0.003, +0.035] | +0.096 [-0.024, +0.16] |
| blasts | 1 | -0.026 [-0.026, -0.023] | +0.050 [+0.010, +0.072] | +0.068 [+0.054, +0.095] |
| blasts | 5 | -0.015 [-0.027, +0.008] | +0.044 [+0.035, +0.13] | +0.11 [+0.11, +0.16] |
| blasts | 10 | -0.051 [-0.11, +0.030] | +0.040 [+0.032, +0.056] | +0.13 [+0.084, +0.20] |
| blasts | 16 | -0.080 [-0.13, -0.056] | +0.18 [-0.071, +0.30] | +0.30 [+0.24, +0.59] |
| player | 1 | -0.003 [-0.021, +0.018] | -0.003 [-0.013, +0.020] | +0.025 [+0.016, +0.040] |
| player | 5 | -0.006 [-0.066, -0.000] | -0.014 [-0.045, +0.011] | +0.041 [-0.049, +0.080] |
| player | 10 | -0.006 [-0.041, +0.035] | +0.062 [-0.032, +0.12] | +0.011 [+0.009, +0.045] |
| player | 16 | -0.022 [-0.095, +0.038] | +0.038 [+0.001, +0.077] | +0.12 [+0.024, +0.15] |
| flood | 1 | -0.028 [-0.032, -0.018] | +0.27 [+0.21, +0.28] | +0.49 [+0.38, +0.52] |
| flood | 5 | -0.057 [-0.060, -0.048] | +0.28 [+0.21, +0.32] | +1.92 [+1.79, +2.12] |
| flood | 10 | -0.034 [-0.11, +0.032] | +0.68 [+0.51, +0.69] | +1.99 [+1.68, +2.57] |
| flood | 16 | +0.008 [-0.17, +0.24] | +2.09 [+1.95, +2.15] | +2.57 [+2.26, +2.72] |

### The colony's own work in a step, p95 ms

`reports` is looking for what happened, `cues` what of it is to be heard.

| Scene | Units | Sensing | of it, reports | Acting | Cues | All p50 / p95 / p99 | Under 1 ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| quiet | 1 | 0.010 | 0.003 | 0.005 | 0.001 | 0.008 / 0.017 / 0.053 | yes |
| quiet | 5 | 0.012 | 0.005 | 0.008 | 0.001 | 0.012 / 0.021 / 0.066 | yes |
| quiet | 10 | 0.015 | 0.005 | 0.013 | 0.002 | 0.018 / 0.040 / 0.066 | yes |
| quiet | 16 | 0.019 | 0.007 | 0.020 | 0.003 | 0.025 / 0.058 / 0.096 | yes |
| blasts | 1 | 0.055 | 0.007 | 0.019 | 0.006 | 0.027 / 0.082 / 0.13 | yes |
| blasts | 5 | 0.077 | 0.007 | 0.062 | 0.010 | 0.058 / 0.13 / 0.19 | yes |
| blasts | 10 | 0.097 | 0.008 | 0.051 | 0.011 | 0.079 / 0.15 / 0.20 | yes |
| blasts | 16 | 0.16 | 0.009 | 0.092 | 0.019 | 0.14 / 0.26 / 0.36 | yes |
| player | 1 | 0.022 | 0.007 | 0.012 | 0.003 | 0.015 / 0.043 / 0.098 | yes |
| player | 5 | 0.027 | 0.008 | 0.019 | 0.003 | 0.025 / 0.069 / 0.13 | yes |
| player | 10 | 0.027 | 0.009 | 0.023 | 0.004 | 0.028 / 0.073 / 0.13 | yes |
| player | 16 | 0.047 | 0.011 | 0.031 | 0.005 | 0.035 / 0.089 / 0.15 | yes |
| flood | 1 | 0.37 | 0.008 | 0.14 | 0.010 | 0.27 / 0.49 / 2.51 | yes |
| flood | 5 | 0.47 | 0.007 | 0.23 | 0.015 | 0.47 / 0.69 / 2.38 | yes |
| flood | 10 | 0.66 | 0.009 | 0.35 | 0.035 | 0.67 / 1.06 / 2.80 | **no** |
| flood | 16 | 2.22 | 0.010 | 0.41 | 0.051 | 1.02 / 2.69 / 3.50 | **no** |

Offline only, once each:

| Scene | Units | Sensing | of it, reports | Acting | Cues | All p50 / p95 / p99 | Under 1 ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| quiet | 20 | 0.033 | 0.013 | 0.029 | 0.005 | 0.041 / 0.073 / 0.12 | yes |
| quiet | 50 | 0.023 | 0.011 | 0.043 | 0.007 | 0.048 / 0.078 / 0.11 | yes |
| flood | 20 | 2.98 | 0.010 | 0.43 | 0.077 | 1.02 / 3.28 / 3.68 | **no** |
| flood | 50 | 4.37 | 0.017 | 0.94 | 0.21 | 2.29 / 5.11 / 6.04 | **no** |

### The page's, ms

Everybody posed, none out of the picture; and at p95 making what the page is sent, and choosing what is heard.

| Scene | Units | Poses, Directed p50 / p95 / p99 | Poses, colony | What a page is sent | What is heard | Sounds / silent |
| --- | --- | --- | --- | --- | --- | --- |
| quiet | 1 | 0.029 / 0.080 / 0.12 | 0.037 / 0.092 / 0.15 | 0.001 | 0.001 | 0 / 0 |
| quiet | 5 | 0.26 / 0.44 / 2.89 | 0.29 / 0.53 / 2.90 | 0.003 | 0.003 | 0 / 0 |
| quiet | 10 | 0.45 / 2.57 / 2.91 | 0.49 / 2.62 / 2.94 | 0.003 | 0.003 | 0 / 0 |
| quiet | 16 | 0.66 / 2.08 / 2.56 | 0.71 / 2.13 / 2.35 | 0.003 | 0.004 | 0 / 0 |
| blasts | 1 | 0.029 / 0.087 / 0.18 | 0.040 / 0.11 / 0.17 | 0.007 | 0.003 | 0 / 8 |
| blasts | 5 | 0.25 / 0.41 / 2.22 | 0.27 / 0.47 / 2.38 | 0.009 | 0.010 | 0 / 9 |
| blasts | 10 | 0.49 / 1.71 / 2.14 | 0.55 / 1.89 / 2.22 | 0.016 | 0.004 | 0 / 6 |
| blasts | 16 | 0.95 / 3.30 / 3.80 | 1.04 / 3.42 / 3.88 | 0.034 | 0.009 | 0 / 2 |
| player | 1 | 0.024 / 0.083 / 0.16 | 0.029 / 0.091 / 0.14 | 0.004 | 0.002 | 0 / 0 |
| player | 5 | 0.25 / 0.49 / 2.23 | 0.27 / 0.58 / 2.28 | 0.006 | 0.001 | 0 / 0 |
| player | 10 | 0.52 / 1.99 / 2.46 | 0.56 / 1.94 / 3.19 | 0.010 | 0.002 | 0 / 0 |
| player | 16 | 0.69 / 2.53 / 2.79 | 0.75 / 2.50 / 2.70 | 0.006 | 0.002 | 0 / 0 |
| flood | 1 | 0.027 / 0.075 / 0.098 | 0.036 / 0.086 / 0.13 | 0.008 | 0.002 | 1 / 2 |
| flood | 5 | 0.26 / 0.38 / 1.77 | 0.28 / 1.63 / 1.89 | 0.015 | 0.008 | 1 / 2 |
| flood | 10 | 0.48 / 2.14 / 2.42 | 0.52 / 2.13 / 2.43 | 0.041 | 0.011 | 1 / 3 |
| flood | 16 | 0.66 / 2.42 / 2.64 | 0.63 / 2.16 / 2.48 | 0.071 | 0.017 | 1 / 17 |

### Once the flood is over, p95 ms

| Units | directed | again | senses | reference |
| --- | --- | --- | --- | --- |
| 1 | 0.17 | 0.17 | 0.17 | 0.19 |
| 5 | 0.31 | 0.29 | 0.31 | 0.31 |
| 10 | 0.58 | 0.55 | 0.57 | 0.62 |
| 16 | 0.90 | 0.82 | 1.01 | 1.08 |

### With a trace on ([`colony.trace.md`](colony.trace.md)), 16 of them, p50 / p95 / p99 ms

Off, nothing of it runs: no record is made and no reason kept.

| Scene | Units | directed | reference | traced |
| --- | --- | --- | --- | --- |
| quiet | 16 | 0.46 / 1.03 / 2.79 | 0.48 / 1.09 / 2.79 | 0.58 / 1.26 / 2.70 |
| blasts | 16 | 0.63 / 1.03 / 4.13 | 0.75 / 1.30 / 3.82 | 1.01 / 3.82 / 4.29 |
| player | 16 | 0.67 / 1.21 / 3.36 | 0.70 / 1.42 / 3.58 | 0.81 / 1.86 / 3.79 |
| flood | 16 | 0.66 / 1.12 / 3.44 | 1.63 / 4.28 / 4.59 | 4.97 / 8.17 / 9.90 |

### Counts

The same on any machine. `Put to one` is each Invid by each thing there was.

| Scene | Units | Put to one | most a tick | Lines looked along | most a tick | Sensed | Looks at others, Directed / colony | Choices | Cues | Most waiting / lying | Dropped | Settled in, ticks: senses / minds |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| quiet | 16 | 0 | 0 | 0 | 0 | 0 | 15 / 15 | 0 | 0 | 0 / 0 | 0 |  |
| blasts | 1 | 1274 | 3 | 1261 | 3 | 1259 | 0 / 7 | 3 | 8 | 3 / 2 | 0 |  |
| blasts | 5 | 7265 | 20 | 1258 | 3 | 1258 | 4 / 31 | 14 | 41 | 2 / 4 | 0 |  |
| blasts | 10 | 14550 | 30 | 1734 | 8 | 1537 | 9 / 28 | 10 | 29 | 3 / 3 | 0 |  |
| blasts | 16 | 23280 | 48 | 1641 | 5 | 1474 | 16 / 40 | 13 | 37 | 3 / 3 | 0 |  |
| player | 1 | 32 | 1 | 29 | 1 | 30 | 0 / 0 | 0 | 0 | 2 / 0 | 0 |  |
| player | 5 | 160 | 5 | 28 | 1 | 28 | 4 / 4 | 0 | 0 | 2 / 0 | 0 |  |
| player | 10 | 310 | 10 | 50 | 2 | 46 | 7 / 7 | 0 | 0 | 2 / 0 | 0 |  |
| player | 16 | 496 | 16 | 50 | 2 | 46 | 14 / 14 | 0 | 0 | 2 / 0 | 0 |  |
| flood | 1 | 19100 | 80 | 3327 | 24 | 14899 | 0 / 113 | 113 | 3 | 64 / 16 | 14400 | 0 / 121 |
| flood | 5 | 95500 | 400 | 7064 | 41 | 19737 | 4 / 330 | 459 | 39 | 64 / 16 | 14400 | 26 / 121 |
| flood | 10 | 191000 | 800 | 7235 | 37 | 27841 | 8 / 639 | 765 | 104 | 64 / 16 | 14400 | 26 / 121 |
| flood | 16 | 305600 | 1280 | 12028 | 59 | 34109 | 15 / 769 | 979 | 338 | 64 / 16 | 14400 | 26 / 121 |

### Memory and JSON, KB

`Kept` is what a run holds at its end that it did not before its busy ticks. It moves by hundreds either
way as the compiler lets go of its own, and grows with neither. The ledger and the minds
stay on the server; only the last column goes to a page, in the tick there was most of it.

| Scene | Units | Made a tick, Directed / colony | Kept at the end | Ledger at its most | Minds | of them sent to a page |
| --- | --- | --- | --- | --- | --- | --- |
| quiet | 16 | 423 / 448 | 145 / -25 | 0.1 | 0.0 | 0.0 |
| blasts | 1 | 95 / 115 | 155 / 327 | 1.6 | 0.8 | 0.1 |
| blasts | 5 | 179 / 215 | 126 / 284 | 1.8 | 1.9 | 0.2 |
| blasts | 10 | 293 / 355 | 322 / -335 | 1.6 | 2.8 | 0.2 |
| blasts | 16 | 470 / 529 | 440 / -202 | 1.6 | 2.9 | 0.3 |
| player | 1 | 122 / 128 | -75 / 182 | 0.7 | 0.6 | 0.0 |
| player | 5 | 202 / 219 | -61 / 509 | 0.7 | 0.5 | 0.0 |
| player | 10 | 333 / 345 | 70 / -9 | 0.7 | 1.1 | 0.0 |
| player | 16 | 479 / 510 | 73 / 373 | 0.7 | 1.1 | 0.0 |
| flood | 1 | 91 / 446 | 7 / 66 | 29.4 | 7.0 | 0.1 |
| flood | 5 | 175 / 678 | 1 / -300 | 29.3 | 12.4 | 0.5 |
| flood | 10 | 288 / 928 | 125 / -21932 | 29.4 | 19.6 | 1.0 |
| flood | 16 | 436 / 1518 | -21512 / -21683 | 29.3 | 27.3 | 1.6 |

## Slowed Chromium, 4.6x this machine's pace: no phone, once each

### Steps, ms

| Scene | Units | directed p50 / p95 / p99 | again p50 / p95 / p99 | reference p50 / p95 / p99 |
| --- | --- | --- | --- | --- |
| quiet | 1 | 0.095 / 1.36 / 1.86 | 0.10 / 1.37 / 2.13 | 0.12 / 1.43 / 2.11 |
| quiet | 5 | 0.66 / 1.71 / 2.14 | 0.57 / 1.61 / 2.78 | 0.78 / 1.82 / 2.34 |
| quiet | 10 | 1.15 / 2.79 / 4.09 | 1.13 / 2.57 / 3.27 | 1.21 / 2.72 / 3.19 |
| quiet | 16 | 2.11 / 4.44 / 6.47 | 2.06 / 4.33 / 6.11 | 2.30 / 4.42 / 5.85 |
| blasts | 1 | 0.070 / 1.38 / 2.15 | 0.060 / 1.35 / 1.74 | 0.13 / 1.58 / 2.26 |
| blasts | 5 | 1.03 / 2.21 / 4.35 | 0.94 / 2.09 / 3.65 | 1.23 / 2.53 / 4.55 |
| blasts | 10 | 2.64 / 7.72 / 11.29 | 2.49 / 7.97 / 10.90 | 3.25 / 8.95 / 12.02 |
| blasts | 16 | 5.49 / 11.11 / 16.74 | 5.40 / 11.40 / 16.27 | 6.75 / 12.01 / 18.21 |
| flood | 1 | 0.85 / 1.70 / 2.55 | 0.78 / 1.70 / 2.39 | 1.92 / 3.85 / 5.80 |
| flood | 5 | 1.21 / 2.24 / 2.63 | 1.14 / 2.01 / 2.43 | 3.04 / 5.52 / 6.58 |
| flood | 10 | 1.40 / 3.01 / 5.12 | 1.25 / 2.72 / 3.38 | 3.46 / 5.33 / 7.84 |
| flood | 16 | 2.79 / 5.78 / 7.46 | 2.57 / 5.13 / 7.86 | 6.51 / 11.04 / 16.32 |

### The colony's own work in a step, p95 ms

| Scene | Units | Sensing | of it, reports | Acting | Cues | All p50 / p95 / p99 | Under 1 ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| quiet | 1 | 0.045 | 0.010 | 0.010 | 0.005 | 0.010 / 0.42 / 1.05 | yes |
| quiet | 5 | 0.030 | 0.010 | 0.010 | 0.005 | 0.010 / 0.48 / 1.13 | yes |
| quiet | 10 | 0.13 | 0.010 | 0.065 | 0.005 | 0.015 / 0.71 / 1.32 | yes |
| quiet | 16 | 0.72 | 0.16 | 0.11 | 0.005 | 0.030 / 0.88 / 1.23 | yes |
| blasts | 1 | 0.87 | 0.010 | 0.51 | 0.010 | 0.025 / 1.06 / 1.32 | **no** |
| blasts | 5 | 0.98 | 0.015 | 1.04 | 0.020 | 0.070 / 1.47 / 1.95 | **no** |
| blasts | 10 | 1.32 | 0.32 | 1.17 | 0.60 | 0.35 / 2.22 / 2.91 | **no** |
| blasts | 16 | 1.66 | 0.74 | 1.28 | 0.77 | 0.99 / 2.55 / 3.05 | **no** |
| flood | 1 | 1.81 | 0.015 | 1.16 | 0.015 | 1.36 / 2.57 / 3.30 | **no** |
| flood | 5 | 2.41 | 0.030 | 1.56 | 0.23 | 2.24 / 3.55 / 4.41 | **no** |
| flood | 10 | 2.33 | 0.015 | 1.66 | 0.30 | 2.34 / 3.66 / 4.93 | **no** |
| flood | 16 | 5.19 | 0.13 | 2.32 | 0.99 | 4.22 / 7.37 / 10.75 | **no** |

### Poses, ms

| Scene | Units | Poses, Directed p50 / p95 / p99 | Poses, colony |
| --- | --- | --- | --- |
| quiet | 1 | 0.020 / 1.09 / 1.57 | 0.025 / 1.09 / 1.32 |
| quiet | 5 | 1.13 / 2.06 / 2.83 | 1.22 / 2.14 / 2.98 |
| quiet | 10 | 2.00 / 3.01 / 4.67 | 2.20 / 3.41 / 5.43 |
| quiet | 16 | 4.56 / 7.41 / 11.04 | 4.52 / 7.82 / 10.25 |
| blasts | 1 | 0.030 / 0.84 / 1.21 | 0.035 / 1.13 / 1.49 |
| blasts | 5 | 1.16 / 2.00 / 4.25 | 1.23 / 2.07 / 2.88 |
| blasts | 10 | 2.37 / 4.90 / 6.41 | 2.45 / 5.16 / 7.79 |
| blasts | 16 | 3.61 / 6.94 / 8.58 | 4.00 / 7.77 / 9.24 |
| flood | 1 | 0.050 / 0.97 / 1.31 | 0.070 / 1.15 / 1.49 |
| flood | 5 | 1.25 / 2.21 / 2.58 | 1.37 / 2.28 / 2.70 |
| flood | 10 | 2.06 / 3.30 / 5.61 | 2.05 / 3.05 / 4.60 |
| flood | 16 | 3.32 / 6.09 / 8.43 | 3.27 / 5.81 / 6.58 |

### Once the flood is over, p95 ms

| Units | directed | again | reference |
| --- | --- | --- | --- |
| 1 | 1.14 | 1.11 | 1.19 |
| 5 | 1.83 | 1.77 | 1.81 |
| 10 | 2.69 | 2.67 | 3.11 |
| 16 | 4.22 | 4.18 | 4.93 |

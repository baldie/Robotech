# The swarm course as a gate

Plays shipped, A, B and C (Directed, Earth's default) through the same obstacles and
fails if any of them breaks (#3510, #3514), as `tools/regult/course` does for the Regult.
It adds no simulation: `scenarios.md` stages and plays a case, `jams.md` watches it.

```
npx tsx tools/invid/swarm/course.ts                                  # what CI plays, about 110 s
npx tsx tools/invid/swarm/course.ts --case <id> --arm B              # one of them again
npx tsx tools/invid/swarm/course.ts --arm shipped --towns 2 --sizes 3,5  # more, never in CI
```

Out comes a JSON line a case, then a summary. Each failure is told on stderr with
its seed, mode, Scouts, ticks, cause, evidence and the command that plays it again;
`first` in the summary is the first of them. Any failure makes the exit nonzero.

## What is played

One development town, each kind at one size, in every mode. Every case is run three
times (a fourth if something was seen), the two endings twice.

| Case | For |
|---|---|
| `pursuit`, 1 | A Scout alone |
| `routes`, 3 | An obstacle with another way round |
| `lost`, 3 | Losing the quarry |
| `decoy`, 5 | A cracked cell |
| `choke`, 16 | The live cap. Also the control for jams: they are up against each other and get through |
| `routes`, 5 (1 Soldier) | Small directed swarm: live Soldier orders in `shipped` and `C`, muted control in `A` and `B` (#3514) |
| `loss/development-01/routes-stand/n5l1` | Commander loss at tick 210: `cutStrings` clears authority with no stale orders and clean recovery (#3514) |
| `ends/killed`, `ends/cleared` | A run that has to stop before its horizon |

`NEEDS` is held against what happened in the runs, not against their names: a decoy
that never called is missing coverage. No GPU, browser or secret is used.

## What fails it

| Cause | When |
|---|---|
| `leak`, `illegal` | The event adapter's: it knew what it could not, or moved as it cannot |
| `nondeterminism` | Any of the plays went another way |
| `ending` | It went on after its end, somebody got up again, or it ended otherwise than it says |
| `ids` | Two Invid of one name, or a case counted twice |
| `coverage` | A case not played, or something in `NEEDS` never met |
| `invalid` | The ground or the script is not what it says, or the modes had different cases |
| `loop` | `stuck` or `jam`, the same when played again, for 20 s without a break |

Everything else the observer sees is advice, with the reason it fails nothing:

- **`shuttle`** has no example on the real runner that is surely right, or surely wrong.
- **Round a cracked cell** a crowd stands still, which the observer calls a jam. One Scout
  alone is over a cell for 36.8 s after it goes quiet, and so is each of five. Up to 40 s
  after, it is the lure at work. What lasts 20 s more than that fails.

Nothing here is about balance or frame time.

## Where it runs

| File | What | Alone, s |
|---|---|---|
| `course.test.ts` | ci:fast: one Scout in Directed (`C`), the endings, the rules on made-up results | 8 of tests |
| `course.{shipped,a,b,c}.sweep.test.ts` | The course in one mode each, for CI's shards to share out | ~70 each |
| `course.broken.sweep.test.ts` | The ground broken under them: a wall no way knows of is a `loop`, being thrown 9 m is `illegal`, and whole ground passes | 44 |
| `course.found.sweep.test.ts` | The `#3619` house-post cases (shipped & Directed) and `#3618` narrow-opening regression (Directed) | ~18 |

Vitest finds them by name, so the workflow needed no change. The seconds are from a
cloud session with four at once, on 2026-12-28.

**Holdout towns** cannot be named here: every case comes from `casesOf('development', …)`
and every seed from the `course` key, which opens nothing else (`protocol.md`).

## Known regressions guarded

- **#3618** (narrow-opening wedging): fixed in `#3622`; guarded at 3 Scouts in `course.found.sweep.test.ts` under Directed (`C`) and in `scenarios.sweep.test.ts`.
- **#3619** (house-post shoving and shuttle): fixed in `#3632`; guarded in `course.found.sweep.test.ts` under both `shipped` and Directed (`C`).

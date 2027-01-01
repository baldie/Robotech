# Invid swarm experiment & runner

Runs Invid in the real Earth town without a screen (#3501), so a change to the
swarm can be measured without playing. It is `stepRun` at 60 Hz under the rules
a server builds, at every size: no AI is copied here, and nothing steps the Invid
apart from the game.

## Index

| Area | Files | What it holds |
|---|---|---|
| **Protocol** | [`protocol.md`](protocol.md), [`protocol.ts`](protocol.ts), [`protocol.manifest.json`](protocol.manifest.json) | Frozen splits (`development`, `validation`, `final`, `reserve`), arms (`shipped`/`A`/`B`/`C`), contrasts, and budgets (#3499) |
| **Scorecard v2** | [`v2/scorecard.md`](v2/scorecard.md), `v2/scorecard.*` | The second study's five axes, guardrails, failure controls and towns kept back (#4055) |
| **Runner** | [`runner.ts`](runner.ts), [`cases.ts`](cases.ts), [`directed.ts`](directed.ts), [`golden.json`](golden.json) | Headless 60 Hz `stepRun` harness, Experiment C directed fixtures (#3509), and pre-swarm golden control (#3501) |
| **Scorer** | [`protocol.reduce.ts`](protocol.reduce.ts), [`protocol.judge.ts`](protocol.judge.ts), [`scenarios.md`](scenarios.md), [`scenarios.ts`](scenarios.ts), [`scenarios.events.ts`](scenarios.events.ts) | Development/validation/final scenario staging, leak/illegal event adapter, primary outcomes, and paired t-verdicts (#3499, #3504) |
| **CI** | [`course.md`](course.md), [`course.ts`](course.ts), [`course.test.ts`](course.test.ts), `course.{shipped,a,b,c}.sweep.test.ts`, [`course.found.sweep.test.ts`](course.found.sweep.test.ts), [`directed.sweep.test.ts`](directed.sweep.test.ts), [`verify.test.ts`](verify.test.ts) | Automated obstacle course (shipped, A, B, Directed C, commander loss), jam/wedge regressions (#3618, #3619), and playable-vs-runner parity (#3510, #3514) |
| **World evidence** | [`colony.md`](colony.md), [`colony.inject.ts`](colony.inject.ts), [`colony.scenes.ts`](colony.scenes.ts) | What happens in the town, written down each tick for the Invid to sense: the tick contract, the cue registry and scripted events (#4052); dust, smoke, birds and losses (#4056) |
| **Reactions heard** | [`colony.sounds.md`](colony.sounds.md), [`colony.sounds.ts`](colony.sounds.ts) | What they show of what they noticed, which of it sounds, and the sounds still missing (#4064) |
| **Cue trace** | [`colony.trace.md`](colony.trace.md), `colony.trace.{ts,cases.ts,cli.ts}` | A cue followed from what happened to who sensed it, who did not and why, and what they did; seven cases to replay by name (#4062) |
| **Colony setting** | [`colony.mode.md`](colony.mode.md), [`colonyOption.ts`](../../../src/core/earth/colonyOption.ts), `colony.{arms,play,seen}.ts` | `?colony=reference`, what comes before what, the tools' ablations (`--colony`), blind pairs and the five-minute observer link (#4065) |
| **Benchmark** | [`bench.md`](bench.md), [`bench.ts`](bench.ts), [`bench.test.ts`](bench.test.ts) | `npm run swarm:bench`: local-awareness tick budget at 1–50 Scouts and PC/phone baseline (#3508) |
| **Colony cost** | [`colony.bench.md`](colony.bench.md), `colony.bench.*` | `npm run colony:bench`: what sensing, acting, poses and sound each take beside Directed, quiet and flooded, on a desktop and a slowed browser (#4066) |
| **v2 runner** | [`v2/README.md`](v2/README.md), `v2/{batch,scene,encounter,budget,bench}.ts` | Up to four bounded workers over kept towns, the same runs as `runner.ts` to the last bit, checkpoints, and what a search would take (#4051) |
| **Artifact** | [`frozen.ts`](frozen.ts), [`frozen/first.table.json`](frozen/first.table.json), [`frozen/first.manifest.json`](frozen/first.manifest.json), [`swarmOption.ts`](../../../src/core/earth/swarmOption.ts) | Frozen hand-made `reference` table (`learned: false`, SHA-256 `29544dc3…`), shipped as Earth's Directed default (#3512, #3734) |
| **Report** | [`first.md`](first.md), [`final.md`](final.md), [`final.results.json`](final.results.json), [`playtest.md`](playtest.md), [`jams.md`](jams.md) | First search (#3512), final evaluation (#3513), development playtest links (`gap`, `escape`, `lure`, `soldier`, #3511, #3514), and jam observer (#3503) |
| **Colony v2** | [`colony-v2.md`](colony-v2.md), [`v2/colony.md`](v2/colony.md) | Five minutes with no player in the run, quiet or disturbed on a script, and the development baseline (#4053) |
| **Colony cases** | [`v2/trial.md`](v2/trial.md), `v2/trial.*` | The second study's cases staged and played in the real town, the metrics adapter, chains of three, and what is no swarm's doing (#4063) |
| **Pilot** | [`v2/pilot.md`](v2/pilot.md), `v2/pilot.*` | What each weight changes, the gates before the second study may be locked, and the lock (#4297); [`v2/pilot.first.md`](v2/pilot.first.md) is the first, a no go (#4067) |
| **Colony search** | [`../../colony-search/README.md`](../../colony-search/README.md), `../../colony-search/*` | Second-study evolutionary search and validation (#4068): one challenger rejected, nothing exported |
| **Colony eval** | [`v2/final.md`](v2/final.md), `v2/final.{ts,report.ts,worker.ts,test.ts}`, [`v2/final.results.json`](v2/final.results.json) | Frozen readiness gate, development-only diagnosis with 2×2 social × orders crossing, chains, over-cap stress probes, and split-script rehearsal (#4069) |
| **Colony v2 handoff** | [`README.v2.md`](README.v2.md), [`v2/verify.test.ts`](v2/verify.test.ts), [`colonyPose.ts`](../../../src/core/earth/colonyPose.ts) | v2 index beside this README: mode labels, version hashes, drift/budget summary, blind 5-minute spectator runs, 6 short play links, checklist and exact replay commands (#4070) |

## Runner commands

```
npx tsx tools/invid/swarm/runner.ts --scenario stand --town 5 --rng 1 --scouts 5
npx tsx tools/invid/swarm/runner.ts --scenario ride --town 5 --rng 1 --scouts 16 --soldiers 1
npx tsx tools/invid/swarm/runner.ts --file cases.json --facts test-results/facts.jsonl
npx tsx tools/invid/swarm/runner.ts --directed all --orders-log test-results/orders.jsonl
npx tsx tools/invid/swarm/runner.ts --check
```

| Word | Meaning |
|---|---|
| `--scenario` | `stand`: a still player in sight of all of them. `ride`: one on the Cyclone in front of them, flat out for 5 s, then rolling |
| `--town`, `--rng` | The town's seed, and the stream the starts and the town's supplies are drawn from |
| `--scouts`, `--soldiers` | How many of each. Tried at 1, 3, 5, 10, 16, 20 and 50 Scouts |
| `--seconds` | The horizon, 90 unless said. Every run ends there at the latest |
| `--death` | A claw kills, as in the game, and ends the run. Without it the player cannot die (`?death=off`) |
| `--mind` | `shipped` (unless said), `A` or `B`: see "Arms" |
| `--weights` | A table of weights for `A` or `B`, as `optimize.cli.ts export` writes it. The hand-made reference unless said |
| `--colony` | The colony ([`colony.mode.md`](colony.mode.md)): `reference`, `directed` or one with something taken away. In place of `--mind`, `--weights` and `--orders` |
| `--orders muted` | A Soldier's words reach nobody, whatever the mind |
| `--orders-log` | Write every issued and received leader command event there, a JSON line each (#3509) |
| `--directed` | Play named Experiment C command fixtures on a dev town (`list`, `all`, or comma-separated names: `call`, `flank`, `lure-dismiss`, `out-of-range`, `conflict`, `loss-call`, `loss-approach`, `rank-priority`, `replacement`; #3509) |
| `--minds` | Write what each Scout went by every tick there, a JSON line each |
| `--words` | More of the page's own switches, such as `"&saddlegun=off"` |
| `--file` | Cases of your own, one or a list: `SwarmCase` in `cases.ts`. Each names its own mind, table and orders: `--mind`, `--weights` and `--orders` are not read |
| `--facts` | Write every tick there, a JSON line each (about 130 MB for 90 s of 50 Scouts): never commit one |
| `--twice` | Play each again and fail if it goes another way |

One JSON line a case comes out: its id, the revision (`dirty` if files were not
committed), the whole configuration, the command that replays it, and a summary
with two digests. Replay at the same revision and Node version.

## Cases

A case is plain data, with a pose for every Invid. The player's script is by the
tick and is given nothing else. A run does not start if a count and its poses
differ, if one cannot stand where it is put, or if two are closer than bodies
keep; and it stops if an Invid ever goes missing. A dead one stays on the list.

Past 16, the biggest wave the game has, `stress` is true: offline only. The wave
sizes, the stage's cap and the wire's limits are as they were.

## Ticks

`runCase(case, sink)` tells `sink` each tick: a `Fact` for each Invid by its own
id, and the game's own `was`, `step` and `rules` for anything a `Fact` lacks. The
scenarios (`scenarios.md`, #3504) make the scorecard's events (#3499) from these.
`off` and the player's place are the observer's; what an Invid believes is
`believes`. `off` is measured after bodies have been kept apart, so at a
`contact` it can be up to 0.09 m past the claw's reach.

## Arms

`src/core/earth/swarm.ts` (#3507) sets how ordinary Scouts decide: **Directed** (`C`,
`mind: 'B'` with live orders) is the default on Earth (#3734), and `?swarm=current|a|b`
stay as link switches for tests and these tools (`playtest.md`). In these tools, the
`shipped` arm still means the pre-#3734 Scouts (`?swarm=current`) so earlier runs stay
repeatable.

```
npx tsx tools/invid/swarm/runner.ts --scenario ride --town 5 --rng 1 --scouts 5 --mind A
npx tsx tools/invid/swarm/runner.ts --scenario ride --town 5 --rng 1 --scouts 5 --mind B --minds test-results/minds.jsonl
npx tsx tools/invid/swarm/runner.ts --scenario stand --town 5 --rng 1 --scouts 5 --soldiers 1 --mind B --orders muted
npx tsx tools/invid/swarm/scenarios.ts --kinds decoy,lost --sizes 5 --arm B
npx tsx tools/invid/swarm/scenarios.ts --kinds pursuit,decoy --sizes 5 --leaders 1 --arm C
npx tsx tools/invid/swarm/runner.ts --directed all
```

- `A` settles three things by the table of weights: a quarry in sight or a cracked
  cell, which hiding place next, which place on its rounds next. The rest is the
  shipped Scout, and with the last two it chooses as shipped.
- `B` is `A` that also sees the four nearest others in its own view (30 m). One Scout
  alone plays the same in both.
- `C` (#3509) pairs `B`'s weights and neighbor view with live delivery of leader
  commands (`invidOrders.ts` and `soldierStep.ts`), against `B`'s muted-orders control.
  Without delivered orders, `B` and `C` replay identically.
- `--orders` is apart from the mind. The protocol's arms A and B have it muted, which
  `--arm` does by itself and `--mind` does not; arm C leaves orders live.
- `--directed` (`directed.ts`) runs the nine Experiment C fixtures on a burned dev seed
  (default town 5) or a development town, never held-out validation/final/reserve layouts,
  logging both issued and received order events, separating scripted flanking (`told.via`)
  from spontaneous splitting, testing commander loss against matched living-leader controls,
  higher-rank precedence (#3432), and fixed-count Soldier replacement reporting both counts.
- A bad table stops the runner. In the core it is the shipped Scout, with the reason.

What every arm shares, and no arm may be given credit for: Scouts look in different
hiding places and leave each other's plants alone without seeing one another (a plant
left to another also scores lower for a while after), one
searching eye goes to a house, and bodies are kept apart. An arm is only asked what
it would rather at the moments a shipped Scout chooses, so A and B part seldom, and
in a short run perhaps never.

A line of `--minds` has the tick, the id, the first thing its senses had
(`stimulus`), the ids of those it saw (none but in B), what it is about (`intent`),
what it `weighed` (the three best, each term's part in the score), whose `order` it is
under, what had its body whatever it would rather (`override`), and how far it really
went (`moved`, m).

## The first search, and what is frozen

`first.md` (#3512) has the first search on the real game: nothing better than the
hand-made reference was found. `frozen.ts` gives the table the final evaluation is to play
(`frozen('first')`: the reference, `learned: false`), checked against its SHA-256, with the ledger
beside it in `frozen/`. It needs none of the search's own files.

## The final evaluation

`final.md` (#3513) has the one run on the final towns: seeing neighbors gained nothing at any
size, the verdict is `inconclusive`, and nothing is promoted. `final.results.json` has the figures.

## The control

`golden.json` has the summaries of what ships (`mind: 'shipped'`), at the revision it
names: both scenarios, 1 and 5 Scouts. Any retune of a Scout moves them, so CI
does not hold anybody to the digests. `--check` plays them again and says which
moved; `--golden` writes them anew, from a clean commit. To run the control as it
was, check out that revision. `shipped` stays, whatever minds join it.

## Runtime benchmark

`bench.ts` (`npm run swarm:bench`, `bench.md`, #3508) budgets `shipped`, `A` and `B`
across 1–50 ordinary Scouts in sparse streets and a tightly packed choke, checks that
the disabled path avoids social queries, and verifies profiling does not alter simulated
outcomes.

## Handoff and reproduction (#3514)

- **Standard build:** Directed (`C`, `mind: 'B'` with live leader orders and the hand-made
  `reference` table from `frozen/first.table.json`, `learned: false`) is Earth's default
  by David's pick (#3734). `?swarm=current|a|b|c` stay as link switches (`playtest.md`).
  The live wave cap remains 16 (`BUNCH_MOST = 16`).
- **Recommendation:** **Retain Directed as default and keep this harness for regression
  and comparison; do not iterate weight search on protocol v1.** The final run (`final.md`)
  found no neighbor gain (`-0.0003`, `inconclusive`) because pre-swarm Scouts already
  scored `0.954` on the protocol v1 course. Future learning work should bump the protocol
  version with harder cases and use the untouched `reserve` split.
- **Unmeasured device:** Real physical phone hardware (David's phone) is still unmeasured
  (`bench.md` §3). Emulated 4× CPU misses 16.67 ms on shipped Earth at 1–16 Scouts.

From a clean checkout (`npm ci`):

```
npx vitest run tools/invid/swarm/verify.test.ts tools/invid/swarm/course.test.ts tools/invid/swarm/playtest.test.ts
npx vitest run tools/invid/swarm/course.c.sweep.test.ts tools/invid/swarm/course.found.sweep.test.ts tools/invid/swarm/directed.sweep.test.ts
npm run swarm:bench -- --quick
npx tsx tools/invid/swarm/playtest.ts --links
```

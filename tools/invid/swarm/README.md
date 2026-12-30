# Swarm runner

Runs Invid in the real Earth town without a screen (#3501), so a change to the
swarm can be measured without playing. It is `stepRun` at 60 Hz under the rules
a server builds, at every size: no AI is copied here, and nothing steps the Invid
apart from the game.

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

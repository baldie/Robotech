# Swarm runner

Runs Invid in the real Earth town without a screen (#3501), so a change to the
swarm can be measured without playing. It is `stepRun` at 60 Hz under the rules
a server builds, at every size: no AI is copied here, and nothing steps the Invid
apart from the game.

```
npx tsx tools/invid/swarm/runner.ts --scenario stand --town 5 --rng 1 --scouts 5
npx tsx tools/invid/swarm/runner.ts --scenario ride --town 5 --rng 1 --scouts 16 --soldiers 1
npx tsx tools/invid/swarm/runner.ts --file cases.json --facts test-results/facts.jsonl
npx tsx tools/invid/swarm/runner.ts --check
```

| Word | Meaning |
|---|---|
| `--scenario` | `stand`: a still player in sight of all of them. `ride`: one on the Cyclone in front of them, flat out for 5 s, then rolling |
| `--town`, `--rng` | The town's seed, and the stream the starts and the town's supplies are drawn from |
| `--scouts`, `--soldiers` | How many of each. Tried at 1, 3, 5, 10, 16, 20 and 50 Scouts |
| `--seconds` | The horizon, 90 unless said. Every run ends there at the latest |
| `--death` | A claw kills, as in the game, and ends the run. Without it the player cannot die (`?death=off`) |
| `--words` | More of the page's own switches, such as `"&saddlegun=off"` |
| `--file` | Cases of your own, one or a list: `SwarmCase` in `cases.ts` |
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

## The control

`golden.json` has the summaries of what ships (`mind: 'shipped'`), at the revision it
names: both scenarios, 1 and 5 Scouts. Any retune of a Scout moves them, so CI
does not hold anybody to the digests. `--check` plays them again and says which
moved; `--golden` writes them anew, from a clean commit. To run the control as it
was, check out that revision. A trained mind joins as another `mind`; `shipped` stays.
